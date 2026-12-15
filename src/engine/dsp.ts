import type { MixedStereoFrame, MutationConfig, StereoSourcePresetId } from './types';

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function clampRange(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Authentic asymmetric exponential attack/release envelope follower.
 */
export function computeAREnvelope(
  current: number,
  target: number,
  dtSec: number,
  attackMs: number,
  releaseMs: number
): number {
  if (dtSec <= 0) return current;
  const tauSec = (target > current ? Math.max(1, attackMs) : Math.max(1, releaseMs)) / 1000;
  const alpha = 1 - Math.exp(-dtSec / tauSec);
  return current + (target - current) * alpha;
}

/**
 * Quantizes a 0..1 continuous signal onto N discrete architectural detents with hysteresis deadband.
 */
export function quantizeWithHysteresis(
  value: number,
  prevQuantized: number,
  steps: number,
  hysteresis: number
): number {
  if (steps <= 1) return clamp01(value);
  const clamped = clamp01(value);
  const stepSize = 1 / (steps - 1);
  const nearestIdx = Math.round(clamped / stepSize);
  const candidate = clamp01(nearestIdx * stepSize);

  if (Math.abs(clamped - prevQuantized) <= stepSize * 0.5 + hysteresis) {
    return clamp01(prevQuantized);
  }
  return candidate;
}

/**
 * Fixed-capacity stereo feature ring buffer supporting lag-delayed stereo channel mutations up to 4 seconds.
 */
export class StereoRingBuffer {
  private readonly capacity: number;
  private readonly frames: MixedStereoFrame[] = [];

  constructor(capacity = 240) {
    this.capacity = capacity;
  }

  push(frame: MixedStereoFrame): void {
    this.frames.push(frame);
    if (this.frames.length > this.capacity) {
      this.frames.shift();
    }
  }

  clear(): void {
    this.frames.length = 0;
  }

  size(): number {
    return this.frames.length;
  }

  /**
   * Retrieves the frame closest to `lagMs` milliseconds in the past (default 60fps nominal).
   */
  getDelayedFrame(lagMs: number, fallback: MixedStereoFrame): MixedStereoFrame {
    if (this.frames.length === 0 || lagMs <= 0) return fallback;
    const targetTime = fallback.timestampSec - lagMs / 1000;
    for (let i = this.frames.length - 1; i >= 0; i--) {
      if (this.frames[i].timestampSec <= targetTime) {
        return this.frames[i];
      }
    }
    return this.frames[0];
  }
}

export interface MutationRuntimeState {
  prevQuantizedMid: number;
  prevQuantizedFlatness: number;
  prevQuantizedSub: number;
  prevQuantizedWidth: number;
}

export function createInitialMutationState(): MutationRuntimeState {
  return {
    prevQuantizedMid: 0,
    prevQuantizedFlatness: 0,
    prevQuantizedSub: 0,
    prevQuantizedWidth: 0,
  };
}

/**
 * Applies bold experimental mutations (inverted envelopes, lag-delayed stereo channels,
 * quantized step mappings, cross-channel swaps) strictly on mixed stereo features.
 */
export function applyMutationTransform(
  raw: MixedStereoFrame,
  ringBuffer: StereoRingBuffer,
  config: MutationConfig,
  state: MutationRuntimeState
): { frame: MixedStereoFrame; nextState: MutationRuntimeState } {
  let frame: MixedStereoFrame = { ...raw };
  const nextState: MutationRuntimeState = { ...state };

  // 1. Lag-Delayed Stereo Channels: Right channel & phase derived from past ring-buffer frame
  if (config.stereoLagMs > 0) {
    const delayed = ringBuffer.getDelayedFrame(config.stereoLagMs, raw);
    const l = frame.lRms;
    const r = delayed.rRms;
    const sum = l + r + 1e-5;
    frame.rRms = r;
    frame.panBalance = clampRange((r - l) / sum, -1, 1);
    // Synthetic phase decorrelation increases when L and delayed R diverge
    const divergence = Math.abs(l - r);
    frame.phaseCorrelation = clampRange(
      raw.phaseCorrelation * 0.45 + delayed.phaseCorrelation * 0.25 - divergence * 0.9,
      -1,
      1
    );
    frame.stereoWidth = clamp01(Math.max(raw.stereoWidth, divergence * 1.45));
  }

  // 2. Cross-Channel Swap: L<->R polarity swap AND Sub<->High frequency role inversion
  if (config.crossChannelSwap) {
    const origL = frame.lRms;
    const origR = frame.rRms;
    frame.lRms = origR;
    frame.rRms = origL;
    frame.panBalance = -frame.panBalance;

    const origSub = frame.subEnergy;
    const origHigh = frame.highEnergy;
    frame.subEnergy = origHigh;
    frame.highEnergy = origSub;
    frame.lowMidTilt = -frame.lowMidTilt;
    // Sub transients bleed into flux when cross-swapped so kick hits shatter Voronoi shards
    frame.spectralFlux = clamp01(raw.spectralFlux * 0.55 + origSub * 0.58);
  }

  // 3. Inverted Envelopes: loud bass/width compresses space; quiet troughs bloom (optional -48dB gate)
  if (config.invertedEnvelope) {
    const signalActive = !config.invertNoiseFloorGate || raw.midRms > 0.035;
    if (signalActive) {
      frame.subEnergy = clamp01(1 - frame.subEnergy);
      frame.stereoWidth = clamp01(1 - frame.stereoWidth * 0.85);
    } else {
      // Noise floor gate prevents silence from blooming to full brightness
      frame.subEnergy = 0.08;
      frame.stereoWidth = 0.12;
    }
  }

  // 4. Quantized Step Mappings: snaps structural & midground envelopes to N discrete detents
  if (config.quantizeSteps >= 2) {
    const h = clampRange(config.quantizeHysteresis, 0.005, 0.15);
    frame.midEnergy = quantizeWithHysteresis(frame.midEnergy, state.prevQuantizedMid, config.quantizeSteps, h);
    frame.spectralFlatness = quantizeWithHysteresis(
      frame.spectralFlatness,
      state.prevQuantizedFlatness,
      config.quantizeSteps,
      h
    );
    frame.midRms = quantizeWithHysteresis(frame.midRms, state.prevQuantizedSub, config.quantizeSteps, h);

    nextState.prevQuantizedMid = frame.midEnergy;
    nextState.prevQuantizedFlatness = frame.spectralFlatness;
    nextState.prevQuantizedSub = frame.midRms;
    nextState.prevQuantizedWidth = frame.stereoWidth;
  }

  return { frame, nextState };
}

/**
 * Extracts all 16 mixed-stereo features directly from real Web Audio L/R time-domain & FFT arrays.
 * Strictly mixed stereo (L, R)—no stem separation.
 */
export function extractMixedStereoFeaturesFromBuffers(
  leftTime: Float32Array,
  rightTime: Float32Array,
  leftFreqDb: Float32Array,
  rightFreqDb: Float32Array,
  prevMixedMag: Float32Array | null,
  sampleRate: number,
  timestampSec: number
): { frame: MixedStereoFrame; mixedMag: Float32Array } {
  const n = Math.min(leftTime.length, rightTime.length);
  let sumL2 = 0;
  let sumR2 = 0;
  let sumMid2 = 0;
  let sumSide2 = 0;
  let sumLR = 0;
  let peak = 0;
  let zeroCrossings = 0;
  let prevMid = 0;

  for (let i = 0; i < n; i++) {
    const l = leftTime[i];
    const r = rightTime[i];
    const mid = 0.5 * (l + r);
    const side = 0.5 * (l - r);

    sumL2 += l * l;
    sumR2 += r * r;
    sumMid2 += mid * mid;
    sumSide2 += side * side;
    sumLR += l * r;

    const absMid = Math.abs(mid);
    if (absMid > peak) peak = absMid;
    if (i > 0 && ((prevMid < 0 && mid >= 0) || (prevMid >= 0 && mid < 0))) {
      zeroCrossings++;
    }
    prevMid = mid;
  }

  const lRms = clamp01(Math.sqrt(sumL2 / Math.max(1, n)) * 2.4);
  const rRms = clamp01(Math.sqrt(sumR2 / Math.max(1, n)) * 2.4);
  const midRms = clamp01(Math.sqrt(sumMid2 / Math.max(1, n)) * 2.4);
  const sideRms = clamp01(Math.sqrt(sumSide2 / Math.max(1, n)) * 2.8);

  const stereoWidth = clamp01(sideRms / (midRms + sideRms + 1e-4));
  const panBalance = clampRange((rRms - lRms) / (lRms + rRms + 1e-4), -1, 1);
  const denomCorr = Math.sqrt(sumL2 * sumR2) + 1e-6;
  const phaseCorrelation = clampRange(sumLR / denomCorr, -1, 1);

  const rawMidRms = Math.sqrt(sumMid2 / Math.max(1, n)) + 1e-5;
  const crestRatio = peak / rawMidRms;
  const crestFactor = clamp01((crestRatio - 1.2) / 5.5);
  const zeroCrossingRate = clamp01((zeroCrossings / Math.max(1, n)) * 4.5);

  // Mixed stereo frequency spectrum (average magnitude of L and R)
  const bins = Math.min(leftFreqDb.length, rightFreqDb.length);
  const mixedMag = new Float32Array(bins);
  const nyquist = sampleRate / 2;
  const hzPerBin = nyquist / Math.max(1, bins);

  let subSum = 0;
  let subCnt = 0;
  let midSum = 0;
  let midCnt = 0;
  let highSum = 0;
  let highCnt = 0;
  let weightedFreqSum = 0;
  let magSum = 0;
  let logMagSum = 0;
  let fluxSum = 0;

  for (let i = 1; i < bins; i++) {
    const dbL = leftFreqDb[i];
    const dbR = rightFreqDb[i];
    // Normalize -100dB..0dB into linear-like 0..1 energy
    const linL = clamp01((dbL + 95) / 85);
    const linR = clamp01((dbR + 95) / 85);
    const m = 0.5 * (linL + linR);
    mixedMag[i] = m;

    const hz = i * hzPerBin;
    if (hz >= 20 && hz <= 140) {
      subSum += m;
      subCnt++;
    } else if (hz >= 250 && hz <= 2000) {
      midSum += m;
      midCnt++;
    } else if (hz >= 4000 && hz <= 14000) {
      highSum += m;
      highCnt++;
    }

    weightedFreqSum += hz * m;
    magSum += m;
    logMagSum += Math.log(m + 1e-4);

    if (prevMixedMag && prevMixedMag.length === bins) {
      const diff = m - prevMixedMag[i];
      if (diff > 0) fluxSum += diff;
    }
  }

  const subEnergy = clamp01((subSum / Math.max(1, subCnt)) * 1.15);
  const midEnergy = clamp01((midSum / Math.max(1, midCnt)) * 1.25);
  const highEnergy = clamp01((highSum / Math.max(1, highCnt)) * 1.4);

  const centroidHz = magSum > 1e-4 ? weightedFreqSum / magSum : 0;
  const spectralCentroid = clamp01(Math.log2(Math.max(60, centroidHz) / 60) / Math.log2(12000 / 60));

  const arithMean = magSum / Math.max(1, bins - 1) + 1e-4;
  const geomMean = Math.exp(logMagSum / Math.max(1, bins - 1));
  const spectralFlatness = clamp01(geomMean / arithMean);

  const spectralFlux = clamp01((fluxSum / Math.max(1, bins * 0.08)) * 1.8);
  const lowMidTilt = clampRange((highEnergy - subEnergy) * 1.3, -1, 1);

  return {
    frame: {
      timestampSec,
      midRms,
      sideRms,
      stereoWidth,
      panBalance,
      phaseCorrelation,
      subEnergy,
      midEnergy,
      highEnergy,
      spectralCentroid,
      spectralFlatness,
      spectralFlux,
      crestFactor,
      lowMidTilt,
      zeroCrossingRate,
      lRms,
      rRms,
    },
    mixedMag,
  };
}

/**
 * Deterministic mixed-stereo acoustic signal simulator used for live visual preview
 * when Web Audio is muted/suspended or during deterministic batch experiment execution.
 */
export function generateDeterministicStereoFrame(
  tSec: number,
  presetId: StereoSourcePresetId
): MixedStereoFrame {
  if (presetId === 'choral-tape-drift') {
    const slowA = 0.5 + 0.5 * Math.sin(tSec * 0.42);
    const slowB = 0.5 + 0.5 * Math.sin(tSec * 0.27 + 1.4);
    const driftL = 0.42 + 0.34 * Math.sin(tSec * 0.65) + 0.1 * Math.sin(tSec * 1.9);
    const driftR = 0.42 + 0.34 * Math.sin(tSec * 0.61 + 1.15) + 0.1 * Math.cos(tSec * 1.7);
    const shimmer = Math.pow(0.5 + 0.5 * Math.sin(tSec * 1.15 + 0.4), 3);
    const subEnergy = clamp01(0.28 + 0.48 * slowA);
    const midEnergy = clamp01(0.36 + 0.44 * slowB);
    const highEnergy = clamp01(0.12 + 0.52 * shimmer);
    const lRms = clamp01(driftL);
    const rRms = clamp01(driftR);
    const midRms = clamp01(0.5 * (lRms + rRms));
    const sideRms = clamp01(0.32 + 0.42 * Math.abs(Math.sin(tSec * 0.35 + 0.6)));
    const stereoWidth = clamp01(sideRms / (midRms + sideRms + 1e-4));
    const phaseCorrelation = clampRange(0.25 + 0.55 * Math.cos(tSec * 0.52), -1, 1);
    const swellPulse = Math.pow(Math.max(0, Math.sin(tSec * 0.85)), 12);
    return {
      timestampSec: tSec,
      midRms,
      sideRms,
      stereoWidth,
      panBalance: clampRange((rRms - lRms) / (lRms + rRms + 1e-4), -1, 1),
      phaseCorrelation,
      subEnergy,
      midEnergy,
      highEnergy,
      spectralCentroid: clamp01(0.28 + 0.42 * shimmer + 0.12 * slowB),
      spectralFlatness: clamp01(0.16 + 0.24 * shimmer),
      spectralFlux: clamp01(0.06 + 0.42 * swellPulse),
      crestFactor: clamp01(0.22 + 0.35 * swellPulse),
      lowMidTilt: clampRange(highEnergy - subEnergy, -1, 1),
      zeroCrossingRate: clamp01(0.18 + 0.36 * highEnergy),
      lRms,
      rRms,
    };
  }

  if (presetId === 'breakbeat-acid') {
    const beatHz = 134 / 60;
    const phase = (tSec * beatHz) % 4;
    const kickEnv = Math.exp(-((phase % 1) * 7.5)) + 0.65 * Math.exp(-(((phase + 0.25) % 2) * 11));
    const snareHit = phase > 1 && phase < 1.35 ? Math.exp(-((phase - 1) * 14)) : phase > 3 && phase < 3.35 ? Math.exp(-((phase - 3) * 14)) : 0;
    const hatTick = Math.exp(-(((tSec * beatHz * 4) % 1) * 18));
    const acidSweep = 0.5 + 0.5 * Math.sin(tSec * 1.65);
    const pingPong = Math.sin(tSec * beatHz * Math.PI * 1.5);

    const subEnergy = clamp01(kickEnv * 0.92);
    const midEnergy = clamp01(0.32 + 0.52 * acidSweep + 0.35 * snareHit);
    const highEnergy = clamp01(0.18 + 0.62 * hatTick + 0.48 * snareHit);
    const lRms = clamp01(0.25 + 0.45 * subEnergy + Math.max(0, -pingPong) * 0.38 * highEnergy + 0.25 * midEnergy);
    const rRms = clamp01(0.25 + 0.45 * subEnergy + Math.max(0, pingPong) * 0.38 * highEnergy + 0.25 * midEnergy);
    const midRms = clamp01(0.5 * (lRms + rRms));
    const sideRms = clamp01(Math.abs(pingPong) * 0.48 * (0.4 + highEnergy));

    return {
      timestampSec: tSec,
      midRms,
      sideRms,
      stereoWidth: clamp01(sideRms / (midRms + sideRms + 1e-4)),
      panBalance: clampRange((rRms - lRms) / (lRms + rRms + 1e-4), -1, 1),
      phaseCorrelation: clampRange(0.72 - Math.abs(pingPong) * 0.62 * highEnergy, -1, 1),
      subEnergy,
      midEnergy,
      highEnergy,
      spectralCentroid: clamp01(0.22 + 0.58 * acidSweep + 0.18 * hatTick),
      spectralFlatness: clamp01(0.24 + 0.54 * snareHit + 0.28 * hatTick),
      spectralFlux: clamp01(0.55 * snareHit + 0.48 * Math.pow(hatTick, 2) + 0.35 * Math.pow(kickEnv, 3)),
      crestFactor: clamp01(0.32 + 0.58 * Math.max(snareHit, hatTick)),
      lowMidTilt: clampRange((highEnergy - subEnergy) * 1.2, -1, 1),
      zeroCrossingRate: clamp01(0.25 + 0.62 * (0.5 * hatTick + 0.5 * snareHit)),
      lRms,
      rRms,
    };
  }

  if (presetId === 'ambient-impulse') {
    const cycle = tSec % 3.2;
    const bell1 = Math.exp(-cycle * 2.4);
    const cycle2 = (tSec + 1.45) % 4.1;
    const bell2 = Math.exp(-cycle2 * 2.9);
    const impulsePeak = Math.max(Math.exp(-cycle * 26), Math.exp(-cycle2 * 26));
    const roomSwell = 0.5 + 0.5 * Math.sin(tSec * 0.31);

    const lRms = clamp01(0.08 + 0.65 * bell1 + 0.18 * roomSwell);
    const rRms = clamp01(0.08 + 0.65 * bell2 + 0.18 * roomSwell);
    const midRms = clamp01(0.5 * (lRms + rRms));
    const sideRms = clamp01(0.14 + 0.58 * Math.abs(bell1 - bell2) + 0.18 * roomSwell);
    const subEnergy = clamp01(0.1 + 0.52 * roomSwell);
    const midEnergy = clamp01(0.12 + 0.58 * Math.max(bell1, bell2));
    const highEnergy = clamp01(0.08 + 0.72 * impulsePeak + 0.22 * Math.max(bell1, bell2));

    return {
      timestampSec: tSec,
      midRms,
      sideRms,
      stereoWidth: clamp01(sideRms / (midRms + sideRms + 1e-4)),
      panBalance: clampRange((rRms - lRms) / (lRms + rRms + 1e-4), -1, 1),
      phaseCorrelation: clampRange(0.45 - 0.85 * Math.abs(bell1 - bell2), -1, 1),
      subEnergy,
      midEnergy,
      highEnergy,
      spectralCentroid: clamp01(0.32 + 0.52 * impulsePeak + 0.18 * Math.max(bell1, bell2)),
      spectralFlatness: clamp01(0.14 + 0.45 * impulsePeak),
      spectralFlux: clamp01(0.88 * impulsePeak),
      crestFactor: clamp01(0.18 + 0.76 * impulsePeak),
      lowMidTilt: clampRange(highEnergy - subEnergy, -1, 1),
      zeroCrossingRate: clamp01(0.12 + 0.58 * impulsePeak),
      lRms,
      rRms,
    };
  }

  // Default: 'sub-polyrhythm' (122 BPM polyrhythmic sub + stereo metallic clicks + resonant formant)
  const beatHz = 122 / 60;
  const subBeat = (tSec * beatHz) % 1;
  const polyClick = (tSec * beatHz * 1.5) % 1; // 3:2 polyrhythm
  const microClick = (tSec * beatHz * 3) % 1;

  const kick = Math.exp(-subBeat * 7.2);
  const clickEnv = Math.exp(-polyClick * 19);
  const microEnv = Math.exp(-microClick * 24);
  const panOsc = Math.sin(tSec * beatHz * Math.PI * 0.75);
  const formant = 0.5 + 0.5 * Math.sin(tSec * 0.92 + Math.sin(tSec * 0.37));

  const subEnergy = clamp01(0.16 + 0.8 * kick);
  const midEnergy = clamp01(0.24 + 0.55 * formant + 0.18 * kick);
  const highEnergy = clamp01(0.12 + 0.68 * clickEnv + 0.35 * microEnv);

  const lRms = clamp01(0.22 + 0.44 * subEnergy + 0.24 * midEnergy + Math.max(0, -panOsc) * 0.42 * clickEnv);
  const rRms = clamp01(0.22 + 0.44 * subEnergy + 0.24 * midEnergy + Math.max(0, panOsc) * 0.42 * clickEnv);
  const midRms = clamp01(0.5 * (lRms + rRms));
  const sideRms = clamp01(0.18 + 0.52 * Math.abs(panOsc) * (0.35 + clickEnv) + 0.15 * formant);

  return {
    timestampSec: tSec,
    midRms,
    sideRms,
    stereoWidth: clamp01(sideRms / (midRms + sideRms + 1e-4)),
    panBalance: clampRange((rRms - lRms) / (lRms + rRms + 1e-4), -1, 1),
    phaseCorrelation: clampRange(0.82 - 0.95 * Math.abs(panOsc) * (0.25 + 0.75 * clickEnv), -1, 1),
    subEnergy,
    midEnergy,
    highEnergy,
    spectralCentroid: clamp01(0.24 + 0.44 * formant + 0.28 * clickEnv),
    spectralFlatness: clamp01(0.18 + 0.58 * clickEnv + 0.2 * microEnv),
    spectralFlux: clamp01(0.62 * Math.pow(clickEnv, 1.6) + 0.42 * Math.pow(microEnv, 2) + 0.28 * Math.pow(kick, 3)),
    crestFactor: clamp01(0.26 + 0.62 * Math.max(clickEnv, microEnv)),
    lowMidTilt: clampRange((highEnergy - subEnergy) * 1.1, -1, 1),
    zeroCrossingRate: clamp01(0.18 + 0.64 * clickEnv + 0.18 * microEnv),
    lRms,
    rRms,
  };
}
