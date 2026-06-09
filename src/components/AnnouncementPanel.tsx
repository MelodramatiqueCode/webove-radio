import { useCallback, useEffect, useMemo, useState } from "react";
import type { Announcement, User } from "../types";
import {
  cancelAnnouncement,
  canManageAnnouncements,
  createAnnouncement,
  fetchAnnouncements,
} from "../lib/announcementApi";

type AnnouncementPanelProps = {
  user: User;
  onPlayNow?: (announcement: Announcement) => void;
};

export function AnnouncementPanel({ user, onPlayNow }: AnnouncementPanelProps) {
  const [items, setItems] = useState<Announcement[]>([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [playAt, setPlayAt] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Pri „Použiť znova" sa nahrá existujúce audio bez nového uploadu.
  const [reuse, setReuse] = useState<{ url: string; title: string; duration?: string } | null>(
    null,
  );

  // Unikátne nahrané klipy (dedup podľa audio URL) — knižnica na opätovné použitie.
  const clips = useMemo(() => {
    const seen = new Set<string>();
    const out: Announcement[] = [];
    for (const it of items) {
      if (!it.url || seen.has(it.url)) continue;
      seen.add(it.url);
      out.push(it);
    }
    return out;
  }, [items]);

  const reload = useCallback(async () => {
    const list = await fetchAnnouncements();
    setItems(list);
  }, []);

  useEffect(() => {
    if (!canManageAnnouncements(user)) return;
    void reload();
    const id = window.setInterval(() => void reload(), 15_000);
    return () => clearInterval(id);
  }, [user, reload]);

  if (!canManageAnnouncements(user)) {
    return (
      <section className="campaign-panel campaign-panel--empty">
        <p>Nemáte oprávnenie pre diaľkové hlášky.</p>
      </section>
    );
  }

  const startReuse = (item: Announcement) => {
    setReuse({ url: item.url, title: item.title, duration: item.duration });
    setTitle(item.title);
    setFile(null);
    setMessage(`Znova sa použije nahrané audio: ${item.title}`);
  };

  const clearReuse = () => {
    setReuse(null);
    setMessage(null);
  };

  const submit = async (playNow: boolean) => {
    if (!title.trim()) {
      setMessage("Zadajte názov hlášky.");
      return;
    }
    if (!file && !reuse) {
      setMessage("Nahrajte MP3 súbor alebo vyberte z knižnice.");
      return;
    }

    setLoading(true);
    setMessage(null);
    try {
      const created = await createAnnouncement({
        title: title.trim(),
        playNow,
        playAt: playNow ? undefined : playAt || undefined,
        priority: playNow ? "urgent" : "normal",
        file: file ?? undefined,
        url: !file && reuse ? reuse.url : undefined,
        duration: !file && reuse ? reuse.duration : undefined,
      });
      setTitle("");
      setFile(null);
      setReuse(null);
      setPlayAt("");
      setMessage(playNow ? "Hláška sa prehráva (okamžite na tomto zariadení)." : "Hláška naplánovaná.");
      // onPlayNow PRED reload() — nastaví guard skôr, než 4s poll stihne tú istú
      // hlášku prehrať (inak by zaznela 2×: raz z pollu, raz z onPlayNow).
      if (playNow) onPlayNow?.(created);
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba pri odoslaní");
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async (id: string) => {
    await cancelAnnouncement(id);
    await reload();
  };

  return (
    <section className="compliance-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Diaľkové hlášky</h2>
          <p className="compliance-panel__subtitle">
            Pošlite audio na všetky tablety — okamžite alebo na naplánovaný čas
          </p>
        </div>
      </header>

      {message && (
        <p className="compliance-panel__message" role="status">
          {message}
        </p>
      )}

      <div className="compliance-card">
        <h3 className="compliance-card__title">Nová hláška</h3>
        <div className="compliance-form">
          <label className="compliance-field">
            <span>Názov / popis</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="napr. Otváracie hodiny v nedeľu"
            />
          </label>
          {reuse ? (
            <div className="compliance-field">
              <span>Audio</span>
              <p className="compliance-panel__hint">
                Znova sa použije nahrané audio: <strong>{reuse.title}</strong>{" "}
                <button type="button" className="ghost-btn" onClick={clearReuse}>
                  Zmeniť / nahrať nové
                </button>
              </p>
            </div>
          ) : (
            <label className="compliance-field">
              <span>MP3 súbor (max 10 MB, normalizácia Spotify −14 LUFS)</span>
              <input
                type="file"
                accept="audio/mpeg,audio/mp3,.mp3"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  if (f) setReuse(null);
                }}
              />
            </label>
          )}
          <label className="compliance-field">
            <span>Naplánovať na (voliteľné)</span>
            <input
              type="datetime-local"
              value={playAt}
              onChange={(e) => setPlayAt(e.target.value)}
            />
          </label>
        </div>
        <div className="compliance-card__actions">
          <button
            type="button"
            className="play-all-btn"
            disabled={loading}
            onClick={() => void submit(true)}
          >
            Pustiť teraz
          </button>
          <button
            type="button"
            className="ghost-btn"
            disabled={loading}
            onClick={() => void submit(false)}
          >
            Naplánovať
          </button>
        </div>
      </div>

      {clips.length > 0 && (
        <div className="compliance-card">
          <h3 className="compliance-card__title">Knižnica hlášok</h3>
          <p className="compliance-panel__hint">
            Nahrané hlášky — kliknutím ich znovu použijete bez opätovného nahrávania.
          </p>
          <ul className="compliance-contract-list">
            {clips.map((clip) => (
              <li key={clip.url} className="compliance-contract">
                <div className="compliance-contract__head">
                  <div>
                    <strong>{clip.title}</strong>
                    {clip.duration ? (
                      <span className="compliance-contract__status">{clip.duration}</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => startReuse(clip)}
                  >
                    Použiť znova
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="compliance-card">
        <h3 className="compliance-card__title">História a fronta</h3>
        {items.length === 0 ? (
          <p className="compliance-panel__hint">Zatiaľ žiadne hlášky.</p>
        ) : (
          <ul className="compliance-contract-list">
            {items.slice(0, 20).map((item) => (
              <li key={item.id} className="compliance-contract">
                <div className="compliance-contract__head">
                  <div>
                    <strong>{item.title}</strong>
                    <span className="compliance-contract__status">
                      {item.status === "pending"
                        ? "Čaká"
                        : item.status === "played"
                          ? "Prehrané"
                          : "Zrušené"}
                      {item.priority === "urgent" ? " · urgentné" : ""}
                    </span>
                  </div>
                  {item.status === "pending" && (
                    <button
                      type="button"
                      className="ghost-btn ghost-btn--danger"
                      onClick={() => void handleCancel(item.id)}
                    >
                      Zrušiť
                    </button>
                  )}
                </div>
                <span className="compliance-contract__date">
                  {new Date(item.playAt).toLocaleString("sk-SK")}
                  {item.playedAt
                    ? ` · prehrané ${new Date(item.playedAt).toLocaleString("sk-SK")}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
