import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDeviceAuth, verifyDeviceToken } from "./_lib/deviceAuth.js";
import {
  getDeviceConfig,
  getRegistry,
  recordDeviceHeartbeat,
} from "./_lib/networkStore.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Metóda nie je povolená" });
  }

  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const token = getDeviceAuth(req);
    if (!token) {
      return res.status(401).json({ error: "Chýba device token" });
    }

    const registry = await getRegistry();
    const auth = verifyDeviceToken(token, registry.devices);
    if (!auth) {
      return res.status(401).json({ error: "Neplatný device token" });
    }

    const config = await getDeviceConfig(auth.deviceId);
    if (!config) {
      return res.status(404).json({ error: "Konfigurácia nenájdená" });
    }

    await recordDeviceHeartbeat(auth.deviceId, { status: "online" });

    return res.status(200).json(config);
  } catch (err) {
    console.error("network-device-config error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
