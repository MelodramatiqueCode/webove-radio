import type { CampaignAutoPlaySettings } from "../types";
import { formatAutoPlayLabel, PLAYS_PER_HOUR_OPTIONS } from "../lib/campaignSchedule";

type CampaignSchedulePanelProps = {
  timezone: string;
  now: Date;
  activeCount: number;
  totalCount: number;
  autoPlay: CampaignAutoPlaySettings;
  autoPlayEnabled: boolean;
  playsPerHour: number;
  maxPerBreak: number;
  onToggleAutoPlay: (enabled: boolean) => void;
  onPlaysPerHourChange: (value: number) => void;
  onMaxPerBreakChange: (value: number) => void;
};

function formatClock(date: Date, timezone: string): string {
  return date.toLocaleTimeString("sk-SK", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(date: Date, timezone: string): string {
  return date.toLocaleDateString("sk-SK", {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function CampaignSchedulePanel({
  timezone,
  now,
  activeCount,
  totalCount,
  autoPlay,
  autoPlayEnabled,
  playsPerHour,
  maxPerBreak,
  onToggleAutoPlay,
  onPlaysPerHourChange,
  onMaxPerBreakChange,
}: CampaignSchedulePanelProps) {
  const labelSettings: CampaignAutoPlaySettings = {
    ...autoPlay,
    playsPerHour,
    intervalMinutes: Math.max(1, Math.round(60 / playsPerHour)),
  };

  return (
    <div className="schedule-panel">
      <div className="schedule-panel__clock">
        <span className="schedule-panel__time">{formatClock(now, timezone)}</span>
        <span className="schedule-panel__date">{formatDate(now, timezone)}</span>
        <span className="schedule-panel__tz">{timezone}</span>
      </div>

      <div className="schedule-panel__stats">
        <span className="schedule-panel__active">
          {activeCount} / {totalCount} aktívnych teraz
        </span>
      </div>

      <div className="schedule-panel__autoplay-block">
        <label className="schedule-panel__autoplay">
          <input
            type="checkbox"
            checked={autoPlayEnabled}
            onChange={(e) => onToggleAutoPlay(e.target.checked)}
          />
          <span>Automatické kampane{autoPlay.onlyDuringMusic ? " počas hudby" : ""}</span>
        </label>

        <div
          className={`schedule-panel__frequency ${!autoPlayEnabled ? "schedule-panel__frequency--off" : ""}`}
        >
          <label className="schedule-panel__frequency-label" htmlFor="plays-per-hour">
            Koľkokrát za hodinu
          </label>
          <select
            id="plays-per-hour"
            className="schedule-panel__frequency-select"
            value={playsPerHour}
            disabled={!autoPlayEnabled}
            onChange={(e) => onPlaysPerHourChange(Number(e.target.value))}
          >
            {PLAYS_PER_HOUR_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}× za hodinu
              </option>
            ))}
          </select>
          <span className="schedule-panel__frequency-hint">
            {formatAutoPlayLabel(labelSettings)}
          </span>
        </div>

        <div
          className={`schedule-panel__frequency ${!autoPlayEnabled ? "schedule-panel__frequency--off" : ""}`}
        >
          <label className="schedule-panel__frequency-label" htmlFor="max-per-break">
            Max reklám v jednom bloku
          </label>
          <select
            id="max-per-break"
            className="schedule-panel__frequency-select"
            value={maxPerBreak}
            disabled={!autoPlayEnabled}
            onChange={(e) => onMaxPerBreakChange(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 reklama (bez bloku)" : `${n} reklamy za sebou`}
              </option>
            ))}
          </select>
          <span className="schedule-panel__frequency-hint">
            {maxPerBreak === 1
              ? "Reklamy sa nehrajú za sebou."
              : `Naraz sa pustí najviac ${maxPerBreak} reklám ako blok, potom hudba.`}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ScheduleBadge({
  status,
  label,
}: {
  status: "always" | "active" | "inactive";
  label: string;
}) {
  return (
    <span className={`schedule-badge schedule-badge--${status}`}>{label}</span>
  );
}
