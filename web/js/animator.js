// Interactive Multi-Frame Pixel Art Animation Studio (xLights-inspired, ultra-intuitive)
import { MiniGIFEncoder } from './gif-encoder.js';

export class AnimationStudio {
  constructor(app) {
    this.app = app;
    this.canvas = document.getElementById('anim-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.timelineEl = document.getElementById('anim-timeline');
    this.libraryEl = document.getElementById('anim-library');

    this.width = 32;
    this.height = 32;
    this.fps = 8;
    this.currentId = '';
    this.name = 'Mon Animation';

    // Frames: array of Uint8ClampedArray (width * height * 3 RGB bytes)
    this.frames = [this._emptyFrame()];
    this.currentFrame = 0;
    this.playing = false;
    this.lastStepAt = 0;

    // Drawing state
    this.tool = 'brush'; // brush | eraser | fill | picker | line | rect | circle
    this.brushSize = 1;
    this.color = '#06b6d4';
    this.mirrorX = false;
    this.mirrorY = false;
    this.onionSkin = true;
    this.undoStack = [];
    this.redoStack = [];

    // Drag/shape preview state
    this.isDrawing = false;
    this.startPt = null;
    this.previewPt = null;

    // Offscreen live canvas (exact matrix dimensions) for LEDPipeline
    this.liveCanvas = document.createElement('canvas');
    this.liveCanvas.width = this.width;
    this.liveCanvas.height = this.height;
    this.liveCtx = this.liveCanvas.getContext('2d');

    this.savedAnimations = [];
    this._bindEvents();
    this.renderEditor();
    this.renderTimeline();
  }

  _emptyFrame(w = this.width, h = this.height) {
    return new Uint8ClampedArray(w * h * 3);
  }

  setMatrixSize(w, h) {
    w = Math.max(1, Math.min(128, Math.round(w) || 32));
    h = Math.max(1, Math.min(128, Math.round(h) || 32));
    if (w === this.width && h === this.height) return;

    // Resample existing frames cleanly into new dimensions
    this.frames = this.frames.map((oldBuf) => {
      const next = new Uint8ClampedArray(w * h * 3);
      for (let y = 0; y < h; y++) {
        const sy = Math.min(this.height - 1, Math.floor((y / h) * this.height));
        for (let x = 0; x < w; x++) {
          const sx = Math.min(this.width - 1, Math.floor((x / w) * this.width));
          const so = (sy * this.width + sx) * 3;
          const no = (y * w + x) * 3;
          next[no] = oldBuf[so];
          next[no + 1] = oldBuf[so + 1];
          next[no + 2] = oldBuf[so + 2];
        }
      }
      return next;
    });

    this.width = w;
    this.height = h;
    this.liveCanvas.width = w;
    this.liveCanvas.height = h;
    this.undoStack = [];
    this.redoStack = [];
    this.renderEditor();
    this.renderTimeline();
  }

  /** Called every render tick by SourceManager when activeType === 'animation' */
  getLiveCanvas() {
    if (this.playing && this.frames.length > 1) {
      const now = performance.now();
      const interval = 1000 / Math.max(1, this.fps);
      if (now - this.lastStepAt >= interval) {
        this.lastStepAt = now;
        this.currentFrame = (this.currentFrame + 1) % this.frames.length;
        this.renderEditor();
        this._highlightTimelineActive();
      }
    }
    this._syncLiveCanvas(this.frames[this.currentFrame]);
    return this.liveCanvas;
  }

  _syncLiveCanvas(rgb) {
    const img = this.liveCtx.createImageData(this.width, this.height);
    const d = img.data;
    for (let i = 0, p = 0; i < rgb.length; i += 3, p += 4) {
      d[p] = rgb[i];
      d[p + 1] = rgb[i + 1];
      d[p + 2] = rgb[i + 2];
      d[p + 3] = 255;
    }
    this.liveCtx.putImageData(img, 0, 0);
  }

  /* ---- Events ---- */
  _bindEvents() {
    // Tools
    document.querySelectorAll('[data-anim-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tool = btn.dataset.animTool;
        document.querySelectorAll('[data-anim-tool]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    document.getElementById('anim-color').addEventListener('input', (e) => { this.color = e.target.value; });
    document.querySelectorAll('#anim-swatches .swatch').forEach((s) => {
      s.addEventListener('click', () => {
        this.color = s.dataset.color;
        document.getElementById('anim-color').value = s.dataset.color;
      });
    });

    document.getElementById('anim-brush-size').addEventListener('change', (e) => {
      this.brushSize = Number(e.target.value) || 1;
    });
    document.getElementById('anim-mirror-x').addEventListener('change', (e) => { this.mirrorX = e.target.checked; });
    document.getElementById('anim-mirror-y').addEventListener('change', (e) => { this.mirrorY = e.target.checked; });
    document.getElementById('anim-onion').addEventListener('change', (e) => {
      this.onionSkin = e.target.checked;
      this.renderEditor();
    });

    // Undo / Redo / Clear / Fill BG
    document.getElementById('btn-anim-undo').addEventListener('click', () => this.undo());
    document.getElementById('btn-anim-redo').addEventListener('click', () => this.redo());
    document.getElementById('btn-anim-clear').addEventListener('click', () => {
      this._pushUndo();
      this.frames[this.currentFrame].fill(0);
      this.renderEditor();
      this.renderTimeline();
    });

    // Shift buttons
    document.querySelectorAll('[data-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [dx, dy] = btn.dataset.shift.split(',').map(Number);
        this._pushUndo();
        this.frames[this.currentFrame] = this._shiftFrame(this.frames[this.currentFrame], dx, dy);
        this.renderEditor();
        this.renderTimeline();
      });
    });

    // Timeline controls
    document.getElementById('btn-frame-add').addEventListener('click', () => {
      this.frames.splice(this.currentFrame + 1, 0, this._emptyFrame());
      this.currentFrame++;
      this.renderEditor();
      this.renderTimeline();
    });
    document.getElementById('btn-frame-dup').addEventListener('click', () => {
      const copy = new Uint8ClampedArray(this.frames[this.currentFrame]);
      this.frames.splice(this.currentFrame + 1, 0, copy);
      this.currentFrame++;
      this.renderEditor();
      this.renderTimeline();
    });
    document.getElementById('btn-frame-del').addEventListener('click', () => {
      if (this.frames.length <= 1) {
        this.frames[0].fill(0);
      } else {
        this.frames.splice(this.currentFrame, 1);
        this.currentFrame = Math.max(0, Math.min(this.currentFrame, this.frames.length - 1));
      }
      this.renderEditor();
      this.renderTimeline();
    });

    // Quick xLights-style animation generators
    document.getElementById('btn-gen-scroll').addEventListener('click', () => this.generateScrollFrames());
    document.getElementById('btn-gen-pulse').addEventListener('click', () => this.generatePulseFrames());

    // Playback & FPS
    document.getElementById('anim-fps').addEventListener('input', (e) => {
      this.fps = Number(e.target.value) || 8;
      document.getElementById('val-anim-fps').textContent = `${this.fps} FPS`;
    });
    document.getElementById('btn-anim-play').addEventListener('click', () => {
      this.playing = !this.playing;
      this.lastStepAt = performance.now();
      this._updatePlayBtn();
      if (this.playing) this._ensurePlaybackTicker();
    });

    // Stream live / Save / Export GIF
    document.getElementById('btn-anim-stream').addEventListener('click', () => {
      this.app.sources.activeType = 'animation';
      this.app._markActiveSource('animation', `Animation : ${document.getElementById('anim-name').value || 'Pixel Art'}`);
      if (!this.playing && this.frames.length > 1) {
        this.playing = true;
        this._updatePlayBtn();
      }
      if (!this.app.streaming) this.app.startStream();
      this.app.toast('Diffusion de l’animation en direct sur WLED !', 'ok');
    });

    document.getElementById('btn-anim-save').addEventListener('click', () => this.saveToServer());
    document.getElementById('btn-anim-gif').addEventListener('click', () => this.exportGIF());

    // Templates
    document.querySelectorAll('[data-anim-template]').forEach((btn) => {
      btn.addEventListener('click', () => this.loadTemplate(btn.dataset.animTemplate));
    });

    // Pointer drawing on canvas
    const getCell = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const cx = e.touches ? e.touches[0].clientX : e.clientX;
      const cy = e.touches ? e.touches[0].clientY : e.clientY;
      return {
        x: Math.max(0, Math.min(this.width - 1, Math.floor(((cx - rect.left) / rect.width) * this.width))),
        y: Math.max(0, Math.min(this.height - 1, Math.floor(((cy - rect.top) / rect.height) * this.height))),
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      const pt = getCell(e);
      if (this.tool === 'picker') {
        const rgb = this._getPixel(this.frames[this.currentFrame], pt.x, pt.y);
        this.color = rgbToHex(rgb[0], rgb[1], rgb[2]);
        document.getElementById('anim-color').value = this.color;
        this.tool = 'brush';
        document.querySelectorAll('[data-anim-tool]').forEach((b) =>
          b.classList.toggle('active', b.dataset.animTool === 'brush')
        );
        return;
      }
      this._pushUndo();
      this.isDrawing = true;
      this.startPt = pt;
      this.previewPt = pt;

      if (this.tool === 'fill') {
        this._floodFill(this.frames[this.currentFrame], pt.x, pt.y, hexToRgb(this.color));
        this.isDrawing = false;
        this.renderEditor();
        this.renderTimeline();
      } else if (this.tool === 'brush' || this.tool === 'eraser') {
        const col = this.tool === 'eraser' ? [0, 0, 0] : hexToRgb(this.color);
        this._paintDot(this.frames[this.currentFrame], pt.x, pt.y, col);
        this.renderEditor();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDrawing) return;
      const pt = getCell(e);
      if (this.tool === 'brush' || this.tool === 'eraser') {
        const col = this.tool === 'eraser' ? [0, 0, 0] : hexToRgb(this.color);
        this._drawLine(this.frames[this.currentFrame], this.previewPt.x, this.previewPt.y, pt.x, pt.y, col, true);
        this.previewPt = pt;
        this.renderEditor();
      } else {
        this.previewPt = pt;
        this.renderEditor();
      }
    });

    const endDraw = () => {
      if (!this.isDrawing) return;
      const col = hexToRgb(this.color);
      const frame = this.frames[this.currentFrame];
      if (this.tool === 'line') {
        this._drawLine(frame, this.startPt.x, this.startPt.y, this.previewPt.x, this.previewPt.y, col, false);
      } else if (this.tool === 'rect') {
        this._drawRect(frame, this.startPt.x, this.startPt.y, this.previewPt.x, this.previewPt.y, col);
      } else if (this.tool === 'circle') {
        this._drawCircle(frame, this.startPt.x, this.startPt.y, this.previewPt.x, this.previewPt.y, col);
      }
      this.isDrawing = false;
      this.startPt = null;
      this.previewPt = null;
      this.renderEditor();
      this.renderTimeline();
    };
    this.canvas.addEventListener('pointerup', endDraw);
    this.canvas.addEventListener('pointercancel', endDraw);
  }

  _ensurePlaybackTicker() {
    // Runs local preview even if main studio isn't actively streaming animation
    const step = () => {
      if (!this.playing) return;
      if (this.app.sources.activeType !== 'animation') {
        const now = performance.now();
        const interval = 1000 / Math.max(1, this.fps);
        if (now - this.lastStepAt >= interval && this.frames.length > 1) {
          this.lastStepAt = now;
          this.currentFrame = (this.currentFrame + 1) % this.frames.length;
          this.renderEditor();
          this._highlightTimelineActive();
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  _updatePlayBtn() {
    const btn = document.getElementById('btn-anim-play');
    btn.textContent = this.playing ? '⏸ Pause' : '▶ Lire';
  }

  /* ---- Pixel Primitives ---- */
  _setPixelRaw(buf, x, y, rgb) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const off = (y * this.width + x) * 3;
    buf[off] = rgb[0];
    buf[off + 1] = rgb[1];
    buf[off + 2] = rgb[2];
  }

  _setPixelSym(buf, x, y, rgb) {
    this._setPixelRaw(buf, x, y, rgb);
    if (this.mirrorX) this._setPixelRaw(buf, this.width - 1 - x, y, rgb);
    if (this.mirrorY) this._setPixelRaw(buf, x, this.height - 1 - y, rgb);
    if (this.mirrorX && this.mirrorY) this._setPixelRaw(buf, this.width - 1 - x, this.height - 1 - y, rgb);
  }

  _paintDot(buf, x, y, rgb) {
    const half = Math.floor(this.brushSize / 2);
    for (let dy = 0; dy < this.brushSize; dy++) {
      for (let dx = 0; dx < this.brushSize; dx++) {
        this._setPixelSym(buf, x + dx - half, y + dy - half, rgb);
      }
    }
  }

  _getPixel(buf, x, y) {
    const off = (y * this.width + x) * 3;
    return [buf[off], buf[off + 1], buf[off + 2]];
  }

  _drawLine(buf, x0, y0, x1, y1, rgb, useBrush) {
    let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      if (useBrush) this._paintDot(buf, x0, y0, rgb);
      else this._setPixelSym(buf, x0, y0, rgb);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  _drawRect(buf, x0, y0, x1, y1, rgb) {
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    for (let x = minX; x <= maxX; x++) {
      this._setPixelSym(buf, x, minY, rgb);
      this._setPixelSym(buf, x, maxY, rgb);
    }
    for (let y = minY; y <= maxY; y++) {
      this._setPixelSym(buf, minX, y, rgb);
      this._setPixelSym(buf, maxX, y, rgb);
    }
  }

  _drawCircle(buf, x0, y0, x1, y1, rgb) {
    const r = Math.round(Math.hypot(x1 - x0, y1 - y0));
    const steps = Math.max(12, r * 8);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      this._setPixelSym(buf, Math.round(x0 + Math.cos(a) * r), Math.round(y0 + Math.sin(a) * r), rgb);
    }
  }

  _floodFill(buf, sx, sy, fillRgb) {
    const target = this._getPixel(buf, sx, sy);
    if (target[0] === fillRgb[0] && target[1] === fillRgb[1] && target[2] === fillRgb[2]) return;
    const stack = [[sx, sy]];
    const visited = new Uint8Array(this.width * this.height);
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
      const idx = y * this.width + x;
      if (visited[idx]) continue;
      const c = this._getPixel(buf, x, y);
      if (c[0] !== target[0] || c[1] !== target[1] || c[2] !== target[2]) continue;
      visited[idx] = 1;
      this._setPixelRaw(buf, x, y, fillRgb);
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
  }

  _shiftFrame(buf, dx, dy) {
    const out = this._emptyFrame();
    for (let y = 0; y < this.height; y++) {
      const ny = (y + dy + this.height) % this.height;
      for (let x = 0; x < this.width; x++) {
        const nx = (x + dx + this.width) % this.width;
        const src = (y * this.width + x) * 3;
        const dst = (ny * this.width + nx) * 3;
        out[dst] = buf[src];
        out[dst + 1] = buf[src + 1];
        out[dst + 2] = buf[src + 2];
      }
    }
    return out;
  }

  /* ---- Quick Generators ---- */
  generateScrollFrames() {
    const base = new Uint8ClampedArray(this.frames[this.currentFrame]);
    const steps = Math.min(16, Math.max(4, Math.floor(this.width / 2)));
    const dx = Math.max(1, Math.round(this.width / steps));
    const generated = [];
    let cur = base;
    for (let i = 0; i < steps; i++) {
      generated.push(new Uint8ClampedArray(cur));
      cur = this._shiftFrame(cur, dx, 0);
    }
    this.frames = generated;
    this.currentFrame = 0;
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`${steps} frames de défilement générées !`, 'ok');
  }

  generatePulseFrames() {
    const base = new Uint8ClampedArray(this.frames[this.currentFrame]);
    const factors = [0.25, 0.5, 0.75, 1.0, 1.0, 0.75, 0.5, 0.25];
    this.frames = factors.map((f) => {
      const buf = new Uint8ClampedArray(base.length);
      for (let i = 0; i < base.length; i++) buf[i] = Math.round(base[i] * f);
      return buf;
    });
    this.currentFrame = 0;
    this.renderEditor();
    this.renderTimeline();
    this.app.toast('8 frames de pulsation générées !', 'ok');
  }

  /* ---- Built-in Pixel Art Templates ---- */
  loadTemplate(name) {
    const w = this.width, h = this.height;
    const mk = () => this._emptyFrame(w, h);
    const putScaled = (buf, grid, palette) => {
      const gh = grid.length, gw = grid[0].length;
      const sx = w / gw, sy = h / gh;
      for (let y = 0; y < h; y++) {
        const gy = Math.min(gh - 1, Math.floor(y / sy));
        for (let x = 0; x < w; x++) {
          const gx = Math.min(gw - 1, Math.floor(x / sx));
          const ch = grid[gy][gx];
          const col = palette[ch];
          if (col) this._setPixelRaw(buf, x, y, col);
        }
      }
    };

    if (name === 'heart') {
      const f1 = mk(), f2 = mk(), f3 = mk();
      const big = [
        '........',
        '.RR..RR.',
        'RRRRRRRR',
        'RRRRRRRR',
        '.RRRRRR.',
        '..RRRR..',
        '...RR...',
        '........',
      ];
      const small = [
        '........',
        '........',
        '..R..R..',
        '.RRRRRR.',
        '..RRRR..',
        '...RR...',
        '........',
        '........',
      ];
      putScaled(f1, small, { R: [180, 15, 55] });
      putScaled(f2, big, { R: [255, 25, 85] });
      putScaled(f3, big, { R: [255, 110, 160] });
      this.frames = [f1, f2, f3, f2];
      document.getElementById('anim-name').value = 'Cœur Battant';
      this.fps = 6;
    } else if (name === 'invader') {
      const f1 = mk(), f2 = mk();
      const g1 = [
        '..G.....G..',
        '...G...G...',
        '..GGGGGGG..',
        '.GG.GGG.GG.',
        'GGGGGGGGGGG',
        'G.GGGGGGG.G',
        'G.G.....G.G',
        '...GG.GG...',
      ];
      const g2 = [
        '..G.....G..',
        'G..G...G..G',
        'G.GGGGGGG.G',
        'GGG.GGG.GGG',
        'GGGGGGGGGGG',
        '.GGGGGGGGG.',
        '..G.....G..',
        '.G.......G.',
      ];
      putScaled(f1, g1, { G: [34, 211, 238] });
      putScaled(f2, g2, { G: [139, 92, 246] });
      this.frames = [f1, f2];
      document.getElementById('anim-name').value = 'Space Invader';
      this.fps = 4;
    } else if (name === 'star') {
      const cols = [[250, 204, 21], [255, 255, 255], [6, 182, 212], [236, 72, 153]];
      this.frames = cols.map((col, idx) => {
        const f = mk();
        const cx = Math.floor(w / 2), cy = Math.floor(h / 2);
        const r = Math.max(2, Math.floor(Math.min(w, h) * (idx % 2 === 0 ? 0.42 : 0.28)));
        this._drawLine(f, cx - r, cy, cx + r, cy, col, false);
        this._drawLine(f, cx, cy - r, cx, cy + r, col, false);
        const d = Math.round(r * 0.65);
        this._drawLine(f, cx - d, cy - d, cx + d, cy + d, col, false);
        this._drawLine(f, cx - d, cy + d, cx + d, cy - d, col, false);
        return f;
      });
      document.getElementById('anim-name').value = 'Étoile Scintillante';
      this.fps = 6;
    } else if (name === 'eq') {
      this.frames = Array.from({ length: 6 }, (_, fi) => {
        const f = mk();
        const bars = Math.min(8, w);
        const bw = Math.max(1, Math.floor(w / bars));
        for (let b = 0; b < bars; b++) {
          const level = 0.25 + 0.7 * Math.abs(Math.sin(fi * 0.9 + b * 0.8));
          const bh = Math.max(1, Math.round(level * h));
          for (let y = h - bh; y < h; y++) {
            const ratio = (h - y) / h;
            const rgb = ratio > 0.75 ? [239, 68, 68] : ratio > 0.45 ? [245, 158, 11] : [34, 197, 94];
            for (let x = b * bw; x < Math.min(w, (b + 1) * bw - (bw > 2 ? 1 : 0)); x++) {
              this._setPixelRaw(f, x, y, rgb);
            }
          }
        }
        return f;
      });
      document.getElementById('anim-name').value = 'Égaliseur Néon';
      this.fps = 10;
    }

    this.currentId = '';
    this.currentFrame = 0;
    document.getElementById('anim-fps').value = this.fps;
    document.getElementById('val-anim-fps').textContent = `${this.fps} FPS`;
    this.renderEditor();
    this.renderTimeline();
    this.app.toast('Modèle chargé dans le Studio !', 'ok');
  }

  /* ---- Undo / Redo ---- */
  _pushUndo() {
    this.undoStack.push({
      frameIdx: this.currentFrame,
      data: new Uint8ClampedArray(this.frames[this.currentFrame]),
    });
    if (this.undoStack.length > 30) this.undoStack.shift();
    this.redoStack = [];
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push({
      frameIdx: this.currentFrame,
      data: new Uint8ClampedArray(this.frames[this.currentFrame]),
    });
    if (prev.frameIdx < this.frames.length) {
      this.currentFrame = prev.frameIdx;
      this.frames[this.currentFrame] = prev.data;
    }
    this.renderEditor();
    this.renderTimeline();
  }

  redo() {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push({
      frameIdx: this.currentFrame,
      data: new Uint8ClampedArray(this.frames[this.currentFrame]),
    });
    if (next.frameIdx < this.frames.length) {
      this.currentFrame = next.frameIdx;
      this.frames[this.currentFrame] = next.data;
    }
    this.renderEditor();
    this.renderTimeline();
  }

  /* ---- Editor & Timeline Rendering ---- */
  renderEditor() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const cellW = cw / this.width;
    const cellH = ch / this.height;

    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, cw, ch);

    // Onion skin (previous frame at 28% opacity)
    if (this.onionSkin && this.currentFrame > 0 && !this.playing) {
      const prev = this.frames[this.currentFrame - 1];
      for (let y = 0; y < this.height; y++) {
        for (let x = 0; x < this.width; x++) {
          const o = (y * this.width + x) * 3;
          if (prev[o] + prev[o + 1] + prev[o + 2] > 5) {
            ctx.fillStyle = `rgba(${prev[o]},${prev[o + 1]},${prev[o + 2]},0.28)`;
            ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH));
          }
        }
      }
    }

    // Active frame (plus live shape preview if dragging line/rect/circle)
    let buf = this.frames[this.currentFrame];
    if (this.isDrawing && (this.tool === 'line' || this.tool === 'rect' || this.tool === 'circle')) {
      buf = new Uint8ClampedArray(buf);
      const col = hexToRgb(this.color);
      if (this.tool === 'line') this._drawLine(buf, this.startPt.x, this.startPt.y, this.previewPt.x, this.previewPt.y, col, false);
      if (this.tool === 'rect') this._drawRect(buf, this.startPt.x, this.startPt.y, this.previewPt.x, this.previewPt.y, col);
      if (this.tool === 'circle') this._drawCircle(buf, this.startPt.x, this.startPt.y, this.previewPt.x, this.previewPt.y, col);
    }

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const o = (y * this.width + x) * 3;
        if (buf[o] + buf[o + 1] + buf[o + 2] > 0) {
          ctx.fillStyle = `rgb(${buf[o]},${buf[o + 1]},${buf[o + 2]})`;
          ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH));
        }
      }
    }

    // Subtle pixel grid
    if (cellW >= 6 && cellH >= 6) {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= this.width; x++) {
        ctx.beginPath(); ctx.moveTo(x * cellW, 0); ctx.lineTo(x * cellW, ch); ctx.stroke();
      }
      for (let y = 0; y <= this.height; y++) {
        ctx.beginPath(); ctx.moveTo(0, y * cellH); ctx.lineTo(cw, y * cellH); ctx.stroke();
      }
    }

    // Mirror guides
    if (this.mirrorX) {
      ctx.strokeStyle = 'rgba(6,182,212,0.5)';
      ctx.beginPath(); ctx.moveTo(cw / 2, 0); ctx.lineTo(cw / 2, ch); ctx.stroke();
    }
    if (this.mirrorY) {
      ctx.strokeStyle = 'rgba(236,72,153,0.5)';
      ctx.beginPath(); ctx.moveTo(0, ch / 2); ctx.lineTo(cw, ch / 2); ctx.stroke();
    }
  }

  renderTimeline() {
    this.timelineEl.innerHTML = '';
    this.frames.forEach((frame, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `frame-thumb ${idx === this.currentFrame ? 'active' : ''}`;
      card.dataset.frameIdx = String(idx);

      const c = document.createElement('canvas');
      c.width = this.width;
      c.height = this.height;
      const cctx = c.getContext('2d');
      const img = cctx.createImageData(this.width, this.height);
      for (let i = 0, p = 0; i < frame.length; i += 3, p += 4) {
        img.data[p] = frame[i];
        img.data[p + 1] = frame[i + 1];
        img.data[p + 2] = frame[i + 2];
        img.data[p + 3] = 255;
      }
      cctx.putImageData(img, 0, 0);

      const lbl = document.createElement('span');
      lbl.textContent = `#${idx + 1}`;
      card.append(c, lbl);
      card.addEventListener('click', () => {
        this.currentFrame = idx;
        this.renderEditor();
        this._highlightTimelineActive();
      });
      this.timelineEl.appendChild(card);
    });
    document.getElementById('anim-frame-count').textContent = `${this.frames.length} image(s)`;
    const activeCard = this.timelineEl.querySelector('.frame-thumb.active');
    if (activeCard) {
      const targetLeft = activeCard.offsetLeft - this.timelineEl.clientWidth / 2 + activeCard.clientWidth / 2;
      this.timelineEl.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }

  _highlightTimelineActive() {
    this.timelineEl.querySelectorAll('.frame-thumb').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.frameIdx) === this.currentFrame);
    });
  }

  /* ---- Server Persistence & Autonomous Playback ---- */
  async loadLibrary() {
    try {
      const resp = await fetch('/api/animations');
      this.savedAnimations = await resp.json();
      this.renderLibrary();
    } catch {}
  }

  renderLibrary() {
    if (!this.savedAnimations || this.savedAnimations.length === 0) {
      this.libraryEl.innerHTML = `<div class="muted-sm">Aucune animation sauvegardée. Créez-en une ci-dessus et cliquez sur <strong>Sauvegarder</strong> !</div>`;
      return;
    }
    this.libraryEl.innerHTML = this.savedAnimations.map((a) => `
      <div class="device-row">
        <div class="device-info">
          <div class="device-title"><strong>${escapeHTML(a.name)}</strong><span class="badge">${a.width}×${a.height} • ${a.frames.length}f @ ${a.fps} FPS</span></div>
        </div>
        <div class="device-actions">
          <button class="btn btn-primary btn-sm" data-lib-act="play-server" data-id="${escapeHTML(a.id)}" title="Tourne directement sur le serveur Linux/Docker">▶ Autonome</button>
          <button class="btn btn-soft btn-sm" data-lib-act="edit" data-id="${escapeHTML(a.id)}">Éditer</button>
          <button class="btn btn-danger btn-sm" data-lib-act="delete" data-id="${escapeHTML(a.id)}">✕</button>
        </div>
      </div>
    `).join('');

    this.libraryEl.querySelectorAll('button[data-lib-act]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleLibraryAction(btn.dataset));
    });
  }

  async _handleLibraryAction({ libAct, id }) {
    const anim = this.savedAnimations.find((a) => a.id === id);
    if (!anim) return;
    if (libAct === 'play-server') {
      this.app.stopStream();
      await fetch(`/api/animation/play/${encodeURIComponent(id)}`, { method: 'POST' });
      this.app.toast(`Animation "${anim.name}" lancée en mode serveur autonome !`, 'ok');
    } else if (libAct === 'edit') {
      this.currentId = anim.id;
      document.getElementById('anim-name').value = anim.name;
      this.width = anim.width;
      this.height = anim.height;
      this.liveCanvas.width = anim.width;
      this.liveCanvas.height = anim.height;
      this.fps = anim.fps || 8;
      document.getElementById('anim-fps').value = this.fps;
      document.getElementById('val-anim-fps').textContent = `${this.fps} FPS`;
      this.frames = anim.frames.map((b64) => base64ToUint8(b64));
      this.currentFrame = 0;
      this.renderEditor();
      this.renderTimeline();
      this.app.toast(`Animation "${anim.name}" chargée dans l’éditeur`, 'ok');
    } else if (libAct === 'delete') {
      await fetch(`/api/animations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await this.loadLibrary();
      this.app.toast('Animation supprimée', 'ok');
    }
  }

  async saveToServer() {
    const name = document.getElementById('anim-name').value.trim() || 'Mon Animation';
    const payload = {
      id: this.currentId,
      name,
      width: this.width,
      height: this.height,
      fps: this.fps,
      frames: this.frames.map((f) => uint8ToBase64(f)),
    };
    const resp = await fetch('/api/animations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      const saved = await resp.json();
      this.currentId = saved.id;
      await this.loadLibrary();
      this.app.toast(`Animation "${name}" sauvegardée sur le serveur !`, 'ok');
    } else {
      this.app.toast('Erreur lors de la sauvegarde', 'err');
    }
  }

  exportGIF() {
    const enc = new MiniGIFEncoder(this.width, this.height, Math.round(100 / Math.max(1, this.fps)));
    const pkt = new Uint8Array(4 + this.width * this.height * 3);
    for (const frame of this.frames) {
      pkt.set(frame, 4);
      enc.addFrameFromPacket(pkt);
    }
    const blob = enc.finish();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(document.getElementById('anim-name').value || 'animation').replace(/\s+/g, '_')}.gif`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.app.toast('GIF animé exporté !', 'ok');
  }
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}
function uint8ToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8ClampedArray(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function escapeHTML(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}
