// Capture & Media Sources: Screen, Camera, Video/Image/GIF, Audio FFT, Client Effects, Pixel Animation
import { AnimatedImagePlayer } from './gif-decoder.js';

export class SourceManager {
  constructor(videoEl, imgEl) {
    this.videoEl = videoEl;
    this.imgEl = imgEl;
    this.gifPlayer = new AnimatedImagePlayer();
    this.animatorProvider = null; // Set by app.js -> AnimationStudio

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
    }
    const ctx = this.fxCtx;
    const t = ((performance.now() - this.fxStart) / 1000) * this.fxSpeed;

    if (this.fxName === 'matrix') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x++) {
        this.matrixDrops[x] += 0.35 * this.fxSpeed;
        if (this.matrixDrops[x] > h + 3) this.matrixDrops[x] = -Math.random() * 5;
        const y = Math.floor(this.matrixDrops[x]);
        if (y >= 0 && y < h) {
          ctx.fillStyle = '#d8ffe4';
          ctx.fillRect(x, y, 1, 1);
          ctx.fillStyle = '#00ff66';
          ctx.fillRect(x, y - 1, 1, 1);
        }
      }
      return;
    }

    const img = ctx.createImageData(w, h);
    const d = img.data;
    const sc = this.fxScale;

    for (let y = 0; y < h; y++) {
      const ny = (y / h) * 4 * sc;
      for (let x = 0; x < w; x++) {
        const nx = (x / w) * 4 * sc;
        let hue;
        if (this.fxName === 'rainbow') {
          hue = ((x / w + (y / h) * 0.5) * sc + t * 0.25) % 1;
        } else {
          const v = Math.sin(nx + t) + Math.sin(ny + t * 0.7) +
            Math.sin((nx + ny + t) * 0.6) + Math.sin(Math.hypot(nx - 2 * sc, ny - 2 * sc) + t * 1.2);
          hue = ((v + 4) / 8 + t * 0.05) % 1;
        }
        if (hue < 0) hue += 1;
        const [r, g, b] = hsvToRgb(hue, 0.95, 1.0);
        const off = (y * w + x) * 4;
        d[off] = r; d[off + 1] = g; d[off + 2] = b; d[off + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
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
