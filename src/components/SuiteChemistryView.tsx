import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { evaluateAllValidSuites, evaluateSuiteChemistry } from '../engine/chemistry';
import { getFeatureCorrelation, MECHANISM_BY_ID, MECHANISMS } from '../engine/mechanisms';
import type { ChemistryVerdict, MechanismId, MixedStereoFeatureKey } from '../engine/types';

interface SuiteChemistryViewProps {
  activeSuite: MechanismId[];
  onAuditionSuite: (members: MechanismId[]) => void;
}

type SuiteFilter = 'all' | 'high' | 'anti' | '2m' | '3m' | '4m';

const MATRIX_FEATURES: Array<{ key: MixedStereoFeatureKey; short: string }> = [
  { key: 'subEnergy', short: 'Sub' },
  { key: 'midEnergy', short: 'Mid' },
  { key: 'highEnergy', short: 'High' },
  { key: 'lRms', short: 'L RMS' },
  { key: 'phaseCorrelation', short: 'Phase ρ' },
  { key: 'stereoWidth', short: 'Width' },
  { key: 'spectralCentroid', short: 'Centr' },
  { key: 'spectralFlux', short: 'Flux' },
  { key: 'spectralFlatness', short: 'SFM' },
];

export function SuiteChemistryView({ activeSuite, onAuditionSuite }: SuiteChemistryViewProps) {
  const [builderSelection, setBuilderSelection] = useState<MechanismId[]>(
    activeSuite.length >= 2 && activeSuite.length <= 4
      ? activeSuite
      : ['isobaric-phase-field', 'lissajous-caustic-ribbon', 'fracture-lattice-caustics']
  );
  const [filter, setFilter] = useState<SuiteFilter>('all');

  const allSuites = useMemo(() => evaluateAllValidSuites(), []);
  const currentEval = useMemo(() => evaluateSuiteChemistry(builderSelection), [builderSelection]);

  const highCount = useMemo(
    () => allSuites.filter((s) => s.verdict === 'High-Chemistry Suite').length,
    [allSuites]
  );
  const antiCount = useMemo(
    () => allSuites.filter((s) => s.verdict === 'Clashing Anti-Pattern').length,
    [allSuites]
  );

  const filteredSuites = useMemo(() => {
    switch (filter) {
      case 'high':
        return allSuites.filter((s) => s.verdict === 'High-Chemistry Suite');
      case 'anti':
        return allSuites.filter((s) => s.verdict === 'Clashing Anti-Pattern' || s.verdict === 'Tense / Conditional');
      case '2m':
        return allSuites.filter((s) => s.members.length === 2);
      case '3m':
        return allSuites.filter((s) => s.members.length === 3);
      case '4m':
        return allSuites.filter((s) => s.members.length === 4);
      default:
        return allSuites;
    }
  }, [allSuites, filter]);

  const toggleBuilderMember = (id: MechanismId) => {
    setBuilderSelection((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  return (
    <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight text-[#E2E8F0] sm:text-3xl [text-wrap:balance]">
          Suite Chemistry Evaluator (2–4 Member Ensembles)
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Every valid 2 to 4 member combination ({allSuites.length} total) is scored against four explicit criteria:
          feature-driver correlation overlap, non-colliding spatial depth roles, slow-vs-fast timescale separation,
          and shared stroke/color grammar.
        </p>
      </div>

      {/* Top Row: Interactive Evaluator + Feature Correlation Matrix */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Interactive 2-4 Member Chemistry Workbench */}
        <section className="flex flex-col justify-between border border-[#1C2536] bg-[#0B0F17] p-5 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#1C2536] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#E2E8F0]">Interactive Suite Analyzer</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Toggle 2–4 mechanisms to inspect empirical chemistry and collision diagnostics.
                </p>
              </div>
              <div className="text-right">
                <div className="font-mono text-2xl font-semibold text-[#E2E8F0] tabular-nums">
                  {currentEval.score}
                  <span className="ml-1 text-xs font-normal text-slate-400">/ 100</span>
                </div>
                <div className={`text-xs font-medium ${verdictColor(currentEval.verdict)}`}>
                  {verdictGlyph(currentEval.verdict)} {currentEval.verdict}
                </div>
              </div>
            </div>

            {/* Selector Matrix */}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {MECHANISMS.map((m) => {
                const selected = builderSelection.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                      selected
                        ? 'border-sky-400/60 bg-[#111A29] text-slate-100'
                        : 'border-[#1C2536] bg-[#0D121D] text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleBuilderMember(m.id)}
                        className="h-3.5 w-3.5 accent-sky-400"
                      />
                      <span className="font-mono text-sky-400">{m.code}</span>
                      <span className="truncate font-medium">{m.shortName}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">Z{m.depthZ}</span>
                  </label>
                );
              })}
            </div>

            {/* 4 Criteria Breakdown */}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <CriteriaBar
                label="Feature Independence"
                score={currentEval.breakdown.featureIndependenceScore}
                detail={`Max driver r = ${currentEval.breakdown.maxFeatureCorrelation.toFixed(2)}`}
              />
              <CriteriaBar
                label="Depth & Layer Non-Collision"
                score={currentEval.breakdown.depthNonCollisionScore}
                detail={
                  currentEval.breakdown.depthCollisions.length === 0
                    ? 'Zero spatial occlusion'
                    : `${currentEval.breakdown.depthCollisions.length} collision warning(s)`
                }
              />
              <CriteriaBar
                label="Timescale Separation"
                score={currentEval.breakdown.timescaleSeparationScore}
                detail={`Release/Attack span ${currentEval.breakdown.timescaleSpanRatio}:1`}
              />
              <CriteriaBar
                label="Aesthetic & Line Grammar"
                score={currentEval.breakdown.grammarHarmonyScore}
                detail={`${builderSelection.length} member stroke/palette hierarchy`}
              />
            </div>

            {/* Strengths & Clashing Anti-Patterns */}
            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#1C2536] pt-4 sm:grid-cols-2">
              <div>
                <h3 className="text-xs font-medium text-emerald-400">Synergies & Strengths</h3>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {currentEval.strengths.length > 0 ? (
                    currentEval.strengths.map((s, idx) => <li key={idx}>· {s}</li>)
                  ) : (
                    <li className="text-slate-500">Select 2–4 complementary mechanisms to observe synergy.</li>
                  )}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-medium text-rose-400">Collisions & Anti-Patterns</h3>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {currentEval.antiPatterns.length > 0 ? (
                    currentEval.antiPatterns.map((a, idx) => <li key={idx}>· {a}</li>)
                  ) : (
                    <li className="text-slate-400">No layer collision or timescale anti-patterns detected.</li>
                  )}
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-end border-t border-[#1C2536] pt-4">
            <button
              type="button"
              disabled={builderSelection.length < 2}
              onClick={() => onAuditionSuite(builderSelection)}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-400 px-4 py-2 text-xs font-medium text-[#080B11] transition-colors hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>Audition Suite in Live Stage</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Empirical Stereo Feature Correlation Matrix */}
        <section className="border border-[#1C2536] bg-[#0B0F17] p-5 lg:col-span-5">
          <div className="border-b border-[#1C2536] pb-4">
            <h2 className="text-base font-semibold text-[#E2E8F0]">Mixed-Stereo Driver Correlation Matrix</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Empirical Pearson coupling (0.00–1.00) across mixed-stereo features. Drivers above r = 0.75 create synchronous pumping when assigned to overlapping layers.
            </p>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse font-mono text-[11px] tabular-nums">
              <thead>
                <tr>
                  <th className="p-1 text-left font-normal text-slate-500">Feature</th>
                  {MATRIX_FEATURES.map((f) => (
                    <th key={f.key} className="p-1 text-center font-normal text-slate-400">
                      {f.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATRIX_FEATURES.map((row) => (
                  <tr key={row.key}>
                    <th className="p-1 text-left font-normal text-slate-300 whitespace-nowrap">
                      {row.short}
                    </th>
                    {MATRIX_FEATURES.map((col) => {
                      const r = getFeatureCorrelation(row.key, col.key);
                      const isDiag = row.key === col.key;
                      const bg = isDiag
                        ? 'bg-[#172033] text-slate-400'
                        : r >= 0.75
                          ? 'bg-rose-500/25 text-rose-200'
                          : r >= 0.55
                            ? 'bg-amber-500/20 text-amber-200'
                            : r >= 0.35
                              ? 'bg-sky-500/15 text-sky-200'
                              : 'bg-[#0E1420] text-slate-500';
                      return (
                        <td
                          key={col.key}
                          className={`border border-[#080B11] p-1 text-center ${bg}`}
                          title={`${row.short} vs ${col.short}: r=${r.toFixed(2)}`}
                        >
                          {isDiag ? '1.0' : r.toFixed(2).slice(1)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-400 font-mono">
            <span>Low r &lt; 0.35 (Independent)</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">Mid 0.55–0.74</span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-300">High ≥ 0.75 (Coupled)</span>
          </div>
        </section>
      </div>

      {/* All 25 Valid 2–4 Member Suites Table */}
      <section className="mt-8 border border-[#1C2536] bg-[#0B0F17]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1C2536] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#E2E8F0]">
              Evaluated 2–4 Member Suites ({allSuites.length} Combinations)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {highCount} High-Chemistry Suites · {antiCount} Clashing Anti-Patterns across all 2–4 member permutations.
            </p>
          </div>

          {/* Functional Interactive Filter Segmented Control */}
          <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#1C2536] bg-[#080B11] p-1">
            {(
              [
                ['all', 'All 25'],
                ['high', `High Chemistry (${highCount})`],
                ['anti', 'Clashing & Tense'],
                ['2m', '2-Member'],
                ['3m', '3-Member'],
                ['4m', '4-Member'],
              ] as Array<[SuiteFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === key
                    ? 'bg-[#172133] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#1C2536] bg-[#0D121D] text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Suite Members</th>
                <th className="px-4 py-3 font-medium">Verdict</th>
                <th className="px-4 py-3 font-medium text-right">Score</th>
                <th className="px-4 py-3 font-medium text-right">Max Corr (r)</th>
                <th className="px-4 py-3 font-medium text-right">Timescale Span</th>
                <th className="px-4 py-3 font-medium">Primary Finding</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C2536]">
              {filteredSuites.map((suite) => {
                const memberText = suite.members
                  .map((id) => `${MECHANISM_BY_ID[id].code} ${MECHANISM_BY_ID[id].shortName}`)
                  .join(' · ');
                const primaryNote =
                  suite.antiPatterns[0] ?? suite.strengths[0] ?? 'Balanced multi-layer distribution.';
                return (
                  <tr
                    key={suite.suiteKey}
                    className="transition-colors hover:bg-[#101724]"
                  >
                    <td className="px-4 py-3 font-medium text-slate-200">{memberText}</td>
                    <td className={`px-4 py-3 whitespace-nowrap font-medium ${verdictColor(suite.verdict)}`}>
                      {verdictGlyph(suite.verdict)} {suite.verdict}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-100 tabular-nums">
                      {suite.score}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                      {suite.breakdown.maxFeatureCorrelation.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                      {suite.breakdown.timescaleSpanRatio}:1
                    </td>
                    <td className="max-w-md px-4 py-3 text-slate-400">{primaryNote}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onAuditionSuite(suite.members)}
                        className="rounded border border-[#243047] bg-[#0F1521] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:text-sky-200"
                      >
                        Audition
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function CriteriaBar({
  label,
  score,
  detail,
}: {
  label: string;
  score: number;
  detail: string;
}) {
  const tone =
    score >= 80 ? 'bg-emerald-400' : score >= 60 ? 'bg-sky-400' : 'bg-rose-400';

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-slate-200">{label}</span>
        <span className="font-mono text-xs font-semibold text-slate-100 tabular-nums">{score}/100</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full bg-[#1C2536]">
        <div className={`h-full ${tone}`} style={{ width: `${score}%` }} />
      </div>
      <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">{detail}</div>
    </div>
  );
}

function verdictColor(verdict: ChemistryVerdict): string {
  switch (verdict) {
    case 'High-Chemistry Suite':
      return 'text-emerald-400';
    case 'Balanced Ensemble':
      return 'text-sky-300';
    case 'Tense / Conditional':
      return 'text-amber-400';
    case 'Clashing Anti-Pattern':
      return 'text-rose-400';
  }
}

function verdictGlyph(verdict: ChemistryVerdict): string {
  switch (verdict) {
    case 'High-Chemistry Suite':
      return '●';
    case 'Balanced Ensemble':
      return '◐';
    case 'Tense / Conditional':
      return '▲';
    case 'Clashing Anti-Pattern':
      return '✖';
  }
}
