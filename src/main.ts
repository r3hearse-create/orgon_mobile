// WAVE·CPU v2 — 4-Page Organic Minimalist x Old Internet PWA Controller
// Pages: WORLD (Full-Viewport WebGL2 Canopy), SPEAK (Sound & Rosetta Stone), ERROR (Tri-Board & Depth Gradient), LAB (Microscope & Local PWA)

import { Layer0AudioSynth, type SynthMode } from './audio.ts';
import {
  BitBoardEngine,
  type AluOp,
  type BoardViewMode,
  type ErrorMetrics,
  type GeomMode,
} from './bitboard.ts';
import {
  DIR_B,
  DIR_L,
  DIR_NAMES,
  DIR_R,
  OP_APP,
  OP_DUP,
  OP_NAMES,
  OP_NEW,
  OP_ROT,
  evaluateGenome,
  flipTokenPolarity,
  genomeToHex,
  swapWordPhase,
  unpackGenome,
  type OpDir,
} from './grammar.ts';
import {
  CONSOLIDATION_THRESHOLD,
  FLAG_FROZEN,
  FLAG_PERMANENT,
  FLAG_WINNER,
  ROLE_INPUT_PORT,
  ROLE_MOTOR_PORT,
  WaveSoANetwork,
  maxLenForDepth,
  speedStrideForDepth,
  type NetworkStats,
  type PortLayout,
} from './network.ts';
import {
  BAND_LETTERS,
  SoundToWordPipeline,
  sampleWaveformProbe,
  type WaveProbeType,
} from './pipeline.ts';
import { LocalPWAController } from './pwa.ts';
import { WaveHybridRenderer, type RenderOptions } from './renderer.ts';
import { RosettaStoneDecoder } from './rosetta.ts';

type PageId = 'world' | 'speak' | 'error' | 'lab';

const AUTO_SONG_CYCLE = [
  'ABC CBA A.3',
  'AAABC CBBBA A.2',
  'ABCD DCBA',
  'CBA ABC A.3',
];

function fmtNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function fmtBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function mountWaveCpuV2(root: HTMLElement): void {
  root.innerHTML = `
    <div class="app-shell">
      <header class="top-nav-shell">
        <div class="brand-group">
          <span class="rgb-triad" aria-hidden="true">
            <span class="rgb-dot r"></span>
            <span class="rgb-dot g"></span>
            <span class="rgb-dot b"></span>
          </span>
          <h1>WAVE·CPU v2</h1>
          <span id="tickBadge" class="badge-tag">T 0000</span>
        </div>

        <nav class="page-nav" aria-label="Primary pages">
          <button type="button" class="nav-pill active-world" data-page="world">WORLD</button>
          <button type="button" class="nav-pill" data-page="speak">SPEAK</button>
          <button type="button" class="nav-pill" data-page="error">ERROR</button>
          <button type="button" class="nav-pill" data-page="lab">LAB</button>
        </nav>

        <div class="top-quick">
          <button id="playPauseBtn" type="button" class="retro-btn is-green">&#9646;&#9646; RUN</button>
          <button id="soundToggleBtn" type="button" class="retro-btn">SOUND: OFF</button>
        </div>
      </header>

      <!-- Default Add-to-Home-Screen Organic Banner (auto-hides when already installed as standalone PWA) -->
      <div id="installBanner" class="install-banner is-hidden" role="region" aria-label="Add to phone home screen">
        <span id="installBannerText">ADD WAVE·CPU TO YOUR PHONE HOME SCREEN FOR FULL-SCREEN APP MODE</span>
        <div class="btn-row">
          <button id="bannerInstallBtn" type="button" class="retro-btn is-blue">+ ADD TO HOME</button>
          <button id="bannerDismissBtn" type="button" class="retro-btn" aria-label="Dismiss">&times;</button>
        </div>
      </div>

      <!-- PAGE 1: WORLD (Clean Full-Viewport Living Canopy & Bit-Board) -->
      <section id="page-world" class="page-view is-active" aria-label="Living World">
        <div class="org-window">
          <div class="org-titlebar">
            <span class="rgb-triad" aria-hidden="true">
              <span class="rgb-dot r"></span>
              <span class="rgb-dot g"></span>
              <span class="rgb-dot b"></span>
            </span>
            <span class="title-pill"><span class="title-code">P-01</span>CIRCLE-RING CANOPY &amp; BIT-BOARD</span>
            <span class="title-stripes" aria-hidden="true"></span>
            <span id="glModeBadge" class="badge-tag badge-k">WEBGL2</span>
          </div>

          <div class="org-body">
            <div class="world-toolbar">
              <div class="btn-row" role="group" aria-label="Bit-board view mode">
                <button type="button" class="retro-btn board-mode-btn is-black" data-mode="rgb3">3-BIT RGB</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="world">WORLD</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="motor">MOTOR</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="inhibit">INHIBIT</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="error">W &oplus; M</button>
              </div>
              <div class="btn-row">
                <button id="grow10kBtn" type="button" class="retro-btn is-blue">+GROW 10K</button>
                <button id="grow50kBtn" type="button" class="retro-btn">+GROW 50K</button>
                <button id="resetZoomBtn" type="button" class="retro-btn">1:1</button>
                <button id="fullscreenBtn" type="button" class="retro-btn is-black">&#9974; FULLSCREEN PAN</button>
              </div>
            </div>

            <div class="canvas-stage" id="canvasStage">
              <canvas id="baseCanvas" width="640" height="640"></canvas>
              <canvas id="glCanvas" width="640" height="640"></canvas>
              <canvas id="overlayCanvas" width="640" height="640"></canvas>
              <div id="hudTopLeft" class="hud-pill-tl">NODES 0 / 524.3K</div>
              <div id="hudBottomRight" class="hud-pill-br">ZOOM 1.0x · INHIBIT PURE</div>
              <div class="fs-controls" id="fsControls">
                <button id="fsExitBtn" type="button" class="retro-btn is-red">&times; EXIT</button>
                <button id="fsBgBtn" type="button" class="retro-btn is-black">BG: ON</button>
                <button id="fsGrowBtn" type="button" class="retro-btn is-blue">+10K</button>
                <button id="fsResetBtn" type="button" class="retro-btn">1:1</button>
                <button id="fsRunBtn" type="button" class="retro-btn is-green">RUN</button>
              </div>
            </div>

            <div class="world-footer">
              <div class="legend-strip">
                <span class="legend-item"><span class="swatch" style="background:#FF0000"></span>IN / SURPRISE</span>
                <span class="legend-item"><span class="swatch" style="background:#00B800"></span>M0 / LOCKED</span>
                <span class="legend-item"><span class="swatch" style="background:#0000FF"></span>ACTIVE / UP</span>
                <span class="legend-item"><b>&#9679;</b>APP <b>&#9508;</b>DUP <b>&#9472;</b>NEW <b>&#9675;</b>ROT</span>
              </div>

              <div class="btn-row">
                <button id="toggleBgBtn" type="button" class="retro-btn is-black">BG: ON</button>
                <button id="toggleGraphBtn" type="button" class="retro-btn is-black">CANOPY</button>
                <button id="toggleActiveOnlyBtn" type="button" class="retro-btn">ALL LINES</button>
                <button id="toggleGlyphsBtn" type="button" class="retro-btn is-black">GLYPHS</button>
              </div>
            </div>

            <div class="slider-row" style="margin-top:8px;">
              <span>GRADIENT DEPTH CUTOFF (z &le; <b id="depthCutoffVal">15</b>)</span>
              <input id="depthCutoffSlider" type="range" min="0" max="15" value="15" />
              <span>BIT-BOARD INK</span>
              <input id="opacitySlider" type="range" min="0" max="100" value="48" style="max-width:120px;" />
              <span id="opacityVal" class="badge-tag">48%</span>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 2: SPEAK (Wave Console, Sound -> Word Pipeline & Rosetta Stone) -->
      <section id="page-speak" class="page-view" aria-label="Speak and Sound">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot g"></span></span>
              <span class="title-pill"><span class="title-code">P-02A</span>WAVE CONTAINER FILTER &amp; SYNTH</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body control-group">
              <div class="btn-row" role="group" aria-label="Input waveform source">
                <span class="field-label">INPUT</span>
                <button type="button" class="retro-btn pipe-src-btn is-black" data-src="manual">MANUAL</button>
                <button type="button" class="retro-btn pipe-src-btn" data-src="probe">WAVE PROBE</button>
                <button type="button" class="retro-btn pipe-src-btn" data-src="mic">LIVE MIC</button>
                <button type="button" class="retro-btn pipe-src-btn" data-src="file">AUDIO FILE</button>
                <input id="audioFileInput" type="file" accept="audio/*" style="display:none;" />
              </div>

              <div id="probeRow" class="btn-row" style="display:none;">
                <label class="field-label" for="probeSelect">WAVE</label>
                <select id="probeSelect" class="retro-select">
                  <option value="bird_chirp" selected>RISING BIRD CHIRP (&uarr;)</option>
                  <option value="whale_sigh">FALLING WHALE SIGH (&darr;)</option>
                  <option value="vowel_ah">VOWEL FORMANT "AH"</option>
                  <option value="pulse_square">1-BIT SQUARE PULSE</option>
                  <option value="bio_ecg">BIO ECG HEARTBEAT</option>
                </select>
                <span id="pipeStatusBadge" class="badge-tag badge-b">SELF-FRAMED RATIOS</span>
              </div>

              <div id="liveAudioStrip" class="live-audio-strip" style="display:none;">
                <div class="live-audio-head">
                  <span id="micStatusBadge" class="badge-tag badge-b">&#9679; WAITING FOR AUDIO</span>
                  <span id="micLevelText" class="badge-tag">LEVEL 0%</span>
                </div>
                <canvas id="micScopeCanvas" width="320" height="44" aria-label="Live input waveform oscilloscope"></canvas>
                <div class="mic-level-track">
                  <div id="micLevelFill" class="mic-level-fill"></div>
                </div>
                <div id="micErrorLine" class="mic-error-line" style="display:none;"></div>
              </div>

              <div id="spectrumChart" class="spectrum-chart" aria-label="8-band relative ratio container A to H"></div>

              <div class="slider-row">
                <span>FILTER BUDGET</span>
                <input id="filterBudgetSlider" type="range" min="3" max="10" value="7" />
                <span id="filterBudgetVal" class="badge-tag">7 SYM</span>
                <span>CARRIER LENS</span>
                <input id="carrierSlider" type="range" min="110" max="440" step="10" value="220" style="max-width:110px;" />
                <span id="carrierVal" class="badge-tag">220 Hz</span>
              </div>

              <div class="field-row">
                <label class="field-label" for="worldStringInput">SIGNAL</label>
                <input id="worldStringInput" class="retro-input" type="text" value="ABC CBA A.3" spellcheck="false" autocomplete="off" />
              </div>

              <div class="btn-row">
                <button id="swapPhaseBtn" type="button" class="retro-btn is-blue">SWAP PHASE</button>
                <button id="flipPolarityBtn" type="button" class="retro-btn is-red">FLIP POLARITY</button>
                <button id="autoSongBtn" type="button" class="retro-btn">AUTO-CYCLE: OFF</button>
                <button id="hearMotorBtn" type="button" class="retro-btn is-green">&#9654; HEAR L0</button>
              </div>

              <div class="btn-row">
                <button type="button" class="retro-btn mono preset-chip" data-str="ABC CBA A.3">ABC CBA A.3</button>
                <button type="button" class="retro-btn mono preset-chip" data-str="IJK XYZ A.3">IJK XYZ A.3</button>
                <button type="button" class="retro-btn mono preset-chip" data-str="AAABC CBBBA A.2">AAABC CBBBA A.2</button>
                <button type="button" class="retro-btn mono preset-chip" data-str="ABCDEFGH">ABCDEFGH</button>
              </div>

              <hr class="divider" />

              <div class="btn-row">
                <span class="field-label">PORT ALIGNMENT</span>
                <button id="layoutCircleBtn" type="button" class="retro-btn is-black">CIRCLE RING</button>
                <button id="layoutStraightBtn" type="button" class="retro-btn">STRAIGHT BAR</button>
              </div>

              <div class="btn-row">
                <label class="field-label" for="synthModeSelect">SYNTH</label>
                <select id="synthModeSelect" class="retro-select">
                  <option value="harmonic" selected>FLUID CHIRP (RATIOS)</option>
                  <option value="pdm">RAW 1-BIT PDM</option>
                </select>
                <label class="field-label" for="geomSelect">GEOM</label>
                <select id="geomSelect" class="retro-select">
                  <option value="radial" selected>RADIAL</option>
                  <option value="grating">GRATING</option>
                  <option value="hybrid">HYBRID</option>
                </select>
                <label class="field-label" for="aluSelect">ALU</label>
                <select id="aluSelect" class="retro-select">
                  <option value="XOR" selected>XOR (^)</option>
                  <option value="AND">AND (&amp;)</option>
                  <option value="MAJ">MAJ</option>
                </select>
              </div>

              <div class="slider-row">
                <span>TICK RATE</span>
                <input id="speedSlider" type="range" min="1" max="30" value="10" />
                <span id="speedVal" class="badge-tag">10 Hz</span>
              </div>

              <div class="mono-box">
                <div class="trace-row">
                  <span class="badge-tag badge-r">WORLD IN</span>
                  <strong id="speakWorldWord">ABC CBA A.3</strong>
                </div>
                <div class="trace-row">
                  <span class="badge-tag badge-g">L0 MOTOR</span>
                  <strong id="speakMotorWord">A</strong>
                </div>
                <div class="trace-row">
                  <span class="badge-tag badge-b">DEEPEST CRYSTAL</span>
                  <strong id="speakDeepWord">A</strong>
                </div>
              </div>
            </div>
          </div>

          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot b"></span></span>
              <span class="title-pill"><span class="title-code">P-02B</span>ROSETTA STONE LEXICON</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body">
              <div class="mono-box" style="overflow-x:auto;">
                <table class="rosetta-table">
                  <thead>
                    <tr>
                      <th>World Word</th>
                      <th>L0 Motor Reply</th>
                      <th>MI</th>
                      <th>Hits</th>
                      <th>Chiral Recipe</th>
                    </tr>
                  </thead>
                  <tbody id="rosettaBody">
                    <tr><td colspan="5">Listening for emergent Layer-0 resonance...</td></tr>
                  </tbody>
                </table>
              </div>
              <p style="margin:10px 2px 0;font-size:11px;font-family:var(--font-mono);">
                Tip: Toggle <b>AUTO-CYCLE</b> or click <b>SWAP PHASE</b> and watch which Layer-0 word-groups recur for each stimulus.
              </p>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 3: ERROR (Tri-Board Telemetry, Continuous Depth Gradient & Scale Tuning) -->
      <section id="page-error" class="page-view" aria-label="Error and Depth Gradient">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true">
                <span class="rgb-dot r"></span>
                <span class="rgb-dot g"></span>
                <span class="rgb-dot b"></span>
              </span>
              <span class="title-pill"><span class="title-code">P-03A</span>TRI-BOARD &amp; INHIBIT TELEMETRY</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body">
              <div class="tri-board-grid">
                <div class="mini-monitor">
                  <canvas id="miniWorld" width="96" height="96"></canvas>
                  <div class="mini-label"><span class="swatch" style="background:#FF0000"></span>WORLD</div>
                </div>
                <div class="mini-monitor">
                  <canvas id="miniMotor" width="96" height="96"></canvas>
                  <div class="mini-label"><span class="swatch" style="background:#00B800"></span>MOTOR</div>
                </div>
                <div class="mini-monitor">
                  <canvas id="miniInhibit" width="96" height="96"></canvas>
                  <div class="mini-label"><span class="swatch" style="background:#0000FF"></span>W &amp; ~M</div>
                </div>
              </div>

              <div class="meter-block">
                <div class="meter-head">
                  <span>XOR POPCOUNT: <b id="errPctText">--</b></span>
                  <span id="phaseStatusBadge" class="badge-tag badge-b">SEARCH</span>
                </div>
                <div class="meter-track">
                  <div class="meter-midline"></div>
                  <div id="errMeterFill" class="meter-fill"></div>
                </div>
                <div class="meter-ticks">
                  <span>0% LOCK</span>
                  <span>50% STATIC</span>
                  <span>100% ANTI-PHASE</span>
                </div>
              </div>

              <div class="stat-grid">
                <div class="stat-box">
                  <div class="stat-label">SoA Used / Allocated RAM</div>
                  <div id="statRam" class="stat-val">--</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">Terminals / Branches</div>
                  <div id="statCounts" class="stat-val">--</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">Convergent Fan-In Hubs</div>
                  <div id="statHubs" class="stat-val">--</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">Permanent / Frozen Memory</div>
                  <div id="statFrozen" class="stat-val">--</div>
                </div>
              </div>
            </div>
          </div>

          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot r"></span></span>
              <span class="title-pill"><span class="title-code">P-03B</span>GRADIENT LAYERS (z = 0..15) &amp; SCALE</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body control-group">
              <div style="font-family:var(--font-mono);font-size:11px;font-weight:700;">
                SURFACE z=0 (1x speed, maxLen 4) &rarr; DEEP z=15 (8x slower, maxLen 16)
              </div>
              <div id="depthChart" class="depth-chart" aria-label="Depth gradient terminal distribution"></div>

              <div class="btn-row">
                <span class="field-label">CAPACITY</span>
                <button type="button" class="retro-btn cap-btn" data-cap="65536">64K</button>
                <button type="button" class="retro-btn cap-btn" data-cap="262144">256K</button>
                <button type="button" class="retro-btn cap-btn is-black" data-cap="524288">512K</button>
                <button type="button" class="retro-btn cap-btn" data-cap="1000000">1M</button>
              </div>

              <div class="slider-row">
                <span>SNAP RADIUS (FAN-IN)</span>
                <input id="snapSlider" type="range" min="10" max="60" value="24" />
                <span id="snapVal" class="badge-tag">0.024</span>
              </div>
              <div class="slider-row">
                <span>GROWTH / TICK</span>
                <input id="growthSlider" type="range" min="0" max="200" value="18" />
                <span id="growthVal" class="badge-tag">+18</span>
              </div>
              <div class="slider-row">
                <span>ACTIVE FRONTIER BUDGET</span>
                <input id="budgetSlider" type="range" min="500" max="24000" step="500" value="6000" />
                <span id="budgetVal" class="badge-tag">6,000</span>
              </div>
              <div class="btn-row">
                <label class="field-label" for="resSelect">BIT-BOARD RES</label>
                <select id="resSelect" class="retro-select">
                  <option value="256" selected>256&sup2; (8 KB/plane)</option>
                  <option value="512">512&sup2; (32 KB/plane)</option>
                </select>
                <button id="stepBtn" type="button" class="retro-btn">STEP +1</button>
                <button id="rebirthBtn" type="button" class="retro-btn is-red">REBIRTH</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 4: LAB (Chiral Microscope & Local Phone PWA Engine) -->
      <section id="page-lab" class="page-view" aria-label="Microscope and Local PWA">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot b"></span></span>
              <span class="title-pill"><span class="title-code">P-04A</span>CHIRAL GENOME MICROSCOPE</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body">
              <div class="microscope-wrap">
                <div class="svg-stage">
                  <svg id="microSvg" viewBox="0 0 150 220" width="150" height="220"></svg>
                  <div style="font-family:var(--font-mono);font-size:10px;text-align:center;margin-top:4px;">
                    Click glyph to flip L/R/B
                  </div>
                </div>
                <div id="inspectorReadout" class="mono-box">
                  Click any node or vector line on <b>WORLD</b> (or click <b>INSPECT WINNER</b> below) to inspect its 4-bit chiral genome and Pure INHIBIT gate state.
                </div>
              </div>
              <div class="btn-row" style="margin-top:10px;">
                <button id="inspectWinnerBtn" type="button" class="retro-btn is-green">INSPECT WINNING MOTOR LINE</button>
                <button id="inspectHubBtn" type="button" class="retro-btn is-blue">INSPECT DEEPEST HUB</button>
                <button id="togglePermBtn" type="button" class="retro-btn">LOCK PERMANENT</button>
              </div>
            </div>
          </div>

          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true">
                <span class="rgb-dot r"></span>
                <span class="rgb-dot g"></span>
                <span class="rgb-dot b"></span>
              </span>
              <span class="title-pill"><span class="title-code">P-04B</span>PHONE PWA &amp; CATCH-UP ENGINE</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body control-group">
              <div class="btn-row">
                <button id="installPwaBtn" type="button" class="retro-btn is-black">INSTALL TO PHONE</button>
                <button id="wakeLockBtn" type="button" class="retro-btn">WAKE LOCK: OFF</button>
              </div>

              <div class="btn-row">
                <button id="saveSnapBtn" type="button" class="retro-btn is-green">SAVE SNAPSHOT (IDB)</button>
                <button id="catchUpBtn" type="button" class="retro-btn is-blue">&#9889; FAST-FORWARD +500 TICKS</button>
              </div>

              <div class="btn-row">
                <button id="autoCatchBtn" type="button" class="retro-btn is-black">AUTO CATCH-UP ON RESUME: ON</button>
              </div>

              <div id="pwaStatusBox" class="mono-box">
                <div class="trace-row"><span>GATE PHYSICS</span><strong>OPTION B · PURE INHIBIT (A &amp; ~P)</strong></div>
                <div class="trace-row"><span>RESUME MODE</span><span id="pwaResumeNote">Ready (auto fast-forward on phone reopen)</span></div>
                <div class="trace-row"><span>LAST SNAPSHOT</span><span id="pwaSnapNote">Not saved yet</span></div>
                <div class="trace-row"><span>CATCH-UP SPEED</span><span id="pwaSpeedNote">--</span></div>
              </div>

              <p style="margin:2px 2px 0;font-size:11px;font-family:var(--font-mono);">
                On iOS Safari: tap <b>Share &rarr; Add to Home Screen</b>. On Android Chrome: tap <b>Install to Phone</b>. When your phone locks, reopening automatically runs a fast-forward evolution burst.
              </p>
            </div>
          </div>
        </div>
      </section>

      <!-- Mobile-First Thumb Bottom Navigation Dock -->
      <nav class="mobile-dock" aria-label="Mobile page navigation">
        <button type="button" class="nav-pill active-world" data-page="world">WORLD</button>
        <button type="button" class="nav-pill" data-page="speak">SPEAK</button>
        <button type="button" class="nav-pill" data-page="error">ERROR</button>
        <button type="button" class="nav-pill" data-page="lab">LAB</button>
      </nav>
    </div>
  `;

  // Core instances
  let maxCapacity = 524_288;
  let portLayout: PortLayout = 'circle';
  let board = new BitBoardEngine(256, 256, 8, 8);
  let net = new WaveSoANetwork({
    maxNodes: maxCapacity,
    portLayout,
    portCount: 16,
    snapRadius: 0.024,
    activeBudget: 6000,
    growthPerTick: 18,
    seed: 2026,
  });
  const renderer = new WaveHybridRenderer(256, 256);
  const audio = new Layer0AudioSynth();
  const pipeline = new SoundToWordPipeline();
  const rosetta = new RosettaStoneDecoder();
  const pwa = new LocalPWAController();

  // State
  let activePage: PageId = 'world';
  let running = true;
  let autoSong = false;
  let tickHz = 10;
  let worldString = 'ABC CBA A.3';
  let geomMode: GeomMode = 'radial';
  let aluOp: AluOp = 'XOR';
  let phaseDrift = 0;

  const renderOpts: RenderOptions = {
    boardMode: 'rgb3',
    boardOpacity: 0.48,
    showBackground: true,
    maxDepthFilter: 15,
    showVectorGraph: true,
    showGlyphs: true,
    activeOnly: false,
    selectedTerminalId: null,
    selectedBranchId: null,
    zoom: 1.0,
    panX: 0,
    panY: 0,
  };

  let lastStats: NetworkStats = net.getStats();
  let lastMetrics: ErrorMetrics = board.computeError();

  // DOM refs
  const baseCanvas = root.querySelector('#baseCanvas') as HTMLCanvasElement;
  const glCanvas = root.querySelector('#glCanvas') as HTMLCanvasElement;
  const overlayCanvas = root.querySelector('#overlayCanvas') as HTMLCanvasElement;
  const canvasStage = root.querySelector('#canvasStage') as HTMLElement;
  const miniWorld = root.querySelector('#miniWorld') as HTMLCanvasElement;
  const miniMotor = root.querySelector('#miniMotor') as HTMLCanvasElement;
  const miniInhibit = root.querySelector('#miniInhibit') as HTMLCanvasElement;
  const worldStringInput = root.querySelector('#worldStringInput') as HTMLInputElement;
  const playPauseBtn = root.querySelector('#playPauseBtn') as HTMLButtonElement;
  const soundToggleBtn = root.querySelector('#soundToggleBtn') as HTMLButtonElement;

  function switchPage(page: PageId): void {
    activePage = page;
    root.querySelectorAll('.page-view').forEach((el) => {
      el.classList.toggle('is-active', el.id === `page-${page}`);
    });
    root.querySelectorAll('.nav-pill').forEach((btn) => {
      const p = btn.getAttribute('data-page') as PageId;
      btn.className = 'nav-pill';
      if (p === page) {
        btn.classList.add(`active-${p}`);
      }
    });
    drawActivePage();
    updateUI();
  }

  function rebuildNetwork(): void {
    net = new WaveSoANetwork({
      maxNodes: maxCapacity,
      portLayout,
      portCount: 16,
      snapRadius: parseInt((root.querySelector('#snapSlider') as HTMLInputElement).value, 10) / 1000,
      activeBudget: parseInt((root.querySelector('#budgetSlider') as HTMLInputElement).value, 10),
      growthPerTick: parseInt((root.querySelector('#growthSlider') as HTMLInputElement).value, 10),
      seed: Math.floor(Math.random() * 999_999),
    });
    rosetta.reset();
    renderOpts.selectedBranchId = null;
    renderOpts.selectedTerminalId = null;
    stepSimulation(false);
  }

  function stepSimulation(triggerAudio = true): void {
    // 0. If live Sound -> Word pipeline is active (Probe, Mic, or Audio File), encode audio spectrum into wave word!
    if (pipeline.mode !== 'manual') {
      const sampled = pipeline.sample(performance.now() / 1000);
      if (sampled) {
        worldString = sampled.wordString;
        worldStringInput.value = worldString;
      }
    } else if (autoSong && net.tick > 0 && net.tick % 24 === 0) {
      const idx = Math.floor(net.tick / 24) % AUTO_SONG_CYCLE.length;
      worldString = AUTO_SONG_CYCLE[idx];
      worldStringInput.value = worldString;
    }

    phaseDrift = (phaseDrift + 2) & 255;

    // 1. Synthesize Ground-Truth World Bit-Board
    board.synthesizePlane(board.world, worldString, geomMode, aluOp, phaseDrift);

    // 2. Step 500k-1M SoA Outward-Branching INHIBIT Network
    lastStats = net.step(worldString);

    // 3. Synthesize Layer-0 Motor Bit-Board & Compute Error + Pure INHIBIT Surprise
    board.synthesizePlane(board.motor, lastStats.motorWord, geomMode, aluOp, phaseDrift);
    lastMetrics = board.computeError();

    // 4. Record in Rosetta Stone
    rosetta.record(worldString, lastStats.motorWord, net.getWinningMotorBranch());

    // 5. Optional Web Audio Layer-0 fluid continuous chirp synth
    if (triggerAudio && audio.enabled) {
      const scanline =
        audio.mode === 'pdm'
          ? board.extractScanlinePDM(board.motor, board.height >> 1)
          : undefined;
      audio.trigger(lastStats.motorWord, scanline, false);
    }

    drawActivePage();
    updateUI();
  }

  function drawActivePage(): void {
    if (activePage === 'world') {
      const { drawnBranches } = renderer.renderViewport(
        baseCanvas,
        glCanvas,
        overlayCanvas,
        board,
        net,
        renderOpts,
      );
      (root.querySelector('#glModeBadge') as HTMLElement).textContent = renderer.usingWebGL2
        ? `WEBGL2 · ${fmtNum(drawnBranches)} LINES`
        : `2D · ${fmtNum(drawnBranches)} LINES`;
    } else if (activePage === 'error') {
      renderer.renderMiniBoard(miniWorld, board, 'world');
      renderer.renderMiniBoard(miniMotor, board, 'motor');
      renderer.renderMiniBoard(miniInhibit, board, 'inhibit');
    }
  }

  function updateSpectrumChart(): void {
    const specEl = root.querySelector('#spectrumChart') as HTMLElement | null;
    if (!specEl) return;

    // Show live pipeline ratios when active, or derive from current worldString when manual
    let probs = pipeline.lastResult.ratios;
    if (pipeline.mode === 'manual') {
      const counts = [0, 0, 0, 0, 0, 0, 0, 0];
      let tot = 0;
      for (const ch of worldString.toUpperCase()) {
        if (ch >= 'A' && ch <= 'H') {
          counts[ch.charCodeAt(0) - 65]++;
          tot++;
        }
      }
      probs = counts.map((c) => (tot > 0 ? c / tot : 0));
    }

    const maxP = Math.max(0.2, ...probs);
    specEl.innerHTML = BAND_LETTERS.map((letter, idx) => {
      const h = Math.max(5, Math.round((probs[idx] / maxP) * 100));
      const col = idx < 4 ? '#FF0000' : '#0000FF';
      return `
        <div class="spec-col" title="Band ${letter}: ${(probs[idx] * 100).toFixed(0)}%">
          <div class="spec-bar" style="height:${h}%;background:${col};"></div>
          <div class="spec-lbl">${letter}</div>
        </div>
      `;
    }).join('');
  }

  function renderLiveOscilloscope(nowSec: number): void {
    const strip = root.querySelector('#liveAudioStrip') as HTMLElement | null;
    const scope = root.querySelector('#micScopeCanvas') as HTMLCanvasElement | null;
    const badge = root.querySelector('#micStatusBadge') as HTMLElement | null;
    const lvlText = root.querySelector('#micLevelText') as HTMLElement | null;
    const lvlFill = root.querySelector('#micLevelFill') as HTMLElement | null;
    const errLine = root.querySelector('#micErrorLine') as HTMLElement | null;
    if (!strip || !scope || !badge || !lvlText || !lvlFill || !errLine) return;

    const showStrip = pipeline.mode !== 'manual' || Boolean(pipeline.micError);
    strip.style.display = showStrip ? 'flex' : 'none';
    if (!showStrip) return;

    const ctx = scope.getContext('2d');
    if (!ctx) return;
    const W = scope.width;
    const H = scope.height;
    const midY = H * 0.5;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(W, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (pipeline.micError && pipeline.mode !== 'mic') {
      badge.textContent = '● MIC BLOCKED';
      badge.className = 'badge-tag badge-r';
      lvlText.textContent = 'NO SIGNAL';
      lvlFill.style.width = '0%';
      lvlFill.style.background = '#FF0000';
      errLine.style.display = 'block';
      errLine.textContent = pipeline.micError;
      return;
    }

    errLine.style.display = 'none';
    const pct = Math.max(0, Math.min(100, Math.round(pipeline.lastRms * 100)));
    lvlText.textContent = `LEVEL ${pct}%`;
    lvlFill.style.width = `${Math.max(2, pct)}%`;

    if (pipeline.mode === 'mic' || pipeline.mode === 'file') {
      const wave = pipeline.getTimeDomainWaveform();
      if (pipeline.mode === 'mic') {
        if (pipeline.micSignalDetected) {
          badge.textContent = '● MIC REGISTERED · WAVE CAPTURED';
          badge.className = 'badge-tag badge-g';
          lvlFill.style.background = '#00B800';
        } else {
          badge.textContent = '● MIC LISTENING · SPEAK OR HUM';
          badge.className = 'badge-tag badge-b';
          lvlFill.style.background = '#0000FF';
        }
      } else {
        badge.textContent = '● AUDIO FILE STREAMING';
        badge.className = 'badge-tag badge-g';
        lvlFill.style.background = '#00B800';
      }

      if (wave && wave.length > 0) {
        ctx.strokeStyle = pipeline.micSignalDetected ? '#00B800' : '#0000FF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const step = Math.max(1, Math.floor(wave.length / W));
        let x = 0;
        for (let i = 0; i < wave.length && x <= W; i += step) {
          const norm = (wave[i] - 128) / 128;
          const y = midY + norm * (H * 0.44);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += W / Math.ceil(wave.length / step);
        }
        ctx.stroke();
      }
    } else if (pipeline.mode === 'probe') {
      badge.textContent = '● WAVE PROBE ACTIVE · SELF-FRAMED';
      badge.className = 'badge-tag badge-b';
      lvlFill.style.background = '#0000FF';
      const probeWave = sampleWaveformProbe(pipeline.probeType, nowSec);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < probeWave.length; i++) {
        const px = (i / (probeWave.length - 1)) * W;
        const py = H - 4 - Math.min(1, probeWave[i]) * (H - 8);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }

  function updateUI(): void {
    (root.querySelector('#tickBadge') as HTMLElement).textContent = `T ${String(lastStats.tick).padStart(4, '0')}`;
    (root.querySelector('#hudTopLeft') as HTMLElement).textContent =
      `NODES ${fmtNum(lastStats.terminalCount)} · BR ${fmtNum(lastStats.branchCount)} / ${fmtNum(lastStats.maxCapacity)}`;
    (root.querySelector('#hudBottomRight') as HTMLElement).textContent =
      `ZOOM ${renderOpts.zoom.toFixed(1)}x · ${renderOpts.showBackground ? 'BG ON' : 'BG OFF'} · INH ${(lastStats.avgSurprise * 100).toFixed(0)}%`;

    if (activePage === 'speak') {
      renderLiveOscilloscope(performance.now() / 1000);
      updateSpectrumChart();
      (root.querySelector('#speakWorldWord') as HTMLElement).textContent = worldString;
      (root.querySelector('#speakMotorWord') as HTMLElement).textContent = lastStats.motorWord;
      (root.querySelector('#speakDeepWord') as HTMLElement).textContent = lastStats.deepestWord;

      const entries = rosetta.getTopEntries(8);
      const tbody = root.querySelector('#rosettaBody') as HTMLElement;
      if (entries.length > 0) {
        tbody.innerHTML = entries
          .map(
            (e) => `
            <tr>
              <td><b>${e.worldEvent}</b></td>
              <td style="color:#00B800;font-weight:800;">${e.motorWord}</td>
              <td>${e.mutualInfo.toFixed(2)}</td>
              <td>${e.count}</td>
              <td title="${e.hexGenome}">${e.recipe}</td>
            </tr>
          `,
          )
          .join('');
      }
    }

    if (activePage === 'error') {
      const errPct = lastMetrics.errorRate * 100;
      (root.querySelector('#errPctText') as HTMLElement).textContent = `${errPct.toFixed(1)}%`;
      const fill = root.querySelector('#errMeterFill') as HTMLElement;
      fill.style.width = `${Math.max(2, Math.min(100, errPct))}%`;

      const badge = root.querySelector('#phaseStatusBadge') as HTMLElement;
      if (errPct < 24) {
        fill.style.background = '#00B800';
        badge.textContent = 'LOCKED';
        badge.className = 'badge-tag badge-g';
      } else if (lastMetrics.antiPhase) {
        fill.style.background = '#FF0000';
        badge.textContent = 'ANTI-PHASE';
        badge.className = 'badge-tag badge-r';
      } else {
        fill.style.background = '#0000FF';
        badge.textContent = `COHERENCE ${Math.round(lastMetrics.coherence * 100)}%`;
        badge.className = 'badge-tag badge-b';
      }

      (root.querySelector('#statRam') as HTMLElement).textContent =
        `${fmtBytes(lastStats.brainBytesUsed)} / ${fmtBytes(lastStats.brainBytesAllocated)}`;
      (root.querySelector('#statCounts') as HTMLElement).textContent =
        `${fmtNum(lastStats.terminalCount)} / ${fmtNum(lastStats.branchCount)}`;
      (root.querySelector('#statHubs') as HTMLElement).textContent =
        `${fmtNum(lastStats.convergentHubs)} (${fmtNum(lastStats.snappedCount)} snaps)`;
      (root.querySelector('#statFrozen') as HTMLElement).textContent =
        `${fmtNum(lastStats.permanentBranches)} perm · ${fmtNum(lastStats.frozenBranches)} frz`;

      // Render continuous depth gradient chart (z = 0..15)
      const chart = root.querySelector('#depthChart') as HTMLElement;
      const maxT = Math.max(1, ...lastStats.depthProfile.map((d) => d.terminalCount));
      chart.innerHTML = lastStats.depthProfile
        .map((d) => {
          const pct = Math.max(4, Math.round((d.terminalCount / maxT) * 100));
          const col =
            d.z === 0 ? '#00B800' : d.avgSurprise > 0.25 ? '#FF0000' : d.z >= 8 ? '#000000' : '#0000FF';
          return `
            <div class="depth-col" title="z=${d.z}: ${d.terminalCount} terminals · speed 1/${d.speedStride} · maxLen ${d.maxLen}">
              <div class="depth-bar" style="height:${pct}%;background:${col};"></div>
              <div class="depth-lbl">${d.z}</div>
            </div>
          `;
        })
        .join('');
    }

    if (activePage === 'lab') {
      renderMicroscope();
    }
  }

  function renderMicroscope(): void {
    const svg = root.querySelector('#microSvg') as unknown as SVGSVGElement;
    const readout = root.querySelector('#inspectorReadout') as HTMLElement;
    const togglePermBtn = root.querySelector('#togglePermBtn') as HTMLButtonElement | null;

    // Default to winning motor branch if nothing selected yet
    if (renderOpts.selectedBranchId === null && renderOpts.selectedTerminalId === null) {
      const win = net.getWinningMotorBranch();
      if (win) renderOpts.selectedBranchId = win.id;
    }

    if (renderOpts.selectedBranchId !== null) {
      const b = net.inspectBranch(renderOpts.selectedBranchId);
      if (!b) return;
      const dst = net.inspectTerminal(b.dstId);
      const ops = unpackGenome(b.genomeLo, b.genomeHi, b.genomeLen);
      const hex = genomeToHex(b.genomeLo, b.genomeHi, b.genomeLen);
      const { trace } = evaluateGenome(b.genomeLo, b.genomeHi, b.genomeLen, 'A');
      const isPerm = Boolean(b.flags & FLAG_PERMANENT);
      const consolPct = Math.min(100, Math.round((b.consolidation / CONSOLIDATION_THRESHOLD) * 100));

      if (togglePermBtn) {
        togglePermBtn.disabled = false;
        togglePermBtn.textContent = isPerm ? 'UNLOCK PERMANENT' : 'LOCK PERMANENT';
        togglePermBtn.className = isPerm ? 'retro-btn is-black' : 'retro-btn';
      }

      // Draw crisp interactive vertical vector-line glyph SVG
      const cx = 75;
      const topY = 22;
      const termY = 186;
      const stepY = ops.length > 0 ? Math.min(24, Math.floor((termY - 28 - topY) / ops.length)) : 24;

      let inner = `
        <text x="${cx}" y="15" text-anchor="middle" font-size="11" font-family="monospace" font-weight="800" fill="#000">SEED A</text>
        <line x1="${cx}" y1="${topY}" x2="${cx}" y2="${termY - 12}" stroke="${isPerm ? '#00B800' : '#000'}" stroke-width="${isPerm ? '3' : '2.2'}" />
      `;

      ops.slice(0, 6).forEach((op, idx) => {
        const y = topY + 18 + idx * stepY;
        const drawSide = (side: -1 | 1) => {
          if (op.op === OP_APP) {
            return `<circle cx="${cx + side * 14}" cy="${y}" r="3.4" fill="#000" />`;
          }
          if (op.op === OP_DUP) {
            const px = cx + side * 14;
            return `<line x1="${cx}" y1="${y}" x2="${px}" y2="${y}" stroke="#000" stroke-width="1.8" />
                    <line x1="${px}" y1="${y - 6}" x2="${px}" y2="${y + 6}" stroke="#000" stroke-width="2" />`;
          }
          if (op.op === OP_NEW) {
            return `<line x1="${cx}" y1="${y}" x2="${cx + side * 12}" y2="${y}" stroke="#000" stroke-width="2" />`;
          }
          return `<circle cx="${cx + side * 14}" cy="${y}" r="3.6" fill="#fff" stroke="#000" stroke-width="1.8" />`;
        };

        let g = '';
        if (op.dir === DIR_L || op.dir === DIR_B) g += drawSide(-1);
        if (op.dir === DIR_R || op.dir === DIR_B) g += drawSide(1);
        inner += `
          <g class="micro-op" data-idx="${idx}" style="cursor:${isPerm ? 'not-allowed' : 'pointer'};">
            <rect x="${cx - 34}" y="${y - 10}" width="68" height="20" fill="transparent" />
            ${g}
            <text x="${cx + 42}" y="${y + 4}" font-size="10" font-family="monospace" font-weight="800" fill="${isPerm ? '#00B800' : '#0000FF'}">${OP_NAMES[op.op]}</text>
          </g>
        `;
      });

      const dirSym = dst ? (dst.dir > 0 ? '↑' : dst.dir < 0 ? '↓' : '●') : '●';
      const ringCol = isPerm || b.flags & FLAG_WINNER || b.flags & FLAG_FROZEN ? '#00B800' : '#0000FF';
      inner += `
        <circle cx="${cx + 2}" cy="${termY + 2}" r="11" fill="#000" />
        <circle cx="${cx}" cy="${termY}" r="11" fill="#fff" stroke="${ringCol}" stroke-width="2.4" />
        <text x="${cx}" y="${termY + 4}" text-anchor="middle" font-size="11" font-family="monospace" font-weight="800" fill="${ringCol}">${dirSym}</text>
        <text x="${cx}" y="${termY + 24}" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="#000">${isPerm ? 'PERMANENT' : 'INHIBIT'} · z=${b.z}</text>
      `;
      svg.innerHTML = inner;

      svg.querySelectorAll('.micro-op').forEach((el) => {
        el.addEventListener('click', () => {
          if (isPerm) return; // Locked permanent memory cannot mutate until explicitly unlocked
          const i = parseInt(el.getAttribute('data-idx') ?? '0', 10);
          const nextOps = unpackGenome(b.genomeLo, b.genomeHi, b.genomeLen);
          if (nextOps[i]) {
            nextOps[i] = { op: nextOps[i].op, dir: ((nextOps[i].dir % 3) + 1) as OpDir };
            net.setBranchOperators(b.id, nextOps);
            stepSimulation(false);
            renderMicroscope();
          }
        });
      });

      const status = isPerm
        ? '<span class="badge-tag badge-k">PERMANENT LOCKED</span>'
        : b.flags & FLAG_FROZEN
          ? '<span class="badge-tag badge-g">FROZEN MEMORY</span>'
          : b.flags & FLAG_WINNER
            ? '<span class="badge-tag badge-g">WINNER</span>'
            : '<span class="badge-tag badge-b">EXPLORING</span>';

      readout.innerHTML = `
        <div class="trace-row"><strong>BRANCH #${b.id} (z=${b.z}, maxLen ${maxLenForDepth(b.z)})</strong>${status}</div>
        <div class="trace-row"><span>4-Bit Hex (${b.genomeLen * 4}b)</span><strong>${hex}</strong></div>
        <div class="trace-row"><span>Arriving Word</span><strong>${b.outWord}</strong></div>
        <div class="trace-row"><span>Dst Preset Pred</span><strong>${dst?.presetPredWord ?? 'A'}</strong></div>
        <div class="trace-row"><span>INHIBIT (A &amp; ~P)</span><strong style="color:${b.surpriseBits === 0 ? '#00B800' : '#FF0000'}">${b.surpriseBits} bits · trust ${b.trust}</strong></div>
        <div class="trace-row">
          <span>Consolidation</span>
          <strong>${isPerm ? '100% LOCKED' : `${consolPct}% (${b.consolidation}/${CONSOLIDATION_THRESHOLD})`}</strong>
        </div>
        <div class="consol-track"><div class="consol-fill" style="width:${isPerm ? 100 : consolPct}%;background:${isPerm ? '#000000' : '#00B800'};"></div></div>
        <div style="margin-top:6px;padding-top:6px;border-top:1.5px dashed #000;">
          ${trace
            .slice(0, 6)
            .map((st, idx) => `<div class="trace-row"><span>${idx + 1}. ${OP_NAMES[st.op.op]}(${DIR_NAMES[st.op.dir]})</span><strong>${st.result}</strong></div>`)
            .join('')}
        </div>
      `;
      return;
    }

    if (renderOpts.selectedTerminalId !== null) {
      if (togglePermBtn) {
        togglePermBtn.disabled = true;
        togglePermBtn.textContent = 'SELECT A BRANCH';
        togglePermBtn.className = 'retro-btn';
      }
      const t = net.inspectTerminal(renderOpts.selectedTerminalId);
      if (!t) return;
      const roleName =
        t.role === ROLE_INPUT_PORT ? 'INPUT PORT' : t.role === ROLE_MOTOR_PORT ? 'MOTOR PORT' : 'CRYSTALLIZED HUB';
      const dirLabel = t.dir > 0 ? '↑ UP (z+1)' : t.dir < 0 ? '↓ DOWN (z-1)' : 'PORT';

      svg.innerHTML = `
        <circle cx="77" cy="112" r="36" fill="#000" />
        <circle cx="75" cy="110" r="36" fill="#fff" stroke="${t.role === ROLE_INPUT_PORT ? '#FF0000' : t.role === ROLE_MOTOR_PORT ? '#00B800' : '#0000FF'}" stroke-width="3" />
        <text x="75" y="106" text-anchor="middle" font-size="13" font-family="monospace" font-weight="800" fill="#000">INHIBIT</text>
        <text x="75" y="124" text-anchor="middle" font-size="11" font-family="monospace" font-weight="800" fill="#0000FF">${dirLabel}</text>
        <text x="75" y="170" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="#000">z=${t.z} · 1/${speedStrideForDepth(t.z)}x speed</text>
        <text x="75" y="186" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="#000">FAN-IN: ${t.fanIn}</text>
      `;

      readout.innerHTML = `
        <div class="trace-row"><strong>TERMINAL #${t.id}</strong><span class="badge-tag badge-k">${roleName}</span></div>
        <div class="trace-row"><span>Depth Gradient z</span><strong>z=${t.z} (maxLen ${maxLenForDepth(t.z)}, stride ${speedStrideForDepth(t.z)})</strong></div>
        <div class="trace-row"><span>Preset Prediction</span><strong>${t.presetPredWord}</strong></div>
        <div class="trace-row"><span>Arriving Signal</span><strong>${t.arrivingWord}</strong></div>
        <div class="trace-row"><span>INHIBIT Output</span><strong style="color:${t.surpriseBits === 0 ? '#00B800' : '#FF0000'}">${t.surpriseWord} (${t.surpriseBits}b)</strong></div>
        <div class="trace-row"><span>Convergent Branches</span><strong>${t.fanIn} incoming</strong></div>
      `;
    }
  }

  // --- Navigation Events (Desktop Top Bar + Mobile Thumb Dock) ---
  root.querySelectorAll('.nav-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchPage(btn.getAttribute('data-page') as PageId);
    });
  });

  // --- Global Play/Pause & Sound ---
  playPauseBtn.addEventListener('click', () => {
    running = !running;
    playPauseBtn.innerHTML = running ? '&#9646;&#9646; RUN' : '&#9654; PAUSE';
    playPauseBtn.className = running ? 'retro-btn is-green' : 'retro-btn is-red';
  });

  soundToggleBtn.addEventListener('click', () => {
    audio.setEnabled(!audio.enabled);
    soundToggleBtn.textContent = audio.enabled ? 'SOUND: ON' : 'SOUND: OFF';
    soundToggleBtn.className = audio.enabled ? 'retro-btn is-blue' : 'retro-btn';
    if (audio.enabled) {
      const scan =
        audio.mode === 'pdm'
          ? board.extractScanlinePDM(board.motor, board.height >> 1)
          : undefined;
      audio.trigger(lastStats.motorWord, scan, true);
    }
  });

  // --- Page 1: WORLD Controls, Zoom/Pan & Hit-Test ---
  root.querySelectorAll('.board-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.board-mode-btn').forEach((b) => b.classList.remove('is-black'));
      btn.classList.add('is-black');
      renderOpts.boardMode = btn.getAttribute('data-mode') as BoardViewMode;
      drawActivePage();
    });
  });

  (root.querySelector('#grow10kBtn') as HTMLButtonElement).addEventListener('click', () => {
    net.growBurst(10_000, worldString);
    stepSimulation(false);
  });

  (root.querySelector('#grow50kBtn') as HTMLButtonElement).addEventListener('click', () => {
    net.growBurst(50_000, worldString);
    stepSimulation(false);
  });

  (root.querySelector('#resetZoomBtn') as HTMLButtonElement).addEventListener('click', () => {
    renderOpts.zoom = 1.0;
    renderOpts.panX = 0;
    renderOpts.panY = 0;
    drawActivePage();
    updateUI();
  });

  const toggleBgBtn = root.querySelector('#toggleBgBtn') as HTMLButtonElement;
  toggleBgBtn.addEventListener('click', () => {
    renderOpts.showBackground = !renderOpts.showBackground;
    toggleBgBtn.textContent = renderOpts.showBackground ? 'BG: ON' : 'BG: OFF';
    toggleBgBtn.classList.toggle('is-black', renderOpts.showBackground);
    drawActivePage();
    updateUI();
  });

  const toggleGraphBtn = root.querySelector('#toggleGraphBtn') as HTMLButtonElement;
  toggleGraphBtn.addEventListener('click', () => {
    renderOpts.showVectorGraph = !renderOpts.showVectorGraph;
    toggleGraphBtn.classList.toggle('is-black', renderOpts.showVectorGraph);
    drawActivePage();
  });

  const toggleActiveOnlyBtn = root.querySelector('#toggleActiveOnlyBtn') as HTMLButtonElement;
  toggleActiveOnlyBtn.addEventListener('click', () => {
    renderOpts.activeOnly = !renderOpts.activeOnly;
    toggleActiveOnlyBtn.textContent = renderOpts.activeOnly ? 'ACTIVE ONLY' : 'ALL LINES';
    toggleActiveOnlyBtn.classList.toggle('is-blue', renderOpts.activeOnly);
    drawActivePage();
  });

  const toggleGlyphsBtn = root.querySelector('#toggleGlyphsBtn') as HTMLButtonElement;
  toggleGlyphsBtn.addEventListener('click', () => {
    renderOpts.showGlyphs = !renderOpts.showGlyphs;
    toggleGlyphsBtn.classList.toggle('is-black', renderOpts.showGlyphs);
    drawActivePage();
  });

  const depthCutoffSlider = root.querySelector('#depthCutoffSlider') as HTMLInputElement;
  depthCutoffSlider.addEventListener('input', () => {
    renderOpts.maxDepthFilter = parseInt(depthCutoffSlider.value, 10);
    (root.querySelector('#depthCutoffVal') as HTMLElement).textContent = `${renderOpts.maxDepthFilter}`;
    drawActivePage();
  });

  const opacitySlider = root.querySelector('#opacitySlider') as HTMLInputElement;
  opacitySlider.addEventListener('input', () => {
    const v = parseInt(opacitySlider.value, 10);
    renderOpts.boardOpacity = v / 100;
    (root.querySelector('#opacityVal') as HTMLElement).textContent = `${v}%`;
    drawActivePage();
  });

  // --- Full-Screen Canvas Pan Mode & True 2-Finger Pinch-Zoom ---
  let isFullscreen = false;
  const fsBgBtn = root.querySelector('#fsBgBtn') as HTMLButtonElement;
  const fsRunBtn = root.querySelector('#fsRunBtn') as HTMLButtonElement;

  function syncCanvasDimensions(): void {
    const rect = canvasStage.getBoundingClientRect();
    const rawW = isFullscreen ? window.innerWidth : rect.width || 640;
    const rawH = isFullscreen ? window.innerHeight : rect.height || 640;
    const w = Math.max(320, Math.min(1600, Math.round(rawW)));
    const h = Math.max(320, Math.min(1600, Math.round(rawH)));
    if (baseCanvas.width !== w || baseCanvas.height !== h) {
      baseCanvas.width = w;
      baseCanvas.height = h;
      glCanvas.width = w;
      glCanvas.height = h;
      overlayCanvas.width = w;
      overlayCanvas.height = h;
    }
    drawActivePage();
  }

  function setFullscreenPan(on: boolean): void {
    isFullscreen = on;
    canvasStage.classList.toggle('is-fullscreen', on);
    document.body.style.overflow = on ? 'hidden' : '';
    syncCanvasDimensions();
    requestAnimationFrame(() => syncCanvasDimensions());
    updateUI();
  }

  (root.querySelector('#fullscreenBtn') as HTMLButtonElement).addEventListener('click', () => {
    setFullscreenPan(true);
  });

  (root.querySelector('#fsExitBtn') as HTMLButtonElement).addEventListener('click', (e) => {
    e.stopPropagation();
    setFullscreenPan(false);
  });

  fsBgBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleBgBtn.click();
    fsBgBtn.textContent = renderOpts.showBackground ? 'BG: ON' : 'BG: OFF';
    fsBgBtn.classList.toggle('is-black', renderOpts.showBackground);
  });

  (root.querySelector('#fsGrowBtn') as HTMLButtonElement).addEventListener('click', (e) => {
    e.stopPropagation();
    net.growBurst(10_000, worldString);
    stepSimulation(false);
  });

  (root.querySelector('#fsResetBtn') as HTMLButtonElement).addEventListener('click', (e) => {
    e.stopPropagation();
    renderOpts.zoom = 1.0;
    renderOpts.panX = 0;
    renderOpts.panY = 0;
    drawActivePage();
    updateUI();
  });

  fsRunBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    playPauseBtn.click();
    fsRunBtn.textContent = running ? 'RUN' : 'PAUSE';
    fsRunBtn.className = running ? 'retro-btn is-green' : 'retro-btn is-red';
  });

  window.addEventListener('resize', () => {
    syncCanvasDimensions();
  });

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncCanvasDimensions());
    ro.observe(canvasStage);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isFullscreen) {
      setFullscreenPan(false);
    }
  });

  // Ensure initial canvas matches true layout aspect ratio on load
  requestAnimationFrame(() => syncCanvasDimensions());

  // Wheel Zoom + Multi-Touch 2-Finger Pinch-Zoom + 1-Finger Pan + Tap-to-Inspect
  const activePointers = new Map<number, { x: number; y: number }>();
  let moved = false;
  let prevPinchDist = 0;
  let prevMidX = 0;
  let prevMidY = 0;

  canvasStage.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.15 : 0.87;
      renderOpts.zoom = Math.max(0.5, Math.min(12.0, renderOpts.zoom * factor));
      drawActivePage();
      updateUI();
    },
    { passive: false },
  );

  canvasStage.addEventListener('pointerdown', (ev) => {
    if ((ev.target as HTMLElement).closest('.fs-controls')) return;
    activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    moved = false;
    canvasStage.setPointerCapture(ev.pointerId);

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      prevMidX = (pts[0].x + pts[1].x) * 0.5;
      prevMidY = (pts[0].y + pts[1].y) * 0.5;
    }
  });

  canvasStage.addEventListener('pointermove', (ev) => {
    const prev = activePointers.get(ev.pointerId);
    if (!prev) return;

    const rect = canvasStage.getBoundingClientRect();
    const minDim = Math.max(1, Math.min(rect.width, rect.height));

    if (activePointers.size === 1) {
      const dx = ev.clientX - prev.x;
      const dy = ev.clientY - prev.y;
      if (Math.hypot(dx, dy) > 4) moved = true;
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const panLimit = Math.max(1.2, renderOpts.zoom * 0.9);
      renderOpts.panX = Math.max(-panLimit, Math.min(panLimit, renderOpts.panX + dx / minDim));
      renderOpts.panY = Math.max(-panLimit, Math.min(panLimit, renderOpts.panY + dy / minDim));
      drawActivePage();
    } else if (activePointers.size === 2) {
      moved = true;
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      if (prevPinchDist > 8) {
        const scale = dist / prevPinchDist;
        renderOpts.zoom = Math.max(0.5, Math.min(12.0, renderOpts.zoom * scale));
      }
      const panLimit = Math.max(1.2, renderOpts.zoom * 0.9);
      renderOpts.panX = Math.max(-panLimit, Math.min(panLimit, renderOpts.panX + (midX - prevMidX) / minDim));
      renderOpts.panY = Math.max(-panLimit, Math.min(panLimit, renderOpts.panY + (midY - prevMidY) / minDim));

      prevPinchDist = dist;
      prevMidX = midX;
      prevMidY = midY;
      drawActivePage();
      updateUI();
    }
  });

  const endPointer = (ev: PointerEvent) => {
    const wasSingle = activePointers.size === 1;
    activePointers.delete(ev.pointerId);
    prevPinchDist = 0;

    if (wasSingle && !moved) {
      const rect = overlayCanvas.getBoundingClientRect();
      const sx = ((ev.clientX - rect.left) / rect.width) * overlayCanvas.width;
      const sy = ((ev.clientY - rect.top) / rect.height) * overlayCanvas.height;
      const hit = renderer.hitTest(sx, sy, overlayCanvas.width, overlayCanvas.height, net, renderOpts);
      if (hit) {
        if (hit.type === 'terminal') {
          renderOpts.selectedTerminalId = hit.id;
          renderOpts.selectedBranchId = null;
        } else {
          // Clicking a branch highlights it AND pins its destination terminal's live Circular Barcode!
          renderOpts.selectedBranchId = hit.id;
          renderOpts.selectedTerminalId = net.brDst[hit.id];
        }
      } else {
        renderOpts.selectedTerminalId = null;
        renderOpts.selectedBranchId = null;
      }
      drawActivePage();
      updateUI();
    }
  };

  canvasStage.addEventListener('pointerup', endPointer);
  canvasStage.addEventListener('pointercancel', endPointer);

  // --- Default Mobile Home-Screen Install Banner ---
  const installBanner = root.querySelector('#installBanner') as HTMLElement;
  const installBannerText = root.querySelector('#installBannerText') as HTMLElement;
  const bannerInstallBtn = root.querySelector('#bannerInstallBtn') as HTMLButtonElement;
  const bannerDismissBtn = root.querySelector('#bannerDismissBtn') as HTMLButtonElement;

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  let bannerDismissed = false;
  try {
    bannerDismissed = localStorage.getItem('wave_cpu_install_dismissed') === '1';
  } catch {
    bannerDismissed = false;
  }

  if (!isStandalone && !bannerDismissed) {
    installBanner.classList.remove('is-hidden');
    if (isIOS) {
      installBannerText.textContent = 'IPHONE / IPAD: TAP SHARE [↑] → "ADD TO HOME SCREEN" TO INSTALL WAVE·CPU';
    }
  }

  pwa.onInstallAvailable = () => {
    if (!isStandalone) {
      installBanner.classList.remove('is-hidden');
      installBannerText.textContent = 'READY TO INSTALL WAVE·CPU TO YOUR HOME SCREEN';
    }
  };

  bannerInstallBtn.addEventListener('click', async () => {
    const res = await pwa.promptInstall();
    if (res === 'accepted') {
      installBanner.classList.add('is-hidden');
    } else if (res === 'manual') {
      installBannerText.textContent = isIOS
        ? 'TAP SAFARI SHARE [↑] → SCROLL DOWN → "ADD TO HOME SCREEN"'
        : 'OPEN BROWSER MENU (⋮) → "ADD TO HOME SCREEN" / "INSTALL APP"';
    }
  });

  bannerDismissBtn.addEventListener('click', () => {
    installBanner.classList.add('is-hidden');
    try {
      localStorage.setItem('wave_cpu_install_dismissed', '1');
    } catch {
      // ignore
    }
  });

  // --- Page 2: SPEAK & Sound-to-Word Pipeline Controls ---
  const probeRow = root.querySelector('#probeRow') as HTMLElement;
  const pipeStatusBadge = root.querySelector('#pipeStatusBadge') as HTMLElement;
  const audioFileInput = root.querySelector('#audioFileInput') as HTMLInputElement;
  const probeSelect = root.querySelector('#probeSelect') as HTMLSelectElement;

  const setActivePipePill = (src: string) => {
    root.querySelectorAll('.pipe-src-btn').forEach((b) => {
      const match = b.getAttribute('data-src') === src;
      b.classList.remove('is-black', 'is-red', 'is-blue', 'is-green');
      if (match) {
        b.classList.add(src === 'mic' ? 'is-red' : src === 'probe' ? 'is-blue' : src === 'file' ? 'is-green' : 'is-black');
      }
    });
  };

  root.querySelectorAll('.pipe-src-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const src = btn.getAttribute('data-src') ?? 'manual';
      if (src === 'manual') {
        pipeline.setManual();
        probeRow.style.display = 'none';
        setActivePipePill('manual');
        updateUI();
      } else if (src === 'probe') {
        pipeline.setProbe(probeSelect.value as WaveProbeType);
        probeRow.style.display = 'flex';
        pipeStatusBadge.textContent = 'SELF-FRAMED RATIOS';
        setActivePipePill('probe');
        stepSimulation(false);
      } else if (src === 'mic') {
        // Hide wave probe dropdown immediately and attempt real microphone capture
        probeRow.style.display = 'none';
        setActivePipePill('mic');
        const { ok } = await pipeline.startMic();
        if (ok) {
          stepSimulation(false);
        } else {
          // Stay clearly on LIVE MIC error state — never silently swap to Bird Chirp probe!
          updateUI();
        }
      } else if (src === 'file') {
        audioFileInput.click();
      }
    });
  });

  probeSelect.addEventListener('change', () => {
    pipeline.setProbe(probeSelect.value as WaveProbeType);
    stepSimulation(false);
  });

  const filterBudgetSlider = root.querySelector('#filterBudgetSlider') as HTMLInputElement;
  filterBudgetSlider.addEventListener('input', () => {
    const v = parseInt(filterBudgetSlider.value, 10);
    pipeline.symbolBudget = v;
    (root.querySelector('#filterBudgetVal') as HTMLElement).textContent = `${v} SYM`;
    if (pipeline.mode !== 'manual') stepSimulation(false);
  });

  const carrierSlider = root.querySelector('#carrierSlider') as HTMLInputElement;
  carrierSlider.addEventListener('input', () => {
    const hz = parseInt(carrierSlider.value, 10);
    audio.carrierHz = hz;
    (root.querySelector('#carrierVal') as HTMLElement).textContent = `${hz} Hz`;
  });

  audioFileInput.addEventListener('change', async () => {
    const file = audioFileInput.files?.[0];
    if (!file) return;
    const ok = await pipeline.startAudioFile(file);
    if (ok) {
      probeRow.style.display = 'none';
      setActivePipePill('file');
      stepSimulation(false);
    }
  });

  worldStringInput.addEventListener('input', () => {
    if (pipeline.mode !== 'manual' || pipeline.micError) {
      pipeline.setManual();
      probeRow.style.display = 'none';
      setActivePipePill('manual');
      updateUI();
    }
    worldString = worldStringInput.value.toUpperCase() || 'A';
    if (!running) stepSimulation(false);
  });

  (root.querySelector('#swapPhaseBtn') as HTMLButtonElement).addEventListener('click', () => {
    worldString = swapWordPhase(worldString);
    worldStringInput.value = worldString;
    stepSimulation(true);
  });

  (root.querySelector('#flipPolarityBtn') as HTMLButtonElement).addEventListener('click', () => {
    worldString = flipTokenPolarity(worldString);
    worldStringInput.value = worldString;
    stepSimulation(true);
  });

  const autoSongBtn = root.querySelector('#autoSongBtn') as HTMLButtonElement;
  autoSongBtn.addEventListener('click', () => {
    autoSong = !autoSong;
    autoSongBtn.textContent = autoSong ? 'AUTO-CYCLE: ON' : 'AUTO-CYCLE: OFF';
    autoSongBtn.className = autoSong ? 'retro-btn is-black' : 'retro-btn';
  });

  (root.querySelector('#hearMotorBtn') as HTMLButtonElement).addEventListener('click', () => {
    const scan =
      audio.mode === 'pdm' ? board.extractScanlinePDM(board.motor, board.height >> 1) : undefined;
    audio.trigger(lastStats.motorWord, scan, true);
  });

  root.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      worldString = btn.getAttribute('data-str') ?? 'ABC CBA A.3';
      worldStringInput.value = worldString;
      stepSimulation(true);
    });
  });

  const layoutCircleBtn = root.querySelector('#layoutCircleBtn') as HTMLButtonElement;
  const layoutStraightBtn = root.querySelector('#layoutStraightBtn') as HTMLButtonElement;
  layoutCircleBtn.addEventListener('click', () => {
    portLayout = 'circle';
    layoutCircleBtn.classList.add('is-black');
    layoutStraightBtn.classList.remove('is-black');
    rebuildNetwork();
  });
  layoutStraightBtn.addEventListener('click', () => {
    portLayout = 'straight';
    layoutStraightBtn.classList.add('is-black');
    layoutCircleBtn.classList.remove('is-black');
    rebuildNetwork();
  });

  (root.querySelector('#synthModeSelect') as HTMLSelectElement).addEventListener('change', (e) => {
    audio.mode = (e.target as HTMLSelectElement).value as SynthMode;
  });
  (root.querySelector('#geomSelect') as HTMLSelectElement).addEventListener('change', (e) => {
    geomMode = (e.target as HTMLSelectElement).value as GeomMode;
    if (!running) stepSimulation(false);
  });
  (root.querySelector('#aluSelect') as HTMLSelectElement).addEventListener('change', (e) => {
    aluOp = (e.target as HTMLSelectElement).value as AluOp;
    if (!running) stepSimulation(false);
  });

  const speedSlider = root.querySelector('#speedSlider') as HTMLInputElement;
  speedSlider.addEventListener('input', () => {
    tickHz = parseInt(speedSlider.value, 10);
    (root.querySelector('#speedVal') as HTMLElement).textContent = `${tickHz} Hz`;
  });

  // --- Page 3: ERROR & Scale Controls ---
  root.querySelectorAll('.cap-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.cap-btn').forEach((b) => b.classList.remove('is-black'));
      btn.classList.add('is-black');
      maxCapacity = parseInt(btn.getAttribute('data-cap') ?? '524288', 10);
      rebuildNetwork();
    });
  });

  const snapSlider = root.querySelector('#snapSlider') as HTMLInputElement;
  snapSlider.addEventListener('input', () => {
    net.snapRadius = parseInt(snapSlider.value, 10) / 1000;
    (root.querySelector('#snapVal') as HTMLElement).textContent = net.snapRadius.toFixed(3);
  });

  const growthSlider = root.querySelector('#growthSlider') as HTMLInputElement;
  growthSlider.addEventListener('input', () => {
    net.growthPerTick = parseInt(growthSlider.value, 10);
    (root.querySelector('#growthVal') as HTMLElement).textContent = `+${net.growthPerTick}`;
  });

  const budgetSlider = root.querySelector('#budgetSlider') as HTMLInputElement;
  budgetSlider.addEventListener('input', () => {
    net.activeBudget = parseInt(budgetSlider.value, 10);
    (root.querySelector('#budgetVal') as HTMLElement).textContent = net.activeBudget.toLocaleString();
  });

  (root.querySelector('#resSelect') as HTMLSelectElement).addEventListener('change', (e) => {
    const dim = parseInt((e.target as HTMLSelectElement).value, 10);
    board = new BitBoardEngine(dim, dim, 8, 8);
    stepSimulation(false);
  });

  (root.querySelector('#stepBtn') as HTMLButtonElement).addEventListener('click', () => {
    stepSimulation(true);
  });

  (root.querySelector('#rebirthBtn') as HTMLButtonElement).addEventListener('click', () => {
    rebuildNetwork();
  });

  // --- Page 4: LAB Microscope & Local Phone PWA ---
  (root.querySelector('#inspectWinnerBtn') as HTMLButtonElement).addEventListener('click', () => {
    const win = net.getWinningMotorBranch();
    if (win) {
      renderOpts.selectedBranchId = win.id;
      renderOpts.selectedTerminalId = null;
      renderMicroscope();
    }
  });

  (root.querySelector('#inspectHubBtn') as HTMLButtonElement).addEventListener('click', () => {
    // Pick deepest terminal with highest fan-in
    let bestT = 0;
    let bestScore = -1;
    for (let i = 0; i < net.termCount; i++) {
      const sc = net.termFanIn[i] * 4 + net.termZ[i];
      if (sc > bestScore) {
        bestScore = sc;
        bestT = i;
      }
    }
    renderOpts.selectedTerminalId = bestT;
    renderOpts.selectedBranchId = null;
    renderMicroscope();
  });

  (root.querySelector('#togglePermBtn') as HTMLButtonElement).addEventListener('click', () => {
    if (renderOpts.selectedBranchId === null) return;
    const b = net.inspectBranch(renderOpts.selectedBranchId);
    if (!b) return;
    const isPerm = Boolean(b.flags & FLAG_PERMANENT);
    net.setBranchPermanent(b.id, !isPerm);
    lastStats = net.getStats();
    renderMicroscope();
    drawActivePage();
    updateUI();
  });

  const installPwaBtn = root.querySelector('#installPwaBtn') as HTMLButtonElement;
  installPwaBtn.addEventListener('click', async () => {
    const res = await pwa.promptInstall();
    const note = root.querySelector('#pwaResumeNote') as HTMLElement;
    if (res === 'accepted') {
      note.textContent = 'Installed to home screen!';
    } else if (res === 'manual') {
      note.textContent = 'Use browser menu -> Add to Home Screen';
    }
  });

  const wakeLockBtn = root.querySelector('#wakeLockBtn') as HTMLButtonElement;
  wakeLockBtn.addEventListener('click', async () => {
    const ok = await pwa.setWakeLock(!pwa.wakeLockActive);
    wakeLockBtn.textContent = ok ? 'WAKE LOCK: ON' : 'WAKE LOCK: OFF';
    wakeLockBtn.className = ok ? 'retro-btn is-green' : 'retro-btn';
  });

  const autoCatchBtn = root.querySelector('#autoCatchBtn') as HTMLButtonElement;
  autoCatchBtn.addEventListener('click', () => {
    pwa.autoCatchUp = !pwa.autoCatchUp;
    autoCatchBtn.textContent = pwa.autoCatchUp
      ? 'AUTO CATCH-UP ON RESUME: ON'
      : 'AUTO CATCH-UP ON RESUME: OFF';
    autoCatchBtn.className = pwa.autoCatchUp ? 'retro-btn is-black' : 'retro-btn';
  });

  (root.querySelector('#saveSnapBtn') as HTMLButtonElement).addEventListener('click', async () => {
    const snap = net.exportSnapshot();
    const meta = await pwa.saveSnapshot(
      snap,
      net.tick,
      net.termCount,
      net.branchCount,
      worldString,
    );
    if (meta) {
      (root.querySelector('#pwaSnapNote') as HTMLElement).textContent =
        `T ${meta.tick} · ${fmtNum(meta.branchCount)} br (${fmtBytes(meta.byteLength)})`;
    }
  });

  (root.querySelector('#catchUpBtn') as HTMLButtonElement).addEventListener('click', () => {
    const res = net.runCatchUp(500, worldString);
    lastStats = res.stats;
    board.synthesizePlane(board.motor, lastStats.motorWord, geomMode, aluOp, phaseDrift);
    lastMetrics = board.computeError();
    const tps = Math.round((res.ticksRun / res.elapsedMs) * 1000);
    (root.querySelector('#pwaSpeedNote') as HTMLElement).textContent =
      `+${res.ticksRun} ticks in ${res.elapsedMs.toFixed(1)} ms (${fmtNum(tps)} t/s)`;
    drawActivePage();
    updateUI();
  });

  // Wire PWA lifecycle & automatic resume catch-up
  pwa.onResumeElapsed = (elapsedSec) => {
    const catchTicks = Math.max(20, Math.min(800, Math.round(elapsedSec * 4)));
    const res = net.runCatchUp(catchTicks, worldString);
    lastStats = res.stats;
    (root.querySelector('#pwaResumeNote') as HTMLElement).textContent =
      `Resumed after ${Math.round(elapsedSec)}s -> +${catchTicks} ticks (${res.elapsedMs.toFixed(0)} ms)`;
    drawActivePage();
    updateUI();
  };
  pwa.init();
  void pwa.loadMeta().then((meta) => {
    if (meta) {
      (root.querySelector('#pwaSnapNote') as HTMLElement).textContent =
        `Saved T ${meta.tick} · ${fmtNum(meta.branchCount)} br (${fmtBytes(meta.byteLength)})`;
    }
  });

  // Initial warm-up ticks so Circle-Ring canopy & Rosetta Stone start alive
  for (let i = 0; i < 6; i++) {
    stepSimulation(false);
  }

  let lastStepAt = performance.now();
  function frame(now: number): void {
    if (running && now - lastStepAt >= 1000 / tickHz) {
      lastStepAt = now;
      stepSimulation(true);
    } else if (activePage === 'speak' && pipeline.mode !== 'manual') {
      renderLiveOscilloscope(now / 1000);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (typeof document !== 'undefined') {
  const appEl = document.getElementById('app');
  if (appEl) {
    mountWaveCpuV2(appEl);
  }
}
