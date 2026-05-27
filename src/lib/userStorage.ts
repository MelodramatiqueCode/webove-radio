import type { User, UserPrefs } from "../types";

const ACTIVE_USER_KEY = "webove-radio:active-user";
const PREFS_PREFIX = "webove-radio:prefs:";

const DEFAULT_PREFS: UserPrefs = {
  volume: 0.85,
  playlistId: null,
  muted: false,
};

export function getStoredUserId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_USER_KEY);
  } catch {
    return null;
  }
}

export function setStoredUserId(userId: string): void {
  try {
    localStorage.setItem(ACTIVE_USER_KEY, userId);
  } catch {
    /* ignore */
  }
}

export function clearStoredUserId(): void {
  try {
    localStorage.removeItem(ACTIVE_USER_KEY);
  } catch {
    /* ignore */
  }
}

export function getUserPrefs(userId: string): UserPrefs {
  try {
    const raw = localStorage.getItem(`${PREFS_PREFIX}${userId}`);
    if (!raw) return { ...DEFAULT_PREFS };
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveUserPrefs(userId: string, prefs: Partial<UserPrefs>): void {
  try {
    const current = getUserPrefs(userId);
    localStorage.setItem(
      `${PREFS_PREFIX}${userId}`,
      JSON.stringify({ ...current, ...prefs }),
    );
  } catch {
    /* ignore */
  }
}

export function filterPlaylistsForUser(
  playlists: import("../types").Playlist[],
  user: User,
): import("../types").Playlist[] {
  if (!user.playlistIds) return playlists;
  const allowed = new Set(user.playlistIds);
  return playlists.filter((p) => allowed.has(p.id));
}

export function filterCampaignsForUser(
  campaigns: import("../types").Campaign[],
  user: User,
): import("../types").Campaign[] {
  const active = campaigns.filter((c) => c.active !== false);
  if (user.campaignIds === undefined || user.campaignIds === null) return active;
  if (user.campaignIds.length === 0) return [];
  const allowed = new Set(user.campaignIds);
  return active.filter((c) => allowed.has(c.id));
}

export function userCanAccessCampaigns(user: User): boolean {
  if (user.campaignIds === undefined || user.campaignIds === null) return true;
  return user.campaignIds.length > 0;
}

export const ROLE_LABELS: Record<User["role"], string> = {
  client: "Klient",
  staff: "Personál",
  admin: "Admin",
};
