import { deviceHeaders } from "./deviceStorage";
import type { PlayEvent, PlayEventSource } from "../types";

const QUEUE_KEY = "webove-radio:playEventQueue";

export function readPlayEventQueue(): PlayEvent[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlayEvent[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePlayEventQueue(events: PlayEvent[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(events.slice(-2000)));
  } catch {
    /* ignore */
  }
}

export function enqueuePlayEvent(
  event: Omit<PlayEvent, "id"> & { id?: string },
): PlayEvent[] {
  const full: PlayEvent = {
    ...event,
    id: event.id ?? crypto.randomUUID(),
  };
  const merged = [...readPlayEventQueue(), full];
  writePlayEventQueue(merged);
  return merged;
}

export async function flushPlayEventQueue(): Promise<boolean> {
  const queue = readPlayEventQueue();
  if (queue.length === 0) return true;

  const device = deviceHeaders();
  if (!device["X-Device-Token"]) return false;
  const headers: Record<string, string> = {
    ...device,
    "Content-Type": "application/json",
  };

  try {
    const res = await fetch("/api/network-play-events", {
      method: "POST",
      headers,
      body: JSON.stringify({ events: queue }),
    });
    if (!res.ok) return false;
    writePlayEventQueue([]);
    return true;
  } catch {
    return false;
  }
}

export function logCampaignPlayEvent(input: {
  deviceId: string;
  venueId: string;
  campaignId: string;
  campaignTitle: string;
  client: string;
  durationMs?: number;
  completed: boolean;
  source: PlayEventSource;
  startedAt: string;
}): void {
  enqueuePlayEvent({
    deviceId: input.deviceId,
    venueId: input.venueId,
    campaignId: input.campaignId,
    campaignTitle: input.campaignTitle,
    client: input.client,
    startedAt: input.startedAt,
    endedAt: new Date().toISOString(),
    durationMs: input.durationMs,
    completed: input.completed,
    source: input.source,
  });
  void flushPlayEventQueue();
}
