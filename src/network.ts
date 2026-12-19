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
  pullbackTargetThroughGenome,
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
export const FLAG_LOCKED = 32; // Principle III/IV: vector line currently locked on at zero or near-zero error (rho_s <= 1/8)!
export const FLAG_BRIDGE = 64; // Cross-ring structural working-memory bridge linking an earlier Chron depth ring to live focus!

// Principle I: Dimensionless Base-8 Octave Constants (zero arbitrary variable units!)
export const OCTAVE = 8;
export const OCTAVE_SQ = 64; // 8^2
export const RING_RADIUS = 1 / OCTAVE; // 0.125 of normalized canvas span
export const MAX_FAN_IN = OCTAVE; // 8 convergent branches per hub
export const CONSOLIDATION_THRESHOLD = OCTAVE_SQ; // 64 (max octave scale)
export const MOTOR_FIRE_THRESHOLD = OCTAVE_SQ; // 64 (8 * 8 fixed-point octave fire accumulator)
export const TRUST_MAX = OCTAVE_SQ; // 64
export const TRUST_INIT = OCTAVE_SQ >> 1; // 32 (1/2)
export const TRUST_PRUNE = OCTAVE; // 8 (1/8)
export const TRUST_PERM_FLOOR = 6 * OCTAVE; // 48 (3/4)
export const LAYER_MIN = -OCTAVE_SQ; // -64 (8^2 descending polarity layers)
export const LAYER_MAX = OCTAVE_SQ; // +64 (8^2 ascending polarity layers)
export const LAYER_COUNT = LAYER_MAX - LAYER_MIN + 1; // 129 signed layers (-64..0..+64)
export const LAYER_ZERO_IDX = -LAYER_MIN; // 64

/**
 * Principle I: Port-derived inter-port arc spacing on the circle ring (2πR / P).
 * Replaces hardcoded snap/step canvas units so geometry scales identically for any port count P.
 */
export function portArcSpacing(portCount: number): number {
  const p = Math.max(OCTAVE, portCount | 0);
  return (Math.PI * 2 * RING_RADIUS) / p;
}

export const DEFAULT_SNAP_RATIO = 3 / OCTAVE; // legacy export
export const DEFAULT_SNAP_RADIUS = portArcSpacing(16); // exact 1-port arc spacing on 16-port ring

export interface NeuromodulatorState {
  dopamine: number; // 0..1: fractional error drop + vector-line & chunk-wise lock-on maturation signal + reward
  adrenaline: number; // 0..1: fractional surprise surge + Chron beatRate
  cortisol: number; // 0..1: severity-weighted 8-bit stall register ((stalledBits / 8) * curAvg)
  calm: number; // 0..1: Chron.lockRatio * (1 - avgSurprise)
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
  branchCount: number; // high-water SoA slot count
  aliveBranches: number; // live structurally active branches (decreases on live pruning!)
  recycledSlots: number; // currently free SoA branch slots ready for reuse
  maxCapacity: number;
  activeBranches: number;
  wavefrontSize: number;
  convergentHubs: number;
  frozenBranches: number;
  permanentBranches: number;
  lockedLines: number; // active vector lines currently locked on at zero/near-zero error (rho_s <= 1/8)
  lockedChunks: number; // 8x8 Bit-Board spatial chunks locked on at zero/near-zero error (0..64)
  maturationSignal: number; // 0..1 combined vector-line & chunk-wise lock-on maturation pulse
  crossRingBridges: number; // structural working-memory bridges crystallized between earlier Chron rings and live focus
  clauseRingSpan: number; // consecutive depth rings (0..16) currently echoing live Chron working memory
  prunedCount: number;
  structuralPrunedCount: number;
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
  trust: number; // 0..64 (scaled metabolic vitality)
  consolidation: number; // 0..localOctaveForDepth(z) (>= localOctave -> FLAG_PERMANENT)
  eligibility: number; // 0..8 (multi-hop eligibility trace)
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

/**
 * Principle I: Pure exact Base-8 octave word horizon:
 * 8 letters at Layer 0..7 (1 octave) -> +8 per depth octave -> 64 letters at Layer ±56..±64!
 */
export function maxLenForDepth(z: number): number {
  const az = Math.min(LAYER_MAX, Math.abs(z | 0));
  return Math.min(MAX_PACKED_SYMS, OCTAVE * (1 + (az >> 3)));
}

export function speedStrideForDepth(z: number): number {
  const az = Math.min(LAYER_MAX, Math.abs(z | 0));
  return 1 + (az >> 3);
}

/**
 * Principle IV: 1 full local Chron octave at depth z (8 * speedStride(z) ticks).
 * Governs both initial twig grace vitality and unbroken Chron permanence threshold!
 */
export function localOctaveForDepth(z: number): number {
  return OCTAVE * speedStrideForDepth(z);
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
  readonly brTrust: Uint8Array; // 0..64 scaled metabolic vitality for inspector/UI
  readonly brConsolidation: Uint8Array; // 0..localOctaveForDepth(z) unbroken Chron-locked wins -> FLAG_PERMANENT
  readonly brVitality: Uint8Array; // Principle IV: local-octave metabolic survival ledger (starts at T_z, <= 0 -> structural prune!)
  readonly brRewrites: Uint8Array; // count of chiral coordinate descent rewrites before starvation
  readonly brBornTick: Uint32Array; // tick this branch sprouted (enforces 1-local-octave grace window)
  readonly brLastActiveTick: Uint32Array; // last tick this branch fired/evaluated (for idle dead-end twig pruning)
  readonly brEligibility: Uint8Array; // 0..8 (multi-hop eligibility trace)
  readonly brFlags: Uint8Array;
  readonly brZ: Int8Array;
  readonly brPulse: Uint8Array; // live visual signal pulse (255 on firing, decays smoothly)

  readonly cellHead: Int32Array;

  // O(1) SoA recycled branch slot free-list (structural pruning frees slots without GC or capacity bloat!)
  private readonly freeBranchIds: Uint32Array;
  freeBranchCount = 0;

  // Double-buffered true hop-by-hop wavefront queues (zero GC!)
  private waveCur: Uint32Array;
  private waveNext: Uint32Array;
  private waveCurCount = 0;
  private waveNextCount = 0;
  private waveVisitedTick: Uint32Array; // deduplicates branch enqueues per tick

  // Active branches rendered this tick
  readonly activeBranchIds: Uint32Array;
  activeBranchCount = 0;

  readonly portCount: number;
  termCount = 0;
  branchCount = 0; // high-water SoA slot count
  aliveBranchCount = 0; // live structurally active branches (drops on live pruning!)
  tick = 0;
  prunedCount = 0;
  structuralPrunedCount = 0;
  crystallizedCount = 0;
  snappedCount = 0;
  convergentHubs = 0;
  frozenBranches = 0;
  permanentBranches = 0;
  motorFiredMask = 0;
  totalMotorFires = 0;

  snapRadius: number;
  activeBudget: number;
  growthPerTick: number; // maximum residual-driven sprouts/tick ceiling (0 when INHIBIT residual == 0!)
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
  private cortisolStallBits = 0;
  private pruneCursor = 0;
  private slowLayerSig = 0;
  private lastChunkError: Float32Array | null = null;
  readonly chunkMaturation = new Uint8Array(64); // 0..8 octave maturation depth per 8x8 Bit-Board chunk
  private chunkLockLo = 0; // bitmask of locked spatial chunks 0..31 (chunkError <= 1/8)
  private chunkLockHi = 0; // bitmask of locked spatial chunks 32..63 (chunkError <= 1/8)
  private tickLockedLines = 0;
  private tickNewlyLockedLines = 0;
  private tickMaturedLines = 0;
  private lastLockedChunks = 0;
  private lastMaturationSignal = 0;
  crossRingBridges = 0;
  clauseRingSpan = 0;
  private depthTermCounts = new Uint32Array(LAYER_COUNT);
  private depthSurpriseSum = new Float32Array(LAYER_COUNT);
  private depthSurpriseN = new Uint32Array(LAYER_COUNT);
  private depthBestTerm = new Int32Array(LAYER_COUNT);
  private depthBestErr = new Uint8Array(LAYER_COUNT);
  private depthActiveCount = new Uint32Array(LAYER_COUNT);

  constructor(config: SoANetworkConfig = {}) {
    this.maxNodes = Math.max(4096, Math.min(1_048_576, config.maxNodes ?? 524_288));
    this.portLayout = config.portLayout ?? 'circle';
    this.portCount = Math.max(OCTAVE, config.portCount ?? 16);
    this.snapRadius = config.snapRadius ?? portArcSpacing(this.portCount);
    this.activeBudget = config.activeBudget ?? 6000;
    this.growthPerTick = config.growthPerTick ?? OCTAVE - 1; // max residual-driven sprouts/tick ceiling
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
    this.brVitality = new Uint8Array(N);
    this.brRewrites = new Uint8Array(N);
    this.brBornTick = new Uint32Array(N);
    this.brLastActiveTick = new Uint32Array(N);
    this.brEligibility = new Uint8Array(N);
    this.brFlags = new Uint8Array(N);
    this.brZ = new Int8Array(N);
    this.brPulse = new Uint8Array(N);

    this.cellHead = new Int32Array(GRID_CELLS);
    this.cellHead.fill(-1);
    this.freeBranchIds = new Uint32Array(N);

    this.waveCur = new Uint32Array(Q);
    this.waveNext = new Uint32Array(Q);
    this.waveVisitedTick = new Uint32Array(N);
    this.activeBranchIds = new Uint32Array(Q);

    this.initAlignedPorts(this.portCount);
    // Seed 2 symmetric starter branches per Input Port so the initial canopy begins radially balanced around the ring!
    const initLen = packWordGroupToBuf('ABC CBA A.3', _burstBuf, 0, MAX_PACKED_SYMS);
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < this.inputPortIds.length; i++) {
        this.sproutOutwardBranch(this.inputPortIds[i], _burstBuf, initLen);
      }
    }
    this.growBurst(128, 'ABC CBA A.3');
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
    const zOctave = z >> 3;
    const zTol = speedStrideForDepth(z);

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
          const tz = this.termZ[tid];
          if (
            tid !== excludeId &&
            this.termFanIn[tid] < MAX_FAN_IN &&
            ((tz >> 3) === zOctave || Math.abs(tz - z) <= zTol)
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
    let id: number;
    if (this.freeBranchCount > 0) {
      // O(1) recycle a structurally pruned SoA branch slot!
      id = this.freeBranchIds[--this.freeBranchCount];
    } else {
      if (this.branchCount >= this.maxNodes) return -1;
      id = this.branchCount++;
    }
    this.ensureBrWordCap(id);
    const zClamped = clampDepth(z);
    const oLen = Math.max(1, Math.min(MAX_PACKED_SYMS, outLen));
    const localOct = Math.min(255, localOctaveForDepth(zClamped));

    this.brSrc[id] = srcId;
    this.brDst[id] = dstId;
    this.brZ[id] = zClamped;
    this.brGenomeLo[id] = genLo >>> 0;
    this.brGenomeHi[id] = genHi >>> 0;
    this.brGenomeLen[id] = Math.max(1, Math.min(16, genLen));
    this.copySyms(outBuf, outOff, this.brOutSyms, id * WORD_STRIDE, oLen);
    this.brOutLen[id] = oLen;
    this.brOutMask[id] = outMask >>> 0;
    this.brSurpriseBits[id] = OCTAVE;
    this.brSurpriseRatio[id] = OCTAVE_SQ >> 1; // 0.5 neutral initial surprise ratio
    // Principle IV: 1 full local Chron octave (8 * stride(z)) of initial grace vitality!
    this.brVitality[id] = localOct;
    this.brTrust[id] = TRUST_INIT;
    this.brConsolidation[id] = 0;
    this.brRewrites[id] = 0;
    this.brBornTick[id] = this.tick;
    this.brLastActiveTick[id] = this.tick;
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
    this.aliveBranchCount++;

    return id;
  }

  /**
   * Principle IV — True Structural Live Pruning with Motor Port Protection & O(1) SoA Slot Recycling:
   * - Never deletes FLAG_PERMANENT branches or branches inside their 1-local-octave grace window.
   * - Guarantees >= 1 live feeder branch per Motor Port (rewrites instead of severing the last motor wire).
   * - Otherwise clears FLAG_ALIVE, unlinks from both fan-in & fan-out adjacency lists, decrements aliveBranchCount,
   *   and pushes the freed SoA slot onto freeBranchIds for immediate reuse!
   */
  pruneBranch(bId: number): boolean {
    if (bId < 0 || bId >= this.branchCount) return false;
    const flags = this.brFlags[bId];
    if ((flags & FLAG_ALIVE) === 0 || (flags & FLAG_PERMANENT) !== 0) return false;

    // Strictly honor the 1-local-octave grace window for newly sprouted twigs!
    const localOct = localOctaveForDepth(this.brZ[bId]);
    if (this.tick - this.brBornTick[bId] < localOct) return false;

    const srcId = this.brSrc[bId];
    const dstId = this.brDst[bId];

    // Protect Motor Port connectivity: never sever the last remaining wire feeding a Motor Port!
    if (this.termRole[dstId] === ROLE_MOTOR_PORT && this.termFanIn[dstId] <= 1) {
      const nextG = this.randomChiralGenome(OCTAVE + ((this.rng() * (OCTAVE + 1)) | 0));
      const localOct = Math.min(255, localOctaveForDepth(this.brZ[bId]));
      this.brGenomeLo[bId] = nextG.lo;
      this.brGenomeHi[bId] = nextG.hi;
      this.brGenomeLen[bId] = nextG.len;
      this.brVitality[bId] = localOct;
      this.brTrust[bId] = TRUST_INIT;
      this.brConsolidation[bId] = 0;
      this.brRewrites[bId] = 0;
      this.brLastActiveTick[bId] = this.tick;
      this.prunedCount++;
      return false;
    }

    // 1. Unlink bId from dstId's incoming fan-in linked list
    let prevIn = -1;
    let curIn = this.termFirstIn[dstId];
    let guard = 0;
    while (curIn !== -1 && guard < 128) {
      if (curIn === bId) {
        if (prevIn === -1) this.termFirstIn[dstId] = this.brNextIn[bId];
        else this.brNextIn[prevIn] = this.brNextIn[bId];
        break;
      }
      prevIn = curIn;
      curIn = this.brNextIn[curIn];
      guard++;
    }
    if (this.termFanIn[dstId] > 0) {
      const prevFan = this.termFanIn[dstId];
      this.termFanIn[dstId] = prevFan - 1;
      if (prevFan === 2 && this.convergentHubs > 0) {
        this.convergentHubs--;
      }
    }

    // 2. Unlink bId from srcId's outgoing wavefront fan-out linked list
    let prevOut = -1;
    let curOut = this.termFirstOut[srcId];
    guard = 0;
    while (curOut !== -1 && guard < 128) {
      if (curOut === bId) {
        if (prevOut === -1) this.termFirstOut[srcId] = this.brNextOut[bId];
        else this.brNextOut[prevOut] = this.brNextOut[bId];
        break;
      }
      prevOut = curOut;
      curOut = this.brNextOut[curOut];
      guard++;
    }

    // 3. Clear FLAG_ALIVE and recycle the SoA branch slot
    this.brNextIn[bId] = -1;
    this.brNextOut[bId] = -1;
    this.brFlags[bId] = 0;
    this.brPulse[bId] = 0;
    this.brVitality[bId] = 0;
    this.brTrust[bId] = 0;
    this.brConsolidation[bId] = 0;
    this.brEligibility[bId] = 0;

    if (this.aliveBranchCount > 0) this.aliveBranchCount--;
    if ((flags & FLAG_BRIDGE) !== 0 && this.crossRingBridges > 0) this.crossRingBridges--;
    this.structuralPrunedCount++;
    if (this.freeBranchCount < this.freeBranchIds.length) {
      this.freeBranchIds[this.freeBranchCount++] = bId;
    }
    return true;
  }

  /**
   * Principle IV: Bounded O(1) incremental sweep (64 slots/tick) that structurally prunes
   * starved branches and idle dead-end twigs that haven't propagated past 2 local Chron octaves.
   */
  private sweepStarvedBranches(): void {
    const n = this.branchCount;
    if (n === 0) return;
    const batch = Math.min(n, OCTAVE_SQ);
    for (let i = 0; i < batch; i++) {
      const bId = this.pruneCursor % n;
      this.pruneCursor = (bId + 1) % n;
      const flags = this.brFlags[bId];
      if ((flags & FLAG_ALIVE) === 0 || (flags & FLAG_PERMANENT) !== 0) continue;

      const localOct = localOctaveForDepth(this.brZ[bId]);
      const idleTicks = this.tick - this.brLastActiveTick[bId];
      const dstId = this.brDst[bId];
      const isDeadEndLeaf =
        this.termRole[dstId] === ROLE_CRYSTALLIZED &&
        this.termFirstOut[dstId] === -1 &&
        this.termFanIn[dstId] <= 1;

      if (this.brVitality[bId] === 0 || (isDeadEndLeaf && idleTicks > localOct * 2)) {
        this.pruneBranch(bId);
      }
    }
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

  private isChunkLockedAt(x: number, y: number): boolean {
    const cx = Math.max(0, Math.min(7, Math.floor(x * 8)));
    const cy = Math.max(0, Math.min(7, Math.floor(y * 8)));
    const idx = cy * 8 + cx;
    return idx < 32
      ? ((this.chunkLockLo >>> idx) & 1) !== 0
      : ((this.chunkLockHi >>> (idx - 32)) & 1) !== 0;
  }

  private getChunkMaturationAt(x: number, y: number): number {
    const cx = Math.max(0, Math.min(7, Math.floor(x * 8)));
    const cy = Math.max(0, Math.min(7, Math.floor(y * 8)));
    return this.chunkMaturation[cy * 8 + cx];
  }

  private sproutOutwardBranch(
    parentId: number,
    worldBuf: Uint8Array,
    worldLen: number,
  ): number {
    if (this.freeBranchCount === 0 && this.branchCount >= this.maxNodes) return -1;

    const px = this.termX[parentId];
    const py = this.termY[parentId];
    const pAngle = this.termAngle[parentId];
    const pZ = this.termZ[parentId];
    const pDir = this.termDir[parentId];
    const pRole = this.termRole[parentId];

    // Chron-directed Broad (-z) <-> Specific (+z) vertical routing:
    // - FAINT_OVERLAP (settled shared overlap): sink downward (-z) into broader, slower subconscious foundations
    // - CONTRAST (sharp residual surprise): climb upward (+z) into sharper, higher-focus specificity
    // - OPPONENT_BEAT (contradiction/ambiguity): bifurcate across both directions to disambiguate
    let nextZ = 0;
    if (pRole !== ROLE_INPUT_PORT) {
      const pBeat = popcount32(this.termChronBeatBits[parentId]);
      const pAge = this.termChronAge[parentId];
      const pSurp = this.termSurpriseBits[parentId];
      let zStep: number;
      if (pBeat >= 3) {
        zStep = this.rng() < 0.5 ? -1 : 1; // OPPONENT_BEAT -> bifurcate broad & specific
      } else if (pAge >= OCTAVE >> 1 && pSurp <= OCTAVE >> 1) {
        zStep = -1; // FAINT_OVERLAP -> sink downward into broader shared basin
      } else if (pSurp > OCTAVE >> 1) {
        zStep = 1; // CONTRAST -> climb upward into finer specificity
      } else {
        zStep = pDir !== 0 ? pDir : this.rng() < 0.5 ? 1 : -1;
      }
      nextZ = clampDepth(pZ + zStep);
    }

    // Principle I: Port-derived sector geometry (angular cone = ±2π/P, outward step = 1..2 × portArcSpacing)
    const sectorAngle = (Math.PI * 2) / this.portCount;
    const spread = (this.rng() * 2 - 1) * sectorAngle;
    let angle = pAngle + spread;
    const ringArc = portArcSpacing(this.portCount);
    const baseStep = ringArc;
    if (this.portLayout === 'circle') {
      const distCenter = Math.hypot(px - 0.5, py - 0.5);
      // Gently curve back into the local mid-field instead of orbiting the outer perimeter ring!
      if (distCenter > 0.5 - ringArc * 1.5) {
        const radial = Math.atan2(py - 0.5, px - 0.5);
        const aPlus = radial + Math.PI * 0.62;
        const aMinus = radial - Math.PI * 0.62;
        if (this.lastChunkError) {
          const ePlus = this.getSpatialError(px + Math.cos(aPlus) * baseStep, py + Math.sin(aPlus) * baseStep);
          const eMinus = this.getSpatialError(px + Math.cos(aMinus) * baseStep, py + Math.sin(aMinus) * baseStep);
          angle = ePlus > eMinus ? aPlus : eMinus > ePlus ? aMinus : this.rng() < 0.5 ? aPlus : aMinus;
        } else {
          angle = this.rng() < 0.5 ? aPlus : aMinus;
        }
      }
    } else if (py < ringArc * 1.5) {
      angle = Math.PI * 0.5 + (this.rng() * 2 - 1) * (Math.PI / 3);
    }

    const absZ = Math.abs(nextZ);
    const depthScale = 1 - absZ / (LAYER_MAX * 2);
    const stepDist = baseStep * (1.0 + this.rng() * depthScale);
    let nx = Math.max(baseStep * 0.5, Math.min(1 - baseStep * 0.5, px + Math.cos(angle) * stepDist));
    let ny = Math.max(baseStep * 0.5, Math.min(1 - baseStep * 0.5, py + Math.sin(angle) * stepDist));
    // If spatial error map is active and candidate stepped into a zero-error locked chunk, mirror the spread back into the hot region
    if (this.lastChunkError && this.getSpatialError(nx, ny) <= 1 / OCTAVE && this.getSpatialError(px, py) > 1 / OCTAVE) {
      angle = pAngle - spread;
      nx = Math.max(baseStep * 0.5, Math.min(1 - baseStep * 0.5, px + Math.cos(angle) * stepDist));
      ny = Math.max(baseStep * 0.5, Math.min(1 - baseStep * 0.5, py + Math.sin(angle) * stepDist));
    }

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
    const availSlots = this.maxNodes - this.aliveBranchCount;
    const limit = Math.min(count, availSlots);
    const hasSpatialMap = this.lastChunkError !== null && this.lastChunkError.length >= 64;

    const portEnd = this.inputPortIds.length + this.motorPortIds.length;
    const pickCandidate = (): number => {
      // Once initial seeds exist, sprout 15/16 from interior crystallized terminals (preventing dense input-ring clumps!)
      if (this.termCount < 32 || this.rng() < 1 / (OCTAVE * 2)) {
        return this.inputPortIds[(this.rng() * this.inputPortIds.length) | 0];
      }
      const windowStart = Math.max(portEnd, this.termCount - 4096);
      const span = Math.max(1, this.termCount - windowStart);
      const a = windowStart + ((this.rng() * span) | 0);
      if (hasSpatialMap) return a;
      const b = windowStart + ((this.rng() * span) | 0);
      // When no spatial error map is driving growth, prefer less-crowded interior terminals so the web distributes evenly
      return this.termFanIn[b] < this.termFanIn[a] ? b : a;
    };

    for (let i = 0; i < limit; i++) {
      let parentId = pickCandidate();
      // Principle IV: Closed-loop 2D Bit-Board spatial error steers sprouting to unresolved quadrants!
      if (hasSpatialMap) {
        let bestErr = this.getSpatialError(this.termX[parentId], this.termY[parentId]);
        for (let k = 0; k < 3; k++) {
          const altId = pickCandidate();
          const altErr = this.getSpatialError(this.termX[altId], this.termY[altId]);
          if (altErr > bestErr) {
            bestErr = altErr;
            parentId = altId;
          }
        }
        // Principle IV: Already-locked spatial chunks (chunkError <= 1/8) stop sprouting automatically!
        if (count <= OCTAVE * 2 && bestErr <= 1 / OCTAVE) {
          continue;
        }
      }
      const bId = this.sproutOutwardBranch(parentId, _burstBuf, wLen);
      if (bId >= 0) added++;
      else break;
    }
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mId = this.motorPortIds[i];
      if (this.termFanIn[mId] < 4 && (this.freeBranchCount > 0 || this.branchCount < this.maxNodes)) {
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
      if ((this.brFlags[bId] & FLAG_ALIVE) !== 0 && this.waveVisitedTick[bId] !== stamp) {
        this.waveVisitedTick[bId] = stamp;
        queue[len++] = bId;
      }
      bId = this.brNextOut[bId];
      hops++;
    }
    return len;
  }

  /**
   * True Real-Time Hop-by-Hop Wavefront Propagation Tick (5 Unified Principles):
   * 1. Inject World[t] at aligned Input Ports -> enqueue live outgoing Hop-1 branches.
   * 2. Residual-driven homeostatic sprouting capped by growthPerTick (0 when INHIBIT residual == 0).
   * 3. Score Motor Ports & propagate wavefront across ±64 layers with orthogonal residual boosting.
   * 4. Run Principle IV metabolic vitality updates + true structural pruning & SoA slot recycling.
   * 5. Update threshold-free Chron argmax & dimensionless time-derivative D/A/C/S chemicals.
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
    this.tickLockedLines = 0;
    this.tickNewlyLockedLines = 0;
    this.tickMaturedLines = 0;

    // Chunk-wise lock-on detection across the 8x8 Bit-Board (64 spatial chunks):
    // Any chunk whose error drops to zero or near-zero (<= 1/8) locks on and matures!
    let lockedChunks = 0;
    let newlyLockedChunks = 0;
    const chunks = this.lastChunkError;
    const hasChunks = chunks !== null && chunks.length >= 64;
    if (hasChunks) {
      let nextLo = 0;
      let nextHi = 0;
      for (let c = 0; c < 64; c++) {
        const isLocked = chunks[c] <= 1 / OCTAVE;
        const wasLocked =
          c < 32
            ? ((this.chunkLockLo >>> c) & 1) !== 0
            : ((this.chunkLockHi >>> (c - 32)) & 1) !== 0;
        if (isLocked) {
          lockedChunks++;
          if (c < 32) nextLo = (nextLo | (1 << c)) >>> 0;
          else nextHi = (nextHi | (1 << (c - 32))) >>> 0;
          if (!wasLocked) newlyLockedChunks++;
          if (this.chunkMaturation[c] < OCTAVE) this.chunkMaturation[c]++;
        } else if (this.chunkMaturation[c] > 0) {
          this.chunkMaturation[c]--;
        }
      }
      this.chunkLockLo = nextLo;
      this.chunkLockHi = nextHi;
    } else {
      this.chunkLockLo = 0;
      this.chunkLockHi = 0;
    }
    this.lastLockedChunks = lockedChunks;

    const wLen = packWordGroupToBuf(worldString, _worldBuf, 0, MAX_PACKED_SYMS);
    evaluateWordBuf(_worldBuf, 0, wLen, 0, 0, 0, MAX_PACKED_SYMS, _evalBuf, 0, _evalMeta);
    const worldMask = _evalMeta.mask;
    const worldSlope = _evalMeta.slope;
    const polarityFlip = this.tick > 1 && this.prevWorldSlope * worldSlope < 0;
    this.prevWorldSlope = worldSlope;
    const worldHash = hashWordBuf64(_worldBuf, 0, wLen);

    // Decay visual pulses & eligibility traces on last tick's active branches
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

    // 2. Principle IV: Residual-Driven Homeostatic Sprouting (growthPerTick acts as ceiling; 0 when residual == 0!)
    if (this.growthPerTick > 0 && (this.freeBranchCount > 0 || this.branchCount < this.maxNodes)) {
      const prevResBits = popcount32((this.lastResidualPlusMask | this.lastResidualMinusMask) >>> 0);
      const residualDrive =
        this.tick <= OCTAVE
          ? Math.max(this.lastAvgSurprise, 1 / OCTAVE)
          : Math.max(this.lastAvgSurprise, prevResBits / Math.max(1, popcount32(worldMask | 1)));
      const sproutsThisTick =
        residualDrive <= 0
          ? 0
          : Math.min(this.growthPerTick, Math.max(1, Math.round(this.growthPerTick * Math.min(1, residualDrive))));
      if (sproutsThisTick > 0) {
        this.growBurst(sproutsThisTick, worldString);
      }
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
        if ((this.brFlags[bId] & FLAG_ALIVE) !== 0) {
          touchedMotorBranches.add(bId);
          this.brLastActiveTick[bId] = stamp;
          const relRatio = this.scoreBranchReceiptInhibit(bId, worldMask, _worldBuf, 0, wLen);
          surpriseSum += relRatio;
          if (relRatio < bestL0Ratio) {
            bestL0Ratio = relRatio;
            bestL0Mask = this.brOutMask[bId];
          }
          if (this.brFlags[bId] & FLAG_FROZEN) frozenCount++;
          this.brPulse[bId] = 255;
          this.activeBranchIds[activeCount++] = bId;
          // Principle V: Signal FIRE accumulates resonance energy proportional to (1 - rho_s) on octave scale
          chargeGain += Math.max(1, Math.round(OCTAVE * 2 * (1 - relRatio)));
        }
        bId = this.brNextIn[bId];
      }
      this.resolveConvergentTerminal(mId);

      // Forward-transform live signal CONTENT arriving at Motor Port for t+1 prediction
      bId = this.termFirstIn[mId];
      while (bId !== -1) {
        if ((this.brFlags[bId] & FLAG_ALIVE) !== 0) {
          this.forwardBranchSignal(bId, 0, 0);
        }
        bId = this.brNextIn[bId];
      }
      this.commitWinningPrediction(mId);
      const winBr = this.findWinnerBranch(mId);
      const arrMask = winBr !== -1 ? this.brOutMask[winBr] : worldMask;
      this.updateTerminalChron(mId, arrMask);
      this.termLastHopTick[mId] = stamp;

      // Principle V: Base-8 leaky integrate-and-fire trigger (7/8 retention, adrenaline-modulated threshold)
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
        const bestIn = this.findWinnerBranch(mId);
        if (bestIn !== -1) {
          const rFixed = this.brSurpriseRatio[bestIn];
          if (rFixed <= OCTAVE) motorResonanceCredit = 1;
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

    // Principle II: True +z / -z Subtractive Residual Cascade Decomposition from Layer 0 Carrier M0:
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
      if ((this.brFlags[bId] & FLAG_ALIVE) === 0 || touchedMotorBranches.has(bId)) continue;

      const z = this.brZ[bId];
      const zIdx = depthToIdx(z);
      const baseStride = speedStrideForDepth(z);
      // Adrenaline accelerates deep layer stride by 2x during acute surprise spikes!
      const stride = this.chemicals.adrenaline > 0.5 ? Math.max(1, baseStride >> 1) : baseStride;
      if (this.tick % stride !== 0) {
        if (deferredNext.length < budget) deferredNext.push(bId);
        continue;
      }

      const dstId = this.brDst[bId];
      this.brLastActiveTick[bId] = stamp;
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
      if ((this.brFlags[bId] & FLAG_ALIVE) !== 0 && this.waveVisitedTick[bId] !== nextStamp) {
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

    // 5b. Rolling Chron Depth-Ring Working Memory (z = 0 current word, consecutive rings ±1..±16 hold prior clause/sentence!)
    //     When an earlier ring terminal resonates with Layer-0 via bitwise INHIBIT/Jaccard (> 0.5), crystallize a
    //     cross-ring structural bridge (FLAG_BRIDGE) so working memory becomes the topology of the network itself!
    let liveRingCount = 0;
    let bestRingTerm = -1;
    let bestRingJaccard = 0.5; // strict bitwise majority overlap required
    for (let r = 1; r <= OCTAVE * 2; r++) {
      const posIdx = depthToIdx(r);
      const negIdx = depthToIdx(-r);
      const posAct = this.depthActiveCount[posIdx] > 0;
      const negAct = this.depthActiveCount[negIdx] > 0;
      if (posAct || negAct) liveRingCount++;
      if (r >= 2 && this.growthPerTick > 0 && (this.tick & (OCTAVE - 1)) === 0) {
        for (const idx of [negIdx, posIdx]) {
          const cand = this.depthBestTerm[idx];
          if (cand < 0 || cand >= this.termCount) continue;
          if (this.tick - this.termLastHopTick[cand] > OCTAVE) continue;
          const rMask = this.termPredMask[cand];
          const uBits = popcount32((worldMask | rMask) >>> 0);
          if (uBits === 0) continue;
          const jac = 1 - popcount32((worldMask ^ rMask) >>> 0) / uBits;
          if (jac > bestRingJaccard) {
            bestRingJaccard = jac;
            bestRingTerm = cand;
          }
        }
      }
    }
    this.clauseRingSpan = liveRingCount;

    if (
      bestRingTerm !== -1 &&
      deepestActiveId !== -1 &&
      deepestActiveId !== bestRingTerm &&
      this.termRole[deepestActiveId] === ROLE_CRYSTALLIZED &&
      this.termFanIn[deepestActiveId] < MAX_FAN_IN &&
      (this.freeBranchCount > 0 || this.branchCount < this.maxNodes)
    ) {
      // Avoid duplicate bridge between the exact same pair of terminals
      let alreadyBridged = false;
      let chk = this.termFirstIn[deepestActiveId];
      let g = 0;
      while (chk !== -1 && g < 32) {
        if ((this.brFlags[chk] & FLAG_ALIVE) !== 0 && this.brSrc[chk] === bestRingTerm) {
          alreadyBridged = true;
          break;
        }
        chk = this.brNextIn[chk];
        g++;
      }
      if (!alreadyBridged) {
        const dstZ = this.termZ[deepestActiveId];
        // Compact 2-to-4 op MDL chiral morphism bridging earlier Chron ring -> live focus hub
        const gen = this.randomChiralGenome(2 + ((this.rng() * 3) | 0));
        evaluateWordBuf(
          this.termArrSyms,
          bestRingTerm * WORD_STRIDE,
          this.termArrLen[bestRingTerm],
          gen.lo,
          gen.hi,
          gen.len,
          maxLenForDepth(dstZ),
          _evalBuf,
          0,
          _evalMeta,
        );
        const bridgeId = this.addBranch(
          bestRingTerm,
          deepestActiveId,
          dstZ,
          gen.lo,
          gen.hi,
          gen.len,
          _evalBuf,
          0,
          _evalMeta.len,
          _evalMeta.mask,
        );
        if (bridgeId >= 0) {
          this.brFlags[bridgeId] |= FLAG_BRIDGE;
          this.crossRingBridges++;
        }
      }
    }

    // 6. Principle III & IV: Compute Vector-Line & Chunk-Wise Lock-On Maturation Signal + Broadcast Credit!
    this.activeBranchCount = activeCount;
    this.frozenBranches = frozenCount;
    const curAvg = activeCount > 0 ? surpriseSum / activeCount : 0;
    this.lastAvgSurprise = curAvg;

    const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
    const prevAvg = this.prevAvgSurprise;
    const progress = Math.max(0, prevAvg - curAvg);
    const surge = Math.max(0, curAvg - prevAvg);
    this.prevAvgSurprise = curAvg;

    // Vector-line lock-on (per-branch rho_s <= 1/8) + 8x8 Chunk-wise lock-on (chunkError <= 1/8) + ±64 Cascade lock-on
    const fracDrop = prevAvg > 1e-6 ? progress / prevAvg : 0;
    const lineLockRatio = activeCount > 0 ? this.tickLockedLines / activeCount : 0;
    const lineNewLockPulse =
      activeCount > 0
        ? Math.min(1, (this.tickNewlyLockedLines + this.tickMaturedLines) / Math.max(1, Math.min(activeCount, OCTAVE)))
        : 0;
    const chunkLockRatio = hasChunks ? lockedChunks / OCTAVE_SQ : 0;
    const chunkNewLockPulse = hasChunks ? Math.min(1, newlyLockedChunks / OCTAVE) : 0;
    const cascadeLock = this.lastCascadeSurprise <= 1 / OCTAVE ? 1 - this.lastCascadeSurprise * OCTAVE : 0;

    // Unified Dopamine / Maturation Signal:
    // - Phasic surge when error drops OR vector lines / spatial chunks newly lock on!
    // - Sustained maturation tone proportional to locked vector lines, locked chunks, and cascade lock!
    const lockPulse = clamp01(Math.max(fracDrop, lineNewLockPulse, chunkNewLockPulse));
    const lockMaturation = clamp01(Math.max(lineLockRatio, chunkLockRatio, cascadeLock * 0.5));
    this.lastMaturationSignal = clamp01(Math.max(lockPulse, lockMaturation));

    const effectiveCredit =
      externalDopamine > 0.2
        ? 1
        : externalCortisol > 0.35
          ? -1
          : motorResonanceCredit !== 0
            ? motorResonanceCredit
            : lockPulse >= 1 / OCTAVE || lockMaturation >= 0.25
              ? 1
              : 0;

    if (effectiveCredit !== 0) {
      for (let i = 0; i < activeCount; i++) {
        const bId = this.activeBranchIds[i];
        if ((this.brFlags[bId] & FLAG_ALIVE) === 0) continue;
        const elig = this.brEligibility[bId];
        const isLineLocked = (this.brFlags[bId] & FLAG_LOCKED) !== 0;
        const dstId = this.brDst[bId];
        const inLockedChunk = hasChunks && this.isChunkLockedAt(this.termX[dstId], this.termY[dstId]);
        if (elig === 0 && !(effectiveCredit > 0 && (isLineLocked || inLockedChunk))) continue;

        const isPerm = (this.brFlags[bId] & FLAG_PERMANENT) !== 0;
        const localOct = Math.min(255, localOctaveForDepth(this.brZ[bId]));
        if (effectiveCredit > 0) {
          // Maturation credit flows along eligible winning trails, locked vector lines, and locked spatial chunks!
          if (!isLineLocked && !inLockedChunk && motorResonanceCredit <= 0 && externalDopamine <= 0.2) continue;
          const bonus = (elig >= OCTAVE >> 1 ? 2 : 1) + (isLineLocked && inLockedChunk ? 1 : 0);
          const nextVit = Math.min(255, Math.min(localOct * 2, this.brVitality[bId] + bonus));
          this.brVitality[bId] = nextVit;
          this.brTrust[bId] = Math.min(TRUST_MAX, Math.round((nextVit / Math.max(1, localOct * 2)) * TRUST_MAX));
          const nextCons = Math.min(localOct, this.brConsolidation[bId] + bonus);
          this.brConsolidation[bId] = nextCons;
          if (!isPerm && nextCons >= localOct) {
            this.brFlags[bId] |= FLAG_PERMANENT;
            this.brConsolidation[bId] = localOct;
            this.permanentBranches++;
            this.tickMaturedLines++;
          }
        } else if (!isPerm && ((this.tick + bId) & 3) === 0) {
          if (this.brConsolidation[bId] > 0 && this.brConsolidation[bId] < localOct >> 1) {
            this.brConsolidation[bId]--;
          }
        }
      }
    }

    // Sweep idle dead-end twigs & zero-vitality wires (O(1) bounded structural pruning!)
    this.sweepStarvedBranches();

    // Swap wavefront buffers for tick t+1
    const tmp = this.waveCur;
    this.waveCur = this.waveNext;
    this.waveNext = tmp;
    this.waveCurCount = this.waveNextCount;
    this.waveNextCount = 0;

    // 7. Principle III: Formalized Chron (argmax) & Dimensionless Lock-On / Time-Derivative Chemicals (D / A / C / S)
    this.updateGlobalChron(worldMask, polarityFlip, resPlus, resMinus);

    // Dopamine / Maturation: combines phasic error-drop & lock-on bursts with sustained lock-on maturation tone + reward
    const postMatPulse =
      activeCount > 0
        ? Math.min(1, (this.tickNewlyLockedLines + this.tickMaturedLines) / Math.max(1, Math.min(activeCount, OCTAVE)))
        : 0;
    const totalLockPulse = clamp01(Math.max(lockPulse, postMatPulse));
    this.lastMaturationSignal = clamp01(Math.max(totalLockPulse, lockMaturation));
    const rawDopa = clamp01(
      Math.max(totalLockPulse, lockMaturation * 0.75) +
        (motorResonanceCredit > 0 ? 1 / OCTAVE : 0) +
        externalDopamine,
    );
    this.chemicals.dopamine = clamp01(this.chemicals.dopamine * 0.5 + rawDopa * 0.5);

    // Adrenaline: exact fractional surprise surge + Chron beatRate + polarity flip (zero magic *4!)
    const fracSurge = 1 - prevAvg > 1e-6 ? surge / (1 - prevAvg) : 0;
    const rawAdren = clamp01(Math.max(fracSurge, this.chron.beatRate, polarityFlip ? 1 : 0, externalCortisol));
    this.chemicals.adrenaline = clamp01(this.chemicals.adrenaline * 0.5 + rawAdren * 0.5);

    // Cortisol: dimensionless severity-weighted 8-bit stall register ((stalledBits / 8) * curAvg) + external stress
    const isStalled = curAvg > 1 / OCTAVE && progress === 0;
    this.cortisolStallBits = (((this.cortisolStallBits << 1) | (isStalled ? 1 : 0)) & 0xff) >>> 0;
    const stallRatio = popcount32(this.cortisolStallBits) / OCTAVE;
    this.chemicals.cortisol = clamp01(Math.max(stallRatio * curAvg, externalCortisol));

    // Calm: pure Chron settling lock * resonance (zero arbitrary weights!)
    this.chemicals.calm = clamp01(this.chron.lockRatio * (1 - curAvg));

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
    } else if (totalDiff === 0 || prevPol * instPol >= 0) {
      const curAge = this.termChronAge[tId];
      if (curAge < 65535) this.termChronAge[tId] = curAge + 1;
    }

    const smoothedPol = Math.round((prevPol * (OCTAVE - 1) + instPol) / OCTAVE);
    this.termChronPol[tId] = Math.max(-OCTAVE_SQ, Math.min(OCTAVE_SQ, smoothedPol));
    // Collapse observer & observed: arriving state becomes the next observer!
    this.termPrevMask[tId] = arrMask >>> 0;
  }

  /**
   * Principle III — Threshold-Free Chron argmax:
   * Compares three natural [0, 1] ratios (overlap, beating, contrast) with zero manual cutoff thresholds!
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

    // Opponent beat catches contour flips, polarity reversals, and alternating mutual inhibition (Red <-> Green)!
    const opponentReturn = this.prevWorldDiff > 0 && wDiff > 0 && (wEx & this.prevWorldDf) !== 0;
    const polReversed = this.prevGlobalPol * instPol < 0;
    const beatHit = this.tick > 1 && (polarityFlip || opponentReturn || polReversed);

    this.chronBeatBits = (((this.chronBeatBits << 1) | (beatHit ? 1 : 0)) & 0xff) >>> 0;
    const beatRate = popcount32(this.chronBeatBits) / OCTAVE;

    if (beatHit) {
      this.chronSettlingTicks = 0;
    } else if (wDiff === 0 || this.lastCascadeSurprise === 0) {
      this.chronSettlingTicks = Math.min(65535, this.chronSettlingTicks + 1);
    } else {
      this.chronSettlingTicks = Math.max(0, this.chronSettlingTicks - 1);
    }

    const lockRatio = Math.min(1, this.chronSettlingTicks / OCTAVE);
    const smoothedPol = (this.chron.polarity * (OCTAVE - 1) + instPol) / OCTAVE;

    // Threshold-free argmax across the 3 orthogonal Chron regimes (SEARCH only during first incomplete octave)
    let regime: ChronRegime = 'SEARCH';
    if (this.tick >= OCTAVE) {
      const overlapScore = lockRatio * (1 - this.lastCascadeSurprise);
      const beatingScore = beatRate;
      const contrastScore = (1 - beatRate) * Math.abs(smoothedPol);
      if (beatingScore >= overlapScore && beatingScore >= contrastScore && beatingScore > 0) {
        regime = 'OPPONENT_BEAT';
      } else if (overlapScore >= contrastScore && overlapScore > 0) {
        regime = 'FAINT_OVERLAP';
      } else {
        regime = 'CONTRAST';
      }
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
    let fallback = -1;
    let hops = 0;
    while (cur !== -1 && hops < 32) {
      if ((this.brFlags[cur] & FLAG_ALIVE) !== 0) {
        if (fallback === -1) fallback = cur;
        if (this.brFlags[cur] & FLAG_WINNER) return cur;
      }
      cur = this.brNextIn[cur];
      hops++;
    }
    return fallback;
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

    const wasLocked = (this.brFlags[bId] & FLAG_LOCKED) !== 0;
    const isLocked = ratioFixed <= OCTAVE; // Zero or near-zero (rho_s <= 1/8) vector-line lock-on!
    if (isLocked) {
      this.brFlags[bId] |= FLAG_LOCKED;
      this.tickLockedLines++;
      if (!wasLocked) {
        this.tickNewlyLockedLines++;
      }
    } else {
      this.brFlags[bId] &= ~FLAG_LOCKED;
    }

    if (blendedRatio === 0) {
      this.brTrust[bId] = Math.min(TRUST_MAX, this.brTrust[bId] + OCTAVE);
      this.brFlags[bId] |= FLAG_FROZEN;
    } else if (isLocked) {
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
      if ((this.brFlags[cur] & FLAG_ALIVE) !== 0) {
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
      }
      cur = this.brNextIn[cur];
      hops++;
    }

    if (bestId === -1) return;
    const tOff = tId * WORD_STRIDE;

    // 2-input relational hub composition across the Broad (-z) <-> Specific (+z) axis:
    // - On -z (broader foundation hubs): emit shared intersection (A1 & A2), shedding accidental specifics!
    // - On +z / 0 (specific focus hubs): emit distinguishing INHIBIT residual (A1 & ~A2), sharpening contrast!
    if (
      this.termRole[tId] === ROLE_CRYSTALLIZED &&
      secondId !== -1 &&
      this.brSurpriseRatio[bestId] > OCTAVE &&
      this.brOutMask[bestId] !== this.brOutMask[secondId]
    ) {
      const m1 = this.brOutMask[bestId];
      const m2 = this.brOutMask[secondId];
      const compMask =
        this.termZ[tId] < 0
          ? (m1 & m2) >>> 0 // -z broadening: shared invariant intersection
          : inhibit32(m1, m2); // +z specificity: distinguishing contrast residual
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

    let bestId = -1;
    let bestRatio = 255;
    let bestErr = 255;
    let bestLen = 255; // MDL / Occam preference: on equal error, strictly prefer shorter chiral chain!
    let bestVit = -1;

    let cur = bId;
    let hops = 0;
    while (cur !== -1 && hops < 32) {
      if ((this.brFlags[cur] & FLAG_ALIVE) !== 0) {
        const rFixed = this.brSurpriseRatio[cur];
        const err = this.brSurpriseBits[cur];
        const gLen = this.brGenomeLen[cur];
        const vit = this.brVitality[cur];
        if (
          bestId === -1 ||
          rFixed < bestRatio ||
          (rFixed === bestRatio && (gLen < bestLen || (gLen === bestLen && vit > bestVit)))
        ) {
          bestRatio = rFixed;
          bestErr = err;
          bestLen = gLen;
          bestVit = vit;
          bestId = cur;
        }
      }
      cur = this.brNextIn[cur];
      hops++;
    }
    if (bestId === -1) return;

    const targetMask = this.termPredMask[tId];
    const bestExcess = inhibit32(this.brOutMask[bestId], targetMask);
    const bestDeficit = inhibit32(targetMask, this.brOutMask[bestId]);

    this.termSurpriseMask[tId] = this.termDir[tId] >= 0 ? bestExcess : bestDeficit;
    this.termSurpriseBits[tId] = bestErr;

    // Multi-Hop Discrete Inverse Chiral Target Propagation:
    // Pull unresolved downstream target P_T backward through γ^{-1}(P_T) to guide interior parent hub S!
    if (bestRatio > OCTAVE && ((this.tick + tId) & (OCTAVE - 1)) === 0) {
      const parentId = this.brSrc[bestId];
      if (parentId >= 0 && parentId < this.termCount && this.termRole[parentId] === ROLE_CRYSTALLIZED) {
        pullbackTargetThroughGenome(
          this.termPredSyms,
          tId * WORD_STRIDE,
          this.termPredLen[tId],
          this.brGenomeLo[bestId],
          this.brGenomeHi[bestId],
          this.brGenomeLen[bestId],
          maxLenForDepth(this.termZ[parentId]),
          _evalBuf,
          0,
          _evalMeta,
        );
        if (_evalMeta.mask !== 0 && _evalMeta.len > 0) {
          this.copySyms(_evalBuf, 0, this.termPredSyms, parentId * WORD_STRIDE, _evalMeta.len);
          this.termPredLen[parentId] = _evalMeta.len;
          this.termPredMask[parentId] = _evalMeta.mask;
        }
      }
    }

    const spatialErr = this.getSpatialError(this.termX[tId], this.termY[tId]);
    const chunkMat = this.getChunkMaturationAt(this.termX[tId], this.termY[tId]);
    const spatialLockedBonus = spatialErr <= 1 / OCTAVE || chunkMat >= OCTAVE >> 1 ? 1 : 0;
    const dopaMatBonus = this.chemicals.dopamine >= 0.5 ? 1 : 0;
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

    const isLoneDeadEnd =
      this.termRole[tId] === ROLE_CRYSTALLIZED &&
      this.termFanIn[tId] <= 1 &&
      this.termFirstOut[tId] === -1;

    cur = this.termFirstIn[tId];
    hops = 0;
    while (cur !== -1 && hops < 32) {
      // Grab next pointer BEFORE potential structural pruneBranch(cur) unlinks cur!
      const nextCur = this.brNextIn[cur];
      if ((this.brFlags[cur] & FLAG_ALIVE) === 0) {
        cur = nextCur;
        hops++;
        continue;
      }

      const isPerm = (this.brFlags[cur] & FLAG_PERMANENT) !== 0;
      const localOct = Math.min(255, localOctaveForDepth(this.brZ[cur]));
      const maxVit = Math.min(255, localOct * 2);
      const harmonicCut = Math.max(OCTAVE, Math.round(OCTAVE_SQ / maxLenForDepth(this.brZ[cur])));
      const curRatio = this.brSurpriseRatio[cur];
      const curErr = this.brSurpriseBits[cur];
      const isHarmonicCoWinner = curRatio <= harmonicCut || (this.brFlags[cur] & FLAG_LOCKED) !== 0;

      if (cur === bestId || isHarmonicCoWinner) {
        if (cur === bestId) this.brFlags[cur] |= FLAG_WINNER;
        else this.brFlags[cur] &= ~FLAG_WINNER;
        this.brEligibility[cur] = OCTAVE;

        // Principle IV: Any accurate / locked circuit at a hub (not just 1 winner!) matures into permanent operators!
        if (curRatio <= harmonicCut) {
          const gain = (curErr === 0 ? 2 : 1) + spatialLockedBonus + dopaMatBonus;
          const nextVit = Math.min(maxVit, this.brVitality[cur] + gain * 2);
          this.brVitality[cur] = nextVit;
          const nextCons = Math.min(localOct, this.brConsolidation[cur] + gain);
          this.brConsolidation[cur] = nextCons;
          if (!isPerm && nextCons >= localOct) {
            this.brFlags[cur] |= FLAG_PERMANENT;
            this.brConsolidation[cur] = localOct;
            this.permanentBranches++;
            this.tickMaturedLines++;
          }
        } else if (curRatio <= 3 * OCTAVE && !isLoneDeadEnd) {
          // Decent intermediate circuit: keep vitality healthy so it doesn't churn, but wait for harmonic lock (<= 1/8) before locking FLAG_PERMANENT!
          this.brVitality[cur] = Math.min(maxVit, this.brVitality[cur] + 1);
        } else if (!isPerm) {
          // Calm quarter-octave metabolic decay (1 vitality per 4 ticks -> 32 ticks = 3.2s steady at z=0!)
          if (((this.tick + cur) & 3) === 0 && this.brVitality[cur] > 0) {
            this.brVitality[cur]--;
          }
          if (this.brConsolidation[cur] > 0 && this.brConsolidation[cur] < localOct >> 1 && ((this.tick + cur) & 3) === 0) {
            this.brConsolidation[cur]--;
          }
          if (isLoneDeadEnd && this.brVitality[cur] === 0) {
            this.pruneBranch(cur);
            cur = nextCur;
            hops++;
            continue;
          }
        }
        this.brTrust[cur] = Math.min(TRUST_MAX, Math.round((this.brVitality[cur] / Math.max(1, maxVit)) * TRUST_MAX));
      } else {
        this.brFlags[cur] &= ~FLAG_WINNER;
        if (isPerm) {
          // Permanent long-term memory branches NEVER mutate or structurally prune!
          this.brVitality[cur] = Math.max(localOct, this.brVitality[cur]);
          this.brTrust[cur] = Math.max(TRUST_PERM_FLOOR, this.brTrust[cur]);
        } else {
          const deltaRatio = curRatio - bestRatio;
          // High-inertia quarter-octave decay: operators stay steady for 4 * localOct ticks (32 ticks at z=0) before rescue!
          if ((deltaRatio > 0 || curRatio > OCTAVE) && ((this.tick + cur) & 3) === 0) {
            if (this.brVitality[cur] > 0) this.brVitality[cur]--;
            if (this.brConsolidation[cur] > 0 && this.brConsolidation[cur] < localOct >> 1) {
              this.brConsolidation[cur]--;
            }
          }
          this.brTrust[cur] = Math.min(TRUST_MAX, Math.round((this.brVitality[cur] / Math.max(1, maxVit)) * TRUST_MAX));

          const isFrozen = (this.brFlags[cur] & FLAG_FROZEN) !== 0;
          if (!isFrozen && this.brVitality[cur] === 0) {
            if (this.brRewrites[cur] < 1) {
              // 1 targeted chiral coordinate-descent rescue (another 4 * localOct = 32 ticks steady before pruning -> 64 = 8^2 total!)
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
              this.brVitality[cur] = localOct;
              this.brTrust[cur] = TRUST_INIT;
              this.brConsolidation[cur] = 0;
              this.brEligibility[cur] = 0;
              this.brRewrites[cur]++;
              this.prunedCount++;
            } else {
              // Principle IV: Metabolic starvation after full squared-octave trial -> TRUE STRUCTURAL PRUNE!
              this.pruneBranch(cur);
              cur = nextCur;
              hops++;
              continue;
            }
          }
        }
      }
      cur = nextCur;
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
      if ((this.brFlags[cur] & FLAG_ALIVE) !== 0) {
        incomingBranchIds.push(cur);
      }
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
    if ((this.brFlags[id] & FLAG_ALIVE) === 0) return;
    const localOct = Math.min(255, localOctaveForDepth(this.brZ[id]));
    const wasPerm = (this.brFlags[id] & FLAG_PERMANENT) !== 0;
    if (locked && !wasPerm) {
      this.brFlags[id] |= FLAG_PERMANENT;
      this.brConsolidation[id] = Math.max(localOct, this.brConsolidation[id]);
      this.brVitality[id] = Math.max(localOct, this.brVitality[id]);
      this.brTrust[id] = Math.max(TRUST_PERM_FLOOR, this.brTrust[id]);
      this.permanentBranches++;
    } else if (!locked && wasPerm) {
      this.brFlags[id] &= ~FLAG_PERMANENT;
      this.brConsolidation[id] = localOct >> 1;
      this.permanentBranches = Math.max(0, this.permanentBranches - 1);
    }
  }

  getWinningMotorBranch(): InspectedBranch | null {
    for (let i = 0; i < this.motorPortIds.length; i++) {
      let cur = this.termFirstIn[this.motorPortIds[i]];
      while (cur !== -1) {
        if ((this.brFlags[cur] & FLAG_ALIVE) !== 0 && (this.brFlags[cur] & FLAG_WINNER) !== 0) {
          return this.inspectBranch(cur);
        }
        cur = this.brNextIn[cur];
      }
    }
    for (let b = 0; b < this.branchCount; b++) {
      if ((this.brFlags[b] & FLAG_ALIVE) !== 0) return this.inspectBranch(b);
    }
    return null;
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
      const placeScale = Math.pow(2, avgPlace / OCTAVE);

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
    const wordArenaUsed = (this.termCount * 2 + this.aliveBranchCount) * WORD_STRIDE;
    const brainBytesAllocated = this.maxNodes * (42 + 36) + wordArenaAllocated;
    const brainBytesUsed = this.termCount * 42 + this.aliveBranchCount * 36 + wordArenaUsed;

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
      aliveBranches: this.aliveBranchCount,
      recycledSlots: this.freeBranchCount,
      maxCapacity: this.maxNodes,
      activeBranches: this.activeBranchCount,
      wavefrontSize: this.waveCurCount,
      convergentHubs: this.convergentHubs,
      frozenBranches: this.frozenBranches,
      permanentBranches: this.permanentBranches,
      lockedLines: this.tickLockedLines,
      lockedChunks: this.lastLockedChunks,
      maturationSignal: this.lastMaturationSignal,
      crossRingBridges: this.crossRingBridges,
      clauseRingSpan: this.clauseRingSpan,
      prunedCount: this.prunedCount,
      structuralPrunedCount: this.structuralPrunedCount,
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
