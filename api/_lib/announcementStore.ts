import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import {
  blobReadBuffer,
  blobReadText,
  blobStorageEnabled,
  blobWriteBuffer,
  blobWriteText,
} from "./blobStore.js";

export type StoredAnnouncement = {
  id: string;
  title: string;
  /** Verejná URL alebo cesta k API prehrávaču */
  url: string;
  duration?: string;
  status: "pending" | "played" | "cancelled";
  priority: "normal" | "urgent";
  playAt: string;
  createdAt: string;
  createdBy: string;
  playedAt?: string;
  playedBy?: string;
};

export type AnnouncementQueue = {
  announcements: StoredAnnouncement[];
  updatedAt: string;
};

const QUEUE_BLOB_PATH = "announcements/queue.json";

function dataRoot(): string {
  return process.env.COMPLIANCE_DATA_DIR ?? path.join(process.cwd(), "data");
}

function queuePath(): string {
  return path.join(dataRoot(), "announcements", "queue.json");
}

function audioPath(id: string): string {
  return path.join(dataRoot(), "announcements", "audio", `${id}.mp3`);
}

function announcementAudioBlobPath(id: string): string {
  return `announcements/audio/${id}.mp3`;
}

export function newAnnouncementId(): string {
  return crypto.randomUUID();
}

async function readQueue(): Promise<AnnouncementQueue> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(QUEUE_BLOB_PATH);
    if (!raw) return { announcements: [], updatedAt: new Date().toISOString() };
    try {
      return JSON.parse(raw) as AnnouncementQueue;
    } catch {
      return { announcements: [], updatedAt: new Date().toISOString() };
    }
  }

  try {
    const raw = await fs.readFile(queuePath(), "utf8");
    return JSON.parse(raw) as AnnouncementQueue;
  } catch {
    return { announcements: [], updatedAt: new Date().toISOString() };
  }
}

async function writeQueue(queue: AnnouncementQueue): Promise<void> {
  const payload = { ...queue, updatedAt: new Date().toISOString() };
  const json = JSON.stringify(payload, null, 2);

  if (blobStorageEnabled()) {
    await blobWriteText(QUEUE_BLOB_PATH, json);
    return;
  }

  await fs.mkdir(path.dirname(queuePath()), { recursive: true });
  await fs.writeFile(queuePath(), json, "utf8");
}

export async function listAnnouncements(): Promise<StoredAnnouncement[]> {
  const queue = await readQueue();
  return queue.announcements.sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

export async function addAnnouncement(
  item: StoredAnnouncement,
): Promise<StoredAnnouncement> {
  const queue = await readQueue();
  queue.announcements = [item, ...queue.announcements].slice(0, 200);
  await writeQueue(queue);
  return item;
}

export async function updateAnnouncement(
  id: string,
  patch: Partial<StoredAnnouncement>,
): Promise<StoredAnnouncement | null> {
  const queue = await readQueue();
  let updated: StoredAnnouncement | null = null;
  queue.announcements = queue.announcements.map((a) => {
    if (a.id !== id) return a;
    updated = { ...a, ...patch };
    return updated;
  });
  if (!updated) return null;
  await writeQueue(queue);
  return updated;
}

export async function getDueAnnouncement(
  now = new Date(),
): Promise<StoredAnnouncement | null> {
  const queue = await readQueue();
  const due = queue.announcements
    .filter(
      (a) =>
        a.status === "pending" && Date.parse(a.playAt) <= now.getTime(),
    )
    .sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority === "urgent" ? -1 : 1;
      }
      return Date.parse(a.playAt) - Date.parse(b.playAt);
    });
  return due[0] ?? null;
}

export async function writeAnnouncementAudio(
  id: string,
  buffer: Buffer,
): Promise<string> {
  // Audio sa ukladá privately a servuje cez autorizovaný proxy endpoint,
  // nie cez verejnú blob URL (store je private).
  if (blobStorageEnabled()) {
    await blobWriteBuffer(announcementAudioBlobPath(id), buffer, "audio/mpeg");
    return `/api/announcements-audio?id=${encodeURIComponent(id)}`;
  }

  const filePath = audioPath(id);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, new Uint8Array(buffer));
  return `/api/announcements-audio?id=${encodeURIComponent(id)}`;
}

export async function readAnnouncementAudio(id: string): Promise<Buffer | null> {
  if (blobStorageEnabled()) {
    return blobReadBuffer(announcementAudioBlobPath(id));
  }
  try {
    return await fs.readFile(audioPath(id));
  } catch {
    return null;
  }
}
