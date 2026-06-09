import { getAuthToken } from "./auth";
import type { Announcement } from "../types";

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function fetchAnnouncements(): Promise<Announcement[]> {
  const token = getAuthToken();
  if (!token) return [];

  const res = await fetch("/api/announcements", { headers: authHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as { announcements?: Announcement[] };
  return data.announcements ?? [];
}

export async function fetchDueAnnouncement(): Promise<Announcement | null> {
  const token = getAuthToken();
  if (!token) return null;

  const res = await fetch("/api/announcements?mode=due", { headers: authHeaders() });
  if (!res.ok) return null;
  const data = (await res.json()) as { announcement?: Announcement | null };
  return data.announcement ?? null;
}

export async function createAnnouncement(input: {
  title: string;
  playNow?: boolean;
  playAt?: string;
  priority?: Announcement["priority"];
  file?: File;
  url?: string;
  duration?: string;
}): Promise<Announcement> {
  const body: Record<string, unknown> = {
    title: input.title,
    playNow: input.playNow,
    playAt: input.playAt,
    priority: input.priority,
    url: input.url,
    duration: input.duration,
  };

  if (input.file) {
    const buffer = await input.file.arrayBuffer();
    body.dataBase64 = arrayBufferToBase64(buffer);
    body.fileName = input.file.name;
  }

  const res = await fetch("/api/announcements", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as {
    announcement?: Announcement;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error ?? "Nepodarilo sa vytvoriť hlášku");
  }

  if (!data.announcement) {
    throw new Error("Neplatná odpoveď servera");
  }

  return data.announcement;
}

export async function markAnnouncementPlayed(
  id: string,
  playedBy: string,
): Promise<void> {
  const token = getAuthToken();
  if (!token) return;

  await fetch(`/api/announcements?id=${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status: "played", playedBy }),
  });
}

export async function cancelAnnouncement(id: string): Promise<void> {
  const token = getAuthToken();
  if (!token) return;

  await fetch(`/api/announcements?id=${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status: "cancelled" }),
  });
}

export function canManageAnnouncements(user: { role: string }): boolean {
  return user.role === "staff" || user.role === "admin";
}
