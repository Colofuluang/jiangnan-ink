export type BuildSoundKind = 'wood' | 'stone' | 'foliage' | 'water';

export interface BuildAudioController {
  playPlace: (kind: BuildSoundKind) => void;
  playRemove: () => void;
  dispose: () => void;
}

function createShortNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Pure Web Audio API procedural wood/stone placement & removal sound effects.
 * - Lazy AudioContext initialization on first user gesture + resume().
 * - Short attack/decay envelopes (4–8ms attack) to eliminate clicks/pops.
 * - Complete teardown on dispose().
 */
export function createBuildAudio(): BuildAudioController {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let disposed = false;

  const ensureContext = (): AudioContext | null => {
    if (disposed) {
      return null;
    }
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // Ignore autoplay rejection outside user gesture
        });
      }
      return ctx;
    }

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtxCtor) {
      return null;
    }

    const audioCtx = new AudioCtxCtor();
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.42, audioCtx.currentTime);
    master.connect(audioCtx.destination);

    ctx = audioCtx;
    masterGain = master;
    noiseBuffer = createShortNoiseBuffer(audioCtx, 0.14);

    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {
        // Ignore autoplay rejection outside user gesture
      });
    }

    return audioCtx;
  };

  const playPlace = (kind: BuildSoundKind): void => {
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain || !noiseBuffer) {
      return;
    }

    const now = audioCtx.currentTime;

    if (kind === 'water') {
      // Gentle rising water-drop plop
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.095);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.13);
      return;
    }

    if (kind === 'foliage') {
      // Soft bamboo/leaf rustle + light wooden tap
      const noise = audioCtx.createBufferSource();
      noise.buffer = noiseBuffer;
      const band = audioCtx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(2400, now);
      band.Q.setValueAtTime(1.1, now);

      const noiseGain = audioCtx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(0.16, now + 0.008);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

      noise.connect(band);
      band.connect(noiseGain);
      noiseGain.connect(masterGain);
      noise.start(now);
      noise.stop(now + 0.12);

      const tap = audioCtx.createOscillator();
      const tapGain = audioCtx.createGain();
      tap.type = 'triangle';
      tap.frequency.setValueAtTime(390, now);
      tap.frequency.exponentialRampToValueAtTime(280, now + 0.08);

      tapGain.gain.setValueAtTime(0.0001, now);
      tapGain.gain.linearRampToValueAtTime(0.22, now + 0.005);
      tapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

      tap.connect(tapGain);
      tapGain.connect(masterGain);
      tap.start(now);
      tap.stop(now + 0.1);
      return;
    }

    // Crisp wood / bluestone placement knock (轻脆木石落子声)
    const isStone = kind === 'stone';
    const bodyOsc = audioCtx.createOscillator();
    const bodyGain = audioCtx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(isStone ? 290 : 245, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(
      isStone ? 148 : 126,
      now + 0.085,
    );

    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.42, now + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(masterGain);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.12);

    // Subtle crisp overtone click
    const overtone = audioCtx.createOscillator();
    const overtoneGain = audioCtx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(isStone ? 920 : 680, now);
    overtone.frequency.exponentialRampToValueAtTime(
      isStone ? 520 : 390,
      now + 0.045,
    );

    overtoneGain.gain.setValueAtTime(0.0001, now);
    overtoneGain.gain.linearRampToValueAtTime(0.18, now + 0.004);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

    overtone.connect(overtoneGain);
    overtoneGain.connect(masterGain);
    overtone.start(now);
    overtone.stop(now + 0.07);

    // Tiny filtered transient knock
    const noise = audioCtx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isStone ? 1650 : 1200, now);
    filter.Q.setValueAtTime(1.6, now);

    const nGain = audioCtx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.2, now + 0.004);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(masterGain);
    noise.start(now);
    noise.stop(now + 0.065);
  };

  const playRemove = (): void => {
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain || !noiseBuffer) {
      return;
    }

    const now = audioCtx.currentTime;

    // Lower muted wooden/stone lift-off thud
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(215, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.11);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.3, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.14);

    // Soft muted brush noise
    const noise = audioCtx.createBufferSource();
    noise.buffer = noiseBuffer;
    const lowpass = audioCtx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(950, now);

    const nGain = audioCtx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    noise.connect(lowpass);
    lowpass.connect(nGain);
    nGain.connect(masterGain);
    noise.start(now);
    noise.stop(now + 0.1);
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
        // Ignore disconnect errors during teardown
      }
      ctx = null;
      masterGain = null;
      noiseBuffer = null;
      void activeCtx.close().catch(() => {
        // Ignore close rejection
      });
    }
  };

  return { playPlace, playRemove, dispose };
}
