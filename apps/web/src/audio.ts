export type SoundCue = 'dice-roll' | 'card-draw' | 'money' | 'your-turn' | 'game-win' | 'preview' | 'broadcast-bell';

export interface GameAudioSettings {
  muted: boolean;
  volume: number;
  active?: boolean;
}

export interface GameAudioEnvironment {
  createContext?: () => AudioContext;
  window?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  document?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  random?: () => number;
}

export interface GameAudioController {
  configure(settings: GameAudioSettings): void;
  play(cue: SoundCue): void;
  preview(): void;
  dispose(): void;
}

interface Voice {
  source: OscillatorNode;
  gain: GainNode;
}

const MAX_VOICES = 12;
const MASTER_HEADROOM = 0.35;
const SILENCE = 0.0001;

const clampVolume = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

function browserEnvironment(): GameAudioEnvironment {
  if (typeof window === 'undefined' || typeof document === 'undefined') return {};
  return {
    window,
    document,
    createContext: () => {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) throw new Error('Web Audio is unavailable');
      return new AudioContextConstructor();
    },
  };
}

/** A small reusable SFX bus. Its context is created only inside a trusted input event. */
export function createGameAudioController(environment: GameAudioEnvironment = browserEnvironment()): GameAudioController {
  const eventWindow = environment.window;
  const eventDocument = environment.document;
  const random = environment.random ?? Math.random;
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = true;
  let volume = 0.55;
  let active = true;
  let visible = eventDocument?.visibilityState !== 'hidden';
  let gestureReady = false;
  let disposed = false;
  const voices = new Set<Voice>();

  const masterLevel = () => muted || volume <= 0 ? 0 : volume ** 2 * MASTER_HEADROOM;

  const setMasterLevel = () => {
    if (!context || !master) return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setValueAtTime(masterLevel(), context.currentTime);
  };

  const releaseVoice = (voice: Voice) => {
    if (!voices.delete(voice)) return;
    try { voice.source.disconnect(); } catch { /* Already disconnected. */ }
    try { voice.gain.disconnect(); } catch { /* Already disconnected. */ }
  };

  const stopVoice = (voice: Voice) => {
    try { voice.source.stop(context?.currentTime ?? 0); } catch { /* A stopped source cannot be stopped twice. */ }
    releaseVoice(voice);
  };

  const silence = () => {
    for (const voice of [...voices]) stopVoice(voice);
    setMasterLevel();
  };

  const makeContext = () => {
    if (context || !environment.createContext || disposed) return context;
    try {
      context = environment.createContext();
      master = context.createGain();
      master.connect(context.destination);
      setMasterLevel();
    } catch {
      context = null;
      master = null;
    }
    return context;
  };

  const unlock = (event: Event) => {
    if (!event.isTrusted || disposed || !visible) return;
    gestureReady = true;
    const audio = makeContext();
    if (audio?.state === 'suspended') void audio.resume().catch(() => { gestureReady = false; });
  };

  const onVisibilityChange = () => {
    visible = eventDocument?.visibilityState !== 'hidden';
    if (visible) return;
    gestureReady = false;
    silence();
    if (context?.state === 'running') void context.suspend().catch(() => {});
  };

  eventWindow?.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  eventWindow?.addEventListener('keydown', unlock, { capture: true });
  eventDocument?.addEventListener('visibilitychange', onVisibilityChange);

  const note = (frequency: number, start: number, duration: number, strength: number, type: OscillatorType = 'sine', endFrequency?: number) => {
    if (!context || !master) return;
    while (voices.size >= MAX_VOICES) {
      const oldest = voices.values().next().value as Voice | undefined;
      if (!oldest) break;
      stopVoice(oldest);
    }
    const source = context.createOscillator();
    const gain = context.createGain();
    const voice = { source, gain };
    voices.add(voice);
    source.type = type;
    source.frequency.setValueAtTime(Math.max(20, frequency), start);
    if (endFrequency) source.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
    gain.gain.setValueAtTime(SILENCE, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(SILENCE, Math.min(0.22, strength)), start + Math.min(0.018, duration / 3));
    gain.gain.exponentialRampToValueAtTime(SILENCE, start + duration);
    source.connect(gain);
    gain.connect(master);
    source.onended = () => releaseVoice(voice);
    source.start(start);
    source.stop(start + duration + 0.015);
  };

  const play = (cue: SoundCue, allowInactive = false) => {
    if (disposed || muted || volume <= 0 || !visible || !gestureReady || (!active && !allowInactive)) return;
    const audio = context;
    if (!audio || audio.state !== 'running') return;
    const start = audio.currentTime + 0.008;
    const wobble = 0.98 + random() * 0.04;
    switch (cue) {
      case 'dice-roll':
        note(230 * wobble, start, 0.075, 0.16, 'triangle', 145 * wobble);
        note(175 / wobble, start + 0.065, 0.07, 0.14, 'triangle', 115 / wobble);
        note(135 * wobble, start + 0.125, 0.08, 0.12, 'triangle', 85 * wobble);
        break;
      case 'card-draw':
        note(310 * wobble, start, 0.17, 0.105, 'sine', 570 * wobble);
        note(620 / wobble, start + 0.105, 0.15, 0.085, 'triangle', 760 / wobble);
        break;
      case 'money':
        note(660 * wobble, start, 0.12, 0.09, 'sine');
        note(880 / wobble, start + 0.095, 0.17, 0.105, 'sine');
        break;
      case 'your-turn':
        note(392 * wobble, start, 0.16, 0.085, 'sine');
        note(523 / wobble, start + 0.12, 0.2, 0.1, 'sine');
        break;
      case 'game-win':
        note(392, start, 0.3, 0.08, 'sine');
        note(494, start + 0.11, 0.31, 0.08, 'sine');
        note(659, start + 0.22, 0.42, 0.105, 'sine');
        break;
      case 'preview':
        note(440 * wobble, start, 0.14, 0.08, 'sine');
        note(587 / wobble, start + 0.09, 0.19, 0.095, 'sine');
        break;
      case 'broadcast-bell':
        note(784, start, 0.34, 0.11, 'sine');
        note(1568, start, 0.24, 0.045, 'triangle');
        note(1046.5, start + 0.11, 0.42, 0.1, 'sine');
        note(2093, start + 0.11, 0.26, 0.035, 'sine');
        break;
    }
  };

  return {
    configure(settings) {
      const nextMuted = Boolean(settings.muted);
      const nextVolume = clampVolume(settings.volume);
      const nextActive = settings.active ?? active;
      const mustStop = (!muted && nextMuted) || (volume > 0 && nextVolume === 0) || (active && !nextActive);
      muted = nextMuted;
      volume = nextVolume;
      active = nextActive;
      if (mustStop) silence(); else setMasterLevel();
    },
    play(cue) { play(cue); },
    preview() { play('preview', true); },
    dispose() {
      if (disposed) return;
      disposed = true;
      eventWindow?.removeEventListener('pointerdown', unlock, { capture: true });
      eventWindow?.removeEventListener('keydown', unlock, { capture: true });
      eventDocument?.removeEventListener('visibilitychange', onVisibilityChange);
      silence();
      if (context && context.state !== 'closed') void context.close().catch(() => {});
      context = null;
      master = null;
    },
  };
}

const sharedAudio = createGameAudioController();

export function configureGameAudio(settings: GameAudioSettings): void {
  sharedAudio.configure(settings);
}

export function playGameSound(cue: SoundCue): void {
  sharedAudio.play(cue);
}

export function playSoundPreview(): void {
  sharedAudio.preview();
}
