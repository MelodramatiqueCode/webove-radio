import type { VercelRequest, VercelResponse } from "@vercel/node";
import { readTrackAudio } from "./_lib/libraryStore.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "GET") {
      return res.status(405).json({ error: "Metóda nie je povolená" });
    }
    const id = typeof req.query.id === "string" ? req.query.id : "";
    const userId = typeof req.query.user === "string" ? req.query.user : "local";
    if (!id) return res.status(400).json({ error: "Chýba id" });

    const buffer = await readTrackAudio(userId, id);
    if (!buffer) return res.status(404).json({ error: "Súbor neexistuje" });

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.status(200).send(buffer);
  } catch (err) {
    console.error("library-track error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
