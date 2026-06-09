import type { VercelRequest, VercelResponse } from "@vercel/node";
import { enrichStreamBroadcast } from "./_lib/broadcastEngine.js";
import { logStreamBreakPlay } from "./_lib/broadcastLogStore.js";
import { getAllCampaigns } from "./_lib/campaignStore.js";
import {
  advanceStreamState,
  computeLiveState,
  getStreamStateRaw,
  isBreakTrack,
  parseDurationSec,
  saveStreamState,
  type StreamTrack,
  type StreamState,
} from "./_lib/streamStore.js";
import {
  encoderPayload,
  encoderTokenValid,
  streamSetupInfo,
} from "./_lib/streamEncoder.js";
import { isStaffUserId, parseBody, requireAuth, getBearerSession } from "./_lib/sessionAuth.js";

type StreamAction =
  | "start"
  | "pause"
  | "resume"
  | "skip"
  | "stop"
  | "campaign-autoplay";

type TrackInput = {
  id: string;
  title: string;
  artist: string;
  url: string;
  duration?: string;
};

function toStreamTrack(t: TrackInput): StreamTrack {
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    url: t.url,
    durationSec: t.duration ? parseDurationSec(t.duration) : undefined,
    kind: "music",
  };
}

function publicPayload(state: StreamState) {
  const mountUrl = process.env.STREAM_MOUNT_URL?.trim() || null;
  const now = Date.now();
  let elapsedSec = 0;
  if (state.status === "live" && state.trackStartedAt) {
    elapsedSec = Math.max(0, (now - Date.parse(state.trackStartedAt)) / 1000);
  }

  return {
    state,
    mountUrl,
    listenUrl: mountUrl,
    serverNow: new Date(now).toISOString(),
    elapsedSec,
  };
}

async function loadStreamStateForClients(): Promise<StreamState> {
  const raw = await getStreamStateRaw();
  const before = computeLiveState(raw);
  let state = before;
  state = await enrichStreamBroadcast(state);
  state = computeLiveState(state);

  // Zapíš späť LEN ak sa stav naozaj zmenil (postup skladby/injekcia reklamy).
  // Bezpodmienečný zápis by pri oneskorenom čítaní blobu (~3s) prepísal čerstvo
  // spustený stream zastaranou „off" hodnotou → stream by hneď spadol.
  const changed =
    state.status !== raw.status ||
    state.queueIndex !== raw.queueIndex ||
    state.currentTrack?.id !== raw.currentTrack?.id ||
    (state.breakQueue?.length ?? 0) !== (raw.breakQueue?.length ?? 0);

  if (changed) {
    if (
      state.currentTrack?.id !== before.currentTrack?.id &&
      isBreakTrack(state.currentTrack)
    ) {
      await logStreamBreakPlay(state.currentTrack);
    }
    await saveStreamState(state);
  }
  return state;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === "GET") {
      const mode = typeof req.query.mode === "string" ? req.query.mode : "public";

      if (mode === "encoder") {
        const token =
          typeof req.query.token === "string" ? req.query.token : "";
        if (!encoderTokenValid(token)) {
          return res.status(401).json({ error: "Neplatný encoder token" });
        }
        const state = await loadStreamStateForClients();
        const now = Date.now();
        let elapsedSec = 0;
        if (state.status === "live" && state.trackStartedAt) {
          elapsedSec = Math.max(0, (now - Date.parse(state.trackStartedAt)) / 1000);
        }
        return res.status(200).json(encoderPayload(state, elapsedSec, req));
      }

      if (mode === "setup") {
        if (!process.env.AUTH_SECRET) {
          return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
        }
        const session = getBearerSession(req);
        if (!session || !isStaffUserId(session.userId)) {
          return res.status(403).json({ error: "Len personál" });
        }
        return res.status(200).json(streamSetupInfo(req));
      }

      const state = await loadStreamStateForClients();
      return res.status(200).json(publicPayload(state));
    }

    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Metóda nie je povolená" });
    }

    if (!isStaffUserId(session.userId)) {
      return res.status(403).json({ error: "Len personál môže ovládať stream" });
    }

    const body = parseBody<{
      action?: StreamAction;
      playlistId?: string;
      playlistName?: string;
      tracks?: TrackInput[];
      enabled?: boolean;
      playsPerHour?: number;
      onlyDuringMusic?: boolean;
      perCampaign?: boolean;
    }>(req.body);

    const action = body.action;
    if (!action) {
      return res.status(400).json({ error: "Chýba action" });
    }

    let state = await getStreamStateRaw();
    const bundle = await getAllCampaigns();

    if (action === "start") {
      const tracks = (body.tracks ?? []).map(toStreamTrack);
      if (tracks.length === 0) {
        return res.status(400).json({ error: "Prázdny playlist" });
      }
      state = {
        ...state,
        status: "live",
        playlistId: body.playlistId ?? "",
        playlistName: body.playlistName ?? "Stream",
        queue: tracks,
        queueIndex: 0,
        currentTrack: tracks[0] ?? null,
        trackStartedAt: new Date().toISOString(),
        breakQueue: [],
        resumeMusic: undefined,
        campaignTimezone: bundle.timezone,
        campaignAutoPlaysPerHour: bundle.autoPlay.playsPerHour ?? 2,
        onlyDuringMusicBreaks: bundle.autoPlay.onlyDuringMusic ?? true,
        updatedBy: session.userId,
      };
    } else if (action === "pause") {
      state = { ...state, status: "paused", updatedBy: session.userId };
    } else if (action === "resume") {
      if (!state.currentTrack) {
        return res.status(400).json({ error: "Stream nie je pripravený" });
      }
      state = {
        ...state,
        status: "live",
        trackStartedAt: new Date().toISOString(),
        updatedBy: session.userId,
      };
    } else if (action === "skip") {
      state = advanceStreamState(state, session.userId);
    } else if (action === "stop") {
      state = {
        ...state,
        status: "off",
        currentTrack: null,
        trackStartedAt: null,
        queue: [],
        queueIndex: 0,
        breakQueue: [],
        resumeMusic: undefined,
        updatedBy: session.userId,
      };
    } else if (action === "campaign-autoplay") {
      state = {
        ...state,
        campaignAutoEnabled: body.enabled ?? false,
        campaignAutoPlaysPerHour: body.playsPerHour ?? state.campaignAutoPlaysPerHour,
        campaignAutoPerCampaign: body.perCampaign ?? state.campaignAutoPerCampaign ?? false,
        onlyDuringMusicBreaks: body.onlyDuringMusic ?? state.onlyDuringMusicBreaks,
        updatedBy: session.userId,
      };
    } else {
      return res.status(400).json({ error: "Neplatná akcia" });
    }

    await saveStreamState(state);
    // Odpoveď postav z práve zapísaného stavu (nie z re-čítania blobu — Vercel
    // Blob má oneskorené čítanie po zápise, čo by vrátilo zastarané hodnoty).
    let fresh = computeLiveState(state);
    fresh = await enrichStreamBroadcast(fresh);
    fresh = computeLiveState(fresh);
    return res.status(200).json(publicPayload(fresh));
  } catch (err) {
    console.error("stream error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
