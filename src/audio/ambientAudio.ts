import { WeatherType } from '../style/palette';

export interface AmbientAudioState {
  rainEnabled: boolean;
  waterEnabled: boolean;
}

export interface AmbientAudioController {
  setRainEnabled: (enabled: boolean) => void;
  setWaterEnabled: (enabled: boolean) => void;
  setWeather: (weather: WeatherType) => void;
  setPaused: (paused: boolean) => void;
  getState: () => AmbientAudioState;
  dispose: () => void;
}

const FADE_SECONDS = 0.22; // 220ms smooth GainNode ramp (strictly within 150-300ms, zero pops)

function createPinkNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    // Paul Kellet's refined pink-noise filter for soft, natural rain timbre
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = pink * 0.045;
    }

    // Crossfade tail into head over 512 samples for seamless zero-click looping
    const fadeSamples = Math.min(512, Math.floor(length / 8));
    for (let i = 0; i < fadeSamples; i += 1) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      const headVal = data[i] ?? 0;
      const tailVal = data[tailIdx] ?? 0;
      data[tailIdx] = tailVal * (1 - t) + headVal * t;
    }
  }

  return buffer;
}

function createBrownNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 2.4;
    }

    const fadeSamples = Math.min(1024, Math.floor(length / 8));
    for (let i = 0; i < fadeSamples; i += 1) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      const headVal = data[i] ?? 0;
      const tailVal = data[tailIdx] ?? 0;
      data[tailIdx] = tailVal * (1 - t) + headVal * t;
    }
  }

  return buffer;
}

function rampGain(
  ctx: AudioContext,
  gainNode: GainNode,
  target: number,
  duration = FADE_SECONDS,
): void {
  const now = ctx.currentTime;
  const current = gainNode.gain.value;
  gainNode.gain.cancelScheduledValues(now);
  gainNode.gain.setValueAtTime(current, now);
  gainNode.gain.linearRampToValueAtTime(target, now + duration);
}

/**
 * Pure Web Audio API procedural Jiangnan white-noise synthesizer:
 * 1) 江南细雨声 (soft pink-noise drizzle + delicate roof-tile patter shimmer)
 * 2) 摇橹水声 (warm brown-noise canal lapping + slow rhythmic wooden-oar ripple modulation)
 * Strictly honors browser autoplay policy (lazy AudioContext + resume() on user interaction),
 * uses 220ms GainNode ramps to eliminate clicks/pops, and closes cleanly on dispose().
 */
export function createAmbientAudio(
  initialWeather: WeatherType,
): AmbientAudioController {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let rainGain: GainNode | null = null;
  let waterGain: GainNode | null = null;

  const sources: Array<AudioBufferSourceNode | OscillatorNode> = [];
  let rainEnabled = false;
  let waterEnabled = false;
  let currentWeather: WeatherType = initialWeather;
  let isPaused = false;
  let disposed = false;

  const ensureContext = (): AudioContext | null => {
    if (disposed) {
      return null;
    }
    if (ctx) {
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
    ctx = audioCtx;

    // Master bus
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(1.0, audioCtx.currentTime);
    master.connect(audioCtx.destination);
    masterGain = master;

    // ================= 1. 江南细雨声 (Jiangnan Drizzle) =================
    const rainBus = audioCtx.createGain();
    rainBus.gain.setValueAtTime(0, audioCtx.currentTime);
    rainBus.connect(master);
    rainGain = rainBus;

    const pinkBuffer = createPinkNoiseBuffer(audioCtx, 4.0);

    // Base silky drizzle bed
    const rainBedSource = audioCtx.createBufferSource();
    rainBedSource.buffer = pinkBuffer;
    rainBedSource.loop = true;

    const rainHighPass = audioCtx.createBiquadFilter();
    rainHighPass.type = 'highpass';
    rainHighPass.frequency.value = 340;

    const rainLowPass = audioCtx.createBiquadFilter();
    rainLowPass.type = 'lowpass';
    rainLowPass.frequency.value = 2150;
    rainLowPass.Q.value = 0.55;

    rainBedSource.connect(rainHighPass);
    rainHighPass.connect(rainLowPass);
    rainLowPass.connect(rainBus);
    rainBedSource.start();
    sources.push(rainBedSource);

    // Subtle high-register drizzle shimmer on grey tiles & lotus pads
    const rainShimmerSource = audioCtx.createBufferSource();
    rainShimmerSource.buffer = pinkBuffer;
    rainShimmerSource.loop = true;
    rainShimmerSource.loopStart = 1.3;

    const shimmerBand = audioCtx.createBiquadFilter();
    shimmerBand.type = 'bandpass';
    shimmerBand.frequency.value = 4400;
    shimmerBand.Q.value = 0.9;

    const shimmerGain = audioCtx.createGain();
    shimmerGain.gain.value = 0.18;

    const shimmerLfo = audioCtx.createOscillator();
    shimmerLfo.type = 'sine';
    shimmerLfo.frequency.value = 0.24;

    const shimmerLfoDepth = audioCtx.createGain();
    shimmerLfoDepth.gain.value = 0.06;

    shimmerLfo.connect(shimmerLfoDepth);
    shimmerLfoDepth.connect(shimmerGain.gain);

    rainShimmerSource.connect(shimmerBand);
    shimmerBand.connect(shimmerGain);
    shimmerGain.connect(rainBus);

    rainShimmerSource.start();
    shimmerLfo.start();
    sources.push(rainShimmerSource, shimmerLfo);

    // ================= 2. 摇橹水声 (Canal & Sculling Oar) =================
    const waterBus = audioCtx.createGain();
    waterBus.gain.setValueAtTime(0, audioCtx.currentTime);
    waterBus.connect(master);
    waterGain = waterBus;

    const brownBuffer = createBrownNoiseBuffer(audioCtx, 5.0);

    // Gentle canal water bed
    const waterBedSource = audioCtx.createBufferSource();
    waterBedSource.buffer = brownBuffer;
    waterBedSource.loop = true;

    const waterLowPass = audioCtx.createBiquadFilter();
    waterLowPass.type = 'lowpass';
    waterLowPass.frequency.value = 460;
    waterLowPass.Q.value = 0.65;

    const waterBedGain = audioCtx.createGain();
    waterBedGain.gain.value = 0.62;

    waterBedSource.connect(waterLowPass);
    waterLowPass.connect(waterBedGain);
    waterBedGain.connect(waterBus);
    waterBedSource.start();
    sources.push(waterBedSource);

    // Rhythmic wooden-oar ripple swirl (~4.5s gentle sculling stroke)
    const oarSource = audioCtx.createBufferSource();
    oarSource.buffer = pinkBuffer;
    oarSource.loop = true;
    oarSource.loopStart = 0.7;

    const oarBand = audioCtx.createBiquadFilter();
    oarBand.type = 'bandpass';
    oarBand.frequency.value = 390;
    oarBand.Q.value = 1.45;

    const oarGain = audioCtx.createGain();
    oarGain.gain.value = 0.24;

    const oarLfo = audioCtx.createOscillator();
    oarLfo.type = 'sine';
    oarLfo.frequency.value = 0.22;

    const oarAmpDepth = audioCtx.createGain();
    oarAmpDepth.gain.value = 0.16;

    const oarFreqDepth = audioCtx.createGain();
    oarFreqDepth.gain.value = 140;

    oarLfo.connect(oarAmpDepth);
    oarAmpDepth.connect(oarGain.gain);
    oarLfo.connect(oarFreqDepth);
    oarFreqDepth.connect(oarBand.frequency);

    oarSource.connect(oarBand);
    oarBand.connect(oarGain);
    oarGain.connect(waterBus);

    oarSource.start();
    oarLfo.start();
    sources.push(oarSource, oarLfo);

    return audioCtx;
  };

  const applyTargets = (): void => {
    if (!ctx || !masterGain || !rainGain || !waterGain || disposed) {
      return;
    }

    const masterTarget = isPaused ? 0 : 1.0;
    const rainTarget = rainEnabled
      ? currentWeather === 'rain'
        ? 0.28
        : 0.18
      : 0;
    const waterTarget = waterEnabled ? 0.28 : 0;

    rampGain(ctx, masterGain, masterTarget);
    rampGain(ctx, rainGain, rainTarget);
    rampGain(ctx, waterGain, waterTarget);
  };

  const resumeIfNeeded = (audioCtx: AudioContext): void => {
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {
        // Ignore autoplay rejection if triggered outside user gesture
      });
    }
  };

  const setRainEnabled = (enabled: boolean): void => {
    rainEnabled = enabled;
    if (enabled || ctx) {
      const audioCtx = ensureContext();
      if (audioCtx) {
        if (enabled) {
          resumeIfNeeded(audioCtx);
        }
        applyTargets();
      }
    }
  };

  const setWaterEnabled = (enabled: boolean): void => {
    waterEnabled = enabled;
    if (enabled || ctx) {
      const audioCtx = ensureContext();
      if (audioCtx) {
        if (enabled) {
          resumeIfNeeded(audioCtx);
        }
        applyTargets();
      }
    }
  };

  const setWeather = (weather: WeatherType): void => {
    currentWeather = weather;
    applyTargets();
  };

  const setPaused = (paused: boolean): void => {
    isPaused = paused;
    applyTargets();
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    rainEnabled = false;
    waterEnabled = false;

    const activeCtx = ctx;
    if (activeCtx) {
      if (masterGain) {
        try {
          rampGain(activeCtx, masterGain, 0, 0.05);
        } catch {
          // Context may already be closing
        }
      }
      for (const node of sources) {
        try {
          node.stop();
          node.disconnect();
        } catch {
          // Ignore already-stopped nodes
        }
      }
      sources.length = 0;

      try {
        masterGain?.disconnect();
        rainGain?.disconnect();
        waterGain?.disconnect();
      } catch {
        // Ignore disconnect errors during teardown
      }

      ctx = null;
      masterGain = null;
      rainGain = null;
      waterGain = null;

      void activeCtx.close().catch(() => {
        // Ignore close rejection
      });
    }
  };

  return {
    setRainEnabled,
    setWaterEnabled,
    setWeather,
    setPaused,
    getState: () => ({ rainEnabled, waterEnabled }),
    dispose,
  };
}
