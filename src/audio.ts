// Layer-0 Burst Resonance Audio Engine (Raised 440 Hz Base Pitch + 8 Independent Motor Resonance Profiles)
// - Pure discrete bursts triggered when Motor Ports (M0..M7) fire (NO continuous background hum/drone!).
// - When live audio (Mic or Audio File) is connected, the ACTUAL live incoming audio passes through an
//   8-channel parallel BiquadFilter resonance bank sculpted by whichever Motor Port's resonance profile just fired!
// - When no live hardware audio is present, each firing Motor Port emits a crisp, bright enveloped harmonic burst
//   tuned to its own 8-band spectral ratios and Chron dynamics (lock -> Q sharpness, beat -> rhythmic shimmer).

import { splitTokenAndElastic } from './grammar.ts';
import type { ChronState, MotorResonanceProfile } from './network.ts';

export type SynthMode = 'resonance' | 'harmonic' | 'pdm';

// Pure dimensionless relative harmonic ratios (just intonation across 1 octave) projected onto raised carrierHz (440 Hz)
const BASE8_RATIOS = [1.0, 1.125, 1.25, 1.3333, 1.5, 1.6667, 1.875, 2.0];

export interface MotorResonatorParams {
  index: number;
  freqHz: number;
  q: number;
  gain: number;
  burstSec: number;
  pan: number;
}

/**
 * Principle I + V — Pure dimensionless octave projection from a Motor Port's own Resonance Profile + Chron state
 * onto concrete resonator parameters (Hz, Q, gain, tickHz-synced burst length, stereo pan).
 * Zero magic floats: all frequency/Q ratios are pure powers of 2^(k/8), and burst duration tracks live tickHz!
 */
export function computeMotorResonatorParams(
  profile: MotorResonanceProfile,
  carrierHz = 440,
  tickHz = 10,
): MotorResonatorParams {
  const idx = profile.index & 7;
  const baseF = carrierHz * BASE8_RATIOS[idx];
  const centroidShift = Math.pow(2, (profile.centroid - 3.5) / 8);
  const polarityShift = Math.pow(2, profile.chronPolarity / 8);
  const freqHz = Math.max(
    carrierHz * 0.5,
    Math.min(carrierHz * 8, baseF * profile.placeScale * centroidShift * polarityShift),
  );

  // Pure octave power of 2 for Q: 2^1 = 2 neutral, 2^3 = 8 at full Chron lock, 2^0 = 1 at full opponent beat
  const q = Math.pow(2, 1 + 2 * profile.chronLock - profile.chronBeat);

  // Sync burst length directly to live simulation clock period (1 / tickHz), modulated by Chron lock/beat
  const basePeriod = Math.max(0.08, Math.min(0.32, 1 / Math.max(1, tickHz)));
  const burstSec = Math.max(
    0.06,
    Math.min(0.4, basePeriod * (1 + 0.5 * profile.chronLock - 0.25 * profile.chronBeat)),
  );

  // Peak energy scales cleanly in quarters with fire charge and firing state
  const gain = Math.max(0.125, Math.min(0.75, 0.25 + profile.charge * 0.25 + (profile.fired ? 0.25 : 0)));

  // Spread M0..M7 across stereo panorama (-0.75 .. +0.75) so each motor has spatial identity
  const pan = ((idx / 7) * 2 - 1) * 0.75;

  return { index: idx, freqHz, q, gain, burstSec, pan };
}

/**
 * Principle I + III + V — Base-8 Octave-Phrased Burst Cadence:
 * Coalesces asynchronous motor fires into coherent unified harmonic chord bursts rather than chaotic polyrhythms:
 * - Active change / search: half-octave pulse (4 ticks = 400ms at 10 Hz)
 * - Opponent beat tension: quarter-octave pulse (2 ticks = 200ms at 10 Hz)
 * - Chron-locked steady state (unchanged chord): calm 2-octave breathing rest (16 ticks = 1.6s at 10 Hz)
 */
export function computeBurstCadenceMs(
  tickHz: number,
  chron?: ChronState,
  unchangedState = false,
): number {
  const periodMs = 1000 / Math.max(1, tickHz);
  if (chron && chron.regime === 'FAINT_OVERLAP' && chron.lockRatio >= 0.75 && unchangedState) {
    return Math.max(1200, Math.min(2400, periodMs * 16));
  }
  if (chron && chron.regime === 'OPPONENT_BEAT') {
    return Math.max(180, Math.min(450, periodMs * 2));
  }
  return Math.max(240, Math.min(900, periodMs * 4));
}

export class Layer0AudioSynth {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private liveInputBus: GainNode | null = null;
  private dryBurstGate: GainNode | null = null;
  private motorFilters: BiquadFilterNode[] = [];
  private motorGates: GainNode[] = [];
  private bankReady = false;
  private connectedLiveSource: AudioNode | null = null;
  private liveSourceActive = false;

  enabled = false;
  mode: SynthMode = 'harmonic'; // Rich Harmonic Burst default (Live Resonance Bank & PDM 1 click away!)
  carrierHz = 440; // Raised default A4 projection lens (bright & clear on phone speakers)
  tickHz = 10; // Live simulation tick rate — drives burst duration & octave phrasing with zero hardcoded ms!
  wetMix = 0.85; // 0..1 resonance wet mix for live audio pass-through bursts
  lastBurstCount = 0;
  private lastBurstAt = 0;
  private lastSpokenSig = '';

  private bandHz(b: number): number {
    return this.carrierHz * BASE8_RATIOS[b & 7];
  }

  /**
   * Attach a shared AudioContext (e.g., from SoundToWordPipeline) so live Mic/File nodes
   * can connect directly into the 8-motor parallel resonance filter bank without cross-context errors.
   */
  attachContext(sharedCtx: AudioContext): void {
    if (this.ctx === sharedCtx) return;
    this.ctx = sharedCtx;
    this.bankReady = false;
    this.motorFilters = [];
    this.motorGates = [];
    this.liveInputBus = null;
    this.dryBurstGate = null;
    this.compressor = null;
    this.masterGain = null;
  }

  getAudioContext(): AudioContext | null {
    return this.ensureContext();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Build the 8-Motor Parallel Resonance Filter Bank for live incoming audio bursts.
   * Every motor gate rests at complete silence (0.0001) between bursts — zero continuous hum!
   */
  private ensureResonanceBank(ctx: AudioContext): void {
    if (this.bankReady) return;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-16, ctx.currentTime);
    comp.knee.setValueAtTime(18, ctx.currentTime);
    comp.ratio.setValueAtTime(6, ctx.currentTime);
    comp.attack.setValueAtTime(0.005, ctx.currentTime);
    comp.release.setValueAtTime(0.12, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.enabled ? 0.82 : 0.0001, ctx.currentTime);

    comp.connect(master);
    master.connect(ctx.destination);

    const inputBus = ctx.createGain();
    inputBus.gain.setValueAtTime(1.35, ctx.currentTime);

    // Gated dry reference path (also silent between bursts!) so user recognizes live voice/sound sculpted by motors
    const dryGate = ctx.createGain();
    dryGate.gain.setValueAtTime(0.0001, ctx.currentTime);
    inputBus.connect(dryGate);
    dryGate.connect(comp);

    this.motorFilters = [];
    this.motorGates = [];

    for (let m = 0; m < 8; m++) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(this.bandHz(m), ctx.currentTime);
      filt.Q.setValueAtTime(4.5, ctx.currentTime);

      const gate = ctx.createGain();
      gate.gain.setValueAtTime(0.0001, ctx.currentTime);

      inputBus.connect(filt);
      filt.connect(gate);
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(((m / 7) * 2 - 1) * 0.68, ctx.currentTime);
        gate.connect(panner);
        panner.connect(comp);
      } else {
        gate.connect(comp);
      }

      this.motorFilters.push(filt);
      this.motorGates.push(gate);
    }

    this.compressor = comp;
    this.masterGain = master;
    this.liveInputBus = inputBus;
    this.dryBurstGate = dryGate;
    this.bankReady = true;
  }

  /**
   * Tap a live incoming AudioNode (Mic MediaStreamSource or Audio File MediaElementSource)
   * directly into the 8-motor parallel resonance burst filter bank!
   */
  connectLiveInput(source: AudioNode | null, sharedCtx: AudioContext | null): void {
    if (this.connectedLiveSource && this.liveInputBus) {
      try {
        this.connectedLiveSource.disconnect(this.liveInputBus);
      } catch {
        // ignore if already disconnected
      }
    }
    this.connectedLiveSource = null;
    this.liveSourceActive = false;

    if (!source || !sharedCtx) return;

    this.attachContext(sharedCtx);
    this.ensureResonanceBank(sharedCtx);
    if (this.liveInputBus) {
      source.connect(this.liveInputBus);
      this.connectedLiveSource = source;
      this.liveSourceActive = true;
    }
  }

  hasLiveAudioInput(): boolean {
    return this.liveSourceActive;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureResonanceBank(ctx);
    if (this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(on ? 0.82 : 0.0001, now, 0.04);
    }
    if (!on) {
      // Silence all motor burst gates immediately when toggled off
      const now = ctx.currentTime;
      for (let m = 0; m < this.motorGates.length; m++) {
        this.motorGates[m].gain.cancelScheduledValues(now);
        this.motorGates[m].gain.setTargetAtTime(0.0001, now, 0.02);
      }
      if (this.dryBurstGate) {
        this.dryBurstGate.gain.cancelScheduledValues(now);
        this.dryBurstGate.gain.setTargetAtTime(0.0001, now, 0.02);
      }
    }
  }

  /**
   * Fire discrete audio bursts for every firing Motor Port using each motor's OWN Resonance Profile & Chron state:
   * - If live audio (Mic/File) is connected and mode === 'resonance', opens crisp enveloped filter-bank bursts
   *   on the ACTUAL live incoming audio for each firing motor!
   * - Otherwise emits bright, crisp 440Hz-anchored polyphonic resonance bursts for each firing motor and returns
   *   completely to silence between bursts.
   */
  triggerMotorBursts(
    profiles: readonly MotorResonanceProfile[],
    chron?: ChronState,
    pdmScanline?: Float32Array,
    force = false,
  ): void {
    if (!this.enabled && !force) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureResonanceBank(ctx);

    const firing = profiles.filter((p) => p.fired);
    const activeSet = firing.length > 0 ? firing : force ? profiles.slice(0, 3) : [];
    if (activeSet.length === 0) return;

    // Sort by harmonic lock + energy so the most coherent motors lead the unified chord
    const ranked = activeSet
      .slice()
      .sort((a, b) => b.chronLock + b.charge - (a.chronLock + a.charge))
      .slice(0, 3);
    const sig = ranked.map((p) => `${p.index}:${p.word}`).join('|');
    const unchanged = sig === this.lastSpokenSig;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Base-8 octave phrasing: half-octave groove on change, calm 2-octave breathing rest when Chron-locked!
    const minGapMs = computeBurstCadenceMs(this.tickHz, chron, unchanged);
    if (!force && nowMs - this.lastBurstAt < minGapMs) return;

    this.lastSpokenSig = sig;
    this.lastBurstAt = nowMs;
    this.lastBurstCount++;

    if (this.mode === 'pdm' && pdmScanline && pdmScanline.length > 0) {
      this.playShortPdmBurst(ctx, pdmScanline);
      return;
    }

    // 1. LIVE AUDIO RESONANCE BURSTS: sculpt the actual live incoming audio through each firing motor's resonator!
    if (this.mode === 'resonance' && this.liveSourceActive && this.motorFilters.length >= 8) {
      this.fireLiveResonanceBankBursts(ctx, ranked, chron);
      return;
    }

    // 2. RICH HARMONIC BURST CHORD (440 Hz raised register, unified onset — zero endless polyrhythmic chatter!)
    this.fireSynthMotorBursts(ctx, ranked, chron);
  }

  /**
   * Backwards-compatible single-token burst trigger (used for quick one-shot preview clicks).
   */
  trigger(token: string, pdmScanline?: Float32Array, force = false): void {
    if (!this.enabled && !force) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.mode === 'pdm' && pdmScanline && pdmScanline.length > 0) {
      this.playShortPdmBurst(ctx, pdmScanline);
      return;
    }

    const spec = this.analyzeWordSpectrum(token);
    const fakeProfile: MotorResonanceProfile = {
      index: 0,
      terminalId: 0,
      word: token || 'A',
      charge: 1,
      fired: true,
      bandWeights: spec.weights,
      centroid: spec.centroid,
      slope: Math.max(-1, Math.min(1, spec.slope * 0.25)),
      placeScale: spec.placeScale,
      chronLock: 0.65,
      chronBeat: 0.125,
      chronPolarity: 0.25,
    };
    this.fireSynthMotorBursts(ctx, [fakeProfile]);
  }

  private fireLiveResonanceBankBursts(
    ctx: AudioContext,
    motors: readonly MotorResonanceProfile[],
    chron?: ChronState,
  ): void {
    const now = ctx.currentTime;
    const beatPulse = chron && chron.beatRate >= 0.375 ? 0.85 : 1.0;
    let maxDur = 0.16;

    for (let i = 0; i < motors.length; i++) {
      const p = motors[i];
      const m = p.index & 7;
      const filt = this.motorFilters[m];
      const gate = this.motorGates[m];
      if (!filt || !gate) continue;

      const params = computeMotorResonatorParams(p, this.carrierHz, this.tickHz);
      if (params.burstSec > maxDur) maxDur = params.burstSec;

      // Tune this motor's own bandpass resonator frequency & Chron-driven Q
      filt.frequency.cancelScheduledValues(now);
      filt.frequency.setTargetAtTime(params.freqHz, now, 0.012);
      filt.Q.cancelScheduledValues(now);
      filt.Q.setTargetAtTime(params.q, now, 0.015);

      // Open clean burst gate on the live incoming audio (then close cleanly back to silence!)
      const peakGain = Math.min(1.6, (0.55 + params.gain * 1.4) * this.wetMix * beatPulse);
      gate.gain.cancelScheduledValues(now);
      gate.gain.setValueAtTime(Math.max(0.0001, gate.gain.value), now);
      gate.gain.linearRampToValueAtTime(peakGain, now + 0.016);
      gate.gain.exponentialRampToValueAtTime(0.0001, now + params.burstSec);
    }

    // Subtle gated dry live-audio contour so user clearly hears their live input sculpted in bursts
    if (this.dryBurstGate) {
      const dryPeak = Math.max(0.0001, (1 - this.wetMix) * 0.45);
      this.dryBurstGate.gain.cancelScheduledValues(now);
      this.dryBurstGate.gain.setValueAtTime(Math.max(0.0001, this.dryBurstGate.gain.value), now);
      this.dryBurstGate.gain.linearRampToValueAtTime(dryPeak, now + 0.016);
      this.dryBurstGate.gain.exponentialRampToValueAtTime(0.0001, now + maxDur);
    }
  }

  /**
   * Rich, cohesive per-motor Harmonic Burst triad synthesizer (raised 440 Hz base pitch, zero continuous drone!).
   * Launches the top 1..3 firing motors phase-aligned as a unified harmonic chord shaped by Chron lock & beat.
   */
  private fireSynthMotorBursts(
    ctx: AudioContext,
    motors: readonly MotorResonanceProfile[],
    chron?: ChronState,
  ): void {
    const now = ctx.currentTime;
    const outDest = this.compressor ?? ctx.destination;
    // Cap simultaneous burst voices per phrase to top 3 coherent motors for warm musical clarity
    const chosen = motors.slice(0, 3);
    const normScale = 1 / Math.sqrt(chosen.length);

    for (let i = 0; i < chosen.length; i++) {
      const p = chosen[i];
      const params = computeMotorResonatorParams(p, this.carrierHz, this.tickHz);
      const dur = Math.max(0.16, params.burstSec * 1.5);

      // Per-motor resonant bandpass filter sculpting the motor's own harmonic chirp burst
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.setValueAtTime(Math.min(10, params.q * 0.75), now);
      filt.frequency.setValueAtTime(params.freqHz, now);
      const bend = Math.pow(2, Math.max(-0.25, Math.min(0.25, p.slope * 0.25)));
      filt.frequency.exponentialRampToValueAtTime(
        Math.max(this.carrierHz * 0.5, Math.min(this.carrierHz * 8, params.freqHz * bend)),
        now + dur,
      );

      const env = ctx.createGain();
      const peak = Math.min(0.32, params.gain * 0.46 * normScale);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.014);
      // Opponent beat introduces a crisp mid-burst dip/shimmer!
      if (p.chronBeat >= 0.375 || (chron && chron.beatRate >= 0.375)) {
        env.gain.linearRampToValueAtTime(peak * 0.35, now + dur * 0.45);
        env.gain.linearRampToValueAtTime(peak * 0.85, now + dur * 0.62);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      // Primary bright carrier + harmonic overtone drawn from motor's dominant band weight
      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(params.freqHz, now);
      osc1.frequency.exponentialRampToValueAtTime(
        Math.max(this.carrierHz * 0.5, Math.min(this.carrierHz * 8, params.freqHz * bend)),
        now + dur,
      );

      let domBand = 0;
      for (let b = 1; b < 8; b++) {
        if ((p.bandWeights[b] ?? 0) > (p.bandWeights[domBand] ?? 0)) domBand = b;
      }
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      const f2 = Math.min(
        this.carrierHz * 8,
        this.bandHz(domBand) * p.placeScale * Math.pow(2, p.chronPolarity / 8),
      );
      osc2.frequency.setValueAtTime(f2, now);
      osc2.frequency.exponentialRampToValueAtTime(
        Math.max(this.carrierHz * 0.5, Math.min(this.carrierHz * 8, f2 * bend)),
        now + dur,
      );

      const mix2 = ctx.createGain();
      mix2.gain.setValueAtTime(0.45, now);

      osc1.connect(filt);
      osc2.connect(mix2);
      mix2.connect(filt);
      filt.connect(env);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(params.pan, now);
        env.connect(panner);
        panner.connect(outDest);
      } else {
        env.connect(outDest);
      }

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + dur + 0.03);
      osc2.stop(now + dur + 0.03);
    }
  }

  private analyzeWordSpectrum(rawToken: string): {
    weights: number[];
    slope: number;
    centroid: number;
    placeScale: number;
  } {
    const { words } = splitTokenAndElastic(rawToken);
    const activeWords = words.length > 0 ? words : ['A'];
    const counts = [0, 0, 0, 0, 0, 0, 0, 0];
    let total = 0;
    let slope = 0;
    let placeSum = 0;

    for (let wIdx = 0; wIdx < activeWords.length; wIdx++) {
      const w = activeWords[wIdx];
      for (let i = 0; i < w.length; i++) {
        const val = Math.max(0, Math.min(25, w.charCodeAt(i) - 65));
        counts[val & 7]++;
        placeSum += val >>> 3;
        total++;
        if (i > 0) {
          const prev = Math.max(0, Math.min(25, w.charCodeAt(i - 1) - 65));
          slope += Math.sign(val - prev);
        }
      }
    }

    const weights = counts.map((c) => (total > 0 ? c / total : 0));
    let centroid = 0;
    for (let b = 0; b < 8; b++) centroid += b * weights[b];
    const avgPlace = total > 0 ? placeSum / total : 0;
    return {
      weights,
      slope,
      centroid,
      placeScale: Math.pow(2, avgPlace / 8),
    };
  }

  /**
   * Short discrete 1-bit PDM burst (no continuous drone).
   */
  private playShortPdmBurst(ctx: AudioContext, scanline: Float32Array): void {
    const now = ctx.currentTime;
    const dur = 0.22;
    const sampleRate = ctx.sampleRate;
    const length = Math.max(256, Math.floor(sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Higher playback stride to match raised 440 Hz register
    const stepSamples = Math.max(1, Math.round(sampleRate / Math.max(880, this.carrierHz * 4)));
    for (let i = 0; i < length; i++) {
      const env = Math.sin((Math.PI * i) / length);
      const bitIdx = Math.floor(i / stepSamples) % scanline.length;
      data[i] = scanline[bitIdx] * 0.18 * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(this.carrierHz * 2, now);
    filt.Q.setValueAtTime(2.0, now);

    src.connect(filt);
    filt.connect(this.compressor ?? ctx.destination);
    src.start(now);
  }
}
