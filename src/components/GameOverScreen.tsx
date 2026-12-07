import { formatTime } from '../engine/storage';

interface GameOverScreenProps {
  time: number;
  best: number;
  isRecord: boolean;
  onRetry: () => void;
  onHome: () => void;
}

export default function GameOverScreen({ time, best, isRecord, onRetry, onHome }: GameOverScreenProps) {
  return (
    <div className="overlay overlay-gameover">
      <span className="verdict" data-record={isRecord}>
        {isRecord ? 'NEW RECORD' : 'GAME OVER'}
      </span>

      <div className="score-block">
        <span className="score-value">{formatTime(time)}</span>
        <span className="score-label">SURVIVED</span>
      </div>

      <span className="best-line">
        BEST <strong>{formatTime(best)}</strong>
      </span>

      <div className="button-row">
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          RETRY
        </button>
        <button type="button" className="btn btn-ghost" onClick={onHome}>
          HOME
        </button>
      </div>
    </div>
  );
}
