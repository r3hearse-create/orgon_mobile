// Positional Base-8 Wave Grammar (Full A..Z Multi-Place Octal), Zero-GC 64-Bit Packed Word-Groups,
// 4-Bit Chiral Operators, Pure INHIBIT Gate Physics & Circular Layered Octal Barcode Encoder

export const OP_APP = 0; // Append next variable (small solid hovering dot)
export const OP_DUP = 1; // Duplicate edge char (parallel line with center T-stem)
export const OP_NEW = 2; // Add new seed word A (small attached tick)
export const OP_ROT = 3; // Rotate left/right or mirror both (open hollow dot)

export const DIR_NONE = 0;
export const DIR_L = 1;
export const DIR_R = 2;
export const DIR_B = 3;

export type OpCode = 0 | 1 | 2 | 3;
export type OpDir = 1 | 2 | 3;

export interface Operator {
  op: OpCode;
  dir: OpDir;
}

export interface PackedGenome {
  lo: number; // ops 0..7 (8 nibbles = 32 bits)
  hi: number; // ops 8..15 (8 nibbles = 32 bits)
  len: number; // 0..16
}

/**
 * Zero-allocation 64-bit packed word-group supporting FULL A..Z (positional base-8: 0o00..0o31):
 * - 5 bits per symbol -> 6 symbols in lo (30 bits) + 6 symbols in hi (30 bits) = 12 symbols in 64 bits!
 * - 0..25 = letters A..Z (base-8 places: ones = v & 7, eights = v >> 3)
 * - 26    = word separator space (' ')
 */
export interface PackedWordGroup {
  lo: number; // symbols 0..5 (6 x 5 bits = 30 bits)
  hi: number; // symbols 6..11 (6 x 5 bits = 30 bits)
  len: number; // 1..12
}

export const SYM_SPACE = 26;
export const MAX_PACKED_SYMS = 64; // Full 8^2 (OCTAVE_SQ) live propagating symbols per word-group!
export const LEGACY_PACKED_SYMS = 12; // 64-bit {lo, hi} legacy compact codec

export interface WordEvalMeta {
  len: number;
  mask: number;
  slope: number;
  halted: boolean;
}

export interface ElasticFill {
  label: string;
  letter: string;
  val: number; // 0..25 (full A..Z)
  oct: number; // low octal digit 0..7
  place8: number; // high octal place 0..3
  n: number;
}

export interface OctalRegister {
  raw: string;
  idx: number;
  octWord: string; // multi-place base-8 signature
  domVal: number; // 0..25 (full A..Z)
  domOct: number; // 0..7 low place
  place8: number; // 0..3 high base-8 place (A-H=0, I-P=1, Q-X=2, Y-Z=3)
  baseFreq: number;
  chirp: number;
  duty: number;
  cx: number;
  cy: number;
  u: number;
  v: number;
  phase: number;
  dominance: number;
  counts: number[]; // 8 low-place harmonic bins
}

export interface CompiledWave {
  raw: string;
  regs: OctalRegister[];
  elastic: ElasticFill | null;
}

export interface OctalBarcodeData {
  word: string;
  digits: number[]; // positional base-8 digits (0..7), up to 64 digits!
  octalString: string; // e.g. "0o012·031"
  wordBoundaries: number[]; // digit indices separating distinct words
}

export const OP_NAMES: readonly string[] = ['APP', 'DUP', 'NEW', 'ROT'];
export const DIR_NAMES: readonly string[] = ['-', 'L', 'R', 'B'];

export const MAX_WORDS = 32;
export const MAX_WORD_LEN = 256;

/**
 * Advance to next letter across the FULL A..Z alphabet (multi-place base-8: A..H -> I..P -> Q..X -> Y..Z -> A).
 */
export function nextBase8Letter(ch: string): string {
  const code = (ch.charCodeAt(0) - 65 + 1) % 26;
  return String.fromCharCode(65 + code);
}

/**
 * SWAR 32-bit population count.
 */
export function popcount32(x: number): number {
  let v = x >>> 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/**
 * Pure Option B Universal Gate: INHIBIT(A, B) = A & (~B) (Material Nonimplication).
 */
export function inhibit32(arrivingMask: number, predictionMask: number): number {
  return (arrivingMask & ~predictionMask) >>> 0;
}

/**
 * Pack up to 16 operators (4 bits each: [op:2][dir:2]) into two uint32 words (8 bytes).
 */
export function packGenome(ops: readonly Operator[]): PackedGenome {
  const len = Math.min(16, ops.length);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < len; i++) {
    const nib = ((ops[i].op & 3) << 2) | (ops[i].dir & 3);
    if (i < 8) {
      lo = (lo | (nib << (i * 4))) >>> 0;
    } else {
      hi = (hi | (nib << ((i - 8) * 4))) >>> 0;
    }
  }
  return { lo, hi, len };
}

export function unpackGenome(lo: number, hi: number, len: number): Operator[] {
  const count = Math.max(0, Math.min(16, len));
  const out: Operator[] = [];
  for (let i = 0; i < count; i++) {
    const nib = i < 8 ? (lo >>> (i * 4)) & 0xf : (hi >>> ((i - 8) * 4)) & 0xf;
    const op = ((nib >>> 2) & 3) as OpCode;
    const rawDir = nib & 3;
    const dir = (rawDir === 0 ? DIR_R : rawDir) as OpDir;
    out.push({ op, dir });
  }
  return out;
}

export function genomeToHex(lo: number, hi: number, len: number): string {
  const ops = unpackGenome(lo, hi, len);
  if (ops.length === 0) return '0x00';
  const bytes: string[] = [];
  for (let i = 0; i < ops.length; i += 2) {
    const n0 = ((ops[i].op & 3) << 2) | (ops[i].dir & 3);
    const n1 = i + 1 < ops.length ? ((ops[i + 1].op & 3) << 2) | (ops[i + 1].dir & 3) : 0;
    bytes.push((((n0 << 4) | n1) & 0xff).toString(16).toUpperCase().padStart(2, '0'));
  }
  return '0x' + bytes.join(' ');
}

// --- Zero-Allocation Full A..Z Word-Group Codecs (64-Symbol Arena + Legacy 12-Sym 64-bit) ---

const _symBuf = new Uint8Array(MAX_PACKED_SYMS + 8);

/**
 * Pack up to MAX_PACKED_SYMS (64) A..Z symbols & spaces directly into a flat Uint8Array arena (ZERO GC!).
 */
export function packWordGroupToBuf(
  raw: string,
  dst: Uint8Array,
  offset: number,
  maxLen = MAX_PACKED_SYMS,
): number {
  const cap = Math.max(1, Math.min(MAX_PACKED_SYMS, maxLen));
  const { words } = splitTokenAndElastic(raw);
  const active = words.length > 0 ? words : ['A'];
  let n = 0;
  for (let w = 0; w < active.length && n < cap; w++) {
    if (w > 0 && n < cap - 1) {
      dst[offset + n++] = SYM_SPACE;
    }
    const word = active[w];
    for (let i = 0; i < word.length && n < cap; i++) {
      const code = word.charCodeAt(i) - 65;
      dst[offset + n++] = code >= 0 && code < 26 ? code : 0;
    }
  }
  if (n === 0) {
    dst[offset] = 0;
    n = 1;
  }
  return n;
}

/**
 * Unpack up to MAX_PACKED_SYMS (64) A..Z symbols & spaces from a flat Uint8Array arena.
 */
export function unpackWordGroupFromBuf(src: Uint8Array, offset: number, len: number): string {
  const n = Math.max(1, Math.min(MAX_PACKED_SYMS, len));
  let out = '';
  for (let i = 0; i < n; i++) {
    const sym = src[offset + i] & 0x1f;
    if (sym === SYM_SPACE) {
      if (out.length > 0 && out[out.length - 1] !== ' ') out += ' ';
    } else if (sym < 26) {
      out += String.fromCharCode(65 + sym);
    }
  }
  return out.trim() || 'A';
}

export function packWordGroup(raw: string): PackedWordGroup {
  const n = packWordGroupToBuf(raw, _symBuf, 0, LEGACY_PACKED_SYMS);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    const sym = _symBuf[i] & 0x1f;
    if (i < 6) lo = (lo | (sym << (i * 5))) >>> 0;
    else hi = (hi | (sym << ((i - 6) * 5))) >>> 0;
  }
  return { lo, hi, len: n };
}

export function unpackWordGroup(lo: number, hi: number, len: number): string {
  const n = Math.max(1, Math.min(LEGACY_PACKED_SYMS, len));
  let out = '';
  for (let i = 0; i < n; i++) {
    const sym = i < 6 ? (lo >>> (i * 5)) & 0x1f : (hi >>> ((i - 6) * 5)) & 0x1f;
    if (sym === SYM_SPACE) {
      if (out.length > 0 && out[out.length - 1] !== ' ') out += ' ';
    } else if (sym < 26) {
      out += String.fromCharCode(65 + sym);
    }
  }
  return out.trim() || 'A';
}

/**
 * Convert any full A..Z word-group into positional Base-8 (octal) digits for Circular Layered Barcodes.
 * - Letters A..H (0..7) contribute 1 octal place (0..7).
 * - Letters I..Z (8..25) contribute 2 positional base-8 places: [eights, ones] (e.g., I = 10_8, Z = 31_8).
 * Supports up to 64 positional octal digits (192 bits of state in one circular barcode!).
 */
export function wordGroupToOctalBarcode(rawWord: string): OctalBarcodeData {
  const { words } = splitTokenAndElastic(rawWord);
  const active = words.length > 0 ? words : ['A'];
  const digits: number[] = [];
  const wordBoundaries: number[] = [];
  const octalParts: string[] = [];
  const MAX_DIGITS = MAX_PACKED_SYMS;

  for (let wIdx = 0; wIdx < active.length; wIdx++) {
    const w = active[wIdx];
    if (wIdx > 0 && digits.length < MAX_DIGITS) {
      wordBoundaries.push(digits.length);
    }
    let part = '';
    for (let i = 0; i < w.length; i++) {
      const val = Math.max(0, Math.min(25, w.charCodeAt(i) - 65));
      const ones = val & 7;
      const eights = val >>> 3;
      if (eights > 0) {
        part += `${eights}${ones}`;
        if (digits.length < MAX_DIGITS) digits.push(eights);
        if (digits.length < MAX_DIGITS) digits.push(ones);
      } else {
        part += `${ones}`;
        if (digits.length < MAX_DIGITS) digits.push(ones);
      }
    }
    octalParts.push(part || '0');
  }

  if (digits.length === 0) digits.push(0);

  return {
    word: active.join(' '),
    digits,
    octalString: `0o${octalParts.join('·')}`,
    wordBoundaries,
  };
}

/**
 * Shared zero-GC chiral operator evaluation kernel running directly on _symBuf[0..n-1].
 * Computes 32-bit multi-place base-8 structural mask and updates outMeta in place.
 */
function runChiralOpsOnSymBuf(
  startLen: number,
  genLo: number,
  genHi: number,
  genLen: number,
  cap: number,
  minSymHaltLen: number,
  outMeta: WordEvalMeta,
): void {
  let n = Math.max(1, Math.min(cap, startLen));
  let halted = false;
  const opCount = Math.max(0, Math.min(16, genLen));

  for (let oi = 0; oi < opCount; oi++) {
    const nib = oi < 8 ? (genLo >>> (oi * 4)) & 0xf : (genHi >>> ((oi - 8) * 4)) & 0xf;
    const op = (nib >>> 2) & 3;
    const dir = (nib & 3) || DIR_R;

    let wStart = 0;
    let wEnd = n - 1;
    if (dir === DIR_L) {
      for (let k = 0; k < n; k++) {
        if (_symBuf[k] === SYM_SPACE) {
          wEnd = k - 1;
          break;
        }
      }
    } else {
      for (let k = n - 1; k >= 0; k--) {
        if (_symBuf[k] === SYM_SPACE) {
          wStart = k + 1;
          break;
        }
      }
    }
    if (wStart > wEnd) {
      wStart = 0;
      wEnd = n - 1;
    }

    if (op === OP_APP) {
      if ((dir === DIR_L || dir === DIR_B) && n < cap) {
        const nextSym = (_symBuf[wStart] + 1) % 26;
        for (let k = n; k > wStart; k--) _symBuf[k] = _symBuf[k - 1];
        _symBuf[wStart] = nextSym;
        n++;
        wEnd++;
      }
      if ((dir === DIR_R || dir === DIR_B) && n < cap) {
        const nextSym = (_symBuf[wEnd] + 1) % 26;
        for (let k = n; k > wEnd + 1; k--) _symBuf[k] = _symBuf[k - 1];
        _symBuf[wEnd + 1] = nextSym;
        n++;
      }
    } else if (op === OP_DUP) {
      if ((dir === DIR_L || dir === DIR_B) && n < cap) {
        const dup = _symBuf[wStart];
        for (let k = n; k > wStart; k--) _symBuf[k] = _symBuf[k - 1];
        _symBuf[wStart] = dup;
        n++;
        wEnd++;
      }
      if ((dir === DIR_R || dir === DIR_B) && n < cap) {
        const dup = _symBuf[wEnd];
        for (let k = n; k > wEnd + 1; k--) _symBuf[k] = _symBuf[k - 1];
        _symBuf[wEnd + 1] = dup;
        n++;
      }
    } else if (op === OP_NEW) {
      if ((dir === DIR_L || dir === DIR_B) && n + 2 <= cap) {
        for (let k = n + 1; k >= 2; k--) _symBuf[k] = _symBuf[k - 2];
        _symBuf[0] = 0; // 'A'
        _symBuf[1] = SYM_SPACE;
        n += 2;
      }
      if ((dir === DIR_R || dir === DIR_B) && n + 2 <= cap) {
        _symBuf[n] = SYM_SPACE;
        _symBuf[n + 1] = 0; // 'A'
        n += 2;
      }
    } else if (op === OP_ROT) {
      // Rotation acts strictly within the leftmost (L), rightmost (R), or BOTH outermost words (B) — never altering word order!
      let firstEnd = n - 1;
      for (let k = 0; k < n; k++) {
        if (_symBuf[k] === SYM_SPACE) {
          firstEnd = k - 1;
          break;
        }
      }
      let lastStart = 0;
      for (let k = n - 1; k >= 0; k--) {
        if (_symBuf[k] === SYM_SPACE) {
          lastStart = k + 1;
          break;
        }
      }
      const reverseSpan = (s: number, e: number): void => {
        let l = s;
        let r = e;
        while (l < r) {
          const tmp = _symBuf[l];
          _symBuf[l] = _symBuf[r];
          _symBuf[r] = tmp;
          l++;
          r--;
        }
      };

      if (dir === DIR_L) {
        if (firstEnd > 0) {
          const first = _symBuf[0];
          for (let k = 0; k < firstEnd; k++) _symBuf[k] = _symBuf[k + 1];
          _symBuf[firstEnd] = first;
        }
      } else if (dir === DIR_R) {
        if (n - 1 > lastStart) {
          const last = _symBuf[n - 1];
          for (let k = n - 1; k > lastStart; k--) _symBuf[k] = _symBuf[k - 1];
          _symBuf[lastStart] = last;
        }
      } else {
        // DIR_B: mirror within the single word, or within BOTH the leftmost AND rightmost outermost words!
        if (firstEnd > 0) reverseSpan(0, firstEnd);
        if (lastStart > 0 && n - 1 > lastStart) reverseSpan(lastStart, n - 1);
      }
    }

    if (n >= cap) {
      halted = true;
      break;
    }

    if (n >= minSymHaltLen) {
      let symMatch = true;
      for (let k = 0; k < (n >> 1); k++) {
        if (_symBuf[k] !== _symBuf[n - 1 - k]) {
          symMatch = false;
          break;
        }
      }
      if (symMatch) {
        halted = true;
        break;
      }
    }
  }

  // Build 32-bit multi-place base-8 structural mask:
  // Bits 0..15:  2-bit thermometer count per base-8 ones-place digit (0..7)
  // Bits 16..21: 6-bit thermometer polarity/chirp (-3..+3)
  // Bits 22..25: 4-bit thermometer high base-8 place presence (place8 = 0,1,2,3 -> A-H, I-P, Q-X, Y-Z!)
  // Bits 26..28: 3-bit thermometer word count (1..3+)
  // Bits 29..31: 3-bit head/tail phase orientation
  let bandLow = 0;
  let bandHigh = 0;
  let placeMask = 0;
  let slope = 0;
  let wordCount = 1;
  let prevSym = -1;
  let firstHead = 0;
  let lastTail = 0;
  let seenHead = false;

  for (let i = 0; i < n; i++) {
    const s = _symBuf[i] & 0x1f;
    if (s === SYM_SPACE) {
      wordCount++;
      prevSym = -1;
    } else if (s < 26) {
      const ones = s & 7;
      const eights = (s >>> 3) & 3;
      placeMask |= 1 << eights;

      if (!seenHead) {
        firstHead = s;
        seenHead = true;
      }
      lastTail = s;

      const bit = 1 << ones;
      if (bandLow & bit) bandHigh |= bit;
      else bandLow |= bit;

      if (prevSym >= 0) {
        if (s > prevSym) slope++;
        else if (s < prevSym) slope--;
      }
      prevSym = s;
    }
  }

  let mask = 0;
  for (let b = 0; b < 8; b++) {
    const bit = 1 << b;
    const code = bandHigh & bit ? 3 : bandLow & bit ? 1 : 0;
    mask |= code << (b * 2);
  }
  const slopeClamped = Math.max(0, Math.min(6, slope + 3));
  mask |= (slopeClamped === 0 ? 0 : (1 << slopeClamped) - 1) << 16;
  mask |= (placeMask & 0xf) << 22;
  const wc = Math.max(1, Math.min(3, wordCount));
  mask |= ((1 << wc) - 1) << 26;
  const phaseBits =
    ((firstHead > lastTail ? 1 : 0) << 0) | ((firstHead & 1) << 1) | ((lastTail & 1) << 2);
  mask |= (phaseBits & 7) << 29;

  outMeta.len = n;
  outMeta.mask = mask >>> 0;
  outMeta.slope = slope;
  outMeta.halted = halted;
}

/**
 * Evaluate a 64-bit packed chiral genome (up to 16 ops) directly on a full 64-symbol Uint8Array arena (ZERO GC!).
 */
export function evaluateWordBuf(
  src: Uint8Array,
  srcOff: number,
  srcLen: number,
  genLo: number,
  genHi: number,
  genLen: number,
  maxLen: number,
  dst: Uint8Array,
  dstOff: number,
  outMeta: WordEvalMeta,
): void {
  const cap = Math.max(2, Math.min(MAX_PACKED_SYMS, maxLen));
  const n0 = Math.max(1, Math.min(cap, srcLen));
  for (let i = 0; i < n0; i++) {
    _symBuf[i] = src[srcOff + i] & 0x1f;
  }
  // Only halt on palindrome symmetry once word reaches 1 full octave (8 symbols), allowing rich 8-16 op growth!
  runChiralOpsOnSymBuf(n0, genLo, genHi, genLen, cap, 8, outMeta);
  const outLen = outMeta.len;
  for (let i = 0; i < outLen; i++) {
    dst[dstOff + i] = _symBuf[i] & 0x1f;
  }
}

/**
 * Discrete Inverse Chiral Target Propagation (ZERO GC, ZERO weights):
 * Pulls a downstream target word-group P_T backward through the structural inverse of a chiral genome γ^{-1}(P_T),
 * computing the exact upstream local target P_parent for multi-hop compositional credit assignment!
 */
export function pullbackTargetThroughGenome(
  target: Uint8Array,
  targetOff: number,
  targetLen: number,
  genLo: number,
  genHi: number,
  genLen: number,
  maxLen: number,
  dst: Uint8Array,
  dstOff: number,
  outMeta: WordEvalMeta,
): void {
  const cap = Math.max(2, Math.min(MAX_PACKED_SYMS, maxLen));
  let n = Math.max(1, Math.min(cap, targetLen));
  for (let i = 0; i < n; i++) {
    _symBuf[i] = target[targetOff + i] & 0x1f;
  }

  const opCount = Math.max(0, Math.min(16, genLen));
  for (let oi = opCount - 1; oi >= 0; oi--) {
    const nib = oi < 8 ? (genLo >>> (oi * 4)) & 0xf : (genHi >>> ((oi - 8) * 4)) & 0xf;
    const op = (nib >>> 2) & 3;
    const dir = (nib & 3) || DIR_R;

    let firstEnd = n - 1;
    for (let k = 0; k < n; k++) {
      if (_symBuf[k] === SYM_SPACE) {
        firstEnd = k - 1;
        break;
      }
    }
    let lastStart = 0;
    for (let k = n - 1; k >= 0; k--) {
      if (_symBuf[k] === SYM_SPACE) {
        lastStart = k + 1;
        break;
      }
    }

    const wStart = dir === DIR_L ? 0 : lastStart;
    let wEnd = dir === DIR_L ? firstEnd : n - 1;

    if (op === OP_ROT) {
      if (dir === DIR_L) {
        // Inverse of left-rotate on leftmost word is right-rotate on leftmost word
        if (firstEnd > 0) {
          const last = _symBuf[firstEnd];
          for (let k = firstEnd; k > 0; k--) _symBuf[k] = _symBuf[k - 1];
          _symBuf[0] = last;
        }
      } else if (dir === DIR_R) {
        // Inverse of right-rotate on rightmost word is left-rotate on rightmost word
        if (n - 1 > lastStart) {
          const first = _symBuf[lastStart];
          for (let k = lastStart; k < n - 1; k++) _symBuf[k] = _symBuf[k + 1];
          _symBuf[n - 1] = first;
        }
      } else {
        // Mirror is self-inverse on outermost word(s)
        const rev = (s: number, e: number) => {
          for (let l = s, r = e; l < r; l++, r--) {
            const t = _symBuf[l];
            _symBuf[l] = _symBuf[r];
            _symBuf[r] = t;
          }
        };
        if (firstEnd > 0) rev(0, firstEnd);
        if (lastStart > 0 && n - 1 > lastStart) rev(lastStart, n - 1);
      }
    } else if (op === OP_APP) {
      // Inverse of append: strip boundary symbol(s) while preserving at least 1 letter in the word
      if ((dir === DIR_R || dir === DIR_B) && wEnd > wStart && n > 1) {
        for (let k = wEnd; k < n - 1; k++) _symBuf[k] = _symBuf[k + 1];
        n--;
        wEnd--;
      }
      if ((dir === DIR_L || dir === DIR_B) && wEnd > wStart && n > 1) {
        for (let k = wStart; k < n - 1; k++) _symBuf[k] = _symBuf[k + 1];
        n--;
      }
    } else if (op === OP_DUP) {
      // Inverse of duplicate: collapse matching boundary duplicate(s)
      if ((dir === DIR_R || dir === DIR_B) && wEnd > wStart && _symBuf[wEnd] === _symBuf[wEnd - 1]) {
        for (let k = wEnd; k < n - 1; k++) _symBuf[k] = _symBuf[k + 1];
        n--;
        wEnd--;
      }
      if ((dir === DIR_L || dir === DIR_B) && wEnd > wStart && _symBuf[wStart] === _symBuf[wStart + 1]) {
        for (let k = wStart; k < n - 1; k++) _symBuf[k] = _symBuf[k + 1];
        n--;
      }
    } else if (op === OP_NEW) {
      // Inverse of new seed word: drop trailing ' A' and/or leading 'A '
      if ((dir === DIR_R || dir === DIR_B) && n > 2 && _symBuf[n - 2] === SYM_SPACE && _symBuf[n - 1] === 0) {
        n -= 2;
      }
      if ((dir === DIR_L || dir === DIR_B) && n > 2 && _symBuf[0] === 0 && _symBuf[1] === SYM_SPACE) {
        for (let k = 0; k < n - 2; k++) _symBuf[k] = _symBuf[k + 2];
        n -= 2;
      }
    }
  }

  // Compute exact 32-bit structural mask & slope for the pulled-back upstream target
  runChiralOpsOnSymBuf(n, 0, 0, 0, cap, 8, outMeta);
  const outLen = outMeta.len;
  for (let i = 0; i < outLen; i++) {
    dst[dstOff + i] = _symBuf[i] & 0x1f;
  }
}

const _legacyMeta: WordEvalMeta = { len: 1, mask: 0, slope: 0, halted: false };

/**
 * Legacy 64-bit {lo, hi} evaluator wrapper (up to 12 syms) preserving backwards compatibility.
 */
export function evaluatePackedWordGroup(
  seedLo: number,
  seedHi: number,
  seedLen: number,
  genLo: number,
  genHi: number,
  genLen: number,
  maxLen: number,
  outResult: { lo: number; hi: number; len: number; mask: number; slope: number; halted: boolean },
): void {
  const cap = Math.max(2, Math.min(LEGACY_PACKED_SYMS, maxLen));
  const n0 = Math.max(1, Math.min(cap, seedLen));
  for (let i = 0; i < n0; i++) {
    _symBuf[i] = i < 6 ? (seedLo >>> (i * 5)) & 0x1f : (seedHi >>> ((i - 6) * 5)) & 0x1f;
  }
  runChiralOpsOnSymBuf(n0, genLo, genHi, genLen, cap, 3, _legacyMeta);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < _legacyMeta.len; i++) {
    const s = _symBuf[i] & 0x1f;
    if (i < 6) lo = (lo | (s << (i * 5))) >>> 0;
    else hi = (hi | (s << ((i - 6) * 5))) >>> 0;
  }
  outResult.lo = lo >>> 0;
  outResult.hi = hi >>> 0;
  outResult.len = _legacyMeta.len;
  outResult.mask = _legacyMeta.mask;
  outResult.slope = _legacyMeta.slope;
  outResult.halted = _legacyMeta.halted;
}

/**
 * Derive a live propagating word-group (preserving multi-place base-8 A..Z!) from an INHIBIT surprise bitmask
 * directly into a Uint8Array arena.
 */
export function surpriseMaskToBuf(surpriseMask: number, dst: Uint8Array, offset: number): number {
  const highPlace =
    surpriseMask & (1 << 25)
      ? 3
      : surpriseMask & (1 << 24)
        ? 2
        : surpriseMask & (1 << 23)
          ? 1
          : 0;

  let n = 0;
  for (let b = 0; b < 8 && n < MAX_PACKED_SYMS; b++) {
    const code = (surpriseMask >>> (b * 2)) & 3;
    if (code >= 1) {
      const sym = Math.min(25, (highPlace << 3) | b);
      dst[offset + n++] = sym;
      if (code === 3 && n < MAX_PACKED_SYMS) {
        dst[offset + n++] = sym;
      }
    }
  }
  if (n === 0) {
    dst[offset] = 0;
    return 1;
  }
  const slopeSurprise = popcount32((surpriseMask >>> 16) & 0x3f);
  if (slopeSurprise >= 3 && n > 1) {
    for (let l = 0, r = n - 1; l < r; l++, r--) {
      const t = dst[offset + l];
      dst[offset + l] = dst[offset + r];
      dst[offset + r] = t;
    }
  }
  return n;
}

/**
 * Legacy {lo, hi} surprise mask decoder.
 */
export function surpriseMaskToPackedWord(surpriseMask: number): PackedWordGroup {
  const n = Math.min(LEGACY_PACKED_SYMS, surpriseMaskToBuf(surpriseMask, _symBuf, 0));
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    const sym = _symBuf[i] & 0x1f;
    if (i < 6) lo = (lo | (sym << (i * 5))) >>> 0;
    else hi = (hi | (sym << ((i - 6) * 5))) >>> 0;
  }
  return { lo, hi, len: n };
}

export interface WordProfile {
  wordCount: number;
  letterCount: number;
  uniqueCount: number;
  maxSym: number;
  minSym: number;
  slope: number;
  dupRatio: number; // dimensionless repetition mass in [0, 1)
}

/**
 * Inspect a full 64-symbol Uint8Array arena word-group into dimensionless structural ratios (Axiom 1 & 6).
 */
export function analyzeWordBufProfile(src: Uint8Array, offset: number, len: number): WordProfile {
  const n = Math.max(1, Math.min(MAX_PACKED_SYMS, len));
  let wordCount = 1;
  let letterCount = 0;
  let uniqueMask = 0;
  let maxSym = 0;
  let minSym = 25;
  let slope = 0;
  let prevSym = -1;

  for (let i = 0; i < n; i++) {
    const s = src[offset + i] & 0x1f;
    if (s === SYM_SPACE) {
      wordCount++;
      prevSym = -1;
    } else if (s < 26) {
      letterCount++;
      uniqueMask |= 1 << s;
      if (s > maxSym) maxSym = s;
      if (s < minSym) minSym = s;
      if (prevSym >= 0) {
        if (s > prevSym) slope++;
        else if (s < prevSym) slope--;
      }
      prevSym = s;
    }
  }

  if (letterCount === 0) {
    return { wordCount: 1, letterCount: 1, uniqueCount: 1, maxSym: 0, minSym: 0, slope: 0, dupRatio: 0 };
  }
  const uniqueCount = Math.max(1, popcount32(uniqueMask >>> 0));
  return {
    wordCount,
    letterCount,
    uniqueCount,
    maxSym,
    minSym,
    slope,
    dupRatio: (letterCount - uniqueCount) / letterCount,
  };
}

/**
 * Inspect a legacy 64-bit packed word-group into dimensionless structural ratios (Axiom 1 & 6).
 */
export function analyzeWordProfile(lo: number, hi: number, len: number): WordProfile {
  const n = Math.max(1, Math.min(LEGACY_PACKED_SYMS, len));
  for (let i = 0; i < n; i++) {
    _symBuf[i] = i < 6 ? (lo >>> (i * 5)) & 0x1f : (hi >>> ((i - 6) * 5)) & 0x1f;
  }
  return analyzeWordBufProfile(_symBuf, 0, n);
}

export interface RelativeSurprise {
  excess: number; // A & ~P (unpredicted presence)
  deficit: number; // P & ~A (missing prediction)
  diffBits: number; // popcount(excess | deficit)
  unionBits: number; // max(1, popcount(A | P))
  ratio: number; // dimensionless rho_s in [0, 1]
}

/**
 * Axiom 5: Pure Option B Dual-Channel INHIBIT with Dimensionless Relative Surprise Ratio rho_s in [0, 1].
 * Eliminates arbitrary bit-count thresholds by normalizing against active union mass popcount(A | P).
 */
export function computeRelativeSurprise(arrMask: number, predMask: number): RelativeSurprise {
  const excess = inhibit32(arrMask, predMask);
  const deficit = inhibit32(predMask, arrMask);
  const diffBits = popcount32((excess | deficit) >>> 0);
  const unionBits = Math.max(1, popcount32((arrMask | predMask) >>> 0));
  return {
    excess,
    deficit,
    diffBits,
    unionBits,
    ratio: diffBits / unionBits,
  };
}

export interface DirectedEdit {
  action: 'append' | 'trim' | 'flip';
  op?: Operator;
}

function synthesizeEditFromProfiles(
  A: WordProfile,
  P: WordProfile,
  excess: number,
  deficit: number,
): DirectedEdit {
  // 1. Missing spectral mode / word partition -> insert NEW word seed A
  if (P.wordCount > A.wordCount) {
    const lowDef = popcount32(deficit & 0x00ff);
    const highDef = popcount32(deficit & 0xff00);
    return { action: 'append', op: { op: OP_NEW, dir: lowDef > highDef ? DIR_L : DIR_R } };
  }

  // 2. Exact contour polarity inversion (e.g., ABC vs CBA) -> mirror via ROT(B)
  if (A.slope * P.slope < 0 || (P.slope < 0 && A.slope === 0 && A.letterCount > 1)) {
    return { action: 'append', op: { op: OP_ROT, dir: DIR_B } };
  }

  // 3. Target reaches higher positional base-8 letter than arriving word -> extend via APP
  if (P.maxSym > A.maxSym) {
    return { action: 'append', op: { op: OP_APP, dir: P.slope < 0 ? DIR_L : DIR_R } };
  }

  // 4. Same letter span, but target has greater proportional letter mass -> duplicate via DUP
  if (P.letterCount > A.letterCount) {
    const dir: OpDir = P.dupRatio >= 0.375 ? DIR_B : P.slope < 0 ? DIR_L : DIR_R; // 3/8 octal ratio
    return { action: 'append', op: { op: OP_DUP, dir } };
  }

  // 5. Arriving word overshoots target length -> trim trailing operator
  if (A.letterCount > P.letterCount) {
    return { action: 'trim' };
  }

  // 6. Ratios match, phase offset only -> cyclic ROT toward deficit balance
  const exLow = popcount32(excess & 0x00ff);
  const defLow = popcount32(deficit & 0x00ff);
  return { action: 'append', op: { op: OP_ROT, dir: exLow >= defLow ? DIR_L : DIR_R } };
}

/**
 * Axiom 6: Ratio-Directed Chiral Synthesis directly on full 64-symbol Uint8Array arenas.
 */
export function synthesizeDirectedOperatorFromBuf(
  arrBuf: Uint8Array,
  arrOff: number,
  arrLen: number,
  predBuf: Uint8Array,
  predOff: number,
  predLen: number,
  excess: number,
  deficit: number,
): DirectedEdit {
  const A = analyzeWordBufProfile(arrBuf, arrOff, arrLen);
  const P = analyzeWordBufProfile(predBuf, predOff, predLen);
  return synthesizeEditFromProfiles(A, P, excess, deficit);
}

export interface SequenceSurprise {
  diffBits: number;
  unionBits: number;
  ratio: number; // exact positional dimensionless surprise in [0, 1]
}

/**
 * Exact 64-Symbol Positional Bitwise INHIBIT:
 * Eliminates 32-bit summary-mask collisions by comparing every symbol position i in 5-bit bitwise space.
 * Offset by +1 so 'A' (0 -> 1) is strictly distinct from empty padding (0).
 */
export function computeExactSequenceSurprise(
  arrBuf: Uint8Array,
  arrOff: number,
  arrLen: number,
  predBuf: Uint8Array,
  predOff: number,
  predLen: number,
): SequenceSurprise {
  const nA = Math.max(1, Math.min(MAX_PACKED_SYMS, arrLen));
  const nP = Math.max(1, Math.min(MAX_PACKED_SYMS, predLen));
  const maxN = nA > nP ? nA : nP;
  let diffBits = 0;
  let unionBits = 0;

  for (let i = 0; i < maxN; i++) {
    const a = i < nA ? (arrBuf[arrOff + i] & 0x1f) + 1 : 0;
    const p = i < nP ? (predBuf[predOff + i] & 0x1f) + 1 : 0;
    const ex = a & ~p;
    const df = p & ~a;
    diffBits += popcount32((ex | df) >>> 0);
    unionBits += popcount32((a | p) >>> 0);
  }

  return {
    diffBits,
    unionBits: Math.max(1, unionBits),
    ratio: diffBits / Math.max(1, unionBits),
  };
}

/**
 * Fast deterministic 64-bit bitwise fingerprint of a packed symbol buffer (for Content-Addressable Episodic Memory).
 */
export function hashWordBuf64(src: Uint8Array, offset: number, len: number): { lo: number; hi: number } {
  const n = Math.max(1, Math.min(MAX_PACKED_SYMS, len));
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  for (let i = 0; i < n; i++) {
    const s = (src[offset + i] & 0x1f) + 1;
    h1 = Math.imul(h1 ^ s, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (s + (i << 5)), 0x85ebca6b) >>> 0;
  }
  h1 ^= h1 >>> 16;
  h2 ^= h2 >>> 13;
  return { lo: h1 >>> 0, hi: h2 >>> 0 };
}

/**
 * Axiom 6: Ratio-Directed Chiral Synthesis (legacy 64-bit {lo, hi} wrapper).
 */
export function synthesizeDirectedOperator(
  arrLo: number,
  arrHi: number,
  arrLen: number,
  predLo: number,
  predHi: number,
  predLen: number,
  excess: number,
  deficit: number,
): DirectedEdit {
  const A = analyzeWordProfile(arrLo, arrHi, arrLen);
  const P = analyzeWordProfile(predLo, predHi, predLen);
  return synthesizeEditFromProfiles(A, P, excess, deficit);
}

const _candOutBuf = new Uint8Array(MAX_PACKED_SYMS);
const _candMeta: WordEvalMeta = { len: 1, mask: 0, slope: 0, halted: false };

/**
 * Zero-Weight Discrete Chiral Coordinate Descent:
 * Evaluates candidate 4-bit chiral operator edits against the exact blended INHIBIT objective
 * (50% spectral mask + 50% exact 64-symbol positional sequence) and returns the provably lowest-loss genome!
 */
export function chiralCoordinateDescent(
  srcBuf: Uint8Array,
  srcOff: number,
  srcLen: number,
  baseLo: number,
  baseHi: number,
  baseLen: number,
  predBuf: Uint8Array,
  predOff: number,
  predLen: number,
  predMask: number,
  maxLen: number,
  directedEdit: DirectedEdit,
): PackedGenome {
  const candidates: DirectedEdit[] = [
    directedEdit,
    { action: 'flip' },
    { action: 'trim' },
    { action: 'append', op: { op: OP_ROT, dir: DIR_B } },
    { action: 'append', op: { op: OP_APP, dir: DIR_R } },
  ];

  let bestG: PackedGenome = applyDirectedEditToGenome(baseLo, baseHi, baseLen, directedEdit);
  let bestLoss = 2.0;

  for (let i = 0; i < candidates.length; i++) {
    const g = applyDirectedEditToGenome(baseLo, baseHi, baseLen, candidates[i]);
    evaluateWordBuf(srcBuf, srcOff, srcLen, g.lo, g.hi, g.len, maxLen, _candOutBuf, 0, _candMeta);
    const maskR = computeRelativeSurprise(_candMeta.mask, predMask).ratio;
    const seqR = computeExactSequenceSurprise(_candOutBuf, 0, _candMeta.len, predBuf, predOff, predLen).ratio;
    const loss = (maskR + seqR) * 0.5;
    if (loss < bestLoss) {
      bestLoss = loss;
      bestG = g;
      if (loss === 0) break;
    }
  }

  return bestG;
}

/**
 * Apply a DirectedEdit cleanly to a 64-bit packed 4-bit chiral genome (up to 16 ops = 2 octaves).
 */
export function applyDirectedEditToGenome(
  lo: number,
  hi: number,
  len: number,
  edit: DirectedEdit,
  maxOps = 16,
): PackedGenome {
  let nLo = lo >>> 0;
  let nHi = hi >>> 0;
  let nLen = Math.max(1, Math.min(maxOps, len));

  if (edit.action === 'trim') {
    if (nLen > 4) {
      nLen--;
      if (nLen < 8) nLo = (nLo & ~(0xf << (nLen * 4))) >>> 0;
      else nHi = (nHi & ~(0xf << ((nLen - 8) * 4))) >>> 0;
    }
    return { lo: nLo, hi: nHi, len: nLen };
  }

  if (edit.action === 'append' && edit.op) {
    const nib = ((edit.op.op & 3) << 2) | (edit.op.dir & 3);
    if (nLen < maxOps) {
      if (nLen < 8) nLo = ((nLo & ~(0xf << (nLen * 4))) | (nib << (nLen * 4))) >>> 0;
      else nHi = ((nHi & ~(0xf << ((nLen - 8) * 4))) | (nib << ((nLen - 8) * 4))) >>> 0;
      nLen++;
    } else {
      // Replace final operator slot when genome is at capacity
      const idx = nLen - 1;
      if (idx < 8) nLo = ((nLo & ~(0xf << (idx * 4))) | (nib << (idx * 4))) >>> 0;
      else nHi = ((nHi & ~(0xf << ((idx - 8) * 4))) | (nib << ((idx - 8) * 4))) >>> 0;
    }
    return { lo: nLo, hi: nHi, len: nLen };
  }

  // Flip chirality (L <-> R) on final operator
  const idx = nLen - 1;
  const oldNib = idx < 8 ? (nLo >>> (idx * 4)) & 0xf : (nHi >>> ((idx - 8) * 4)) & 0xf;
  const op = (oldNib >>> 2) & 3;
  const oldDir = (oldNib & 3) || DIR_R;
  const nextDir = oldDir === DIR_L ? DIR_R : oldDir === DIR_R ? DIR_L : DIR_R;
  const nib = (op << 2) | nextDir;
  if (idx < 8) nLo = ((nLo & ~(0xf << (idx * 4))) | (nib << (idx * 4))) >>> 0;
  else nHi = ((nHi & ~(0xf << ((idx - 8) * 4))) | (nib << ((idx - 8) * 4))) >>> 0;
  return { lo: nLo, hi: nHi, len: nLen };
}

/**
 * String-based chiral operator application across full A..Z.
 */
export function applyOperator(words: readonly string[], operator: Operator): string[] {
  const out = words.length > 0 ? words.slice() : ['A'];
  const { op, dir } = operator;
  const activeIdx = dir === DIR_L ? 0 : out.length - 1;
  let w = out[activeIdx];

  if (op === OP_APP) {
    if (dir === DIR_L) w = nextBase8Letter(w[0]) + w;
    else if (dir === DIR_R) w = w + nextBase8Letter(w[w.length - 1]);
    else w = nextBase8Letter(w[0]) + w + nextBase8Letter(w[w.length - 1]);
    if (w.length > MAX_WORD_LEN) w = w.slice(0, MAX_WORD_LEN);
    out[activeIdx] = w;
  } else if (op === OP_DUP) {
    if (dir === DIR_L) w = w[0] + w;
    else if (dir === DIR_R) w = w + w[w.length - 1];
    else w = w[0] + w + w[w.length - 1];
    if (w.length > MAX_WORD_LEN) w = w.slice(0, MAX_WORD_LEN);
    out[activeIdx] = w;
  } else if (op === OP_NEW) {
    if (dir === DIR_L && out.length < MAX_WORDS) out.unshift('A');
    else if (dir === DIR_R && out.length < MAX_WORDS) out.push('A');
    else if (dir === DIR_B) {
      if (out.length < MAX_WORDS) out.unshift('A');
      if (out.length < MAX_WORDS) out.push('A');
    }
  } else if (op === OP_ROT) {
    // Rotation acts strictly within the leftmost (L), rightmost (R), or BOTH outermost words (B) — never changing word order!
    if (dir === DIR_L) {
      const first = out[0];
      if (first.length > 1) out[0] = first.slice(1) + first[0];
    } else if (dir === DIR_R) {
      const lastIdx = out.length - 1;
      const last = out[lastIdx];
      if (last.length > 1) out[lastIdx] = last[last.length - 1] + last.slice(0, -1);
    } else {
      const first = out[0];
      if (first.length > 1) out[0] = first.split('').reverse().join('');
      if (out.length > 1) {
        const lastIdx = out.length - 1;
        const last = out[lastIdx];
        if (last.length > 1) out[lastIdx] = last.split('').reverse().join('');
      }
    }
  }

  return out;
}

export function evaluateGenome(
  lo: number,
  hi: number,
  len: number,
  seedToken = 'A',
): { token: string; trace: Array<{ op: Operator; result: string }> } {
  const { words: initWords, elastic } = splitTokenAndElastic(seedToken);
  let words = initWords.length > 0 ? initWords : ['A'];
  const ops = unpackGenome(lo, hi, len);
  const trace: Array<{ op: Operator; result: string }> = [];

  for (let i = 0; i < ops.length; i++) {
    words = applyOperator(words, ops[i]);
    const joined = elastic ? `${words.join(' ')} ${elastic.label}` : words.join(' ');
    trace.push({ op: ops[i], result: joined });
  }

  const finalToken = elastic ? `${words.join(' ')} ${elastic.label}` : words.join(' ');
  return { token: finalToken, trace };
}

/**
 * Parse full A..Z word-groups and elastic fill tokens (e.g. "IJK XYZ A.3") without clamping to A..H!
 */
export function splitTokenAndElastic(raw: string): { words: string[]; elastic: ElasticFill | null } {
  const parts = raw.toUpperCase().trim().split(/\s+/).filter(Boolean);
  const words: string[] = [];
  let elastic: ElasticFill | null = null;

  for (const part of parts) {
    const standalone = part.match(/^([A-Z])\.(\d+)$/);
    if (standalone) {
      const val = standalone[1].charCodeAt(0) - 65;
      const n = Math.max(1, parseInt(standalone[2], 10));
      elastic = {
        label: `${standalone[1]}.${n}`,
        letter: standalone[1],
        val,
        oct: val & 7,
        place8: val >>> 3,
        n,
      };
      continue;
    }

    let cleaned = '';
    for (let i = 0; i < part.length; i++) {
      const ch = part[i];
      if (ch >= 'A' && ch <= 'Z') {
        if (i + 1 < part.length && part[i + 1] === '.') {
          let j = i + 2;
          while (j < part.length && part[j] >= '0' && part[j] <= '9') j++;
          if (j > i + 2) {
            const val = ch.charCodeAt(0) - 65;
            const n = Math.max(1, parseInt(part.slice(i + 2, j), 10));
            elastic = {
              label: `${ch}.${n}`,
              letter: ch,
              val,
              oct: val & 7,
              place8: val >>> 3,
              n,
            };
            i = j - 1;
            continue;
          }
        }
        cleaned += ch;
      }
    }
    if (cleaned.length > 0) {
      words.push(cleaned.slice(0, MAX_WORD_LEN));
    }
  }

  return { words: words.slice(0, MAX_WORDS), elastic };
}

export function swapWordPhase(raw: string): string {
  const { words, elastic } = splitTokenAndElastic(raw);
  if (words.length === 0) return 'A';
  const next = words.slice();
  if (next.length >= 2) {
    const first = next.shift()!;
    next.push(first);
  } else {
    next[0] = next[0].split('').reverse().join('');
  }
  return elastic ? `${next.join(' ')} ${elastic.label}` : next.join(' ');
}

export function flipTokenPolarity(raw: string): string {
  const { words, elastic } = splitTokenAndElastic(raw);
  if (words.length === 0) return 'A';
  const flipped = words.map((w) => w.split('').reverse().join(''));
  return elastic ? `${flipped.join(' ')} ${elastic.label}` : flipped.join(' ');
}

/**
 * Compile full A..Z positional base-8 words into Bit-Board registers.
 * High base-8 places (I..P = 1, Q..X = 2, Y..Z = 3) scale frequency into higher harmonic octaves!
 */
export function compileWaveString(raw: string, boardWidth = 256, boardHeight = 256): CompiledWave {
  const { words: parsedWords, elastic } = splitTokenAndElastic(raw);
  const words = parsedWords.length > 0 ? parsedWords : ['A'];
  const totalWords = words.length;

  const regs: OctalRegister[] = words.map((word, idx) => {
    const counts = [0, 0, 0, 0, 0, 0, 0, 0];
    let sumVal = 0;
    let dir = 0;
    let maxValCount = 0;
    let domVal = 0;
    const valCounts = new Uint8Array(26);

    for (let k = 0; k < word.length; k++) {
      const val = Math.max(0, Math.min(25, word.charCodeAt(k) - 65));
      counts[val & 7]++;
      valCounts[val]++;
      if (valCounts[val] > maxValCount) {
        maxValCount = valCounts[val];
        domVal = val;
      }
      sumVal += val;
      if (k > 0) {
        const prev = Math.max(0, Math.min(25, word.charCodeAt(k - 1) - 65));
        if (val > prev) dir += 1;
        else if (val < prev) dir -= 1;
      }
    }

    const domOct = domVal & 7;
    const place8 = domVal >>> 3;
    const dominance = maxValCount / word.length;
    const slack = (8 - (word.length % 8)) % 8;
    const elasticMod = elastic ? (elastic.val + 1) * elastic.n : 0;

    // Positional base-8 places shift frequency smoothly across harmonic octaves (log-scaled length avoids aliasing on 64..256-letter words)
    const meanVal = Math.round((sumVal * 4) / word.length);
    const lenMod = Math.min(24, Math.round(Math.log2(word.length + 1) * 6));
    const baseFreq =
      16 +
      (meanVal >> 1) +
      place8 * 10 +
      lenMod +
      (elastic ? slack + (elastic.n & 7) : 0);
    const chirp = Math.max(-3, Math.min(3, dir));
    const duty = Math.max(
      44,
      Math.min(212, Math.round(92 + dominance * 100 + (elastic ? ((elasticMod & 15) - 7) * 2 : 0))),
    );

    const angle = totalWords === 1 ? 0 : (idx * 2 * Math.PI) / totalWords + idx * 0.27;
    const radiusOffset =
      totalWords === 1 ? 0 : Math.round(Math.min(boardWidth, boardHeight) * 0.12) + idx * 6;
    const cx = Math.round(boardWidth / 2 + Math.cos(angle) * radiusOffset);
    const cy = Math.round(boardHeight / 2 + Math.sin(angle) * radiusOffset);

    const u = Math.round(Math.cos(angle + 0.35) * baseFreq);
    const v = Math.round(Math.sin(angle + 0.35) * baseFreq);
    const phase = (idx * 53 + domVal * 13 + (elastic ? elastic.val * 7 : 0)) & 255;

    const octWord = wordGroupToOctalBarcode(word).octalString;

    return {
      raw: word,
      idx,
      octWord,
      domVal,
      domOct,
      place8,
      baseFreq,
      chirp,
      duty,
      cx,
      cy,
      u,
      v,
      phase,
      dominance,
      counts,
    };
  });

  return { raw: raw.trim() || 'A', regs, elastic };
}

const _sigInBuf = new Uint8Array(MAX_PACKED_SYMS);
const _sigOutBuf = new Uint8Array(MAX_PACKED_SYMS);
const _sigMeta: WordEvalMeta = { len: 1, mask: 0, slope: 0, halted: false };

export function tokenSignature(raw: string): number {
  const n = packWordGroupToBuf(raw, _sigInBuf, 0, MAX_PACKED_SYMS);
  evaluateWordBuf(_sigInBuf, 0, n, 0, 0, 0, MAX_PACKED_SYMS, _sigOutBuf, 0, _sigMeta);
  return _sigMeta.mask >>> 0;
}

export function signatureDistance(sigA: number, sigB: number): number {
  return popcount32((sigA ^ sigB) >>> 0);
}
