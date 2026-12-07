/**
 * Fully procedural audio engine built on the Web Audio API.
 *
 * Music and every sound effect are synthesised at runtime, so the game ships
 * with zero audio assets. That keeps the bundle (and therefore the APK) tiny
 * and guarantees the game works completely offline.
 */

const BASS_STEPS = [0, 3, 6, 8, 11, 14];
const ARP_DEGREES = [0, 2, 4, 2, 3, 4, 2, 1];
/** Minor pentatonic offsets in semitones. */
const SCALE = [0, 3, 5, 7, 10];
const ROOT_MIDI = 33; // A1

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface AudioPreferences {
  music: boolean;
  sfx: boolean;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private schedulerId: number | null = null;
  private step = 0;
  private nextStepTime = 0;
  private intensity = 0;
  private musicRunning = false;

  private prefs: AudioPreferences = { music: true, sfx: true };

  /** Creates / resumes the context. Must be called from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor({ latencyHint: 'interactive' });

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.prefs.music ? 0.34 : 0;
      this.musicBus.connect(this.master);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.prefs.sfx ? 0.5 : 0;
      this.sfxBus.connect(this.master);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  setPreferences(prefs: AudioPreferences): void {
    this.prefs = { ...prefs };
    if (this.musicBus) this.musicBus.gain.value = prefs.music ? 0.34 : 0;
    if (this.sfxBus) this.sfxBus.gain.value = prefs.sfx ? 0.5 : 0;
    if (!prefs.music) this.stopMusic();
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // -- primitives -----------------------------------------------------------

  private tone(
    freq: number,
    start: number,
    duration: number,
    opts: { type?: OscillatorType; gain?: number; bus?: GainNode | null; filter?: number; sweepTo?: number },
  ): void {
    const ctx = this.ctx;
    const bus = opts.bus ?? this.sfxBus;
    if (!ctx || !bus) return;

    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'square';
    osc.frequency.setValueAtTime(freq, start);
    if (opts.sweepTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.sweepTo), start + duration);
    }

    const gain = ctx.createGain();
    const peak = opts.gain ?? 0.3;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    let node: AudioNode = osc;
    if (opts.filter) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.filter;
      osc.connect(lp);
      node = lp;
    }
    node.connect(gain);
    gain.connect(bus);

    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private noise(start: number, duration: number, gainValue: number, filterFreq: number, bus?: GainNode | null): void {
    const ctx = this.ctx;
    const target = bus ?? this.sfxBus;
    if (!ctx || !this.noiseBuffer || !target) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = filterFreq;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(target);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  // -- sound effects --------------------------------------------------------

  playStart(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(midiToFreq(69), t, 0.09, { type: 'square', gain: 0.26 });
    this.tone(midiToFreq(81), t + 0.07, 0.16, { type: 'square', gain: 0.24 });
  }

  playUi(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.tone(midiToFreq(76), ctx.currentTime, 0.06, { type: 'triangle', gain: 0.2 });
  }

  playPause(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(midiToFreq(72), t, 0.07, { type: 'triangle', gain: 0.2 });
    this.tone(midiToFreq(64), t + 0.06, 0.1, { type: 'triangle', gain: 0.18 });
  }

  playDeath(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(320, t, 0.55, { type: 'sawtooth', gain: 0.3, sweepTo: 45, filter: 1400 });
    this.tone(160, t + 0.02, 0.5, { type: 'square', gain: 0.22, sweepTo: 30, filter: 900 });
    this.noise(t, 0.35, 0.28, 700);
  }

  playRecord(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 4, 7, 12].forEach((semi, i) => {
      this.tone(midiToFreq(69 + semi), t + i * 0.08, 0.22, { type: 'triangle', gain: 0.24 });
    });
  }

  playNearMiss(severity: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.tone(1180 + severity * 640, ctx.currentTime, 0.05, {
      type: 'sine',
      gain: 0.1 + severity * 0.08,
    });
  }

  // -- music ----------------------------------------------------------------

  /** 0 = calm opening, 1 = maximum intensity. */
  setIntensity(value: number): void {
    this.intensity = Math.max(0, Math.min(1, value));
  }

  startMusic(): void {
    if (!this.ctx || this.musicRunning || !this.prefs.music) return;
    this.musicRunning = true;
    this.step = 0;
    this.nextStepTime = this.ctx.currentTime + 0.08;
    this.schedulerId = window.setInterval(() => this.schedule(), 25);
  }

  stopMusic(): void {
    this.musicRunning = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  /** Tempo in BPM: drives both speed and density as the run gets harder. */
  private get bpm(): number {
    return 126 + this.intensity * 46;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicRunning) return;

    const stepDuration = 60 / this.bpm / 4; // sixteenth notes
    const horizon = ctx.currentTime + 0.16;

    while (this.nextStepTime < horizon) {
      this.playStep(this.step, this.nextStepTime);
      this.nextStepTime += stepDuration;
      this.step = (this.step + 1) % 16;
    }
  }

  private playStep(step: number, time: number): void {
    const bus = this.musicBus;
    if (!bus) return;

    // Kick on the four downbeats.
    if (step % 4 === 0) {
      this.tone(150, time, 0.16, { type: 'sine', gain: 0.5, bus, sweepTo: 42 });
    }
    // Snare / clap on the backbeat once the run heats up.
    if (this.intensity > 0.2 && (step === 4 || step === 12)) {
      this.noise(time, 0.11, 0.22, 1600, bus);
    }
    // Hi-hat on every other sixteenth.
    if (step % 2 === 1) {
      this.noise(time, 0.035, 0.07 + this.intensity * 0.05, 7000, bus);
    }

    // Bass line.
    const bassIndex = BASS_STEPS.indexOf(step);
    if (bassIndex >= 0) {
      const octave = step >= 8 ? 0 : -12;
      this.tone(midiToFreq(ROOT_MIDI + octave), time, 0.19, {
        type: 'sawtooth',
        gain: 0.34,
        bus,
        filter: 320 + this.intensity * 420,
      });
    }

    // Arpeggio layer, more present as intensity rises.
    if (this.intensity > 0.12 && step % 2 === 0) {
      const degree = ARP_DEGREES[(step / 2) % ARP_DEGREES.length];
      const semitone = SCALE[degree % SCALE.length] + 12 * Math.floor(degree / SCALE.length);
      this.tone(midiToFreq(ROOT_MIDI + 24 + semitone), time, 0.14, {
        type: 'square',
        gain: 0.1 + this.intensity * 0.06,
        bus,
        filter: 2400,
      });
    }
  }
}

export const audio = new AudioEngine();
