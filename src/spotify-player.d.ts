export {};

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady: () => void;
    Spotify: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
  }
}

export type SpotifyPlayerInstance = {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  addListener: (event: string, cb: (arg: unknown) => void) => void;
  removeListener: (event: string, cb?: (arg: unknown) => void) => void;
  getCurrentState: () => Promise<SpotifyPlaybackState | null>;
  setVolume: (volume: number) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  togglePlay: () => Promise<void>;
  activateElement: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
};

export type SpotifyTrackRef = {
  uri: string;
  name: string;
  artists: Array<{ name: string }>;
  album: { name: string; images: Array<{ url: string }> };
};

export type SpotifyPlaybackState = {
  paused: boolean;
  position: number;
  duration: number;
  shuffle?: boolean;
  repeat_mode?: 0 | 1 | 2;
  track_window: {
    current_track: SpotifyTrackRef;
    previous_tracks: SpotifyTrackRef[];
    next_tracks: SpotifyTrackRef[];
  };
};
