import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "crypto";

function fromBase64Url(str: string): string {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, "base64").toString("utf8");
}

function verifyToken(token: string, secret: string): { userId: string } | null {
  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return null;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("hex");

  try {
    const a = new Uint8Array(Buffer.from(sig, "utf8"));
    const b = new Uint8Array(Buffer.from(expected, "utf8"));
    if (a.length !== b.length) return null;
    if (!crypto.timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }

  try {
    const payload = JSON.parse(fromBase64Url(payloadB64)) as {
      userId?: string;
      exp?: number;
    };
    if (!payload.userId || !payload.exp || payload.exp < Date.now()) return null;
    return { userId: payload.userId };
  } catch {
    return null;
  }
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "GET") {
      return res.status(405).json({ error: "Metóda nie je povolená" });
    }

    const secret = process.env.AUTH_SECRET;
    if (!secret) {
      return res.status(500).json({ error: "Server nie je nakonfigurovaný" });
    }

    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) {
      return res.status(401).json({ error: "Nie ste prihlásený" });
    }

    const session = verifyToken(token, secret);
    if (!session) {
      return res.status(401).json({ error: "Platnosť prihlásenia vypršala" });
    }

    return res.status(200).json({ userId: session.userId });
  } catch (err) {
    console.error("session error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
