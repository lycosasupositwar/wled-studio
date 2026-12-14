// Interactive 360° 3D LED Tree & Sculpture Painter (Zero external deps — Pure HTML5 3D Perspective Canvas!)
// Supports Twinkly 600-LED 3D maps (/xled/v1/led/layout/full), WLED CustomMap3D, or auto-generated 3D cone.

export class Studio3D {
  constructor(app) {
    this.app = app;
    this.canvas = document.getElementById('studio3d-canvas');
    this.ctx = this.canvas?.getContext('2d');

    this.points = []; // [{ x, y, z }] in -1..1 space
    this.frames = []; // Array of Uint8Array (N * 3)
    this.curFrame = 0;
    this.deviceId = '';

    // 3D Orbit camera state
    this.rotY = 0;        // radians (0..2*PI)
    this.rotX = 0.22;     // tilt radians
    this.autoRotate = false;
    this.tool = 'orbit';  // orbit | paint | ring | erase
    this.color = '#ef4444';
    this.brushRadius = 28;
    this.liveSync = true;

    this.playing = false;
    this.fps = 8;
    this._playTimer = null;
    this._liveThrottle = 0;
    this._dragging = false;
    this._lastPtr = { x: 0, y: 0 };
    this._projected = []; // cached screen coords for hit-testing

    this._bindEvents();
    this._initDefaultPoints(600);
    this._startLoop();
  }

  _bindEvents() {
    if (!this.canvas) return;

    document.getElementById('s3d-device')?.addEventListener('change', (e) => {
      this.selectDevice(e.target.value);
    });
    document.getElementById('btn-s3d-import-twinkly')?.addEventListener('click', () => this.importTwinkly3D());

    // Tool selector (Orbit / Paint / 360° Ring / Erase)
    document.querySelectorAll('[data-s3d-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-s3d-tool]').forEach((b) => b.classList.toggle('active', b === btn));
        this.tool = btn.dataset.s3dTool;
        this.canvas.style.cursor = this.tool === 'orbit' ? 'grab' : 'crosshair';
      });
    });

    document.getElementById('s3d-color')?.addEventListener('input', (e) => { this.color = e.target.value; });
    document.getElementById('s3d-brush')?.addEventListener('input', (e) => {
      this.brushRadius = Number(e.target.value) || 28;
      const lbl = document.getElementById('val-s3d-brush');
      if (lbl) lbl.textContent = `${this.brushRadius} px`;
    });
    document.getElementById('s3d-roty')?.addEventListener('input', (e) => {
      this.rotY = (Number(e.target.value) * Math.PI) / 180;
      const lbl = document.getElementById('val-s3d-roty');
      if (lbl) lbl.textContent = `${e.target.value}°`;
    });
    document.getElementById('s3d-rotx')?.addEventListener('input', (e) => {
      this.rotX = (Number(e.target.value) * Math.PI) / 180;
    });
    document.getElementById('s3d-autorot')?.addEventListener('change', (e) => { this.autoRotate = e.target.checked; });
    document.getElementById('s3d-live')?.addEventListener('change', (e) => { this.liveSync = e.target.checked; });

    document.getElementById('btn-s3d-fill')?.addEventListener('click', () => {
      const fr = this.frames[this.curFrame];
      if (!fr) return;
      const [r, g, b] = hexToRGB(this.color);
      for (let i = 0; i < this.points.length; i++) {
        fr[i * 3] = r; fr[i * 3 + 1] = g; fr[i * 3 + 2] = b;
      }
      this._pushLiveFrame(true);
    });
    document.getElementById('btn-s3d-clear')?.addEventListener('click', () => {
      const fr = this.frames[this.curFrame];
      if (!fr) return;
      fr.fill(0);
      this._pushLiveFrame(true);
    });

    // Multi-frame controls
    document.getElementById('btn-s3d-add-frame')?.addEventListener('click', () => {
      this.frames.splice(this.curFrame + 1, 0, new Uint8Array(this.points.length * 3));
      this.curFrame++;
      this._updateFrameBadge();
      this._pushLiveFrame(true);
    });
    document.getElementById('btn-s3d-dup-frame')?.addEventListener('click', () => {
      const copy = new Uint8Array(this.frames[this.curFrame]);
      this.frames.splice(this.curFrame + 1, 0, copy);
      this.curFrame++;
      this._updateFrameBadge();
      this._pushLiveFrame(true);
    });
    document.getElementById('btn-s3d-del-frame')?.addEventListener('click', () => {
      if (this.frames.length <= 1) return this.app.toast('Au moins 1 frame requise', 'err');
      this.frames.splice(this.curFrame, 1);
      this.curFrame = Math.max(0, this.curFrame - 1);
      this._updateFrameBadge();
      this._pushLiveFrame(true);
    });
    document.getElementById('btn-s3d-prev')?.addEventListener('click', () => {
      this.curFrame = (this.curFrame - 1 + this.frames.length) % this.frames.length;
      this._updateFrameBadge();
      this._pushLiveFrame(true);
    });
    document.getElementById('btn-s3d-next')?.addEventListener('click', () => {
      this.curFrame = (this.curFrame + 1) % this.frames.length;
      this._updateFrameBadge();
      this._pushLiveFrame(true);
    });
    document.getElementById('s3d-fps')?.addEventListener('input', (e) => {
      this.fps = Math.max(1, Math.min(30, Number(e.target.value) || 8));
      const lbl = document.getElementById('val-s3d-fps');
      if (lbl) lbl.textContent = `${this.fps} FPS`;
    });
    document.getElementById('btn-s3d-play')?.addEventListener('click', () => this.togglePlay());
    document.getElementById('btn-s3d-auto-anim')?.addEventListener('click', () => {
      const style = document.getElementById('s3d-auto-style')?.value || 'rotate360';
      this.generateAuto3DAnim(style);
    });
    document.getElementById('btn-s3d-stream-server')?.addEventListener('click', () => this.playOnServer247());
    document.getElementById('btn-s3d-save-lib')?.addEventListener('click', () => this.saveToLibrary());

    // Pointer interaction on 3D Canvas (Orbit with orbit tool or right-click, Paint/Ring/Erase otherwise!)
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('pointerdown', (e) => {
      this._dragging = true;
      this._dragMode = (e.button === 2 || this.tool === 'orbit') ? 'orbit' : this.tool;
      this._lastPtr = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture?.(e.pointerId);
      if (this._dragMode !== 'orbit') this._applyBrushAt(e);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this._dragging) return;
      if (this._dragMode === 'orbit') {
        const dx = e.clientX - this._lastPtr.x;
        const dy = e.clientY - this._lastPtr.y;
        this._lastPtr = { x: e.clientX, y: e.clientY };
        this.rotY = (this.rotY + dx * 0.012 + Math.PI * 2) % (Math.PI * 2);
        this.rotX = Math.max(-0.85, Math.min(0.85, this.rotX + dy * 0.008));
        const deg = Math.round((this.rotY * 180) / Math.PI);
        const ryEl = document.getElementById('s3d-roty');
        const ryLbl = document.getElementById('val-s3d-roty');
        if (ryEl) ryEl.value = String(deg);
        if (ryLbl) ryLbl.textContent = `${deg}°`;
      } else {
        this._applyBrushAt(e);
      }
    });
    const endDrag = () => { this._dragging = false; };
    window.addEventListener('pointerup', endDrag);
  }

  onConfigLoaded(cfg) {
    const sel = document.getElementById('s3d-device');
    if (!sel) return;
    const devs = cfg?.devices || [];
    const prev = this.deviceId;
    sel.innerHTML = devs.length === 0
      ? `<option value="">🎄 Sapin Démo 600 LEDs</option>`
      : devs.map((d) => {
          const n = (d.width || 1) * (d.height || 1);
          const tag = d.protocol === 'twinkly' ? '🎄 Twinkly' : '💡 WLED';
          const has3d = Array.isArray(d.customMap3d) && d.customMap3d.length >= 6;
          return `<option value="${d.id}">${tag} ${d.name} (${n} LEDs${has3d ? ' • 3D' : ''})</option>`;
        }).join('');
    if (devs.length > 0) {
      const target = devs.find((d) => d.id === prev)
        || devs.find((d) => d.protocol === 'twinkly')
        || devs[0];
      sel.value = target.id;
      this.selectDevice(target.id);
    }
  }

  selectDevice(devId) {
    this.deviceId = devId || '';
    const dev = (this.app.config?.devices || []).find((d) => d.id === devId);
    const badge = document.getElementById('s3d-map-info');
    if (!dev) {
      this._initDefaultPoints(600);
      if (badge) badge.textContent = 'Sapin Démo 3D (600 LEDs)';
      return;
    }
    const n = Math.max(8, (dev.width || 1) * (dev.height || 1));
    if (Array.isArray(dev.customMap3d) && dev.customMap3d.length >= 6) {
      const count = Math.floor(dev.customMap3d.length / 3);
      this.points = [];
      for (let i = 0; i < count; i++) {
        this.points.push({
          x: (dev.customMap3d[i * 3] / 500) - 1,
          y: (dev.customMap3d[i * 3 + 1] / 500) - 1,
          z: (dev.customMap3d[i * 3 + 2] / 500) - 1,
        });
      }
      if (badge) badge.textContent = `✅ Carte 3D réelle (${count} LEDs)`;
    } else if (Array.isArray(dev.customMap) && dev.customMap.length >= 4) {
      // Project 2D customMap cleanly onto a full 3D conical surface so orbiting 360° shows real depth!
      const count = Math.floor(dev.customMap.length / 2);
      this.points = [];
      for (let i = 0; i < count; i++) {
        const nx = (dev.customMap[i * 2] / 500) - 1;
        const ny = (dev.customMap[i * 2 + 1] / 500) - 1;
        const coneR = Math.max(0.16, 0.14 + ((ny + 1) / 2) * 0.78);
        const clampedX = Math.max(-coneR, Math.min(coneR, nx * 0.92));
        const z = Math.sqrt(Math.max(0, coneR * coneR - clampedX * clampedX)) * ((i % 2 === 0) ? 1 : -1);
        this.points.push({ x: clampedX, y: ny * 0.92, z });
      }
      if (badge) badge.textContent = `📐 Carte 2D projetée en 3D (${count} LEDs) — cliquez "Importer carte 3D Twinkly" si mappé 3D`;
    } else {
      this._initDefaultPoints(n);
      if (badge) badge.textContent = `🎄 Cône 3D généré (${n} LEDs) — cliquez "Importer 3D Twinkly" pour vos vraies positions`;
      return;
    }
    this._centerAndFitPoints();
    this._resetFrames();
  }

  _centerAndFitPoints() {
    if (!this.points.length) return;
    const xs = this.points.map((p) => p.x).sort((a, b) => a - b);
    const ys = this.points.map((p) => p.y).sort((a, b) => a - b);
    const zs = this.points.map((p) => p.z).sort((a, b) => a - b);
    const trim = xs.length >= 25 ? Math.floor(xs.length / 50) : 0;
    const minX = xs[trim], maxX = xs[xs.length - 1 - trim];
    const minY = ys[trim], maxY = ys[ys.length - 1 - trim];
    const minZ = zs[trim], maxZ = zs[zs.length - 1 - trim];
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const maxSpan = Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
    const k = 1.72 / maxSpan; // fit cleanly inside [-0.86..+0.86] around (0, 0, 0)
    for (const p of this.points) {
      p.x = (p.x - cx) * k;
      p.y = (p.y - cy) * k;
      p.z = (p.z - cz) * k;
    }
  }

  _initDefaultPoints(count) {
    this.points = [];
    const turns = Math.max(6, Math.round(Math.sqrt(count) * 0.75));
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1); // 0 = bottom, 1 = top
      const y = 0.92 - t * 1.84;
      const radius = 0.05 + (1 - t) * 0.78;
      const ang = t * Math.PI * 2 * turns;
      this.points.push({
        x: Math.cos(ang) * radius,
        y,
        z: Math.sin(ang) * radius,
      });
    }
    this._resetFrames();
  }

  _resetFrames() {
    const N = this.points.length;
    const f0 = new Uint8Array(N * 3); // Start OFF (0,0,0) -> rendered as crisp high-contrast silver LED beads!
    this.frames = [f0];
    this.curFrame = 0;
    this._updateFrameBadge();
  }

  _updateFrameBadge() {
    const el = document.getElementById('s3d-frame-badge');
    if (el) el.textContent = `Frame ${this.curFrame + 1} / ${this.frames.length}`;
  }

  async importTwinkly3D() {
    if (!this.deviceId) return this.app.toast('Sélectionnez d’abord votre contrôleur Twinkly', 'err');
    this.app.toast('⏳ Import de la carte 3D depuis votre Twinkly...', 'ok');
    const resp = await fetch(`api/twinkly/layout/import?deviceId=${encodeURIComponent(this.deviceId)}`, { method: 'POST' });
    if (resp.ok) {
      const info = await resp.json();
      await this.app.loadConfig();
      this.selectDevice(this.deviceId);
      this.app.toast(`🎄 Carte ${info.is3d ? '3D' : '2D'} importée (${info.count} LEDs) !`, 'ok');
    } else {
      this.app.toast('Impossible de lire la carte Twinkly (vérifiez que le contrôleur est en ligne et mappé dans l’app Twinkly)', 'err');
    }
  }

  _applyBrushAt(e) {
    const rect = this.canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
    const fr = this.frames[this.curFrame];
    if (!fr) return;
    const [r, g, b] = this._dragMode === 'erase' ? [0, 0, 0] : hexToRGB(this.color);
    const rad = this.brushRadius;
    let touched = false;

    for (const p of this._projected) {
      if (this._dragMode === 'ring') {
        // Horizontal 360° garland band at cursor height!
        if (Math.abs(p.sy - my) <= rad * 0.55) {
          fr[p.idx * 3] = r; fr[p.idx * 3 + 1] = g; fr[p.idx * 3 + 2] = b;
          touched = true;
        }
      } else {
        // Front-facing spherical 3D brush (never paints through the back of the tree!)
        if (p.rz < -0.12) continue;
        const d = Math.hypot(p.sx - mx, p.sy - my);
        if (d <= rad) {
          fr[p.idx * 3] = r; fr[p.idx * 3 + 1] = g; fr[p.idx * 3 + 2] = b;
          touched = true;
        }
      }
    }
    if (touched) this._pushLiveFrame(false);
  }

  _encodeFrameB64(u8) {
    let bin = '';
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    return btoa(bin);
  }

  _pushLiveFrame(force = false) {
    if (!this.liveSync || !this.deviceId) return;
    const now = performance.now();
    if (!force && now - this._liveThrottle < 85) return;
    this._liveThrottle = now;
    const fr = this.frames[this.curFrame];
    if (!fr) return;
    fetch('api/studio3d/frame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: this.deviceId, rgb: this._encodeFrameB64(fr) }),
    }).catch(() => {});
  }

  togglePlay() {
    this.playing = !this.playing;
    const btn = document.getElementById('btn-s3d-play');
    if (btn) btn.textContent = this.playing ? '⏸ Pause' : '▶ Lire Aperçu';
    if (this._playTimer) { clearInterval(this._playTimer); this._playTimer = null; }
    if (this.playing) {
      this._playTimer = setInterval(() => {
        this.curFrame = (this.curFrame + 1) % this.frames.length;
        this._updateFrameBadge();
        this._pushLiveFrame(true);
      }, Math.max(40, Math.round(1000 / this.fps)));
    }
  }

  generateAuto3DAnim(style) {
    const src = this.frames[this.curFrame];
    if (!src || this.points.length === 0) return;
    const N = this.points.length;
    const numFrames = 16;
    const out = [];

    for (let f = 0; f < numFrames; f++) {
      const fr = new Uint8Array(N * 3);
      const phase = f / numFrames;
      if (style === 'twinkle') {
        for (let i = 0; i < N; i++) {
          const k = 0.55 + 0.45 * Math.sin(phase * Math.PI * 2 + (i * 1.73));
          fr[i * 3] = Math.round(src[i * 3] * k);
          fr[i * 3 + 1] = Math.round(src[i * 3 + 1] * k);
          fr[i * 3 + 2] = Math.round(src[i * 3 + 2] * k);
        }
      } else if (style === 'spiral') {
        const shift = Math.round(phase * N * 0.25);
        for (let i = 0; i < N; i++) {
          const si = (i - shift + N) % N;
          fr[i * 3] = src[si * 3];
          fr[i * 3 + 1] = src[si * 3 + 1];
          fr[i * 3 + 2] = src[si * 3 + 2];
        }
      } else {
        // rotate360: rotate painted colors around the tree's vertical Y axis!
        const ang = phase * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        for (let i = 0; i < N; i++) {
          const p = this.points[i];
          const tx = p.x * ca - p.z * sa;
          const tz = p.x * sa + p.z * ca;
          // Nearest neighbor in 3D rotated space
          let best = i, bestD = 999;
          for (let j = 0; j < N; j++) {
            const q = this.points[j];
            const dy = q.y - p.y;
            if (Math.abs(dy) > 0.16) continue;
            const d = (q.x - tx) * (q.x - tx) + dy * dy + (q.z - tz) * (q.z - tz);
            if (d < bestD) { bestD = d; best = j; }
          }
          fr[i * 3] = src[best * 3];
          fr[i * 3 + 1] = src[best * 3 + 1];
          fr[i * 3 + 2] = src[best * 3 + 2];
        }
      }
      out.push(fr);
    }
    this.frames = out;
    this.curFrame = 0;
    this._updateFrameBadge();
    this.app.toast(`✨ Animation 3D (${numFrames} frames) générée !`, 'ok');
    if (!this.playing) this.togglePlay();
  }

  async saveToLibrary() {
    if (this.frames.length === 0 || this.points.length === 0) return;
    const name = prompt('Nom de votre animation 3D (réutilisable dans le Séquenceur Pro) :', '🎄 Mon Sapin 3D');
    if (!name || !name.trim()) return;
    const payload = {
      name: name.trim(),
      width: this.points.length,
      height: 1,
      fps: this.fps,
      frames: this.frames.map((fr) => this._encodeFrameB64(fr)),
    };
    const resp = await fetch('api/animations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      await this.app.animator?.loadLibrary();
      await this.app.sequencer?.refreshAnimationsList();
      this.app.toast(`💾 Animation "${payload.name}" sauvegardée — disponible dans le Séquenceur Pro !`, 'ok');
    } else {
      this.app.toast('Erreur lors de la sauvegarde de l’animation 3D', 'err');
    }
  }

  async playOnServer247() {
    if (!this.deviceId) return this.app.toast('Sélectionnez d’abord un contrôleur Twinkly / WLED', 'err');
    if (this.playing) this.togglePlay();
    this.app.stopStream();
    const framesB64 = this.frames.map((fr) => this._encodeFrameB64(fr));
    const resp = await fetch('api/studio3d/play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: this.deviceId,
        name: 'Sapin 3D',
        fps: this.fps,
        frames: framesB64,
      }),
    });
    if (resp.ok) {
      this.app.serverRunning = true;
      this.app._updateStreamButton();
      this.app.toast(`🟢 Animation 3D (${framesB64.length} frames) lancée 24/7 sur votre sapin !`, 'ok');
    } else {
      this.app.toast('Erreur lors de l’envoi de l’animation 3D', 'err');
    }
  }

  _startLoop() {
    const render = () => {
      requestAnimationFrame(render);
      if (document.hidden || !this.ctx || !this.canvas) return;
      const panel = document.querySelector('.subpanel[data-subpanel="cr-3d"]');
      const studioView = document.getElementById('view-studio');
      if (!panel?.classList.contains('active') || !studioView?.classList.contains('active')) return;

      if (this.autoRotate && !this._dragging) {
        this.rotY = (this.rotY + 0.012) % (Math.PI * 2);
      }

      const ctx = this.ctx;
      const cw = this.canvas.width, ch = this.canvas.height;
      // Rich dark slate gradient background for crisp contrast on both OFF and ON LEDs
      const bgGrad = ctx.createRadialGradient(cw / 2, ch * 0.45, 20, cw / 2, ch * 0.5, cw * 0.65);
      bgGrad.addColorStop(0, '#172033');
      bgGrad.addColorStop(1, '#090e1a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      // Subtle 3D floor ellipse & axis guide
      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.88, cw * 0.30, ch * 0.065, 0, 0, Math.PI * 2);
      ctx.stroke();

      const cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
      const cosX = Math.cos(this.rotX), sinX = Math.sin(this.rotX);
      const fr = this.frames[this.curFrame];
      const scale = Math.min(cw, ch) * 0.41;
      const fov = 3.2;

      const proj = new Array(this.points.length);
      for (let i = 0; i < this.points.length; i++) {
        const p = this.points[i];
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = p.y * sinX + z1 * cosX;
        const persp = fov / (fov - z2);
        proj[i] = {
          idx: i,
          sx: cw / 2 + x1 * scale * persp,
          sy: ch / 2 + y2 * scale * persp,
          rz: z2,
          persp,
        };
      }
      proj.sort((a, b) => a.rz - b.rz);
      this._projected = proj;

      for (const p of proj) {
        const r = fr ? fr[p.idx * 3] : 0;
        const g = fr ? fr[p.idx * 3 + 1] : 0;
        const b = fr ? fr[p.idx * 3 + 2] : 0;
        const lit = (r + g + b) >= 24;
        const front = p.rz >= -0.12;
        const rad = Math.max(2.6, (lit ? 4.6 : (front ? 3.5 : 2.5)) * p.persp);
        const depthAlpha = Math.max(0.38, Math.min(1, (p.rz + 1.35) / 1.95));

        if (lit) {
          // Bright luminous LED glow + crisp core
          ctx.fillStyle = `rgba(${r},${g},${b},${(depthAlpha * 0.32).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, rad * 2.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(${r},${g},${b},${depthAlpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // High-visibility OFF LED bead (silver-slate dot with bright rim so every LED is clearly visible!)
          ctx.fillStyle = front
            ? `rgba(148,163,184,${(depthAlpha * 0.78).toFixed(2)})`
            : `rgba(100,116,139,${(depthAlpha * 0.42).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
          ctx.fill();
          if (front) {
            ctx.strokeStyle = `rgba(226,232,240,${(depthAlpha * 0.55).toFixed(2)})`;
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }
      }
    };
    requestAnimationFrame(render);
  }
}

function hexToRGB(hex) {
  const h = (hex || '#ef4444').replace('#', '');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}
