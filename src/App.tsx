import { useCallback, useEffect, useRef, useState } from "react";
import { AlbumArt } from "./components/AlbumArt";
import { CampaignList } from "./components/CampaignList";
import { IconRadio } from "./components/Icons";
import { PlayerBar } from "./components/PlayerBar";
import { PlaylistPicker } from "./components/PlaylistPicker";
import { TabNav } from "./components/TabNav";
import { TrackList } from "./components/TrackList";
import { UserBadge } from "./components/UserBadge";
import { UserPicker } from "./components/UserPicker";
import {
  clearStoredUserId,
  filterCampaignsForUser,
  filterPlaylistsForUser,
  getStoredUserId,
  getUserPrefs,
  saveUserPrefs,
  setStoredUserId,
  userCanAccessCampaigns,
} from "./lib/userStorage";
import type {
  AppTab,
  Campaign,
  NowPlaying,
  Playlist,
  Track,
  User,
} from "./types";

export default function App() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [allPlaylists, setAllPlaylists] = useState<Playlist[]>([]);
  const [allCampaigns, setAllCampaigns] = useState<Campaign[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("music");
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const volumeBeforeMute = useRef(0.85);
  const prefsLoaded = useRef(false);

  const playlists = currentUser
    ? filterPlaylistsForUser(allPlaylists, currentUser)
    : [];

  const campaigns = currentUser
    ? filterCampaignsForUser(allCampaigns, currentUser)
    : [];

  const canCampaigns = currentUser ? userCanAccessCampaigns(currentUser) : false;

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) ?? playlists[0];
  const accent =
    nowPlaying?.kind === "campaign"
      ? "#f59e0b"
      : (currentUser?.color ?? activePlaylist?.color ?? "#7c3aed");

  useEffect(() => {
    Promise.all([
      fetch("/users.json").then((r) => {
        if (!r.ok) throw new Error("Nepodarilo sa načítať používateľov");
        return r.json();
      }),
      fetch("/playlists.json").then((r) => {
        if (!r.ok) throw new Error("Nepodarilo sa načítať playlisty");
        return r.json();
      }),
      fetch("/campaigns.json").then((r) => {
        if (!r.ok) throw new Error("Nepodarilo sa načítať kampane");
        return r.json();
      }),
    ])
      .then(([usersData, playlistsData, campaignsData]) => {
        const userList: User[] = usersData.users ?? [];
        const playlistList: Playlist[] = playlistsData.playlists ?? [];
        const campaignList: Campaign[] = campaignsData.campaigns ?? [];
        setUsers(userList);
        setAllPlaylists(playlistList);
        setAllCampaigns(campaignList);

        const storedId = getStoredUserId();
        const storedUser = userList.find((u) => u.id === storedId) ?? null;
        if (storedUser) {
          applyUser(storedUser, playlistList, campaignList, false);
        }
        setLoading(false);
      })
      .catch((err: Error) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const applyUser = useCallback(
    (
      user: User,
      playlistSource: Playlist[],
      campaignSource: Campaign[],
      persist: boolean,
    ) => {
      const allowedPlaylists = filterPlaylistsForUser(playlistSource, user);
      const allowedCampaigns = filterCampaignsForUser(campaignSource, user);
      const prefs = getUserPrefs(user.id);

      setCurrentUser(user);
      if (persist) setStoredUserId(user.id);

      setVolume(prefs.volume);
      setMuted(prefs.muted);
      volumeBeforeMute.current = prefs.volume || 0.85;
      prefsLoaded.current = true;

      const defaultId =
        (prefs.playlistId && allowedPlaylists.some((p) => p.id === prefs.playlistId)
          ? prefs.playlistId
          : null) ??
        (allowedPlaylists.some((p) => p.id === user.defaultPlaylistId)
          ? user.defaultPlaylistId
          : null) ??
        allowedPlaylists[0]?.id ??
        null;

      setActivePlaylistId(defaultId);
      setNowPlaying(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);

      if (allowedPlaylists.length > 0) {
        setActiveTab("music");
      } else if (allowedCampaigns.length > 0) {
        setActiveTab("campaigns");
      }

      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
    },
    [],
  );

  const handleSelectUser = useCallback(
    (user: User) => {
      applyUser(user, allPlaylists, allCampaigns, true);
    },
    [allPlaylists, allCampaigns, applyUser],
  );

  const handleSwitchUser = useCallback(() => {
    const audio = audioRef.current;
    if (audio) audio.pause();
    if (currentUser) {
      saveUserPrefs(currentUser.id, {
        volume,
        playlistId: activePlaylistId,
        muted,
      });
    }
    clearStoredUserId();
    setCurrentUser(null);
    setNowPlaying(null);
    setIsPlaying(false);
    prefsLoaded.current = false;
  }, [currentUser, volume, activePlaylistId, muted]);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accent);
  }, [accent]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => {
    if (!currentUser || !prefsLoaded.current) return;
    const t = window.setTimeout(() => {
      saveUserPrefs(currentUser.id, {
        volume,
        playlistId: activePlaylistId,
        muted,
      });
    }, 400);
    return () => clearTimeout(t);
  }, [currentUser, volume, activePlaylistId, muted]);

  const playItem = useCallback(async (item: NowPlaying) => {
    const audio = audioRef.current;
    if (!audio) return;

    setNowPlaying(item);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);

    const resolvedUrl = new URL(item.url, window.location.origin).href;
    if (audio.src !== resolvedUrl) {
      audio.src = item.url;
      audio.load();
    }

    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, []);

  const playTrack = useCallback(
    async (track: Track, playlist: Playlist) => {
      setActivePlaylistId(playlist.id);
      setActiveTab("music");
      await playItem({
        id: track.id,
        title: track.title,
        subtitle: track.artist,
        sourceName: playlist.name,
        url: track.url,
        kind: "music",
      });
    },
    [playItem],
  );

  const playCampaign = useCallback(
    async (campaign: Campaign) => {
      setActiveTab("campaigns");
      await playItem({
        id: campaign.id,
        title: campaign.title,
        subtitle: campaign.client,
        sourceName: "Kampaň",
        url: campaign.url,
        kind: "campaign",
      });
    },
    [playItem],
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !nowPlaying) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [nowPlaying, isPlaying]);

  const playNext = useCallback(() => {
    if (!nowPlaying) return;

    if (nowPlaying.kind === "campaign") {
      const idx = campaigns.findIndex((c) => c.id === nowPlaying.id);
      const next = campaigns[idx + 1];
      if (next) playCampaign(next);
      return;
    }

    if (!activePlaylist) return;
    const idx = activePlaylist.tracks.findIndex((t) => t.id === nowPlaying.id);
    const next = activePlaylist.tracks[idx + 1];
    if (next) playTrack(next, activePlaylist);
  }, [nowPlaying, campaigns, activePlaylist, playCampaign, playTrack]);

  const playPrev = useCallback(() => {
    const audio = audioRef.current;
    if (!nowPlaying) return;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }

    if (nowPlaying.kind === "campaign") {
      const idx = campaigns.findIndex((c) => c.id === nowPlaying.id);
      const prev = campaigns[idx - 1];
      if (prev) playCampaign(prev);
      return;
    }

    if (!activePlaylist) return;
    const idx = activePlaylist.tracks.findIndex((t) => t.id === nowPlaying.id);
    const prev = activePlaylist.tracks[idx - 1];
    if (prev) playTrack(prev, activePlaylist);
  }, [nowPlaying, campaigns, activePlaylist, playCampaign, playTrack]);

  const handleSeek = useCallback((ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  }, [duration]);

  const handleVolumeChange = useCallback((value: number) => {
    setVolume(value);
    if (value > 0) {
      setMuted(false);
      volumeBeforeMute.current = value;
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    if (muted) {
      setMuted(false);
      setVolume(volumeBeforeMute.current || 0.85);
    } else {
      volumeBeforeMute.current = volume;
      setMuted(true);
    }
  }, [muted, volume]);

  const handlePlayAllMusic = useCallback(
    (playlist: Playlist) => {
      const first = playlist.tracks[0];
      if (first) playTrack(first, playlist);
    },
    [playTrack],
  );

  const handlePlayAllCampaigns = useCallback(() => {
    const first = campaigns[0];
    if (first) playCampaign(first);
  }, [campaigns, playCampaign]);

  const statusLabel = (() => {
    if (!isPlaying) return "Pripravené";
    if (nowPlaying?.kind === "campaign") return "Kampaň";
    return "Hrá";
  })();

  if (loading) {
    return (
      <div className="shell shell--loading">
        <div className="loader">
          <IconRadio size={40} className="loader__icon" />
          <p>Načítavam…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="shell shell--error">
        <p>{error}</p>
      </div>
    );
  }

  if (!currentUser) {
    if (users.length === 0) {
      return (
        <div className="shell shell--error">
          <p>Žiadni používatelia. Upravte public/users.json</p>
        </div>
      );
    }
    return <UserPicker users={users} onSelect={handleSelectUser} />;
  }

  const hasMusic = playlists.length > 0 && !!activePlaylist;
  const hasCampaignsAccess = canCampaigns && campaigns.length > 0;

  if (!hasMusic && !hasCampaignsAccess) {
    return (
      <div className="shell shell--error">
        <p>Tento používateľ nemá prístup k hudbe ani kampaňam.</p>
        <button type="button" className="play-all-btn" onClick={handleSwitchUser}>
          Zmeniť používateľa
        </button>
      </div>
    );
  }

  return (
    <div
      className={`shell ${hasMusic && hasCampaignsAccess ? "shell--tabs" : ""}`}
      style={{ ["--accent" as string]: accent }}
    >
      <div className="ambient" style={{ ["--ambient" as string]: accent }} aria-hidden />

      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onEnded={playNext}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__logo" aria-hidden>
            <IconRadio size={22} />
          </span>
          <div>
            <h1 className="topbar__title">Webové Rádio</h1>
            <p className="topbar__subtitle">Hudba a kampane</p>
          </div>
        </div>
        <div className="topbar__actions">
          <UserBadge user={currentUser} onSwitch={handleSwitchUser} />
          <div
            className={`status-pill ${isPlaying ? "status-pill--live" : ""} ${nowPlaying?.kind === "campaign" ? "status-pill--campaign" : ""}`}
          >
            <span className="status-pill__dot" />
            {statusLabel}
          </div>
        </div>
      </header>

      {hasMusic && hasCampaignsAccess && (
        <TabNav
          active={activeTab}
          onChange={setActiveTab}
          campaignCount={campaigns.length}
        />
      )}

      <main className="content">
        <div className="content__hero">
          <AlbumArt
            title={nowPlaying?.title ?? (activeTab === "campaigns" ? "Vaše kampane" : "Vyberte skladbu")}
            artist={nowPlaying?.subtitle ?? ""}
            sourceName={nowPlaying?.sourceName ?? (activeTab === "campaigns" ? "Spoty a promo" : "")}
            accent={accent}
            isPlaying={isPlaying}
            hasItem={!!nowPlaying}
            kind={nowPlaying?.kind ?? null}
          />
        </div>

        <div className="content__body">
          {activeTab === "music" && hasMusic && activePlaylist && (
            <>
              <PlaylistPicker
                playlists={playlists}
                activeId={activePlaylist.id}
                onSelect={setActivePlaylistId}
                onPlayAll={handlePlayAllMusic}
              />
              <TrackList
                playlist={activePlaylist}
                currentTrackId={
                  nowPlaying?.kind === "music" ? nowPlaying.id : null
                }
                isPlaying={isPlaying && nowPlaying?.kind === "music"}
                onSelect={(track) => playTrack(track, activePlaylist)}
              />
            </>
          )}

          {activeTab === "campaigns" && canCampaigns && (
            <CampaignList
              campaigns={campaigns}
              currentId={
                nowPlaying?.kind === "campaign" ? nowPlaying.id : null
              }
              isPlaying={isPlaying && nowPlaying?.kind === "campaign"}
              onSelect={playCampaign}
              onPlayAll={handlePlayAllCampaigns}
            />
          )}

          {activeTab === "campaigns" && !canCampaigns && (
            <section className="campaign-panel campaign-panel--empty">
              <p>Nemáte oprávnenie pre kampane.</p>
            </section>
          )}
        </div>
      </main>

      <PlayerBar
        isPlaying={isPlaying}
        hasTrack={!!nowPlaying}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        onTogglePlay={togglePlay}
        onPrev={playPrev}
        onNext={playNext}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
      />
    </div>
  );
}
