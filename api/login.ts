import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "crypto";

type AuthAccount = { userId: string; email: string; password: string };

function parseAuthUsers(raw: string | undefined): AuthAccount[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as AuthAccount[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toBase64Url(str: string): string {
  return Buffer.from(str, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function signToken(userId: string, secret: string): string {
  const payload = { userId, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(payloadB64).digest("hex");
  return `${payloadB64}.${sig}`;
}

function findAccount(
  accounts: AuthAccount[],
  email: string,
  password: string,
): AuthAccount | null {
  const normalized = email.trim().toLowerCase();
  const account = accounts.find(
    (a) => a.email.trim().toLowerCase() === normalized,
  );
  if (!account || account.password !== password) return null;
  return account;
}

function parseBody(body: unknown): { email?: string; password?: string } {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as { email?: string; password?: string };
    } catch {
      return {};
    }
  }
  if (typeof body === "object" && body !== null) {
    return body as { email?: string; password?: string };
  }
  return {};
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Metóda nie je povolená" });
    }

    const secret = process.env.AUTH_SECRET;
    if (!secret) {
      return res.status(500).json({ error: "Chýba AUTH_SECRET na serveri." });
    }

    const body = parseBody(req.body);
    const email = body.email ?? "";
    const password = body.password ?? "";

    if (!email || !password) {
      return res.status(400).json({ error: "Zadajte e-mail a heslo" });
    }

    const accounts = parseAuthUsers(process.env.RADIO_AUTH_USERS);
    if (accounts.length === 0) {
      return res.status(500).json({ error: "Chýba RADIO_AUTH_USERS na serveri." });
    }

    const account = findAccount(accounts, email, password);
    if (!account) {
      return res.status(401).json({ error: "Nesprávny e-mail alebo heslo" });
    }

    const token = signToken(account.userId, secret);
    return res.status(200).json({ token, userId: account.userId });
  } catch (err) {
    console.error("login error", err);
    return res.status(500).json({ error: "Chyba servera pri prihlásení" });
  }
}
