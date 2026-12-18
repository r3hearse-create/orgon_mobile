// Universal Scale-Invariant Waveform-to-Word Filter Pipeline
// Words act as pure dimensionless wave containers (relative ratios, sum p_i = 1, ZERO absolute amplitude or fixed Hz):
// - Amplitude Invariant: w(t) and 1000 * w(t) produce the EXACT same wave word.
// - Scale / Frequency Invariant: A..H self-frame around the waveform's own active support [lo..hi].
// - Progressive Filtering: adjusting symbolBudget distills any waveform down to its ratio skeleton,
//   folding dropped tail ratios into elastic background fill (L.n) so totals never run off.

export interface WaveFilterOptions {
  symbolBudget?: number; // filter resolution: 3 (coarse skeleton) .. 12 (fine multi-word container)
  minBandRatio?: number; // relative ratio below which a band folds into elastic fill (default 0.065)
  splitValleys?: boolean; // split bimodal / multi-peak shapes into distinct phase-ordered words
}

export interface WaveContainerResult {
  wordString: string; // e.g. "AABBC EFFG A.2"
  words: string[];
  elasticLabel: string | null;
  ratios: number[]; // pure normalized 8-band probability ratios r[0..7] (sum = 1)
  centroid: number; // 0..7 dimensionless center of mass inside self-framed container
  slope: number; // relative centroid shift (rising >= 0 vs falling < 0)
  concentration: number; // 0..1 dimensionless sharpness (1 = single peak, 0 = flat uniform)
  supportSpan: number; // 0..1 fraction of input window occupied by active support
}

export const BAND_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

/**
 * Self-Frame ANY arbitrary waveform or spectral array (length N >= 1) into 8 pure relative ratios (sum = 1).
 * 1. Cancels absolute amplitude completely (divides by own peak).
 * 2. Finds the waveform's own active support [lo..hi] (relative >= 5% of peak) — zero hardcoded Hz!
 * 3. Pools [lo..hi] cleanly into 8 dimensionless bands A..H normalized to sum = 1.
 */
export function extractSelfFramed8Ratios(
  rawValues: ArrayLike<number>,
  bipolar = false,
): { ratios: number[]; supportSpan: number; flat: boolean } {
  const n = rawValues.length;
  if (n === 0) {
    return { ratios: [0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125], supportSpan: 0, flat: true };
  }

  // Step 1: Rectify / clamp and find signal's own peak (completely amplitude-invariant!)
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const v = bipolar ? Math.abs(rawValues[i]) : Math.max(0, rawValues[i]);
    if (v > peak) peak = v;
  }

  // Pure zero signal -> uniform dimensionless flat ratio container
  if (peak === 0) {
    return { ratios: [0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125], supportSpan: 0, flat: true };
  }

  // Step 2: Self-frame active support [lo..hi] relative to signal's OWN peak (>= 1/64 of peak, 1 octave-sq below peak)
  const relFloor = peak / 64;
  let lo = -1;
  let hi = -1;
  for (let i = 0; i < n; i++) {
    const v = bipolar ? Math.abs(rawValues[i]) : Math.max(0, rawValues[i]);
    if (v >= relFloor) {
      if (lo === -1) lo = i;
      hi = i;
    }
  }
  if (lo === -1) {
    lo = 0;
    hi = n - 1;
  }

  // If the input already has exactly 8 pre-framed bands, preserve 1:1 alignment without cropping empty outer slots
  if (n === 8) {
    lo = 0;
    hi = 7;
  } else {
    // Ensure a minimum span of 8 bins when possible so narrow spikes still map smoothly across A..H
    const minSpan = Math.min(n - 1, 7);
    if (hi - lo < minSpan) {
      const mid = (lo + hi) * 0.5;
      lo = Math.max(0, Math.floor(mid - minSpan * 0.5));
      hi = Math.min(n - 1, lo + minSpan);
      lo = Math.max(0, hi - minSpan);
    }
  }

  const spanLen = hi - lo + 1;
  const supportSpan = spanLen / n;

  // Step 3: Pool active support [lo..hi] into 8 dimensionless bands via linear interpolation / averaging
  const acc = [0, 0, 0, 0, 0, 0, 0, 0];
  const cnt = [0, 0, 0, 0, 0, 0, 0, 0];

  if (spanLen === 8) {
    for (let b = 0; b < 8; b++) {
      const v = bipolar ? Math.abs(rawValues[lo + b]) : Math.max(0, rawValues[lo + b]);
      acc[b] = v / peak;
      cnt[b] = 1;
    }
  } else {
    for (let i = 0; i < spanLen; i++) {
      const v = bipolar ? Math.abs(rawValues[lo + i]) : Math.max(0, rawValues[lo + i]);
      const pos = (i * 8) / spanLen;
      const b = Math.min(7, Math.floor(pos));
      acc[b] += v / peak;
      cnt[b]++;
    }
  }

  let sum = 0;
  for (let b = 0; b < 8; b++) {
    acc[b] = cnt[b] > 0 ? acc[b] / cnt[b] : 0;
    sum += acc[b];
  }

  if (sum <= 0) {
    return { ratios: [0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125], supportSpan, flat: true };
  }

  const ratios = acc.map((v) => v / sum);
  return { ratios, supportSpan, flat: false };
}

/**
 * Filter ANY raw waveform or spectrum (arbitrary length, arbitrary amplitude, arbitrary frequency scale)
 * down into a dimensionless Base-8 Wave Container word-group + elastic background fill (L.n).
 */
export function encodeWaveformToWaveWord(
  rawValues: ArrayLike<number>,
  prevRatios?: readonly number[] | null,
  opts: WaveFilterOptions & { bipolar?: boolean } = {},
): WaveContainerResult {
  const { ratios, supportSpan, flat } = extractSelfFramed8Ratios(rawValues, opts.bipolar ?? false);
  return encodeRatiosToWaveWord(ratios, prevRatios, opts, supportSpan, flat);
}

/**
 * Core Pure-Ratio Quantizer: converts 8 normalized ratios (sum = 1) into a base-8 wave word container.
 * 100% amplitude-free and scale-invariant.
 */
export function encodeRatiosToWaveWord(
  inputRatios: readonly number[],
  prevRatios?: readonly number[] | null,
  opts: WaveFilterOptions = {},
  supportSpan = 1,
  isFlat = false,
): WaveContainerResult {
  const budget = Math.max(3, Math.min(64, opts.symbolBudget ?? 16));
  const minRatio = opts.minBandRatio ?? 1 / 16; // Half of one uniform 8-band share (0.5 * 1/8 = 1/16)
  const splitValleys = opts.splitValleys ?? true;

  // Enforce pure normalization (sum = 1) regardless of caller scaling
  let sum = 0;
  const raw = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let b = 0; b < 8; b++) {
    const v = Math.max(0, inputRatios[b] ?? 0);
    raw[b] = v;
    sum += v;
  }

  if (isFlat || sum <= 0) {
    return {
      wordString: 'A A.8',
      words: ['A'],
      elasticLabel: 'A.8',
      ratios: [0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125],
      centroid: 3.5,
      slope: 0,
      concentration: 0,
      supportSpan,
    };
  }

  const ratios = raw.map((v) => v / sum);

  // Dimensionless spectral centroid (0..7) and concentration (inverse entropy / peakiness)
  let centroid = 0;
  let entropy = 0;
  for (let b = 0; b < 8; b++) {
    centroid += b * ratios[b];
    if (ratios[b] > 1e-9) entropy -= ratios[b] * Math.log2(ratios[b]);
  }
  const concentration = Math.max(0, Math.min(1, 1 - entropy / 3)); // log2(8) = 3 bits max entropy

  // Relative centroid shift (chirp slope) against previous normalized ratios
  let slope = 0;
  if (prevRatios && prevRatios.length >= 8) {
    let pSum = 0;
    for (let b = 0; b < 8; b++) pSum += Math.max(0, prevRatios[b] ?? 0);
    if (pSum > 0) {
      let prevCentroid = 0;
      for (let b = 0; b < 8; b++) prevCentroid += b * (Math.max(0, prevRatios[b] ?? 0) / pSum);
      slope = centroid - prevCentroid;
    }
  }
  // If stationary / single frame, infer slope from dimensionless skew across the container
  if (Math.abs(slope) < 1 / 64) {
    const lowHalf = ratios[0] + ratios[1] + ratios[2] + ratios[3];
    const highHalf = ratios[4] + ratios[5] + ratios[6] + ratios[7];
    slope = (highHalf - lowHalf) * 0.5;
  }

  // Filter out minor tail ratios below minRatio -> absorb into Elastic Background Fill (A.n)
  let tailRatioSum = 0;
  const activeMask = new Uint8Array(8);
  let activeRatioSum = 0;

  for (let b = 0; b < 8; b++) {
    if (ratios[b] >= minRatio) {
      activeMask[b] = 1;
      activeRatioSum += ratios[b];
    } else {
      tailRatioSum += ratios[b];
    }
  }

  if (activeRatioSum <= 0) {
    let pk = 0;
    for (let b = 1; b < 8; b++) if (ratios[b] > ratios[pk]) pk = b;
    activeMask[pk] = 1;
    activeRatioSum = ratios[pk];
  }

  // Quantize active ratios into proportional letter repeats within the requested filter resolution (budget up to 64!)
  const counts = [0, 0, 0, 0, 0, 0, 0, 0];
  const maxPerBand = Math.max(4, Math.min(24, Math.ceil(budget * 0.6)));
  let allocated = 0;
  for (let b = 0; b < 8; b++) {
    if (!activeMask[b]) continue;
    const c = Math.max(1, Math.round((ratios[b] / activeRatioSum) * budget));
    counts[b] = Math.min(maxPerBand, c);
    allocated += counts[b];
  }

  // Progressive Filtering Down: when budget is tight (e.g. 3..5), shed weakest bands into elastic tail!
  while (allocated > budget) {
    let minB = -1;
    for (let b = 0; b < 8; b++) {
      if (counts[b] > 0 && (minB === -1 || ratios[b] < ratios[minB])) {
        minB = b;
      }
    }
    if (minB === -1) break;
    counts[minB]--;
    allocated--;
    if (counts[minB] === 0) {
      tailRatioSum += ratios[minB];
    }
  }

  // Partition into distinct words across zero gaps OR strict local valleys (dip > 1/16 below BOTH neighbors)
  const groups: Array<{ bands: number[]; deltaRatio: number }> = [];
  if (splitValleys) {
    let cur: number[] = [];
    let gapRun = 0;
    for (let b = 0; b < 8; b++) {
      if (counts[b] > 0) {
        const isLocalValley =
          b > 0 &&
          b < 7 &&
          Math.min(ratios[b - 1], ratios[b + 1]) - ratios[b] > 1 / 16;

        if (cur.length > 0 && (gapRun >= 1 || isLocalValley) && groups.length < 2) {
          groups.push(makeGroupDelta(cur, ratios, prevRatios));
          cur = [];
        }
        cur.push(b);
        gapRun = 0;
      } else if (cur.length > 0) {
        gapRun++;
      }
    }
    if (cur.length > 0) groups.push(makeGroupDelta(cur, ratios, prevRatios));
  } else {
    const all: number[] = [];
    for (let b = 0; b < 8; b++) if (counts[b] > 0) all.push(b);
    if (all.length > 0) groups.push(makeGroupDelta(all, ratios, prevRatios));
  }

  // Multi-word phase ordering: cluster with stronger relative ratio surge leads first
  if (groups.length >= 2) {
    groups.sort((a, b) => b.deltaRatio - a.deltaRatio);
  }

  // Every word is purely relative and anchored at origin A (minBand -> 0 = 'A')!
  // Ascending slope -> starts on A (ABC); descending slope -> reversed relative contour (CBA).
  const words = groups.map((g, gIdx) => {
    const minBand = g.bands[0];
    const ordered = g.bands.slice();
    const rising = gIdx === 0 ? slope >= 0 : g.deltaRatio >= 0;
    if (!rising) ordered.reverse();
    let w = '';
    for (const b of ordered) {
      const relLetter = BAND_LETTERS[Math.max(0, Math.min(7, b - minBand))];
      w += relLetter.repeat(counts[b]);
    }
    return w || 'A';
  });

  // A.n is strictly a compact writing abbreviation for elastic background A-fill (n >= 2)
  const slack = (8 - (allocated % 8)) % 8;
  const tailWeight = Math.round(tailRatioSum * 8);
  const elasticN = Math.max(tailWeight, slack);
  const elasticLabel = elasticN >= 2 ? `A.${Math.min(8, elasticN)}` : null;

  const wordString = elasticLabel ? `${words.join(' ')} ${elasticLabel}` : words.join(' ');

  return {
    wordString,
    words,
    elasticLabel,
    ratios,
    centroid,
    slope,
    concentration,
    supportSpan,
  };
}

function makeGroupDelta(
  bandIdxs: number[],
  ratios: readonly number[],
  prevRatios?: readonly number[] | null,
): { bands: number[]; deltaRatio: number } {
  let deltaRatio = 0;
  for (const b of bandIdxs) {
    if (prevRatios && prevRatios.length >= 8) {
      deltaRatio += ratios[b] - Math.max(0, prevRatios[b] ?? 0);
    } else {
      deltaRatio += ratios[b];
    }
  }
  return { bands: bandIdxs, deltaRatio };
}

export type WaveProbeType =
  | 'bird_chirp'
  | 'whale_sigh'
  | 'vowel_ah'
  | 'pulse_square'
  | 'bio_ecg';

/**
 * Built-in dimensionless waveform probes (sound + 1-bit pulse + non-audio biological ECG)
 * producing arbitrary-length raw spectra/waveforms that pass through the EXACT same self-framed filter.
 */
export function sampleWaveformProbe(probe: WaveProbeType, timeSec: number): Float32Array {
  const N = 64;
  const buf = new Float32Array(N);
  const phase = (timeSec * 0.42) % 1;

  const addLobe = (center: number, width: number, amp: number) => {
    for (let i = 0; i < N; i++) {
      const d = (i - center) / width;
      buf[i] += amp * Math.exp(-0.5 * d * d);
    }
  };

  if (probe === 'bird_chirp') {
    // Rising harmonic sweep inside an arbitrary sub-window
    const c = 8 + phase * 44;
    addLobe(c, 5.5, 1.0);
    addLobe(Math.min(N - 2, c + 12), 4.5, 0.42);
    buf[2] += 0.05;
  } else if (probe === 'whale_sigh') {
    // Slow descending organic sigh
    const c = 52 - phase * 42;
    addLobe(c, 7.0, 1.0);
    addLobe(Math.max(2, c - 10), 6.0, 0.5);
  } else if (probe === 'vowel_ah') {
    // Bimodal vocal formant pair (F1 + F2 separated by a clean spectral valley)
    const vib = Math.sin(timeSec * 2.8) * 3.0;
    addLobe(14 + vib * 0.4, 5.0, 0.92);
    addLobe(46 - vib * 0.6, 5.5, 0.85);
  } else if (probe === 'pulse_square') {
    // Classic odd-harmonic 1-bit square/pulse spectrum (1, 1/3, 1/5, 1/7...) with duty modulation
    const dutyShift = Math.sin(timeSec * 1.6) * 4;
    addLobe(10 + dutyShift, 3.0, 1.0);
    addLobe(26 + dutyShift * 0.5, 3.0, 0.36);
    addLobe(42, 3.0, 0.22);
    addLobe(56, 3.0, 0.14);
  } else {
    // Non-audio biological ECG P-QRS-T waveform envelope (filtered down by the exact same wave container!)
    const shift = Math.sin(timeSec * 2.2) * 3;
    addLobe(14 + shift, 4.0, 0.28); // P-wave
    addLobe(30 + shift, 2.2, 1.0); // sharp R-peak
    addLobe(48 + shift, 6.5, 0.45); // broad T-wave
  }

  return buf;
}

/**
 * Live Universal Waveform-to-Word Pipeline:
 * Accepts Live Microphone (self-framed FFT), Uploaded Audio File (self-framed FFT),
 * or Dimensionless Waveform Probes — zero hardcoded Hz, zero amplitude dependence!
 */
export class SoundToWordPipeline {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private silentSink: GainNode | null = null;
  private fileDirectGain: GainNode | null = null;
  private fileDirectEnabled = true;
  private fftBuf: Uint8Array<ArrayBuffer> | null = null;
  private timeBuf: Uint8Array<ArrayBuffer> | null = null;
  private micStream: MediaStream | null = null;
  private activeSource: AudioNode | null = null;
  private fileEl: HTMLAudioElement | null = null;
  private fileObjectUrl: string | null = null;
  private prevRatios: number[] | null = null;

  mode: 'manual' | 'mic' | 'file' | 'probe' = 'manual';
  probeType: WaveProbeType = 'bird_chirp';
  symbolBudget = 16;
  lastRms = 0; // 0..1 hardware input level for oscilloscope & WORLD level meter
  micSignalDetected = false;
  micError: string | null = null;
  captureCount = 0; // increments every time live sound is encoded into a wave word
  lastResult: WaveContainerResult = encodeRatiosToWaveWord([0.25, 0.2, 0.15, 0, 0, 0.15, 0.18, 0.07]);
  onLiveSourceChange:
    | ((src: AudioNode | null, ctx: AudioContext | null, mode: 'manual' | 'mic' | 'file' | 'probe') => void)
    | null = null;

  attachAudioContext(sharedCtx: AudioContext): void {
    if (this.ctx === sharedCtx) return;
    if (!this.ctx) {
      this.ctx = sharedCtx;
    }
  }

  getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  getLiveAudioSource(): AudioNode | null {
    return this.activeSource;
  }

  /**
   * Toggle dry direct speaker monitoring for uploaded audio files (muted when ORGON's resonance burst bank is active
   * so you hear the live audio sculpted cleanly by ORGON's 8 motor resonance profiles without dry doubling).
   */
  setFileDirectMonitor(directOn: boolean): void {
    this.fileDirectEnabled = directOn;
    if (this.fileDirectGain && this.ctx) {
      this.fileDirectGain.gain.setTargetAtTime(directOn ? 1.0 : 0.0, this.ctx.currentTime, 0.03);
    }
  }

  private ensureAnalyser(): { ctx: AudioContext; analyser: AnalyserNode } {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.65;
      this.analyser.minDecibels = -100;
      this.analyser.maxDecibels = -20;
      this.fftBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.timeBuf = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

      // CRITICAL for iOS Safari / Mobile WebKit: connect AnalyserNode to a 0-gain silent sink -> destination
      // so the Web Audio pull-graph ALWAYS pulls live microphone samples without causing speaker feedback!
      this.silentSink = this.ctx.createGain();
      this.silentSink.gain.value = 0;
      this.analyser.connect(this.silentSink);
      this.silentSink.connect(this.ctx.destination);
    }
    return { ctx: this.ctx, analyser: this.analyser };
  }

  stopLiveInput(): void {
    if (this.activeSource) {
      try {
        this.activeSource.disconnect();
      } catch {
        // ignore
      }
      this.activeSource = null;
    }
    if (this.fileDirectGain) {
      try {
        this.fileDirectGain.disconnect();
      } catch {
        // ignore
      }
      this.fileDirectGain = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.fileEl) {
      this.fileEl.pause();
      this.fileEl = null;
    }
    if (this.fileObjectUrl) {
      URL.revokeObjectURL(this.fileObjectUrl);
      this.fileObjectUrl = null;
    }
    this.lastRms = 0;
    this.micSignalDetected = false;
    this.onLiveSourceChange?.(null, this.ctx, 'manual');
  }

  async startMic(): Promise<{ ok: boolean; error?: string }> {
    this.stopLiveInput();
    this.micError = null;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.micError = 'Mic API unavailable (requires HTTPS or standalone PWA)';
      return { ok: false, error: this.micError };
    }
    try {
      // CRITICAL for mobile Safari: create & resume AudioContext synchronously inside user gesture BEFORE await getUserMedia!
      const { ctx, analyser } = this.ensureAnalyser();
      const resumePromise = ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: false,
            autoGainControl: true,
          },
        });
      } catch {
        // Fallback to unconstrained audio if mobile browser rejects custom audio constraints
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      await resumePromise;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const src = ctx.createMediaStreamSource(stream);
      src.connect(analyser);
      this.micStream = stream;
      this.activeSource = src;
      this.mode = 'mic';
      this.prevRatios = null;
      this.onLiveSourceChange?.(src, ctx, 'mic');

      // Monitor hardware mic disconnect/mute cleanly
      const track = stream.getAudioTracks()[0];
      if (track) {
        track.addEventListener('ended', () => {
          if (this.mode === 'mic') {
            this.micError = 'Mic stream ended by OS — tap MIC to reconnect';
            this.micSignalDetected = false;
          }
        });
      }
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Permission denied';
      this.micError = `Mic blocked: ${msg}`;
      return { ok: false, error: this.micError };
    }
  }

  async startAudioFile(file: File): Promise<boolean> {
    this.stopLiveInput();
    this.micError = null;
    try {
      const { ctx, analyser } = this.ensureAnalyser();
      await ctx.resume();
      const url = URL.createObjectURL(file);
      const audioEl = new Audio(url);
      audioEl.loop = true;
      audioEl.crossOrigin = 'anonymous';
      const src = ctx.createMediaElementSource(audioEl);
      src.connect(analyser);

      // Direct speaker path is muted automatically when ORGON's resonance burst bank is ON
      const directGain = ctx.createGain();
      directGain.gain.value = this.fileDirectEnabled ? 1.0 : 0.0;
      src.connect(directGain);
      directGain.connect(ctx.destination);
      this.fileDirectGain = directGain;

      await audioEl.play();
      this.fileObjectUrl = url;
      this.fileEl = audioEl;
      this.activeSource = src;
      this.mode = 'file';
      this.prevRatios = null;
      this.onLiveSourceChange?.(src, ctx, 'file');
      return true;
    } catch {
      return false;
    }
  }

  setProbe(probe: WaveProbeType): void {
    this.stopLiveInput();
    this.micError = null;
    this.probeType = probe;
    this.mode = 'probe';
    this.prevRatios = null;
  }

  setManual(): void {
    this.stopLiveInput();
    this.micError = null;
    this.mode = 'manual';
  }

  /**
   * Read live raw time-domain waveform (0..255 centered at 128) and refresh live RMS level at 60fps.
   */
  getTimeDomainWaveform(): Uint8Array | null {
    if ((this.mode === 'mic' || this.mode === 'file') && this.analyser && this.timeBuf) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.analyser.getByteTimeDomainData(this.timeBuf);
      let sqSum = 0;
      for (let i = 0; i < this.timeBuf.length; i++) {
        const centered = (this.timeBuf[i] - 128) / 128;
        sqSum += centered * centered;
      }
      const rms = Math.sqrt(sqSum / this.timeBuf.length);
      this.lastRms = Math.min(1, rms * 5.0);
      return this.timeBuf;
    }
    return null;
  }

  /**
   * Sample active waveform source and filter it down into a pure relative A-anchored wave container word!
   */
  sample(nowSec: number): WaveContainerResult | null {
    if (this.mode === 'manual') return null;

    let res: WaveContainerResult;
    if (this.mode === 'probe') {
      const wave = sampleWaveformProbe(this.probeType, nowSec);
      this.lastRms = 0.55;
      this.micSignalDetected = true;
      res = encodeWaveformToWaveWord(wave, this.prevRatios, {
        symbolBudget: this.symbolBudget,
      });
    } else if (this.analyser && this.fftBuf && this.timeBuf) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.analyser.getByteTimeDomainData(this.timeBuf);
      let sqSum = 0;
      for (let i = 0; i < this.timeBuf.length; i++) {
        const centered = (this.timeBuf[i] - 128) / 128;
        sqSum += centered * centered;
      }
      const rms = Math.sqrt(sqSum / this.timeBuf.length);
      this.lastRms = Math.min(1, rms * 5.0);

      // Gentle ADC floor: captures soft speech/ambient sound on phones without amplifying pure digital zero
      if (this.mode === 'mic' && rms < 0.0008) {
        this.micSignalDetected = false;
        return null;
      }

      this.micSignalDetected = true;
      this.analyser.getByteFrequencyData(this.fftBuf);
      // Focus on AC frequency bins (skip DC bin 0); fall back to rectified time-domain wave if FFT bins are all 0
      const acBins = this.fftBuf.subarray(1);
      let fftPeak = 0;
      for (let i = 0; i < acBins.length; i++) {
        if (acBins[i] > fftPeak) fftPeak = acBins[i];
      }
      if (fftPeak > 0) {
        res = encodeWaveformToWaveWord(acBins, this.prevRatios, {
          symbolBudget: this.symbolBudget,
        });
      } else {
        const bipolarTime = new Float32Array(this.timeBuf.length);
        for (let i = 0; i < this.timeBuf.length; i++) {
          bipolarTime[i] = (this.timeBuf[i] - 128) / 128;
        }
        res = encodeWaveformToWaveWord(bipolarTime, this.prevRatios, {
          symbolBudget: this.symbolBudget,
          bipolar: true,
        });
      }
    } else {
      return null;
    }

    this.prevRatios = res.ratios;
    this.lastResult = res;
    this.captureCount++;
    return res;
  }
}
