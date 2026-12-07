import { formatTime } from '../engine/storage';
import SoundToggles from './SoundToggles';

interface StartScreenProps {
  best: number;
  music: boolean;
  sfx: boolean;
  fullscreen: boolean;
  onPlay: () => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onToggleFullscreen: () => void;
}

export default function StartScreen({
  best,
  music,
  sfx,
  fullscreen,
  onPlay,
  onToggleMusic,
  onToggleSfx,
  onToggleFullscreen,
}: StartScreenProps) {
  return (
    <div className="overlay overlay-start">
      <div className="title">
        <span className="title-top">SUPER</span>
        <span className="title-main">HEXAGON</span>
      </div>

      <button type="button" className="btn btn-primary btn-play" onClick={onPlay}>
        PLAY
      </button>

      <div className="start-footer">
        <span className="best-line">
          BEST <strong>{formatTime(best)}</strong>
        </span>
        <div className="start-tools">
          <SoundToggles
            music={music}
            sfx={sfx}
            onToggleMusic={onToggleMusic}
            onToggleSfx={onToggleSfx}
          />
          <button
            type="button"
            className="pill"
            data-on={fullscreen}
            onClick={onToggleFullscreen}
            aria-pressed={fullscreen}
          >
            <span className="pill-dot" />
            FULLSCREEN
          </button>
        </div>
        <span className="hint">HOLD LEFT / RIGHT TO ROTATE</span>
        <span className="credit">DEVELOPED BY PRAKALP STUDIOS</span>
      </div>
    </div>
  );
}
