import type { ArtisanRole } from '../autonomy/types';

export interface AutonomyAudioController {
  isEnabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  /** Very gentle rhythmic wood/stone/bamboo construction tap during frame/build phase. */
  playWorkTap: (artisan: ArtisanRole) => void;
  /** Soft resonant wooden/stone settle chime when a structure is unveiled. */
  playUnveil: (artisan: ArtisanRole) => void;
  dispose: () => void;
}

function createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

/**
 * Pure Web Audio API gentle construction foley for Autonomy Mode.
 * - Lazy AudioContext init; respects user mute toggle and browser autoplay policy.
 * - Soft master gain & 5–8ms attack envelopes to avoid clicks/pops.
 * - Complete teardown on dispose().
 */
export function createAutonomyAudio(initialEnabled = true): AutonomyAudioController {
  let enabled = initialEnabled;
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let disposed = false;

  const ensureContext = (): AudioContext | null => {
    if (disposed || !enabled) {
      return null;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // Ignore autoplay rejection before user gesture
        });
      }
      return ctx.state === 'running' ? ctx : null;
    }

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtxCtor) {
      return null;
    }

    try {
      const audioCtx = new AudioCtxCtor();
      const master = audioCtx.createGain();
      // Kept intentionally soft and meditative so it blends with ambient rain/water
      master.gain.setValueAtTime(0.18, audioCtx.currentTime);
      master.connect(audioCtx.destination);
      ctx = audioCtx;
      masterGain = master;
      noiseBuffer = createNoiseBuffer(audioCtx, 0.12);
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {
          // Ignore autoplay rejection before user gesture
        });
      }
      return audioCtx.state === 'running' ? audioCtx : null;
    } catch {
      return null;
    }
  };

  const playWorkTap = (artisan: ArtisanRole): void => {
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain || !noiseBuffer) {
      return;
    }
    const now = audioCtx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    if (artisan === 'gardener') {
      // Soft bamboo/foliage rustle
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100 * jitter, now);
      bp.Q.setValueAtTime(1.4, now);
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(masterGain);
      src.start(now);
      src.stop(now + 0.1);
      return;
    }

    if (artisan === 'boatman') {
      // Soft timber pile knock near water
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(135 * jitter, now + 0.075);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    // Carpenter (warm muted wood mallet) or Stonemason (soft bluestone chisel tap)
    const isStone = artisan === 'stonemason';
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = isStone ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime((isStone ? 520 : 285) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(
      (isStone ? 310 : 155) * jitter,
      now + 0.065,
    );
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(isStone ? 0.2 : 0.28, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.095);
  };

  const playUnveil = (artisan: ArtisanRole): void => {
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain) {
      return;
    }
    const now = audioCtx.currentTime;
    const baseFreq =
      artisan === 'stonemason'
        ? 392
        : artisan === 'carpenter'
          ? 330
          : artisan === 'gardener'
            ? 440
            : 294;

    const osc = audioCtx.createOscillator();
    const overtone = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    overtone.frequency.setValueAtTime(baseFreq * 1.5, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    overtone.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.26);
    overtone.stop(now + 0.26);
  };

  const setEnabled = (next: boolean): void => {
    enabled = next;
    if (masterGain && ctx && !disposed) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(enabled ? 0.18 : 0.0001, now + 0.06);
    }
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    const activeCtx = ctx;
    if (activeCtx) {
      try {
        masterGain?.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      ctx = null;
      masterGain = null;
      noiseBuffer = null;
      void activeCtx.close().catch(() => {
        // Ignore close errors
      });
    }
  };

  return {
    isEnabled: () => enabled,
    setEnabled,
    playWorkTap,
    playUnveil,
    dispose,
  };
}
