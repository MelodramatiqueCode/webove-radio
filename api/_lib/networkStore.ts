import crypto from "crypto";
import {
  blobReadText,
  blobStorageEnabled,
  blobWriteText,
} from "./blobStore.js";
import { resolveVenueContentPolicy } from "./contentPolicy.js";
import { createDeviceToken, hashDeviceToken } from "./deviceAuth.js";
import { getCampaignSettings } from "./campaignStore.js";
import type {
  CampaignAssignment,
  Device,
  DeviceConfigResponse,
  DeviceStatus,
  NetworkRegistry,
  PlayEvent,
  Venue,
  VenueImportRow,
} from "./networkTypes.js";

const REGISTRY_BLOB = "network/registry.json";
const REGISTRY_FS = "registry.json";
const PLAY_EVENTS_BLOB = "network/play-events.json";
const PLAY_EVENTS_FS = "play-events.json";
const MAX_PLAY_EVENTS = 50_000;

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
  const { readNetworkFs } = await import("./networkStoreFs.js");
  const data = await readNetworkFs(fsPath);
  if (!data) return fallback;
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
  const { writeNetworkFs } = await import("./networkStoreFs.js");
  await writeNetworkFs(fsPath, json);
}

const emptyRegistry = (): NetworkRegistry => ({
  venues: [],
  devices: [],
  assignments: [],
});

export async function getRegistry(): Promise<NetworkRegistry> {
  return readJson(REGISTRY_BLOB, REGISTRY_FS, emptyRegistry());
}

export async function saveRegistry(registry: NetworkRegistry): Promise<void> {
  await writeJson(REGISTRY_BLOB, REGISTRY_FS, registry);
}

export async function getVenues(): Promise<Venue[]> {
  return (await getRegistry()).venues;
}

export async function getDevices(): Promise<Device[]> {
  return (await getRegistry()).devices;
}

export async function getAssignments(): Promise<CampaignAssignment[]> {
  return (await getRegistry()).assignments;
}

export async function upsertVenues(imported: VenueImportRow[]): Promise<{
  created: number;
  updated: number;
  venues: Venue[];
}> {
  const registry = await getRegistry();
  let created = 0;
  let updated = 0;
  const now = new Date().toISOString();

  for (const row of imported) {
    const name = row.name?.trim();
    if (!name) continue;

    const tags =
      typeof row.tags === "string"
        ? row.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean)
        : undefined;

    const lat =
      row.lat != null && row.lat !== ""
        ? Number(row.lat)
        : undefined;
    const lng =
      row.lng != null && row.lng !== ""
        ? Number(row.lng)
        : undefined;

    const existingIdx = registry.venues.findIndex(
      (v) =>
        (row.externalId && v.externalId === row.externalId) ||
        (v.name === name && v.address === row.address?.trim()),
    );

    const venue: Venue = {
      id:
        existingIdx >= 0
          ? registry.venues[existingIdx].id
          : crypto.randomUUID(),
      externalId: row.externalId?.trim() || undefined,
      name,
      address: row.address?.trim(),
      city: row.city?.trim(),
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
      region: row.region?.trim(),
      clientId: row.clientId?.trim(),
      tags,
      createdAt: existingIdx >= 0 ? registry.venues[existingIdx].createdAt : now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      registry.venues[existingIdx] = venue;
      updated++;
    } else {
      registry.venues.push(venue);
      created++;
    }
  }

  await saveRegistry(registry);
  return { created, updated, venues: registry.venues };
}

export async function createDevice(input: {
  venueId: string;
  label: string;
}): Promise<{ device: Device; token: string }> {
  const registry = await getRegistry();
  const venue = registry.venues.find((v) => v.id === input.venueId);
  if (!venue) throw new Error("Prevádzka neexistuje");

  const deviceId = crypto.randomUUID();
  const token = createDeviceToken(deviceId);
  const now = new Date().toISOString();

  const device: Device = {
    id: deviceId,
    venueId: input.venueId,
    label: input.label.trim() || `Player ${venue.name}`,
    tokenHash: hashDeviceToken(token),
    status: "offline",
    createdAt: now,
    updatedAt: now,
  };

  registry.devices.push(device);
  await saveRegistry(registry);
  return { device, token };
}

export async function deleteDevice(deviceId: string): Promise<boolean> {
  const registry = await getRegistry();
  const before = registry.devices.length;
  registry.devices = registry.devices.filter((d) => d.id !== deviceId);
  if (registry.devices.length === before) return false;
  await saveRegistry(registry);
  return true;
}

export async function recordDeviceHeartbeat(
  deviceId: string,
  payload?: { firmwareVersion?: string; status?: DeviceStatus; lastError?: string },
): Promise<Device | null> {
  const registry = await getRegistry();
  const idx = registry.devices.findIndex((d) => d.id === deviceId);
  if (idx < 0) return null;

  const now = new Date().toISOString();
  registry.devices[idx] = {
    ...registry.devices[idx],
    status: payload?.status ?? "online",
    firmwareVersion: payload?.firmwareVersion ?? registry.devices[idx].firmwareVersion,
    lastError: payload?.lastError,
    lastSeenAt: now,
    updatedAt: now,
  };
  await saveRegistry(registry);
  return registry.devices[idx];
}

export function resolveCampaignIdsForVenue(
  venue: Venue,
  assignments: CampaignAssignment[],
): string[] | null {
  const active = assignments.filter((a) => a.active !== false);
  if (active.length === 0) return null;

  const matched = active
    .filter((a) => {
      if (a.allVenues) return true;
      if (a.venueIds?.includes(venue.id)) return true;
      if (venue.region && a.regions?.includes(venue.region)) return true;
      if (venue.tags?.length && a.tags?.some((t) => venue.tags!.includes(t))) return true;
      return false;
    })
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  if (matched.length === 0) return null;

  const ids = new Set<string>();
  for (const a of matched) {
    for (const id of a.campaignIds) ids.add(id);
  }
  return [...ids];
}

export async function getDeviceConfig(deviceId: string): Promise<DeviceConfigResponse | null> {
  const registry = await getRegistry();
  const device = registry.devices.find((d) => d.id === deviceId);
  if (!device) return null;

  const venue = registry.venues.find((v) => v.id === device.venueId);
  if (!venue) return null;

  const settings = await getCampaignSettings();
  const campaignIds = resolveCampaignIdsForVenue(venue, registry.assignments);
  const contentPolicy = await resolveVenueContentPolicy({
    licenseUserId: venue.licenseUserId,
    isNetworkDevice: true,
  });

  return {
    deviceId: device.id,
    venue,
    campaignIds,
    playlistIds: null,
    timezone: settings.timezone,
    autoPlay: settings.autoPlay,
    contentPolicy,
  };
}

export async function updateVenueLicenseUser(
  venueId: string,
  licenseUserId: string | null,
): Promise<Venue | null> {
  const registry = await getRegistry();
  const idx = registry.venues.findIndex((v) => v.id === venueId);
  if (idx < 0) return null;

  const now = new Date().toISOString();
  registry.venues[idx] = {
    ...registry.venues[idx],
    licenseUserId: licenseUserId ?? undefined,
    updatedAt: now,
  };
  await saveRegistry(registry);
  return registry.venues[idx];
}

export async function saveAssignment(
  assignment: Omit<CampaignAssignment, "createdAt" | "updatedAt" | "id"> & { id?: string },
): Promise<CampaignAssignment> {
  const registry = await getRegistry();
  const now = new Date().toISOString();
  const id = assignment.id ?? crypto.randomUUID();
  const idx = registry.assignments.findIndex((a) => a.id === id);

  const full: CampaignAssignment = {
    id,
    campaignIds: assignment.campaignIds,
    venueIds: assignment.venueIds,
    regions: assignment.regions,
    tags: assignment.tags,
    allVenues: assignment.allVenues,
    active: assignment.active ?? true,
    priority: assignment.priority ?? 0,
    notes: assignment.notes,
    createdAt: idx >= 0 ? registry.assignments[idx].createdAt : now,
    updatedAt: now,
  };

  if (idx >= 0) registry.assignments[idx] = full;
  else registry.assignments.push(full);

  await saveRegistry(registry);
  return full;
}

export async function deleteAssignment(id: string): Promise<boolean> {
  const registry = await getRegistry();
  const before = registry.assignments.length;
  registry.assignments = registry.assignments.filter((a) => a.id !== id);
  if (registry.assignments.length === before) return false;
  await saveRegistry(registry);
  return true;
}

export async function getPlayEvents(): Promise<PlayEvent[]> {
  return readJson<PlayEvent[]>(PLAY_EVENTS_BLOB, PLAY_EVENTS_FS, []);
}

export async function appendPlayEvents(events: PlayEvent[]): Promise<number> {
  const existing = await getPlayEvents();
  const merged = [...existing, ...events].slice(-MAX_PLAY_EVENTS);
  await writeJson(PLAY_EVENTS_BLOB, PLAY_EVENTS_FS, merged);
  return merged.length;
}

export function filterPlayEvents(
  events: PlayEvent[],
  query: {
    from?: string;
    to?: string;
    venueId?: string;
    deviceId?: string;
    campaignId?: string;
    clientId?: string;
  },
): PlayEvent[] {
  let result = events;
  if (query.from) {
    const fromMs = Date.parse(query.from);
    result = result.filter((e) => Date.parse(e.startedAt) >= fromMs);
  }
  if (query.to) {
    const toMs = Date.parse(query.to);
    result = result.filter((e) => Date.parse(e.startedAt) <= toMs);
  }
  if (query.venueId) result = result.filter((e) => e.venueId === query.venueId);
  if (query.deviceId) result = result.filter((e) => e.deviceId === query.deviceId);
  if (query.campaignId) result = result.filter((e) => e.campaignId === query.campaignId);
  if (query.clientId) {
    const registryVenues = new Set(
      result.map((e) => e.venueId),
    );
    void registryVenues;
  }
  return result;
}

export async function buildNetworkOverview(): Promise<{
  venues: Venue[];
  devices: (Device & { venue?: Venue })[];
  assignments: CampaignAssignment[];
  stats: {
    venueCount: number;
    deviceCount: number;
    onlineCount: number;
    offlineCount: number;
    playsLast24h: number;
  };
}> {
  const registry = await getRegistry();
  const events = await getPlayEvents();
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const playsLast24h = events.filter((e) => Date.parse(e.startedAt) >= dayAgo).length;

  const venueById = new Map(registry.venues.map((v) => [v.id, v]));
  const onlineThreshold = Date.now() - 5 * 60 * 1000;

  const devices = registry.devices.map((d) => {
    const venue = venueById.get(d.venueId);
    const seen = d.lastSeenAt ? Date.parse(d.lastSeenAt) : 0;
    const derivedStatus: DeviceStatus =
      seen >= onlineThreshold ? "online" : d.status === "error" ? "error" : "offline";
    return { ...d, status: derivedStatus, venue };
  });

  const onlineCount = devices.filter((d) => d.status === "online").length;

  return {
    venues: registry.venues,
    devices,
    assignments: registry.assignments,
    stats: {
      venueCount: registry.venues.length,
      deviceCount: registry.devices.length,
      onlineCount,
      offlineCount: registry.devices.length - onlineCount,
      playsLast24h,
    },
  };
}
