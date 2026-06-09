import { getAuthToken } from "./auth";

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export type SpotifyPlaylistSummary = {
  id: string;
  name: string;
  description: string;
  trackCount: number;
  imageUrl: string | null;
};

export type SpotifyPlaylistDetail = SpotifyPlaylistSummary & {
  ownerName: string | null;
};

export type SpotifyTrackSummary = {
  id: string;
  uri: string;
  name: string;
  artists: string;
  artistId?: string | null;
  album: string;
  durationMs: number;
  imageUrl: string | null;
};

export type SpotifyAlbumSummary = {
  id: string;
  name: string;
  artists: string;
  imageUrl: string | null;
  trackCount: number;
  releaseDate: string | null;
};

export type SpotifyArtistSummary = {
  id: string;
  name: string;
  imageUrl: string | null;
  genres: string[];
};

export type SpotifySearchResults = {
  tracks: SpotifyTrackSummary[];
  artists: SpotifyArtistSummary[];
  albums: SpotifyAlbumSummary[];
};

export type PaginatedAlbums = {
  albums: SpotifyAlbumSummary[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number;
};

export type PaginatedPlaylists = {
  playlists: SpotifyPlaylistSummary[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number;
};

export type PaginatedTracks = {
  tracks: SpotifyTrackSummary[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number;
};

export async function fetchSpotifyConfig(): Promise<{ configured: boolean }> {
  const res = await fetch("/api/spotify?mode=config");
  if (!res.ok) return { configured: false };
  return (await res.json()) as { configured: boolean };
}

export async function fetchSpotifyStatus(): Promise<{
  linked: boolean;
  displayName: string | null;
}> {
  const res = await fetch("/api/spotify?mode=status", { headers: authHeaders() });
  if (!res.ok) return { linked: false, displayName: null };
  return (await res.json()) as { linked: boolean; displayName: string | null };
}

export async function fetchSpotifyAuthUrl(): Promise<string> {
  const res = await fetch("/api/spotify?mode=auth-url", { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok) throw new Error(data.error ?? "Spotify prihlásenie zlyhalo");
  if (!data.url) throw new Error("Neplatná odpoveď servera");
  return data.url;
}

export async function fetchSpotifyAccessToken(): Promise<string> {
  const res = await fetch("/api/spotify?mode=token", { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as {
    accessToken?: string;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Spotify token zlyhalo");
  if (!data.accessToken) throw new Error("Chýba access token");
  return data.accessToken;
}

export async function fetchSpotifyPlaylists(
  offset = 0,
  limit = 20,
): Promise<PaginatedPlaylists> {
  const params = new URLSearchParams({
    mode: "playlists",
    offset: String(offset),
    limit: String(limit),
  });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as PaginatedPlaylists & {
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Načítanie playlistov zlyhalo");
  return {
    playlists: data.playlists ?? [],
    total: data.total ?? 0,
    offset: data.offset ?? offset,
    limit: data.limit ?? limit,
    hasMore: Boolean(data.hasMore),
    nextOffset: data.nextOffset ?? offset,
  };
}

export async function fetchSpotifyPlaylistDetail(
  playlistId: string,
): Promise<SpotifyPlaylistDetail> {
  const params = new URLSearchParams({ mode: "playlist-detail", playlistId });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as SpotifyPlaylistDetail & {
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Načítanie playlistu zlyhalo");
  return data;
}

export async function fetchSpotifyPlaylistTracks(
  playlistId: string,
  offset = 0,
  limit = 50,
): Promise<PaginatedTracks> {
  const params = new URLSearchParams({
    mode: "playlist-tracks",
    playlistId,
    offset: String(offset),
    limit: String(limit),
  });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as PaginatedTracks & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Načítanie skladieb zlyhalo");
  return {
    tracks: data.tracks ?? [],
    total: data.total ?? 0,
    offset: data.offset ?? offset,
    limit: data.limit ?? limit,
    hasMore: Boolean(data.hasMore),
    nextOffset: data.nextOffset ?? offset,
  };
}

export async function searchSpotify(query: string, limit = 8): Promise<SpotifySearchResults> {
  const params = new URLSearchParams({ mode: "search", q: query, limit: String(limit) });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as SpotifySearchResults & {
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Vyhľadávanie zlyhalo");
  return {
    tracks: data.tracks ?? [],
    artists: data.artists ?? [],
    albums: data.albums ?? [],
  };
}

export async function fetchSpotifyLikedTracks(
  offset = 0,
  limit = 50,
): Promise<PaginatedTracks> {
  const params = new URLSearchParams({
    mode: "liked-tracks",
    offset: String(offset),
    limit: String(limit),
  });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as PaginatedTracks & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Načítanie obľúbených zlyhalo");
  return {
    tracks: data.tracks ?? [],
    total: data.total ?? 0,
    offset: data.offset ?? offset,
    limit: data.limit ?? limit,
    hasMore: Boolean(data.hasMore),
    nextOffset: data.nextOffset ?? offset,
  };
}

export async function fetchSpotifySavedAlbums(
  offset = 0,
  limit = 20,
): Promise<PaginatedAlbums> {
  const params = new URLSearchParams({
    mode: "saved-albums",
    offset: String(offset),
    limit: String(limit),
  });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as PaginatedAlbums & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Načítanie albumov zlyhalo");
  return {
    albums: data.albums ?? [],
    total: data.total ?? 0,
    offset: data.offset ?? offset,
    limit: data.limit ?? limit,
    hasMore: Boolean(data.hasMore),
    nextOffset: data.nextOffset ?? offset,
  };
}

export async function fetchSpotifyAlbumTracks(
  albumId: string,
  offset = 0,
  limit = 50,
): Promise<PaginatedTracks> {
  const params = new URLSearchParams({
    mode: "album-tracks",
    albumId,
    offset: String(offset),
    limit: String(limit),
  });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as PaginatedTracks & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Načítanie skladieb albumu zlyhalo");
  return {
    tracks: data.tracks ?? [],
    total: data.total ?? 0,
    offset: data.offset ?? offset,
    limit: data.limit ?? limit,
    hasMore: Boolean(data.hasMore),
    nextOffset: data.nextOffset ?? offset,
  };
}

export async function fetchSpotifyArtistTopTracks(
  artistId: string,
): Promise<SpotifyTrackSummary[]> {
  const params = new URLSearchParams({ mode: "artist-top-tracks", artistId });
  const res = await fetch(`/api/spotify?${params}`, { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as {
    tracks?: SpotifyTrackSummary[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Načítanie top skladieb zlyhalo");
  return data.tracks ?? [];
}

export async function disconnectSpotify(): Promise<void> {
  const res = await fetch("/api/spotify", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "disconnect" }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Odpojenie zlyhalo");
}

export async function playSpotifyPlaylist(
  playlistId: string,
  deviceId: string,
  trackOffset?: number,
): Promise<void> {
  const token = await fetchSpotifyAccessToken();
  const body: { context_uri: string; offset?: { position: number } } = {
    context_uri: `spotify:playlist:${playlistId}`,
  };
  if (trackOffset !== undefined) {
    body.offset = { position: trackOffset };
  }
  const res = await fetch(
    `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  if (res.status !== 204 && !res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message ?? "Spustenie playlistu zlyhalo");
  }
}

export async function playSpotifyTrack(trackUri: string, deviceId: string): Promise<void> {
  const token = await fetchSpotifyAccessToken();
  const res = await fetch(
    `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ uris: [trackUri] }),
    },
  );
  if (res.status !== 204 && !res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message ?? "Spustenie skladby zlyhalo");
  }
}

async function spotifyPlayerCommand(
  path: string,
  method: "PUT" | "POST",
  errorMessage: string,
  body?: unknown,
): Promise<void> {
  const token = await fetchSpotifyAccessToken();
  const res = await fetch(`https://api.spotify.com/v1/me/player${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (res.status !== 204 && !res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message ?? errorMessage);
  }
}

export async function addSpotifyTrackToQueue(
  trackUri: string,
  deviceId: string,
): Promise<void> {
  const params = new URLSearchParams({ uri: trackUri, device_id: deviceId });
  await spotifyPlayerCommand(
    `/queue?${params}`,
    "POST",
    "Pridanie do fronty zlyhalo",
  );
}

export async function playSpotifyUris(
  uris: string[],
  deviceId: string,
  startIndex = 0,
): Promise<void> {
  const params = new URLSearchParams({ device_id: deviceId });
  await spotifyPlayerCommand(
    `/play?${params}`,
    "PUT",
    "Spustenie skladieb zlyhalo",
    startIndex > 0 ? { uris, offset: { position: startIndex } } : { uris },
  );
}

export async function playSpotifyAlbum(
  albumId: string,
  deviceId: string,
  trackOffset?: number,
): Promise<void> {
  const params = new URLSearchParams({ device_id: deviceId });
  const body: { context_uri: string; offset?: { position: number } } = {
    context_uri: `spotify:album:${albumId}`,
  };
  if (trackOffset !== undefined) {
    body.offset = { position: trackOffset };
  }
  await spotifyPlayerCommand(`/play?${params}`, "PUT", "Spustenie albumu zlyhalo", body);
}

export async function setSpotifyShuffle(
  enabled: boolean,
  deviceId: string,
): Promise<void> {
  const params = new URLSearchParams({
    state: String(enabled),
    device_id: deviceId,
  });
  await spotifyPlayerCommand(`/shuffle?${params}`, "PUT", "Prepnutie shuffle zlyhalo");
}

export type SpotifyRepeatMode = "off" | "context" | "track";

export async function setSpotifyRepeat(
  mode: SpotifyRepeatMode,
  deviceId: string,
): Promise<void> {
  const params = new URLSearchParams({ state: mode, device_id: deviceId });
  await spotifyPlayerCommand(`/repeat?${params}`, "PUT", "Prepnutie opakovania zlyhalo");
}

export function formatSpotifyDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}
