import type { Campaign } from "../types";
import {
  formatScheduleLabel,
  formatScheduleStatusLabel,
  getCampaignScheduleStatus,
} from "../lib/campaignSchedule";
import { CampaignSchedulePanel, ScheduleBadge } from "./CampaignSchedulePanel";
import { IconPlay } from "./Icons";
import type { CampaignAutoPlaySettings } from "../types";

type CampaignListProps = {
  campaigns: Campaign[];
  playableCampaigns: Campaign[];
  timezone: string;
  now: Date;
  autoPlay: CampaignAutoPlaySettings;
  autoPlayEnabled: boolean;
  playsPerHour: number;
  maxPerBreak: number;
  onToggleAutoPlay: (enabled: boolean) => void;
  onPlaysPerHourChange: (value: number) => void;
  onMaxPerBreakChange: (value: number) => void;
  currentId: string | null;
  isPlaying: boolean;
  canForcePlay: boolean;
  onSelect: (campaign: Campaign, force?: boolean) => void;
  onPlayActive: () => void;
};

export function CampaignList({
  campaigns,
  playableCampaigns,
  timezone,
  now,
  autoPlay,
  autoPlayEnabled,
  playsPerHour,
  maxPerBreak,
  onToggleAutoPlay,
  onPlaysPerHourChange,
  onMaxPerBreakChange,
  currentId,
  isPlaying,
  canForcePlay,
  onSelect,
  onPlayActive,
}: CampaignListProps) {
  if (campaigns.length === 0) {
    return (
      <section className="campaign-panel campaign-panel--empty">
        <p className="campaign-panel__empty-title">Žiadne kampane</p>
        <p className="campaign-panel__empty-hint">
          Pridajte MP3 do <code>public/campaigns/</code> a záznam do{" "}
          <code>campaigns.json</code>
        </p>
      </section>
    );
  }

  return (
    <section className="campaign-panel">
      <CampaignSchedulePanel
        timezone={timezone}
        now={now}
        activeCount={playableCampaigns.length}
        totalCount={campaigns.length}
        autoPlay={autoPlay}
        autoPlayEnabled={autoPlayEnabled}
        playsPerHour={playsPerHour}
        maxPerBreak={maxPerBreak}
        onToggleAutoPlay={onToggleAutoPlay}
        onPlaysPerHourChange={onPlaysPerHourChange}
        onMaxPerBreakChange={onMaxPerBreakChange}
      />

      <div className="section-head">
        <h2 className="section-head__title">Vaše kampane</h2>
        <button
          type="button"
          className="play-all-btn"
          onClick={onPlayActive}
          disabled={playableCampaigns.length === 0}
        >
          Prehrať aktívne ({playableCampaigns.length})
        </button>
      </div>

      <p className="campaign-panel__hint">
        Kampane sa zobrazujú a prehrávajú len v nastavenom čase. Časy v{" "}
        <code>campaigns.json</code> → <code>schedule</code>.
      </p>

      <ul className="campaign-panel__list" aria-label="Kampane">
        {campaigns.map((campaign) => {
          const isCurrent = campaign.id === currentId;
          const showPlaying = isCurrent && isPlaying;
          const status = getCampaignScheduleStatus(campaign, now, timezone);
          const playable = status !== "inactive";
          const blocked = !playable && !canForcePlay;

          return (
            <li key={campaign.id}>
              <button
                type="button"
                className={`campaign-row ${isCurrent ? "campaign-row--current" : ""} ${blocked ? "campaign-row--blocked" : ""}`}
                onClick={() => onSelect(campaign, canForcePlay && !playable)}
                disabled={blocked}
              >
                <span className="campaign-row__badge" aria-hidden>
                  📢
                </span>
                <span className="campaign-row__info">
                  <span className="campaign-row__title">{campaign.title}</span>
                  <span className="campaign-row__client">{campaign.client}</span>
                  {campaign.description && (
                    <span className="campaign-row__desc">{campaign.description}</span>
                  )}
                  <ScheduleBadge
                    status={status}
                    label={formatScheduleStatusLabel(status, campaign)}
                  />
                  {campaign.schedule && (
                    <span className="campaign-row__schedule">
                      {formatScheduleLabel(campaign)}
                    </span>
                  )}
                </span>
                <span className="campaign-row__meta">
                  {showPlaying ? (
                    <span className="track-row__equalizer" aria-hidden>
                      <span /><span /><span />
                    </span>
                  ) : isCurrent ? (
                    <IconPlay size={14} />
                  ) : (
                    <span className="campaign-row__duration">{campaign.duration}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
