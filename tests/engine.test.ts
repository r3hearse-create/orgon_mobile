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
  evaluatePackedWordGroup,
  flipTokenPolarity,
  inhibit32,
  packGenome,
  packWordGroup,
  popcount32,
  swapWordPhase,
  unpackGenome,
  unpackWordGroup,
  type Operator,
} from '../src/grammar.ts';
import {
  FLAG_PERMANENT,
  ROLE_INPUT_PORT,
  ROLE_MOTOR_PORT,
  WaveSoANetwork,
  maxLenForDepth,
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

test('continuous depth gradient slows signal speed and expands max length monotonically', () => {
  assert.equal(speedStrideForDepth(0), 1);
  assert.ok(speedStrideForDepth(15) > speedStrideForDepth(0));
  assert.equal(maxLenForDepth(0), 4);
  assert.equal(maxLenForDepth(15), 12);
  for (let z = 1; z <= 15; z++) {
    assert.ok(speedStrideForDepth(z) >= speedStrideForDepth(z - 1));
    assert.ok(maxLenForDepth(z) >= maxLenForDepth(z - 1));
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
  assert.equal(catchRes.stats.depthProfile.length, 16);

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
    pruneThreshold: 36,
    seed: 101,
  });

  // Alternating sequence: an instantaneous echo repeater always suffers polarity mismatch!
  const seq = ['ABC', 'CBA'];
  let earlySurprise = 0;
  for (let i = 0; i < 12; i++) {
    earlySurprise += net.step(seq[i & 1]).avgSurprise;
  }
  earlySurprise /= 12;

  for (let i = 12; i < 140; i++) {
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
    pruneThreshold: 40,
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

test('Defaults (snapRadius 0.048, growthPerTick 7), Motor Fire vs Content separation, and Unified Multi-Layer Internal World Bit-Board', () => {
  const net = new WaveSoANetwork({ maxNodes: 8192, seed: 303 });
  assert.equal(net.snapRadius, 0.048);
  assert.equal(net.growthPerTick, 7);

  let stats = net.getStats();
  for (let i = 0; i < 25; i++) {
    stats = net.step('ABC CBA');
  }
  assert.ok(stats.totalMotorFires >= 1, `Expected accumulated signal fire to trigger motor ports (got ${stats.totalMotorFires})`);

  const snap = net.getInternalWorldSnapshot();
  assert.equal(snap.layers.length, 16);
  assert.equal(snap.motorPorts.length, 8);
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
