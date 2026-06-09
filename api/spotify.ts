import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "./_lib/sessionAuth.js";
import {
  buildSpotifyAuthorizeUrl,
  refreshSpotifyAccessToken,
  signSpotifyLoginState,
  signSpotifyState,
  spotifyApiGet,
  spotifyConfigured,
} from "./_lib/spotifyOAuth.js";
import {
  clearSpotifySession,
  getSpotifySession,
  isSpotifySessionValid,
  saveSpotifySession,
} from "./_lib/spotifyStore.js";

type SpotifyPlaylistItem = {
  id: string;
  name: string;
  description: string | null;
  tracks?: { total: number } | null;
  images?: Array<{ url: string }> | null;
} | null;

type SpotifyTrackItem = {
  track: {
    id: string;
    uri: string;
    name: string;
    duration_ms: number;
    artists: Array<{ name: string }>;
    album: { name: string; images?: Array<{ url: string }> | null };
  } | null;
} | null;

type SpotifyFullTrack = {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: Array<{ id?: string; name: string }>;
  album: { name: string; images?: Array<{ url: string }> | null };
} | null;

type SpotifyAlbumItem = {
  id: string;
  name: string;
  artists: Array<{ name: string }>;
  images?: Array<{ url: string }> | null;
  total_tracks?: number;
  release_date?: string;
} | null;

type SpotifyArtistItem = {
  id: string;
  name: string;
  images?: Array<{ url: string }> | null;
  genres?: string[];
} | null;

function mapFullTrack(track: NonNullable<SpotifyFullTrack>) {
  return {
    id: track.id,
    uri: track.uri,
    name: track.name,
    artists: track.artists.map((a) => a.name).join(", "),
    artistId: track.artists[0]?.id ?? null,
    album: track.album.name,
    durationMs: track.duration_ms,
    imageUrl: track.album.images?.[0]?.url ?? null,
  };
}

function mapAlbum(album: NonNullable<SpotifyAlbumItem>) {
  return {
    id: album.id,
    name: album.name,
    artists: album.artists.map((a) => a.name).join(", "),
    imageUrl: album.images?.[0]?.url ?? null,
    trackCount: album.total_tracks ?? 0,
    releaseDate: album.release_date ?? null,
  };
}

function mapArtist(artist: NonNullable<SpotifyArtistItem>) {
  return {
    id: artist.id,
    name: artist.name,
    imageUrl: artist.images?.[0]?.url ?? null,
    genres: artist.genres?.slice(0, 3) ?? [],
  };
}

function mapPlaylistSummary(p: NonNullable<SpotifyPlaylistItem>) {
  return {
    id: p.id,
    name: p.name,
    description: p.description ?? "",
    trackCount: p.tracks?.total ?? 0,
    imageUrl: p.images?.[0]?.url ?? null,
  };
}

function mapPlaylistTrack(item: NonNullable<SpotifyTrackItem>) {
  const track = item.track;
  if (!track?.id) return null;
  return {
    id: track.id,
    uri: track.uri,
    name: track.name,
    artists: track.artists.map((a) => a.name).join(", "),
    album: track.album.name,
    durationMs: track.duration_ms,
    imageUrl: track.album.images?.[0]?.url ?? null,
  };
}

function parseOffset(value: unknown, fallback = 0): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseLimit(value: unknown, fallback: number, max: number): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, max);
}

async function accessTokenForUser(userId: string): Promise<string> {
  const session = await getSpotifySession(userId);
  if (!isSpotifySessionValid(session)) {
    throw new Error("Spotify účet nie je prepojený");
  }
  const tokens = await refreshSpotifyAccessToken(session.refreshToken);
  if (!tokens.access_token) {
    throw new Error(tokens.error_description ?? "Obnovenie Spotify tokenu zlyhalo");
  }
  if (tokens.refresh_token) {
    await saveSpotifySession(userId, {
      ...session,
      refreshToken: tokens.refresh_token,
      scope: tokens.scope ?? session.scope,
    });
  }
  return tokens.access_token;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const mode = typeof req.query.mode === "string" ? req.query.mode : "config";

    if (mode === "config") {
      return res.status(200).json({ configured: spotifyConfigured() });
    }

    if (!spotifyConfigured()) {
      return res.status(503).json({
        error: "Spotify nie je nakonfigurovaný (SPOTIFY_CLIENT_ID / SECRET)",
      });
    }

    if (req.method === "GET" && mode === "login-auth-url") {
      if (!process.env.AUTH_SECRET) {
        return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
      }
      const state = signSpotifyLoginState(process.env.AUTH_SECRET);
      return res.status(200).json({ url: buildSpotifyAuthorizeUrl(state) });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (req.method === "GET" && mode === "status") {
      const linked = await getSpotifySession(session.userId);
      return res.status(200).json({
        linked: isSpotifySessionValid(linked),
        displayName: linked?.displayName ?? null,
      });
    }

    if (req.method === "GET" && mode === "auth-url") {
      const state = signSpotifyState(session.userId, process.env.AUTH_SECRET);
      return res.status(200).json({ url: buildSpotifyAuthorizeUrl(state) });
    }

    if (req.method === "GET" && mode === "token") {
      const token = await accessTokenForUser(session.userId);
      return res.status(200).json({ accessToken: token });
    }

    if (req.method === "GET" && mode === "playlists") {
      const token = await accessTokenForUser(session.userId);
      const offset = parseOffset(req.query.offset);
      const limit = parseLimit(req.query.limit, 20, 50);
      const data = await spotifyApiGet<{
        items: SpotifyPlaylistItem[];
        total: number;
        limit: number;
        offset: number;
      }>(token, `/me/playlists?limit=${limit}&offset=${offset}`);
      const playlists = (data.items ?? [])
        .filter((p): p is NonNullable<SpotifyPlaylistItem> => Boolean(p))
        .map(mapPlaylistSummary);
      const nextOffset = offset + playlists.length;
      return res.status(200).json({
        playlists,
        total: data.total ?? playlists.length,
        offset: data.offset ?? offset,
        limit: data.limit ?? limit,
        hasMore: nextOffset < (data.total ?? nextOffset),
        nextOffset,
      });
    }

    if (req.method === "GET" && mode === "playlist-detail") {
      const playlistId = typeof req.query.playlistId === "string" ? req.query.playlistId.trim() : "";
      if (!playlistId) {
        return res.status(400).json({ error: "Chýba playlistId" });
      }
      const token = await accessTokenForUser(session.userId);
      const data = await spotifyApiGet<{
        id: string;
        name: string;
        description: string | null;
        tracks: { total: number };
        images?: Array<{ url: string }> | null;
        owner?: { display_name?: string | null };
      }>(token, `/playlists/${encodeURIComponent(playlistId)}`);
      return res.status(200).json({
        id: data.id,
        name: data.name,
        description: data.description ?? "",
        trackCount: data.tracks?.total ?? 0,
        imageUrl: data.images?.[0]?.url ?? null,
        ownerName: data.owner?.display_name ?? null,
      });
    }

    if (req.method === "GET" && mode === "playlist-tracks") {
      const playlistId = typeof req.query.playlistId === "string" ? req.query.playlistId.trim() : "";
      if (!playlistId) {
        return res.status(400).json({ error: "Chýba playlistId" });
      }
      const offset = parseOffset(req.query.offset);
      const limit = parseLimit(req.query.limit, 50, 100);
      const token = await accessTokenForUser(session.userId);
      const data = await spotifyApiGet<{
        items: SpotifyTrackItem[];
        total: number;
        limit: number;
        offset: number;
      }>(
        token,
        `/playlists/${encodeURIComponent(playlistId)}/tracks?limit=${limit}&offset=${offset}`,
      );
      const tracks = (data.items ?? [])
        .map((item) => (item ? mapPlaylistTrack(item) : null))
        .filter((t): t is NonNullable<ReturnType<typeof mapPlaylistTrack>> => Boolean(t));
      const nextOffset = offset + tracks.length;
      return res.status(200).json({
        tracks,
        total: data.total ?? tracks.length,
        offset: data.offset ?? offset,
        limit: data.limit ?? limit,
        hasMore: nextOffset < (data.total ?? nextOffset),
        nextOffset,
      });
    }

    if (req.method === "GET" && mode === "search") {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (!q) {
        return res.status(400).json({ error: "Chýba vyhľadávací výraz" });
      }
      const limit = parseLimit(req.query.limit, 8, 20);
      const token = await accessTokenForUser(session.userId);
      const params = new URLSearchParams({
        q,
        type: "track,artist,album",
        limit: String(limit),
        market: "from_token",
      });
      const data = await spotifyApiGet<{
        tracks?: { items: SpotifyFullTrack[] };
        artists?: { items: SpotifyArtistItem[] };
        albums?: { items: SpotifyAlbumItem[] };
      }>(token, `/search?${params}`);

      return res.status(200).json({
        tracks: (data.tracks?.items ?? [])
          .filter((t): t is NonNullable<SpotifyFullTrack> => Boolean(t?.id))
          .map(mapFullTrack),
        artists: (data.artists?.items ?? [])
          .filter((a): a is NonNullable<SpotifyArtistItem> => Boolean(a?.id))
          .map(mapArtist),
        albums: (data.albums?.items ?? [])
          .filter((a): a is NonNullable<SpotifyAlbumItem> => Boolean(a?.id))
          .map(mapAlbum),
      });
    }

    if (req.method === "GET" && mode === "liked-tracks") {
      const offset = parseOffset(req.query.offset);
      const limit = parseLimit(req.query.limit, 50, 50);
      const token = await accessTokenForUser(session.userId);
      const data = await spotifyApiGet<{
        items: Array<{ track: SpotifyFullTrack } | null>;
        total: number;
        limit: number;
        offset: number;
      }>(token, `/me/tracks?limit=${limit}&offset=${offset}&market=from_token`);
      const tracks = (data.items ?? [])
        .map((item) => item?.track)
        .filter((t): t is NonNullable<SpotifyFullTrack> => Boolean(t?.id))
        .map(mapFullTrack);
      const nextOffset = offset + (data.items?.length ?? 0);
      return res.status(200).json({
        tracks,
        total: data.total ?? tracks.length,
        offset: data.offset ?? offset,
        limit: data.limit ?? limit,
        hasMore: nextOffset < (data.total ?? nextOffset),
        nextOffset,
      });
    }

    if (req.method === "GET" && mode === "saved-albums") {
      const offset = parseOffset(req.query.offset);
      const limit = parseLimit(req.query.limit, 20, 50);
      const token = await accessTokenForUser(session.userId);
      const data = await spotifyApiGet<{
        items: Array<{ album: SpotifyAlbumItem } | null>;
        total: number;
        limit: number;
        offset: number;
      }>(token, `/me/albums?limit=${limit}&offset=${offset}&market=from_token`);
      const albums = (data.items ?? [])
        .map((item) => item?.album)
        .filter((a): a is NonNullable<SpotifyAlbumItem> => Boolean(a?.id))
        .map(mapAlbum);
      const nextOffset = offset + (data.items?.length ?? 0);
      return res.status(200).json({
        albums,
        total: data.total ?? albums.length,
        offset: data.offset ?? offset,
        limit: data.limit ?? limit,
        hasMore: nextOffset < (data.total ?? nextOffset),
        nextOffset,
      });
    }

    if (req.method === "GET" && mode === "album-tracks") {
      const albumId = typeof req.query.albumId === "string" ? req.query.albumId.trim() : "";
      if (!albumId) {
        return res.status(400).json({ error: "Chýba albumId" });
      }
      const offset = parseOffset(req.query.offset);
      const limit = parseLimit(req.query.limit, 50, 50);
      const token = await accessTokenForUser(session.userId);
      const data = await spotifyApiGet<{
        items: Array<{
          id: string;
          uri: string;
          name: string;
          duration_ms: number;
          artists: Array<{ id?: string; name: string }>;
        } | null>;
        total: number;
        limit: number;
        offset: number;
      }>(
        token,
        `/albums/${encodeURIComponent(albumId)}/tracks?limit=${limit}&offset=${offset}&market=from_token`,
      );
      // Album tracks endpoint nevracia obal — doplní ho klient z albumu
      const tracks = (data.items ?? [])
        .filter((t): t is NonNullable<(typeof data.items)[number]> => Boolean(t?.id))
        .map((t) => ({
          id: t.id,
          uri: t.uri,
          name: t.name,
          artists: t.artists.map((a) => a.name).join(", "),
          artistId: t.artists[0]?.id ?? null,
          album: "",
          durationMs: t.duration_ms,
          imageUrl: null,
        }));
      const nextOffset = offset + tracks.length;
      return res.status(200).json({
        tracks,
        total: data.total ?? tracks.length,
        offset: data.offset ?? offset,
        limit: data.limit ?? limit,
        hasMore: nextOffset < (data.total ?? nextOffset),
        nextOffset,
      });
    }

    if (req.method === "GET" && mode === "artist-top-tracks") {
      const artistId = typeof req.query.artistId === "string" ? req.query.artistId.trim() : "";
      if (!artistId) {
        return res.status(400).json({ error: "Chýba artistId" });
      }
      const token = await accessTokenForUser(session.userId);
      const data = await spotifyApiGet<{ tracks: SpotifyFullTrack[] }>(
        token,
        `/artists/${encodeURIComponent(artistId)}/top-tracks?market=from_token`,
      );
      const tracks = (data.tracks ?? [])
        .filter((t): t is NonNullable<SpotifyFullTrack> => Boolean(t?.id))
        .map(mapFullTrack);
      return res.status(200).json({ tracks });
    }

    if (req.method === "POST") {
      const body =
        typeof req.body === "object" && req.body
          ? (req.body as {
              action?: string;
              playlistId?: string;
              trackUri?: string;
              trackOffset?: number;
            })
          : {};

      if (body.action === "disconnect") {
        await clearSpotifySession(session.userId);
        return res.status(200).json({ ok: true });
      }

      if (body.action === "play-playlist") {
        const playlistId = body.playlistId?.trim() ?? "";
        if (!playlistId) {
          return res.status(400).json({ error: "Chýba playlistId" });
        }
        const trackOffset =
          typeof body.trackOffset === "number" && body.trackOffset >= 0
            ? body.trackOffset
            : undefined;
        const token = await accessTokenForUser(session.userId);
        const playBody: { context_uri: string; offset?: { position: number } } = {
          context_uri: `spotify:playlist:${playlistId}`,
        };
        if (trackOffset !== undefined) {
          playBody.offset = { position: trackOffset };
        }
        const playRes = await fetch("https://api.spotify.com/v1/me/player/play", {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(playBody),
        });
        if (playRes.status === 204 || playRes.ok) {
          return res.status(200).json({ ok: true });
        }
        const err = (await playRes.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        return res.status(playRes.status).json({
          error: err.error?.message ?? "Spustenie playlistu zlyhalo",
        });
      }

      if (body.action === "play-track") {
        const trackUri = body.trackUri?.trim() ?? "";
        if (!trackUri) {
          return res.status(400).json({ error: "Chýba trackUri" });
        }
        const token = await accessTokenForUser(session.userId);
        const playRes = await fetch("https://api.spotify.com/v1/me/player/play", {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ uris: [trackUri] }),
        });
        if (playRes.status === 204 || playRes.ok) {
          return res.status(200).json({ ok: true });
        }
        const err = (await playRes.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        return res.status(playRes.status).json({
          error: err.error?.message ?? "Spustenie skladby zlyhalo",
        });
      }
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("spotify api error", err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Chyba Spotify API",
    });
  }
}
