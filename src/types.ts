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
};

export type PlaylistsData = {
  playlists: Playlist[];
};

export type UserRole = "client" | "staff" | "admin";

export type Campaign = {
  id: string;
  title: string;
  client: string;
  description?: string;
  duration: string;
  url: string;
  active?: boolean;
};

export type CampaignsData = {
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

export type AppTab = "music" | "campaigns";

export type PlaybackKind = "music" | "campaign";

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
};
