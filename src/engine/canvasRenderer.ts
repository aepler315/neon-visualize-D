import { computeAREnvelope } from './dsp';
import type { MechanismId, MixedStereoFrame } from './types';

interface FractureShard {
  xNorm: number;
  yNorm: number;
  ageSec: number;
  lifeSec: number;
  radius: number;
  rotation: number;
  jitter: number;
  sides: number;
  intensity: number;
}

interface RibbonSample {
  lRms: number;
  rRms: number;
  centroid: number;
  phase: number;
  tSec: number;
}

export interface CrosshairProbe {
  active: boolean;
  xNorm: number;
  yNorm: number;
}

/**
 * High-DPI Canvas 2D renderer implementing all 5 invented mixed-stereo visualization mechanisms.
 * Strictly zero spectrum bars, zero plain radial waveforms, and zero 60Hz React state updates.
 */
export class StereoVisualizationRenderer {
  // M1: Isobaric Phase Contours (420ms / 1650ms slow-structural)
  private m1Sub = 0.25;
  private m1Width = 0.35;
  private m1Phase = 0.4;
  private m1DriftAngle = 0;

  // M2: Catenary Tension Loom (45ms / 260ms + damped spring)
  private m2Mid = 0.3;
  private m2SagPos = 0.3;
  private m2SagVel = 0;
  private m2Pan = 0;
  private m2Tilt = 0;

  // M3: Phase-Slip Lissajous Ribbon (18ms / 320ms + trail history)
  private m3L = 0.3;
  private m3R = 0.3;
  private m3Centroid = 0.4;
  private m3Phase = 0.5;
  private m3Trail: RibbonSample[] = [];

  // M4: Transient Voronoi Fracture Grid (4ms / 95ms + 70ms refractory gate)
  private m4FluxEnv = 0;
  private m4LastTriggerSec = -1;
  private m4SpawnIndex = 0;
  private m4Shards: FractureShard[] = [];

  // M5: Entropy Vernier Calipers (14ms fast ZCR + 900ms slow flatness)
  private m5Zcr = 0.25;
  private m5Flatness = 0.25;
  private m5MidRms = 0.35;

  public reset(): void {
    this.m3Trail = [];
    this.m4Shards = [];
    this.m4LastTriggerSec = -1;
  }

  public updateEnvelopes(frame: MixedStereoFrame, dtSec: number): void {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));

    // M1 slow-structural leaky integrators (subEnergy, stereoWidth, sideRms)
    this.m1Sub = computeAREnvelope(this.m1Sub, frame.subEnergy, dt, 420, 1650);
    this.m1Width = computeAREnvelope(this.m1Width, frame.stereoWidth, dt, 420, 1650);
    this.m1Phase = computeAREnvelope(this.m1Phase, 1 - frame.sideRms * 1.4, dt, 480, 1500);
    this.m1DriftAngle += dt * (0.14 + this.m1Sub * 0.22);

    // M2 medium-harmonic AR + damped spring-mass sag oscillator (zeta = 0.32)
    this.m2Mid = computeAREnvelope(this.m2Mid, frame.midEnergy, dt, 45, 260);
    const k = 38;
    const c = 2 * 0.32 * Math.sqrt(k);
    const accel = k * (this.m2Mid - this.m2SagPos) - c * this.m2SagVel;
    this.m2SagVel += accel * dt;
    this.m2SagPos += this.m2SagVel * dt;
    this.m2Pan = computeAREnvelope(this.m2Pan, frame.panBalance, dt, 65, 240);
    this.m2Tilt = computeAREnvelope(this.m2Tilt, frame.lowMidTilt, dt, 90, 320);

    // M3 fast trajectory + trail persistence
    this.m3L = computeAREnvelope(this.m3L, frame.lRms, dt, 18, 280);
    this.m3R = computeAREnvelope(this.m3R, frame.rRms, dt, 18, 280);
    this.m3Centroid = computeAREnvelope(this.m3Centroid, frame.spectralCentroid, dt, 24, 320);
    this.m3Phase = computeAREnvelope(this.m3Phase, frame.phaseCorrelation, dt, 28, 320);
    this.m3Trail.push({
      lRms: this.m3L,
      rRms: this.m3R,
      centroid: this.m3Centroid,
      phase: this.m3Phase,
      tSec: frame.timestampSec,
    });
    if (this.m3Trail.length > 18) this.m3Trail.shift();

    // M4 fast-transient onset trigger (flux > 0.24, 70ms refractory)
    this.m4FluxEnv = computeAREnvelope(this.m4FluxEnv, frame.spectralFlux, dt, 4, 95);
    if (frame.spectralFlux > 0.24 && frame.timestampSec - this.m4LastTriggerSec >= 0.07) {
      this.m4LastTriggerSec = frame.timestampSec;
      this.m4SpawnIndex++;
      const goldenAngle = 2.399963229728653;
      const angle = this.m4SpawnIndex * goldenAngle + frame.panBalance * 0.8;
      const radial = 0.16 + ((this.m4SpawnIndex * 0.6180339) % 1) * 0.28;
      const xNorm = 0.5 + Math.cos(angle) * radial + frame.panBalance * 0.12;
      const yNorm = 0.5 + Math.sin(angle) * radial * 0.82;

      this.m4Shards.push({
        xNorm: Math.max(0.14, Math.min(0.86, xNorm)),
        yNorm: Math.max(0.15, Math.min(0.85, yNorm)),
        ageSec: 0,
        lifeSec: 0.14 + frame.highEnergy * 0.18,
        radius: 18 + frame.highEnergy * 54 + frame.spectralFlux * 22,
        rotation: angle,
        jitter: 0.14 + frame.crestFactor * 0.42,
        sides: 5 + (this.m4SpawnIndex % 3),
        intensity: Math.min(1, 0.55 + frame.spectralFlux * 0.6),
      });
      if (this.m4Shards.length > 26) this.m4Shards.shift();
    }

    for (let i = this.m4Shards.length - 1; i >= 0; i--) {
      this.m4Shards[i].ageSec += dt;
      if (this.m4Shards[i].ageSec >= this.m4Shards[i].lifeSec) {
        this.m4Shards.splice(i, 1);
      }
    }

    // M5 dual-timescale verniers
    this.m5Zcr = computeAREnvelope(this.m5Zcr, frame.zeroCrossingRate, dt, 14, 75);
    this.m5Flatness = computeAREnvelope(this.m5Flatness, frame.spectralFlatness, dt, 180, 900);
    this.m5MidRms = computeAREnvelope(this.m5MidRms, frame.midRms, dt, 40, 260);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    activeMembers: MechanismId[],
    frame: MixedStereoFrame,
    probe: CrosshairProbe
  ): void {
    // Deep calibrated obsidian laboratory canvas
    ctx.fillStyle = '#080B11';
    ctx.fillRect(0, 0, width, height);

    this.drawCalibratedGrid(ctx, width, height);

    const active = new Set(activeMembers);

    // Depth Z = 0: Background Field
    if (active.has('isobaric-phase-field')) {
      this.drawIsobaricPhaseField(ctx, width, height);
    }

    // Depth Z = 1: Structural Lattice (Perimeter)
    if (active.has('entropy-morse-verniers')) {
      this.drawEntropyVerniers(ctx, width, height);
    }

    // Depth Z = 1: Midground Topology (Horizontal Band)
    if (active.has('catenary-tension-loom')) {
      this.drawCatenaryTensionLoom(ctx, width, height);
    }

    // Depth Z = 2: Foreground Focus (Center Core)
    if (active.has('lissajous-caustic-ribbon')) {
      this.drawLissajousCausticRibbon(ctx, width, height, frame.timestampSec);
    }

    // Depth Z = 3: Fast-Transient Accent Overlay
    if (active.has('fracture-lattice-caustics')) {
      this.drawVoronoiFractures(ctx, width, height);
    }

    if (probe.active) {
      this.drawCrosshairProbe(ctx, width, height, probe, frame);
    }
  }

  private drawCalibratedGrid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
    ctx.lineWidth = 1;

    const cols = 12;
    const rows = 8;
    for (let i = 1; i < cols; i++) {
      const x = Math.round((w / cols) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let j = 1; j < rows; j++) {
      const y = Math.round((h / rows) * j) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Subtle center datum cross
    const cx = Math.round(w * 0.5) + 0.5;
    const cy = Math.round(h * 0.5) + 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * M1: Isobaric Phase Contours — nested topographic dipole shells
   */
  private drawIsobaricPhaseField(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    const cx = w * 0.5;
    const cy = h * 0.5;
    const minDim = Math.min(w, h);
    const poleSep = minDim * (0.08 + this.m1Width * 0.28);
    const saddlePinch = (1 - this.m1Phase) * 0.42; // 0 (mono circular) -> 0.84 (anti-phase figure-8)
    const breathe = 0.72 + this.m1Sub * 0.52;
    const shells = 12;

    for (let s = 1; s <= shells; s++) {
      const t = s / shells;
      const baseR = minDim * (0.1 + t * 0.52) * breathe;
      const alpha = 0.1 + (1 - Math.abs(t - 0.55)) * 0.24 + this.m1Sub * 0.1;
      ctx.strokeStyle =
        s % 4 === 0
          ? `rgba(148, 184, 214, ${Math.min(0.5, alpha + 0.08).toFixed(3)})`
          : `rgba(100, 126, 158, ${Math.min(0.42, alpha).toFixed(3)})`;
      ctx.lineWidth = s % 4 === 0 ? 1.15 : 0.75;

      const steps = 96;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const rotTheta = theta + this.m1DriftAngle * (s % 2 === 0 ? 0.35 : -0.25);

        // Dipole Cassini-like deformation modulated by stereoWidth & phaseCorrelation
        const dipoleWave = Math.cos(2 * theta) * (poleSep / Math.max(40, baseR)) * 0.55;
        const pinchTerm = -Math.pow(Math.sin(theta), 2) * saddlePinch * (1 - t * 0.35);
        const harmonic = Math.sin(3 * rotTheta + s * 0.4) * 0.035 * (0.4 + this.m1Width);
        const r = Math.max(16, baseR * (1 + dipoleWave + pinchTerm + harmonic));

        const x = cx + Math.cos(theta) * r * 1.18;
        const y = cy + Math.sin(theta) * r * 0.88;

        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      // Elevation hatch marks on every 3rd isobar shell
      if (s % 3 === 0) {
        const hatchCount = 16;
        ctx.strokeStyle = `rgba(148, 163, 184, ${(alpha * 0.75).toFixed(3)})`;
        ctx.lineWidth = 0.75;
        for (let k = 0; k < hatchCount; k++) {
          const theta = (k / hatchCount) * Math.PI * 2 + this.m1DriftAngle * 0.2;
          const dipoleWave = Math.cos(2 * theta) * (poleSep / Math.max(40, baseR)) * 0.55;
          const pinchTerm = -Math.pow(Math.sin(theta), 2) * saddlePinch * (1 - t * 0.35);
          const r = Math.max(16, baseR * (1 + dipoleWave + pinchTerm));
          const x1 = cx + Math.cos(theta) * r * 1.18;
          const y1 = cy + Math.sin(theta) * r * 0.88;
          const x2 = cx + Math.cos(theta) * (r + 5) * 1.18;
          const y2 = cy + Math.sin(theta) * (r + 5) * 0.88;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }

    // Subtle dipole pole crosshairs
    ctx.strokeStyle = 'rgba(148, 184, 214, 0.34)';
    ctx.lineWidth = 0.9;
    for (const dir of [-1, 1]) {
      const px = cx + dir * poleSep;
      ctx.beginPath();
      ctx.moveTo(px - 5, cy);
      ctx.lineTo(px + 5, cy);
      ctx.moveTo(px, cy - 5);
      ctx.lineTo(px, cy + 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * M2: Catenary Tension Loom — 11 suspended architectural cables + plumb-line ticks
   */
  private drawCatenaryTensionLoom(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    const leftX = w * 0.14;
    const rightX = w * 0.86;
    const span = rightX - leftX;
    const topY = h * 0.24;
    const botY = h * 0.72;
    const cables = 11;

    // Anchor pylons
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, topY - 14);
    ctx.lineTo(leftX, botY + 14);
    ctx.moveTo(rightX, topY - 14);
    ctx.lineTo(rightX, botY + 14);
    ctx.stroke();

    const maxSag = h * (0.045 + Math.max(0, this.m2SagPos) * 0.19);
    const apexShift = this.m2Pan * 0.26; // lateral nadir shift

    for (let c = 0; c < cables; c++) {
      const frac = c / (cables - 1);
      const yBase = topY + frac * (botY - topY);
      const tiltOffset = (frac - 0.5) * this.m2Tilt * 32;
      const cableSag = maxSag * (0.55 + Math.sin(frac * Math.PI) * 0.65);

      const isPrimary = c === Math.floor(cables / 2);
      ctx.strokeStyle = isPrimary
        ? 'rgba(226, 232, 240, 0.72)'
        : `rgba(203, 213, 225, ${(0.22 + (1 - Math.abs(frac - 0.5) * 1.4) * 0.34).toFixed(3)})`;
      ctx.lineWidth = isPrimary ? 1.55 : 1.0;

      // Anchor nodes
      ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.fillRect(leftX - 2, yBase - tiltOffset - 1.5, 4, 3);
      ctx.fillRect(rightX - 2, yBase + tiltOffset - 1.5, 4, 3);

      let nadirX = leftX + span * 0.5;
      let nadirY = -Infinity;

      ctx.beginPath();
      const segs = 64;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs; // 0..1
        const x = leftX + u * span;
        const linearY = yBase - tiltOffset + u * (tiltOffset * 2);
        // Asymmetric catenary profile shifted by panBalance
        const centered = (u - (0.5 + apexShift)) * 2;
        const catenary = Math.max(0, 1 - Math.pow(centered, 2)) * (0.85 + 0.15 * Math.cosh(centered * 0.9));
        const sag = cableSag * catenary * Math.sin(u * Math.PI);
        const y = linearY + sag;
        if (y > nadirY) {
          nadirY = y;
          nadirX = x;
        }
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Delicate plumb-line nadir tick
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(nadirX, nadirY);
      ctx.lineTo(nadirX, nadirY + 7);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * M3: Phase-Slip Lissajous Ribbon — central stereo-coupled double-rail calligraphic ribbon
   */
  private drawLissajousCausticRibbon(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    tSec: number
  ): void {
    ctx.save();
    const cx = w * 0.5;
    const cy = h * 0.5;
    const minDim = Math.min(w, h);

    // Subtle trail ghosts from persistent ribbon history
    const trailCount = this.m3Trail.length;
    for (let hIdx = 0; hIdx < trailCount; hIdx += 4) {
      const sample = this.m3Trail[hIdx];
      const recency = (hIdx + 1) / Math.max(1, trailCount);
      const isLatest = hIdx >= trailCount - 4;
      if (isLatest) continue;
      this.strokeLissajousPass(
        ctx,
        cx,
        cy,
        minDim,
        sample.lRms,
        sample.rRms,
        sample.centroid,
        sample.phase,
        sample.tSec,
        recency * 0.22,
        false
      );
    }

    // Primary foreground double-rail ribbon with torsion ribs
    this.strokeLissajousPass(
      ctx,
      cx,
      cy,
      minDim,
      this.m3L,
      this.m3R,
      this.m3Centroid,
      this.m3Phase,
      tSec,
      0.92,
      true
    );

    ctx.restore();
  }

  private strokeLissajousPass(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    minDim: number,
    lRms: number,
    rRms: number,
    centroid: number,
    phaseCorr: number,
    tSec: number,
    alpha: number,
    drawRibbonBody: boolean
  ): void {
    const rx = minDim * (0.14 + lRms * 0.26);
    const ry = minDim * (0.14 + rRms * 0.24);
    const phi = Math.acos(Math.max(-1, Math.min(1, phaseCorr)));
    const freqA = 2 + Math.floor(centroid * 2.2);
    const freqB = 3 + (centroid > 0.55 ? 1 : 0);
    const rot = tSec * 0.38;
    const pts = 140;

    const railA: Array<[number, number]> = [];
    const railB: Array<[number, number]> = [];

    for (let i = 0; i <= pts; i++) {
      const u = (i / pts) * Math.PI * 2;
      const x0 = Math.sin(freqA * u + rot) * rx;
      const y0 = Math.sin(freqB * u + rot + phi) * ry;

      // Analytic tangent for clean ribbon normal offset
      const dx = freqA * Math.cos(freqA * u + rot) * rx;
      const dy = freqB * Math.cos(freqB * u + rot + phi) * ry;
      const len = Math.hypot(dx, dy) + 1e-4;
      const nx = -dy / len;
      const ny = dx / len;

      const ribbonHalfWidth = (3.5 + centroid * 11) * (0.45 + 0.55 * Math.abs(Math.sin(u * 2 + rot)));
      railA.push([cx + x0 + nx * ribbonHalfWidth, cy + y0 + ny * ribbonHalfWidth]);
      railB.push([cx + x0 - nx * ribbonHalfWidth, cy + y0 - ny * ribbonHalfWidth]);
    }

    if (drawRibbonBody) {
      // Translucent caustic ribbon interior fill
      ctx.fillStyle = `rgba(56, 189, 248, ${(alpha * 0.085).toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const [x, y] = railA[i];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = pts; i >= 0; i--) {
        const [x, y] = railB[i];
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();

      // Torsion chord cross-ribs keyed to spectralCentroid
      const ribStride = Math.max(3, Math.round(9 - centroid * 5));
      ctx.strokeStyle = `rgba(56, 189, 248, ${(alpha * 0.28).toFixed(3)})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let i = 0; i <= pts; i += ribStride) {
        ctx.moveTo(railA[i][0], railA[i][1]);
        ctx.lineTo(railB[i][0], railB[i][1]);
      }
      ctx.stroke();
    }

    // Outer calibrated Ice Cyan rails
    ctx.strokeStyle = `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
    ctx.lineWidth = drawRibbonBody ? 1.65 : 1.0;
    ctx.beginPath();
    for (let i = 0; i <= pts; i++) {
      if (i === 0) ctx.moveTo(railA[i][0], railA[i][1]);
      else ctx.lineTo(railA[i][0], railA[i][1]);
    }
    ctx.stroke();

    if (drawRibbonBody) {
      ctx.strokeStyle = `rgba(186, 230, 253, ${(alpha * 0.72).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i <= pts; i++) {
        if (i === 0) ctx.moveTo(railB[i][0], railB[i][1]);
        else ctx.lineTo(railB[i][0], railB[i][1]);
      }
      ctx.stroke();
    }
  }

  /**
   * M4: Transient Voronoi Fracture Grid — sparse amber onset shards & impact reticles
   */
  private drawVoronoiFractures(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    for (const shard of this.m4Shards) {
      const progress = shard.ageSec / shard.lifeSec;
      const decay = Math.pow(1 - progress, 1.45);
      const alpha = decay * shard.intensity;
      if (alpha <= 0.02) continue;

      const x = shard.xNorm * w;
      const y = shard.yNorm * h;
      const r = shard.radius * (0.65 + progress * 0.5);

      // Irregular polygonal fracture cell
      const verts: Array<[number, number]> = [];
      for (let i = 0; i < shard.sides; i++) {
        const a = shard.rotation + (i / shard.sides) * Math.PI * 2;
        const radMod = 1 + Math.sin(i * 2.7 + shard.rotation) * shard.jitter;
        verts.push([x + Math.cos(a) * r * radMod, y + Math.sin(a) * r * radMod]);
      }

      ctx.strokeStyle = `rgba(245, 158, 11, ${(alpha * 0.88).toFixed(3)})`;
      ctx.lineWidth = 1.0 + decay * 0.75;
      ctx.beginPath();
      for (let i = 0; i < verts.length; i++) {
        if (i === 0) ctx.moveTo(verts[i][0], verts[i][1]);
        else ctx.lineTo(verts[i][0], verts[i][1]);
      }
      ctx.closePath();
      ctx.stroke();

      // Internal radial crack lines to alternating vertices
      ctx.strokeStyle = `rgba(251, 191, 36, ${(alpha * 0.45).toFixed(3)})`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let i = 0; i < verts.length; i += 2) {
        ctx.moveTo(x, y);
        ctx.lineTo(verts[i][0], verts[i][1]);
      }
      ctx.stroke();

      // Crisp calibrated crosshair impact reticle
      const cross = 4 + decay * 5;
      ctx.strokeStyle = `rgba(254, 243, 199, ${(alpha * 0.92).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x - cross, y);
      ctx.lineTo(x + cross, y);
      ctx.moveTo(x, y - cross);
      ctx.lineTo(x, y + cross);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * M5: Entropy Vernier Calipers — perimeter drafting scales & aperture jaws
   */
  private drawEntropyVerniers(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    const pad = 22;
    const jawSpanH = (w - pad * 2) * (0.24 + (1 - this.m5MidRms) * 0.24);
    const jawSpanV = (h - pad * 2) * (0.22 + (1 - this.m5MidRms) * 0.22);

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
    ctx.lineWidth = 1;

    // Top & bottom calibrated perimeter rails
    ctx.beginPath();
    ctx.moveTo(pad, pad);
    ctx.lineTo(w - pad, pad);
    ctx.moveTo(pad, h - pad);
    ctx.lineTo(w - pad, h - pad);
    // Left & right perimeter rails
    ctx.moveTo(pad, pad);
    ctx.lineTo(pad, h - pad);
    ctx.moveTo(w - pad, pad);
    ctx.lineTo(w - pad, h - pad);
    ctx.stroke();

    // Tick subdivision density driven rapidly by zeroCrossingRate
    const hTicks = Math.round(18 + this.m5Zcr * 44);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.42)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (let i = 0; i <= hTicks; i++) {
      const x = pad + (i / hTicks) * (w - pad * 2);
      const len = i % 5 === 0 ? 9 : 4;
      ctx.moveTo(x, pad);
      ctx.lineTo(x, pad + len);
      ctx.moveTo(x, h - pad);
      ctx.lineTo(x, h - pad - len);
    }
    const vTicks = Math.round(12 + this.m5Zcr * 28);
    for (let j = 0; j <= vTicks; j++) {
      const y = pad + (j / vTicks) * (h - pad * 2);
      const len = j % 4 === 0 ? 9 : 4;
      ctx.moveTo(pad, y);
      ctx.lineTo(pad + len, y);
      ctx.moveTo(w - pad, y);
      ctx.lineTo(w - pad - len, y);
    }
    ctx.stroke();

    // Sliding mechanical aperture jaws (driven by midRms)
    const jawTopLeft = pad + jawSpanH * 0.5;
    const jawTopRight = w - pad - jawSpanH * 0.5;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    // Top jaw brackets
    ctx.moveTo(jawTopLeft, pad - 4);
    ctx.lineTo(jawTopLeft, pad + 14);
    ctx.lineTo(jawTopLeft + 10, pad + 14);
    ctx.moveTo(jawTopRight, pad - 4);
    ctx.lineTo(jawTopRight, pad + 14);
    ctx.lineTo(jawTopRight - 10, pad + 14);
    // Bottom jaw brackets
    ctx.moveTo(jawTopLeft, h - pad + 4);
    ctx.lineTo(jawTopLeft, h - pad - 14);
    ctx.lineTo(jawTopLeft + 10, h - pad - 14);
    ctx.moveTo(jawTopRight, h - pad + 4);
    ctx.lineTo(jawTopRight, h - pad - 14);
    ctx.lineTo(jawTopRight - 10, h - pad - 14);
    ctx.stroke();

    // Tonal-vs-Noise diagonal entropy hatching inside left/right caliper bars (spectralFlatness)
    const hatchHeight = (h - pad * 2 - jawSpanV) * Math.max(0.12, this.m5Flatness);
    const midY = h * 0.5;
    const hatchStep = Math.max(5, Math.round(14 - this.m5Flatness * 8));
    ctx.strokeStyle = `rgba(148, 184, 214, ${(0.24 + this.m5Flatness * 0.45).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let y = midY - hatchHeight * 0.5; y <= midY + hatchHeight * 0.5; y += hatchStep) {
      ctx.moveTo(pad + 2, y);
      ctx.lineTo(pad + 13, y + 6);
      ctx.moveTo(w - pad - 2, y);
      ctx.lineTo(w - pad - 13, y + 6);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawCrosshairProbe(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    probe: CrosshairProbe,
    frame: MixedStereoFrame
  ): void {
    const px = Math.round(probe.xNorm * w) + 0.5;
    const py = Math.round(probe.yNorm * h) + 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
    ctx.stroke();
    ctx.setLineDash([]);

    const label = `X ${(probe.xNorm * 2 - 1).toFixed(2)}  Y ${(1 - probe.yNorm * 2).toFixed(2)}  ρ ${frame.phaseCorrelation.toFixed(2)}`;
    ctx.font = '11px "IBM Plex Mono", monospace';
    const textW = ctx.measureText(label).width;
    const bx = Math.min(w - textW - 20, px + 10);
    const by = Math.max(24, py - 10);

    ctx.fillStyle = 'rgba(8, 11, 17, 0.88)';
    ctx.fillRect(bx - 6, by - 13, textW + 12, 18);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
    ctx.strokeRect(bx - 6, by - 13, textW + 12, 18);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(label, bx, by);
    ctx.restore();
  }
}
