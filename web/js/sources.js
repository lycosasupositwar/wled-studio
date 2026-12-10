// Capture & Media Sources: Screen, Camera, Video/Image/GIF, Audio FFT, Client Effects, Pixel Animation
import { AnimatedImagePlayer } from './gif-decoder.js';

export class SourceManager {
  constructor(videoEl, imgEl) {
    this.videoEl = videoEl;
    this.imgEl = imgEl;
    this.gifPlayer = new AnimatedImagePlayer();
    this.animatorProvider = null; // Set by app.js -> AnimationStudio
    this.arcadeProvider = null;   // Set by app.js -> ArcadeManager

    this.fxCanvas = document.createElement('canvas');
    this.fxCanvas.width = 64;
    this.fxCanvas.height = 64;
    this.fxCtx = this.fxCanvas.getContext('2d');

    this.activeType = 'effect'; // screen | camera | media | audio | effect | animation | text
    this.mediaStream = null;
    this.facingMode = 'environment';
    this.mediaKind = null; // 'video' | 'image' | 'gif'
    this.mediaObjectUrl = null;

    // Audio FFT
    this.audioCtx = null;
    this.analyser = null;
    this.freqData = null;
    this.audioMode = 'bars';
    this.audioGain = 1.5;

    // Client-side preview effect
    this.fxName = 'plasma';
    this.fxSpeed = 1.0;
    this.fxScale = 1.0;
    this.fxColor1 = '#7c3aed';
    this.fxColor2 = '#06b6d4';
    this.fxStart = performance.now();
    this.matrixDrops = [];
  }

  stopStreams() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
  }

  async startScreen() {
    this.stopStreams();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      throw new Error("La capture d'écran nécessite un navigateur bureau (HTTPS ou localhost).");
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 60 } },
      audio: false,
    });
    this.mediaStream = stream;
    this.videoEl.srcObject = stream;
    await this.videoEl.play();
    this.activeType = 'screen';
    return stream;
  }

  async startCamera(facing = this.facingMode) {
    this.stopStreams();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Accès caméra indisponible (HTTPS ou localhost requis sur mobile).');
    }
    this.facingMode = facing;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    this.mediaStream = stream;
    this.videoEl.srcObject = stream;
    await this.videoEl.play();
    this.activeType = 'camera';
    return stream;
  }

  async flipCamera() {
    const next = this.facingMode === 'environment' ? 'user' : 'environment';
    return this.startCamera(next);
  }

  async loadMediaFile(file) {
    this.stopStreams();
    if (this.mediaObjectUrl) {
      URL.revokeObjectURL(this.mediaObjectUrl);
    }
    this.mediaObjectUrl = URL.createObjectURL(file);
    this.videoEl.srcObject = null;

    if (file.type.startsWith('video/')) {
      this.gifPlayer.clear();
      this.mediaKind = 'video';
      this.videoEl.src = this.mediaObjectUrl;
      this.videoEl.loop = true;
      await this.videoEl.play();
    } else if (file.type.startsWith('image/')) {
      const isAnimated = (file.type === 'image/gif' || file.type === 'image/webp')
        ? await this.gifPlayer.loadFile(file)
        : false;
      if (isAnimated) {
        this.mediaKind = 'gif';
      } else {
        this.gifPlayer.clear();
        this.mediaKind = 'image';
        await new Promise((resolve, reject) => {
          this.imgEl.onload = resolve;
          this.imgEl.onerror = reject;
          this.imgEl.src = this.mediaObjectUrl;
        });
      }
    } else {
      throw new Error('Format de fichier non supporté');
    }
    this.activeType = 'media';
    return this.mediaKind;
  }

  async startAudio() {
    this.stopStreams();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Accès micro indisponible sur ce navigateur.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    this.mediaStream = stream;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioCtx();
    const src = this.audioCtx.createMediaStreamSource(stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 128;
    this.analyser.smoothingTimeConstant = 0.72;
    src.connect(this.analyser);
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.activeType = 'audio';
  }

  /** Returns the current drawable element for LEDPipeline.processFrame() */
  getFrameSource(targetW, targetH) {
    switch (this.activeType) {
      case 'screen':
      case 'camera':
        return this.videoEl.readyState >= 2 ? this.videoEl : null;
      case 'media':
        if (this.mediaKind === 'video') return this.videoEl.readyState >= 2 ? this.videoEl : null;
        if (this.mediaKind === 'gif') return this.gifPlayer.getCurrentCanvas();
        if (this.mediaKind === 'image') return this.imgEl.complete ? this.imgEl : null;
        return null;
      case 'audio':
        this._renderAudio(targetW, targetH);
        return this.fxCanvas;
      case 'animation':
        return this.animatorProvider ? this.animatorProvider.getLiveCanvas() : null;
      case 'game':
        return this.arcadeProvider ? this.arcadeProvider.getLiveCanvas() : null;
      case 'text':
        return null; // Solid background + overlay text rendered by LEDPipeline
      case 'effect':
      default:
        this._renderClientEffect(targetW, targetH);
        return this.fxCanvas;
    }
  }

  _renderAudio(w, h) {
    if (this.fxCanvas.width !== w || this.fxCanvas.height !== h) {
      this.fxCanvas.width = w;
      this.fxCanvas.height = h;
    }
    const ctx = this.fxCtx;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, w, h);

    if (!this.analyser || !this.freqData) return;
    this.analyser.getByteFrequencyData(this.freqData);
    const bins = this.freqData.length;

    if (this.audioMode === 'radial') {
      let sum = 0;
      for (let i = 0; i < 16; i++) sum += this.freqData[i];
      const energy = Math.min(1, (sum / (16 * 255)) * this.audioGain);
      const cx = w / 2, cy = h / 2;
      const maxR = Math.hypot(cx, cy);
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, maxR * energy));
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.4, '#ec4899');
      grad.addColorStop(0.8, '#8b5cf6');
      grad.addColorStop(1, '#000000');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    if (this.audioMode === '3band') {
      let bass = 0, mid = 0, high = 0;
      for (let i = 0; i < 8; i++) bass += this.freqData[i];
      for (let i = 8; i < 24; i++) mid += this.freqData[i];
      for (let i = 24; i < 48; i++) high += this.freqData[i];
      const vals = [
        Math.min(1, (bass / (8 * 255)) * this.audioGain),
        Math.min(1, (mid / (16 * 255)) * this.audioGain),
        Math.min(1, (high / (24 * 255)) * this.audioGain),
      ];
      const cols = ['#ef4444', '#22c55e', '#3b82f6'];
      const colW = Math.max(1, Math.floor(w / 3));
      vals.forEach((v, i) => {
        const bh = Math.round(v * h);
        ctx.fillStyle = cols[i];
        ctx.fillRect(i * colW, h - bh, i === 2 ? w - i * colW : colW, bh);
      });
      return;
    }

    if (this.audioMode === 'kick') {
      let bass = 0;
      for (let i = 0; i < 6; i++) bass += this.freqData[i];
      const lvl = Math.min(1, (bass / (6 * 255)) * this.audioGain);
      if (lvl > 0.52) {
        const hue = Math.round(lvl * 320);
        ctx.fillStyle = `hsla(${hue}, 90%, 55%, ${(lvl - 0.4) / 0.6})`;
        ctx.fillRect(0, 0, w, h);
      }
      return;
    }

    if (this.audioMode === 'vu') {
      let bass = 0, mid = 0, high = 0;
      for (let i = 0; i < 8; i++) bass += this.freqData[i];
      for (let i = 8; i < 24; i++) mid += this.freqData[i];
      for (let i = 24; i < 48; i++) high += this.freqData[i];
      const vals = [
        Math.min(1, (bass / (8 * 255)) * this.audioGain),
        Math.min(1, (mid / (16 * 255)) * this.audioGain),
        Math.min(1, (high / (24 * 255)) * this.audioGain),
      ];
      const cols = ['#ef4444', '#8b5cf6', '#06b6d4'];
      const bandH = Math.max(1, Math.floor(h / 3));
      vals.forEach((v, i) => {
        ctx.fillStyle = cols[i];
        ctx.fillRect(0, i * bandH, Math.round(v * w), bandH - 1);
      });
      return;
    }

    for (let x = 0; x < w; x++) {
      const binIdx = Math.min(bins - 1, Math.floor((x / w) * (bins * 0.75)));
      const amp = Math.min(1, (this.freqData[binIdx] / 255) * this.audioGain);
      const barH = Math.round(amp * h);
      const hue = (x / w) * 280 + 180;
      ctx.fillStyle = `hsl(${hue % 360}, 95%, 55%)`;
      if (this.audioMode === 'mirror') {
        const half = Math.round(barH / 2);
        ctx.fillRect(x, Math.floor(h / 2) - half, 1, half * 2);
      } else {
        ctx.fillRect(x, h - barH, 1, barH);
      }
    }
  }

  _renderClientEffect(w, h) {
    if (this.fxCanvas.width !== w || this.fxCanvas.height !== h) {
      this.fxCanvas.width = w;
      this.fxCanvas.height = h;
      this.matrixDrops = Array.from({ length: w }, () => Math.random() * h);
      this.matrixSpeeds = Array.from({ length: w }, () => 0.25 + Math.random() * 0.45);
      this.fireHeat = new Float32Array(w * h);
    }
    const ctx = this.fxCtx;
    const t = ((performance.now() - this.fxStart) / 1000) * this.fxSpeed;
    const sc = this.fxScale;

    if (this.fxName === 'solid') {
      ctx.fillStyle = this.fxColor1 || '#7c3aed';
      ctx.fillRect(0, 0, w, h);
      return;
    }

    if (this.fxName === 'strobe') {
      const phase = ((t * 6) % 1 + 1) % 1;
      const on = phase < 0.22;
      ctx.fillStyle = on ? (this.fxColor1 || '#ffffff') : '#000000';
      ctx.fillRect(0, 0, w, h);
      return;
    }

    if (this.fxName === 'matrix') {
      if (!this.matrixSpeeds || this.matrixSpeeds.length !== w) {
        this.matrixDrops = Array.from({ length: w }, () => -Math.random() * h * 2);
        this.matrixSpeeds = Array.from({ length: w }, () => 0.22 + Math.random() * 0.38);
      }
      const imgM = ctx.createImageData(w, h);
      const dm = imgM.data;
      for (let i = 3; i < dm.length; i += 4) dm[i] = 255;
      const tailLen = Math.max(4, h * 0.45);
      for (let x = 0; x < w; x++) {
        this.matrixDrops[x] += this.matrixSpeeds[x] * this.fxSpeed;
        if (this.matrixDrops[x] - tailLen > h) {
          this.matrixDrops[x] = -Math.random() * h;
          this.matrixSpeeds[x] = 0.22 + Math.random() * 0.38;
        }
        const headY = Math.floor(this.matrixDrops[x]);
        for (let tIdx = 0; tIdx <= Math.floor(tailLen); tIdx++) {
          const y = headY - tIdx;
          if (y < 0 || y >= h) continue;
          const off = (y * w + x) * 4;
          if (tIdx === 0) {
            dm[off] = 225; dm[off + 1] = 255; dm[off + 2] = 230;
          } else {
            const fade = Math.pow(1 - tIdx / tailLen, 1.7);
            dm[off] = 0;
            dm[off + 1] = Math.round(240 * fade);
            dm[off + 2] = Math.round(65 * fade);
          }
        }
      }
      ctx.putImageData(imgM, 0, 0);
      return;
    }

    const img = ctx.createImageData(w, h);
    const d = img.data;

    if (this.fxName === 'fire') {
      if (!this.fireHeat || this.fireHeat.length !== w * h) {
        this.fireHeat = new Float32Array(w * h);
      }
      const heat = this.fireHeat;
      for (let x = 0; x < w; x++) {
        const wave = 0.5 + 0.5 * Math.sin(x * 0.7 + t * 4) * Math.cos(x * 0.35 - t * 2.7);
        let baseHeat = 165 + wave * 75 + Math.random() * 35;
        if (Math.random() < 0.18) baseHeat = 255;
        heat[(h - 1) * w + x] = Math.min(255, baseHeat);
      }
      const maxCool = 440 / Math.max(h, 6);
      for (let y = 0; y < h - 1; y++) {
        for (let x = 0; x < w; x++) {
          const drift = Math.floor(Math.random() * 3) - 1;
          const sx = (x + drift + w) % w;
          const val = heat[(y + 1) * w + sx] * 0.65 + heat[(y + 1) * w + x] * 0.35 - Math.random() * maxCool;
          heat[y * w + x] = Math.max(0, val);
        }
      }
      for (let i = 0; i < w * h; i++) {
        const v = Math.min(255, heat[i]);
        let r = 0, g = 0, b = 0;
        if (v >= 25 && v < 110) {
          const u = (v - 25) / 85;
          r = Math.round(255 * u);
          g = Math.round(12 * u * u);
        } else if (v >= 110 && v < 195) {
          const u = (v - 110) / 85;
          r = 255;
          g = Math.round(12 + 188 * u);
        } else if (v >= 195) {
          const u = (v - 195) / 60;
          r = 255;
          g = Math.round(200 + 55 * u);
          b = Math.round(220 * u * u);
        }
        const off = i * 4;
        d[off] = r; d[off + 1] = g; d[off + 2] = b; d[off + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return;
    }

    if (this.fxName === 'gradient') {
      const [r1, g1, b1] = hexToRgb(this.fxColor1 || '#7c3aed');
      const [r2, g2, b2] = hexToRgb(this.fxColor2 || '#06b6d4');
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = ((x / Math.max(w - 1, 1)) + (y / Math.max(h - 1, 1))) * 0.5 * sc;
          const mix = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 - t * 1.6);
          const off = (y * w + x) * 4;
          d[off] = Math.round(r1 * (1 - mix) + r2 * mix);
          d[off + 1] = Math.round(g1 * (1 - mix) + g2 * mix);
          d[off + 2] = Math.round(b1 * (1 - mix) + b2 * mix);
          d[off + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return;
    }

    if (this.fxName === 'testgrid') {
      const cx = Math.floor(w / 2), cy = Math.floor(h / 2);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let r = 0, g = 0, b = 0;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { r = 120; g = 120; b = 120; }
          else if (x === cx || y === cy) { r = 0; g = 140; b = 180; }
          if (x < 2 && y < 2) { r = 255; g = 0; b = 0; }
          else if (x >= w - 2 && y < 2) { r = 0; g = 255; b = 0; }
          else if (x < 2 && y >= h - 2) { r = 0; g = 90; b = 255; }
          else if (x >= w - 2 && y >= h - 2) { r = 255; g = 220; b = 0; }
          const off = (y * w + x) * 4;
          d[off] = r; d[off + 1] = g; d[off + 2] = b; d[off + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return;
    }

    if (this.fxName === 'starfield') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, w, h);
      const cx = (w - 1) / 2, cy = (h - 1) / 2, maxR = Math.hypot(cx, cy) + 1;
      for (let i = 0; i < 24; i++) {
        const a = i * 2.3999632;
        const z = ((t * 0.75 + i / 24) % 1 + 1) % 1;
        const dist = z * z * maxR;
        const sx = Math.round(cx + Math.cos(a) * dist);
        const sy = Math.round(cy + Math.sin(a) * dist);
        const br = Math.min(255, Math.round(60 + z * 195));
        ctx.fillStyle = `rgb(${br},${br},${Math.min(255, br + 35)})`;
        ctx.fillRect(sx, sy, 1, 1);
      }
      return;
    }

    if (this.fxName === 'confetti') {
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(0, 0, w, h);
      const sparks = Math.max(1, Math.floor((w * h) / 120));
      for (let s = 0; s < sparks; s++) {
        const [r, g, b] = hsvToRgb(Math.random(), 0.95, 1.0);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(Math.floor(Math.random() * w), Math.floor(Math.random() * h), 1, 1);
      }
      return;
    }

    if (this.fxName === 'ocean') {
      for (let y = 0; y < h; y++) {
        const ny = y / Math.max(h - 1, 1);
        for (let x = 0; x < w; x++) {
          const nx = (x / Math.max(w - 1, 1)) * 4.5 * sc;
          const v = 0.5 + 0.25 * (Math.sin(nx + t * 1.5 + ny * 3) + Math.cos(nx * 1.4 - t * 1.1 + ny * 2.2));
          const off = (y * w + x) * 4;
          if (v > 0.86) { d[off] = 200; d[off + 1] = 245; d[off + 2] = 255; }
          else { d[off] = Math.round(6 + v * 20); d[off + 1] = Math.round(45 + v * 165); d[off + 2] = Math.round(95 + v * 155); }
          d[off + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return;
    }

    if (this.fxName === 'lavalamp') {
      const [r1, g1, b1] = hexToRgb(this.fxColor1 || '#ec4899');
      const [r2, g2, b2] = hexToRgb(this.fxColor2 || '#7c3aed');
      const blobs = [
        [w * (0.5 + 0.35 * Math.sin(t * 0.9)), h * (0.5 + 0.38 * Math.cos(t * 0.7))],
        [w * (0.5 + 0.35 * Math.cos(t * 1.1 + 1.5)), h * (0.5 + 0.38 * Math.sin(t * 0.8 + 0.7))],
        [w * (0.5 + 0.32 * Math.sin(t * 0.6 + 3.1)), h * (0.5 + 0.35 * Math.cos(t * 1.2 + 2.0))],
        [w * (0.5 + 0.30 * Math.cos(t * 0.8 + 4.2)), h * (0.5 + 0.32 * Math.sin(t * 0.6 + 1.1))],
      ];
      const rad = Math.max(2.5, Math.min(w, h) * 0.24 * sc);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let sum = 0;
          for (const bl of blobs) sum += (rad * rad) / ((x - bl[0]) ** 2 + (y - bl[1]) ** 2 + 1);
          const off = (y * w + x) * 4;
          if (sum > 1.35) {
            const mix = Math.min(1, (sum - 1.35) * 0.9);
            d[off] = Math.round(r2 * (1 - mix) + r1 * mix);
            d[off + 1] = Math.round(g2 * (1 - mix) + g1 * mix);
            d[off + 2] = Math.round(b2 * (1 - mix) + b1 * mix);
          } else if (sum > 0.75) {
            const gl = (sum - 0.75) / 0.6 * 0.45;
            d[off] = Math.round(r2 * gl); d[off + 1] = Math.round(g2 * gl); d[off + 2] = Math.round(b2 * gl);
          } else {
            d[off] = 6; d[off + 1] = 4; d[off + 2] = 16;
          }
          d[off + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return;
    }

    // rainbow or plasma
    for (let y = 0; y < h; y++) {
      const ny = (y / h) * 4 * sc;
      for (let x = 0; x < w; x++) {
        const nx = (x / w) * 4 * sc;
        let hue;
        if (this.fxName === 'rainbow') {
          hue = ((x / w + (y / h) * 0.5) * sc - t * 0.35) % 1;
        } else {
          const v = Math.sin(nx + t) + Math.sin(ny + t * 0.7) +
            Math.sin((nx + ny + t) * 0.6) + Math.sin(Math.hypot(nx - 2 * sc, ny - 2 * sc) + t * 1.3);
          hue = ((v + 4) / 8 + t * 0.05) % 1;
        }
        if (hue < 0) hue += 1;
        const [r, g, b] = hsvToRgb(hue, this.fxName === 'rainbow' ? 1.0 : 0.95, 1.0);
        const off = (y * w + x) * 4;
        d[off] = r; d[off + 1] = g; d[off + 2] = b; d[off + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}

function hsvToRgb(h, s, v) {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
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
