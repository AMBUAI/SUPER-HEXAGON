interface PauseOverlayProps {
  onResume: () => void;
  onHome: () => void;
}

export default function PauseOverlay({ onResume, onHome }: PauseOverlayProps) {
  return (
    <div className="overlay overlay-pause">
      <span className="verdict">PAUSED</span>
      <div className="button-row">
        <button type="button" className="btn btn-primary" onClick={onResume}>
          RESUME
        </button>
        <button type="button" className="btn btn-ghost" onClick={onHome}>
          HOME
        </button>
      </div>
    </div>
  );
}
