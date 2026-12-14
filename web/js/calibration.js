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
    this.capCanvas.width = 320;
    this.capCanvas.height = 240;
    this.capCtx = this.capCanvas.getContext('2d', { willReadFrequently: true });

    this.device = null;
    this.stream = null;
    this.activePattern = 'colorbars';
    this.busy = false;
    this._saveTimer = null;
    this.detectedWLEDPanels = null;
    this._tw3d = null; // Multi-pass Twinkly-style 3D mapping session

    this._bindEvents();
    this._syncCameraButtons();
  }

  _syncCameraButtons() {
    const ready = Boolean(this.stream);
    const camBtnIds = ['btn-cal-auto-rgb', 'btn-cal-auto-orient', 'btn-cal-auto-gray', 'btn-cal-ar-snap', 'btn-cal-twinkly-start'];
    camBtnIds.forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.disabled = !ready;
      btn.title = ready ? '' : 'Activez d’abord la caméra pour utiliser la calibration visuelle';
    });
    const nextBtn = document.getElementById('btn-cal-twinkly-next');
    const finBtn = document.getElementById('btn-cal-twinkly-finish');
    if (nextBtn) nextBtn.disabled = !ready || !this._tw3d;
    if (finBtn) finBtn.disabled = !this._tw3d;
  }

  _requireCamera() {
    if (!this.stream) {
      this._setStatus('📷 Activez d’abord la caméra avant de lancer la calibration.');
      this.app.toast('📷 Activez d’abord la caméra avant de calibrer !', 'err');
      return false;
    }
    return true;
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

    document.getElementById('btn-cal-push-wled-cfg')?.addEventListener('click', async () => {
      if (!this.device) return;
      const panels = Array.isArray(this.detectedWLEDPanels) && this.detectedWLEDPanels.length > 0
        ? this.detectedWLEDPanels
        : null;
      const desc = panels && panels.length > 1
        ? `${panels.length} dalles ${panels[0].w}×${panels[0].h}`
        : `${this.device.flipY ? 'Bas' : 'Haut'}-${this.device.flipX ? 'Droite' : 'Gauche'} • ${this.device.serpentineDir === 'vertical' ? 'Vertical' : 'Horizontal'} • ${this.device.serpentine ? 'Serpentin' : 'Progressif'}`;
      this._setStatus(`📤 Envoi de la config 2D (${desc}) vers WLED...`);
      const resp = await fetch(`api/wled/matrix-cfg/push?deviceId=${encodeURIComponent(this.device.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(panels ? { panels } : {}),
      });
      if (resp.ok) {
        this._setStatus(`✅ Config 2D enregistrée dans WLED (${desc}) !`);
        this.app.toast(`📤 Config 2D WLED corrigée (${desc}) !`, 'ok');
      } else {
        this._setStatus('❌ Impossible d’écrire /json/cfg sur WLED (vérifiez que le contrôleur est en ligne).');
        this.app.toast('Échec de l’envoi de la config 2D vers WLED', 'err');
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
    document.getElementById('btn-cal-twinkly-start')?.addEventListener('click', () => this.startTwinkly3DScan());
    document.getElementById('btn-cal-twinkly-next')?.addEventListener('click', () => this.runTwinkly3DPass());
    document.getElementById('btn-cal-twinkly-finish')?.addEventListener('click', () => this.finishTwinkly3DScan());
  }

  open(dev) {
    if (!dev) return;
    this.device = { ...dev };
    this.detectedWLEDPanels = null;
    this._tw3d = null;
    const cntEl = document.getElementById('cal-twinkly-counts');
    if (cntEl) cntEl.textContent = 'Prêt';
    this._syncCameraButtons();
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
      this._syncCameraButtons();
      this._setStatus('📷 Caméra prête ! Visez votre matrice LED puis lancez un test ci-dessous.');
      return true;
    } catch {
      this._syncCameraButtons();
      this._setStatus('❌ Accès caméra refusé ou HTTPS requis (utilisez le port :8443).');
      return false;
    }
  }

  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this._syncCameraButtons();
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

  async _grabAveragedFrame() {
    const f1 = this._grabFrame();
    await wait(90);
    const f2 = this._grabFrame();
    const out = new Uint8ClampedArray(f1.length);
    for (let i = 0; i < f1.length; i++) out[i] = (f1[i] + f2[i]) >> 1;
    return out;
  }

  /* ---- 1. Auto-Detect Color Order (RGB / GRB / BRG...) ---- */
  async runAutoColorOrder() {
    if (this.busy || !this.device) return;
    if (!this._requireCamera()) return;
    this.busy = true;
    try {
      this._setStatus('⏳ Détection Ordre Couleurs : référence sombre...');
      await this._flashRaw({ mode: 'dark' });
      await wait(550);
      const dark = await this._grabAveragedFrame();

      const detected = [];
      for (let ch = 0; ch < 3; ch++) {
        this._setStatus(`⏳ Flash canal brut #${ch + 1}/3...`);
        await this._flashRaw({ mode: 'channel', channel: ch, level: 80 });
        await wait(600);
        const fr = await this._grabAveragedFrame();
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

  /* ---- 2. Exact Topology Auto-Detect (Single panel OR chained 8x8 multi-tiles -> e.g. 4x 8x8 = 16x16!) ---- */
  async runFastOrientation() {
    if (this.busy || !this.device) return;
    if (!this._requireCamera()) return;
    this.busy = true;
    try {
      const W = this.device.width || 16;
      const H = this.device.height || 16;
      const N = W * H;
      this.detectedWLEDPanels = null;
      this._setStatus('⏳ Calibration topologie : référence sombre...');
      await this._flashRaw({ mode: 'dark' });
      await wait(550);
      const dark = await this._grabAveragedFrame();

      const probeLED = async (idx, label) => {
        this._setStatus(`⏳ Repérage ${label} (LED #${idx})...`);
        await this._flashRaw({ mode: 'led', index: idx, level: 155 });
        await wait(550);
        return this._findBrightCentroid(await this._grabAveragedFrame(), dark);
      };

      const p0 = await probeLED(0, 'First LED #0');
      const pNext = await probeLED(1, 'LED #1');
      const pEnd = await probeLED(N - 1, 'Dernière LED');
      if (!p0 || !pNext || !pEnd) {
        await this._flashRaw({ mode: 'dark' });
        this._setStatus('⚠️ LED #0, #1 ou finale non détectée — cadrez bien toute la matrice dans un endroit sombre.');
        return;
      }

      // Auto-detect ANY chained sub-tile layout dividing (W, H): 16x16, 32x8, 16x8, 8x16, 8x8, 4x4 (up to 16 tiles)
      const candidates = [
        [16, 16], [32, 8], [16, 8], [8, 16], [8, 8], [4, 4],
      ].filter(([tw, th]) => W % tw === 0 && H % th === 0 && (W > tw || H > th) && (N / (tw * th)) <= 16);

      let matchedTile = null;
      let pTile0End = null;
      const fullSpan = Math.max(1, Math.hypot(pEnd.x - p0.x, pEnd.y - p0.y));
      for (const [tw, th] of candidates) {
        const tileN = tw * th;
        const probeEnd = await probeLED(tileN - 1, `Test dalle ${tw}×${th} (LED #${tileN - 1})`);
        if (!probeEnd) continue;
        const tile0Span = Math.hypot(probeEnd.x - p0.x, probeEnd.y - p0.y);
        const tileCols = W / tw;
        const tileRows = H / th;
        const expectedRatio = (tileCols > 1 && tileRows > 1) ? 0.68 : 0.62;
        if (tile0Span < fullSpan * expectedRatio) {
          matchedTile = { tw, th, tileN, tileCols, tileRows };
          pTile0End = probeEnd;
          break;
        }
      }

      if (matchedTile) {
        const { tw, th, tileN, tileCols, tileRows } = matchedTile;
        const numTiles = N / tileN;
        const tiles = [];
        for (let t = 0; t < numTiles; t++) {
          const base = t * tileN;
          const t0 = t === 0 ? p0 : await probeLED(base, `Dalle ${t + 1}/${numTiles} #0`);
          const t1 = t === 0 ? pNext : await probeLED(base + 1, `Dalle ${t + 1}/${numTiles} #1`);
          if (!t0 || !t1) {
            await this._flashRaw({ mode: 'dark' });
            this._setStatus(`⚠️ Dalle ${t + 1}/${numTiles} partiellement masquée — vérifiez que les ${N} LEDs sont déclarées dans WLED.`);
            return;
          }
          const v = Math.abs(t1.y - t0.y) > Math.abs(t1.x - t0.x);
          const stride = v ? th : tw;
          const tLineEnd = await probeLED(base + stride - 1, `Dalle ${t + 1}/${numTiles} fin L1`);
          const tLine2 = await probeLED(base + stride, `Dalle ${t + 1}/${numTiles} début L2`);
          const tEnd = (t === 0 && pTile0End) ? pTile0End : await probeLED(base + tileN - 1, `Dalle ${t + 1}/${numTiles} fin`);
          if (!tLineEnd || !tLine2 || !tEnd) {
            await this._flashRaw({ mode: 'dark' });
            this._setStatus(`⚠️ Dalle ${t + 1}/${numTiles} partiellement masquée — vérifiez que les ${N} LEDs sont déclarées dans WLED.`);
            return;
          }
          const s = Math.hypot(tLine2.x - tLineEnd.x, tLine2.y - tLineEnd.y) < Math.hypot(tLine2.x - t0.x, tLine2.y - t0.y);
          const r = v ? (tEnd.x < t0.x) : (t1.x < t0.x);
          const b = v ? (t1.y < t0.y) : (tEnd.y < t0.y);
          const cx = (t0.x + tLineEnd.x + tEnd.x) / 3;
          const cy = (t0.y + tLineEnd.y + tEnd.y) / 3;
          tiles.push({ base, b, r, v, s, cx, cy });
        }
        await this._flashRaw({ mode: 'dark' });

        // Snap each tile's center (cx, cy) into the (tileCols x tileRows) grid
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        tiles.forEach((tl) => {
          if (tl.cx < minX) minX = tl.cx; if (tl.cx > maxX) maxX = tl.cx;
          if (tl.cy < minY) minY = tl.cy; if (tl.cy > maxY) maxY = tl.cy;
        });
        const spanX = Math.max(1, maxX - minX);
        const spanY = Math.max(1, maxY - minY);
        const wledPanels = [];
        const customMap = new Array(N * 2);

        tiles.forEach((tl) => {
          const col = tileCols > 1 ? Math.round(((tl.cx - minX) / spanX) * (tileCols - 1)) : 0;
          const row = tileRows > 1 ? Math.round(((tl.cy - minY) / spanY) * (tileRows - 1)) : 0;
          const ox = col * tw;
          const oy = row * th;
          wledPanels.push({ x: ox, y: oy, w: tw, h: th, b: tl.b, r: tl.r, v: tl.v, s: tl.s });

          // Populate exact customMap for WLED Studio immediately
          for (let i = 0; i < tileN; i++) {
            let lx, ly;
            if (tl.v) {
              const c = Math.floor(i / th);
              let rr = i % th;
              if (tl.s && c % 2 === 1) rr = (th - 1) - rr;
              lx = tl.r ? ((tw - 1) - c) : c;
              ly = tl.b ? ((th - 1) - rr) : rr;
            } else {
              const rr = Math.floor(i / tw);
              let c = i % tw;
              if (tl.s && rr % 2 === 1) c = (tw - 1) - c;
              lx = tl.r ? ((tw - 1) - c) : c;
              ly = tl.b ? ((th - 1) - rr) : rr;
            }
            const gx = ox + lx;
            const gy = oy + ly;
            const idx = tl.base + i;
            customMap[idx * 2] = Math.round((gx / Math.max(1, W - 1)) * 1000);
            customMap[idx * 2 + 1] = Math.round((gy / Math.max(1, H - 1)) * 1000);
          }
        });

        this.detectedWLEDPanels = wledPanels;
        this.device.customMap = customMap;
        await this._saveDevice();
        this._updateMapBadge();
        this._drawMapEditor();
        this._setStatus(`✅ Multi-dalles détecté : ${numTiles}× dalles ${tw}×${th} assemblées en ${W}×${H} ! Cliquez sur "Corriger config 2D WLED" pour écrire mpc=${numTiles} dans WLED.`);
        this.app.toast(`🧩 ${numTiles} dalles ${tw}×${th} détectées et remappées en ${W}×${H} !`, 'ok');
        await this.pushPattern('colorbars');
        return;
      }

      // Single monolithic panel path
      const vertical = Math.abs(pNext.y - p0.y) > Math.abs(pNext.x - p0.x);
      const stride = vertical ? H : W;
      const pLineEnd = await probeLED(Math.min(N - 1, stride - 1), vertical ? 'Fin Colonne 1' : 'Fin Ligne 1');
      const pLine2 = await probeLED(Math.min(N - 1, stride), vertical ? 'Début Colonne 2' : 'Début Ligne 2');
      await this._flashRaw({ mode: 'dark' });

      if (!pLineEnd || !pLine2) {
        this._setStatus('⚠️ Certaines LEDs n’ont pas été vues — cadrez bien toute la matrice dans un endroit sombre.');
        return;
      }

      // Draw detected points on overlay
      if (this.octx) {
        this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
        const sx = this.overlay.width / this.capCanvas.width;
        const sy = this.overlay.height / this.capCanvas.height;
        [[p0, '#ef4444', '0'], [pNext, '#f97316', '1'], [pLineEnd, '#22c55e', 'L-1'], [pLine2, '#3b82f6', 'L'], [pEnd, '#facc15', 'END']].forEach(([pt, col, txt]) => {
          this.octx.fillStyle = col;
          this.octx.beginPath();
          this.octx.arc(pt.x * sx, pt.y * sy, 6, 0, Math.PI * 2);
          this.octx.fill();
          this.octx.fillStyle = '#fff';
          this.octx.fillText(txt, pt.x * sx + 8, pt.y * sy + 4);
        });
      }

      const dToEnd = Math.hypot(pLine2.x - pLineEnd.x, pLine2.y - pLineEnd.y);
      const dToStart = Math.hypot(pLine2.x - p0.x, pLine2.y - p0.y);
      const serpentine = dToEnd < dToStart;
      const firstRight = vertical ? (pEnd.x < p0.x) : (pNext.x < p0.x);
      const firstBottom = vertical ? (pNext.y < p0.y) : (pEnd.y < p0.y);

      this.detectedWLEDPanels = [{ x: 0, y: 0, w: W, h: H, b: firstBottom, r: firstRight, v: vertical, s: serpentine }];
      this.device.serpentine = serpentine;
      this.device.serpentineDir = vertical ? 'vertical' : 'horizontal';
      this.device.flipX = firstRight;
      this.device.flipY = firstBottom;
      this.device.customMap = [];
      await this._saveDevice();
      this._updateMapBadge();

      const cornerLbl = `${firstBottom ? 'Bas' : 'Haut'}-${firstRight ? 'Droite' : 'Gauche'}`;
      const summary = `First LED : ${cornerLbl} • ${serpentine ? 'Serpentin' : 'Progressif'} ${vertical ? 'Vertical' : 'Horizontal'}`;
      this._setStatus(`✅ Détecté & appliqué : ${summary}. Cliquez sur "Corriger config 2D WLED" pour l'écrire aussi dans WLED !`);
      this.app.toast(`🧭 Topologie détectée : ${summary}`, 'ok');
      await this.pushPattern('colorbars');
    } finally {
      this.busy = false;
    }
  }

  /* ---- 3. Full Binary Gray-Code 2D LED Mapper (~3s for 256-1024 LEDs!) ---- */
  async runGrayCodeMapper() {
    if (this.busy || !this.device) return;
    if (!this._requireCamera()) return;
    this.busy = true;
    try {
      const W = this.device.width || 16;
      const H = this.device.height || 16;
      const N = W * H;
      const bits = Math.ceil(Math.log2(Math.max(2, N)));
      const cw = this.capCanvas.width, ch = this.capCanvas.height;

      this._setStatus(`⏳ Mapping Binaire (${bits} flashes lents) — gardez le téléphone 100 % immobile !`);
      await this._flashRaw({ mode: 'dark' });
      await wait(600);
      const dark = await this._grabAveragedFrame();

      // True All-On WHITE reference at the exact same level as graybit (critical for accurate bit thresholding!)
      await this._flashRaw({ mode: 'all', level: 65 });
      await wait(600);
      const refOn = await this._grabAveragedFrame();

      const bitFrames = [];
      for (let b = 0; b < bits; b++) {
        this._setStatus(`⏳ Capture bit ${b + 1} / ${bits}...`);
        await this._flashRaw({ mode: 'graybit', bit: b, level: 65 });
        await wait(550);
        bitFrames.push(await this._grabAveragedFrame());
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
          const dRef = Math.max(0, refOn[o] - dark[o]) + Math.max(0, refOn[o + 1] - dark[o + 1]) + Math.max(0, refOn[o + 2] - dark[o + 2]);
          if (dRef < 40) continue;
          let gray = 0;
          for (let b = 0; b < bits; b++) {
            const fr = bitFrames[b];
            const dBit = Math.max(0, fr[o] - dark[o]) + Math.max(0, fr[o + 1] - dark[o + 1]) + Math.max(0, fr[o + 2] - dark[o + 2]);
            if (dBit > dRef * 0.48) gray |= (1 << b);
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

      const xs = [], ys = [];
      for (let i = 0; i < N; i++) {
        if (cnt[i] > 0) {
          xs.push(sumX[i] / cnt[i]);
          ys.push(sumY[i] / cnt[i]);
        }
      }
      xs.sort((a, b) => a - b);
      ys.sort((a, b) => a - b);
      const trim = xs.length >= 25 ? Math.floor(xs.length / 50) : 0;
      const rMinX = xs[trim], rMaxX = xs[xs.length - 1 - trim];
      const rMinY = ys[trim], rMaxY = ys[ys.length - 1 - trim];
      const midX = (rMinX + rMaxX) * 0.5;
      const midY = (rMinY + rMaxY) * 0.5;
      const maxSpan = Math.max(1, rMaxX - rMinX, rMaxY - rMinY);
      const usable = 920; // centered at 500 inside [40..960] with preserved proportions
      const customMap = new Array(N * 2);
      for (let i = 0; i < N; i++) {
        if (cnt[i] > 0) {
          customMap[i * 2] = Math.max(0, Math.min(1000, Math.round(500 + ((sumX[i] / cnt[i] - midX) / maxSpan) * usable)));
          customMap[i * 2 + 1] = Math.max(0, Math.min(1000, Math.round(500 + ((sumY[i] / cnt[i] - midY) / maxSpan) * usable)));
        } else {
          // Interpolate missed LED from nearest neighbor or logical fallback
          customMap[i * 2] = Math.round(40 + ((i % W) / Math.max(1, W - 1)) * usable);
          customMap[i * 2 + 1] = Math.round(40 + (Math.floor(i / W) / Math.max(1, H - 1)) * usable);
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

  /* ---- 3B. Twinkly-Style Multi-Pass 2D / True 3D Mapper (Green=OK, Orange=Neighbor-Estimated, Red=Missing) ---- */
  async startTwinkly3DScan() {
    if (this.busy || !this.device) return;
    if (!this._requireCamera()) return;
    const N = Math.max(8, (this.device.width || 16) * (this.device.height || 16));
    const mode = document.getElementById('cal-twinkly-mode')?.value || '3d';
    const angEl = document.getElementById('cal-twinkly-angle');
    if (angEl) angEl.value = '0';
    this._tw3d = {
      N,
      mode, // '2d' | '3d'
      pass: 0,
      // state: 0 = Red (missing), 1 = Orange (neighbor-estimated / near), 2 = Green (confirmed)
      state: new Uint8Array(N),
      x: new Float64Array(N),
      y: new Float64Array(N),
      z: new Float64Array(N),
      weight: new Float64Array(N),
      obs: Array.from({ length: N }, () => []), // per-LED multi-angle observations [{ u, v, rad, w }] for 3D triangulation!
    };
    await this.runTwinkly3DPass();
  }

  async runTwinkly3DPass() {
    if (this.busy || !this.device || !this._tw3d) return;
    if (!this._requireCamera()) return;
    this.busy = true;
    try {
      const s = this._tw3d;
      const N = s.N;
      const bits = Math.ceil(Math.log2(Math.max(2, N)));
      const cw = this.capCanvas.width, ch = this.capCanvas.height;
      s.pass++;

      this._setStatus(`🎄 Scan 3D — Passe #${s.pass} : référence sombre (restez immobile)...`);
      await this._flashRaw({ mode: 'dark' });
      await wait(600);
      const dark = await this._grabAveragedFrame();

      await this._flashRaw({ mode: 'all', level: 65 });
      await wait(600);
      const refOn = await this._grabAveragedFrame();

      const bitFrames = [];
      for (let b = 0; b < bits; b++) {
        this._setStatus(`🎄 Scan 3D — Passe #${s.pass} : capture bit ${b + 1} / ${bits}...`);
        await this._flashRaw({ mode: 'graybit', bit: b, level: 65 });
        await wait(550);
        bitFrames.push(await this._grabAveragedFrame());
      }

      const sumX = new Float64Array(N);
      const sumY = new Float64Array(N);
      const cnt = new Uint32Array(N);
      const grayToBin = (g) => {
        let bin = g;
        for (let shift = 1; shift < 16; shift <<= 1) bin ^= (bin >> shift);
        return bin;
      };

      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const o = (y * cw + x) * 4;
          const dRef = Math.max(0, refOn[o] - dark[o]) + Math.max(0, refOn[o + 1] - dark[o + 1]) + Math.max(0, refOn[o + 2] - dark[o + 2]);
          if (dRef < 40) continue;
          let gray = 0;
          for (let b = 0; b < bits; b++) {
            const fr = bitFrames[b];
            const dBit = Math.max(0, fr[o] - dark[o]) + Math.max(0, fr[o + 1] - dark[o + 1]) + Math.max(0, fr[o + 2] - dark[o + 2]);
            if (dBit > dRef * 0.48) gray |= (1 << b);
          }
          const idx = grayToBin(gray);
          if (idx >= 0 && idx < N) {
            sumX[idx] += x;
            sumY[idx] += y;
            cnt[idx]++;
          }
        }
      }

      // Record centered, aspect-preserved view observations for true 3D multi-angle triangulation (0° / 90° / 180° / 270°)
      const angDeg = Number(document.getElementById('cal-twinkly-angle')?.value || 0);
      const rad = (angDeg * Math.PI) / 180;
      const pxs = [], pys = [];
      for (let i = 0; i < N; i++) {
        if (cnt[i] >= 1) {
          pxs.push(sumX[i] / cnt[i]);
          pys.push(sumY[i] / cnt[i]);
        }
      }
      pxs.sort((a, b) => a - b);
      pys.sort((a, b) => a - b);
      const pTrim = pxs.length >= 25 ? Math.floor(pxs.length / 50) : 0;
      const pMinX = pxs.length ? pxs[pTrim] : 0;
      const pMaxX = pxs.length ? pxs[pxs.length - 1 - pTrim] : 1;
      const pMinY = pys.length ? pys[pTrim] : 0;
      const pMaxY = pys.length ? pys[pys.length - 1 - pTrim] : 1;
      const pMidX = (pMinX + pMaxX) * 0.5;
      const pMidY = (pMinY + pMaxY) * 0.5;
      const pMaxSpan = Math.max(1, pMaxX - pMinX, pMaxY - pMinY);

      if (s.mode === '3d') {
        for (let i = 0; i < N; i++) {
          if (cnt[i] >= 1) {
            const u = Math.max(-1, Math.min(1, ((sumX[i] / cnt[i] - pMidX) / (pMaxSpan * 0.5))));
            const v = Math.max(-1, Math.min(1, ((sumY[i] / cnt[i] - pMidY) / (pMaxSpan * 0.5))));
            s.obs[i].push({ u, v, rad, w: cnt[i] });
            s.state[i] = (s.state[i] === 2 || cnt[i] >= 2) ? 2 : 1;
          }
        }
        // Reconstruct true (x, y, z) from all collected camera angles!
        for (let i = 0; i < N; i++) {
          const list = s.obs[i];
          if (list.length === 0) continue;
          let sumY3 = 0, sumW = 0;
          for (const o of list) { sumY3 += o.v * o.w; sumW += o.w; }
          s.y[i] = sumY3 / Math.max(1, sumW);

          if (list.length >= 2) {
            // 2x2 least-squares triangulation: u_k = x*cos(rad_k) - z*sin(rad_k)
            let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0;
            for (const o of list) {
              const c = Math.cos(o.rad), sn = -Math.sin(o.rad), w = o.w;
              a11 += w * c * c; a12 += w * c * sn; a22 += w * sn * sn;
              b1 += w * c * o.u; b2 += w * sn * o.u;
            }
            const det = a11 * a22 - a12 * a12;
            if (Math.abs(det) > 0.05) {
              s.x[i] = Math.max(-1, Math.min(1, (b1 * a22 - b2 * a12) / det));
              s.z[i] = Math.max(-1, Math.min(1, (a11 * b2 - a12 * b1) / det));
              continue;
            }
          }
          // Single-view fallback: place LED on the camera-facing surface of the tree cone
          const o0 = list[0];
          const coneR = Math.max(0.15, 0.14 + ((s.y[i] + 1) / 2) * 0.78);
          const uClamped = Math.max(-coneR, Math.min(coneR, o0.u));
          const depth = Math.sqrt(Math.max(0, coneR * coneR - uClamped * uClamped));
          s.x[i] = uClamped * Math.cos(o0.rad) + depth * Math.sin(o0.rad);
          s.z[i] = -uClamped * Math.sin(o0.rad) + depth * Math.cos(o0.rad);
        }
        // Auto-advance angle selector (+90°) for the next pass!
        const angEl = document.getElementById('cal-twinkly-angle');
        if (angEl) angEl.value = String((angDeg + 90) % 360);
      } else {
        // 2D multi-pass alignment
        let offX = 0, offY = 0, scaleX = 1, scaleY = 1;
        if (s.pass > 1) {
          const shared = [];
          for (let i = 0; i < N; i++) {
            if (s.state[i] === 2 && cnt[i] >= 2) {
              shared.push({ ox: s.x[i], oy: s.y[i], nx: sumX[i] / cnt[i], ny: sumY[i] / cnt[i] });
            }
          }
          if (shared.length >= 2) {
            const mean = (arr, fn) => arr.reduce((a, b) => a + fn(b), 0) / arr.length;
            const mOX = mean(shared, (p) => p.ox), mOY = mean(shared, (p) => p.oy);
            const mNX = mean(shared, (p) => p.nx), mNY = mean(shared, (p) => p.ny);
            const varOX = mean(shared, (p) => Math.abs(p.ox - mOX));
            const varNX = mean(shared, (p) => Math.abs(p.nx - mNX));
            const varOY = mean(shared, (p) => Math.abs(p.oy - mOY));
            const varNY = mean(shared, (p) => Math.abs(p.ny - mNY));
            if (varNX > 3) scaleX = Math.max(0.5, Math.min(2.0, varOX / varNX));
            if (varNY > 3) scaleY = Math.max(0.5, Math.min(2.0, varOY / varNY));
            offX = mOX - mNX * scaleX;
            offY = mOY - mNY * scaleY;
          }
        }
        for (let i = 0; i < N; i++) {
          if (cnt[i] >= 1) {
            const ax = (sumX[i] / cnt[i]) * scaleX + offX;
            const ay = (sumY[i] / cnt[i]) * scaleY + offY;
            if (s.state[i] === 2) {
              const wOld = s.weight[i], wNew = cnt[i];
              s.x[i] = (s.x[i] * wOld + ax * wNew) / (wOld + wNew);
              s.y[i] = (s.y[i] * wOld + ay * wNew) / (wOld + wNew);
              s.weight[i] = wOld + wNew;
            } else {
              s.x[i] = ax; s.y[i] = ay; s.weight[i] = cnt[i];
              s.state[i] = cnt[i] >= 2 ? 2 : 1;
            }
          }
        }
      }

      // Neighbor-based outlier rejection + interpolation (Twinkly chain coherence!)
      this._refineTwinklyByNeighbors();

      // Send live Green / Orange / Red visual status directly to the physical LEDs!
      await this._flashRaw({ mode: 'statusmap', states: Array.from(s.state) });
      this._drawTwinklyOverlay();
      this._syncCameraButtons();

      let nGreen = 0, nOrange = 0, nRed = 0;
      for (let i = 0; i < N; i++) {
        if (s.state[i] === 2) nGreen++;
        else if (s.state[i] === 1) nOrange++;
        else nRed++;
      }
      const cntEl = document.getElementById('cal-twinkly-counts');
      if (cntEl) cntEl.textContent = `Passe ${s.pass} • 🟢 ${nGreen} • 🟠 ${nOrange} • 🔴 ${nRed}`;
      this._setStatus(
        nRed === 0
          ? `✅ Passe #${s.pass} terminée : toutes les LEDs sont identifiées (🟢 ${nGreen} confirmées, 🟠 ${nOrange} estimées) ! Cliquez sur "Valider & Enregistrer Map".`
          : `🎄 Passe #${s.pass} : 🟢 ${nGreen} OK • 🟠 ${nOrange} estimées • 🔴 ${nRed} cachées (allumées en rouge sur vos LEDs). Tournez vers les LEDs rouges et cliquez sur "➕ Passe suivante" !`
      );
    } finally {
      this.busy = false;
    }
  }

  _refineTwinklyByNeighbors() {
    const s = this._tw3d;
    const N = s.N;
    // 1. Compute median step distance between consecutive confirmed Green LEDs
    const steps = [];
    for (let i = 0; i < N - 1; i++) {
      if (s.state[i] === 2 && s.state[i + 1] === 2) {
        steps.push(Math.hypot(s.x[i + 1] - s.x[i], s.y[i + 1] - s.y[i]));
      }
    }
    steps.sort((a, b) => a - b);
    const medStep = steps.length >= 4 ? Math.max(2.5, steps[Math.floor(steps.length / 2)]) : 18;
    const outlierLimit = medStep * 3.4;

    // 2. Demote isolated reflection/noise outliers to Orange and snap them between their neighbors
    for (let i = 1; i < N - 1; i++) {
      if (s.state[i] === 2 && s.state[i - 1] === 2 && s.state[i + 1] === 2) {
        const dPrev = Math.hypot(s.x[i] - s.x[i - 1], s.y[i] - s.y[i - 1]);
        const dNext = Math.hypot(s.x[i] - s.x[i + 1], s.y[i] - s.y[i + 1]);
        const dSpan = Math.hypot(s.x[i + 1] - s.x[i - 1], s.y[i + 1] - s.y[i - 1]);
        if (dPrev > outlierLimit && dNext > outlierLimit && dSpan < outlierLimit * 1.4) {
          s.x[i] = (s.x[i - 1] + s.x[i + 1]) * 0.5;
          s.y[i] = (s.y[i - 1] + s.y[i + 1]) * 0.5;
          s.state[i] = 1; // Orange (repositioned via neighbors)
        }
      }
    }

    // 3. Interpolate missing (Red) LEDs that sit cleanly between two nearby Green LEDs (gap <= 6) -> Orange!
    for (let i = 0; i < N; i++) {
      if (s.state[i] === 2) continue;
      let prev = -1, next = -1;
      for (let p = i - 1; p >= Math.max(0, i - 6); p--) {
        if (s.state[p] === 2) { prev = p; break; }
      }
      for (let q = i + 1; q <= Math.min(N - 1, i + 6); q++) {
        if (s.state[q] === 2) { next = q; break; }
      }
      if (prev >= 0 && next >= 0 && (next - prev) <= 6) {
        const f = (i - prev) / (next - prev);
        s.x[i] = s.x[prev] + (s.x[next] - s.x[prev]) * f;
        s.y[i] = s.y[prev] + (s.y[next] - s.y[prev]) * f;
        s.z[i] = s.z[prev] + (s.z[next] - s.z[prev]) * f;
        s.state[i] = 1; // Orange (estimated from surrounding LEDs)
      }
    }
  }

  _drawTwinklyOverlay() {
    if (!this.octx || !this._tw3d) return;
    const s = this._tw3d;
    const ctx = this.octx;
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < s.N; i++) {
      if (s.state[i] > 0) {
        if (s.x[i] < minX) minX = s.x[i]; if (s.x[i] > maxX) maxX = s.x[i];
        if (s.y[i] < minY) minY = s.y[i]; if (s.y[i] > maxY) maxY = s.y[i];
      }
    }
    if (!Number.isFinite(minX)) return;
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const spanX = Math.max(0.001, maxX - minX);
    const spanY = Math.max(0.001, maxY - minY);
    const availW = Math.max(20, this.overlay.width - 28);
    const availH = Math.max(20, this.overlay.height - 28);
    const scale = Math.min(availW / spanX, availH / spanY);
    const cx = this.overlay.width * 0.5;
    const cy = this.overlay.height * 0.5;
    for (let i = 0; i < s.N; i++) {
      if (s.state[i] === 0) continue;
      const px = cx + (s.x[i] - midX) * scale;
      const py = cy + (s.y[i] - midY) * scale;
      ctx.fillStyle = s.state[i] === 2 ? '#22c55e' : '#f97316';
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  async finishTwinkly3DScan() {
    if (!this._tw3d || !this.device) return;
    const s = this._tw3d;
    const N = s.N;
    const W = this.device.width || 16;
    const H = this.device.height || 16;

    // Final nearest-neighbor fill for any still-Red LEDs so no LED is lost
    for (let i = 0; i < N; i++) {
      if (s.state[i] > 0) continue;
      let prev = -1, next = -1;
      for (let p = i - 1; p >= 0; p--) if (s.state[p] > 0) { prev = p; break; }
      for (let q = i + 1; q < N; q++) if (s.state[q] > 0) { next = q; break; }
      if (prev >= 0 && next >= 0) {
        const f = (i - prev) / (next - prev);
        s.x[i] = s.x[prev] + (s.x[next] - s.x[prev]) * f;
        s.y[i] = s.y[prev] + (s.y[next] - s.y[prev]) * f;
        s.z[i] = s.z[prev] + (s.z[next] - s.z[prev]) * f;
        s.state[i] = 1;
      } else if (prev >= 0) {
        s.x[i] = s.x[prev]; s.y[i] = s.y[prev]; s.z[i] = s.z[prev]; s.state[i] = 1;
      } else if (next >= 0) {
        s.x[i] = s.x[next]; s.y[i] = s.y[next]; s.z[i] = s.z[next]; s.state[i] = 1;
      }
    }

    const xs = [], ys = [], zs = [];
    for (let i = 0; i < N; i++) {
      if (s.state[i] > 0) {
        xs.push(s.x[i]); ys.push(s.y[i]); zs.push(s.z[i]);
      }
    }
    const robustBounds = (arr) => {
      if (!arr.length) return [0, 1];
      arr.sort((a, b) => a - b);
      const trim = arr.length >= 25 ? Math.floor(arr.length / 50) : 0;
      return [arr[trim], arr[arr.length - 1 - trim]];
    };
    const [minX, maxX] = robustBounds(xs);
    const [minY, maxY] = robustBounds(ys);
    const [minZ, maxZ] = robustBounds(zs);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const midZ = (minZ + maxZ) * 0.5;
    const spanX = Math.max(0.001, maxX - minX);
    const spanY = Math.max(0.001, maxY - minY);
    const spanZ = Math.max(0.001, maxZ - minZ);
    const maxSpan2D = Math.max(0.001, spanX, spanY);
    const maxSpan3D = s.mode === '3d' ? Math.max(maxSpan2D, spanZ) : maxSpan2D;
    const usable = 920; // strictly centered at (500, 500, 500) inside [40..960]

    const customMap = new Array(N * 2);
    const customMap3d = s.mode === '3d' ? new Array(N * 3) : [];
    for (let i = 0; i < N; i++) {
      if (s.state[i] > 0 && xs.length > 0) {
        const nx2 = Math.max(0, Math.min(1000, Math.round(500 + ((s.x[i] - midX) / maxSpan2D) * usable)));
        const ny2 = Math.max(0, Math.min(1000, Math.round(500 + ((s.y[i] - midY) / maxSpan2D) * usable)));
        customMap[i * 2] = nx2;
        customMap[i * 2 + 1] = ny2;
        if (s.mode === '3d') {
          const nx3 = Math.max(0, Math.min(1000, Math.round(500 + ((s.x[i] - midX) / maxSpan3D) * usable)));
          const ny3 = Math.max(0, Math.min(1000, Math.round(500 + ((s.y[i] - midY) / maxSpan3D) * usable)));
          const nz3 = Math.max(0, Math.min(1000, Math.round(500 + ((s.z[i] - midZ) / maxSpan3D) * usable)));
          customMap3d[i * 3] = nx3;
          customMap3d[i * 3 + 1] = ny3;
          customMap3d[i * 3 + 2] = nz3;
        }
      } else {
        const nx = Math.round(40 + ((i % W) / Math.max(1, W - 1)) * usable);
        const ny = Math.round(40 + (Math.floor(i / W) / Math.max(1, H - 1)) * usable);
        customMap[i * 2] = nx;
        customMap[i * 2 + 1] = ny;
        if (s.mode === '3d') {
          customMap3d[i * 3] = nx; customMap3d[i * 3 + 1] = ny; customMap3d[i * 3 + 2] = 500;
        }
      }
    }

    this.device.customMap = customMap;
    if (s.mode === '3d') this.device.customMap3d = customMap3d;
    const savedMode = s.mode;
    this._tw3d = null;
    await this._saveDevice();
    this._updateMapBadge();
    this._drawMapEditor();
    this._syncCameraButtons();
    this._setStatus(`✅ Map ${savedMode.toUpperCase()} enregistrée (${N} LEDs) ! Disponible immédiatement dans le Studio 3D, WLED (/ledmap.json) et xLights.`);
    this.app.toast(`🎄 Mappage ${savedMode.toUpperCase()} enregistré (${N} LEDs) !`, 'ok');
    await this.pushPattern('colorbars');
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
