// Interactive Multi-Frame Pixel Art Animation Studio (xLights-inspired, ultra-intuitive)
import { MiniGIFEncoder } from './gif-encoder.js';
import { AnimatedImagePlayer } from './gif-decoder.js';
import { generateTemplate } from './templates.js';
import { buildAdventurerStoryboard } from './storyboard-demo.js';
import { confirmDialog } from './ui.js';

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
    this.fillShape = false;
    this.onionSkin = true;
    this.showGrid = true;
    this.dirty = false;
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
    this.relaySteps = [];
    this._bindEvents();
    this._bindRelayEvents();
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
    document.getElementById('anim-fill-shape')?.addEventListener('change', (e) => { this.fillShape = e.target.checked; });
    document.getElementById('anim-onion').addEventListener('change', (e) => {
      this.onionSkin = e.target.checked;
      this.renderEditor();
    });
    document.getElementById('anim-show-grid')?.addEventListener('change', (e) => {
      this.showGrid = e.target.checked;
      this.renderEditor();
    });

    // Export / Import Animation JSON + Frame Transforms + Push Offline to WLED Flash
    document.getElementById('btn-anim-export-json')?.addEventListener('click', () => this.exportJSON());
    const jsonIn = document.getElementById('anim-import-json');
    document.getElementById('btn-anim-import-json')?.addEventListener('click', () => jsonIn?.click());
    jsonIn?.addEventListener('change', (e) => {
      if (e.target.files[0]) { this.importJSON(e.target.files[0]); jsonIn.value = ''; }
    });
    document.getElementById('btn-frame-rot90')?.addEventListener('click', () => {
      this._pushUndo();
      this.frames[this.currentFrame] = this._rotate90(this.frames[this.currentFrame]);
      this.renderEditor(); this.renderTimeline();
    });
    document.getElementById('btn-frame-fliph')?.addEventListener('click', () => {
      this._pushUndo();
      const src = this.frames[this.currentFrame];
      const out = this._emptyFrame();
      for (let y = 0; y < this.height; y++) {
        for (let x = 0; x < this.width; x++) {
          const s = (y * this.width + x) * 3;
          const d = (y * this.width + (this.width - 1 - x)) * 3;
          out[d] = src[s]; out[d + 1] = src[s + 1]; out[d + 2] = src[s + 2];
        }
      }
      this.frames[this.currentFrame] = out;
      this.renderEditor(); this.renderTimeline();
    });
    document.getElementById('btn-frame-invert')?.addEventListener('click', () => {
      this._pushUndo();
      const buf = this.frames[this.currentFrame];
      for (let i = 0; i < buf.length; i++) buf[i] = 255 - buf[i];
      this.renderEditor(); this.renderTimeline();
    });
    document.getElementById('btn-anim-push-wled')?.addEventListener('click', () => this.pushOfflineToWLED());
    document.getElementById('btn-anim-clean-slot')?.addEventListener('click', () => this.cleanWLEDSlot());
    const mediaIn = document.getElementById('anim-import-media');
    document.getElementById('btn-anim-import-media')?.addEventListener('click', () => mediaIn?.click());
    mediaIn?.addEventListener('change', (e) => {
      if (e.target.files[0]) { this.importMediaToFrames(e.target.files[0]); mediaIn.value = ''; }
    });
    document.getElementById('btn-anim-apply-bg')?.addEventListener('click', () => this.applyCurrentAsBackground());
    document.getElementById('btn-anim-morph')?.addEventListener('click', () => this.morphToNextFrame());
    document.getElementById('btn-anim-capture-fx')?.addEventListener('click', () => this.captureServerEffectToFrames());
    document.getElementById('btn-anim-compose')?.addEventListener('click', () => this.composeScene());
    document.getElementById('btn-anim-export-sheet')?.addEventListener('click', () => this.exportSpriteSheet());
    document.getElementById('btn-anim-export-cpp')?.addEventListener('click', () => this.exportCPP());
    const sheetIn = document.getElementById('anim-import-sheet');
    document.getElementById('btn-anim-import-sheet')?.addEventListener('click', () => sheetIn?.click());
    sheetIn?.addEventListener('change', (e) => {
      if (e.target.files[0]) { this.importSpriteSheet(e.target.files[0]); sheetIn.value = ''; }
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
    document.getElementById('btn-frame-del').addEventListener('click', async () => {
      if (this.frames.length <= 1) {
        const ok = await confirmDialog({
          title: 'Effacer le canvas ?',
          message: 'Tous les pixels de cette unique image seront effacés.',
          confirmText: 'Effacer',
          danger: true,
        });
        if (!ok) return;
        this.frames[0].fill(0);
      } else {
        this.frames.splice(this.currentFrame, 1);
        this.currentFrame = Math.max(0, Math.min(this.currentFrame, this.frames.length - 1));
      }
      this.renderEditor();
      this.renderTimeline();
    });

    // Auto-Animation generator from current frame (8 styles)
    document.getElementById('btn-auto-anim').addEventListener('click', () => {
      const style = document.getElementById('auto-anim-style').value;
      this.autoAnimateFromCurrentFrame(style);
    });

    // Import Image or Animated GIF -> Editable Pixel Art Frames
    const importInput = document.getElementById('anim-import-file');
    document.getElementById('btn-anim-import')?.addEventListener('click', () => importInput?.click());
    importInput.addEventListener('change', (e) => {
      if (e.target.files[0]) {
        this.importMediaToFrames(e.target.files[0]);
        importInput.value = '';
      }
    });

    // Generate Scrolling Pixel Art Text Frames
    document.getElementById('btn-anim-gen-text').addEventListener('click', () => {
      const txt = document.getElementById('anim-text-input').value.trim();
      if (!txt) return this.app.toast('Entrez un texte à convertir en frames', 'err');
      this.generateTextFrames(txt, this.color);
    });

    // Keyboard shortcuts when Studio Animation tab is active
    window.addEventListener('keydown', (e) => {
      const view = document.getElementById('view-studio');
      if (!view || !view.classList.contains('active')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
      } else if (e.code === 'Space') {
        e.preventDefault();
        document.getElementById('btn-anim-play').click();
      } else if (e.key === 'ArrowLeft' && this.frames.length > 1) {
        e.preventDefault();
        this.currentFrame = (this.currentFrame - 1 + this.frames.length) % this.frames.length;
        this.renderEditor();
        this._highlightTimelineActive();
      } else if (e.key === 'ArrowRight' && this.frames.length > 1) {
        e.preventDefault();
        this.currentFrame = (this.currentFrame + 1) % this.frames.length;
        this.renderEditor();
        this._highlightTimelineActive();
      } else if (e.key.toLowerCase() === 'b') {
        document.querySelector('[data-anim-tool="brush"]')?.click();
      } else if (e.key.toLowerCase() === 'e') {
        document.querySelector('[data-anim-tool="eraser"]')?.click();
      } else if (e.key.toLowerCase() === 'g') {
        document.querySelector('[data-anim-tool="fill"]')?.click();
      }
    });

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

    document.getElementById('btn-anim-send-server')?.addEventListener('click', () => this.saveAndPlayOnServer());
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
    if (this.fillShape) {
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) this._setPixelSym(buf, x, y, rgb);
      }
      return;
    }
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
    if (this.fillShape) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy <= r * r) this._setPixelSym(buf, x0 + dx, y0 + dy, rgb);
        }
      }
      return;
    }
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

  /* ---- One-Click Auto-Animation Generator from a Single Frame ---- */
  autoAnimateFromCurrentFrame(style) {
    const base = new Uint8ClampedArray(this.frames[this.currentFrame]);
    const w = this.width, h = this.height;
    let generated = [];
    let label = '';

    switch (style) {
      case 'scroll-x': {
        const steps = Math.min(24, Math.max(8, w));
        for (let i = 0; i < steps; i++) {
          const dx = Math.round((i / steps) * w);
          generated.push(this._shiftFrame(base, dx, 0));
        }
        label = 'Défilement horizontal';
        break;
      }

      case 'scroll-y': {
        const steps = Math.min(24, Math.max(8, h));
        for (let i = 0; i < steps; i++) {
          const dy = -Math.round((i / steps) * h);
          generated.push(this._shiftFrame(base, 0, dy));
        }
        label = 'Défilement vertical';
        break;
      }

      case 'pulse': {
        const steps = 12;
        for (let i = 0; i < steps; i++) {
          const f = 0.22 + 0.78 * (0.5 - 0.5 * Math.cos((i / steps) * Math.PI * 2));
          const buf = new Uint8ClampedArray(base.length);
          for (let j = 0; j < base.length; j++) buf[j] = Math.round(base[j] * f);
          generated.push(buf);
        }
        label = 'Pulsation / Respiration';
        break;
      }

      case 'hue-cycle': {
        const steps = 16;
        for (let i = 0; i < steps; i++) {
          const hueShift = i / steps;
          const buf = new Uint8ClampedArray(base.length);
          for (let p = 0; p < base.length; p += 3) {
            const r = base[p], g = base[p + 1], b = base[p + 2];
            if (r + g + b < 6) continue;
            const [hu, s, v] = rgbToHsv(r, g, b);
            const [nr, ng, nb] = hsvToRgb((hu + hueShift) % 1, Math.max(s, 0.85), v);
            buf[p] = nr; buf[p + 1] = ng; buf[p + 2] = nb;
          }
          generated.push(buf);
        }
        label = 'Cycle Arc-en-Ciel';
        break;
      }

      case 'bounce': {
        const steps = 12;
        const amp = Math.max(1, Math.min(4, Math.floor(h * 0.16)));
        for (let i = 0; i < steps; i++) {
          const dy = Math.round(Math.sin((i / steps) * Math.PI * 2) * amp);
          generated.push(this._shiftFrameClamp(base, 0, dy));
        }
        label = 'Flottement / Rebond';
        break;
      }

      case 'sparkle': {
        const steps = 12;
        for (let i = 0; i < steps; i++) {
          const buf = new Uint8ClampedArray(base);
          for (let p = 0; p < buf.length; p += 3) {
            if (buf[p] + buf[p + 1] + buf[p + 2] > 20) {
              const rnd = Math.random();
              if (rnd < 0.10) {
                buf[p] = 255; buf[p + 1] = 255; buf[p + 2] = 255;
              } else if (rnd < 0.25) {
                buf[p] = Math.round(buf[p] * 0.5);
                buf[p + 1] = Math.round(buf[p + 1] * 0.5);
                buf[p + 2] = Math.round(buf[p + 2] * 0.5);
              }
            }
          }
          generated.push(buf);
        }
        label = 'Scintillement';
        break;
      }

      case 'rotate': {
        let cur = base;
        for (let i = 0; i < 4; i++) {
          generated.push(new Uint8ClampedArray(cur));
          cur = this._rotate90(cur);
        }
        label = 'Rotation 90°';
        break;
      }

      case 'glitch': {
        const steps = 12;
        for (let i = 0; i < steps; i++) {
          const buf = new Uint8ClampedArray(base);
          if (i % 3 === 1 || i === 10) {
            const sliceY = Math.floor(Math.random() * h);
            const sliceH = Math.max(1, Math.floor(h * 0.2));
            const shift = (Math.random() < 0.5 ? -1 : 1) * Math.max(1, Math.floor(w * 0.12));
            for (let y = sliceY; y < Math.min(h, sliceY + sliceH); y++) {
              for (let x = 0; x < w; x++) {
                const sx = (x - shift + w) % w;
                const src = (y * w + sx) * 3;
                const dst = (y * w + x) * 3;
                buf[dst] = base[src];
                buf[dst + 1] = base[(y * w + x) * 3 + 1];
                buf[dst + 2] = base[(y * w + ((sx + 1) % w)) * 3 + 2];
              }
            }
          }
          generated.push(buf);
        }
        label = 'Glitch Néon';
        break;
      }
    }

    if (generated.length === 0) return;
    this.frames = generated;
    this.currentFrame = 0;
    this.playing = true;
    this.lastStepAt = performance.now();
    this._updatePlayBtn();
    this._ensurePlaybackTicker();
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`Auto-Animation "${label}" générée (${generated.length} frames) !`, 'ok');
  }

  _shiftFrameClamp(buf, dx, dy) {
    const out = this._emptyFrame();
    for (let y = 0; y < this.height; y++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.height) continue;
      for (let x = 0; x < this.width; x++) {
        const nx = x + dx;
        if (nx < 0 || nx >= this.width) continue;
        const src = (y * this.width + x) * 3;
        const dst = (ny * this.width + nx) * 3;
        out[dst] = buf[src];
        out[dst + 1] = buf[src + 1];
        out[dst + 2] = buf[src + 2];
      }
    }
    return out;
  }

  _rotate90(buf) {
    const out = this._emptyFrame();
    const w = this.width, h = this.height;
    const cx = (w - 1) / 2, cy = (h - 1) / 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const rx = Math.round(cx - (y - cy));
        const ry = Math.round(cy + (x - cx));
        if (rx >= 0 && ry >= 0 && rx < w && ry < h) {
          const src = (y * w + x) * 3;
          const dst = (ry * w + rx) * 3;
          out[dst] = buf[src];
          out[dst + 1] = buf[src + 1];
          out[dst + 2] = buf[src + 2];
        }
      }
    }
    return out;
  }

  /* ---- Built-in Pixel Art Templates ---- */
  loadTemplate(name) {
    const tpl = generateTemplate(name, this.width, this.height);
    this.frames = tpl.frames;
    this.fps = tpl.fps;
    this.currentId = '';
    this.currentFrame = 0;
    document.getElementById('anim-name').value = tpl.name;
    document.getElementById('anim-fps').value = this.fps;
    document.getElementById('val-anim-fps').textContent = `${this.fps} FPS`;
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`Modèle "${tpl.name}" chargé (${tpl.frames.length} frames) !`, 'ok');
  }

  /* ---- Import Image / Animated GIF -> Editable Pixel Art Frames ---- */
  async importMediaToFrames(file) {
    const tmp = document.createElement('canvas');
    tmp.width = this.width;
    tmp.height = this.height;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });

    const extractRGB = (source) => {
      tctx.fillStyle = '#000000';
      tctx.fillRect(0, 0, this.width, this.height);
      const sw = source.naturalWidth || source.width;
      const sh = source.naturalHeight || source.height;
      const scale = Math.min(this.width / sw, this.height / sh);
      const dw = sw * scale, dh = sh * scale;
      tctx.imageSmoothingEnabled = true;
      tctx.drawImage(source, (this.width - dw) / 2, (this.height - dh) / 2, dw, dh);
      const rgba = tctx.getImageData(0, 0, this.width, this.height).data;
      const rgb = new Uint8ClampedArray(this.width * this.height * 3);
      for (let i = 0, p = 0; i < rgba.length; i += 4, p += 3) {
        rgb[p] = rgba[i]; rgb[p + 1] = rgba[i + 1]; rgb[p + 2] = rgba[i + 2];
      }
      return rgb;
    };

    try {
      if (file.type === 'image/gif' || file.type === 'image/webp') {
        const player = new AnimatedImagePlayer();
        const isAnim = await player.loadFile(file);
        if (isAnim && player.frames.length > 1) {
          const maxF = Math.min(player.frames.length, 60);
          this.frames = [];
          for (let i = 0; i < maxF; i++) {
            this.frames.push(extractRGB(player.frames[i].canvas));
          }
          const avgMs = player.frames[0].durationMs || 100;
          this.fps = Math.max(2, Math.min(25, Math.round(1000 / avgMs)));
          document.getElementById('anim-fps').value = this.fps;
          document.getElementById('val-anim-fps').textContent = `${this.fps} FPS`;
          document.getElementById('anim-name').value = file.name.replace(/\.[^.]+$/, '');
          this.currentId = '';
          this.currentFrame = 0;
          this.renderEditor();
          this.renderTimeline();
          this.app.toast(`GIF importé : ${this.frames.length} frames éditables !`, 'ok');
          return;
        }
      }

      // Static image -> current frame
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      this._pushUndo();
      this.frames[this.currentFrame] = extractRGB(img);
      URL.revokeObjectURL(url);
      this.renderEditor();
      this.renderTimeline();
      this.app.toast(`Image importée dans la frame #${this.currentFrame + 1}`, 'ok');
    } catch {
      this.app.toast('Impossible d’importer ce fichier image/GIF', 'err');
    }
  }

  /* ---- Convert Text into Editable Scrolling Pixel Art Frames ---- */
  generateTextFrames(text, colorHex) {
    const tmp = document.createElement('canvas');
    tmp.width = this.width;
    tmp.height = this.height;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });
    const fontSize = Math.max(7, Math.min(this.height - 2, Math.round(this.height * 0.62)));
    tctx.font = `bold ${fontSize}px monospace`;
    const textW = Math.ceil(tctx.measureText(text).width);
    const totalScroll = this.width + textW + 2;
    const maxFrames = 48;
    const step = Math.max(1, totalScroll / maxFrames);
    const count = Math.min(maxFrames, Math.ceil(totalScroll / step));

    const generated = [];
    for (let i = 0; i < count; i++) {
      tctx.fillStyle = '#000000';
      tctx.fillRect(0, 0, this.width, this.height);
      tctx.font = `bold ${fontSize}px monospace`;
      tctx.textBaseline = 'middle';
      tctx.fillStyle = colorHex || '#06b6d4';
      const x = Math.round(this.width - i * step);
      tctx.fillText(text, x, Math.round(this.height / 2));

      const rgba = tctx.getImageData(0, 0, this.width, this.height).data;
      const rgb = new Uint8ClampedArray(this.width * this.height * 3);
      for (let j = 0, p = 0; j < rgba.length; j += 4, p += 3) {
        rgb[p] = rgba[j]; rgb[p + 1] = rgba[j + 1]; rgb[p + 2] = rgba[j + 2];
      }
      generated.push(rgb);
    }

    this.frames = generated;
    this.currentFrame = 0;
    this.fps = 12;
    document.getElementById('anim-fps').value = 12;
    document.getElementById('val-anim-fps').textContent = '12 FPS';
    document.getElementById('anim-name').value = text.slice(0, 20);
    this.playing = true;
    this._updatePlayBtn();
    this._ensurePlaybackTicker();
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`Texte converti en ${generated.length} frames Pixel Art !`, 'ok');
  }

  /* ---- Undo / Redo ---- */
  _pushUndo() {
    this.undoStack.push({
      frameIdx: this.currentFrame,
      data: new Uint8ClampedArray(this.frames[this.currentFrame]),
    });
    if (this.undoStack.length > 30) this.undoStack.shift();
    this.redoStack = [];
    this._setDirty(true);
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

  _setDirty(flag) {
    this.dirty = flag;
    const badge = document.getElementById('anim-dirty-badge');
    if (badge) badge.classList.toggle('hidden', !flag);
  }

  _updateMetaBadge() {
    const el = document.getElementById('anim-status-meta');
    if (el) el.textContent = `${this.width}×${this.height} • ${this.frames.length} img • ${this.fps} FPS`;
  }

  /* ---- Editor & Timeline Rendering ---- */
  renderEditor() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const cellW = cw / this.width;
    const cellH = ch / this.height;
    this._updateMetaBadge();

    // Subtle dark checkerboard on empty cells so pixel boundaries are immediately visible!
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, cw, ch);
    if (this.showGrid && cellW >= 4 && cellH >= 4) {
      ctx.fillStyle = '#111827';
      for (let y = 0; y < this.height; y++) {
        for (let x = 0; x < this.width; x++) {
          if ((x + y) % 2 === 1) {
            ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH));
          }
        }
      }
    }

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
        } else if (cellW >= 7 && cellH >= 7) {
          // High-visibility OFF LED bead inside every empty pixel cell
          const cx = (x + 0.5) * cellW;
          const cy = (y + 0.5) * cellH;
          const rad = Math.min(cellW, cellH) * 0.28;
          ctx.fillStyle = 'rgba(148,163,184,0.34)';
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(226,232,240,0.28)';
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      }
    }

    // Crisp visible pixel grid + major 4px/8px quadrant guides + outer canvas border
    if (this.showGrid && cellW >= 4 && cellH >= 4) {
      const majorStep = this.width <= 12 ? 4 : 8;
      for (let x = 1; x < this.width; x++) {
        const isMajor = x % majorStep === 0;
        ctx.strokeStyle = isMajor ? 'rgba(148, 163, 184, 0.48)' : 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = isMajor ? 1.25 : 1;
        const px = Math.round(x * cellW) + 0.5;
        ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, ch); ctx.stroke();
      }
      for (let y = 1; y < this.height; y++) {
        const isMajor = y % majorStep === 0;
        ctx.strokeStyle = isMajor ? 'rgba(148, 163, 184, 0.48)' : 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = isMajor ? 1.25 : 1;
        const py = Math.round(y * cellH) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(cw, py); ctx.stroke();
      }
    }
    // Crisp outer boundary border so drawing limits are unmistakable
    ctx.strokeStyle = 'rgba(124, 108, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, cw - 2, ch - 2);

    // Mirror guides
    if (this.mirrorX) {
      ctx.strokeStyle = 'rgba(6,182,212,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cw / 2, 0); ctx.lineTo(cw / 2, ch); ctx.stroke();
    }
    if (this.mirrorY) {
      ctx.strokeStyle = 'rgba(236,72,153,0.75)';
      ctx.lineWidth = 1.5;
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
      const resp = await fetch('api/animations');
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
        <div class="row-gap">
          <canvas class="lib-thumb" data-lib-thumb="${escapeHTML(a.id)}" width="${a.width}" height="${a.height}"></canvas>
          <div class="device-info">
            <div class="device-title"><strong>${escapeHTML(a.name)}</strong><span class="badge">${a.width}×${a.height} • ${a.frames.length}f @ ${a.fps} FPS</span></div>
          </div>
        </div>
        <div class="device-actions">
          <button class="btn btn-primary btn-sm" data-lib-act="play-server" data-id="${escapeHTML(a.id)}" title="Tourne sur la cible sélectionnée (même navigateur fermé)">▶ Autonome</button>
          <button class="btn btn-soft btn-sm" data-lib-act="relay" data-id="${escapeHTML(a.id)}" title="Fait traverser l'animation de panneau en panneau">🌉 Traversée</button>
          <button class="btn btn-soft btn-sm" data-lib-act="webhook" data-id="${escapeHTML(a.id)}" title="Copier l'URL Webhook (NFC / Siri / Stream Deck)">🔗</button>
          <button class="btn btn-soft btn-sm" data-lib-act="edit" data-id="${escapeHTML(a.id)}">Éditer</button>
          <button class="btn btn-danger btn-sm" data-lib-act="delete" data-id="${escapeHTML(a.id)}">✕</button>
        </div>
      </div>
    `).join('');

    // Render live preview thumbnail of frame #1 for each saved animation
    this.savedAnimations.forEach((a) => {
      if (!a.frames || !a.frames[0]) return;
      const c = this.libraryEl.querySelector(`canvas[data-lib-thumb="${CSS.escape(a.id)}"]`);
      if (!c) return;
      const ctx = c.getContext('2d');
      const rgb = base64ToUint8(a.frames[0]);
      const img = ctx.createImageData(a.width, a.height);
      for (let i = 0, p = 0; i < rgb.length && p < img.data.length; i += 3, p += 4) {
        img.data[p] = rgb[i]; img.data[p + 1] = rgb[i + 1]; img.data[p + 2] = rgb[i + 2]; img.data[p + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    });

    this.refreshRelaySelectors();

    this.libraryEl.querySelectorAll('button[data-lib-act]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleLibraryAction(btn.dataset));
    });
  }

  async _handleLibraryAction({ libAct, id }) {
    const anim = this.savedAnimations.find((a) => a.id === id);
    if (!anim) return;
    if (libAct === 'play-server') {
      this.app.stopStream();
      const t = encodeURIComponent(this.app.targetDevice || 'all');
      await fetch(`api/animation/play/${encodeURIComponent(id)}?target=${t}`, { method: 'POST' });
      this.app.toast(`Animation "${anim.name}" lancée en mode autonome !`, 'ok');
    } else if (libAct === 'relay') {
      this.app.stopStream();
      await fetch(`api/animation/relay/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gap: 2, speed: 1.0 }),
      });
      this.app.toast(`🌉 Traversée multi-matrices lancée pour "${anim.name}" !`, 'ok');
    } else if (libAct === 'webhook') {
      const url = `${location.origin}/api/animation/play/${encodeURIComponent(id)}`;
      navigator.clipboard?.writeText(`curl -X POST "${url}"`).catch(() => {});
      this.app.toast(`Webhook copié : POST ${url}`, 'ok');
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
      document.querySelector('[data-subtab="cr-editor"]')?.click();
      this.app.toast(`Animation "${anim.name}" chargée dans l’éditeur`, 'ok');
    } else if (libAct === 'delete') {
      const ok = await confirmDialog({
        title: 'Supprimer cette animation ?',
        message: 'Cette animation sera définitivement retirée de votre bibliothèque.',
        confirmText: 'Supprimer',
        danger: true,
      });
      if (!ok) return;
      await fetch(`api/animations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await this.loadLibrary();
      this.app.toast('Animation supprimée', 'ok');
    }
  }

  async saveAndPlayOnServer() {
    const saved = await this.saveToServer(true);
    if (!saved || !saved.id) return;
    this.app.stopStream();
    const t = encodeURIComponent(this.app.targetDevice || 'all');
    const resp = await fetch(`api/animation/play/${encodeURIComponent(saved.id)}?target=${t}`, { method: 'POST' });
    if (resp.ok) {
      this.app.serverRunning = true;
      this.app._updateStreamButton();
      this.app.toast(`🚀 "${saved.name}" tourne maintenant sur le serveur (vous pouvez fermer cette page) !`, 'ok');
    }
  }

  async saveToServer(silent = false) {
    const name = document.getElementById('anim-name').value.trim() || 'Mon Animation';
    const payload = {
      id: this.currentId,
      name,
      width: this.width,
      height: this.height,
      fps: this.fps,
      frames: this.frames.map((f) => uint8ToBase64(f)),
    };
    const resp = await fetch('api/animations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      const saved = await resp.json();
      this.currentId = saved.id;
      this._setDirty(false);
      await this.loadLibrary();
      if (!silent) this.app.toast(`Animation "${name}" sauvegardée sur le serveur !`, 'ok');
      return saved;
    } else {
      this.app.toast('Erreur lors de la sauvegarde', 'err');
      return null;
    }
  }

  /* ---- Customizable Multi-Matrix Directional Relay Path Builder ---- */
  _bindRelayEvents() {
    document.getElementById('relay-speed')?.addEventListener('input', (e) => {
      document.getElementById('val-relay-speed').textContent = `${(Number(e.target.value) / 100).toFixed(1)}×`;
    });
    document.getElementById('btn-relay-add-step')?.addEventListener('click', () => {
      const deviceId = document.getElementById('relay-step-device').value;
      const direction = document.getElementById('relay-step-dir').value;
      const animationId = document.getElementById('relay-step-anim')?.value || '';
      const startFrame = Number(document.getElementById('relay-step-start')?.value) || 0;
      const endFrame = Number(document.getElementById('relay-step-end')?.value) || 0;
      const keepLastFrame = Boolean(document.getElementById('relay-step-keep')?.checked);
      const gap = Math.max(0, Number(document.getElementById('relay-step-gap').value) || 0);
      if (!deviceId) return this.app.toast('Ajoutez d’abord un contrôleur WLED', 'err');
      this.relaySteps.push({ deviceId, animationId, startFrame, endFrame, direction, gap, keepLastFrame });
      this.renderRelaySteps();
    });
    document.getElementById('btn-relay-demo')?.addEventListener('click', () => this.createAndRunAdventurerDemo());
    document.getElementById('btn-relay-save')?.addEventListener('click', () => this.saveStoryboard());
    document.getElementById('btn-relay-run')?.addEventListener('click', async () => {
      const animId = document.getElementById('relay-anim-select').value;
      if (!animId) return this.app.toast('Sauvegardez d’abord une animation dans la bibliothèque', 'err');
      const speed = (Number(document.getElementById('relay-speed').value) || 100) / 100;
      this.app.stopStream();
      const resp = await fetch(`api/animation/relay/${encodeURIComponent(animId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speed, steps: this.relaySteps }),
      });
      if (resp.ok) {
        this.app.toast(`🌉 Parcours multi-matrices lancé (${this.relaySteps.length || 'auto'} étape(s)) !`, 'ok');
      }
    });
  }

  refreshRelaySelectors() {
    const animSel = document.getElementById('relay-anim-select');
    const stepAnimSel = document.getElementById('relay-step-anim');
    if (animSel) {
      const prev = animSel.value;
      animSel.innerHTML = this.savedAnimations.length
        ? this.savedAnimations.map((a) => `<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)} (${a.frames.length}f)</option>`).join('')
        : `<option value="">(Sauvegardez une animation)</option>`;
      if (prev && this.savedAnimations.some((a) => a.id === prev)) animSel.value = prev;
    }
    if (stepAnimSel) {
      const prev = stepAnimSel.value;
      stepAnimSel.innerHTML = `<option value="">(Animation principale)</option>` +
        this.savedAnimations.map((a) => `<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)} (${a.frames.length}f)</option>`).join('');
      if (prev && this.savedAnimations.some((a) => a.id === prev)) stepAnimSel.value = prev;
    }
    const devSel = document.getElementById('relay-step-device');
    if (devSel) {
      const devs = this.app.config?.devices || [];
      devSel.innerHTML = devs.length
        ? devs.map((d) => `<option value="${escapeHTML(d.id)}">${escapeHTML(d.name)} (${d.width}×${d.height})</option>`).join('')
        : `<option value="">(Aucun panneau)</option>`;
    }
    this.renderRelaySteps();
    this.renderSavedStoryboards();
  }

  async saveStoryboard() {
    if (this.relaySteps.length === 0) return this.app.toast('Ajoutez au moins une étape avant de sauvegarder', 'err');
    const name = document.getElementById('relay-sb-name')?.value.trim() || 'Mon Storyboard';
    const animationId = document.getElementById('relay-anim-select')?.value || '';
    const speed = (Number(document.getElementById('relay-speed')?.value) || 100) / 100;
    const resp = await fetch('api/storyboards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, animationId, speed, steps: this.relaySteps }),
    });
    if (resp.ok) {
      await this.app.loadConfig();
      this.renderSavedStoryboards();
      this.app.toast(`Storyboard "${name}" sauvegardé (disponible dans Home Assistant) !`, 'ok');
    }
  }

  renderSavedStoryboards() {
    const el = document.getElementById('saved-storyboards-list');
    if (!el) return;
    const list = this.app.config?.storyboards || [];
    if (list.length === 0) {
      el.innerHTML = `<div class="muted-sm">Aucun storyboard sauvegardé.</div>`;
      return;
    }
    el.innerHTML = list.map((sb) => `
      <div class="pl-row">
        <div><strong>🌉 ${escapeHTML(sb.name)}</strong> <span class="badge">${sb.steps.length} étape(s)</span></div>
        <div class="row-gap">
          <button class="btn btn-server btn-sm" data-sb-play="${escapeHTML(sb.id)}">▶ Lancer</button>
          <button class="btn btn-soft btn-sm" data-sb-hook="${escapeHTML(sb.id)}" title="Copier Webhook NFC / Siri">🔗</button>
          <button class="btn btn-danger btn-sm" data-sb-del="${escapeHTML(sb.id)}">✕</button>
        </div>
      </div>
    `).join('');
    el.querySelectorAll('[data-sb-hook]').forEach((b) => b.addEventListener('click', () => {
      const url = `${location.origin}/api/storyboard/play/${encodeURIComponent(b.dataset.sbHook)}`;
      navigator.clipboard?.writeText(`curl -X POST "${url}"`).catch(() => {});
      this.app.toast(`Webhook Storyboard copié : POST ${url}`, 'ok');
    }));
    el.querySelectorAll('[data-sb-play]').forEach((b) => b.addEventListener('click', async () => {
      this.app.stopStream();
      await fetch(`api/storyboard/play/${encodeURIComponent(b.dataset.sbPlay)}`, { method: 'POST' });
      this.app.serverRunning = true;
      this.app._updateStreamButton();
      this.app.toast('🌉 Storyboard lancé sur le serveur !', 'ok');
    }));
    el.querySelectorAll('[data-sb-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Supprimer ce storyboard ?',
        message: 'Les étapes de ce storyboard multi-panneaux seront supprimées.',
        confirmText: 'Supprimer',
        danger: true,
      });
      if (!ok) return;
      await fetch(`api/storyboards/${encodeURIComponent(b.dataset.sbDel)}`, { method: 'DELETE' });
      await this.app.loadConfig();
      this.renderSavedStoryboards();
    }));
  }

  exportJSON() {
    const name = document.getElementById('anim-name').value.trim() || 'animation';
    const data = {
      name,
      width: this.width,
      height: this.height,
      fps: this.fps,
      frames: this.frames.map((f) => uint8ToBase64(f)),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name.replace(/\s+/g, '_')}.wledanim.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.app.toast('Animation exportée en JSON !', 'ok');
  }

  async importJSON(file) {
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed.frames || !Array.isArray(parsed.frames) || !parsed.width || !parsed.height) throw new Error();
      this.width = parsed.width;
      this.height = parsed.height;
      this.liveCanvas.width = parsed.width;
      this.liveCanvas.height = parsed.height;
      this.fps = parsed.fps || 10;
      this.frames = parsed.frames.map((b64) => base64ToUint8(b64));
      this.currentFrame = 0;
      this.currentId = '';
      document.getElementById('anim-name').value = parsed.name || 'Import';
      document.getElementById('anim-fps').value = this.fps;
      document.getElementById('val-anim-fps').textContent = `${this.fps} FPS`;
      this.renderEditor();
      this.renderTimeline();
      this.app.toast(`Animation JSON "${parsed.name}" importée (${this.frames.length} frames) !`, 'ok');
    } catch {
      this.app.toast('Fichier JSON d’animation invalide', 'err');
    }
  }

  renderRelaySteps() {
    const el = document.getElementById('relay-steps-list');
    if (!el) return;
    const dirLabels = {
      play: '🎬 Scène',
      right: '→ G→D',
      left: '← D→G',
      down: '↓ H→B',
      up: '↑ B→H',
    };
    if (this.relaySteps.length === 0) {
      el.innerHTML = `<div class="muted-sm">Créez votre histoire : ex. 1) Panneau 1 (frames #1–12, grimpe la liane) → 2) Panneau 2 (frames #13–28, court sur le pont) → 3) Panneau 3 (frames #29–40).</div>`;
      return;
    }
    const devs = this.app.config?.devices || [];
    el.innerHTML = this.relaySteps.map((st, idx) => {
      const d = devs.find((x) => x.id === st.deviceId);
      const name = d ? d.name : st.deviceId;
      const an = st.animationId ? this.savedAnimations.find((a) => a.id === st.animationId) : null;
      const range = (st.startFrame || st.endFrame) ? ` #${st.startFrame || 1}–${st.endFrame || 'fin'}` : '';
      return `
        <div class="pl-row">
          <div>
            <strong>${idx + 1}. ${escapeHTML(name)}</strong>
            • <span class="badge">${dirLabels[st.direction] || st.direction}${range}</span>
            ${an ? `<span class="mono-sm"> [${escapeHTML(an.name)}]</span>` : ''}
            ${st.keepLastFrame ? `<span class="muted-sm"> • Décor fixe</span>` : ''}
          </div>
          <div class="row-gap">
            <button class="btn btn-ghost btn-sm" data-rstep-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn btn-ghost btn-sm" data-rstep-down="${idx}" ${idx === this.relaySteps.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="btn btn-ghost btn-sm" data-rstep-del="${idx}">✕</button>
          </div>
        </div>
      `;
    }).join('');

    el.querySelectorAll('[data-rstep-up]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.rstepUp);
      if (i > 0) { [this.relaySteps[i - 1], this.relaySteps[i]] = [this.relaySteps[i], this.relaySteps[i - 1]]; this.renderRelaySteps(); }
    }));
    el.querySelectorAll('[data-rstep-down]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.rstepDown);
      if (i < this.relaySteps.length - 1) { [this.relaySteps[i], this.relaySteps[i + 1]] = [this.relaySteps[i + 1], this.relaySteps[i]]; this.renderRelaySteps(); }
    }));
    el.querySelectorAll('[data-rstep-del]').forEach((b) => b.addEventListener('click', () => {
      this.relaySteps.splice(Number(b.dataset.rstepDel), 1);
      this.renderRelaySteps();
    }));
  }

  async createAndRunAdventurerDemo() {
    const devs = (this.app.config?.devices || []).filter((d) => d.enabled !== false);
    const { scenes } = buildAdventurerStoryboard(devs, this.width, this.height);
    const steps = [];
    let firstAnimId = '';

    this.app.toast('🧙‍♂️ Création des 3 scènes de l’Aventurier...', 'ok');
    for (const sc of scenes) {
      const payload = {
        id: `demo-adv-${sc.anim.name.charAt(0)}`,
        name: sc.anim.name,
        width: sc.anim.width,
        height: sc.anim.height,
        fps: sc.anim.fps,
        frames: sc.anim.frames.map((f) => uint8ToBase64(f)),
      };
      const resp = await fetch('api/animations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        const saved = await resp.json();
        if (!firstAnimId) firstAnimId = saved.id;
        steps.push({
          deviceId: sc.device.id,
          animationId: saved.id,
          startFrame: 1,
          endFrame: sc.anim.frames.length,
          direction: 'play',
          gap: 0,
          keepLastFrame: true,
        });
      }
    }

    await this.loadLibrary();
    this.relaySteps = steps;
    this.renderRelaySteps();

    if (firstAnimId && steps.length > 0) {
      this.app.stopStream();
      const resp = await fetch(`api/animation/relay/${encodeURIComponent(firstAnimId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speed: 1.0, steps }),
      });
      if (resp.ok) {
        this.app.serverRunning = true;
        this.app._updateStreamButton();
        this.app.toast('🧙‍♂️ Storyboard "L’Aventurier" lancé sur vos panneaux !', 'ok');
      }
    }
  }

  async pushOfflineToWLED() {
    const devs = this.app.config?.devices || [];
    const dev = devs.find((d) => d.id === this.app.targetDevice) || devs.find((d) => d.enabled && d.host) || devs[0];
    if (!dev || !dev.host) {
      return this.app.toast('Configurez d’abord un contrôleur WLED avec une IP', 'err');
    }
    const slot = Number(document.getElementById('anim-flash-slot')?.value) || 100;
    const rawName = (document.getElementById('anim-name').value.trim() || 'WLED Studio').slice(0, 24);
    const frameToHex = (frame) => {
      const pixels = [];
      for (let i = 0; i < frame.length; i += 3) {
        pixels.push(
          frame[i].toString(16).padStart(2, '0') +
          frame[i + 1].toString(16).padStart(2, '0') +
          frame[i + 2].toString(16).padStart(2, '0')
        );
      }
      return pixels;
    };

    // Stop live/server stream so WLED exits DDP mode and plays the flashed preset immediately
    this.app.stopStream();
    try { await fetch(`api/effect/stop?target=${encodeURIComponent(dev.id)}`, { method: 'POST' }); } catch {}

    if (this.frames.length <= 1) {
      this.app.toast(`📤 Flash de l’image dans ${dev.name} (Preset #${slot})...`, 'ok');
      const resp = await fetch(`api/wled/preset/save?host=${encodeURIComponent(dev.host)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slot, name: rawName, pixels: frameToHex(this.frames[0]) }),
      });
      if (resp.ok) {
        this.app.toast(`📤 Image flashée dans ${dev.name} → onglet Presets (#${slot} "${rawName}") hors-ligne !`, 'ok');
      } else {
        this.app.toast(`Impossible d’écrire dans ${dev.host}`, 'err');
      }
      return;
    }

    // Multi-frame animation -> flash as a native WLED Preset Playlist (works 100% offline on official WLED!)
    const total = Math.min(this.frames.length, 20);
    this.app.toast(`📤 Flash de ${total} frames en Playlist native WLED (#${slot}) sur ${dev.name}... (~${Math.ceil(total * 0.25)}s)`, 'ok');
    const framesHex = this.frames.map((f) => frameToHex(f));
    const resp = await fetch(`api/wled/preset/save-anim?host=${encodeURIComponent(dev.host)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, name: rawName, fps: this.fps, frames: framesHex }),
    });
    if (resp.ok) {
      const res = await resp.json();
      this.app.toast(`📤 Animation flashée sur ${dev.name} → WLED Presets #${res.playlistSlot} "${rawName}" (${res.savedFrames}f) — lecture autonome lancée !`, 'ok');
    } else {
      const err = await resp.json().catch(() => ({}));
      this.app.toast(`Échec du flash sur ${dev.host} (${err.error || 'vérifiez la connexion WLED'})`, 'err');
    }
  }

  async cleanWLEDSlot() {
    const devs = this.app.config?.devices || [];
    const dev = devs.find((d) => d.id === this.app.targetDevice) || devs.find((d) => d.enabled && d.host) || devs[0];
    if (!dev || !dev.host) {
      return this.app.toast('Configurez d’abord un contrôleur WLED avec une IP', 'err');
    }
    const slot = Number(document.getElementById('anim-flash-slot')?.value) || 100;
    this.app.toast(`🧹 Nettoyage des presets #${slot}..#${slot + 20} sur ${dev.name}...`, 'ok');
    const resp = await fetch(`api/wled/preset/delete?host=${encodeURIComponent(dev.host)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, count: 20 }),
    });
    if (resp.ok) {
      this.app.toast(`🧹 Presets #${slot}..#${slot + 20} supprimés de ${dev.name} !`, 'ok');
    } else {
      this.app.toast(`Échec du nettoyage sur ${dev.host}`, 'err');
    }
  }

  async importMediaToFrames(file) {
    const tmp = document.createElement('canvas');
    tmp.width = this.width;
    tmp.height = this.height;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });

    const drawToRGB = (srcEl, sw, sh) => {
      tctx.fillStyle = '#000000';
      tctx.fillRect(0, 0, this.width, this.height);
      const scale = Math.min(this.width / Math.max(1, sw), this.height / Math.max(1, sh));
      const dw = Math.max(1, Math.round(sw * scale));
      const dh = Math.max(1, Math.round(sh * scale));
      const dx = Math.floor((this.width - dw) / 2);
      const dy = Math.floor((this.height - dh) / 2);
      tctx.imageSmoothingEnabled = true;
      tctx.drawImage(srcEl, dx, dy, dw, dh);
      const rgba = tctx.getImageData(0, 0, this.width, this.height).data;
      const rgb = new Uint8ClampedArray(this.width * this.height * 3);
      for (let i = 0, p = 0; i < rgba.length; i += 4, p += 3) {
        const a = rgba[i + 3] / 255;
        rgb[p] = Math.round(rgba[i] * a);
        rgb[p + 1] = Math.round(rgba[i + 1] * a);
        rgb[p + 2] = Math.round(rgba[i + 2] * a);
      }
      return rgb;
    };

    try {
      const player = new AnimatedImagePlayer();
      const isAnim = await player.loadFile(file);
      if (isAnim && player.frames.length > 1) {
        const maxKeep = 24;
        const step = Math.max(1, Math.floor(player.frames.length / maxKeep));
        const imported = [];
        let avgDur = 0;
        for (let i = 0; i < player.frames.length && imported.length < maxKeep; i += step) {
          const fr = player.frames[i];
          imported.push(drawToRGB(fr.canvas, fr.canvas.width, fr.canvas.height));
          avgDur += fr.durationMs || 100;
        }
        player.clear();
        this.frames = imported;
        this.currentFrame = 0;
        this.currentId = '';
        this.fps = Math.max(1, Math.min(20, Math.round(1000 / Math.max(50, avgDur / imported.length))));
        document.getElementById('anim-fps').value = this.fps;
        document.getElementById('val-anim-fps').textContent = `${this.fps} FPS`;
        document.getElementById('anim-name').value = file.name.replace(/\.[^.]+$/, '');
        this.renderEditor();
        this.renderTimeline();
        this.app.toast(`🖼️ GIF/WebP importé dans le Studio (${imported.length} frames) — prêt à éditer ou flasher !`, 'ok');
        return;
      }

      // Static image fallback (PNG / JPG / WebP)
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        this._pushUndo();
        this.frames[this.currentFrame] = drawToRGB(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        URL.revokeObjectURL(url);
        this.renderEditor();
        this.renderTimeline();
        this.app.toast(`🖼️ Image "${file.name}" importée dans la frame #${this.currentFrame + 1} !`, 'ok');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        this.app.toast('Impossible de lire ce fichier image/GIF', 'err');
      };
      img.src = url;
    } catch {
      this.app.toast('Erreur lors de l’import média', 'err');
    }
  }

  applyCurrentAsBackground() {
    if (this.frames.length <= 1) {
      return this.app.toast('Ajoutez plusieurs frames avant d’appliquer le décor', 'err');
    }
    const bg = this.frames[this.currentFrame];
    for (let f = 0; f < this.frames.length; f++) {
      if (f === this.currentFrame) continue;
      const dst = this.frames[f];
      for (let i = 0; i < dst.length; i += 3) {
        if (dst[i] === 0 && dst[i + 1] === 0 && dst[i + 2] === 0) {
          dst[i] = bg[i];
          dst[i + 1] = bg[i + 1];
          dst[i + 2] = bg[i + 2];
        }
      }
    }
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`🎨 Décor de la frame #${this.currentFrame + 1} appliqué derrière les ${this.frames.length} frames !`, 'ok');
  }

  morphToNextFrame() {
    if (this.frames.length < 2) {
      return this.app.toast('Il faut au moins 2 frames pour générer un fondu', 'err');
    }
    const a = this.frames[this.currentFrame];
    const nextIdx = (this.currentFrame + 1) % this.frames.length;
    const b = this.frames[nextIdx];
    const steps = 3;
    const inserted = [];
    for (let s = 1; s <= steps; s++) {
      const t = s / (steps + 1);
      const mid = new Uint8ClampedArray(a.length);
      for (let i = 0; i < a.length; i++) {
        mid[i] = Math.round(a[i] * (1 - t) + b[i] * t);
      }
      inserted.push(mid);
    }
    this.frames.splice(this.currentFrame + 1, 0, ...inserted);
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`✨ ${steps} frames de transition fluide insérées après #${this.currentFrame + 1} !`, 'ok');
  }

  async captureServerEffectToFrames() {
    const fx = document.getElementById('anim-capture-fx')?.value || 'fire';
    this.app.toast(`🧪 Capture de 16 frames de l’effet "${fx}"...`, 'ok');
    const resp = await fetch('api/effect/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ effect: fx, width: this.width, height: this.height, count: 16 }),
    });
    if (!resp.ok) {
      return this.app.toast('Impossible de capturer cet effet', 'err');
    }
    const data = await resp.json();
    if (!Array.isArray(data.frames) || data.frames.length === 0) return;
    this.frames = data.frames.map((b64) => base64ToUint8(b64));
    this.currentFrame = 0;
    this.currentId = '';
    this.fps = 10;
    document.getElementById('anim-fps').value = 10;
    document.getElementById('val-anim-fps').textContent = '10 FPS';
    document.getElementById('anim-name').value = `FX_${fx}`;
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`🧪 ${this.frames.length} frames de "${fx}" capturées — modifiez ou flashez hors-ligne dans WLED !`, 'ok');
  }

  composeScene() {
    const bg = document.getElementById('comp-bg')?.value || 'stars';
    const weather = document.getElementById('comp-weather')?.value || 'none';
    const subject = document.getElementById('comp-subject')?.value || 'rocket';
    const w = this.width, h = this.height;
    const count = 12;
    const frames = [];

    const setPx = (buf, x, y, r, g, b) => {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const o = (y * w + x) * 3;
      buf[o] = r; buf[o + 1] = g; buf[o + 2] = b;
    };

    for (let f = 0; f < count; f++) {
      const buf = new Uint8ClampedArray(w * h * 3);
      // 1. Background layer
      if (bg === 'stars') {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setPx(buf, x, y, 6, 8, 22);
        for (let i = 0; i < Math.max(6, Math.floor((w * h) / 24)); i++) {
          const sx = (i * 17 + 3) % w, sy = (i * 11 + 2) % h;
          const tw = ((f + i) % 4 === 0) ? 255 : 130;
          setPx(buf, sx, sy, tw, tw, 255);
        }
      } else if (bg === 'city') {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setPx(buf, x, y, 10, 12, 34);
        for (let x = 0; x < w; x++) {
          const bh = Math.floor(h * (0.28 + ((Math.floor(x / 3) * 7) % 5) * 0.08));
          for (let y = h - bh; y < h; y++) {
            const win = (x % 2 === 1 && y % 2 === 1 && ((x + y + f) % 5 !== 0));
            setPx(buf, x, y, win ? 250 : 28, win ? 210 : 32, win ? 70 : 52);
          }
        }
      } else if (bg === 'sea') {
        const hor = Math.floor(h * 0.55);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (y < hor) setPx(buf, x, y, 22, 48, 110);
            else {
              const wave = Math.sin(x * 0.6 + f * 0.6 + y * 0.4) > 0.4;
              setPx(buf, x, y, wave ? 90 : 12, wave ? 190 : 75, wave ? 245 : 165);
            }
          }
        }
      } else if (bg === 'forest') {
        const gr = Math.floor(h * 0.72);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (y < gr) setPx(buf, x, y, 12, 22, 45);
            else setPx(buf, x, y, 22, 85, 36);
          }
        }
        for (let tx = 2; tx < w - 1; tx += Math.max(4, Math.floor(w / 4))) {
          setPx(buf, tx, gr - 1, 110, 65, 35);
          for (let k = 0; k < 3; k++) {
            for (let dx = -k; dx <= k; dx++) setPx(buf, tx + dx, gr - 4 + k, 20, 150, 55);
          }
        }
      }

      // 2. Subject layer
      const cx = Math.floor(w / 2);
      const bob = Math.round(Math.sin((f / count) * Math.PI * 2));
      if (subject === 'rocket') {
        const ry = h - 2 - Math.floor((f / count) * (h + 2));
        setPx(buf, cx, ry - 2, 239, 68, 68);
        setPx(buf, cx, ry - 1, 240, 244, 255);
        setPx(buf, cx, ry, 240, 244, 255);
        setPx(buf, cx - 1, ry, 239, 68, 68);
        setPx(buf, cx + 1, ry, 239, 68, 68);
        setPx(buf, cx, ry + 1, 250, 204, 21);
        setPx(buf, cx, ry + 2, 249, 115, 22);
      } else if (subject === 'ghost') {
        const gx = Math.floor(((f / count) * w)) % w;
        const gy = Math.floor(h * 0.45) + bob;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setPx(buf, gx + dx, gy + dy, 235, 245, 255);
        setPx(buf, gx - 1, gy, 30, 41, 59);
        setPx(buf, gx + 1, gy, 30, 41, 59);
      } else if (subject === 'sun') {
        const sx = Math.max(2, Math.floor(w * 0.25)), sy = Math.max(2, Math.floor(h * 0.25));
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setPx(buf, sx + dx, sy + dy, 250, 204, 21);
        if (f % 2 === 0) {
          setPx(buf, sx - 2, sy, 249, 115, 22); setPx(buf, sx + 2, sy, 249, 115, 22);
          setPx(buf, sx, sy - 2, 249, 115, 22); setPx(buf, sx, sy + 2, 249, 115, 22);
        }
      } else if (subject === 'cat') {
        const gy = Math.floor(h * 0.72);
        setPx(buf, cx - 1, gy - 2, 249, 115, 22); setPx(buf, cx + 1, gy - 2, 249, 115, 22);
        for (let dx = -1; dx <= 1; dx++) { setPx(buf, cx + dx, gy - 1, 251, 146, 60); setPx(buf, cx + dx, gy, 251, 146, 60); }
        setPx(buf, cx - 1, gy - 1, 34, 197, 94); setPx(buf, cx + 1, gy - 1, 34, 197, 94);
        setPx(buf, cx + 2, gy - (f % 2), 249, 115, 22);
      }

      // 3. Weather layer
      if (weather === 'rain') {
        for (let i = 0; i < Math.max(4, Math.floor(w * 0.6)); i++) {
          const rx = (i * 5 + f) % w, ry = (i * 3 + f * 2) % h;
          setPx(buf, rx, ry, 56, 189, 248);
        }
      } else if (weather === 'snow') {
        for (let i = 0; i < Math.max(5, Math.floor(w * 0.7)); i++) {
          const sx = (i * 7 + Math.round(Math.sin(f + i))) % w, sy = (i * 5 + f) % h;
          setPx(buf, (sx + w) % w, sy, 245, 250, 255);
        }
      } else if (weather === 'lightning' && (f === 3 || f === 9)) {
        for (let y = 0; y < h; y++) setPx(buf, cx + ((y % 2) ? 1 : -1), y, 254, 249, 195);
      }

      frames.push(buf);
    }

    this.frames = frames;
    this.currentFrame = 0;
    this.currentId = '';
    this.fps = 8;
    document.getElementById('anim-fps').value = 8;
    document.getElementById('val-anim-fps').textContent = '8 FPS';
    document.getElementById('anim-name').value = `Scene_${bg}_${subject}`;
    this.renderEditor();
    this.renderTimeline();
    this.app.toast(`🧩 Scène Pixel Art générée (${count} frames) — prête à éditer ou flasher !`, 'ok');
  }

  exportSpriteSheet() {
    const n = this.frames.length;
    const c = document.createElement('canvas');
    c.width = this.width * n;
    c.height = this.height;
    const ctx = c.getContext('2d');
    this.frames.forEach((f, idx) => {
      const img = ctx.createImageData(this.width, this.height);
      for (let i = 0, p = 0; i < f.length; i += 3, p += 4) {
        img.data[p] = f[i]; img.data[p + 1] = f[i + 1]; img.data[p + 2] = f[i + 2]; img.data[p + 3] = 255;
      }
      ctx.putImageData(img, idx * this.width, 0);
    });
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const name = (document.getElementById('anim-name')?.value.trim() || 'spritesheet').replace(/\s+/g, '_');
      a.download = `${name}_${this.width}x${this.height}_${n}f.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      this.app.toast(`🎞️ Sprite Sheet PNG exporté (${n} frames) !`, 'ok');
    }, 'image/png');
  }

  exportCPP() {
    const rawName = (document.getElementById('anim-name')?.value.trim() || 'wled_anim').replace(/[^a-zA-Z0-9_]/g, '_');
    const n = this.frames.length;
    const pixels = this.width * this.height;
    const lines = [
      `// Generated by WLED Studio — ${this.width}x${this.height}, ${n} frame(s) @ ${this.fps} FPS`,
      `#pragma once`,
      `#include <Arduino.h>`,
      `#define ${rawName.toUpperCase()}_WIDTH  ${this.width}`,
      `#define ${rawName.toUpperCase()}_HEIGHT ${this.height}`,
      `#define ${rawName.toUpperCase()}_FRAMES ${n}`,
      `#define ${rawName.toUpperCase()}_FPS    ${this.fps}`,
      `const uint8_t ${rawName}_frames[${n}][${pixels * 3}] PROGMEM = {`,
    ];
    this.frames.forEach((f, idx) => {
      const hexes = [];
      for (let i = 0; i < f.length; i++) hexes.push('0x' + f[i].toString(16).padStart(2, '0'));
      lines.push(`  { ${hexes.join(', ')} }${idx < n - 1 ? ',' : ''}`);
    });
    lines.push('};', '');
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${rawName}_fastled.h`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.app.toast(`💻 Code C++ / FastLED (${rawName}_fastled.h) exporté !`, 'ok');
  }

  importSpriteSheet(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      // Auto-detect horizontal frame count (square frames by height, or width/this.width)
      const count = Math.max(1, Math.min(32, Math.floor(iw / Math.max(1, ih))));
      const sliceW = Math.floor(iw / count);
      const c = document.createElement('canvas');
      c.width = this.width;
      c.height = this.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const frames = [];
      for (let k = 0; k < count; k++) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, k * sliceW, 0, sliceW, ih, 0, 0, this.width, this.height);
        const rgba = ctx.getImageData(0, 0, this.width, this.height).data;
        const rgb = new Uint8ClampedArray(this.width * this.height * 3);
        for (let i = 0, p = 0; i < rgba.length; i += 4, p += 3) {
          const a = rgba[i + 3] / 255;
          rgb[p] = Math.round(rgba[i] * a);
          rgb[p + 1] = Math.round(rgba[i + 1] * a);
          rgb[p + 2] = Math.round(rgba[i + 2] * a);
        }
        frames.push(rgb);
      }
      URL.revokeObjectURL(url);
      this.frames = frames;
      this.currentFrame = 0;
      this.currentId = '';
      this.renderEditor();
      this.renderTimeline();
      this.app.toast(`🎞️ Sprite Sheet découpé en ${frames.length} frames !`, 'ok');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      this.app.toast('Sprite Sheet PNG invalide', 'err');
    };
    img.src = url;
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
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, max === 0 ? 0 : d / max, max];
}
function hsvToRgb(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  let r, g, b;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q; break;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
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
