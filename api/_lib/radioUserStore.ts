import fs from "fs/promises";
import path from "path";
import { isAdminUserId, isStaffUserId } from "./sessionAuth.js";

/**
 * Určí rolu pre Spotify používateľa podľa RADIO_ADMIN_IDS / RADIO_STAFF_IDS.
 * Porovnáva sa userId aj e-mail — stačí teda do zoznamu pridať jedno z nich.
 */
function resolveSpotifyRole(
  ...identifiers: Array<string | undefined>
): StoredRadioUser["role"] {
  const ids = identifiers.filter((x): x is string => Boolean(x));
  if (ids.some(isAdminUserId)) return "admin";
  if (ids.some(isStaffUserId)) return "staff";
  return "client";
}

export type StoredRadioUser = {
  id: string;
  name: string;
  role: "client" | "staff" | "admin";
  avatar: string;
  color: string;
  defaultPlaylistId: string;
  playlistIds: string[] | null;
  campaignIds?: string[] | null;
  spotifyId?: string;
  email?: string;
};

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

async function readStaticUsers(): Promise<StoredRadioUser[]> {
  try {
    const filePath = path.join(process.cwd(), "public", "users.json");
    const raw = await fs.readFile(filePath, "utf8");
    const data = JSON.parse(raw) as { users?: StoredRadioUser[] };
    return data.users ?? [];
  } catch {
    return [];
  }
}

async function readDynamicUser(userId: string): Promise<StoredRadioUser | null> {
  const { blobReadText, blobStorageEnabled } = await import("./blobStore.js");
  const blobPath = `users/dynamic/${userId.replace(/[^a-z0-9_-]/gi, "")}.json`;
  if (blobStorageEnabled()) {
    const raw = await blobReadText(blobPath);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredRadioUser;
    } catch {
      return null;
    }
  }
  const { readSpotifyFs } = await import("./spotifyStoreFs.js");
  const raw = await readSpotifyFs(`dynamic-users/${userId}.json`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredRadioUser;
  } catch {
    return null;
  }
}

async function writeDynamicUser(user: StoredRadioUser): Promise<void> {
  const json = JSON.stringify(user, null, 2);
  const safe = user.id.replace(/[^a-z0-9_-]/gi, "");
  const { blobStorageEnabled, blobWriteText } = await import("./blobStore.js");
  if (blobStorageEnabled()) {
    await blobWriteText(`users/dynamic/${safe}.json`, json);
    return;
  }
  const { writeSpotifyFs } = await import("./spotifyStoreFs.js");
  await writeSpotifyFs(`dynamic-users/${safe}.json`, json);
}

/** Re-vyhodnotí rolu existujúceho dynamického používateľa a uloží ju, ak sa zmenila. */
async function withResolvedRole(
  user: StoredRadioUser,
  email?: string,
): Promise<StoredRadioUser> {
  const role = resolveSpotifyRole(user.id, user.email ?? email);
  if (user.role === role) return user;
  const updated = { ...user, role };
  await writeDynamicUser(updated);
  return updated;
}

async function readSpotifyIdMap(spotifyId: string): Promise<string | null> {
  const { blobReadText, blobStorageEnabled } = await import("./blobStore.js");
  const safe = spotifyId.replace(/[^a-z0-9_-]/gi, "");
  if (blobStorageEnabled()) {
    const raw = await blobReadText(`spotify/id-map/${safe}.json`);
    if (!raw) return null;
    try {
      return (JSON.parse(raw) as { userId?: string }).userId ?? null;
    } catch {
      return null;
    }
  }
  const { readSpotifyFs } = await import("./spotifyStoreFs.js");
  const raw = await readSpotifyFs(`id-map/${safe}.json`);
  if (!raw) return null;
  try {
    return (JSON.parse(raw) as { userId?: string }).userId ?? null;
  } catch {
    return null;
  }
}

async function saveSpotifyIdMap(spotifyId: string, userId: string): Promise<void> {
  const safe = spotifyId.replace(/[^a-z0-9_-]/gi, "");
  const json = JSON.stringify({ userId, updatedAt: new Date().toISOString() });
  const { blobStorageEnabled, blobWriteText } = await import("./blobStore.js");
  if (blobStorageEnabled()) {
    await blobWriteText(`spotify/id-map/${safe}.json`, json);
    return;
  }
  const { writeSpotifyFs } = await import("./spotifyStoreFs.js");
  await writeSpotifyFs(`id-map/${safe}.json`, json);
}

function userIdFromEmail(email: string | undefined): string | null {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();
  const accounts = parseAuthUsers(process.env.RADIO_AUTH_USERS);
  const match = accounts.find((a) => a.email.trim().toLowerCase() === normalized);
  return match?.userId ?? null;
}

export async function resolveUserForSpotify(input: {
  spotifyId: string;
  displayName?: string;
  email?: string;
}): Promise<StoredRadioUser> {
  const staticUsers = await readStaticUsers();

  const mapped = await readSpotifyIdMap(input.spotifyId);
  if (mapped) {
    const staticUser = staticUsers.find((u) => u.id === mapped);
    if (staticUser) return staticUser;
    const dynamic = await readDynamicUser(mapped);
    if (dynamic) return withResolvedRole(dynamic, input.email);
  }

  const emailUserId = userIdFromEmail(input.email);
  if (emailUserId) {
    const staticUser = staticUsers.find((u) => u.id === emailUserId);
    if (staticUser) {
      await saveSpotifyIdMap(input.spotifyId, emailUserId);
      return staticUser;
    }
  }

  const userId = mapped ?? `spotify-${input.spotifyId.slice(0, 16)}`;
  const existing = await readDynamicUser(userId);
  if (existing) {
    await saveSpotifyIdMap(input.spotifyId, userId);
    return withResolvedRole(existing, input.email);
  }

  const user: StoredRadioUser = {
    id: userId,
    name: input.displayName?.trim() || input.email?.split("@")[0] || "Spotify",
    role: resolveSpotifyRole(userId, input.email),
    avatar: "🎵",
    color: "#1db954",
    defaultPlaylistId: "",
    playlistIds: null,
    campaignIds: null,
    spotifyId: input.spotifyId,
    email: input.email,
  };
  await writeDynamicUser(user);
  await saveSpotifyIdMap(input.spotifyId, userId);
  return user;
}

export async function getRadioUserById(userId: string): Promise<StoredRadioUser | null> {
  const staticUsers = await readStaticUsers();
  const staticUser = staticUsers.find((u) => u.id === userId);
  if (staticUser) return staticUser;
  const dynamic = await readDynamicUser(userId);
  // Re-vyhodnoť rolu podľa aktuálnej konfigurácie (RADIO_ADMIN_IDS sa môže
  // zmeniť po vytvorení účtu) — stačí teda refresh, netreba sa znova prihlásiť.
  return dynamic ? withResolvedRole(dynamic) : null;
}
