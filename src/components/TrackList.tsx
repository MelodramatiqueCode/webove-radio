import type { Playlist, Track } from "../types";
import { IconPlay } from "./Icons";

type TrackListProps = {
  playlist: Playlist;
  currentTrackId: string | null;
  isPlaying: boolean;
  onSelect: (track: Track) => void;
};

export function TrackList({
  playlist,
  currentTrackId,
  isPlaying,
  onSelect,
}: TrackListProps) {
  return (
    <section className="track-panel">
      <div className="section-head">
        <h2 className="section-head__title">{playlist.name}</h2>
        <span className="section-head__meta">{playlist.tracks.length} skladieb</span>
      </div>

      <ul className="track-panel__list" aria-label="Skladby">
        {playlist.tracks.map((track, index) => {
          const isCurrent = track.id === currentTrackId;
          const showPlaying = isCurrent && isPlaying;

          return (
            <li key={track.id}>
              <button
                type="button"
                className={`track-row ${isCurrent ? "track-row--current" : ""}`}
                onClick={() => onSelect(track)}
              >
                <span className="track-row__index">
                  {showPlaying ? (
                    <span className="track-row__equalizer" aria-hidden>
                      <span /><span /><span />
                    </span>
                  ) : isCurrent ? (
                    <IconPlay size={14} />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="track-row__info">
                  <span className="track-row__title">{track.title}</span>
                  <span className="track-row__artist">{track.artist}</span>
                </span>
                <span className="track-row__duration">{track.duration}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
