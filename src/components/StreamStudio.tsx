import { useCallback, useEffect, useRef, useState } from "react";
import type { Playlist, User } from "../types";
import { controlStream, fetchStream, listenPageUrl, type StreamPayload } from "../lib/streamApi";
import { fetchStreamSetup, type StreamSetupInfo } from "../lib/streamSetupApi";
import { canManageAnnouncements } from "../lib/announcementApi";
import { useStreamPlayer } from "../lib/useStreamPlayer";

type StreamStudioProps = {
  user: User;
  playlists: Playlist[];
};

function trackKindLabel(kind?: string): string {
  if (kind === "campaign") return "Reklama";
  if (kind === "announcement") return "Hláška";
  return "Hudba";
}

export function StreamStudio({ user, playlists }: StreamStudioProps) {
  const [payload, setPayload] = useState<StreamPayload | null>(null);
  const [playlistId, setPlaylistId] = useState(playlists[0]?.id ?? "");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [setup, setSetup] = useState<StreamSetupInfo | null>(null);
  // Monitor: prehráva spoločný stream priamo v réžii (na klik kvôli autoplay).
  const monitorRef = useRef<HTMLAudioElement>(null);
  const [monitorOn, setMonitorOn] = useState(false);
  useStreamPlayer({ audioRef: monitorRef, enabled: monitorOn });

  // Lokálny stav pre nastavenia auto-reklám — optimisticky sa aktualizuje pri
  // prepnutí a poll ho hneď neprepíše (Blob má oneskorené čítanie po zápise).
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [perCampaign, setPerCampaign] = useState(false);
  const [autoPph, setAutoPph] = useState(2);
  const lastEditAt = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const [data, setupInfo] = await Promise.all([fetchStream(), fetchStreamSetup()]);
      setPayload(data);
      setSetup(setupInfo);
      // Zo servera prevezmi nastavenia len ak ich používateľ práve nemenil.
      if (Date.now() - lastEditAt.current > 8000) {
        setAutoEnabled(data.state.campaignAutoEnabled ?? false);
        setPerCampaign(data.state.campaignAutoPerCampaign ?? false);
        setAutoPph(data.state.campaignAutoPlaysPerHour ?? 2);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 5000);
    return () => clearInterval(id);
  }, [refresh]);

  if (!canManageAnnouncements(user)) {
    return (
      <section className="campaign-panel campaign-panel--empty">
        <p>Len personál môže ovládať spoločný stream.</p>
      </section>
    );
  }

  const state = payload?.state;
  const activePlaylist = playlists.find((p) => p.id === playlistId) ?? playlists[0];
  // Zobrazované hodnoty = lokálny (optimistický) stav.
  const streamAuto = autoEnabled;
  const streamPerCampaign = perCampaign;
  const streamPlaysPerHour = autoPph;

  const run = async (action: Parameters<typeof controlStream>[0], extra?: Parameters<typeof controlStream>[1]) => {
    setLoading(true);
    setMessage(null);
    try {
      let data: StreamPayload;
      if (action === "start") {
        if (!activePlaylist) throw new Error("Vyberte playlist");
        data = await controlStream("start", {
          playlistId: activePlaylist.id,
          playlistName: activePlaylist.name,
          tracks: activePlaylist.tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            url: t.url,
            duration: t.duration,
          })),
        });
      } else {
        data = await controlStream(action, extra);
      }
      setPayload(data);
      setMessage(`OK: ${action}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const toggleStreamCampaigns = async () => {
    const next = !autoEnabled;
    lastEditAt.current = Date.now();
    setAutoEnabled(next); // optimisticky
    await run("campaign-autoplay", {
      enabled: next,
      playsPerHour: autoPph,
      perCampaign,
      onlyDuringMusic: true,
    });
    lastEditAt.current = Date.now();
  };

  const changeStreamRate = async (value: number) => {
    lastEditAt.current = Date.now();
    setAutoPph(value);
    await run("campaign-autoplay", {
      enabled: autoEnabled,
      playsPerHour: value,
      perCampaign,
      onlyDuringMusic: true,
    });
    lastEditAt.current = Date.now();
  };

  const toggleStreamPerCampaign = async () => {
    const next = !perCampaign;
    lastEditAt.current = Date.now();
    setPerCampaign(next); // optimisticky
    await run("campaign-autoplay", {
      enabled: autoEnabled,
      playsPerHour: autoPph,
      perCampaign: next,
      onlyDuringMusic: true,
    });
    lastEditAt.current = Date.now();
  };

  return (
    <section className="compliance-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Spoločný stream</h2>
          <p className="compliance-panel__subtitle">
            Hudba, reklamy a hlášky pre všetkých na /listen
          </p>
        </div>
        <div
          className={`compliance-badge compliance-badge--${state?.status === "live" ? "approved" : state?.status === "paused" ? "ready_pending" : "incomplete"}`}
        >
          {state?.status === "live"
            ? "Naživo"
            : state?.status === "paused"
              ? "Pauza"
              : "Offline"}
        </div>
      </header>

      {message && <p className="compliance-panel__message">{message}</p>}

      <div className="compliance-card">
        <h3 className="compliance-card__title">URL pre poslucháčov</h3>
        <p className="compliance-panel__hint">
          Zdieľajte tento odkaz — tablet, web aj mobil počúvajú to isté:
        </p>
        <code className="listen-url">{listenPageUrl()}</code>
        {payload?.mountUrl && (
          <p className="compliance-panel__hint">
            Externý Icecast mount: <code>{payload.mountUrl}</code>
          </p>
        )}
      </div>

      <div className="compliance-card">
        <h3 className="compliance-card__title">Icecast (profesionálny výstup)</h3>
        <p className="compliance-panel__hint">
          Icecast beží na vašom serveri (VPS/Docker). Encoder stiahne program z API a vysiela
          na mount <code>/live</code>. Podrobnosti: <code>streaming/README.md</code> v projekte.
        </p>
        <ul className="dashboard-stat-list">
          <li>
            <span>Encoder API na Verceli</span>
            <strong>{setup?.encoderConfigured ? "Nastavené" : "Chýba token"}</strong>
          </li>
          <li>
            <span>STREAM_MOUNT_URL</span>
            <strong>{setup?.mountUrl ? "Aktívne" : "Nenastavené"}</strong>
          </li>
        </ul>
        {setup?.mountUrl ? (
          <p className="compliance-panel__hint">
            Posluch Icecast: <code>{setup.mountUrl}</code>
          </p>
        ) : (
          <p className="compliance-panel__hint">
            Príklad mountu: <code>{setup?.icecastExample ?? "http://IP:8000/live"}</code>
          </p>
        )}
        <p className="compliance-panel__hint">
          Na Verceli nastavte <code>STREAM_ENCODER_SECRET</code> a{" "}
          <code>STREAM_MOUNT_URL</code>, potom spustite{" "}
          <code>docker compose up</code> v priečinku <code>streaming/</code>.
        </p>
      </div>

      <div className="compliance-card">
        <h3 className="compliance-card__title">Ovládanie štúdia</h3>
        <label className="compliance-field">
          <span>Playlist</span>
          <select value={playlistId} onChange={(e) => setPlaylistId(e.target.value)}>
            {playlists.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {state?.currentTrack && (
          <p className="compliance-progress">
            Teraz ({trackKindLabel(state.currentTrack.kind)}): {state.currentTrack.title} —{" "}
            {state.currentTrack.artist}
            {state.currentTrack.kind === "music" && state.queue.length > 0
              ? ` (${state.queueIndex + 1}/${state.queue.length})`
              : ""}
          </p>
        )}
        {(state?.breakQueue?.length ?? 0) > 0 && (
          <p className="compliance-panel__hint">
            Vo fronte: {state?.breakQueue?.length} reklama/hláška
          </p>
        )}
        <label className="compliance-field compliance-field--inline">
          <input
            type="checkbox"
            checked={streamAuto}
            disabled={loading}
            onChange={() => void toggleStreamCampaigns()}
          />
          <span>Automatické reklamy vo streamu (podľa rozvrhu kampaní)</span>
        </label>
        {streamAuto && (
          <>
            <label className="compliance-field compliance-field--inline">
              <input
                type="checkbox"
                checked={streamPerCampaign}
                disabled={loading}
                onChange={() => void toggleStreamPerCampaign()}
              />
              <span>Použiť rýchlosť nastavenú na kampani (per-kampaň)</span>
            </label>
            {!streamPerCampaign && (
              <label className="compliance-field">
                <span>Globálna rýchlosť (koľkokrát za hodinu)</span>
                <select
                  value={streamPlaysPerHour}
                  disabled={loading}
                  onChange={(e) => void changeStreamRate(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n}× za hodinu
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <div className="compliance-card__actions">
          <button
            type="button"
            className="play-all-btn"
            disabled={loading || !activePlaylist}
            onClick={() => void run("start")}
          >
            Spustiť stream
          </button>
          <button
            type="button"
            className="ghost-btn"
            disabled={loading}
            onClick={() => void run("pause")}
          >
            Pauza
          </button>
          <button
            type="button"
            className="ghost-btn"
            disabled={loading}
            onClick={() => void run("resume")}
          >
            Pokračovať
          </button>
          <button
            type="button"
            className="ghost-btn"
            disabled={loading}
            onClick={() => void run("skip")}
          >
            Ďalšia skladba
          </button>
          <button
            type="button"
            className="ghost-btn ghost-btn--danger"
            disabled={loading}
            onClick={() => void run("stop")}
          >
            Zastaviť
          </button>
        </div>

        <div className="compliance-card__actions">
          <button
            type="button"
            className={monitorOn ? "play-all-btn" : "ghost-btn"}
            onClick={() => setMonitorOn((v) => !v)}
          >
            {monitorOn ? "⏹ Stíšiť monitor" : "🎧 Počúvať tu (monitor)"}
          </button>
          <span className="compliance-panel__hint">
            {monitorOn
              ? "Počúvaš spoločný stream priamo v réžii."
              : "Vypočuj si stream priamo tu (inak hrá len na /listen)."}
          </span>
        </div>
        <audio ref={monitorRef} preload="none" />
      </div>
    </section>
  );
}
