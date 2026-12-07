interface SoundTogglesProps {
  music: boolean;
  sfx: boolean;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
}

export default function SoundToggles({ music, sfx, onToggleMusic, onToggleSfx }: SoundTogglesProps) {
  return (
    <div className="sound-toggles">
      <button
        type="button"
        className="pill"
        data-on={music}
        onClick={onToggleMusic}
        aria-pressed={music}
      >
        <span className="pill-dot" />
        MUSIC
      </button>
      <button type="button" className="pill" data-on={sfx} onClick={onToggleSfx} aria-pressed={sfx}>
        <span className="pill-dot" />
        SOUND
      </button>
    </div>
  );
}
