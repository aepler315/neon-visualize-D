import { getFeatureCorrelation, MECHANISM_BY_ID, MECHANISMS } from './mechanisms';
import type {
  ChemistryBreakdown,
  ChemistryVerdict,
  MechanismId,
  MixedStereoFeatureKey,
  SuiteChemistryResult,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Computes pairwise feature-driver independence and maximum cross-correlation across suite members.
 */
function evaluateFeatureIndependence(members: MechanismId[]): {
  score: number;
  maxCorr: number;
  overlaps: MixedStereoFeatureKey[];
  notes: string[];
} {
  const overlapSet = new Set<MixedStereoFeatureKey>();
  let maxPairwiseCorr = 0;
  let pairCount = 0;
  let avgPeakCorrSum = 0;

  for (let i = 0; i < members.length; i++) {
    const mA = MECHANISM_BY_ID[members[i]];
    for (let j = i + 1; j < members.length; j++) {
      const mB = MECHANISM_BY_ID[members[j]];
      pairCount++;
      let pairMax = 0;
      for (const fA of mA.inputs) {
        for (const fB of mB.inputs) {
          if (fA === fB) overlapSet.add(fA);
          const corr = getFeatureCorrelation(fA, fB);
          if (corr > pairMax) pairMax = corr;
          if (corr > maxPairwiseCorr) maxPairwiseCorr = corr;
        }
      }
      avgPeakCorrSum += pairMax;
    }
  }

  const avgPeakCorr = pairCount > 0 ? avgPeakCorrSum / pairCount : 0;
  const overlaps = Array.from(overlapSet);

  // Penalize exact shared drivers and high empirical correlation across distinct members
  const overlapPenalty = overlaps.length * 16;
  const maxCorrPenalty = Math.max(0, maxPairwiseCorr - 0.52) * 58;
  const avgCorrPenalty = Math.max(0, avgPeakCorr - 0.48) * 34;

  const score = clamp(Math.round(100 - overlapPenalty - maxCorrPenalty - avgCorrPenalty), 12, 100);
  const notes: string[] = [];
  if (overlaps.length > 0) {
    notes.push(`Direct driver reuse on ${overlaps.join(', ')} causes coupled motion.`);
  }
  if (maxPairwiseCorr >= 0.8) {
    notes.push(`High cross-driver correlation (r=${maxPairwiseCorr.toFixed(2)}) risks synchronous pumping.`);
  }

  return {
    score,
    maxCorr: Number(maxPairwiseCorr.toFixed(2)),
    overlaps,
    notes,
  };
}

/**
 * Evaluates spatial footprint non-collision and depth plane stratification.
 */
function evaluateDepthRoles(members: MechanismId[]): {
  score: number;
  collisions: string[];
  strengths: string[];
} {
  const specs = members.map((id) => MECHANISM_BY_ID[id]);
  const footprints = new Set(specs.map((s) => s.spatialFootprint));
  const depthRoles = new Set(specs.map((s) => s.depthRole));
  const collisions: string[] = [];
  const strengths: string[] = [];

  let score = 96;

  // Duplicate depth roles
  if (depthRoles.size < specs.length) {
    score -= (specs.length - depthRoles.size) * 28;
    collisions.push('Multiple mechanisms compete on the same Z-depth plane.');
  }

  // Known central visual collision: horizontal catenary band + center-core Lissajous ribbon
  const hasCatenary = members.includes('catenary-tension-loom');
  const hasLissajous = members.includes('lissajous-caustic-ribbon');
  if (hasCatenary && hasLissajous) {
    score -= 34;
    collisions.push(
      'Catenary Loom (horizontal-band) intersects Lissajous Ribbon (center-core) across the central 45% focal zone.'
    );
  }

  // Missing background grounding in 3+ member suites
  const hasBg = members.includes('isobaric-phase-field');
  if (!hasBg && members.length >= 3) {
    score -= 14;
    collisions.push('No atmospheric background field to anchor midground and foreground elements.');
  } else if (hasBg) {
    strengths.push('Full-bleed Isobaric background anchors figure-ground depth without occluding focal geometry.');
  }

  // Perimeter + Center synergy
  if (members.includes('entropy-morse-verniers') && hasLissajous && !hasCatenary) {
    score += 4;
    strengths.push('Perimeter Verniers cleanly frame the central Lissajous attractor with zero overlap.');
  }

  // Full spatial stratification bonus for 3-4 well-spaced footprints
  if (footprints.size === specs.length && !collisions.length && specs.length >= 3) {
    strengths.push(`All ${specs.length} members occupy non-colliding spatial zones.`);
  }

  return {
    score: clamp(Math.round(score), 18, 100),
    collisions,
    strengths,
  };
}

/**
 * Evaluates timescale separation (slow structural anchor vs. medium harmonic vs. fast transient articulation).
 */
function evaluateTimescaleSeparation(members: MechanismId[]): {
  score: number;
  spanRatio: number;
  strengths: string[];
  issues: string[];
} {
  const specs = members.map((id) => MECHANISM_BY_ID[id]);
  const fastestAttack = Math.min(...specs.map((s) => s.envelope.attackMs));
  const slowestRelease = Math.max(...specs.map((s) => s.envelope.releaseMs));
  const spanRatio = round1(slowestRelease / Math.max(1, fastestAttack));

  const hasSlow = specs.some((s) => s.timescale === 'slow-structural' || s.timescale === 'dual-timescale');
  const hasFast = specs.some((s) => s.timescale === 'fast-transient' || s.timescale === 'dual-timescale');
  const hasMedium = specs.some((s) => s.timescale === 'medium-harmonic');
  const mediumCount = specs.filter((s) => s.timescale === 'medium-harmonic').length;

  let score = 56;
  const strengths: string[] = [];
  const issues: string[] = [];

  if (hasSlow && hasFast) {
    score += 28;
    strengths.push(`Broad timescale span (${spanRatio}:1 release-to-attack ratio) pairs slow structure with crisp transients.`);
  } else if (!hasSlow) {
    score -= 18;
    issues.push('All-fast/mid suite lacks a slow structural anchor, risking visual fatigue.');
  } else if (!hasFast) {
    score -= 16;
    issues.push('No fast-transient mechanism; percussive onsets lack crisp rhythmic articulation.');
  }

  if (hasMedium) {
    score += 12;
  }

  // Two medium-harmonic mechanisms crowd the same 100–350ms perceptual band
  if (mediumCount >= 2) {
    score -= 22;
    issues.push('Dual medium-harmonic followers crowd the 150–320ms temporal band.');
  }

  if (spanRatio >= 200) {
    score += 4;
  }

  return {
    score: clamp(Math.round(score), 20, 100),
    spanRatio,
    strengths,
    issues,
  };
}

/**
 * Evaluates shared aesthetic, color-channel budget, and line-weight grammar.
 */
function evaluateGrammarHarmony(members: MechanismId[]): {
  score: number;
  notes: string[];
  strengths: string[];
} {
  const specs = members.map((id) => MECHANISM_BY_ID[id]);
  const notes: string[] = [];
  const strengths: string[] = [];

  const channels = specs.map((s) => s.lineGrammar.paletteChannel);
  const accentCount = channels.filter((c) => c === 'cyan-primary' || c === 'amber-transient').length;
  const boneCount = channels.filter((c) => c === 'bone-structural').length;

  const minStroke = Math.min(...specs.map((s) => s.lineGrammar.strokeMinPx));
  const maxStroke = Math.max(...specs.map((s) => s.lineGrammar.strokeMaxPx));
  const strokeContrast = maxStroke - minStroke;

  let score = 88;

  // Two bone-structural lines competing at similar weight without a focal accent
  if (boneCount >= 2 && accentCount === 0) {
    score -= 18;
    notes.push('Flat tonal hierarchy: multiple bone-structural elements without a calibrated accent anchor.');
  }

  // Cyan primary + amber transient is actually ideal 10% split (foreground cyan + sparse transient amber)
  if (channels.includes('cyan-primary') && channels.includes('amber-transient')) {
    score += 6;
    strengths.push('Calibrated cyan focal rail + sparse amber transient sparks preserve 60-30-10 discipline.');
  }

  // Both organic contour + orthogonal vernier + ribbon creates rich drafting-instrument contrast
  const motifs = new Set(specs.map((s) => s.lineGrammar.motif));
  if (motifs.size === specs.length && strokeContrast >= 0.85) {
    score += 6;
    strengths.push(`Distinct stroke hierarchy (${minStroke.toFixed(2)}px–${maxStroke.toFixed(2)}px) keeps overlapping lines legible.`);
  }

  // Two curvilinear mid-weight motifs (catenary + lissajous) blur stroke distinction
  if (members.includes('catenary-tension-loom') && members.includes('lissajous-caustic-ribbon')) {
    score -= 18;
    notes.push('Curved catenary filaments visually tangle with curved Lissajous ribbon edges.');
  }

  // Four-member density caution when both catenary and vernier share bone-structural
  if (members.length === 4 && boneCount >= 2) {
    score -= 8;
    notes.push('4-member density with dual bone-structural elements requires strict opacity hierarchy.');
  }

  return {
    score: clamp(Math.round(score), 25, 100),
    notes,
    strengths,
  };
}

export function classifyVerdict(score: number, antiPatternCount: number): ChemistryVerdict {
  if (score >= 82 && antiPatternCount === 0) return 'High-Chemistry Suite';
  if (score >= 68) return 'Balanced Ensemble';
  if (score >= 54) return 'Tense / Conditional';
  return 'Clashing Anti-Pattern';
}

export function evaluateSuiteChemistry(members: MechanismId[]): SuiteChemistryResult {
  const uniqueMembers = Array.from(new Set(members)).sort() as MechanismId[];
  const suiteKey = uniqueMembers.join('+');

  if (uniqueMembers.length < 2) {
    return {
      suiteKey,
      members: uniqueMembers,
      score: 0,
      verdict: 'Tense / Conditional',
      breakdown: {
        featureIndependenceScore: 100,
        maxFeatureCorrelation: 0,
        overlappingFeatures: [],
        depthNonCollisionScore: 100,
        depthCollisions: ['Select at least 2 mechanisms to evaluate suite chemistry.'],
        timescaleSeparationScore: 0,
        timescaleSpanRatio: 1,
        grammarHarmonyScore: 100,
        grammarNotes: [],
      },
      strengths: [],
      antiPatterns: ['Suite requires 2 to 4 mechanisms for multi-member chemistry evaluation.'],
    };
  }

  const feat = evaluateFeatureIndependence(uniqueMembers);
  const depth = evaluateDepthRoles(uniqueMembers);
  const time = evaluateTimescaleSeparation(uniqueMembers);
  const grammar = evaluateGrammarHarmony(uniqueMembers);

  // Weighted aggregate score
  let weighted =
    feat.score * 0.28 +
    depth.score * 0.30 +
    time.score * 0.24 +
    grammar.score * 0.18;

  // Hard penalty if central focal collision + high correlation happen together
  const antiPatterns: string[] = [...depth.collisions, ...time.issues, ...feat.notes, ...grammar.notes];
  if (depth.collisions.length > 0 && feat.maxCorr >= 0.8) {
    weighted -= 10;
  }

  const score = clamp(Math.round(weighted), 15, 99);
  const strengths = [...depth.strengths, ...time.strengths, ...grammar.strengths];
  if (feat.overlaps.length === 0 && feat.maxCorr < 0.78) {
    strengths.unshift(`Zero shared feature drivers (max pairwise r=${feat.maxCorr.toFixed(2)}).`);
  }

  const breakdown: ChemistryBreakdown = {
    featureIndependenceScore: feat.score,
    maxFeatureCorrelation: feat.maxCorr,
    overlappingFeatures: feat.overlaps,
    depthNonCollisionScore: depth.score,
    depthCollisions: depth.collisions,
    timescaleSeparationScore: time.score,
    timescaleSpanRatio: time.spanRatio,
    grammarHarmonyScore: grammar.score,
    grammarNotes: grammar.notes,
  };

  return {
    suiteKey,
    members: uniqueMembers,
    score,
    verdict: classifyVerdict(score, depth.collisions.length + feat.overlaps.length),
    breakdown,
    strengths,
    antiPatterns,
  };
}

/**
 * Generates all 25 valid 2–4 member suite combinations from the 5 mechanisms and evaluates each.
 */
export function evaluateAllValidSuites(): SuiteChemistryResult[] {
  const ids = MECHANISMS.map((m) => m.id);
  const combos: MechanismId[][] = [];

  // Bitmask over 5 mechanisms; keep popcount in [2, 4]
  for (let mask = 1; mask < 1 << ids.length; mask++) {
    const subset: MechanismId[] = [];
    for (let bit = 0; bit < ids.length; bit++) {
      if ((mask & (1 << bit)) !== 0) subset.push(ids[bit]);
    }
    if (subset.length >= 2 && subset.length <= 4) {
      combos.push(subset);
    }
  }

  return combos.map(evaluateSuiteChemistry).sort((a, b) => b.score - a.score);
}
