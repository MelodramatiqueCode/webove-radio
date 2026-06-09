import { getAuthToken } from "./auth";
import type { PlaybackLogEntry } from "../types";

const LOCAL_PREFIX = "webove-radio:playback:";

function localKey(userId: string): string {
  return `${LOCAL_PREFIX}${userId}`;
}

export function readPlaybackLogLocal(userId: string): PlaybackLogEntry[] {
  try {
    const raw = localStorage.getItem(localKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlaybackLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePlaybackLogLocal(userId: string, entries: PlaybackLogEntry[]): void {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(entries.slice(-5000)));
  } catch {
    /* ignore */
  }
}

export function appendPlaybackLogLocal(
  userId: string,
  entry: Omit<PlaybackLogEntry, "id" | "userId">,
): PlaybackLogEntry[] {
  const full: PlaybackLogEntry = {
    ...entry,
    id: crypto.randomUUID(),
    userId,
  };
  const merged = [...readPlaybackLogLocal(userId), full].slice(-5000);
  writePlaybackLogLocal(userId, merged);
  return merged;
}

async function authHeaders(): Promise<HeadersInit> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function syncPlaybackLogRemote(
  userId: string,
  entries: PlaybackLogEntry[],
): Promise<boolean> {
  const token = getAuthToken();
  if (!token || entries.length === 0) return false;

  try {
    const res = await fetch(`/api/playback-log?userId=${encodeURIComponent(userId)}`, {
      method: "POST",
      headers: {
        ...(await authHeaders()),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ entries }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchPlaybackLogMerged(userId: string): Promise<PlaybackLogEntry[]> {
  const local = readPlaybackLogLocal(userId);
  const token = getAuthToken();
  if (!token) return local;

  try {
    const res = await fetch(`/api/playback-log?userId=${encodeURIComponent(userId)}`, {
      headers: await authHeaders(),
    });
    if (!res.ok) return local;
    const data = (await res.json()) as { entries?: PlaybackLogEntry[] };
    const remote = data.entries ?? [];
    const byId = new Map<string, PlaybackLogEntry>();
    for (const e of [...remote, ...local]) byId.set(e.id, e);
    const merged = [...byId.values()].sort(
      (a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt),
    );
    writePlaybackLogLocal(userId, merged);
    return merged;
  } catch {
    return local;
  }
}

export function filterPlaybackLog(
  entries: PlaybackLogEntry[],
  fromDate?: string,
  toDate?: string,
): PlaybackLogEntry[] {
  let result = entries;
  if (fromDate) {
    const fromMs = Date.parse(`${fromDate}T00:00:00`);
    result = result.filter((e) => Date.parse(e.playedAt) >= fromMs);
  }
  if (toDate) {
    const toMs = Date.parse(`${toDate}T23:59:59.999`);
    result = result.filter((e) => Date.parse(e.playedAt) <= toMs);
  }
  return result;
}

export function buildSozaCsv(entries: PlaybackLogEntry[], timezone = "Europe/Bratislava"): string {
  const header = [
    "Datum",
    "Cas",
    "Skladba",
    "Interpret",
    "Playlist",
    "Trvanie_s",
  ].join(";");

  const rows = entries.map((e) => {
    const d = new Date(e.playedAt);
    const date = d.toLocaleDateString("sk-SK", { timeZone: timezone });
    const time = d.toLocaleTimeString("sk-SK", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    return [
      esc(date),
      esc(time),
      esc(e.title),
      esc(e.artist),
      esc(e.playlistName ?? ""),
      e.durationSeconds != null ? String(Math.round(e.durationSeconds)) : "",
    ].join(";");
  });

  return [header, ...rows].join("\n");
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function logTrackPlayback(
  userId: string,
  data: {
    trackId: string;
    title: string;
    artist: string;
    playlistId?: string;
    playlistName?: string;
    durationSeconds?: number;
  },
): Promise<void> {
  const entry = appendPlaybackLogLocal(userId, {
    ...data,
    playedAt: new Date().toISOString(),
  });
  const last = entry[entry.length - 1];
  if (last) {
    void syncPlaybackLogRemote(userId, [last]);
  }
}
