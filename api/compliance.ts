import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  isAdminUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";
import {
  listComplianceUserIds,
  readComplianceProfile,
  writeComplianceProfile,
  type StoredComplianceProfile,
} from "./_lib/complianceStore.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const secret = process.env.AUTH_SECRET;
    if (!secret) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný", fallback: true });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (req.method === "GET") {
      const targetUserId =
        typeof req.query.userId === "string" ? req.query.userId : session.userId;

      if (targetUserId !== session.userId && !isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Nemáte oprávnenie" });
      }

      if (req.query.all === "1" && isAdminUserId(session.userId)) {
        const ids = await listComplianceUserIds();
        const profiles = (
          await Promise.all(ids.map((id) => readComplianceProfile(id)))
        ).filter((p): p is StoredComplianceProfile => p !== null);
        return res.status(200).json({ profiles });
      }

      const profile = await readComplianceProfile(targetUserId);
      if (!profile) {
        return res.status(404).json({ error: "Profil neexistuje", fallback: true });
      }
      return res.status(200).json({ profile });
    }

    if (req.method === "PUT") {
      const body = parseBody<{ profile?: StoredComplianceProfile }>(req.body);
      const profile = body.profile;
      if (!profile?.userId) {
        return res.status(400).json({ error: "Neplatný profil" });
      }

      if (profile.userId !== session.userId && !isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Nemáte oprávnenie" });
      }

      const toSave: StoredComplianceProfile = {
        ...profile,
        updatedAt: new Date().toISOString(),
      };

      try {
        await writeComplianceProfile(toSave);
        return res.status(200).json({ profile: toSave });
      } catch (err) {
        console.error("compliance write error", err);
        return res.status(503).json({
          error: "Nepodarilo sa uložiť na server (použije sa lokálna kópia)",
          fallback: true,
        });
      }
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("compliance error", err);
    return res.status(500).json({ error: "Chyba servera", fallback: true });
  }
}
