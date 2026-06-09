import {
  blobReadText,
  blobStorageEnabled,
  blobWriteText,
} from "./blobStore.js";

export type StreamPlaybackKind = "music" | "campaign" | "announcement";

export type StreamTrack = {
  id: string;
  title: string;
  artist: string;
  url: string;
  durationSec?: number;
  kind?: StreamPlaybackKind;
  sourceId?: string;
};

export type StreamStatus = "off" | "live" | "paused";

export type StreamResumeMusic = {
  queueIndex: number;
  trackStartedAt: string;
};

export type StreamState = {
  status: StreamStatus;
  playlistId: string;
  playlistName: string;
  queue: StreamTrack[];
  queueIndex: number;
  currentTrack: StreamTrack | null;
  trackStartedAt: string | null;
  breakQueue: StreamTrack[];
  resumeMusic?: StreamResumeMusic;
  campaignAutoEnabled: boolean;
  campaignAutoPlaysPerHour: number;
  /** Použiť rýchlosť nastavenú na kampani (per-kampaň) namiesto globálnej. */
  campaignAutoPerCampaign?: boolean;
  campaignAutoIndex: number;
  lastCampaignAutoAt: string | null;
  /** Posledné prehratie per kampaň (pre per-kampaň režim) — id → ISO čas. */
  lastCampaignAutoByCampaign?: Record<string, string>;
  campaignTimezone: string;
  onlyDuringMusicBreaks: boolean;
  updatedAt: string;
  updatedBy: string;
};

const STREAM_BLOB_PATH = "stream/state.json";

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

function normalizeTrack(track: StreamTrack | null): StreamTrack | null {
  if (!track) return null;
  return {
    ...track,
    kind: track.kind ?? "music",
  };
}

function normalizeState(raw: Partial<StreamState>): StreamState {
  const base = defaultState();
  return {
    ...base,
    ...raw,
    currentTrack: normalizeTrack(raw.currentTrack ?? null),
    queue: (raw.queue ?? []).map((t) => normalizeTrack(t)!),
    breakQueue: (raw.breakQueue ?? []).map((t) => normalizeTrack(t)!),
    campaignAutoEnabled: raw.campaignAutoEnabled ?? base.campaignAutoEnabled,
    campaignAutoPlaysPerHour: raw.campaignAutoPlaysPerHour ?? base.campaignAutoPlaysPerHour,
    campaignAutoIndex: raw.campaignAutoIndex ?? base.campaignAutoIndex,
    lastCampaignAutoAt: raw.lastCampaignAutoAt ?? base.lastCampaignAutoAt,
    campaignTimezone: raw.campaignTimezone ?? base.campaignTimezone,
    onlyDuringMusicBreaks: raw.onlyDuringMusicBreaks ?? base.onlyDuringMusicBreaks,
  };
}

async function readRaw(): Promise<StreamState> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(STREAM_BLOB_PATH);
    if (!raw) return defaultState();
    try {
      return normalizeState(JSON.parse(raw) as Partial<StreamState>);
    } catch {
      return defaultState();
    }
  }

  const { readStreamStateFs } = await import("./streamStoreFs.js");
  return normalizeState(await readStreamStateFs());
}

async function writeRaw(state: StreamState): Promise<void> {
  const payload = { ...state, updatedAt: new Date().toISOString() };
  const json = JSON.stringify(payload, null, 2);

  if (blobStorageEnabled()) {
    await blobWriteText(STREAM_BLOB_PATH, json);
    return;
  }

  const { writeStreamStateFs } = await import("./streamStoreFs.js");
  await writeStreamStateFs(payload);
}

function trackDurationSec(track: StreamTrack | null): number {
  if (!track) return 0;
  if (track.durationSec && track.durationSec > 0) return track.durationSec;
  return track.kind === "campaign" || track.kind === "announcement" ? 30 : 300;
}

export function isBreakTrack(track: StreamTrack | null): track is StreamTrack {
  return track?.kind === "campaign" || track?.kind === "announcement";
}

export function isMusicTrack(track: StreamTrack | null): boolean {
  return !!track && !isBreakTrack(track);
}

export function injectBreak(
  state: StreamState,
  item: StreamTrack,
  immediate: boolean,
): StreamState {
  const track = normalizeTrack({ ...item, kind: item.kind ?? "announcement" })!;
  if (
    immediate &&
    state.status === "live" &&
    isMusicTrack(state.currentTrack) &&
    state.trackStartedAt
  ) {
    return {
      ...state,
      resumeMusic: state.resumeMusic ?? {
        queueIndex: state.queueIndex,
        trackStartedAt: state.trackStartedAt,
      },
      currentTrack: track,
      trackStartedAt: new Date().toISOString(),
      updatedBy: "broadcast",
    };
  }

  return {
    ...state,
    breakQueue: [...state.breakQueue, track],
    updatedBy: "broadcast",
  };
}

export function advanceStreamState(state: StreamState, userId: string): StreamState {
  const current = normalizeTrack(state.currentTrack);

  if (isBreakTrack(current) && state.resumeMusic) {
    const elapsedSec =
      (Date.now() - Date.parse(state.resumeMusic.trackStartedAt)) / 1000;
    const musicTrack = normalizeTrack(state.queue[state.resumeMusic.queueIndex] ?? null);
    if (!musicTrack) {
      return {
        ...state,
        status: "off",
        currentTrack: null,
        trackStartedAt: null,
        resumeMusic: undefined,
        updatedBy: userId,
      };
    }
    return {
      ...state,
      status: "live",
      currentTrack: musicTrack,
      queueIndex: state.resumeMusic.queueIndex,
      trackStartedAt: new Date(Date.now() - elapsedSec * 1000).toISOString(),
      resumeMusic: undefined,
      updatedBy: userId,
    };
  }

  if (state.breakQueue.length > 0) {
    const [next, ...rest] = state.breakQueue;
    return {
      ...state,
      breakQueue: rest,
      status: "live",
      currentTrack: normalizeTrack(next),
      trackStartedAt: new Date().toISOString(),
      updatedBy: userId,
    };
  }

  if (state.queue.length === 0) {
    return {
      ...state,
      status: "off",
      currentTrack: null,
      trackStartedAt: null,
      updatedBy: userId,
    };
  }

  // Prázdna fronta — niet čo hrať.
  if (state.queue.length === 0) {
    return {
      ...state,
      status: "off",
      queueIndex: 0,
      currentTrack: null,
      trackStartedAt: null,
      updatedBy: userId,
    };
  }

  // Po poslednej skladbe pokračuj od začiatku (stream sa zacyklí, nezastaví).
  const nextIndex = (state.queueIndex + 1) % state.queue.length;
  return {
    ...state,
    status: "live",
    queueIndex: nextIndex,
    currentTrack: normalizeTrack(state.queue[nextIndex] ?? null),
    trackStartedAt: new Date().toISOString(),
    updatedBy: userId,
  };
}

export function computeLiveState(state: StreamState, now = new Date()): StreamState {
  if (state.status !== "live" || !state.currentTrack || !state.trackStartedAt) {
    return state;
  }

  let current = state;
  let guard = 0;
  while (guard < 50) {
    guard += 1;
    if (current.status !== "live" || !current.currentTrack || !current.trackStartedAt) {
      break;
    }
    const elapsedMs = now.getTime() - Date.parse(current.trackStartedAt);
    const durationMs = trackDurationSec(normalizeTrack(current.currentTrack)) * 1000;
    if (elapsedMs < durationMs - 500) break;
    current = advanceStreamState(current, "auto");
  }
  return current;
}

export async function getStreamStateRaw(): Promise<StreamState> {
  return readRaw();
}

export async function getStreamState(): Promise<StreamState> {
  const raw = await readRaw();
  const computed = computeLiveState(raw);
  if (
    computed.status !== raw.status ||
    computed.queueIndex !== raw.queueIndex ||
    computed.currentTrack?.id !== raw.currentTrack?.id ||
    computed.breakQueue.length !== raw.breakQueue.length
  ) {
    await writeRaw(computed);
  }
  return computed;
}

export async function saveStreamState(state: StreamState): Promise<StreamState> {
  await writeRaw(state);
  return state;
}

export function parseDurationSec(duration: string): number | undefined {
  const parts = duration.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}
