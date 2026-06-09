import { useCallback, useRef, useState } from "react";
import { AlbumArt } from "./components/AlbumArt";
import { IconRadio } from "./components/Icons";
import { PlayerBar } from "./components/PlayerBar";
import { useStreamPlayer } from "./lib/useStreamPlayer";
import { listenPageUrl } from "./lib/streamApi";
import type { StreamPlaybackKind } from "./types";

function kindAccent(kind?: StreamPlaybackKind): string {
  if (kind === "campaign") return "#f59e0b";
  if (kind === "announcement") return "#0ea5e9";
  return "#7c3aed";
}

function kindSourceName(kind?: StreamPlaybackKind, playlistName?: string): string {
  if (kind === "campaign") return "Reklamný spot";
  if (kind === "announcement") return "Diaľková hláška";
  return playlistName ?? "Synchronizovaný stream";
}

export default function ListenApp() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);

  const { payload, error } = useStreamPlayer({ audioRef, enabled: true });

  const state = payload?.state;
  const track = state?.currentTrack;
  const kind = track?.kind ?? "music";
  const live = state?.status === "live";
  const paused = state?.status === "paused";
  const off = !state || state.status === "off";
  const mount = payload?.mountUrl;

  const accent = kindAccent(kind);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch {
      /* ignore */
    }
  }, [isPlaying]);

  return (
    <div className="shell shell--listen" style={{ ["--accent" as string]: accent }}>
      <div className="ambient" style={{ ["--ambient" as string]: accent }} aria-hidden />

      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      <header className="topbar topbar--listen">
        <div className="topbar__brand">
          <span className="topbar__logo" aria-hidden>
            <IconRadio size={22} />
          </span>
          <div>
            <h1 className="topbar__title">Webové Rádio</h1>
            <p className="topbar__subtitle">Spoločný stream · {listenPageUrl()}</p>
          </div>
        </div>
        <div
          className={`status-pill ${live ? "status-pill--live" : ""} ${kind === "campaign" ? "status-pill--campaign" : ""} ${kind === "announcement" ? "status-pill--announcement" : ""} ${off ? "" : paused ? "status-pill--campaign" : ""}`}
        >
          <span className="status-pill__dot" />
          {off ? "Offline" : paused ? "Pauza" : kind === "campaign" ? "Reklama" : kind === "announcement" ? "Hláška" : live ? "Naživo" : "—"}
        </div>
      </header>

      <main className="content content--listen">
        <div className="content__hero">
          <AlbumArt
            title={track?.title ?? (off ? "Stream je offline" : "…")}
            artist={track?.artist ?? state?.playlistName ?? ""}
            sourceName={mount ? "Icecast / mount URL" : kindSourceName(kind, state?.playlistName)}
            accent={accent}
            isPlaying={isPlaying && live}
            hasItem={!!track}
            kind={kind === "music" ? null : kind}
          />
        </div>
        <div className="content__body listen-info">
          {error && <p className="listen-info__error">{error}</p>}
          {off && !error && (
            <p className="listen-info__hint">
              Stream zatiaľ nebeží. Personál ho spustí v aplikácii v záložke Stream.
            </p>
          )}
          {mount && (
            <p className="listen-info__hint">
              Prehrávanie cez externý mount: <code>{mount}</code>
            </p>
          )}
          {track && state && kind === "music" && (
            <p className="listen-info__meta">
              Skladba {state.queueIndex + 1} / {state.queue.length || 1}
            </p>
          )}
          {track && kind !== "music" && (
            <p className="listen-info__meta">
              {kind === "campaign" ? "Reklamný spot vo vysielaní" : "Diaľková hláška vo vysielaní"}
            </p>
          )}
        </div>
      </main>

      <PlayerBar
        isPlaying={isPlaying}
        hasTrack={!!track || !!mount}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        onTogglePlay={togglePlay}
        onPrev={() => {}}
        onNext={() => {}}
        onSeek={() => {}}
        onVolumeChange={setVolume}
        onToggleMute={() => setMuted((m) => !m)}
      />
    </div>
  );
}
