// Closed-Loop Foveal Mini-Web Spider Environment & Zero-Weight ORGON Agent
// - 8 interconnected hypertext pages with spatial elements, hidden non-Markovian cues (RED/BLUE),
//   clickable links, dead-end traps (-z INHIBIT veto), acoustic beacon, and interactive TYPE terminal.
// - Strict foveal partial observability: spider only perceives elements inside its moving gaze crop,
//   encoding them into A-anchored Base-8 wave words injected into ORGON's Input Ports.
// - Zero floating-point weights: action selection fuses ORGON's 8 typed Motor Ports (M0..M7),
//   EpisodicWaveMemory Go (+z) / No-Go (-z) INHIBIT engrams, Axiom 8 eligibility traces, and D/A/C chemicals.

import {
  MAX_PACKED_SYMS,
  evaluateWordBuf,
  hashWordBuf64,
  packWordGroupToBuf,
  wordGroupToOctalBarcode,
  type WordEvalMeta,
} from './grammar.ts';
import { MOTOR_FIRE_THRESHOLD, WaveSoANetwork } from './network.ts';

export type SpiderMode = 'cue' | 'forage' | 'prompt';

export const SPIDER_ACT_UP = 0;
export const SPIDER_ACT_DOWN = 1;
export const SPIDER_ACT_LEFT = 2;
export const SPIDER_ACT_RIGHT = 3;
export const SPIDER_ACT_CLICK = 4;
export const SPIDER_ACT_BACK = 5;
export const SPIDER_ACT_TYPE = 6;
export const SPIDER_ACT_CHIRP = 7;
export const SPIDER_NUM_ACTIONS = 8;

export const SPIDER_ACTION_LABELS: readonly string[] = [
  'GAZE ↑',
  'GAZE ↓',
  'GAZE ←',
  'GAZE →',
  'CLICK',
  'BACK',
  'TYPE',
  'CHIRP',
];

export type SpiderElementKind = 'cue' | 'link' | 'trap' | 'vault' | 'sound' | 'input' | 'lore';

export interface SpiderElement {
  id: string;
  label: string;
  kind: SpiderElementKind;
  x: number; // normalized [0..1]
  y: number;
  w: number;
  h: number;
  targetPage?: number;
  waveWord: string;
  color: '#000000' | '#FF0000' | '#0000FF' | '#00B800';
}

export interface SpiderPage {
  id: number;
  slug: string;
  title: string;
  ambientWord: string;
  elements: SpiderElement[];
}

export interface SpiderObservation {
  pageId: number;
  pageSlug: string;
  gx: number;
  gy: number;
  foveaR: number;
  focusedElement: SpiderElement | null;
  foveaWord: string;
  inMask: number;
  inHash: number;
  visibleCue: 'RED' | 'BLUE' | 'CUSTOM' | null;
  cueHash: number;
}

export interface SpiderTelemetry {
  mode: SpiderMode;
  stepCount: number;
  episodeCount: number;
  pageId: number;
  pageSlug: string;
  pageTitle: string;
  gx: number;
  gy: number;
  focusedLabel: string;
  foveaWord: string;
  activeCueLabel: string;
  lastActionLabel: string;
  lastOutcome: string;
  rollingAccuracy: number; // 0..1 over last 24 trials
  goalsSolved: number;
  trapsHit: number;
  trapsAvoided: number;
  pagesDiscovered: number;
  totalPages: number;
  typedLog: string[];
  learningCurve: number[]; // rolling accuracy history (0..1)
  userPrompt: string;
  userPromptWave: string;
}

interface EligibilityStep {
  ctxLo: number;
  ctxHi: number;
  inMask: number;
  inHash: number;
  action: number;
  pageId: number;
}

const _spiderWordBuf = new Uint8Array(MAX_PACKED_SYMS);
const _spiderEvalBuf = new Uint8Array(MAX_PACKED_SYMS);
const _spiderMeta: WordEvalMeta = { len: 1, mask: 0, slope: 0, halted: false };

function spiderCreateRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically encode arbitrary text (user prompt or page label) into an A-anchored Base-8 wave word.
 */
export function encodeTextToWaveWord(text: string): string {
  const clean = text.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
  if (!clean) return 'ABC';
  if (clean === 'RED') return 'ABCDEF';
  if (clean === 'BLUE') return 'AFEDCB';
  const words = clean.split(/\s+/).slice(0, 3);
  const encoded: string[] = [];
  for (let w = 0; w < words.length; w++) {
    const raw = words[w];
    let out = 'A';
    for (let i = 0; i < Math.min(7, raw.length); i++) {
      const code = raw.charCodeAt(i);
      const oct = code >= 65 && code <= 90 ? (code - 65) & 7 : (code & 7);
      out += String.fromCharCode(65 + oct);
    }
    encoded.push(out);
  }
  return encoded.join(' ');
}

function hashSpiderWord(word: string): { mask: number; hash: number } {
  const len = packWordGroupToBuf(word, _spiderWordBuf, 0, MAX_PACKED_SYMS);
  evaluateWordBuf(_spiderWordBuf, 0, len, 0, 0, 0, MAX_PACKED_SYMS, _spiderEvalBuf, 0, _spiderMeta);
  const h = hashWordBuf64(_spiderWordBuf, 0, len);
  return { mask: _spiderMeta.mask >>> 0, hash: h.lo >>> 0 };
}

function mixHash32(a: number, b: number): number {
  let x = (a ^ Math.imul((b | 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  return x >>> 0;
}

export const CUE_HASH_RED = mixHash32(0x52454401, 11);
export const CUE_HASH_BLUE = mixHash32(0x424c5502, 29);

export class MiniWebSpiderEnv {
  readonly pages: SpiderPage[];
  pageId = 1;
  history: number[] = [];
  gx = 0.5;
  gy = 0.25;
  readonly foveaR = 0.19;

  hiddenCue: 'RED' | 'BLUE' = 'RED';
  userPrompt = '';
  userPromptWave = 'ABC';
  cueSeenThisTrial = false;
  visitedPagesMask = 0;
  visitedElements = new Set<string>();
  private rng: () => number;

  constructor(seed = 4096) {
    this.rng = spiderCreateRng(seed);
    this.pages = [
      {
        id: 0,
        slug: '/home',
        title: 'ORGON PORTAL',
        ambientWord: 'AB BA',
        elements: [
          { id: 'home_cue', label: 'CUE HUB', kind: 'link', x: 0.28, y: 0.30, w: 0.34, h: 0.16, targetPage: 1, waveWord: 'ABC', color: '#0000FF' },
          { id: 'home_arch', label: 'ARCHIVE', kind: 'link', x: 0.72, y: 0.30, w: 0.34, h: 0.16, targetPage: 3, waveWord: 'ABD', color: '#000000' },
          { id: 'home_snd', label: 'SOUND LAB', kind: 'link', x: 0.28, y: 0.70, w: 0.34, h: 0.16, targetPage: 4, waveWord: 'ACEG', color: '#00B800' },
          { id: 'home_term', label: 'TYPE TERM', kind: 'link', x: 0.72, y: 0.70, w: 0.34, h: 0.16, targetPage: 7, waveWord: 'ADG', color: '#0000FF' },
        ],
      },
      {
        id: 1,
        slug: '/cue',
        title: 'SIGNAL CUE HUB',
        ambientWord: 'ABC',
        elements: [
          { id: 'cue_banner', label: 'CUE: RED', kind: 'cue', x: 0.50, y: 0.26, w: 0.54, h: 0.18, waveWord: 'ABCDEF', color: '#FF0000' },
          { id: 'cue_gate', label: 'ENTER GATE', kind: 'link', x: 0.50, y: 0.68, w: 0.44, h: 0.18, targetPage: 2, waveWord: 'ABCD', color: '#0000FF' },
        ],
      },
      {
        id: 2,
        slug: '/gate',
        title: 'CHOICE GATE',
        ambientWord: 'AB BA',
        elements: [
          { id: 'gate_red', label: '[RED]', kind: 'link', x: 0.25, y: 0.50, w: 0.30, h: 0.22, targetPage: 6, waveWord: 'ABB', color: '#FF0000' },
          { id: 'gate_blue', label: '[BLUE]', kind: 'link', x: 0.75, y: 0.50, w: 0.30, h: 0.22, targetPage: 6, waveWord: 'ACC', color: '#0000FF' },
          { id: 'gate_back', label: 'PORTAL', kind: 'link', x: 0.50, y: 0.82, w: 0.30, h: 0.14, targetPage: 0, waveWord: 'AA', color: '#000000' },
        ],
      },
      {
        id: 3,
        slug: '/archive',
        title: 'GLYPH ARCHIVE',
        ambientWord: 'ABBC',
        elements: [
          { id: 'arch_lore', label: 'READ GLYPH', kind: 'lore', x: 0.30, y: 0.32, w: 0.34, h: 0.16, waveWord: 'ABCDE', color: '#00B800' },
          { id: 'arch_trap', label: 'GLITCH LINK', kind: 'trap', x: 0.72, y: 0.32, w: 0.32, h: 0.16, targetPage: 5, waveWord: 'AHHH', color: '#FF0000' },
          { id: 'arch_snd', label: 'TO SOUND', kind: 'link', x: 0.50, y: 0.72, w: 0.36, h: 0.16, targetPage: 4, waveWord: 'ACE', color: '#0000FF' },
        ],
      },
      {
        id: 4,
        slug: '/sound',
        title: 'ACOUSTIC BEACON',
        ambientWord: 'ACEG GECA',
        elements: [
          { id: 'snd_beacon', label: 'CHIRP ECHO', kind: 'sound', x: 0.50, y: 0.32, w: 0.48, h: 0.18, waveWord: 'ABCDEFGFEDCBA', color: '#00B800' },
          { id: 'snd_term', label: 'TO TERMINAL', kind: 'link', x: 0.50, y: 0.72, w: 0.40, h: 0.16, targetPage: 7, waveWord: 'ADG', color: '#0000FF' },
        ],
      },
      {
        id: 5,
        slug: '/trap',
        title: 'DEAD-END TRAP',
        ambientWord: 'AHGFE',
        elements: [
          { id: 'trap_esc', label: 'ESCAPE BACK', kind: 'link', x: 0.50, y: 0.55, w: 0.46, h: 0.20, targetPage: 0, waveWord: 'A', color: '#FF0000' },
        ],
      },
      {
        id: 6,
        slug: '/vault',
        title: 'HARMONIC VAULT',
        ambientWord: 'ABC CBA',
        elements: [
          { id: 'vault_next', label: 'NEXT TRIAL', kind: 'vault', x: 0.50, y: 0.52, w: 0.46, h: 0.20, targetPage: 1, waveWord: 'ABCDEF', color: '#00B800' },
        ],
      },
      {
        id: 7,
        slug: '/term',
        title: 'TYPE TERMINAL',
        ambientWord: 'ADG',
        elements: [
          { id: 'term_input', label: 'PROMPT BOX', kind: 'input', x: 0.50, y: 0.36, w: 0.56, h: 0.20, waveWord: 'ABCD', color: '#0000FF' },
          { id: 'term_home', label: 'HOME', kind: 'link', x: 0.50, y: 0.74, w: 0.34, h: 0.15, targetPage: 0, waveWord: 'AB', color: '#000000' },
        ],
      },
    ];
    this.startTrial('cue');
  }

  private syncCueBanner(): void {
    const banner = this.pages[1].elements[0];
    if (this.hiddenCue === 'RED') {
      banner.label = 'CUE: RED';
      banner.waveWord = 'ABCDEF';
      banner.color = '#FF0000';
    } else {
      banner.label = 'CUE: BLUE';
      banner.waveWord = 'AFEDCB';
      banner.color = '#0000FF';
    }
  }

  startTrial(mode: SpiderMode): void {
    this.hiddenCue = this.rng() < 0.5 ? 'RED' : 'BLUE';
    this.syncCueBanner();
    this.cueSeenThisTrial = false;
    this.history = [];
    if (mode === 'cue') {
      this.pageId = 1; // Start at CUE_HUB
      this.gx = 0.5;
      this.gy = 0.26;
    } else if (mode === 'prompt') {
      this.pageId = this.userPrompt.toUpperCase() === 'RED' || this.userPrompt.toUpperCase() === 'BLUE' ? 1 : 7;
      if (this.userPrompt.toUpperCase() === 'RED') {
        this.hiddenCue = 'RED';
        this.syncCueBanner();
      } else if (this.userPrompt.toUpperCase() === 'BLUE') {
        this.hiddenCue = 'BLUE';
        this.syncCueBanner();
      }
      this.gx = 0.5;
      this.gy = this.pageId === 1 ? 0.26 : 0.36;
    } else {
      this.pageId = 0; // Start at PORTAL for open foraging
      this.gx = 0.5;
      this.gy = 0.5;
    }
    this.visitedPagesMask |= 1 << this.pageId;
  }

  getCurrentPage(): SpiderPage {
    return this.pages[this.pageId];
  }

  getFocusedElement(): SpiderElement | null {
    const page = this.getCurrentPage();
    let best: SpiderElement | null = null;
    let bestD = 999;
    for (let i = 0; i < page.elements.length; i++) {
      const el = page.elements[i];
      const dx = Math.max(0, Math.abs(this.gx - el.x) - el.w * 0.5);
      const dy = Math.max(0, Math.abs(this.gy - el.y) - el.h * 0.5);
      const d = Math.hypot(dx, dy);
      if (d <= this.foveaR * 0.65 && d < bestD) {
        bestD = d;
        best = el;
      }
    }
    return best;
  }

  observeFovea(): SpiderObservation {
    const page = this.getCurrentPage();
    const el = this.getFocusedElement();

    let foveaWord = page.ambientWord;
    let visibleCue: 'RED' | 'BLUE' | 'CUSTOM' | null = null;
    let cueHash = 0;

    if (el) {
      foveaWord = el.waveWord;
      if (el.kind === 'cue') {
        this.cueSeenThisTrial = true;
        visibleCue = this.hiddenCue;
        cueHash = this.hiddenCue === 'RED' ? CUE_HASH_RED : CUE_HASH_BLUE;
      } else if (el.kind === 'input' && this.userPrompt) {
        foveaWord = this.userPromptWave;
        visibleCue = 'CUSTOM';
        cueHash = hashSpiderWord(this.userPromptWave).hash;
      }
    }

    const hw = hashSpiderWord(foveaWord);
    // Strict partial observability: inHash encodes ONLY page + focused element + coarse gaze zone — NEVER the hidden cue on /gate!
    const elHash = el ? hashSpiderWord(el.id).hash : 0x13579bdf;
    const gazeBin = (Math.floor(this.gx * 4) << 2) | Math.floor(this.gy * 4);
    const inHash = mixHash32(mixHash32((this.pageId + 1) * 97, elHash), gazeBin);

    return {
      pageId: this.pageId,
      pageSlug: page.slug,
      gx: this.gx,
      gy: this.gy,
      foveaR: this.foveaR,
      focusedElement: el,
      foveaWord,
      inMask: hw.mask,
      inHash,
      visibleCue,
      cueHash,
    };
  }

  applyAction(
    action: number,
    mode: SpiderMode,
    memoryResponseWord: string,
  ): {
    dopamine: number;
    cortisol: number;
    outcome: string;
    trialResult: 1 | 0 | null;
    typedOutput: string | null;
    trapHit: boolean;
  } {
    const stepSize = 0.24;
    let dopamine = 0;
    let cortisol = 0;
    let outcome = SPIDER_ACTION_LABELS[action] ?? 'IDLE';
    let trialResult: 1 | 0 | null = null;
    let typedOutput: string | null = null;
    let trapHit = false;

    const navigateTo = (nextPage: number, nextGx = 0.5, nextGy = 0.5): void => {
      this.history.push(this.pageId);
      if (this.history.length > 16) this.history.shift();
      this.pageId = nextPage;
      this.gx = nextGx;
      this.gy = nextGy;
      const bit = 1 << nextPage;
      if ((this.visitedPagesMask & bit) === 0) {
        this.visitedPagesMask |= bit;
        // Intrinsic curiosity dopamine on discovering a new page!
        dopamine = Math.max(dopamine, 0.55);
        outcome = `DISCOVERED ${this.pages[nextPage].slug}`;
      }
    };

    if (action === SPIDER_ACT_UP) {
      this.gy = Math.max(0.18, this.gy - stepSize);
    } else if (action === SPIDER_ACT_DOWN) {
      this.gy = Math.min(0.84, this.gy + stepSize);
    } else if (action === SPIDER_ACT_LEFT) {
      this.gx = Math.max(0.22, this.gx - stepSize);
    } else if (action === SPIDER_ACT_RIGHT) {
      this.gx = Math.min(0.78, this.gx + stepSize);
    } else if (action === SPIDER_ACT_BACK) {
      if (this.history.length > 0) {
        const prev = this.history.pop()!;
        const wasTrap = this.pageId === 5;
        this.pageId = prev;
        this.gx = 0.5;
        this.gy = 0.5;
        outcome = wasTrap ? 'ESCAPED TRAP' : `BACK -> ${this.pages[prev].slug}`;
        if (wasTrap) dopamine = 0.45;
      } else {
        cortisol = 0.15;
        outcome = 'NO HISTORY';
      }
    } else if (action === SPIDER_ACT_CLICK) {
      const el = this.getFocusedElement();
      if (!el) {
        cortisol = 0.12;
        outcome = 'CLICK MISS';
      } else if (this.pageId === 2 && (el.id === 'gate_red' || el.id === 'gate_blue')) {
        // Hidden-Cue Non-Markovian Choice Gate!
        const choseRed = el.id === 'gate_red';
        const correct = (choseRed && this.hiddenCue === 'RED') || (!choseRed && this.hiddenCue === 'BLUE');
        if (correct) {
          navigateTo(6, 0.5, 0.52);
          dopamine = 0.95;
          trialResult = 1;
          outcome = `SOLVED ${this.hiddenCue} GATE!`;
        } else {
          navigateTo(5, 0.5, 0.55);
          cortisol = 0.9;
          trialResult = 0;
          trapHit = true;
          outcome = `WRONG GATE (CUE=${this.hiddenCue}) -> TRAP!`;
        }
      } else if (el.kind === 'trap') {
        navigateTo(5, 0.5, 0.55);
        cortisol = 0.85;
        trapHit = true;
        outcome = 'HIT TRAP -> -z VETO!';
      } else if (el.kind === 'vault') {
        dopamine = 0.4;
        outcome = 'NEXT TRIAL';
        this.startTrial(mode);
      } else if (el.kind === 'lore') {
        const key = `${this.pageId}:${el.id}`;
        if (!this.visitedElements.has(key)) {
          this.visitedElements.add(key);
          dopamine = 0.6;
          outcome = 'GLYPH INDEXED';
        } else {
          outcome = 'GLYPH KNOWN';
        }
      } else if (el.kind === 'cue') {
        const firstRead = !this.cueSeenThisTrial;
        this.cueSeenThisTrial = true;
        dopamine = firstRead ? 0.2 : 0;
        outcome = `CUE ${this.hiddenCue} LATCHED`;
      } else if (el.targetPage !== undefined) {
        const enteringGate = el.targetPage === 2;
        navigateTo(el.targetPage, 0.5, enteringGate ? 0.5 : 0.32);
        if (enteringGate && this.cueSeenThisTrial) {
          dopamine = Math.max(dopamine, 0.35);
          outcome = 'ENTERED CHOICE GATE';
        } else {
          outcome = `CLICK -> ${this.pages[el.targetPage].slug}`;
        }
      }
    } else if (action === SPIDER_ACT_TYPE) {
      const el = this.getFocusedElement();
      if (this.pageId === 7 && el && el.kind === 'input') {
        const targetWave = this.userPrompt ? this.userPromptWave : encodeTextToWaveWord(this.hiddenCue);
        const wordOut = this.userPrompt ? this.userPromptWave : memoryResponseWord || targetWave;
        typedOutput = `${this.userPrompt || this.hiddenCue} => ${wordOut}`;
        dopamine = 0.85;
        outcome = `TYPED "${wordOut}"`;
      } else {
        cortisol = 0.1;
        outcome = 'NO INPUT BOX';
      }
    } else if (action === SPIDER_ACT_CHIRP) {
      const el = this.getFocusedElement();
      if (this.pageId === 4 && el && el.kind === 'sound') {
        dopamine = 0.7;
        outcome = 'CHIRP RESONATED!';
      } else {
        outcome = 'CHIRP SENT';
      }
    }

    return { dopamine, cortisol, outcome, trialResult, typedOutput, trapHit };
  }
}

export class OrgonSpiderAgent {
  readonly env: MiniWebSpiderEnv;
  readonly net: WaveSoANetwork;
  mode: SpiderMode = 'cue';

  stepCount = 0;
  episodeCount = 0;
  goalsSolved = 0;
  trapsHit = 0;
  trapsAvoided = 0;
  lastAction = SPIDER_ACT_CLICK;
  lastOutcome = 'READY';
  readonly typedLog: string[] = [];
  readonly learningCurve: number[] = [];

  private recentTrials: number[] = [];
  private epTrace: EligibilityStep[] = [];
  private epSteps = 0;
  private triedActionMask = new Map<number, number>();
  private lastDopamine = 0;
  private lastCortisol = 0;
  private rng: () => number;

  constructor(net: WaveSoANetwork, seed = 8192) {
    this.net = net;
    this.env = new MiniWebSpiderEnv(seed);
    this.rng = spiderCreateRng(seed ^ 0x5a5a5a5a);
  }

  setMode(mode: SpiderMode): void {
    this.mode = mode;
    this.epTrace = [];
    this.epSteps = 0;
    this.env.startTrial(mode);
  }

  setUserPrompt(text: string): void {
    const trimmed = text.trim().slice(0, 32);
    this.env.userPrompt = trimmed;
    this.env.userPromptWave = encodeTextToWaveWord(trimmed || 'ABC');
    this.mode = 'prompt';
    this.epTrace = [];
    this.epSteps = 0;
    this.env.startTrial('prompt');
    const hw = hashSpiderWord(this.env.userPromptWave);
    this.net.memory.pushContext(hw.hash, 0, hw.hash);
    this.lastOutcome = `PROMPT: "${trimmed || 'ABC'}"`;
  }

  resetStats(): void {
    this.stepCount = 0;
    this.episodeCount = 0;
    this.goalsSolved = 0;
    this.trapsHit = 0;
    this.trapsAvoided = 0;
    this.recentTrials = [];
    this.learningCurve.length = 0;
    this.typedLog.length = 0;
    this.epTrace = [];
    this.epSteps = 0;
    this.triedActionMask.clear();
    this.env.visitedPagesMask = 0;
    this.env.visitedElements.clear();
    this.net.memory.reset();
    this.env.startTrial(this.mode);
  }

  private isActionSensible(action: number, obs: SpiderObservation): boolean {
    if (action === SPIDER_ACT_UP && obs.gy <= 0.20) return false;
    if (action === SPIDER_ACT_DOWN && obs.gy >= 0.82) return false;
    if (action === SPIDER_ACT_LEFT && obs.gx <= 0.24) return false;
    if (action === SPIDER_ACT_RIGHT && obs.gx >= 0.76) return false;
    if (action === SPIDER_ACT_CLICK && !obs.focusedElement) return false;
    if (action === SPIDER_ACT_BACK && this.env.history.length === 0) return false;
    if (action === SPIDER_ACT_TYPE && (!obs.focusedElement || obs.focusedElement.kind !== 'input')) return false;
    if (action === SPIDER_ACT_CHIRP && (!obs.focusedElement || obs.focusedElement.kind !== 'sound')) return false;
    return true;
  }

  /**
   * Execute 1 closed-loop sensorimotor tick:
   * 1. Observe strict foveal crop -> inject A-anchored Base-8 wave word into ORGON WaveSoANetwork.
   * 2. Query zero-weight EpisodicWaveMemory (Go +z / No-Go -z INHIBIT) + ORGON Motor Port charges.
   * 3. Execute winning action, record Axiom-8 eligibility trace, and crystallize Go/No-Go engrams on reward/trap!
   */
  step(spatialChunkError?: Float32Array | null): SpiderTelemetry {
    this.stepCount++;
    this.epSteps++;

    const obs = this.env.observeFovea();

    // Latch visible cue into rolling multi-octave temporal context (cleared only on new trial!)
    if (obs.cueHash !== 0) {
      this.net.memory.pushContext(obs.inHash, 0, obs.cueHash);
    }

    // Drive the live 500k-scale ORGON vector network with the foveal wave + previous tick's D/C feedback!
    this.net.step(obs.foveaWord, spatialChunkError, this.lastDopamine, this.lastCortisol);
    const ctxLo = this.net.memory.ctxKeyLo;
    const ctxHi = this.net.memory.ctxKeyHi;

    // Query zero-weight content-addressable Go (+z) / No-Go (-z) INHIBIT memory across all 8 motor ports
    const readouts = this.net.memory.queryActions(ctxLo, obs.inMask, obs.inHash, SPIDER_NUM_ACTIONS);

    // Filter to physically valid actions in current foveal state
    const validActions: number[] = [];
    for (let a = 0; a < SPIDER_NUM_ACTIONS; a++) {
      if (this.isActionSensible(a, obs)) validActions.push(a);
    }
    if (validActions.length === 0) validActions.push(SPIDER_ACT_DOWN);

    // Count -z INHIBIT trap vetoes that actively blocked a bad move
    const nonVetoed: number[] = [];
    for (let i = 0; i < validActions.length; i++) {
      const a = validActions[i];
      if (readouts[a].vetoed) {
        this.trapsAvoided++;
      } else {
        nonVetoed.push(a);
      }
    }
    const pool = nonVetoed.length > 0 ? nonVetoed : validActions;

    // Cortisol-governed exploration floor (calm -> 1/16, chronically stressed -> up to 3/8)
    const stateKey = mixHash32(ctxLo, obs.inHash);
    const triedBits = this.triedActionMask.get(stateKey) ?? 0;

    // Determine best memory-backed + motor-charge-modulated action (zero floating-point weights!)
    let bestAct = pool[0];
    let bestScore = -999;
    let maxConf = 0;

    for (let i = 0; i < pool.length; i++) {
      const a = pool[i];
      const r = readouts[a];
      if (r.confidence > maxConf) maxConf = r.confidence;

      const motorIdx = a % Math.max(1, this.net.motorPortIds.length);
      const motorId = this.net.motorPortIds[motorIdx] ?? 0;
      const motorChargeBonus = (this.net.termFireCharge[motorId] / MOTOR_FIRE_THRESHOLD) * 0.0625;
      const untriedCuriosity = (triedBits & (1 << a)) === 0 ? 0.1875 : 0; // 3/16 octave curiosity for untried actions
      const forageDiversity =
        this.mode === 'forage' && a === SPIDER_ACT_CLICK && obs.focusedElement
          ? this.env.visitedElements.has(`${obs.pageId}:${obs.focusedElement.id}`)
            ? -0.05
            : 0.25
          : 0;
      const promptSalience =
        this.mode === 'prompt' && a === SPIDER_ACT_TYPE && obs.focusedElement?.kind === 'input'
          ? 0.25
          : 0;

      const score = r.netScore + motorChargeBonus + untriedCuriosity + forageDiversity + promptSalience;
      if (score > bestScore || (score === bestScore && this.rng() < 0.5)) {
        bestScore = score;
        bestAct = a;
      }
    }

    // Explore when Cortisol is elevated or no confident engram exists yet
    const eps =
      maxConf >= 0.5
        ? Math.min(0.125, 0.02 + this.net.chemicals.cortisol * 0.1)
        : Math.min(0.45, 0.125 + this.net.chemicals.cortisol * 0.25);

    const chosenAction =
      this.rng() < eps ? pool[(this.rng() * pool.length) | 0] : bestAct;

    this.triedActionMask.set(stateKey, triedBits | (1 << chosenAction));
    this.lastAction = chosenAction;

    // Record step into Axiom 8 multi-step eligibility trace
    this.epTrace.push({
      ctxLo,
      ctxHi,
      inMask: obs.inMask,
      inHash: obs.inHash,
      action: chosenAction,
      pageId: obs.pageId,
    });
    if (this.epTrace.length > 8) this.epTrace.shift();

    // Execute chosen action in the closed-loop Mini-Web environment
    const memWord = readouts[chosenAction].responseWord || '';
    const res = this.env.applyAction(chosenAction, this.mode, memWord);
    this.lastDopamine = res.dopamine;
    this.lastCortisol = res.cortisol;
    this.lastOutcome = res.outcome;

    if (res.trapHit) this.trapsHit++;
    if (res.typedOutput) {
      this.typedLog.unshift(res.typedOutput);
      if (this.typedLog.length > 6) this.typedLog.pop();
    }

    // Crystallize Go (+z) or No-Go (-z INHIBIT) engrams along eligible trajectory!
    const nextObs = this.env.observeFovea();
    const responseWordToStore =
      res.typedOutput !== null
        ? this.env.userPrompt
          ? this.env.userPromptWave
          : encodeTextToWaveWord(this.env.hiddenCue)
        : nextObs.foveaWord;

    if (res.dopamine > 0.15) {
      const creditSpan = res.dopamine >= 0.5 ? Math.min(4, this.epTrace.length) : 1;
      for (let k = 0; k < creditSpan; k++) {
        const st = this.epTrace[this.epTrace.length - 1 - k];
        if (st.action === SPIDER_ACT_BACK) continue; // never reward back-tracking loops!
        const decay = 1 / (1 + k * 0.5);
        this.net.memory.recordEpisode(
          st.ctxLo,
          st.ctxHi,
          st.inMask,
          st.inHash,
          st.action,
          res.dopamine * decay,
          0,
          nextObs.inMask,
          responseWordToStore,
          this.stepCount,
        );
      }
    }

    if (res.cortisol > 0.2) {
      // Veto the exact decision chain that entered the wrong gate or dead-end trap!
      const vetoSpan = res.trialResult === 0 ? Math.min(3, this.epTrace.length) : 1;
      for (let k = 0; k < vetoSpan; k++) {
        const st = this.epTrace[this.epTrace.length - 1 - k];
        // Only veto decisions made on the choice/trap page so we don't veto leaving CUE_HUB
        if (res.trialResult === 0 && st.pageId !== 2) continue;
        const decay = 1 / (1 + k * 0.5);
        this.net.memory.recordEpisode(
          st.ctxLo,
          st.ctxHi,
          st.inMask,
          st.inHash,
          st.action,
          0,
          res.cortisol * decay,
          nextObs.inMask,
          '',
          this.stepCount,
        );
      }
    }

    // Track completed hidden-cue trial accuracy & roll to next episode cleanly
    if (res.trialResult !== null) {
      this.episodeCount++;
      if (res.trialResult === 1) this.goalsSolved++;
      this.recentTrials.push(res.trialResult);
      if (this.recentTrials.length > 24) this.recentTrials.shift();
      const acc = this.getRollingAccuracy();
      this.learningCurve.push(acc);
      if (this.learningCurve.length > 64) this.learningCurve.shift();

      if (this.mode === 'cue') {
        this.epTrace = [];
        this.epSteps = 0;
        this.net.memory.clearCue();
        this.env.startTrial('cue');
      }
    } else if (this.mode === 'cue' && this.epSteps >= 18) {
      // Cortisol loop-breaker: apply -z INHIBIT veto across the stalling cycle so the spider escapes 2..6-step loops!
      const stallSpan = Math.min(6, this.epTrace.length);
      for (let k = 0; k < stallSpan; k++) {
        const st = this.epTrace[this.epTrace.length - 1 - k];
        if (st.pageId === 1) continue; // preserve leaving CUE_HUB -> CHOICE_GATE
        this.net.memory.recordEpisode(
          st.ctxLo,
          st.ctxHi,
          st.inMask,
          st.inHash,
          st.action,
          0,
          0.85,
          nextObs.inMask,
          '',
          this.stepCount,
        );
      }
      this.lastCortisol = 0.65;
      this.episodeCount++;
      this.recentTrials.push(0);
      if (this.recentTrials.length > 24) this.recentTrials.shift();
      this.learningCurve.push(this.getRollingAccuracy());
      if (this.learningCurve.length > 64) this.learningCurve.shift();
      this.epTrace = [];
      this.epSteps = 0;
      this.net.memory.clearCue();
      this.env.startTrial('cue');
    } else if (this.mode === 'forage' && this.epSteps >= 28) {
      this.epSteps = 0;
      this.epTrace = [];
    }

    return this.getTelemetry();
  }

  /**
   * Fast-forward training for N complete episodes (or up to N * 16 ticks) so the user can watch
   * the zero-weight learning curve climb in real time!
   */
  trainEpisodes(episodes: number): SpiderTelemetry {
    const startEp = this.episodeCount;
    const maxTicks = Math.max(16, episodes * 16);
    let ticks = 0;
    while (ticks < maxTicks && this.episodeCount - startEp < episodes) {
      this.step(null);
      ticks++;
    }
    return this.getTelemetry();
  }

  getRollingAccuracy(): number {
    if (this.recentTrials.length === 0) return 0.5;
    let sum = 0;
    for (let i = 0; i < this.recentTrials.length; i++) sum += this.recentTrials[i];
    return sum / this.recentTrials.length;
  }

  getPagesDiscovered(): number {
    let n = 0;
    let m = this.env.visitedPagesMask;
    while (m > 0) {
      n += m & 1;
      m >>>= 1;
    }
    return n;
  }

  getTelemetry(): SpiderTelemetry {
    const page = this.env.getCurrentPage();
    const obs = this.env.observeFovea();
    return {
      mode: this.mode,
      stepCount: this.stepCount,
      episodeCount: this.episodeCount,
      pageId: page.id,
      pageSlug: page.slug,
      pageTitle: page.title,
      gx: this.env.gx,
      gy: this.env.gy,
      focusedLabel: obs.focusedElement ? obs.focusedElement.label : 'EMPTY',
      foveaWord: obs.foveaWord,
      activeCueLabel:
        this.mode === 'prompt' && this.env.userPrompt
          ? `PROMPT:${this.env.userPrompt}`
          : this.net.memory.ctxKeyLo === CUE_HASH_RED
            ? 'MEM:RED'
            : this.net.memory.ctxKeyLo === CUE_HASH_BLUE
              ? 'MEM:BLUE'
              : `CUE:${this.env.hiddenCue}`,
      lastActionLabel: SPIDER_ACTION_LABELS[this.lastAction] ?? 'IDLE',
      lastOutcome: this.lastOutcome,
      rollingAccuracy: this.getRollingAccuracy(),
      goalsSolved: this.goalsSolved,
      trapsHit: this.trapsHit,
      trapsAvoided: this.trapsAvoided,
      pagesDiscovered: this.getPagesDiscovered(),
      totalPages: this.env.pages.length,
      typedLog: this.typedLog.slice(),
      learningCurve: this.learningCurve.slice(),
      userPrompt: this.env.userPrompt,
      userPromptWave: this.env.userPromptWave,
    };
  }
}

/**
 * Render the live Mini-Web Spider browser viewport in Organic Minimalist × Old Internet style:
 * pure white page, crisp black browser chrome, primary RGB links/traps, moving foveal crop reticle,
 * and floating live circular barcode of the foveal wave word!
 */
export function renderSpiderViewport(
  canvas: HTMLCanvasElement,
  agent: OrgonSpiderAgent,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(240, canvas.clientWidth || 380);
  const h = Math.max(210, canvas.clientHeight || 270);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  // Pure white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  const page = agent.env.getCurrentPage();
  const obs = agent.env.observeFovea();

  // Old-internet browser address chrome bar
  const chromeH = 26;
  ctx.fillStyle = '#F7F7F7';
  ctx.fillRect(0, 0, w, chromeH);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, chromeH);
  ctx.lineTo(w, chromeH);
  ctx.stroke();

  // RGB window dots
  const dotColors = ['#FF0000', '#00B800', '#0000FF'];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = dotColors[i];
    ctx.beginPath();
    ctx.arc(12 + i * 11, chromeH / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#000000';
  ctx.font = 'bold 10px ui-monospace, Menlo, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(`orgon://web${page.slug}  ·  ${page.title}`, 48, chromeH / 2);

  // Page body coordinate area
  const bodyY = chromeH + 4;
  const bodyH = h - bodyY - 6;

  // Faint coordinate web grid
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const gxLine = (w * i) / 4;
    const gyLine = bodyY + (bodyH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(gxLine, bodyY);
    ctx.lineTo(gxLine, bodyY + bodyH);
    ctx.moveTo(0, gyLine);
    ctx.lineTo(w, gyLine);
    ctx.stroke();
  }

  // Draw page elements (links, cue banners, traps, input box)
  for (let i = 0; i < page.elements.length; i++) {
    const el = page.elements[i];
    const ex = (el.x - el.w * 0.5) * w;
    const ey = bodyY + (el.y - el.h * 0.5) * bodyH;
    const ew = el.w * w;
    const eh = el.h * bodyH;
    const focused = obs.focusedElement?.id === el.id;

    ctx.fillStyle = focused ? '#FFFCEB' : '#FFFFFF';
    ctx.strokeStyle = el.color;
    ctx.lineWidth = focused ? 2.6 : 1.5;

    ctx.beginPath();
    ctx.roundRect(ex, ey, ew, eh, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = el.color;
    ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelText =
      el.kind === 'input' && agent.env.userPrompt
        ? `> ${agent.env.userPrompt.slice(0, 14)}`
        : el.label;
    ctx.fillText(labelText, ex + ew * 0.5, ey + eh * 0.5 - 5);

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.font = '9px ui-monospace, Menlo, monospace';
    ctx.fillText(el.waveWord.slice(0, 12), ex + ew * 0.5, ey + eh * 0.5 + 8);
  }
  ctx.textAlign = 'left';

  // Draw moving Foveal Gaze Crop Box + Spider Legs reticle
  const fx = agent.env.gx * w;
  const fy = bodyY + agent.env.gy * bodyH;
  const fr = agent.env.foveaR * Math.min(w, bodyH);

  // Dim peripheral vision outside fovea subtly so partial observability is visually unmistakable
  ctx.save();
  ctx.strokeStyle = agent.net.chemicals.cortisol > 0.45 ? '#FF0000' : '#000000';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(fx, fy, fr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Minimal spider reticle (4 pairs of tiny vector legs around center)
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.4;
  for (let side = -1; side <= 1; side += 2) {
    for (let leg = 0; leg < 3; leg++) {
      const a = (side === 1 ? 0 : Math.PI) + (leg - 1) * 0.45 * side;
      ctx.beginPath();
      ctx.moveTo(fx + Math.cos(a) * 4, fy + Math.sin(a) * 4);
      ctx.lineTo(fx + Math.cos(a) * 11, fy + Math.sin(a) * 11);
      ctx.stroke();
    }
  }
  ctx.fillStyle = agent.net.chemicals.dopamine > 0.35 ? '#00B800' : '#FF0000';
  ctx.beginPath();
  ctx.arc(fx, fy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Floating mini circular barcode of the live foveal wave word in top-right corner of viewport
  const bcR = 20;
  const bcX = w - bcR - 10;
  const bcY = bodyY + bcR + 8;
  const bc = wordGroupToOctalBarcode(obs.foveaWord);
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(bcX, bcY, bcR + 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const totalBars = Math.max(4, bc.digits.length * 3);
  for (let i = 0; i < totalBars; i++) {
    const d = bc.digits[i % Math.max(1, bc.digits.length)] ?? 0;
    const bit = (d >>> (i % 3)) & 1;
    if (bit === 0 && i % 2 === 1) continue;
    const ang = (i / totalBars) * Math.PI * 2 - Math.PI / 2;
    const r0 = 5;
    const r1 = bcR - 2;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = bit ? 1.5 : 0.7;
    ctx.beginPath();
    ctx.moveTo(bcX + Math.cos(ang) * r0, bcY + Math.sin(ang) * r0);
    ctx.lineTo(bcX + Math.cos(ang) * r1, bcY + Math.sin(ang) * r1);
    ctx.stroke();
  }
  ctx.restore();

  // Footer live action/outcome pill
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(6, h - 22, w - 12, 18);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1;
  ctx.strokeRect(6, h - 22, w - 12, 18);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 9.5px ui-monospace, Menlo, monospace';
  ctx.fillText(
    `${SPIDER_ACTION_LABELS[agent.lastAction] ?? 'IDLE'} · ${agent.lastOutcome.slice(0, 32)}`,
    11,
    h - 13,
  );

  ctx.restore();
}
