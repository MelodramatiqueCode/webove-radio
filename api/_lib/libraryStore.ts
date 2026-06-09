import crypto from "crypto";
import {
  blobReadBuffer,
  blobReadText,
  blobStorageEnabled,
  blobWriteBuffer,
  blobWriteText,
} from "./blobStore.js";
import type { CampaignSchedule } from "./campaignSchedule.js";

export type StoredTrack = {
  id: string;
  title: string;
  artist: string;
  duration: string;
  url: string;
  fileName?: string;
  uploadedAt: string;
  uploadedBy: string;
};

export type StoredPlaylist = {
  id: string;
  name: string;
  description: string;
  color: string;
  ownerId: string;
  tracks: Array<{
    id: string;
    title: string;
    artist: string;
    duration: string;
    url: string;
  }>;
  schedule?: CampaignSchedule;
};

function safeUserId(userId: string): string {
  return userId.replace(/[^a-z0-9_-]/gi, "");
}

function tracksPath(userId: string): { blob: string; fs: string } {
  const safe = safeUserId(userId);
  return {
    blob: `library/users/${safe}/tracks.json`,
    fs: `users/${safe}/tracks.json`,
  };
}

function playlistsPath(userId: string): { blob: string; fs: string } {
  const safe = safeUserId(userId);
  return {
    blob: `library/users/${safe}/playlists.json`,
    fs: `users/${safe}/playlists.json`,
  };
}

async function readJson<T>(blobPath: string, fsPath: string, fallback: T): Promise<T> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(blobPath);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  const { readLibraryFs } = await import("./libraryStoreFs.js");
  const data = await readLibraryFs(fsPath);
  if (data === null) return fallback;
  try {
    return JSON.parse(data) as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(blobPath: string, fsPath: string, data: T): Promise<void> {
  const json = JSON.stringify(data, null, 2);
  if (blobStorageEnabled()) {
    await blobWriteText(blobPath, json);
    return;
  }
  const { writeLibraryFs } = await import("./libraryStoreFs.js");
  await writeLibraryFs(fsPath, json);
}

export async function getStoredTracks(userId: string): Promise<StoredTrack[]> {
  const paths = tracksPath(userId);
  return readJson<StoredTrack[]>(paths.blob, paths.fs, []);
}

export async function saveStoredTracks(userId: string, tracks: StoredTrack[]): Promise<void> {
  const paths = tracksPath(userId);
  await writeJson(paths.blob, paths.fs, tracks.slice(0, 500));
}

export async function addStoredTrack(userId: string, track: StoredTrack): Promise<void> {
  const tracks = await getStoredTracks(userId);
  tracks.unshift(track);
  await saveStoredTracks(userId, tracks);
}

export async function removeStoredTrack(userId: string, id: string): Promise<boolean> {
  const tracks = await getStoredTracks(userId);
  const next = tracks.filter((t) => t.id !== id);
  if (next.length === tracks.length) return false;
  await saveStoredTracks(userId, next);
  await deleteTrackAudio(userId, id);
  return true;
}

export async function getCustomPlaylists(userId: string): Promise<StoredPlaylist[]> {
  const paths = playlistsPath(userId);
  return readJson<StoredPlaylist[]>(paths.blob, paths.fs, []);
}

export async function saveCustomPlaylists(
  userId: string,
  playlists: StoredPlaylist[],
): Promise<void> {
  const paths = playlistsPath(userId);
  await writeJson(paths.blob, paths.fs, playlists.slice(0, 100));
}

export async function removeCustomPlaylist(
  userId: string,
  id: string,
): Promise<boolean> {
  const playlists = await getCustomPlaylists(userId);
  const next = playlists.filter((p) => p.id !== id);
  if (next.length === playlists.length) return false;
  await saveCustomPlaylists(userId, next);
  return true;
}

function trackAudioBlobPath(userId: string, id: string): string {
  return `library/users/${safeUserId(userId)}/tracks/${id}.mp3`;
}

function trackAudioProxyUrl(userId: string, id: string): string {
  return `/api/library-track?id=${encodeURIComponent(id)}&user=${encodeURIComponent(userId)}`;
}

export async function writeTrackAudio(
  userId: string,
  id: string,
  buffer: Buffer,
): Promise<string> {
  // Audio sa ukladá privately (rovnako ako ostatné dáta v storaei) a servuje
  // sa cez autorizovaný /api/library-track endpoint, nie cez verejnú blob URL.
  if (blobStorageEnabled()) {
    await blobWriteBuffer(trackAudioBlobPath(userId, id), buffer, "audio/mpeg");
    return trackAudioProxyUrl(userId, id);
  }
  const { writeTrackFs } = await import("./libraryStoreFs.js");
  await writeTrackFs(`${safeUserId(userId)}/${id}`, buffer);
  return trackAudioProxyUrl(userId, id);
}

export async function readTrackAudio(userId: string, id: string): Promise<Buffer | null> {
  if (blobStorageEnabled()) {
    return blobReadBuffer(trackAudioBlobPath(userId, id));
  }
  const { readTrackFs } = await import("./libraryStoreFs.js");
  return readTrackFs(`${safeUserId(userId)}/${id}`);
}

export async function deleteTrackAudio(userId: string, id: string): Promise<void> {
  if (blobStorageEnabled()) {
    try {
      const { del } = await import("@vercel/blob");
      await del(trackAudioBlobPath(userId, id));
    } catch {
      /* už neexistuje alebo sa nepodarilo zmazať — metadáta sú primárne */
    }
    return;
  }
  const { deleteTrackFs } = await import("./libraryStoreFs.js");
  await deleteTrackFs(`${safeUserId(userId)}/${id}`);
}

function tempUploadPrefix(userId: string): string {
  return `library/users/${safeUserId(userId)}/tmp/`;
}

/**
 * Vydá krátkodobý klientský token na priamy upload do dočasného privátneho
 * blobu — obíde 4.5 MB limit na telo serverless funkcie. Token je scoped len
 * na túto jednu cestu a iba na audio/mpeg.
 */
export async function mintTrackUploadToken(
  userId: string,
): Promise<{ token: string; tmpPathname: string; id: string }> {
  const id = crypto.randomUUID();
  const tmpPathname = `${tempUploadPrefix(userId)}${id}.mp3`;
  const { generateClientTokenFromReadWriteToken } = await import("@vercel/blob/client");
  const token = await generateClientTokenFromReadWriteToken({
    token: process.env.BLOB_READ_WRITE_TOKEN!,
    pathname: tmpPathname,
    addRandomSuffix: false,
    allowOverwrite: true,
    maximumSizeInBytes: 25 * 1024 * 1024,
    allowedContentTypes: ["audio/mpeg"],
    validUntil: Date.now() + 10 * 60 * 1000,
  });
  return { token, tmpPathname, id };
}

/** Overí, že dočasná cesta patrí danému používateľovi (proti zneoprávnenému prístupu). */
export function isOwnTempUploadPath(userId: string, tmpPathname: string): boolean {
  return tmpPathname.startsWith(tempUploadPrefix(userId)) && tmpPathname.endsWith(".mp3");
}

export async function readTempUploadAudio(tmpPathname: string): Promise<Buffer | null> {
  return blobReadBuffer(tmpPathname);
}

export async function deleteTempUploadAudio(tmpPathname: string): Promise<void> {
  try {
    const { del } = await import("@vercel/blob");
    await del(tmpPathname);
  } catch {
    /* dočasný súbor sa po expirácii aj tak vyčistí */
  }
}
