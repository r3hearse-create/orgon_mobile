// Zero-Weight Content-Addressable Episodic Wave Memory (Bitwise INHIBIT Associative Ledger)
// - Zero floating-point weight tensors! Stores symbolic circuit engrams in compact TypedArrays (< 96 KB).
// - Rolling Base-8 multi-octave temporal context key (64-bit) solves non-Markovian hidden-state tasks.
// - Dual Go (+z posTrust) vs No-Go (-z negVeto) INHIBIT scoring enables exact rule recall AND trap avoidance.

import { popcount32 } from './grammar.ts';

export const ENGRAM_CAPACITY = 2048;
export const ENGRAM_TRUST_MAX = 64; // 8^2 (OCTAVE_SQ)
export const ENGRAM_LOCK_FLOOR = 32; // half-octave permanent myelination

export interface ActionMemoryReadout {
  action: number;
  netScore: number; // dimensionless in [-1, +1]
  posTrust: number; // 0..64
  negVeto: number; // 0..64
  confidence: number; // 0..1
  vetoed: boolean;
  responseWord: string;
  matchedEngramId: number;
}

export interface MemoryStats {
  engramCount: number;
  permanentEngrams: number;
  vetoEngrams: number;
  recalls: number;
  ramBytes: number;
}

export class EpisodicWaveMemory {
  readonly capacity: number;
  private readonly ctxLo: Uint32Array;
  private readonly ctxHi: Uint32Array;
  private readonly inMask: Uint32Array;
  private readonly inHash: Uint32Array;
  private readonly actionId: Uint8Array;
  private readonly targetMask: Uint32Array;
  private readonly posTrust: Uint8Array; // +z Go reinforcement (0..64)
  private readonly negVeto: Uint8Array; // -z No-Go INHIBIT veto (0..64)
  private readonly lastTick: Uint32Array;
  private readonly responseWords: string[];

  count = 0;
  recalls = 0;

  // Rolling 8-step (1 Base-8 octave) temporal context ring + slow-layer state fingerprint
  private readonly ctxHistory = new Uint32Array(8);
  private ctxHead = 0;
  private activeCueHash = 0;
  ctxKeyLo = 0;
  ctxKeyHi = 0;

  constructor(capacity = ENGRAM_CAPACITY) {
    this.capacity = Math.max(128, Math.min(8192, capacity));
    this.ctxLo = new Uint32Array(this.capacity);
    this.ctxHi = new Uint32Array(this.capacity);
    this.inMask = new Uint32Array(this.capacity);
    this.inHash = new Uint32Array(this.capacity);
    this.actionId = new Uint8Array(this.capacity);
    this.targetMask = new Uint32Array(this.capacity);
    this.posTrust = new Uint8Array(this.capacity);
    this.negVeto = new Uint8Array(this.capacity);
    this.lastTick = new Uint32Array(this.capacity);
    this.responseWords = new Array<string>(this.capacity).fill('');
  }

  reset(): void {
    this.count = 0;
    this.recalls = 0;
    this.ctxHistory.fill(0);
    this.ctxHead = 0;
    this.activeCueHash = 0;
    this.ctxKeyLo = 0;
    this.ctxKeyHi = 0;
    this.posTrust.fill(0);
    this.negVeto.fill(0);
  }

  /**
   * Push the current sensory/slow-layer fingerprint into the rolling Base-8 temporal context window.
   * Updates (ctxKeyLo, ctxKeyHi) deterministically so hidden state persists across multi-step sequences!
   */
  pushContext(wordHash: number, slowLayerSig: number, explicitCueHash?: number): void {
    this.ctxHistory[this.ctxHead] = (wordHash ^ Math.imul(slowLayerSig | 1, 0x9e3779b1)) >>> 0;
    this.ctxHead = (this.ctxHead + 1) & 7;
    if (explicitCueHash !== undefined && explicitCueHash !== 0) {
      this.activeCueHash = explicitCueHash >>> 0;
    }

    // Fold 8-tick rolling history into ctxKeyHi, and hold persistent slow cue in ctxKeyLo!
    let rolling = 0x811c9dc5 >>> 0;
    for (let i = 0; i < 8; i++) {
      const v = this.ctxHistory[(this.ctxHead + i) & 7];
      rolling = Math.imul(rolling ^ v, 0x01000193) >>> 0;
    }
    this.ctxKeyLo = (this.activeCueHash !== 0 ? this.activeCueHash : slowLayerSig) >>> 0;
    this.ctxKeyHi = rolling >>> 0;
  }

  clearCue(): void {
    this.activeCueHash = 0;
    this.ctxKeyLo = 0;
  }

  /**
   * Crystallize or reinforce a symbolic episodic rule (Context, Input, Action -> Outcome).
   * - Positive dopamine (> 0): reinforces Go (+z posTrust) and clears stale veto.
   * - Negative stress / trap (cortisolPenalty > 0): reinforces No-Go (-z negVeto) INHIBIT barrier.
   */
  recordEpisode(
    ctxLo: number,
    ctxHi: number,
    inMask: number,
    inHash: number,
    action: number,
    dopamineGain: number,
    vetoPenalty: number,
    targetMask: number,
    responseWord: string,
    tick: number,
  ): number {
    const cLo = ctxLo >>> 0;
    const cHi = ctxHi >>> 0;
    const iMask = inMask >>> 0;
    const iHash = inHash >>> 0;
    const act = action & 0xff;

    // 1. Exact match lookup on (ctxLo, inHash, action) — context cue + exact sensory state + action
    let slot = -1;
    for (let i = 0; i < this.count; i++) {
      if (this.inHash[i] === iHash && this.actionId[i] === act && this.ctxLo[i] === cLo) {
        slot = i;
        break;
      }
    }

    // 2. Allocate fresh slot or evict lowest-trust non-permanent engram
    if (slot === -1) {
      if (this.count < this.capacity) {
        slot = this.count++;
      } else {
        let worstIdx = -1;
        let worstScore = 9999;
        for (let i = 0; i < this.count; i++) {
          const locked = this.posTrust[i] >= ENGRAM_LOCK_FLOOR || this.negVeto[i] >= ENGRAM_LOCK_FLOOR;
          if (locked) continue;
          const sc = this.posTrust[i] + this.negVeto[i];
          if (sc < worstScore) {
            worstScore = sc;
            worstIdx = i;
          }
        }
        slot = worstIdx !== -1 ? worstIdx : tick % this.capacity;
      }
      this.ctxLo[slot] = cLo;
      this.ctxHi[slot] = cHi;
      this.inMask[slot] = iMask;
      this.inHash[slot] = iHash;
      this.actionId[slot] = act;
      this.posTrust[slot] = 0;
      this.negVeto[slot] = 0;
    }

    this.targetMask[slot] = targetMask >>> 0;
    this.lastTick[slot] = tick >>> 0;
    if (responseWord) {
      this.responseWords[slot] = responseWord;
    }

    // Apply Base-8 octave Go (+z) vs No-Go (-z) reinforcement
    if (dopamineGain > 0) {
      const delta = Math.max(4, Math.min(16, Math.round(dopamineGain * 16)));
      this.posTrust[slot] = Math.min(ENGRAM_TRUST_MAX, this.posTrust[slot] + delta);
      if (this.negVeto[slot] > 0) {
        this.negVeto[slot] = Math.max(0, this.negVeto[slot] - (delta >> 1));
      }
    }
    if (vetoPenalty > 0) {
      const delta = Math.max(4, Math.min(16, Math.round(vetoPenalty * 16)));
      this.negVeto[slot] = Math.min(ENGRAM_TRUST_MAX, this.negVeto[slot] + delta);
      if (this.posTrust[slot] > 0 && this.posTrust[slot] < ENGRAM_LOCK_FLOOR) {
        this.posTrust[slot] = Math.max(0, this.posTrust[slot] - (delta >> 1));
      }
    }

    return slot;
  }

  /**
   * Content-addressable bitwise retrieval across all crystallized engrams for candidate actions 0..numActions-1.
   * Combines exact (Context + Input) matches with context-general bitwise similarity, applying -z INHIBIT vetoes.
   */
  queryActions(
    ctxLo: number,
    inMask: number,
    inHash: number,
    numActions: number,
  ): ActionMemoryReadout[] {
    const cLo = ctxLo >>> 0;
    const iMask = inMask >>> 0;
    const iHash = inHash >>> 0;

    const out: ActionMemoryReadout[] = [];
    for (let a = 0; a < numActions; a++) {
      out.push({
        action: a,
        netScore: 0,
        posTrust: 0,
        negVeto: 0,
        confidence: 0,
        vetoed: false,
        responseWord: '',
        matchedEngramId: -1,
      });
    }

    let anyRecall = false;
    for (let i = 0; i < this.count; i++) {
      const act = this.actionId[i];
      if (act >= numActions) continue;

      const exactInput = this.inHash[i] === iHash;
      const exactCtx = this.ctxLo[i] === cLo;

      // Principle II: Universal Bitwise Jaccard / INHIBIT overlap (1 - |A XOR B| / |A OR B|)
      const unionBits = popcount32((this.inMask[i] | iMask) >>> 0);
      const diffBits = popcount32((this.inMask[i] ^ iMask) >>> 0);
      const jaccardSim = unionBits > 0 ? 1 - diffBits / unionBits : exactInput ? 1 : 0;

      let sim = 0;
      if (exactInput && exactCtx) {
        sim = 1.0; // Exact contextual engram hit
      } else if (exactInput && (this.ctxLo[i] === 0 || cLo === 0)) {
        sim = 0.5; // Half-weight when input matches and context is unspecified
      } else if (exactCtx && jaccardSim > 0.5) {
        // Same context cue with strict bitwise majority overlap (Jaccard > 1/2)
        sim = jaccardSim * 0.5;
      } else if (exactInput) {
        // Different cue: unvetoed permanent skills transfer at 1/4, context-bound ones stay at 1/8 (1 octave quantum)
        sim = this.posTrust[i] >= ENGRAM_LOCK_FLOOR && this.negVeto[i] === 0 ? 0.25 : 0.125;
      }

      if (sim <= 0) continue;

      const pos = this.posTrust[i];
      const neg = this.negVeto[i];
      const rawNet = ((pos - neg) / ENGRAM_TRUST_MAX) * sim;
      const conf = (Math.max(pos, neg) / ENGRAM_TRUST_MAX) * sim;

      const cur = out[act];
      if (conf > cur.confidence || (conf === cur.confidence && Math.abs(rawNet) > Math.abs(cur.netScore))) {
        cur.netScore = rawNet;
        cur.posTrust = pos;
        cur.negVeto = neg;
        cur.confidence = conf;
        cur.vetoed = neg > pos && neg >= 8 && sim >= 0.5;
        cur.responseWord = this.responseWords[i];
        cur.matchedEngramId = i;
        anyRecall = true;
      }
    }

    if (anyRecall) this.recalls++;
    return out;
  }

  getStats(): MemoryStats {
    let perm = 0;
    let veto = 0;
    for (let i = 0; i < this.count; i++) {
      if (this.posTrust[i] >= ENGRAM_LOCK_FLOOR) perm++;
      if (this.negVeto[i] > this.posTrust[i] && this.negVeto[i] >= 8) veto++;
    }
    return {
      engramCount: this.count,
      permanentEngrams: perm,
      vetoEngrams: veto,
      recalls: this.recalls,
      ramBytes: this.capacity * 31,
    };
  }
}
