import { getAuthToken } from "./auth";
import { deviceHeaders } from "./deviceStorage";
import type {
  CampaignAssignment,
  DeviceConfigResponse,
  NetworkDevice,
  NetworkOverview,
  PlayEvent,
  Venue,
} from "../types";

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export async function fetchNetworkOverview(): Promise<NetworkOverview> {
  const res = await fetch("/api/network-devices?overview=1", {
    headers: authHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as NetworkOverview & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Načítanie siete zlyhalo");
  return data;
}

export async function fetchVenues(): Promise<Venue[]> {
  const res = await fetch("/api/network-venues", { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as { venues?: Venue[]; error?: string };
  if (!res.ok) throw new Error(data.error ?? "Načítanie prevádzok zlyhalo");
  return data.venues ?? [];
}

export async function setVenueLicenseUser(
  venueId: string,
  licenseUserId: string | null,
): Promise<Venue> {
  const res = await fetch("/api/network-venues", {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ venueId, licenseUserId }),
  });
  const data = (await res.json().catch(() => ({}))) as { venue?: Venue; error?: string };
  if (!res.ok || !data.venue) throw new Error(data.error ?? "Uloženie zlyhalo");
  return data.venue;
}

export async function importVenuesCsv(csv: string): Promise<{
  created: number;
  updated: number;
  venues: Venue[];
}> {
  const res = await fetch("/api/network-venues", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ csv }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    created?: number;
    updated?: number;
    venues?: Venue[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Import zlyhal");
  return {
    created: data.created ?? 0,
    updated: data.updated ?? 0,
    venues: data.venues ?? [],
  };
}

export async function createNetworkDevice(input: {
  venueId: string;
  label: string;
}): Promise<{ device: NetworkDevice; token: string }> {
  const res = await fetch("/api/network-devices", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    device?: NetworkDevice;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.device || !data.token) {
    throw new Error(data.error ?? "Vytvorenie zariadenia zlyhalo");
  }
  return { device: data.device, token: data.token };
}

export async function deleteNetworkDevice(id: string): Promise<void> {
  const res = await fetch(`/api/network-devices?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Zmazanie zlyhalo");
}

export async function fetchAssignments(): Promise<CampaignAssignment[]> {
  const res = await fetch("/api/network-assignments", { headers: authHeaders() });
  const data = (await res.json().catch(() => ({}))) as {
    assignments?: CampaignAssignment[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Načítanie priradení zlyhalo");
  return data.assignments ?? [];
}

export async function saveAssignment(
  assignment: Partial<CampaignAssignment> & { campaignIds: string[] },
): Promise<CampaignAssignment> {
  const res = await fetch("/api/network-assignments", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(assignment),
  });
  const data = (await res.json().catch(() => ({}))) as {
    assignment?: CampaignAssignment;
    error?: string;
  };
  if (!res.ok || !data.assignment) throw new Error(data.error ?? "Uloženie zlyhalo");
  return data.assignment;
}

export async function deleteAssignment(id: string): Promise<void> {
  const res = await fetch(`/api/network-assignments?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Zmazanie zlyhalo");
}

export async function fetchDeviceConfig(): Promise<DeviceConfigResponse | null> {
  const headers = deviceHeaders();
  if (!headers["X-Device-Token"]) return null;

  try {
    const res = await fetch("/api/network-device-config", { headers });
    if (!res.ok) return null;
    return (await res.json()) as DeviceConfigResponse;
  } catch {
    return null;
  }
}

export async function sendDeviceHeartbeat(extra?: {
  firmwareVersion?: string;
  status?: "online" | "offline" | "error";
  lastError?: string;
}): Promise<void> {
  const device = deviceHeaders();
  if (!device["X-Device-Token"]) return;
  const headers: Record<string, string> = {
    ...device,
    "Content-Type": "application/json",
  };

  try {
    await fetch("/api/network-devices", {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "heartbeat", ...extra }),
    });
  } catch {
    /* ignore */
  }
}

export async function fetchPlayEvents(query?: {
  from?: string;
  to?: string;
  venueId?: string;
  deviceId?: string;
  campaignId?: string;
}): Promise<PlayEvent[]> {
  const params = new URLSearchParams();
  if (query?.from) params.set("from", query.from);
  if (query?.to) params.set("to", query.to);
  if (query?.venueId) params.set("venueId", query.venueId);
  if (query?.deviceId) params.set("deviceId", query.deviceId);
  if (query?.campaignId) params.set("campaignId", query.campaignId);

  const res = await fetch(`/api/network-play-events?${params}`, {
    headers: authHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    events?: PlayEvent[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Načítanie logov zlyhalo");
  return data.events ?? [];
}

export function proofOfPlayReportUrl(query?: { from?: string; to?: string }): string {
  const params = new URLSearchParams({ format: "csv" });
  if (query?.from) params.set("from", query.from);
  if (query?.to) params.set("to", query.to);
  return `/api/network-play-events?${params}`;
}
