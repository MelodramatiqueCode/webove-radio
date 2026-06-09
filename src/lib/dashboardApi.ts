import { getAuthToken } from "./auth";

export type DashboardStream = {
  status: "off" | "live" | "paused";
  playlistName: string;
  currentTitle: string | null;
  currentArtist: string | null;
  currentKind: string | null;
  isBreak: boolean;
  breakQueueLength: number;
  campaignAutoEnabled: boolean;
  listenUrl: string;
};

export type DashboardBroadcastEntry = {
  id: string;
  kind: "music" | "campaign" | "announcement";
  sourceId?: string;
  title: string;
  subtitle: string;
  playedAt: string;
};

export type DashboardPayload = {
  stream: DashboardStream;
  marketplace: {
    pendingPayment: number;
    awaitingApproval: number;
  };
  broadcastLog: DashboardBroadcastEntry[];
  isAdmin: boolean;
};

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchDashboard(): Promise<DashboardPayload | null> {
  const res = await fetch("/api/dashboard", { headers: authHeaders() });
  if (!res.ok) return null;
  return res.json() as Promise<DashboardPayload>;
}

export function formatDashboardTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("sk-SK", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function breakKindLabel(kind: string | null): string {
  if (kind === "campaign") return "Reklama";
  if (kind === "announcement") return "Hláška";
  return "Hudba";
}
