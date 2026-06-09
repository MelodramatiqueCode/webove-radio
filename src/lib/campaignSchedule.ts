import type {
  Campaign,
  CampaignAutoPlaySettings,
  CampaignSchedule,
  CampaignTimeWindow,
} from "../types";

const DAY_LABELS: Record<number, string> = {
  1: "Po",
  2: "Ut",
  3: "St",
  4: "Št",
  5: "Pi",
  6: "So",
  7: "Ne",
};

export type ScheduleParts = {
  weekday: number;
  minutes: number;
  /** Lokálny dátum v cieľovej zóne, formát "YYYY-MM-DD". */
  date: string;
};

export type CampaignScheduleStatus = "always" | "active" | "inactive";

export function parseTimeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

export function getScheduleParts(now: Date, timezone?: string): ScheduleParts {
  if (!timezone) {
    const day = now.getDay();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return {
      weekday: day === 0 ? 7 : day,
      minutes: now.getHours() * 60 + now.getMinutes(),
      date: `${y}-${m}-${d}`,
    };
  }

  const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
  });
  const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  // en-CA dáva formát "YYYY-MM-DD".
  const dateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const weekdayStr = weekdayFormatter.format(now);
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };

  const timeParts = timeFormatter.format(now).split(":");
  return {
    weekday: weekdayMap[weekdayStr] ?? 1,
    minutes: Number(timeParts[0]) * 60 + Number(timeParts[1]),
    date: dateFormatter.format(now),
  };
}

/** Vráti efektívne časové okná (nové `windows` alebo spätne staré startTime/endTime). */
export function effectiveWindows(schedule: CampaignSchedule): CampaignTimeWindow[] {
  if (schedule.windows?.length) {
    return schedule.windows.filter((w) => w.startTime && w.endTime);
  }
  if (schedule.startTime && schedule.endTime) {
    return [{ startTime: schedule.startTime, endTime: schedule.endTime }];
  }
  return [];
}

function withinWindow(window: CampaignTimeWindow, minutes: number): boolean {
  const start = parseTimeToMinutes(window.startTime);
  const end = parseTimeToMinutes(window.endTime);
  if (start === null || end === null) return true;
  if (start === end) return true;
  if (start < end) return minutes >= start && minutes < end;
  // okno cez polnoc
  return minutes >= start || minutes < end;
}

export function hasSchedule(campaign: Campaign): boolean {
  return !!campaign.schedule;
}

export function isWithinSchedule(
  schedule: CampaignSchedule,
  parts: ScheduleParts,
): boolean {
  // Platnosť (dátumový rozsah) — ISO dátumy sa dajú porovnávať ako reťazce.
  if (schedule.startDate && parts.date < schedule.startDate) return false;
  if (schedule.endDate && parts.date > schedule.endDate) return false;

  // Rôzny čas pre rôzne dni — má prednosť pred days+windows.
  if (schedule.rules?.length) {
    return schedule.rules.some((r) => {
      if (r.days?.length && !r.days.includes(parts.weekday)) return false;
      const ws = (r.windows ?? []).filter((w) => w.startTime && w.endTime);
      if (ws.length === 0) return true;
      return ws.some((w) => withinWindow(w, parts.minutes));
    });
  }

  if (schedule.days?.length && !schedule.days.includes(parts.weekday)) {
    return false;
  }

  const windows = effectiveWindows(schedule);
  if (windows.length === 0) return true;
  return windows.some((w) => withinWindow(w, parts.minutes));
}

export function getCampaignScheduleStatus(
  campaign: Campaign,
  now = new Date(),
  timezone?: string,
): CampaignScheduleStatus {
  if (!campaign.schedule) return "always";
  const parts = getScheduleParts(now, timezone);
  return isWithinSchedule(campaign.schedule, parts) ? "active" : "inactive";
}

export function isCampaignPlayableNow(
  campaign: Campaign,
  now = new Date(),
  timezone?: string,
): boolean {
  if (campaign.active === false) return false;
  return getCampaignScheduleStatus(campaign, now, timezone) !== "inactive";
}

export function filterPlayableCampaigns(
  campaigns: Campaign[],
  now = new Date(),
  timezone?: string,
): Campaign[] {
  return campaigns.filter((c) => isCampaignPlayableNow(c, now, timezone));
}

export function formatDays(days?: number[]): string {
  if (!days?.length) return "Každý deň";
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join(",") === "1,2,3,4,5") return "Po–Pi";
  if (sorted.join(",") === "6,7") return "So–Ne";
  if (sorted.length === 7) return "Každý deň";
  return sorted.map((d) => DAY_LABELS[d] ?? "?").join(", ");
}

export function formatWindows(schedule: CampaignSchedule): string {
  const windows = effectiveWindows(schedule);
  if (windows.length === 0) return "celý deň";
  return windows.map((w) => `${w.startTime}–${w.endTime}`).join(", ");
}

export function formatScheduleLabel(campaign: Campaign): string {
  if (!campaign.schedule) return "Celý deň";
  const s = campaign.schedule;
  const parts = [formatDays(s.days), formatWindows(s)];
  if (s.startDate || s.endDate) {
    parts.push(`(${s.startDate ?? "…"} – ${s.endDate ?? "…"})`);
  }
  return parts.join(" ");
}

export function formatScheduleStatusLabel(
  status: CampaignScheduleStatus,
  campaign: Campaign,
): string {
  if (status === "always") return "Vždy aktívna";
  if (status === "active") return "Teraz aktívna";
  return `Mimo času · ${formatScheduleLabel(campaign)}`;
}

export function getMinutesUntilActive(
  campaign: Campaign,
  now = new Date(),
  timezone?: string,
): number | null {
  if (!campaign.schedule) return null;
  const status = getCampaignScheduleStatus(campaign, now, timezone);
  if (status === "active" || status === "always") return null;

  const windows = effectiveWindows(campaign.schedule);
  const parts = getScheduleParts(now, timezone);
  // Najbližší začiatok niektorého okna.
  let best: number | null = null;
  for (const w of windows) {
    const start = parseTimeToMinutes(w.startTime);
    if (start === null) continue;
    let diff = start - parts.minutes;
    if (diff <= 0) diff += 24 * 60;
    if (best === null || diff < best) best = diff;
  }
  return best;
}

export const DEFAULT_AUTO_PLAY: CampaignAutoPlaySettings = {
  enabled: false,
  playsPerHour: 2,
  intervalMinutes: 30,
  onlyDuringMusic: true,
};

export const PLAYS_PER_HOUR_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 12] as const;

export function clampPlaysPerHour(value: number): number {
  return Math.min(60, Math.max(1, Math.round(value)));
}

export function intervalMinutesFromPlaysPerHour(playsPerHour: number): number {
  const safe = clampPlaysPerHour(playsPerHour);
  return Math.max(1, Math.round(60 / safe));
}

export function resolveAutoPlay(
  config?: CampaignAutoPlaySettings,
): CampaignAutoPlaySettings {
  const merged = { ...DEFAULT_AUTO_PLAY, ...config };
  const playsPerHour =
    merged.playsPerHour ??
    clampPlaysPerHour(Math.round(60 / merged.intervalMinutes));
  const intervalMinutes = intervalMinutesFromPlaysPerHour(playsPerHour);
  return { ...merged, playsPerHour, intervalMinutes };
}

export function formatAutoPlayLabel(settings: CampaignAutoPlaySettings): string {
  const n = settings.playsPerHour ?? clampPlaysPerHour(60 / settings.intervalMinutes);
  const min = settings.intervalMinutes;
  if (n === 1) return "1× za hodinu";
  if (n >= 60) return "každú minútu";
  return `${n}× za hodinu (cca každých ${min} min)`;
}
