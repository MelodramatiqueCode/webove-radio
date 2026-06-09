import type { VercelRequest } from "@vercel/node";
import type { StreamState, StreamTrack } from "./streamStore.js";

export function requestOrigin(req?: VercelRequest): string {
  if (req) {
    const proto =
      (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() ??
      "https";
    const host =
      (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ??
      req.headers.host;
    if (host) return `${proto}://${host}`;
  }
  const host =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ??
    process.env.VERCEL_URL ??
    "webove-radio.vercel.app";
  return host.startsWith("http") ? host : `https://${host}`;
}

export function resolveTrackUrl(url: string, req?: VercelRequest): string {
  if (/^https?:\/\//i.test(url)) return url;
  const origin = requestOrigin(req);
  return `${origin}${url.startsWith("/") ? url : `/${url}`}`;
}

export function encoderTokenValid(token: string | undefined): boolean {
  const secret = process.env.STREAM_ENCODER_SECRET?.trim();
  if (!secret) return false;
  return Boolean(token && token === secret);
}

export function encoderPayload(
  state: StreamState,
  elapsedSec: number,
  req?: VercelRequest,
) {
  const track = state.currentTrack;
  return {
    status: state.status,
    playlistName: state.playlistName,
    elapsedSec,
    track:
      track && state.status === "live"
        ? {
            id: track.id,
            sourceId: track.sourceId,
            title: track.title,
            artist: track.artist,
            kind: track.kind ?? "music",
            durationSec: track.durationSec ?? null,
            url: resolveTrackUrl(track.url, req),
          }
        : null,
  };
}

export function streamSetupInfo(req?: VercelRequest) {
  const origin = requestOrigin(req);
  const mountUrl = process.env.STREAM_MOUNT_URL?.trim() || null;
  const encoderConfigured = Boolean(process.env.STREAM_ENCODER_SECRET?.trim());
  return {
    origin,
    mountUrl,
    encoderConfigured,
    listenPaths: {
      webSync: `${origin}/listen`,
      icecast: mountUrl,
    },
    encoderPath: "/api/stream?mode=encoder&token=…",
    icecastExample: "http://VASE-IP:8000/live",
  };
}

export function trackDurationSec(track: StreamTrack | null): number {
  if (!track) return 0;
  if (track.durationSec && track.durationSec > 0) return track.durationSec;
  return track.kind === "campaign" || track.kind === "announcement" ? 30 : 300;
}
