import type { StreamState } from "../types";

export type StreamPayload = {
  state: StreamState;
  mountUrl: string | null;
  listenUrl: string | null;
  serverNow: string;
  elapsedSec: number;
};

export type StreamAction = "start" | "pause" | "resume" | "skip" | "stop" | "campaign-autoplay";

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("webove-radio:auth-token");
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export async function fetchStream(): Promise<StreamPayload> {
  const res = await fetch("/api/stream");
  if (!res.ok) {
    throw new Error("Nepodarilo sa načítať stream");
  }
  return res.json() as Promise<StreamPayload>;
}

export async function controlStream(
  action: StreamAction,
  extra?: {
    playlistId?: string;
    playlistName?: string;
    tracks?: Array<{
      id: string;
      title: string;
      artist: string;
      url: string;
      duration?: string;
      durationSec?: number;
    }>;
    enabled?: boolean;
    playsPerHour?: number;
    onlyDuringMusic?: boolean;
    perCampaign?: boolean;
  },
): Promise<StreamPayload> {
  const res = await fetch("/api/stream", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action, ...extra }),
  });
  const data = (await res.json().catch(() => ({}))) as StreamPayload & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Stream akcia zlyhala");
  }
  return data;
}

export function listenPageUrl(): string {
  return `${window.location.origin}/listen`;
}

export function isStreamLive(payload: StreamPayload | null): boolean {
  return payload?.state.status === "live" || payload?.state.status === "paused";
}
