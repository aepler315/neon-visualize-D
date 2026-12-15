import { extractMixedStereoFeaturesFromBuffers, generateDeterministicStereoFrame } from './dsp';
import type { MixedStereoFrame, StereoSourcePresetId } from './types';

/**
 * Strictly mixed-stereo Web Audio controller.
 * Analyzes only the final stereo bus via ChannelSplitter(2) -> L/R AnalyserNodes (zero stem separation).
 */
export class MixedStereoAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private leftTime: Float32Array<ArrayBuffer> = new Float32Array(1024);
  private rightTime: Float32Array<ArrayBuffer> = new Float32Array(1024);
  private leftFreq: Float32Array<ArrayBuffer> = new Float32Array(512);
  private rightFreq: Float32Array<ArrayBuffer> = new Float32Array(512);
  private prevMixedMag: Float32Array | null = null;

  private isPlaying = false;
  private presetId: StereoSourcePresetId = 'sub-polyrhythm';
  private schedulerTimer: number | null = null;
  private stepIndex = 0;

  // Uploaded audio buffer playback
  private uploadedBuffer: AudioBuffer | null = null;
  private uploadedFileName: string | null = null;
  private fileSourceNode: AudioBufferSourceNode | null = null;

  // Ambient drone oscillators for choral-tape-drift
  private droneNodes: Array<{ osc: OscillatorNode; gain: GainNode }> = [];

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.65;

      const splitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserR = this.ctx.createAnalyser();
      this.analyserL.fftSize = 1024;
      this.analyserR.fftSize = 1024;
      this.analyserL.smoothingTimeConstant = 0.25;
      this.analyserR.smoothingTimeConstant = 0.25;

      this.masterGain.connect(splitter);
      splitter.connect(this.analyserL, 0);
      splitter.connect(this.analyserR, 1);
      this.masterGain.connect(this.ctx.destination);

      this.leftTime = new Float32Array(this.analyserL.fftSize);
      this.rightTime = new Float32Array(this.analyserR.fftSize);
      this.leftFreq = new Float32Array(this.analyserL.frequencyBinCount);
      this.rightFreq = new Float32Array(this.analyserR.frequencyBinCount);
    }
    return this.ctx;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getUploadedFileName(): string | null {
    return this.uploadedFileName;
  }

  public async loadAudioFile(file: File): Promise<string> {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    this.uploadedBuffer = await ctx.decodeAudioData(arrayBuffer);
    this.uploadedFileName = file.name;
    this.presetId = 'uploaded-file';
    if (this.isPlaying) {
      this.stopSources();
      this.startActiveSource();
    }
    return file.name;
  }

  public setPreset(presetId: StereoSourcePresetId): void {
    this.presetId = presetId;
    if (this.isPlaying) {
      this.stopSources();
      this.startActiveSource();
    }
  }

  public async start(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.isPlaying = true;
    this.stopSources();
    this.startActiveSource();
  }

  public stop(): void {
    this.isPlaying = false;
    this.stopSources();
  }

  private stopSources(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.fileSourceNode) {
      try {
        this.fileSourceNode.stop();
        this.fileSourceNode.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.fileSourceNode = null;
    }
    for (const d of this.droneNodes) {
      try {
        d.osc.stop();
        d.osc.disconnect();
        d.gain.disconnect();
      } catch {
        // Ignore stopped drone
      }
    }
    this.droneNodes = [];
  }

  private startActiveSource(): void {
    if (!this.ctx || !this.masterGain) return;

    if (this.presetId === 'uploaded-file' && this.uploadedBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.uploadedBuffer;
      src.loop = true;
      src.connect(this.masterGain);
      src.start();
      this.fileSourceNode = src;
      return;
    }

    this.stepIndex = 0;

    if (this.presetId === 'choral-tape-drift') {
      this.startChoralDriftDrones();
      this.schedulerTimer = window.setInterval(() => this.triggerChoralShimmer(), 900);
      return;
    }

    const bpm = this.presetId === 'breakbeat-acid' ? 134 : this.presetId === 'ambient-impulse' ? 64 : 122;
    const sixteenthMs = (60 / bpm / 4) * 1000;
    this.triggerSynthStep();
    this.schedulerTimer = window.setInterval(() => this.triggerSynthStep(), sixteenthMs);
  }

  private startChoralDriftDrones(): void {
    if (!this.ctx || !this.masterGain) return;
    const freqs = [110, 164.81, 220.4, 277.18, 329.2];
    const pans = [-0.75, 0.72, -0.35, 0.45, 0.0];

    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const panner = this.ctx.createStereoPanner();

      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freqs[i];
      filter.type = 'lowpass';
      filter.frequency.value = 640 + i * 180;
      gain.gain.value = i === 0 ? 0.22 : 0.09;
      panner.pan.value = pans[i];

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.masterGain);
      osc.start();
      this.droneNodes.push({ osc, gain });
    }
  }

  private triggerChoralShimmer(): void {
    if (!this.ctx || !this.masterGain || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    const pan = Math.sin(this.stepIndex * 0.7) * 0.85;
    this.stepIndex++;
    this.playTone(554.37 * (this.stepIndex % 2 === 0 ? 1 : 1.25), 'sine', 0.08, 0.85, pan, now);
  }

  private triggerSynthStep(): void {
    if (!this.ctx || !this.masterGain || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    const step = this.stepIndex % 16;
    this.stepIndex++;

    if (this.presetId === 'ambient-impulse') {
      if (step === 0 || step === 7) {
        const pan = step === 0 ? -0.78 : 0.78;
        this.playTone(step === 0 ? 523.25 : 659.25, 'sine', 0.2, 1.4, pan, now);
        this.playNoiseClick(0.08, 4800, pan, now);
      }
      if (step === 0) {
        this.playSubKick(52, 0.34, 0.55, now);
      }
      return;
    }

    if (this.presetId === 'breakbeat-acid') {
      if (step === 0 || step === 6 || step === 10) {
        this.playSubKick(58, 0.42, 0.22, now);
      }
      if (step === 4 || step === 12) {
        this.playNoiseClick(0.24, 1800, (step === 4 ? -0.35 : 0.35), now);
      }
      if (step % 2 === 1) {
        const pan = step % 4 === 1 ? -0.82 : 0.82;
        this.playNoiseClick(0.11, 7200, pan, now);
      }
      // Acid mid squelch
      const acidNotes = [110, 110, 146.8, 130.8, 110, 164.8, 146.8, 98];
      const freq = acidNotes[step % acidNotes.length];
      this.playTone(freq, 'sawtooth', 0.11, 0.14, Math.sin(step * 0.8) * 0.5, now, 400 + (step % 8) * 320);
      return;
    }

    // Default: sub-polyrhythm
    if (step % 4 === 0) {
      this.playSubKick(55, 0.45, 0.28, now);
    }
    // 3:2 polyrhythmic stereo metallic clicks
    if (step % 3 === 0) {
      const pan = (this.stepIndex % 2 === 0 ? -0.85 : 0.85);
      this.playNoiseClick(0.14, 6200, pan, now);
    }
    if (step % 4 === 2) {
      const pan = Math.sin(this.stepIndex * 0.45) * 0.65;
      this.playTone(220 + (step % 3) * 55, 'triangle', 0.12, 0.32, pan, now, 1100);
    }
  }

  private playSubKick(baseHz: number, gainPeak: number, durSec: number, startTime: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz * 2.4, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseHz, startTime + 0.06);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durSec);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + durSec + 0.02);
  }

  private playTone(
    freq: number,
    type: OscillatorType,
    gainPeak: number,
    durSec: number,
    pan: number,
    startTime: number,
    cutoffHz = 2200
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const panner = this.ctx.createStereoPanner();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durSec);
    panner.pan.setValueAtTime(pan, startTime);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + durSec + 0.03);
  }

  private playNoiseClick(gainPeak: number, centerHz: number, pan: number, startTime: number): void {
    if (!this.ctx || !this.masterGain) return;
    const dur = 0.075;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerHz, startTime);
    filter.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, startTime);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain);
    src.start(startTime);
  }

  /**
   * Samples current mixed-stereo frame: reads live L/R Web Audio analysers when playing,
   * or deterministic stereo simulation frames when paused/pre-gesture so the visual workbench is always responsive.
   */
  public sampleFrame(clockSec: number): MixedStereoFrame {
    if (this.isPlaying && this.ctx && this.analyserL && this.analyserR && this.ctx.state === 'running') {
      this.analyserL.getFloatTimeDomainData(this.leftTime);
      this.analyserR.getFloatTimeDomainData(this.rightTime);
      this.analyserL.getFloatFrequencyData(this.leftFreq);
      this.analyserR.getFloatFrequencyData(this.rightFreq);

      const { frame, mixedMag } = extractMixedStereoFeaturesFromBuffers(
        this.leftTime,
        this.rightTime,
        this.leftFreq,
        this.rightFreq,
        this.prevMixedMag,
        this.ctx.sampleRate,
        clockSec
      );
      this.prevMixedMag = mixedMag;
      return frame;
    }

    const fallbackPreset: StereoSourcePresetId =
      this.presetId === 'uploaded-file' ? 'sub-polyrhythm' : this.presetId;
    return generateDeterministicStereoFrame(clockSec, fallbackPreset);
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
