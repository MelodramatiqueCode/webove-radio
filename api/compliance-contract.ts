import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  isAdminUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";
import {
  contractPdfExists,
  readContractPdf,
  writeContractPdf,
} from "./_lib/complianceStore.js";

const MAX_BYTES = 5 * 1024 * 1024;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný", fallback: true });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (req.method === "GET") {
      const userId =
        typeof req.query.userId === "string" ? req.query.userId : session.userId;
      const kind = typeof req.query.kind === "string" ? req.query.kind : "";

      if (!kind) return res.status(400).json({ error: "Chýba kind" });
      if (userId !== session.userId && !isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Nemáte oprávnenie" });
      }

      const pdf = await readContractPdf(userId, kind);
      if (!pdf) return res.status(404).json({ error: "Súbor neexistuje" });

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${kind}.pdf"`);
      return res.status(200).send(pdf);
    }

    if (req.method === "POST") {
      const body = parseBody<{
        userId?: string;
        kind?: string;
        fileName?: string;
        dataBase64?: string;
      }>(req.body);

      const userId = body.userId ?? session.userId;
      const kind = body.kind ?? "";
      const dataBase64 = body.dataBase64 ?? "";

      if (!kind || !dataBase64) {
        return res.status(400).json({ error: "Chýba kind alebo dataBase64" });
      }
      if (userId !== session.userId && !isAdminUserId(session.userId)) {
        return res.status(403).json({ error: "Nemáte oprávnenie" });
      }

      const buffer = Buffer.from(dataBase64, "base64");
      if (buffer.byteLength > MAX_BYTES) {
        return res.status(413).json({ error: "PDF je príliš veľké (max 5 MB)" });
      }

      try {
        await writeContractPdf(userId, kind, buffer);
        return res.status(200).json({
          ok: true,
          fileName: body.fileName ?? `${kind}.pdf`,
          size: buffer.byteLength,
        });
      } catch (err) {
        console.error("contract upload error", err);
        return res.status(503).json({ error: "Upload zlyhal", fallback: true });
      }
    }

    if (req.method === "HEAD") {
      const userId =
        typeof req.query.userId === "string" ? req.query.userId : session.userId;
      const kind = typeof req.query.kind === "string" ? req.query.kind : "";
      if (!kind) return res.status(400).end();
      if (userId !== session.userId && !isAdminUserId(session.userId)) {
        return res.status(403).end();
      }
      const exists = await contractPdfExists(userId, kind);
      return res.status(exists ? 200 : 404).end();
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("compliance-contract error", err);
    return res.status(500).json({ error: "Chyba servera", fallback: true });
  }
}
