import assert from 'node:assert/strict';
import test from 'node:test';

import { BitBoardEngine } from '../src/bitboard.ts';
import {
  DIR_B,
  DIR_L,
  DIR_R,
  OP_APP,
  OP_DUP,
  OP_NEW,
  OP_ROT,
  applyOperator,
  compileWaveString,
  computeRelativeSurprise,
  evaluatePackedWordGroup,
  evaluateWordBuf,
  flipTokenPolarity,
  inhibit32,
  packGenome,
  packWordGroup,
  packWordGroupToBuf,
  popcount32,
  swapWordPhase,
  synthesizeDirectedOperator,
  unpackGenome,
  unpackWordGroup,
  unpackWordGroupFromBuf,
  type Operator,
} from '../src/grammar.ts';
import {
  CONSOLIDATION_THRESHOLD,
  DEFAULT_SNAP_RADIUS,
  FLAG_ALIVE,
  FLAG_LOCKED,
  FLAG_PERMANENT,
  LAYER_COUNT,
  LAYER_MAX,
  LAYER_MIN,
  OCTAVE,
  ROLE_INPUT_PORT,
  ROLE_MOTOR_PORT,
  WaveSoANetwork,
  localOctaveForDepth,
  maxLenForDepth,
  portArcSpacing,
  speedStrideForDepth,
} from '../src/network.ts';

test('4-bit operator nibble codec round-trips up to 16 operators cleanly', () => {
  const ops: Operator[] = [
    { op: OP_APP, dir: DIR_L },
    { op: OP_APP, dir: DIR_R },
    { op: OP_DUP, dir: DIR_R },
    { op: OP_NEW, dir: DIR_L },
    { op: OP_ROT, dir: DIR_B },
    { op: OP_DUP, dir: DIR_B },
    { op: OP_ROT, dir: DIR_L },
    { op: OP_ROT, dir: DIR_R },
    { op: OP_NEW, dir: DIR_R },
    { op: OP_APP, dir: DIR_B },
  ];

  const packed = packGenome(ops);
  assert.equal(packed.len, ops.length);
  assert.deepEqual(unpackGenome(packed.lo, packed.hi, packed.len), ops);
});

test('all 4 chiral operators match exact specification examples', () => {
  assert.deepEqual(applyOperator(['ABC'], { op: OP_APP, dir: DIR_L }), ['BABC']);
  assert.deepEqual(applyOperator(['ABC'], { op: OP_APP, dir: DIR_R }), ['ABCD']);
  assert.deepEqual(applyOperator(['ABC'], { op: OP_APP, dir: DIR_B }), ['BABCD']);

  assert.deepEqual(applyOperator(['AB'], { op: OP_DUP, dir: DIR_L }), ['AAB']);
  assert.deepEqual(applyOperator(['AB'], { op: OP_DUP, dir: DIR_R }), ['ABB']);
  assert.deepEqual(applyOperator(['AB'], { op: OP_DUP, dir: DIR_B }), ['AABB']);

  assert.deepEqual(applyOperator(['ABC'], { op: OP_NEW, dir: DIR_L }), ['A', 'ABC']);
  assert.deepEqual(applyOperator(['ABC'], { op: OP_NEW, dir: DIR_R }), ['ABC', 'A']);

  assert.deepEqual(applyOperator(['ABC'], { op: OP_ROT, dir: DIR_L }), ['BCA']);
  assert.deepEqual(applyOperator(['ABC'], { op: OP_ROT, dir: DIR_R }), ['CAB']);
  assert.deepEqual(applyOperator(['ABC'], { op: OP_ROT, dir: DIR_B }), ['CBA']);

  // Multi-word OP_ROT acts strictly inside leftmost (L), rightmost (R), or BOTH outermost words (B), never swapping word order!
  assert.deepEqual(applyOperator(['ABC', 'XYZ', 'DEF'], { op: OP_ROT, dir: DIR_L }), ['BCA', 'XYZ', 'DEF']);
  assert.deepEqual(applyOperator(['ABC', 'XYZ', 'DEF'], { op: OP_ROT, dir: DIR_R }), ['ABC', 'XYZ', 'FDE']);
  assert.deepEqual(applyOperator(['ABC', 'XYZ', 'DEF'], { op: OP_ROT, dir: DIR_B }), ['CBA', 'XYZ', 'FED']);

  // Buffer evaluator matches string evaluator identically on multi-word ROT(B)
  const bIn = new Uint8Array(64);
  const bOut = new Uint8Array(64);
  const bMeta = { len: 1, mask: 0, slope: 0, halted: false };
  const inL = packWordGroupToBuf('ABC XYZ DEF', bIn, 0, 64);
  const rotB = packGenome([{ op: OP_ROT, dir: DIR_B }]);
  evaluateWordBuf(bIn, 0, inL, rotB.lo, rotB.hi, rotB.len, 64, bOut, 0, bMeta);
  assert.equal(unpackWordGroupFromBuf(bOut, 0, bMeta.len), 'CBA XYZ FED');
});

test('zero-allocation 64-bit packed word-group codec & stopping conditions work accurately', () => {
  const packed = packWordGroup('ABC CBA');
  assert.equal(unpackWordGroup(packed.lo, packed.hi, packed.len), 'ABC CBA');

  // Seed 'A' + APP(R) + APP(R) -> 'ABC', halts when hitting depth maxLen=3
  const gen = packGenome([
    { op: OP_APP, dir: DIR_R },
    { op: OP_APP, dir: DIR_R },
    { op: OP_APP, dir: DIR_R },
  ]);
  const out = { lo: 0, hi: 0, len: 1, mask: 0, slope: 0, halted: false };
  evaluatePackedWordGroup(0, 0, 1, gen.lo, gen.hi, gen.len, 3, out);
  assert.equal(unpackWordGroup(out.lo, out.hi, out.len), 'ABC');
  assert.equal(out.halted, true);
  assert.ok(out.slope > 0);
});

test('Pure Option B INHIBIT(A, B) = A & ~B is functionally complete and silences exact predictions', () => {
  const ALL_ONES = 0xffffffff;
  const a = 0x0f0f3355;
  const b = 0x00ff5533;

  // Functional completeness: NOT(b) = INH(1, b), AND(a, b) = INH(a, NOT(b))
  const notB = inhibit32(ALL_ONES, b);
  assert.equal(notB, (~b) >>> 0);
  const andAB = inhibit32(a, notB);
  assert.equal(andAB, (a & b) >>> 0);

  // Exact prediction -> complete silence (0 surprise bits!)
  assert.equal(inhibit32(a, a), 0);
  assert.equal(popcount32(inhibit32(a, a)), 0);
});

test('continuous symmetric ±64 depth gradient slows signal speed and expands max length monotonically by octave', () => {
  assert.equal(LAYER_MIN, -64);
  assert.equal(LAYER_MAX, 64);
  assert.equal(LAYER_COUNT, 129);
  assert.equal(speedStrideForDepth(0), 1);
  assert.ok(speedStrideForDepth(64) > speedStrideForDepth(0));
  assert.equal(speedStrideForDepth(-64), speedStrideForDepth(64));
  // Principle I exact Base-8 octave word horizon: Layer 0 = 8, Octave 1 (z=±8) = 16, ..., ±64 = 64
  assert.equal(maxLenForDepth(0), 8);
  assert.equal(maxLenForDepth(8), 16);
  assert.equal(maxLenForDepth(64), 64);
  assert.equal(maxLenForDepth(-64), 64);
  for (let z = 1; z <= 64; z++) {
    assert.ok(speedStrideForDepth(z) >= speedStrideForDepth(z - 1));
    assert.ok(maxLenForDepth(z) >= maxLenForDepth(z - 1));
    assert.equal(speedStrideForDepth(-z), speedStrideForDepth(z));
    assert.equal(maxLenForDepth(-z), maxLenForDepth(z));
  }
});

test('1-bit Error Bit-Board satisfies Error = World ^ Motor and signed split identity', () => {
  const board = new BitBoardEngine(256, 256, 8, 8);
  board.synthesizePlane(board.world, 'ABC CBA A.3', 'radial', 'XOR', 0);
  board.synthesizePlane(board.motor, 'AAABC CBBBA D.2', 'radial', 'XOR', 0);

  const metrics = board.computeError();
  assert.equal(metrics.bytesPerPlane, 8192);
  assert.equal(swapWordPhase('ABC CBA A.3'), 'CBA ABC A.3');
  assert.equal(flipTokenPolarity('ABC CBA A.3'), 'CBA ABC A.3');
  assert.equal(compileWaveString('ABC CBA A.3').elastic?.label, 'A.3');

  for (let i = 0; i < board.wordCount; i++) {
    assert.equal(((board.ePlus[i] | board.eMinus[i]) >>> 0), board.error[i]);
    assert.equal(((board.ePlus[i] & board.eMinus[i]) >>> 0), 0);
  }
});

test('524k-slot Circle-Ring SoA network grows outward, snaps into convergent hubs, and fast-forwards cleanly', () => {
  const net = new WaveSoANetwork({
    maxNodes: 524_288,
    portLayout: 'circle',
    portCount: 16,
    snapRadius: 0.03,
    activeBudget: 4000,
    growthPerTick: 10,
    seed: 77,
  });

  // Verify 16 aligned Circle-Ring ports (8 Input, 8 Motor) at radius ~0.125 around (0.5, 0.5)
  assert.equal(net.inputPortIds.length, 8);
  assert.equal(net.motorPortIds.length, 8);
  for (const pid of net.inputPortIds) {
    assert.equal(net.termRole[pid], ROLE_INPUT_PORT);
    const r = Math.hypot(net.termX[pid] - 0.5, net.termY[pid] - 0.5);
    assert.ok(Math.abs(r - 0.125) < 0.002);
  }
  for (const mid of net.motorPortIds) {
    assert.equal(net.termRole[mid], ROLE_MOTOR_PORT);
  }

  // Grow 25,000 outward dendritic branches rapidly in SoA TypedArrays
  const added = net.growBurst(25_000, 'ABC CBA A.3');
  assert.equal(added, 25_000);
  assert.ok(net.branchCount > 25_000);
  assert.ok(net.convergentHubs > 100, `Expected convergent fan-in hubs (got ${net.convergentHubs})`);
  assert.ok(net.snappedCount > 100, `Expected spatial snap fusions (got ${net.snappedCount})`);

  // Headless fast-forward catch-up burst (simulating PWA reopen!)
  const catchRes = net.runCatchUp(40, 'ABC CBA A.3');
  assert.equal(catchRes.ticksRun, 40);
  assert.ok(catchRes.stats.activeBranches > 0);
  assert.equal(catchRes.stats.depthProfile.length, LAYER_COUNT);

  // Binary snapshot export check
  const snap = net.exportSnapshot();
  assert.ok(snap.byteLength > 1024);
  const magic = new DataView(snap.buffer).getUint32(0, true);
  assert.equal(magic, 0x57435055);
});

import {
  encodeRatiosToWaveWord,
  encodeWaveformToWaveWord,
  sampleWaveformProbe,
} from '../src/pipeline.ts';

test('Scale-Invariant Wave Container Filter proves amplitude invariance, shift invariance, progressive filtering, and chirp polarity', () => {
  // 1. Exact Amplitude Invariance: w(t) * 0.0001 === w(t) === w(t) * 1,000,000
  const baseWave = [0.85, 0.55, 0.01, 0.0, 0.0, 0.65, 0.45, 0.04];
  const whisper = encodeWaveformToWaveWord(baseWave.map((v) => v * 0.0001));
  const normal = encodeWaveformToWaveWord(baseWave);
  const shout = encodeWaveformToWaveWord(baseWave.map((v) => v * 1_000_000));
  assert.equal(whisper.wordString, normal.wordString, 'Whisper must encode identically to normal');
  assert.equal(shout.wordString, normal.wordString, 'Shout (1Mx) must encode identically to normal');
  assert.equal(normal.words.length, 2, `Expected bimodal split into 2 words (got ${normal.wordString})`);
  assert.ok(normal.words.every((w) => w.includes('A')), `Expected A-anchored words (got ${normal.wordString})`);
  if (normal.elasticLabel !== null) {
    assert.match(normal.elasticLabel, /^A\.[2-8]$/, 'Elastic fill abbreviation must be A.n');
  }

  // 2. Exact Frequency / Position Translation Invariance (self-framed support [lo..hi], zero hardcoded Hz!)
  const shape = [0.9, 0.6, 0.1, 0.0, 0.0, 0.5, 0.8, 0.2];
  const lowBand = new Float32Array(128);
  const highBand = new Float32Array(128);
  for (let i = 0; i < shape.length; i++) {
    lowBand[8 + i * 2] = shape[i];
    lowBand[9 + i * 2] = shape[i];
    highBand[84 + i * 2] = shape[i];
    highBand[85 + i * 2] = shape[i];
  }
  const lowRes = encodeWaveformToWaveWord(lowBand);
  const highRes = encodeWaveformToWaveWord(highBand);
  assert.equal(
    lowRes.wordString,
    highRes.wordString,
    `Shifted waveform must produce identical container (${lowRes.wordString} vs ${highRes.wordString})`,
  );

  // 3. Progressive Filtering Down: reducing budget distills complex wave to minimal ratio skeleton + elastic fill
  const ecg = sampleWaveformProbe('bio_ecg', 0.4);
  const fine = encodeWaveformToWaveWord(ecg, null, { symbolBudget: 10 });
  const coarse = encodeWaveformToWaveWord(ecg, null, { symbolBudget: 3 });
  const fineLetters = fine.words.join('').length;
  const coarseLetters = coarse.words.join('').length;
  assert.ok(coarseLetters <= 3 && coarseLetters < fineLetters, `Expected coarse (${coarse.wordString}) < fine (${fine.wordString})`);
  assert.ok(coarse.elasticLabel !== null, 'Filtered-out tail ratios must fold into elastic fill L.n');

  // 4. Rising vs Falling relative centroid shift flips letter ordering
  const lowFrame = [0.9, 0.7, 0.4, 0.1, 0, 0, 0, 0];
  const midFrame = [0.2, 0.5, 0.8, 0.6, 0.2, 0, 0, 0];
  const highFrame = [0, 0, 0.1, 0.4, 0.7, 0.9, 0.6, 0.2];
  const rising = encodeRatiosToWaveWord(midFrame, lowFrame, { splitValleys: false });
  const falling = encodeRatiosToWaveWord(midFrame, highFrame, { splitValleys: false });
  assert.ok(rising.slope > 0 && falling.slope < 0);
  assert.ok(rising.words[0].charCodeAt(0) <= rising.words[0].charCodeAt(rising.words[0].length - 1));
  assert.ok(falling.words[0].charCodeAt(0) >= falling.words[0].charCodeAt(falling.words[0].length - 1));

  // 5. Bimodal vocal probe splits cleanly
  const vowel = encodeWaveformToWaveWord(sampleWaveformProbe('vowel_ah', 0.5));
  assert.ok(vowel.words.length >= 2, `Expected dual-formant vowel split (got ${vowel.wordString})`);
});

test('True 1-step temporal prediction (t -> t+1) reduces surprise on alternating ABC <-> CBA sequence', () => {
  const net = new WaveSoANetwork({
    maxNodes: 16384,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 1200,
    growthPerTick: 4,
    seed: 101,
  });

  // Alternating sequence: an instantaneous echo repeater always suffers polarity mismatch!
  const seq = ['ABC', 'CBA'];
  let earlySurprise = 0;
  for (let i = 0; i < 12; i++) {
    earlySurprise += net.step(seq[i & 1]).avgSurprise;
  }
  earlySurprise /= 12;

  for (let i = 12; i < 200; i++) {
    net.step(seq[i & 1]);
  }

  let bestMotorSurprise = 32;
  for (const mId of net.motorPortIds) {
    if (net.termSurpriseBits[mId] < bestMotorSurprise) {
      bestMotorSurprise = net.termSurpriseBits[mId];
    }
  }
  assert.ok(
    bestMotorSurprise <= 4,
    `Expected motor port to learn predictive ABC<->CBA flip (bestMotorSurprise=${bestMotorSurprise}, early=${earlySurprise.toFixed(2)})`,
  );
});

import { nextBase8Letter, wordGroupToOctalBarcode } from '../src/grammar.ts';

test('Full A..Z positional base-8 packing and Circular Layered Barcode digits preserve multi-place octal', () => {
  assert.equal(nextBase8Letter('H'), 'I');
  assert.equal(nextBase8Letter('Z'), 'A');

  const packed = packWordGroup('IJK XYZ');
  assert.equal(unpackWordGroup(packed.lo, packed.hi, packed.len), 'IJK XYZ');

  const bc = wordGroupToOctalBarcode('IJK Z');
  // I=8 (10_8), J=9 (11_8), K=10 (12_8), Z=25 (31_8)
  assert.equal(bc.octalString, '0o101112·31');
  assert.deepEqual(bc.digits, [1, 0, 1, 1, 1, 2, 3, 1]);
  assert.deepEqual(bc.wordBoundaries, [6]);
});

test('Signals physically propagate hop-by-hop and transform through chiral operators in real time (H -> HI -> HIJ -> JIH)', () => {
  const net = new WaveSoANetwork({
    maxNodes: 4096,
    portLayout: 'circle',
    portCount: 4,
    activeBudget: 4000,
    growthPerTick: 0,
    seed: 55,
  });

  const inputPort = net.inputPortIds[0];
  // Build an explicit 3-hop chiral circuit starting at Input Port 0 at z=0 (1-tick per hop)
  const h1 = net.addExplicitHop(inputPort, 0.3, 0.3, 0, [{ op: OP_APP, dir: DIR_R }], 'HI');
  const h2 = net.addExplicitHop(h1.terminalId, 0.25, 0.25, 0, [{ op: OP_APP, dir: DIR_R }], 'HIJ');
  const h3 = net.addExplicitHop(h2.terminalId, 0.2, 0.2, 0, [{ op: OP_ROT, dir: DIR_B }], 'JIH');

  // Tick 1: "H" enters Input Port -> Hop 1 transforms H -> HI at T1!
  net.step('H');
  assert.equal(net.inspectTerminal(h1.terminalId)?.arrivingWord, 'HI');

  // Tick 2: T1's "HI" propagates down Hop 2 -> transforms HI -> HIJ at T2!
  net.step('H');
  assert.equal(net.inspectTerminal(h2.terminalId)?.arrivingWord, 'HIJ');

  // Tick 3: T2's "HIJ" propagates down Hop 3 -> transforms HIJ -> JIH at T3!
  net.step('H');
  const t3 = net.inspectTerminal(h3.terminalId);
  assert.equal(t3?.arrivingWord, 'JIH');
  assert.equal(t3?.lastHopTick, net.tick);
});

test('Permanent long-term operator consolidation locks proven genomes against later mutation and pruning', () => {
  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 8,
    activeBudget: 1200,
    growthPerTick: 4,
    seed: 99,
  });

  // Train steadily on ABC until at least one branch consolidates into long-term permanent memory
  let stats = net.getStats();
  for (let i = 0; i < 65; i++) {
    stats = net.step('ABC');
    if (stats.permanentBranches >= 1) break;
  }
  assert.ok(
    stats.permanentBranches >= 1,
    `Expected at least 1 branch to reach FLAG_PERMANENT consolidation (got ${stats.permanentBranches})`,
  );

  // Locate a consolidated permanent branch and snapshot its exact chiral genome
  let permId = -1;
  for (let b = 0; b < net.branchCount; b++) {
    if (net.brFlags[b] & FLAG_PERMANENT) {
      permId = b;
      break;
    }
  }
  assert.ok(permId >= 0);
  const origLo = net.brGenomeLo[permId];
  const origHi = net.brGenomeHi[permId];
  const origLen = net.brGenomeLen[permId];

  // Bombard network with completely conflicting novel stimuli for 60 ticks
  const novel = ['XYZ', 'CBA', 'DEFGH', 'IJK'];
  for (let i = 0; i < 60; i++) {
    net.step(novel[i % novel.length]);
  }

  // Permanent branch's operators and flag must remain 100% intact!
  assert.ok((net.brFlags[permId] & FLAG_PERMANENT) !== 0, 'FLAG_PERMANENT must persist under novel input');
  assert.equal(net.brGenomeLo[permId], origLo, 'Permanent genomeLo must never mutate');
  assert.equal(net.brGenomeHi[permId], origHi, 'Permanent genomeHi must never mutate');
  assert.equal(net.brGenomeLen[permId], origLen, 'Permanent genomeLen must never mutate');

  // Manual unlock & lock API works cleanly
  net.setBranchPermanent(permId, false);
  assert.equal(net.brFlags[permId] & FLAG_PERMANENT, 0);
  net.setBranchPermanent(permId, true);
  assert.ok((net.brFlags[permId] & FLAG_PERMANENT) !== 0);
});

test('All pipeline words anchor relative to A and elastic fill is strictly A.n (never G.1 / D.1)', () => {
  // Even a cluster occupying only high bands (E..H) must re-anchor its origin at A!
  const highOnly = encodeRatiosToWaveWord([0, 0, 0, 0, 0.25, 0.45, 0.25, 0.05]);
  assert.ok(highOnly.words[0].includes('A'), `Expected A-anchored word, got ${highOnly.wordString}`);
  if (highOnly.elasticLabel) {
    assert.match(highOnly.elasticLabel, /^A\.[2-8]$/, `Unexpected elastic fill ${highOnly.elasticLabel}`);
  }

  // Check all 5 built-in waveform probes across multiple timestamps
  const probes = ['bird_chirp', 'whale_sigh', 'vowel_ah', 'pulse_square', 'bio_ecg'] as const;
  for (const p of probes) {
    for (const t of [0.1, 0.45, 0.9]) {
      const res = encodeWaveformToWaveWord(sampleWaveformProbe(p, t));
      for (const w of res.words) {
        assert.ok(w.includes('A'), `Probe ${p}@${t} produced unanchored word "${w}" in "${res.wordString}"`);
      }
      if (res.elasticLabel !== null) {
        assert.match(
          res.elasticLabel,
          /^A\.[2-8]$/,
          `Probe ${p}@${t} emitted non-A.n abbreviation "${res.elasticLabel}" in "${res.wordString}"`,
        );
      }
    }
  }
});

test('Defaults (Base-8 snapRadius 3/64, growthPerTick 7), Motor Fire vs Content separation, and Unified Multi-Layer Internal World Bit-Board', () => {
  const net = new WaveSoANetwork({ maxNodes: 8192, seed: 303 });
  assert.equal(net.snapRadius, DEFAULT_SNAP_RADIUS);
  assert.equal(net.growthPerTick, 7);

  let stats = net.getStats();
  for (let i = 0; i < 25; i++) {
    stats = net.step('ABC CBA');
  }
  assert.ok(stats.totalMotorFires >= 1, `Expected accumulated signal fire to trigger motor ports (got ${stats.totalMotorFires})`);

  const snap = net.getInternalWorldSnapshot(49);
  assert.ok(snap.layers.length >= 2 && snap.layers.length <= LAYER_COUNT, `Expected populated layers in [-64..+64] (got ${snap.layers.length})`);
  assert.equal(snap.motorPorts.length, 8);
  assert.ok(snap.terminals.length >= 16 && snap.terminals.length <= 49, `Expected individual terminals (got ${snap.terminals.length})`);
  assert.equal(new Set(snap.terminals.map((t) => t.id)).size, snap.terminals.length, 'Every terminal barcode circle must have a unique terminal ID');
  assert.ok(snap.masterWordGroup.length > 0);

  const board = new BitBoardEngine(256, 256, 8, 8);
  const maj = board.synthesizeInternalWorld(snap.layers, 'weighted_maj', 0);
  const shl = board.synthesizeInternalWorld(snap.layers, 'shells', 0);
  const xorM = board.synthesizeInternalWorld(snap.layers, 'xor', 0);
  assert.ok(maj.activeLayers >= 2, `Expected multi-layer internal world fusion (got ${maj.activeLayers} layers)`);
  assert.ok(maj.density > 0.05 && maj.density < 0.95, `Expected crisp resonance pattern (density=${maj.density})`);
  assert.ok(shl.density > 0.05 && shl.density < 0.95);
  assert.ok(xorM.density > 0.05 && xorM.density < 0.95);
});

test('Axiom 5 & 6: Dimensionless Relative Surprise rho_s and Deterministic Ratio-Directed Chiral Synthesis', () => {
  const evalMask = (s: string) => {
    const p = packWordGroup(s);
    const out = { lo: 0, hi: 0, len: 1, mask: 0, slope: 0, halted: false };
    evaluatePackedWordGroup(p.lo, p.hi, p.len, 0, 0, 0, 12, out);
    return { ...p, mask: out.mask };
  };

  const wABC = evalMask('ABC');
  const wCBA = evalMask('CBA');
  const wAB = evalMask('AB');
  const wABCD = evalMask('ABCD');
  const wAABB = evalMask('AABB');
  const wABCA = evalMask('ABC A');

  // Relative surprise ratio is 0 on exact match and strictly in (0, 1] on mismatch
  const selfSurp = computeRelativeSurprise(wABC.mask, wABC.mask);
  assert.equal(selfSurp.ratio, 0);
  const flipSurp = computeRelativeSurprise(wABC.mask, wCBA.mask);
  assert.ok(flipSurp.ratio > 0 && flipSurp.ratio <= 1, `Expected dimensionless rho_s in (0, 1], got ${flipSurp.ratio}`);

  // 1. ABC -> CBA (exact slope inversion) => ROT(B)
  const eFlip = synthesizeDirectedOperator(
    wABC.lo, wABC.hi, wABC.len,
    wCBA.lo, wCBA.hi, wCBA.len,
    flipSurp.excess, flipSurp.deficit,
  );
  assert.equal(eFlip.action, 'append');
  assert.equal(eFlip.op?.op, OP_ROT);
  assert.equal(eFlip.op?.dir, DIR_B);

  // 2. AB -> ABCD (higher letter span) => APP(R)
  const extSurp = computeRelativeSurprise(wAB.mask, wABCD.mask);
  const eExt = synthesizeDirectedOperator(
    wAB.lo, wAB.hi, wAB.len,
    wABCD.lo, wABCD.hi, wABCD.len,
    extSurp.excess, extSurp.deficit,
  );
  assert.equal(eExt.action, 'append');
  assert.equal(eExt.op?.op, OP_APP);
  assert.equal(eExt.op?.dir, DIR_R);

  // 3. AB -> AABB (same letter span, higher proportional mass) => DUP
  const dupSurp = computeRelativeSurprise(wAB.mask, wAABB.mask);
  const eDup = synthesizeDirectedOperator(
    wAB.lo, wAB.hi, wAB.len,
    wAABB.lo, wAABB.hi, wAABB.len,
    dupSurp.excess, dupSurp.deficit,
  );
  assert.equal(eDup.action, 'append');
  assert.equal(eDup.op?.op, OP_DUP);

  // 4. ABC -> ABC A (missing spectral mode) => NEW
  const newSurp = computeRelativeSurprise(wABC.mask, wABCA.mask);
  const eNew = synthesizeDirectedOperator(
    wABC.lo, wABC.hi, wABC.len,
    wABCA.lo, wABCA.hi, wABCA.len,
    newSurp.excess, newSurp.deficit,
  );
  assert.equal(eNew.action, 'append');
  assert.equal(eNew.op?.op, OP_NEW);
});

test('Axiom 8: Multi-Hop Eligibility Traces and Squared-Octave (8^2=64) Continual Learning Lock', () => {
  assert.equal(CONSOLIDATION_THRESHOLD, OCTAVE * OCTAVE);

  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 8,
    activeBudget: 1600,
    growthPerTick: 4,
    seed: 208,
  });

  let maxEligSeen = 0;
  let stats = net.getStats();
  for (let i = 0; i < 120; i++) {
    stats = net.step('ABC');
    for (let b = 0; b < net.branchCount; b++) {
      if (net.brEligibility[b] > maxEligSeen) maxEligSeen = net.brEligibility[b];
    }
    if (stats.permanentBranches >= 1 && maxEligSeen > 0) break;
  }

  assert.ok(maxEligSeen >= 1, `Expected multi-hop eligibility traces to activate (maxEligSeen=${maxEligSeen})`);
  assert.ok(stats.permanentBranches >= 1, `Expected >=1 branch to consolidate at 8^2=64 (got ${stats.permanentBranches})`);

  let permId = -1;
  for (let b = 0; b < net.branchCount; b++) {
    if (net.brFlags[b] & FLAG_PERMANENT) {
      permId = b;
      break;
    }
  }
  assert.ok(permId >= 0);
  const locked = {
    lo: net.brGenomeLo[permId],
    hi: net.brGenomeHi[permId],
    len: net.brGenomeLen[permId],
  };

  // Shift to completely novel high-place stimulus (IJK XYZ) and verify continual learning preserves locked branch
  const prevBranches = net.branchCount;
  for (let i = 0; i < 50; i++) {
    net.step('IJK XYZ');
  }
  assert.ok((net.brFlags[permId] & FLAG_PERMANENT) !== 0);
  assert.equal(net.brGenomeLo[permId], locked.lo);
  assert.equal(net.brGenomeHi[permId], locked.hi);
  assert.equal(net.brGenomeLen[permId], locked.len);
  assert.ok(net.branchCount > prevBranches, 'Network must continue sprouting adaptive branches for novel input');
});

test('Axiom 9: Closed-Loop 8x8 Bit-Board Spatial Error Steers Local Dendritic Sprouting', () => {
  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 1600,
    growthPerTick: 12,
    seed: 404,
  });

  // Synthetic 8x8 Bit-Board spatial error: left half hot (0.95), right half fully harmonized (0.0)
  const chunkError = new Float32Array(64);
  for (let cy = 0; cy < 8; cy++) {
    for (let cx = 0; cx < 8; cx++) {
      chunkError[cy * 8 + cx] = cx < 4 ? 0.95 : 0.0;
    }
  }

  for (let t = 0; t < 55; t++) {
    net.step('ABC CBA', chunkError);
  }

  let leftCryst = 0;
  let rightCryst = 0;
  for (let id = 16; id < net.termCount; id++) {
    if (net.termX[id] < 0.5) leftCryst++;
    else rightCryst++;
  }

  assert.ok(
    leftCryst > rightCryst * 1.4,
    `Expected high-error left hemisphere to sprout significantly more terminals than zero-error right (left=${leftCryst}, right=${rightCryst})`,
  );
});

test('Signed ±64 Layer Architecture (-64..+64) stores full Int8 depth and grows bidirectionally across both hemispheres', () => {
  const net = new WaveSoANetwork({
    maxNodes: 16384,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 2000,
    growthPerTick: 7,
    seed: 6464,
  });

  // Explicit extreme layer bounds: +64 (clamps +99 -> +64) and -64 (clamps -99 -> -64)
  const hiHop = net.addExplicitHop(net.inputPortIds[0], 0.25, 0.25, 99, [{ op: OP_APP, dir: DIR_R }], 'ABCDEF');
  const loHop = net.addExplicitHop(net.inputPortIds[1], 0.75, 0.75, -99, [{ op: OP_ROT, dir: DIR_B }], 'FEDCBA');
  assert.equal(net.termZ[hiHop.terminalId], 64);
  assert.equal(net.brZ[hiHop.branchId], 64);
  assert.equal(net.termZ[loHop.terminalId], -64);
  assert.equal(net.brZ[loHop.branchId], -64);

  // Verify binary snapshot preserves signed -64 and +64 bytes cleanly
  const snap = net.exportSnapshot();
  const dv = new DataView(snap.buffer);
  const hiOff = 24 + hiHop.terminalId * 24 + 20;
  const loOff = 24 + loHop.terminalId * 24 + 20;
  assert.equal(dv.getInt8(hiOff), 64);
  assert.equal(dv.getInt8(loOff), -64);

  // Natural bidirectional dendritic growth populates both ascending (+z) and descending (-z) layers!
  net.growBurst(6000, 'ABC CBA');
  const stats = net.step('ABC CBA');
  let posCount = 0;
  let negCount = 0;
  let minZ = 0;
  let maxZ = 0;
  for (const bin of stats.depthProfile) {
    if (bin.terminalCount > 0) {
      if (bin.z > 0) posCount += bin.terminalCount;
      if (bin.z < 0) negCount += bin.terminalCount;
      if (bin.z < minZ) minZ = bin.z;
      if (bin.z > maxZ) maxZ = bin.z;
    }
  }
  assert.ok(posCount > 20, `Expected natural positive-layer growth (+z), got ${posCount}`);
  assert.ok(negCount > 20, `Expected natural negative-layer growth (-z), got ${negCount}`);
  assert.ok(minZ < 0 && maxZ > 0, `Expected bidirectional layer span (minZ=${minZ}, maxZ=${maxZ})`);
});

test('Dense 8-16 operator chains per branch and high-inertia sticky operator permanence', () => {
  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 1600,
    growthPerTick: 7,
    seed: 1616,
  });

  // Verify newly sprouted branches carry dense 8..16 operator chains (1..2 full octaves)
  let minLen = 99;
  let maxLen = 0;
  let sumLen = 0;
  for (let b = 0; b < net.branchCount; b++) {
    const l = net.brGenomeLen[b];
    if (l < minLen) minLen = l;
    if (l > maxLen) maxLen = l;
    sumLen += l;
  }
  const avgLen = sumLen / Math.max(1, net.branchCount);
  assert.ok(minLen >= 8 && maxLen <= 16, `Expected 8..16 ops/branch (got ${minLen}..${maxLen})`);
  assert.ok(avgLen >= 10, `Expected dense average operator count >= 10 (got ${avgLen.toFixed(1)})`);

  // Rapid sticky permanence: within 24 ticks of steady input, substantial fraction locks permanently
  let stats = net.getStats();
  for (let t = 0; t < 24; t++) {
    stats = net.step('ABC CBA');
  }
  assert.ok(
    stats.permanentBranches >= 10,
    `Expected rapid sticky permanence >= 10 permanent branches within 24 ticks (got ${stats.permanentBranches})`,
  );

  // Snapshot all locked branches and verify zero mutation under 40 ticks of novel input
  const lockedSnaps: Array<{ id: number; lo: number; hi: number; len: number }> = [];
  for (let b = 0; b < net.branchCount; b++) {
    if (net.brFlags[b] & FLAG_PERMANENT) {
      lockedSnaps.push({
        id: b,
        lo: net.brGenomeLo[b],
        hi: net.brGenomeHi[b],
        len: net.brGenomeLen[b],
      });
    }
  }
  const prunesBefore = stats.prunedCount;
  for (let t = 0; t < 40; t++) {
    stats = net.step(t % 2 === 0 ? 'IJK XYZ' : 'ABCDEF');
  }
  for (const s of lockedSnaps) {
    assert.ok((net.brFlags[s.id] & FLAG_PERMANENT) !== 0);
    assert.equal(net.brGenomeLo[s.id], s.lo);
    assert.equal(net.brGenomeHi[s.id], s.hi);
    assert.equal(net.brGenomeLen[s.id], s.len);
  }
  // Low rewrite churn relative to total branches due to octave-refractory inertia
  const prunesDuring = stats.prunedCount - prunesBefore;
  assert.ok(
    prunesDuring < stats.branchCount * 0.5,
    `Expected calm low-churn operator inertia (prunesDuring=${prunesDuring}, branches=${stats.branchCount})`,
  );
});

test('Live SoundToWordPipeline captures changing acoustic shapes into World Bit-Board and IN ports', async () => {
  const { SoundToWordPipeline } = await import('../src/pipeline.ts');
  const pipe = new SoundToWordPipeline();
  const board = new BitBoardEngine(256, 256, 8, 8);
  const net = new WaveSoANetwork({ maxNodes: 4096, portCount: 8, growthPerTick: 0, seed: 808 });

  // Switch between distinct sound probes and verify captureCount, World Bit-Board bits, and IN port words all update!
  pipe.setProbe('bird_chirp');
  const r1 = pipe.sample(0.15);
  assert.ok(r1 !== null && pipe.captureCount === 1);
  board.synthesizePlane(board.world, r1.wordString, 'radial', 'XOR', 0);
  const snapWorld1 = new Uint32Array(board.world);
  net.step(r1.wordString);
  const inWord1 = net.inspectTerminal(net.inputPortIds[0])?.arrivingWord;

  pipe.setProbe('vowel_ah');
  const r2 = pipe.sample(0.5);
  assert.ok(r2 !== null && pipe.captureCount === 2);
  board.synthesizePlane(board.world, r2.wordString, 'radial', 'XOR', 0);
  net.step(r2.wordString);
  const inWord2 = net.inspectTerminal(net.inputPortIds[0])?.arrivingWord;

  let diffWords = 0;
  for (let i = 0; i < board.world.length; i++) {
    if (board.world[i] !== snapWorld1[i]) diffWords++;
  }
  assert.ok(r1.wordString !== r2.wordString, `Expected distinct sound shapes to encode distinct words (${r1.wordString} vs ${r2.wordString})`);
  assert.ok(inWord1 !== inWord2, `Expected IN ports to receive live sound words (${inWord1} vs ${inWord2})`);
  assert.ok(diffWords > 100, `Expected World Bit-Board to change visually with incoming sound (diffWords=${diffWords})`);
});

test('Expanded 64-symbol word arenas, 64-digit circular barcodes, high-budget pipeline, and demand-grown 12K+ burst', async () => {
  const { MAX_PACKED_SYMS, packWordGroupToBuf, unpackWordGroupFromBuf } = await import('../src/grammar.ts');
  assert.equal(MAX_PACKED_SYMS, 64);

  const longWord = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ABCDEFGHIJKLMN OPQRSTUVWXYZ';
  assert.ok(longWord.length > 50);

  // 1. Lossless 64-symbol buffer round-trip (no 12-letter truncation!)
  const buf = new Uint8Array(MAX_PACKED_SYMS);
  const len = packWordGroupToBuf(longWord, buf, 0, MAX_PACKED_SYMS);
  assert.equal(len, longWord.length);
  assert.equal(unpackWordGroupFromBuf(buf, 0, len), longWord);

  // 2. Circular octal barcode encodes up to 64 digits (not capped at 10!)
  const bc = wordGroupToOctalBarcode(longWord);
  assert.ok(bc.digits.length >= 48, `Expected >= 48 positional octal digits (got ${bc.digits.length})`);

  // 3. WaveSoANetwork stores and propagates > 40-letter words through IN ports and deep z=64 hops + grows past 8,192 arena cap!
  const net = new WaveSoANetwork({ maxNodes: 32768, portCount: 8, growthPerTick: 0, seed: 6400 });
  const deepHop = net.addExplicitHop(net.inputPortIds[0], 0.3, 0.3, 64, [{ op: OP_APP, dir: DIR_R }], longWord);
  assert.equal(net.getTerminalPredWord(deepHop.terminalId), longWord);
  net.step(longWord);
  assert.equal(net.getTerminalWord(net.inputPortIds[0]), longWord);

  const grown = net.growBurst(10_000, longWord);
  assert.equal(grown, 10_000);
  assert.ok(net.branchCount > 10_000);

  // 4. Sound-to-Word pipeline supports high symbolBudget (e.g., 48 symbols) cleanly
  const ecg = sampleWaveformProbe('bio_ecg', 0.4);
  const hiRes = encodeWaveformToWaveWord(ecg, null, { symbolBudget: 48 });
  const letterCount = hiRes.words.join('').length;
  assert.ok(letterCount >= 28, `Expected high-resolution wave container >= 28 letters at budget 48 (got ${letterCount}: ${hiRes.wordString})`);
});

test('Zero-Weight ML Pillar 1: Exact 64-symbol positional INHIBIT & monotonic Chiral Coordinate Descent', async () => {
  const {
    MAX_PACKED_SYMS,
    chiralCoordinateDescent,
    computeExactSequenceSurprise,
    evaluateWordBuf,
    packWordGroupToBuf,
    synthesizeDirectedOperatorFromBuf,
  } = await import('../src/grammar.ts');

  const bufA = new Uint8Array(MAX_PACKED_SYMS);
  const bufB = new Uint8Array(MAX_PACKED_SYMS);
  const bufC = new Uint8Array(MAX_PACKED_SYMS);
  const lenABC = packWordGroupToBuf('ABC', bufA, 0, MAX_PACKED_SYMS);
  const lenACB = packWordGroupToBuf('ACB', bufB, 0, MAX_PACKED_SYMS);
  const lenCBA = packWordGroupToBuf('CBA', bufC, 0, MAX_PACKED_SYMS);

  // Exact positional INHIBIT cleanly distinguishes identical-letter permutations ('ABC' vs 'ACB' vs 'CBA')!
  assert.equal(computeExactSequenceSurprise(bufA, 0, lenABC, bufA, 0, lenABC).ratio, 0);
  const sACB = computeExactSequenceSurprise(bufA, 0, lenABC, bufB, 0, lenACB);
  const sCBA = computeExactSequenceSurprise(bufA, 0, lenABC, bufC, 0, lenCBA);
  assert.ok(sACB.ratio > 0, `Expected ABC vs ACB exact surprise > 0, got ${sACB.ratio}`);
  assert.ok(sCBA.ratio > 0, `Expected ABC vs CBA exact surprise > 0, got ${sCBA.ratio}`);

  // Chiral Coordinate Descent strictly lowers loss when morphing seed 'A' -> target 'ABCD'
  const seedBuf = new Uint8Array(MAX_PACKED_SYMS);
  const tgtBuf = new Uint8Array(MAX_PACKED_SYMS);
  const outBuf = new Uint8Array(MAX_PACKED_SYMS);
  const seedLen = packWordGroupToBuf('A', seedBuf, 0, MAX_PACKED_SYMS);
  const tgtLen = packWordGroupToBuf('ABCD', tgtBuf, 0, MAX_PACKED_SYMS);
  const tgtMeta = { len: 1, mask: 0, slope: 0, halted: false };
  evaluateWordBuf(tgtBuf, 0, tgtLen, 0, 0, 0, 16, outBuf, 0, tgtMeta);

  // Start with a 2-op genome [APP(R), APP(R)] -> 'ABC', target is 'ABCD'
  const initG = packGenome([
    { op: OP_APP, dir: DIR_R },
    { op: OP_APP, dir: DIR_R },
  ]);
  const curMeta = { len: 1, mask: 0, slope: 0, halted: false };
  evaluateWordBuf(seedBuf, 0, seedLen, initG.lo, initG.hi, initG.len, 16, outBuf, 0, curMeta);
  const lossBefore =
    (computeRelativeSurprise(curMeta.mask, tgtMeta.mask).ratio +
      computeExactSequenceSurprise(outBuf, 0, curMeta.len, tgtBuf, 0, tgtLen).ratio) *
    0.5;

  const edit = synthesizeDirectedOperatorFromBuf(
    outBuf,
    0,
    curMeta.len,
    tgtBuf,
    0,
    tgtLen,
    inhibit32(curMeta.mask, tgtMeta.mask),
    inhibit32(tgtMeta.mask, curMeta.mask),
  );
  const nextG = chiralCoordinateDescent(
    seedBuf,
    0,
    seedLen,
    initG.lo,
    initG.hi,
    initG.len,
    tgtBuf,
    0,
    tgtLen,
    tgtMeta.mask,
    16,
    edit,
  );
  const afterMeta = { len: 1, mask: 0, slope: 0, halted: false };
  evaluateWordBuf(seedBuf, 0, seedLen, nextG.lo, nextG.hi, nextG.len, 16, outBuf, 0, afterMeta);
  const lossAfter =
    (computeRelativeSurprise(afterMeta.mask, tgtMeta.mask).ratio +
      computeExactSequenceSurprise(outBuf, 0, afterMeta.len, tgtBuf, 0, tgtLen).ratio) *
    0.5;

  assert.ok(lossAfter < lossBefore, `Expected Chiral Coordinate Descent to strictly reduce loss (${lossBefore} -> ${lossAfter})`);
  assert.equal(lossAfter, 0, `Expected exact zero loss after single directed APP(R) descent step (got ${lossAfter})`);
});

test('Zero-Weight ML Pillars 3 & 4: True ±64 Subtractive Residual Cascade & Wave-Shape D/A/C Neuromodulators', () => {
  const net = new WaveSoANetwork({
    maxNodes: 16384,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 3000,
    growthPerTick: 10,
    seed: 7777,
  });

  // Warm up on steady ascending wave so bidirectional ±z branches populate
  let stats = net.getStats();
  for (let i = 0; i < 30; i++) {
    stats = net.step('ABCDEF');
    // Mathematical guarantee: bitwise residual boosting never worsens Layer-0 mask error!
    assert.ok(
      stats.cascadeSurprise <= stats.layer0Surprise + 1e-9,
      `Expected cascadeSurprise (${stats.cascadeSurprise}) <= layer0Surprise (${stats.layer0Surprise})`,
    );
    assert.ok(stats.chemicals.dopamine >= 0 && stats.chemicals.dopamine <= 1);
    assert.ok(stats.chemicals.adrenaline >= 0 && stats.chemicals.adrenaline <= 1);
    assert.ok(stats.chemicals.cortisol >= 0 && stats.chemicals.cortisol <= 1);
    assert.ok(stats.chemicals.calm >= 0 && stats.chemicals.calm <= 1);
  }

  // Trigger an abrupt polarity flip (ABCDEF -> FEDCBA): Adrenaline must spike!
  const adrenBefore = stats.chemicals.adrenaline;
  const flipStats = net.step('FEDCBA');
  assert.ok(
    flipStats.chemicals.adrenaline > adrenBefore,
    `Expected Adrenaline to spike on polarity flip (${adrenBefore} -> ${flipStats.chemicals.adrenaline})`,
  );

  // External reward boosts Dopamine; external trap penalty boosts Cortisol
  const dopaBefore = flipStats.chemicals.dopamine;
  const rewardStats = net.step('FEDCBA', null, 0.9, 0);
  assert.ok(
    rewardStats.chemicals.dopamine > dopaBefore,
    `Expected Dopamine boost on reward (${dopaBefore} -> ${rewardStats.chemicals.dopamine})`,
  );
  const cortBefore = rewardStats.chemicals.cortisol;
  const trapStats = net.step('FEDCBA', null, 0, 0.9);
  assert.ok(
    trapStats.chemicals.cortisol > cortBefore,
    `Expected Cortisol rise on trap penalty (${cortBefore} -> ${trapStats.chemicals.cortisol})`,
  );
});

test('Zero-Weight ML Pillar 2 & 5: Non-Markovian Hidden-Cue Spider climbs past 50% stateless ceiling to >=85% with ZERO weights', async () => {
  const { OrgonSpiderAgent } = await import('../src/spider.ts');

  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 1200,
    growthPerTick: 2,
    seed: 2026,
  });
  const spider = new OrgonSpiderAgent(net, 9001);
  spider.setMode('cue');

  // Train for 160 episodes on non-Markovian RED/BLUE hidden-cue gate (stateless ceiling = 50%)
  const tel = spider.trainEpisodes(160);
  const mem = net.memory.getStats();

  assert.ok(tel.episodeCount >= 80, `Expected >= 80 completed episodes (got ${tel.episodeCount})`);
  assert.ok(
    tel.rollingAccuracy >= 0.85,
    `Expected zero-weight ORGON spider rolling accuracy >= 85% on non-Markovian hidden cue (got ${(tel.rollingAccuracy * 100).toFixed(1)}%)`,
  );
  assert.ok(mem.engramCount >= 6, `Expected crystallized episodic engrams >= 6 (got ${mem.engramCount})`);
  assert.ok(mem.permanentEngrams >= 2, `Expected permanent myelinated engrams >= 2 (got ${mem.permanentEngrams})`);
  assert.ok(tel.trapsAvoided >= 1, `Expected -z INHIBIT veto to actively block bad gate moves (got ${tel.trapsAvoided})`);
});

test('Zero-Weight ML Pillar 5: Multi-Page Curiosity Foraging & Grounded User Prompt Typing on TYPE_TERMINAL', async () => {
  const { OrgonSpiderAgent } = await import('../src/spider.ts');

  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 1200,
    growthPerTick: 2,
    seed: 3030,
  });
  const spider = new OrgonSpiderAgent(net, 4242);

  // 1. Open curiosity foraging across the 8-page Mini-Web
  spider.setMode('forage');
  for (let i = 0; i < 320; i++) {
    spider.step(null);
  }
  const forageTel = spider.getTelemetry();
  assert.ok(
    forageTel.pagesDiscovered >= 5,
    `Expected curiosity-driven spider to discover >= 5 of 8 web pages (got ${forageTel.pagesDiscovered})`,
  );

  // 2. Interactive user prompt command -> spider focuses TYPE_TERMINAL and types grounded Base-8 response!
  spider.setUserPrompt('WAVE');
  for (let i = 0; i < 24; i++) {
    spider.step(null);
    if (spider.typedLog[0]?.startsWith('WAVE => A')) break;
  }
  assert.ok(
    spider.typedLog.length >= 1 && spider.typedLog[0].startsWith('WAVE => A'),
    `Expected spider to type grounded A-anchored wave response for prompt WAVE (got ${JSON.stringify(spider.typedLog)})`,
  );
});

test('Formalized Chron disambiguates opponent temporal beating vs steady settling and emits 8 per-motor resonance profiles', () => {
  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 1600,
    growthPerTick: 4,
    seed: 5511,
  });

  // 1. Steady same-axis stimulus settles cleanly in Chron (low beatRate, rising lockRatio)
  let steadyStats = net.getStats();
  for (let i = 0; i < 16; i++) {
    steadyStats = net.step('ABCDEF');
  }
  assert.ok(
    steadyStats.chron.lockRatio >= 0.5,
    `Expected steady same-axis input to lock in Chron (lockRatio=${steadyStats.chron.lockRatio})`,
  );
  assert.ok(
    steadyStats.chron.beatRate <= 0.25,
    `Expected low Chron beatRate on steady input (beatRate=${steadyStats.chron.beatRate})`,
  );

  // 2. Alternating opposing polarity (ABCDEF <-> FEDCBA) triggers OPPONENT_BEAT regime with high beatRate!
  let oppStats = steadyStats;
  for (let i = 0; i < 10; i++) {
    oppStats = net.step((i & 1) === 0 ? 'ABCDEF' : 'FEDCBA');
  }
  assert.equal(
    oppStats.chron.regime,
    'OPPONENT_BEAT',
    `Expected alternating opposing wave to enter OPPONENT_BEAT (got ${oppStats.chron.regime}, beatRate=${oppStats.chron.beatRate})`,
  );
  assert.ok(
    oppStats.chron.beatRate >= 0.375,
    `Expected OPPONENT_BEAT beatRate >= 3/8 (got ${oppStats.chron.beatRate})`,
  );

  // 3. Every Motor Port (M0..M7) has its own independent Resonance Profile!
  const profiles = net.getMotorResonanceProfiles();
  assert.equal(profiles.length, 8);
  for (let m = 0; m < 8; m++) {
    assert.equal(profiles[m].index, m);
    assert.equal(profiles[m].bandWeights.length, 8);
    assert.ok(profiles[m].chronLock >= 0 && profiles[m].chronLock <= 1);
    assert.ok(profiles[m].chronBeat >= 0 && profiles[m].chronBeat <= 1);
    assert.ok(profiles[m].chronPolarity >= -1 && profiles[m].chronPolarity <= 1);
  }
});

test('Raised 440Hz Burst Resonance Audio computes distinct per-motor resonator frequencies, Q, and burst durations', async () => {
  const { Layer0AudioSynth, computeMotorResonatorParams } = await import('../src/audio.ts');

  const synth = new Layer0AudioSynth();
  assert.equal(synth.carrierHz, 440);
  assert.equal(synth.mode, 'harmonic');
  assert.equal(synth.wetMix, 0.85);

  const net = new WaveSoANetwork({
    maxNodes: 4096,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 800,
    growthPerTick: 2,
    seed: 440,
  });
  for (let i = 0; i < 8; i++) net.step('ABC CBA');
  const profiles = net.getMotorResonanceProfiles();
  const params = profiles.map((p) => computeMotorResonatorParams(p, synth.carrierHz));

  const uniqueFreqs = new Set(params.map((p) => Math.round(p.freqHz)));
  assert.ok(uniqueFreqs.size >= 6, `Expected distinct resonator frequencies across M0..M7 (got ${uniqueFreqs.size})`);
  for (const p of params) {
    assert.ok(p.freqHz >= synth.carrierHz * 0.5 && p.freqHz <= synth.carrierHz * 8, `Expected valid octave freqHz (got ${p.freqHz})`);
    assert.ok(p.q >= 1.0 && p.q <= 8.0, `Expected pure power-of-2 resonator Q in [1, 8] (got ${p.q})`);
    assert.ok(p.burstSec >= 0.06 && p.burstSec <= 0.4, `Expected tickHz-synced discrete burst duration (got ${p.burstSec})`);
  }
});

test('Principle IV: True structural live pruning unlinks starved branches, protects Motor Ports, and recycles SoA slots in O(1)', () => {
  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 2400,
    growthPerTick: 6,
    seed: 5050,
  });

  // Seed extra competing branches and run alternating stimuli so losing branches exhaust their 1 rescue and starve!
  net.growBurst(80, 'ABC CBA');
  let stats = net.getStats();
  const stim = ['ABC', 'XYZ', 'DEF', 'IJK', 'CBA', 'UVW'];
  for (let t = 0; t < 70; t++) {
    stats = net.step(stim[t % stim.length]);
  }

  assert.ok(
    stats.structuralPrunedCount > 0,
    `Expected true structural pruning of starved/idle branches (got structuralPrunedCount=${stats.structuralPrunedCount})`,
  );
  assert.ok(
    stats.aliveBranches <= stats.branchCount,
    `aliveBranches (${stats.aliveBranches}) must never exceed high-water branchCount (${stats.branchCount})`,
  );

  // 1. Verify Motor Port Protection: every ROLE_MOTOR_PORT MUST retain >= 1 live feeder branch!
  for (const mId of net.motorPortIds) {
    assert.ok(net.termFanIn[mId] >= 1, `Motor port T#${mId} lost its last feeder wire (fanIn=${net.termFanIn[mId]})`);
    let liveFeeders = 0;
    let cur = net.termFirstIn[mId];
    let guard = 0;
    while (cur !== -1 && guard < 128) {
      assert.ok((net.brFlags[cur] & FLAG_ALIVE) !== 0, `Dead branch #${cur} still linked in Motor port T#${mId}`);
      liveFeeders++;
      cur = net.brNextIn[cur];
      guard++;
    }
    assert.equal(liveFeeders, net.termFanIn[mId], `Motor port T#${mId} fanIn mismatch (${liveFeeders} vs ${net.termFanIn[mId]})`);
  }

  // 2. Verify NO dead branch remains linked in ANY terminal's incoming or outgoing linked lists!
  let deadCount = 0;
  for (let b = 0; b < net.branchCount; b++) {
    if ((net.brFlags[b] & FLAG_ALIVE) === 0) {
      deadCount++;
      assert.equal(net.brNextIn[b], -1, `Pruned branch #${b} must have brNextIn === -1`);
      assert.equal(net.brNextOut[b], -1, `Pruned branch #${b} must have brNextOut === -1`);
    }
  }
  assert.equal(net.branchCount - deadCount, stats.aliveBranches, 'aliveBranches must exactly equal count of FLAG_ALIVE slots');

  // 3. Verify O(1) SoA slot recycling: if freed slots exist (or after explicit starve), growBurst reuses freed slots without growing branchCount!
  net.growthPerTick = 0;
  // Run more ticks with growth disabled to accumulate recycled slots cleanly
  for (let t = 0; t < 40; t++) {
    stats = net.step(stim[t % stim.length]);
  }
  assert.ok(stats.recycledSlots > 0, `Expected freed branch slots waiting on freeBranchIds stack (got ${stats.recycledSlots})`);
  const beforeRecycled = stats.recycledSlots;
  const beforeHighWater = net.branchCount;
  const beforeAlive = stats.aliveBranches;
  const reuseN = Math.min(4, beforeRecycled);
  const added = net.growBurst(reuseN, 'ABC');
  const afterStats = net.getStats();
  assert.equal(added, reuseN);
  assert.equal(net.branchCount, beforeHighWater, 'Recycled slots must reuse existing SoA indices without bumping branchCount');
  assert.ok(afterStats.aliveBranches >= beforeAlive + reuseN);
  assert.ok(afterStats.recycledSlots <= beforeRecycled - reuseN);
});

test('Principle I & IV: Port-derived geometry, 1-local-octave grace window, and residual-driven homeostatic sprouting', () => {
  // Port-derived snap radius matches 2*pi*R / 16 exactly
  assert.ok(Math.abs(DEFAULT_SNAP_RADIUS - portArcSpacing(16)) < 1e-9);
  assert.equal(localOctaveForDepth(0), OCTAVE);
  assert.equal(localOctaveForDepth(8), OCTAVE * speedStrideForDepth(8));
  assert.equal(localOctaveForDepth(-16), localOctaveForDepth(16));

  // 1-local-octave grace window: no brand-new branch is structurally pruned during tick <= 8!
  const net = new WaveSoANetwork({
    maxNodes: 4096,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 1200,
    growthPerTick: 6,
    seed: 108,
  });
  for (let t = 0; t < OCTAVE - 1; t++) {
    const s = net.step(t % 2 === 0 ? 'ABC' : 'XYZ');
    assert.equal(s.structuralPrunedCount, 0, `Branch pruned inside 1-local-octave grace window at tick ${s.tick}`);
  }

  // Residual-driven homeostatic sprouting: when a minimal circuit achieves exact 0 residual after tick 8,
  // automatic sprouting halts cleanly even with growthPerTick > 0!
  const calmNet = new WaveSoANetwork({
    maxNodes: 2048,
    portLayout: 'circle',
    portCount: 4,
    activeBudget: 1200,
    growthPerTick: 0,
    seed: 909,
  });
  // Keep only direct IN -> M0 0-op identity feeders alive so the entire network achieves strictly 0 INHIBIT residual on 'A'
  for (let t = 0; t < 72; t++) {
    calmNet.step('A');
  }
  for (let b = 0; b < calmNet.branchCount; b++) {
    const src = calmNet.brSrc[b];
    const dst = calmNet.brDst[b];
    if (calmNet.termRole[src] === ROLE_INPUT_PORT && calmNet.termRole[dst] === ROLE_MOTOR_PORT) {
      calmNet.setBranchOperators(b, []);
    } else {
      calmNet.setBranchPermanent(b, false);
      calmNet.pruneBranch(b);
    }
  }
  for (let t = 0; t < 4; t++) {
    calmNet.step('A');
  }
  const beforeCalm = calmNet.getStats();
  assert.equal(beforeCalm.avgSurprise, 0, `Expected 0 surprise on exact echo (got ${beforeCalm.avgSurprise})`);
  assert.equal(beforeCalm.residualPlusBits, 0);
  assert.equal(beforeCalm.residualMinusBits, 0);

  // Turn growthPerTick ceiling ON while residual === 0 -> 0 new branches should sprout!
  calmNet.growthPerTick = 8;
  const calmAfter = calmNet.step('A');
  assert.equal(calmAfter.aliveBranches, beforeCalm.aliveBranches, 'Homeostatic growth must sprout 0 branches when INHIBIT residual is 0');

  // Inject novel high-residual stimulus -> residual-driven sprouting immediately resumes!
  const wake1 = calmNet.step('ABCDEFGH');
  const wake2 = calmNet.step('ABCDEFGH');
  assert.ok(wake2.aliveBranches > beforeCalm.aliveBranches || wake1.avgSurprise > 0, 'High residual must re-ignite homeostatic sprouting');
});

test('Principle II, III & V: Threshold-free Chron argmax, 8-bit Cortisol stall register, Jaccard memory, and tick-synced octave audio', async () => {
  const { EpisodicWaveMemory } = await import('../src/memory.ts');
  const { computeMotorResonatorParams } = await import('../src/audio.ts');

  // 1. Threshold-free Chron argmax: SEARCH during first incomplete octave (< 8), FAINT_OVERLAP on steady input, OPPONENT_BEAT on alternating polarity
  const steadyNet = new WaveSoANetwork({ maxNodes: 4096, portCount: 8, growthPerTick: 0, seed: 301 });
  let s = steadyNet.step('ABC');
  assert.equal(s.chron.regime, 'SEARCH', 'Chron must report SEARCH during incomplete first octave (tick < 8)');
  for (let t = 0; t < 16; t++) s = steadyNet.step('ABC');
  assert.ok(s.chron.lockRatio >= 0.75, `Expected high Chron lockRatio on steady input (got ${s.chron.lockRatio})`);
  assert.equal(s.chron.regime, 'FAINT_OVERLAP', `Expected argmax FAINT_OVERLAP on steady input (got ${s.chron.regime})`);

  const beatNet = new WaveSoANetwork({ maxNodes: 4096, portCount: 8, growthPerTick: 0, seed: 302 });
  for (let t = 0; t < 16; t++) s = beatNet.step(t % 2 === 0 ? 'ABC' : 'CBA');
  assert.equal(s.chron.regime, 'OPPONENT_BEAT', `Expected argmax OPPONENT_BEAT on alternating polarity (got ${s.chron.regime})`);
  assert.ok(
    s.chemicals.cortisol >= 0 && s.chemicals.cortisol <= s.avgSurprise + 1e-6,
    `Severity-weighted 8-bit Cortisol must stay bounded by [0, avgSurprise] (cort=${s.chemicals.cortisol}, avg=${s.avgSurprise})`,
  );

  // 2. Pure Bitwise Jaccard / INHIBIT Episodic Memory + Majority Veto
  const mem = new EpisodicWaveMemory(256);
  // Mask with 8 bits set (0xFF); query with 6/8 bits matching -> Jaccard = 6/8 = 0.75 (> 0.5 majority overlap!)
  mem.recordEpisode(42, 1, 0x000000ff, 1001, 2, 1.0, 0, 0x000000ff, 'ABCD', 1);
  // Vetoed action 3 on same cue & input
  mem.recordEpisode(42, 1, 0x000000ff, 1001, 3, 0, 1.0, 0x000000ff, 'TRAP', 2);

  const exactRes = mem.queryActions(42, 0x000000ff, 1001, 4);
  assert.ok(exactRes[2].netScore > 0 && !exactRes[2].vetoed);
  assert.equal(exactRes[3].vetoed, true, 'Majority veto (negVeto > posTrust && negVeto >= 8) must block action 3');

  // Partial overlap (6/8 bits = Jaccard 0.75 > 0.5) recalls action 2; disjoint mask (0 bits overlap) does not!
  const partialRes = mem.queryActions(42, 0x0000003f, 9999, 4);
  const disjointRes = mem.queryActions(42, 0x00ff0000, 9998, 4);
  assert.ok(partialRes[2].confidence > 0, 'Jaccard > 0.5 bitwise overlap must recall action 2');
  assert.equal(disjointRes[2].confidence, 0, 'Disjoint bitwise mask (Jaccard 0) must not spuriously match');

  // 3. Pure octave powers of 2 and live tickHz-synced audio burst duration
  const sampleProfile = {
    index: 0,
    terminalId: 1,
    word: 'ABCD',
    charge: 0.5,
    fired: true,
    bandWeights: [0.25, 0.25, 0.25, 0.25, 0, 0, 0, 0],
    centroid: 3.5,
    slope: 0,
    placeScale: 1,
    chronLock: 1,
    chronBeat: 0,
    chronPolarity: 0,
  };
  const slowAudio = computeMotorResonatorParams(sampleProfile, 440, 4);
  const fastAudio = computeMotorResonatorParams(sampleProfile, 440, 20);
  assert.equal(slowAudio.q, 8, 'Full Chron lock (1) with 0 beat must give exact Q = 2^3 = 8');
  assert.ok(
    slowAudio.burstSec > fastAudio.burstSec,
    `Burst duration must scale inversely with live tickHz (4Hz=${slowAudio.burstSec}s vs 20Hz=${fastAudio.burstSec}s)`,
  );
});

test('Lock-On Dopamine Maturation Signal triggers on both vector-line lock-on and 8x8 chunk-wise lock-on', () => {
  // 1. Vector-line lock-on: when branches lock onto zero/near-zero error, FLAG_LOCKED sets,
  //    Dopamine & maturationSignal surge, and locked circuits mature rapidly into FLAG_PERMANENT!
  const net = new WaveSoANetwork({
    maxNodes: 4096,
    portLayout: 'circle',
    portCount: 8,
    activeBudget: 1200,
    growthPerTick: 0,
    seed: 5151,
  });

  // Start unlocked on mismatched high-error stimulus
  const hotChunks = new Float32Array(64).fill(0.85);
  let stats = net.step('XYZ', hotChunks);
  for (let t = 0; t < 5; t++) {
    stats = net.step(t % 2 === 0 ? 'XYZ' : 'IJK', hotChunks);
  }
  const unlockedDopa = stats.chemicals.dopamine;
  assert.equal(stats.lockedChunks, 0, 'High-error chunks (0.85) must report 0 locked chunks');

  // Now lock 16 spatial chunks (1 quadrant + adjacent band) down to near-zero error (0.04 <= 1/8) -> chunk-wise lock-on!
  const partialLockChunks = new Float32Array(64).fill(0.85);
  for (let c = 0; c < 16; c++) partialLockChunks[c] = 0.04;
  const chunkLockStats = net.step('XYZ', partialLockChunks);
  assert.equal(chunkLockStats.lockedChunks, 16, `Expected 16 newly locked spatial chunks (got ${chunkLockStats.lockedChunks})`);
  assert.ok(net.chunkMaturation[0] >= 1 && net.chunkMaturation[63] === 0, 'Locked chunk maturation must increment while unlocked stays 0');
  assert.ok(
    chunkLockStats.chemicals.dopamine > unlockedDopa,
    `Chunk-wise lock-on must trigger Dopamine surge (${unlockedDopa.toFixed(3)} -> ${chunkLockStats.chemicals.dopamine.toFixed(3)})`,
  );
  assert.ok(
    chunkLockStats.maturationSignal >= 0.5,
    `Expected strong chunk-wise maturationSignal >= 0.5 (got ${chunkLockStats.maturationSignal})`,
  );

  // 2. Vector-line lock-on: align motor feeder vector lines to exact 0-op match on 'A' (even without spatial chunks!)
  const lineNet = new WaveSoANetwork({
    maxNodes: 2048,
    portLayout: 'circle',
    portCount: 8,
    activeBudget: 1200,
    growthPerTick: 0,
    seed: 5152,
  });
  for (let b = 0; b < lineNet.branchCount; b++) {
    if (lineNet.termRole[lineNet.brDst[b]] === ROLE_MOTOR_PORT) {
      lineNet.setBranchOperators(b, []);
    }
  }
  let lineStats = lineNet.step('A');
  for (let t = 0; t < 8; t++) {
    lineStats = lineNet.step('A');
  }
  assert.ok(lineStats.lockedLines > 0, `Expected vector lines to lock on (got lockedLines=${lineStats.lockedLines})`);
  let flaggedLocked = 0;
  for (let b = 0; b < lineNet.branchCount; b++) {
    if (lineNet.brFlags[b] & FLAG_LOCKED) flaggedLocked++;
  }
  assert.ok(flaggedLocked > 0, 'Locked vector lines must carry FLAG_LOCKED');
  assert.ok(
    lineStats.chemicals.dopamine >= 0.5,
    `Vector-line lock-on must sustain strong Dopamine maturation signal >= 0.5 (got ${lineStats.chemicals.dopamine})`,
  );
  assert.ok(
    lineStats.permanentBranches > 0,
    `Dopamine maturation signal must mature locked vector lines into FLAG_PERMANENT within 1 octave (got ${lineStats.permanentBranches})`,
  );
});

test('Calm operator inertia, interior permanent operator maturation, non-perimeter spatial balance, and octave-phrased Harmonic Burst', async () => {
  const { Layer0AudioSynth, computeBurstCadenceMs } = await import('../src/audio.ts');

  // 1. Harmonic Burst is default and octave phrasing rests calmly when Chron-locked instead of endless chatter!
  const synth = new Layer0AudioSynth();
  assert.equal(synth.mode, 'harmonic');
  const activeMs = computeBurstCadenceMs(10, { lockRatio: 0.25, beatRate: 0, polarity: 0, settlingTicks: 2, regime: 'SEARCH' }, false);
  const beatMs = computeBurstCadenceMs(10, { lockRatio: 0, beatRate: 0.75, polarity: 0, settlingTicks: 0, regime: 'OPPONENT_BEAT' }, false);
  const settledRestMs = computeBurstCadenceMs(10, { lockRatio: 1, beatRate: 0, polarity: 0, settlingTicks: 16, regime: 'FAINT_OVERLAP' }, true);
  assert.equal(activeMs, 400, `Expected half-octave 400ms phrase cadence at 10Hz (got ${activeMs})`);
  assert.ok(beatMs < activeMs, `Opponent beat cadence (${beatMs}ms) should be tighter than neutral (${activeMs}ms)`);
  assert.ok(settledRestMs >= 1200, `Chron-locked unchanged state must rest calmly >= 1200ms (got ${settledRestMs}ms)`);

  // 2. Calm 4x slower operator inertia: over first 20 ticks of alternating input, operators do NOT churn prematurely!
  const net = new WaveSoANetwork({
    maxNodes: 8192,
    portLayout: 'circle',
    portCount: 16,
    activeBudget: 2400,
    growthPerTick: 6,
    seed: 5252,
  });
  let s = net.getStats();
  for (let t = 0; t < 20; t++) {
    s = net.step(t % 2 === 0 ? 'ABC' : 'CBA');
  }
  assert.equal(
    s.prunedCount,
    0,
    `Expected calm high-inertia operators with 0 rewrites in first 20 ticks (got ${s.prunedCount})`,
  );

  // 3. Interior permanent operators mature across interior crystallized hubs (not ONLY Motor Port feeders!)
  for (let t = 0; t < 35; t++) {
    s = net.step('ABC CBA');
  }
  let interiorPerm = 0;
  for (let b = 0; b < net.branchCount; b++) {
    if ((net.brFlags[b] & FLAG_ALIVE) === 0 || (net.brFlags[b] & FLAG_PERMANENT) === 0) continue;
    if (net.termRole[net.brDst[b]] !== ROLE_MOTOR_PORT) interiorPerm++;
  }
  assert.ok(
    interiorPerm >= 15,
    `Expected permanent operators to mature across interior branches, not just Motor Ports (got interiorPerm=${interiorPerm})`,
  );

  // 4. Spatial balance: growing 1,200 branches distributes cleanly across open interior rather than orbiting the perimeter rim!
  net.growBurst(1200, 'ABC CBA');
  let interiorTerms = 0;
  let rimTerms = 0;
  for (let id = 16; id < net.termCount; id++) {
    const dist = Math.hypot(net.termX[id] - 0.5, net.termY[id] - 0.5);
    if (dist > 0.43) rimTerms++;
    else interiorTerms++;
  }
  assert.ok(
    interiorTerms > rimTerms * 2,
    `Expected organic interior canopy instead of perimeter rim pile-up (interior=${interiorTerms}, rim=${rimTerms})`,
  );
});





