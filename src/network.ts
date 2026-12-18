// 500k-1M Scale Structure-of-Arrays (SoA) Outward-Branching Wave Network
// - Full A..Z Positional Base-8 word-groups propagating hop-by-hop via double-buffered wavefront queues
// - Aligned Circle-Ring (default) or Straight-Bar ports
// - Continuous Depth Gradient z in [0..15] (Signal Speed ↓, Max Word Length ↑)
// - Organic Terminal Crystallization on Stopping Condition (Size or Symmetry)
// - Pure Option B Universal Gate: Dual-Channel INHIBIT(Arriving, Prediction)
// - Spatial-Snap Fan-In Convergence into Shared Terminals + Outgoing Fan-Out Adjacency

import {
  MAX_PACKED_SYMS,
  chiralCoordinateDescent,
  computeExactSequenceSurprise,
  computeRelativeSurprise,
  evaluateWordBuf,
  hashWordBuf64,
  inhibit32,
  packGenome,
  packWordGroupToBuf,
  popcount32,
  surpriseMaskToBuf,
  synthesizeDirectedOperatorFromBuf,
  unpackWordGroupFromBuf,
  type Operator,
  type WordEvalMeta,
} from './grammar.ts';
import { EpisodicWaveMemory, type MemoryStats } from './memory.ts';

export type PortLayout = 'circle' | 'straight';

export const ROLE_CRYSTALLIZED = 0;
export const ROLE_INPUT_PORT = 1;
export const ROLE_MOTOR_PORT = 2;

export const FLAG_ALIVE = 1;
export const FLAG_ACTIVE = 2;
export const FLAG_WINNER = 4;
export const FLAG_FROZEN = 8;
export const FLAG_PERMANENT = 16; // Long-term consolidated memory: chiral operators locked against mutation/pruning!

// Dimensionless Base-8 Octave Axiom Constants (zero arbitrary variable units!)
export const OCTAVE = 8;
export const OCTAVE_SQ = 64; // 8^2
export const RING_RADIUS = 1 / OCTAVE; // 0.125 of normalized canvas span
export const DEFAULT_SNAP_RATIO = 3 / OCTAVE; // 3/8 of RING_RADIUS
export const DEFAULT_SNAP_RADIUS = RING_RADIUS * DEFAULT_SNAP_RATIO; // 3/64 = 0.046875
export const MAX_FAN_IN = OCTAVE; // 8 convergent branches per hub
export const CONSOLIDATION_THRESHOLD = OCTAVE_SQ; // 64 (8^2 sustained resonant wins -> FLAG_PERMANENT)
export const MOTOR_FIRE_THRESHOLD = OCTAVE_SQ; // 64 (8 * 8 fixed-point octave fire accumulator)
export const TRUST_MAX = OCTAVE_SQ; // 64
export const TRUST_INIT = OCTAVE_SQ >> 1; // 32 (1/2)
export const TRUST_PRUNE = OCTAVE; // 8 (1/8)
export const TRUST_PERM_FLOOR = 6 * OCTAVE; // 48 (3/4)
export const LAYER_MIN = -OCTAVE_SQ; // -64 (8^2 descending polarity layers)
export const LAYER_MAX = OCTAVE_SQ; // +64 (8^2 ascending polarity layers)
export const LAYER_COUNT = LAYER_MAX - LAYER_MIN + 1; // 129 signed layers (-64..0..+64)
export const LAYER_ZERO_IDX = -LAYER_MIN; // 64

export interface NeuromodulatorState {
  dopamine: number; // 0..1: learning progress (Δρ_s > 0) + reward -> myelination & engram commit
  adrenaline: number; // 0..1: acute surprise spike / polarity flip -> drops fire threshold (64->32) & speeds deep strides
  cortisol: number; // 0..1: chronic unresolved error -> widens novelty floor (1/8->3/8) & drives bypass/backtrack
  calm: number; // 0..1: homeostatic resonance stability
}

// Formalized Chron: temporal observer-observed trajectory resolving static contrast ambiguity
// (same-axis faint overlap vs constructive +z contrast vs opponent -z temporal beating)
export type ChronRegime = 'FAINT_OVERLAP' | 'CONTRAST' | 'OPPONENT_BEAT' | 'SEARCH';

export interface ChronState {
  lockRatio: number; // 0..1: dimensionless settling depth over 1 octave (fast lock = same-axis overlap)
  beatRate: number; // 0..1: 8-tick rolling observer-observed polarity flip rate (high = opponent beat)
  polarity: number; // -1..+1: directional contrast balance (+z constructive vs -z opponent inhibition)
  settlingTicks: number; // consecutive ticks without observer-observed sign reversal
  regime: ChronRegime;
}

export interface MotorResonanceProfile {
  index: number;
  terminalId: number;
  word: string;
  charge: number; // 0..1 normalized fire charge
  fired: boolean;
  bandWeights: number[]; // normalized 8-band relative ratios A..H for this motor's own resonance profile
  centroid: number; // 0..7
  slope: number; // -1..+1 normalized contour slope
  placeScale: number; // positional base-8 octave register multiplier
  chronLock: number; // 0..1 per-motor Chron settling lock -> resonator Q sharpness
  chronBeat: number; // 0..1 per-motor Chron temporal beat -> resonator shimmer
  chronPolarity: number; // -1..+1 per-motor observer-observed polarity -> harmonic tilt
}

export interface DepthProfileBin {
  z: number;
  speedStride: number;
  maxLen: number;
  terminalCount: number;
  avgSurprise: number;
}

export interface LayerContentState {
  z: number;
  terminalId: number;
  word: string;
  predWord: string;
  surprise: number; // 0..1
  energy: number; // 0..1
  terminalCount: number;
}

export interface MotorPortState {
  index: number;
  terminalId: number;
  word: string;
  charge: number; // 0..100 accumulated fire charge
  firedThisTick: boolean;
  lastFireTick: number;
  surpriseBits: number;
}

export interface TerminalBarcodeState {
  id: number;
  x: number;
  y: number;
  z: number;
  role: number;
  word: string;
  predWord: string;
  surpriseBits: number;
  fanIn: number;
  lastHopTick: number;
  active: boolean;
}

export interface InternalWorldSnapshot {
  tick: number;
  layers: LayerContentState[];
  motorPorts: MotorPortState[];
  motorProfiles: MotorResonanceProfile[];
  terminals: TerminalBarcodeState[];
  totalTerminals: number;
  firedMask: number;
  totalMotorFires: number;
  masterWordGroup: string;
  coherence: number;
  chron: ChronState;
}

export interface NetworkStats {
  tick: number;
  terminalCount: number;
  branchCount: number;
  maxCapacity: number;
  activeBranches: number;
  wavefrontSize: number;
  convergentHubs: number;
  frozenBranches: number;
  permanentBranches: number;
  prunedCount: number;
  crystallizedCount: number;
  snappedCount: number;
  brainBytesAllocated: number;
  brainBytesUsed: number;
  avgSurprise: number;
  layer0Surprise: number;
  cascadeSurprise: number;
  residualPlusBits: number;
  residualMinusBits: number;
  chemicals: NeuromodulatorState;
  chron: ChronState;
  memory: MemoryStats;
  motorWord: string;
  motorFiredMask: number;
  totalMotorFires: number;
  deepestWord: string;
  deepestZ: number;
  depthProfile: DepthProfileBin[];
}

export interface InspectedTerminal {
  id: number;
  x: number;
  y: number;
  z: number;
  dir: number; // +1 UP, -1 DOWN, 0 PORT
  role: number;
  presetPredWord: string;
  presetPredMask: number;
  arrivingWord: string;
  surpriseWord: string;
  surpriseBits: number;
  fanIn: number;
  lastHopTick: number;
  fireCharge: number;
  lastFireTick: number;
  incomingBranchIds: number[];
}

export interface InspectedBranch {
  id: number;
  srcId: number;
  dstId: number;
  z: number;
  genomeLo: number;
  genomeHi: number;
  genomeLen: number;
  outWord: string;
  outMask: number;
  surpriseBits: number;
  surpriseRatio: number; // dimensionless rho_s in [0, 1]
  trust: number; // 0..64 (OCTAVE_SQ)
  consolidation: number; // 0..64 (>= 64 = 8^2 -> FLAG_PERMANENT long-term memory!)
  eligibility: number; // 0..8 (OCTAVE multi-hop eligibility trace)
  flags: number;
  pulse: number;
  angle: number;
}

export interface SoANetworkConfig {
  maxNodes?: number;
  portLayout?: PortLayout;
  portCount?: number;
  snapRadius?: number;
  activeBudget?: number;
  growthPerTick?: number;
  pruneThreshold?: number;
  seed?: number;
}

export function clampDepth(z: number): number {
  return Math.max(LAYER_MIN, Math.min(LAYER_MAX, z | 0));
}

export function depthToIdx(z: number): number {
  return clampDepth(z) + LAYER_ZERO_IDX;
}

export function maxLenForDepth(z: number): number {
  const az = Math.min(LAYER_MAX, Math.abs(z | 0));
  // 16 letters at Layer 0 (2 full octaves) -> +6 per octave -> 64 letters (8^2) at Layer ±64!
  return Math.min(MAX_PACKED_SYMS, 16 + (az >> 3) * 6);
}

export function speedStrideForDepth(z: number): number {
  const az = Math.min(LAYER_MAX, Math.abs(z | 0));
  return 1 + (az >> 3);
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRID_DIM = 64;
const GRID_CELLS = GRID_DIM * GRID_DIM;
const WORD_STRIDE = MAX_PACKED_SYMS; // 64 symbols per terminal/branch word slot!
const _worldBuf = new Uint8Array(WORD_STRIDE);
const _burstBuf = new Uint8Array(WORD_STRIDE);
const _scratchBuf = new Uint8Array(WORD_STRIDE);
const _evalBuf = new Uint8Array(WORD_STRIDE);
const _evalMeta: WordEvalMeta = { len: 1, mask: 0, slope: 0, halted: false };

export class WaveSoANetwork {
  readonly maxNodes: number;
  readonly portLayout: PortLayout;

  // --- Structure-of-Arrays: Terminals ---
  readonly termX: Float32Array;
  readonly termY: Float32Array;
  readonly termAngle: Float32Array;
  readonly termZ: Int8Array;
  readonly termDir: Int8Array;
  readonly termRole: Uint8Array;
  private termWordCap: number;
  private termPredSyms: Uint8Array;
  readonly termPredLen: Uint8Array;
  readonly termPredMask: Uint32Array;
  private termArrSyms: Uint8Array;
  readonly termArrLen: Uint8Array;
  readonly termSurpriseMask: Uint32Array;
  readonly termSurpriseBits: Uint8Array;
  readonly termFanIn: Uint16Array;
  readonly termFirstIn: Int32Array; // O(1) convergent fan-in linked list
  readonly termFirstOut: Int32Array; // O(1) outgoing wavefront fan-out linked list
  readonly termNextInCell: Int32Array; // spatial hash list for growth snap only
  readonly termLastHopTick: Uint32Array; // exact tick when last live signal arrived
  readonly termFireCharge: Uint16Array; // accumulated signal fire energy (triggers motor execution >= 64)
  readonly termFiredTick: Uint32Array; // exact tick when this terminal last fired its motor pulse
  readonly termChronAge: Uint16Array; // Chron: consecutive non-flipping settling ticks
  readonly termChronBeatBits: Uint8Array; // Chron: 8-tick rolling observer-observed flip shift register
  readonly termChronPol: Int8Array; // Chron: -64..+64 fixed-point observer-observed contrast polarity
  readonly termPrevMask: Uint32Array; // Chron: lingering prior observer state (observed becomes next observer!)

  // --- Structure-of-Arrays: Branches ---
  readonly brSrc: Uint32Array;
  readonly brDst: Uint32Array;
  readonly brNextIn: Int32Array;
  readonly brNextOut: Int32Array;
  readonly brGenomeLo: Uint32Array;
  readonly brGenomeHi: Uint32Array;
  readonly brGenomeLen: Uint8Array;
  private brWordCap: number;
  private brOutSyms: Uint8Array;
  readonly brOutLen: Uint8Array;
  readonly brOutMask: Uint32Array;
  readonly brSurpriseBits: Uint8Array;
  readonly brSurpriseRatio: Uint8Array; // 0..64 fixed-point octave encoding of rho_s in [0, 1]
  readonly brTrust: Uint8Array; // 0..64 (OCTAVE_SQ)
  readonly brConsolidation: Uint8Array; // 0..64 (8^2 sustained resonant wins -> FLAG_PERMANENT)
  readonly brEligibility: Uint8Array; // 0..8 (Axiom 8 multi-hop eligibility trace)
  readonly brFlags: Uint8Array;
  readonly brZ: Int8Array;
  readonly brPulse: Uint8Array; // live visual signal pulse (255 on firing, decays smoothly)

  readonly cellHead: Int32Array;

  // Double-buffered true hop-by-hop wavefront queues (zero GC!)
  private waveCur: Uint32Array;
  private waveNext: Uint32Array;
  private waveCurCount = 0;
  private waveNextCount = 0;
  private waveVisitedTick: Uint32Array; // deduplicates branch enqueues per tick

  // Active branches rendered this tick
  readonly activeBranchIds: Uint32Array;
  activeBranchCount = 0;

  termCount = 0;
  branchCount = 0;
  tick = 0;
  prunedCount = 0;
  crystallizedCount = 0;
  snappedCount = 0;
  convergentHubs = 0;
  frozenBranches = 0;
  permanentBranches = 0;
  motorFiredMask = 0;
  totalMotorFires = 0;

  snapRadius: number;
  activeBudget: number;
  growthPerTick: number;
  pruneThreshold: number;

  readonly inputPortIds: number[] = [];
  readonly motorPortIds: number[] = [];

  // Zero-weight Content-Addressable Episodic Memory + Neuromodulators + Formalized Chron
  readonly memory = new EpisodicWaveMemory();
  readonly chemicals: NeuromodulatorState = { dopamine: 0, adrenaline: 0, cortisol: 0, calm: 1 };
  readonly chron: ChronState = {
    lockRatio: 0,
    beatRate: 0,
    polarity: 0,
    settlingTicks: 0,
    regime: 'SEARCH',
  };
  lastLayer0Surprise = 0.5;
  lastCascadeSurprise = 0.5;
  lastResidualPlusMask = 0;
  lastResidualMinusMask = 0;

  private rng: () => number;
  private lastMotorWord = 'A';
  private lastDeepestWord = 'A';
  private lastDeepestZ = 0;
  private lastAvgSurprise = 0.5;
  private prevAvgSurprise = 0.5;
  private prevWorldSlope = 0;
  private prevWorldMask = 0;
  private prevWorldDf = 0;
  private prevWorldDiff = 0;
  private prevGlobalPol = 0;
  private chronBeatBits = 0;
  private chronSettlingTicks = 0;
  private slowLayerSig = 0;
  private lastChunkError: Float32Array | null = null;
  private depthTermCounts = new Uint32Array(LAYER_COUNT);
  private depthSurpriseSum = new Float32Array(LAYER_COUNT);
  private depthSurpriseN = new Uint32Array(LAYER_COUNT);
  private depthBestTerm = new Int32Array(LAYER_COUNT);
  private depthBestErr = new Uint8Array(LAYER_COUNT);
  private depthActiveCount = new Uint32Array(LAYER_COUNT);

  constructor(config: SoANetworkConfig = {}) {
    this.maxNodes = Math.max(4096, Math.min(1_048_576, config.maxNodes ?? 524_288));
    this.portLayout = config.portLayout ?? 'circle';
    this.snapRadius = config.snapRadius ?? DEFAULT_SNAP_RADIUS;
    this.activeBudget = config.activeBudget ?? 6000;
    this.growthPerTick = config.growthPerTick ?? OCTAVE - 1; // +7 sprouts/tick (within 1 octave)
    this.pruneThreshold = Math.min(TRUST_INIT - OCTAVE, config.pruneThreshold ?? TRUST_PRUNE);
    this.rng = createRng(config.seed ?? 2026);

    const N = this.maxNodes;
    const Q = Math.min(N, 65536);
    this.termWordCap = Math.min(N, 8192);
    this.brWordCap = Math.min(N, 8192);

    this.termX = new Float32Array(N);
    this.termY = new Float32Array(N);
    this.termAngle = new Float32Array(N);
    this.termZ = new Int8Array(N);
    this.termDir = new Int8Array(N);
    this.termRole = new Uint8Array(N);
    this.termPredSyms = new Uint8Array(this.termWordCap * WORD_STRIDE);
    this.termPredLen = new Uint8Array(N);
    this.termPredMask = new Uint32Array(N);
    this.termArrSyms = new Uint8Array(this.termWordCap * WORD_STRIDE);
    this.termArrLen = new Uint8Array(N);
    this.termSurpriseMask = new Uint32Array(N);
    this.termSurpriseBits = new Uint8Array(N);
    this.termFanIn = new Uint16Array(N);
    this.termFirstIn = new Int32Array(N);
    this.termFirstIn.fill(-1);
    this.termFirstOut = new Int32Array(N);
    this.termFirstOut.fill(-1);
    this.termNextInCell = new Int32Array(N);
    this.termNextInCell.fill(-1);
    this.termLastHopTick = new Uint32Array(N);
    this.termFireCharge = new Uint16Array(N);
    this.termFiredTick = new Uint32Array(N);
    this.termChronAge = new Uint16Array(N);
    this.termChronBeatBits = new Uint8Array(N);
    this.termChronPol = new Int8Array(N);
    this.termPrevMask = new Uint32Array(N);

    this.depthBestTerm.fill(-1);
    this.depthBestErr.fill(255);

    this.brSrc = new Uint32Array(N);
    this.brDst = new Uint32Array(N);
    this.brNextIn = new Int32Array(N);
    this.brNextIn.fill(-1);
    this.brNextOut = new Int32Array(N);
    this.brNextOut.fill(-1);
    this.brGenomeLo = new Uint32Array(N);
    this.brGenomeHi = new Uint32Array(N);
    this.brGenomeLen = new Uint8Array(N);
    this.brOutSyms = new Uint8Array(this.brWordCap * WORD_STRIDE);
    this.brOutLen = new Uint8Array(N);
    this.brOutMask = new Uint32Array(N);
    this.brSurpriseBits = new Uint8Array(N);
    this.brSurpriseRatio = new Uint8Array(N);
    this.brTrust = new Uint8Array(N);
    this.brConsolidation = new Uint8Array(N);
    this.brEligibility = new Uint8Array(N);
    this.brFlags = new Uint8Array(N);
    this.brZ = new Int8Array(N);
    this.brPulse = new Uint8Array(N);

    this.cellHead = new Int32Array(GRID_CELLS);
    this.cellHead.fill(-1);

    this.waveCur = new Uint32Array(Q);
    this.waveNext = new Uint32Array(Q);
    this.waveVisitedTick = new Uint32Array(N);
    this.activeBranchIds = new Uint32Array(Q);

    this.initAlignedPorts(config.portCount ?? 16);
    this.growBurst(160, 'ABC CBA A.3');
  }

  private ensureTermWordCap(id: number): void {
    if (id < this.termWordCap) return;
    let nextCap = this.termWordCap;
    while (nextCap <= id) nextCap = Math.min(this.maxNodes, nextCap << 1);
    const nextPred = new Uint8Array(nextCap * WORD_STRIDE);
    nextPred.set(this.termPredSyms);
    this.termPredSyms = nextPred;
    const nextArr = new Uint8Array(nextCap * WORD_STRIDE);
    nextArr.set(this.termArrSyms);
    this.termArrSyms = nextArr;
    this.termWordCap = nextCap;
  }

  private ensureBrWordCap(id: number): void {
    if (id < this.brWordCap) return;
    let nextCap = this.brWordCap;
    while (nextCap <= id) nextCap = Math.min(this.maxNodes, nextCap << 1);
    const nextOut = new Uint8Array(nextCap * WORD_STRIDE);
    nextOut.set(this.brOutSyms);
    this.brOutSyms = nextOut;
    this.brWordCap = nextCap;
  }

  private copySyms(
    src: Uint8Array,
    srcOff: number,
    dst: Uint8Array,
    dstOff: number,
    len: number,
  ): void {
    const n = Math.max(1, Math.min(WORD_STRIDE, len));
    for (let i = 0; i < n; i++) {
      dst[dstOff + i] = src[srcOff + i];
    }
  }

  getTerminalWord(id: number): string {
    if (id < 0 || id >= this.termCount) return 'A';
    return unpackWordGroupFromBuf(this.termArrSyms, id * WORD_STRIDE, this.termArrLen[id]);
  }

  getTerminalPredWord(id: number): string {
    if (id < 0 || id >= this.termCount) return 'A';
    return unpackWordGroupFromBuf(this.termPredSyms, id * WORD_STRIDE, this.termPredLen[id]);
  }

  getBranchOutWord(id: number): string {
    if (id < 0 || id >= this.branchCount) return 'A';
    return unpackWordGroupFromBuf(this.brOutSyms, id * WORD_STRIDE, this.brOutLen[id]);
  }

  private cellIndex(x: number, y: number): number {
    const cx = Math.max(0, Math.min(GRID_DIM - 1, (x * GRID_DIM) | 0));
    const cy = Math.max(0, Math.min(GRID_DIM - 1, (y * GRID_DIM) | 0));
    return cy * GRID_DIM + cx;
  }

  private insertTerminalIntoGrid(tId: number): void {
    const cIdx = this.cellIndex(this.termX[tId], this.termY[tId]);
    this.termNextInCell[tId] = this.cellHead[cIdx];
    this.cellHead[cIdx] = tId;
  }

  private findSnapTerminal(x: number, y: number, z: number, excludeId: number): number {
    const r2 = this.snapRadius * this.snapRadius;
    const cx0 = Math.max(0, Math.min(GRID_DIM - 1, (x * GRID_DIM) | 0));
    const cy0 = Math.max(0, Math.min(GRID_DIM - 1, (y * GRID_DIM) | 0));

    let bestId = -1;
    let bestD2 = r2;

    for (let dy = -1; dy <= 1; dy++) {
      const cy = cy0 + dy;
      if (cy < 0 || cy >= GRID_DIM) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const cx = cx0 + dx;
        if (cx < 0 || cx >= GRID_DIM) continue;

        let tid = this.cellHead[cy * GRID_DIM + cx];
        let hops = 0;
        while (tid !== -1 && hops < 24) {
          if (
            tid !== excludeId &&
            this.termFanIn[tid] < MAX_FAN_IN &&
            Math.abs(this.termZ[tid] - z) <= 2
          ) {
            const ddx = this.termX[tid] - x;
            const ddy = this.termY[tid] - y;
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestId = tid;
            }
          }
          tid = this.termNextInCell[tid];
          hops++;
        }
      }
    }

    return bestId;
  }

  private addTerminal(
    x: number,
    y: number,
    angle: number,
    z: number,
    dir: number,
    role: number,
    predBuf: Uint8Array,
    predOff: number,
    predLen: number,
    predMask: number,
  ): number {
    if (this.termCount >= this.maxNodes) return -1;
    const id = this.termCount++;
    this.ensureTermWordCap(id);
    const zClamped = clampDepth(z);
    const pLen = Math.max(1, Math.min(MAX_PACKED_SYMS, predLen));
    const dstOff = id * WORD_STRIDE;

    this.termX[id] = x;
    this.termY[id] = y;
    this.termAngle[id] = angle;
    this.termZ[id] = zClamped;
    this.termDir[id] = dir;
    this.termRole[id] = role;
    this.copySyms(predBuf, predOff, this.termPredSyms, dstOff, pLen);
    this.termPredLen[id] = pLen;
    this.termPredMask[id] = predMask >>> 0;
    this.copySyms(predBuf, predOff, this.termArrSyms, dstOff, pLen);
    this.termArrLen[id] = pLen;
    this.termSurpriseMask[id] = 0;
    this.termSurpriseBits[id] = 0;
    this.termFanIn[id] = 0;
    this.termFirstIn[id] = -1;
    this.termFirstOut[id] = -1;
    this.termLastHopTick[id] = this.tick;

    this.depthTermCounts[depthToIdx(zClamped)]++;
    this.insertTerminalIntoGrid(id);
    if (role === ROLE_CRYSTALLIZED) this.crystallizedCount++;
    return id;
  }

  private addBranch(
    srcId: number,
    dstId: number,
    z: number,
    genLo: number,
    genHi: number,
    genLen: number,
    outBuf: Uint8Array,
    outOff: number,
    outLen: number,
    outMask: number,
  ): number {
    if (this.branchCount >= this.maxNodes) return -1;
    const id = this.branchCount++;
    this.ensureBrWordCap(id);
    const oLen = Math.max(1, Math.min(MAX_PACKED_SYMS, outLen));

    this.brSrc[id] = srcId;
    this.brDst[id] = dstId;
    this.brZ[id] = clampDepth(z);
    this.brGenomeLo[id] = genLo >>> 0;
    this.brGenomeHi[id] = genHi >>> 0;
    this.brGenomeLen[id] = Math.max(1, Math.min(16, genLen));
    this.copySyms(outBuf, outOff, this.brOutSyms, id * WORD_STRIDE, oLen);
    this.brOutLen[id] = oLen;
    this.brOutMask[id] = outMask >>> 0;
    this.brSurpriseBits[id] = OCTAVE;
    this.brSurpriseRatio[id] = OCTAVE_SQ >> 1; // 0.5 neutral initial surprise ratio
    this.brTrust[id] = TRUST_INIT; // 32 (1/2 of OCTAVE_SQ)
    this.brConsolidation[id] = 0;
    this.brEligibility[id] = 0;
    this.brFlags[id] = FLAG_ALIVE | FLAG_ACTIVE;
    this.brPulse[id] = 180;

    // Link into dst terminal's convergent fan-in list (O(1))
    this.brNextIn[id] = this.termFirstIn[dstId];
    this.termFirstIn[dstId] = id;
    const prevFan = this.termFanIn[dstId];
    this.termFanIn[dstId] = prevFan + 1;
    if (prevFan === 1) {
      this.convergentHubs++;
    }

    // Link into src terminal's outgoing wavefront fan-out list (O(1))
    this.brNextOut[id] = this.termFirstOut[srcId];
    this.termFirstOut[srcId] = id;

    return id;
  }

  /**
   * Programmatically append an explicit terminal + branch (for deterministic multi-hop testing & circuit inspection).
   */
  addExplicitHop(
    srcId: number,
    x: number,
    y: number,
    z: number,
    ops: readonly Operator[],
    presetWord = 'A',
  ): { terminalId: number; branchId: number } {
    const pLen = packWordGroupToBuf(presetWord, _scratchBuf, 0, maxLenForDepth(z));
    evaluateWordBuf(_scratchBuf, 0, pLen, 0, 0, 0, maxLenForDepth(z), _evalBuf, 0, _evalMeta);
    const tId = this.addTerminal(
      x,
      y,
      0,
      z,
      1,
      ROLE_CRYSTALLIZED,
      _evalBuf,
      0,
      _evalMeta.len,
      _evalMeta.mask,
    );
    const g = packGenome(ops);
    const bId = this.addBranch(
      srcId,
      tId,
      z,
      g.lo,
      g.hi,
      g.len,
      _evalBuf,
      0,
      _evalMeta.len,
      _evalMeta.mask,
    );
    return { terminalId: tId, branchId: bId };
  }

  private initAlignedPorts(portCount: number): void {
    const seedLen = packWordGroupToBuf('A', _scratchBuf, 0, 16);
    evaluateWordBuf(_scratchBuf, 0, seedLen, 0, 0, 0, 16, _evalBuf, 0, _evalMeta);

    if (this.portLayout === 'circle') {
      const rInner = RING_RADIUS; // 1/8 of canvas span
      for (let i = 0; i < portCount; i++) {
        const angle = (i / portCount) * Math.PI * 2 - Math.PI / 2;
        const x = 0.5 + Math.cos(angle) * rInner;
        const y = 0.5 + Math.sin(angle) * rInner;
        const isMotor = (i & 1) === 1;
        const role = isMotor ? ROLE_MOTOR_PORT : ROLE_INPUT_PORT;
        const id = this.addTerminal(
          x,
          y,
          angle,
          0,
          isMotor ? -1 : 1,
          role,
          _evalBuf,
          0,
          _evalMeta.len,
          _evalMeta.mask,
        );
        if (isMotor) this.motorPortIds.push(id);
        else this.inputPortIds.push(id);
      }
    } else {
      for (let i = 0; i < portCount; i++) {
        const t = portCount > 1 ? i / (portCount - 1) : 0.5;
        const x = 0.1 + t * 0.8;
        const y = 0.88;
        const angle = -Math.PI / 2;
        const isMotor = (i & 1) === 1;
        const role = isMotor ? ROLE_MOTOR_PORT : ROLE_INPUT_PORT;
        const id = this.addTerminal(
          x,
          y,
          angle,
          0,
          isMotor ? -1 : 1,
          role,
          _evalBuf,
          0,
          _evalMeta.len,
          _evalMeta.mask,
        );
        if (isMotor) this.motorPortIds.push(id);
        else this.inputPortIds.push(id);
      }
    }
  }

  private randomChiralGenome(len: number): { lo: number; hi: number; len: number } {
    const count = Math.max(1, Math.min(16, len));
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < count; i++) {
      const op = (this.rng() * 4) | 0;
      const dir = 1 + ((this.rng() * 3) | 0);
      const nib = (op << 2) | dir;
      if (i < 8) lo = (lo | (nib << (i * 4))) >>> 0;
      else hi = (hi | (nib << ((i - 8) * 4))) >>> 0;
    }
    return { lo, hi, len: count };
  }

  /**
   * Axiom 9: Sample the 8x8 2D Bit-Board spatial error density at normalized terminal coordinates (x, y).
   * Returns a dimensionless ratio in [0, 1] (0.5 neutral when no spatial map is attached).
   */
  private getSpatialError(x: number, y: number): number {
    const chunks = this.lastChunkError;
    if (!chunks || chunks.length < 64) return 0.5;
    const cx = Math.max(0, Math.min(7, Math.floor(x * 8)));
    const cy = Math.max(0, Math.min(7, Math.floor(y * 8)));
    return chunks[cy * 8 + cx];
  }

  private sproutOutwardBranch(
    parentId: number,
    worldBuf: Uint8Array,
    worldLen: number,
  ): number {
    if (this.branchCount >= this.maxNodes) return -1;

    const px = this.termX[parentId];
    const py = this.termY[parentId];
    const pAngle = this.termAngle[parentId];
    const pZ = this.termZ[parentId];
    const pDir = this.termDir[parentId];
    const pRole = this.termRole[parentId];

    const nextZ =
      pRole === ROLE_INPUT_PORT
        ? 0
        : clampDepth(pZ + (pDir !== 0 ? pDir : this.rng() < 0.5 ? 1 : -1));

    const spread = (this.rng() - 0.5) * (Math.PI / 3.5);
    let angle = pAngle + spread;
    if (this.portLayout === 'circle') {
      const distCenter = Math.hypot(px - 0.5, py - 0.5);
      if (distCenter > 0.5 - RING_RADIUS * 0.375) {
        angle = Math.atan2(py - 0.5, px - 0.5) + (this.rng() < 0.5 ? Math.PI * 0.375 : -Math.PI * 0.375);
      }
    } else if (py < RING_RADIUS * 0.625) {
      angle = (this.rng() - 0.5) * Math.PI * 0.625;
    }

    // Axiom 4: Dimensionless step length scaled strictly by RING_RADIUS (1/8) and symmetric |z|/(2*LAYER_MAX)
    const baseStep = RING_RADIUS * 0.25; // 1/32 of canvas span
    const absZ = Math.abs(nextZ);
    const stepDist = baseStep * (0.75 + this.rng() * (1 - absZ / (LAYER_MAX * 2)));
    const nx = Math.max(baseStep, Math.min(1 - baseStep, px + Math.cos(angle) * stepDist));
    const ny = Math.max(baseStep, Math.min(1 - baseStep, py + Math.sin(angle) * stepDist));

    let seedBuf: Uint8Array;
    let seedOff = 0;
    let seedLen = 1;
    if (pRole === ROLE_INPUT_PORT) {
      seedBuf = worldBuf;
      seedOff = 0;
      seedLen = worldLen;
    } else if (this.termSurpriseMask[parentId] !== 0) {
      seedBuf = _scratchBuf;
      seedOff = 0;
      seedLen = surpriseMaskToBuf(this.termSurpriseMask[parentId], _scratchBuf, 0);
    } else {
      seedBuf = this.termArrSyms;
      seedOff = parentId * WORD_STRIDE;
      seedLen = this.termArrLen[parentId];
    }

    // Dense chiral spine: 8..16 operators (1 to 2 full Base-8 octaves per branch!)
    const gen = this.randomChiralGenome(OCTAVE + ((this.rng() * (OCTAVE + 1)) | 0));
    const maxLen = maxLenForDepth(nextZ);
    evaluateWordBuf(seedBuf, seedOff, seedLen, gen.lo, gen.hi, gen.len, maxLen, _evalBuf, 0, _evalMeta);

    let dstId = -1;
    if (nextZ === 0 && pZ !== 0 && this.motorPortIds.length > 0 && this.rng() < 3 / OCTAVE) {
      let bestM = this.motorPortIds[0];
      let bestD = 999;
      for (let i = 0; i < this.motorPortIds.length; i++) {
        const mid = this.motorPortIds[i];
        const d = Math.hypot(this.termX[mid] - nx, this.termY[mid] - ny);
        if (d < bestD) {
          bestD = d;
          bestM = mid;
        }
      }
      dstId = bestM;
      this.snappedCount++;
    } else {
      dstId = this.findSnapTerminal(nx, ny, nextZ, parentId);
      if (dstId !== -1) {
        this.snappedCount++;
      } else {
        // Ascending slope conducts UP (+1..+64); descending conducts DOWN (-1..-64); neutral preserves current polarity
        const conductDir =
          _evalMeta.slope > 0
            ? 1
            : _evalMeta.slope < 0
              ? -1
              : nextZ !== 0
                ? nextZ > 0
                  ? 1
                  : -1
                : this.rng() < 0.5
                  ? 1
                  : -1;
        dstId = this.addTerminal(
          nx,
          ny,
          angle,
          nextZ,
          conductDir,
          ROLE_CRYSTALLIZED,
          _evalBuf,
          0,
          _evalMeta.len,
          _evalMeta.mask,
        );
        if (dstId === -1) return -1;
      }
    }

    return this.addBranch(
      parentId,
      dstId,
      nextZ,
      gen.lo,
      gen.hi,
      gen.len,
      _evalBuf,
      0,
      _evalMeta.len,
      _evalMeta.mask,
    );
  }

  growBurst(count: number, worldString: string): number {
    const wLen = packWordGroupToBuf(worldString, _burstBuf, 0, MAX_PACKED_SYMS);
    let added = 0;
    const limit = Math.min(count, this.maxNodes - this.branchCount);
    const hasSpatialMap = this.lastChunkError !== null && this.lastChunkError.length >= 64;

    const pickCandidate = (): number => {
      if (this.termCount < 48 || this.rng() < 2 / OCTAVE) {
        return this.inputPortIds[(this.rng() * this.inputPortIds.length) | 0];
      }
      const windowStart = Math.max(0, this.termCount - 4096);
      return windowStart + ((this.rng() * (this.termCount - windowStart)) | 0);
    };

    for (let i = 0; i < limit; i++) {
      let parentId = pickCandidate();
      // Axiom 9: Closed-loop Bit-Board spatial plasticity prefers sprouting in high-error quadrants!
      if (hasSpatialMap) {
        const altId = pickCandidate();
        const errA = this.getSpatialError(this.termX[parentId], this.termY[parentId]);
        const errB = this.getSpatialError(this.termX[altId], this.termY[altId]);
        if (errB > errA) parentId = altId;
        const chosenErr = Math.max(errA, errB);
        // Calm locked spatial regions (< 1/8 error) skip sprouting 7/8 of the time during organic ticking
        if (count <= OCTAVE && chosenErr < 1 / OCTAVE && this.rng() >= 1 / OCTAVE) {
          continue;
        }
      }
      const bId = this.sproutOutwardBranch(parentId, _burstBuf, wLen);
      if (bId >= 0) added++;
      else break;
    }
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mId = this.motorPortIds[i];
      if (this.termFanIn[mId] < 4 && this.branchCount < this.maxNodes) {
        const srcId = this.inputPortIds[i % this.inputPortIds.length];
        const gen = this.randomChiralGenome(OCTAVE + ((this.rng() * (OCTAVE + 1)) | 0));
        evaluateWordBuf(_burstBuf, 0, wLen, gen.lo, gen.hi, gen.len, maxLenForDepth(0), _evalBuf, 0, _evalMeta);
        this.addBranch(srcId, mId, 0, gen.lo, gen.hi, gen.len, _evalBuf, 0, _evalMeta.len, _evalMeta.mask);
      }
    }
    return added;
  }

  private enqueueOutgoing(termId: number, queue: Uint32Array, currentLen: number, cap: number, stamp: number): number {
    let len = currentLen;
    let bId = this.termFirstOut[termId];
    let hops = 0;
    while (bId !== -1 && len < cap && hops < 24) {
      if (this.waveVisitedTick[bId] !== stamp) {
        this.waveVisitedTick[bId] = stamp;
        queue[len++] = bId;
      }
      bId = this.brNextOut[bId];
      hops++;
    }
    return len;
  }

  /**
   * True Real-Time Hop-by-Hop Wavefront Propagation Tick:
   * 1. Decay visual pulse on previously fired branches.
   * 2. Inject World[t] at aligned Input Ports -> enqueue outgoing Hop-1 branches into waveCur.
   * 3. Score previous-tick receipts against newly arrived World[t] / terminal preset predictions.
   * 4. Transform live signal sitting at each firing branch's src terminal through its 4-bit chiral operators
   *    and deliver to dst terminal!
   * 5. Enqueue dst terminal's outgoing branches into waveNext for Hop t+1 (respecting depth speed gradient!).
   */
  step(
    worldString: string,
    spatialChunkError?: Float32Array | null,
    externalDopamine = 0,
    externalCortisol = 0,
  ): NetworkStats {
    this.tick++;
    const stamp = this.tick;
    if (spatialChunkError !== undefined) {
      this.lastChunkError = spatialChunkError;
    }

    const wLen = packWordGroupToBuf(worldString, _worldBuf, 0, MAX_PACKED_SYMS);
    evaluateWordBuf(_worldBuf, 0, wLen, 0, 0, 0, MAX_PACKED_SYMS, _evalBuf, 0, _evalMeta);
    const worldMask = _evalMeta.mask;
    const worldSlope = _evalMeta.slope;
    const polarityFlip = this.tick > 1 && this.prevWorldSlope * worldSlope < 0;
    this.prevWorldSlope = worldSlope;
    const worldHash = hashWordBuf64(_worldBuf, 0, wLen);

    // Decay visual pulses & Axiom 8 eligibility traces on last tick's active branches
    for (let i = 0; i < this.activeBranchCount; i++) {
      const bId = this.activeBranchIds[i];
      const p = this.brPulse[bId];
      this.brPulse[bId] = p > 48 ? p - 48 : 0;
      const elig = this.brEligibility[bId];
      if (elig > 0) this.brEligibility[bId] = elig - 1;
    }

    // 1. Anchor aligned Input & Motor Ports to newly arrived World[t]
    const budget = Math.min(this.branchCount, this.activeBudget, this.waveCur.length);
    for (let i = 0; i < this.inputPortIds.length; i++) {
      const pid = this.inputPortIds[i];
      const pOff = pid * WORD_STRIDE;
      this.copySyms(_worldBuf, 0, this.termPredSyms, pOff, wLen);
      this.termPredLen[pid] = wLen;
      this.termPredMask[pid] = worldMask;
      this.copySyms(_worldBuf, 0, this.termArrSyms, pOff, wLen);
      this.termArrLen[pid] = wLen;
      this.termLastHopTick[pid] = stamp;
      // Inject live World[t] wavefront from every Input Port into waveCur!
      this.waveCurCount = this.enqueueOutgoing(pid, this.waveCur, this.waveCurCount, budget, stamp);
    }
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mid = this.motorPortIds[i];
      this.copySyms(_worldBuf, 0, this.termPredSyms, mid * WORD_STRIDE, wLen);
      this.termPredLen[mid] = wLen;
      this.termPredMask[mid] = worldMask;
    }

    // 2. Organic outward budding (Axiom 4 & 9: calm octave budget steered by spatial error & cortisol bypass!)
    const cortisolSproutBoost = this.chemicals.cortisol > 0.5 ? 2 : 0;
    if (this.growthPerTick > 0 && this.branchCount < this.maxNodes) {
      this.growBurst(this.growthPerTick + cortisolSproutBoost, worldString);
    }

    // 3. Score Motor Ports (t-1 receipts vs World[t]) & accumulate SIGNAL FIRE (modulated by Adrenaline!)
    let activeCount = 0;
    let surpriseSum = 0;
    let frozenCount = 0;
    this.depthSurpriseSum.fill(0);
    this.depthSurpriseN.fill(0);
    this.depthActiveCount.fill(0);
    this.depthBestErr.fill(255);
    this.motorFiredMask = 0;

    // Adrenaline drops motor fire threshold from 64 down to 32 for fast acute reflexes!
    const effFireThresh = Math.max(
      OCTAVE_SQ >> 1,
      Math.round(MOTOR_FIRE_THRESHOLD * (1 - this.chemicals.adrenaline * 0.5)),
    );

    let bestFiredMotorId = -1;
    let bestFiredSurprise = 99;
    let bestAnyMotorId = this.motorPortIds[0] ?? 0;
    let bestAnySurprise = 99;
    let bestL0Mask = 0;
    let bestL0Ratio = 2.0;
    let motorResonanceCredit = 0; // +1 for harmonic motor fire (rho_s <= 1/8), -1 for antiphase fire (rho_s > 1/2)

    const touchedMotorBranches = new Set<number>();
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mId = this.motorPortIds[i];
      let bId = this.termFirstIn[mId];
      let chargeGain = 0;
      while (bId !== -1 && activeCount < this.activeBranchIds.length) {
        touchedMotorBranches.add(bId);
        const relRatio = this.scoreBranchReceiptInhibit(bId, worldMask, _worldBuf, 0, wLen);
        surpriseSum += relRatio;
        if (relRatio < bestL0Ratio) {
          bestL0Ratio = relRatio;
          bestL0Mask = this.brOutMask[bId];
        }
        if (this.brFlags[bId] & FLAG_FROZEN) frozenCount++;
        this.brPulse[bId] = 255;
        this.activeBranchIds[activeCount++] = bId;
        // Axiom 7: Signal FIRE accumulates resonance energy proportional to (1 - rho_s) on octave scale
        chargeGain += Math.max(1, Math.round(OCTAVE * 2 * (1 - relRatio)));
        bId = this.brNextIn[bId];
      }
      this.resolveConvergentTerminal(mId);

      // Forward-transform live signal CONTENT arriving at Motor Port for t+1 prediction
      bId = this.termFirstIn[mId];
      while (bId !== -1) {
        this.forwardBranchSignal(bId, 0, 0);
        bId = this.brNextIn[bId];
      }
      this.commitWinningPrediction(mId);
      const winBr = this.findWinnerBranch(mId);
      const arrMask = winBr !== -1 ? this.brOutMask[winBr] : worldMask;
      this.updateTerminalChron(mId, arrMask);
      this.termLastHopTick[mId] = stamp;

      // Axiom 7: Base-8 leaky integrate-and-fire trigger (7/8 retention, adrenaline-modulated threshold)
      const leaked = (this.termFireCharge[mId] * (OCTAVE - 1)) >> 3;
      const nextCharge = Math.min(MOTOR_FIRE_THRESHOLD * 3, leaked + Math.min(MOTOR_FIRE_THRESHOLD, chargeGain));
      if (nextCharge >= effFireThresh) {
        this.termFireCharge[mId] = nextCharge - effFireThresh;
        this.termFiredTick[mId] = stamp;
        this.motorFiredMask |= 1 << i;
        this.totalMotorFires++;

        const mSurprise = this.termSurpriseBits[mId];
        if (mSurprise < bestFiredSurprise) {
          bestFiredSurprise = mSurprise;
          bestFiredMotorId = mId;
        }
        // Check motor port's relative resonance ratio to drive Axiom 8 multi-hop eligibility credit
        const bestIn = this.findWinnerBranch(mId);
        if (bestIn !== -1) {
          const rFixed = this.brSurpriseRatio[bestIn];
          if (rFixed <= OCTAVE) motorResonanceCredit = 1; // rho_s <= 1/8 harmonic lock!
          else if (rFixed > OCTAVE_SQ >> 1 && motorResonanceCredit === 0) motorResonanceCredit = -1;
        }
      } else {
        this.termFireCharge[mId] = nextCharge;
      }

      if (this.termSurpriseBits[mId] < bestAnySurprise) {
        bestAnySurprise = this.termSurpriseBits[mId];
        bestAnyMotorId = mId;
      }
      this.depthActiveCount[LAYER_ZERO_IDX]++;
      if (this.termSurpriseBits[mId] <= this.depthBestErr[LAYER_ZERO_IDX]) {
        this.depthBestErr[LAYER_ZERO_IDX] = this.termSurpriseBits[mId];
        this.depthBestTerm[LAYER_ZERO_IDX] = mId;
      }
    }

    // True +z / -z Subtractive Residual Cascade Decomposition from Layer 0 Carrier M0:
    //   E_plus  = World & ~M0 -> feeds +1..+64 Go refinement layers
    //   E_minus = M0 & ~World -> feeds -1..-64 No-Go sculpting layers
    const resPlus = inhibit32(worldMask, bestL0Mask);
    const resMinus = inhibit32(bestL0Mask, worldMask);
    this.lastResidualPlusMask = resPlus;
    this.lastResidualMinusMask = resMinus;
    const l0MaskSurprise = computeRelativeSurprise(bestL0Mask, worldMask).ratio;
    this.lastLayer0Surprise = l0MaskSurprise;

    // 4. TRUE HOP-BY-HOP WAVEFRONT PROPAGATION across waveCur -> waveNext!
    const touchedTerminals = new Set<number>();
    const deferredNext: number[] = [];
    let cascadeMask = bestL0Mask;
    let cascadeErr = l0MaskSurprise;
    let slowSigAccum = 0;

    for (let i = 0; i < this.waveCurCount && activeCount < budget; i++) {
      const bId = this.waveCur[i];
      if (touchedMotorBranches.has(bId)) continue;

      const z = this.brZ[bId];
      const zIdx = depthToIdx(z);
      const baseStride = speedStrideForDepth(z);
      // Adrenaline accelerates deep layer stride by 2x during acute surprise spikes!
      const stride = this.chemicals.adrenaline > 0.5 ? Math.max(1, baseStride >> 1) : baseStride;
      // Axiom 3: Continuous Octave Speed Gradient: slower deep branches hold the signal until their stride tick!
      if (this.tick % stride !== 0) {
        if (deferredNext.length < budget) deferredNext.push(bId);
        continue;
      }

      const dstId = this.brDst[bId];
      // (a) Score previous receipt against dst's preset prediction using blended spectral + exact positional INHIBIT
      const relRatio = this.scoreBranchReceiptInhibit(
        bId,
        this.termPredMask[dstId],
        this.termPredSyms,
        dstId * WORD_STRIDE,
        this.termPredLen[dstId],
      );
      surpriseSum += relRatio;
      if (this.brFlags[bId] & FLAG_FROZEN) frozenCount++;
      this.depthSurpriseSum[zIdx] += relRatio;
      this.depthSurpriseN[zIdx]++;

      // (b) Transform live signal sitting at src terminal (with ±z residual injection at Layer-0 boundary)
      this.forwardBranchSignal(bId, resPlus, resMinus);
      this.brPulse[bId] = 255;
      this.activeBranchIds[activeCount++] = bId;
      touchedTerminals.add(dstId);

      // (c) Discrete Bitwise Residual Boosting: M_net = (M_0 | M_+) & ~M_-
      const bMask = this.brOutMask[bId];
      if (z > 0 && resPlus !== 0) {
        const candPlus = (cascadeMask | (bMask & resPlus)) >>> 0;
        const candErr = computeRelativeSurprise(candPlus, worldMask).ratio;
        if (candErr < cascadeErr) {
          cascadeMask = candPlus;
          cascadeErr = candErr;
        }
      } else if (z < 0 && resMinus !== 0) {
        const candMinus = inhibit32(cascadeMask, bMask & resMinus);
        const candErr = computeRelativeSurprise(candMinus, worldMask).ratio;
        if (candErr < cascadeErr) {
          cascadeMask = candMinus;
          cascadeErr = candErr;
        }
      }
      if (Math.abs(z) >= 2) {
        slowSigAccum = (slowSigAccum ^ Math.imul(bMask | 1, (z + 65) * 2654435761)) >>> 0;
      }
    }

    this.lastCascadeSurprise = cascadeErr;
    if (slowSigAccum !== 0) {
      this.slowLayerSig = slowSigAccum >>> 0;
    }

    // 5. Resolve all terminals reached by the wavefront this tick, update their live word-group,
    //    and enqueue their outgoing branches into waveNext for the next hop!
    this.waveNextCount = 0;
    const nextStamp = stamp + 1;

    for (let i = 0; i < deferredNext.length && this.waveNextCount < budget; i++) {
      const bId = deferredNext[i];
      if (this.waveVisitedTick[bId] !== nextStamp) {
        this.waveVisitedTick[bId] = nextStamp;
        this.waveNext[this.waveNextCount++] = bId;
      }
    }

    let deepestActiveId = -1;
    let deepestAbsZ = -1;
    for (const tId of touchedTerminals) {
      this.resolveConvergentTerminal(tId);
      this.commitWinningPrediction(tId);
      const tWin = this.findWinnerBranch(tId);
      if (tWin !== -1) this.updateTerminalChron(tId, this.brOutMask[tWin]);
      this.termLastHopTick[tId] = stamp;
      const tz = this.termZ[tId];
      const tzIdx = depthToIdx(tz);
      this.depthActiveCount[tzIdx]++;
      if (this.termSurpriseBits[tId] <= this.depthBestErr[tzIdx]) {
        this.depthBestErr[tzIdx] = this.termSurpriseBits[tId];
        this.depthBestTerm[tzIdx] = tId;
      }
      if (Math.abs(tz) >= deepestAbsZ) {
        deepestAbsZ = Math.abs(tz);
        deepestActiveId = tId;
      }
      // Propagate signal to next-hop outgoing branches!
      this.waveNextCount = this.enqueueOutgoing(tId, this.waveNext, this.waveNextCount, budget, nextStamp);
    }

    // 6. Axiom 8: Broadcast Multi-Hop Eligibility Credit across recently winning upstream pathways!
    //    Dopamine amplifies consolidation gain along eligible pathways!
    const effectiveCredit =
      externalDopamine > 0.2 ? 1 : externalCortisol > 0.35 ? -1 : motorResonanceCredit;
    if (effectiveCredit !== 0) {
      const dopaGainMult = 1 + Math.round(this.chemicals.dopamine * 2);
      for (let i = 0; i < activeCount; i++) {
        const bId = this.activeBranchIds[i];
        const elig = this.brEligibility[bId];
        if (elig === 0) continue;
        const isPerm = (this.brFlags[bId] & FLAG_PERMANENT) !== 0;
        if (effectiveCredit > 0) {
          const bonus = (elig >= OCTAVE >> 1 ? 2 : 1) * dopaGainMult;
          this.brTrust[bId] = Math.min(TRUST_MAX, this.brTrust[bId] + bonus);
          const nextCons = Math.min(CONSOLIDATION_THRESHOLD, this.brConsolidation[bId] + bonus);
          this.brConsolidation[bId] = nextCons;
          if (!isPerm && nextCons >= CONSOLIDATION_THRESHOLD) {
            this.brFlags[bId] |= FLAG_PERMANENT;
            this.permanentBranches++;
          }
        } else if (!isPerm) {
          if (this.brTrust[bId] > 1) this.brTrust[bId]--;
          if (this.brConsolidation[bId] > 0 && this.brConsolidation[bId] < TRUST_INIT) {
            this.brConsolidation[bId]--;
          }
        }
      }
    }

    // Swap wavefront buffers for tick t+1
    const tmp = this.waveCur;
    this.waveCur = this.waveNext;
    this.waveNext = tmp;
    this.waveCurCount = this.waveNextCount;
    this.waveNextCount = 0;

    this.activeBranchCount = activeCount;
    this.frozenBranches = frozenCount;
    const curAvg = activeCount > 0 ? surpriseSum / activeCount : 0;
    this.lastAvgSurprise = curAvg;

    // 7. Update Formalized Chron (observer-observed temporal trajectory) & Dimensionless Neuromodulators
    this.updateGlobalChron(worldMask, polarityFlip, resPlus, resMinus);

    const progress = Math.max(0, this.prevAvgSurprise - curAvg);
    const spike = Math.max(0, curAvg - this.prevAvgSurprise);
    this.prevAvgSurprise = curAvg;

    const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
    const rawDopa = progress * 4 + (motorResonanceCredit > 0 ? 0.25 : 0) + externalDopamine;
    this.chemicals.dopamine = clamp01(this.chemicals.dopamine * 0.625 + rawDopa * 0.375 + externalDopamine * 0.5);

    const rawAdren =
      spike * 4 + (polarityFlip ? 0.5 : 0) + this.chron.beatRate * 0.25 + (externalCortisol > 0.35 ? 0.375 : 0);
    this.chemicals.adrenaline = clamp01(
      this.chemicals.adrenaline * 0.5 + rawAdren * 0.5 + (polarityFlip ? 0.25 : 0),
    );

    const unresolved = curAvg > 0.25 && progress <= 0.005 ? curAvg : 0;
    this.chemicals.cortisol = clamp01(
      this.chemicals.cortisol * (7 / OCTAVE) +
        (unresolved + externalCortisol) * (1 / OCTAVE) +
        externalCortisol * 0.25,
    );

    this.chemicals.calm = clamp01(
      (1 - curAvg) * (1 - this.chemicals.adrenaline * 0.75) * (1 - this.chemicals.cortisol * 0.5),
    );

    // Sync rolling Base-8 episodic memory context with live World fingerprint & slow ±64 state
    this.memory.pushContext(worldHash.lo, this.slowLayerSig);

    // Motor output updates cleanly when a Motor Port fires (or on initial warm-up tick)
    const activeMotorId = bestFiredMotorId !== -1 ? bestFiredMotorId : this.totalMotorFires === 0 ? bestAnyMotorId : -1;
    if (activeMotorId !== -1) {
      this.lastMotorWord = this.getTerminalWord(activeMotorId);
    }

    if (this.termCount > 0) {
      const deepId = deepestActiveId !== -1 ? deepestActiveId : this.termCount - 1;
      this.lastDeepestZ = this.termZ[deepId];
      this.lastDeepestWord = this.getTerminalWord(deepId);
    }

    return this.getStats();
  }

  /**
   * Formalized Per-Terminal Chron: collapses Observer (lingering termPrevMask) and Observed (arrMask).
   * Measures directional mutual inhibition, temporal beat rate (8-tick shift register), and settling age,
   * then replaces observer with observed!
   */
  private updateTerminalChron(tId: number, arrMask: number): void {
    const obsMask = this.termPrevMask[tId];
    const ex = inhibit32(arrMask, obsMask);
    const df = inhibit32(obsMask, arrMask);
    const exBits = popcount32(ex);
    const dfBits = popcount32(df);
    const totalDiff = exBits + dfBits;

    const instPol = totalDiff > 0 ? Math.round(((exBits - dfBits) / totalDiff) * OCTAVE_SQ) : 0;
    const prevPol = this.termChronPol[tId];
    const flipped = prevPol * instPol < 0 || (totalDiff >= OCTAVE && instPol === 0 && prevPol !== 0);

    this.termChronBeatBits[tId] = (((this.termChronBeatBits[tId] << 1) | (flipped ? 1 : 0)) & 0xff) >>> 0;
    if (flipped) {
      this.termChronAge[tId] = 0;
    } else if (totalDiff <= 2 || prevPol * instPol >= 0) {
      const curAge = this.termChronAge[tId];
      if (curAge < 65535) this.termChronAge[tId] = curAge + 1;
    }

    const smoothedPol = Math.round(prevPol * 0.625 + instPol * 0.375);
    this.termChronPol[tId] = Math.max(-OCTAVE_SQ, Math.min(OCTAVE_SQ, smoothedPol));
    // Collapse observer & observed: arriving state becomes the next observer!
    this.termPrevMask[tId] = arrMask >>> 0;
  }

  /**
   * Formalized Network Chron: disambiguates identical-contrast pairs via temporal settling,
   * observer-observed mutual inhibition polarity, and opponent temporal beating.
   */
  private updateGlobalChron(
    worldMask: number,
    polarityFlip: boolean,
    resPlusMask: number,
    resMinusMask: number,
  ): void {
    const wEx = inhibit32(worldMask, this.prevWorldMask);
    const wDf = inhibit32(this.prevWorldMask, worldMask);
    const wDiff = popcount32((wEx | wDf) >>> 0);

    const plusBits = popcount32(resPlusMask);
    const minusBits = popcount32(resMinusMask);
    const resTot = plusBits + minusBits;
    const instPol = resTot > 0 ? (plusBits - minusBits) / resTot : 0;

    // Opponent beat catches both contour polarity flips AND alternating mutual inhibition (Red <-> Green)!
    const opponentReturn = this.prevWorldDiff > 0 && wDiff > 0 && (wEx & this.prevWorldDf) !== 0;
    const polReversed = this.prevGlobalPol * instPol < -0.05;
    const beatHit = this.tick > 1 && (polarityFlip || opponentReturn || polReversed);

    this.chronBeatBits = (((this.chronBeatBits << 1) | (beatHit ? 1 : 0)) & 0xff) >>> 0;
    const beatRate = popcount32(this.chronBeatBits) / OCTAVE;

    if (beatHit) {
      this.chronSettlingTicks = 0;
    } else if (wDiff === 0 || this.lastCascadeSurprise <= 0.125) {
      this.chronSettlingTicks = Math.min(65535, this.chronSettlingTicks + 1);
    } else {
      this.chronSettlingTicks = Math.max(0, this.chronSettlingTicks - 1);
    }

    const lockRatio = Math.min(1, this.chronSettlingTicks / OCTAVE);
    const smoothedPol = this.chron.polarity * 0.625 + instPol * 0.375;

    let regime: ChronRegime = 'SEARCH';
    if (beatRate >= 3 / OCTAVE) {
      regime = 'OPPONENT_BEAT';
    } else if (lockRatio >= 0.5 && beatRate < 2 / OCTAVE && this.lastCascadeSurprise <= 0.25) {
      regime = 'FAINT_OVERLAP';
    } else if (beatRate < 3 / OCTAVE && (Math.abs(smoothedPol) >= 0.15 || this.lastLayer0Surprise > 0.25)) {
      regime = 'CONTRAST';
    }

    this.chron.lockRatio = lockRatio;
    this.chron.beatRate = beatRate;
    this.chron.polarity = Math.max(-1, Math.min(1, smoothedPol));
    this.chron.settlingTicks = this.chronSettlingTicks;
    this.chron.regime = regime;

    // Collapse observer & observed: current World becomes the lingering observer for t+1!
    this.prevWorldMask = worldMask >>> 0;
    this.prevWorldDf = wDf >>> 0;
    this.prevWorldDiff = wDiff;
    this.prevGlobalPol = instPol;
  }

  private findWinnerBranch(tId: number): number {
    let cur = this.termFirstIn[tId];
    let hops = 0;
    while (cur !== -1 && hops < 32) {
      if (this.brFlags[cur] & FLAG_WINNER) return cur;
      cur = this.brNextIn[cur];
      hops++;
    }
    return this.termFirstIn[tId];
  }

  /**
   * Axiom 5 + Exact 64-Symbol Positional INHIBIT:
   * Blends 50% 32-bit spectral mask surprise with 50% exact positional 5-bit INHIBIT surprise,
   * eliminating mask collisions so chiral operators converge on exact symbol sequences.
   */
  private scoreBranchReceiptInhibit(
    bId: number,
    targetMask: number,
    targetBuf?: Uint8Array,
    targetOff = 0,
    targetLen = 0,
  ): number {
    const rel = computeRelativeSurprise(this.brOutMask[bId], targetMask);
    let blendedRatio = rel.ratio;
    if (targetBuf && targetLen > 0) {
      const seq = computeExactSequenceSurprise(
        this.brOutSyms,
        bId * WORD_STRIDE,
        this.brOutLen[bId],
        targetBuf,
        targetOff,
        targetLen,
      );
      blendedRatio = (rel.ratio + seq.ratio) * 0.5;
    }
    const ratioFixed = Math.min(OCTAVE_SQ, Math.round(blendedRatio * OCTAVE_SQ));

    this.brSurpriseBits[bId] = rel.diffBits;
    this.brSurpriseRatio[bId] = ratioFixed;
    this.brFlags[bId] |= FLAG_ACTIVE;

    if (blendedRatio === 0) {
      this.brTrust[bId] = Math.min(TRUST_MAX, this.brTrust[bId] + OCTAVE);
      this.brFlags[bId] |= FLAG_FROZEN;
    } else if (ratioFixed <= OCTAVE) {
      // Harmonic match (rho_s <= 1/8)
      this.brTrust[bId] = Math.min(TRUST_MAX, this.brTrust[bId] + (OCTAVE >> 1));
      this.brFlags[bId] &= ~FLAG_FROZEN;
    } else {
      this.brFlags[bId] &= ~FLAG_FROZEN;
    }

    return blendedRatio;
  }

  /**
   * Read the LIVE 64-symbol word-group currently sitting at brSrc[bId] (or orthogonal ±z residual at Layer-0 boundary),
   * transform it through bId's 4-bit chiral operators, and store into brOutSyms/Len/Mask[bId].
   */
  private forwardBranchSignal(bId: number, resPlusMask: number, resMinusMask: number): void {
    const srcId = this.brSrc[bId];
    const z = this.brZ[bId];
    const maxLen = maxLenForDepth(z);

    let inBuf = this.termArrSyms;
    let inOff = srcId * WORD_STRIDE;
    let inLen = this.termArrLen[srcId];

    // At the Layer-0 -> ±z boundary, inject orthogonal INHIBIT residuals into +z (Go) and -z (No-Go) layers!
    if (this.termZ[srcId] === 0 && z > 0 && resPlusMask !== 0) {
      inBuf = _scratchBuf;
      inOff = 0;
      inLen = surpriseMaskToBuf(resPlusMask, _scratchBuf, 0);
    } else if (this.termZ[srcId] === 0 && z < 0 && resMinusMask !== 0) {
      inBuf = _scratchBuf;
      inOff = 0;
      inLen = surpriseMaskToBuf(resMinusMask, _scratchBuf, 0);
    }

    evaluateWordBuf(
      inBuf,
      inOff,
      inLen,
      this.brGenomeLo[bId],
      this.brGenomeHi[bId],
      this.brGenomeLen[bId],
      maxLen,
      this.brOutSyms,
      bId * WORD_STRIDE,
      _evalMeta,
    );

    this.brOutLen[bId] = _evalMeta.len;
    this.brOutMask[bId] = _evalMeta.mask;
  }

  /**
   * Axiom 5 (2-Input Combinational Hub Composition):
   * - When locked (rho_s <= 1/8) or single-input, commit winning branch cleanly (winner-take-all).
   * - At convergent interior hubs (fanIn >= 2) where top-2 incoming branches disagree under high surprise,
   *   compose their live signals through cross-branch INHIBIT(A1, A2) for true non-linear boolean composition!
   */
  private commitWinningPrediction(tId: number): void {
    let cur = this.termFirstIn[tId];
    let bestId = -1;
    let secondId = -1;
    let bestTrust = -1;
    let secondTrust = -1;
    let hops = 0;

    while (cur !== -1 && hops < 32) {
      const isWin = (this.brFlags[cur] & FLAG_WINNER) !== 0;
      const tr = isWin ? TRUST_MAX + 1 + this.brTrust[cur] : this.brTrust[cur];
      if (tr > bestTrust) {
        secondTrust = bestTrust;
        secondId = bestId;
        bestTrust = tr;
        bestId = cur;
      } else if (tr > secondTrust) {
        secondTrust = tr;
        secondId = cur;
      }
      cur = this.brNextIn[cur];
      hops++;
    }

    if (bestId === -1) return;
    const tOff = tId * WORD_STRIDE;

    // 2-input cross-branch INHIBIT composition when convergent interior hub is NOT yet harmonically locked
    if (
      this.termRole[tId] === ROLE_CRYSTALLIZED &&
      secondId !== -1 &&
      this.brSurpriseRatio[bestId] > OCTAVE &&
      this.brOutMask[bestId] !== this.brOutMask[secondId]
    ) {
      const compMask = inhibit32(this.brOutMask[bestId], this.brOutMask[secondId]);
      if (compMask !== 0) {
        const compLen = surpriseMaskToBuf(compMask, this.termArrSyms, tOff);
        this.termArrLen[tId] = compLen;
        return;
      }
    }

    const bLen = this.brOutLen[bestId];
    this.copySyms(this.brOutSyms, bestId * WORD_STRIDE, this.termArrSyms, tOff, bLen);
    this.termArrLen[tId] = bLen;
  }

  private resolveConvergentTerminal(tId: number): void {
    const bId = this.termFirstIn[tId];
    if (bId === -1) return;

    let bestId = bId;
    let bestRatio = this.brSurpriseRatio[bId];
    let bestErr = this.brSurpriseBits[bId];
    let bestTrust = this.brTrust[bId];

    let cur = bId;
    let hops = 0;
    while (cur !== -1 && hops < 32) {
      const rFixed = this.brSurpriseRatio[cur];
      const err = this.brSurpriseBits[cur];
      const tr = this.brTrust[cur];
      if (rFixed < bestRatio || (rFixed === bestRatio && tr > bestTrust)) {
        bestRatio = rFixed;
        bestErr = err;
        bestTrust = tr;
        bestId = cur;
      }
      cur = this.brNextIn[cur];
      hops++;
    }

    const targetMask = this.termPredMask[tId];
    const bestExcess = inhibit32(this.brOutMask[bestId], targetMask);
    const bestDeficit = inhibit32(targetMask, this.brOutMask[bestId]);

    this.termSurpriseMask[tId] = this.termDir[tId] >= 0 ? bestExcess : bestDeficit;
    this.termSurpriseBits[tId] = bestErr;

    // Axiom 9: Check 2D Moiré Bit-Board spatial error at this terminal for local plasticity gain
    const spatialErr = this.getSpatialError(this.termX[tId], this.termY[tId]);
    const spatialLockedBonus = spatialErr < 1 / OCTAVE ? 1 : 0;
    // Chemical modulation: Dopamine multiplies myelination gain (1x..3x); Cortisol widens exploration floor (1/8..3/8)
    const dopaMult = 1 + Math.round(this.chemicals.dopamine * 2);
    const noveltyFloor = 1 / OCTAVE + this.chemicals.cortisol * (2 / OCTAVE);

    // Adaptive re-crystallization of interior hub prediction under persistent high surprise (rho_s > 3/8)
    if (
      this.termRole[tId] === ROLE_CRYSTALLIZED &&
      bestRatio > 3 * OCTAVE &&
      (this.tick & (OCTAVE - 1)) === 0
    ) {
      const bLen = this.brOutLen[bestId];
      this.copySyms(this.brOutSyms, bestId * WORD_STRIDE, this.termPredSyms, tId * WORD_STRIDE, bLen);
      this.termPredLen[tId] = bLen;
      this.termPredMask[tId] = this.brOutMask[bestId];
    }

    cur = bId;
    hops = 0;
    while (cur !== -1 && hops < 32) {
      const isPerm = (this.brFlags[cur] & FLAG_PERMANENT) !== 0;

      if (cur === bestId) {
        this.brFlags[cur] |= FLAG_WINNER;
        // Axiom 8: Refresh multi-hop eligibility trace to 1 octave (8 ticks) on winning arrival!
        this.brEligibility[cur] = OCTAVE;

        if (bestRatio <= OCTAVE) {
          // Harmonic match (rho_s <= 1/8): rapid Dopamine-boosted ratchet myelination -> FLAG_PERMANENT!
          this.brTrust[cur] = Math.min(TRUST_MAX, this.brTrust[cur] + OCTAVE);
          const gain = ((bestErr === 0 ? OCTAVE * 2 : OCTAVE) + spatialLockedBonus * 2) * dopaMult;
          const nextCons = Math.min(CONSOLIDATION_THRESHOLD, this.brConsolidation[cur] + gain);
          this.brConsolidation[cur] = nextCons;
          if (!isPerm && (nextCons >= CONSOLIDATION_THRESHOLD || this.brTrust[cur] >= TRUST_MAX)) {
            this.brFlags[cur] |= FLAG_PERMANENT;
            this.brConsolidation[cur] = CONSOLIDATION_THRESHOLD;
            this.permanentBranches++;
          }
        } else if (bestRatio <= 3 * OCTAVE) {
          // Moderate winning resonance (rho_s <= 3/8): steadily build sticky consolidation toward permanence
          this.brTrust[cur] = Math.min(TRUST_MAX, this.brTrust[cur] + 2);
          const nextCons = Math.min(
            CONSOLIDATION_THRESHOLD,
            this.brConsolidation[cur] + (OCTAVE >> 1) * dopaMult,
          );
          this.brConsolidation[cur] = nextCons;
          if (!isPerm && nextCons >= CONSOLIDATION_THRESHOLD) {
            this.brFlags[cur] |= FLAG_PERMANENT;
            this.permanentBranches++;
          }
        } else if (!isPerm) {
          this.brTrust[cur] = Math.max(TRUST_PRUNE, this.brTrust[cur] - 1);
          // Ratchet stability: once half-consolidated (>= 32), consolidation never erodes!
          if (this.brConsolidation[cur] > 0 && this.brConsolidation[cur] < TRUST_INIT) {
            this.brConsolidation[cur]--;
          }
        }
      } else {
        this.brFlags[cur] &= ~FLAG_WINNER;
        if (isPerm) {
          // Axiom 8: Permanent long-term memory branches NEVER mutate or prune under novel stimuli!
          this.brTrust[cur] = Math.max(TRUST_PERM_FLOOR, this.brTrust[cur]);
        } else {
          const deltaRatio = this.brSurpriseRatio[cur] - bestRatio;
          if (deltaRatio > 0) {
            // High structural inertia: gentle 1-2 trust decay instead of rapid wipeout
            const decay = deltaRatio > OCTAVE * 2 ? 2 : 1;
            this.brTrust[cur] = Math.max(0, this.brTrust[cur] - decay);
            if (this.brConsolidation[cur] > 0 && this.brConsolidation[cur] < TRUST_INIT) {
              this.brConsolidation[cur]--;
            }
          }
          // Octave-refractory plasticity gate: never rewrite frozen branches or thrash every tick!
          const isFrozen = (this.brFlags[cur] & FLAG_FROZEN) !== 0;
          if (
            !isFrozen &&
            this.brTrust[cur] <= this.pruneThreshold &&
            ((this.tick + cur) & (OCTAVE - 1)) === 0
          ) {
            // Zero-Weight Discrete Chiral Coordinate Descent (modulated by Cortisol exploration floor!)
            let nextG: { lo: number; hi: number; len: number };
            if (this.rng() >= noveltyFloor) {
              const edit = synthesizeDirectedOperatorFromBuf(
                this.brOutSyms,
                bestId * WORD_STRIDE,
                this.brOutLen[bestId],
                this.termPredSyms,
                tId * WORD_STRIDE,
                this.termPredLen[tId],
                bestExcess,
                bestDeficit,
              );
              const srcId = this.brSrc[bestId];
              nextG = chiralCoordinateDescent(
                this.termArrSyms,
                srcId * WORD_STRIDE,
                this.termArrLen[srcId],
                this.brGenomeLo[bestId],
                this.brGenomeHi[bestId],
                this.brGenomeLen[bestId],
                this.termPredSyms,
                tId * WORD_STRIDE,
                this.termPredLen[tId],
                targetMask,
                maxLenForDepth(this.brZ[cur]),
                edit,
              );
            } else {
              nextG = this.randomChiralGenome(OCTAVE + ((this.rng() * (OCTAVE + 1)) | 0));
            }
            this.brGenomeLo[cur] = nextG.lo;
            this.brGenomeHi[cur] = nextG.hi;
            this.brGenomeLen[cur] = nextG.len;
            this.brTrust[cur] = TRUST_INIT;
            this.brConsolidation[cur] = 0;
            this.brEligibility[cur] = 0;
            this.prunedCount++;
          }
        }
      }
      cur = this.brNextIn[cur];
      hops++;
    }
  }

  runCatchUp(ticks: number, worldString: string): { ticksRun: number; elapsedMs: number; stats: NetworkStats } {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let stats = this.getStats();
    for (let i = 0; i < ticks; i++) {
      stats = this.step(worldString);
    }
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return { ticksRun: ticks, elapsedMs: Math.max(0.1, t1 - t0), stats };
  }

  exportSnapshot(): Uint8Array {
    const tN = Math.min(this.termCount, 65536);
    const bN = Math.min(this.branchCount, 65536);
    const totalBytes = 24 + tN * 24 + bN * 24;
    const buf = new ArrayBuffer(totalBytes);
    const dv = new DataView(buf);

    dv.setUint32(0, 0x57435055, true);
    dv.setUint32(4, 3, true);
    dv.setUint32(8, tN, true);
    dv.setUint32(12, bN, true);
    dv.setUint32(16, this.tick, true);
    dv.setUint32(20, this.portLayout === 'circle' ? 0 : 1, true);

    let off = 24;
    for (let i = 0; i < tN; i++) {
      const sOff = i * WORD_STRIDE;
      const pLen = Math.min(12, this.termPredLen[i]);
      let lo = 0;
      let hi = 0;
      for (let k = 0; k < pLen; k++) {
        const s = this.termPredSyms[sOff + k] & 0x1f;
        if (k < 6) lo = (lo | (s << (k * 5))) >>> 0;
        else hi = (hi | (s << ((k - 6) * 5))) >>> 0;
      }
      dv.setFloat32(off, this.termX[i], true);
      dv.setFloat32(off + 4, this.termY[i], true);
      dv.setUint32(off + 8, lo, true);
      dv.setUint32(off + 12, hi, true);
      dv.setUint32(off + 16, this.termPredMask[i], true);
      dv.setInt8(off + 20, this.termZ[i]);
      dv.setInt8(off + 21, this.termDir[i]);
      dv.setUint8(off + 22, this.termRole[i]);
      dv.setUint8(off + 23, this.termPredLen[i]);
      off += 24;
    }

    for (let i = 0; i < bN; i++) {
      dv.setUint32(off, this.brSrc[i], true);
      dv.setUint32(off + 4, this.brDst[i], true);
      dv.setUint32(off + 8, this.brGenomeLo[i], true);
      dv.setUint32(off + 12, this.brGenomeHi[i], true);
      dv.setUint8(off + 16, this.brGenomeLen[i]);
      dv.setUint8(off + 17, this.brTrust[i]);
      dv.setUint8(off + 18, this.brFlags[i]);
      dv.setInt8(off + 19, this.brZ[i]);
      dv.setUint32(off + 20, this.brOutMask[i], true);
      off += 24;
    }

    return new Uint8Array(buf);
  }

  inspectTerminal(id: number): InspectedTerminal | null {
    if (id < 0 || id >= this.termCount) return null;
    const incomingBranchIds: number[] = [];
    let cur = this.termFirstIn[id];
    let hops = 0;
    while (cur !== -1 && hops < 16) {
      incomingBranchIds.push(cur);
      cur = this.brNextIn[cur];
      hops++;
    }
    const sLen = surpriseMaskToBuf(this.termSurpriseMask[id], _scratchBuf, 0);
    return {
      id,
      x: this.termX[id],
      y: this.termY[id],
      z: this.termZ[id],
      dir: this.termDir[id],
      role: this.termRole[id],
      presetPredWord: this.getTerminalPredWord(id),
      presetPredMask: this.termPredMask[id],
      arrivingWord: this.getTerminalWord(id),
      surpriseWord:
        this.termSurpriseMask[id] === 0 ? 'SILENT (0)' : unpackWordGroupFromBuf(_scratchBuf, 0, sLen),
      surpriseBits: this.termSurpriseBits[id],
      fanIn: this.termFanIn[id],
      lastHopTick: this.termLastHopTick[id],
      fireCharge: this.termFireCharge[id],
      lastFireTick: this.termFiredTick[id],
      incomingBranchIds,
    };
  }

  inspectBranch(id: number): InspectedBranch | null {
    if (id < 0 || id >= this.branchCount) return null;
    return {
      id,
      srcId: this.brSrc[id],
      dstId: this.brDst[id],
      z: this.brZ[id],
      genomeLo: this.brGenomeLo[id],
      genomeHi: this.brGenomeHi[id],
      genomeLen: this.brGenomeLen[id],
      outWord: this.getBranchOutWord(id),
      outMask: this.brOutMask[id],
      surpriseBits: this.brSurpriseBits[id],
      surpriseRatio: this.brSurpriseRatio[id] / OCTAVE_SQ,
      trust: this.brTrust[id],
      consolidation: this.brConsolidation[id],
      eligibility: this.brEligibility[id],
      flags: this.brFlags[id],
      pulse: this.brPulse[id],
      angle: this.termAngle[this.brDst[id]],
    };
  }

  setBranchOperators(id: number, ops: readonly Operator[]): void {
    if (id < 0 || id >= this.branchCount) return;
    const packed = packGenome(ops);
    this.brGenomeLo[id] = packed.lo;
    this.brGenomeHi[id] = packed.hi;
    this.brGenomeLen[id] = packed.len;
  }

  setBranchPermanent(id: number, locked: boolean): void {
    if (id < 0 || id >= this.branchCount) return;
    const wasPerm = (this.brFlags[id] & FLAG_PERMANENT) !== 0;
    if (locked && !wasPerm) {
      this.brFlags[id] |= FLAG_PERMANENT;
      this.brConsolidation[id] = Math.max(CONSOLIDATION_THRESHOLD, this.brConsolidation[id]);
      this.brTrust[id] = Math.max(TRUST_PERM_FLOOR, this.brTrust[id]);
      this.permanentBranches++;
    } else if (!locked && wasPerm) {
      this.brFlags[id] &= ~FLAG_PERMANENT;
      this.brConsolidation[id] = OCTAVE_SQ >> 2;
      this.permanentBranches = Math.max(0, this.permanentBranches - 1);
    }
  }

  getWinningMotorBranch(): InspectedBranch | null {
    for (let i = 0; i < this.motorPortIds.length; i++) {
      let cur = this.termFirstIn[this.motorPortIds[i]];
      while (cur !== -1) {
        if (this.brFlags[cur] & FLAG_WINNER) {
          return this.inspectBranch(cur);
        }
        cur = this.brNextIn[cur];
      }
    }
    return this.branchCount > 0 ? this.inspectBranch(0) : null;
  }

  /**
   * Read the AI's unified Internal World across all 129 signed depth layers (z=-64..+64)
   * and all Motor Ports (separating Signal Fire charge from Signal Content words).
   */
  getInternalWorldSnapshot(maxTerminals = 49): InternalWorldSnapshot {
    const layers: LayerContentState[] = [];
    let maxAct = 1;
    for (let idx = 0; idx < LAYER_COUNT; idx++) {
      if (this.depthActiveCount[idx] > maxAct) maxAct = this.depthActiveCount[idx];
    }

    const masterWords: string[] = [];
    const seenWords = new Set<string>();
    let cohSum = 0;
    let cohN = 0;

    for (let idx = 0; idx < LAYER_COUNT; idx++) {
      const z = idx + LAYER_MIN;
      const tid = this.depthBestTerm[idx];
      const hasTerm = tid >= 0 && tid < this.termCount;
      const tCount = this.depthTermCounts[idx];
      if (!hasTerm && tCount === 0 && z !== 0) continue;

      const word = hasTerm ? this.getTerminalWord(tid) : '';
      const predWord = hasTerm ? this.getTerminalPredWord(tid) : '';
      const surprise =
        this.depthSurpriseN[idx] > 0
          ? this.depthSurpriseSum[idx] / this.depthSurpriseN[idx]
          : hasTerm
            ? this.termSurpriseBits[tid] / 32
            : 0;
      const energy = Math.min(1, this.depthActiveCount[idx] / maxAct);

      layers.push({
        z,
        terminalId: hasTerm ? tid : -1,
        word,
        predWord,
        surprise,
        energy,
        terminalCount: tCount,
      });

      if (hasTerm && word) {
        cohSum += Math.max(0, 1 - surprise);
        cohN++;
        const parts = word.split(/\s+/).filter(Boolean);
        for (const p of parts) {
          if (!seenWords.has(p) && masterWords.length < 10) {
            seenWords.add(p);
            masterWords.push(p);
          }
        }
      }
    }

    const motorPorts: MotorPortState[] = [];
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mid = this.motorPortIds[i];
      motorPorts.push({
        index: i,
        terminalId: mid,
        word: this.getTerminalWord(mid),
        charge: Math.min(100, Math.round((this.termFireCharge[mid] / MOTOR_FIRE_THRESHOLD) * 100)),
        firedThisTick: (this.motorFiredMask & (1 << i)) !== 0,
        lastFireTick: this.termFiredTick[mid],
        surpriseBits: this.termSurpriseBits[mid],
      });
    }

    // Collect individual terminals stably by ID (aligned ports + crystallized terminals across the graph)
    // so each individual terminal renders as its own fluctuating circular barcode on the Moiré Field!
    const cap = Math.max(1, Math.min(maxTerminals, this.termCount));
    const portEnd = Math.min(this.termCount, this.inputPortIds.length + this.motorPortIds.length);
    const chosenIds: number[] = [];
    for (let id = 0; id < portEnd && chosenIds.length < cap; id++) {
      chosenIds.push(id);
    }
    const rem = cap - chosenIds.length;
    const crystTotal = Math.max(0, this.termCount - portEnd);
    if (rem > 0 && crystTotal > 0) {
      if (crystTotal <= rem) {
        for (let id = portEnd; id < this.termCount; id++) chosenIds.push(id);
      } else {
        const stride = crystTotal / rem;
        for (let k = 0; k < rem; k++) {
          const id = portEnd + Math.min(crystTotal - 1, Math.floor(k * stride));
          chosenIds.push(id);
        }
      }
    }

    const terminals: TerminalBarcodeState[] = [];
    for (let i = 0; i < chosenIds.length; i++) {
      const id = chosenIds[i];
      const lastHop = this.termLastHopTick[id];
      const arrWord = this.getTerminalWord(id);
      const predWord = this.getTerminalPredWord(id);
      terminals.push({
        id,
        x: this.termX[id],
        y: this.termY[id],
        z: this.termZ[id],
        role: this.termRole[id],
        word: lastHop > 0 ? arrWord : predWord,
        predWord,
        surpriseBits: this.termSurpriseBits[id],
        fanIn: this.termFanIn[id],
        lastHopTick: lastHop,
        active: lastHop > 0 && this.tick - lastHop <= 16,
      });
    }

    const motorProfiles = this.getMotorResonanceProfiles();

    return {
      tick: this.tick,
      layers,
      motorPorts,
      motorProfiles,
      terminals,
      totalTerminals: this.termCount,
      firedMask: this.motorFiredMask,
      totalMotorFires: this.totalMotorFires,
      masterWordGroup: masterWords.length > 0 ? masterWords.join(' ') : this.lastMotorWord || 'A',
      coherence: cohN > 0 ? cohSum / cohN : 0,
      chron: {
        lockRatio: this.chron.lockRatio,
        beatRate: this.chron.beatRate,
        polarity: this.chron.polarity,
        settlingTicks: this.chron.settlingTicks,
        regime: this.chron.regime,
      },
    };
  }

  /**
   * Compute an independent Resonance Profile for EVERY Motor Port (M0..M7) from its own live word-group,
   * fire accumulator, and per-motor Chron state (lock, beat, observer-observed polarity).
   */
  getMotorResonanceProfiles(): MotorResonanceProfile[] {
    const profiles: MotorResonanceProfile[] = [];
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mid = this.motorPortIds[i];
      const off = mid * WORD_STRIDE;
      const len = Math.max(1, Math.min(WORD_STRIDE, this.termArrLen[mid]));
      const counts = [0, 0, 0, 0, 0, 0, 0, 0];
      let total = 0;
      let placeSum = 0;
      let slopeRaw = 0;
      let prevSym = -1;

      for (let k = 0; k < len; k++) {
        const s = this.termArrSyms[off + k] & 0x1f;
        if (s < 26) {
          counts[s & 7]++;
          placeSum += s >>> 3;
          total++;
          if (prevSym >= 0) {
            if (s > prevSym) slopeRaw++;
            else if (s < prevSym) slopeRaw--;
          }
          prevSym = s;
        } else {
          prevSym = -1;
        }
      }

      const bandWeights = counts.map((c) => (total > 0 ? c / total : i === 0 ? 1 : 0));
      let centroid = 0;
      for (let b = 0; b < 8; b++) centroid += b * bandWeights[b];
      const avgPlace = total > 0 ? placeSum / total : 0;
      const slope = total > 1 ? Math.max(-1, Math.min(1, slopeRaw / (total - 1))) : 0;
      const placeScale = Math.pow(1.26, avgPlace);

      const chronLock = Math.min(1, this.termChronAge[mid] / OCTAVE);
      const chronBeat = popcount32(this.termChronBeatBits[mid]) / OCTAVE;
      const chronPolarity = this.termChronPol[mid] / OCTAVE_SQ;

      profiles.push({
        index: i,
        terminalId: mid,
        word: this.getTerminalWord(mid),
        charge: Math.min(1, this.termFireCharge[mid] / MOTOR_FIRE_THRESHOLD),
        fired: (this.motorFiredMask & (1 << i)) !== 0,
        bandWeights,
        centroid,
        slope,
        placeScale,
        chronLock,
        chronBeat,
        chronPolarity,
      });
    }
    return profiles;
  }

  getStats(): NetworkStats {
    const wordArenaAllocated = (this.termWordCap * 2 + this.brWordCap) * WORD_STRIDE;
    const wordArenaUsed = (this.termCount * 2 + this.branchCount) * WORD_STRIDE;
    const brainBytesAllocated = this.maxNodes * (42 + 36) + wordArenaAllocated;
    const brainBytesUsed = this.termCount * 42 + this.branchCount * 36 + wordArenaUsed;

    const depthProfile: DepthProfileBin[] = [];
    for (let idx = 0; idx < LAYER_COUNT; idx++) {
      const z = idx + LAYER_MIN;
      depthProfile.push({
        z,
        speedStride: speedStrideForDepth(z),
        maxLen: maxLenForDepth(z),
        terminalCount: this.depthTermCounts[idx],
        avgSurprise:
          this.depthSurpriseN[idx] > 0 ? this.depthSurpriseSum[idx] / this.depthSurpriseN[idx] : 0,
      });
    }

    const memStats = this.memory.getStats();

    return {
      tick: this.tick,
      terminalCount: this.termCount,
      branchCount: this.branchCount,
      maxCapacity: this.maxNodes,
      activeBranches: this.activeBranchCount,
      wavefrontSize: this.waveCurCount,
      convergentHubs: this.convergentHubs,
      frozenBranches: this.frozenBranches,
      permanentBranches: this.permanentBranches,
      prunedCount: this.prunedCount,
      crystallizedCount: this.crystallizedCount,
      snappedCount: this.snappedCount,
      brainBytesAllocated: brainBytesAllocated + memStats.ramBytes,
      brainBytesUsed: brainBytesUsed + memStats.engramCount * 31,
      avgSurprise: this.lastAvgSurprise,
      layer0Surprise: this.lastLayer0Surprise,
      cascadeSurprise: this.lastCascadeSurprise,
      residualPlusBits: popcount32(this.lastResidualPlusMask),
      residualMinusBits: popcount32(this.lastResidualMinusMask),
      chemicals: {
        dopamine: this.chemicals.dopamine,
        adrenaline: this.chemicals.adrenaline,
        cortisol: this.chemicals.cortisol,
        calm: this.chemicals.calm,
      },
      chron: {
        lockRatio: this.chron.lockRatio,
        beatRate: this.chron.beatRate,
        polarity: this.chron.polarity,
        settlingTicks: this.chron.settlingTicks,
        regime: this.chron.regime,
      },
      memory: memStats,
      motorWord: this.lastMotorWord,
      motorFiredMask: this.motorFiredMask,
      totalMotorFires: this.totalMotorFires,
      deepestWord: this.lastDeepestWord,
      deepestZ: this.lastDeepestZ,
      depthProfile,
    };
  }
}
