import { useCallback, useEffect, useState } from "react";
import type { AppTab, User } from "../types";
import {
  breakKindLabel,
  fetchDashboard,
  formatDashboardTime,
  type DashboardPayload,
} from "../lib/dashboardApi";
import { listenPageUrl } from "../lib/streamApi";

type DashboardPanelProps = {
  user: User;
  onNavigate: (tab: AppTab) => void;
};

export function DashboardPanel({ user, onNavigate }: DashboardPanelProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    const payload = await fetchDashboard();
    setData(payload);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
    const id = window.setInterval(() => void reload(), 12_000);
    return () => clearInterval(id);
  }, [reload]);

  const stream = data?.stream;
  const live = stream?.status === "live";
  const paused = stream?.status === "paused";

  return (
    <section className="compliance-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Prehľad vysielania</h2>
          <p className="compliance-panel__subtitle">
            Stream, reklamy a objednávky na jednom mieste · {user.name}
          </p>
        </div>
        <div
          className={`compliance-badge compliance-badge--${live ? "approved" : paused ? "ready_pending" : "incomplete"}`}
        >
          {live ? "Naživo" : paused ? "Pauza" : "Offline"}
        </div>
      </header>

      {loading && !data && (
        <p className="compliance-panel__hint">Načítavam prehľad…</p>
      )}

      {data && (
        <>
          <div className="dashboard-grid">
            <div className="compliance-card dashboard-card">
              <h3 className="compliance-card__title">Spoločný stream</h3>
              {stream?.status === "off" ? (
                <p className="compliance-panel__hint">Stream nebeží.</p>
              ) : (
                <p className="compliance-progress">
                  {breakKindLabel(stream?.currentKind ?? null)}:{" "}
                  {stream?.currentTitle ?? "—"}
                  {stream?.currentArtist ? ` · ${stream.currentArtist}` : ""}
                </p>
              )}
              <p className="compliance-panel__hint">
                {stream?.playlistName || "—"} · fronta reklám/hlások:{" "}
                {stream?.breakQueueLength ?? 0}
                {stream?.campaignAutoEnabled ? " · auto reklamy zap." : ""}
              </p>
              <code className="listen-url">{listenPageUrl()}</code>
              <div className="compliance-card__actions">
                <button
                  type="button"
                  className="play-all-btn play-all-btn--sm"
                  onClick={() => onNavigate("stream")}
                >
                  Ovládať stream
                </button>
                <a
                  className="ghost-btn"
                  href="/listen"
                  target="_blank"
                  rel="noreferrer"
                >
                  Otvoriť /listen
                </a>
              </div>
            </div>

            <div className="compliance-card dashboard-card">
              <h3 className="compliance-card__title">Reklamný marketplace</h3>
              <ul className="dashboard-stat-list">
                <li>
                  <span>Čaká na platbu</span>
                  <strong>{data.marketplace.pendingPayment}</strong>
                </li>
                {data.isAdmin && (
                  <li>
                    <span>Na schválenie (admin)</span>
                    <strong>{data.marketplace.awaitingApproval}</strong>
                  </li>
                )}
              </ul>
              <div className="compliance-card__actions">
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => onNavigate("marketplace")}
                >
                  Otvoriť Reklama
                </button>
              </div>
            </div>

            <div className="compliance-card dashboard-card">
              <h3 className="compliance-card__title">Rýchle akcie</h3>
              <div className="compliance-card__actions dashboard-actions">
                <button type="button" className="ghost-btn" onClick={() => onNavigate("announcements")}>
                  Hlášky
                </button>
                <button type="button" className="ghost-btn" onClick={() => onNavigate("spots")}>
                  Spoty
                </button>
                <button type="button" className="ghost-btn" onClick={() => onNavigate("library")}>
                  Moja hudba
                </button>
                <button type="button" className="ghost-btn" onClick={() => onNavigate("compliance")}>
                  Licencie
                </button>
              </div>
            </div>
          </div>

          <div className="compliance-card">
            <h3 className="compliance-card__title">Log vo vysielaní (reklamy & hlášky)</h3>
            {data.broadcastLog.length === 0 ? (
              <p className="compliance-panel__hint">
                Zatiaľ žiadne záznamy. Spustite stream a pustite hlášku alebo reklamu.
              </p>
            ) : (
              <ul className="compliance-rec-list">
                {data.broadcastLog.map((entry) => (
                  <li key={entry.id} className="compliance-rec-item">
                    <div className="compliance-rec-item__head">
                      <strong>{entry.title}</strong>
                      <span className="compliance-rec-item__provider">
                        {breakKindLabel(entry.kind)}
                      </span>
                    </div>
                    <p>
                      {entry.subtitle} · {formatDashboardTime(entry.playedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
