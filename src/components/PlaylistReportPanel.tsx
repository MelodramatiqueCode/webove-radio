import { useCallback, useEffect, useMemo, useState } from "react";
import type { PlaybackLogEntry } from "../types";
import {
  buildSozaCsv,
  downloadCsv,
  fetchPlaybackLogMerged,
  filterPlaybackLog,
} from "../lib/playbackLog";

type PlaylistReportPanelProps = {
  userId: string;
  timezone?: string;
};

function defaultFromDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

function defaultToDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function PlaylistReportPanel({
  userId,
  timezone = "Europe/Bratislava",
}: PlaylistReportPanelProps) {
  const [entries, setEntries] = useState<PlaybackLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(defaultFromDate);
  const [to, setTo] = useState(defaultToDate);

  const reload = useCallback(async () => {
    setLoading(true);
    const data = await fetchPlaybackLogMerged(userId);
    setEntries(data);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const filtered = useMemo(
    () => filterPlaybackLog(entries, from, to),
    [entries, from, to],
  );

  const handleExport = () => {
    const csv = buildSozaCsv(filtered, timezone);
    const name = `soza-playlist-${userId}-${from}_${to}.csv`;
    downloadCsv(name, csv);
  };

  return (
    <div className="compliance-card compliance-card--report">
      <h3 className="compliance-card__title">Playlist report pre SOZA</h3>
      <p className="compliance-panel__hint">
        Každá prehraná skladba sa zaznamenáva automaticky. Export CSV môžete
        poslať SOZA podľa podmienok vašej licencie.
      </p>

      <div className="compliance-form compliance-form--inline">
        <label className="compliance-field">
          <span>Od</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="compliance-field">
          <span>Do</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <p className="compliance-progress">
        {loading
          ? "Načítavam záznamy…"
          : `Záznamov v období: ${filtered.length} (celkom ${entries.length})`}
      </p>

      {filtered.length > 0 && (
        <div className="compliance-report-preview">
          <table className="compliance-table">
            <thead>
              <tr>
                <th>Dátum</th>
                <th>Skladba</th>
                <th>Interpret</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(-8).reverse().map((e) => (
                <tr key={e.id}>
                  <td>
                    {new Date(e.playedAt).toLocaleString("sk-SK", {
                      timeZone: timezone,
                    })}
                  </td>
                  <td>{e.title}</td>
                  <td>{e.artist}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="compliance-card__actions">
        <button type="button" className="ghost-btn" onClick={() => void reload()}>
          Obnoviť
        </button>
        <button
          type="button"
          className="play-all-btn play-all-btn--sm"
          disabled={filtered.length === 0}
          onClick={handleExport}
        >
          Stiahnuť CSV pre SOZA
        </button>
      </div>
    </div>
  );
}
