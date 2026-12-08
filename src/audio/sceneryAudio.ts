export interface SceneryAudioController {
  /** Plays a gentle procedural Chinese stone-chime (磬音) for newly unlocked scenery. */
  playChime: () => void;
  /** Stops active nodes and cleanly closes the AudioContext. */
  dispose: () => void;
}

/**
 * Pure Web Audio API procedural Chinese stone chime (磬音).
 * - Lazy AudioContext initialization on demand + resume() if suspended.
 * - Short anti-click attack (6ms) and warm exponential decay with lithophone partials.
 * - Complete teardown on dispose().
 */
export function createSceneryAudio(): SceneryAudioController {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let disposed = false;

  const ensureContext = (): AudioContext | null => {
    if (disposed) {
      return null;
    }
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // Ignore autoplay restriction outside user gesture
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
    master.gain.setValueAtTime(0.32, audioCtx.currentTime);
    master.connect(audioCtx.destination);

    ctx = audioCtx;
    masterGain = master;

    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {
        // Ignore autoplay restriction outside user gesture
      });
    }
    return audioCtx;
  };

  const playChime = (): void => {
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain || disposed) {
      return;
    }

    const now = audioCtx.currentTime;
    // Fundamental D5 (587.33Hz) + stone-chime inharmonic partials (清雅古磬泛音)
    const partials: ReadonlyArray<{
      readonly freq: number;
      readonly amp: number;
      readonly decay: number;
    }> = [
      { freq: 587.33, amp: 0.42, decay: 1.55 },
      { freq: 1174.66, amp: 0.14, decay: 0.95 },
      { freq: 1621.0, amp: 0.11, decay: 0.62 },
      { freq: 2436.0, amp: 0.05, decay: 0.34 },
    ];

    for (const part of partials) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(part.freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(part.amp, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + part.decay);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + part.decay + 0.04);
    }

    // Soft mallet strike transient (gentle filtered wood tap)
    const strike = audioCtx.createOscillator();
    const strikeGain = audioCtx.createGain();
    strike.type = 'triangle';
    strike.frequency.setValueAtTime(1180, now);
    strike.frequency.exponentialRampToValueAtTime(590, now + 0.04);

    strikeGain.gain.setValueAtTime(0.0001, now);
    strikeGain.gain.linearRampToValueAtTime(0.14, now + 0.004);
    strikeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    strike.connect(strikeGain);
    strikeGain.connect(masterGain);
    strike.start(now);
    strike.stop(now + 0.065);
  };

  const dispose = (): void => {
    disposed = true;
    if (masterGain && ctx) {
      try {
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(0.0001, now);
        masterGain.disconnect();
      } catch {
        // Ignore teardown errors
      }
    }
    if (ctx) {
      void ctx.close().catch(() => {
        // Ignore close errors
      });
    }
    ctx = null;
    masterGain = null;
  };

  return {
    playChime,
    dispose,
  };
}
