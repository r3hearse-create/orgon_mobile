// Hybrid WebGL2 Batched Canopy Renderer + 1:1 Pixelated Bit-Board + Zoom-LOD Chiral Glyph Overlay
// Draws 100,000+ outward dendritic branches at 60 FPS on mobile/desktop with crisp Primary RGB + B&W ink.

import {
  DIR_B,
  DIR_L,
  DIR_R,
  OP_APP,
  OP_DUP,
  OP_NEW,
  OP_ROT,
  unpackGenome,
  wordGroupToOctalBarcode,
  type Operator,
} from './grammar.ts';
import type { BitBoardEngine, BoardViewMode } from './bitboard.ts';
import {
  FLAG_ALIVE,
  FLAG_BRIDGE,
  FLAG_FROZEN,
  FLAG_PERMANENT,
  FLAG_WINNER,
  MOTOR_FIRE_THRESHOLD,
  ROLE_INPUT_PORT,
  ROLE_MOTOR_PORT,
  type InternalWorldSnapshot,
  type WaveSoANetwork,
} from './network.ts';

export type BarcodeStyle = 'blocks' | 'lines' | 'dots';
export type InternalViewMode = 'hybrid' | 'board' | 'mandala';

export interface RadialBarcodeOptions {
  style?: BarcodeStyle;
  rotation?: number; // radians offset
  fillCenter?: boolean; // draw crisp white open interior circle
  halo?: boolean; // draw soft white circular backdrop behind floating barcode on busy canvas
  centerLabel?: string; // tiny label inside open center
  alpha?: number;
  inkColor?: string;
}

/**
 * Draw an authentic pure-black Circular Radial Barcode matching the radial stacked-bar / ray aesthetic.
 * - Words separated by spaces in `wordGroup` receive distinct blank angular gaps between bar clusters!
 * - Each base-8 octal digit (0..7) drives radial bar height (1..8 stacked segments) + bar weight parity.
 */
export function drawRadialBarcode(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  wordGroup: string,
  opts: RadialBarcodeOptions = {},
): void {
  const style: BarcodeStyle = opts.style ?? 'blocks';
  const rotation = opts.rotation ?? -Math.PI * 0.5;
  const ink = opts.inkColor ?? '#000000';
  const bc = wordGroupToOctalBarcode(wordGroup || 'A');
  const digits = bc.digits.length > 0 ? bc.digits : [0];
  const boundarySet = new Set(bc.wordBoundaries);
  const wordCount = Math.max(1, bc.wordBoundaries.length + 1);

  // Build radial slots: expand each octal digit into crisp barcode sub-bars (guard + value + bit-parity)
  // and insert clean EMPTY angular spaces between separate words!
  const targetMinBars = style === 'lines' ? 68 : 44;
  const subPerDigit = Math.max(1, Math.min(28, Math.ceil(targetMinBars / Math.max(1, digits.length))));
  const wordGapSlots = wordCount > 1 ? Math.max(2, Math.min(6, Math.round(subPerDigit * 0.85))) : 2;

  // Slot value: 0 = empty angular space (word separator), 1..8 = radial bar height level
  const slots: Array<{ level: number; weight: number }> = [];

  // Origin gap at 12 o'clock so single-word rings also show their start/end cleanly
  for (let g = 0; g < Math.max(1, wordGapSlots - 1); g++) {
    slots.push({ level: 0, weight: 0 });
  }

  for (let di = 0; di < digits.length; di++) {
    if (di > 0 && boundarySet.has(di)) {
      for (let g = 0; g < wordGapSlots; g++) {
        slots.push({ level: 0, weight: 0 });
      }
    }
    const d = digits[di] & 7; // 0..7
    const mainLevel = d + 1; // 1..8
    for (let s = 0; s < subPerDigit; s++) {
      const mod = s % 4;
      if (mod === 0) {
        const lv = Math.max(1, Math.min(8, d & 1 ? mainLevel : Math.ceil(mainLevel * 0.65)));
        slots.push({ level: lv, weight: d & 1 ? 0.72 : 0.48 });
      } else if (mod === 1) {
        slots.push({ level: mainLevel, weight: 0.86 });
      } else if (mod === 2) {
        const bitBoost = ((d >> 1) & 1) + ((d >> 2) & 1) * 2;
        const lv = Math.max(1, Math.min(8, Math.round((mainLevel + bitBoost + 1) * 0.58)));
        slots.push({ level: lv, weight: d & 4 ? 0.82 : 0.52 });
      } else {
        const wave = ((s >> 2) & 1) ? 0.82 : 0.52;
        const lv = Math.max(1, Math.min(8, Math.round(mainLevel * wave)));
        slots.push({ level: lv, weight: 0.48 });
      }
    }
  }

  const totalSlots = Math.max(1, slots.length);
  const stepAngle = (Math.PI * 2) / totalSlots;
  const spanR = Math.max(4, outerR - innerR);

  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

  // Optional clean white halo so floating canvas barcode stays crisp over colored dendrites
  if (opts.halo) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
  }

  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;

  if (style === 'blocks') {
    // Stacked concentric black radial barcode blocks (matches top-center & bottom-right reference!)
    const segStep = spanR / 8;
    const segThick = Math.max(1.2, segStep * 0.72);
    for (let i = 0; i < totalSlots; i++) {
      const sl = slots[i];
      if (!sl || sl.level <= 0) continue;
      const aMid = rotation + (i + 0.5) * stepAngle;
      const halfArc = stepAngle * 0.43 * sl.weight;
      const a0 = aMid - halfArc;
      const a1 = aMid + halfArc;
      for (let lv = 0; lv < sl.level; lv++) {
        const rMid = innerR + (lv + 0.5) * segStep;
        ctx.beginPath();
        ctx.arc(cx, cy, rMid, a0, a1);
        ctx.lineWidth = segThick;
        ctx.stroke();
      }
    }
  } else if (style === 'lines') {
    // Continuous high-frequency radial black barcode lines (top-left reference — strongest optical moiré!)
    const baseLineW = Math.max(0.8, Math.min(2.2, innerR * stepAngle * 0.55));
    ctx.lineCap = 'butt';
    for (let i = 0; i < totalSlots; i++) {
      const sl = slots[i];
      if (!sl || sl.level <= 0) continue;
      const a = rotation + (i + 0.5) * stepAngle;
      const r1 = innerR + (sl.level / 8) * spanR;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = Math.max(0.75, baseLineW * sl.weight);
      ctx.stroke();
    }
  } else {
    // Dotted / dashed radial barcode ticks (top-right & bottom-left reference!)
    const segStep = spanR / 8;
    const dashLen = Math.max(1.2, segStep * 0.52);
    const lineW = Math.max(0.9, Math.min(2.2, innerR * stepAngle * 0.45));
    for (let i = 0; i < totalSlots; i++) {
      const sl = slots[i];
      if (!sl || sl.level <= 0) continue;
      const a = rotation + (i + 0.5) * stepAngle;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.lineWidth = lineW * sl.weight;
      for (let lv = 0; lv < sl.level; lv++) {
        const r0 = innerR + lv * segStep;
        const r1 = r0 + dashLen;
        ctx.beginPath();
        ctx.moveTo(cx + ca * r0, cy + sa * r0);
        ctx.lineTo(cx + ca * r1, cy + sa * r1);
        ctx.stroke();
      }
    }
  }

  // Open white center disk (optional; disabled when overlapping tightly in Moiré Gallery!)
  if (opts.fillCenter) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, innerR - 1), 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }

  if (opts.centerLabel && innerR >= 12) {
    ctx.fillStyle = '#000000';
    ctx.font = `bold ${Math.max(8, Math.min(11, Math.round(innerR * 0.48)))}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.centerLabel.slice(0, 7), cx, cy);
  }

  ctx.restore();
}

export interface RenderOptions {
  boardMode: BoardViewMode;
  boardOpacity: number; // 0..1
  showBackground: boolean;
  maxDepthFilter: number; // 0..64 (show branches with |z| <= maxDepthFilter)
  showVectorGraph: boolean;
  showGlyphs: boolean;
  activeOnly: boolean;
  selectedTerminalId: number | null;
  selectedBranchId: number | null;
  barcodeStyle?: BarcodeStyle;
  inputLevel?: number; // 0..1 live acoustic input level for IN-port pulse rings
  zoom: number; // 0.8 .. 8
  panX: number; // normalized canvas units (-0.5..0.5)
  panY: number;
}

export interface HitResult {
  type: 'terminal' | 'branch';
  id: number;
}

export interface GalleryCellHit {
  terminalId: number;
  z: number;
  cx: number;
  cy: number;
  r: number;
  word: string;
}

const MAX_GL_SEGMENTS = 120_000;

export class WaveHybridRenderer {
  private offscreen: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private imgData: ImageData;

  // WebGL2 fast batched line pipeline
  private gl: WebGL2RenderingContext | null = null;
  private glProg: WebGLProgram | null = null;
  private glVbo: WebGLBuffer | null = null;
  private glVao: WebGLVertexArrayObject | null = null;
  private glTransformLoc: WebGLUniformLocation | null = null;
  private glAspectLoc: WebGLUniformLocation | null = null;
  private lineVerts: Float32Array;
  public usingWebGL2 = false;

  constructor(boardWidth: number, boardHeight: number) {
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = boardWidth;
    this.offscreen.height = boardHeight;
    const ctx = this.offscreen.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.offCtx = ctx;
    this.imgData = ctx.createImageData(boardWidth, boardHeight);
    // 2 vertices * 5 floats (x, y, r, g, b) per line segment
    this.lineVerts = new Float32Array(MAX_GL_SEGMENTS * 10);
  }

  initWebGL(glCanvas: HTMLCanvasElement): void {
    if (this.gl) return;
    const gl = glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      this.usingWebGL2 = false;
      return;
    }

    const vsSrc = `#version 300 es
      in vec2 aPos;
      in vec3 aColor;
      uniform vec3 uView;   // (panX, panY, zoom)
      uniform vec2 uAspect; // (scaleX, scaleY) to keep 1:1 square aspect on any screen
      out vec3 vColor;
      void main() {
        vec2 centered = (aPos - vec2(0.5)) * uView.z + uView.xy;
        vec2 clip = vec2(centered.x * 2.0 * uAspect.x, -centered.y * 2.0 * uAspect.y);
        gl_Position = vec4(clip, 0.0, 1.0);
        vColor = aColor;
      }
    `;
    const fsSrc = `#version 300 es
      precision mediump float;
      in vec3 vColor;
      out vec4 outColor;
      void main() {
        outColor = vec4(vColor, 0.92);
      }
    `;

    const compile = (type: number, src: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineVerts.byteLength, gl.DYNAMIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'aPos');
    const aCol = gl.getAttribLocation(prog, 'aColor');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(aCol);
    gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 20, 8);
    gl.bindVertexArray(null);

    this.gl = gl;
    this.glProg = prog;
    this.glVbo = vbo;
    this.glVao = vao;
    this.glTransformLoc = gl.getUniformLocation(prog, 'uView');
    this.glAspectLoc = gl.getUniformLocation(prog, 'uAspect');
    this.usingWebGL2 = true;
  }

  resizeBoard(width: number, height: number): void {
    if (this.offscreen.width === width && this.offscreen.height === height) return;
    this.offscreen.width = width;
    this.offscreen.height = height;
    this.imgData = this.offCtx.createImageData(width, height);
  }

  /**
   * Render all 3 synchronized viewport layers:
   * 1. Crisp 1:1 pixelated Bit-Board on baseCanvas
   * 2. WebGL2 massive batched vector canopy on glCanvas (up to 120k lines/frame!)
   * 3. Zoom-LOD Ports, Hollow Terminals & Chiral Operator Glyphs on overlayCanvas
   */
  renderViewport(
    baseCanvas: HTMLCanvasElement,
    glCanvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    board: BitBoardEngine,
    net: WaveSoANetwork,
    opts: RenderOptions,
  ): { drawnBranches: number } {
    this.resizeBoard(board.width, board.height);

    const W = baseCanvas.width;
    const H = baseCanvas.height;

    // --- 1. Base Bit-Board (Pure white ground + pixelated 1-bit / 3-bit RGB moiré) ---
    const bCtx = baseCanvas.getContext('2d');
    if (bCtx) {
      bCtx.fillStyle = '#FFFFFF';
      bCtx.fillRect(0, 0, W, H);

      if (opts.showBackground && opts.boardOpacity > 0.01) {
        board.renderRGBA(this.imgData.data, opts.boardMode, false);
        this.offCtx.putImageData(this.imgData, 0, 0);

        const S = Math.min(W, H);
        bCtx.save();
        bCtx.globalAlpha = opts.boardOpacity;
        bCtx.imageSmoothingEnabled = false;
        const cx = W * 0.5 + opts.panX * S;
        const cy = H * 0.5 + opts.panY * S;
        bCtx.translate(cx, cy);
        bCtx.scale(opts.zoom, opts.zoom);
        bCtx.drawImage(this.offscreen, -S * 0.5, -S * 0.5, S, S);
        bCtx.restore();
      }
    }

    // --- 2. WebGL2 Batched Outward Vector Canopy ---
    let drawnBranches = 0;
    if (!this.gl) this.initWebGL(glCanvas);

    if (opts.showVectorGraph && this.gl && this.glProg && this.glVao && this.glVbo) {
      drawnBranches = this.renderCanopyWebGL(glCanvas, net, opts);
    } else if (this.gl) {
      this.gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      this.gl.clearColor(0, 0, 0, 0);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    }

    // --- 3. Canvas2D Overlay (Zoom-LOD Glyphs, Ports, Terminals & Canvas2D fallback) ---
    const oCtx = overlayCanvas.getContext('2d');
    if (oCtx) {
      oCtx.clearRect(0, 0, W, H);
      if (opts.showVectorGraph) {
        if (!this.usingWebGL2) {
          drawnBranches = this.renderCanopyFallback2D(oCtx, W, H, net, opts);
        }
        this.renderOverlayLOD(oCtx, W, H, net, opts);
      }
    }

    return { drawnBranches };
  }

  private renderCanopyWebGL(
    glCanvas: HTMLCanvasElement,
    net: WaveSoANetwork,
    opts: RenderOptions,
  ): number {
    const gl = this.gl!;
    const W = glCanvas.width;
    const H = glCanvas.height;
    const S = Math.min(W, H);
    const aspectX = S / W;
    const aspectY = S / H;

    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const verts = this.lineVerts;
    const tX = net.termX;
    const tY = net.termY;
    const brSrc = net.brSrc;
    const brDst = net.brDst;
    const brFlags = net.brFlags;
    const brZ = net.brZ;
    const brSurp = net.brSurpriseBits;

    let segs = 0;
    const useActive = opts.activeOnly && net.activeBranchCount > 0;
    const total = useActive ? net.activeBranchCount : net.branchCount;
    const step = total > MAX_GL_SEGMENTS ? Math.ceil(total / MAX_GL_SEGMENTS) : 1;

    // Aspect-aware viewport frustum bounds in normalized [0..1] coords
    const halfSpanX = 0.56 / (opts.zoom * aspectX);
    const halfSpanY = 0.56 / (opts.zoom * aspectY);
    const minX = 0.5 - opts.panX / opts.zoom - halfSpanX;
    const maxX = 0.5 - opts.panX / opts.zoom + halfSpanX;
    const minY = 0.5 - opts.panY / opts.zoom - halfSpanY;
    const maxY = 0.5 - opts.panY / opts.zoom + halfSpanY;

    for (let i = 0; i < total && segs < MAX_GL_SEGMENTS; i += step) {
      const bId = useActive ? net.activeBranchIds[i] : i;
      const flags = brFlags[bId];
      if ((flags & FLAG_ALIVE) === 0) continue;
      if (Math.abs(brZ[bId]) > opts.maxDepthFilter) continue;

      const sId = brSrc[bId];
      const dId = brDst[bId];
      const x0 = tX[sId];
      const y0 = tY[sId];
      const x1 = tX[dId];
      const y1 = tY[dId];

      if (
        (x0 < minX && x1 < minX) ||
        (x0 > maxX && x1 > maxX) ||
        (y0 < minY && y1 < minY) ||
        (y0 > maxY && y1 > maxY)
      ) {
        continue;
      }

      const surp = brSurp[bId];
      const pulse = net.brPulse[bId];
      let r = 0;
      let g = 0;
      let b = 0;

      if (bId === opts.selectedBranchId) {
        r = 1.0;
        g = 0.0;
        b = 0.0;
      } else if (flags & FLAG_BRIDGE) {
        // Structural working-memory bridge linking an earlier Chron depth ring to live focus: crisp primary blue ink
        r = 0.0;
        g = 0.0;
        b = 1.0;
      } else if (flags & FLAG_PERMANENT) {
        // Long-term permanent consolidated memory: solid crisp emerald green ink
        r = 0.0;
        g = pulse >= 200 ? 0.78 : 0.56;
        b = 0.0;
      } else if (pulse >= 200) {
        // Active travelling wavefront pulse! Green if locked/winning, Red if high INHIBIT surprise, Blue if propagating
        if (flags & FLAG_FROZEN || flags & FLAG_WINNER) {
          r = 0.0;
          g = 0.76;
          b = 0.0;
        } else if (surp >= 7) {
          r = 1.0;
          g = 0.0;
          b = 0.0;
        } else {
          r = 0.0;
          g = 0.0;
          b = 1.0;
        }
      } else if (flags & FLAG_FROZEN || flags & FLAG_WINNER) {
        r = 0.0;
        g = 0.62;
        b = 0.0;
      } else if (Math.abs(brZ[bId]) >= 3) {
        r = 0.0;
        g = 0.0;
        b = 0.0;
      } else {
        r = 0.0;
        g = 0.0;
        b = 0.85;
      }

      const off = segs * 10;
      verts[off] = x0;
      verts[off + 1] = y0;
      verts[off + 2] = r;
      verts[off + 3] = g;
      verts[off + 4] = b;
      verts[off + 5] = x1;
      verts[off + 6] = y1;
      verts[off + 7] = r;
      verts[off + 8] = g;
      verts[off + 9] = b;
      segs++;
    }

    if (segs === 0) return 0;

    gl.useProgram(this.glProg);
    gl.uniform3f(this.glTransformLoc, opts.panX, opts.panY, opts.zoom);
    gl.uniform2f(this.glAspectLoc, aspectX, aspectY);
    gl.bindVertexArray(this.glVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts.subarray(0, segs * 10));
    gl.drawArrays(gl.LINES, 0, segs * 2);
    gl.bindVertexArray(null);

    return segs;
  }

  private renderCanopyFallback2D(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    net: WaveSoANetwork,
    opts: RenderOptions,
  ): number {
    const cap = 6000;
    const useActive = opts.activeOnly && net.activeBranchCount > 0;
    const total = useActive ? net.activeBranchCount : net.branchCount;
    const step = total > cap ? Math.ceil(total / cap) : 1;

    let drawn = 0;
    ctx.save();
    ctx.lineWidth = 1.25;
    for (let i = 0; i < total && drawn < cap; i += step) {
      const bId = useActive ? net.activeBranchIds[i] : i;
      const flags = net.brFlags[bId];
      if ((flags & FLAG_ALIVE) === 0) continue;
      if (Math.abs(net.brZ[bId]) > opts.maxDepthFilter) continue;
      const p0 = this.worldToScreen(net.termX[net.brSrc[bId]], net.termY[net.brSrc[bId]], W, H, opts);
      const p1 = this.worldToScreen(net.termX[net.brDst[bId]], net.termY[net.brDst[bId]], W, H, opts);
      ctx.strokeStyle =
        flags & FLAG_PERMANENT || flags & FLAG_WINNER || flags & FLAG_FROZEN
          ? '#00B800'
          : net.brSurpriseBits[bId] >= 8
            ? '#FF0000'
            : '#0000FF';
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      drawn++;
    }
    ctx.restore();
    return drawn;
  }

  private worldToScreen(
    wx: number,
    wy: number,
    W: number,
    H: number,
    opts: RenderOptions,
  ): { x: number; y: number } {
    const S = Math.min(W, H);
    return {
      x: W * 0.5 + ((wx - 0.5) * opts.zoom + opts.panX) * S,
      y: H * 0.5 + ((wy - 0.5) * opts.zoom + opts.panY) * S,
    };
  }

  private renderOverlayLOD(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    net: WaveSoANetwork,
    opts: RenderOptions,
  ): void {
    const S = Math.min(W, H);
    // 1. Aligned Port Guide Ring or Straight Spine
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    if (net.portLayout === 'circle') {
      const c = this.worldToScreen(0.5, 0.5, W, H, opts);
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.125 * S * opts.zoom, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const a = this.worldToScreen(0.1, 0.88, W, H, opts);
      const b = this.worldToScreen(0.9, 0.88, W, H, opts);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Zoom-LOD Chiral Operator Glyphs across Selected + Permanent Interior Circuits + Active Frontier
    if (opts.showGlyphs) {
      const maxGlyphBranches = opts.zoom >= 1.4 ? 220 : 120;
      let shown = 0;
      const drawnSet = new Set<number>();

      const tryDrawGlyphBranch = (bId: number, isSel: boolean): boolean => {
        if (drawnSet.has(bId)) return false;
        if ((net.brFlags[bId] & FLAG_ALIVE) === 0) return false;
        if (Math.abs(net.brZ[bId]) > opts.maxDepthFilter) return false;

        const p0 = this.worldToScreen(net.termX[net.brSrc[bId]], net.termY[net.brSrc[bId]], W, H, opts);
        const p1 = this.worldToScreen(net.termX[net.brDst[bId]], net.termY[net.brDst[bId]], W, H, opts);
        if (
          (p0.x < -20 && p1.x < -20) ||
          (p0.x > W + 20 && p1.x > W + 20) ||
          (p0.y < -20 && p1.y < -20) ||
          (p0.y > H + 20 && p1.y > H + 20)
        ) {
          return false;
        }
        if (!isSel && Math.hypot(p1.x - p0.x, p1.y - p0.y) < 9) return false;

        this.drawBranchWithGlyphs(ctx, W, H, net, bId, opts, isSel);
        drawnSet.add(bId);
        shown++;
        return true;
      };

      // Always draw glyphs for selected branch first (only if alive!)
      if (opts.selectedBranchId !== null && opts.selectedBranchId < net.branchCount) {
        tryDrawGlyphBranch(opts.selectedBranchId, true);
      }

      // Pass A: Sample PERMANENT interior operator circuits evenly across the whole canopy (not just Motor Port indices!)
      const totalBr = net.branchCount;
      const permBudget = Math.floor(maxGlyphBranches * 0.65);
      const bStride = totalBr > permBudget * 3 ? Math.ceil(totalBr / (permBudget * 3)) : 1;
      for (let bId = 0; bId < totalBr && shown < permBudget; bId += bStride) {
        if ((net.brFlags[bId] & FLAG_PERMANENT) === 0) continue;
        tryDrawGlyphBranch(bId, false);
      }

      // Pass B: Fill remaining glyph budget evenly across live propagating wavefront branches
      const activeN = net.activeBranchCount;
      const remBudget = Math.max(1, maxGlyphBranches - shown);
      const aStride = activeN > remBudget ? Math.ceil(activeN / remBudget) : 1;
      for (let i = 0; i < activeN && shown < maxGlyphBranches; i += aStride) {
        const bId = net.activeBranchIds[i];
        if (!(net.brFlags[bId] & (FLAG_WINNER | FLAG_PERMANENT)) && opts.zoom < 1.2) continue;
        tryDrawGlyphBranch(bId, false);
      }
    }

    // 3. Draw Visible Crystallized Readout Terminals (Convergent Fan-In Hubs) at LOD
    const maxHubs = opts.zoom >= 1.5 ? 160 : 48;
    let drawnHubs = 0;
    const totalT = net.termCount;
    const portEnd = net.inputPortIds.length + net.motorPortIds.length;
    const tStep = totalT - portEnd > maxHubs * 4 ? Math.ceil((totalT - portEnd) / (maxHubs * 4)) : 1;

    for (let tId = portEnd; tId < totalT && drawnHubs < maxHubs; tId += tStep) {
      if (Math.abs(net.termZ[tId]) > opts.maxDepthFilter) continue;
      const fanIn = net.termFanIn[tId];
      const isSel = opts.selectedTerminalId === tId;
      if (!isSel && fanIn < 2 && opts.zoom < 2.2) continue;

      const p = this.worldToScreen(net.termX[tId], net.termY[tId], W, H, opts);
      if (p.x < -12 || p.x > W + 12 || p.y < -12 || p.y > H + 12) continue;

      const r = isSel ? 8.5 : fanIn >= 3 ? 6 : 4.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = isSel ? 2.5 : 1.6;
      ctx.strokeStyle = isSel ? '#0000FF' : net.termSurpriseBits[tId] === 0 ? '#00B800' : '#000000';
      ctx.stroke();

      if (r >= 5.5) {
        ctx.fillStyle = net.termDir[tId] > 0 ? '#0000FF' : '#FF0000';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(net.termDir[tId] > 0 ? '↑' : '↓', p.x, p.y + 0.5);
      }
      ctx.restore();
      drawnHubs++;
    }

    // 4. Always Draw Aligned Circle-Ring / Straight-Bar Input & Motor Ports crisply on top
    for (let i = 0; i < portEnd; i++) {
      const p = this.worldToScreen(net.termX[i], net.termY[i], W, H, opts);
      const role = net.termRole[i];
      const isSel = opts.selectedTerminalId === i;
      const firedNow = role === ROLE_MOTOR_PORT && net.termFiredTick[i] === net.tick && net.tick > 0;
      const chargeFrac =
        role === ROLE_MOTOR_PORT ? Math.min(1, net.termFireCharge[i] / MOTOR_FIRE_THRESHOLD) : 0;
      const inLevel = role === ROLE_INPUT_PORT ? Math.max(0, Math.min(1, opts.inputLevel ?? 0)) : 0;
      const r = firedNow ? 10.5 : role === ROLE_INPUT_PORT && inLevel > 0.08 ? 8.5 + inLevel * 2.2 : 8.5;

      ctx.save();
      // Live acoustic shockwave ring around IN ports whenever microphone/audio/probe sound arrives!
      if (role === ROLE_INPUT_PORT && inLevel > 0.02) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 3 + inLevel * 10, 0, Math.PI * 2);
        ctx.strokeStyle = '#FF0000';
        ctx.lineWidth = 1.6 + inLevel * 1.4;
        ctx.stroke();
      }
      // Firing shockwave ring when accumulated signal fire triggers a Motor Port!
      if (firedNow) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
        ctx.strokeStyle = '#00B800';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (role === ROLE_MOTOR_PORT && chargeFrac > 0.05) {
        // Live fire-charge arc around Motor Port showing accumulated firing energy
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 3.2, -Math.PI * 0.5, -Math.PI * 0.5 + chargeFrac * Math.PI * 2);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(p.x + 1.8, p.y + 1.8, r, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = firedNow ? '#00B800' : '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = isSel ? 3 : 2.2;
      ctx.strokeStyle =
        isSel ? '#0000FF' : role === ROLE_INPUT_PORT ? '#FF0000' : '#00B800';
      ctx.stroke();

      ctx.fillStyle = firedNow ? '#FFFFFF' : role === ROLE_INPUT_PORT ? '#FF0000' : '#00B800';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(role === ROLE_INPUT_PORT ? 'IN' : 'M0', p.x, p.y + 0.5);
      ctx.restore();
    }

    // 5. Floating Pure-Black Circular Radial Barcode next to the clicked terminal (no boxy card!)
    if (opts.selectedTerminalId !== null && opts.selectedTerminalId < net.termCount) {
      this.drawTerminalBarcodeCallout(ctx, W, H, net, opts.selectedTerminalId, opts);
    }
  }

  /**
   * Renders a floating pure-black Circular Radial Barcode directly on the canvas beside a selected terminal.
   * No cluttered box or prose — just the fluctuating circular black barcode with angular spaces between words!
   */
  private drawTerminalBarcodeCallout(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    net: WaveSoANetwork,
    tId: number,
    opts: RenderOptions,
  ): void {
    const p = this.worldToScreen(net.termX[tId], net.termY[tId], W, H, opts);
    const liveWord = net.getTerminalWord(tId);
    const outerR = 54;
    const innerR = 22;

    // Position the floating circular barcode neatly beside the terminal within viewport bounds
    let cx = p.x + outerR + 24;
    if (cx + outerR + 12 > W) cx = p.x - outerR - 24;
    cx = Math.max(outerR + 14, Math.min(W - outerR - 14, cx));
    let cy = p.y;
    cy = Math.max(outerR + 46, Math.min(H - outerR - 58, cy));

    ctx.save();

    // Subtle selection ring on the terminal itself
    ctx.beginPath();
    ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Thin black tether line connecting terminal -> floating circular barcode edge
    const ang = Math.atan2(cy - p.y, cx - p.x);
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(ang) * 12, p.y + Math.sin(ang) * 12);
    ctx.lineTo(cx - Math.cos(ang) * (outerR + 4), cy - Math.sin(ang) * (outerR + 4));
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Pure floating black circular barcode (open white interior with compact word glyph)
    drawRadialBarcode(ctx, cx, cy, innerR, outerR, liveWord, {
      style: opts.barcodeStyle ?? 'blocks',
      fillCenter: true,
      halo: true,
      centerLabel: liveWord.replace(/\s+/g, ' ').slice(0, 7),
    });

    ctx.restore();
  }

  /**
   * Renders the Unified Multi-Layer Internal World Canvas:
   * Combines the updating 1-bit multi-layer Bit-Board (`board.internalWorld`, z=0..15)
   * with the fluctuating giant Master Circular Black Barcode (or concentric All-Layer Mandala).
   */
  renderInternalWorldCanvas(
    canvas: HTMLCanvasElement,
    board: BitBoardEngine,
    snap: InternalWorldSnapshot,
    viewMode: InternalViewMode,
    barcodeStyle: BarcodeStyle,
    phaseSec: number,
  ): void {
    this.resizeBoard(board.width, board.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const S = Math.min(W, H);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // 1. Unified 1-bit Multi-Layer Resonance Bit-Board (all layers z=0..15 fused!)
    if (viewMode === 'board' || viewMode === 'hybrid') {
      board.renderRGBA(this.imgData.data, 'internal', false);
      this.offCtx.putImageData(this.imgData, 0, 0);
      ctx.save();
      ctx.globalAlpha = viewMode === 'hybrid' ? 0.36 : 1.0;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.offscreen, (W - S) * 0.5, (H - S) * 0.5, S, S);
      ctx.restore();
    }

    // 2. Floating Giant Circular Black Barcode or Concentric All-Layer Moiré Mandala
    if (viewMode === 'hybrid') {
      drawRadialBarcode(ctx, cx, cy, S * 0.16, S * 0.44, snap.masterWordGroup, {
        style: barcodeStyle,
        rotation: -Math.PI * 0.5 + phaseSec * 0.08,
        fillCenter: true,
        halo: true,
        centerLabel: snap.masterWordGroup.split(' ')[0]?.slice(0, 6) ?? 'A',
      });
    } else if (viewMode === 'mandala') {
      // Concentric overlapping rings of ALL active layers (z=0..15) creating deep radial moiré!
      const activeLayers = snap.layers.filter((L) => L.word && L.word.length > 0);
      const list = activeLayers.length > 0 ? activeLayers : [{ z: 0, word: snap.masterWordGroup, energy: 1 }];
      const n = Math.min(list.length, 8);
      const minR = S * 0.08;
      const maxR = S * 0.47;
      const ringSpan = (maxR - minR) / Math.max(1, n);
      for (let i = 0; i < n; i++) {
        const L = list[i];
        // Slight overlap (1.28x ringSpan) + alternating counter-rotation -> lush optical moiré interference!
        const r0 = minR + i * ringSpan * 0.92;
        const r1 = Math.min(maxR, r0 + ringSpan * 1.28);
        const dir = i % 2 === 0 ? 1 : -1;
        drawRadialBarcode(ctx, cx, cy, r0, r1, L.word, {
          style: barcodeStyle,
          rotation: -Math.PI * 0.5 + dir * phaseSec * (0.04 + i * 0.012),
          fillCenter: i === 0,
          halo: false,
          alpha: 0.92,
        });
      }
    }
  }

  /**
   * Renders ALL 16 Live Layer Circular Barcodes (z = 0..15) arranged in a tightly packed
   * interlocking hexagonal lattice so overlapping radial gratings create a living optical moiré sheen!
   * Every circle on the field is an individual live terminal (T#id), never a layer aggregate.
   */
  renderMoireBarcodeGallery(
    canvas: HTMLCanvasElement,
    snap: InternalWorldSnapshot,
    style: BarcodeStyle,
    phaseSec: number,
    selectedTerminalId: number | null,
  ): GalleryCellHit[] {
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    const W = canvas.width;
    const H = canvas.height;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    const terms = snap.terminals;
    const count = terms.length;
    if (count === 0) return [];

    const cols = Math.max(4, Math.ceil(Math.sqrt(count)));
    const rows = Math.max(1, Math.ceil(count / cols));
    // Deep interlocking hex-staggered overlap so adjacent individual terminal barcodes weave a shimmering moiré sheen!
    const cellW = W / (cols + 0.7);
    const cellH = H / (rows + 0.65);
    const outerR = Math.min(cellW, cellH) * 0.96;
    const innerR = outerR * 0.28;
    const offsetX = (W - (cols - 0.5) * cellW) * 0.5;
    const offsetY = (H - (rows - 1) * cellH) * 0.5;

    const hits: GalleryCellHit[] = [];

    for (let i = 0; i < count; i++) {
      const t = terms[i];
      const row = Math.floor(i / cols);
      const col = i % cols;
      const stagger = row % 2 === 1 ? cellW * 0.5 : 0;
      const cx = offsetX + col * cellW + stagger;
      const cy = offsetY + row * cellH;
      const word = t.word || 'A';
      const dir = (row + col) % 2 === 0 ? 1 : -1;

      hits.push({ terminalId: t.id, z: t.z, cx, cy, r: Math.min(cellW, cellH) * 0.48, word });

      // Counter-drifting overlapping individual terminal radial barcodes generate luminous optical moiré sheen!
      drawRadialBarcode(ctx, cx, cy, innerR, outerR, word, {
        style,
        rotation: -Math.PI * 0.5 + dir * (phaseSec * 0.14 + (t.id % 13) * 0.24),
        fillCenter: false,
        halo: false,
        alpha: t.active ? 0.95 : 0.48,
      });

      if (selectedTerminalId === t.id) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(7, innerR * 0.95), 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#0000FF';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#0000FF';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`#${t.id}`, cx, cy);
        ctx.restore();
      }
    }

    return hits;
  }

  private drawBranchWithGlyphs(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    net: WaveSoANetwork,
    bId: number,
    opts: RenderOptions,
    selected: boolean,
  ): void {
    const p0 = this.worldToScreen(net.termX[net.brSrc[bId]], net.termY[net.brSrc[bId]], W, H, opts);
    const p1 = this.worldToScreen(net.termX[net.brDst[bId]], net.termY[net.brDst[bId]], W, H, opts);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    if (selected) {
      ctx.lineWidth = 4.6;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#FF0000';
      ctx.stroke();
    }

    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty;
    const ny = tx;

    const ops: Operator[] = unpackGenome(
      net.brGenomeLo[bId],
      net.brGenomeHi[bId],
      net.brGenomeLen[bId],
    );
    const maxOps = Math.min(ops.length, 16);
    const glyphColor = selected ? '#FF0000' : '#000000';

    // Tightly pack all operators closely together along the vector backbone (0.06..0.94 span)
    for (let i = 0; i < maxOps; i++) {
      const t = 0.06 + ((i + 0.5) / Math.max(1, maxOps)) * 0.88;
      const px = p0.x + dx * t;
      const py = p0.y + dy * t;
      const op = ops[i];

      if (op.dir === DIR_L || op.dir === DIR_B) {
        this.drawGlyph(ctx, op.op, px, py, tx, ty, nx, ny, 1, glyphColor);
      }
      if (op.dir === DIR_R || op.dir === DIR_B) {
        this.drawGlyph(ctx, op.op, px, py, tx, ty, nx, ny, -1, glyphColor);
      }
    }
    ctx.restore();
  }

  private drawGlyph(
    ctx: CanvasRenderingContext2D,
    op: number,
    px: number,
    py: number,
    tx: number,
    ty: number,
    nx: number,
    ny: number,
    side: number,
    color: string,
  ): void {
    const sx = nx * side;
    const sy = ny * side;

    if (op === OP_APP) {
      const gx = px + sx * 3.2;
      const gy = py + sy * 3.2;
      ctx.beginPath();
      ctx.arc(gx, gy, 1.75, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx, gy, 1.25, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    } else if (op === OP_DUP) {
      const ox = px + sx * 3.3;
      const oy = py + sy * 3.3;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(ox, oy);
      ctx.moveTo(ox - tx * 1.9, oy - ty * 1.9);
      ctx.lineTo(ox + tx * 1.9, oy + ty * 1.9);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.15;
      ctx.stroke();
    } else if (op === OP_NEW) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + sx * 3.5, py + sy * 3.5);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else if (op === OP_ROT) {
      const gx = px + sx * 3.4;
      const gy = py + sy * 3.4;
      ctx.beginPath();
      ctx.arc(gx, gy, 1.65, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }

  renderMiniBoard(
    canvas: HTMLCanvasElement,
    board: BitBoardEngine,
    mode: 'world' | 'motor' | 'error' | 'inhibit',
  ): void {
    this.resizeBoard(board.width, board.height);
    board.renderRGBA(this.imgData.data, mode, true);
    this.offCtx.putImageData(this.imgData, 0, 0);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offscreen, 0, 0, canvas.width, canvas.height);
  }

  hitTest(
    clickX: number,
    clickY: number,
    W: number,
    H: number,
    net: WaveSoANetwork,
    opts: RenderOptions,
  ): HitResult | null {
    // 1. Check ports & nearby terminals first
    let bestT = -1;
    let bestTD = 16;
    const portCount = net.inputPortIds.length + net.motorPortIds.length;

    // Always test all aligned ports
    for (let i = 0; i < portCount; i++) {
      const p = this.worldToScreen(net.termX[i], net.termY[i], W, H, opts);
      const d = Math.hypot(clickX - p.x, clickY - p.y);
      if (d < bestTD) {
        bestTD = d;
        bestT = i;
      }
    }

    // Test active frontier branch destinations & segments
    let bestB = -1;
    let bestBD = 14;
    const activeN = net.activeBranchCount;
    const stride = activeN > 4000 ? Math.ceil(activeN / 4000) : 1;

    for (let i = 0; i < activeN; i += stride) {
      const bId = net.activeBranchIds[i];
      if ((net.brFlags[bId] & FLAG_ALIVE) === 0) continue;
      if (Math.abs(net.brZ[bId]) > opts.maxDepthFilter) continue;

      const dId = net.brDst[bId];
      const p1 = this.worldToScreen(net.termX[dId], net.termY[dId], W, H, opts);
      const td = Math.hypot(clickX - p1.x, clickY - p1.y);
      if (td < bestTD) {
        bestTD = td;
        bestT = dId;
      }

      const p0 = this.worldToScreen(net.termX[net.brSrc[bId]], net.termY[net.brSrc[bId]], W, H, opts);
      const mx = (p0.x + p1.x) * 0.5;
      const my = (p0.y + p1.y) * 0.5;
      const bd = Math.hypot(clickX - mx, clickY - my);
      if (bd < bestBD) {
        bestBD = bd;
        bestB = bId;
      }
    }

    if (bestT !== -1) return { type: 'terminal', id: bestT };
    if (bestB !== -1) return { type: 'branch', id: bestB };
    return null;
  }
}
