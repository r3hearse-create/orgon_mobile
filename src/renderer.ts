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
  unpackWordGroup,
  wordGroupToOctalBarcode,
  type Operator,
} from './grammar.ts';
import type { BitBoardEngine, BoardViewMode } from './bitboard.ts';
import {
  FLAG_FROZEN,
  FLAG_PERMANENT,
  FLAG_WINNER,
  ROLE_INPUT_PORT,
  ROLE_MOTOR_PORT,
  type WaveSoANetwork,
} from './network.ts';

export interface RenderOptions {
  boardMode: BoardViewMode;
  boardOpacity: number; // 0..1
  showBackground: boolean;
  maxDepthFilter: number; // 0..15 (show branches with z <= maxDepthFilter)
  showVectorGraph: boolean;
  showGlyphs: boolean;
  activeOnly: boolean;
  selectedTerminalId: number | null;
  selectedBranchId: number | null;
  zoom: number; // 0.8 .. 8
  panX: number; // normalized canvas units (-0.5..0.5)
  panY: number;
}

export interface HitResult {
  type: 'terminal' | 'branch';
  id: number;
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
      if (brZ[bId] > opts.maxDepthFilter) continue;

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

      const flags = brFlags[bId];
      const surp = brSurp[bId];
      const pulse = net.brPulse[bId];
      let r = 0;
      let g = 0;
      let b = 0;

      if (bId === opts.selectedBranchId) {
        r = 1.0;
        g = 0.0;
        b = 0.0;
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
      } else if (brZ[bId] >= 3) {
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
      if (net.brZ[bId] > opts.maxDepthFilter) continue;
      const p0 = this.worldToScreen(net.termX[net.brSrc[bId]], net.termY[net.brSrc[bId]], W, H, opts);
      const p1 = this.worldToScreen(net.termX[net.brDst[bId]], net.termY[net.brDst[bId]], W, H, opts);
      const flags = net.brFlags[bId];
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

    // 2. Zoom-LOD Chiral Operator Glyphs on Selected Branch + Visible High-Priority Branches
    if (opts.showGlyphs) {
      const maxGlyphBranches = opts.zoom >= 1.6 ? 90 : 28;
      let shown = 0;

      // Always draw glyphs for selected branch first
      if (opts.selectedBranchId !== null && opts.selectedBranchId < net.branchCount) {
        this.drawBranchWithGlyphs(ctx, W, H, net, opts.selectedBranchId, opts, true);
        shown++;
      }

      const activeN = net.activeBranchCount;
      const stride = activeN > maxGlyphBranches ? Math.ceil(activeN / maxGlyphBranches) : 1;
      for (let i = 0; i < activeN && shown < maxGlyphBranches; i += stride) {
        const bId = net.activeBranchIds[i];
        if (bId === opts.selectedBranchId) continue;
        if (net.brZ[bId] > opts.maxDepthFilter) continue;
        if (!(net.brFlags[bId] & (FLAG_WINNER | FLAG_PERMANENT)) && opts.zoom < 1.8) continue;

        const p0 = this.worldToScreen(net.termX[net.brSrc[bId]], net.termY[net.brSrc[bId]], W, H, opts);
        const p1 = this.worldToScreen(net.termX[net.brDst[bId]], net.termY[net.brDst[bId]], W, H, opts);
        if (
          (p0.x < -20 && p1.x < -20) ||
          (p0.x > W + 20 && p1.x > W + 20) ||
          (p0.y < -20 && p1.y < -20) ||
          (p0.y > H + 20 && p1.y > H + 20)
        ) {
          continue;
        }
        if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 16) continue;

        this.drawBranchWithGlyphs(ctx, W, H, net, bId, opts, false);
        shown++;
      }
    }

    // 3. Draw Visible Crystallized Readout Terminals (Convergent Fan-In Hubs) at LOD
    const maxHubs = opts.zoom >= 1.5 ? 160 : 48;
    let drawnHubs = 0;
    const totalT = net.termCount;
    const portEnd = net.inputPortIds.length + net.motorPortIds.length;
    const tStep = totalT - portEnd > maxHubs * 4 ? Math.ceil((totalT - portEnd) / (maxHubs * 4)) : 1;

    for (let tId = portEnd; tId < totalT && drawnHubs < maxHubs; tId += tStep) {
      if (net.termZ[tId] > opts.maxDepthFilter) continue;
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
      const r = 8.5;

      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x + 1.8, p.y + 1.8, r, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = isSel ? 3 : 2.2;
      ctx.strokeStyle =
        isSel ? '#0000FF' : role === ROLE_INPUT_PORT ? '#FF0000' : '#00B800';
      ctx.stroke();

      ctx.fillStyle = role === ROLE_INPUT_PORT ? '#FF0000' : '#00B800';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(role === ROLE_INPUT_PORT ? 'IN' : 'M0', p.x, p.y + 0.5);
      ctx.restore();
    }

    // 5. Real-Time Circular Layered Base-8 Barcode Callout right next to the selected terminal!
    if (opts.selectedTerminalId !== null && opts.selectedTerminalId < net.termCount) {
      this.drawTerminalBarcodeCallout(ctx, W, H, net, opts.selectedTerminalId, opts);
    }
  }

  /**
   * Renders a compact Circular Layered Base-8 Barcode callout tethered directly to a terminal on the canvas.
   * Each concentric ring encodes one positional base-8 digit (0..7) across 8 radial 45° sectors,
   * updating in real time as signals propagate and mutate the terminal's live prediction!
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
    const liveWord = unpackWordGroup(net.termArrLo[tId], net.termArrHi[tId], net.termArrLen[tId]);
    const predWord = unpackWordGroup(net.termPredLo[tId], net.termPredHi[tId], net.termPredLen[tId]);
    const barcode = wordGroupToOctalBarcode(liveWord);
    const surp = net.termSurpriseBits[tId];
    const z = net.termZ[tId];
    const dirSym = net.termDir[tId] > 0 ? '↑' : net.termDir[tId] < 0 ? '↓' : '●';

    const cardW = 196;
    const cardH = 114;
    // Place callout right beside the terminal, clamped cleanly inside viewport bounds
    let bx = p.x + 24;
    if (bx + cardW > W - 12) bx = p.x - cardW - 24;
    bx = Math.max(10, Math.min(W - cardW - 10, bx));
    let by = p.y - cardH * 0.5;
    by = Math.max(44, Math.min(H - cardH - 56, by));

    ctx.save();

    // Highlight ring around the pinned terminal
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
    ctx.strokeStyle = '#0000FF';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crisp leader line connecting terminal -> barcode callout
    const anchorX = bx > p.x ? bx : bx + cardW;
    const anchorY = by + cardH * 0.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(anchorX, anchorY);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Organic rounded retro card + hard 3px black drop shadow
    const rCard = 16;
    const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    drawRoundRect(bx + 3, by + 3, cardW, cardH, rCard);
    ctx.fillStyle = '#000000';
    ctx.fill();

    drawRoundRect(bx, by, cardW, cardH, rCard);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#000000';
    ctx.stroke();

    // --- Draw Circular Layered Base-8 Barcode (left side of callout) ---
    const bcx = bx + 52;
    const bcy = by + 57;
    const digits = barcode.digits;
    const ringCount = Math.max(2, Math.min(8, digits.length));
    const innerR = 8;
    const outerR = 40;
    const ringStep = (outerR - innerR) / ringCount;
    const sectorAngle = (Math.PI * 2) / 8; // 45 degrees per Base-8 digit (0..7)
    const boundarySet = new Set(barcode.wordBoundaries);

    // 8 faint radial sector guide lines
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 0.8;
    for (let s = 0; s < 8; s++) {
      const a = -Math.PI / 2 + s * sectorAngle;
      ctx.beginPath();
      ctx.moveTo(bcx + Math.cos(a) * innerR, bcy + Math.sin(a) * innerR);
      ctx.lineTo(bcx + Math.cos(a) * outerR, bcy + Math.sin(a) * outerR);
      ctx.stroke();
    }

    // Concentric octal barcode rings (Ring 0 = innermost place -> Ring N-1 = outermost place)
    for (let ri = 0; ri < ringCount; ri++) {
      const d = digits[ri] ?? 0; // octal digit 0..7
      const r0 = innerR + ri * ringStep;
      const rMid = r0 + ringStep * 0.5;
      const ringThickness = Math.max(2.2, ringStep - 1.3);

      // Subtle ring divider circle
      ctx.beginPath();
      ctx.arc(bcx, bcy, r0, 0, Math.PI * 2);
      ctx.strokeStyle = boundarySet.has(ri) ? '#FF0000' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = boundarySet.has(ri) ? 1.4 : 0.7;
      ctx.stroke();

      // 3-bit octal binary bars across sectors 0..7 + solid positional wedge for exact digit d!
      for (let s = 0; s < 8; s++) {
        const a0 = -Math.PI / 2 + s * sectorAngle + 0.04;
        const a1 = a0 + sectorAngle - 0.08;
        const isPosWedge = s === d;
        const isBitBar =
          (s === 1 && (d & 1) !== 0) ||
          (s === 3 && (d & 2) !== 0) ||
          (s === 5 && (d & 4) !== 0);

        if (isPosWedge) {
          ctx.beginPath();
          ctx.arc(bcx, bcy, rMid, a0, a1);
          ctx.strokeStyle = surp === 0 ? '#00B800' : '#000000';
          ctx.lineWidth = ringThickness;
          ctx.stroke();
        } else if (isBitBar) {
          ctx.beginPath();
          ctx.arc(bcx, bcy, rMid, a0, a1);
          ctx.strokeStyle = '#0000FF';
          ctx.lineWidth = Math.max(1.4, ringThickness * 0.45);
          ctx.stroke();
        }
      }
    }

    // Outer boundary & 12-o'clock Red registration pip (origin for sector 0)
    ctx.beginPath();
    ctx.arc(bcx, bcy, outerR, 0, Math.PI * 2);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(bcx, bcy - outerR - 3, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FF0000';
    ctx.fill();

    // Center core dot
    ctx.beginPath();
    ctx.arc(bcx, bcy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = surp === 0 ? '#00B800' : '#000000';
    ctx.fill();

    // --- Crisp Monospace Telemetry (right side of callout) ---
    const tx = bx + 100;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#0000FF';
    ctx.fillText(`T#${tId} z=${z} ${dirSym}`, tx, by + 12);

    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = '#000000';
    ctx.fillText(liveWord.slice(0, 10), tx, by + 28);

    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#00B800';
    ctx.fillText(barcode.octalString.slice(0, 11), tx, by + 46);

    ctx.fillStyle = '#000000';
    ctx.fillText(`PRED ${predWord.slice(0, 6)}`, tx, by + 63);

    ctx.fillStyle = surp === 0 ? '#00B800' : '#FF0000';
    ctx.fillText(`INH ${surp}b · H${net.termLastHopTick[tId]}`, tx, by + 79);

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(`${ringCount} RINGS (${ringCount * 3}b)`, tx, by + 95);

    ctx.restore();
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
    const maxOps = Math.min(ops.length, 5);
    const glyphColor = selected ? '#FF0000' : '#000000';

    for (let i = 0; i < maxOps; i++) {
      const t = (i + 1) / (maxOps + 1);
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
      const gx = px + sx * 5.8;
      const gy = py + sy * 5.8;
      ctx.beginPath();
      ctx.arc(gx, gy, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx, gy, 1.7, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    } else if (op === OP_DUP) {
      const ox = px + sx * 5.8;
      const oy = py + sy * 5.8;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(ox, oy);
      ctx.moveTo(ox - tx * 3.4, oy - ty * 3.4);
      ctx.lineTo(ox + tx * 3.4, oy + ty * 3.4);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (op === OP_NEW) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + sx * 5.8, py + sy * 5.8);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (op === OP_ROT) {
      const gx = px + sx * 6.0;
      const gy = py + sy * 6.0;
      ctx.beginPath();
      ctx.arc(gx, gy, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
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
      if (net.brZ[bId] > opts.maxDepthFilter) continue;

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
