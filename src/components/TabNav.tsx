import type { AppTab } from "../types";

type TabNavProps = {
  active: AppTab;
  onChange: (tab: AppTab) => void;
  campaignCount: number;
};

export function TabNav({ active, onChange, campaignCount }: TabNavProps) {
  return (
    <nav className="tab-nav" aria-label="Sekcie">
      <button
        type="button"
        className={`tab-nav__btn ${active === "music" ? "tab-nav__btn--active" : ""}`}
        onClick={() => onChange("music")}
      >
        Hudba
      </button>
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
    </nav>
  );
}
