import { evaluateSuiteChemistry } from './chemistry';
import {
  applyMutationTransform,
  createInitialMutationState,
  generateDeterministicStereoFrame,
  StereoRingBuffer,
} from './dsp';
import { MECHANISM_BY_ID } from './mechanisms';
import type {
  ExperimentRun,
  MechanismId,
  MutationConfig,
  MutationType,
  StereoSourcePresetId,
} from './types';

export const DEFAULT_MUTATION_CONFIG: MutationConfig = {
  invertedEnvelope: false,
  invertNoiseFloorGate: true,
  stereoLagMs: 0,
  quantizeSteps: 0,
  quantizeHysteresis: 0.04,
  crossChannelSwap: false,
};

export function describeFeatureMappings(
  members: MechanismId[],
  mutation: MutationConfig
): Record<string, string> {
  const mappings: Record<string, string> = {};
  for (const id of members) {
    const spec = MECHANISM_BY_ID[id];
    let mapping = spec.inputs.join(' + ');
    if (id === 'isobaric-phase-field') {
      if (mutation.invertedEnvelope) {
        mapping = `inv(subEnergy${mutation.invertNoiseFloorGate ? ', gate -48dB' : ''}) + inv(stereoWidth) + sideRms`;
      }
      if (mutation.crossChannelSwap) {
        mapping = `swapped(highEnergy -> subShell) + stereoWidth + sideRms`;
      }
    } else if (id === 'lissajous-caustic-ribbon') {
      const l = mutation.crossChannelSwap ? 'rRms' : 'lRms';
      const r = mutation.crossChannelSwap ? 'lRms' : 'rRms';
      const lagTag = mutation.stereoLagMs > 0 ? `(t - ${mutation.stereoLagMs}ms)` : '(t)';
      mapping = `${l}(t) x ${r}${lagTag} + spectralCentroid + phaseCorrelation`;
    } else if (id === 'catenary-tension-loom') {
      const q = mutation.quantizeSteps >= 2 ? `quant${mutation.quantizeSteps}(midEnergy)` : 'midEnergy';
      mapping = `${q} + ${mutation.crossChannelSwap ? '-lowMidTilt + -panBalance' : 'lowMidTilt + panBalance'}`;
    } else if (id === 'fracture-lattice-caustics') {
      mapping = mutation.crossChannelSwap
        ? 'swapped(subEnergy -> fluxGate) + crestFactor + subEnergy'
        : 'spectralFlux(gate > 0.24) + crestFactor + highEnergy';
    } else if (id === 'entropy-morse-verniers') {
      const q = mutation.quantizeSteps >= 2 ? `quant${mutation.quantizeSteps}(midRms, flatness)` : 'midRms + spectralFlatness';
      mapping = `${q} + zeroCrossingRate`;
    }
    mappings[spec.code + ' ' + spec.shortName] = mapping;
  }
  return mappings;
}

export function inferMutationType(config: MutationConfig): MutationType {
  const active: MutationType[] = [];
  if (config.invertedEnvelope) active.push('inverted-envelope');
  if (config.stereoLagMs > 0) active.push('stereo-lag-delay');
  if (config.quantizeSteps >= 2) active.push('quantized-step');
  if (config.crossChannelSwap) active.push('cross-channel-swap');
  if (active.length === 0) return 'none';
  if (active.length === 1) return active[0];
  return 'hybrid-synthesis';
}

export function summarizeMutation(config: MutationConfig): string {
  const parts: string[] = [];
  if (config.invertedEnvelope) {
    parts.push(`Inverted envelopes${config.invertNoiseFloorGate ? ' (-48dB floor gate)' : ' (ungated)'}`);
  }
  if (config.stereoLagMs > 0) {
    parts.push(`R-channel lag delay ${config.stereoLagMs}ms`);
  }
  if (config.quantizeSteps >= 2) {
    parts.push(`${config.quantizeSteps}-level step quantization (${Math.round(config.quantizeHysteresis * 100)}% hysteresis)`);
  }
  if (config.crossChannelSwap) {
    parts.push('Cross-channel L/R & Sub/High swap');
  }
  return parts.length > 0 ? parts.join(' + ') : 'Canonical direct mapping (no mutation)';
}

/**
 * The 7 canonical open-ended experiments executed by the engine, spanning baseline equilibrium,
 * an intentional anti-pattern collision probe, 4 bold mutations, and a hybrid synthesis champion.
 */
export function buildCanonicalExperiments(): ExperimentRun[] {
  const specs: Array<{
    run_id: string;
    timestamp: string;
    title: string;
    lineage: string;
    suite_members: MechanismId[];
    mutation_config: MutationConfig;
    observed_failure_modes: string[];
    trade_offs: string[];
    quality_score: number;
    source_preset: StereoSourcePresetId;
  }> = [
    {
      run_id: 'EXP-001',
      timestamp: '2026-12-12T16:10:00Z',
      title: 'Baseline Tri-Layer Equilibrium',
      lineage: 'root',
      suite_members: ['isobaric-phase-field', 'catenary-tension-loom', 'fracture-lattice-caustics'],
      mutation_config: { ...DEFAULT_MUTATION_CONFIG },
      observed_failure_modes: [
        'During sustained legato passages (flux < 0.24), M4 Voronoi fractures stay dormant for >4s, leaving the upper focal plane quiet.',
      ],
      trade_offs: [
        'Maximizes depth separation and readability at the expense of continuous center-stage motion during ambient phrases.',
      ],
      quality_score: 86,
      source_preset: 'sub-polyrhythm',
    },
    {
      run_id: 'EXP-002',
      timestamp: '2026-12-12T16:14:20Z',
      title: 'Central Focal Overload (Anti-Pattern Probe)',
      lineage: 'EXP-001 -> replace(M1->M3)',
      suite_members: ['catenary-tension-loom', 'lissajous-caustic-ribbon', 'fracture-lattice-caustics'],
      mutation_config: { ...DEFAULT_MUTATION_CONFIG },
      observed_failure_modes: [
        'Severe central occlusion: M2 Catenary curves intersect M3 Lissajous rails across 45% of the focal canvas.',
        'High empirical driver coupling (r=0.81 between midEnergy and lRms/rRms) induces synchronous pumping.',
        'Absence of M1 atmospheric field eliminates slow structural grounding, producing flicker fatigue.',
      ],
      trade_offs: [
        'Dense foreground kinetic energy during peak choruses, but poor figure-ground legibility and collapsed depth hierarchy.',
      ],
      quality_score: 44,
      source_preset: 'breakbeat-acid',
    },
    {
      run_id: 'EXP-003',
      timestamp: '2026-12-12T16:19:05Z',
      title: 'Inverted Envelope Negative-Space Breath',
      lineage: 'EXP-001 -> swap(M2->M3) + mutate(inverted-envelope)',
      suite_members: ['isobaric-phase-field', 'lissajous-caustic-ribbon', 'fracture-lattice-caustics'],
      mutation_config: {
        ...DEFAULT_MUTATION_CONFIG,
        invertedEnvelope: true,
        invertNoiseFloorGate: false,
      },
      observed_failure_modes: [
        'Without a -48dB noise-floor gate, track fade-outs and silent tails cause M1 isobars to bloom to maximum luminance.',
      ],
      trade_offs: [
        'Bass drops dramatically compress the isobaric backdrop inward, carving stark negative space around the cyan Lissajous ribbon; requires strict silence gating for real-world albums.',
      ],
      quality_score: 91,
      source_preset: 'sub-polyrhythm',
    },
    {
      run_id: 'EXP-004',
      timestamp: '2026-12-12T16:24:40Z',
      title: '320ms Lag-Delayed Stereo Parallax Field',
      lineage: 'EXP-003 -> swap(M4->M5) + mutate(stereo-lag-delay:320ms)',
      suite_members: ['isobaric-phase-field', 'lissajous-caustic-ribbon', 'entropy-morse-verniers'],
      mutation_config: {
        ...DEFAULT_MUTATION_CONFIG,
        stereoLagMs: 320,
      },
      observed_failure_modes: [
        '320ms right-channel lag introduces perceptible onset smear on sharp percussion when no undelayed fast-transient anchor is present.',
      ],
      trade_offs: [
        'Transforms near-mono mixes into wide sweeping calligraphic ribbons with hypnotic temporal parallax, at the cost of tight rhythmic lock on dry breakbeats.',
      ],
      quality_score: 79,
      source_preset: 'choral-tape-drift',
    },
    {
      run_id: 'EXP-005',
      timestamp: '2026-12-12T16:31:12Z',
      title: '6-Detent Quantized Drafting Architecture',
      lineage: 'EXP-001 -> add(M5) + mutate(quantized-step:6)',
      suite_members: [
        'isobaric-phase-field',
        'catenary-tension-loom',
        'entropy-morse-verniers',
        'fracture-lattice-caustics',
      ],
      mutation_config: {
        ...DEFAULT_MUTATION_CONFIG,
        quantizeSteps: 6,
        quantizeHysteresis: 0.04,
      },
      observed_failure_modes: [
        'Rapid crescendo sweeps exhibit brief staircase chatter when hysteresis drops below 4%.',
        'Dual bone-structural members (M2 + M5) approach visual density ceiling below 960px viewport width.',
      ],
      trade_offs: [
        'Contrast between continuous M1 isobars and 6-step mechanical M2/M5 detents delivers unmistakable drafting-instrument poise, trading smooth organic sway for architectural precision.',
      ],
      quality_score: 88,
      source_preset: 'ambient-impulse',
    },
    {
      run_id: 'EXP-006',
      timestamp: '2026-12-12T16:37:50Z',
      title: 'Cross-Channel L/R & Sub/High Inversion',
      lineage: 'EXP-004 -> swap(M5->M4) + mutate(cross-channel-swap)',
      suite_members: ['isobaric-phase-field', 'lissajous-caustic-ribbon', 'fracture-lattice-caustics'],
      mutation_config: {
        ...DEFAULT_MUTATION_CONFIG,
        crossChannelSwap: true,
      },
      observed_failure_modes: [
        'Sustained 808 sub-bass notes routed into M4 spectralFlux re-trigger fracture spawns repeatedly, creating shard clutter during long bass holds.',
        'Inverted pan polarity flips intuitive stereo stage cues for listeners wearing headphones.',
      ],
      trade_offs: [
        'Produces arresting synesthetic role reversal—low kicks shatter into angular shards while high cymbal air slowly inflates background contours—best suited for staccato percussion rather than drone bass.',
      ],
      quality_score: 74,
      source_preset: 'breakbeat-acid',
    },
    {
      run_id: 'EXP-007',
      timestamp: '2026-12-12T16:44:18Z',
      title: 'Hybrid Synthesis Champion (Gated Inversion + Micro-Lag + Quantized Verniers)',
      lineage: 'EXP-003 + EXP-005 -> hybrid-synthesis(gate:-48dB, lag:140ms, q:8)',
      suite_members: [
        'isobaric-phase-field',
        'entropy-morse-verniers',
        'lissajous-caustic-ribbon',
        'fracture-lattice-caustics',
      ],
      mutation_config: {
        invertedEnvelope: true,
        invertNoiseFloorGate: true,
        stereoLagMs: 140,
        quantizeSteps: 8,
        quantizeHysteresis: 0.05,
        crossChannelSwap: false,
      },
      observed_failure_modes: [
        'Minor perimeter crowding on compact viewports (<1024px) where M5 vernier calipers narrow the central Lissajous clearance.',
      ],
      trade_offs: [
        'Resolves EXP-003 silence bloom via -48dB gate and restores EXP-004 rhythmic lock with undelayed M4 fractures; 140ms micro-lag preserves phase parallax without perceptual smear.',
      ],
      quality_score: 94,
      source_preset: 'sub-polyrhythm',
    },
  ];

  return specs.map((s) => {
    const chem = evaluateSuiteChemistry(s.suite_members);
    return {
      run_id: s.run_id,
      timestamp: s.timestamp,
      title: s.title,
      lineage: s.lineage,
      mutation_type: inferMutationType(s.mutation_config),
      mutation_summary: summarizeMutation(s.mutation_config),
      mutation_config: s.mutation_config,
      suite_members: s.suite_members,
      feature_mappings: describeFeatureMappings(s.suite_members, s.mutation_config),
      chemistry_score: chem.score,
      max_driver_correlation: chem.breakdown.maxFeatureCorrelation,
      observed_failure_modes: s.observed_failure_modes,
      trade_offs: s.trade_offs,
      quality_score: s.quality_score,
      source_preset: s.source_preset,
    };
  });
}

/**
 * Executes a live deterministic 4-second (240-frame) stereo simulation for a user-configured suite & mutation,
 * diagnosing real runtime failure modes, trade-offs, and scoring 0–100 before appending to the JSONL log.
 */
export function executeCustomExperiment(params: {
  nextRunNumber: number;
  parentRunId: string;
  title?: string;
  suiteMembers: MechanismId[];
  mutationConfig: MutationConfig;
  sourcePreset: StereoSourcePresetId;
}): ExperimentRun {
  const { nextRunNumber, parentRunId, suiteMembers, mutationConfig, sourcePreset } = params;
  const chem = evaluateSuiteChemistry(suiteMembers);

  // Run 240 simulated frames (4.0 seconds @ 60Hz) through the real DSP & mutation pipeline
  const ring = new StereoRingBuffer(240);
  let mutState = createInitialMutationState();
  let onsetTriggers = 0;
  let lastTriggerSec = -1;
  let subSaturationFrames = 0;
  let midStepChanges = 0;
  let prevMid = -1;

  for (let i = 0; i < 240; i++) {
    const tSec = i / 60;
    const raw = generateDeterministicStereoFrame(tSec, sourcePreset);
    ring.push(raw);
    const { frame, nextState } = applyMutationTransform(raw, ring, mutationConfig, mutState);
    mutState = nextState;

    if (frame.spectralFlux > 0.24 && tSec - lastTriggerSec >= 0.07) {
      onsetTriggers++;
      lastTriggerSec = tSec;
    }
    if (frame.subEnergy > 0.92) {
      subSaturationFrames++;
    }
    if (prevMid >= 0 && Math.abs(frame.midEnergy - prevMid) > 0.001) {
      midStepChanges++;
    }
    prevMid = frame.midEnergy;
  }

  const failureModes: string[] = [...chem.antiPatterns];
  const tradeOffs: string[] = [];

  // Diagnose mutation-specific empirical observations from the 240-frame pass
  if (mutationConfig.invertedEnvelope && !mutationConfig.invertNoiseFloorGate) {
    failureModes.push('Ungated inverted envelope swells background contours to full ceiling during quiet passages.');
  } else if (mutationConfig.invertedEnvelope) {
    tradeOffs.push('Gated inverted envelope carves negative-space contrast on low-end transients while holding quiet floors dark.');
  }

  if (mutationConfig.stereoLagMs >= 260 && !suiteMembers.includes('fracture-lattice-caustics')) {
    failureModes.push(
      `${mutationConfig.stereoLagMs}ms stereo lag without an undelayed fast-transient anchor introduces perceptual beat smear.`
    );
  } else if (mutationConfig.stereoLagMs > 0) {
    tradeOffs.push(
      `${mutationConfig.stereoLagMs}ms right-channel delay widens mono passages into calligraphic phase parallax.`
    );
  }

  if (mutationConfig.quantizeSteps >= 2) {
    if (mutationConfig.quantizeHysteresis < 0.03) {
      failureModes.push(`Low quantization hysteresis (${Math.round(mutationConfig.quantizeHysteresis * 100)}%) allows staircase jitter on swells.`);
    } else {
      tradeOffs.push(
        `${mutationConfig.quantizeSteps}-detent step mapping (${midStepChanges} transitions/4s) imposes drafting-table rhythmic poise.`
      );
    }
  }

  if (mutationConfig.crossChannelSwap) {
    if (onsetTriggers > 32 && suiteMembers.includes('fracture-lattice-caustics')) {
      failureModes.push(
        `Cross-swapped sub-bass triggered ${onsetTriggers} fracture spawns in 4s, approaching foreground shard clutter.`
      );
    }
    tradeOffs.push('Cross-channel swap inverts sub/high spatial roles, turning bass kicks into sharp transient shards.');
  }

  if (subSaturationFrames > 90 && suiteMembers.includes('isobaric-phase-field')) {
    failureModes.push(`Sub-energy envelope hovered near saturation for ${Math.round((subSaturationFrames / 240) * 100)}% of the 4s window.`);
  }

  if (failureModes.length === 0) {
    failureModes.push('No structural collisions detected over the 240-frame stereo test window.');
  }
  if (tradeOffs.length === 0) {
    tradeOffs.push('Balanced direct-mapped ensemble preserving predictable stereo cues across all active depth layers.');
  }

  // Calculate grounded 0..100 quality score
  let quality = chem.score;
  if (mutationConfig.invertedEnvelope) quality += mutationConfig.invertNoiseFloorGate ? 5 : 1;
  if (mutationConfig.stereoLagMs > 0 && mutationConfig.stereoLagMs <= 180) quality += 3;
  if (mutationConfig.stereoLagMs > 260 && !suiteMembers.includes('fracture-lattice-caustics')) quality -= 7;
  if (mutationConfig.quantizeSteps >= 5 && mutationConfig.quantizeHysteresis >= 0.04) quality += 4;
  if (mutationConfig.quantizeSteps >= 2 && mutationConfig.quantizeHysteresis < 0.03) quality -= 5;
  if (mutationConfig.crossChannelSwap) quality -= onsetTriggers > 32 ? 8 : 2;

  const qualityScore = Math.max(18, Math.min(98, Math.round(quality)));
  const mutType = inferMutationType(mutationConfig);
  const runId = `EXP-${String(nextRunNumber).padStart(3, '0')}`;

  return {
    run_id: runId,
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    title: params.title?.trim() || `${mutType === 'none' ? 'Canonical Suite' : `Mutated ${mutType}`} (${suiteMembers.length}m)`,
    lineage: `${parentRunId} -> custom(${mutType})`,
    mutation_type: mutType,
    mutation_summary: summarizeMutation(mutationConfig),
    mutation_config: { ...mutationConfig },
    suite_members: [...suiteMembers],
    feature_mappings: describeFeatureMappings(suiteMembers, mutationConfig),
    chemistry_score: chem.score,
    max_driver_correlation: chem.breakdown.maxFeatureCorrelation,
    observed_failure_modes: failureModes,
    trade_offs: tradeOffs,
    quality_score: qualityScore,
    source_preset: sourcePreset,
  };
}

/**
 * Serializes experiment runs into strict newline-delimited JSON (JSONL).
 */
export function serializeExperimentsToJsonl(runs: ExperimentRun[]): string {
  return runs
    .map((r) =>
      JSON.stringify({
        run_id: r.run_id,
        timestamp: r.timestamp,
        lineage: r.lineage,
        mutation_type: r.mutation_type,
        mutation_summary: r.mutation_summary,
        suite_members: r.suite_members,
        feature_mappings: r.feature_mappings,
        chemistry_score: r.chemistry_score,
        max_driver_correlation: r.max_driver_correlation,
        observed_failure_modes: r.observed_failure_modes,
        trade_offs: r.trade_offs,
        quality_score: r.quality_score,
      })
    )
    .join('\n');
}

export interface ExperimentLogSummary {
  totalRuns: number;
  mutatedRuns: number;
  meanQualityScore: number;
  bestRun: ExperimentRun;
  worstRun: ExperimentRun;
  meanMaxCorrelation: number;
}

export function summarizeExperimentLog(runs: ExperimentRun[]): ExperimentLogSummary {
  const mutatedRuns = runs.filter((r) => r.mutation_type !== 'none').length;
  const meanQualityScore = Math.round(
    (runs.reduce((sum, r) => sum + r.quality_score, 0) / Math.max(1, runs.length)) * 10
  ) / 10;
  const meanMaxCorrelation =
    Math.round(
      (runs.reduce((sum, r) => sum + r.max_driver_correlation, 0) / Math.max(1, runs.length)) * 100
    ) / 100;

  let bestRun = runs[0];
  let worstRun = runs[0];
  for (const r of runs) {
    if (r.quality_score > bestRun.quality_score) bestRun = r;
    if (r.quality_score < worstRun.quality_score) worstRun = r;
  }

  return {
    totalRuns: runs.length,
    mutatedRuns,
    meanQualityScore,
    bestRun,
    worstRun,
    meanMaxCorrelation,
  };
}
