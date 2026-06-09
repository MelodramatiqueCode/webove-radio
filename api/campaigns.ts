import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "crypto";
import { isStaffUserId, parseBody, requireAuth } from "./_lib/sessionAuth.js";
import {
  addCustomCampaign,
  getAllCampaigns,
  getCustomCampaigns,
  removeCustomCampaign,
  saveCampaignSettings,
  writeCampaignAudio,
} from "./_lib/campaignStore.js";
import type {
  CampaignAutoPlaySettings,
  StoredCampaign,
} from "./_lib/campaignSchedule.js";
import {
  normalizeUploadedMp3,
  SPOTIFY_NORMALIZE_ERROR,
} from "./_lib/normalizeUploadAudio.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === "GET") {
      const bundle = await getAllCampaigns();
      return res.status(200).json(bundle);
    }

    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (!isStaffUserId(session.userId)) {
      return res.status(403).json({ error: "Len personál môže spravovať kampane" });
    }

    if (req.method === "POST") {
      const body = parseBody<{
        action?: string;
        title?: string;
        client?: string;
        description?: string;
        duration?: string;
        active?: boolean;
        schedule?: StoredCampaign["schedule"];
        dataBase64?: string;
        fileName?: string;
        url?: string;
        timezone?: string;
        autoPlay?: CampaignAutoPlaySettings;
      }>(req.body);

      if (body.action === "settings") {
        await saveCampaignSettings({
          timezone: body.timezone ?? "Europe/Bratislava",
          autoPlay: body.autoPlay ?? {
            enabled: false,
            playsPerHour: 2,
            onlyDuringMusic: true,
          },
        });
        const bundle = await getAllCampaigns();
        return res.status(200).json(bundle);
      }

      const title = body.title?.trim();
      const client = body.client?.trim();
      if (!title || !client) {
        return res.status(400).json({ error: "Vyplňte názov a klienta" });
      }

      const id = crypto.randomUUID();
      let url = body.url?.trim() ?? "";

      if (body.dataBase64) {
        const buffer = Buffer.from(body.dataBase64, "base64");
        if (buffer.byteLength > 20 * 1024 * 1024) {
          return res.status(413).json({ error: "Spot je príliš veľký (max 20 MB)" });
        }
        let normalizedBuffer: Buffer;
        try {
          normalizedBuffer = await normalizeUploadedMp3(buffer);
        } catch (normErr) {
          console.error("campaign normalize error", normErr);
          return res.status(422).json({ error: SPOTIFY_NORMALIZE_ERROR });
        }
        url = await writeCampaignAudio(id, normalizedBuffer);
      }

      if (!url) {
        return res.status(400).json({ error: "Nahrajte MP3 alebo zadajte URL" });
      }

      const campaign: StoredCampaign = {
        id,
        title,
        client,
        description: body.description?.trim(),
        duration: body.duration?.trim() || "0:30",
        url,
        active: body.active ?? true,
        schedule: body.schedule,
        uploadedAt: new Date().toISOString(),
        uploadedBy: session.userId,
      };

      await addCustomCampaign(campaign);
      return res.status(200).json({ campaign });
    }

    if (req.method === "PATCH") {
      const id = typeof req.query.id === "string" ? req.query.id : "";
      if (!id) return res.status(400).json({ error: "Chýba id" });

      const existing = (await getCustomCampaigns()).find((c) => c.id === id);
      if (!existing) {
        return res.status(404).json({ error: "Upraviť možno len vlastné nahrané spoty" });
      }

      const body = parseBody<{
        title?: string;
        client?: string;
        description?: string;
        duration?: string;
        active?: boolean;
        schedule?: StoredCampaign["schedule"];
        dataBase64?: string;
        fileName?: string;
      }>(req.body);

      let url = existing.url;
      if (body.dataBase64) {
        const buffer = Buffer.from(body.dataBase64, "base64");
        if (buffer.byteLength > 20 * 1024 * 1024) {
          return res.status(413).json({ error: "Súbor je príliš veľký (max 20 MB)" });
        }
        let normalizedBuffer: Buffer;
        try {
          normalizedBuffer = await normalizeUploadedMp3(buffer);
        } catch (normErr) {
          console.error("campaign normalize error", normErr);
          return res.status(422).json({ error: SPOTIFY_NORMALIZE_ERROR });
        }
        url = await writeCampaignAudio(id, normalizedBuffer);
      }

      const updated: StoredCampaign = {
        ...existing,
        title: body.title?.trim() || existing.title,
        client: body.client?.trim() || existing.client,
        description:
          body.description !== undefined ? body.description.trim() : existing.description,
        duration: body.duration?.trim() || existing.duration,
        active: body.active ?? existing.active,
        schedule: body.schedule !== undefined ? body.schedule : existing.schedule,
        url,
      };
      await addCustomCampaign(updated);
      return res.status(200).json({ campaign: updated });
    }

    if (req.method === "DELETE") {
      const id = typeof req.query.id === "string" ? req.query.id : "";
      if (!id) return res.status(400).json({ error: "Chýba id" });

      const custom = await getCustomCampaigns();
      if (!custom.some((c) => c.id === id)) {
        return res.status(400).json({ error: "Zmazať možno len vlastné nahrané spoty" });
      }

      const removed = await removeCustomCampaign(id);
      if (!removed) return res.status(404).json({ error: "Kampaň neexistuje" });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("campaigns error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
