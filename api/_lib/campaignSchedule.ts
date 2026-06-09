export type CampaignTimeWindow = {
  startTime: string;
  endTime: string;
};

export type CampaignDayRule = {
  days: number[];
  windows: CampaignTimeWindow[];
};

export type CampaignSchedule = {
  days?: number[];
  /** Rôzny čas pre rôzne dni — ak je vyplnené, má prednosť pred days+windows. */
  rules?: CampaignDayRule[];
  /** Platnosť kampane — kalendárny dátum vrátane, "YYYY-MM-DD". */
  startDate?: string;
  endDate?: string;
  /** Denné časové okná (napr. 07:00–09:00 a 15:00–17:00). */
  windows?: CampaignTimeWindow[];
  /** Počet prehraní za hodinu pre túto kampaň. */
  playsPerHour?: number;
  /** Spätná kompatibilita — jedno okno. */
  startTime?: string;
  endTime?: string;
};

export type StoredCampaign = {
  id: string;
  title: string;
  client: string;
  description?: string;
  duration: string;
  url: string;
  active?: boolean;
  schedule?: CampaignSchedule;
  uploadedAt?: string;
  uploadedBy?: string;
  source?: "static" | "custom" | "marketplace";
};

export type CampaignAutoPlaySettings = {
  enabled: boolean;
  playsPerHour: number;
  onlyDuringMusic?: boolean;
};

export type CampaignsBundle = {
  timezone: string;
  autoPlay: CampaignAutoPlaySettings;
  campaigns: StoredCampaign[];
};

function parseTimeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

function getScheduleParts(now: Date, timezone: string) {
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
  const dateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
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
    weekday: weekdayMap[weekdayFormatter.format(now)] ?? 1,
    minutes: Number(timeParts[0]) * 60 + Number(timeParts[1]),
    date: dateFormatter.format(now),
  };
}

function effectiveWindows(schedule: CampaignSchedule): CampaignTimeWindow[] {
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
  if (start <= end) return minutes >= start && minutes < end;
  return minutes >= start || minutes < end;
}

function isWithinSchedule(schedule: CampaignSchedule, now: Date, timezone: string): boolean {
  const parts = getScheduleParts(now, timezone);
  if (schedule.startDate && parts.date < schedule.startDate) return false;
  if (schedule.endDate && parts.date > schedule.endDate) return false;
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

export function isCampaignPlayableNow(
  campaign: StoredCampaign,
  now: Date,
  timezone: string,
): boolean {
  if (campaign.active === false) return false;
  if (!campaign.schedule) return true;
  return isWithinSchedule(campaign.schedule, now, timezone);
}

export function parseDurationSec(duration: string): number | undefined {
  const parts = duration.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

export function filterPlayableCampaigns(
  campaigns: StoredCampaign[],
  now: Date,
  timezone: string,
): StoredCampaign[] {
  return campaigns.filter((c) => isCampaignPlayableNow(c, now, timezone));
}
