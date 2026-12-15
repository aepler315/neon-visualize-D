import { useEffect, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { StereoVisualizationRenderer } from '../engine/canvasRenderer';
import { generateDeterministicStereoFrame } from '../engine/dsp';
import { FEATURE_LABELS, MECHANISMS } from '../engine/mechanisms';
import type { MechanismId, MechanismSpec } from '../engine/types';

interface MechanismsViewProps {
  onAuditionSolo: (id: MechanismId) => void;
}

export function MechanismsView({ onAuditionSolo }: MechanismsViewProps) {
  return (
    <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight text-[#E2E8F0] sm:text-3xl [text-wrap:balance]">
          Five Non-Generic Mixed-Stereo Visualization Mechanisms
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Each mechanism derives exclusively from mixed stereo left/right audio features without stem separation.
          Every design occupies a distinct depth role, smoothing timescale, and drafting-line primitive—excluding
          generic spectrum bars and plain radial waveforms.
        </p>
      </div>

      <div className="space-y-6">
        {MECHANISMS.map((mech) => (
          <MechanismCard key={mech.id} spec={mech} onAuditionSolo={onAuditionSolo} />
        ))}
      </div>
    </main>
  );
}

function MechanismCard({
  spec,
  onAuditionSolo,
}: {
  spec: MechanismSpec;
  onAuditionSolo: (id: MechanismId) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controlsRef = useRef<{ start: () => void; stop: () => void } | null>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderer = new StereoVisualizationRenderer();
    let rafId = 0;
    let running = false;
    let lastDrawMs = 0;
    let tSec = 1.65;
    let viewW = Math.max(240, wrapper.clientWidth || 320);
    let viewH = Math.max(160, wrapper.clientHeight || 210);

    // Pre-warm envelopes over 45 simulated frames so every mechanism displays peak iconic geometry immediately
    for (let i = 0; i < 45; i++) {
      const f = generateDeterministicStereoFrame(i / 30, 'sub-polyrhythm');
      renderer.updateEnvelopes(f, 1 / 30);
    }

    const drawCurrent = () => {
      const frame = generateDeterministicStereoFrame(tSec, 'sub-polyrhythm');
      renderer.updateEnvelopes(frame, 0.05);
      renderer.render(ctx, viewW, viewH, [spec.id], frame, {
        active: false,
        xNorm: 0.5,
        yNorm: 0.5,
      });
    };

    const syncSize = () => {
      viewW = Math.max(240, Math.floor(wrapper.clientWidth));
      viewH = Math.max(160, Math.floor(wrapper.clientHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCurrent();
    };

    syncSize();
    const ro = new ResizeObserver(() => syncSize());
    ro.observe(wrapper);

    const renderFrame = (nowMs: number) => {
      if (!running) return;
      if (nowMs - lastDrawMs >= 50) {
        lastDrawMs = nowMs;
        tSec += 0.05;
        drawCurrent();
      }
      rafId = window.requestAnimationFrame(renderFrame);
    };

    controlsRef.current = {
      start: () => {
        if (running) return;
        running = true;
        rafId = window.requestAnimationFrame(renderFrame);
      },
      stop: () => {
        running = false;
        window.cancelAnimationFrame(rafId);
      },
    };

    return () => {
      running = false;
      controlsRef.current = null;
      ro.disconnect();
      window.cancelAnimationFrame(rafId);
    };
  }, [spec.id]);

  return (
    <article
      onMouseEnter={() => controlsRef.current?.start()}
      onMouseLeave={() => controlsRef.current?.stop()}
      className="grid grid-cols-1 border border-[#1C2536] bg-[#0B0F17] lg:grid-cols-12"
    >
      {/* Live procedural preview */}
      <div
        ref={wrapperRef}
        className="relative min-h-[210px] overflow-hidden border-b border-[#1C2536] bg-[#080B11] lg:col-span-4 lg:border-r lg:border-b-0"
      >
        <canvas
          ref={canvasRef}
          aria-label={`Live visual schematic for ${spec.name}`}
          className="absolute inset-0 block h-full w-full"
        />
        <div className="pointer-events-none absolute bottom-3 left-3 font-mono text-[11px] text-slate-400">
          Z-Plane {spec.depthZ} · {spec.spatialFootprint}
        </div>
      </div>

      {/* Technical specification */}
      <div className="flex flex-col justify-between p-5 lg:col-span-8 lg:p-6">
        <div>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="font-mono text-xs text-slate-400">
                <span className="text-sky-400">{spec.code}</span>
                <span aria-hidden="true"> · </span>
                <span>{spec.depthRole}</span>
                <span aria-hidden="true"> · </span>
                <span>{spec.timescale}</span>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">
                  AR {spec.envelope.attackMs}ms / {spec.envelope.releaseMs}ms
                </span>
              </div>
              <h2 className="mt-1.5 text-lg font-semibold text-[#E2E8F0]">{spec.name}</h2>
              <p className="mt-1 text-sm text-slate-400">{spec.tagline}</p>
            </div>

            <button
              type="button"
              onClick={() => onAuditionSolo(spec.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#243047] bg-[#0F1521] px-3.5 py-2 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:border-sky-400/60 hover:text-sky-200"
            >
              <span>Audition {spec.code} Solo</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-5 border-t border-[#1C2536] pt-4 md:grid-cols-2">
            {/* Exact Mixed-Audio Inputs */}
            <div>
              <h3 className="text-xs font-medium text-slate-300">Mixed-Stereo Audio Inputs</h3>
              <dl className="mt-2 space-y-2">
                {spec.inputs.map((inputKey) => {
                  const meta = FEATURE_LABELS[inputKey];
                  return (
                    <div key={inputKey} className="text-xs leading-relaxed">
                      <dt className="inline font-mono text-sky-300">{meta.label}</dt>
                      <span className="font-mono text-[11px] text-slate-500"> ({meta.range})</span>
                      <dd className="text-slate-400">{spec.inputDescriptions[inputKey]}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>

            {/* Smoothing & Visual Primitives */}
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-medium text-slate-300">Smoothing & Envelope Behavior</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{spec.envelope.behavior}</p>
              </div>
              <div>
                <h3 className="text-xs font-medium text-slate-300">Visual Primitives & Line Grammar</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{spec.visualPrimitives}</p>
                <div className="mt-2 font-mono text-[11px] text-slate-400 tabular-nums">
                  Stroke {spec.lineGrammar.strokeMinPx.toFixed(2)}–{spec.lineGrammar.strokeMaxPx.toFixed(2)}px · Motif {spec.lineGrammar.motif} · Channel {spec.lineGrammar.paletteChannel}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
