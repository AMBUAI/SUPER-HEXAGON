import { useCallback, useEffect, useRef, useState } from 'react';
import { audio } from './engine/audio';
import { GameSim } from './engine/game';
import { Renderer, themeForPhase } from './engine/renderer';
import { formatTime, loadSave, persist, submitScore, type SaveData } from './engine/storage';
import StartScreen from './components/StartScreen';
import GameOverScreen from './components/GameOverScreen';
import PauseOverlay from './components/PauseOverlay';
import Hud from './components/Hud';

type Screen = 'start' | 'playing' | 'paused' | 'gameover';

interface RunResult {
  time: number;
  isRecord: boolean;
}

const DEMO_SEED = 0x5eed;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const simRef = useRef<GameSim | null>(null);
  const timerRef = useRef<HTMLSpanElement | null>(null);
  const pointersRef = useRef(new Map<number, -1 | 1>());

  const [save, setSave] = useState<SaveData>(() => loadSave());
  const saveRef = useRef(save);
  const [screen, setScreen] = useState<Screen>('start');
  const screenRef = useRef<Screen>('start');
  const [result, setResult] = useState<RunResult>({ time: 0, isRecord: false });
  const [fullscreen, setFullscreen] = useState(false);

  saveRef.current = save;

  const goTo = useCallback((next: Screen) => {
    screenRef.current = next;
    setScreen(next);
  }, []);

  const makeDemo = useCallback(() => {
    const demo = new GameSim(DEMO_SEED, {});
    demo.demo = true;
    return demo;
  }, []);

  // -- boot: canvas + render loop -------------------------------------------

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new Renderer(canvas);
    rendererRef.current = renderer;
    simRef.current = makeDemo();

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      const sim = simRef.current;
      if (sim) {
        if (screenRef.current === 'playing') sim.update(dt);
        renderer.render(sim, dt, themeForPhase(sim.phase));
        if (timerRef.current) timerRef.current.textContent = formatTime(sim.time);
        audio.setIntensity(Math.min(1, sim.difficulty / 1.4));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      audio.stopMusic();
    };
  }, [makeDemo]);

  // Keep the audio engine in sync with the saved preferences.
  useEffect(() => {
    audio.setPreferences({ music: save.music, sfx: save.sfx });
  }, [save.music, save.sfx]);

  // -- fullscreen (immersive website mode) ----------------------------------

  useEffect(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const onChange = () => setFullscreen(!!(doc.fullscreenElement || doc.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    audio.unlock();
    audio.playUi();
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const active = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (active) {
      if (doc.exitFullscreen) void doc.exitFullscreen();
      else doc.webkitExitFullscreen?.();
    } else if (root.requestFullscreen) {
      root.requestFullscreen().catch(() => {});
    } else {
      root.webkitRequestFullscreen?.();
    }
  }, []);

  // -- run lifecycle --------------------------------------------------------

  const endRun = useCallback(
    (time: number) => {
      const current = saveRef.current;
      const { best, isRecord } = submitScore(time, current);
      if (isRecord) {
        const next = { ...current, best };
        saveRef.current = next;
        setSave(next);
      }
      setResult({ time, isRecord });
      goTo('gameover');
      audio.stopMusic();
      audio.playDeath();
      if (isRecord) window.setTimeout(() => audio.playRecord(), 420);
    },
    [goTo],
  );

  const startRun = useCallback(() => {
    const renderer = rendererRef.current;
    audio.unlock();
    audio.setPreferences({ music: saveRef.current.music, sfx: saveRef.current.sfx });
    audio.playStart();
    audio.setIntensity(0);
    audio.startMusic();
    renderer?.clearEffects();

    const sim = new GameSim((Math.random() * 0xffffffff) >>> 0, {
      onDeath: ({ angle }) => {
        renderer?.triggerDeath(angle);
        endRun(sim.time);
      },
      onNearMiss: ({ severity }) => audio.playNearMiss(severity),
    });

    simRef.current = sim;
    pointersRef.current.clear();
    goTo('playing');
  }, [endRun, goTo]);

  const pause = useCallback(() => {
    if (screenRef.current !== 'playing') return;
    pointersRef.current.clear();
    if (simRef.current) simRef.current.inputDir = 0;
    audio.stopMusic();
    audio.playUi();
    goTo('paused');
  }, [goTo]);

  const resume = useCallback(() => {
    audio.unlock();
    audio.resume();
    audio.playUi();
    audio.startMusic();
    goTo('playing');
  }, [goTo]);

  const goHome = useCallback(() => {
    audio.playUi();
    audio.stopMusic();
    audio.resume();
    rendererRef.current?.clearEffects();
    simRef.current = makeDemo();
    pointersRef.current.clear();
    goTo('start');
  }, [goTo, makeDemo]);

  const toggleMusic = useCallback(() => {
    const next = { ...saveRef.current, music: !saveRef.current.music };
    saveRef.current = next;
    setSave(next);
    persist(next);
    audio.unlock();
    audio.setPreferences({ music: next.music, sfx: next.sfx });
    if (next.music && screenRef.current === 'playing') audio.startMusic();
    audio.playUi();
  }, []);

  const toggleSfx = useCallback(() => {
    const next = { ...saveRef.current, sfx: !saveRef.current.sfx };
    saveRef.current = next;
    setSave(next);
    persist(next);
    audio.unlock();
    audio.setPreferences({ music: next.music, sfx: next.sfx });
    if (next.sfx) audio.playUi();
  }, []);

  // -- interruption handling ------------------------------------------------

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        pause();
        // Fully power down the audio graph while the app is in the background.
        window.setTimeout(() => audio.suspend(), 160);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', pause);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', pause);
    };
  }, [pause]);

  // Keyboard controls (desktop testing convenience).
  useEffect(() => {
    const dirFor = (key: string): -1 | 0 | 1 => {
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') return -1;
      if (key === 'ArrowRight' || key === 'd' || key === 'D') return 1;
      return 0;
    };
    const down = (e: KeyboardEvent) => {
      const dir = dirFor(e.key);
      if (!dir || e.repeat) return;
      e.preventDefault();
      if (screenRef.current !== 'playing') return;
      const sim = simRef.current;
      if (sim) sim.inputDir = dir;
    };
    const up = (e: KeyboardEvent) => {
      if (!dirFor(e.key)) return;
      const sim = simRef.current;
      if (sim) sim.inputDir = 0;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // -- touch controls -------------------------------------------------------

  const syncInput = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    let dir: -1 | 0 | 1 = 0;
    for (const d of pointersRef.current.values()) dir = d; // most recent press wins
    sim.inputDir = dir;
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (screenRef.current !== 'playing') return;
      pointersRef.current.set(e.pointerId, e.clientX < window.innerWidth / 2 ? -1 : 1);
      e.currentTarget.setPointerCapture?.(e.pointerId);
      syncInput();
    },
    [syncInput],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(e.pointerId);
      syncInput();
    },
    [syncInput],
  );

  return (
    <div className="app">
      <canvas ref={canvasRef} className="game-canvas" aria-hidden="true" />

      {screen === 'playing' && (
        <div
          className="input-layer"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      )}

      <Hud
        visible={screen === 'playing' || screen === 'paused'}
        timerRef={timerRef}
        onPause={pause}
      />

      {screen === 'start' && (
        <StartScreen
          best={save.best}
          music={save.music}
          sfx={save.sfx}
          fullscreen={fullscreen}
          onPlay={startRun}
          onToggleMusic={toggleMusic}
          onToggleSfx={toggleSfx}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      {screen === 'paused' && <PauseOverlay onResume={resume} onHome={goHome} />}

      {screen === 'gameover' && (
        <GameOverScreen
          time={result.time}
          best={save.best}
          isRecord={result.isRecord}
          onRetry={startRun}
          onHome={goHome}
        />
      )}
    </div>
  );
}
