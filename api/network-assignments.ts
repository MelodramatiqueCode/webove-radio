import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  deleteAssignment,
  getAssignments,
  saveAssignment,
} from "./_lib/networkStore.js";
import type { CampaignAssignment } from "./_lib/networkTypes.js";
import {
  isAdminUserId,
  isStaffUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (!isStaffUserId(session.userId)) {
      return res.status(403).json({ error: "Len personál" });
    }

    if (req.method === "GET") {
      const assignments = await getAssignments();
      return res.status(200).json({ assignments });
    }

    if (req.method === "POST") {
      if (!isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Len admin" });
      }

      const body = parseBody<Partial<CampaignAssignment>>(req.body);
      if (!body.campaignIds?.length) {
        return res.status(400).json({ error: "Vyberte aspoň jednu kampaň" });
      }

      const saved = await saveAssignment({
        id: body.id,
        campaignIds: body.campaignIds,
        venueIds: body.venueIds,
        regions: body.regions,
        tags: body.tags,
        allVenues: body.allVenues,
        active: body.active,
        priority: body.priority,
        notes: body.notes,
      });
      return res.status(200).json({ assignment: saved });
    }

    if (req.method === "DELETE") {
      if (!isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Len admin" });
      }
      const id = typeof req.query.id === "string" ? req.query.id : "";
      if (!id) return res.status(400).json({ error: "Chýba id" });
      const removed = await deleteAssignment(id);
      if (!removed) return res.status(404).json({ error: "Priradenie neexistuje" });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("network-assignments error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
