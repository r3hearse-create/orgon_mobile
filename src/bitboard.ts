// Packed 1-Bit / 3-Bit Octal RGB Bit-Board Engine with Real-Time Error = World ^ Motor

import { compileWaveString, popcount32 } from './grammar.ts';

export type GeomMode = 'radial' | 'grating' | 'hybrid';
export type AluOp = 'XOR' | 'AND' | 'MAJ';
export type BoardViewMode = 'rgb3' | 'world' | 'motor' | 'error' | 'inhibit' | 'internal';
export type InternalFusionMode = 'weighted_maj' | 'shells' | 'xor';

export interface InternalLayerInput {
  z: number;
  word: string;
  surprise: number;
  energy: number;
}

export interface InternalWorldMetrics {
  activeLayers: number;
  density: number;
  coherence: number;
}

export interface ErrorMetrics {
  errorRate: number; // 0..1 (0 = lock, 0.5 = random static, 1 = exact anti-phase)
  coherence: number; // 0..1 (|errorRate - 0.5| * 2)
  antiPhase: boolean; // true if errorRate > 0.65
  undershootRate: number; // E_plus = World & ~Motor
  overshootRate: number; // E_minus = ~World & Motor
  signedBias: number; // undershoot - overshoot
  worldDensity: number;
  motorDensity: number;
  bytesPerPlane: number;
}

export class BitBoardEngine {
  readonly width: number;
  readonly height: number;
  readonly totalPixels: number;
  readonly wordCount: number;
  readonly chunksX: number;
  readonly chunksY: number;

  // Packed 1-bit bit-planes (32 horizontal pixels per uint32)
  readonly world: Uint32Array;
  readonly motor: Uint32Array;
  readonly error: Uint32Array;
  readonly ePlus: Uint32Array; // World & ~Motor (undershoot / faint)
  readonly eMinus: Uint32Array; // ~World & Motor (overshoot / excess)
  readonly internalWorld: Uint32Array; // Unified multi-layer resonance profile combining z = 0..15!

  // Local chunk error density (chunksX * chunksY)
  readonly chunkError: Float32Array;
  readonly chunkWorld: Float32Array;

  private sqrtLut: Uint16Array;

  constructor(width = 256, height = 256, chunksX = 8, chunksY = 8) {
    if ((width & 31) !== 0) {
      throw new Error('BitBoard width must be a multiple of 32');
    }
    this.width = width;
    this.height = height;
    this.totalPixels = width * height;
    this.wordCount = this.totalPixels >>> 5;
    this.chunksX = chunksX;
    this.chunksY = chunksY;

    this.world = new Uint32Array(this.wordCount);
    this.motor = new Uint32Array(this.wordCount);
    this.error = new Uint32Array(this.wordCount);
    this.ePlus = new Uint32Array(this.wordCount);
    this.eMinus = new Uint32Array(this.wordCount);
    this.internalWorld = new Uint32Array(this.wordCount);

    this.chunkError = new Float32Array(chunksX * chunksY);
    this.chunkWorld = new Float32Array(chunksX * chunksY);

    // Precompute integer sqrt LUT up to max possible dist^2
    const maxDist2 = width * width + height * height + 1;
    this.sqrtLut = new Uint16Array(Math.min(maxDist2, 524288));
    for (let i = 0; i < this.sqrtLut.length; i++) {
      this.sqrtLut[i] = Math.sqrt(i) | 0;
    }
  }

  /**
   * Synthesize a wave token string into a 1-bit packed plane using pure integer bitwise arithmetic.
   */
  synthesizePlane(
    target: Uint32Array,
    waveString: string,
    geomMode: GeomMode,
    aluOp: AluOp,
    phaseDrift = 0,
  ): void {
    const compiled = compileWaveString(waveString, this.width, this.height);
    const { regs, elastic } = compiled;
    const nRegs = regs.length;
    const W = this.width;
    const H = this.height;
    const halfW = W >> 1;
    const halfH = H >> 1;
    const wordsPerRow = W >>> 5;

    const hasElastic = elastic !== null;
    const elPeriod = hasElastic ? 8 + (elastic!.oct + 1) * 4 + (elastic!.n & 7) : 16;
    const elDuty = hasElastic ? Math.max(24, Math.min(232, 128 + (elastic!.oct - 3) * 14)) : 128;
    const elMod = hasElastic ? elastic!.n + 3 : 4;
    const lut = this.sqrtLut;
    const lutMax = lut.length - 1;
    const drift = phaseDrift & 255;

    for (let y = 0; y < H; y++) {
      const rowBase = y * wordsPerRow;
      const dyCenter = y - halfH;

      for (let wx = 0; wx < wordsPerRow; wx++) {
        let wordBits = 0;
        const xStart = wx << 5;

        for (let b = 0; b < 32; b++) {
          const x = xStart + b;
          let acc = aluOp === 'AND' ? 1 : 0;
          let sumBits = 0;

          for (let r = 0; r < nRegs; r++) {
            const reg = regs[r];
            let ph = 0;

            if (geomMode === 'radial') {
              const dx = x - reg.cx;
              const dy = y - reg.cy;
              const d2 = dx * dx + dy * dy;
              const dist = d2 <= lutMax ? lut[d2] : (Math.sqrt(d2) | 0);
              ph = (dist * reg.baseFreq + ((reg.chirp * d2) >> 5) + reg.phase + drift) & 255;
            } else if (geomMode === 'grating') {
              const dx = x - halfW;
              const lin = (dx * reg.u + dyCenter * reg.v) >> 1;
              const warp = (reg.chirp * (dx * dx - dyCenter * dyCenter)) >> 6;
              ph = (lin + warp + reg.phase + drift) & 255;
            } else {
              const dx = x - reg.cx;
              const dy = y - reg.cy;
              const d2 = dx * dx + dy * dy;
              const dist = d2 <= lutMax ? lut[d2] : (Math.sqrt(d2) | 0);
              const lin = ((x - halfW) * reg.u + dyCenter * reg.v) >> 2;
              ph = (dist * reg.baseFreq + lin + ((reg.chirp * d2) >> 6) + reg.phase + drift) & 255;
            }

            const bit = ph < reg.duty ? 1 : 0;
            if (aluOp === 'XOR') acc ^= bit;
            else if (aluOp === 'AND') acc &= bit;
            else sumBits += bit;
          }

          let outBit = aluOp === 'MAJ' ? (sumBits * 2 >= nRegs ? 1 : 0) : acc;

          if (hasElastic) {
            const bgPhase = ((x * elPeriod + y * (elPeriod ^ 5)) >> 1) & 255;
            const bgBit = bgPhase < elDuty ? 1 : 0;
            if (((x ^ y) % elMod) === 0) {
              outBit ^= bgBit;
            }
          }

          if (outBit) {
            wordBits |= 1 << b;
          }
        }

        target[rowBase + wx] = wordBits >>> 0;
      }
    }
  }

  /**
   * Compute third real-time Error Bit-Board (World ^ Motor), signed split (E_plus, E_minus),
   * global popcount metrics, and per-chunk local error densities.
   */
  computeError(): ErrorMetrics {
    const wc = this.wordCount;
    const W = this.world;
    const M = this.motor;
    const E = this.error;
    const EP = this.ePlus;
    const EM = this.eMinus;

    let errorOnes = 0;
    let ePlusOnes = 0;
    let eMinusOnes = 0;
    let worldOnes = 0;
    let motorOnes = 0;

    for (let i = 0; i < wc; i++) {
      const w = W[i];
      const m = M[i];
      const e = (w ^ m) >>> 0;
      const ep = (w & ~m) >>> 0;
      const em = (~w & m) >>> 0;

      E[i] = e;
      EP[i] = ep;
      EM[i] = em;

      errorOnes += popcount32(e);
      ePlusOnes += popcount32(ep);
      eMinusOnes += popcount32(em);
      worldOnes += popcount32(w);
      motorOnes += popcount32(m);
    }

    // Per-chunk error & world densities
    const wordsPerRow = this.width >>> 5;
    const chunkWWords = wordsPerRow / this.chunksX;
    const chunkHRows = this.height / this.chunksY;
    const chunkPixels = chunkWWords * 32 * chunkHRows;

    for (let cy = 0; cy < this.chunksY; cy++) {
      const y0 = cy * chunkHRows;
      for (let cx = 0; cx < this.chunksX; cx++) {
        const wx0 = cx * chunkWWords;
        let cErr = 0;
        let cWld = 0;
        for (let dy = 0; dy < chunkHRows; dy++) {
          const rowOff = (y0 + dy) * wordsPerRow + wx0;
          for (let dw = 0; dw < chunkWWords; dw++) {
            cErr += popcount32(E[rowOff + dw]);
            cWld += popcount32(W[rowOff + dw]);
          }
        }
        const idx = cy * this.chunksX + cx;
        this.chunkError[idx] = cErr / chunkPixels;
        this.chunkWorld[idx] = cWld / chunkPixels;
      }
    }

    const total = this.totalPixels;
    const errorRate = errorOnes / total;
    const undershootRate = ePlusOnes / total;
    const overshootRate = eMinusOnes / total;

    return {
      errorRate,
      coherence: Math.abs(errorRate - 0.5) * 2,
      antiPhase: errorRate > 0.65,
      undershootRate,
      overshootRate,
      signedBias: undershootRate - overshootRate,
      worldDensity: worldOnes / total,
      motorDensity: motorOnes / total,
      bytesPerPlane: this.totalPixels >>> 3,
    };
  }

  /**
   * Extract a 1-bit row scanline as bipolar [-1, +1] floats for raw 1-bit PDM audio synthesis.
   */
  extractScanlinePDM(board: Uint32Array, row: number): Float32Array {
    const clampedRow = Math.max(0, Math.min(this.height - 1, row));
    const wordsPerRow = this.width >>> 5;
    const rowBase = clampedRow * wordsPerRow;
    const out = new Float32Array(this.width);
    for (let wx = 0; wx < wordsPerRow; wx++) {
      const word = board[rowBase + wx];
      const base = wx << 5;
      for (let b = 0; b < 32; b++) {
        out[base + b] = (word >>> b) & 1 ? 1.0 : -1.0;
      }
    }
    return out;
  }

  /**
   * Combine active layer predictions across signed depth z in [-64..+64] into ONE unified 1-bit Internal World resonance profile.
   * - weighted_maj: Confidence-weighted multi-scale majority interference (coherent layers reinforce; disagreement carves crisp moiré)
   * - shells: Concentric depth shells mapping z=0 (center motor core) -> |z|=64 (outer deep crystal rim) with XOR boundary moiré
   * - xor: Pure multi-layer XOR superposition across representative active layers
   */
  synthesizeInternalWorld(
    layers: readonly InternalLayerInput[],
    fusionMode: InternalFusionMode = 'weighted_maj',
    phaseDrift = 0,
  ): InternalWorldMetrics {
    const W = this.width;
    const H = this.height;
    const halfW = W >> 1;
    const halfH = H >> 1;
    const wordsPerRow = W >>> 5;
    const lut = this.sqrtLut;
    const lutMax = lut.length - 1;
    const drift = phaseDrift & 255;

    // Filter populated layers and subsample up to 17 evenly spaced layers across [-64..+64] to keep 60fps on mobile
    const populated: InternalLayerInput[] = [];
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      if (L.word && L.word.trim()) populated.push(L);
    }

    const MAX_FUSION_LAYERS = 17;
    const chosen: InternalLayerInput[] = [];
    if (populated.length <= MAX_FUSION_LAYERS) {
      for (let i = 0; i < populated.length; i++) chosen.push(populated[i]);
    } else {
      const stride = (populated.length - 1) / (MAX_FUSION_LAYERS - 1);
      for (let k = 0; k < MAX_FUSION_LAYERS; k++) {
        chosen.push(populated[Math.round(k * stride)]);
      }
    }

    const active: Array<{
      z: number;
      cx: number;
      cy: number;
      baseFreq: number;
      chirp: number;
      duty: number;
      phase: number;
      weight: number;
    }> = [];

    let cohSum = 0;
    for (let i = 0; i < chosen.length; i++) {
      const L = chosen[i];
      const comp = compileWaveString(L.word, W, H);
      const reg = comp.regs[0];
      if (!reg) continue;
      // Scale spatial frequency symmetrically by |z|/64: surface z=0 = fine crisp ripples, |z|=64 = broad macro contours
      const absZ = Math.min(64, Math.abs(L.z));
      const depthNorm = absZ / 64;
      const depthScale = Math.max(1, Math.round(reg.baseFreq * (1.2 - depthNorm * 0.68)));
      // Signed spiral handedness: +z spirals clockwise, -z spirals counter-clockwise for rich chiral moiré!
      const sign = L.z < 0 ? -1 : 1;
      const angle = sign * (absZ * 2.399963) + (reg.phase / 255) * 0.4;
      const offsetR = absZ === 0 ? 0 : Math.min(halfW * 0.36, 6 + depthNorm * (halfW * 0.32));
      const cx = (halfW + Math.cos(angle) * offsetR) | 0;
      const cy = (halfH + Math.sin(angle) * offsetR) | 0;
      const conf = Math.max(0.15, 1 - L.surprise);
      const weight = Math.max(1, Math.round(conf * (4 + L.energy * 6)));
      cohSum += conf;

      active.push({
        z: L.z,
        cx,
        cy,
        baseFreq: depthScale,
        chirp: reg.chirp,
        duty: reg.duty,
        phase: (reg.phase + L.z * 17) & 255,
        weight,
      });
    }

    if (active.length === 0) {
      this.internalWorld.fill(0);
      return { activeLayers: 0, density: 0, coherence: 0 };
    }

    const nAct = active.length;
    const maxR = Math.max(1, Math.min(halfW, halfH));
    let ones = 0;

    for (let y = 0; y < H; y++) {
      const rowBase = y * wordsPerRow;
      const dyC = y - halfH;
      const dyC2 = dyC * dyC;

      for (let wx = 0; wx < wordsPerRow; wx++) {
        let wordBits = 0;
        const xStart = wx << 5;

        for (let b = 0; b < 32; b++) {
          const x = xStart + b;
          let outBit = 0;

          if (fusionMode === 'shells') {
            const dxC = x - halfW;
            const cD2 = dxC * dxC + dyC2;
            const cDist = cD2 <= lutMax ? lut[cD2] : (Math.sqrt(cD2) | 0);
            const shellIdx = Math.min(nAct - 1, Math.floor((cDist / maxR) * nAct));
            const L = active[shellIdx];
            const dx = x - L.cx;
            const dy = y - L.cy;
            const d2 = dx * dx + dy * dy;
            const dist = d2 <= lutMax ? lut[d2] : (Math.sqrt(d2) | 0);
            const ph = (dist * L.baseFreq + ((L.chirp * d2) >> 6) + L.phase + drift) & 255;
            outBit = ph < L.duty ? 1 : 0;
            // XOR with neighbor shell at boundary for organic moiré seam
            if (shellIdx + 1 < nAct) {
              const L2 = active[shellIdx + 1];
              const dx2 = x - L2.cx;
              const dy2 = y - L2.cy;
              const d2b = dx2 * dx2 + dy2 * dy2;
              const dist2 = d2b <= lutMax ? lut[d2b] : (Math.sqrt(d2b) | 0);
              const ph2 = (dist2 * L2.baseFreq + L2.phase + drift) & 255;
              if ((cDist & 7) < 2) outBit ^= ph2 < L2.duty ? 1 : 0;
            }
          } else if (fusionMode === 'xor') {
            let acc = 0;
            for (let k = 0; k < nAct; k++) {
              const L = active[k];
              const dx = x - L.cx;
              const dy = y - L.cy;
              const d2 = dx * dx + dy * dy;
              const dist = d2 <= lutMax ? lut[d2] : (Math.sqrt(d2) | 0);
              const ph = (dist * L.baseFreq + ((L.chirp * d2) >> 6) + L.phase + drift) & 255;
              acc ^= ph < L.duty ? 1 : 0;
            }
            outBit = acc;
          } else {
            // weighted_maj: confidence-weighted multi-scale resonance vote
            let vote = 0;
            for (let k = 0; k < nAct; k++) {
              const L = active[k];
              const dx = x - L.cx;
              const dy = y - L.cy;
              const d2 = dx * dx + dy * dy;
              const dist = d2 <= lutMax ? lut[d2] : (Math.sqrt(d2) | 0);
              const ph = (dist * L.baseFreq + ((L.chirp * d2) >> 6) + L.phase + drift) & 255;
              vote += ph < L.duty ? L.weight : -L.weight;
            }
            outBit = vote >= 0 ? 1 : 0;
          }

          if (outBit) {
            wordBits |= 1 << b;
          }
        }

        const u32 = wordBits >>> 0;
        this.internalWorld[rowBase + wx] = u32;
        ones += popcount32(u32);
      }
    }

    return {
      activeLayers: nAct,
      density: ones / this.totalPixels,
      coherence: cohSum / nAct,
    };
  }

  /**
   * Render packed bit-planes to an RGBA ImageData buffer.
   * - rgb3:     White (0/0 lock), Green #00B800 (1/1 lock), Red #FF0000 (undershoot W&~M), Blue #0000FF (overshoot ~W&M)
   * - world:    Crisp 1-bit Black on White (or Red on White when tint=true)
   * - motor:    Crisp 1-bit Black on White (or Green on White when tint=true)
   * - error:    Crisp 1-bit Black on White (or Blue on White when tint=true)
   * - internal: Crisp 1-bit Pure Black on Pure White unified multi-layer Internal World resonance profile
   */
  renderRGBA(
    rgba: Uint8ClampedArray,
    mode: BoardViewMode,
    tintedMini = false,
  ): void {
    const wc = this.wordCount;
    const W = this.world;
    const M = this.motor;

    if (mode === 'rgb3') {
      for (let wi = 0; wi < wc; wi++) {
        const w = W[wi];
        const m = M[wi];
        const pxBase = wi << 7; // 32 pixels * 4 bytes

        for (let b = 0; b < 32; b++) {
          const wb = (w >>> b) & 1;
          const mb = (m >>> b) & 1;
          const p = pxBase + (b << 2);

          if (wb === 0 && mb === 0) {
            // Locked silence: Pure White
            rgba[p] = 255;
            rgba[p + 1] = 255;
            rgba[p + 2] = 255;
          } else if (wb === 1 && mb === 1) {
            // Locked constructive resonance: Bold Primary Green
            rgba[p] = 0;
            rgba[p + 1] = 184;
            rgba[p + 2] = 0;
          } else if (wb === 1 && mb === 0) {
            // Undershoot (World present, Motor missing): Bold Primary Red
            rgba[p] = 255;
            rgba[p + 1] = 0;
            rgba[p + 2] = 0;
          } else {
            // Overshoot (Motor firing where World is quiet): Bold Primary Blue
            rgba[p] = 0;
            rgba[p + 1] = 0;
            rgba[p + 2] = 255;
          }
          rgba[p + 3] = 255;
        }
      }
      return;
    }

    const src =
      mode === 'world'
        ? this.world
        : mode === 'motor'
          ? this.motor
          : mode === 'inhibit'
            ? this.ePlus
            : mode === 'internal'
              ? this.internalWorld
              : this.error;
    let rOn = 0;
    let gOn = 0;
    let bOn = 0;
    if (tintedMini && mode !== 'internal') {
      if (mode === 'world') {
        rOn = 255;
        gOn = 0;
        bOn = 0;
      } else if (mode === 'motor') {
        rOn = 0;
        gOn = 184;
        bOn = 0;
      } else {
        rOn = 0;
        gOn = 0;
        bOn = 255;
      }
    }

    for (let wi = 0; wi < wc; wi++) {
      const word = src[wi];
      const pxBase = wi << 7;
      for (let b = 0; b < 32; b++) {
        const bit = (word >>> b) & 1;
        const p = pxBase + (b << 2);
        if (bit) {
          rgba[p] = rOn;
          rgba[p + 1] = gOn;
          rgba[p + 2] = bOn;
        } else {
          rgba[p] = 255;
          rgba[p + 1] = 255;
          rgba[p + 2] = 255;
        }
        rgba[p + 3] = 255;
      }
    }
  }
}
