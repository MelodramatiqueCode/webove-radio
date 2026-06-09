import { getAuthToken } from "./auth";
import type { Campaign, CampaignAutoPlaySettings, CampaignsData } from "../types";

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

export async function fetchCampaignsBundle(): Promise<CampaignsData> {
  const res = await fetch("/api/campaigns");
  if (!res.ok) {
    const fallback = await fetch("/campaigns.json");
    if (!fallback.ok) {
      return { campaigns: [], timezone: "Europe/Bratislava" };
    }
    return fallback.json() as Promise<CampaignsData>;
  }
  return res.json() as Promise<CampaignsData>;
}

export async function uploadCampaignSpot(input: {
  title: string;
  client: string;
  description?: string;
  duration?: string;
  active?: boolean;
  schedule?: Campaign["schedule"];
  file?: File;
  url?: string;
}): Promise<Campaign> {
  const body: Record<string, unknown> = {
    title: input.title,
    client: input.client,
    description: input.description,
    duration: input.duration,
    active: input.active,
    schedule: input.schedule,
    url: input.url,
  };

  if (input.file) {
    const buffer = await input.file.arrayBuffer();
    body.dataBase64 = arrayBufferToBase64(buffer);
    body.fileName = input.file.name;
  }

  const res = await fetch("/api/campaigns", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    campaign?: Campaign;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Upload kampane zlyhal");
  if (!data.campaign) throw new Error("Neplatná odpoveď servera");
  return data.campaign;
}

export async function updateCampaign(
  id: string,
  input: {
    title?: string;
    client?: string;
    description?: string;
    duration?: string;
    active?: boolean;
    schedule?: Campaign["schedule"];
    file?: File | null;
  },
): Promise<Campaign> {
  const body: Record<string, unknown> = {
    title: input.title,
    client: input.client,
    description: input.description,
    duration: input.duration,
    active: input.active,
    schedule: input.schedule,
  };
  if (input.file) {
    const buffer = await input.file.arrayBuffer();
    body.dataBase64 = arrayBufferToBase64(buffer);
    body.fileName = input.file.name;
  }
  const res = await fetch(`/api/campaigns?id=${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    campaign?: Campaign;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Úprava kampane zlyhala");
  if (!data.campaign) throw new Error("Neplatná odpoveď servera");
  return data.campaign;
}

export async function deleteCustomCampaign(id: string): Promise<void> {
  const res = await fetch(`/api/campaigns?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Zmazanie zlyhalo");
}

export async function saveCampaignSettings(input: {
  timezone: string;
  autoPlay: CampaignAutoPlaySettings;
}): Promise<CampaignsData> {
  const res = await fetch("/api/campaigns", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "settings", ...input }),
  });
  const data = (await res.json().catch(() => ({}))) as CampaignsData & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Uloženie nastavení zlyhalo");
  return data;
}
