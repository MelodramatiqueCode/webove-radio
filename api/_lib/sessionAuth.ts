import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "crypto";

export type SessionUser = { userId: string };

function fromBase64Url(str: string): string {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, "base64").toString("utf8");
}

export function verifyToken(token: string, secret: string): SessionUser | null {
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

export function getBearerSession(req: VercelRequest): SessionUser | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  return verifyToken(token, secret);
}

export function parseBody<T>(body: unknown): T {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as T;
    } catch {
      return {} as T;
    }
  }
  if (typeof body === "object" && body !== null) {
    return body as T;
  }
  return {} as T;
}

export function isAdminUserId(userId: string): boolean {
  const raw = process.env.RADIO_ADMIN_IDS ?? "admin";
  const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}

export function isStaffUserId(userId: string): boolean {
  // Admin je vždy aj staff (admin ⊇ staff).
  if (isAdminUserId(userId)) return true;
  const raw =
    process.env.RADIO_STAFF_IDS ||
    process.env.RADIO_ADMIN_IDS ||
    "admin,recepcia";
  const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}

export function requireAuth(
  req: VercelRequest,
  res: VercelResponse,
): SessionUser | null {
  const session = getBearerSession(req);
  if (!session) {
    res.status(401).json({ error: "Nie ste prihlásený" });
    return null;
  }
  return session;
}
