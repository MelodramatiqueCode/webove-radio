import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getRadioUserById } from "./_lib/radioUserStore.js";
import { signRadioToken, verifyLoginTicket } from "./_lib/radioToken.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "GET") {
      return res.status(405).json({ error: "Metóda nie je povolená" });
    }

    const secret = process.env.AUTH_SECRET;
    if (!secret) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const ticket = typeof req.query.ticket === "string" ? req.query.ticket : "";
    if (!ticket) {
      return res.status(400).json({ error: "Chýba ticket" });
    }

    const payload = verifyLoginTicket<{ userId: string; exp: number }>(ticket, secret);
    if (!payload?.userId) {
      return res.status(401).json({ error: "Neplatný alebo expirovaný ticket" });
    }

    const user = await getRadioUserById(payload.userId);
    if (!user) {
      return res.status(404).json({ error: "Používateľ neexistuje" });
    }

    const token = signRadioToken(payload.userId, secret);
    return res.status(200).json({ token, userId: payload.userId, user });
  } catch (err) {
    console.error("auth-ticket error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
