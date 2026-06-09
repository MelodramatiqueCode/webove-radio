import type { NowPlaying } from "../types";

export type SpotifyBridge = {
  isActive: () => boolean;
  isPlaying: () => boolean;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  togglePlay: () => Promise<void>;
  setVolume: (value: number) => Promise<void>;
  getNowPlaying: () => NowPlaying | null;
};

export function loadSpotifyPlaybackSdk(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const w = window as Window & {
    Spotify?: unknown;
    onSpotifyWebPlaybackSDKReady?: () => void;
  };
  if (w.Spotify) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-spotify-sdk="1"]');
    if (existing) {
      w.onSpotifyWebPlaybackSDKReady = () => resolve();
      return;
    }
    w.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement("script");
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;
    script.dataset.spotifySdk = "1";
    script.onerror = () => reject(new Error("Nepodarilo sa načítať Spotify SDK"));
    document.body.appendChild(script);
  });
}
