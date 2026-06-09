import { blobReadText, blobStorageEnabled, blobWriteText } from "./blobStore.js";

export type StoredSpotifySession = {
  refreshToken: string;
  scope: string;
  linkedAt: string;
  displayName?: string;
};

function sessionPath(userId: string): string {
  const safe = userId.replace(/[^a-z0-9_-]/gi, "");
  return `spotify/users/${safe}/session.json`;
}

function fsPath(userId: string): string {
  const safe = userId.replace(/[^a-z0-9_-]/gi, "");
  return `users/${safe}/session.json`;
}

export async function getSpotifySession(
  userId: string,
): Promise<StoredSpotifySession | null> {
  const blob = sessionPath(userId);
  if (blobStorageEnabled()) {
    const raw = await blobReadText(blob);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredSpotifySession;
    } catch {
      return null;
    }
  }
  const { readSpotifyFs } = await import("./spotifyStoreFs.js");
  const raw = await readSpotifyFs(fsPath(userId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredSpotifySession;
  } catch {
    return null;
  }
}

export async function saveSpotifySession(
  userId: string,
  session: StoredSpotifySession,
): Promise<void> {
  const json = JSON.stringify(session, null, 2);
  const blob = sessionPath(userId);
  if (blobStorageEnabled()) {
    await blobWriteText(blob, json);
    return;
  }
  const { writeSpotifyFs } = await import("./spotifyStoreFs.js");
  await writeSpotifyFs(fsPath(userId), json);
}

export async function clearSpotifySession(userId: string): Promise<void> {
  await saveSpotifySession(userId, {
    refreshToken: "",
    scope: "",
    linkedAt: "",
  });
  // Actually delete - for blob overwrite with empty is bad. Let me write delete logic.

  const blob = sessionPath(userId);
  if (blobStorageEnabled()) {
    await blobWriteText(blob, "{}");
    return;
  }
  const { writeSpotifyFs } = await import("./spotifyStoreFs.js");
  await writeSpotifyFs(fsPath(userId), "{}");
}

export function isSpotifySessionValid(
  session: StoredSpotifySession | null,
): session is StoredSpotifySession {
  return Boolean(session?.refreshToken?.trim());
}
