import fs from "fs/promises";
import path from "path";
import type { StreamState } from "./streamStore.js";

function streamPath(): string {
  const root = process.env.COMPLIANCE_DATA_DIR ?? path.join(process.cwd(), "data");
  return path.join(root, "stream", "state.json");
}

function defaultState(): StreamState {
  const now = new Date().toISOString();
  return {
    status: "off",
    playlistId: "",
    playlistName: "",
    queue: [],
    queueIndex: 0,
    currentTrack: null,
    trackStartedAt: null,
    breakQueue: [],
    campaignAutoEnabled: false,
    campaignAutoPlaysPerHour: 2,
    campaignAutoIndex: 0,
    lastCampaignAutoAt: null,
    campaignTimezone: "Europe/Bratislava",
    onlyDuringMusicBreaks: true,
    updatedAt: now,
    updatedBy: "system",
  };
}

export async function readStreamStateFs(): Promise<StreamState> {
  try {
    const raw = await fs.readFile(streamPath(), "utf8");
    return { ...defaultState(), ...(JSON.parse(raw) as Partial<StreamState>) };
  } catch {
    return defaultState();
  }
}

export async function writeStreamStateFs(state: StreamState): Promise<void> {
  await fs.mkdir(path.dirname(streamPath()), { recursive: true });
  await fs.writeFile(streamPath(), JSON.stringify(state, null, 2), "utf8");
}
