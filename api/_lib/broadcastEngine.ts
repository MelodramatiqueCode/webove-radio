import type { StreamState, StreamTrack } from "./streamStore.js";
import { getDueAnnouncement, updateAnnouncement } from "./announcementStore.js";
import { getAllCampaigns } from "./campaignStore.js";
import {
  filterPlayableCampaigns,
  parseDurationSec,
  type StoredCampaign,
} from "./campaignSchedule.js";
import { injectBreak, isMusicTrack } from "./streamStore.js";

function announcementInStream(state: StreamState, id: string): boolean {
  if (state.currentTrack?.sourceId === id) return true;
  return state.breakQueue.some((t) => t.sourceId === id);
}

function campaignInStream(state: StreamState, id: string): boolean {
  if (state.currentTrack?.sourceId === id && state.currentTrack.kind === "campaign") {
    return true;
  }
  return state.breakQueue.some((t) => t.sourceId === id && t.kind === "campaign");
}

function announcementToTrack(item: {
  id: string;
  title: string;
  url: string;
  duration?: string;
}): StreamTrack {
  return {
    id: `ann-${item.id}`,
    sourceId: item.id,
    title: item.title,
    artist: "Hláška",
    url: item.url,
    durationSec: item.duration ? parseDurationSec(item.duration) : 60,
    kind: "announcement",
  };
}

function campaignToTrack(campaign: StoredCampaign): StreamTrack {
  return {
    id: `camp-${campaign.id}`,
    sourceId: campaign.id,
    title: campaign.title,
    artist: campaign.client,
    url: campaign.url,
    durationSec: parseDurationSec(campaign.duration) ?? 30,
    kind: "campaign",
  };
}

async function processDueAnnouncements(state: StreamState): Promise<StreamState> {
  let current = state;
  for (let i = 0; i < 5; i += 1) {
    const due = await getDueAnnouncement(new Date());
    if (!due || announcementInStream(current, due.id)) break;

    await updateAnnouncement(due.id, {
      status: "played",
      playedAt: new Date().toISOString(),
      playedBy: "stream",
    });

    current = injectBreak(
      current,
      announcementToTrack(due),
      due.priority === "urgent",
    );
  }
  return current;
}

async function processCampaignAutoPlay(state: StreamState): Promise<StreamState> {
  if (!state.campaignAutoEnabled || state.status !== "live") {
    return state;
  }

  if (state.onlyDuringMusicBreaks && !isMusicTrack(state.currentTrack)) {
    return state;
  }

  const globalPph = state.campaignAutoPlaysPerHour ?? 2;
  const now = Date.now();
  const bundle = await getAllCampaigns();
  const playable = filterPlayableCampaigns(
    bundle.campaigns,
    new Date(),
    state.campaignTimezone ?? bundle.timezone,
  ).filter((c) => !campaignInStream(state, c.id));

  if (playable.length === 0) return state;

  const index = state.campaignAutoIndex ?? 0;

  if (state.campaignAutoPerCampaign) {
    // Per-kampaň: každá kampaň má vlastný interval (schedule.playsPerHour,
    // inak globálny). Pustí sa tá, ktorej uplynul jej vlastný interval.
    const lastBy = state.lastCampaignAutoByCampaign ?? {};
    const due = playable.filter((c) => {
      const pph = c.schedule?.playsPerHour ?? globalPph;
      const interval = (60 * 60 * 1000) / Math.max(pph, 1);
      const last = lastBy[c.id] ? Date.parse(lastBy[c.id]) : 0;
      return now - last >= interval;
    });
    if (due.length === 0) return state;
    const campaign = due[index % due.length];
    return {
      ...injectBreak(state, campaignToTrack(campaign), false),
      lastCampaignAutoAt: new Date().toISOString(),
      lastCampaignAutoByCampaign: { ...lastBy, [campaign.id]: new Date().toISOString() },
      campaignAutoIndex: index + 1,
    };
  }

  // Globálna rýchlosť — jeden spoločný interval, kampane sa striedajú.
  const intervalMs = (60 * 60 * 1000) / Math.max(globalPph, 1);
  const lastAt = state.lastCampaignAutoAt ? Date.parse(state.lastCampaignAutoAt) : 0;
  if (now - lastAt < intervalMs) {
    return state;
  }
  const campaign = playable[index % playable.length];
  return {
    ...injectBreak(state, campaignToTrack(campaign), false),
    lastCampaignAutoAt: new Date().toISOString(),
    campaignAutoIndex: index + 1,
  };
}

export async function enrichStreamBroadcast(state: StreamState): Promise<StreamState> {
  if (state.status === "off") {
    return state;
  }

  let current = state;
  current = await processDueAnnouncements(current);
  current = await processCampaignAutoPlay(current);
  return current;
}

export function injectAnnouncementIntoStream(
  state: StreamState,
  item: { id: string; title: string; url: string; duration?: string; priority: "normal" | "urgent" },
  playNow: boolean,
): StreamState {
  if (state.status === "off") return state;
  return injectBreak(
    state,
    announcementToTrack(item),
    playNow && item.priority === "urgent",
  );
}

export async function getStreamCampaignBundle() {
  return getAllCampaigns();
}
