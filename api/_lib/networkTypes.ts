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
  /** userId v users.json — zodpovedný za licencie prevádzky */
  licenseUserId?: string;
  createdAt: string;
  updatedAt: string;
};

export type DeviceStatus = "online" | "offline" | "error";

export type Device = {
  id: string;
  venueId: string;
  label: string;
  /** Hash uložený na serveri; klient drží raw token */
  tokenHash: string;
  firmwareVersion?: string;
  status: DeviceStatus;
  lastSeenAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

export type CampaignAssignment = {
  id: string;
  campaignIds: string[];
  /** Prázdne + allVenues = globálne */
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

export type NetworkRegistry = {
  venues: Venue[];
  devices: Device[];
  assignments: CampaignAssignment[];
};

export type ContentPolicy = {
  blockDemoMusic: boolean;
  blockSpotify: boolean;
  musicAllowed: boolean;
  campaignsAllowed: boolean;
  message?: string;
};

export type DeviceConfigResponse = {
  deviceId: string;
  venue: Venue;
  campaignIds: string[] | null;
  playlistIds: string[] | null;
  timezone: string;
  autoPlay: {
    enabled: boolean;
    playsPerHour?: number;
    // Klient si intervalMinutes dopočíta cez resolveAutoPlay(); server posiela len playsPerHour.
    intervalMinutes?: number;
    onlyDuringMusic?: boolean;
  };
  contentPolicy: ContentPolicy;
};

export type VenueImportRow = {
  externalId?: string;
  name: string;
  address?: string;
  city?: string;
  lat?: string | number;
  lng?: string | number;
  region?: string;
  clientId?: string;
  tags?: string;
};
