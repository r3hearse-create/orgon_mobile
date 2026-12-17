// 500k-1M Scale Structure-of-Arrays (SoA) Outward-Branching Wave Network
// - Full A..Z Positional Base-8 word-groups propagating hop-by-hop via double-buffered wavefront queues
// - Aligned Circle-Ring (default) or Straight-Bar ports
// - Continuous Depth Gradient z in [0..15] (Signal Speed ↓, Max Word Length ↑)
// - Organic Terminal Crystallization on Stopping Condition (Size or Symmetry)
// - Pure Option B Universal Gate: Dual-Channel INHIBIT(Arriving, Prediction)
// - Spatial-Snap Fan-In Convergence into Shared Terminals + Outgoing Fan-Out Adjacency

import {
  MAX_PACKED_SYMS,
  evaluatePackedWordGroup,
  inhibit32,
  packGenome,
  packWordGroup,
  popcount32,
  surpriseMaskToPackedWord,
  unpackWordGroup,
  type Operator,
} from './grammar.ts';

export type PortLayout = 'circle' | 'straight';

export const ROLE_CRYSTALLIZED = 0;
export const ROLE_INPUT_PORT = 1;
export const ROLE_MOTOR_PORT = 2;

export const FLAG_ALIVE = 1;
export const FLAG_ACTIVE = 2;
export const FLAG_WINNER = 4;
export const FLAG_FROZEN = 8;
export const FLAG_PERMANENT = 16; // Long-term consolidated memory: chiral operators are locked against mutation/pruning!

export const CONSOLIDATION_THRESHOLD = 100;
export const MOTOR_FIRE_THRESHOLD = 100;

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

export interface InternalWorldSnapshot {
  tick: number;
  layers: LayerContentState[];
  motorPorts: MotorPortState[];
  firedMask: number;
  totalMotorFires: number;
  masterWordGroup: string;
  coherence: number;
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
  motorWord: string;
  motorFiredMask: number;
  totalMotorFires: number;
  deepestWord: string;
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
  trust: number;
  consolidation: number; // 0..255 (>= 100 -> FLAG_PERMANENT long-term memory!)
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

export function maxLenForDepth(z: number): number {
  return Math.min(MAX_PACKED_SYMS, 4 + Math.floor((z & 15) * 0.55));
}

export function speedStrideForDepth(z: number): number {
  return 1 + ((z & 15) >> 1);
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
const _evalOut = { lo: 0, hi: 0, len: 1, mask: 0, slope: 0, halted: false };

export class WaveSoANetwork {
  readonly maxNodes: number;
  readonly portLayout: PortLayout;

  // --- Structure-of-Arrays: Terminals ---
  readonly termX: Float32Array;
  readonly termY: Float32Array;
  readonly termAngle: Float32Array;
  readonly termZ: Uint8Array;
  readonly termDir: Int8Array;
  readonly termRole: Uint8Array;
  readonly termPredLo: Uint32Array;
  readonly termPredHi: Uint32Array;
  readonly termPredLen: Uint8Array;
  readonly termPredMask: Uint32Array;
  readonly termArrLo: Uint32Array;
  readonly termArrHi: Uint32Array;
  readonly termArrLen: Uint8Array;
  readonly termSurpriseMask: Uint32Array;
  readonly termSurpriseBits: Uint8Array;
  readonly termFanIn: Uint16Array;
  readonly termFirstIn: Int32Array; // O(1) convergent fan-in linked list
  readonly termFirstOut: Int32Array; // O(1) outgoing wavefront fan-out linked list
  readonly termNextInCell: Int32Array; // spatial hash list for growth snap only
  readonly termLastHopTick: Uint32Array; // exact tick when last live signal arrived
  readonly termFireCharge: Uint16Array; // accumulated signal fire energy (triggers motor execution >= 100)
  readonly termFiredTick: Uint32Array; // exact tick when this terminal last fired its motor pulse

  // --- Structure-of-Arrays: Branches ---
  readonly brSrc: Uint32Array;
  readonly brDst: Uint32Array;
  readonly brNextIn: Int32Array;
  readonly brNextOut: Int32Array;
  readonly brGenomeLo: Uint32Array;
  readonly brGenomeHi: Uint32Array;
  readonly brGenomeLen: Uint8Array;
  readonly brOutLo: Uint32Array;
  readonly brOutHi: Uint32Array;
  readonly brOutLen: Uint8Array;
  readonly brOutMask: Uint32Array;
  readonly brSurpriseBits: Uint8Array;
  readonly brTrust: Uint8Array;
  readonly brConsolidation: Uint8Array; // 0..255 long-term myelination counter
  readonly brFlags: Uint8Array;
  readonly brZ: Uint8Array;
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

  private rng: () => number;
  private lastMotorWord = 'A';
  private lastDeepestWord = 'A';
  private lastAvgSurprise = 0.5;
  private depthTermCounts = new Uint32Array(16);
  private depthSurpriseSum = new Float32Array(16);
  private depthSurpriseN = new Uint32Array(16);
  private depthBestTerm = new Int32Array(16);
  private depthBestErr = new Uint8Array(16);
  private depthActiveCount = new Uint32Array(16);

  constructor(config: SoANetworkConfig = {}) {
    this.maxNodes = Math.max(4096, Math.min(1_048_576, config.maxNodes ?? 524_288));
    this.portLayout = config.portLayout ?? 'circle';
    this.snapRadius = config.snapRadius ?? 0.048;
    this.activeBudget = config.activeBudget ?? 6000;
    this.growthPerTick = config.growthPerTick ?? 7;
    this.pruneThreshold = config.pruneThreshold ?? 24;
    this.rng = createRng(config.seed ?? 2026);

    const N = this.maxNodes;
    const Q = Math.min(N, 65536);

    this.termX = new Float32Array(N);
    this.termY = new Float32Array(N);
    this.termAngle = new Float32Array(N);
    this.termZ = new Uint8Array(N);
    this.termDir = new Int8Array(N);
    this.termRole = new Uint8Array(N);
    this.termPredLo = new Uint32Array(N);
    this.termPredHi = new Uint32Array(N);
    this.termPredLen = new Uint8Array(N);
    this.termPredMask = new Uint32Array(N);
    this.termArrLo = new Uint32Array(N);
    this.termArrHi = new Uint32Array(N);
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
    this.brOutLo = new Uint32Array(N);
    this.brOutHi = new Uint32Array(N);
    this.brOutLen = new Uint8Array(N);
    this.brOutMask = new Uint32Array(N);
    this.brSurpriseBits = new Uint8Array(N);
    this.brTrust = new Uint8Array(N);
    this.brConsolidation = new Uint8Array(N);
    this.brFlags = new Uint8Array(N);
    this.brZ = new Uint8Array(N);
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
            this.termFanIn[tid] < 8 &&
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
    predLo: number,
    predHi: number,
    predLen: number,
    predMask: number,
  ): number {
    if (this.termCount >= this.maxNodes) return -1;
    const id = this.termCount++;
    const zClamped = Math.max(0, Math.min(15, z));

    this.termX[id] = x;
    this.termY[id] = y;
    this.termAngle[id] = angle;
    this.termZ[id] = zClamped;
    this.termDir[id] = dir;
    this.termRole[id] = role;
    this.termPredLo[id] = predLo >>> 0;
    this.termPredHi[id] = predHi >>> 0;
    this.termPredLen[id] = Math.max(1, Math.min(MAX_PACKED_SYMS, predLen));
    this.termPredMask[id] = predMask >>> 0;
    this.termArrLo[id] = predLo >>> 0;
    this.termArrHi[id] = predHi >>> 0;
    this.termArrLen[id] = Math.max(1, Math.min(MAX_PACKED_SYMS, predLen));
    this.termSurpriseMask[id] = 0;
    this.termSurpriseBits[id] = 0;
    this.termFanIn[id] = 0;
    this.termFirstIn[id] = -1;
    this.termFirstOut[id] = -1;
    this.termLastHopTick[id] = this.tick;

    this.depthTermCounts[zClamped]++;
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
    outLo: number,
    outHi: number,
    outLen: number,
    outMask: number,
  ): number {
    if (this.branchCount >= this.maxNodes) return -1;
    const id = this.branchCount++;
    this.brSrc[id] = srcId;
    this.brDst[id] = dstId;
    this.brZ[id] = Math.max(0, Math.min(15, z));
    this.brGenomeLo[id] = genLo >>> 0;
    this.brGenomeHi[id] = genHi >>> 0;
    this.brGenomeLen[id] = Math.max(1, Math.min(16, genLen));
    this.brOutLo[id] = outLo >>> 0;
    this.brOutHi[id] = outHi >>> 0;
    this.brOutLen[id] = Math.max(1, Math.min(MAX_PACKED_SYMS, outLen));
    this.brOutMask[id] = outMask >>> 0;
    this.brSurpriseBits[id] = 8;
    this.brTrust[id] = 100;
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
    const p = packWordGroup(presetWord);
    evaluatePackedWordGroup(p.lo, p.hi, p.len, 0, 0, 0, maxLenForDepth(z), _evalOut);
    const tId = this.addTerminal(
      x,
      y,
      0,
      z,
      1,
      ROLE_CRYSTALLIZED,
      _evalOut.lo,
      _evalOut.hi,
      _evalOut.len,
      _evalOut.mask,
    );
    const g = packGenome(ops);
    const bId = this.addBranch(
      srcId,
      tId,
      z,
      g.lo,
      g.hi,
      g.len,
      _evalOut.lo,
      _evalOut.hi,
      _evalOut.len,
      _evalOut.mask,
    );
    return { terminalId: tId, branchId: bId };
  }

  private initAlignedPorts(portCount: number): void {
    const seedPacked = packWordGroup('A');
    evaluatePackedWordGroup(seedPacked.lo, seedPacked.hi, seedPacked.len, 0, 0, 0, 4, _evalOut);

    if (this.portLayout === 'circle') {
      const rInner = 0.125;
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
          _evalOut.lo,
          _evalOut.hi,
          _evalOut.len,
          _evalOut.mask,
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
          _evalOut.lo,
          _evalOut.hi,
          _evalOut.len,
          _evalOut.mask,
        );
        if (isMotor) this.motorPortIds.push(id);
        else this.inputPortIds.push(id);
      }
    }
  }

  private randomChiralGenome(len: number): { lo: number; hi: number; len: number } {
    const count = Math.max(1, Math.min(12, len));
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

  private mutatePackedGenome(lo: number, hi: number, len: number): { lo: number; hi: number; len: number } {
    const n = Math.max(1, Math.min(12, len));
    let nLo = lo >>> 0;
    let nHi = hi >>> 0;
    let nLen = n;

    const roll = this.rng();
    if (roll < 0.5) {
      const idx = (this.rng() * n) | 0;
      const op = (this.rng() * 4) | 0;
      const dir = 1 + ((this.rng() * 3) | 0);
      const nib = (op << 2) | dir;
      if (idx < 8) {
        const shift = idx * 4;
        nLo = ((nLo & ~(0xf << shift)) | (nib << shift)) >>> 0;
      } else {
        const shift = (idx - 8) * 4;
        nHi = ((nHi & ~(0xf << shift)) | (nib << shift)) >>> 0;
      }
    } else if (roll < 0.8 && nLen < 12) {
      const op = (this.rng() * 4) | 0;
      const dir = 1 + ((this.rng() * 3) | 0);
      const nib = (op << 2) | dir;
      if (nLen < 8) nLo = (nLo | (nib << (nLen * 4))) >>> 0;
      else nHi = (nHi | (nib << ((nLen - 8) * 4))) >>> 0;
      nLen++;
    } else if (nLen > 1) {
      nLen--;
    }

    return { lo: nLo, hi: nHi, len: nLen };
  }

  private sproutOutwardBranch(
    parentId: number,
    worldPackedLo: number,
    worldPackedHi: number,
    worldPackedLen: number,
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
        : Math.max(0, Math.min(15, pZ + (pDir !== 0 ? pDir : this.rng() < 0.72 ? 1 : -1)));

    const spread = (this.rng() - 0.5) * 0.92;
    let angle = pAngle + spread;
    if (this.portLayout === 'circle') {
      const distCenter = Math.hypot(px - 0.5, py - 0.5);
      if (distCenter > 0.45) {
        angle = Math.atan2(py - 0.5, px - 0.5) + (this.rng() < 0.5 ? 1.25 : -1.25);
      }
    } else if (py < 0.08) {
      angle = (this.rng() - 0.5) * Math.PI * 0.6;
    }

    const stepDist = 0.022 + this.rng() * 0.036 * (1 - nextZ * 0.03);
    const nx = Math.max(0.03, Math.min(0.97, px + Math.cos(angle) * stepDist));
    const ny = Math.max(0.03, Math.min(0.97, py + Math.sin(angle) * stepDist));

    const seedLo =
      pRole === ROLE_INPUT_PORT
        ? worldPackedLo
        : this.termSurpriseMask[parentId] !== 0
          ? surpriseMaskToPackedWord(this.termSurpriseMask[parentId]).lo
          : this.termArrLo[parentId];
    const seedHi = pRole === ROLE_INPUT_PORT ? worldPackedHi : this.termArrHi[parentId];
    const seedLen = pRole === ROLE_INPUT_PORT ? worldPackedLen : this.termArrLen[parentId];

    const gen = this.randomChiralGenome(2 + ((this.rng() * 4) | 0));
    const maxLen = maxLenForDepth(nextZ);
    evaluatePackedWordGroup(seedLo, seedHi, seedLen, gen.lo, gen.hi, gen.len, maxLen, _evalOut);

    let dstId = -1;
    if (nextZ === 0 && pDir < 0 && this.motorPortIds.length > 0 && this.rng() < 0.42) {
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
        const conductDir = _evalOut.slope >= 0 ? 1 : -1;
        dstId = this.addTerminal(
          nx,
          ny,
          angle,
          nextZ,
          conductDir,
          ROLE_CRYSTALLIZED,
          _evalOut.lo,
          _evalOut.hi,
          _evalOut.len,
          _evalOut.mask,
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
      _evalOut.lo,
      _evalOut.hi,
      _evalOut.len,
      _evalOut.mask,
    );
  }

  growBurst(count: number, worldString: string): number {
    const wp = packWordGroup(worldString);
    let added = 0;
    const limit = Math.min(count, this.maxNodes - this.branchCount);
    for (let i = 0; i < limit; i++) {
      let parentId: number;
      if (this.termCount < 48 || this.rng() < 0.22) {
        parentId = this.inputPortIds[(this.rng() * this.inputPortIds.length) | 0];
      } else {
        const windowStart = Math.max(0, this.termCount - 4096);
        parentId = windowStart + ((this.rng() * (this.termCount - windowStart)) | 0);
      }
      const bId = this.sproutOutwardBranch(parentId, wp.lo, wp.hi, wp.len);
      if (bId >= 0) added++;
      else break;
    }
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mId = this.motorPortIds[i];
      if (this.termFanIn[mId] < 4 && this.branchCount < this.maxNodes) {
        const srcId = this.inputPortIds[i % this.inputPortIds.length];
        const gen = this.randomChiralGenome(2 + ((this.rng() * 4) | 0));
        evaluatePackedWordGroup(wp.lo, wp.hi, wp.len, gen.lo, gen.hi, gen.len, maxLenForDepth(0), _evalOut);
        this.addBranch(srcId, mId, 0, gen.lo, gen.hi, gen.len, _evalOut.lo, _evalOut.hi, _evalOut.len, _evalOut.mask);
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
  step(worldString: string): NetworkStats {
    this.tick++;
    const stamp = this.tick;
    const wp = packWordGroup(worldString);
    evaluatePackedWordGroup(wp.lo, wp.hi, wp.len, 0, 0, 0, MAX_PACKED_SYMS, _evalOut);
    const worldMask = _evalOut.mask;

    // Decay pulses on last tick's active branches
    for (let i = 0; i < this.activeBranchCount; i++) {
      const bId = this.activeBranchIds[i];
      const p = this.brPulse[bId];
      this.brPulse[bId] = p > 48 ? p - 48 : 0;
    }

    // 1. Anchor aligned Input & Motor Ports to newly arrived World[t]
    const budget = Math.min(this.branchCount, this.activeBudget, this.waveCur.length);
    for (let i = 0; i < this.inputPortIds.length; i++) {
      const pid = this.inputPortIds[i];
      this.termPredLo[pid] = wp.lo;
      this.termPredHi[pid] = wp.hi;
      this.termPredLen[pid] = wp.len;
      this.termPredMask[pid] = worldMask;
      this.termArrLo[pid] = wp.lo;
      this.termArrHi[pid] = wp.hi;
      this.termArrLen[pid] = wp.len;
      this.termLastHopTick[pid] = stamp;
      // Inject live World[t] wavefront from every Input Port into waveCur!
      this.waveCurCount = this.enqueueOutgoing(pid, this.waveCur, this.waveCurCount, budget, stamp);
    }
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mid = this.motorPortIds[i];
      this.termPredLo[mid] = wp.lo;
      this.termPredHi[mid] = wp.hi;
      this.termPredLen[mid] = wp.len;
      this.termPredMask[mid] = worldMask;
    }

    // 2. Organic outward budding
    if (this.growthPerTick > 0 && this.branchCount < this.maxNodes) {
      this.growBurst(this.growthPerTick, worldString);
    }

    // 3. Score Motor Ports (t-1 receipts vs World[t]) & accumulate SIGNAL FIRE (separate from signal content!)
    let activeCount = 0;
    let surpriseSum = 0;
    let frozenCount = 0;
    this.depthSurpriseSum.fill(0);
    this.depthSurpriseN.fill(0);
    this.depthActiveCount.fill(0);
    this.depthBestErr.fill(255);
    this.motorFiredMask = 0;

    let bestFiredMotorId = -1;
    let bestFiredSurprise = 99;
    let bestAnyMotorId = this.motorPortIds[0] ?? 0;
    let bestAnySurprise = 99;

    const touchedMotorBranches = new Set<number>();
    for (let i = 0; i < this.motorPortIds.length; i++) {
      const mId = this.motorPortIds[i];
      let bId = this.termFirstIn[mId];
      let chargeGain = 0;
      while (bId !== -1 && activeCount < this.activeBranchIds.length) {
        touchedMotorBranches.add(bId);
        const sBits = this.scoreBranchReceiptInhibit(bId, worldMask);
        surpriseSum += sBits / 32;
        if (this.brFlags[bId] & FLAG_FROZEN) frozenCount++;
        this.brPulse[bId] = 255;
        this.activeBranchIds[activeCount++] = bId;
        // Signal FIRE accumulates from arriving energy; resonant (low-surprise) signals charge faster!
        chargeGain += Math.max(5, 22 - sBits * 2);
        bId = this.brNextIn[bId];
      }
      this.resolveConvergentTerminal(mId);

      // Forward-transform live signal CONTENT arriving at Motor Port for t+1 prediction
      bId = this.termFirstIn[mId];
      while (bId !== -1) {
        this.forwardBranchSignal(bId);
        bId = this.brNextIn[bId];
      }
      this.commitWinningPrediction(mId);
      this.termLastHopTick[mId] = stamp;

      // Leaky integrate-and-fire motor trigger
      const nextCharge = Math.min(250, Math.floor(this.termFireCharge[mId] * 0.84) + Math.min(85, chargeGain));
      if (nextCharge >= MOTOR_FIRE_THRESHOLD) {
        this.termFireCharge[mId] = nextCharge - MOTOR_FIRE_THRESHOLD;
        this.termFiredTick[mId] = stamp;
        this.motorFiredMask |= 1 << i;
        this.totalMotorFires++;
        if (this.termSurpriseBits[mId] < bestFiredSurprise) {
          bestFiredSurprise = this.termSurpriseBits[mId];
          bestFiredMotorId = mId;
        }
      } else {
        this.termFireCharge[mId] = nextCharge;
      }

      if (this.termSurpriseBits[mId] < bestAnySurprise) {
        bestAnySurprise = this.termSurpriseBits[mId];
        bestAnyMotorId = mId;
      }
      this.depthActiveCount[0]++;
      if (this.termSurpriseBits[mId] <= this.depthBestErr[0]) {
        this.depthBestErr[0] = this.termSurpriseBits[mId];
        this.depthBestTerm[0] = mId;
      }
    }

    // 4. TRUE HOP-BY-HOP WAVEFRONT PROPAGATION across waveCur -> waveNext!
    const touchedTerminals = new Set<number>();
    const deferredNext: number[] = [];

    for (let i = 0; i < this.waveCurCount && activeCount < budget; i++) {
      const bId = this.waveCur[i];
      if (touchedMotorBranches.has(bId)) continue;

      const z = this.brZ[bId];
      const stride = speedStrideForDepth(z);
      // Continuous Depth Speed Gradient: slower deep branches hold the signal until their stride tick!
      if (this.tick % stride !== 0) {
        if (deferredNext.length < budget) deferredNext.push(bId);
        continue;
      }

      const dstId = this.brDst[bId];
      // (a) Score previous receipt against dst's preset prediction
      const sBits = this.scoreBranchReceiptInhibit(bId, this.termPredMask[dstId]);
      surpriseSum += sBits / 32;
      if (this.brFlags[bId] & FLAG_FROZEN) frozenCount++;
      this.depthSurpriseSum[z] += sBits / 32;
      this.depthSurpriseN[z]++;

      // (b) Transform live signal currently sitting at src terminal through bId's 4-bit chiral operators!
      this.forwardBranchSignal(bId);
      this.brPulse[bId] = 255;
      this.activeBranchIds[activeCount++] = bId;
      touchedTerminals.add(dstId);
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

    for (const tId of touchedTerminals) {
      this.resolveConvergentTerminal(tId);
      this.commitWinningPrediction(tId);
      this.termLastHopTick[tId] = stamp;
      const tz = this.termZ[tId] & 15;
      this.depthActiveCount[tz]++;
      if (this.termSurpriseBits[tId] <= this.depthBestErr[tz]) {
        this.depthBestErr[tz] = this.termSurpriseBits[tId];
        this.depthBestTerm[tz] = tId;
      }
      // Propagate signal to next-hop outgoing branches!
      this.waveNextCount = this.enqueueOutgoing(tId, this.waveNext, this.waveNextCount, budget, nextStamp);
    }

    // Swap wavefront buffers for tick t+1
    const tmp = this.waveCur;
    this.waveCur = this.waveNext;
    this.waveNext = tmp;
    this.waveCurCount = this.waveNextCount;
    this.waveNextCount = 0;

    this.activeBranchCount = activeCount;
    this.frozenBranches = frozenCount;
    this.lastAvgSurprise = activeCount > 0 ? surpriseSum / activeCount : 0;

    // Motor output updates cleanly when a Motor Port fires (or on initial warm-up tick)
    const activeMotorId = bestFiredMotorId !== -1 ? bestFiredMotorId : this.totalMotorFires === 0 ? bestAnyMotorId : -1;
    if (activeMotorId !== -1) {
      this.lastMotorWord = unpackWordGroup(
        this.termArrLo[activeMotorId],
        this.termArrHi[activeMotorId],
        this.termArrLen[activeMotorId],
      );
    }

    if (this.termCount > 0) {
      const deepId = this.termCount - 1;
      this.lastDeepestWord = unpackWordGroup(
        this.termArrLo[deepId],
        this.termArrHi[deepId],
        this.termArrLen[deepId],
      );
    }

    return this.getStats();
  }

  private scoreBranchReceiptInhibit(bId: number, targetMask: number): number {
    const arrMask = this.brOutMask[bId];
    const inhExcess = inhibit32(arrMask, targetMask);
    const inhDeficit = inhibit32(targetMask, arrMask);
    const surpriseBits = popcount32((inhExcess | inhDeficit) >>> 0);

    this.brSurpriseBits[bId] = surpriseBits;
    this.brFlags[bId] |= FLAG_ACTIVE;

    if (surpriseBits === 0) {
      this.brTrust[bId] = Math.min(255, this.brTrust[bId] + 18);
      this.brFlags[bId] |= FLAG_FROZEN;
    } else if (surpriseBits <= 2) {
      this.brTrust[bId] = Math.min(255, this.brTrust[bId] + 8);
      this.brFlags[bId] &= ~FLAG_FROZEN;
    } else {
      this.brFlags[bId] &= ~FLAG_FROZEN;
    }

    return surpriseBits;
  }

  /**
   * Read the LIVE word-group currently sitting at brSrc[bId], transform it through bId's 4-bit chiral operators,
   * and store the transformed word-group into brOutLo/Hi/Len/Mask[bId].
   */
  private forwardBranchSignal(bId: number): void {
    const srcId = this.brSrc[bId];
    const z = this.brZ[bId];
    const maxLen = maxLenForDepth(z);

    // Read actual live propagating word-group from source terminal!
    const seedLo = this.termArrLo[srcId];
    const seedHi = this.termArrHi[srcId];
    const seedLen = this.termArrLen[srcId];

    evaluatePackedWordGroup(
      seedLo,
      seedHi,
      seedLen,
      this.brGenomeLo[bId],
      this.brGenomeHi[bId],
      this.brGenomeLen[bId],
      maxLen,
      _evalOut,
    );

    this.brOutLo[bId] = _evalOut.lo;
    this.brOutHi[bId] = _evalOut.hi;
    this.brOutLen[bId] = _evalOut.len;
    this.brOutMask[bId] = _evalOut.mask;
  }

  private commitWinningPrediction(tId: number): void {
    let cur = this.termFirstIn[tId];
    let bestId = cur;
    let bestTrust = -1;
    let hops = 0;
    while (cur !== -1 && hops < 32) {
      if (this.brFlags[cur] & FLAG_WINNER) {
        bestId = cur;
        break;
      }
      if (this.brTrust[cur] > bestTrust) {
        bestTrust = this.brTrust[cur];
        bestId = cur;
      }
      cur = this.brNextIn[cur];
      hops++;
    }
    if (bestId !== -1) {
      this.termArrLo[tId] = this.brOutLo[bestId];
      this.termArrHi[tId] = this.brOutHi[bestId];
      this.termArrLen[tId] = this.brOutLen[bestId];
    }
  }

  private resolveConvergentTerminal(tId: number): void {
    const bId = this.termFirstIn[tId];
    if (bId === -1) return;

    let bestId = bId;
    let bestErr = this.brSurpriseBits[bId];
    let bestTrust = this.brTrust[bId];

    let cur = bId;
    let hops = 0;
    while (cur !== -1 && hops < 32) {
      const err = this.brSurpriseBits[cur];
      const tr = this.brTrust[cur];
      if (err < bestErr || (err === bestErr && tr > bestTrust)) {
        bestErr = err;
        bestTrust = tr;
        bestId = cur;
      }
      cur = this.brNextIn[cur];
      hops++;
    }

    this.termSurpriseMask[tId] =
      this.termDir[tId] >= 0
        ? inhibit32(this.brOutMask[bestId], this.termPredMask[tId])
        : inhibit32(this.termPredMask[tId], this.brOutMask[bestId]);
    this.termSurpriseBits[tId] = bestErr;

    // Closed-loop deep credit: Motor Port prediction lock rewards upstream feeder hub!
    if (this.termRole[tId] === ROLE_MOTOR_PORT) {
      const srcId = this.brSrc[bestId];
      if (this.termRole[srcId] === ROLE_CRYSTALLIZED) {
        let up = this.termFirstIn[srcId];
        let uHops = 0;
        while (up !== -1 && uHops < 16) {
          if (this.brFlags[up] & FLAG_WINNER) {
            if (bestErr <= 3) this.brTrust[up] = Math.min(255, this.brTrust[up] + 12);
            else if (bestErr >= 8) this.brTrust[up] = Math.max(0, this.brTrust[up] - 8);
            break;
          }
          up = this.brNextIn[up];
          uHops++;
        }
      }
    } else if (this.termRole[tId] === ROLE_CRYSTALLIZED && bestErr >= 6 && (this.tick & 7) === 0) {
      // Adaptive re-crystallization so live terminal predictions evolve dynamically as signals change
      this.termPredLo[tId] = this.brOutLo[bestId];
      this.termPredHi[tId] = this.brOutHi[bestId];
      this.termPredLen[tId] = this.brOutLen[bestId];
      this.termPredMask[tId] = this.brOutMask[bestId];
    }

    cur = bId;
    hops = 0;
    while (cur !== -1 && hops < 32) {
      const isPerm = (this.brFlags[cur] & FLAG_PERMANENT) !== 0;

      if (cur === bestId) {
        this.brFlags[cur] |= FLAG_WINNER;
        if (bestErr <= 4) {
          this.brTrust[cur] = Math.min(255, this.brTrust[cur] + 10);
          // Myelinate / consolidate consistently accurate branches into permanent long-term memory!
          const gain = bestErr === 0 ? 18 : 10;
          const nextCons = Math.min(255, this.brConsolidation[cur] + gain);
          this.brConsolidation[cur] = nextCons;
          if (!isPerm && nextCons >= CONSOLIDATION_THRESHOLD) {
            this.brFlags[cur] |= FLAG_PERMANENT;
            this.permanentBranches++;
          }
        } else if (!isPerm) {
          this.brTrust[cur] = Math.max(20, this.brTrust[cur] - 3);
          if (this.brConsolidation[cur] > 0) this.brConsolidation[cur]--;
        }
      } else {
        this.brFlags[cur] &= ~FLAG_WINNER;
        if (isPerm) {
          // Permanent long-term memory branches NEVER mutate or get pruned on transient novel stimuli!
          this.brTrust[cur] = Math.max(120, this.brTrust[cur]);
        } else {
          const delta = this.brSurpriseBits[cur] - bestErr;
          if (delta > 0) {
            this.brTrust[cur] = Math.max(0, this.brTrust[cur] - Math.min(24, 6 + delta * 2));
            if (this.brConsolidation[cur] > 0) this.brConsolidation[cur]--;
          }
          if (this.brTrust[cur] <= this.pruneThreshold) {
            const nextG =
              this.rng() < 0.78
                ? this.mutatePackedGenome(
                    this.brGenomeLo[bestId],
                    this.brGenomeHi[bestId],
                    this.brGenomeLen[bestId],
                  )
                : this.randomChiralGenome(2 + ((this.rng() * 5) | 0));
            this.brGenomeLo[cur] = nextG.lo;
            this.brGenomeHi[cur] = nextG.hi;
            this.brGenomeLen[cur] = nextG.len;
            this.brTrust[cur] = 86;
            this.brConsolidation[cur] = 0;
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
      dv.setFloat32(off, this.termX[i], true);
      dv.setFloat32(off + 4, this.termY[i], true);
      dv.setUint32(off + 8, this.termPredLo[i], true);
      dv.setUint32(off + 12, this.termPredHi[i], true);
      dv.setUint32(off + 16, this.termPredMask[i], true);
      dv.setUint8(off + 20, this.termZ[i]);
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
      dv.setUint8(off + 19, this.brZ[i]);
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
    const sWord = surpriseMaskToPackedWord(this.termSurpriseMask[id]);
    return {
      id,
      x: this.termX[id],
      y: this.termY[id],
      z: this.termZ[id],
      dir: this.termDir[id],
      role: this.termRole[id],
      presetPredWord: unpackWordGroup(this.termPredLo[id], this.termPredHi[id], this.termPredLen[id]),
      presetPredMask: this.termPredMask[id],
      arrivingWord: unpackWordGroup(this.termArrLo[id], this.termArrHi[id], this.termArrLen[id]),
      surpriseWord:
        this.termSurpriseMask[id] === 0 ? 'SILENT (0)' : unpackWordGroup(sWord.lo, sWord.hi, sWord.len),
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
      outWord: unpackWordGroup(this.brOutLo[id], this.brOutHi[id], this.brOutLen[id]),
      outMask: this.brOutMask[id],
      surpriseBits: this.brSurpriseBits[id],
      trust: this.brTrust[id],
      consolidation: this.brConsolidation[id],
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
      this.brTrust[id] = Math.max(180, this.brTrust[id]);
      this.permanentBranches++;
    } else if (!locked && wasPerm) {
      this.brFlags[id] &= ~FLAG_PERMANENT;
      this.brConsolidation[id] = 40;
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
   * Read the AI's unified Internal World across all 16 depth layers (z=0..15)
   * and all Motor Ports (separating Signal Fire charge from Signal Content words).
   */
  getInternalWorldSnapshot(): InternalWorldSnapshot {
    const layers: LayerContentState[] = [];
    let maxAct = 1;
    for (let z = 0; z < 16; z++) {
      if (this.depthActiveCount[z] > maxAct) maxAct = this.depthActiveCount[z];
    }

    const masterWords: string[] = [];
    const seenWords = new Set<string>();
    let cohSum = 0;
    let cohN = 0;

    for (let z = 0; z < 16; z++) {
      const tid = this.depthBestTerm[z];
      const hasTerm = tid >= 0 && tid < this.termCount;
      const word = hasTerm
        ? unpackWordGroup(this.termArrLo[tid], this.termArrHi[tid], this.termArrLen[tid])
        : '';
      const predWord = hasTerm
        ? unpackWordGroup(this.termPredLo[tid], this.termPredHi[tid], this.termPredLen[tid])
        : '';
      const surprise =
        this.depthSurpriseN[z] > 0
          ? this.depthSurpriseSum[z] / this.depthSurpriseN[z]
          : hasTerm
            ? this.termSurpriseBits[tid] / 32
            : 0;
      const energy = Math.min(1, this.depthActiveCount[z] / maxAct);

      layers.push({
        z,
        terminalId: hasTerm ? tid : -1,
        word,
        predWord,
        surprise,
        energy,
        terminalCount: this.depthTermCounts[z],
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
        word: unpackWordGroup(this.termArrLo[mid], this.termArrHi[mid], this.termArrLen[mid]),
        charge: Math.min(100, Math.round((this.termFireCharge[mid] / MOTOR_FIRE_THRESHOLD) * 100)),
        firedThisTick: (this.motorFiredMask & (1 << i)) !== 0,
        lastFireTick: this.termFiredTick[mid],
        surpriseBits: this.termSurpriseBits[mid],
      });
    }

    return {
      tick: this.tick,
      layers,
      motorPorts,
      firedMask: this.motorFiredMask,
      totalMotorFires: this.totalMotorFires,
      masterWordGroup: masterWords.length > 0 ? masterWords.join(' ') : this.lastMotorWord || 'A',
      coherence: cohN > 0 ? cohSum / cohN : 0,
    };
  }

  getStats(): NetworkStats {
    const brainBytesAllocated = this.maxNodes * (58 + 42);
    const brainBytesUsed = this.termCount * 58 + this.branchCount * 42;

    const depthProfile: DepthProfileBin[] = [];
    for (let z = 0; z < 16; z++) {
      depthProfile.push({
        z,
        speedStride: speedStrideForDepth(z),
        maxLen: maxLenForDepth(z),
        terminalCount: this.depthTermCounts[z],
        avgSurprise:
          this.depthSurpriseN[z] > 0 ? this.depthSurpriseSum[z] / this.depthSurpriseN[z] : 0,
      });
    }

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
      brainBytesAllocated,
      brainBytesUsed,
      avgSurprise: this.lastAvgSurprise,
      motorWord: this.lastMotorWord,
      motorFiredMask: this.motorFiredMask,
      totalMotorFires: this.totalMotorFires,
      deepestWord: this.lastDeepestWord,
      depthProfile,
    };
  }
}
