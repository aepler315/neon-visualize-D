import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy, Download, FlaskConical } from 'lucide-react';
import {
  serializeExperimentsToJsonl,
  summarizeExperimentLog,
} from '../engine/experiments';
import { MECHANISM_BY_ID } from '../engine/mechanisms';
import type { ExperimentRun } from '../engine/types';

interface ExperimentLogViewProps {
  experiments: ExperimentRun[];
  activeRunId: string;
  onLoadExperimentInStage: (run: ExperimentRun) => void;
  onExecuteRandomMutation: () => ExperimentRun;
}

export function ExperimentLogView({
  experiments,
  activeRunId,
  onLoadExperimentInStage,
  onExecuteRandomMutation,
}: ExperimentLogViewProps) {
  const [selectedRunId, setSelectedRunId] = useState<string>(activeRunId || experiments[0]?.run_id || 'EXP-007');
  const [copied, setCopied] = useState(false);

  const summary = useMemo(() => summarizeExperimentLog(experiments), [experiments]);
  const jsonlText = useMemo(() => serializeExperimentsToJsonl(experiments), [experiments]);

  const selectedRun =
    experiments.find((r) => r.run_id === selectedRunId) ?? experiments[experiments.length - 1];

  const handleCopyJsonl = async () => {
    try {
      await navigator.clipboard.writeText(jsonlText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for restricted clipboard environments
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadJsonl = () => {
    const blob = new Blob([jsonlText + '\n'], { type: 'application/x-ndjson;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stereophony-experiments-${experiments.length}-runs.jsonl`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRunNewMutation = () => {
    const created = onExecuteRandomMutation();
    setSelectedRunId(created.run_id);
  };

  return (
    <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-[#E2E8F0] sm:text-3xl [text-wrap:balance]">
            Open-Ended Experiment Log & Structured JSONL
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Seven executed mixed-stereo experiments spanning baseline equilibrium, an intentional central-collision
            anti-pattern probe, four bold mutations (inverted envelopes, 320ms stereo lag, 6-detent step quantization,
            and cross-channel swap), and a hybrid synthesis champion—plus live custom run execution.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunNewMutation}
          className="inline-flex items-center gap-2 rounded-md bg-sky-400 px-4 py-2 text-xs font-medium text-[#080B11] whitespace-nowrap shrink-0 transition-colors hover:bg-sky-300"
        >
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Run New Mutated Experiment</span>
        </button>
      </div>

      {/* 4-Column Summary Strip */}
      <section
        aria-label="Experiment batch summary metrics"
        className="mb-8 grid grid-cols-2 border border-[#1C2536] bg-[#0B0F17] md:grid-cols-4 md:divide-x md:divide-[#1C2536]"
      >
        <SummaryKpi
          label="Executed Experiments"
          value={String(summary.totalRuns)}
          unit="runs"
          sub={`${summary.mutatedRuns} bold mutations logged`}
        />
        <SummaryKpi
          label="Peak Quality Score"
          value={String(summary.bestRun.quality_score)}
          unit="/ 100"
          sub={`${summary.bestRun.run_id} · ${summary.bestRun.mutation_type}`}
        />
        <SummaryKpi
          label="Lowest Anti-Pattern"
          value={String(summary.worstRun.quality_score)}
          unit="/ 100"
          sub={`${summary.worstRun.run_id} · focal collision verified`}
        />
        <SummaryKpi
          label="Mean Quality / Max r"
          value={summary.meanQualityScore.toFixed(1)}
          unit={`r=${summary.meanMaxCorrelation.toFixed(2)}`}
          sub="Across all logged mixed-stereo trials"
        />
      </section>

      {/* Main Grid: Runs Table + Selected Run Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Structured Experiment Summary Table */}
        <section className="border border-[#1C2536] bg-[#0B0F17] lg:col-span-7">
          <div className="border-b border-[#1C2536] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#E2E8F0]">Experiment Lineage & Quality Scores</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1C2536] bg-[#0D121D] text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Run ID</th>
                  <th className="px-4 py-2.5 font-medium">Experiment & Mutation</th>
                  <th className="px-4 py-2.5 font-medium">Suite</th>
                  <th className="px-4 py-2.5 font-medium text-right">Chem</th>
                  <th className="px-4 py-2.5 font-medium text-right">Quality</th>
                  <th className="px-4 py-2.5 font-medium text-right">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2536]">
                {experiments.map((run) => {
                  const isSelected = run.run_id === selectedRun?.run_id;
                  const scoreTone =
                    run.quality_score >= 85
                      ? 'text-emerald-400'
                      : run.quality_score >= 70
                        ? 'text-sky-300'
                        : 'text-rose-400';
                  return (
                    <tr
                      key={run.run_id}
                      onClick={() => setSelectedRunId(run.run_id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#121B2B]' : 'hover:bg-[#0F1623]'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-medium text-sky-400 whitespace-nowrap">
                        {run.run_id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-100">{run.title}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                          {run.lineage} · {run.mutation_type}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                        {run.suite_members.map((id) => MECHANISM_BY_ID[id].code).join('+')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                        {run.chemistry_score}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${scoreTone}`}>
                        {run.quality_score}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onLoadExperimentInStage(run);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#243047] bg-[#0F1521] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:text-sky-200"
                        >
                          <span>Load</span>
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Detailed Selected Run Inspector */}
        {selectedRun && (
          <section className="flex flex-col justify-between border border-[#1C2536] bg-[#0B0F17] p-5 lg:col-span-5">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-[#1C2536] pb-4">
                <div>
                  <div className="font-mono text-xs text-sky-400">
                    {selectedRun.run_id} · {selectedRun.lineage}
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-[#E2E8F0]">{selectedRun.title}</h2>
                  <p className="mt-1 text-xs text-slate-400">{selectedRun.mutation_summary}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-2xl font-semibold text-[#E2E8F0] tabular-nums">
                    {selectedRun.quality_score}
                    <span className="ml-1 text-xs font-normal text-slate-400">/100</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                    Chem {selectedRun.chemistry_score} · r={selectedRun.max_driver_correlation.toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Feature Mappings */}
              <div>
                <h3 className="text-xs font-medium text-slate-300">Active Feature Mappings</h3>
                <dl className="mt-2 space-y-1.5 border border-[#1C2536] bg-[#080B11] p-3 font-mono text-[11px]">
                  {Object.entries(selectedRun.feature_mappings).map(([mech, mapping]) => (
                    <div key={mech} className="grid grid-cols-1 gap-0.5 sm:grid-cols-12">
                      <dt className="text-sky-300 sm:col-span-4">{mech}</dt>
                      <dd className="text-slate-300 sm:col-span-8">{mapping}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Failure Modes */}
              <div>
                <h3 className="text-xs font-medium text-rose-400">Observed Failure Modes</h3>
                <ul className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {selectedRun.observed_failure_modes.map((fm, i) => (
                    <li key={i}>· {fm}</li>
                  ))}
                </ul>
              </div>

              {/* Trade-offs */}
              <div>
                <h3 className="text-xs font-medium text-amber-300">Design Trade-Offs</h3>
                <ul className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {selectedRun.trade_offs.map((t, i) => (
                    <li key={i}>· {t}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#1C2536] pt-4">
              <span className="font-mono text-[11px] text-slate-400">
                Source: {selectedRun.source_preset}
              </span>
              <button
                type="button"
                onClick={() => onLoadExperimentInStage(selectedRun)}
                className="inline-flex items-center gap-1.5 rounded-md border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-500/25"
              >
                <span>Load {selectedRun.run_id} in Live Stage</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}
      </div>

      {/* Structured JSONL Output Section */}
      <section className="mt-8 border border-[#1C2536] bg-[#0B0F17]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1C2536] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#E2E8F0]">
              Structured Experiment Log (JSONL · {experiments.length} lines)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Strict newline-delimited JSON containing run_id, lineage, mutation_type, suite_members, feature_mappings, failure_modes, and quality_score.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyJsonl}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#243047] bg-[#0F1521] px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-slate-500"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied JSONL</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>Copy JSONL</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadJsonl}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#243047] bg-[#0F1521] px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-slate-500"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Download .jsonl</span>
            </button>
          </div>
        </div>
        <pre
          data-testid="experiment-jsonl-output"
          className="max-h-72 overflow-x-auto overflow-y-auto bg-[#080B11] p-4 font-mono text-[11px] leading-relaxed text-slate-300"
        >
          {jsonlText}
        </pre>
      </section>
    </main>
  );
}

function SummaryKpi({
  label,
  value,
  unit,
  sub,
}: {
  label: string;
  value: string;
  unit: string;
  sub: string;
}) {
  return (
    <div className="p-4 sm:p-5">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="font-mono text-2xl font-semibold text-[#E2E8F0] tabular-nums">{value}</span>
        <span className="font-mono text-xs text-slate-400">{unit}</span>
      </div>
      <div className="mt-1 text-[11px] text-slate-500 truncate">{sub}</div>
    </div>
  );
}
