import { useCallback, useEffect, useRef, useState } from "react";
import type { StreamPayload } from "../lib/streamApi";
import { fetchStream } from "../lib/streamApi";

type UseStreamPlayerOptions = {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  enabled?: boolean;
  onPayload?: (payload: StreamPayload) => void;
};

function resolveUrl(url: string): string {
  return /^https?:\/\//i.test(url) ? url : new URL(url, window.location.origin).href;
}

export function useStreamPlayer({
  audioRef,
  enabled = true,
  onPayload,
}: UseStreamPlayerOptions) {
  const [payload, setPayload] = useState<StreamPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountBound = useRef(false);
  const trackIdRef = useRef<string | null>(null);

  const sync = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await fetchStream();
      setPayload(data);
      setError(null);
      onPayload?.(data);

      const audio = audioRef.current;
      if (!audio) return;

      if (data.mountUrl) {
        const mount = data.mountUrl;
        if (!mountBound.current || audio.src !== mount) {
          audio.src = mount;
          audio.load();
          mountBound.current = true;
        }
        if (data.state.status === "live") {
          try {
            await audio.play();
          } catch {
            /* autoplay policy */
          }
        } else {
          audio.pause();
        }
        return;
      }

      mountBound.current = false;
      const { state, elapsedSec } = data;

      if (state.status === "off" || !state.currentTrack) {
        audio.pause();
        trackIdRef.current = null;
        return;
      }

      const track = state.currentTrack;
      const src = resolveUrl(track.url);

      if (state.status === "paused") {
        if (audio.src !== src) {
          audio.src = src;
          audio.load();
        }
        audio.pause();
        return;
      }

      if (track.id !== trackIdRef.current || audio.src !== src) {
        trackIdRef.current = track.id;
        audio.src = src;
        audio.load();
        try {
          await audio.play();
        } catch {
          /* ignore */
        }
      }

      if (Number.isFinite(elapsedSec) && Math.abs(audio.currentTime - elapsedSec) > 2.5) {
        audio.currentTime = elapsedSec;
      }

      if (audio.paused) {
        try {
          await audio.play();
        } catch {
          /* ignore */
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba streamu");
    }
  }, [audioRef, enabled, onPayload]);

  useEffect(() => {
    if (!enabled) return;
    void sync();
    const id = window.setInterval(() => void sync(), 3000);
    return () => clearInterval(id);
  }, [enabled, sync]);

  return { payload, error, resync: sync };
}
