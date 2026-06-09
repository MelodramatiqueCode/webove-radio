export type Track = {
  id: string;
  title: string;
  artist: string;
  duration: string;
  url: string;
};

export type Playlist = {
  id: string;
  name: string;
  description: string;
  color: string;
  tracks: Track[];
  /** Osobný playlist nahraný používateľom */
  ownerId?: string;
  /** Voliteľný rozvrh — playlist sa automaticky pustí v nastavenom čase (ako kampane) */
  schedule?: CampaignSchedule;
};

export type PlaylistsData = {
  playlists: Playlist[];
};

export type UserRole = "client" | "staff" | "admin";

export type CampaignTimeWindow = {
  /** HH:mm, napr. "07:00" */
  startTime: string;
  /** HH:mm, napr. "09:00" (môže byť cez polnoc, napr. 22:00–06:00) */
  endTime: string;
};

/** Pravidlo pre konkrétne dni s vlastnými časovými oknami (rôzny čas pre rôzne dni). */
export type CampaignDayRule = {
  days: number[];
  windows: CampaignTimeWindow[];
};

export type CampaignSchedule = {
  /** 1 = pondelok … 7 = nedeľa; vynechané = každý deň */
  days?: number[];
  /** Rôzny čas pre rôzne dni — ak je vyplnené, má prednosť pred days+windows. */
  rules?: CampaignDayRule[];
  /** Platnosť kampane — kalendárny dátum vrátane, napr. "2026-06-08" */
  startDate?: string;
  /** Platnosť kampane — kalendárny dátum vrátane */
  endDate?: string;
  /** Denné časové okná, napr. 07:00–09:00 a 15:00–17:00. Ak chýba, použijú sa startTime/endTime. */
  windows?: CampaignTimeWindow[];
  /** Počet prehraní za hodinu pre túto kampaň; ak chýba, použije sa globálne nastavenie. */
  playsPerHour?: number;
  /** Spätná kompatibilita — jedno okno. HH:mm */
  startTime?: string;
  endTime?: string;
};

export type CampaignAutoPlaySettings = {
  enabled: boolean;
  /** Koľkokrát za hodinu pustiť kampaň (priorita pred intervalMinutes) */
  playsPerHour?: number;
  /** Interval medzi spotmi (minúty) — ak nie je playsPerHour */
  intervalMinutes: number;
  /** Spúšťať len keď hrá hudba */
  onlyDuringMusic?: boolean;
};

export type Campaign = {
  id: string;
  title: string;
  client: string;
  description?: string;
  duration: string;
  url: string;
  active?: boolean;
  schedule?: CampaignSchedule;
  source?: "static" | "custom" | "marketplace";
};

export type CampaignsData = {
  timezone?: string;
  autoPlay?: CampaignAutoPlaySettings;
  campaigns: Campaign[];
};

export type User = {
  id: string;
  name: string;
  role: UserRole;
  avatar: string;
  color: string;
  defaultPlaylistId: string;
  /** null = všetky playlisty */
  playlistIds: string[] | null;
  /** null = všetky kampane; prázdne pole = žiadne */
  campaignIds?: string[] | null;
};

export type AppTab =
  | "dashboard"
  | "music"
  | "campaigns"
  | "compliance"
  | "announcements"
  | "stream"
  | "marketplace"
  | "library"
  | "spots"
  | "spotify"
  | "network";

export type ContentPolicy = {
  blockDemoMusic: boolean;
  blockSpotify: boolean;
  musicAllowed: boolean;
  campaignsAllowed: boolean;
  message?: string;
};

export type Venue = {
  id: string;
  externalId?: string;
  name: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  region?: string;
  clientId?: string;
  tags?: string[];
  /** userId — zodpovedný za licencie prevádzky (záložka Licencie) */
  licenseUserId?: string;
  createdAt: string;
  updatedAt: string;
};

export type DeviceStatus = "online" | "offline" | "error";

export type NetworkDevice = {
  id: string;
  venueId: string;
  label: string;
  status: DeviceStatus;
  firmwareVersion?: string;
  lastSeenAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  venue?: Venue;
};

export type CampaignAssignment = {
  id: string;
  campaignIds: string[];
  venueIds?: string[];
  regions?: string[];
  tags?: string[];
  allVenues?: boolean;
  active?: boolean;
  priority?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type PlayEventSource = "autoplay" | "manual" | "force" | "stream";

export type PlayEvent = {
  id: string;
  deviceId: string;
  venueId: string;
  campaignId: string;
  campaignTitle: string;
  client: string;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  completed: boolean;
  source: PlayEventSource;
};

export type DeviceConfigResponse = {
  deviceId: string;
  venue: Venue;
  campaignIds: string[] | null;
  playlistIds: string[] | null;
  timezone: string;
  autoPlay: CampaignAutoPlaySettings;
  contentPolicy: ContentPolicy;
};

export type NetworkOverview = {
  venues: Venue[];
  devices: NetworkDevice[];
  assignments: CampaignAssignment[];
  stats: {
    venueCount: number;
    deviceCount: number;
    onlineCount: number;
    offlineCount: number;
    playsLast24h: number;
  };
};

export type PremiseType =
  | "prevadzka"
  | "hotel_resto"
  | "podujatie"
  | "webove_radio";

export type ExistingLicenseKind =
  | "none"
  | "unknown"
  | "joint"
  | "soza_only"
  | "slovgram_only"
  | "both_separate";

export type ComplianceContractKind =
  | "platform_service"
  | "joint_license"
  | "soza_online"
  | "soza_venue"
  | "soza_event"
  | "slovgram_venue"
  | "slovgram_event"
  | "advertiser";

export type ContractStatus =
  | "not_started"
  | "draft"
  | "signed"
  | "verified";

export type BroadcastStatus =
  | "incomplete"
  | "ready_pending"
  | "approved"
  | "blocked";

export type PremiseInfo = {
  name: string;
  type: PremiseType;
  city: string;
  /** Reprodukovaná hudba (nie len živé vystúpenia) */
  usesReproducedMusic: boolean;
  /** Vlastný online stream / webové rádio */
  usesOnlineStream: boolean;
  /** Približná výmera prevádzky v m² (voliteľné) */
  areaM2?: number;
  notes?: string;
};

export type LicenseRecommendation = {
  id: ComplianceContractKind;
  title: string;
  provider: "SOZA" | "SLOVGRAM" | "Platforma" | "Spoločná správa";
  required: boolean;
  summary: string;
  externalUrl?: string;
};

export type ComplianceContract = {
  kind: ComplianceContractKind;
  status: ContractStatus;
  referenceNumber?: string;
  signedAt?: string;
  fileName?: string;
  hasPdf?: boolean;
  notes?: string;
  verifiedAt?: string;
  verifiedBy?: string;
};

export type PlaybackLogEntry = {
  id: string;
  userId: string;
  trackId: string;
  title: string;
  artist: string;
  playlistId?: string;
  playlistName?: string;
  playedAt: string;
  durationSeconds?: number;
};

export type ComplianceProfile = {
  userId: string;
  premise: PremiseInfo;
  existingLicense: ExistingLicenseKind;
  wizardCompletedAt?: string;
  submittedAt?: string;
  broadcastStatus: BroadcastStatus;
  contracts: ComplianceContract[];
  recommendations: LicenseRecommendation[];
  updatedAt: string;
};

export type PlaybackKind = "music" | "campaign" | "announcement" | "spotify";

export type NowPlaying = {
  id: string;
  title: string;
  subtitle: string;
  sourceName: string;
  url: string;
  kind: PlaybackKind;
};

export type UsersData = {
  users: User[];
};

export type UserPrefs = {
  volume: number;
  playlistId: string | null;
  muted: boolean;
  shuffle?: boolean;
};

export type Announcement = {
  id: string;
  title: string;
  url: string;
  duration?: string;
  status: "pending" | "played" | "cancelled";
  priority: "normal" | "urgent";
  playAt: string;
  createdAt: string;
  createdBy: string;
  playedAt?: string;
  playedBy?: string;
};

export type StreamPlaybackKind = "music" | "campaign" | "announcement";

export type StreamTrack = {
  id: string;
  title: string;
  artist: string;
  url: string;
  durationSec?: number;
  kind?: StreamPlaybackKind;
  sourceId?: string;
};

export type StreamStatus = "off" | "live" | "paused";

export type StreamState = {
  status: StreamStatus;
  playlistId: string;
  playlistName: string;
  queue: StreamTrack[];
  queueIndex: number;
  currentTrack: StreamTrack | null;
  trackStartedAt: string | null;
  breakQueue?: StreamTrack[];
  campaignAutoEnabled?: boolean;
  campaignAutoPlaysPerHour?: number;
  campaignAutoPerCampaign?: boolean;
  updatedAt: string;
  updatedBy: string;
};

export type AdSlot = {
  id: string;
  title: string;
  description: string;
  priceEur: number;
  durationSec: number;
  playsPerDay: number;
  days: number[];
  startTime: string;
  endTime: string;
  active: boolean;
};

export type BookingStatus =
  | "pending_payment"
  | "paid"
  | "approved"
  | "active"
  | "rejected"
  | "cancelled";

export type PaymentMethod = "manual" | "stripe";

export type AdBooking = {
  id: string;
  slotId: string;
  slotTitle: string;
  advertiserName: string;
  advertiserEmail: string;
  clientName: string;
  title: string;
  status: BookingStatus;
  priceEur: number;
  spotUrl?: string;
  spotFileName?: string;
  campaignId?: string;
  createdAt: string;
  createdBy: string;
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  stripeCheckoutSessionId?: string;
  stripePaymentIntentId?: string;
  approvedAt?: string;
  approvedBy?: string;
  notes?: string;
  days: number[];
  startTime: string;
  endTime: string;
  playsPerDay: number;
};
