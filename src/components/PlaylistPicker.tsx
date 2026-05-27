import type { Playlist } from "../types";

const PLAYLIST_ICONS: Record<string, string> = {
  relax: "☁️",
  lounge: "🌙",
  energy: "⚡",
};

type PlaylistPickerProps = {
  playlists: Playlist[];
  activeId: string;
  onSelect: (id: string) => void;
  onPlayAll: (playlist: Playlist) => void;
};

export function PlaylistPicker({
  playlists,
  activeId,
  onSelect,
  onPlayAll,
}: PlaylistPickerProps) {
  const active = playlists.find((p) => p.id === activeId);

  return (
    <aside className="playlist-picker">
      <div className="section-head">
        <h2 className="section-head__title">Playlisty</h2>
        {active && (
          <button
            type="button"
            className="play-all-btn"
            onClick={() => onPlayAll(active)}
          >
            Prehrať všetko
          </button>
        )}
      </div>

      <div className="playlist-picker__grid" role="tablist" aria-label="Playlisty">
        {playlists.map((playlist) => {
          const isActive = playlist.id === activeId;
          return (
            <button
              key={playlist.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`playlist-card ${isActive ? "playlist-card--active" : ""}`}
              style={{ ["--card-accent" as string]: playlist.color }}
              onClick={() => onSelect(playlist.id)}
            >
              <span className="playlist-card__icon" aria-hidden>
                {PLAYLIST_ICONS[playlist.id] ?? "🎵"}
              </span>
              <span className="playlist-card__body">
                <span className="playlist-card__name">{playlist.name}</span>
                <span className="playlist-card__desc">{playlist.description}</span>
                <span className="playlist-card__count">
                  {playlist.tracks.length} skladieb
                </span>
              </span>
              {isActive && <span className="playlist-card__indicator" aria-hidden />}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
