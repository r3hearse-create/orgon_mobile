// Layer-0 Web Audio Synthesizer: Fluid Continuous Gliding Chirps (8-Band Formant Bank) & Raw 1-Bit PDM Mode

import { splitTokenAndElastic } from './grammar.ts';

export type SynthMode = 'harmonic' | 'pdm';

// Pure dimensionless relative harmonic ratios (just intonation across 1 octave) projected onto carrierHz
const BASE8_RATIOS = [1.0, 1.125, 1.25, 1.3333, 1.5, 1.6667, 1.875, 2.0];

export class Layer0AudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private formantFilter: BiquadFilterNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private voiceOscs: OscillatorNode[] = [];
  private voiceGains: GainNode[] = [];
  private continuousStarted = false;

  enabled = false;
  mode: SynthMode = 'harmonic';
  carrierHz = 220; // Arbitrary projection lens carrier (word container holds only relative ratios!)
  private lastUpdateAt = 0;

  private bandHz(b: number): number {
    return this.carrierHz * BASE8_RATIOS[b & 7];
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
   * Initialize the persistent 8-oscillator continuous fluid chirp bank + resonant formant filter.
   * Voices stay alive and glide smoothly with zero clicks or staccato gaps!
   */
  private ensureContinuousBank(ctx: AudioContext): void {
    if (this.continuousStarted) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, ctx.currentTime);
    filter.Q.setValueAtTime(3.2, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);

    filter.connect(master);
    master.connect(ctx.destination);

    this.formantFilter = filter;
    this.masterGain = master;

    this.voiceOscs = [];
    this.voiceGains = [];

    for (let b = 0; b < 8; b++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      // Blend sine (lower warmth) and triangle (upper shimmer) for organic vocal richness
      osc.type = b < 4 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(this.bandHz(b), ctx.currentTime);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);

      osc.connect(gain);
      gain.connect(filter);
      osc.start();

      this.voiceOscs.push(osc);
      this.voiceGains.push(gain);
    }

    // Subtle continuous elastic-fill drone oscillator (A.n background anchor)
    const dOsc = ctx.createOscillator();
    const dGain = ctx.createGain();
    dOsc.type = 'sine';
    dOsc.frequency.setValueAtTime(this.bandHz(0) * 0.5, ctx.currentTime);
    dGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    dOsc.connect(dGain);
    dGain.connect(filter);
    dOsc.start();
    this.droneOsc = dOsc;
    this.droneGain = dGain;

    this.continuousStarted = true;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (on) {
      this.ensureContinuousBank(ctx);
      if (this.masterGain) {
        const now = ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.55, now, 0.25);
      }
    } else if (this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.18);
    }
  }

  /**
   * Update the fluid continuous soundscape (when enabled) or play a long 1.2s gliding chirp preview (when force=true).
   */
  trigger(token: string, pdmScanline?: Float32Array, force = false): void {
    if (!this.enabled && !force) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const nowMs = performance.now();

    if (this.mode === 'pdm' && pdmScanline && pdmScanline.length > 0) {
      if (!force && nowMs - this.lastUpdateAt < 520) return;
      this.lastUpdateAt = nowMs;
      this.playFluidPDM(ctx, pdmScanline);
      return;
    }

    // When SOUND: ON, smoothly steer the persistent continuous voice bank every ~280ms
    if (this.enabled && !force) {
      if (nowMs - this.lastUpdateAt < 280) return;
      this.lastUpdateAt = nowMs;
      this.ensureContinuousBank(ctx);
      this.steerContinuousChirp(ctx, token, 0.95);
      return;
    }

    // Manual one-shot "▶ HEAR L0" preview: lush 1.25s continuous gliding chirp phrase
    this.lastUpdateAt = nowMs;
    this.playOneShotFluidChirp(ctx, token);
  }

  private analyzeWordSpectrum(rawToken: string): {
    weights: number[];
    slope: number;
    centroid: number;
    wordCount: number;
    placeScale: number;
    elasticOct: number | null;
  } {
    const { words, elastic } = splitTokenAndElastic(rawToken);
    const activeWords = words.length > 0 ? words : ['A'];
    const counts = [0, 0, 0, 0, 0, 0, 0, 0];
    let total = 0;
    let slope = 0;
    let placeSum = 0;

    for (let wIdx = 0; wIdx < activeWords.length; wIdx++) {
      const w = activeWords[wIdx];
      const wordWeight = wIdx === 0 ? 1.0 : 0.82;
      for (let i = 0; i < w.length; i++) {
        const val = Math.max(0, Math.min(25, w.charCodeAt(i) - 65));
        const oct = val & 7;
        const place8 = val >>> 3; // 0 (A-H), 1 (I-P), 2 (Q-X), 3 (Y-Z)
        counts[oct] += wordWeight;
        placeSum += place8 * wordWeight;
        total += wordWeight;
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
    // Higher base-8 places shift smoothly up in octave register
    const placeScale = Math.pow(1.42, avgPlace);

    return {
      weights,
      slope,
      centroid,
      wordCount: activeWords.length,
      placeScale,
      elasticOct: elastic ? elastic.oct : null,
    };
  }

  /**
   * Fluidly glide the persistent 8-oscillator bank to the new word's spectrum & chirp trajectory.
   */
  private steerContinuousChirp(ctx: AudioContext, rawToken: string, glideSec: number): void {
    const { weights, slope, centroid, wordCount, placeScale, elasticOct } =
      this.analyzeWordSpectrum(rawToken);
    const now = ctx.currentTime;
    const bendRatio = Math.pow(2, Math.max(-0.42, Math.min(0.42, slope * 0.11)));

    for (let b = 0; b < 8; b++) {
      const osc = this.voiceOscs[b];
      const gain = this.voiceGains[b];
      if (!osc || !gain) continue;

      const w = weights[b];
      const targetAmp = w > 0.01 ? 0.025 + w * 0.16 : 0.0001;
      const baseF = this.bandHz(b) * placeScale * (wordCount >= 2 && (b & 1) === 1 ? 1.005 : 1.0);
      const targetF = Math.max(70, Math.min(2800, baseF * bendRatio));

      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(targetAmp, now, 0.24);

      osc.frequency.cancelScheduledValues(now);
      osc.frequency.setValueAtTime(Math.max(60, osc.frequency.value), now);
      osc.frequency.exponentialRampToValueAtTime(targetF, now + glideSec);
    }

    // Smooth resonant formant filter sweeps with spectral centroid & chirp slope
    if (this.formantFilter) {
      const cutoff = 380 + centroid * 240 + (slope > 0 ? 320 : slope < 0 ? -120 : 0);
      this.formantFilter.frequency.cancelScheduledValues(now);
      this.formantFilter.frequency.setTargetAtTime(Math.max(240, Math.min(3400, cutoff)), now, 0.3);
    }

    // Elastic background fill drone (A.n) glides gently underneath
    if (this.droneOsc && this.droneGain) {
      if (elasticOct !== null) {
        this.droneOsc.frequency.setTargetAtTime(this.bandHz(elasticOct) * 0.5, now, 0.35);
        this.droneGain.gain.setTargetAtTime(0.06, now, 0.35);
      } else {
        this.droneGain.gain.setTargetAtTime(0.0001, now, 0.35);
      }
    }
  }

  /**
   * Lush 1.25s continuous gliding chirp phrase for manual "▶ HEAR L0" clicks.
   */
  private playOneShotFluidChirp(ctx: AudioContext, rawToken: string): void {
    const { words, elastic } = splitTokenAndElastic(rawToken);
    const activeWords = words.length > 0 ? words : ['A'];
    const now = ctx.currentTime;
    const phraseDur = Math.min(2.0, 0.95 + (activeWords.length - 1) * 0.45);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(3.0, now);
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + phraseDur * 0.55);
    filter.frequency.exponentialRampToValueAtTime(640, now + phraseDur);
    filter.connect(ctx.destination);

    // Compute per-word target weights & slopes to glide seamlessly from word 0 -> word N
    const stages = activeWords.map((w) => this.analyzeWordSpectrum(w));

    for (let b = 0; b < 8; b++) {
      let maxW = 0;
      for (const st of stages) if (st.weights[b] > maxW) maxW = st.weights[b];
      if (maxW < 0.01) continue;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = b < 4 ? 'sine' : 'triangle';

      const segDur = phraseDur / stages.length;
      const fStart = this.bandHz(b);
      osc.frequency.setValueAtTime(fStart, now);
      gain.gain.setValueAtTime(0.0008, now);

      stages.forEach((st, idx) => {
        const tMid = now + idx * segDur + segDur * 0.5;
        const tEnd = now + (idx + 1) * segDur;
        const bend = Math.pow(2, Math.max(-0.42, Math.min(0.42, st.slope * 0.12)));
        const targetF = Math.max(70, Math.min(2400, this.bandHz(b) * bend));
        const amp = Math.max(0.001, st.weights[b] * 0.14);

        osc.frequency.exponentialRampToValueAtTime(targetF, tEnd);
        gain.gain.linearRampToValueAtTime(amp, tMid);
      });

      gain.gain.exponentialRampToValueAtTime(0.0008, now + phraseDur);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
      osc.stop(now + phraseDur + 0.04);
    }

    if (elastic) {
      const dOsc = ctx.createOscillator();
      const dGain = ctx.createGain();
      dOsc.type = 'sine';
      dOsc.frequency.setValueAtTime(this.bandHz(elastic.oct) * 0.5, now);
      dGain.gain.setValueAtTime(0.0008, now);
      dGain.gain.linearRampToValueAtTime(0.055, now + 0.18);
      dGain.gain.exponentialRampToValueAtTime(0.0008, now + phraseDur);
      dOsc.connect(dGain);
      dGain.connect(filter);
      dOsc.start(now);
      dOsc.stop(now + phraseDur + 0.04);
    }
  }

  /**
   * Longer, smoothly crossfaded 0.8s 1-Bit Pulse-Density Modulation (PDM) scanline grain.
   */
  private playFluidPDM(ctx: AudioContext, scanline: Float32Array): void {
    const repeats = 96;
    const len = scanline.length * repeats;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);

    let lp = 0;
    const alpha = 0.12;
    for (let r = 0; r < repeats; r++) {
      // Smooth Hann-like envelope so overlapping grains feel fluid and continuous
      const env = Math.sin((r / repeats) * Math.PI);
      for (let i = 0; i < scanline.length; i++) {
        lp += alpha * (scanline[i] - lp);
        ch[r * scanline.length + i] = lp * 0.16 * env;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
  }
}
