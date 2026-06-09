import type { AppTab } from "../types";

type TabNavProps = {
  active: AppTab;
  onChange: (tab: AppTab) => void;
  campaignCount: number;
  complianceAttention?: boolean;
  showDashboard?: boolean;
  showAnnouncements?: boolean;
  showStream?: boolean;
  showMarketplace?: boolean;
  showLibrary?: boolean;
  showSpots?: boolean;
  showSpotify?: boolean;
  showNetwork?: boolean;
};

export function TabNav({
  active,
  onChange,
  campaignCount,
  complianceAttention = false,
  showDashboard = false,
  showAnnouncements = false,
  showStream = false,
  showMarketplace = false,
  showLibrary = false,
  showSpots = false,
  showSpotify = false,
  showNetwork = false,
}: TabNavProps) {
  return (
    <nav className="tab-nav" aria-label="Sekcie">
      {showDashboard && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "dashboard" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("dashboard")}
        >
          Prehľad
        </button>
      )}
      <button
        type="button"
        className={`tab-nav__btn ${active === "music" ? "tab-nav__btn--active" : ""}`}
        onClick={() => onChange("music")}
      >
        Hudba
      </button>
      {showSpotify && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "spotify" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("spotify")}
        >
          Spotify
        </button>
      )}
      <button
        type="button"
        className={`tab-nav__btn ${active === "campaigns" ? "tab-nav__btn--active" : ""}`}
        onClick={() => onChange("campaigns")}
      >
        Kampane
        {campaignCount > 0 && (
          <span className="tab-nav__count">{campaignCount}</span>
        )}
      </button>
      {showAnnouncements && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "announcements" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("announcements")}
        >
          Hlášky
        </button>
      )}
      {showMarketplace && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "marketplace" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("marketplace")}
        >
          Reklama
        </button>
      )}
      {showLibrary && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "library" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("library")}
        >
          Moja hudba
        </button>
      )}
      {showSpots && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "spots" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("spots")}
        >
          Spoty
        </button>
      )}
      {showStream && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "stream" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("stream")}
        >
          Stream
        </button>
      )}
      {showNetwork && (
        <button
          type="button"
          className={`tab-nav__btn ${active === "network" ? "tab-nav__btn--active" : ""}`}
          onClick={() => onChange("network")}
        >
          Sieť
        </button>
      )}
      <button
        type="button"
        className={`tab-nav__btn ${active === "compliance" ? "tab-nav__btn--active" : ""} ${complianceAttention ? "tab-nav__btn--alert" : ""}`}
        onClick={() => onChange("compliance")}
      >
        Licencie
        {complianceAttention && <span className="tab-nav__dot" aria-hidden />}
      </button>
    </nav>
  );
}
