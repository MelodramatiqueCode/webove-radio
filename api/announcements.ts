import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  isStaffUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";
import {
  addAnnouncement,
  getDueAnnouncement,
  listAnnouncements,
  newAnnouncementId,
  updateAnnouncement,
  writeAnnouncementAudio,
  type StoredAnnouncement,
} from "./_lib/announcementStore.js";
import { injectAnnouncementIntoStream } from "./_lib/broadcastEngine.js";
import { logStreamBreakPlay } from "./_lib/broadcastLogStore.js";
import {
  normalizeUploadedMp3,
  SPOTIFY_NORMALIZE_ERROR,
} from "./_lib/normalizeUploadAudio.js";
import {
  getStreamStateRaw,
  isBreakTrack,
  saveStreamState,
} from "./_lib/streamStore.js";

function canManageAnnouncements(userId: string): boolean {
  return isStaffUserId(userId);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný", fallback: true });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (req.method === "GET") {
      const mode = typeof req.query.mode === "string" ? req.query.mode : "list";

      if (mode === "due") {
        const due = await getDueAnnouncement(new Date());
        return res.status(200).json({ announcement: due });
      }

      if (!canManageAnnouncements(session.userId)) {
        return res.status(403).json({ error: "Nemáte oprávnenie" });
      }

      const announcements = await listAnnouncements();
      return res.status(200).json({ announcements });
    }

    if (req.method === "POST") {
      if (!canManageAnnouncements(session.userId)) {
        return res.status(403).json({ error: "Nemáte oprávnenie" });
      }

      const body = parseBody<{
        title?: string;
        playNow?: boolean;
        playAt?: string;
        priority?: StoredAnnouncement["priority"];
        dataBase64?: string;
        fileName?: string;
        url?: string;
        duration?: string;
      }>(req.body);

      const title = body.title?.trim();
      if (!title) {
        return res.status(400).json({ error: "Chýba názov hlášky" });
      }

      const id = newAnnouncementId();
      let url = body.url?.trim() ?? "";

      if (body.dataBase64) {
        const buffer = Buffer.from(body.dataBase64, "base64");
        if (buffer.byteLength > 10 * 1024 * 1024) {
          return res.status(413).json({ error: "Audio je príliš veľké (max 10 MB)" });
        }
        let normalizedBuffer: Buffer;
        try {
          normalizedBuffer = await normalizeUploadedMp3(buffer);
        } catch (normErr) {
          console.error("announcement normalize error", normErr);
          return res.status(422).json({ error: SPOTIFY_NORMALIZE_ERROR });
        }
        url = await writeAnnouncementAudio(id, normalizedBuffer);
      }

      if (!url) {
        return res.status(400).json({ error: "Nahrajte MP3 alebo zadajte URL" });
      }

      const playAt = body.playNow
        ? new Date().toISOString()
        : body.playAt ?? new Date().toISOString();

      const item: StoredAnnouncement = {
        id,
        title,
        url,
        duration: body.duration,
        status: "pending",
        priority: body.priority ?? (body.playNow ? "urgent" : "normal"),
        playAt,
        createdAt: new Date().toISOString(),
        createdBy: session.userId,
      };

      await addAnnouncement(item);

      const streamState = await getStreamStateRaw();
      if (streamState.status !== "off") {
        const next = injectAnnouncementIntoStream(streamState, item, Boolean(body.playNow));
        await saveStreamState(next);
        if (
          isBreakTrack(next.currentTrack) &&
          next.currentTrack?.id !== streamState.currentTrack?.id
        ) {
          await logStreamBreakPlay(next.currentTrack);
        }
      }

      return res.status(200).json({ announcement: item });
    }

    if (req.method === "PATCH") {
      const id = typeof req.query.id === "string" ? req.query.id : "";
      if (!id) return res.status(400).json({ error: "Chýba id" });

      const body = parseBody<{
        status?: StoredAnnouncement["status"];
        playedBy?: string;
      }>(req.body);

      if (body.status === "played") {
        const updated = await updateAnnouncement(id, {
          status: "played",
          playedAt: new Date().toISOString(),
          playedBy: body.playedBy ?? session.userId,
        });
        if (!updated) return res.status(404).json({ error: "Hláška neexistuje" });
        return res.status(200).json({ announcement: updated });
      }

      if (body.status === "cancelled") {
        if (!canManageAnnouncements(session.userId)) {
          return res.status(403).json({ error: "Nemáte oprávnenie" });
        }
        const updated = await updateAnnouncement(id, { status: "cancelled" });
        if (!updated) return res.status(404).json({ error: "Hláška neexistuje" });
        return res.status(200).json({ announcement: updated });
      }

      return res.status(400).json({ error: "Neplatná akcia" });
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("announcements error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
