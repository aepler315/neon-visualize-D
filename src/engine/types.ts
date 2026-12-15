export type MixedStereoFeatureKey =
  | 'midRms'
  | 'sideRms'
  | 'stereoWidth'
  | 'panBalance'
  | 'phaseCorrelation'
  | 'subEnergy'
  | 'midEnergy'
  | 'highEnergy'
  | 'spectralCentroid'
  | 'spectralFlatness'
  | 'spectralFlux'
  | 'crestFactor'
  | 'lowMidTilt'
  | 'zeroCrossingRate'
  | 'lRms'
  | 'rRms';

export interface MixedStereoFrame {
  timestampSec: number;
  midRms: number;           // 0..1 mono sum energy
  sideRms: number;          // 0..1 stereo difference energy
  stereoWidth: number;      // 0..1 side / (mid + side)
  panBalance: number;       // -1..1 (L to R)
  phaseCorrelation: number; // -1..1 Pearson(L, R)
  subEnergy: number;        // 0..1 20–120 Hz mixed band
  midEnergy: number;        // 0..1 250–2000 Hz mixed band
  highEnergy: number;       // 0..1 4000–14000 Hz mixed band
  spectralCentroid: number; // 0..1 normalized brightness
  spectralFlatness: number; // 0..1 Wiener entropy (0=tonal, 1=noise)
  spectralFlux: number;     // 0..1 half-wave onset flux
  crestFactor: number;      // 0..1 normalized peak-to-RMS punch
  lowMidTilt: number;       // -1..1 spectral slope
  zeroCrossingRate: number; // 0..1 normalized sign-change rate
  lRms: number;             // 0..1 left RMS
  rRms: number;             // 0..1 right RMS
}

export type MechanismId =
  | 'isobaric-phase-field'
  | 'catenary-tension-loom'
  | 'lissajous-caustic-ribbon'
  | 'fracture-lattice-caustics'
  | 'entropy-morse-verniers';

export type DepthLayerRole =
  | 'background-field'
  | 'structural-lattice'
  | 'midground-topology'
  | 'foreground-focus'
  | 'accent-micro-event';

export type TimescaleRole = 'slow-structural' | 'medium-harmonic' | 'fast-transient' | 'dual-timescale';

export type SpatialFootprint = 'full-bleed' | 'perimeter-frame' | 'horizontal-band' | 'center-core' | 'sparse-overlay';

export type PaletteChannel = 'slate-field' | 'bone-structural' | 'cyan-primary' | 'amber-transient';

export interface EnvelopeSpec {
  attackMs: number;
  releaseMs: number;
  behavior: string;
}

export interface MechanismSpec {
  id: MechanismId;
  code: string;
  name: string;
  shortName: string;
  tagline: string;
  depthRole: DepthLayerRole;
  depthZ: number;
  spatialFootprint: SpatialFootprint;
  timescale: TimescaleRole;
  envelope: EnvelopeSpec;
  inputs: MixedStereoFeatureKey[];
  inputDescriptions: Record<string, string>;
  visualPrimitives: string;
  lineGrammar: {
    strokeMinPx: number;
    strokeMaxPx: number;
    motif: 'organic-contour' | 'suspended-curve' | 'folded-ribbon' | 'angular-shard' | 'orthogonal-vernier';
    paletteChannel: PaletteChannel;
  };
}

export type MutationType =
  | 'none'
  | 'inverted-envelope'
  | 'stereo-lag-delay'
  | 'quantized-step'
  | 'cross-channel-swap'
  | 'hybrid-synthesis';

export interface MutationConfig {
  invertedEnvelope: boolean;
  invertNoiseFloorGate: boolean;
  stereoLagMs: number;          // 0..450ms R-channel delay
  quantizeSteps: number;        // 0 = continuous, 4..12 = quantized levels
  quantizeHysteresis: number;   // 0.01..0.10 deadband
  crossChannelSwap: boolean;    // Swaps L<->R and sub<->high routing
}

export interface ChemistryBreakdown {
  featureIndependenceScore: number; // 0..100 (higher = less redundant overlap)
  maxFeatureCorrelation: number;    // 0..1 highest empirical correlation across pairs
  overlappingFeatures: MixedStereoFeatureKey[];
  depthNonCollisionScore: number;   // 0..100
  depthCollisions: string[];
  timescaleSeparationScore: number; // 0..100
  timescaleSpanRatio: number;       // slowest release / fastest attack
  grammarHarmonyScore: number;      // 0..100
  grammarNotes: string[];
}

export type ChemistryVerdict =
  | 'High-Chemistry Suite'
  | 'Balanced Ensemble'
  | 'Tense / Conditional'
  | 'Clashing Anti-Pattern';

export interface SuiteChemistryResult {
  suiteKey: string;
  members: MechanismId[];
  score: number; // 0..100
  verdict: ChemistryVerdict;
  breakdown: ChemistryBreakdown;
  strengths: string[];
  antiPatterns: string[];
}

export interface ExperimentRun {
  run_id: string;
  timestamp: string;
  title: string;
  lineage: string;
  mutation_type: MutationType;
  mutation_summary: string;
  mutation_config: MutationConfig;
  suite_members: MechanismId[];
  feature_mappings: Record<string, string>;
  chemistry_score: number;
  max_driver_correlation: number;
  observed_failure_modes: string[];
  trade_offs: string[];
  quality_score: number; // 0..100
  source_preset: StereoSourcePresetId;
}

export type StereoSourcePresetId =
  | 'sub-polyrhythm'
  | 'choral-tape-drift'
  | 'breakbeat-acid'
  | 'ambient-impulse'
  | 'uploaded-file';

export interface StereoSourcePreset {
  id: StereoSourcePresetId;
  name: string;
  description: string;
  bpm: number;
  stereoCharacter: string;
}

export type AppView = 'stage' | 'mechanisms' | 'chemistry' | 'experiments';
