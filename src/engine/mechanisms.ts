import type {
  MechanismId,
  MechanismSpec,
  MixedStereoFeatureKey,
  StereoSourcePreset,
} from './types';

export const MECHANISMS: MechanismSpec[] = [
  {
    id: 'isobaric-phase-field',
    code: 'M1',
    name: 'Isobaric Phase Contours',
    shortName: 'Isobaric Contours',
    tagline: 'Topographic dipole pressure shells warped by stereo phase correlation and sub-bass breath.',
    depthRole: 'background-field',
    depthZ: 0,
    spatialFootprint: 'full-bleed',
    timescale: 'slow-structural',
    envelope: {
      attackMs: 420,
      releaseMs: 1650,
      behavior: 'Dual-stage leaky integrator (420ms attack / 1650ms release) with 1.8s dipole drift inertia.',
    },
    inputs: ['stereoWidth', 'sideRms', 'subEnergy'],
    inputDescriptions: {
      stereoWidth: 'Separates opposing L/R isobar dipole lobes horizontally across the field',
      sideRms: 'Warps dipole saddle-point curvature from circular (mono) to pinched hyperbola (wide side field)',
      subEnergy: 'Modulates breathing contour shell expansion and subtle elevation hatch density',
    },
    visualPrimitives:
      '12 nested topographic isobar polylines sampled across a bi-harmonic dipole field with 0.75px–1.15px slate hairlines and directional elevation ticks.',
    lineGrammar: {
      strokeMinPx: 0.75,
      strokeMaxPx: 1.15,
      motif: 'organic-contour',
      paletteChannel: 'slate-field',
    },
  },
  {
    id: 'catenary-tension-loom',
    code: 'M2',
    name: 'Catenary Tension Loom',
    shortName: 'Catenary Loom',
    tagline: 'Suspended architectural catenary cables weighted by midrange density and stereo tilt.',
    depthRole: 'midground-topology',
    depthZ: 1,
    spatialFootprint: 'horizontal-band',
    timescale: 'medium-harmonic',
    envelope: {
      attackMs: 45,
      releaseMs: 260,
      behavior: 'Asymmetric AR follower (45ms attack / 260ms release) coupled to a damped spring-mass sag oscillator (zeta = 0.32).',
    },
    inputs: ['midEnergy', 'lowMidTilt', 'panBalance'],
    inputDescriptions: {
      midEnergy: 'Drives downward catenary sag depth and cable tension deflection',
      panBalance: 'Shifts the lowest inflection vertex laterally between left and right anchors',
      lowMidTilt: 'Tilts harmonic phase skew across the 11 stacked suspension lines',
    },
    visualPrimitives:
      '11 parallel catenary suspension curves anchored between calibrated pylon rails, punctuated by vertical plumb-line drop ticks at each cable nadir.',
    lineGrammar: {
      strokeMinPx: 1.0,
      strokeMaxPx: 1.6,
      motif: 'suspended-curve',
      paletteChannel: 'bone-structural',
    },
  },
  {
    id: 'lissajous-caustic-ribbon',
    code: 'M3',
    name: 'Phase-Slip Lissajous Ribbon',
    shortName: 'Lissajous Ribbon',
    tagline: 'Parametric stereo-coupled calligraphic ribbon twisting with L/R energy and spectral centroid.',
    depthRole: 'foreground-focus',
    depthZ: 2,
    spatialFootprint: 'center-core',
    timescale: 'medium-harmonic',
    envelope: {
      attackMs: 18,
      releaseMs: 320,
      behavior: 'Fast trajectory tracking (18ms attack) paired with a 320ms persistent phase-slip trail buffer.',
    },
    inputs: ['lRms', 'rRms', 'spectralCentroid', 'phaseCorrelation'],
    inputDescriptions: {
      lRms: 'Scales horizontal X-rail excursion of the stereo attractor',
      rRms: 'Scales vertical Y-rail excursion of the stereo attractor',
      spectralCentroid: 'Controls harmonic frequency ratio and interior torsion cross-rib density',
      phaseCorrelation: 'Sets instantaneous Lissajous phase offset phi = arccos(rho_LR)',
    },
    visualPrimitives:
      'Continuous tapered double-rail parametric ribbon with internal torsion chord ribs, crisp 1.4px cyan edge rails, and subtle caustic fold shading.',
    lineGrammar: {
      strokeMinPx: 1.1,
      strokeMaxPx: 2.2,
      motif: 'folded-ribbon',
      paletteChannel: 'cyan-primary',
    },
  },
  {
    id: 'fracture-lattice-caustics',
    code: 'M4',
    name: 'Transient Voronoi Fracture Grid',
    shortName: 'Voronoi Fractures',
    tagline: 'Refractory onset-triggered micro-fracture shards and crosshair nodes along golden-angle loci.',
    depthRole: 'accent-micro-event',
    depthZ: 3,
    spatialFootprint: 'sparse-overlay',
    timescale: 'fast-transient',
    envelope: {
      attackMs: 4,
      releaseMs: 95,
      behavior: '4ms peak-hold attack, 95ms exponential decay; hysteresis onset gate (flux > 0.24) with 70ms refractory lockout.',
    },
    inputs: ['spectralFlux', 'crestFactor', 'highEnergy'],
    inputDescriptions: {
      spectralFlux: 'Triggers new fracture cell spawns and governs shard birth luminance',
      crestFactor: 'Modulates angular facet jitter and acute vertex sharpness',
      highEnergy: 'Extends hairline shatter reach and crisp node reticule diameter',
    },
    visualPrimitives:
      'Sparse procedural fracture polygons, calibrated crosshair impact reticles, and short 1px amber accent fracture vectors that dissolve cleanly within 120ms.',
    lineGrammar: {
      strokeMinPx: 0.9,
      strokeMaxPx: 1.75,
      motif: 'angular-shard',
      paletteChannel: 'amber-transient',
    },
  },
  {
    id: 'entropy-morse-verniers',
    code: 'M5',
    name: 'Entropy Vernier Calipers',
    shortName: 'Entropy Verniers',
    tagline: 'Peripheral drafting caliper rails articulating noise flatness, zero-crossing grit, and mono loudness.',
    depthRole: 'structural-lattice',
    depthZ: 1,
    spatialFootprint: 'perimeter-frame',
    timescale: 'dual-timescale',
    envelope: {
      attackMs: 14,
      releaseMs: 900,
      behavior: 'Dual-path follower: 14ms fast step tracker on zero-crossing ticks + 900ms slow drift rail on spectral flatness.',
    },
    inputs: ['spectralFlatness', 'zeroCrossingRate', 'midRms'],
    inputDescriptions: {
      spectralFlatness: 'Cross-hatches vernier blocks as signal transitions from tonal harmonics (0) to broadband noise (1)',
      zeroCrossingRate: 'Modulates fine vernier tick subdivision density along the perimeter rails',
      midRms: 'Opens and closes opposing mechanical aperture jaws framing the viewport margins',
    },
    visualPrimitives:
      'Perimeter orthogonal caliper rulers, sliding jaw brackets, graduated hairline ticks, and tonal-to-noise diagonal hatching constrained to the outer 12% border.',
    lineGrammar: {
      strokeMinPx: 0.85,
      strokeMaxPx: 1.4,
      motif: 'orthogonal-vernier',
      paletteChannel: 'bone-structural',
    },
  },
];

export const MECHANISM_BY_ID: Record<MechanismId, MechanismSpec> = MECHANISMS.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<MechanismId, MechanismSpec>
);

export const FEATURE_LABELS: Record<MixedStereoFeatureKey, { label: string; unit: string; range: string }> = {
  midRms: { label: 'Mid RMS', unit: 'lin', range: '0..1' },
  sideRms: { label: 'Side RMS', unit: 'lin', range: '0..1' },
  stereoWidth: { label: 'Stereo Width', unit: 'ratio', range: '0..1' },
  panBalance: { label: 'Pan Balance', unit: 'L/R', range: '-1..+1' },
  phaseCorrelation: { label: 'Phase Corr', unit: 'rho', range: '-1..+1' },
  subEnergy: { label: 'Sub (20-120Hz)', unit: 'band', range: '0..1' },
  midEnergy: { label: 'Mid (250-2k)', unit: 'band', range: '0..1' },
  highEnergy: { label: 'High (4-14k)', unit: 'band', range: '0..1' },
  spectralCentroid: { label: 'Centroid', unit: 'norm', range: '0..1' },
  spectralFlatness: { label: 'Flatness', unit: 'SFM', range: '0..1' },
  spectralFlux: { label: 'Spectral Flux', unit: 'onset', range: '0..1' },
  crestFactor: { label: 'Crest Factor', unit: 'punch', range: '0..1' },
  lowMidTilt: { label: 'Spectral Tilt', unit: 'slope', range: '-1..+1' },
  zeroCrossingRate: { label: 'Zero-Crossing', unit: 'ZCR', range: '0..1' },
  lRms: { label: 'Left RMS', unit: 'ch L', range: '0..1' },
  rRms: { label: 'Right RMS', unit: 'ch R', range: '0..1' },
};

// Empirical cross-correlation matrix across mixed stereo music signals (symmetric, 0..1)
const EMPIRICAL_CORR_PAIRS: Array<[MixedStereoFeatureKey, MixedStereoFeatureKey, number]> = [
  ['midRms', 'lRms', 0.89],
  ['midRms', 'rRms', 0.89],
  ['lRms', 'rRms', 0.76],
  ['midRms', 'subEnergy', 0.72],
  ['midRms', 'midEnergy', 0.84],
  ['midEnergy', 'lRms', 0.81],
  ['midEnergy', 'rRms', 0.81],
  ['sideRms', 'stereoWidth', 0.86],
  ['phaseCorrelation', 'stereoWidth', 0.78],
  ['phaseCorrelation', 'sideRms', 0.71],
  ['spectralFlux', 'crestFactor', 0.66],
  ['spectralFlux', 'highEnergy', 0.58],
  ['crestFactor', 'highEnergy', 0.49],
  ['spectralCentroid', 'highEnergy', 0.74],
  ['spectralCentroid', 'zeroCrossingRate', 0.79],
  ['spectralCentroid', 'lowMidTilt', 0.77],
  ['highEnergy', 'zeroCrossingRate', 0.71],
  ['highEnergy', 'lowMidTilt', 0.68],
  ['subEnergy', 'lowMidTilt', 0.64],
  ['spectralFlatness', 'zeroCrossingRate', 0.62],
  ['spectralFlatness', 'spectralFlux', 0.44],
  ['spectralFlatness', 'highEnergy', 0.52],
  ['panBalance', 'lRms', 0.48],
  ['panBalance', 'rRms', 0.48],
  ['panBalance', 'stereoWidth', 0.36],
  ['subEnergy', 'midEnergy', 0.54],
  ['subEnergy', 'lRms', 0.63],
  ['subEnergy', 'rRms', 0.63],
  ['spectralCentroid', 'midEnergy', 0.31],
  ['spectralFlux', 'midRms', 0.37],
  ['spectralFlux', 'subEnergy', 0.42],
  ['crestFactor', 'subEnergy', 0.39],
];

const CORR_MAP = new Map<string, number>();
for (const [a, b, r] of EMPIRICAL_CORR_PAIRS) {
  CORR_MAP.set(`${a}|${b}`, r);
  CORR_MAP.set(`${b}|${a}`, r);
}

export function getFeatureCorrelation(a: MixedStereoFeatureKey, b: MixedStereoFeatureKey): number {
  if (a === b) return 1.0;
  return CORR_MAP.get(`${a}|${b}`) ?? 0.14;
}

export const STEREO_SOURCE_PRESETS: StereoSourcePreset[] = [
  {
    id: 'sub-polyrhythm',
    name: 'Sub-Polyrhythm',
    description: 'Mono 55Hz sub-bass pulse, wide hard-panned metallic transients, sweeping resonant mid formant.',
    bpm: 122,
    stereoCharacter: 'Wide transients over anchored mono sub',
  },
  {
    id: 'choral-tape-drift',
    name: 'Choral Tape Drift',
    description: 'Slow stereo detuned harmonic pads with opposing L/R drift and occasional breathy high shimmer.',
    bpm: 76,
    stereoCharacter: 'Low phase correlation, slow structural swells',
  },
  {
    id: 'breakbeat-acid',
    name: 'Breakbeat & Acid Bass',
    description: 'High-crest percussive syncopation, aggressive spectral centroid filter sweeps, alternating stereo percussion.',
    bpm: 134,
    stereoCharacter: 'High spectral flux & rapid L/R ping-pong',
  },
  {
    id: 'ambient-impulse',
    name: 'Ambient Impulse Field',
    description: 'Sparse stereo bell impulses decaying into decorrelated haze with deep sub-harmonic room swells.',
    bpm: 64,
    stereoCharacter: 'Extreme dynamic contrast & sparse onsets',
  },
];
