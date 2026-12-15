import test from 'node:test';
import assert from 'node:assert/strict';
import { MECHANISMS } from './mechanisms';
import { evaluateAllValidSuites, evaluateSuiteChemistry } from './chemistry';
import {
  applyMutationTransform,
  computeAREnvelope,
  createInitialMutationState,
  generateDeterministicStereoFrame,
  quantizeWithHysteresis,
  StereoRingBuffer,
} from './dsp';
import {
  buildCanonicalExperiments,
  DEFAULT_MUTATION_CONFIG,
  executeCustomExperiment,
  serializeExperimentsToJsonl,
  summarizeExperimentLog,
} from './experiments';

test('defines exactly 5 distinct non-generic visualization mechanisms', () => {
  assert.equal(MECHANISMS.length, 5);
  const ids = new Set(MECHANISMS.map((m) => m.id));
  assert.equal(ids.size, 5);
  for (const m of MECHANISMS) {
    assert.ok(m.inputs.length >= 3, `${m.id} must specify multiple mixed-stereo inputs`);
    assert.ok(m.envelope.attackMs > 0 && m.envelope.releaseMs > 0);
    assert.ok(!/spectrum bar|plain radial waveform/i.test(m.name));
  }
});

test('evaluates all 25 valid 2-4 member suite combinations and distinguishes high-chemistry vs clashing anti-patterns', () => {
  const allSuites = evaluateAllValidSuites();
  // C(5,2) + C(5,3) + C(5,4) = 10 + 10 + 5 = 25
  assert.equal(allSuites.length, 25);

  const highChem = allSuites.filter((s) => s.verdict === 'High-Chemistry Suite');
  const antiPatterns = allSuites.filter((s) => s.verdict === 'Clashing Anti-Pattern');
  assert.ok(highChem.length >= 2, 'Expected multiple High-Chemistry Suites');
  assert.ok(antiPatterns.length >= 1, 'Expected at least one Clashing Anti-Pattern');

  // Verify known collision: Catenary + Lissajous without background field scores poorly
  const clash = evaluateSuiteChemistry([
    'catenary-tension-loom',
    'lissajous-caustic-ribbon',
    'fracture-lattice-caustics',
  ]);
  const champion = evaluateSuiteChemistry([
    'isobaric-phase-field',
    'entropy-morse-verniers',
    'lissajous-caustic-ribbon',
    'fracture-lattice-caustics',
  ]);
  assert.ok(clash.breakdown.depthCollisions.length > 0);
  assert.ok(champion.score > clash.score + 25, `Expected champion (${champion.score}) >> clash (${clash.score})`);
});

test('AR envelope follower respects asymmetric attack and release constants', () => {
  const rise = computeAREnvelope(0, 1, 0.02, 20, 400);
  const fall = computeAREnvelope(1, 0, 0.02, 20, 400);
  assert.ok(rise > 0.6, '20ms attack over 20ms should reach ~0.632');
  assert.ok(1 - fall < 0.08, '400ms release over 20ms should decay slowly');
});

test('quantizer with hysteresis snaps to detents and holds within deadband', () => {
  const q1 = quantizeWithHysteresis(0.51, 0.0, 5, 0.04); // steps: 0, 0.25, 0.5, 0.75, 1
  assert.equal(q1, 0.5);
  // Within hysteresis deadband around 0.5 -> stays locked at 0.5
  const q2 = quantizeWithHysteresis(0.64, q1, 5, 0.04);
  assert.equal(q2, 0.5);
  // Beyond deadband -> snaps to 0.75
  const q3 = quantizeWithHysteresis(0.71, q2, 5, 0.04);
  assert.equal(q3, 0.75);
});

test('all 4 bold mutations measurably transform mixed-stereo frames', () => {
  const ring = new StereoRingBuffer(120);
  for (let i = 0; i < 40; i++) {
    ring.push(generateDeterministicStereoFrame(i / 60, 'breakbeat-acid'));
  }
  const latest = generateDeterministicStereoFrame(40 / 60, 'breakbeat-acid');
  ring.push(latest);

  // 1. Inverted envelope
  const inv = applyMutationTransform(
    latest,
    ring,
    { ...DEFAULT_MUTATION_CONFIG, invertedEnvelope: true, invertNoiseFloorGate: true },
    createInitialMutationState()
  );
  assert.ok(Math.abs(inv.frame.subEnergy - (1 - latest.subEnergy)) < 0.001);

  // 2. Stereo lag delay (320ms)
  const lag = applyMutationTransform(
    latest,
    ring,
    { ...DEFAULT_MUTATION_CONFIG, stereoLagMs: 320 },
    createInitialMutationState()
  );
  const past = ring.getDelayedFrame(320, latest);
  assert.equal(lag.frame.rRms, past.rRms);

  // 3. Cross-channel swap
  const swap = applyMutationTransform(
    latest,
    ring,
    { ...DEFAULT_MUTATION_CONFIG, crossChannelSwap: true },
    createInitialMutationState()
  );
  assert.equal(swap.frame.lRms, latest.rRms);
  assert.equal(swap.frame.rRms, latest.lRms);
  assert.equal(swap.frame.subEnergy, latest.highEnergy);
  assert.equal(swap.frame.highEnergy, latest.subEnergy);

  // 4. Quantized step
  const quant = applyMutationTransform(
    latest,
    ring,
    { ...DEFAULT_MUTATION_CONFIG, quantizeSteps: 5, quantizeHysteresis: 0.04 },
    createInitialMutationState()
  );
  assert.ok([0, 0.25, 0.5, 0.75, 1].some((step) => Math.abs(quant.frame.midEnergy - step) < 1e-6));
});

test('produces 7 canonical experiments with >= 2 bold mutations and valid JSONL serialization', () => {
  const runs = buildCanonicalExperiments();
  assert.equal(runs.length, 7);

  const summary = summarizeExperimentLog(runs);
  assert.equal(summary.totalRuns, 7);
  assert.ok(summary.mutatedRuns >= 4, 'Expected at least 4 mutated experiments');
  assert.equal(summary.bestRun.run_id, 'EXP-007');
  assert.equal(summary.worstRun.run_id, 'EXP-002');

  const jsonl = serializeExperimentsToJsonl(runs);
  const lines = jsonl.split('\n');
  assert.equal(lines.length, 7);
  for (const line of lines) {
    const parsed = JSON.parse(line);
    assert.ok(parsed.run_id.startsWith('EXP-'));
    assert.ok(Array.isArray(parsed.suite_members));
    assert.ok(typeof parsed.quality_score === 'number' && parsed.quality_score >= 0 && parsed.quality_score <= 100);
    assert.ok(Array.isArray(parsed.observed_failure_modes) && parsed.observed_failure_modes.length > 0);
  }
});

test('custom experiment runner executes 240-frame simulation and produces valid EXP-008', () => {
  const custom = executeCustomExperiment({
    nextRunNumber: 8,
    parentRunId: 'EXP-007',
    suiteMembers: ['isobaric-phase-field', 'lissajous-caustic-ribbon', 'fracture-lattice-caustics'],
    mutationConfig: {
      ...DEFAULT_MUTATION_CONFIG,
      invertedEnvelope: true,
      stereoLagMs: 160,
    },
    sourcePreset: 'ambient-impulse',
  });
  assert.equal(custom.run_id, 'EXP-008');
  assert.equal(custom.mutation_type, 'hybrid-synthesis');
  assert.ok(custom.quality_score >= 18 && custom.quality_score <= 98);
  assert.ok(Object.keys(custom.feature_mappings).length === 3);
});
