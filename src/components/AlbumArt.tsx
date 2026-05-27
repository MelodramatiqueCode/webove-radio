import type { PlaybackKind } from "../types";
import { Visualizer } from "./Visualizer";
import { IconMusic } from "./Icons";

type AlbumArtProps = {
  title: string;
  artist: string;
  sourceName: string;
  accent: string;
  isPlaying: boolean;
  hasItem: boolean;
  kind: PlaybackKind | null;
};

export function AlbumArt({
  title,
  artist,
  sourceName,
  accent,
  isPlaying,
  hasItem,
  kind,
}: AlbumArtProps) {
  const isCampaign = kind === "campaign";

  return (
    <div
      className={`album-art ${hasItem ? "album-art--has-track" : ""} ${isPlaying ? "album-art--playing" : ""} ${isCampaign ? "album-art--campaign" : ""}`}
      style={{ ["--art-accent" as string]: accent }}
    >
      <div className="album-art__glow" />
      <div className="album-art__disc">
        <div className="album-art__disc-inner">
          {hasItem ? (
            isCampaign ? (
              <span className="album-art__campaign-icon" aria-hidden>📢</span>
            ) : (
              <Visualizer active={isPlaying} />
            )
          ) : (
            <IconMusic size={48} className="album-art__placeholder-icon" />
          )}
        </div>
      </div>
      <div className="album-art__meta">
        <span className="album-art__label">
          {hasItem ? (isCampaign ? "Kampaň" : "Práve hrá") : "Vitajte"}
        </span>
        <h2 className="album-art__title">{title}</h2>
        <p className="album-art__artist">
          {hasItem
            ? `${artist} · ${sourceName}`
            : "Vyberte hudbu alebo kampaň"}
        </p>
      </div>
    </div>
  );
}
