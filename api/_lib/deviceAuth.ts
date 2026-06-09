import type { VercelRequest } from "@vercel/node";
import crypto from "crypto";
import type { Device } from "./networkTypes.js";

function fromBase64Url(str: string): string {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, "base64").toString("utf8");
}

export function hashDeviceToken(token: string): string {
  const secret = process.env.AUTH_SECRET ?? "dev-insecure";
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

export function createDeviceToken(deviceId: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET nie je nastavený");

  const payload = {
    deviceId,
    exp: Date.now() + 365 * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const sig = crypto.createHmac("sha256", secret).update(payloadB64).digest("hex");
  return `${payloadB64}.${sig}`;
}

export function verifyDeviceToken(
  token: string,
  devices: Device[],
): { deviceId: string } | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;

  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return null;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("hex");

  try {
    const a = new Uint8Array(Buffer.from(sig, "utf8"));
    const b = new Uint8Array(Buffer.from(expected, "utf8"));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }

  try {
    const payload = JSON.parse(fromBase64Url(payloadB64)) as {
      deviceId?: string;
      exp?: number;
    };
    if (!payload.deviceId || !payload.exp || payload.exp < Date.now()) return null;

    const hash = hashDeviceToken(token);
    const device = devices.find(
      (d) => d.id === payload.deviceId && d.tokenHash === hash,
    );
    if (!device) return null;

    return { deviceId: payload.deviceId };
  } catch {
    return null;
  }
}

export function getDeviceAuth(req: VercelRequest): string | null {
  const headerToken = req.headers["x-device-token"];
  if (typeof headerToken === "string" && headerToken) return headerToken;

  const auth = req.headers.authorization ?? "";
  if (auth.startsWith("Device ")) return auth.slice(7);
  return null;
}
