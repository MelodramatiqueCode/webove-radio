import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getBearerSession } from "./_lib/sessionAuth.js";
import { getRadioUserById } from "./_lib/radioUserStore.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "GET") {
      return res.status(405).json({ error: "Metóda nie je povolená" });
    }

    const session = getBearerSession(req);
    if (!session) {
      return res.status(401).json({ error: "Nie ste prihlásený" });
    }

    const user = await getRadioUserById(session.userId);
    if (!user) {
      return res.status(404).json({ error: "Profil používateľa neexistuje" });
    }

    return res.status(200).json({ user });
  } catch (err) {
    console.error("me error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
