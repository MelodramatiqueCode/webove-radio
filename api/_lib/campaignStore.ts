import fs from "fs/promises";
import path from "path";
import {
  blobReadBuffer,
  blobReadText,
  blobStorageEnabled,
  blobWriteBuffer,
  blobWriteText,
} from "./blobStore.js";
import { activeBookingsAsCampaigns, getBookings } from "./marketplaceStore.js";
import type { CampaignAutoPlaySettings, StoredCampaign } from "./campaignSchedule.js";

const CUSTOM_PATH = "campaigns/custom.json";
const SETTINGS_PATH = "campaigns/settings.json";

async function readJson<T>(blobPath: string, fsPath: string, fallback: T): Promise<T> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(blobPath);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  const { readCampaignFs } = await import("./campaignStoreFs.js");
  const data = await readCampaignFs(fsPath);
  if (data === null) return fallback;
  try {
    return JSON.parse(data) as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(blobPath: string, fsPath: string, data: T): Promise<void> {
  const json = JSON.stringify(data, null, 2);
  if (blobStorageEnabled()) {
    await blobWriteText(blobPath, json);
    return;
  }
  const { writeCampaignFs } = await import("./campaignStoreFs.js");
  await writeCampaignFs(fsPath, json);
}

async function fetchStaticCampaigns(): Promise<StoredCampaign[]> {
  try {
    const localPath = path.join(process.cwd(), "public", "campaigns.json");
    const raw = await fs.readFile(localPath, "utf8");
    const data = JSON.parse(raw) as { campaigns?: StoredCampaign[] };
    return data.campaigns ?? [];
  } catch {
    const host =
      process.env.VERCEL_PROJECT_PRODUCTION_URL ??
      process.env.VERCEL_URL ??
      "webove-radio.vercel.app";
    const origin = host.startsWith("http") ? host : `https://${host}`;
    const res = await fetch(`${origin}/campaigns.json`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { campaigns?: StoredCampaign[] };
    return data.campaigns ?? [];
  }
}

export async function getCustomCampaigns(): Promise<StoredCampaign[]> {
  return readJson<StoredCampaign[]>(CUSTOM_PATH, "custom.json", []);
}

export async function saveCustomCampaigns(campaigns: StoredCampaign[]): Promise<void> {
  await writeJson(CUSTOM_PATH, "custom.json", campaigns.slice(0, 500));
}

export async function getCampaignSettings(): Promise<{
  timezone: string;
  autoPlay: CampaignAutoPlaySettings;
}> {
  const fallback = {
    timezone: "Europe/Bratislava",
    autoPlay: { enabled: false, playsPerHour: 2, onlyDuringMusic: true },
  };
  return readJson(SETTINGS_PATH, "settings.json", fallback);
}

export async function saveCampaignSettings(settings: {
  timezone: string;
  autoPlay: CampaignAutoPlaySettings;
}): Promise<void> {
  await writeJson(SETTINGS_PATH, "settings.json", settings);
}

export async function getAllCampaigns(): Promise<{
  timezone: string;
  autoPlay: CampaignAutoPlaySettings;
  campaigns: StoredCampaign[];
}> {
  const [staticCampaigns, custom, settings, bookings] = await Promise.all([
    fetchStaticCampaigns(),
    getCustomCampaigns(),
    getCampaignSettings(),
    getBookings(),
  ]);

  const marketplace = activeBookingsAsCampaigns(bookings).map((c) => ({
    id: c.id,
    title: c.title,
    client: c.client,
    description: c.description,
    duration: c.duration,
    url: c.url,
    active: c.active,
    schedule: c.schedule,
  }));

  const map = new Map<string, StoredCampaign>();
  for (const c of staticCampaigns) map.set(c.id, { ...c, source: "static" });
  for (const c of custom) map.set(c.id, { ...c, source: "custom" });
  for (const c of marketplace) {
    map.set(c.id, { ...c, source: "marketplace" });
  }

  return {
    timezone: settings.timezone,
    autoPlay: settings.autoPlay,
    campaigns: [...map.values()],
  };
}

export async function addCustomCampaign(campaign: StoredCampaign): Promise<void> {
  const campaigns = await getCustomCampaigns();
  const idx = campaigns.findIndex((c) => c.id === campaign.id);
  if (idx >= 0) campaigns[idx] = campaign;
  else campaigns.unshift(campaign);
  await saveCustomCampaigns(campaigns);
}

export async function deleteCampaignAudio(id: string): Promise<void> {
  if (blobStorageEnabled()) {
    try {
      const { del } = await import("@vercel/blob");
      await del(campaignAudioBlobPath(id));
    } catch {
      /* už neexistuje alebo sa nepodarilo zmazať */
    }
    return;
  }
  const { deleteCampaignSpotFs } = await import("./campaignStoreFs.js");
  await deleteCampaignSpotFs(id);
}

export async function removeCustomCampaign(id: string): Promise<boolean> {
  const campaigns = await getCustomCampaigns();
  const next = campaigns.filter((c) => c.id !== id);
  if (next.length === campaigns.length) return false;
  await saveCustomCampaigns(next);
  await deleteCampaignAudio(id);
  return true;
}

function campaignAudioBlobPath(id: string): string {
  return `campaigns/spots/${id}.mp3`;
}

export async function writeCampaignAudio(id: string, buffer: Buffer): Promise<string> {
  // Audio sa ukladá privately a servuje cez autorizovaný proxy endpoint
  // (store je private — verejné URL by zlyhali).
  if (blobStorageEnabled()) {
    await blobWriteBuffer(campaignAudioBlobPath(id), buffer, "audio/mpeg");
    return `/api/campaign-audio?id=${encodeURIComponent(id)}`;
  }
  const { writeCampaignSpotFs } = await import("./campaignStoreFs.js");
  await writeCampaignSpotFs(id, buffer);
  return `/api/campaign-audio?id=${encodeURIComponent(id)}`;
}

export async function readCampaignAudio(id: string): Promise<Buffer | null> {
  if (blobStorageEnabled()) {
    return blobReadBuffer(campaignAudioBlobPath(id));
  }
  const { readCampaignSpotFs } = await import("./campaignStoreFs.js");
  return readCampaignSpotFs(id);
}
