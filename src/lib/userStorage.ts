import type { User, UserPrefs } from "../types";

const ACTIVE_USER_KEY = "webove-radio:active-user";
const PREFS_PREFIX = "webove-radio:prefs:";

const DEFAULT_PREFS: UserPrefs = {
  volume: 0.85,
  playlistId: null,
  muted: false,
  shuffle: false,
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
  const personal = playlists.filter(
    (p) => p.ownerId === user.id || p.id.startsWith(`my-${user.id}-`),
  );
  if (!user.playlistIds) {
    return playlists;
  }
  const allowed = new Set(user.playlistIds);
  const shared = playlists.filter((p) => allowed.has(p.id));
  const map = new Map<string, import("../types").Playlist>();
  for (const p of [...shared, ...personal]) map.set(p.id, p);
  return [...map.values()];
}

export function filterCampaignsForUser(
  campaigns: import("../types").Campaign[],
  user: User,
): import("../types").Campaign[] {
  const active = campaigns.filter((c) => c.active !== false);
  // Admin a staff kampane spravujú — vidia vždy všetky.
  if (user.role === "admin" || user.role === "staff") return active;
  if (user.campaignIds === undefined || user.campaignIds === null) return active;
  if (user.campaignIds.length === 0) return [];
  const allowed = new Set(user.campaignIds);
  return active.filter((c) => allowed.has(c.id));
}

export function userCanAccessCampaigns(user: User): boolean {
  if (user.role === "admin" || user.role === "staff") return true;
  if (user.campaignIds === undefined || user.campaignIds === null) return true;
  return user.campaignIds.length > 0;
}

export const ROLE_LABELS: Record<User["role"], string> = {
  client: "Klient",
  staff: "Personál",
  admin: "Admin",
};

const AUTO_PLAY_PREFIX = "webove-radio:auto-play:";
const PLAYS_PER_HOUR_PREFIX = "webove-radio:plays-per-hour:";

export function getAutoPlayEnabled(userId: string, defaultEnabled: boolean): boolean {
  try {
    const raw = localStorage.getItem(`${AUTO_PLAY_PREFIX}${userId}`);
    if (raw === null) return defaultEnabled;
    return raw === "1";
  } catch {
    return defaultEnabled;
  }
}

export function setAutoPlayEnabled(userId: string, enabled: boolean): void {
  try {
    localStorage.setItem(`${AUTO_PLAY_PREFIX}${userId}`, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
}

export function canForceCampaignPlay(user: User): boolean {
  return user.role === "staff" || user.role === "admin";
}

export function getPlaysPerHour(userId: string, defaultValue: number): number {
  try {
    const raw = localStorage.getItem(`${PLAYS_PER_HOUR_PREFIX}${userId}`);
    if (raw === null) return defaultValue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 1) return defaultValue;
    return Math.min(60, Math.round(n));
  } catch {
    return defaultValue;
  }
}

export function setPlaysPerHour(userId: string, value: number): void {
  try {
    localStorage.setItem(
      `${PLAYS_PER_HOUR_PREFIX}${userId}`,
      String(Math.min(60, Math.max(1, Math.round(value)))),
    );
  } catch {
    /* ignore */
  }
}

const RESUME_PREFIX = "webove-radio:resume:";

export type ResumePlayback = {
  playlistId: string;
  trackId: string;
  currentTime: number;
};

export function getResumePlayback(userId: string): ResumePlayback | null {
  try {
    const raw = localStorage.getItem(`${RESUME_PREFIX}${userId}`);
    if (!raw) return null;
    const v = JSON.parse(raw) as ResumePlayback;
    if (!v?.playlistId || !v?.trackId) return null;
    return { ...v, currentTime: Number(v.currentTime) || 0 };
  } catch {
    return null;
  }
}

export function setResumePlayback(userId: string, value: ResumePlayback): void {
  try {
    localStorage.setItem(`${RESUME_PREFIX}${userId}`, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function clearResumePlayback(userId: string): void {
  try {
    localStorage.removeItem(`${RESUME_PREFIX}${userId}`);
  } catch {
    /* ignore */
  }
}

const MAX_PER_BREAK_PREFIX = "webove-radio:max-per-break:";

export function getMaxPerBreak(userId: string, defaultValue: number): number {
  try {
    const raw = localStorage.getItem(`${MAX_PER_BREAK_PREFIX}${userId}`);
    if (raw === null) return defaultValue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 1) return defaultValue;
    return Math.min(10, Math.round(n));
  } catch {
    return defaultValue;
  }
}

export function setMaxPerBreak(userId: string, value: number): void {
  try {
    localStorage.setItem(
      `${MAX_PER_BREAK_PREFIX}${userId}`,
      String(Math.min(10, Math.max(1, Math.round(value)))),
    );
  } catch {
    /* ignore */
  }
}
