import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "crypto";
import { getDeviceAuth, verifyDeviceToken } from "./_lib/deviceAuth.js";
import {
  appendPlayEvents,
  filterPlayEvents,
  getPlayEvents,
  getRegistry,
} from "./_lib/networkStore.js";
import type { PlayEvent, PlayEventSource } from "./_lib/networkTypes.js";
import {
  isAdminUserId,
  isStaffUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";

const VALID_SOURCES: PlayEventSource[] = ["autoplay", "manual", "force", "stream"];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const deviceToken = getDeviceAuth(req);

    if (deviceToken && req.method === "POST") {
      const registry = await getRegistry();
      const auth = verifyDeviceToken(deviceToken, registry.devices);
      if (!auth) {
        return res.status(401).json({ error: "Neplatný device token" });
      }

      const device = registry.devices.find((d) => d.id === auth.deviceId);
      const venue = device
        ? registry.venues.find((v) => v.id === device.venueId)
        : null;
      if (!device || !venue) {
        return res.status(404).json({ error: "Zariadenie alebo prevádzka neexistuje" });
      }

      const body = parseBody<{ events?: Partial<PlayEvent>[] }>(req.body);
      const incoming = body.events ?? [];
      const now = new Date().toISOString();

      const valid: PlayEvent[] = incoming
        .filter((e) => e.campaignId && e.campaignTitle)
        .map((e) => ({
          id: e.id ?? crypto.randomUUID(),
          deviceId: auth.deviceId,
          venueId: venue.id,
          campaignId: e.campaignId!,
          campaignTitle: e.campaignTitle!,
          client: e.client ?? "",
          startedAt: e.startedAt ?? now,
          endedAt: e.endedAt,
          durationMs: e.durationMs,
          completed: e.completed ?? false,
          source: VALID_SOURCES.includes(e.source as PlayEventSource)
            ? (e.source as PlayEventSource)
            : "manual",
        }));

      if (valid.length === 0) {
        return res.status(400).json({ error: "Žiadne platné udalosti" });
      }

      const total = await appendPlayEvents(valid);
      return res.status(200).json({ accepted: valid.length, total });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (!isStaffUserId(session.userId)) {
      return res.status(403).json({ error: "Len personál" });
    }

    if (req.method === "GET") {
      const registry = await getRegistry();
      const events = await getPlayEvents();
      const filtered = filterPlayEvents(events, {
        from: typeof req.query.from === "string" ? req.query.from : undefined,
        to: typeof req.query.to === "string" ? req.query.to : undefined,
        venueId: typeof req.query.venueId === "string" ? req.query.venueId : undefined,
        deviceId: typeof req.query.deviceId === "string" ? req.query.deviceId : undefined,
        campaignId:
          typeof req.query.campaignId === "string" ? req.query.campaignId : undefined,
      });

      if (req.query.format === "csv" && isAdminUserId(session.userId)) {
        const header = [
          "Datum",
          "Cas",
          "Prevadzka",
          "Zariadenie",
          "Kampan",
          "Klient",
          "Dokoncene",
          "Trvanie_ms",
          "Zdroj",
        ].join(";");

        const rows = filtered.map((e) => {
          const d = new Date(e.startedAt);
          const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
          const venue = registryVenueName(registry, e.venueId);
          return [
            esc(d.toLocaleDateString("sk-SK")),
            esc(d.toLocaleTimeString("sk-SK")),
            esc(venue),
            esc(e.deviceId),
            esc(e.campaignTitle),
            esc(e.client),
            e.completed ? "1" : "0",
            e.durationMs != null ? String(e.durationMs) : "",
            esc(e.source),
          ].join(";");
        });

        const csv = ["\uFEFF" + header, ...rows].join("\n");
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="proof-of-play.csv"',
        );
        return res.status(200).send(csv);
      }

      return res.status(200).json({
        events: filtered,
        count: filtered.length,
        venues: registry.venues.length,
      });
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("network-play-events error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}

function registryVenueName(
  registry: Awaited<ReturnType<typeof getRegistry>>,
  venueId: string,
): string {
  return registry.venues.find((v) => v.id === venueId)?.name ?? venueId;
}
