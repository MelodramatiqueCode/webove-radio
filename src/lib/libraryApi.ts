import { put } from "@vercel/blob/client";
import { getAuthToken } from "./auth";
import type { Playlist, Track } from "../types";

export type LibraryTrack = Track & {
  uploadedAt?: string;
  uploadedBy?: string;
  fileName?: string;
};

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export async function fetchLibraryTracks(): Promise<LibraryTrack[]> {
  const res = await fetch("/api/library?mode=tracks", { headers: authHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as { tracks?: LibraryTrack[] };
  return data.tracks ?? [];
}

export async function fetchCustomPlaylists(): Promise<Playlist[]> {
  const res = await fetch("/api/library?mode=playlists", { headers: authHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    playlists?: Array<Playlist & { ownerId?: string }>;
  };
  return (data.playlists ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    color: p.color,
    tracks: p.tracks,
    ownerId: p.ownerId,
  }));
}

export async function uploadLibraryTrack(input: {
  title: string;
  artist?: string;
  duration?: string;
  file: File;
}): Promise<LibraryTrack> {
  // 1) Vyžiadaj si od servera krátkodobý token na priamy upload do blobu.
  //    (Súbor neposielame cez serverless funkciu — obíde sa 4.5 MB limit.)
  const tokenRes = await fetch("/api/library", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "upload-token", fileName: input.file.name }),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    token?: string;
    tmpPathname?: string;
    id?: string;
    error?: string;
  };
  if (!tokenRes.ok || !tokenData.token || !tokenData.tmpPathname || !tokenData.id) {
    throw new Error(tokenData.error ?? "Upload zlyhal");
  }

  // 2) Nahraj súbor priamo do Blobu (z prehliadača) do dočasnej privátnej cesty.
  await put(tokenData.tmpPathname, input.file, {
    access: "private",
    token: tokenData.token,
    contentType: "audio/mpeg",
  });

  // 3) Server stiahne dočasný blob, znormalizuje a uloží finálnu skladbu.
  const finRes = await fetch("/api/library", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      action: "finalize-upload",
      tmpPathname: tokenData.tmpPathname,
      id: tokenData.id,
      title: input.title,
      artist: input.artist,
      duration: input.duration,
      fileName: input.file.name,
    }),
  });
  const data = (await finRes.json().catch(() => ({}))) as {
    track?: LibraryTrack;
    error?: string;
  };
  if (!finRes.ok) {
    throw new Error(data.error ?? "Upload zlyhal");
  }
  if (!data.track) throw new Error("Neplatná odpoveď servera");
  return data.track;
}

export function titleFromFileName(fileName: string): string {
  return fileName
    .replace(/\.(mp3|mpeg|MP3|MPEG)$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
}

export type BulkUploadProgress = {
  done: number;
  total: number;
  fileName: string;
};

export type BulkUploadResult = {
  uploaded: LibraryTrack[];
  errors: Array<{ fileName: string; error: string }>;
};

export async function uploadLibraryTracksBulk(input: {
  files: File[];
  titles?: Record<string, string>;
  defaultArtist?: string;
  onProgress?: (progress: BulkUploadProgress) => void;
}): Promise<BulkUploadResult> {
  const uploaded: LibraryTrack[] = [];
  const errors: BulkUploadResult["errors"] = [];
  const total = input.files.length;

  for (let i = 0; i < input.files.length; i++) {
    const file = input.files[i]!;
    input.onProgress?.({ done: i, total, fileName: file.name });
    const title =
      input.titles?.[file.name]?.trim() ||
      titleFromFileName(file.name) ||
      "Skladba";
    try {
      const track = await uploadLibraryTrack({
        title,
        artist: input.defaultArtist,
        file,
      });
      uploaded.push(track);
    } catch (err) {
      errors.push({
        fileName: file.name,
        error: err instanceof Error ? err.message : "Upload zlyhal",
      });
    }
  }

  input.onProgress?.({
    done: total,
    total,
    fileName: input.files[input.files.length - 1]?.name ?? "",
  });

  return { uploaded, errors };
}

export async function saveCustomPlaylist(playlist: Playlist): Promise<Playlist> {
  const res = await fetch("/api/library", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "save-playlist", playlist }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    playlist?: Playlist & { ownerId?: string };
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Uloženie zlyhalo");
  if (!data.playlist) throw new Error("Neplatná odpoveď servera");
  return { ...data.playlist, ownerId: data.playlist.ownerId };
}

export async function createQuickPlaylist(input: {
  trackIds: string[];
  name?: string;
}): Promise<Playlist> {
  const res = await fetch("/api/library", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      action: "quick-playlist",
      trackIds: input.trackIds,
      playlistName: input.name,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    playlist?: Playlist & { ownerId?: string };
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Vytvorenie playlistu zlyhalo");
  if (!data.playlist) throw new Error("Neplatná odpoveď");
  return { ...data.playlist, ownerId: data.playlist.ownerId };
}

export async function deleteLibraryTrack(id: string): Promise<void> {
  const res = await fetch(`/api/library?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Zmazanie zlyhalo");
}

export async function deleteCustomPlaylist(id: string): Promise<void> {
  const res = await fetch(
    `/api/library?type=playlist&id=${encodeURIComponent(id)}`,
    { method: "DELETE", headers: authHeaders() },
  );
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Zmazanie playlistu zlyhalo");
}

export function mergePlaylists(staticPlaylists: Playlist[], customPlaylists: Playlist[]): Playlist[] {
  const map = new Map<string, Playlist>();
  for (const p of staticPlaylists) map.set(p.id, p);
  for (const p of customPlaylists) map.set(p.id, p);
  return [...map.values()];
}

export function isPersonalPlaylist(playlist: Playlist): boolean {
  return Boolean(playlist.ownerId) || playlist.id.startsWith("my-");
}
