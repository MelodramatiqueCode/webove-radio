import type { VercelRequest } from "@vercel/node";
import Stripe from "stripe";

let stripeClient: Stripe | null = null;

export function stripeEnabled(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function getStripe(): Stripe {
  if (!stripeClient) {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) throw new Error("Stripe nie je nakonfigurovaný");
    stripeClient = new Stripe(key);
  }
  return stripeClient;
}

export function requestOrigin(req: VercelRequest): string {
  const proto =
    (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() ??
    "https";
  const host =
    (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ??
    req.headers.host ??
    process.env.VERCEL_URL ??
    "localhost:3000";
  return `${proto}://${host}`;
}

export async function readRawBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  // Cast cez Parameters<>: rôzne verzie @types/node typujú Buffer ako
  // Uint8Array<ArrayBufferLike>, čo Buffer.concat na novších lib odmieta.
  // Runtime je korektný — ide čisto o typový nesúlad medzi lib verziami.
  return Buffer.concat(chunks as unknown as Parameters<typeof Buffer.concat>[0]);
}
