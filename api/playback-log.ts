import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  isAdminUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";
import {
  appendPlaybackEntries,
  readPlaybackLog,
  type StoredPlaybackEntry,
} from "./_lib/complianceStore.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný", fallback: true });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    const targetUserId =
      typeof req.query.userId === "string" ? req.query.userId : session.userId;

    if (targetUserId !== session.userId && !isAdminUserId(session.userId)) {
      return res.status(403).json({ error: "Nemáte oprávnenie" });
    }

    if (req.method === "GET") {
      const from =
        typeof req.query.from === "string" ? req.query.from : undefined;
      const to = typeof req.query.to === "string" ? req.query.to : undefined;

      let entries = await readPlaybackLog(targetUserId);
      if (from) {
        const fromMs = Date.parse(from);
        entries = entries.filter((e) => Date.parse(e.playedAt) >= fromMs);
      }
      if (to) {
        const toMs = Date.parse(to);
        entries = entries.filter((e) => Date.parse(e.playedAt) <= toMs);
      }

      return res.status(200).json({ entries });
    }

    if (req.method === "POST") {
      const body = parseBody<{ entries?: StoredPlaybackEntry[] }>(req.body);
      const entries = body.entries ?? [];
      const valid = entries.filter(
        (e) =>
          e.userId === targetUserId &&
          e.trackId &&
          e.title &&
          e.playedAt,
      );

      if (valid.length === 0) {
        return res.status(400).json({ error: "Žiadne platné záznamy" });
      }

      try {
        const merged = await appendPlaybackEntries(targetUserId, valid);
        return res.status(200).json({ count: merged.length });
      } catch (err) {
        console.error("playback log error", err);
        return res.status(503).json({ error: "Uloženie zlyhalo", fallback: true });
      }
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("playback-log error", err);
    return res.status(500).json({ error: "Chyba servera", fallback: true });
  }
}
