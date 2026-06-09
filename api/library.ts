import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "crypto";
import { parseBody, requireAuth } from "./_lib/sessionAuth.js";
import {
  addStoredTrack,
  deleteTempUploadAudio,
  getCustomPlaylists,
  getStoredTracks,
  isOwnTempUploadPath,
  mintTrackUploadToken,
  readTempUploadAudio,
  removeCustomPlaylist,
  removeStoredTrack,
  saveCustomPlaylists,
  writeTrackAudio,
  type StoredPlaylist,
  type StoredTrack,
} from "./_lib/libraryStore.js";
import { normalizeUploadedMp3, SPOTIFY_NORMALIZE_ERROR } from "./_lib/normalizeUploadAudio.js";
import { probeMp3DurationLabel } from "./_lib/audioNormalize.js";

function parseDurationLabel(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    const userId = session.userId;

    if (req.method === "GET") {
      const mode = typeof req.query.mode === "string" ? req.query.mode : "tracks";
      if (mode === "playlists") {
        const playlists = await getCustomPlaylists(userId);
        return res.status(200).json({ playlists });
      }
      const tracks = await getStoredTracks(userId);
      return res.status(200).json({ tracks });
    }

    if (req.method === "POST") {
      const body = parseBody<{
        action?: string;
        title?: string;
        artist?: string;
        duration?: string;
        dataBase64?: string;
        fileName?: string;
        tmpPathname?: string;
        id?: string;
        playlist?: StoredPlaylist;
        trackIds?: string[];
        playlistName?: string;
      }>(req.body);

      // Krok 1: vydaj klientský token na priamy upload do dočasného blobu.
      if (body.action === "upload-token") {
        if (!process.env.BLOB_READ_WRITE_TOKEN) {
          return res.status(503).json({ error: "Úložisko nie je nakonfigurované" });
        }
        const minted = await mintTrackUploadToken(userId);
        return res.status(200).json(minted);
      }

      // Krok 2: stiahni dočasný blob, znormalizuj, ulož finálny, dočasný zmaž.
      if (body.action === "finalize-upload") {
        const title = body.title?.trim();
        const artist = body.artist?.trim() || "Neznámy";
        const tmpPathname = body.tmpPathname;
        const id = body.id;
        if (!title) {
          return res.status(400).json({ error: "Zadajte názov skladby" });
        }
        if (!tmpPathname || !id || !isOwnTempUploadPath(userId, tmpPathname)) {
          return res.status(400).json({ error: "Neplatný upload" });
        }

        const raw = await readTempUploadAudio(tmpPathname);
        if (!raw) {
          return res.status(404).json({ error: "Nahraný súbor sa nenašiel" });
        }

        let normalizedBuffer: Buffer;
        try {
          normalizedBuffer = await normalizeUploadedMp3(raw);
        } catch (normErr) {
          console.error("normalize error", normErr);
          await deleteTempUploadAudio(tmpPathname);
          return res.status(422).json({ error: SPOTIFY_NORMALIZE_ERROR });
        }

        const url = await writeTrackAudio(userId, id, normalizedBuffer);
        await deleteTempUploadAudio(tmpPathname);

        const duration =
          (await probeMp3DurationLabel(normalizedBuffer)) ??
          body.duration?.trim() ??
          parseDurationLabel(normalizedBuffer.byteLength / 16000);

        const track: StoredTrack = {
          id,
          title,
          artist,
          duration,
          url,
          fileName: body.fileName ?? `${id}.mp3`,
          uploadedAt: new Date().toISOString(),
          uploadedBy: userId,
        };

        await addStoredTrack(userId, track);
        return res.status(200).json({ track });
      }

      if (body.action === "save-playlist") {
        const playlist = body.playlist;
        if (!playlist?.id?.trim() || !playlist.name?.trim()) {
          return res.status(400).json({ error: "Neplatný playlist" });
        }
        const playlists = await getCustomPlaylists(userId);
        const normalized: StoredPlaylist = {
          id: playlist.id.trim(),
          name: playlist.name.trim(),
          description: playlist.description?.trim() ?? "",
          color: playlist.color?.trim() || "#7c3aed",
          ownerId: userId,
          tracks: (playlist.tracks ?? []).map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            duration: t.duration,
            url: t.url,
          })),
          schedule: playlist.schedule,
        };
        const idx = playlists.findIndex((p) => p.id === normalized.id);
        if (idx >= 0) playlists[idx] = normalized;
        else playlists.unshift(normalized);
        await saveCustomPlaylists(userId, playlists);
        return res.status(200).json({ playlist: normalized });
      }

      if (body.action === "quick-playlist") {
        const name = body.playlistName?.trim() || "Môj mix";
        const trackIds = body.trackIds ?? [];
        const tracks = await getStoredTracks(userId);
        const selected = trackIds
          .map((id) => tracks.find((t) => t.id === id))
          .filter((t): t is StoredTrack => Boolean(t))
          .map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            duration: t.duration,
            url: t.url,
          }));
        if (selected.length === 0) {
          return res.status(400).json({ error: "Vyberte aspoň jednu skladbu" });
        }
        const playlist: StoredPlaylist = {
          id: `my-${userId}-${Date.now().toString(36)}`,
          name,
          description: "Osobný playlist",
          color: "#7c3aed",
          ownerId: userId,
          tracks: selected,
        };
        const playlists = await getCustomPlaylists(userId);
        playlists.unshift(playlist);
        await saveCustomPlaylists(userId, playlists);
        return res.status(200).json({ playlist });
      }

      const title = body.title?.trim();
      const artist = body.artist?.trim() || "Neznámy";
      if (!title) {
        return res.status(400).json({ error: "Zadajte názov skladby" });
      }
      if (!body.dataBase64) {
        return res.status(400).json({ error: "Chýba audio súbor" });
      }

      const buffer = Buffer.from(body.dataBase64, "base64");
      if (buffer.byteLength > 20 * 1024 * 1024) {
        return res.status(413).json({ error: "Súbor je príliš veľký (max 20 MB)" });
      }

      let normalizedBuffer: Buffer;
      try {
        normalizedBuffer = await normalizeUploadedMp3(buffer);
      } catch (normErr) {
        console.error("normalize error", normErr);
        return res.status(422).json({ error: SPOTIFY_NORMALIZE_ERROR });
      }

      const id = crypto.randomUUID();
      const url = await writeTrackAudio(userId, id, normalizedBuffer);
      const duration =
        (await probeMp3DurationLabel(normalizedBuffer)) ??
        body.duration?.trim() ??
        parseDurationLabel(normalizedBuffer.byteLength / 16000);

      const track: StoredTrack = {
        id,
        title,
        artist,
        duration,
        url,
        fileName: body.fileName ?? `${id}.mp3`,
        uploadedAt: new Date().toISOString(),
        uploadedBy: userId,
      };

      await addStoredTrack(userId, track);
      return res.status(200).json({ track });
    }

    if (req.method === "DELETE") {
      const id = typeof req.query.id === "string" ? req.query.id : "";
      if (!id) return res.status(400).json({ error: "Chýba id" });
      if (req.query.type === "playlist") {
        const removed = await removeCustomPlaylist(userId, id);
        if (!removed) return res.status(404).json({ error: "Playlist neexistuje" });
        return res.status(200).json({ ok: true });
      }
      const removed = await removeStoredTrack(userId, id);
      if (!removed) return res.status(404).json({ error: "Skladba neexistuje" });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("library error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
