// WAVE·CPU v2 — 5-Page Organic Minimalist x Old Internet PWA Controller
// Pages: WORLD (WebGL2 Canopy), MIND (Unified Internal World Bit-Board & Moiré Barcode Gallery), SPEAK (Sound & Mic), ERROR (Telemetry), LAB (Microscope & PWA)

import { Layer0AudioSynth, computeMotorResonatorParams, type SynthMode } from './audio.ts';
import {
  BitBoardEngine,
  type AluOp,
  type BoardViewMode,
  type ErrorMetrics,
  type GeomMode,
  type InternalFusionMode,
  type InternalWorldMetrics,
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
  DEFAULT_SNAP_RADIUS,
  FLAG_FROZEN,
  FLAG_PERMANENT,
  FLAG_WINNER,
  MOTOR_FIRE_THRESHOLD,
  OCTAVE,
  ROLE_INPUT_PORT,
  ROLE_MOTOR_PORT,
  TRUST_MAX,
  WaveSoANetwork,
  localOctaveForDepth,
  maxLenForDepth,
  speedStrideForDepth,
  type InternalWorldSnapshot,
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
import {
  WaveHybridRenderer,
  type BarcodeStyle,
  type GalleryCellHit,
  type InternalViewMode,
  type RenderOptions,
} from './renderer.ts';
import { RosettaStoneDecoder } from './rosetta.ts';
import {
  OrgonSpiderAgent,
  renderSpiderViewport,
  type SpiderMode,
  type SpiderTelemetry,
} from './spider.ts';

type PageId = 'world' | 'mind' | 'spider' | 'speak' | 'error' | 'lab';

const AUTO_SONG_CYCLE = [
  'ABC CBA A.3',
  'AAABC CBBBA A.2',
  'ABCD DCBA',
  'CBA ABC A.3',
];

// Crisp minimalist inline SVG icons (16x16, stroke=2) to replace verbose text labels
const svgIco = (body: string) =>
  `<svg class="ui-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICO = {
  world: svgIco('<circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v3.2M8 11.3v3.2M1.5 8h3.2M11.3 8h3.2M3.4 3.4l2.2 2.2M10.4 10.4l2.2 2.2M12.6 3.4l-2.2 2.2M5.6 10.4l-2.2 2.2"/>'),
  mind: svgIco('<circle cx="8" cy="8" r="2.5"/><path d="M8 1v2.8M8 12.2V15M1 8h2.8M12.2 8H15M3 3l2 2M11 11l2 2M13 3l-2 2M5 11l-2 2M5.3 1.6l1 2.2M10.7 14.4l-1-2.2M14.4 5.3l-2.2 1M1.6 10.7l2.2-1"/>'),
  spider: svgIco('<circle cx="8" cy="8.2" r="2.5"/><path d="M5.6 6.4L2.2 3.5M5.3 8.2H1.5M5.8 10L2.5 13M10.4 6.4L13.8 3.5M10.7 8.2H14.5M10.2 10L13.5 13M8 5.6V3.2"/>'),
  speak: svgIco('<path d="M2 8h2l1.8-4.5L8 13l2.2-7.5L12 8h2"/>'),
  error: svgIco('<circle cx="8" cy="8" r="6"/><path d="M8 3v10M3 8h10"/>'),
  lab: svgIco('<rect x="3.5" y="7" width="9" height="7" rx="2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>'),
  play: svgIco('<polygon points="4,2.5 13.5,8 4,13.5" fill="currentColor" stroke="none"/>'),
  pause: svgIco('<rect x="3.5" y="2.5" width="3" height="11" fill="currentColor" stroke="none"/><rect x="9.5" y="2.5" width="3" height="11" fill="currentColor" stroke="none"/>'),
  soundOn: svgIco('<polygon points="2,6 5.5,6 9,3 9,13 5.5,10 2,10" fill="currentColor" stroke="none"/><path d="M11.5 5.5a3.5 3.5 0 0 1 0 5M13.5 3.5a6.5 6.5 0 0 1 0 9"/>'),
  soundOff: svgIco('<polygon points="2,6 5.5,6 9,3 9,13 5.5,10 2,10" fill="currentColor" stroke="none"/><path d="M11 6l4 4M15 6l-4 4"/>'),
  reset: svgIco('<circle cx="8" cy="8" r="5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2"/>'),
  expand: svgIco('<path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/>'),
  close: svgIco('<path d="M3 3l10 10M13 3L3 13"/>'),
  grid: svgIco('<rect x="2" y="2" width="12" height="12" rx="2"/><path d="M2 6h12M2 10h12M6 2v12M10 2v12"/>'),
  branch: svgIco('<circle cx="4" cy="12" r="1.5"/><circle cx="12" cy="4" r="1.5"/><circle cx="12" cy="12" r="1.5"/><path d="M5.2 10.8L10.8 5.2M5.5 12h5"/>'),
  bolt: svgIco('<polygon points="9,1.5 3,9 7.5,9 6.5,14.5 13,7 8.5,7" fill="currentColor" stroke="none"/>'),
  glyph: svgIco('<path d="M8 2v12M8 6h4"/><circle cx="4.5" cy="10" r="1.5" fill="currentColor"/>'),
  barcode: svgIco('<circle cx="8" cy="8" r="3"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.5 1.5M11.1 11.1l1.5 1.5M12.6 3.4l-1.5 1.5"/>'),
  keyboard: svgIco('<rect x="1.5" y="4" width="13" height="8" rx="1.5"/><path d="M4 7h1M7 7h2M11 7h1M4.5 9.8h7"/>'),
  mic: svgIco('<rect x="5.5" y="2" width="5" height="7" rx="2.5"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5M5.5 14.5h5"/>'),
  file: svgIco('<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3M6.5 9.5h3"/>'),
  swap: svgIco('<path d="M2.5 5.5h11M10.5 3l3 2.5-3 2.5M13.5 10.5h-11M5.5 8l-3 2.5 3 2.5"/>'),
  flip: svgIco('<path d="M5.5 2.5v11M3 5.5l2.5-3 2.5 3M10.5 13.5v-11M8 10.5l2.5 3 2.5-3"/>'),
  cycle: svgIco('<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"/>'),
  circle: svgIco('<circle cx="8" cy="8" r="5.5"/>'),
  bar: svgIco('<path d="M2 8h12M4 5.5v5M8 5.5v5M12 5.5v5"/>'),
  step: svgIco('<polygon points="3,3 10,8 3,13" fill="currentColor" stroke="none"/><path d="M12 3v10"/>'),
  rebirth: svgIco('<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2.5v3h3"/>'),
  star: svgIco('<polygon points="8,1.8 9.9,5.8 14.3,6.4 11.1,9.5 11.9,13.9 8,11.8 4.1,13.9 4.9,9.5 1.7,6.4 6.1,5.8"/>'),
  hub: svgIco('<circle cx="8" cy="8" r="2.5"/><circle cx="8" cy="8" r="6" stroke-dasharray="2.5 2.5"/>'),
  lock: svgIco('<rect x="3.5" y="7" width="9" height="7" rx="1.8"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>'),
  unlock: svgIco('<rect x="3.5" y="7" width="9" height="7" rx="1.8"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.8-1"/>'),
  install: svgIco('<path d="M8 2v8M5 7l3 3 3-3M3 13h10"/>'),
  sun: svgIco('<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3"/>'),
  save: svgIco('<path d="M3 2.5h8l2 2v9H3z"/><rect x="5.5" y="2.5" width="4.5" height="3.5"/><rect x="5" y="9" width="6" height="4.5"/>'),
  sigma: svgIco('<path d="M12.5 3H4l4.5 5L4 13h8.5"/>'),
  shells: svgIco('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="3.5"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/>'),
  blocks: svgIco('<rect x="2.5" y="2.5" width="4.5" height="4.5" fill="currentColor" stroke="none"/><rect x="9" y="2.5" width="4.5" height="4.5" fill="currentColor" stroke="none"/><rect x="2.5" y="9" width="4.5" height="4.5" fill="currentColor" stroke="none"/><rect x="9" y="9" width="4.5" height="4.5" fill="currentColor" stroke="none"/>'),
  rays: svgIco('<path d="M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2"/>'),
  dots: svgIco('<circle cx="4" cy="4" r="1.2" fill="currentColor"/><circle cx="8" cy="4" r="1.2" fill="currentColor"/><circle cx="12" cy="4" r="1.2" fill="currentColor"/><circle cx="4" cy="8" r="1.2" fill="currentColor"/><circle cx="12" cy="8" r="1.2" fill="currentColor"/><circle cx="4" cy="12" r="1.2" fill="currentColor"/><circle cx="8" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
};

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
          <h1>ORGON</h1>
          <span id="tickBadge" class="badge-tag">T 0000</span>
        </div>

        <nav class="page-nav" aria-label="Primary pages">
          <button type="button" class="nav-pill active-world" data-page="world" title="Living Canopy">${ICO.world}</button>
          <button type="button" class="nav-pill" data-page="mind" title="Internal World &amp; Moiré Barcodes">${ICO.mind}</button>
          <button type="button" class="nav-pill" data-page="spider" title="Web Spider AI &amp; Zero-Weight ML">${ICO.spider}</button>
          <button type="button" class="nav-pill" data-page="speak" title="Audio &amp; Mic Filter">${ICO.speak}</button>
          <button type="button" class="nav-pill" data-page="error" title="Error &amp; Depth Telemetry">${ICO.error}</button>
          <button type="button" class="nav-pill" data-page="lab" title="Microscope &amp; Phone PWA">${ICO.lab}</button>
        </nav>

        <div class="top-quick">
          <button id="quickMicBtn" type="button" class="retro-btn icon-only" title="Live Mic Capture ON/OFF" aria-label="Toggle Live Mic">${ICO.mic}</button>
          <button id="playPauseBtn" type="button" class="retro-btn icon-only is-green" title="Run / Pause" aria-label="Run or Pause">${ICO.pause}</button>
          <button id="soundToggleBtn" type="button" class="retro-btn icon-only" title="Motor Audio" aria-label="Toggle Audio">${ICO.soundOff}</button>
        </div>
      </header>

      <!-- Default Add-to-Home-Screen Organic Banner (auto-hides when already installed as standalone PWA) -->
      <div id="installBanner" class="install-banner is-hidden" role="region" aria-label="Add to phone home screen">
        <span id="installBannerText">ADD TO PHONE HOME SCREEN</span>
        <div class="btn-row">
          <button id="bannerInstallBtn" type="button" class="retro-btn is-blue" title="Install PWA">${ICO.install}</button>
          <button id="bannerDismissBtn" type="button" class="retro-btn icon-only" title="Dismiss" aria-label="Dismiss">${ICO.close}</button>
        </div>
      </div>

      <!-- PAGE 1: WORLD (Clean Full-Viewport Living Canopy & Floating Black Circular Barcodes) -->
      <section id="page-world" class="page-view is-active" aria-label="Living World">
        <div class="org-window">
          <div class="org-titlebar">
            <span class="rgb-triad" aria-hidden="true">
              <span class="rgb-dot r"></span>
              <span class="rgb-dot g"></span>
              <span class="rgb-dot b"></span>
            </span>
            <span class="title-pill"><span class="title-code">01</span>CANOPY</span>
            <span class="title-stripes" aria-hidden="true"></span>
            <span id="glModeBadge" class="badge-tag badge-k">WEBGL2</span>
          </div>

          <div class="org-body">
            <div class="world-toolbar">
              <div class="btn-row" role="group" aria-label="Bit-board view mode">
                <button type="button" class="retro-btn board-mode-btn is-black" data-mode="rgb3" title="3-Bit RGB Bit-Board">RGB</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="world" title="World Plane">W</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="motor" title="Motor Plane">M</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="inhibit" title="INHIBIT (W &amp; ~M)">&oslash;</button>
                <button type="button" class="retro-btn board-mode-btn" data-mode="error" title="XOR Error (W ^ M)">&oplus;</button>
                <button type="button" class="retro-btn board-mode-btn icon-only" data-mode="internal" title="Unified Multi-Layer Internal World">${ICO.mind}</button>
              </div>
              <div class="btn-row">
                <button id="grow10kBtn" type="button" class="retro-btn is-blue" title="Grow +10,000 branches">+10K</button>
                <button id="grow50kBtn" type="button" class="retro-btn" title="Grow +50,000 branches">+50K</button>
                <button id="resetZoomBtn" type="button" class="retro-btn icon-only" title="Reset Zoom 1:1" aria-label="Reset Zoom">${ICO.reset}</button>
                <button id="fullscreenBtn" type="button" class="retro-btn icon-only is-black" title="Fullscreen Pan Mode" aria-label="Fullscreen Pan">${ICO.expand}</button>
              </div>
            </div>

            <div class="canvas-stage" id="canvasStage">
              <canvas id="baseCanvas" width="640" height="640"></canvas>
              <canvas id="glCanvas" width="640" height="640"></canvas>
              <canvas id="overlayCanvas" width="640" height="640"></canvas>
              <div id="hudTopLeft" class="hud-pill-tl">0 / 524.3K</div>
              <div id="hudBottomLeft" class="hud-pill-bl">
                <span id="worldInputTag" style="color:#000000;">IN</span>
                <span class="world-meter-track"><span id="worldMeterFill" class="world-meter-fill"></span></span>
                <span id="worldInputWord">ABC CBA A.3</span>
              </div>
              <div id="hudBottomRight" class="hud-pill-br">1.0x</div>
              <div class="fs-controls" id="fsControls">
                <button id="fsExitBtn" type="button" class="retro-btn icon-only is-red" title="Exit Fullscreen">${ICO.close}</button>
                <button id="fsBgBtn" type="button" class="retro-btn icon-only is-black" title="Toggle Background">${ICO.grid}</button>
                <button id="fsGrowBtn" type="button" class="retro-btn is-blue" title="Grow +10K">+10K</button>
                <button id="fsResetBtn" type="button" class="retro-btn icon-only" title="Reset View">${ICO.reset}</button>
                <button id="fsRunBtn" type="button" class="retro-btn icon-only is-green" title="Run / Pause">${ICO.pause}</button>
              </div>
            </div>

            <div class="world-footer">
              <div class="legend-strip">
                <span class="legend-item" title="Input / High INHIBIT Surprise"><span class="swatch" style="background:#FF0000"></span>IN</span>
                <span class="legend-item" title="Motor Port / Permanent Lock"><span class="swatch" style="background:#00B800"></span>M0</span>
                <span class="legend-item" title="Active Wavefront"><span class="swatch" style="background:#0000FF"></span>&rarr;</span>
                <span class="legend-item" title="Chiral Operators: APP, DUP, NEW, ROT"><b>&#9679;</b> <b>&#9508;</b> <b>&#9472;</b> <b>&#9675;</b></span>
              </div>

              <div class="btn-row">
                <button id="toggleBgBtn" type="button" class="retro-btn icon-only is-black" title="Bit-Board Background ON/OFF">${ICO.grid}</button>
                <button id="toggleGraphBtn" type="button" class="retro-btn icon-only is-black" title="Vector Canopy ON/OFF">${ICO.branch}</button>
                <button id="toggleActiveOnlyBtn" type="button" class="retro-btn icon-only" title="Active Wavefront Only">${ICO.bolt}</button>
                <button id="toggleGlyphsBtn" type="button" class="retro-btn icon-only is-black" title="Chiral Glyphs ON/OFF">${ICO.glyph}</button>
                <button id="cycleBarcodeStyleBtn" type="button" class="retro-btn icon-only" title="Barcode Style (Blocks / Rays / Dots)">${ICO.barcode}</button>
              </div>
            </div>

            <div class="slider-row" style="margin-top:8px;">
              <span title="Symmetric Layer Depth Cutoff (-64..+64)">|z|&le;<b id="depthCutoffVal">64</b></span>
              <input id="depthCutoffSlider" type="range" min="0" max="64" value="64" />
              <span title="Bit-Board Opacity">${ICO.grid}</span>
              <input id="opacitySlider" type="range" min="0" max="100" value="48" style="max-width:120px;" />
              <span id="opacityVal" class="badge-tag">48%</span>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 2: MIND (Single Internal World Viewer: Unified Multi-Layer Bit-Board + Moiré Circular Barcode Gallery) -->
      <section id="page-mind" class="page-view" aria-label="Internal World Viewer">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true">
                <span class="rgb-dot r"></span>
                <span class="rgb-dot g"></span>
                <span class="rgb-dot b"></span>
              </span>
              <span class="title-pill"><span class="title-code">02A</span>INTERNAL WORLD</span>
              <span class="title-stripes" aria-hidden="true"></span>
              <span id="internalCohBadge" class="badge-tag badge-k">0L</span>
            </div>
            <div class="org-body">
              <div class="world-toolbar">
                <div class="btn-row" role="group" aria-label="Multi-layer bit-board fusion mode">
                  <button type="button" class="retro-btn icon-only fusion-mode-btn is-black" data-fusion="weighted_maj" title="Confidence-Weighted Multi-Layer Majority Resonance">${ICO.sigma}</button>
                  <button type="button" class="retro-btn icon-only fusion-mode-btn" data-fusion="shells" title="Concentric Depth Shells (z=0..15)">${ICO.shells}</button>
                  <button type="button" class="retro-btn icon-only fusion-mode-btn" data-fusion="xor" title="Pure Multi-Layer XOR Moiré">&oplus;</button>
                </div>
                <div class="btn-row" role="group" aria-label="Internal world overlay mode">
                  <button type="button" class="retro-btn icon-only mind-view-btn is-blue" data-view="hybrid" title="Unified Bit-Board + Floating Master Barcode">${ICO.mind}</button>
                  <button type="button" class="retro-btn icon-only mind-view-btn" data-view="board" title="1-Bit Multi-Layer Bit-Board Only">${ICO.grid}</button>
                  <button type="button" class="retro-btn icon-only mind-view-btn" data-view="mandala" title="Concentric All-Layer Barcode Mandala">${ICO.shells}</button>
                </div>
              </div>

              <div class="internal-canvas-wrap">
                <canvas id="internalWorldCanvas" width="512" height="512" aria-label="Unified multi-layer internal world bit-board"></canvas>
              </div>

              <!-- Separated Motor Signal FIRE (charge meters) vs Signal CONTENT (word per port) -->
              <div id="motorFireStrip" class="motor-fire-grid" aria-label="Motor port signal fire accumulators"></div>
            </div>
          </div>

          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot k" style="background:#000"></span></span>
              <span class="title-pill"><span class="title-code">02B</span>TERMINAL MOIR&Eacute; FIELD</span>
              <span class="title-stripes" aria-hidden="true"></span>
              <div class="btn-row">
                <button type="button" class="retro-btn icon-only gal-style-btn is-black" data-style="lines" title="Radial Barcode Rays (Strongest Moiré)">${ICO.rays}</button>
                <button type="button" class="retro-btn icon-only gal-style-btn" data-style="blocks" title="Stacked Radial Blocks">${ICO.blocks}</button>
                <button type="button" class="retro-btn icon-only gal-style-btn" data-style="dots" title="Dotted Radial Rays">${ICO.dots}</button>
              </div>
            </div>
            <div class="org-body">
              <div class="internal-canvas-wrap">
                <canvas id="moireGalleryCanvas" width="512" height="512" aria-label="Individual terminal interlocking moiré circular barcode field"></canvas>
              </div>
              <div id="galleryReadout" class="mono-box" style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span id="galleryLayerTag" class="badge-tag badge-k">0 T</span>
                <strong id="galleryWordVal">A</strong>
                <span id="motorFireBadge" class="badge-tag badge-g">FIRE 0</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 3: SPIDER (Closed-Loop Foveal Web Crawler, Zero-Weight Learning Curve & D/A/C Chemical Gradients) -->
      <section id="page-spider" class="page-view" aria-label="Web Spider AI">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true">
                <span class="rgb-dot r"></span>
                <span class="rgb-dot g"></span>
                <span class="rgb-dot b"></span>
              </span>
              <span class="title-pill"><span class="title-code">06A</span>WEB SPIDER</span>
              <span class="title-stripes" aria-hidden="true"></span>
              <span id="spiderCueBadge" class="badge-tag badge-k">OFF</span>
            </div>
            <div class="org-body control-group">
              <div class="world-toolbar">
                <div class="btn-row" role="group" aria-label="Spider mode">
                  <button id="spiderEnableBtn" type="button" class="retro-btn" title="Enable/Disable Web Spider (OFF by default)" aria-pressed="false">OFF</button>
                  <button type="button" class="retro-btn spider-mode-btn is-black" data-mode="cue" title="Non-Markovian Hidden Cue Task">CUE</button>
                  <button type="button" class="retro-btn spider-mode-btn" data-mode="forage" title="Curiosity Multi-Page Web Foraging">FORAGE</button>
                  <button type="button" class="retro-btn spider-mode-btn" data-mode="prompt" title="Interactive Prompt &amp; Type">PROMPT</button>
                </div>
                <div class="btn-row">
                  <button id="spiderTrainBtn" type="button" class="retro-btn is-green" title="Train +100 Episodes (Zero Weights)">${ICO.bolt} +100 EP</button>
                  <button id="spiderResetBtn" type="button" class="retro-btn icon-only is-red" title="Reset Spider &amp; Episodic Memory">${ICO.rebirth}</button>
                </div>
              </div>

              <div class="spider-canvas-wrap">
                <canvas id="spiderCanvas" width="440" height="330" aria-label="Live foveal web spider viewport"></canvas>
              </div>

              <div class="field-row">
                <input id="spiderPromptInput" class="retro-input" type="text" placeholder="Command spider: RED, BLUE, ABC..." spellcheck="false" autocomplete="off" aria-label="Spider prompt command" />
                <button id="spiderPromptSendBtn" type="button" class="retro-btn is-blue" title="Send Prompt to Spider">SEND</button>
              </div>
            </div>
          </div>

          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true">
                <span class="rgb-dot g"></span>
                <span class="rgb-dot r"></span>
                <span class="rgb-dot b"></span>
              </span>
              <span class="title-pill"><span class="title-code">06B</span>ML &amp; CHEMICALS</span>
              <span class="title-stripes" aria-hidden="true"></span>
              <span id="spiderAccBadge" class="badge-tag badge-g">ACC 50%</span>
            </div>
            <div class="org-body control-group">
              <div class="chem-grid" aria-label="Dimensionless wave-shape neuromodulators">
                <div class="chem-card" title="Dopamine: Learning progress (Δρ_s > 0) + reward -> boosts myelination &amp; engram lock">
                  <div class="chem-head"><span style="color:#00B800;">DOPA</span><span id="chemDopaVal">0%</span></div>
                  <div class="chem-track"><span id="chemDopaFill" class="chem-fill" style="background:#00B800;"></span></div>
                </div>
                <div class="chem-card" title="Adrenaline: Acute surprise spike / polarity flip -> drops motor fire threshold 64->32">
                  <div class="chem-head"><span style="color:#FF0000;">ADREN</span><span id="chemAdrenVal">0%</span></div>
                  <div class="chem-track"><span id="chemAdrenFill" class="chem-fill" style="background:#FF0000;"></span></div>
                </div>
                <div class="chem-card" title="Cortisol: Chronic unresolved error / trap -> widens novelty exploration floor">
                  <div class="chem-head"><span style="color:#0000FF;">CORT</span><span id="chemCortVal">0%</span></div>
                  <div class="chem-track"><span id="chemCortFill" class="chem-fill" style="background:#0000FF;"></span></div>
                </div>
                <div class="chem-card" title="Calm: Homeostatic resonance stability">
                  <div class="chem-head"><span>CALM</span><span id="chemCalmVal">100%</span></div>
                  <div class="chem-track"><span id="chemCalmFill" class="chem-fill" style="background:#000000;"></span></div>
                </div>
              </div>

              <div class="curve-wrap">
                <canvas id="spiderCurveCanvas" width="360" height="92" aria-label="Zero-weight learning curve accuracy"></canvas>
              </div>

              <div class="stat-grid">
                <div class="stat-box">
                  <div class="stat-label">EP / SOLVED</div>
                  <div id="spiderEpStat" class="stat-val">0 / 0</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">ENGRAMS (VETO)</div>
                  <div id="spiderEngramStat" class="stat-val">0 (0)</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">PAGES / VETOED</div>
                  <div id="spiderPagesStat" class="stat-val">1/8 · 0</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">L0 &rarr; &plusmn;64 NET</div>
                  <div id="spiderCascadeStat" class="stat-val">--</div>
                </div>
              </div>

              <div class="mono-box">
                <div class="trace-row"><span>FOVEA</span><strong id="spiderFoveaWord">ABCDEF</strong></div>
                <div class="trace-row"><span>TYPED</span><strong id="spiderTypedLog">--</strong></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 4: SPEAK (Wave Console, Sound -> Word Pipeline & Rosetta Stone) -->
      <section id="page-speak" class="page-view" aria-label="Speak and Sound">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot g"></span></span>
              <span class="title-pill"><span class="title-code">03A</span>WAVE FILTER</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body control-group">
              <div class="btn-row" role="group" aria-label="Input waveform source">
                <button type="button" class="retro-btn pipe-src-btn is-black" data-src="manual" title="Manual Word Input">${ICO.keyboard}</button>
                <button type="button" class="retro-btn pipe-src-btn" data-src="probe" title="Synthetic Wave Probe">${ICO.speak}</button>
                <button type="button" class="retro-btn pipe-src-btn" data-src="mic" title="Live Microphone">${ICO.mic}</button>
                <button type="button" class="retro-btn pipe-src-btn" data-src="file" title="Upload Audio File">${ICO.file}</button>
                <input id="audioFileInput" type="file" accept="audio/*" style="display:none;" />
              </div>

              <div id="probeRow" class="btn-row" style="display:none;">
                <select id="probeSelect" class="retro-select" aria-label="Waveform Probe">
                  <option value="bird_chirp" selected>CHIRP (&uarr;)</option>
                  <option value="whale_sigh">SIGH (&darr;)</option>
                  <option value="vowel_ah">VOWEL "AH"</option>
                  <option value="pulse_square">1-BIT PULSE</option>
                  <option value="bio_ecg">BIO ECG</option>
                </select>
                <span id="pipeStatusBadge" class="badge-tag badge-b">RATIOS</span>
              </div>

              <div id="liveAudioStrip" class="live-audio-strip" style="display:none;">
                <div class="live-audio-head">
                  <span id="micStatusBadge" class="badge-tag badge-b">&#9679; WAITING</span>
                  <span id="micLevelText" class="badge-tag">0%</span>
                </div>
                <canvas id="micScopeCanvas" width="320" height="44" aria-label="Live input waveform oscilloscope"></canvas>
                <div class="mic-level-track">
                  <div id="micLevelFill" class="mic-level-fill"></div>
                </div>
                <div id="micErrorLine" class="mic-error-line" style="display:none;"></div>
              </div>

              <div id="spectrumChart" class="spectrum-chart" aria-label="8-band relative ratio container A to H"></div>

              <div class="slider-row">
                <span title="Symbol Budget (3..64 letters)">SYM</span>
                <input id="filterBudgetSlider" type="range" min="3" max="64" value="16" />
                <span id="filterBudgetVal" class="badge-tag">16</span>
                <span title="Raised Base Pitch (220..880 Hz)">Hz</span>
                <input id="carrierSlider" type="range" min="220" max="880" step="10" value="440" style="max-width:110px;" />
                <span id="carrierVal" class="badge-tag">440 Hz</span>
              </div>

              <div class="field-row">
                <input id="worldStringInput" class="retro-input" type="text" value="ABC CBA A.3" spellcheck="false" autocomplete="off" aria-label="World wave string" />
              </div>

              <div class="btn-row">
                <button id="swapPhaseBtn" type="button" class="retro-btn icon-only is-blue" title="Swap Word Phase">${ICO.swap}</button>
                <button id="flipPolarityBtn" type="button" class="retro-btn icon-only is-red" title="Flip Polarity">${ICO.flip}</button>
                <button id="autoSongBtn" type="button" class="retro-btn icon-only" title="Auto-Cycle Waveforms">${ICO.cycle}</button>
                <button id="hearMotorBtn" type="button" class="retro-btn icon-only is-green" title="Fire Per-Motor Resonance Burst">${ICO.soundOn}</button>
                <button id="layoutCircleBtn" type="button" class="retro-btn icon-only is-black" title="Circle Ring Ports">${ICO.circle}</button>
                <button id="layoutStraightBtn" type="button" class="retro-btn icon-only" title="Straight Bar Ports">${ICO.bar}</button>
              </div>

              <div class="btn-row">
                <button type="button" class="retro-btn mono preset-chip" data-str="ABC CBA A.3">ABC CBA A.3</button>
                <button type="button" class="retro-btn mono preset-chip" data-str="IJK XYZ A.3">IJK XYZ A.3</button>
                <button type="button" class="retro-btn mono preset-chip" data-str="AAABC CBBBA A.2">AAABC CBBBA A.2</button>
                <button type="button" class="retro-btn mono preset-chip" data-str="ABCDEFGH">ABCDEFGH</button>
              </div>

              <hr class="divider" />

              <div class="btn-row">
                <select id="synthModeSelect" class="retro-select" aria-label="Burst audio mode">
                  <option value="harmonic" selected>HARMONIC BURST</option>
                  <option value="resonance">LIVE RESONANCE BURST</option>
                  <option value="pdm">1-BIT PDM BURST</option>
                </select>
                <select id="geomSelect" class="retro-select" aria-label="Board geometry">
                  <option value="radial" selected>RADIAL</option>
                  <option value="grating">GRATING</option>
                  <option value="hybrid">HYBRID</option>
                </select>
                <select id="aluSelect" class="retro-select" aria-label="ALU Op">
                  <option value="XOR" selected>XOR</option>
                  <option value="AND">AND</option>
                  <option value="MAJ">MAJ</option>
                </select>
              </div>

              <div class="slider-row">
                <span title="Tick Rate">TICK</span>
                <input id="speedSlider" type="range" min="1" max="30" value="10" />
                <span id="speedVal" class="badge-tag">10 Hz</span>
                <span title="Live Resonance Wet Mix">WET</span>
                <input id="wetMixSlider" type="range" min="0" max="100" value="85" style="max-width:95px;" />
                <span id="wetMixVal" class="badge-tag">85%</span>
              </div>

              <div class="mono-box">
                <div class="trace-row">
                  <span class="badge-tag badge-r">IN</span>
                  <strong id="speakWorldWord">ABC CBA A.3</strong>
                </div>
                <div class="trace-row">
                  <span class="badge-tag badge-g">M0</span>
                  <strong id="speakMotorWord">A</strong>
                </div>
                <div class="trace-row">
                  <span id="speakDeepBadge" class="badge-tag badge-b">z0</span>
                  <strong id="speakDeepWord">A</strong>
                </div>
                <div class="trace-row">
                  <span id="speakChronBadge" class="badge-tag badge-k">CHRON</span>
                  <strong id="speakChronDetail">SEARCH · L0% · B0%</strong>
                </div>
              </div>

              <div id="motorResStrip" class="motor-fire-grid" aria-label="Per-motor resonance profiles M0 to M7"></div>
            </div>
          </div>

          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot b"></span></span>
              <span class="title-pill"><span class="title-code">03B</span>ROSETTA</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body">
              <div class="mono-box" style="overflow-x:auto;">
                <table class="rosetta-table">
                  <thead>
                    <tr>
                      <th>IN</th>
                      <th>M0</th>
                      <th>MI</th>
                      <th>#</th>
                      <th>OPS</th>
                    </tr>
                  </thead>
                  <tbody id="rosettaBody">
                    <tr><td colspan="5">...</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 4: ERROR (Tri-Board Telemetry, Continuous Depth Gradient & Scale Tuning) -->
      <section id="page-error" class="page-view" aria-label="Error and Depth Gradient">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true">
                <span class="rgb-dot r"></span>
                <span class="rgb-dot g"></span>
                <span class="rgb-dot b"></span>
              </span>
              <span class="title-pill"><span class="title-code">04A</span>TRI-BOARD</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body">
              <div class="tri-board-grid">
                <div class="mini-monitor">
                  <canvas id="miniWorld" width="96" height="96"></canvas>
                  <div class="mini-label"><span class="swatch" style="background:#FF0000"></span>W</div>
                </div>
                <div class="mini-monitor">
                  <canvas id="miniMotor" width="96" height="96"></canvas>
                  <div class="mini-label"><span class="swatch" style="background:#00B800"></span>M</div>
                </div>
                <div class="mini-monitor">
                  <canvas id="miniInhibit" width="96" height="96"></canvas>
                  <div class="mini-label"><span class="swatch" style="background:#0000FF"></span>W&amp;~M</div>
                </div>
              </div>

              <div class="meter-block">
                <div class="meter-head">
                  <span>W&oplus;M: <b id="errPctText">--</b></span>
                  <span id="phaseStatusBadge" class="badge-tag badge-b">SEARCH</span>
                </div>
                <div class="meter-track">
                  <div class="meter-midline"></div>
                  <div id="errMeterFill" class="meter-fill"></div>
                </div>
                <div class="meter-ticks">
                  <span>0%</span>
                  <span>50%</span>
                  <span>100%</span>
                </div>
              </div>

              <div class="stat-grid">
                <div class="stat-box">
                  <div class="stat-label">RAM</div>
                  <div id="statRam" class="stat-val">--</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">T / BR</div>
                  <div id="statCounts" class="stat-val">--</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">HUBS</div>
                  <div id="statHubs" class="stat-val">--</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">PERM / PRN</div>
                  <div id="statFrozen" class="stat-val">--</div>
                </div>
              </div>

              <div class="cascade-strip" id="errorCascadeStrip">
                <span>CASCADE: <b id="errCascadeVal">--</b></span>
                <span>CHRON: <b id="errChronVal">--</b></span>
                <span>D:<b id="errDopa" style="color:#00B800;">0%</b> A:<b id="errAdren" style="color:#FF0000;">0%</b> C:<b id="errCort" style="color:#0000FF;">0%</b></span>
                <span>LOCK: <b id="errLockMat" style="color:#00B800;">0 br · 0/64c</b></span>
                <span>RINGS: <b id="errRings" style="color:#0000FF;">0/16 · 0 brg</b></span>
                <span>MEM: <b id="errEngrams">0</b></span>
              </div>
            </div>
          </div>

          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot r"></span></span>
              <span class="title-pill"><span class="title-code">04B</span>DEPTH &amp; TUNING</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body control-group">
              <div id="depthChart" class="depth-chart" aria-label="Depth gradient terminal distribution"></div>

              <div class="btn-row">
                <button type="button" class="retro-btn cap-btn" data-cap="65536">64K</button>
                <button type="button" class="retro-btn cap-btn" data-cap="262144">256K</button>
                <button type="button" class="retro-btn cap-btn is-black" data-cap="524288">512K</button>
                <button type="button" class="retro-btn cap-btn" data-cap="1000000">1M</button>
              </div>

              <div class="slider-row">
                <span title="Port Arc Snap Radius (2πR / 16)">SNAP R</span>
                <input id="snapSlider" type="range" min="15" max="95" value="49" />
                <span id="snapVal" class="badge-tag">0.049</span>
              </div>
              <div class="slider-row">
                <span title="Max Residual-Driven Growth per Tick">GROW/T</span>
                <input id="growthSlider" type="range" min="0" max="60" value="7" />
                <span id="growthVal" class="badge-tag">+7</span>
              </div>
              <div class="slider-row">
                <span title="Active Wavefront Budget">ACTIVE</span>
                <input id="budgetSlider" type="range" min="500" max="24000" step="500" value="6000" />
                <span id="budgetVal" class="badge-tag">6,000</span>
              </div>
              <div class="btn-row">
                <select id="resSelect" class="retro-select" aria-label="Bit-board resolution">
                  <option value="256" selected>256&sup2;</option>
                  <option value="512">512&sup2;</option>
                </select>
                <button id="stepBtn" type="button" class="retro-btn icon-only" title="Step +1 Tick">${ICO.step}</button>
                <button id="rebirthBtn" type="button" class="retro-btn icon-only is-red" title="Rebirth Network">${ICO.rebirth}</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- PAGE 5: LAB (Chiral Microscope & Local Phone PWA Engine) -->
      <section id="page-lab" class="page-view" aria-label="Microscope and Local PWA">
        <div class="two-col-page">
          <div class="org-window">
            <div class="org-titlebar">
              <span class="rgb-triad" aria-hidden="true"><span class="rgb-dot b"></span></span>
              <span class="title-pill"><span class="title-code">05A</span>MICROSCOPE</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body">
              <div class="microscope-wrap">
                <div class="svg-stage">
                  <svg id="microSvg" viewBox="0 0 150 220" width="150" height="220"></svg>
                </div>
                <div id="inspectorReadout" class="mono-box">
                  Tap any node or branch.
                </div>
              </div>
              <div class="btn-row" style="margin-top:10px;">
                <button id="inspectWinnerBtn" type="button" class="retro-btn is-green" title="Inspect Winning Motor Line">${ICO.star} WIN</button>
                <button id="inspectHubBtn" type="button" class="retro-btn is-blue" title="Inspect Deepest Hub">${ICO.hub} HUB</button>
                <button id="togglePermBtn" type="button" class="retro-btn" title="Lock / Unlock Permanent Memory">${ICO.lock} LOCK</button>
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
              <span class="title-pill"><span class="title-code">05B</span>PWA</span>
              <span class="title-stripes" aria-hidden="true"></span>
            </div>
            <div class="org-body control-group">
              <div class="btn-row">
                <button id="installPwaBtn" type="button" class="retro-btn is-black" title="Install to Phone">${ICO.install} PWA</button>
                <button id="wakeLockBtn" type="button" class="retro-btn" title="Screen Wake Lock">${ICO.sun} WAKE</button>
                <button id="saveSnapBtn" type="button" class="retro-btn is-green" title="Save IndexedDB Snapshot">${ICO.save} SNAP</button>
                <button id="catchUpBtn" type="button" class="retro-btn is-blue" title="Fast-Forward +500 Ticks">${ICO.bolt} +500</button>
              </div>

              <div class="btn-row">
                <button id="autoCatchBtn" type="button" class="retro-btn is-black" title="Auto Catch-Up on Resume">${ICO.cycle} RESUME: ON</button>
              </div>

              <div id="pwaStatusBox" class="mono-box">
                <div class="trace-row"><span>GATE</span><strong>INHIBIT (A &amp; ~P)</strong></div>
                <div class="trace-row"><span>RESUME</span><span id="pwaResumeNote">Ready</span></div>
                <div class="trace-row"><span>SNAP</span><span id="pwaSnapNote">--</span></div>
                <div class="trace-row"><span>BURST</span><span id="pwaSpeedNote">--</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Mobile-First 6-Tab Icon Bottom Dock -->
      <nav class="mobile-dock" aria-label="Mobile page navigation">
        <button type="button" class="nav-pill active-world" data-page="world" title="Canopy" aria-label="Canopy">${ICO.world}</button>
        <button type="button" class="nav-pill" data-page="mind" title="Internal World" aria-label="Internal World">${ICO.mind}</button>
        <button type="button" class="nav-pill" data-page="spider" title="Web Spider AI" aria-label="Web Spider AI">${ICO.spider}</button>
        <button type="button" class="nav-pill" data-page="speak" title="Audio" aria-label="Audio">${ICO.speak}</button>
        <button type="button" class="nav-pill" data-page="error" title="Telemetry" aria-label="Telemetry">${ICO.error}</button>
        <button type="button" class="nav-pill" data-page="lab" title="Lab" aria-label="Lab">${ICO.lab}</button>
      </nav>
    </div>
  `;

  // Core instances (Base-8 octave defaults: snapRadius=3/64 (3/8 R), growthPerTick=7)
  let maxCapacity = 524_288;
  let portLayout: PortLayout = 'circle';
  let board = new BitBoardEngine(256, 256, 8, 8);
  let net = new WaveSoANetwork({
    maxNodes: maxCapacity,
    portLayout,
    portCount: 16,
    snapRadius: DEFAULT_SNAP_RADIUS,
    activeBudget: 6000,
    growthPerTick: 7,
    seed: 2026,
  });
  let spider = new OrgonSpiderAgent(net, 8192);
  let spiderEnabled = false;
  let lastSpiderTel: SpiderTelemetry = spider.getTelemetry();
  const renderer = new WaveHybridRenderer(256, 256);
  const audio = new Layer0AudioSynth();
  const pipeline = new SoundToWordPipeline();
  const rosetta = new RosettaStoneDecoder();
  const pwa = new LocalPWAController();

  // Route live incoming audio (Mic or Audio File) straight into ORGON's 8-Motor Parallel Resonance Burst Bank!
  pipeline.onLiveSourceChange = (src, ctx) => {
    audio.connectLiveInput(src, ctx);
    pipeline.setFileDirectMonitor(!audio.enabled);
  };

  // State
  let activePage: PageId = 'world';
  let running = true;
  let autoSong = false;
  let tickHz = 10;
  audio.tickHz = tickHz;
  let worldString = 'ABC CBA A.3';
  let geomMode: GeomMode = 'radial';
  let aluOp: AluOp = 'XOR';
  let phaseDrift = 0;

  // Internal World Viewer State
  let internalFusionMode: InternalFusionMode = 'weighted_maj';
  let internalViewMode: InternalViewMode = 'hybrid';
  let galleryBarcodeStyle: BarcodeStyle = 'lines';
  let selectedGalleryTermId: number | null = null;
  let galleryHits: GalleryCellHit[] = [];

  const renderOpts: RenderOptions = {
    boardMode: 'rgb3',
    boardOpacity: 0.48,
    showBackground: true,
    maxDepthFilter: 64,
    showVectorGraph: true,
    showGlyphs: true,
    activeOnly: false,
    selectedTerminalId: null,
    selectedBranchId: null,
    barcodeStyle: 'blocks',
    inputLevel: 0,
    zoom: 1.0,
    panX: 0,
    panY: 0,
  };

  let lastStats: NetworkStats = net.getStats();
  let lastMetrics: ErrorMetrics = board.computeError();
  let internalSnap: InternalWorldSnapshot = net.getInternalWorldSnapshot();
  let internalMetrics: InternalWorldMetrics = { activeLayers: 0, density: 0, coherence: 0 };

  // DOM refs
  const baseCanvas = root.querySelector('#baseCanvas') as HTMLCanvasElement;
  const glCanvas = root.querySelector('#glCanvas') as HTMLCanvasElement;
  const overlayCanvas = root.querySelector('#overlayCanvas') as HTMLCanvasElement;
  const canvasStage = root.querySelector('#canvasStage') as HTMLElement;
  const internalWorldCanvas = root.querySelector('#internalWorldCanvas') as HTMLCanvasElement;
  const moireGalleryCanvas = root.querySelector('#moireGalleryCanvas') as HTMLCanvasElement;
  const spiderCanvas = root.querySelector('#spiderCanvas') as HTMLCanvasElement;
  const spiderCurveCanvas = root.querySelector('#spiderCurveCanvas') as HTMLCanvasElement;
  const miniWorld = root.querySelector('#miniWorld') as HTMLCanvasElement;
  const miniMotor = root.querySelector('#miniMotor') as HTMLCanvasElement;
  const miniInhibit = root.querySelector('#miniInhibit') as HTMLCanvasElement;
  const worldStringInput = root.querySelector('#worldStringInput') as HTMLInputElement;
  const quickMicBtn = root.querySelector('#quickMicBtn') as HTMLButtonElement;
  const worldInputTag = root.querySelector('#worldInputTag') as HTMLElement;
  const worldMeterFill = root.querySelector('#worldMeterFill') as HTMLElement;
  const worldInputWord = root.querySelector('#worldInputWord') as HTMLElement;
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
    const prevMode = spider.mode;
    spider = new OrgonSpiderAgent(net, Math.floor(Math.random() * 999_999));
    spider.setMode(prevMode);
    lastSpiderTel = spider.getTelemetry();
    rosetta.reset();
    renderOpts.selectedBranchId = null;
    renderOpts.selectedTerminalId = null;
    stepSimulation(false);
  }

  function stepSimulation(triggerAudio = true): void {
    // 0. Drive input from either the live Foveal Web Spider, live Sound Pipeline, or Manual/Auto waveform
    if (activePage === 'spider' && spiderEnabled) {
      phaseDrift = (phaseDrift + 2) & 255;
      lastSpiderTel = spider.step(board.chunkError);
      worldString = lastSpiderTel.foveaWord;
      worldStringInput.value = worldString;
      renderOpts.inputLevel = 0;
      board.synthesizePlane(board.world, worldString, geomMode, aluOp, phaseDrift);
      lastStats = net.getStats();
      internalSnap = net.getInternalWorldSnapshot();
      board.synthesizePlane(board.motor, lastStats.motorWord, geomMode, aluOp, phaseDrift);
      lastMetrics = board.computeError();
      rosetta.record(worldString, lastStats.motorWord, net.getWinningMotorBranch());
      if (triggerAudio && audio.enabled && lastStats.motorFiredMask !== 0) {
        const scanline =
          audio.mode === 'pdm'
            ? board.extractScanlinePDM(board.motor, board.height >> 1)
            : undefined;
        audio.triggerMotorBursts(internalSnap.motorProfiles, lastStats.chron, scanline, false);
      }
      drawActivePage();
      updateUI();
      return;
    }

    if (pipeline.mode !== 'manual') {
      const sampled = pipeline.sample(performance.now() / 1000);
      if (sampled) {
        worldString = sampled.wordString;
        worldStringInput.value = worldString;
      }
      renderOpts.inputLevel = pipeline.lastRms;
    } else {
      renderOpts.inputLevel = 0;
      if (autoSong && net.tick > 0 && net.tick % 24 === 0) {
        const idx = Math.floor(net.tick / 24) % AUTO_SONG_CYCLE.length;
        worldString = AUTO_SONG_CYCLE[idx];
        worldStringInput.value = worldString;
      }
    }

    phaseDrift = (phaseDrift + 2) & 255;

    // 1. Synthesize Ground-Truth World Bit-Board
    board.synthesizePlane(board.world, worldString, geomMode, aluOp, phaseDrift);

    // 2. Step 500k-1M SoA Outward-Branching INHIBIT Network (Axiom 7 Fire/Content + Axiom 9 Spatial Plasticity)
    lastStats = net.step(worldString, board.chunkError);
    internalSnap = net.getInternalWorldSnapshot();

    // 3. Synthesize Layer-0 Motor Bit-Board & Compute Error + Pure INHIBIT Surprise
    board.synthesizePlane(board.motor, lastStats.motorWord, geomMode, aluOp, phaseDrift);
    lastMetrics = board.computeError();

    // 4. Fuse ALL active layer predictions (z = -64..+64) into ONE unified Internal World 1-bit Resonance Profile!
    if (activePage === 'mind' || renderOpts.boardMode === 'internal') {
      internalMetrics = board.synthesizeInternalWorld(
        internalSnap.layers,
        internalFusionMode,
        phaseDrift,
      );
    }

    // 5. Record in Rosetta Stone
    rosetta.record(worldString, lastStats.motorWord, net.getWinningMotorBranch());

    // 6. Discrete Per-Motor Resonance Bursts (sculpting live incoming audio or 440Hz polyphonic motor bursts!)
    if (triggerAudio && audio.enabled && lastStats.motorFiredMask !== 0) {
      const scanline =
        audio.mode === 'pdm'
          ? board.extractScanlinePDM(board.motor, board.height >> 1)
          : undefined;
      audio.triggerMotorBursts(internalSnap.motorProfiles, lastStats.chron, scanline, false);
    }

    drawActivePage();
    updateUI();
  }

  function drawSpiderLearningCurve(): void {
    const ctx = spiderCurveCanvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(220, spiderCurveCanvas.clientWidth || 360);
    const h = 92;
    if (spiderCurveCanvas.width !== Math.round(w * dpr) || spiderCurveCanvas.height !== Math.round(h * dpr)) {
      spiderCurveCanvas.width = Math.round(w * dpr);
      spiderCurveCanvas.height = Math.round(h * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    const padL = 28;
    const padR = 8;
    const padT = 10;
    const padB = 16;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    // 50% stateless reflex ceiling line (dashed red)
    const y50 = padT + ph * 0.5;
    ctx.strokeStyle = 'rgba(255,0,0,0.45)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, y50);
    ctx.lineTo(w - padR, y50);
    ctx.stroke();
    ctx.setLineDash([]);

    // Axes labels
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
    ctx.fillText('100%', 2, padT + 4);
    ctx.fillStyle = '#FF0000';
    ctx.fillText('50%', 5, y50 + 3);
    ctx.fillStyle = '#000000';
    ctx.fillText('0%', 10, padT + ph + 3);

    const pts = lastSpiderTel.learningCurve;
    if (pts.length >= 2) {
      ctx.strokeStyle = '#00B800';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const x = padL + (i / (pts.length - 1)) * pw;
        const y = padT + (1 - pts[i]) * ph;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      const lastVal = pts[pts.length - 1];
      ctx.fillStyle = lastVal >= 0.8 ? '#00B800' : '#0000FF';
      ctx.beginPath();
      ctx.arc(padL + pw, padT + (1 - lastVal) * ph, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.font = '9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('Tap +100 EP or watch live zero-weight curve...', padL + 8, y50 - 6);
    }

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
    ctx.fillText(`ZERO-WEIGHT LEARNING CURVE (EP ${lastSpiderTel.episodeCount})`, padL, h - 4);
    ctx.restore();
  }

  function drawMindPage(nowSec = performance.now() / 1000): void {
    renderer.renderInternalWorldCanvas(
      internalWorldCanvas,
      board,
      internalSnap,
      internalViewMode,
      renderOpts.barcodeStyle ?? 'blocks',
      nowSec,
    );
    galleryHits = renderer.renderMoireBarcodeGallery(
      moireGalleryCanvas,
      internalSnap,
      galleryBarcodeStyle,
      nowSec,
      selectedGalleryTermId,
    );
  }

  function drawActivePage(): void {
    if (activePage === 'world') {
      if (renderOpts.boardMode === 'internal' && internalMetrics.activeLayers === 0) {
        internalMetrics = board.synthesizeInternalWorld(
          internalSnap.layers,
          internalFusionMode,
          phaseDrift,
        );
      }
      const { drawnBranches } = renderer.renderViewport(
        baseCanvas,
        glCanvas,
        overlayCanvas,
        board,
        net,
        renderOpts,
      );
      (root.querySelector('#glModeBadge') as HTMLElement).textContent = renderer.usingWebGL2
        ? `GL2 · ${fmtNum(drawnBranches)}`
        : `2D · ${fmtNum(drawnBranches)}`;
    } else if (activePage === 'mind') {
      if (internalMetrics.activeLayers === 0) {
        internalMetrics = board.synthesizeInternalWorld(
          internalSnap.layers,
          internalFusionMode,
          phaseDrift,
        );
      }
      drawMindPage();
    } else if (activePage === 'spider') {
      renderSpiderViewport(spiderCanvas, spider);
      drawSpiderLearningCurve();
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

  function updateWorldAudioHud(): void {
    const pct = Math.max(0, Math.min(100, Math.round(pipeline.lastRms * 100)));
    worldMeterFill.style.width = `${pipeline.mode === 'manual' ? 0 : Math.max(4, pct)}%`;

    if (pipeline.mode === 'mic') {
      if (pipeline.micSignalDetected) {
        worldInputTag.textContent = '● MIC';
        worldInputTag.style.color = '#00B800';
        worldMeterFill.style.background = '#00B800';
        quickMicBtn.className = 'retro-btn icon-only is-green';
      } else {
        worldInputTag.textContent = '● MIC';
        worldInputTag.style.color = '#FF0000';
        worldMeterFill.style.background = '#FF0000';
        quickMicBtn.className = 'retro-btn icon-only is-red';
      }
      worldInputWord.textContent = worldString;
    } else if (pipeline.micError) {
      worldInputTag.textContent = '● MIC ERR';
      worldInputTag.style.color = '#FF0000';
      worldMeterFill.style.width = '0%';
      worldInputWord.textContent = pipeline.micError.slice(0, 26);
      quickMicBtn.className = 'retro-btn icon-only is-red';
    } else if (pipeline.mode === 'file') {
      worldInputTag.textContent = '● AUDIO';
      worldInputTag.style.color = '#00B800';
      worldMeterFill.style.background = '#00B800';
      worldInputWord.textContent = worldString;
      quickMicBtn.className = 'retro-btn icon-only';
    } else if (pipeline.mode === 'probe') {
      worldInputTag.textContent = '● WAVE';
      worldInputTag.style.color = '#0000FF';
      worldMeterFill.style.background = '#0000FF';
      worldInputWord.textContent = worldString;
      quickMicBtn.className = 'retro-btn icon-only';
    } else {
      worldInputTag.textContent = 'IN';
      worldInputTag.style.color = '#000000';
      worldInputWord.textContent = worldString;
      quickMicBtn.className = 'retro-btn icon-only';
    }
  }

  function updateUI(): void {
    (root.querySelector('#tickBadge') as HTMLElement).textContent = `T ${String(lastStats.tick).padStart(4, '0')}`;
    (root.querySelector('#hudTopLeft') as HTMLElement).textContent =
      `${fmtNum(lastStats.terminalCount)} · ${fmtNum(lastStats.aliveBranches)} br${lastStats.structuralPrunedCount > 0 ? ` · -${fmtNum(lastStats.structuralPrunedCount)}` : ''} / ${fmtNum(lastStats.maxCapacity)}`;
    (root.querySelector('#hudBottomRight') as HTMLElement).textContent =
      `${renderOpts.zoom.toFixed(1)}x · INH ${(lastStats.avgSurprise * 100).toFixed(0)}%`;
    updateWorldAudioHud();

    if (activePage === 'mind') {
      const cohBadge = root.querySelector('#internalCohBadge') as HTMLElement | null;
      if (cohBadge) {
        cohBadge.textContent = `${internalMetrics.activeLayers}L · ${Math.round(internalSnap.coherence * 100)}%`;
      }
      const fireBadge = root.querySelector('#motorFireBadge') as HTMLElement | null;
      if (fireBadge) {
        fireBadge.textContent = `FIRE ${internalSnap.totalMotorFires}`;
      }
      const layerTag = root.querySelector('#galleryLayerTag') as HTMLElement | null;
      const wordVal = root.querySelector('#galleryWordVal') as HTMLElement | null;
      if (layerTag && wordVal) {
        if (selectedGalleryTermId !== null) {
          const term = internalSnap.terminals.find((x) => x.id === selectedGalleryTermId);
          if (term) {
            layerTag.textContent = `T#${term.id} · z${term.z}`;
            wordVal.textContent = term.word || 'A';
          } else {
            selectedGalleryTermId = null;
          }
        }
        if (selectedGalleryTermId === null) {
          layerTag.textContent = `${internalSnap.terminals.length} / ${fmtNum(internalSnap.totalTerminals)} T`;
          wordVal.textContent = internalSnap.masterWordGroup;
        }
      }

      const fireStrip = root.querySelector('#motorFireStrip') as HTMLElement | null;
      if (fireStrip) {
        fireStrip.innerHTML = internalSnap.motorPorts
          .map(
            (mp) => `
            <div class="motor-cell ${mp.firedThisTick ? 'is-fired' : ''}" title="Motor M${mp.index} · Fire Charge ${mp.charge}% · Content: ${mp.word}">
              <div class="motor-cell-head">
                <span>M${mp.index}</span>
                <span style="color:${mp.firedThisTick ? '#00B800' : '#000'}">${mp.firedThisTick ? '● FIRE' : `${mp.charge}%`}</span>
              </div>
              <div class="motor-charge-track">
                <div class="motor-charge-fill" style="width:${mp.firedThisTick ? 100 : mp.charge}%;"></div>
              </div>
              <div class="motor-cell-word">${mp.word || 'A'}</div>
            </div>
          `,
          )
          .join('');
      }
    }

    if (activePage === 'spider') {
      const chem = lastStats.chemicals;
      const dopaPct = Math.round(chem.dopamine * 100);
      const adrenPct = Math.round(chem.adrenaline * 100);
      const cortPct = Math.round(chem.cortisol * 100);
      const calmPct = Math.round(chem.calm * 100);

      (root.querySelector('#chemDopaVal') as HTMLElement).textContent = `${dopaPct}%`;
      (root.querySelector('#chemDopaFill') as HTMLElement).style.width = `${Math.max(2, dopaPct)}%`;
      (root.querySelector('#chemAdrenVal') as HTMLElement).textContent = `${adrenPct}%`;
      (root.querySelector('#chemAdrenFill') as HTMLElement).style.width = `${Math.max(2, adrenPct)}%`;
      (root.querySelector('#chemCortVal') as HTMLElement).textContent = `${cortPct}%`;
      (root.querySelector('#chemCortFill') as HTMLElement).style.width = `${Math.max(2, cortPct)}%`;
      (root.querySelector('#chemCalmVal') as HTMLElement).textContent = `${calmPct}%`;
      (root.querySelector('#chemCalmFill') as HTMLElement).style.width = `${Math.max(2, calmPct)}%`;

      const accPct = Math.round(lastSpiderTel.rollingAccuracy * 100);
      const accBadge = root.querySelector('#spiderAccBadge') as HTMLElement;
      accBadge.textContent = `ACC ${accPct}%`;
      accBadge.className = accPct >= 80 ? 'badge-tag badge-g' : accPct >= 55 ? 'badge-tag badge-b' : 'badge-tag badge-r';

      (root.querySelector('#spiderCueBadge') as HTMLElement).textContent = spiderEnabled
        ? lastSpiderTel.activeCueLabel
        : 'OFF';
      (root.querySelector('#spiderEpStat') as HTMLElement).textContent =
        `${lastSpiderTel.episodeCount} / ${lastSpiderTel.goalsSolved}`;
      (root.querySelector('#spiderEngramStat') as HTMLElement).textContent =
        `${lastStats.memory.engramCount} (${lastStats.memory.vetoEngrams})`;
      (root.querySelector('#spiderPagesStat') as HTMLElement).textContent =
        `${lastSpiderTel.pagesDiscovered}/${lastSpiderTel.totalPages} · ${lastSpiderTel.trapsAvoided}`;
      const l0Pct = Math.round(lastStats.layer0Surprise * 100);
      const netPct = Math.round(lastStats.cascadeSurprise * 100);
      (root.querySelector('#spiderCascadeStat') as HTMLElement).textContent =
        `${l0Pct}% → ${netPct}%`;
      (root.querySelector('#spiderFoveaWord') as HTMLElement).textContent =
        `${lastSpiderTel.pageSlug} · ${lastSpiderTel.foveaWord}`;
      (root.querySelector('#spiderTypedLog') as HTMLElement).textContent =
        lastSpiderTel.typedLog.length > 0 ? lastSpiderTel.typedLog[0] : 'Listening...';
    }

    if (activePage === 'speak') {
      renderLiveOscilloscope(performance.now() / 1000);
      updateSpectrumChart();
      (root.querySelector('#speakWorldWord') as HTMLElement).textContent = worldString;
      (root.querySelector('#speakMotorWord') as HTMLElement).textContent = lastStats.motorWord;
      const deepZ = lastStats.deepestZ;
      (root.querySelector('#speakDeepBadge') as HTMLElement).textContent =
        `z${deepZ > 0 ? `+${deepZ}` : deepZ}`;
      (root.querySelector('#speakDeepWord') as HTMLElement).textContent = lastStats.deepestWord;

      const ch = lastStats.chron;
      const chronBadge = root.querySelector('#speakChronBadge') as HTMLElement | null;
      const chronDetail = root.querySelector('#speakChronDetail') as HTMLElement | null;
      if (chronBadge && chronDetail) {
        chronBadge.textContent = ch.regime;
        chronBadge.className =
          ch.regime === 'OPPONENT_BEAT'
            ? 'badge-tag badge-r'
            : ch.regime === 'FAINT_OVERLAP'
              ? 'badge-tag badge-g'
              : ch.regime === 'CONTRAST'
                ? 'badge-tag badge-b'
                : 'badge-tag badge-k';
        const polSign = ch.polarity >= 0 ? '+' : '';
        chronDetail.textContent = `LOCK ${Math.round(ch.lockRatio * 100)}% · BEAT ${Math.round(ch.beatRate * 100)}% · POL ${polSign}${Math.round(ch.polarity * 100)}%`;
      }

      const resStrip = root.querySelector('#motorResStrip') as HTMLElement | null;
      if (resStrip) {
        resStrip.innerHTML = internalSnap.motorProfiles
          .map((mp) => {
            const rp = computeMotorResonatorParams(mp, audio.carrierHz);
            const pct = Math.min(100, Math.round(mp.charge * 100));
            return `
            <div class="motor-cell ${mp.fired ? 'is-fired' : ''}" title="M${mp.index} Resonance: ${Math.round(rp.freqHz)} Hz · Q=${rp.q.toFixed(1)} · Word: ${mp.word}">
              <div class="motor-cell-head">
                <span>M${mp.index}</span>
                <span style="color:${mp.fired ? '#00B800' : '#000'}">${Math.round(rp.freqHz)}Hz</span>
              </div>
              <div class="motor-charge-track">
                <div class="motor-charge-fill" style="width:${mp.fired ? 100 : pct}%;"></div>
              </div>
              <div class="motor-cell-word">Q${rp.q.toFixed(1)} · ${mp.word || 'A'}</div>
            </div>
          `;
          })
          .join('');
      }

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
        badge.textContent = `COH ${Math.round(lastMetrics.coherence * 100)}%`;
        badge.className = 'badge-tag badge-b';
      }

      (root.querySelector('#statRam') as HTMLElement).textContent =
        `${fmtBytes(lastStats.brainBytesUsed)} / ${fmtBytes(lastStats.brainBytesAllocated)}`;
      (root.querySelector('#statCounts') as HTMLElement).textContent =
        `${fmtNum(lastStats.terminalCount)} / ${fmtNum(lastStats.aliveBranches)} live`;
      (root.querySelector('#statHubs') as HTMLElement).textContent =
        `${fmtNum(lastStats.convergentHubs)} (${fmtNum(lastStats.snappedCount)})`;
      (root.querySelector('#statFrozen') as HTMLElement).textContent =
        `${fmtNum(lastStats.permanentBranches)} perm · -${fmtNum(lastStats.structuralPrunedCount)} prn (${fmtNum(lastStats.recycledSlots)} rec)`;

      const errCascadeEl = root.querySelector('#errCascadeVal') as HTMLElement | null;
      if (errCascadeEl) {
        errCascadeEl.textContent = `L0 ${Math.round(lastStats.layer0Surprise * 100)}% → ±64 ${Math.round(lastStats.cascadeSurprise * 100)}%`;
        const errChronEl = root.querySelector('#errChronVal') as HTMLElement | null;
        if (errChronEl) {
          errChronEl.textContent = `${lastStats.chron.regime} (L${Math.round(lastStats.chron.lockRatio * 100)}% B${Math.round(lastStats.chron.beatRate * 100)}%)`;
        }
        (root.querySelector('#errDopa') as HTMLElement).textContent = `${Math.round(lastStats.chemicals.dopamine * 100)}%`;
        (root.querySelector('#errAdren') as HTMLElement).textContent = `${Math.round(lastStats.chemicals.adrenaline * 100)}%`;
        (root.querySelector('#errCort') as HTMLElement).textContent = `${Math.round(lastStats.chemicals.cortisol * 100)}%`;
        const errLockEl = root.querySelector('#errLockMat') as HTMLElement | null;
        if (errLockEl) {
          errLockEl.textContent = `${fmtNum(lastStats.lockedLines)} br · ${lastStats.lockedChunks}/64c`;
        }
        const errRingsEl = root.querySelector('#errRings') as HTMLElement | null;
        if (errRingsEl) {
          errRingsEl.textContent = `${lastStats.clauseRingSpan}/16 · ${fmtNum(lastStats.crossRingBridges)} brg`;
        }
        (root.querySelector('#errEngrams') as HTMLElement).textContent = `${lastStats.memory.engramCount}`;
      }

      // Render continuous signed depth gradient chart (-64..0..+64) grouped into 17 Base-8 octave bins
      const chart = root.querySelector('#depthChart') as HTMLElement;
      const octaveBins: Array<{
        label: string;
        rangeLabel: string;
        centerZ: number;
        count: number;
        surpSum: number;
        surpN: number;
        speed: number;
        maxLen: number;
      }> = [];
      for (let b = -8; b <= 8; b++) {
        const zLo = b === 0 ? 0 : b < 0 ? b * 8 : (b - 1) * 8 + 1;
        const zHi = b === 0 ? 0 : b < 0 ? (b + 1) * 8 - 1 : b * 8;
        const centerZ = b * 8;
        octaveBins.push({
          label: b === 0 ? '0' : b % 2 === 0 ? `${centerZ > 0 ? '+' : ''}${centerZ}` : '',
          rangeLabel: b === 0 ? 'z=0' : `z=${zLo}..${zHi}`,
          centerZ,
          count: 0,
          surpSum: 0,
          surpN: 0,
          speed: speedStrideForDepth(centerZ),
          maxLen: maxLenForDepth(centerZ),
        });
      }
      for (const d of lastStats.depthProfile) {
        const idx = d.z === 0 ? 8 : d.z < 0 ? 8 - Math.ceil(Math.abs(d.z) / 8) : 8 + Math.ceil(d.z / 8);
        const bin = octaveBins[Math.max(0, Math.min(16, idx))];
        bin.count += d.terminalCount;
        if (d.avgSurprise > 0) {
          bin.surpSum += d.avgSurprise;
          bin.surpN++;
        }
      }
      const maxT = Math.max(1, ...octaveBins.map((b) => b.count));
      chart.innerHTML = octaveBins
        .map((b) => {
          const pct = b.count > 0 ? Math.max(6, Math.round((b.count / maxT) * 100)) : 2;
          const avgSurp = b.surpN > 0 ? b.surpSum / b.surpN : 0;
          const col =
            b.centerZ === 0
              ? '#00B800'
              : avgSurp > 0.25
                ? '#FF0000'
                : b.centerZ < 0
                  ? '#000000'
                  : '#0000FF';
          return `
            <div class="depth-col" title="${b.rangeLabel}: ${b.count} terminals · speed 1/${b.speed} · maxLen ${b.maxLen}">
              <div class="depth-bar" style="height:${pct}%;background:${col};"></div>
              <div class="depth-lbl">${b.label}</div>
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
      const localOct = localOctaveForDepth(b.z);
      const consolPct = Math.min(100, Math.round((b.consolidation / Math.max(1, localOct)) * 100));

      if (togglePermBtn) {
        togglePermBtn.disabled = false;
        togglePermBtn.innerHTML = isPerm ? `${ICO.unlock} UNLOCK` : `${ICO.lock} LOCK`;
        togglePermBtn.className = isPerm ? 'retro-btn is-black' : 'retro-btn';
      }

      // Draw crisp interactive vertical vector-line glyph SVG (all up to 16 closely packed operators!)
      const cx = 75;
      const topY = 18;
      const termY = 192;
      const shownOps = ops.slice(0, 16);
      const availH = termY - 18 - topY;
      const stepY = shownOps.length > 0 ? Math.min(10.5, availH / shownOps.length) : 10.5;

      let inner = `
        <text x="${cx}" y="13" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="#000">SEED A (${shownOps.length} OPS)</text>
        <line x1="${cx}" y1="${topY}" x2="${cx}" y2="${termY - 11}" stroke="${isPerm ? '#00B800' : '#000'}" stroke-width="${isPerm ? '2.8' : '2'}" />
      `;

      shownOps.forEach((op, idx) => {
        const y = topY + 6 + idx * stepY;
        const drawSide = (side: -1 | 1) => {
          if (op.op === OP_APP) {
            return `<circle cx="${cx + side * 8.5}" cy="${y}" r="2.2" fill="#000" />`;
          }
          if (op.op === OP_DUP) {
            const px = cx + side * 8.5;
            return `<line x1="${cx}" y1="${y}" x2="${px}" y2="${y}" stroke="#000" stroke-width="1.4" />
                    <line x1="${px}" y1="${y - 3.4}" x2="${px}" y2="${y + 3.4}" stroke="#000" stroke-width="1.6" />`;
          }
          if (op.op === OP_NEW) {
            return `<line x1="${cx}" y1="${y}" x2="${cx + side * 8.5}" y2="${y}" stroke="#000" stroke-width="1.6" />`;
          }
          return `<circle cx="${cx + side * 8.5}" cy="${y}" r="2.4" fill="#fff" stroke="#000" stroke-width="1.4" />`;
        };

        let g = '';
        if (op.dir === DIR_L || op.dir === DIR_B) g += drawSide(-1);
        if (op.dir === DIR_R || op.dir === DIR_B) g += drawSide(1);
        inner += `
          <g class="micro-op" data-idx="${idx}" style="cursor:${isPerm ? 'not-allowed' : 'pointer'};">
            <rect x="${cx - 28}" y="${y - 4.5}" width="56" height="9" fill="transparent" />
            ${g}
            <text x="${cx + 22}" y="${y + 3}" font-size="8" font-family="monospace" font-weight="800" fill="${isPerm ? '#00B800' : '#0000FF'}">${OP_NAMES[op.op]}</text>
          </g>
        `;
      });

      const dirSym = dst ? (dst.dir > 0 ? '↑' : dst.dir < 0 ? '↓' : '●') : '●';
      const ringCol = isPerm || b.flags & FLAG_WINNER || b.flags & FLAG_FROZEN ? '#00B800' : '#0000FF';
      inner += `
        <circle cx="${cx + 2}" cy="${termY + 2}" r="10" fill="#000" />
        <circle cx="${cx}" cy="${termY}" r="10" fill="#fff" stroke="${ringCol}" stroke-width="2.2" />
        <text x="${cx}" y="${termY + 3.5}" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="${ringCol}">${dirSym}</text>
        <text x="${cx}" y="${termY + 21}" text-anchor="middle" font-size="9.5" font-family="monospace" font-weight="800" fill="#000">${isPerm ? 'PERMANENT' : 'INHIBIT'} · z=${b.z}</text>
      `;
      svg.innerHTML = inner;

      svg.querySelectorAll('.micro-op').forEach((el) => {
        el.addEventListener('click', () => {
          if (isPerm) return;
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
          ? '<span class="badge-tag badge-g">FROZEN</span>'
          : b.flags & FLAG_WINNER
            ? '<span class="badge-tag badge-g">WINNER</span>'
            : '<span class="badge-tag badge-b">ACTIVE</span>';

      const rhoPct = Math.round(b.surpriseRatio * 100);
      readout.innerHTML = `
        <div class="trace-row"><strong>BR #${b.id} (z=${b.z})</strong>${status}</div>
        <div class="trace-row"><span>HEX (${b.genomeLen} ops · ${b.genomeLen * 4}b)</span><strong>${hex}</strong></div>
        <div class="trace-row"><span>WORD</span><strong>${b.outWord}</strong></div>
        <div class="trace-row"><span>PRED</span><strong>${dst?.presetPredWord ?? 'A'}</strong></div>
        <div class="trace-row"><span>INH &rho;<sub>s</sub></span><strong style="color:${b.surpriseBits === 0 ? '#00B800' : '#FF0000'}">${rhoPct}% (${b.surpriseBits}b)</strong></div>
        <div class="trace-row"><span>TRUST / ELIG</span><strong>T${b.trust}/${TRUST_MAX} · E${b.eligibility}/${OCTAVE}</strong></div>
        <div class="trace-row">
          <span>LOCK (1 OCT)</span>
          <strong>${isPerm ? '100% LOCKED' : `${consolPct}% (${b.consolidation}/${localOct})`}</strong>
        </div>
        <div class="consol-track"><div class="consol-fill" style="width:${isPerm ? 100 : consolPct}%;background:${isPerm ? '#000000' : '#00B800'};"></div></div>
        <div style="margin-top:6px;padding-top:6px;border-top:1.5px dashed #000;max-height:142px;overflow-y:auto;">
          ${trace
            .slice(0, 16)
            .map((st, idx) => `<div class="trace-row"><span>${idx + 1}. ${OP_NAMES[st.op.op]}(${DIR_NAMES[st.op.dir]})</span><strong>${st.result}</strong></div>`)
            .join('')}
        </div>
      `;
      return;
    }

    if (renderOpts.selectedTerminalId !== null) {
      if (togglePermBtn) {
        togglePermBtn.disabled = true;
        togglePermBtn.innerHTML = `${ICO.lock} --`;
        togglePermBtn.className = 'retro-btn';
      }
      const t = net.inspectTerminal(renderOpts.selectedTerminalId);
      if (!t) return;
      const roleName =
        t.role === ROLE_INPUT_PORT ? 'IN' : t.role === ROLE_MOTOR_PORT ? 'M0' : 'HUB';
      const dirLabel = t.dir > 0 ? '↑ z+1' : t.dir < 0 ? '↓ z-1' : 'PORT';
      const firePct = Math.min(100, Math.round((t.fireCharge / MOTOR_FIRE_THRESHOLD) * 100));

      svg.innerHTML = `
        <circle cx="77" cy="112" r="36" fill="#000" />
        <circle cx="75" cy="110" r="36" fill="#fff" stroke="${t.role === ROLE_INPUT_PORT ? '#FF0000' : t.role === ROLE_MOTOR_PORT ? '#00B800' : '#0000FF'}" stroke-width="3" />
        <text x="75" y="106" text-anchor="middle" font-size="13" font-family="monospace" font-weight="800" fill="#000">INHIBIT</text>
        <text x="75" y="124" text-anchor="middle" font-size="11" font-family="monospace" font-weight="800" fill="#0000FF">${dirLabel}</text>
        <text x="75" y="170" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="#000">z=${t.z} · 1/${speedStrideForDepth(t.z)}x</text>
        <text x="75" y="186" text-anchor="middle" font-size="10" font-family="monospace" font-weight="800" fill="#000">FAN-IN: ${t.fanIn}</text>
      `;

      readout.innerHTML = `
        <div class="trace-row"><strong>T#${t.id}</strong><span class="badge-tag badge-k">${roleName}</span></div>
        <div class="trace-row"><span>z / LEN</span><strong>z=${t.z} (${maxLenForDepth(t.z)})</strong></div>
        <div class="trace-row"><span>PRED</span><strong>${t.presetPredWord}</strong></div>
        <div class="trace-row"><span>CONTENT</span><strong>${t.arrivingWord}</strong></div>
        <div class="trace-row"><span>FIRE CHARGE</span><strong>${firePct}% (${t.fireCharge}/${MOTOR_FIRE_THRESHOLD} · T${t.lastFireTick})</strong></div>
        <div class="trace-row"><span>INH</span><strong style="color:${t.surpriseBits === 0 ? '#00B800' : '#FF0000'}">${t.surpriseWord} (${t.surpriseBits}b)</strong></div>
      `;
    }
  }

  // --- Navigation Events (Desktop Top Bar + Mobile Thumb Dock) ---
  root.querySelectorAll('.nav-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchPage(btn.getAttribute('data-page') as PageId);
    });
  });

  // --- Global Play/Pause & Sound (Icon-First) ---
  playPauseBtn.addEventListener('click', () => {
    running = !running;
    playPauseBtn.innerHTML = running ? ICO.pause : ICO.play;
    playPauseBtn.className = running ? 'retro-btn icon-only is-green' : 'retro-btn icon-only is-red';
  });

  soundToggleBtn.addEventListener('click', () => {
    const existingPipeCtx = pipeline.getAudioContext();
    if (existingPipeCtx) {
      audio.attachContext(existingPipeCtx);
    }
    audio.setEnabled(!audio.enabled);
    const sharedCtx = audio.getAudioContext();
    if (sharedCtx) {
      pipeline.attachAudioContext(sharedCtx);
      const liveSrc = pipeline.getLiveAudioSource();
      if (liveSrc) audio.connectLiveInput(liveSrc, sharedCtx);
    }
    pipeline.setFileDirectMonitor(!audio.enabled);
    soundToggleBtn.innerHTML = audio.enabled ? ICO.soundOn : ICO.soundOff;
    soundToggleBtn.className = audio.enabled ? 'retro-btn icon-only is-blue' : 'retro-btn icon-only';
    if (audio.enabled) {
      const scan =
        audio.mode === 'pdm'
          ? board.extractScanlinePDM(board.motor, board.height >> 1)
          : undefined;
      audio.triggerMotorBursts(internalSnap.motorProfiles, lastStats.chron, scan, true);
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
    toggleActiveOnlyBtn.classList.toggle('is-blue', renderOpts.activeOnly);
    drawActivePage();
  });

  const toggleGlyphsBtn = root.querySelector('#toggleGlyphsBtn') as HTMLButtonElement;
  toggleGlyphsBtn.addEventListener('click', () => {
    renderOpts.showGlyphs = !renderOpts.showGlyphs;
    toggleGlyphsBtn.classList.toggle('is-black', renderOpts.showGlyphs);
    drawActivePage();
  });

  const barcodeCycle: BarcodeStyle[] = ['blocks', 'lines', 'dots'];
  (root.querySelector('#cycleBarcodeStyleBtn') as HTMLButtonElement).addEventListener('click', () => {
    const idx = barcodeCycle.indexOf(renderOpts.barcodeStyle ?? 'blocks');
    renderOpts.barcodeStyle = barcodeCycle[(idx + 1) % barcodeCycle.length];
    drawActivePage();
  });

  // --- Page 2: MIND (Internal World Fusion, View Mode & Moiré Gallery Controls) ---
  root.querySelectorAll('.fusion-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.fusion-mode-btn').forEach((b) => b.classList.remove('is-black'));
      btn.classList.add('is-black');
      internalFusionMode = btn.getAttribute('data-fusion') as InternalFusionMode;
      internalMetrics = board.synthesizeInternalWorld(
        internalSnap.layers,
        internalFusionMode,
        phaseDrift,
      );
      drawMindPage();
      updateUI();
    });
  });

  root.querySelectorAll('.mind-view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.mind-view-btn').forEach((b) => b.classList.remove('is-blue'));
      btn.classList.add('is-blue');
      internalViewMode = btn.getAttribute('data-view') as InternalViewMode;
      drawMindPage();
    });
  });

  root.querySelectorAll('.gal-style-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.gal-style-btn').forEach((b) => b.classList.remove('is-black'));
      btn.classList.add('is-black');
      galleryBarcodeStyle = btn.getAttribute('data-style') as BarcodeStyle;
      drawMindPage();
    });
  });

  moireGalleryCanvas.addEventListener('click', (ev) => {
    const rect = moireGalleryCanvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * moireGalleryCanvas.width;
    const y = ((ev.clientY - rect.top) / rect.height) * moireGalleryCanvas.height;
    let bestTermId: number | null = null;
    let bestD = 9999;
    for (const c of galleryHits) {
      const d = Math.hypot(x - c.cx, y - c.cy);
      if (d <= c.r && d < bestD) {
        bestD = d;
        bestTermId = c.terminalId;
      }
    }
    selectedGalleryTermId = selectedGalleryTermId === bestTermId ? null : bestTermId;
    if (selectedGalleryTermId !== null) {
      renderOpts.selectedTerminalId = selectedGalleryTermId;
      renderOpts.selectedBranchId = null;
    }
    drawMindPage();
    updateUI();
  });

  // --- Page 3: SPIDER (Closed-Loop Web Crawler, Disabled by Default) ---
  const spiderEnableBtn = root.querySelector('#spiderEnableBtn') as HTMLButtonElement;
  const setSpiderEnabled = (enabled: boolean) => {
    spiderEnabled = enabled;
    spiderEnableBtn.textContent = enabled ? 'ON' : 'OFF';
    spiderEnableBtn.classList.toggle('is-green', enabled);
    spiderEnableBtn.setAttribute('aria-pressed', String(enabled));
  };
  setSpiderEnabled(false);

  spiderEnableBtn.addEventListener('click', () => {
    setSpiderEnabled(!spiderEnabled);
    drawActivePage();
    updateUI();
  });

  const setActiveSpiderModePill = (mode: SpiderMode) => {
    root.querySelectorAll('.spider-mode-btn').forEach((b) => {
      b.classList.toggle('is-black', b.getAttribute('data-mode') === mode);
    });
  };

  root.querySelectorAll('.spider-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = (btn.getAttribute('data-mode') ?? 'cue') as SpiderMode;
      spider.setMode(m);
      setActiveSpiderModePill(m);
      lastSpiderTel = spider.getTelemetry();
      drawActivePage();
      updateUI();
    });
  });

  (root.querySelector('#spiderTrainBtn') as HTMLButtonElement).addEventListener('click', () => {
    setSpiderEnabled(true);
    lastSpiderTel = spider.trainEpisodes(100);
    worldString = lastSpiderTel.foveaWord;
    worldStringInput.value = worldString;
    lastStats = net.getStats();
    internalSnap = net.getInternalWorldSnapshot();
    drawActivePage();
    updateUI();
  });

  (root.querySelector('#spiderResetBtn') as HTMLButtonElement).addEventListener('click', () => {
    spider.resetStats();
    lastSpiderTel = spider.getTelemetry();
    lastStats = net.getStats();
    drawActivePage();
    updateUI();
  });

  const spiderPromptInput = root.querySelector('#spiderPromptInput') as HTMLInputElement;
  const submitSpiderPrompt = () => {
    const val = spiderPromptInput.value.trim();
    if (!val) return;
    setSpiderEnabled(true);
    spider.setUserPrompt(val);
    setActiveSpiderModePill('prompt');
    // Run 6 immediate ticks so spider focuses & responds live to the prompt!
    for (let i = 0; i < 6; i++) {
      lastSpiderTel = spider.step(board.chunkError);
    }
    worldString = lastSpiderTel.foveaWord;
    worldStringInput.value = worldString;
    lastStats = net.getStats();
    drawActivePage();
    updateUI();
  };

  (root.querySelector('#spiderPromptSendBtn') as HTMLButtonElement).addEventListener('click', submitSpiderPrompt);
  spiderPromptInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      submitSpiderPrompt();
    }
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
    fsRunBtn.innerHTML = running ? ICO.pause : ICO.play;
    fsRunBtn.className = running ? 'retro-btn icon-only is-green' : 'retro-btn icon-only is-red';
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

  // Global top-bar one-tap Live Mic toggle (works directly from WORLD, MIND, or any tab!)
  quickMicBtn.addEventListener('click', async () => {
    if (pipeline.mode === 'mic') {
      pipeline.setManual();
      probeRow.style.display = 'none';
      setActivePipePill('manual');
      renderOpts.inputLevel = 0;
      drawActivePage();
      updateUI();
    } else {
      const existingCtx = audio.getAudioContext();
      if (existingCtx) pipeline.attachAudioContext(existingCtx);
      probeRow.style.display = 'none';
      setActivePipePill('mic');
      const { ok } = await pipeline.startMic();
      if (ok) {
        stepSimulation(false);
      } else {
        updateUI();
      }
    }
  });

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
        const existingCtx = audio.getAudioContext();
        if (existingCtx) pipeline.attachAudioContext(existingCtx);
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
    updateUI();
  });

  const wetMixSlider = root.querySelector('#wetMixSlider') as HTMLInputElement | null;
  if (wetMixSlider) {
    wetMixSlider.addEventListener('input', () => {
      const pct = parseInt(wetMixSlider.value, 10);
      audio.wetMix = pct / 100;
      (root.querySelector('#wetMixVal') as HTMLElement).textContent = `${pct}%`;
    });
  }

  audioFileInput.addEventListener('change', async () => {
    const file = audioFileInput.files?.[0];
    if (!file) return;
    const existingCtx = audio.getAudioContext();
    if (existingCtx) pipeline.attachAudioContext(existingCtx);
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
    autoSongBtn.className = autoSong ? 'retro-btn icon-only is-black' : 'retro-btn icon-only';
  });

  (root.querySelector('#hearMotorBtn') as HTMLButtonElement).addEventListener('click', () => {
    const scan =
      audio.mode === 'pdm' ? board.extractScanlinePDM(board.motor, board.height >> 1) : undefined;
    audio.triggerMotorBursts(internalSnap.motorProfiles, lastStats.chron, scan, true);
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
    audio.tickHz = tickHz;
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
      const sc = net.termFanIn[i] * 4 + Math.abs(net.termZ[i]);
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
    wakeLockBtn.innerHTML = ok ? `${ICO.sun} ON` : `${ICO.sun} WAKE`;
    wakeLockBtn.className = ok ? 'retro-btn is-green' : 'retro-btn';
  });

  const autoCatchBtn = root.querySelector('#autoCatchBtn') as HTMLButtonElement;
  autoCatchBtn.addEventListener('click', () => {
    pwa.autoCatchUp = !pwa.autoCatchUp;
    autoCatchBtn.innerHTML = pwa.autoCatchUp
      ? `${ICO.cycle} RESUME: ON`
      : `${ICO.cycle} RESUME: OFF`;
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
    internalSnap = net.getInternalWorldSnapshot();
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
    internalSnap = net.getInternalWorldSnapshot();
    (root.querySelector('#pwaResumeNote') as HTMLElement).textContent =
      `+${catchTicks}t (${res.elapsedMs.toFixed(0)} ms)`;
    drawActivePage();
    updateUI();
  };
  pwa.init();
  void pwa.loadMeta().then((meta) => {
    if (meta) {
      (root.querySelector('#pwaSnapNote') as HTMLElement).textContent =
        `T ${meta.tick} · ${fmtNum(meta.branchCount)} br (${fmtBytes(meta.byteLength)})`;
    }
  });

  // Initial warm-up ticks so Circle-Ring canopy & Internal World start alive
  for (let i = 0; i < 6; i++) {
    stepSimulation(false);
  }

  let lastStepAt = performance.now();
  function frame(now: number): void {
    if (running && now - lastStepAt >= 1000 / tickHz) {
      lastStepAt = now;
      stepSimulation(true);
    } else if (activePage === 'mind' && running) {
      drawMindPage(now / 1000);
    } else if (activePage === 'speak' && pipeline.mode !== 'manual') {
      renderLiveOscilloscope(now / 1000);
    } else if (activePage === 'world' && (pipeline.mode === 'mic' || pipeline.mode === 'file')) {
      pipeline.getTimeDomainWaveform();
      updateWorldAudioHud();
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
