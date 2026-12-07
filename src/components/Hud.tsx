import type { Ref } from 'react';

interface HudProps {
  visible: boolean;
  timerRef: Ref<HTMLSpanElement>;
  onPause: () => void;
}

/**
 * In-run heads-up display: only the survival timer and a pause affordance.
 * The timer is written to directly by the render loop (no React re-renders at
 * 60fps).
 */
export default function Hud({ visible, timerRef, onPause }: HudProps) {
  return (
    <div className="hud" data-visible={visible} aria-hidden={!visible}>
      <span ref={timerRef} className="hud-timer">
        0:00.0
      </span>
      <button className="icon-btn hud-pause" type="button" onClick={onPause} aria-label="Pause">
        <span className="pause-glyph">
          <i />
          <i />
        </span>
      </button>
    </div>
  );
}
