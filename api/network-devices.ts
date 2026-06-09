import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  getDeviceAuth,
  verifyDeviceToken,
} from "./_lib/deviceAuth.js";
import {
  buildNetworkOverview,
  createDevice,
  deleteDevice,
  getDevices,
  getRegistry,
  recordDeviceHeartbeat,
} from "./_lib/networkStore.js";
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

    const deviceToken = getDeviceAuth(req);

    if (deviceToken && req.method === "POST") {
      const body = parseBody<{
        action?: string;
        firmwareVersion?: string;
        status?: "online" | "offline" | "error";
        lastError?: string;
      }>(req.body);

      if (body.action === "heartbeat") {
        const registry = await getRegistry();
        const auth = verifyDeviceToken(deviceToken, registry.devices);
        if (!auth) {
          return res.status(401).json({ error: "Neplatný device token" });
        }

        const device = await recordDeviceHeartbeat(auth.deviceId, {
          firmwareVersion: body.firmwareVersion,
          status: body.status,
          lastError: body.lastError,
        });
        if (!device) return res.status(404).json({ error: "Zariadenie neexistuje" });
        return res.status(200).json({ ok: true, deviceId: device.id, lastSeenAt: device.lastSeenAt });
      }
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (!isStaffUserId(session.userId)) {
      return res.status(403).json({ error: "Len personál" });
    }

    if (req.method === "GET") {
      const overview = req.query.overview === "1";
      if (overview) {
        const data = await buildNetworkOverview();
        return res.status(200).json(data);
      }
      const devices = await getDevices();
      return res.status(200).json({ devices });
    }

    if (req.method === "POST") {
      if (!isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Len admin môže vytvárať zariadenia" });
      }

      const body = parseBody<{ venueId?: string; label?: string }>(req.body);
      if (!body.venueId) {
        return res.status(400).json({ error: "Chýba venueId" });
      }

      try {
        const { device, token } = await createDevice({
          venueId: body.venueId,
          label: body.label ?? "",
        });
        return res.status(200).json({
          device: {
            id: device.id,
            venueId: device.venueId,
            label: device.label,
            status: device.status,
            createdAt: device.createdAt,
          },
          token,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Chyba";
        return res.status(400).json({ error: msg });
      }
    }

    if (req.method === "DELETE") {
      if (!isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Len admin" });
      }
      const id = typeof req.query.id === "string" ? req.query.id : "";
      if (!id) return res.status(400).json({ error: "Chýba id" });
      const removed = await deleteDevice(id);
      if (!removed) return res.status(404).json({ error: "Zariadenie neexistuje" });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("network-devices error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
