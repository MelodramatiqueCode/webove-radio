import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlbumArt } from "./components/AlbumArt";
import { CampaignList } from "./components/CampaignList";
import { IconRadio } from "./components/Icons";
import { PlayerBar } from "./components/PlayerBar";
import { PlaylistPicker } from "./components/PlaylistPicker";
import { TabNav } from "./components/TabNav";
import { TrackList } from "./components/TrackList";
import { UserBadge } from "./components/UserBadge";
import { AnnouncementPanel } from "./components/AnnouncementPanel";
import { MarketplacePanel } from "./components/MarketplacePanel";
import { MusicLibraryPanel } from "./components/MusicLibraryPanel";
import { CampaignAdminPanel } from "./components/CampaignAdminPanel";
import { DashboardPanel } from "./components/DashboardPanel";
import { StreamStudio } from "./components/StreamStudio";
import { SpotifyPanel } from "./components/SpotifyPanel";
import { ComplianceHub } from "./components/ComplianceHub";
import { DeviceSetupPanel } from "./components/DeviceSetupPanel";
import { NetworkAdminPanel } from "./components/NetworkAdminPanel";
import { EmailLogin } from "./components/EmailLogin";
import { fetchSession, loginWithEmail, logoutAuth, exchangeLoginTicket, fetchMe } from "./lib/auth";
import {
  canBroadcast,
  broadcastBlockReason,
  needsComplianceAttention,
} from "./lib/compliance";
import {
  loadComplianceProfile,
  persistComplianceProfile,
} from "./lib/complianceStorage";
import { getStoredDevice } from "./lib/deviceStorage";
import { fetchDeviceConfig, sendDeviceHeartbeat } from "./lib/networkApi";
import {
  canPlayCampaignsWithPolicy,
  canPlayMusicWithPolicy,
  contentPolicyBanner,
  filterPlaylistsForContentPolicy,
  isTrackAllowedByPolicy,
} from "./lib/contentLicensing";
import { filterCampaignsForDevice } from "./lib/networkCampaignFilter";
import { flushPlayEventQueue, logCampaignPlayEvent } from "./lib/playEventLog";
import { logTrackPlayback } from "./lib/playbackLog";
import {
  canManageAnnouncements,
  fetchDueAnnouncement,
  markAnnouncementPlayed,
} from "./lib/announcementApi";
import { fetchCampaignsBundle } from "./lib/campaignApi";
import {
  fetchCustomPlaylists,
  isPersonalPlaylist,
  mergePlaylists,
} from "./lib/libraryApi";
import {
  filterPlayableCampaigns,
  getScheduleParts,
  intervalMinutesFromPlaysPerHour,
  isCampaignPlayableNow,
  isWithinSchedule,
  resolveAutoPlay,
} from "./lib/campaignSchedule";
import {
  canForceCampaignPlay,
  clearStoredUserId,
  filterCampaignsForUser,
  filterPlaylistsForUser,
  getAutoPlayEnabled,
  getMaxPerBreak,
  getPlaysPerHour,
  getResumePlayback,
  getUserPrefs,
  saveUserPrefs,
  setResumePlayback,
  setAutoPlayEnabled as persistAutoPlayEnabled,
  setMaxPerBreak as persistMaxPerBreak,
  setPlaysPerHour as persistPlaysPerHour,
  setStoredUserId,
  userCanAccessCampaigns,
} from "./lib/userStorage";
import type { SpotifyBridge } from "./lib/spotifyBridge";
import type {
  Announcement,
  AppTab,
  Campaign,
  CampaignAutoPlaySettings,
  ComplianceProfile,
  DeviceConfigResponse,
  NowPlaying,
  PlayEventSource,
  Playlist,
  Track,
  User,
} from "./types";

type ResumeState =
  | { type: "music"; item: NowPlaying; playlist: Playlist; currentTime: number }
  | { type: "spotify" };

export default function App() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const spotifyBridgeRef = useRef<SpotifyBridge | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [allPlaylists, setAllPlaylists] = useState<Playlist[]>([]);
  const [staticPlaylists, setStaticPlaylists] = useState<Playlist[]>([]);
  const [allCampaigns, setAllCampaigns] = useState<Campaign[]>([]);
  const [campaignTimezone, setCampaignTimezone] = useState("Europe/Bratislava");
  const [campaignAutoPlay, setCampaignAutoPlay] = useState<CampaignAutoPlaySettings>(
    resolveAutoPlay(),
  );
  const [scheduleNow, setScheduleNow] = useState(() => new Date());
  const [autoPlayEnabled, setAutoPlayEnabled] = useState(false);
  const [playsPerHour, setPlaysPerHour] = useState(2);
  const [maxPerBreak, setMaxPerBreak] = useState(3);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("music");
  const [complianceProfile, setComplianceProfile] = useState<ComplianceProfile | null>(
    null,
  );
  const [complianceNotice, setComplianceNotice] = useState<string | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const volumeBeforeMute = useRef(0.85);
  const prefsLoaded = useRef(false);
  const resumeAfterCampaign = useRef<ResumeState | null>(null);
  const lastAutoPlayAt = useRef(Date.now());
  const autoCampaignIndex = useRef(0);
  // Posledné automatické prehratie per kampaň (pre per-kampaň počet prehraní/hod).
  const lastAutoPlayByCampaign = useRef<Record<string, number>>({});
  // Zvyšok reklám v aktuálnom reklamnom bloku (break) — hrajú sa jedna za druhou.
  const breakQueue = useRef<Campaign[]>([]);
  const lastAnnouncementId = useRef<string | null>(null);
  const nowPlayingRef = useRef<NowPlaying | null>(null);
  const [deviceConfig, setDeviceConfig] = useState<DeviceConfigResponse | null>(null);
  const [deviceConfigTick, setDeviceConfigTick] = useState(0);
  const campaignPlayStartedAt = useRef<string | null>(null);
  const campaignPlaySource = useRef<PlayEventSource>("manual");

  const contentPolicy = deviceConfig?.contentPolicy ?? null;

  const broadcastAllowed = currentUser
    ? canBroadcast(currentUser, complianceProfile)
    : false;

  const playlists = useMemo(() => {
    const base = currentUser
      ? filterPlaylistsForUser(allPlaylists, currentUser)
      : [];
    return filterPlaylistsForContentPolicy(base, contentPolicy);
  }, [allPlaylists, currentUser, contentPolicy]);

  const musicBroadcastAllowed = canPlayMusicWithPolicy(
    contentPolicy,
    broadcastAllowed,
  );
  const campaignsAllowedByPolicy = canPlayCampaignsWithPolicy(contentPolicy);
  const contentNotice = contentPolicyBanner(contentPolicy);

  const campaigns = useMemo(() => {
    const base = currentUser
      ? filterCampaignsForUser(allCampaigns, currentUser)
      : [];
    return filterCampaignsForDevice(base, deviceConfig);
  }, [allCampaigns, currentUser, deviceConfig]);

  const canCampaigns = currentUser ? userCanAccessCampaigns(currentUser) : false;
  const canForcePlay = currentUser ? canForceCampaignPlay(currentUser) : false;
  const complianceAttention = currentUser
    ? needsComplianceAttention(currentUser, complianceProfile)
    : false;

  const playableCampaigns = useMemo(
    () => filterPlayableCampaigns(campaigns, scheduleNow, campaignTimezone),
    [campaigns, scheduleNow, campaignTimezone],
  );

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) ?? playlists[0];
  const activePlaylistRef = useRef(activePlaylist);

  const isPersonalForUser = useCallback(
    (playlist: Playlist) =>
      Boolean(
        currentUser &&
          isPersonalPlaylist(playlist) &&
          (playlist.ownerId === currentUser.id ||
            playlist.id.startsWith(`my-${currentUser.id}-`)),
      ),
    [currentUser],
  );
  const accent =
    nowPlaying?.kind === "announcement"
      ? "#0ea5e9"
      : nowPlaying?.kind === "campaign"
      ? "#f59e0b"
      : nowPlaying?.kind === "spotify"
      ? "#1db954"
      : (currentUser?.color ?? activePlaylist?.color ?? "#7c3aed");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    if (
      tab === "dashboard" ||
      tab === "music" ||
      tab === "campaigns" ||
      tab === "compliance" ||
      tab === "announcements" ||
      tab === "stream" ||
      tab === "marketplace" ||
      tab === "library" ||
      tab === "spots" ||
      tab === "spotify" ||
      tab === "network"
    ) {
      setActiveTab(tab);
    }
  }, []);

  const reloadDeviceConfig = useCallback(async () => {
    const creds = getStoredDevice();
    if (!creds) {
      setDeviceConfig(null);
      return;
    }
    const config = await fetchDeviceConfig();
    setDeviceConfig(config);
    if (config) {
      setCampaignTimezone(config.timezone);
      setCampaignAutoPlay(resolveAutoPlay(config.autoPlay));
    }
    setDeviceConfigTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!sessionChecked || !currentUser) return;
    void reloadDeviceConfig();
  }, [sessionChecked, currentUser, reloadDeviceConfig, deviceConfigTick]);

  useEffect(() => {
    if (!deviceConfig) return;
    void sendDeviceHeartbeat({ firmwareVersion: "web-player-1" });
    const id = window.setInterval(() => {
      void sendDeviceHeartbeat({ firmwareVersion: "web-player-1" });
      void flushPlayEventQueue();
    }, 120_000);
    return () => clearInterval(id);
  }, [deviceConfig?.deviceId]);

  useEffect(() => {
    const loadLibraryPlaylists = async (base: Playlist[]) => {
      const custom = await fetchCustomPlaylists();
      return mergePlaylists(base, custom);
    };

    Promise.all([
      fetch("/users.json").then((r) => {
        if (!r.ok) throw new Error("Nepodarilo sa načítať používateľov");
        return r.json();
      }),
      fetch("/playlists.json").then((r) => {
        if (!r.ok) throw new Error("Nepodarilo sa načítať playlisty");
        return r.json();
      }),
      fetchCampaignsBundle(),
    ])
      .then(async ([usersData, playlistsData, campaignsData]) => {
        let userList: User[] = usersData.users ?? [];
        const playlistList: Playlist[] = playlistsData.playlists ?? [];
        const mergedPlaylists = await loadLibraryPlaylists(playlistList);
        const campaignList: Campaign[] = campaignsData.campaigns ?? [];
        const autoPlay = resolveAutoPlay(campaignsData.autoPlay);
        setUsers(userList);
        setStaticPlaylists(playlistList);
        setAllPlaylists(mergedPlaylists);
        setAllCampaigns(campaignList);
        setCampaignTimezone(campaignsData.timezone ?? "Europe/Bratislava");
        setCampaignAutoPlay(autoPlay);

        const params = new URLSearchParams(window.location.search);
        const loginTicket = params.get("login_ticket");
        const tabFromUrl = params.get("tab");
        let sessionUser: User | null = null;
        let initialTab: AppTab | undefined;

        if (loginTicket) {
          try {
            const ticketResult = await exchangeLoginTicket(loginTicket);
            sessionUser = ticketResult.user;
            if (!userList.some((u) => u.id === sessionUser!.id)) {
              userList = [...userList, sessionUser];
              setUsers(userList);
            }
            if (tabFromUrl === "spotify") {
              initialTab = "spotify";
            }
            params.delete("login_ticket");
            params.delete("tab");
            const qs = params.toString();
            window.history.replaceState(
              {},
              "",
              qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
            );
          } catch (ticketErr) {
            setError(
              ticketErr instanceof Error
                ? ticketErr.message
                : "Prihlásenie cez Spotify zlyhalo",
            );
          }
        } else {
          const sessionUserId = await fetchSession();
          if (sessionUserId) {
            sessionUser = userList.find((u) => u.id === sessionUserId) ?? null;
            if (!sessionUser) {
              try {
                sessionUser = await fetchMe();
                if (!userList.some((u) => u.id === sessionUser!.id)) {
                  userList = [...userList, sessionUser];
                  setUsers(userList);
                }
              } catch {
                sessionUser = null;
              }
            }
          }
        }

        if (sessionUser) {
          const custom = await fetchCustomPlaylists();
          const withPersonal = mergePlaylists(playlistList, custom);
          setAllPlaylists(withPersonal);
          applyUser(
            sessionUser,
            withPersonal,
            campaignList,
            Boolean(loginTicket),
            initialTab,
          );
        }
        setSessionChecked(true);
        setLoading(false);
      })
      .catch((err: Error) => {
        setError(err.message);
        setSessionChecked(true);
        setLoading(false);
      });
  }, []);

  const applyUser = useCallback(
    (
      user: User,
      playlistSource: Playlist[],
      campaignSource: Campaign[],
      persist: boolean,
      initialTab?: AppTab,
    ) => {
      const allowedPlaylists = filterPlaylistsForUser(playlistSource, user);
      const allowedCampaigns = filterCampaignsForUser(campaignSource, user);
      const prefs = getUserPrefs(user.id);

      setCurrentUser(user);
      if (persist) setStoredUserId(user.id);

      void loadComplianceProfile(user.id).then((loadedProfile) => {
        setComplianceProfile(loadedProfile);
        if (initialTab) {
          setActiveTab(initialTab);
        } else if (needsComplianceAttention(user, loadedProfile)) {
          setActiveTab("compliance");
        } else if (user.role === "staff" || user.role === "admin") {
          setActiveTab("dashboard");
        } else if (allowedPlaylists.length > 0) {
          setActiveTab("music");
        } else if (allowedCampaigns.length > 0) {
          setActiveTab("campaigns");
        } else {
          setActiveTab("library");
        }
      });

      setVolume(prefs.volume);
      setMuted(prefs.muted);
      setShuffle(prefs.shuffle ?? false);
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

      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
    },
    [],
  );

  const refreshLibraryPlaylists = useCallback(async () => {
    const custom = await fetchCustomPlaylists();
    setAllPlaylists(mergePlaylists(staticPlaylists, custom));
  }, [staticPlaylists]);

  const handleEmailLogin = useCallback(
    async (email: string, password: string) => {
      const { userId } = await loginWithEmail(email, password);
      const user = users.find((u) => u.id === userId);
      if (!user) {
        throw new Error(
          "Účet existuje, ale chýba profil v users.json (userId musí sedieť).",
        );
      }
      const custom = await fetchCustomPlaylists();
      const merged = mergePlaylists(staticPlaylists, custom);
      setAllPlaylists(merged);
      applyUser(user, merged, allCampaigns, true);
    },
    [users, staticPlaylists, allCampaigns, applyUser],
  );

  const handleLogout = useCallback(() => {
    const audio = audioRef.current;
    if (audio) audio.pause();
    if (currentUser) {
      saveUserPrefs(currentUser.id, {
        volume,
        playlistId: activePlaylistId,
        muted,
        shuffle,
      });
    }
    logoutAuth();
    clearStoredUserId();
    setCurrentUser(null);
    setComplianceProfile(null);
    setComplianceNotice(null);
    setNowPlaying(null);
    setIsPlaying(false);
    prefsLoaded.current = false;
  }, [currentUser, volume, activePlaylistId, muted, shuffle]);

  useEffect(() => {
    nowPlayingRef.current = nowPlaying;
  }, [nowPlaying]);

  useEffect(() => {
    activePlaylistRef.current = activePlaylist;
  }, [activePlaylist]);

  const refreshCampaigns = useCallback(async () => {
    const bundle = await fetchCampaignsBundle();
    setAllCampaigns(bundle.campaigns ?? []);
    setCampaignTimezone(bundle.timezone ?? "Europe/Bratislava");
    if (bundle.autoPlay) setCampaignAutoPlay(resolveAutoPlay(bundle.autoPlay));
  }, []);

  useEffect(() => {
    const refresh = () => void refreshCampaigns();
    refresh();
    const id = window.setInterval(refresh, 60_000);
    return () => clearInterval(id);
  }, [refreshCampaigns]);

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
        shuffle,
      });
    }, 400);
    return () => clearTimeout(t);
  }, [currentUser, volume, activePlaylistId, muted, shuffle]);

  useEffect(() => {
    if (!currentUser) return;
    setAutoPlayEnabled(getAutoPlayEnabled(currentUser.id, campaignAutoPlay.enabled));
    setPlaysPerHour(
      getPlaysPerHour(currentUser.id, campaignAutoPlay.playsPerHour ?? 2),
    );
    setMaxPerBreak(getMaxPerBreak(currentUser.id, 3));
  }, [currentUser, campaignAutoPlay.enabled, campaignAutoPlay.playsPerHour]);

  useEffect(() => {
    const tick = window.setInterval(() => setScheduleNow(new Date()), 30_000);
    return () => clearInterval(tick);
  }, []);

  const ensureMusicBroadcastAllowed = useCallback((): boolean => {
    if (!currentUser) return false;
    if (!musicBroadcastAllowed) {
      setComplianceNotice(
        contentNotice ??
          broadcastBlockReason(currentUser, complianceProfile) ??
          "Hudba nie je povolená na tejto prevádzke.",
      );
      if (!contentPolicy?.musicAllowed) setActiveTab("network");
      else setActiveTab("compliance");
      return false;
    }
    setComplianceNotice(null);
    return true;
  }, [
    currentUser,
    complianceProfile,
    musicBroadcastAllowed,
    contentNotice,
    contentPolicy,
  ]);

  const ensureCampaignBroadcastAllowed = useCallback((): boolean => {
    if (!currentUser) return false;
    if (!campaignsAllowedByPolicy) {
      setComplianceNotice(
        contentNotice ?? "Kampane nie sú na tejto prevádzke povolené.",
      );
      setActiveTab("network");
      return false;
    }
    if (currentUser.role === "admin") {
      setComplianceNotice(null);
      return true;
    }
    if (canBroadcast(currentUser, complianceProfile)) {
      setComplianceNotice(null);
      return true;
    }
    const reason = broadcastBlockReason(currentUser, complianceProfile);
    setComplianceNotice(reason);
    setActiveTab("compliance");
    return false;
  }, [
    currentUser,
    complianceProfile,
    campaignsAllowedByPolicy,
    contentNotice,
  ]);

  const saveBackgroundForBreak = useCallback(async () => {
    const bridge = spotifyBridgeRef.current;
    const current = nowPlayingRef.current;
    if (bridge?.isPlaying() || current?.kind === "spotify") {
      await bridge?.pause();
      resumeAfterCampaign.current = { type: "spotify" };
      return;
    }
    const audio = audioRef.current;
    const playlist = activePlaylistRef.current;
    if (current?.kind === "music" && audio && playlist) {
      resumeAfterCampaign.current = {
        type: "music",
        item: current,
        playlist,
        currentTime: audio.currentTime,
      };
    }
  }, []);

  const playItem = useCallback(async (item: NowPlaying, seekTo?: number): Promise<boolean> => {
    const audio = audioRef.current;
    if (!audio) return false;

    setNowPlaying(item);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);

    const resolvedUrl = /^https?:\/\//i.test(item.url)
      ? item.url
      : new URL(item.url, window.location.origin).href;
    if (audio.src !== resolvedUrl) {
      audio.src = resolvedUrl;
      audio.load();
    }

    try {
      if (audio.readyState < 2) {
        await new Promise<void>((resolve, reject) => {
          const onReady = () => {
            cleanup();
            resolve();
          };
          const onFail = () => {
            cleanup();
            reject(new Error("Audio sa nepodarilo načítať"));
          };
          const cleanup = () => {
            audio.removeEventListener("canplay", onReady);
            audio.removeEventListener("error", onFail);
          };
          audio.addEventListener("canplay", onReady, { once: true });
          audio.addEventListener("error", onFail, { once: true });
        });
      }
      await audio.play();
      if (seekTo !== undefined && seekTo > 0) {
        audio.currentTime = seekTo;
        setCurrentTime(seekTo);
      }
      setIsPlaying(true);
      return true;
    } catch {
      setIsPlaying(false);
      return false;
    }
  }, []);

  const resumeBackgroundAfterBreak = useCallback(async () => {
    const saved = resumeAfterCampaign.current;
    resumeAfterCampaign.current = null;
    if (!saved) return;
    if (saved.type === "spotify") {
      await spotifyBridgeRef.current?.resume();
      const track = spotifyBridgeRef.current?.getNowPlaying();
      if (track) {
        setNowPlaying(track);
        setIsPlaying(true);
      }
      return;
    }
    setActivePlaylistId(saved.playlist.id);
    setActiveTab("music");
    await playItem(saved.item, saved.currentTime);
  }, [playItem]);

  const playTrack = useCallback(
    async (track: Track, playlist: Playlist) => {
      if (!isTrackAllowedByPolicy(track, contentPolicy)) {
        setComplianceNotice(
          "Demo skladby nie je možné prehrávať na prevádzke. Nahrajte vlastné MP3 s licenciou.",
        );
        return;
      }
      if (!isPersonalForUser(playlist) && !ensureMusicBroadcastAllowed()) return;
      await spotifyBridgeRef.current?.pause();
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
    [playItem, ensureMusicBroadcastAllowed, isPersonalForUser, contentPolicy],
  );

  const playCampaign = useCallback(
    async (
      campaign: Campaign,
      force = false,
      keepTab = false,
      source?: PlayEventSource,
    ) => {
      if (
        !force &&
        currentUser?.role === "client" &&
        !isCampaignPlayableNow(campaign, new Date(), campaignTimezone)
      ) {
        return;
      }
      if (currentUser?.role !== "admin" && !ensureCampaignBroadcastAllowed()) return;
      await saveBackgroundForBreak();
      if (!keepTab) setActiveTab("campaigns");
      campaignPlayStartedAt.current = new Date().toISOString();
      campaignPlaySource.current = source ?? (force ? "force" : "manual");
      await playItem({
        id: campaign.id,
        title: campaign.title,
        subtitle: campaign.client,
        sourceName: "Kampaň",
        url: campaign.url,
        kind: "campaign",
      });
    },
    [
      playItem,
      currentUser,
      campaignTimezone,
      ensureCampaignBroadcastAllowed,
      saveBackgroundForBreak,
    ],
  );

  const playAnnouncement = useCallback(
    async (announcement: Announcement): Promise<boolean> => {
      await saveBackgroundForBreak();
      const ok = await playItem({
        id: announcement.id,
        title: announcement.title,
        subtitle: "Diaľková hláška",
        sourceName: announcement.priority === "urgent" ? "Urgentná hláška" : "Hláška",
        url: announcement.url,
        kind: "announcement",
      });
      if (!ok) {
        setComplianceNotice("Hlášku sa nepodarilo prehrať — skontrolujte hlasitosť alebo obnovte stránku.");
      }
      return ok;
    },
    [playItem, saveBackgroundForBreak],
  );

  useEffect(() => {
    if (!currentUser) return;

    const poll = async () => {
      const current = nowPlayingRef.current;
      if (current?.kind === "announcement" || current?.kind === "campaign") {
        return;
      }

      const due = await fetchDueAnnouncement();
      if (!due) return;
      if (due.id === lastAnnouncementId.current) return;

      // Guard nastavíme PRED prehraním, aby dva prekrývajúce sa polly nespustili
      // tú istú hlášku dvakrát; pri zlyhaní ho vrátime, aby sa dala skúsiť znova.
      lastAnnouncementId.current = due.id;
      const ok = await playAnnouncement(due);
      if (!ok) {
        lastAnnouncementId.current = null;
      }
    };

    void poll();
    const id = window.setInterval(() => void poll(), 4_000);
    return () => clearInterval(id);
  }, [currentUser, playAnnouncement]);

  useEffect(() => {
    if (!autoPlayEnabled || !currentUser) return;

    const check = () => {
      const playable = filterPlayableCampaigns(
        campaigns,
        new Date(),
        campaignTimezone,
      );
      if (playable.length === 0) return;

      const spotifyActive =
        nowPlaying?.kind === "spotify" || spotifyBridgeRef.current?.isPlaying();
      if (campaignAutoPlay.onlyDuringMusic && nowPlaying?.kind !== "music" && !spotifyActive) {
        return;
      }
      if (nowPlaying?.kind === "campaign" || nowPlaying?.kind === "announcement") return;

      const nowMs = Date.now();
      // Kampane, ktorým uplynul ich vlastný interval (per-kampaň playsPerHour,
      // inak globálne). Tým sa dá nastaviť rôzny počet prehraní/hod pre každú.
      const due = playable.filter((c) => {
        const pph = c.schedule?.playsPerHour ?? playsPerHour;
        const intervalMs = intervalMinutesFromPlaysPerHour(pph) * 60 * 1000;
        const last = lastAutoPlayByCampaign.current[c.id] ?? 0;
        return nowMs - last >= intervalMs;
      });
      if (due.length === 0) return;

      // Zostav reklamný blok (break) — max N reklám za sebou (round-robin poradie).
      const ordered: typeof due = [];
      for (let i = 0; i < due.length; i++) {
        ordered.push(due[(autoCampaignIndex.current + i) % due.length]);
      }
      autoCampaignIndex.current += 1;
      const block = ordered.slice(0, Math.max(1, maxPerBreak));
      block.forEach((c) => {
        lastAutoPlayByCampaign.current[c.id] = nowMs;
      });
      lastAutoPlayAt.current = nowMs;

      breakQueue.current = block.slice(1); // zvyšok sa pustí po skončení prvej
      void playCampaign(block[0], true, true, "autoplay");
    };

    const id = window.setInterval(check, 60_000);
    return () => clearInterval(id);
  }, [
    autoPlayEnabled,
    currentUser,
    campaigns,
    campaignTimezone,
    campaignAutoPlay,
    nowPlaying,
    activePlaylist,
    playCampaign,
    playsPerHour,
    maxPerBreak,
  ]);

  // Priebežne ukladaj stav prehrávania hudby (playlist, skladba, pozícia),
  // aby sa po obnovení stránky dalo plynule pokračovať.
  useEffect(() => {
    if (!currentUser) return;
    const save = () => {
      const np = nowPlayingRef.current;
      const pl = activePlaylistRef.current;
      const audio = audioRef.current;
      if (np?.kind === "music" && pl && audio) {
        setResumePlayback(currentUser.id, {
          playlistId: pl.id,
          trackId: np.id,
          currentTime: audio.currentTime || 0,
        });
      }
    };
    const id = window.setInterval(save, 3000);
    window.addEventListener("beforeunload", save);
    return () => {
      save();
      clearInterval(id);
      window.removeEventListener("beforeunload", save);
    };
  }, [currentUser]);

  // Nájde playlist s rozvrhom, ktorý je práve teraz aktívny (prvý taký).
  const findActiveScheduledPlaylist = useCallback((): Playlist | null => {
    if (!currentUser) return null;
    const parts = getScheduleParts(new Date(), campaignTimezone);
    const allowed = filterPlaylistsForUser(allPlaylists, currentUser);
    return (
      allowed.find(
        (p) => p.schedule && p.tracks.length > 0 && isWithinSchedule(p.schedule!, parts),
      ) ?? null
    );
  }, [allPlaylists, campaignTimezone, currentUser]);

  // Po načítaní (refresh): ak je teraz aktívny naplánovaný playlist, pusti ho;
  // inak obnov naposledy hranú skladbu z uloženej pozície. Autoplay po refreshi
  // funguje cez „muted" trik (prehliadače povolia tiché prehratie → odtlmíme).
  const resumeAttempted = useRef(false);
  const lastScheduledPlaylistId = useRef<string | null>(null);
  useEffect(() => {
    if (resumeAttempted.current || !currentUser || allPlaylists.length === 0) return;
    resumeAttempted.current = true;

    const scheduled = findActiveScheduledPlaylist();
    let pl: Playlist | null = null;
    let track: Track | null = null;
    let seekTo = 0;

    if (scheduled) {
      pl = scheduled;
      track = scheduled.tracks[0] ?? null;
      lastScheduledPlaylistId.current = scheduled.id;
    } else {
      const resume = getResumePlayback(currentUser.id);
      if (resume) {
        const allowed = filterPlaylistsForUser(allPlaylists, currentUser);
        pl = allowed.find((p) => p.id === resume.playlistId) ?? null;
        track = pl?.tracks.find((t) => t.id === resume.trackId) ?? null;
        seekTo = resume.currentTime;
      }
    }
    if (!pl || !track) return;

    const playlist = pl;
    const startTrack = track;
    setActivePlaylistId(playlist.id);
    void (async () => {
      const audio = audioRef.current;
      if (audio) audio.muted = true;
      const ok = await playItem(
        {
          id: startTrack.id,
          title: startTrack.title,
          subtitle: startTrack.artist,
          sourceName: playlist.name,
          url: startTrack.url,
          kind: "music",
        },
        seekTo,
      );
      if (audio) audio.muted = false;
      if (!ok && audio) {
        // Aj tichý autoplay zablokovaný — naceduj na pozíciu a spusti pri
        // PRVOM dotyku/kliknutí kdekoľvek (nemusíš hľadať tlačidlo Play).
        try {
          audio.currentTime = seekTo;
          setCurrentTime(seekTo);
        } catch {
          /* ignore */
        }
        const resumeOnGesture = () => {
          document.removeEventListener("pointerdown", resumeOnGesture);
          document.removeEventListener("keydown", resumeOnGesture);
          void audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => {});
        };
        document.addEventListener("pointerdown", resumeOnGesture, { once: true });
        document.addEventListener("keydown", resumeOnGesture, { once: true });
      }
    })();
  }, [currentUser, allPlaylists, playItem, findActiveScheduledPlaylist]);

  // Automatické prepnutie na naplánovaný playlist pri začiatku jeho okna.
  useEffect(() => {
    if (!currentUser) return;
    const check = () => {
      const target = findActiveScheduledPlaylist();
      if (!target) {
        lastScheduledPlaylistId.current = null;
        return;
      }
      // Prepni iba pri zmene okna (nový aktívny naplánovaný playlist), nech to
      // nepretláča ručný výber počas toho istého okna.
      if (target.id === lastScheduledPlaylistId.current) return;
      lastScheduledPlaylistId.current = target.id;
      // Počas reklamy/hlášky počkaj — prepne sa pri ďalšej kontrole.
      const cur = nowPlayingRef.current;
      if (cur?.kind === "campaign" || cur?.kind === "announcement") return;
      const first = target.tracks[0];
      if (first) {
        setActivePlaylistId(target.id);
        playTrack(first, target);
      }
    };
    const id = window.setInterval(check, 30_000);
    return () => clearInterval(id);
  }, [currentUser, findActiveScheduledPlaylist, playTrack]);

  const togglePlay = useCallback(async () => {
    if (nowPlaying?.kind === "spotify" || spotifyBridgeRef.current?.isPlaying()) {
      await spotifyBridgeRef.current?.togglePlay();
      return;
    }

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

  const playNextInternal = useCallback(() => {
    if (!nowPlaying) return;

    if (nowPlaying.kind === "campaign") {
      const idx = playableCampaigns.findIndex((c) => c.id === nowPlaying.id);
      const next = playableCampaigns[idx + 1];
      if (next) {
        void playCampaign(next, true);
        return;
      }
      const first = playableCampaigns[0];
      if (first && idx === -1) void playCampaign(first, true);
      return;
    }

    if (!activePlaylist) return;
    const idx = activePlaylist.tracks.findIndex((t) => t.id === nowPlaying.id);
    if (shuffle && activePlaylist.tracks.length > 1) {
      const others = activePlaylist.tracks.filter((t) => t.id !== nowPlaying.id);
      const nextRandom = others[Math.floor(Math.random() * others.length)];
      if (nextRandom) {
        playTrack(nextRandom, activePlaylist);
        return;
      }
    }
    // Po poslednej skladbe pokračuj od začiatku (zacyklený playlist).
    const next = activePlaylist.tracks[idx + 1] ?? activePlaylist.tracks[0];
    if (next) playTrack(next, activePlaylist);
  }, [nowPlaying, playableCampaigns, activePlaylist, playCampaign, playTrack, shuffle]);

  const handleEnded = useCallback(() => {
    const audio = audioRef.current;
    if (nowPlaying?.kind === "music" && currentUser) {
      void logTrackPlayback(currentUser.id, {
        trackId: nowPlaying.id,
        title: nowPlaying.title,
        artist: nowPlaying.subtitle,
        playlistId: activePlaylist?.id,
        playlistName: activePlaylist?.name ?? nowPlaying.sourceName,
        durationSeconds:
          audio && Number.isFinite(audio.duration) ? audio.duration : undefined,
      });
    }

    if (nowPlaying?.kind === "announcement" && currentUser) {
      // Guard NEcháme nastavený na práve prehrané id — inak by ho poll spustil
      // znova, kým sa serverové „prehrané" prejaví (hláška sa má ozvať raz).
      lastAnnouncementId.current = nowPlaying.id;
      void markAnnouncementPlayed(nowPlaying.id, currentUser.id);
    }

    if (nowPlaying?.kind === "campaign") {
      const creds = getStoredDevice();
      const cfg = deviceConfig;
      if (creds && cfg) {
        const audio = audioRef.current;
        const durationMs =
          audio && Number.isFinite(audio.duration)
            ? Math.round(audio.duration * 1000)
            : undefined;
        logCampaignPlayEvent({
          deviceId: creds.deviceId,
          venueId: cfg.venue.id,
          campaignId: nowPlaying.id,
          campaignTitle: nowPlaying.title,
          client: nowPlaying.subtitle,
          durationMs,
          completed: true,
          source: campaignPlaySource.current,
          startedAt: campaignPlayStartedAt.current ?? new Date().toISOString(),
        });
        campaignPlayStartedAt.current = null;
      }
      // Reklamný break: ak v bloku ostávajú ďalšie reklamy, pusti ďalšiu;
      // až po vyprázdnení bloku sa vráti hudba.
      if (campaignPlaySource.current === "autoplay" && breakQueue.current.length > 0) {
        const next = breakQueue.current.shift()!;
        void playCampaign(next, true, true, "autoplay");
        return;
      }
      void resumeBackgroundAfterBreak();
      return;
    }

    if (nowPlaying?.kind === "announcement") {
      void resumeBackgroundAfterBreak();
      return;
    }

    const saved = resumeAfterCampaign.current;
    if (saved) {
      resumeAfterCampaign.current = null;
      void resumeBackgroundAfterBreak();
      return;
    }
    playNextInternal();
  }, [
    playNextInternal,
    nowPlaying,
    currentUser,
    activePlaylist,
    resumeBackgroundAfterBreak,
    deviceConfig,
  ]);

  const playPrev = useCallback(() => {
    const audio = audioRef.current;
    if (!nowPlaying) return;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }

    if (nowPlaying.kind === "campaign") {
      const idx = playableCampaigns.findIndex((c) => c.id === nowPlaying.id);
      const prev = playableCampaigns[idx - 1];
      if (prev) void playCampaign(prev, true);
      return;
    }

    if (!activePlaylist) return;
    const idx = activePlaylist.tracks.findIndex((t) => t.id === nowPlaying.id);
    const prev = activePlaylist.tracks[idx - 1];
    if (prev) playTrack(prev, activePlaylist);
  }, [nowPlaying, playableCampaigns, activePlaylist, playCampaign, playTrack]);

  const handleSeek = useCallback((ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  }, [duration]);

  const handleVolumeChange = useCallback((value: number) => {
    setVolume(value);
    void spotifyBridgeRef.current?.setVolume(value);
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

  const handlePlayPlaylist = useCallback(
    async (playlistId: string) => {
      if (!currentUser) return;
      const custom = await fetchCustomPlaylists();
      const merged = mergePlaylists(staticPlaylists, custom);
      setAllPlaylists(merged);
      const allowed = filterPlaylistsForUser(merged, currentUser);
      const playlist = allowed.find((p) => p.id === playlistId);
      const first = playlist?.tracks[0];
      if (playlist && first) {
        await playTrack(first, playlist);
      }
    },
    [currentUser, staticPlaylists, playTrack],
  );

  const handleAudioError = useCallback(() => {
    const current = nowPlayingRef.current;
    if (current?.kind === "announcement" || current?.kind === "campaign") {
      lastAnnouncementId.current = null;
      void resumeBackgroundAfterBreak();
    }
  }, [resumeBackgroundAfterBreak]);

  const handleToggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      if (currentUser) saveUserPrefs(currentUser.id, { shuffle: next });
      return next;
    });
  }, [currentUser]);

  const handleSpotifyBridge = useCallback((bridge: SpotifyBridge | null) => {
    spotifyBridgeRef.current = bridge;
  }, []);

  const handleSpotifyPlayback = useCallback(
    (state: {
      playing: boolean;
      track: NowPlaying | null;
      position: number;
      duration: number;
    }) => {
      const current = nowPlayingRef.current;
      if (current?.kind === "announcement" || current?.kind === "campaign") return;
      if (state.track) {
        setNowPlaying(state.track);
        setIsPlaying(state.playing);
        setCurrentTime(state.position / 1000);
        setDuration(state.duration / 1000);
      } else if (!state.playing) {
        setIsPlaying(false);
      }
    },
    [],
  );

  const handlePlayActiveCampaigns = useCallback(() => {
    const first = playableCampaigns[0];
    if (first) void playCampaign(first, true);
  }, [playableCampaigns, playCampaign]);

  const handleToggleAutoPlay = useCallback(
    (enabled: boolean) => {
      setAutoPlayEnabled(enabled);
      if (currentUser) persistAutoPlayEnabled(currentUser.id, enabled);
      if (enabled) lastAutoPlayAt.current = Date.now();
    },
    [currentUser],
  );

  const handlePlaysPerHourChange = useCallback(
    (value: number) => {
      setPlaysPerHour(value);
      if (currentUser) persistPlaysPerHour(currentUser.id, value);
      lastAutoPlayAt.current = Date.now();
    },
    [currentUser],
  );

  const handleMaxPerBreakChange = useCallback(
    (value: number) => {
      setMaxPerBreak(value);
      if (currentUser) persistMaxPerBreak(currentUser.id, value);
    },
    [currentUser],
  );

  const handleComplianceProfileChange = useCallback(
    (profile: ComplianceProfile) => {
      setComplianceProfile(profile);
      void persistComplianceProfile(profile).then(({ profile: saved }) => {
        setComplianceProfile(saved);
        if (currentUser && canBroadcast(currentUser, saved)) {
          setComplianceNotice(null);
        }
      });
    },
    [currentUser],
  );

  const statusLabel = (() => {
    if (!isPlaying) return "Pripravené";
    if (nowPlaying?.kind === "announcement") return "Hláška";
    if (nowPlaying?.kind === "campaign") return "Kampaň";
    if (nowPlaying?.kind === "spotify") return "Spotify";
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

  if (!currentUser && sessionChecked) {
    return <EmailLogin onLogin={handleEmailLogin} />;
  }

  if (!currentUser) {
    return (
      <div className="shell shell--loading">
        <div className="loader">
          <IconRadio size={40} className="loader__icon" />
          <p>Overujem prihlásenie…</p>
        </div>
      </div>
    );
  }

  const hasMusic = playlists.length > 0 && !!activePlaylist;
  const hasCampaignsAccess = canCampaigns && campaigns.length > 0;

  const canAnnouncements = currentUser ? canManageAnnouncements(currentUser) : false;
  const canStream = canAnnouncements;
  const canNetwork = currentUser
    ? currentUser.role === "staff" || currentUser.role === "admin"
    : false;
  const isAdminUser = currentUser?.role === "admin";
  const storedDevice = getStoredDevice();
  const showTabNav =
    hasMusic || hasCampaignsAccess || canAnnouncements || canStream || !!currentUser;

  return (
    <div
      className={`shell ${showTabNav ? "shell--tabs" : ""}`}
      style={{ ["--accent" as string]: accent }}
    >
      <div className="ambient" style={{ ["--ambient" as string]: accent }} aria-hidden />

      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onEnded={handleEnded}
        onError={handleAudioError}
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
            <p className="topbar__subtitle">
              {storedDevice?.venueName ?? deviceConfig?.venue.name
                ? `Prevádzka: ${storedDevice?.venueName ?? deviceConfig?.venue.name}`
                : musicBroadcastAllowed
                  ? "Hudba a kampane"
                  : contentNotice
                    ? "Obmedzené vysielanie"
                    : "Dokončite licencie pre vysielanie"}
            </p>
          </div>
        </div>
        <div className="topbar__actions">
          <UserBadge user={currentUser} onSwitch={handleLogout} />
          <div
            className={`status-pill ${isPlaying ? "status-pill--live" : ""} ${nowPlaying?.kind === "campaign" ? "status-pill--campaign" : ""} ${nowPlaying?.kind === "announcement" ? "status-pill--announcement" : ""}`}
          >
            <span className="status-pill__dot" />
            {statusLabel}
          </div>
        </div>
      </header>

      {showTabNav && (
        <TabNav
          active={activeTab}
          onChange={setActiveTab}
          campaignCount={campaigns.length}
          complianceAttention={complianceAttention}
          showDashboard={canStream}
          showAnnouncements={canAnnouncements}
          showStream={canStream}
          showMarketplace
          showLibrary={!!currentUser}
          showSpots={canStream}
          showSpotify={!!currentUser && !contentPolicy?.blockSpotify}
          showNetwork={canNetwork}
        />
      )}

      {contentNotice && deviceConfig && activeTab !== "network" && (
        <div className="compliance-banner compliance-banner--content" role="alert">
          <p>{contentNotice}</p>
          <button type="button" className="ghost-btn" onClick={() => setActiveTab("network")}>
            Sieť / prevádzka
          </button>
        </div>
      )}

      {complianceNotice && activeTab !== "compliance" && (
        <div className="compliance-banner" role="alert">
          <p>{complianceNotice}</p>
          <button type="button" className="ghost-btn" onClick={() => setActiveTab("compliance")}>
            Otvoriť licencie
          </button>
        </div>
      )}

      <main
        className={`content ${activeTab === "dashboard" || activeTab === "compliance" || activeTab === "announcements" || activeTab === "stream" || activeTab === "marketplace" || activeTab === "library" || activeTab === "spots" || activeTab === "spotify" || activeTab === "network" ? "content--compliance" : ""}`}
      >
        {activeTab !== "dashboard" &&
          activeTab !== "compliance" &&
          activeTab !== "announcements" &&
          activeTab !== "stream" &&
          activeTab !== "marketplace" &&
          activeTab !== "library" &&
          activeTab !== "spots" &&
          activeTab !== "spotify" &&
          activeTab !== "network" && (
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
        )}

        <div
          className={`content__body ${activeTab === "music" ? "content__body--music" : ""}`}
        >
          {activeTab === "network" && currentUser && canNetwork && (
            <>
              <NetworkAdminPanel
                user={currentUser}
                users={users}
                campaigns={allCampaigns}
                isAdmin={Boolean(isAdminUser)}
              />
              <DeviceSetupPanel
                onPaired={() => {
                  setDeviceConfigTick((t) => t + 1);
                  void reloadDeviceConfig();
                }}
              />
            </>
          )}

          {activeTab === "dashboard" && currentUser && canStream && (
            <DashboardPanel user={currentUser} onNavigate={setActiveTab} />
          )}

          {activeTab === "compliance" && complianceProfile && currentUser && (
            <ComplianceHub
              user={currentUser}
              allUsers={users}
              profile={complianceProfile}
              onProfileChange={handleComplianceProfileChange}
            />
          )}

          {activeTab === "marketplace" && currentUser && (
            <MarketplacePanel user={currentUser} />
          )}

          {activeTab === "library" && currentUser && (
            <MusicLibraryPanel
              user={currentUser}
              onLibraryChange={() => void refreshLibraryPlaylists()}
              onPlayPlaylist={(id) => {
                setActivePlaylistId(id);
                void handlePlayPlaylist(id);
              }}
            />
          )}

          {activeTab === "spots" && currentUser && canStream && (
            <CampaignAdminPanel
              user={currentUser}
              onCampaignsChange={() => void refreshCampaigns()}
            />
          )}

          {activeTab === "stream" && currentUser && (
            <StreamStudio user={currentUser} playlists={allPlaylists} />
          )}

          {activeTab === "announcements" && currentUser && (
            <AnnouncementPanel
              user={currentUser}
              onPlayNow={(announcement) => {
                // Označíme ako spracované, aby poll tú istú hlášku nespustil druhýkrát.
                lastAnnouncementId.current = announcement.id;
                void playAnnouncement(announcement);
              }}
            />
          )}

          {currentUser && (
            <div className={activeTab === "spotify" ? "" : "spotify-panel--hidden"}>
              <SpotifyPanel
                user={currentUser}
                volume={volume}
                muted={muted}
                onRegisterBridge={handleSpotifyBridge}
                onPlaybackChange={handleSpotifyPlayback}
              />
            </div>
          )}

          {activeTab === "music" && currentUser && (
            <>
              <MusicLibraryPanel
                embedded
                user={currentUser}
                onLibraryChange={() => void refreshLibraryPlaylists()}
                onPlayPlaylist={(id) => {
                  setActivePlaylistId(id);
                  void handlePlayPlaylist(id);
                }}
              />
              {hasMusic && activePlaylist ? (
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
              ) : (
                <p className="compliance-panel__hint my-music-empty-hint">
                  Po nahratí skladieb vytvorte playlist a začnite prehrávať.
                </p>
              )}
            </>
          )}

          {activeTab === "campaigns" && canCampaigns && (
            <CampaignList
              campaigns={campaigns}
              playableCampaigns={playableCampaigns}
              timezone={campaignTimezone}
              now={scheduleNow}
              autoPlay={campaignAutoPlay}
              autoPlayEnabled={autoPlayEnabled}
              playsPerHour={playsPerHour}
              maxPerBreak={maxPerBreak}
              onToggleAutoPlay={handleToggleAutoPlay}
              onPlaysPerHourChange={handlePlaysPerHourChange}
              onMaxPerBreakChange={handleMaxPerBreakChange}
              currentId={
                nowPlaying?.kind === "campaign" ? nowPlaying.id : null
              }
              isPlaying={isPlaying && nowPlaying?.kind === "campaign"}
              canForcePlay={canForcePlay}
              onSelect={(c, force) => void playCampaign(c, force)}
              onPlayActive={handlePlayActiveCampaigns}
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
        shuffle={shuffle}
        onTogglePlay={togglePlay}
        onPrev={playPrev}
        onNext={playNextInternal}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onToggleShuffle={handleToggleShuffle}
      />
    </div>
  );
}
