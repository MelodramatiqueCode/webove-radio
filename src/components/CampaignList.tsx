import type { Campaign } from "../types";
import { IconPlay } from "./Icons";

type CampaignListProps = {
  campaigns: Campaign[];
  currentId: string | null;
  isPlaying: boolean;
  onSelect: (campaign: Campaign) => void;
  onPlayAll: () => void;
};

export function CampaignList({
  campaigns,
  currentId,
  isPlaying,
  onSelect,
  onPlayAll,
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
      <div className="section-head">
        <h2 className="section-head__title">Vaše kampane</h2>
        <button type="button" className="play-all-btn" onClick={onPlayAll}>
          Prehrať všetky
        </button>
      </div>

      <p className="campaign-panel__hint">
        Reklamné spoty a promo audio — kliknite na kampaň pre prehratie
      </p>

      <ul className="campaign-panel__list" aria-label="Kampane">
        {campaigns.map((campaign) => {
          const isCurrent = campaign.id === currentId;
          const showPlaying = isCurrent && isPlaying;

          return (
            <li key={campaign.id}>
              <button
                type="button"
                className={`campaign-row ${isCurrent ? "campaign-row--current" : ""}`}
                onClick={() => onSelect(campaign)}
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
