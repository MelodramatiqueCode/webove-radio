import crypto from "crypto";

const SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-modify-playback-state",
  "user-read-playback-state",
  "user-library-read",
].join(" ");

export function spotifyConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

export function spotifyRedirectUri(): string {
  if (process.env.SPOTIFY_REDIRECT_URI?.trim()) {
    return process.env.SPOTIFY_REDIRECT_URI.trim();
  }
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) {
    return `https://${vercel.replace(/^https?:\/\//, "")}/api/spotify-callback`;
  }
  return "http://localhost:3000/api/spotify-callback";
}

export function spotifyAppOrigin(): string {
  if (process.env.SPOTIFY_APP_URL?.trim()) {
    return process.env.SPOTIFY_APP_URL.trim().replace(/\/$/, "");
  }
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) {
    return `https://${vercel.replace(/^https?:\/\//, "")}`;
  }
  return "http://localhost:5173";
}

function toBase64Url(str: string): string {
  return Buffer.from(str, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(str: string): string {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, "base64").toString("utf8");
}

export function signSpotifyState(userId: string, secret: string): string {
  const payload = {
    purpose: "link" as const,
    userId,
    exp: Date.now() + 10 * 60 * 1000,
    nonce: crypto.randomUUID(),
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(payloadB64).digest("hex");
  return `${payloadB64}.${sig}`;
}

export function signSpotifyLoginState(secret: string): string {
  const payload = {
    purpose: "login" as const,
    exp: Date.now() + 10 * 60 * 1000,
    nonce: crypto.randomUUID(),
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(payloadB64).digest("hex");
  return `${payloadB64}.${sig}`;
}

export function verifySpotifyState(
  state: string,
  secret: string,
): { purpose: "login" | "link"; userId?: string } | null {
  const [payloadB64, sig] = state.split(".");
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
      purpose?: "login" | "link";
      userId?: string;
      exp?: number;
    };
    if (!payload.exp || payload.exp < Date.now()) return null;
    if (payload.purpose === "login") return { purpose: "login" };
    if (payload.purpose === "link" && payload.userId) {
      return { purpose: "link", userId: payload.userId };
    }
    if (payload.userId) return { purpose: "link", userId: payload.userId };
    return null;
  } catch {
    return null;
  }
}

export function buildSpotifyAuthorizeUrl(state: string): string {
  const clientId = process.env.SPOTIFY_CLIENT_ID!;
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: spotifyRedirectUri(),
    scope: SCOPES,
    state,
    show_dialog: "false",
  });
  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

type TokenResponse = {
  access_token?: string;
  token_type?: string;
  scope?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
  error_description?: string;
};

async function spotifyTokenRequest(body: URLSearchParams): Promise<TokenResponse> {
  const clientId = process.env.SPOTIFY_CLIENT_ID!;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET!;
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  return (await res.json()) as TokenResponse;
}

export async function exchangeSpotifyCode(code: string): Promise<TokenResponse> {
  return spotifyTokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: spotifyRedirectUri(),
    }),
  );
}

export async function refreshSpotifyAccessToken(
  refreshToken: string,
): Promise<TokenResponse> {
  return spotifyTokenRequest(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
}

export async function fetchSpotifyProfile(accessToken: string): Promise<{
  id?: string;
  display_name?: string;
  email?: string;
  product?: string;
}> {
  const res = await fetch("https://api.spotify.com/v1/me", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return {};
  return (await res.json()) as {
    id?: string;
    display_name?: string;
    email?: string;
    product?: string;
  };
}

export async function spotifyApiGet<T>(
  accessToken: string,
  path: string,
): Promise<T> {
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message ?? `Spotify API ${res.status}`);
  }
  return (await res.json()) as T;
}
