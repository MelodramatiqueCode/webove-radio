import { useCallback, useEffect, useRef, useState } from "react";
import type { CampaignDayRule, CampaignTimeWindow, Playlist, User } from "../types";
import { effectiveWindows } from "../lib/campaignSchedule";
import {
  createQuickPlaylist,
  deleteCustomPlaylist,
  deleteLibraryTrack,
  fetchCustomPlaylists,
  fetchLibraryTracks,
  saveCustomPlaylist,
  titleFromFileName,
  uploadLibraryTrack,
  uploadLibraryTracksBulk,
  type LibraryTrack,
} from "../lib/libraryApi";

type MyMusicPanelProps = {
  user: User;
  onLibraryChange: () => void;
  onPlayPlaylist: (playlistId: string) => void;
  /** Kompaktná verzia priamo v záložke Hudba */
  embedded?: boolean;
};

const COLORS = ["#7c3aed", "#0891b2", "#059669", "#d97706", "#db2777", "#4f46e5"];

type PendingFile = {
  file: File;
  title: string;
};

const DEFAULT_PLAYLIST_NAME = "Môj mix";

export function MyMusicPanel({
  user,
  onLibraryChange,
  onPlayPlaylist,
  embedded = false,
}: MyMusicPanelProps) {
  const [tracks, setTracks] = useState<LibraryTrack[]>([]);
  const [myPlaylists, setMyPlaylists] = useState<Playlist[]>([]);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [playlistName, setPlaylistName] = useState(DEFAULT_PLAYLIST_NAME);
  const [playlistDescription, setPlaylistDescription] = useState("");
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  // Voliteľný rozvrh playlistu (od–do, dni, denné okná) — ako pri kampaniach.
  const [plUseSchedule, setPlUseSchedule] = useState(false);
  const [plDays, setPlDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [plStartDate, setPlStartDate] = useState("");
  const [plEndDate, setPlEndDate] = useState("");
  const [plWindows, setPlWindows] = useState<CampaignTimeWindow[]>([
    { startTime: "08:00", endTime: "12:00" },
  ]);
  // Režim „rôzny čas pre rôzne dni" — každé pravidlo má vlastné dni + okná.
  const [plPerDay, setPlPerDay] = useState(false);
  const [plRules, setPlRules] = useState<CampaignDayRule[]>([
    { days: [1], windows: [{ startTime: "08:00", endTime: "12:00" }] },
  ]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(!embedded || tracks.length === 0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const playlistSectionRef = useRef<HTMLDivElement>(null);

  const focusPlaylistBuilder = useCallback(() => {
    if (embedded) setExpanded(true);
    window.requestAnimationFrame(() => {
      playlistSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, [embedded]);

  const afterUploadSuccess = useCallback(
    (uploadedIds: string[], count: number) => {
      setSelectedTrackIds((prev) => [...new Set([...prev, ...uploadedIds])]);
      if (!playlistName.trim()) setPlaylistName(DEFAULT_PLAYLIST_NAME);
      focusPlaylistBuilder();
      setMessage(
        count === 1
          ? "Skladba nahraná. V sekcii „Vlastný playlist“ kliknite na vytvorenie playlistu."
          : `Nahraných ${count} skladieb. V sekcii „Vlastný playlist“ vytvorte playlist jedným kliknutím.`,
      );
    },
    [focusPlaylistBuilder, playlistName],
  );

  const reload = useCallback(async () => {
    const [t, p] = await Promise.all([fetchLibraryTracks(), fetchCustomPlaylists()]);
    setTracks(t);
    setMyPlaylists(p);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (embedded && tracks.length === 0) setExpanded(true);
    if (embedded && tracks.length > 0 && myPlaylists.length === 0) setExpanded(true);
  }, [embedded, tracks.length, myPlaylists.length]);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList?.length) {
      setPendingFiles([]);
      return;
    }
    const mp3s = [...fileList].filter(
      (f) =>
        f.type === "audio/mpeg" ||
        f.type === "audio/mp3" ||
        f.name.toLowerCase().endsWith(".mp3"),
    );
    if (mp3s.length === 0) {
      setMessage("Vyberte aspoň jeden MP3 súbor.");
      return;
    }
    setPendingFiles(
      mp3s.map((file) => ({
        file,
        title: titleFromFileName(file.name),
      })),
    );
    if (mp3s.length === 1 && !title.trim()) {
      setTitle(titleFromFileName(mp3s[0]!.name));
    }
    setMessage(null);
  };

  const updatePendingTitle = (fileName: string, nextTitle: string) => {
    setPendingFiles((prev) =>
      prev.map((p) => (p.file.name === fileName ? { ...p, title: nextTitle } : p)),
    );
  };

  const uploadSingle = async () => {
    const file = pendingFiles[0]?.file;
    if (!title.trim() || !file) {
      setMessage("Zadajte názov a vyberte MP3.");
      return;
    }
    setLoading(true);
    setMessage(null);
    setUploadProgress(null);
    try {
      const track = await uploadLibraryTrack({
        title: title.trim(),
        artist: artist.trim() || undefined,
        file,
      });
      setTitle("");
      setArtist("");
      setPendingFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setSelectedTrackIds((prev) => [...prev, track.id]);
      await reload();
      onLibraryChange();
      afterUploadSuccess([track.id], 1);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const uploadBulk = async () => {
    if (pendingFiles.length === 0) {
      setMessage("Vyberte MP3 súbory.");
      return;
    }
    setLoading(true);
    setMessage(null);
    setUploadProgress(`Pripravujem ${pendingFiles.length} súborov…`);
    try {
      const titles = Object.fromEntries(
        pendingFiles.map((p) => [p.file.name, p.title.trim() || titleFromFileName(p.file.name)]),
      );
      const { uploaded, errors } = await uploadLibraryTracksBulk({
        files: pendingFiles.map((p) => p.file),
        titles,
        defaultArtist: artist.trim() || undefined,
        onProgress: ({ done, total, fileName }) => {
          setUploadProgress(`Nahrávam ${done + 1}/${total}: ${fileName}`);
        },
      });

      setPendingFiles([]);
      setTitle("");
      if (fileInputRef.current) fileInputRef.current.value = "";

      if (uploaded.length > 0) {
        const uploadedIds = uploaded.map((t) => t.id);
        setSelectedTrackIds((prev) => [...prev, ...uploadedIds]);
        await reload();
        onLibraryChange();
        afterUploadSuccess(uploadedIds, uploaded.length);
      } else {
        await reload();
        onLibraryChange();
      }

      if (errors.length === 0 && uploaded.length > 0) {
        /* message set in afterUploadSuccess */
      } else if (errors.length === 0) {
        setMessage(`Nahraných ${uploaded.length} skladieb.`);
      } else if (uploaded.length > 0) {
        setMessage(
          `Nahraných ${uploaded.length}, zlyhalo ${errors.length}: ${errors.map((e) => e.fileName).join(", ")}`,
        );
      } else {
        setMessage(errors[0]?.error ?? "Hromadný upload zlyhal");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
      setUploadProgress(null);
    }
  };

  const removeTrack = async (id: string) => {
    setLoading(true);
    try {
      await deleteLibraryTrack(id);
      setSelectedTrackIds((prev) => prev.filter((x) => x !== id));
      await reload();
      onLibraryChange();
      setMessage("Skladba odstránená.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const toggleTrack = (id: string) => {
    setSelectedTrackIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const startNewPlaylist = () => {
    setEditingId(null);
    setPlaylistName(DEFAULT_PLAYLIST_NAME);
    setPlaylistDescription("");
    setSelectedTrackIds(tracks.map((t) => t.id));
    setPlUseSchedule(false);
    setPlDays([1, 2, 3, 4, 5, 6, 7]);
    setPlStartDate("");
    setPlEndDate("");
    setPlWindows([{ startTime: "08:00", endTime: "12:00" }]);
    setPlPerDay(false);
    setPlRules([{ days: [1], windows: [{ startTime: "08:00", endTime: "12:00" }] }]);
    focusPlaylistBuilder();
  };

  // --- pravidlá pre režim „rôzny čas pre rôzne dni" ---
  const addRule = () =>
    setPlRules((prev) => [...prev, { days: [], windows: [{ startTime: "08:00", endTime: "12:00" }] }]);
  const removeRule = (ri: number) =>
    setPlRules((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== ri)));
  const toggleRuleDay = (ri: number, day: number) =>
    setPlRules((prev) =>
      prev.map((r, i) =>
        i === ri
          ? { ...r, days: r.days.includes(day) ? r.days.filter((d) => d !== day) : [...r.days, day].sort() }
          : r,
      ),
    );
  const updateRuleWindow = (ri: number, wi: number, key: keyof CampaignTimeWindow, value: string) =>
    setPlRules((prev) =>
      prev.map((r, i) =>
        i === ri
          ? { ...r, windows: r.windows.map((w, j) => (j === wi ? { ...w, [key]: value } : w)) }
          : r,
      ),
    );
  const addRuleWindow = (ri: number) =>
    setPlRules((prev) =>
      prev.map((r, i) => (i === ri ? { ...r, windows: [...r.windows, { startTime: "12:00", endTime: "18:00" }] } : r)),
    );
  const removeRuleWindow = (ri: number, wi: number) =>
    setPlRules((prev) =>
      prev.map((r, i) =>
        i === ri && r.windows.length > 1 ? { ...r, windows: r.windows.filter((_, j) => j !== wi) } : r,
      ),
    );

  const togglePlDay = (day: number) => {
    setPlDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  };
  const updatePlWindow = (i: number, key: keyof CampaignTimeWindow, value: string) =>
    setPlWindows((prev) => prev.map((w, idx) => (idx === i ? { ...w, [key]: value } : w)));
  const addPlWindow = () =>
    setPlWindows((prev) => [...prev, { startTime: "12:00", endTime: "18:00" }]);
  const removePlWindow = (i: number) =>
    setPlWindows((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== i)));

  const createFromAllTracks = async () => {
    if (tracks.length === 0) {
      setMessage("Najprv nahrajte aspoň jednu skladbu.");
      return;
    }
    const ids = tracks.map((t) => t.id);
    setSelectedTrackIds(ids);
    setEditingId(null);
    const name = playlistName.trim() || DEFAULT_PLAYLIST_NAME;
    setPlaylistName(name);
    setLoading(true);
    setMessage(null);
    try {
      const saved = await createQuickPlaylist({ trackIds: ids, name });
      await reload();
      onLibraryChange();
      onPlayPlaylist(saved.id);
      setMessage(`Playlist „${saved.name}“ vytvorený — spúšťam prehrávanie.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Vytvorenie playlistu zlyhalo");
    } finally {
      setLoading(false);
    }
  };

  const editPlaylist = (playlist: Playlist) => {
    setEditingId(playlist.id);
    setPlaylistName(playlist.name);
    setPlaylistDescription(playlist.description);
    setSelectedTrackIds(playlist.tracks.map((t) => t.id));
    if (playlist.schedule) {
      setPlUseSchedule(true);
      setPlStartDate(playlist.schedule.startDate ?? "");
      setPlEndDate(playlist.schedule.endDate ?? "");
      if (playlist.schedule.rules?.length) {
        setPlPerDay(true);
        setPlRules(
          playlist.schedule.rules.map((r) => ({
            days: r.days ?? [],
            windows: r.windows?.length ? r.windows : [{ startTime: "08:00", endTime: "12:00" }],
          })),
        );
      } else {
        setPlPerDay(false);
        setPlDays(playlist.schedule.days ?? [1, 2, 3, 4, 5, 6, 7]);
        const w = effectiveWindows(playlist.schedule);
        setPlWindows(w.length ? w : [{ startTime: "08:00", endTime: "12:00" }]);
      }
    } else {
      setPlUseSchedule(false);
    }
    if (embedded) setExpanded(true);
  };

  const removePlaylist = async (playlist: Playlist) => {
    if (typeof window !== "undefined" && !window.confirm(`Zmazať playlist „${playlist.name}"?`)) {
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      await deleteCustomPlaylist(playlist.id);
      if (editingId === playlist.id) {
        setEditingId(null);
        setPlaylistName(DEFAULT_PLAYLIST_NAME);
        setPlaylistDescription("");
        setSelectedTrackIds([]);
      }
      setMessage(`Playlist „${playlist.name}" zmazaný.`);
      // Optimisticky odstráň z lokálneho zoznamu (Blob má oneskorené čítanie).
      setMyPlaylists((prev) => prev.filter((p) => p.id !== playlist.id));
      onLibraryChange();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Zmazanie playlistu zlyhalo");
    } finally {
      setLoading(false);
    }
  };

  const savePlaylist = async () => {
    if (!playlistName.trim()) {
      setMessage("Zadajte názov playlistu.");
      return;
    }
    if (selectedTrackIds.length === 0) {
      setMessage("Vyberte aspoň jednu skladbu.");
      return;
    }

    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const playlistTracks = selectedTrackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is LibraryTrack => Boolean(t));

    if (playlistTracks.length === 0) {
      setMessage("Vybrané skladby sa nenašli — obnovte stránku alebo vyberte skladby znova.");
      return;
    }

    const id = editingId ?? `my-${user.id}-${Date.now().toString(36)}`;

    setLoading(true);
    setMessage(null);
    try {
      const saved = await saveCustomPlaylist({
        id,
        name: playlistName.trim(),
        description: playlistDescription.trim() || "Osobný playlist",
        color: COLORS[Math.abs(id.length) % COLORS.length] ?? "#7c3aed",
        ownerId: user.id,
        tracks: playlistTracks,
        schedule: plUseSchedule
          ? {
              startDate: plStartDate || undefined,
              endDate: plEndDate || undefined,
              ...(plPerDay
                ? {
                    rules: plRules.map((r) => ({
                      days: r.days,
                      windows: r.windows.filter((w) => w.startTime && w.endTime),
                    })),
                  }
                : {
                    days: plDays,
                    windows: plWindows.filter((w) => w.startTime && w.endTime),
                  }),
            }
          : undefined,
      });
      setMessage(editingId ? "Playlist uložený." : "Playlist vytvorený.");
      setEditingId(null);
      // Optimisticky aktualizuj zoznam z uložených dát — Blob má oneskorené
      // čítanie po zápise, takže okamžitý re-fetch by vrátil staré dáta.
      setMyPlaylists((prev) => {
        const idx = prev.findIndex((p) => p.id === saved.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        }
        return [saved, ...prev];
      });
      onLibraryChange();
      onPlayPlaylist(saved.id);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const quickMix = async () => {
    if (selectedTrackIds.length === 0) {
      setMessage("Vyberte skladby do mixu.");
      return;
    }
    setLoading(true);
    try {
      const saved = await createQuickPlaylist({
        trackIds: selectedTrackIds,
        name: playlistName.trim() || "Môj mix",
      });
      await reload();
      onLibraryChange();
      onPlayPlaylist(saved.id);
      setMessage("Mix vytvorený — spúšťam prehrávanie.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const uploadSection = (
    <div className="compliance-card my-music-upload">
      <h3 className="compliance-card__title">
        {embedded ? "Nahrať MP3" : "1. Nahrať skladby (Blob)"}
      </h3>
      <div className="compliance-form">
        <label className="compliance-field">
          <span>Interpret (voliteľné, platí pre celý upload)</span>
          <input value={artist} onChange={(e) => setArtist(e.target.value)} />
        </label>
        <label className="compliance-field">
          <span>
            MP3 súbory — jeden alebo viac naraz (max 20 MB každý). Po nahratí sa
            automaticky normalizujú na úroveň Spotify (−14 LUFS).
          </span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/mpeg,audio/mp3,.mp3"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
        </label>
        {pendingFiles.length === 1 && (
          <label className="compliance-field">
            <span>Názov skladby</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
        )}
      </div>

      {pendingFiles.length > 1 && (
        <div className="my-music-bulk-list">
          <p className="compliance-panel__hint">
            {pendingFiles.length} súborov — názvy z názvov súborov (upraviteľné):
          </p>
          <ul className="compliance-rec-list">
            {pendingFiles.map((item) => (
              <li key={item.file.name} className="compliance-rec-item">
                <label className="compliance-field">
                  <span>{item.file.name}</span>
                  <input
                    value={item.title}
                    onChange={(e) => updatePendingTitle(item.file.name, e.target.value)}
                  />
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      {uploadProgress && (
        <p className="compliance-panel__hint my-music-progress">{uploadProgress}</p>
      )}

      <div className="compliance-card__actions">
        {pendingFiles.length <= 1 ? (
          <button
            type="button"
            className="play-all-btn"
            disabled={loading || pendingFiles.length === 0}
            onClick={() => void uploadSingle()}
          >
            Nahrať skladbu
          </button>
        ) : (
          <button
            type="button"
            className="play-all-btn"
            disabled={loading}
            onClick={() => void uploadBulk()}
          >
            Nahrať všetko ({pendingFiles.length})
          </button>
        )}
      </div>
    </div>
  );

  const tracksSection = (
    <div className="compliance-card">
      <div className="my-music-section-head">
        <h3 className="compliance-card__title">
          {embedded ? `Moje skladby (${tracks.length})` : `2. Moje skladby (${tracks.length})`}
        </h3>
        {tracks.length > 0 && (
          <button
            type="button"
            className="play-all-btn play-all-btn--sm"
            disabled={loading}
            onClick={() => void createFromAllTracks()}
          >
            Playlist zo všetkých
          </button>
        )}
      </div>
      {tracks.length === 0 ? (
        <p className="compliance-panel__hint">
          Zatiaľ nemáte nahrané skladby. Vyberte MP3 vyššie — jeden súbor alebo celý album naraz.
        </p>
      ) : (
        <>
          <p className="compliance-panel__hint">
            Označte skladby checkboxom (alebo „Vybrať všetko“ nižšie) a vytvorte playlist. Rýchlo:
            tlačidlo „Playlist zo všetkých“.
          </p>
          <ul className="compliance-rec-list">
          {tracks.map((track) => (
            <li key={track.id} className="compliance-rec-item">
              <label className="compliance-field compliance-field--inline">
                <input
                  type="checkbox"
                  checked={selectedTrackIds.includes(track.id)}
                  onChange={() => toggleTrack(track.id)}
                />
                <span>
                  <strong>{track.title}</strong> — {track.artist} ({track.duration})
                </span>
              </label>
              <div className="compliance-contract__actions">
                <button
                  type="button"
                  className="ghost-btn ghost-btn--danger"
                  disabled={loading}
                  onClick={() => void removeTrack(track.id)}
                >
                  Odstrániť
                </button>
              </div>
            </li>
          ))}
          </ul>
        </>
      )}
    </div>
  );

  const playlistSection = (
    <div className="compliance-card" ref={playlistSectionRef}>
      <h3 className="compliance-card__title">
        {embedded ? "Vlastný playlist" : "3. Vlastný playlist"}
      </h3>
      {tracks.length > 0 && (
        <p className="compliance-panel__hint">
          Vybraných skladieb: {selectedTrackIds.length} z {tracks.length}. Po vytvorení sa playlist
          zobrazí v zozname „Playlisty“ pod týmto panelom.
        </p>
      )}
      <div className="compliance-form">
        <label className="compliance-field">
          <span>Názov playlistu</span>
          <input value={playlistName} onChange={(e) => setPlaylistName(e.target.value)} />
        </label>
        {!embedded && (
          <label className="compliance-field">
            <span>Popis</span>
            <input
              value={playlistDescription}
              onChange={(e) => setPlaylistDescription(e.target.value)}
            />
          </label>
        )}
        <label className="compliance-field compliance-field--inline">
          <input
            type="checkbox"
            checked={plUseSchedule}
            onChange={(e) => setPlUseSchedule(e.target.checked)}
          />
          <span>Automaticky púšťať v nastavenom čase (od–do)</span>
        </label>
        {plUseSchedule && (
          <>
            <div className="compliance-field">
              <span>Platnosť (dátum od – do, voliteľné)</span>
              <div className="compliance-card__actions">
                <input type="date" value={plStartDate} onChange={(e) => setPlStartDate(e.target.value)} />
                <input type="date" value={plEndDate} onChange={(e) => setPlEndDate(e.target.value)} />
              </div>
            </div>
            <label className="compliance-field compliance-field--inline">
              <input type="checkbox" checked={plPerDay} onChange={(e) => setPlPerDay(e.target.checked)} />
              <span>Rôzny čas pre rôzne dni</span>
            </label>

            {!plPerDay ? (
              <>
                <div className="compliance-field">
                  <span>Dni</span>
                  <div className="compliance-card__actions">
                    {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                      <button
                        key={day}
                        type="button"
                        className={`ghost-btn ${plDays.includes(day) ? "ghost-btn--active" : ""}`}
                        onClick={() => togglePlDay(day)}
                      >
                        {["Po", "Ut", "St", "Št", "Pi", "So", "Ne"][day - 1]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="compliance-field">
                  <span>Časové okná počas dňa</span>
                  {plWindows.map((w, i) => (
                    <div key={i} className="compliance-card__actions">
                      <input type="time" value={w.startTime} onChange={(e) => updatePlWindow(i, "startTime", e.target.value)} />
                      <input type="time" value={w.endTime} onChange={(e) => updatePlWindow(i, "endTime", e.target.value)} />
                      {plWindows.length > 1 && (
                        <button type="button" className="ghost-btn ghost-btn--danger" onClick={() => removePlWindow(i)}>
                          Odobrať
                        </button>
                      )}
                    </div>
                  ))}
                  <button type="button" className="ghost-btn" onClick={addPlWindow}>
                    + Pridať okno
                  </button>
                </div>
              </>
            ) : (
              <div className="compliance-field">
                <span>Pravidlá podľa dní (každé má vlastné dni a časy)</span>
                {plRules.map((rule, ri) => (
                  <div key={ri} className="compliance-card" style={{ marginTop: 8 }}>
                    <div className="compliance-card__actions">
                      {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                        <button
                          key={day}
                          type="button"
                          className={`ghost-btn ${rule.days.includes(day) ? "ghost-btn--active" : ""}`}
                          onClick={() => toggleRuleDay(ri, day)}
                        >
                          {["Po", "Ut", "St", "Št", "Pi", "So", "Ne"][day - 1]}
                        </button>
                      ))}
                    </div>
                    {rule.windows.map((w, wi) => (
                      <div key={wi} className="compliance-card__actions">
                        <input type="time" value={w.startTime} onChange={(e) => updateRuleWindow(ri, wi, "startTime", e.target.value)} />
                        <input type="time" value={w.endTime} onChange={(e) => updateRuleWindow(ri, wi, "endTime", e.target.value)} />
                        {rule.windows.length > 1 && (
                          <button type="button" className="ghost-btn ghost-btn--danger" onClick={() => removeRuleWindow(ri, wi)}>
                            Odobrať okno
                          </button>
                        )}
                      </div>
                    ))}
                    <div className="compliance-card__actions">
                      <button type="button" className="ghost-btn" onClick={() => addRuleWindow(ri)}>
                        + Okno
                      </button>
                      {plRules.length > 1 && (
                        <button type="button" className="ghost-btn ghost-btn--danger" onClick={() => removeRule(ri)}>
                          Zmazať pravidlo
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <button type="button" className="ghost-btn" onClick={addRule} style={{ marginTop: 8 }}>
                  + Pridať pravidlo (ďalšie dni)
                </button>
              </div>
            )}
          </>
        )}
      </div>
      <div className="compliance-card__actions">
        <button
          type="button"
          className="play-all-btn"
          disabled={loading || selectedTrackIds.length === 0}
          onClick={() => void savePlaylist()}
        >
          {editingId ? "Uložiť a prehrať" : "Vytvoriť a prehrať"}
        </button>
        <button
          type="button"
          className="play-all-btn"
          disabled={loading || tracks.length === 0}
          onClick={() => void createFromAllTracks()}
        >
          Všetky skladby → playlist
        </button>
        <button
          type="button"
          className="ghost-btn"
          disabled={loading || selectedTrackIds.length === 0}
          onClick={() => void quickMix()}
        >
          Rýchly mix
        </button>
        <button
          type="button"
          className="ghost-btn"
          disabled={tracks.length === 0}
          onClick={startNewPlaylist}
        >
          Vybrať všetko
        </button>
      </div>

      {myPlaylists.length > 0 && (
        <ul className="compliance-contract-list my-music-playlists">
          {myPlaylists.map((p) => (
            <li key={p.id} className="compliance-contract">
              <div className="compliance-contract__head">
                <div>
                  <strong>{p.name}</strong>
                  <span className="compliance-contract__status">
                    {p.tracks.length} skladieb
                  </span>
                </div>
              </div>
              <div className="compliance-contract__actions">
                <button
                  type="button"
                  className="play-all-btn play-all-btn--sm"
                  disabled={loading}
                  onClick={() => onPlayPlaylist(p.id)}
                >
                  Prehrať
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={loading}
                  onClick={() => editPlaylist(p)}
                >
                  Upraviť
                </button>
                <button
                  type="button"
                  className="ghost-btn ghost-btn--danger"
                  disabled={loading}
                  onClick={() => void removePlaylist(p)}
                >
                  Zmazať
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const body = (
    <>
      {message && <p className="compliance-panel__message">{message}</p>}
      {uploadSection}
      {tracksSection}
      {playlistSection}
    </>
  );

  if (embedded) {
    return (
      <section className="my-music-embed">
        <button
          type="button"
          className="my-music-embed__toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          <span>Moja hudba</span>
          <span className="my-music-embed__meta">
            {tracks.length} skladieb · {myPlaylists.length} playlistov
          </span>
        </button>
        {expanded && <div className="my-music-embed__body">{body}</div>}
      </section>
    );
  }

  return (
    <section className="compliance-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Moja hudba</h2>
          <p className="compliance-panel__subtitle">
            Nahrajte MP3 do cloudu (aj hromadne, normalizácia Spotify), zostavte
            playlist a prehrávajte lokálne · {user.name}
          </p>
        </div>
      </header>
      {body}
    </section>
  );
}

/** @deprecated alias */
export const MusicLibraryPanel = MyMusicPanel;
