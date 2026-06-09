import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  isAdminUserId,
  isStaffUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";
import { getVenues, updateVenueLicenseUser, upsertVenues } from "./_lib/networkStore.js";
import type { VenueImportRow } from "./_lib/networkTypes.js";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if ((ch === "," || ch === ";") && !inQuotes) {
      result.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  result.push(current.trim());
  return result;
}

function csvToRows(csv: string): VenueImportRow[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];

  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const col = (names: string[]) => header.findIndex((h) => names.includes(h));

  const idx = {
    externalId: col(["externalid", "external_id", "id", "kod"]),
    name: col(["name", "nazov", "názov", "prevadzka", "prevádzka"]),
    address: col(["address", "adresa"]),
    city: col(["city", "mesto"]),
    lat: col(["lat", "latitude", "sirka"]),
    lng: col(["lng", "lon", "longitude", "dlzka"]),
    region: col(["region", "kraj", "zon"]),
    clientId: col(["clientid", "client_id", "klient"]),
    tags: col(["tags", "stitky", "štítky"]),
  };

  if (idx.name < 0) return [];

  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    const pick = (i: number) => (i >= 0 ? cells[i] : undefined);
    return {
      externalId: pick(idx.externalId),
      name: pick(idx.name) ?? "",
      address: pick(idx.address),
      city: pick(idx.city),
      lat: pick(idx.lat),
      lng: pick(idx.lng),
      region: pick(idx.region),
      clientId: pick(idx.clientId),
      tags: pick(idx.tags),
    };
  });
}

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
      const venues = await getVenues();
      return res.status(200).json({ venues });
    }

    if (req.method === "PATCH") {
      if (!isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Len admin" });
      }
      const body = parseBody<{ venueId?: string; licenseUserId?: string | null }>(req.body);
      if (!body.venueId) {
        return res.status(400).json({ error: "Chýba venueId" });
      }
      const venue = await updateVenueLicenseUser(
        body.venueId,
        body.licenseUserId ?? null,
      );
      if (!venue) return res.status(404).json({ error: "Prevádzka neexistuje" });
      return res.status(200).json({ venue });
    }

    if (req.method === "POST") {
      if (!isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Len admin môže importovať" });
      }

      const body = parseBody<{
        venues?: VenueImportRow[];
        csv?: string;
      }>(req.body);

      let rows = body.venues ?? [];
      if (body.csv) {
        rows = [...rows, ...csvToRows(body.csv)];
      }

      if (rows.length === 0) {
        return res.status(400).json({ error: "Žiadne riadky na import" });
      }

      const result = await upsertVenues(rows);
      return res.status(200).json(result);
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("network-venues error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
