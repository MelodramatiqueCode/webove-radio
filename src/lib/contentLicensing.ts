import type { ContentPolicy, Playlist, Track } from "../types";

const DEMO_URL_PATTERNS = [
  /soundhelix\.com/i,
  /example\.com.*mp3/i,
];

export function isDemoTrackUrl(url: string): boolean {
  return DEMO_URL_PATTERNS.some((re) => re.test(url));
}

export function filterPlaylistsForContentPolicy(
  playlists: Playlist[],
  policy: ContentPolicy | null | undefined,
): Playlist[] {
  if (!policy?.blockDemoMusic) return playlists;

  return playlists
    .map((p) => ({
      ...p,
      tracks: p.tracks.filter((t) => !isDemoTrackUrl(t.url)),
    }))
    .filter((p) => p.tracks.length > 0);
}

export function isTrackAllowedByPolicy(
  track: Track,
  policy: ContentPolicy | null | undefined,
): boolean {
  if (!policy?.blockDemoMusic) return true;
  return !isDemoTrackUrl(track.url);
}

export function canPlayMusicWithPolicy(
  policy: ContentPolicy | null | undefined,
  userBroadcastAllowed: boolean,
): boolean {
  if (!policy) return userBroadcastAllowed;
  if (!policy.musicAllowed) return false;
  return userBroadcastAllowed;
}

export function canPlayCampaignsWithPolicy(
  policy: ContentPolicy | null | undefined,
): boolean {
  if (!policy) return true;
  return policy.campaignsAllowed !== false;
}

export function contentPolicyBanner(
  policy: ContentPolicy | null | undefined,
): string | null {
  return policy?.message ?? null;
}
