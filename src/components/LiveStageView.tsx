import { useEffect, useMemo, useRef, useState } from 'react';
import { FlaskConical, RotateCcw, Upload } from 'lucide-react';
import type { MixedStereoAudioController } from '../engine/audioController';
import { StereoVisualizationRenderer, type CrosshairProbe } from '../engine/canvasRenderer';
import { evaluateSuiteChemistry } from '../engine/chemistry';
import {
  applyMutationTransform,
  createInitialMutationState,
  StereoRingBuffer,
} from '../engine/dsp';
import { MECHANISMS, STEREO_SOURCE_PRESETS } from '../engine/mechanisms';
import type {
  ExperimentRun,
  MechanismId,
  MixedStereoFrame,
  MutationConfig,
  StereoSourcePresetId,
} from '../engine/types';

interface LiveStageViewProps {
  audioController: MixedStereoAudioController;
  isAudioPlaying: boolean;
  experiments: ExperimentRun[];
  activeRunId: string;
  activeSuite: MechanismId[];
  mutationConfig: MutationConfig;
  sourcePreset: StereoSourcePresetId;
  uploadedFileName: string | null;
  onSelectExperiment: (run: ExperimentRun) => void;
  onToggleMechanism: (id: MechanismId) => void;
  onUpdateMutation: (next: MutationConfig) => void;
  onSelectSourcePreset: (preset: StereoSourcePresetId) => void;
  onUploadAudioFile: (file: File) => Promise<void>;
  onLogCurrentExperiment: () => ExperimentRun;
  onOpenExperimentLog: () => void;
}

const INITIAL_TELEMETRY: MixedStereoFrame = {
  timestampSec: 0,
  midRms: 0.42,
  sideRms: 0.28,
  stereoWidth: 0.4,
  panBalance: 0.0,
  phaseCorrelation: 0.62,
  subEnergy: 0.51,
  midEnergy: 0.44,
  highEnergy: 0.36,
  spectralCentroid: 0.48,
  spectralFlatness: 0.26,
  spectralFlux: 0.19,
  crestFactor: 0.41,
  lowMidTilt: -0.15,
  zeroCrossingRate: 0.31,
  lRms: 0.41,
  rRms: 0.43,
};

export function LiveStageView({
  audioController,
  isAudioPlaying,
  experiments,
  activeRunId,
  activeSuite,
  mutationConfig,
  sourcePreset,
  uploadedFileName,
  onSelectExperiment,
  onToggleMechanism,
  onUpdateMutation,
  onSelectSourcePreset,
  onUploadAudioFile,
  onLogCurrentExperiment,
  onOpenExperimentLog,
}: LiveStageViewProps) {
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<StereoVisualizationRenderer>(new StereoVisualizationRenderer());
  const ringBufferRef = useRef<StereoRingBuffer>(new StereoRingBuffer(240));
  const mutationStateRef = useRef(createInitialMutationState());
  const probeRef = useRef<CrosshairProbe>({ active: false, xNorm: 0.5, yNorm: 0.5 });

  // Store latest props in refs so the RAF loop never tears down the canvas on slider changes
  const suiteRef = useRef(activeSuite);
  const mutationRef = useRef(mutationConfig);
  suiteRef.current = activeSuite;
  mutationRef.current = mutationConfig;

  const latestFrameRef = useRef<MixedStereoFrame>(INITIAL_TELEMETRY);
  const [telemetry, setTelemetry] = useState<MixedStereoFrame>(INITIAL_TELEMETRY);
  const [lastLoggedRun, setLastLoggedRun] = useState<ExperimentRun | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const chemistry = useMemo(() => evaluateSuiteChemistry(activeSuite), [activeSuite]);

  useEffect(() => {
    const wrapper = stageWrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastPerfMs = performance.now();
    let lastRenderMs = 0;
    let elapsedSec = 0;
    let viewW = Math.max(320, wrapper.clientWidth || 800);
    let viewH = Math.max(240, wrapper.clientHeight || 520);

    const syncCanvasSize = () => {
      viewW = Math.max(320, Math.floor(wrapper.clientWidth));
      viewH = Math.max(240, Math.floor(wrapper.clientHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.floor(viewW * dpr);
      const targetH = Math.floor(viewH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncCanvasSize();
    const ro = new ResizeObserver(() => syncCanvasSize());
    ro.observe(wrapper);

    const tick = (nowMs: number) => {
      if (nowMs - lastRenderMs >= 32) {
        const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastPerfMs) / 1000));
        lastPerfMs = nowMs;
        lastRenderMs = nowMs;
        elapsedSec += dtSec;

        const rawFrame = audioController.sampleFrame(elapsedSec);
        ringBufferRef.current.push(rawFrame);

        const { frame: mutatedFrame, nextState } = applyMutationTransform(
          rawFrame,
          ringBufferRef.current,
          mutationRef.current,
          mutationStateRef.current
        );
        mutationStateRef.current = nextState;
        latestFrameRef.current = mutatedFrame;

        rendererRef.current.updateEnvelopes(mutatedFrame, dtSec);
        rendererRef.current.render(ctx, viewW, viewH, suiteRef.current, mutatedFrame, probeRef.current);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    // Gentle 6Hz telemetry UI update (avoids heavy React re-renders and keeps browser snappy)
    const telemetryInterval = window.setInterval(() => {
      setTelemetry({ ...latestFrameRef.current });
    }, 160);

    return () => {
      ro.disconnect();
      window.cancelAnimationFrame(rafId);
      window.clearInterval(telemetryInterval);
    };
  }, [audioController]);

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    probeRef.current = {
      active: true,
      xNorm: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      yNorm: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleCanvasLeave = () => {
    probeRef.current = { ...probeRef.current, active: false };
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      await onUploadAudioFile(file);
    } catch {
      setUploadError('Could not decode this audio file. Try stereo WAV, MP3, or OGG.');
    } finally {
      e.target.value = '';
    }
  };

  const handleLogRun = () => {
    const run = onLogCurrentExperiment();
    setLastLoggedRun(run);
  };

  const handleResetView = () => {
    rendererRef.current.reset();
    ringBufferRef.current.clear();
  };

  const verdictTone =
    chemistry.verdict === 'High-Chemistry Suite'
      ? 'text-emerald-400'
      : chemistry.verdict === 'Clashing Anti-Pattern'
        ? 'text-rose-400'
        : 'text-amber-400';

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:h-[calc(100vh-3.5rem)] lg:max-h-[calc(100vh-3.5rem)] lg:flex-none lg:flex-row lg:overflow-hidden">
      {/* Left Control & Parameter Column */}
      <aside className="w-full shrink-0 border-b border-[#1C2536] bg-[#0B0F17] lg:h-full lg:w-[348px] lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="flex flex-col divide-y divide-[#1C2536]">
          {/* 1. Experiment Presets */}
          <section className="p-3.5">
            <div className="mb-2 flex items-baseline justify-between">
              <label htmlFor="experiment-preset-select" className="text-xs font-medium text-slate-300">
                Loaded Experiment
              </label>
              <span className="font-mono text-xs text-slate-400 tabular-nums">{activeRunId}</span>
            </div>
            <select
              id="experiment-preset-select"
              value={activeRunId}
              onChange={(e) => {
                const found = experiments.find((r) => r.run_id === e.target.value);
                if (found) onSelectExperiment(found);
              }}
              className="w-full rounded-md border border-[#243047] bg-[#0F1521] px-3 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
            >
              {experiments.map((run) => (
                <option key={run.run_id} value={run.run_id}>
                  {run.run_id} — {run.title} ({run.quality_score}/100)
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              {experiments.find((r) => r.run_id === activeRunId)?.mutation_summary ?? 'Custom live workbench configuration'}
            </p>
          </section>

          {/* 2. Mixed Stereo Source */}
          <section className="p-3.5">
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-xs font-medium text-slate-300">Mixed Stereo Source</h2>
              <span className="font-mono text-[11px] text-slate-400">
                {isAudioPlaying ? 'Live L/R Bus' : 'Deterministic Sim'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STEREO_SOURCE_PRESETS.map((preset) => {
                const selected = sourcePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectSourcePreset(preset.id)}
                    className={`rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                      selected
                        ? 'border-sky-400/70 bg-sky-500/12 text-sky-100'
                        : 'border-[#1C2536] bg-[#0F1521] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="truncate font-medium">{preset.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      {preset.bpm} BPM
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload stereo audio file"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#243047] bg-[#0F1521] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-[#141C2B]"
              >
                <Upload className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span className="truncate">
                  {uploadedFileName ? `File: ${uploadedFileName}` : 'Load Stereo Audio File'}
                </span>
              </button>
            </div>
            {uploadError && <p className="mt-1.5 text-xs text-rose-400">{uploadError}</p>}
          </section>

          {/* 3. Active Suite Members (2-4 Mechanisms) */}
          <section className="p-3.5">
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="text-xs font-medium text-slate-300">
                Suite Members ({activeSuite.length}/5)
              </h2>
              <span className={`font-mono text-xs font-medium tabular-nums ${verdictTone}`}>
                {activeSuite.length >= 2 ? `Chemistry ${chemistry.score}/100` : 'Solo Mode'}
              </span>
            </div>
            <div className="space-y-1.5">
              {MECHANISMS.map((m) => {
                const checked = activeSuite.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-start justify-between gap-3 rounded-md border px-2.5 py-2 transition-colors ${
                      checked
                        ? 'border-sky-400/45 bg-[#111A29]'
                        : 'border-[#1C2536] bg-[#0D121D] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleMechanism(m.id)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-600 bg-[#080B11] accent-sky-400"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">
                          <span className="font-mono text-sky-400">{m.code}</span>{' '}
                          <span>{m.shortName}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                          {m.depthRole} · {m.envelope.attackMs}/{m.envelope.releaseMs}ms
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
            {activeSuite.length >= 2 && (
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                <span>Max r = {chemistry.breakdown.maxFeatureCorrelation.toFixed(2)}</span>
                <span>Span {chemistry.breakdown.timescaleSpanRatio}:1</span>
              </div>
            )}
          </section>

          {/* 4. Bold Mutation Engine */}
          <section className="p-4 space-y-3.5">
            <h2 className="text-xs font-medium text-slate-300">Bold Mutations</h2>

            {/* Inverted Envelope */}
            <div className="space-y-1.5">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-200">
                <span>Inverted Envelopes (Sub & Width)</span>
                <input
                  type="checkbox"
                  checked={mutationConfig.invertedEnvelope}
                  onChange={(e) =>
                    onUpdateMutation({ ...mutationConfig, invertedEnvelope: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-sky-400"
                />
              </label>
              {mutationConfig.invertedEnvelope && (
                <label className="flex cursor-pointer items-center justify-between gap-2 pl-3 text-[11px] text-slate-400">
                  <span>-48dB Silence Floor Gate</span>
                  <input
                    type="checkbox"
                    checked={mutationConfig.invertNoiseFloorGate}
                    onChange={(e) =>
                      onUpdateMutation({ ...mutationConfig, invertNoiseFloorGate: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-sky-400"
                  />
                </label>
              )}
            </div>

            {/* Lag-Delayed Stereo Channels */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="stereo-lag-slider" className="text-slate-200">
                  Lag-Delayed R Channel
                </label>
                <span className="font-mono text-sky-300 tabular-nums">
                  {mutationConfig.stereoLagMs} ms
                </span>
              </div>
              <input
                id="stereo-lag-slider"
                type="range"
                min={0}
                max={450}
                step={20}
                value={mutationConfig.stereoLagMs}
                onChange={(e) =>
                  onUpdateMutation({ ...mutationConfig, stereoLagMs: Number(e.target.value) })
                }
                className="lab-slider w-full"
              />
            </div>

            {/* Quantized Step Mappings */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="quantize-steps-slider" className="text-slate-200">
                  Quantized Step Detents
                </label>
                <span className="font-mono text-sky-300 tabular-nums">
                  {mutationConfig.quantizeSteps === 0 ? 'Continuous' : `${mutationConfig.quantizeSteps} levels`}
                </span>
              </div>
              <input
                id="quantize-steps-slider"
                type="range"
                min={0}
                max={12}
                step={2}
                value={mutationConfig.quantizeSteps}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateMutation({ ...mutationConfig, quantizeSteps: val === 2 ? 4 : val });
                }}
                className="lab-slider w-full"
              />
            </div>

            {/* Cross-Channel Swap */}
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-200">
              <span>Cross-Channel Swap (L↔R, Sub↔High)</span>
              <input
                type="checkbox"
                checked={mutationConfig.crossChannelSwap}
                onChange={(e) =>
                  onUpdateMutation({ ...mutationConfig, crossChannelSwap: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-amber-400"
              />
            </label>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleLogRun}
                disabled={activeSuite.length < 2}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-sky-400/50 bg-sky-500/15 px-4 py-2 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run & Log Experiment</span>
              </button>
              {lastLoggedRun && (
                <div className="mt-2 flex items-center justify-between text-[11px] text-emerald-400">
                  <span className="font-mono tabular-nums">
                    Logged {lastLoggedRun.run_id} ({lastLoggedRun.quality_score}/100)
                  </span>
                  <button
                    type="button"
                    onClick={onOpenExperimentLog}
                    className="underline hover:text-emerald-300"
                  >
                    Inspect JSONL
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </aside>

      {/* Main Viewport & Bottom Telemetry Tray */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col lg:h-full">
        {/* Calibrated Stage Header Strip (never overlaps canvas vernier rails) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#1C2536] bg-[#0B0F17] px-4 py-2 sm:px-5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs">
            <span className="font-mono font-medium text-slate-100 tabular-nums">{activeRunId}</span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-slate-300">
              {activeSuite.length} active {activeSuite.length === 1 ? 'mechanism' : 'mechanisms'}
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className={`font-medium ${activeSuite.length >= 2 ? verdictTone : 'text-slate-400'}`}>
              {activeSuite.length >= 2
                ? `${chemistry.verdict} (${chemistry.score}/100)`
                : 'Solo mechanism audition'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleResetView}
            aria-label="Reset envelope buffers"
            className="inline-flex items-center gap-1.5 rounded border border-[#1C2536] bg-[#0F1521] px-2.5 py-1 text-xs text-slate-300 whitespace-nowrap transition-colors hover:border-slate-500 hover:text-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Buffers</span>
          </button>
        </div>

        {/* Stage Canvas */}
        <div
          ref={stageWrapperRef}
          className="relative min-h-[380px] flex-1 overflow-hidden bg-[#080B11] lg:min-h-0"
        >
          <canvas
            ref={canvasRef}
            data-testid="stereo-stage-canvas"
            data-active-run={activeRunId}
            data-member-count={activeSuite.length}
            onMouseMove={handleCanvasMove}
            onMouseLeave={handleCanvasLeave}
            className="absolute inset-0 block h-full w-full cursor-crosshair"
          />
        </div>

        {/* Bottom Mixed-Stereo Feature Strip */}
        <section
          aria-label="Live mixed stereo feature telemetry"
          className="border-t border-[#1C2536] bg-[#0B0F17] px-4 py-3 sm:px-6"
        >
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-xs font-medium text-slate-300">
              Mixed Stereo Feature Bus (No Stem Separation)
            </h2>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              L {telemetry.lRms.toFixed(2)} / R {telemetry.rRms.toFixed(2)} · Lag {mutationConfig.stereoLagMs}ms
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4 lg:grid-cols-8">
            <FeatureCell label="Mid RMS" value={telemetry.midRms} format="unit" />
            <FeatureCell label="Stereo Width" value={telemetry.stereoWidth} format="unit" />
            <FeatureCell label="Phase ρ" value={telemetry.phaseCorrelation} format="signed" />
            <FeatureCell label="Pan L/R" value={telemetry.panBalance} format="signed" />
            <FeatureCell label="Sub 20-120" value={telemetry.subEnergy} format="unit" />
            <FeatureCell label="Centroid" value={telemetry.spectralCentroid} format="unit" />
            <FeatureCell label="Spectral Flux" value={telemetry.spectralFlux} format="unit" accent="amber" />
            <FeatureCell label="Flatness" value={telemetry.spectralFlatness} format="unit" />
          </div>
        </section>
      </main>
    </div>
  );
}

function FeatureCell({
  label,
  value,
  format,
  accent = 'cyan',
}: {
  label: string;
  value: number;
  format: 'unit' | 'signed';
  accent?: 'cyan' | 'amber';
}) {
  const norm = format === 'signed' ? (value + 1) * 0.5 : value;
  const pct = Math.max(0, Math.min(100, Math.round(norm * 100)));
  const barColor = accent === 'amber' ? 'bg-amber-400' : 'bg-sky-400';

  return (
    <div>
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-[11px] text-slate-400 truncate">{label}</span>
        <span className="font-mono text-xs font-medium text-slate-100 tabular-nums">
          {format === 'signed' && value > 0 ? `+${value.toFixed(2)}` : value.toFixed(2)}
        </span>
      </div>
      <div className="mt-1.5 h-1 w-full overflow-hidden bg-[#1C2536]">
        <div
          className={`h-full w-full origin-left ${barColor}`}
          style={{ transform: `scaleX(${(pct / 100).toFixed(3)})` }}
        />
      </div>
    </div>
  );
}
