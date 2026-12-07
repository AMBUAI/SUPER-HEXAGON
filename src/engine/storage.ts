/**
 * Tiny offline persistence layer: best survival time plus audio preferences.
 * Everything is wrapped in try/catch because storage can be unavailable
 * (private mode, restricted WebView, cleared data).
 */

const STORAGE_KEY = 'super-hexagon.save.v1';

export interface SaveData {
  best: number;
  music: boolean;
  sfx: boolean;
}

const DEFAULTS: SaveData = { best: 0, music: true, sfx: true };

function safeStorage(): Storage | null {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    // Probe: some environments expose localStorage but throw on write.
    const probe = '__sh_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export function loadSave(): SaveData {
  const store = safeStorage();
  if (!store) return { ...DEFAULTS };
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      best: typeof parsed.best === 'number' && Number.isFinite(parsed.best) && parsed.best > 0 ? parsed.best : 0,
      music: typeof parsed.music === 'boolean' ? parsed.music : DEFAULTS.music,
      sfx: typeof parsed.sfx === 'boolean' ? parsed.sfx : DEFAULTS.sfx,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function persist(data: SaveData): void {
  const store = safeStorage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* storage full or unavailable - nothing we can do, the game still runs */
  }
}

/**
 * Stores `time` if it beats the current best.
 * Returns the resulting best time and whether a new record was set.
 */
export function submitScore(time: number, current: SaveData): { best: number; isRecord: boolean } {
  if (!Number.isFinite(time) || time <= current.best) {
    return { best: current.best, isRecord: false };
  }
  const best = time;
  persist({ ...current, best });
  return { best, isRecord: true };
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds * 10) / 10;
  const whole = Math.floor(total);
  const tenths = Math.round((total - whole) * 10);
  const mm = Math.floor(whole / 60);
  const ss = whole % 60;
  return `${mm}:${ss.toString().padStart(2, '0')}.${tenths}`;
}
