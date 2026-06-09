import {
  IconMute,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconShuffle,
  IconVolume,
} from "./Icons";

type PlayerBarProps = {
  isPlaying: boolean;
  hasTrack: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle?: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (ratio: number) => void;
  onVolumeChange: (value: number) => void;
  onToggleMute: () => void;
  onToggleShuffle?: () => void;
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function PlayerBar({
  isPlaying,
  hasTrack,
  currentTime,
  duration,
  volume,
  muted,
  shuffle = false,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
}: PlayerBarProps) {
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio);
  };

  return (
    <footer className="player-bar">
      <div className="player-bar__progress">
        <div
          className="progress-track"
          role="slider"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={currentTime}
          aria-label="Priebeh skladby"
          onClick={handleProgressClick}
        >
          <div className="progress-track__fill" style={{ width: `${progress}%` }}>
            <span className="progress-track__thumb" />
          </div>
        </div>
        <div className="progress-times">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      <div className="player-bar__controls">
        <button
          type="button"
          className="ctrl ctrl--ghost"
          aria-label="Predchádzajúca skladba"
          onClick={onPrev}
          disabled={!hasTrack}
        >
          <IconPrev size={28} />
        </button>

        <button
          type="button"
          className="ctrl ctrl--main"
          aria-label={isPlaying ? "Pauza" : "Prehrať"}
          onClick={onTogglePlay}
          disabled={!hasTrack}
        >
          {isPlaying ? <IconPause size={32} /> : <IconPlay size={32} />}
        </button>

        <button
          type="button"
          className="ctrl ctrl--ghost"
          aria-label="Ďalšia skladba"
          onClick={onNext}
          disabled={!hasTrack}
        >
          <IconNext size={28} />
        </button>

        {onToggleShuffle && (
          <button
            type="button"
            className={`ctrl ctrl--ghost ctrl--shuffle ${shuffle ? "ctrl--shuffle-active" : ""}`}
            aria-label={shuffle ? "Vypnúť náhodné prehrávanie" : "Zapnúť náhodné prehrávanie"}
            aria-pressed={shuffle}
            onClick={onToggleShuffle}
          >
            <IconShuffle size={22} />
          </button>
        )}
      </div>

      <div className="player-bar__volume">
        <button
          type="button"
          className="ctrl ctrl--icon"
          aria-label={muted ? "Zapnúť zvuk" : "Stíšiť"}
          onClick={onToggleMute}
        >
          {muted || volume === 0 ? <IconMute size={22} /> : <IconVolume size={22} />}
        </button>
        <input
          type="range"
          className="volume-slider"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          aria-label="Hlasitosť"
          onChange={(e) => onVolumeChange(Number(e.target.value))}
        />
      </div>
    </footer>
  );
}
