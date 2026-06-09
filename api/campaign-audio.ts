import type { VercelRequest, VercelResponse } from "@vercel/node";
import { readCampaignAudio } from "./_lib/campaignStore.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "GET") {
      return res.status(405).json({ error: "Metóda nie je povolená" });
    }
    const id = typeof req.query.id === "string" ? req.query.id : "";
    if (!id) return res.status(400).json({ error: "Chýba id" });

    const buffer = await readCampaignAudio(id);
    if (!buffer) return res.status(404).json({ error: "Súbor neexistuje" });

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.status(200).send(buffer);
  } catch (err) {
    console.error("campaign-audio error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
