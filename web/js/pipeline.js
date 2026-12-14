// Video/Canvas -> LED Matrix sampling pipeline & realistic LED preview renderer

export class LEDPipeline {
  constructor(previewCanvas) {
    this.previewCanvas = previewCanvas;
    this.previewCtx = previewCanvas.getContext('2d', { alpha: false });

    this.workCanvas = document.createElement('canvas');
    this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });

    this.width = 32;
    this.height = 32;
    this.ledMode = true; // true = realistic round LEDs, false = crisp squares

    this.tuning = {
      fit: 'cover',       // cover | contain | stretch
      brightness: 100,    // %
      contrast: 100,      // %
      saturation: 115,    // %
      zoom: 100,          // %
      ambilight: 'off',   // off | ambient | edges
      smoothing: 0,       // 0..90 % temporal EMA smoothing
    };
    this.prevRGB = null;

    this.overlay = {
      enabled: false,
      text: 'WLED STUDIO • {TIME}',
      color: '#ffffff',
      bg: 'none',         // none | band | solid
      bgColor: '#000000',
      font: 'monospace',  // monospace | sans-serif | serif
      speed: 40,
      size: 10,
      scrollX: 0,
    };

    this.packetBuf = new Uint8Array(4 + 32 * 32 * 3);
    this.lastFrameTime = performance.now();
    this.setSize(32, 32);
  }

  setSize(w, h) {
    this.width = Math.max(1, Math.min(256, Math.round(w) || 32));
    this.height = Math.max(1, Math.min(256, Math.round(h) || 32));
    this.workCanvas.width = this.width;
    this.workCanvas.height = this.height;
    this.packetBuf = new Uint8Array(4 + this.width * this.height * 3);
    this.packetBuf[0] = (this.width >> 8) & 0xff;
    this.packetBuf[1] = this.width & 0xff;
    this.packetBuf[2] = (this.height >> 8) & 0xff;
    this.packetBuf[3] = this.height & 0xff;

    // Resize preview canvas maintaining aspect ratio
    const maxDim = 480;
    const scale = Math.min(maxDim / this.width, maxDim / this.height);
    this.previewCanvas.width = Math.max(160, Math.round(this.width * scale));
    this.previewCanvas.height = Math.max(120, Math.round(this.height * scale));
  }

  /**
   * Renders sourceElement (HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null)
   * into the matrix workCanvas, applies tuning & text overlay, updates LED preview,
   * and returns the binary packet Uint8Array ([wHi, wLo, hHi, hLo, R, G, B...]).
   */
  processFrame(sourceElement) {
    const ctx = this.workCtx;
    const w = this.width;
    const h = this.height;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    if (sourceElement) {
      const sw = sourceElement.videoWidth || sourceElement.naturalWidth || sourceElement.width || 0;
      const sh = sourceElement.videoHeight || sourceElement.naturalHeight || sourceElement.height || 0;
      if (sw > 0 && sh > 0) {
        ctx.filter = `brightness(${this.tuning.brightness}%) contrast(${this.tuning.contrast}%) saturate(${this.tuning.saturation}%)`;
        const zoom = Math.max(1, this.tuning.zoom / 100);
        const cropW = sw / zoom;
        const cropH = sh / zoom;
        const sx = (sw - cropW) / 2;
        const sy = (sh - cropH) / 2;

        let dx = 0, dy = 0, dw = w, dh = h;
        const srcRatio = cropW / cropH;
        const dstRatio = w / h;

        if (this.tuning.fit === 'cover') {
          if (srcRatio > dstRatio) {
            dw = h * srcRatio;
            dx = (w - dw) / 2;
          } else {
            dh = w / srcRatio;
            dy = (h - dh) / 2;
          }
        } else if (this.tuning.fit === 'contain') {
          if (srcRatio > dstRatio) {
            dh = w / srcRatio;
            dy = (h - dh) / 2;
          } else {
            dw = h * srcRatio;
            dx = (w - dw) / 2;
          }
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'medium';
        ctx.drawImage(sourceElement, sx, sy, cropW, cropH, dx, dy, dw, dh);
      }
    }
    ctx.restore();

    // Optional scrolling text / clock overlay
    if (this.overlay.enabled) {
      this._drawOverlay(ctx, w, h, dt);
    }

    // Extract RGBA -> RGB packet buffer (with optional Ambilight & temporal smoothing!)
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const out = this.packetBuf;
    const pixelCount = w * h;

    if (this.tuning.ambilight === 'ambient') {
      // Dominant vibrant average color across the entire frame
      let sr = 0, sg = 0, sb = 0, cnt = 0;
      for (let i = 0; i < imgData.length; i += 4) {
        sr += imgData[i]; sg += imgData[i + 1]; sb += imgData[i + 2]; cnt++;
      }
      const ar = cnt ? Math.round(sr / cnt) : 0;
      const ag = cnt ? Math.round(sg / cnt) : 0;
      const ab = cnt ? Math.round(sb / cnt) : 0;
      for (let i = 0, p = 4; i < imgData.length; i += 4) {
        out[p++] = ar; out[p++] = ag; out[p++] = ab;
        imgData[i] = ar; imgData[i + 1] = ag; imgData[i + 2] = ab;
      }
    } else if (this.tuning.ambilight === 'edges') {
      // Ambilight TV edges: average each border strip and project soft directional glow inward
      const sampleZone = (x0, y0, x1, y1) => {
        let sr = 0, sg = 0, sb = 0, c = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const o = (y * w + x) * 4;
            sr += imgData[o]; sg += imgData[o + 1]; sb += imgData[o + 2]; c++;
          }
        }
        return c ? [sr / c, sg / c, sb / c] : [0, 0, 0];
      };
      const bw = Math.max(1, Math.floor(w * 0.2));
      const bh = Math.max(1, Math.floor(h * 0.2));
      const cTop = sampleZone(0, 0, w, bh);
      const cBot = sampleZone(0, h - bh, w, h);
      const cLeft = sampleZone(0, 0, bw, h);
      const cRight = sampleZone(w - bw, 0, w, h);

      for (let y = 0; y < h; y++) {
        const ty = y / Math.max(1, h - 1);
        for (let x = 0; x < w; x++) {
          const tx = x / Math.max(1, w - 1);
          const r = Math.round(((cTop[0] * (1 - ty) + cBot[0] * ty) + (cLeft[0] * (1 - tx) + cRight[0] * tx)) * 0.5);
          const g = Math.round(((cTop[1] * (1 - ty) + cBot[1] * ty) + (cLeft[1] * (1 - tx) + cRight[1] * tx)) * 0.5);
          const b = Math.round(((cTop[2] * (1 - ty) + cBot[2] * ty) + (cLeft[2] * (1 - tx) + cRight[2] * tx)) * 0.5);
          const idx = (y * w + x) * 4;
          const p = 4 + (y * w + x) * 3;
          out[p] = r; out[p + 1] = g; out[p + 2] = b;
          imgData[idx] = r; imgData[idx + 1] = g; imgData[idx + 2] = b;
        }
      }
    } else {
      let p = 4;
      for (let i = 0; i < imgData.length; i += 4) {
        out[p++] = imgData[i];
        out[p++] = imgData[i + 1];
        out[p++] = imgData[i + 2];
      }
    }

    // Live Artistic Filters (GameBoy, Thermal FLIR, Cyberpunk Neon, Bayer Retro Dither)
    const art = this.tuning.artFilter || 'none';
    if (art !== 'none') {
      const gb = [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]];
      const bayer = [[0, 128, 32, 160], [192, 64, 224, 96], [48, 176, 16, 144], [240, 112, 208, 80]];
      for (let i = 0; i < pixelCount; i++) {
        const p4 = i * 4, p3 = 4 + i * 3;
        let r = out[p3], g = out[p3 + 1], b = out[p3 + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (art === 'gameboy') {
          const c = gb[Math.min(3, Math.floor((lum / 256) * 4))];
          r = c[0]; g = c[1]; b = c[2];
        } else if (art === 'thermal') {
          const t = lum / 255;
          if (t < 0.25) { r = 0; g = 0; b = Math.round(t * 4 * 200 + 30); }
          else if (t < 0.5) { r = Math.round((t - 0.25) * 4 * 220); g = 0; b = Math.round(230 - (t - 0.25) * 4 * 120); }
          else if (t < 0.75) { r = 240; g = Math.round((t - 0.5) * 4 * 220); b = 0; }
          else { r = 255; g = 255; b = Math.round((t - 0.75) * 4 * 255); }
        } else if (art === 'cyberpunk') {
          const t = lum / 255;
          r = Math.round(Math.min(255, t < 0.5 ? t * 2 * 236 : 236 - (t - 0.5) * 2 * 180));
          g = Math.round(Math.min(255, t > 0.45 ? (t - 0.45) * 1.8 * 240 : 12));
          b = Math.round(Math.min(255, 110 + t * 145));
        } else if (art === 'dither') {
          const x = i % w, y = Math.floor(i / w);
          const v = lum > bayer[y & 3][x & 3] ? 255 : 0;
          r = v; g = v; b = v;
        }
        out[p3] = r; out[p3 + 1] = g; out[p3 + 2] = b;
        imgData[p4] = r; imgData[p4 + 1] = g; imgData[p4 + 2] = b;
      }
    }

    // Temporal EMA smoothing (anti-flicker for Ambilight & video)
    const smooth = Math.max(0, Math.min(0.92, (this.tuning.smoothing || 0) / 100));
    if (smooth > 0.01) {
      if (!this.prevRGB || this.prevRGB.length !== pixelCount * 3) {
        this.prevRGB = new Float32Array(out.subarray(4, 4 + pixelCount * 3));
      } else {
        const keep = smooth;
        const fresh = 1 - smooth;
        for (let i = 0; i < pixelCount; i++) {
          const p3 = i * 3;
          const r = this.prevRGB[p3] * keep + out[4 + p3] * fresh;
          const g = this.prevRGB[p3 + 1] * keep + out[4 + p3 + 1] * fresh;
          const b = this.prevRGB[p3 + 2] * keep + out[4 + p3 + 2] * fresh;
          this.prevRGB[p3] = r; this.prevRGB[p3 + 1] = g; this.prevRGB[p3 + 2] = b;
          const ri = Math.round(r), gi = Math.round(g), bi = Math.round(b);
          out[4 + p3] = ri; out[4 + p3 + 1] = gi; out[4 + p3 + 2] = bi;
          imgData[i * 4] = ri; imgData[i * 4 + 1] = gi; imgData[i * 4 + 2] = bi;
        }
      }
    } else {
      this.prevRGB = null;
    }

    // Render live preview
    this._renderPreview(imgData, w, h);
    return out;
  }

  /** Renders a raw binary frame received from the Go server ([wHi, wLo, hHi, hLo, R, G, B...]) */
  renderExternalPacket(packet) {
    if (!packet || packet.length < 7) return;
    const w = (packet[0] << 8) | packet[1];
    const h = (packet[2] << 8) | packet[3];
    if (w <= 0 || h <= 0 || packet.length < 4 + w * h * 3) return;
    if (w !== this.width || h !== this.height) {
      this.setSize(w, h);
    }
    const img = this.workCtx.createImageData(w, h);
    const d = img.data;
    for (let i = 4, p = 0; p < d.length; i += 3, p += 4) {
      d[p] = packet[i];
      d[p + 1] = packet[i + 1];
      d[p + 2] = packet[i + 2];
      d[p + 3] = 255;
    }
    this.workCtx.putImageData(img, 0, 0);
    this._renderPreview(d, w, h);
  }

  _drawOverlay(ctx, w, h, dt) {
    const now = new Date();
    const timeStr = now.toTimeString().slice(0, 5);
    const dateStr = now.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
    const raw = (this.overlay.text || '{TIME}')
      .replaceAll('{TIME}', timeStr)
      .replaceAll('{DATE}', dateStr);

    ctx.save();
    ctx.font = `bold ${this.overlay.size}px ${this.overlay.font || 'monospace'}`;
    ctx.textBaseline = 'middle';

    if (this.overlay.bg === 'solid') {
      ctx.fillStyle = this.overlay.bgColor || '#000000';
      ctx.fillRect(0, 0, w, h);
    }

    // Crisp pixel-perfect text rendering (eliminates browser sub-pixel anti-aliasing blur on LED matrices!)
    const drawCrispText = (txt, x, y) => {
      if (!this._textScratch || this._textScratch.width !== w || this._textScratch.height !== h) {
        this._textScratch = document.createElement('canvas');
        this._textScratch.width = w;
        this._textScratch.height = h;
        this._textScratchCtx = this._textScratch.getContext('2d', { willReadFrequently: true });
      }
      const sctx = this._textScratchCtx;
      sctx.clearRect(0, 0, w, h);
      sctx.font = ctx.font;
      sctx.textBaseline = 'middle';
      sctx.fillStyle = this.overlay.color;
      sctx.fillText(txt, x, y);
      const img = sctx.getImageData(0, 0, w, h);
      const d = img.data;
      // Parse hex color for pure 100% opaque pixels (zero halo / bleed!)
      const hex = (this.overlay.color || '#ffffff').replace('#', '');
      const cr = parseInt(hex.slice(0, 2), 16) || 255;
      const cg = parseInt(hex.slice(2, 4), 16) || 255;
      const cb = parseInt(hex.slice(4, 6), 16) || 255;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] >= 120) {
          d[i] = cr; d[i + 1] = cg; d[i + 2] = cb; d[i + 3] = 255;
        } else {
          d[i + 3] = 0;
        }
      }
      sctx.putImageData(img, 0, 0);
      ctx.drawImage(this._textScratch, 0, 0);
    };

    const lines = raw.split('\n');
    if (lines.length > 1 || this.overlay.speed <= 0) {
      const lineH = Math.round(this.overlay.size * 1.15);
      const totalH = lineH * lines.length;
      if (this.overlay.bg === 'band') {
        ctx.fillStyle = 'rgba(0,0,0,0.72)';
        ctx.fillRect(0, Math.max(0, (h - totalH) / 2 - 2), w, totalH + 4);
      }
      lines.forEach((line, idx) => {
        const tw = ctx.measureText(line).width;
        const x = Math.round((w - tw) / 2);
        const y = Math.round((h - totalH) / 2 + idx * lineH + lineH / 2);
        drawCrispText(line, x, y);
      });
      ctx.restore();
      return;
    }

    const single = lines[0];
    const textW = ctx.measureText(single).width;
    if (this.overlay.bg === 'band') {
      const bandH = Math.min(h, this.overlay.size + 4);
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(0, (h - bandH) / 2, w, bandH);
    }

    this.overlay.scrollX -= (this.overlay.speed * 0.45) * dt;
    if (this.overlay.scrollX < -textW - 4) {
      this.overlay.scrollX = w + 2;
    }

    drawCrispText(single, Math.round(this.overlay.scrollX), Math.round(h / 2));
    ctx.restore();
  }

  renderBlack() {
    const w = this.width;
    const h = this.height;
    this._renderPreview(new Uint8ClampedArray(w * h * 4), w, h);
  }

  _renderPreview(rgba, w, h) {
    const pCtx = this.previewCtx;
    const pw = this.previewCanvas.width;
    const ph = this.previewCanvas.height;

    pCtx.fillStyle = '#0b1222';
    pCtx.fillRect(0, 0, pw, ph);

    const drawOffBead = (cx, cy, rad) => {
      pCtx.fillStyle = 'rgba(148,163,184,0.55)';
      pCtx.beginPath(); pCtx.arc(cx, cy, rad, 0, Math.PI * 2); pCtx.fill();
      if (rad >= 2.2) {
        pCtx.strokeStyle = 'rgba(226,232,240,0.42)';
        pCtx.lineWidth = 0.8;
        pCtx.stroke();
      }
    };

    // Real-Shape LED Preview when a CustomMap (Tree, Ring, Spiral, Camera Scan...) is active!
    if (Array.isArray(this.customMap) && this.customMap.length >= 4) {
      const n = Math.floor(this.customMap.length / 2);
      const pad = 16;
      const rad = Math.max(2.6, Math.min(7, Math.sqrt((pw * ph) / Math.max(16, n)) * 0.24));
      const twoPi = Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const nx = this.customMap[i * 2] / 1000;
        const ny = this.customMap[i * 2 + 1] / 1000;
        const sx = Math.min(w - 1, Math.max(0, Math.floor(nx * w)));
        const sy = Math.min(h - 1, Math.max(0, Math.floor(ny * h)));
        const off = (sy * w + sx) * 4;
        const R = rgba[off], G = rgba[off + 1], B = rgba[off + 2];
        const cx = pad + nx * (pw - pad * 2);
        const cy = pad + ny * (ph - pad * 2);
        if (R + G + B >= 12) {
          pCtx.fillStyle = `rgba(${R},${G},${B},0.28)`;
          pCtx.beginPath(); pCtx.arc(cx, cy, rad * 1.7, 0, twoPi); pCtx.fill();
          pCtx.fillStyle = `rgb(${R},${G},${B})`;
          pCtx.beginPath(); pCtx.arc(cx, cy, rad, 0, twoPi); pCtx.fill();
        } else {
          drawOffBead(cx, cy, rad);
        }
      }
      return;
    }

    // 1D LED Strip Preview (sleek horizontal bar with glowing individual LEDs!)
    if (this.deviceType === 'strip' || h === 1) {
      const count = Math.max(1, w);
      const pad = 16;
      const barW = pw - pad * 2;
      const cy = ph / 2;
      const step = barW / count;
      const rad = Math.max(2.4, Math.min(9, step * 0.42));
      const twoPi = Math.PI * 2;
      // Subtle dark PCB strip rail
      pCtx.fillStyle = '#151e32';
      pCtx.fillRect(pad - 6, cy - rad - 6, barW + 12, (rad + 6) * 2);
      for (let x = 0; x < count; x++) {
        const off = x * 4;
        const R = rgba[off], G = rgba[off + 1], B = rgba[off + 2];
        const cx = pad + (x + 0.5) * step;
        if (R + G + B >= 12) {
          pCtx.fillStyle = `rgba(${R},${G},${B},0.22)`;
          pCtx.beginPath(); pCtx.arc(cx, cy, rad * 2.6, 0, twoPi); pCtx.fill();
          pCtx.fillStyle = `rgb(${R},${G},${B})`;
          pCtx.beginPath(); pCtx.arc(cx, cy, rad, 0, twoPi); pCtx.fill();
        } else {
          drawOffBead(cx, cy, rad);
        }
      }
      return;
    }

    // Garland / LED String Preview (draped fairy-light festoon when no CustomMap is calibrated yet)
    if (this.deviceType === 'string') {
      const total = Math.min(180, w * h);
      const pad = 18;
      const twoPi = Math.PI * 2;
      const rad = Math.max(2.6, Math.min(6.5, 38 / Math.sqrt(total)));
      // Draw subtle dark wire along draped garland curve
      pCtx.strokeStyle = 'rgba(148,163,184,0.34)';
      pCtx.lineWidth = 1.5;
      pCtx.beginPath();
      for (let i = 0; i < total; i++) {
        const t = total > 1 ? i / (total - 1) : 0.5;
        const row = Math.floor(t * 3);
        const rt = (t * 3) - row;
        const dir = row % 2 === 0 ? rt : 1 - rt;
        const cx = pad + dir * (pw - pad * 2);
        const sag = Math.sin(dir * Math.PI) * (ph * 0.11);
        const cy = pad + ((row + 0.35) / 3) * (ph - pad * 2) + sag;
        if (i === 0) pCtx.moveTo(cx, cy);
        else pCtx.lineTo(cx, cy);
      }
      pCtx.stroke();
      for (let i = 0; i < total; i++) {
        const t = total > 1 ? i / (total - 1) : 0.5;
        const row = Math.floor(t * 3);
        const rt = (t * 3) - row;
        const dir = row % 2 === 0 ? rt : 1 - rt;
        const cx = pad + dir * (pw - pad * 2);
        const sag = Math.sin(dir * Math.PI) * (ph * 0.11);
        const cy = pad + ((row + 0.35) / 3) * (ph - pad * 2) + sag;
        const idx = Math.min(w * h - 1, Math.floor(t * w * h));
        const off = idx * 4;
        const R = rgba[off], G = rgba[off + 1], B = rgba[off + 2];
        if (R + G + B >= 12) {
          pCtx.fillStyle = `rgba(${R},${G},${B},0.28)`;
          pCtx.beginPath(); pCtx.arc(cx, cy, rad * 1.9, 0, twoPi); pCtx.fill();
          pCtx.fillStyle = `rgb(${R},${G},${B})`;
          pCtx.beginPath(); pCtx.arc(cx, cy, rad, 0, twoPi); pCtx.fill();
        } else {
          drawOffBead(cx, cy, rad);
        }
      }
      return;
    }

    const cellW = pw / w;
    const cellH = ph / h;
    const drawDots = this.ledMode && cellW >= 4.5 && cellH >= 4.5;

    if (!drawDots) {
      pCtx.imageSmoothingEnabled = false;
      pCtx.drawImage(this.workCanvas, 0, 0, pw, ph);
      return;
    }

    const r = Math.min(cellW, cellH) * 0.38;
    const twoPi = Math.PI * 2;
    const glowOn = this.ledStyle === 'glow';

    for (let y = 0; y < h; y++) {
      const cy = (y + 0.5) * cellH;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const R = rgba[idx];
        const G = rgba[idx + 1];
        const B = rgba[idx + 2];
        const cx = (x + 0.5) * cellW;

        if (R + G + B < 12) {
          drawOffBead(cx, cy, r);
        } else {
          if (glowOn) {
            pCtx.fillStyle = `rgba(${R},${G},${B},0.28)`;
            pCtx.beginPath();
            pCtx.arc(cx, cy, r * 1.55, 0, twoPi);
            pCtx.fill();
          }
          pCtx.fillStyle = `rgb(${R},${G},${B})`;
          pCtx.beginPath();
          pCtx.arc(cx, cy, r, 0, twoPi);
          pCtx.fill();
        }
      }
    }
  }
}
