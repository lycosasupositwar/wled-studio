// Pro Color Calibration (R/G/B gains, Color Temp, Gamma, Test Patterns)
// & Smartphone Camera Auto-Calibration (Auto RGB/GRB, 4-Flash Orientation/Serpentine, Gray-Code 2D Mapper)

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class CalibrationStudio {
  constructor(app) {
    this.app = app;
    this.modal = document.getElementById('calibrate-modal');
    this.video = document.getElementById('cal-video');
    this.overlay = document.getElementById('cal-overlay');
    this.octx = this.overlay?.getContext('2d');
    this.capCanvas = document.createElement('canvas');
    this.capCanvas.width = 160;
    this.capCanvas.height = 120;
    this.capCtx = this.capCanvas.getContext('2d', { willReadFrequently: true });

    this.device = null;
    this.stream = null;
    this.activePattern = 'colorbars';
    this.busy = false;
    this._saveTimer = null;

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('cal-close')?.addEventListener('click', () => this.close());
    this.modal?.querySelector('.modal-backdrop')?.addEventListener('click', () => this.close());

    // Live Test Patterns
    document.querySelectorAll('[data-cal-pat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activePattern = btn.dataset.calPat;
        this.pushPattern(this.activePattern);
      });
    });

    // Live Color Calibration Sliders
    const liveIds = ['cal-gain-r', 'cal-gain-g', 'cal-gain-b', 'cal-temp', 'cal-gamma'];
    liveIds.forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => {
        this._syncSliderLabels();
        clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => this.saveColorSettings(true), 120);
      });
    });

    document.getElementById('btn-cal-reset-color')?.addEventListener('click', () => {
      document.getElementById('cal-gain-r').value = 100;
      document.getElementById('cal-gain-g').value = 100;
      document.getElementById('cal-gain-b').value = 100;
      document.getElementById('cal-temp').value = 0;
      document.getElementById('cal-gamma').value = 10; // 1.0 (ideal for WLED)
      this._syncSliderLabels();
      this.saveColorSettings(true);
      this.app.toast('Couleurs réinitialisées (Gamma 1.0 recommandé WLED)', 'ok');
    });

    document.getElementById('btn-cal-clear-map')?.addEventListener('click', async () => {
      if (!this.device) return;
      this.device.customMap = [];
      await this._saveDevice();
      this._updateMapBadge();
      this._drawMapEditor();
      this.app.toast('CustomMap caméra effacée (retour au mapping standard)', 'ok');
    });

    document.getElementById('btn-cal-export-ledmap')?.addEventListener('click', async () => {
      if (!this.device) return;
      this._setStatus('📤 Export de /ledmap.json vers WLED...');
      const resp = await fetch(`api/wled/ledmap/export?deviceId=${encodeURIComponent(this.device.id)}`, { method: 'POST' });
      if (resp.ok) {
        this._setStatus('✅ /ledmap.json envoyé dans WLED ! Redémarrez WLED pour l’activer hors-ligne.');
        this.app.toast(`📤 /ledmap.json flashé dans ${this.device.name} !`, 'ok');
      } else {
        this._setStatus('❌ Impossible d’envoyer /ledmap.json vers WLED.');
      }
    });

    // 1-Click Geometric CustomMap Shape Presets (No camera required!)
    document.querySelectorAll('[data-cal-shape]').forEach((btn) => {
      btn.addEventListener('click', () => this.applyGeometricShape(btn.dataset.calShape));
    });

    // AR Background Photo (freeze camera frame or upload room photo behind LED dots)
    this.arBgImg = null;
    document.getElementById('btn-cal-ar-snap')?.addEventListener('click', () => this.captureARPhoto());
    const arFile = document.getElementById('cal-ar-file');
    document.getElementById('btn-cal-ar-upload')?.addEventListener('click', () => arFile?.click());
    arFile?.addEventListener('change', (e) => {
      if (e.target.files[0]) { this.loadARPhotoFile(e.target.files[0]); arFile.value = ''; }
    });

    // Live CustomMap Angle (0-360°) & Zoom (50-200%) sliders
    ['cal-map-angle', 'cal-map-zoom'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => {
        this._syncMapTransformLabels();
        this._drawMapEditor();
        clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => this.saveMapTransform(), 120);
      });
    });

    // Bidirectional xLights .xmodel & CustomMap JSON Export / Import
    document.getElementById('btn-cal-export-xmodel')?.addEventListener('click', () => this.exportXModel());
    document.getElementById('btn-cal-export-mapjson')?.addEventListener('click', () => this.exportMapJSON());
    const impX = document.getElementById('cal-import-xmodel');
    document.getElementById('btn-cal-import-xmodel')?.addEventListener('click', () => impX?.click());
    impX?.addEventListener('change', (e) => {
      if (e.target.files[0]) { this.importXModelOrJSON(e.target.files[0]); impX.value = ''; }
    });

    // Interactive Drag & Drop LED fine-tuning on #cal-overlay
    this._dragIdx = -1;
    if (this.overlay) {
      this.overlay.style.pointerEvents = 'auto';
      this.overlay.addEventListener('pointerdown', (e) => this._onOverlayDown(e));
      this.overlay.addEventListener('pointermove', (e) => this._onOverlayMove(e));
      window.addEventListener('pointerup', () => this._onOverlayUp());
    }

    // Camera Controls
    document.getElementById('btn-cal-cam-start')?.addEventListener('click', () => this.startCamera());
    document.getElementById('btn-cal-auto-rgb')?.addEventListener('click', () => this.runAutoColorOrder());
    document.getElementById('btn-cal-auto-orient')?.addEventListener('click', () => this.runFastOrientation());
    document.getElementById('btn-cal-auto-gray')?.addEventListener('click', () => this.runGrayCodeMapper());
  }

  open(dev) {
    if (!dev) return;
    this.device = { ...dev };
    document.getElementById('cal-dev-title').textContent = `🎯 Calibration — ${dev.name} (${dev.width}×${dev.height})`;
    document.getElementById('cal-gain-r').value = Math.round((dev.gainR || 1.0) * 100);
    document.getElementById('cal-gain-g').value = Math.round((dev.gainG || 1.0) * 100);
    document.getElementById('cal-gain-b').value = Math.round((dev.gainB || 1.0) * 100);
    document.getElementById('cal-temp').value = dev.colorTemp || 0;
    document.getElementById('cal-gamma').value = Math.round((dev.gamma || 1.0) * 10);
    const angEl = document.getElementById('cal-map-angle');
    if (angEl) angEl.value = dev.mapAngle || 0;
    const zmEl = document.getElementById('cal-map-zoom');
    if (zmEl) zmEl.value = Math.round((dev.mapZoom || 1.0) * 100);
    this._syncSliderLabels();
    this._syncMapTransformLabels();
    this._updateMapBadge();
    this._drawMapEditor();
    this._setStatus('Prêt — ajustez les couleurs en direct, choisissez une forme ou démarrez la caméra.');
    this.modal?.classList.remove('hidden');
    this.pushPattern('colorbars');
  }

  close() {
    this.stopCamera();
    this.modal?.classList.add('hidden');
  }

  _syncSliderLabels() {
    document.getElementById('val-cal-r').textContent = `${document.getElementById('cal-gain-r').value}%`;
    document.getElementById('val-cal-g').textContent = `${document.getElementById('cal-gain-g').value}%`;
    document.getElementById('val-cal-b').textContent = `${document.getElementById('cal-gain-b').value}%`;
    const t = Number(document.getElementById('cal-temp').value);
    document.getElementById('val-cal-temp').textContent = t === 0 ? 'Neutre' : (t < 0 ? `Chaud ${t}` : `Froid +${t}`);
    document.getElementById('val-cal-gamma').textContent = (Number(document.getElementById('cal-gamma').value) / 10).toFixed(1);
  }

  _updateMapBadge() {
    const el = document.getElementById('cal-map-badge');
    if (!el || !this.device) return;
    const hasMap = Array.isArray(this.device.customMap) && this.device.customMap.length >= 4;
    el.textContent = hasMap
      ? `✅ Mapping Caméra actif (${Math.floor(this.device.customMap.length / 2)} LEDs)`
      : `Mapping standard (${this.device.serpentine ? 'Serpentin' : 'Progressif'} • ${this.device.colorOrder})`;
  }

  _setStatus(msg) {
    const el = document.getElementById('cal-cam-status');
    if (el) el.textContent = msg;
  }

  async saveColorSettings(repush = false) {
    if (!this.device) return;
    this.device.gainR = Number(document.getElementById('cal-gain-r').value) / 100;
    this.device.gainG = Number(document.getElementById('cal-gain-g').value) / 100;
    this.device.gainB = Number(document.getElementById('cal-gain-b').value) / 100;
    this.device.colorTemp = Number(document.getElementById('cal-temp').value);
    this.device.gamma = Number(document.getElementById('cal-gamma').value) / 10;
    await this._saveDevice();
    if (repush) await this.pushPattern(this.activePattern);
  }

  async _saveDevice() {
    if (!this.device) return;
    await fetch('api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.device),
    });
    await this.app.loadConfig();
  }

  async pushPattern(pattern = 'colorbars') {
    if (!this.device) return;
    this.app.stopStream();
    await fetch('api/calibrate/pattern', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: this.device.id, pattern }),
    });
  }

  async _flashRaw(payload) {
    await fetch('api/calibrate/raw', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: this.device.id, ...payload }),
    });
  }

  /* ---- Camera Capture Helpers ---- */
  async startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      this._setStatus('❌ Caméra indisponible (utilisez l’URL HTTPS :8443 sur smartphone).');
      return false;
    }
    try {
      this.stopCamera();
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      this._setStatus('📷 Caméra prête ! Visez votre matrice LED puis lancez un test ci-dessous.');
      return true;
    } catch {
      this._setStatus('❌ Accès caméra refusé ou HTTPS requis (utilisez le port :8443).');
      return false;
    }
  }

  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  _grabFrame() {
    const w = this.capCanvas.width, h = this.capCanvas.height;
    this.capCtx.drawImage(this.video, 0, 0, w, h);
    return new Uint8ClampedArray(this.capCtx.getImageData(0, 0, w, h).data);
  }

  _findBrightCentroid(frame, dark) {
    const w = this.capCanvas.width, h = this.capCanvas.height;
    let maxDiff = 0;
    const diffs = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const d = Math.max(0, frame[o] - dark[o]) + Math.max(0, frame[o + 1] - dark[o + 1]) + Math.max(0, frame[o + 2] - dark[o + 2]);
      diffs[i] = d;
      if (d > maxDiff) maxDiff = d;
    }
    if (maxDiff < 35) return null;
    const thresh = maxDiff * 0.65;
    let sx = 0, sy = 0, sw = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = diffs[y * w + x];
        if (d >= thresh) {
          sx += x * d; sy += y * d; sw += d;
        }
      }
    }
    return sw > 0 ? { x: sx / sw, y: sy / sw, strength: maxDiff } : null;
  }

  /* ---- 1. Auto-Detect Color Order (RGB / GRB / BRG...) ---- */
  async runAutoColorOrder() {
    if (this.busy || !this.device) return;
    if (!this.stream && !(await this.startCamera())) return;
    this.busy = true;
    try {
      this._setStatus('⏳ Détection Ordre Couleurs : référence sombre...');
      await this._flashRaw({ mode: 'dark' });
      await wait(260);
      const dark = this._grabFrame();

      const detected = [];
      for (let ch = 0; ch < 3; ch++) {
        this._setStatus(`⏳ Flash canal brut #${ch + 1}/3...`);
        await this._flashRaw({ mode: 'channel', channel: ch, level: 80 });
        await wait(280);
        const fr = this._grabFrame();
        let dR = 0, dG = 0, dB = 0;
        for (let i = 0; i < fr.length; i += 4) {
          const r = Math.max(0, fr[i] - dark[i]);
          const g = Math.max(0, fr[i + 1] - dark[i + 1]);
          const b = Math.max(0, fr[i + 2] - dark[i + 2]);
          if (r + g + b > 45) { dR += r; dG += g; dB += b; }
        }
        const dom = dR >= dG && dR >= dB ? 'R' : (dG >= dR && dG >= dB ? 'G' : 'B');
        detected.push(dom);
      }
      await this._flashRaw({ mode: 'dark' });

      const order = detected.join('');
      const valid = ['RGB', 'GRB', 'BRG', 'RBG', 'BGR', 'GBR'];
      if (valid.includes(order)) {
        this.device.colorOrder = order;
        await this._saveDevice();
        this._updateMapBadge();
        this._setStatus(`✅ Ordre détecté automatiquement : ${order} (enregistré !)`);
        this.app.toast(`🎨 Ordre couleurs détecté : ${order} !`, 'ok');
        await this.pushPattern('colorbars');
      } else {
        this._setStatus(`⚠️ Lecture ambiguë (${order}) — baissez la lumière ambiante et réessayez.`);
      }
    } finally {
      this.busy = false;
    }
  }

  /* ---- 2. Fast 4-Flash Orientation & Serpentine Auto-Detect ---- */
  async runFastOrientation() {
    if (this.busy || !this.device) return;
    if (!this.stream && !(await this.startCamera())) return;
    this.busy = true;
    try {
      const W = this.device.width || 16;
      const H = this.device.height || 16;
      this._setStatus('⏳ Calibration rapide (4 flashes) : ne bougez pas...');
      await this._flashRaw({ mode: 'dark' });
      await wait(260);
      const dark = this._grabFrame();

      const probeLED = async (idx, label) => {
        this._setStatus(`⏳ Repérage ${label} (LED #${idx})...`);
        await this._flashRaw({ mode: 'led', index: idx, level: 130 });
        await wait(260);
        return this._findBrightCentroid(this._grabFrame(), dark);
      };

      const p0 = await probeLED(0, 'Coin Départ');
      const p1 = await probeLED(W - 1, 'Fin Ligne 1');
      const p2 = await probeLED(W, 'Début Ligne 2');
      const pEnd = await probeLED(W * H - 1, 'Dernière LED');
      await this._flashRaw({ mode: 'dark' });

      if (!p0 || !p1 || !p2 || !pEnd) {
        this._setStatus('⚠️ Certaines LEDs n’ont pas été vues — cadrez bien toute la matrice dans un endroit sombre.');
        return;
      }

      // Draw detected points on overlay
      if (this.octx) {
        this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
        const sx = this.overlay.width / this.capCanvas.width;
        const sy = this.overlay.height / this.capCanvas.height;
        [[p0, '#ef4444', '0'], [p1, '#22c55e', 'W-1'], [p2, '#3b82f6', 'W'], [pEnd, '#facc15', 'END']].forEach(([pt, col, txt]) => {
          this.octx.fillStyle = col;
          this.octx.beginPath();
          this.octx.arc(pt.x * sx, pt.y * sy, 6, 0, Math.PI * 2);
          this.octx.fill();
          this.octx.fillStyle = '#fff';
          this.octx.fillText(txt, pt.x * sx + 8, pt.y * sy + 4);
        });
      }

      const vertical = Math.abs(p1.y - p0.y) > Math.abs(p1.x - p0.x);
      const dToP1 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const dToP0 = Math.hypot(p2.x - p0.x, p2.y - p0.y);
      const serpentine = dToP1 < dToP0;
      const flipX = vertical ? (pEnd.x < p0.x) : (p1.x < p0.x);
      const flipY = vertical ? (p1.y < p0.y) : (pEnd.y < p0.y);

      this.device.serpentine = serpentine;
      this.device.serpentineDir = vertical ? 'vertical' : 'horizontal';
      this.device.flipX = flipX;
      this.device.flipY = flipY;
      this.device.customMap = [];
      await this._saveDevice();
      this._updateMapBadge();
      const summary = `${serpentine ? 'Serpentin' : 'Progressif'} ${vertical ? 'Vertical' : 'Horizontal'} • Miroir H:${flipX ? 'Oui' : 'Non'} V:${flipY ? 'Oui' : 'Non'}`;
      this._setStatus(`✅ Calibré : ${summary}`);
      this.app.toast(`🧭 Orientation & Serpentin calibrés automatiquement !`, 'ok');
      await this.pushPattern('colorbars');
    } finally {
      this.busy = false;
    }
  }

  /* ---- 3. Full Binary Gray-Code 2D LED Mapper (~3s for 256-1024 LEDs!) ---- */
  async runGrayCodeMapper() {
    if (this.busy || !this.device) return;
    if (!this.stream && !(await this.startCamera())) return;
    this.busy = true;
    try {
      const W = this.device.width || 16;
      const H = this.device.height || 16;
      const N = W * H;
      const bits = Math.ceil(Math.log2(Math.max(2, N)));
      const cw = this.capCanvas.width, ch = this.capCanvas.height;

      this._setStatus(`⏳ Mapping Binaire (${bits} flashes) — gardez le téléphone 100 % immobile !`);
      await this._flashRaw({ mode: 'dark' });
      await wait(260);
      const dark = this._grabFrame();

      // All-on reference (sum of channel 0,1,2) -> use colorbars white at low level
      await this._flashRaw({ mode: 'channel', channel: 0, level: 55 });
      await wait(240);
      const refOn = this._grabFrame();

      const bitFrames = [];
      for (let b = 0; b < bits; b++) {
        this._setStatus(`⏳ Capture bit ${b + 1} / ${bits}...`);
        await this._flashRaw({ mode: 'graybit', bit: b, level: 60 });
        await wait(230);
        bitFrames.push(this._grabFrame());
      }
      await this._flashRaw({ mode: 'dark' });

      // Decode Gray code for every camera pixel that lit up
      const sumX = new Float64Array(N);
      const sumY = new Float64Array(N);
      const cnt = new Uint32Array(N);
      let minX = cw, maxX = 0, minY = ch, maxY = 0;

      const grayToBin = (g) => {
        let bin = g;
        for (let shift = 1; shift < 16; shift <<= 1) bin ^= (bin >> shift);
        return bin;
      };

      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const o = (y * cw + x) * 4;
          const dRef = (refOn[o] - dark[o]) + (refOn[o + 1] - dark[o + 1]) + (refOn[o + 2] - dark[o + 2]);
          if (dRef < 28) continue;
          let gray = 0;
          for (let b = 0; b < bits; b++) {
            const fr = bitFrames[b];
            const dBit = (fr[o] - dark[o]) + (fr[o + 1] - dark[o + 1]) + (fr[o + 2] - dark[o + 2]);
            if (dBit > dRef * 0.42) gray |= (1 << b);
          }
          const idx = grayToBin(gray);
          if (idx >= 0 && idx < N) {
            sumX[idx] += x; sumY[idx] += y; cnt[idx]++;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }

      let found = 0;
      for (let i = 0; i < N; i++) if (cnt[i] > 0) found++;
      if (found < Math.max(4, N * 0.15)) {
        this._setStatus(`⚠️ Seulement ${found}/${N} LEDs détectées — posez le téléphone stable dans une pièce sombre et réessayez.`);
        return;
      }

      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const customMap = new Array(N * 2);
      for (let i = 0; i < N; i++) {
        if (cnt[i] > 0) {
          customMap[i * 2] = Math.max(0, Math.min(1000, Math.round(((sumX[i] / cnt[i] - minX) / spanX) * 1000)));
          customMap[i * 2 + 1] = Math.max(0, Math.min(1000, Math.round(((sumY[i] / cnt[i] - minY) / spanY) * 1000)));
        } else {
          // Interpolate missed LED from nearest neighbor or logical fallback
          customMap[i * 2] = Math.round(((i % W) / Math.max(1, W - 1)) * 1000);
          customMap[i * 2 + 1] = Math.round((Math.floor(i / W) / Math.max(1, H - 1)) * 1000);
        }
      }

      // Draw detected LED map preview on overlay
      if (this.octx) {
        this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
        for (let i = 0; i < N; i++) {
          this.octx.fillStyle = cnt[i] > 0 ? '#22c55e' : '#f59e0b';
          const px = (customMap[i * 2] / 1000) * this.overlay.width;
          const py = (customMap[i * 2 + 1] / 1000) * this.overlay.height;
          this.octx.fillRect(px - 2, py - 2, 4, 4);
        }
      }

      this.device.customMap = customMap;
      await this._saveDevice();
      this._updateMapBadge();
      this._drawMapEditor();
      this._setStatus(`✅ Mapping Binaire terminé : ${found}/${N} LEDs repérées et enregistrées !`);
      this.app.toast(`📷 Auto-Mapping Gray Code appliqué (${found}/${N} LEDs) !`, 'ok');
      await this.pushPattern('colorbars');
    } finally {
      this.busy = false;
    }
  }

  /* ---- 4. 1-Click Geometric Shape Presets (Tree, Circle, Spiral, TV Outline, Heart, Diamond 45°) ---- */
  async applyGeometricShape(shape) {
    if (!this.device) return;
    const W = this.device.width || 16;
    const H = this.device.height || 16;
    const N = Math.max(8, W * H);
    const map = new Array(N * 2);

    for (let i = 0; i < N; i++) {
      const t = i / Math.max(1, N - 1);
      let nx = 0.5, ny = 0.5;
      if (shape === 'tree') {
        // Conical Christmas Tree zigzag from bottom to top
        ny = 0.94 - t * 0.88;
        const halfW = 0.04 + (1 - t) * 0.44;
        const turns = Math.max(4, Math.round(Math.sqrt(N) * 0.8));
        nx = 0.5 + Math.sin(t * turns * Math.PI * 2) * halfW;
      } else if (shape === 'circle') {
        const a = t * Math.PI * 2 - Math.PI / 2;
        nx = 0.5 + Math.cos(a) * 0.44;
        ny = 0.5 + Math.sin(a) * 0.44;
      } else if (shape === 'spiral') {
        const r = 0.04 + Math.sqrt(t) * 0.44;
        const a = t * Math.PI * 2 * Math.max(3, Math.sqrt(N) * 0.45);
        nx = 0.5 + Math.cos(a) * r;
        ny = 0.5 + Math.sin(a) * r;
      } else if (shape === 'tv') {
        // Clockwise TV perimeter for Ambilight strips
        const p = t * 4;
        if (p < 1) { nx = 0.06 + p * 0.88; ny = 0.06; }
        else if (p < 2) { nx = 0.94; ny = 0.06 + (p - 1) * 0.88; }
        else if (p < 3) { nx = 0.94 - (p - 2) * 0.88; ny = 0.94; }
        else { nx = 0.06; ny = 0.94 - (p - 3) * 0.88; }
      } else if (shape === 'heart') {
        const a = t * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(a), 3);
        const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
        nx = 0.5 + (hx / 38);
        ny = 0.5 + (hy / 38);
      } else if (shape === 'diamond') {
        // 45-degree rotated square matrix!
        const gx = ((i % W) / Math.max(1, W - 1)) - 0.5;
        const gy = (Math.floor(i / W) / Math.max(1, H - 1)) - 0.5;
        const c = Math.SQRT1_2;
        nx = 0.5 + (gx * c - gy * c) * 0.68;
        ny = 0.5 + (gx * c + gy * c) * 0.68;
      }
      map[i * 2] = Math.max(0, Math.min(1000, Math.round(nx * 1000)));
      map[i * 2 + 1] = Math.max(0, Math.min(1000, Math.round(ny * 1000)));
    }

    this.device.customMap = map;
    await this._saveDevice();
    this._updateMapBadge();
    this._drawMapEditor();
    this._setStatus(`✅ Forme "${shape}" appliquée (${N} LEDs) — glissez un point pour ajuster !`);
    this.app.toast(`✨ Forme "${shape}" appliquée au panneau !`, 'ok');
    await this.pushPattern('colorbars');
  }

  /* ---- 5. Interactive Visual Editor (AR Photo + Drag any LED dot + xLights .xmodel) ---- */
  _syncMapTransformLabels() {
    const a = document.getElementById('cal-map-angle')?.value || 0;
    const z = document.getElementById('cal-map-zoom')?.value || 100;
    const la = document.getElementById('val-cal-angle');
    if (la) la.textContent = `${a}°`;
    const lz = document.getElementById('val-cal-zoom');
    if (lz) lz.textContent = `${z}%`;
  }

  async saveMapTransform() {
    if (!this.device) return;
    this.device.mapAngle = Number(document.getElementById('cal-map-angle')?.value) || 0;
    this.device.mapZoom = Math.max(0.5, Math.min(2.0, (Number(document.getElementById('cal-map-zoom')?.value) || 100) / 100));
    await this._saveDevice();
    await this.pushPattern(this.activePattern);
  }

  captureARPhoto() {
    if (!this.stream || !this.video.videoWidth) {
      return this.app.toast('Activez d’abord la caméra (ou importez une photo)', 'err');
    }
    const c = document.createElement('canvas');
    c.width = this.overlay.width; c.height = this.overlay.height;
    c.getContext('2d').drawImage(this.video, 0, 0, c.width, c.height);
    this.arBgImg = c;
    this._drawMapEditor();
    this.app.toast('📸 Photo de fond AR capturée ! Glissez les points LED directement dessus.', 'ok');
  }

  loadARPhotoFile(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = this.overlay.width; c.height = this.overlay.height;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      this.arBgImg = c;
      this._drawMapEditor();
      this.app.toast('🖼️ Photo de fond AR chargée !', 'ok');
    };
    img.src = url;
  }

  /** Exports the current CustomMap (camera scan or shape) as a 100% compliant xLights .xmodel XML file! */
  exportXModel() {
    if (!this.device) return;
    const W = this.device.width || 16;
    const H = this.device.height || 16;
    const map = (Array.isArray(this.device.customMap) && this.device.customMap.length >= 4)
      ? this.device.customMap
      : null;
    if (!map) {
      return this.app.toast('Scannez d’abord les LEDs (Code Binaire) ou choisissez une forme avant d’exporter en .xmodel', 'err');
    }
    const n = Math.floor(map.length / 2);
    // Use high-precision grid (up to 48x48) so xLights preserves exact camera-scanned 2D geometry
    const gW = Math.max(16, Math.min(48, Math.max(W, Math.round(Math.sqrt(n) * 2))));
    const gH = Math.max(16, Math.min(48, Math.max(H, Math.round(Math.sqrt(n) * 2))));
    const grid = Array.from({ length: gH }, () => new Array(gW).fill(''));

    const rad = ((this.device.mapAngle || 0) * Math.PI) / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad);
    const zoom = this.device.mapZoom || 1.0;

    for (let i = 0; i < n; i++) {
      const fx = (map[i * 2] - 500) / zoom;
      const fy = (map[i * 2 + 1] - 500) / zoom;
      const rx = fx * cosA - fy * sinA + 500;
      const ry = fx * sinA + fy * cosA + 500;
      let gx = Math.max(0, Math.min(gW - 1, Math.round((rx / 1000) * (gW - 1))));
      let gy = Math.max(0, Math.min(gH - 1, Math.round((ry / 1000) * (gH - 1))));
      // Avoid collision if two LEDs land on the exact same cell
      if (grid[gy][gx] !== '') {
        outer: for (let r = 1; r <= 3; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              const nx = gx + dx, ny = gy + dy;
              if (nx >= 0 && nx < gW && ny >= 0 && ny < gH && grid[ny][nx] === '') {
                gx = nx; gy = ny; break outer;
              }
            }
          }
        }
      }
      grid[gy][gx] = String(i + 1); // xLights nodes are 1-based!
    }

    const customModelAttr = grid.map((row) => row.join(',')).join(';');
    const safeName = (this.device.name || 'WLED_Studio_Model').replace(/["&<>]/g, '');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<custommodel name="${safeName}" parm1="${gW}" parm2="${gH}" StringType="RGB Nodes" Transparency="0" PixelSize="2" ModelBrightness="" Antialias="1" StrandNames="" NodeNames="" CustomModel="${customModelAttr}" SourceVersion="2024.1" />\n`;

    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${safeName.replace(/\s+/g, '_')}.xmodel`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.app.toast(`📤 Modèle xLights "${safeName}.xmodel" exporté (${n} LEDs, grille ${gW}×${gH}) !`, 'ok');
  }

  exportMapJSON() {
    if (!this.device?.customMap?.length) return this.app.toast('Aucun CustomMap actif à exporter', 'err');
    const data = {
      name: this.device.name,
      width: this.device.width,
      height: this.device.height,
      mapAngle: this.device.mapAngle || 0,
      mapZoom: this.device.mapZoom || 1.0,
      customMap: this.device.customMap,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(this.device.name || 'custommap').replace(/\s+/g, '_')}.ledmap.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.app.toast('💾 CustomMap JSON exporté !', 'ok');
  }

  async importXModelOrJSON(file) {
    if (!this.device) return;
    try {
      const txt = await file.text();
      if (file.name.toLowerCase().endsWith('.xmodel') || txt.trim().startsWith('<')) {
        const doc = new DOMParser().parseFromString(txt, 'application/xml');
        const el = doc.querySelector('custommodel');
        const raw = el?.getAttribute('CustomModel');
        if (!raw) throw new Error('Attribut CustomModel introuvable');
        const rows = raw.split(';');
        const gH = rows.length;
        const gW = Math.max(...rows.map((r) => r.split(',').length));
        const nodes = [];
        rows.forEach((rowStr, y) => {
          rowStr.split(',').forEach((cell, x) => {
            const idx = parseInt(cell.trim(), 10);
            if (!Number.isNaN(idx) && idx > 0) {
              nodes.push({ idx, x, y });
            }
          });
        });
        if (nodes.length === 0) throw new Error('Aucun nœud LED');
        const maxIdx = Math.max(...nodes.map((n) => n.idx));
        const map = new Array(maxIdx * 2).fill(500);
        nodes.forEach((n) => {
          map[(n.idx - 1) * 2] = Math.round((n.x / Math.max(1, gW - 1)) * 1000);
          map[(n.idx - 1) * 2 + 1] = Math.round((n.y / Math.max(1, gH - 1)) * 1000);
        });
        this.device.customMap = map;
        await this._saveDevice();
        this._updateMapBadge();
        this._drawMapEditor();
        this.app.toast(`📥 Modèle xLights importé (${nodes.length} LEDs) !`, 'ok');
      } else {
        const parsed = JSON.parse(txt);
        if (!Array.isArray(parsed.customMap)) throw new Error();
        this.device.customMap = parsed.customMap;
        if (parsed.mapAngle !== undefined) this.device.mapAngle = parsed.mapAngle;
        if (parsed.mapZoom !== undefined) this.device.mapZoom = parsed.mapZoom;
        await this._saveDevice();
        this._updateMapBadge();
        this._drawMapEditor();
        this.app.toast(`📥 CustomMap JSON importé (${Math.floor(parsed.customMap.length / 2)} LEDs) !`, 'ok');
      }
    } catch {
      this.app.toast('Fichier .xmodel ou .json invalide', 'err');
    }
  }

  _drawMapEditor() {
    if (!this.octx || !this.overlay) return;
    const ow = this.overlay.width, oh = this.overlay.height;
    this.octx.clearRect(0, 0, ow, oh);
    if (this.arBgImg) {
      this.octx.save();
      this.octx.globalAlpha = 0.65;
      this.octx.drawImage(this.arBgImg, 0, 0, ow, oh);
      this.octx.restore();
    }
    const map = this.device?.customMap;
    if (!Array.isArray(map) || map.length < 4) return;
    const n = Math.floor(map.length / 2);
    const rad = ((Number(document.getElementById('cal-map-angle')?.value) || 0) * Math.PI) / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad);
    const zoom = (Number(document.getElementById('cal-map-zoom')?.value) || 100) / 100;
    const pt = (i) => {
      const fx = (map[i * 2] - 500) / zoom;
      const fy = (map[i * 2 + 1] - 500) / zoom;
      return [((fx * cosA - fy * sinA + 500) / 1000) * ow, ((fx * sinA + fy * cosA + 500) / 1000) * oh];
    };
    this.octx.strokeStyle = 'rgba(34,211,238,0.32)';
    this.octx.lineWidth = 1;
    this.octx.beginPath();
    for (let i = 0; i < n; i++) {
      const [x, y] = pt(i);
      if (i === 0) this.octx.moveTo(x, y); else this.octx.lineTo(x, y);
    }
    this.octx.stroke();
    for (let i = 0; i < n; i++) {
      const [x, y] = pt(i);
      this.octx.fillStyle = i === this._dragIdx ? '#facc15' : (i === 0 ? '#ef4444' : '#22d3ee');
      this.octx.beginPath();
      this.octx.arc(x, y, i === this._dragIdx ? 5 : 2.6, 0, Math.PI * 2);
      this.octx.fill();
    }
  }

  _onOverlayDown(e) {
    const map = this.device?.customMap;
    if (!Array.isArray(map) || map.length < 4) return;
    const rect = this.overlay.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 1000;
    const ny = ((e.clientY - rect.top) / rect.height) * 1000;
    let best = -1, bestD = 55;
    for (let i = 0; i < map.length / 2; i++) {
      const d = Math.hypot(map[i * 2] - nx, map[i * 2 + 1] - ny);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) {
      this._dragIdx = best;
      this._drawMapEditor();
    }
  }

  _onOverlayMove(e) {
    if (this._dragIdx < 0 || !this.device?.customMap) return;
    const rect = this.overlay.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
    const ny = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
    this.device.customMap[this._dragIdx * 2] = nx;
    this.device.customMap[this._dragIdx * 2 + 1] = ny;
    this._drawMapEditor();
  }

  async _onOverlayUp() {
    if (this._dragIdx < 0) return;
    this._dragIdx = -1;
    this._drawMapEditor();
    await this._saveDevice();
  }
}
