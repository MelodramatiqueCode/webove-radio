import { useCallback, useEffect, useRef, useState } from "react";
import {
  addSpotifyTrackToQueue,
  fetchSpotifyAlbumTracks,
  fetchSpotifyArtistTopTracks,
  fetchSpotifyLikedTracks,
  fetchSpotifySavedAlbums,
  formatSpotifyDuration,
  playSpotifyAlbum,
  playSpotifyTrack,
  playSpotifyUris,
  searchSpotify,
  type SpotifyAlbumSummary,
  type SpotifyArtistSummary,
  type SpotifySearchResults,
  type SpotifyTrackSummary,
} from "../lib/spotifyApi";

type SpotifyBrowseProps = {
  playerReady: boolean;
  ensureDevice: () => Promise<string | null>;
  onMessage: (msg: string | null) => void;
};

type TrackRowProps = {
  track: SpotifyTrackSummary;
  index?: number;
  playerReady: boolean;
  fallbackImageUrl?: string | null;
  onPlay: () => void;
  onQueue: () => void;
};

function TrackRow({
  track,
  index,
  playerReady,
  fallbackImageUrl,
  onPlay,
  onQueue,
}: TrackRowProps) {
  const imageUrl = track.imageUrl ?? fallbackImageUrl ?? null;
  return (
    <li className="spotify-track-item">
      {index !== undefined && (
        <span className="spotify-track-item__index">{index + 1}</span>
      )}
      {imageUrl && <img src={imageUrl} alt="" className="spotify-track-item__cover" />}
      <div className="spotify-track-item__meta">
        <strong>{track.name}</strong>
        <span className="compliance-contract__status">
          {track.artists}
          {track.album ? ` · ${track.album}` : ""}
        </span>
      </div>
      <span className="spotify-track-item__duration">
        {formatSpotifyDuration(track.durationMs)}
      </span>
      <button
        type="button"
        className="btn-play spotify-track-item__play"
        disabled={!playerReady}
        title="Prehrať skladbu"
        onClick={onPlay}
      >
        ▶
      </button>
      <button
        type="button"
        className="ghost-btn spotify-track-item__play-from"
        disabled={!playerReady}
        title="Pridať do fronty"
        onClick={onQueue}
      >
        ＋
      </button>
    </li>
  );
}

export function SpotifyBrowse({ playerReady, ensureDevice, onMessage }: SpotifyBrowseProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SpotifySearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [artistTracks, setArtistTracks] = useState<Record<string, SpotifyTrackSummary[]>>({});
  const [expandedArtistId, setExpandedArtistId] = useState<string | null>(null);
  const searchTimer = useRef<number | null>(null);

  const [likedOpen, setLikedOpen] = useState(false);
  const [likedTracks, setLikedTracks] = useState<SpotifyTrackSummary[]>([]);
  const [likedTotal, setLikedTotal] = useState(0);
  const [likedOffset, setLikedOffset] = useState(0);
  const [likedHasMore, setLikedHasMore] = useState(false);
  const [likedLoading, setLikedLoading] = useState(false);

  const [albumsOpen, setAlbumsOpen] = useState(false);
  const [albums, setAlbums] = useState<SpotifyAlbumSummary[]>([]);
  const [albumsTotal, setAlbumsTotal] = useState(0);
  const [albumsOffset, setAlbumsOffset] = useState(0);
  const [albumsHasMore, setAlbumsHasMore] = useState(false);
  const [albumsLoading, setAlbumsLoading] = useState(false);
  const [expandedAlbumId, setExpandedAlbumId] = useState<string | null>(null);
  const [albumTracks, setAlbumTracks] = useState<Record<string, SpotifyTrackSummary[]>>({});

  const report = useCallback(
    (err: unknown, fallback: string) => {
      onMessage(err instanceof Error ? err.message : fallback);
    },
    [onMessage],
  );

  useEffect(() => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    searchTimer.current = window.setTimeout(() => {
      void searchSpotify(q)
        .then((r) => setResults(r))
        .catch((err) => report(err, "Vyhľadávanie zlyhalo"))
        .finally(() => setSearching(false));
    }, 400);
    return () => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, [query, report]);

  const handlePlayTrack = async (uri: string) => {
    onMessage(null);
    try {
      const deviceId = await ensureDevice();
      if (!deviceId) return;
      await playSpotifyTrack(uri, deviceId);
      onMessage("Spúšťam skladbu…");
    } catch (err) {
      report(err, "Chyba prehrávania");
    }
  };

  const handleQueueTrack = async (track: SpotifyTrackSummary) => {
    onMessage(null);
    try {
      const deviceId = await ensureDevice();
      if (!deviceId) return;
      await addSpotifyTrackToQueue(track.uri, deviceId);
      onMessage(`Vo fronte: ${track.name}`);
    } catch (err) {
      report(err, "Pridanie do fronty zlyhalo");
    }
  };

  const handlePlayUrisFrom = async (tracks: SpotifyTrackSummary[], index: number) => {
    onMessage(null);
    try {
      const deviceId = await ensureDevice();
      if (!deviceId) return;
      await playSpotifyUris(tracks.map((t) => t.uri), deviceId, index);
      onMessage("Spúšťam skladby…");
    } catch (err) {
      report(err, "Chyba prehrávania");
    }
  };

  const handlePlayAlbum = async (albumId: string, trackOffset?: number) => {
    onMessage(null);
    try {
      const deviceId = await ensureDevice();
      if (!deviceId) return;
      await playSpotifyAlbum(albumId, deviceId, trackOffset);
      onMessage("Spúšťam album…");
    } catch (err) {
      report(err, "Chyba prehrávania");
    }
  };

  const toggleArtist = async (artist: SpotifyArtistSummary) => {
    if (expandedArtistId === artist.id) {
      setExpandedArtistId(null);
      return;
    }
    setExpandedArtistId(artist.id);
    if (!artistTracks[artist.id]) {
      try {
        const tracks = await fetchSpotifyArtistTopTracks(artist.id);
        setArtistTracks((prev) => ({ ...prev, [artist.id]: tracks }));
      } catch (err) {
        report(err, "Načítanie top skladieb zlyhalo");
      }
    }
  };

  const loadLikedPage = async (offset: number, append: boolean) => {
    setLikedLoading(true);
    try {
      const page = await fetchSpotifyLikedTracks(offset, 50);
      setLikedTracks((prev) => (append ? [...prev, ...page.tracks] : page.tracks));
      setLikedTotal(page.total);
      setLikedOffset(page.nextOffset);
      setLikedHasMore(page.hasMore);
    } catch (err) {
      report(err, "Načítanie obľúbených zlyhalo");
    } finally {
      setLikedLoading(false);
    }
  };

  const toggleLiked = () => {
    const open = !likedOpen;
    setLikedOpen(open);
    if (open && likedTracks.length === 0) {
      void loadLikedPage(0, false);
    }
  };

  const loadAlbumsPage = async (offset: number, append: boolean) => {
    setAlbumsLoading(true);
    try {
      const page = await fetchSpotifySavedAlbums(offset, 20);
      setAlbums((prev) => (append ? [...prev, ...page.albums] : page.albums));
      setAlbumsTotal(page.total);
      setAlbumsOffset(page.nextOffset);
      setAlbumsHasMore(page.hasMore);
    } catch (err) {
      report(err, "Načítanie albumov zlyhalo");
    } finally {
      setAlbumsLoading(false);
    }
  };

  const toggleAlbumsSection = () => {
    const open = !albumsOpen;
    setAlbumsOpen(open);
    if (open && albums.length === 0) {
      void loadAlbumsPage(0, false);
    }
  };

  const toggleAlbum = async (album: SpotifyAlbumSummary) => {
    if (expandedAlbumId === album.id) {
      setExpandedAlbumId(null);
      return;
    }
    setExpandedAlbumId(album.id);
    if (!albumTracks[album.id]) {
      try {
        const page = await fetchSpotifyAlbumTracks(album.id, 0, 50);
        setAlbumTracks((prev) => ({ ...prev, [album.id]: page.tracks }));
      } catch (err) {
        report(err, "Načítanie skladieb albumu zlyhalo");
      }
    }
  };

  return (
    <>
      <div className="compliance-card spotify-search">
        <h3 className="compliance-card__title">Vyhľadávanie</h3>
        <input
          type="search"
          className="spotify-search__input"
          placeholder="Skladba, interpret alebo album…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {searching && <p className="compliance-panel__hint">Hľadám…</p>}

        {results && !searching && (
          <div className="spotify-search__results">
            {results.tracks.length > 0 && (
              <div className="spotify-search__group">
                <h4>Skladby</h4>
                <ul className="spotify-track-list">
                  {results.tracks.map((t) => (
                    <TrackRow
                      key={t.id}
                      track={t}
                      playerReady={playerReady}
                      onPlay={() => void handlePlayTrack(t.uri)}
                      onQueue={() => void handleQueueTrack(t)}
                    />
                  ))}
                </ul>
              </div>
            )}

            {results.artists.length > 0 && (
              <div className="spotify-search__group">
                <h4>Interpreti</h4>
                <ul className="spotify-artist-list">
                  {results.artists.map((a) => (
                    <li key={a.id} className="spotify-artist-item">
                      <button
                        type="button"
                        className="spotify-playlist-item__toggle"
                        onClick={() => void toggleArtist(a)}
                        aria-expanded={expandedArtistId === a.id}
                      >
                        <span className="spotify-playlist-item__chevron">
                          {expandedArtistId === a.id ? "▼" : "▶"}
                        </span>
                        {a.imageUrl && (
                          <img
                            src={a.imageUrl}
                            alt=""
                            className="spotify-artist-item__avatar"
                          />
                        )}
                        <div>
                          <strong>{a.name}</strong>
                          {a.genres.length > 0 && (
                            <span className="compliance-contract__status">
                              {a.genres.join(", ")}
                            </span>
                          )}
                        </div>
                      </button>
                      {expandedArtistId === a.id && (
                        <ul className="spotify-track-list">
                          {(artistTracks[a.id] ?? []).map((t) => (
                            <TrackRow
                              key={t.id}
                              track={t}
                              playerReady={playerReady}
                              onPlay={() => void handlePlayTrack(t.uri)}
                              onQueue={() => void handleQueueTrack(t)}
                            />
                          ))}
                          {!artistTracks[a.id] && (
                            <p className="compliance-panel__hint">Načítavam…</p>
                          )}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {results.albums.length > 0 && (
              <div className="spotify-search__group">
                <h4>Albumy</h4>
                <ul className="spotify-album-list">
                  {results.albums.map((al) => (
                    <li key={al.id} className="spotify-album-item">
                      {al.imageUrl && (
                        <img src={al.imageUrl} alt="" className="spotify-album-item__cover" />
                      )}
                      <div className="spotify-track-item__meta">
                        <strong>{al.name}</strong>
                        <span className="compliance-contract__status">
                          {al.artists}
                          {al.releaseDate ? ` · ${al.releaseDate.slice(0, 4)}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn-play spotify-track-item__play"
                        disabled={!playerReady}
                        title="Prehrať album"
                        onClick={() => void handlePlayAlbum(al.id)}
                      >
                        ▶
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {results.tracks.length === 0 &&
              results.artists.length === 0 &&
              results.albums.length === 0 && (
                <p className="compliance-panel__hint">Nič sa nenašlo.</p>
              )}
          </div>
        )}
      </div>

      <div className="compliance-card">
        <button
          type="button"
          className="spotify-section-toggle"
          onClick={toggleLiked}
          aria-expanded={likedOpen}
        >
          <span className="spotify-playlist-item__chevron">{likedOpen ? "▼" : "▶"}</span>
          <h3 className="compliance-card__title">Obľúbené skladby</h3>
          {likedTotal > 0 && (
            <span className="compliance-contract__status">{likedTotal}</span>
          )}
        </button>

        {likedOpen && (
          <>
            {likedLoading && likedTracks.length === 0 ? (
              <p className="compliance-panel__hint">Načítavam…</p>
            ) : likedTracks.length > 0 ? (
              <ol className="spotify-track-list">
                {likedTracks.map((t, i) => (
                  <TrackRow
                    key={`${t.id}-${i}`}
                    track={t}
                    index={i}
                    playerReady={playerReady}
                    onPlay={() => void handlePlayUrisFrom(likedTracks, i)}
                    onQueue={() => void handleQueueTrack(t)}
                  />
                ))}
              </ol>
            ) : (
              <p className="compliance-panel__hint">
                Žiadne obľúbené skladby (alebo chýba oprávnenie — odpojte a prepojte
                Spotify znova).
              </p>
            )}
            {likedHasMore && (
              <div className="spotify-load-more">
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={likedLoading}
                  onClick={() => void loadLikedPage(likedOffset, true)}
                >
                  {likedLoading
                    ? "Načítavam…"
                    : `Načítať ďalšie (${likedTracks.length} / ${likedTotal})`}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="compliance-card">
        <button
          type="button"
          className="spotify-section-toggle"
          onClick={toggleAlbumsSection}
          aria-expanded={albumsOpen}
        >
          <span className="spotify-playlist-item__chevron">{albumsOpen ? "▼" : "▶"}</span>
          <h3 className="compliance-card__title">Uložené albumy</h3>
          {albumsTotal > 0 && (
            <span className="compliance-contract__status">{albumsTotal}</span>
          )}
        </button>

        {albumsOpen && (
          <>
            {albumsLoading && albums.length === 0 ? (
              <p className="compliance-panel__hint">Načítavam…</p>
            ) : albums.length > 0 ? (
              <ul className="spotify-album-list">
                {albums.map((al) => (
                  <li key={al.id} className="spotify-album-item spotify-album-item--saved">
                    <button
                      type="button"
                      className="spotify-playlist-item__toggle"
                      onClick={() => void toggleAlbum(al)}
                      aria-expanded={expandedAlbumId === al.id}
                    >
                      <span className="spotify-playlist-item__chevron">
                        {expandedAlbumId === al.id ? "▼" : "▶"}
                      </span>
                      {al.imageUrl && (
                        <img src={al.imageUrl} alt="" className="spotify-album-item__cover" />
                      )}
                      <div>
                        <strong>{al.name}</strong>
                        <span className="compliance-contract__status">
                          {al.artists} · {al.trackCount} skladieb
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="play-all-btn play-all-btn--sm"
                      disabled={!playerReady}
                      onClick={() => void handlePlayAlbum(al.id)}
                    >
                      Prehrať
                    </button>

                    {expandedAlbumId === al.id && (
                      <ol className="spotify-track-list spotify-album-item__tracks">
                        {(albumTracks[al.id] ?? []).map((t, i) => (
                          <TrackRow
                            key={t.id}
                            track={t}
                            index={i}
                            playerReady={playerReady}
                            fallbackImageUrl={al.imageUrl}
                            onPlay={() => void handlePlayAlbum(al.id, i)}
                            onQueue={() => void handleQueueTrack(t)}
                          />
                        ))}
                        {!albumTracks[al.id] && (
                          <p className="compliance-panel__hint">Načítavam…</p>
                        )}
                      </ol>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="compliance-panel__hint">
                Žiadne uložené albumy (alebo chýba oprávnenie — odpojte a prepojte
                Spotify znova).
              </p>
            )}
            {albumsHasMore && (
              <div className="spotify-load-more">
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={albumsLoading}
                  onClick={() => void loadAlbumsPage(albumsOffset, true)}
                >
                  {albumsLoading
                    ? "Načítavam…"
                    : `Načítať ďalšie albumy (${albums.length} / ${albumsTotal})`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
