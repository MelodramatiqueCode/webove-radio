import type { User } from "../types";

const TOKEN_KEY = "webove-radio:auth-token";

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export async function loginWithEmail(
  email: string,
  password: string,
): Promise<{ token: string; userId: string }> {
  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    userId?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error ?? "Prihlásenie zlyhalo");
  }

  if (!data.token || !data.userId) {
    throw new Error("Neplatná odpoveď servera");
  }

  setAuthToken(data.token);
  return { token: data.token, userId: data.userId };
}

export async function fetchSession(): Promise<string | null> {
  const token = getAuthToken();
  if (!token) return null;

  const res = await fetch("/api/session", {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    clearAuthToken();
    return null;
  }

  const data = (await res.json()) as { userId?: string };
  return data.userId ?? null;
}

export function logoutAuth(): void {
  clearAuthToken();
}

export async function fetchMe(): Promise<User> {
  const token = getAuthToken();
  if (!token) throw new Error("Nie ste prihlásený");
  const res = await fetch("/api/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => ({}))) as { user?: User; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error ?? "Profil sa nepodarilo načítať");
  }
  return data.user;
}

export async function exchangeLoginTicket(ticket: string): Promise<{
  token: string;
  userId: string;
  user: User;
}> {
  const res = await fetch(`/api/auth-ticket?ticket=${encodeURIComponent(ticket)}`);
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    userId?: string;
    user?: User;
    error?: string;
  };
  if (!res.ok || !data.token || !data.userId || !data.user) {
    throw new Error(data.error ?? "Prihlásenie cez Spotify zlyhalo");
  }
  setAuthToken(data.token);
  return { token: data.token, userId: data.userId, user: data.user };
}

export async function fetchSpotifyLoginUrl(): Promise<string> {
  const res = await fetch("/api/spotify?mode=login-auth-url");
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error ?? "Spotify prihlásenie nie je dostupné");
  }
  return data.url;
}
