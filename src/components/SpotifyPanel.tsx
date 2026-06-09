import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import type { NowPlaying, User } from "../types";
import {
  addSpotifyTrackToQueue,
  disconnectSpotify,
  fetchSpotifyAccessToken,
  fetchSpotifyAuthUrl,
  fetchSpotifyConfig,
  fetchSpotifyPlaylistDetail,
  fetchSpotifyPlaylistTracks,
  fetchSpotifyPlaylists,
  fetchSpotifyStatus,
  formatSpotifyDuration,
  playSpotifyPlaylist,
  playSpotifyTrack,
  setSpotifyRepeat,
  setSpotifyShuffle,
  type SpotifyPlaylistDetail,
  type SpotifyPlaylistSummary,
  type SpotifyRepeatMode,
  type SpotifyTrackSummary,
} from "../lib/spotifyApi";
import { SpotifyBrowse } from "./SpotifyBrowse";
import { loadSpotifyPlaybackSdk, type SpotifyBridge } from "../lib/spotifyBridge";
import type { SpotifyPlaybackState, SpotifyPlayerInstance } from "../spotify-player";

type SpotifyPanelProps = {
  user: User;
  volume: number;
  muted: boolean;
  onRegisterBridge: (bridge: SpotifyBridge | null) => void;
  onPlaybackChange: (state: {
    playing: boolean;
    track: NowPlaying | null;
    position: number;
    duration: number;
  }) => void;
};

type LoadedPlaylist = {
  detail: SpotifyPlaylistDetail | null;
  tracks: SpotifyTrackSummary[];
  tracksOffset: number;
  tracksHasMore: boolean;
  loadingDetail: boolean;
  loadingTracks: boolean;
};

function trackToNowPlaying(
  track: SpotifyPlaybackState["track_window"]["current_track"],
): NowPlaying {
  return {
    id: track.uri,
    title: track.name,
    subtitle: track.artists.map((a) => a.name).join(", "),
    sourceName: track.album.name,
    url: "",
    kind: "spotify",
  };
}

function emptyLoadedPlaylist(): LoadedPlaylist {
  return {
    detail: null,
    tracks: [],
    tracksOffset: 0,
    tracksHasMore: false,
    loadingDetail: false,
    loadingTracks: false,
  };
}

export function SpotifyPanel({
  user,
  volume,
  muted,
  onRegisterBridge,
  onPlaybackChange,
}: SpotifyPanelProps) {
  const playerRef = useRef<SpotifyPlayerInstance | null>(null);
  const playingRef = useRef(false);
  const trackRef = useRef<NowPlaying | null>(null);
  const [configured, setConfigured] = useState(false);
  const [linked, setLinked] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<SpotifyPlaylistSummary[]>([]);
  const [playlistsTotal, setPlaylistsTotal] = useState(0);
  const [playlistsOffset, setPlaylistsOffset] = useState(0);
  const [playlistsHasMore, setPlaylistsHasMore] = useState(false);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loadedPlaylists, setLoadedPlaylists] = useState<Record<string, LoadedPlaylist>>({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [nowPlaying, setNowPlaying] = useState<{
    track: SpotifyPlaybackState["track_window"]["current_track"] | null;
    paused: boolean;
    position: number;
    duration: number;
    shuffle: boolean;
    repeatMode: 0 | 1 | 2;
    nextTracks: SpotifyPlaybackState["track_window"]["next_tracks"];
  }>({
    track: null,
    paused: true,
    position: 0,
    duration: 0,
    shuffle: false,
    repeatMode: 0,
    nextTracks: [],
  });

  const syncPlayback = useCallback(
    (playing: boolean, track: NowPlaying | null, position = 0, duration = 0) => {
      playingRef.current = playing;
      trackRef.current = track;
      onPlaybackChange({ playing, track, position, duration });
    },
    [onPlaybackChange],
  );

  const applyPlayerState = useCallback(
    (state: SpotifyPlaybackState | null) => {
      if (!state) {
        setNowPlaying({
          track: null,
          paused: true,
          position: 0,
          duration: 0,
          shuffle: false,
          repeatMode: 0,
          nextTracks: [],
        });
        syncPlayback(false, null, 0, 0);
        return;
      }
      const current = state.track_window.current_track;
      const track = current ? trackToNowPlaying(current) : null;
      setNowPlaying({
        track: current ?? null,
        paused: state.paused,
        position: state.position,
        duration: state.duration,
        shuffle: state.shuffle ?? false,
        repeatMode: state.repeat_mode ?? 0,
        nextTracks: state.track_window.next_tracks ?? [],
      });
      syncPlayback(!state.paused, track, state.position, state.duration);
    },
    [syncPlayback],
  );

  const initPlayer = useCallback(async () => {
    if (!linked || playerRef.current) return;
    await loadSpotifyPlaybackSdk();
    const player = new window.Spotify.Player({
      name: `Webové Rádio (${user.name})`,
      getOAuthToken: (cb) => {
        void fetchSpotifyAccessToken()
          .then(cb)
          .catch(() => cb(""));
      },
      volume: muted ? 0 : volume,
    });
    playerRef.current = player;

    player.addListener("ready", (payload) => {
      const id = (payload as { device_id?: string }).device_id ?? null;
      setDeviceId(id);
      setPlayerReady(true);
    });

    player.addListener("not_ready", () => {
      setPlayerReady(false);
    });

    player.addListener("initialization_error", (payload) => {
      const msg = (payload as { message?: string }).message ?? "init error";
      setMessage(`Spotify init: ${msg}`);
    });

    player.addListener("authentication_error", () => {
      setMessage("Spotify relácia vypršala — prepojte účet znova.");
      setLinked(false);
    });

    player.addListener("account_error", () => {
      setMessage("Pre prehrávanie je potrebné Spotify Premium.");
    });

    player.addListener("playback_error", (payload) => {
      const msg = (payload as { message?: string }).message ?? "playback error";
      setMessage(`Prehrávanie: ${msg}`);
    });

    player.addListener("player_state_changed", (state) => {
      applyPlayerState(state as SpotifyPlaybackState | null);
    });

    const connected = await player.connect();
    if (!connected) {
      setMessage("Nepodarilo sa pripojiť Spotify prehrávač.");
    }
  }, [linked, user.name, volume, muted, applyPlayerState]);

  useEffect(() => {
    const bridge: SpotifyBridge = {
      isActive: () => playerReady && Boolean(playerRef.current),
      isPlaying: () => playingRef.current,
      pause: async () => {
        await playerRef.current?.pause();
      },
      resume: async () => {
        await playerRef.current?.resume();
      },
      togglePlay: async () => {
        await playerRef.current?.togglePlay();
      },
      setVolume: async (value: number) => {
        await playerRef.current?.setVolume(value);
      },
      getNowPlaying: () => trackRef.current,
    };
    onRegisterBridge(bridge);
    return () => onRegisterBridge(null);
  }, [onRegisterBridge, playerReady]);

  useEffect(() => {
    void playerRef.current?.setVolume(muted ? 0 : volume);
  }, [volume, muted]);

  const loadPlaylistsPage = useCallback(async (offset: number, append: boolean) => {
    setLoadingPlaylists(true);
    try {
      const page = await fetchSpotifyPlaylists(offset, 20);
      setPlaylists((prev) => (append ? [...prev, ...page.playlists] : page.playlists));
      setPlaylistsTotal(page.total);
      setPlaylistsOffset(page.nextOffset);
      setPlaylistsHasMore(page.hasMore);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba playlistov");
    } finally {
      setLoadingPlaylists(false);
    }
  }, []);

  useEffect(() => {
    const boot = async () => {
      setLoading(true);
      const config = await fetchSpotifyConfig();
      setConfigured(config.configured);
      if (!config.configured) {
        setLoading(false);
        return;
      }
      const status = await fetchSpotifyStatus();
      setLinked(status.linked);
      setDisplayName(status.displayName);
      if (status.linked) {
        await loadPlaylistsPage(0, false);
      }
      setLoading(false);
    };
    void boot();
  }, [user.id, loadPlaylistsPage]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const spotifyParam = params.get("spotify");
    if (spotifyParam === "linked") {
      setMessage("Spotify účet prepojený.");
      void fetchSpotifyStatus().then((s) => {
        setLinked(s.linked);
        setDisplayName(s.displayName);
        if (s.linked) void loadPlaylistsPage(0, false);
      });
      params.delete("spotify");
      const qs = params.toString();
      window.history.replaceState({}, "", qs ? `?${qs}` : window.location.pathname);
    } else if (spotifyParam === "premium_required") {
      setMessage("Pre integráciu je potrebné Spotify Premium.");
    } else if (spotifyParam === "denied") {
      setMessage("Spotify prihlásenie bolo zrušené.");
    } else if (spotifyParam === "error") {
      setMessage("Spotify prihlásenie zlyhalo.");
    }
  }, [loadPlaylistsPage]);

  useEffect(() => {
    if (linked) void initPlayer();
    return () => {
      playerRef.current?.disconnect();
      playerRef.current = null;
    };
  }, [linked, initPlayer]);

  const loadPlaylistContent = useCallback(async (playlistId: string) => {
    setLoadedPlaylists((prev) => ({
      ...prev,
      [playlistId]: {
        ...(prev[playlistId] ?? emptyLoadedPlaylist()),
        loadingDetail: !prev[playlistId]?.detail,
        loadingTracks: true,
      },
    }));

    try {
      const [detail, tracksPage] = await Promise.all([
        fetchSpotifyPlaylistDetail(playlistId),
        fetchSpotifyPlaylistTracks(playlistId, 0, 50),
      ]);
      setLoadedPlaylists((prev) => ({
        ...prev,
        [playlistId]: {
          detail,
          tracks: tracksPage.tracks,
          tracksOffset: tracksPage.nextOffset,
          tracksHasMore: tracksPage.hasMore,
          loadingDetail: false,
          loadingTracks: false,
        },
      }));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba načítania playlistu");
      setLoadedPlaylists((prev) => ({
        ...prev,
        [playlistId]: {
          ...(prev[playlistId] ?? emptyLoadedPlaylist()),
          loadingDetail: false,
          loadingTracks: false,
        },
      }));
    }
  }, []);

  const loadMoreTracks = async (playlistId: string) => {
    const current = loadedPlaylists[playlistId];
    if (!current?.tracksHasMore || current.loadingTracks) return;

    setLoadedPlaylists((prev) => ({
      ...prev,
      [playlistId]: { ...current, loadingTracks: true },
    }));

    try {
      const page = await fetchSpotifyPlaylistTracks(
        playlistId,
        current.tracksOffset,
        50,
      );
      setLoadedPlaylists((prev) => ({
        ...prev,
        [playlistId]: {
          ...current,
          tracks: [...current.tracks, ...page.tracks],
          tracksOffset: page.nextOffset,
          tracksHasMore: page.hasMore,
          loadingTracks: false,
        },
      }));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba načítania skladieb");
      setLoadedPlaylists((prev) => ({
        ...prev,
        [playlistId]: { ...current, loadingTracks: false },
      }));
    }
  };

  const toggleExpand = (playlistId: string) => {
    if (expandedId === playlistId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(playlistId);
    if (!loadedPlaylists[playlistId]?.detail) {
      void loadPlaylistContent(playlistId);
    }
  };

  const ensureDevice = async (): Promise<string | null> => {
    if (!deviceId) {
      setMessage("Prehrávač ešte nie je pripravený.");
      return null;
    }
    await playerRef.current?.activateElement();
    return deviceId;
  };

  const playPlaylist = async (playlistId: string, trackOffset?: number) => {
    setMessage(null);
    try {
      const id = await ensureDevice();
      if (!id) return;
      await playSpotifyPlaylist(playlistId, id, trackOffset);
      setMessage(trackOffset !== undefined ? "Spúšťam skladbu z playlistu…" : "Spúšťam playlist…");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba prehrávania");
    }
  };

  const playTrack = async (trackUri: string) => {
    setMessage(null);
    try {
      const id = await ensureDevice();
      if (!id) return;
      await playSpotifyTrack(trackUri, id);
      setMessage("Spúšťam skladbu…");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba prehrávania");
    }
  };

  const connect = async () => {
    setMessage(null);
    try {
      const url = await fetchSpotifyAuthUrl();
      window.location.href = url;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    }
  };

  const disconnect = async () => {
    setLoading(true);
    try {
      playerRef.current?.disconnect();
      playerRef.current = null;
      await disconnectSpotify();
      setLinked(false);
      setPlaylists([]);
      setPlaylistsTotal(0);
      setPlaylistsHasMore(false);
      setExpandedId(null);
      setLoadedPlaylists({});
      setPlayerReady(false);
      applyPlayerState(null);
      setMessage("Spotify odpojený.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const toggleNowPlaying = async () => {
    await playerRef.current?.togglePlay();
  };

  const skipNext = async () => {
    await playerRef.current?.nextTrack();
  };

  const skipPrevious = async () => {
    await playerRef.current?.previousTrack();
  };

  const handleSeek = async (e: MouseEvent<HTMLDivElement>) => {
    if (!playerReady || !nowPlaying.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const positionMs = Math.round(ratio * nowPlaying.duration);
    try {
      await playerRef.current?.seek(positionMs);
      setNowPlaying((prev) => ({ ...prev, position: positionMs }));
    } catch {
      setMessage("Posun v skladbe zlyhal.");
    }
  };

  const toggleShuffle = async () => {
    const id = await ensureDevice();
    if (!id) return;
    try {
      await setSpotifyShuffle(!nowPlaying.shuffle, id);
      setNowPlaying((prev) => ({ ...prev, shuffle: !prev.shuffle }));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Prepnutie shuffle zlyhalo");
    }
  };

  const cycleRepeat = async () => {
    const id = await ensureDevice();
    if (!id) return;
    const modes: SpotifyRepeatMode[] = ["off", "context", "track"];
    const next = modes[(nowPlaying.repeatMode + 1) % 3];
    try {
      await setSpotifyRepeat(next, id);
      setNowPlaying((prev) => ({
        ...prev,
        repeatMode: ((prev.repeatMode + 1) % 3) as 0 | 1 | 2,
      }));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Prepnutie opakovania zlyhalo");
    }
  };

  const queueTrack = async (track: SpotifyTrackSummary) => {
    setMessage(null);
    try {
      const id = await ensureDevice();
      if (!id) return;
      await addSpotifyTrackToQueue(track.uri, id);
      setMessage(`Vo fronte: ${track.name}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Pridanie do fronty zlyhalo");
    }
  };

  if (loading) {
    return (
      <section className="compliance-panel">
        <p className="compliance-panel__hint">Načítavam Spotify…</p>
      </section>
    );
  }

  if (!configured) {
    return (
      <section className="compliance-panel">
        <header className="compliance-panel__header">
          <div>
            <h2 className="compliance-panel__title">Spotify</h2>
            <p className="compliance-panel__subtitle">
              Integrácia nie je nakonfigurovaná (SPOTIFY_CLIENT_ID / SECRET na Verceli).
            </p>
          </div>
        </header>
      </section>
    );
  }

  return (
    <section className="compliance-panel spotify-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Spotify Premium</h2>
          <p className="compliance-panel__subtitle">
            Playlisty, skladby a ovládanie — hlášky a reklamy sa vložia počas počúvania.
          </p>
        </div>
      </header>

      {message && <p className="compliance-panel__message">{message}</p>}

      {!linked ? (
        <div className="compliance-card">
          <p className="compliance-panel__hint">
            Prepojte Premium účet. Po autorizácii sa vrátite späť na webrádio.
          </p>
          <div className="compliance-card__actions">
            <button
              type="button"
              className="play-all-btn spotify-connect-btn"
              onClick={() => void connect()}
            >
              Prihlásiť sa cez Spotify
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="compliance-card">
            <p className="compliance-panel__hint">
              Prepojené: <strong>{displayName ?? user.name}</strong>
              {playerReady ? " · prehrávač pripravený" : " · inicializujem…"}
            </p>
            <div className="compliance-card__actions">
              <button type="button" className="ghost-btn" onClick={() => void disconnect()}>
                Odpojiť Spotify
              </button>
            </div>
          </div>

          {nowPlaying.track && (
            <div className="compliance-card spotify-now-playing">
              <h3 className="compliance-card__title">Teraz hrá</h3>
              <div className="spotify-now-playing__body">
                {nowPlaying.track.album.images?.[0]?.url && (
                  <img
                    src={nowPlaying.track.album.images[0].url}
                    alt=""
                    className="spotify-now-playing__cover"
                  />
                )}
                <div className="spotify-now-playing__meta">
                  <strong>{nowPlaying.track.name}</strong>
                  <span className="compliance-contract__status">
                    {nowPlaying.track.artists.map((a) => a.name).join(", ")}
                  </span>
                  <span className="compliance-contract__status">
                    {formatSpotifyDuration(nowPlaying.position)} /{" "}
                    {formatSpotifyDuration(nowPlaying.duration)}
                    {nowPlaying.paused ? " · pauza" : " · prehráva sa"}
                  </span>
                </div>
                <div className="spotify-now-playing__controls">
                  <button
                    type="button"
                    className={`ghost-btn spotify-control-btn ${nowPlaying.shuffle ? "spotify-control-btn--active" : ""}`}
                    disabled={!playerReady}
                    onClick={() => void toggleShuffle()}
                    title={nowPlaying.shuffle ? "Shuffle zapnutý" : "Shuffle vypnutý"}
                  >
                    🔀
                  </button>
                  <button
                    type="button"
                    className="ghost-btn spotify-control-btn"
                    disabled={!playerReady}
                    onClick={() => void skipPrevious()}
                    title="Predchádzajúca"
                  >
                    ⏮
                  </button>
                  <button
                    type="button"
                    className="play-all-btn play-all-btn--sm"
                    disabled={!playerReady}
                    onClick={() => void toggleNowPlaying()}
                  >
                    {nowPlaying.paused ? "▶" : "⏸"}
                  </button>
                  <button
                    type="button"
                    className="ghost-btn spotify-control-btn"
                    disabled={!playerReady}
                    onClick={() => void skipNext()}
                    title="Ďalšia"
                  >
                    ⏭
                  </button>
                  <button
                    type="button"
                    className={`ghost-btn spotify-control-btn ${nowPlaying.repeatMode !== 0 ? "spotify-control-btn--active" : ""}`}
                    disabled={!playerReady}
                    onClick={() => void cycleRepeat()}
                    title={
                      nowPlaying.repeatMode === 0
                        ? "Bez opakovania"
                        : nowPlaying.repeatMode === 1
                          ? "Opakovať playlist"
                          : "Opakovať skladbu"
                    }
                  >
                    {nowPlaying.repeatMode === 2 ? "🔂" : "🔁"}
                  </button>
                </div>
              </div>
              <div
                className="spotify-progress"
                role="slider"
                aria-label="Pozícia v skladbe"
                aria-valuemin={0}
                aria-valuemax={nowPlaying.duration}
                aria-valuenow={nowPlaying.position}
                onClick={(e) => void handleSeek(e)}
              >
                <div
                  className="spotify-progress__fill"
                  style={{
                    width: nowPlaying.duration
                      ? `${(nowPlaying.position / nowPlaying.duration) * 100}%`
                      : "0%",
                  }}
                />
              </div>
              {nowPlaying.nextTracks.length > 0 && (
                <div className="spotify-up-next">
                  <span className="spotify-up-next__label">Ďalej:</span>
                  {nowPlaying.nextTracks.slice(0, 3).map((t) => (
                    <span key={t.uri} className="spotify-up-next__item">
                      {t.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <SpotifyBrowse
            playerReady={playerReady}
            ensureDevice={ensureDevice}
            onMessage={setMessage}
          />

          <div className="compliance-card">
            <div className="spotify-playlists-header">
              <h3 className="compliance-card__title">Vaše playlisty</h3>
              {playlistsTotal > 0 && (
                <span className="compliance-contract__status">
                  {playlists.length} / {playlistsTotal}
                </span>
              )}
            </div>

            {playlists.length === 0 && !loadingPlaylists ? (
              <p className="compliance-panel__hint">Žiadne playlisty.</p>
            ) : (
              <ul className="compliance-contract-list spotify-playlist-list">
                {playlists.map((p) => {
                  const expanded = expandedId === p.id;
                  const loaded = loadedPlaylists[p.id];
                  const description = loaded?.detail?.description || p.description;

                  return (
                    <li
                      key={p.id}
                      className={`compliance-contract spotify-playlist-item ${expanded ? "spotify-playlist-item--expanded" : ""}`}
                    >
                      <button
                        type="button"
                        className="spotify-playlist-item__toggle"
                        onClick={() => toggleExpand(p.id)}
                        aria-expanded={expanded}
                      >
                        <span className="spotify-playlist-item__chevron">{expanded ? "▼" : "▶"}</span>
                        <div className="spotify-playlist-item__meta">
                          {p.imageUrl && (
                            <img src={p.imageUrl} alt="" className="spotify-playlist-item__cover" />
                          )}
                          <div>
                            <strong>{p.name}</strong>
                            <span className="compliance-contract__status">
                              {p.trackCount} skladieb
                              {loaded?.detail?.ownerName
                                ? ` · ${loaded.detail.ownerName}`
                                : ""}
                            </span>
                          </div>
                        </div>
                      </button>

                      {expanded && (
                        <div className="spotify-playlist-item__body">
                          {description && (
                            <p className="spotify-playlist-item__description">{description}</p>
                          )}

                          <div className="spotify-playlist-item__actions">
                            <button
                              type="button"
                              className="play-all-btn play-all-btn--sm"
                              disabled={!playerReady}
                              onClick={() => void playPlaylist(p.id)}
                            >
                              Prehrať celý playlist
                            </button>
                          </div>

                          {loaded?.loadingDetail || loaded?.loadingTracks ? (
                            <p className="compliance-panel__hint">Načítavam skladby…</p>
                          ) : loaded?.tracks.length ? (
                            <ol className="spotify-track-list">
                              {loaded.tracks.map((track, index) => (
                                <li key={`${track.id}-${index}`} className="spotify-track-item">
                                  <span className="spotify-track-item__index">{index + 1}</span>
                                  {track.imageUrl && (
                                    <img
                                      src={track.imageUrl}
                                      alt=""
                                      className="spotify-track-item__cover"
                                    />
                                  )}
                                  <div className="spotify-track-item__meta">
                                    <strong>{track.name}</strong>
                                    <span className="compliance-contract__status">
                                      {track.artists} · {track.album}
                                    </span>
                                  </div>
                                  <span className="spotify-track-item__duration">
                                    {formatSpotifyDuration(track.durationMs)}
                                  </span>
                                  <button
                                    type="button"
                                    className="btn-play spotify-track-item__play"
                                    disabled={!playerReady}
                                    title="Prehrať skladbu"
                                    onClick={() => void playTrack(track.uri)}
                                  >
                                    ▶
                                  </button>
                                  <button
                                    type="button"
                                    className="ghost-btn spotify-track-item__play-from"
                                    disabled={!playerReady}
                                    title="Prehrať od tejto skladby"
                                    onClick={() => void playPlaylist(p.id, index)}
                                  >
                                    ↪
                                  </button>
                                  <button
                                    type="button"
                                    className="ghost-btn spotify-track-item__play-from"
                                    disabled={!playerReady}
                                    title="Pridať do fronty"
                                    onClick={() => void queueTrack(track)}
                                  >
                                    ＋
                                  </button>
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="compliance-panel__hint">Playlist nemá skladby.</p>
                          )}

                          {loaded?.tracksHasMore && (
                            <div className="spotify-load-more">
                              <button
                                type="button"
                                className="ghost-btn"
                                disabled={loaded.loadingTracks}
                                onClick={() => void loadMoreTracks(p.id)}
                              >
                                {loaded.loadingTracks
                                  ? "Načítavam…"
                                  : `Načítať ďalšie skladby (${loaded.tracks.length} / ${loaded.detail?.trackCount ?? "?"})`}
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {!expanded && (
                        <div className="compliance-contract__actions spotify-playlist-item__quick">
                          <button
                            type="button"
                            className="play-all-btn play-all-btn--sm"
                            disabled={!playerReady}
                            onClick={() => void playPlaylist(p.id)}
                          >
                            Prehrať
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {playlistsHasMore && (
              <div className="spotify-load-more">
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={loadingPlaylists}
                  onClick={() => void loadPlaylistsPage(playlistsOffset, true)}
                >
                  {loadingPlaylists
                    ? "Načítavam playlisty…"
                    : `Načítať ďalšie playlisty (${playlists.length} / ${playlistsTotal})`}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
