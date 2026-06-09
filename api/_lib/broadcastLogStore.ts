import crypto from "crypto";
import {
  blobReadText,
  blobStorageEnabled,
  blobWriteText,
} from "./blobStore.js";
import type { StreamPlaybackKind, StreamTrack } from "./streamStore.js";

export type BroadcastLogEntry = {
  id: string;
  kind: StreamPlaybackKind;
  sourceId?: string;
  title: string;
  subtitle: string;
  playedAt: string;
};

const LOG_PATH = "broadcast/log.json";
const MAX_ENTRIES = 500;

async function readLog(): Promise<BroadcastLogEntry[]> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(LOG_PATH);
    if (!raw) return [];
    try {
      return JSON.parse(raw) as BroadcastLogEntry[];
    } catch {
      return [];
    }
  }
  const { readBroadcastLogFs } = await import("./broadcastLogStoreFs.js");
  const raw = await readBroadcastLogFs();
  if (!raw) return [];
  try {
    return JSON.parse(raw) as BroadcastLogEntry[];
  } catch {
    return [];
  }
}

async function writeLog(entries: BroadcastLogEntry[]): Promise<void> {
  const json = JSON.stringify(entries.slice(0, MAX_ENTRIES), null, 2);
  if (blobStorageEnabled()) {
    await blobWriteText(LOG_PATH, json);
    return;
  }
  const { writeBroadcastLogFs } = await import("./broadcastLogStoreFs.js");
  await writeBroadcastLogFs(json);
}

export async function getBroadcastLog(limit = 50): Promise<BroadcastLogEntry[]> {
  const entries = await readLog();
  return entries.slice(0, limit);
}

export async function logStreamBreakPlay(track: StreamTrack): Promise<void> {
  const kind = track.kind;
  if (kind !== "campaign" && kind !== "announcement") return;

  const entries = await readLog();
  const last = entries[0];
  if (last?.sourceId && last.sourceId === track.sourceId && last.kind === kind) {
    const age = Date.now() - Date.parse(last.playedAt);
    if (age < 15_000) return;
  }

  const entry: BroadcastLogEntry = {
    id: crypto.randomUUID(),
    kind,
    sourceId: track.sourceId ?? track.id,
    title: track.title,
    subtitle: track.artist,
    playedAt: new Date().toISOString(),
  };

  entries.unshift(entry);
  await writeLog(entries);
}
