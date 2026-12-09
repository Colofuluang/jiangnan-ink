import type { SculptBrush } from '../autonomy/sculpt';

export interface SculptAudioController {
  isEnabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  playStrokeStep: (brush: SculptBrush) => void;
  playCommit: (brush: SculptBrush) => void;
  playUndo: () => void;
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
 * Pure Web Audio API soft water & bluestone short-envelope foley for Autonomy water sculpting.
 * - Lazy AudioContext init; respects mute state and browser autoplay policy.
 * - Throttled drag ticks so continuous brush strokes stay gentle and never clip.
 * - Full teardown on dispose().
 */
export function createSculptAudio(initialEnabled = true): SculptAudioController {
  let enabled = initialEnabled;
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let lastStepMs = 0;
  let disposed = false;

  const ensureContext = (): AudioContext | null => {
    if (disposed || !enabled || typeof window === 'undefined') {
      return null;
    }
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // Ignore autoplay rejection prior to gesture
        });
      }
      return ctx.state === 'running' ? ctx : null;
    }
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;
    try {
      const audioCtx = new AudioCtxCtor();
      const master = audioCtx.createGain();
      master.gain.setValueAtTime(0.15, audioCtx.currentTime);
      master.connect(audioCtx.destination);
      ctx = audioCtx;
      masterGain = master;
      noiseBuffer = createNoiseBuffer(audioCtx, 0.14);
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {
          // Ignore autoplay rejection
        });
      }
      return audioCtx.state === 'running' ? audioCtx : null;
    } catch {
      return null;
    }
  };

  const playWaterRipple = (audioCtx: AudioContext, master: GainNode, scale: number): void => {
    const now = audioCtx.currentTime;
    const jitter = 0.93 + Math.random() * 0.14;
    if (noiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(480 * jitter, now + 0.085);
      bp.Q.setValueAtTime(2.2, now);
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.18 * scale, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(master);
      src.start(now);
      src.stop(now + 0.11);
    }
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(260 * jitter, now + 0.075);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16 * scale, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.1);
  };

  const playStoneSettle = (
    audioCtx: AudioContext,
    master: GainNode,
    isIslet: boolean,
    scale: number,
  ): void => {
    const now = audioCtx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = isIslet ? 'triangle' : 'sine';
    const startFreq = (isIslet ? 240 : 340) * jitter;
    const endFreq = (isIslet ? 145 : 195) * jitter;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.075);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22 * scale, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.105);
  };

  const playStrokeStep = (brush: SculptBrush): void => {
    const nowMs = performance.now();
    if (nowMs - lastStepMs < 65) return;
    lastStepMs = nowMs;
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain) return;
    if (brush === 'water') {
      playWaterRipple(audioCtx, masterGain, 0.72);
    } else {
      playStoneSettle(audioCtx, masterGain, brush === 'islet', 0.72);
    }
  };

  const playCommit = (brush: SculptBrush): void => {
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain) return;
    if (brush === 'water') {
      playWaterRipple(audioCtx, masterGain, 1.0);
    } else {
      playStoneSettle(audioCtx, masterGain, brush === 'islet', 1.0);
    }
  };

  const playUndo = (): void => {
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  };

  const setEnabled = (next: boolean): void => {
    enabled = next;
    if (masterGain && ctx && !disposed) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(enabled ? 0.15 : 0.0001, now + 0.05);
    }
  };

  const dispose = (): void => {
    if (disposed) return;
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
    playStrokeStep,
    playCommit,
    playUndo,
    dispose,
  };
}
