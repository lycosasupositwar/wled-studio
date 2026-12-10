import { LEDPipeline } from './pipeline.js';
import { SourceManager } from './sources.js';
import { DeviceManager } from './devices.js';
import { AnimationStudio } from './animator.js';
import { PlaylistManager } from './playlist.js';
import { ArcadeManager } from './games.js';
import { MiniGIFEncoder } from './gif-encoder.js';
import { renderQRCodeSVG } from './qrcode.js';
import { I18n } from './i18n.js';
import { AppearanceManager } from './appearance.js';

class WLEDStudioApp {
  constructor() {
    this.config = null;
    this.ws = null;
    this.streaming = false;
    this.serverRunning = false;
    this.targetDevice = localStorage.getItem('wledStudio.targetDevice') || 'all';
    this.lastSendAt = 0;
    this._previewBusy = false;
    this.i18n = new I18n();

    // GIF recording state
    this.gifEncoder = null;
    this.gifFrames = 0;
    this.gifMaxFrames = 90; // ~3-4 seconds at 20-25fps

    this.pipeline = new LEDPipeline(document.getElementById('led-preview'));
    this.sources = new SourceManager(
      document.getElementById('hidden-video'),
      document.getElementById('hidden-image')
    );
    this.devices = new DeviceManager(this);
    this.animator = new AnimationStudio(this);
    this.sources.animatorProvider = this.animator;
    this.arcade = new ArcadeManager(this);
    this.sources.arcadeProvider = this.arcade;
    this.playlist = new PlaylistManager(this);
    this.appearance = new AppearanceManager(this);

    this._initNavigation();
    this._initControls();
    this._initI18n();
    this._initPWA();
    this._boot();
  }

  _initI18n() {
    this.i18n.applyDOM();
    document.querySelectorAll('.lang-select').forEach((sel) => {
      sel.value = this.i18n.lang;
      sel.addEventListener('change', (e) => {
        this.i18n.setLang(e.target.value);
        this._updateStreamButton();
        this._refreshTargetSelect();
      });
    });
  }

  async _boot() {
    await this.loadConfig();
    await this.animator.loadLibrary();
    await this._pollStats();
    this._loadNetworkQR();
    this._handleURLShortcuts();
    this._startRenderLoop();
    setInterval(() => this._pollStats(), 1000);
    setInterval(() => this._pollServerPreview(), 110);
  }

  async _pollServerPreview() {
    if (!this.serverRunning || this.streaming || this._previewBusy) return;
    const studioView = document.getElementById('view-studio');
    if (!studioView || !studioView.classList.contains('active')) return;
    this._previewBusy = true;
    try {
      const t = encodeURIComponent(this.targetDevice || 'all');
      const resp = await fetch(`api/preview/frame?target=${t}`, { cache: 'no-store' });
      if (resp.status === 200) {
        const buf = new Uint8Array(await resp.arrayBuffer());
        this.pipeline.renderExternalPacket(buf);
      }
    } catch {
    } finally {
      this._previewBusy = false;
    }
  }

  async loadConfig() {
    try {
      const resp = await fetch('api/config');
      this.config = await resp.json();
      const m = this.config.matrix;
      this.pipeline.setSize(m.width, m.height);
      this.animator.setMatrixSize(m.width, m.height);
      this.arcade.setMatrixSize(m.width, m.height);
      this.playlist.load(this.config.serverPlaylist || []);
      if (this.config.weather) {
        document.getElementById('weather-city').value = this.config.weather.city || 'Paris';
        document.getElementById('weather-lat').value = this.config.weather.lat ?? 48.8566;
        document.getElementById('weather-lon').value = this.config.weather.lon ?? 2.3522;
      }
      this._renderSchedules();

      document.getElementById('matrix-w').value = m.width;
      document.getElementById('matrix-h').value = m.height;
      document.getElementById('matrix-fps').value = m.targetFps;
      document.getElementById('matrix-gamma').value = m.gamma;
      document.getElementById('matrix-pixel-count').textContent = `${m.width * m.height} LEDs`;
      document.getElementById('stat-size').textContent = `${m.width}×${m.height}`;

      const briPct = Math.round((m.brightness ?? 1) * 100);
      document.getElementById('master-brightness').value = briPct;
      document.getElementById('sidebar-bri-val').textContent = `${briPct}%`;

      this.devices.render();
      this._refreshTargetSelect();
      this.animator.refreshRelaySelectors();

      // Sync Adaptive Day/Night Brightness UI
      if (this.config.autoDim) {
        const ad = this.config.autoDim;
        const en = document.getElementById('autodim-enabled');
        if (en) en.checked = Boolean(ad.enabled);
        const dayEl = document.getElementById('autodim-day');
        if (dayEl) dayEl.value = Math.round((ad.dayBrightness || 1) * 100);
        const nightEl = document.getElementById('autodim-night');
        if (nightEl) nightEl.value = Math.round((ad.nightBrightness || 0.2) * 100);
        const infoEl = document.getElementById('autodim-solar-info');
        if (infoEl && ad.sunrise && ad.sunset) {
          infoEl.textContent = `☀️ Lever : ${ad.sunrise} • 🌙 Coucher : ${ad.sunset} (Open-Meteo)`;
        }
      }

      // Sync Multi-Panel Scenes UI, MQTT, Rooms & Uptime
      this._renderScenesUI();
      this._renderRoomsUI();
      this._loadMQTTStatus();
      this._loadUptimeStatus();
    } catch {
      this.toast('Connexion au serveur WLED Studio impossible', 'err');
    }
  }

  async saveMatrix() {
    const m = {
      width: Math.max(1, Number(document.getElementById('matrix-w').value) || 32),
      height: Math.max(1, Number(document.getElementById('matrix-h').value) || 32),
      targetFps: Math.max(1, Math.min(60, Number(document.getElementById('matrix-fps').value) || 30)),
      gamma: Math.max(1.0, Math.min(3.0, Number(document.getElementById('matrix-gamma').value) || 2.2)),
      brightness: Number(document.getElementById('master-brightness').value) / 100,
    };
    await fetch('api/matrix', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(m),
    });
    this.config.matrix = m;
    this.pipeline.setSize(m.width, m.height);
    this.animator.setMatrixSize(m.width, m.height);
    this.arcade.setMatrixSize(m.width, m.height);
    document.getElementById('matrix-pixel-count').textContent = `${m.width * m.height} LEDs`;
    document.getElementById('stat-size').textContent = `${m.width}×${m.height}`;
    this.devices.render();
  }

  /* ---- WebSocket Binary Streaming (Ingress-safe relative path) ---- */
  startStream() {
    if (this.streaming) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const basePath = location.pathname.endsWith('/') ? location.pathname : location.pathname.replace(/[^/]*$/, '');
    const wsUrl = `${proto}//${location.host}${basePath}ws/stream?source=${encodeURIComponent(this.sources.activeType)}&target=${encodeURIComponent(this.targetDevice || 'all')}`;
    this.ws = new WebSocket(wsUrl);
    this.ws.binaryType = 'arraybuffer';

    this.ws.onopen = () => {
      this.streaming = true;
      this._updateStreamButton();
      this.toast('Diffusion en direct démarrée', 'ok');
    };
    this.ws.onclose = () => {
      this.streaming = false;
      this._updateStreamButton();
    };
    this.ws.onerror = () => {
      this.toast('Erreur WebSocket de diffusion', 'err');
    };
  }

  stopStream() {
    this.streaming = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this._updateStreamButton();
  }

  _updateStreamButton() {
    const btn = document.getElementById('btn-stream-toggle');
    if (this.streaming) {
      btn.classList.add('streaming');
      btn.innerHTML = `<span>⏸ ${this.i18n.t('top.stop_live', 'Arrêter Live')}</span>`;
    } else if (this.serverRunning) {
      btn.classList.add('streaming');
      btn.innerHTML = `<span>⏹ ${this.i18n.t('top.stop_server', 'Arrêter Serveur')}</span>`;
    } else {
      btn.classList.remove('streaming');
      btn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><polygon points="5 3 19 12 5 21 5 3"/></svg><span>${this.i18n.t('top.stream', 'Diffuser Live')}</span>`;
    }
  }

  _startRenderLoop() {
    const tick = (now) => {
      requestAnimationFrame(tick);
      const fps = this.config?.matrix?.targetFps || 30;
      const interval = 1000 / fps;
      if (now - this.lastSendAt < interval) return;
      this.lastSendAt = now;

      // When autonomous server mode is active (and browser isn't streaming live),
      // let _pollServerPreview() drive the LED preview with the real frame currently on the LEDs!
      if (this.serverRunning && !this.streaming) return;

      const src = this.sources.getFrameSource(this.pipeline.width, this.pipeline.height);
      const packet = this.pipeline.processFrame(src);

      // Update video scrubber if playing local video
      if (this.sources.activeType === 'media' && this.sources.mediaKind === 'video') {
        const v = this.sources.videoEl;
        if (v.duration && !Number.isNaN(v.duration)) {
          document.getElementById('media-seek').value = Math.round((v.currentTime / v.duration) * 1000);
          document.getElementById('media-time').textContent = `${fmtTime(v.currentTime)} / ${fmtTime(v.duration)}`;
        }
      }

      // Send over WebSocket if streaming and socket buffer is clear
      if (this.streaming && this.ws && this.ws.readyState === WebSocket.OPEN && this.ws.bufferedAmount < 65536) {
        this.ws.send(packet.buffer);
      }

      // GIF Recorder capture
      if (this.gifEncoder) {
        this.gifEncoder.addFrameFromPacket(packet);
        this.gifFrames++;
        if (this.gifFrames >= this.gifMaxFrames) {
          this._finishGIFRecording();
        }
      }
    };
    requestAnimationFrame(tick);
  }

  /* ---- Navigation ---- */
  _initNavigation() {
    const switchView = (name) => {
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
      document.querySelectorAll('.nav-item, .mnav-item').forEach((b) =>
        b.classList.toggle('active', b.dataset.view === name)
      );
      if (name === 'devices') this.devices.render();
    };
    this.switchView = switchView;
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
  }

  /* ---- Controls & Events ---- */
  _initControls() {
    // Target Device Selector (Virtual Wall vs Independent Per-Matrix Control, persisted in localStorage)
    document.getElementById('target-device-select').addEventListener('change', (e) => {
      this.targetDevice = e.target.value || 'all';
      localStorage.setItem('wledStudio.targetDevice', this.targetDevice);
      const dev = (this.config?.devices || []).find((d) => d.id === this.targetDevice);
      if (dev) {
        this.pipeline.setSize(dev.width, dev.height);
        this.animator.setMatrixSize(dev.width, dev.height);
        this.arcade.setMatrixSize(dev.width, dev.height);
        this.toast(`Cible : ${dev.name} (${dev.width}×${dev.height}) — mode indépendant`, 'ok');
      } else if (this.config?.matrix) {
        const m = this.config.matrix;
        this.pipeline.setSize(m.width, m.height);
        this.animator.setMatrixSize(m.width, m.height);
        this.arcade.setMatrixSize(m.width, m.height);
        this.toast(`Cible : Toutes les matrices (Mur ${m.width}×${m.height})`, 'ok');
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ target: this.targetDevice }));
      }
    });

    // Stream / Server unified toggle & Blackout
    document.getElementById('btn-stream-toggle').addEventListener('click', async () => {
      if (this.streaming) {
        this.stopStream();
      } else if (this.serverRunning) {
        await fetch(`api/effect/stop?target=${encodeURIComponent(this.targetDevice || 'all')}`, { method: 'POST' });
        this.serverRunning = false;
        this._updateStreamButton();
        this.toast('Mode serveur arrêté', 'ok');
      } else {
        this.startStream();
      }
    });

    // Quick 1-click Server Launch buttons in Studio Live
    document.querySelectorAll('.quick-srv-btn[data-quick-server]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mode = btn.dataset.quickServer;
        this.stopStream();
        const target = this.targetDevice || 'all';
        if (mode === 'clock') {
          await fetch('api/clock/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ color: document.getElementById('clock-color')?.value || '#22d3ee', target }),
          });
          this.toast('🟢 Horloge & Météo lancée sur le serveur (24/7) !', 'ok');
        } else if (mode === 'playlist') {
          await this.playlist.startServer();
        } else {
          this.sources.stopStreams();
          this.sources.activeType = 'effect';
          this.sources.fxName = mode;
          this._markActiveSource('effect', `🟢 Serveur 24/7 : ${mode}`);
          await fetch('api/effect/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ effect: mode, params: { speed: 1.0, scale: 1.0 }, target }),
          });
          this.toast(`🟢 Effet "${mode}" lancé sur le serveur (vous pouvez fermer cette page) !`, 'ok');
        }
        this.serverRunning = true;
        this._updateStreamButton();
      });
    });
    document.getElementById('btn-blackout').addEventListener('click', async () => {
      this.stopStream();
      await fetch(`api/blackout?target=${encodeURIComponent(this.targetDevice || 'all')}`, { method: 'POST' });
      this.toast('Blackout envoyé', 'ok');
    });

    // LED Preview mode toggle
    document.getElementById('btn-led-mode').addEventListener('click', (e) => {
      this.pipeline.ledMode = !this.pipeline.ledMode;
      e.target.textContent = this.pipeline.ledMode ? 'Rendu LED' : 'Rendu Pixels';
    });

    // GIF Recorder toggle
    document.getElementById('btn-record-gif').addEventListener('click', () => {
      if (this.gifEncoder) {
        this._finishGIFRecording();
      } else {
        const fps = Math.min(25, this.config?.matrix?.targetFps || 20);
        this.gifEncoder = new MiniGIFEncoder(this.pipeline.width, this.pipeline.height, Math.round(100 / fps));
        this.gifFrames = 0;
        document.getElementById('btn-record-gif').classList.add('recording');
        this.toast('Enregistrement GIF démarré (cliquez à nouveau pour sauvegarder)...', 'ok');
      }
    });

    // Matrix resolution & master brightness
    ['matrix-w', 'matrix-h', 'matrix-fps', 'matrix-gamma'].forEach((id) => {
      document.getElementById(id).addEventListener('change', () => this.saveMatrix());
    });
    document.querySelectorAll('.chip-btn[data-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [w, h] = btn.dataset.size.split('x').map(Number);
        document.getElementById('matrix-w').value = w;
        document.getElementById('matrix-h').value = h;
        this.saveMatrix();
      });
    });
    document.getElementById('master-brightness').addEventListener('input', (e) => {
      document.getElementById('sidebar-bri-val').textContent = `${e.target.value}%`;
    });
    document.getElementById('master-brightness').addEventListener('change', () => this.saveMatrix());

    // Source cards
    document.querySelectorAll('.source-card[data-source]').forEach((card) => {
      card.addEventListener('click', () => this.selectSource(card.dataset.source));
    });

    // Media file dropzone & input
    const fileInput = document.getElementById('media-file-input');
    const dropzone = document.getElementById('media-dropzone');
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files[0]) this._openMediaFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', (e) => {
      if (e.target.files[0]) this._openMediaFile(e.target.files[0]);
    });

    // Media transport
    document.getElementById('btn-media-play').addEventListener('click', () => {
      const v = this.sources.videoEl;
      v.paused ? v.play() : v.pause();
    });
    document.getElementById('media-seek').addEventListener('input', (e) => {
      const v = this.sources.videoEl;
      if (v.duration) v.currentTime = (Number(e.target.value) / 1000) * v.duration;
    });
    document.getElementById('media-loop').addEventListener('change', (e) => {
      this.sources.videoEl.loop = e.target.checked;
    });

    // Camera flip
    document.getElementById('btn-flip-camera').addEventListener('click', async () => {
      try {
        await this.sources.flipCamera();
      } catch (err) {
        this.toast(err.message, 'err');
      }
    });

    // Image tuning
    document.querySelectorAll('#fit-mode-group .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#fit-mode-group .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.pipeline.tuning.fit = btn.dataset.fit;
      });
    });
    const bindTune = (id, key, labelId, suffix, div = 1) => {
      document.getElementById(id).addEventListener('input', (e) => {
        const val = Number(e.target.value);
        this.pipeline.tuning[key] = val;
        document.getElementById(labelId).textContent = div === 1 ? `${val}${suffix}` : `${(val / div).toFixed(1)}${suffix}`;
      });
    };
    bindTune('tune-brightness', 'brightness', 'val-bright', '%');
    bindTune('tune-contrast', 'contrast', 'val-contrast', '%');
    bindTune('tune-saturation', 'saturation', 'val-sat', '%');
    bindTune('tune-zoom', 'zoom', 'val-zoom', '×', 100);
    bindTune('tune-smoothing', 'smoothing', 'val-smooth', '%');

    // Ambilight mode selector (Normal | Ambiance | Bords TV)
    document.querySelectorAll('#ambilight-mode-group .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#ambilight-mode-group .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.pipeline.tuning.ambilight = btn.dataset.ambi;
        // Enable smooth anti-flicker automatically when switching to Ambilight!
        if (btn.dataset.ambi !== 'off' && this.pipeline.tuning.smoothing === 0) {
          this.pipeline.tuning.smoothing = 65;
          document.getElementById('tune-smoothing').value = 65;
          document.getElementById('val-smooth').textContent = '65%';
        }
      });
    });

    document.getElementById('btn-reset-tuning').addEventListener('click', () => {
      this.pipeline.tuning = { fit: 'cover', brightness: 100, contrast: 100, saturation: 115, zoom: 100 };
      document.getElementById('tune-brightness').value = 100; document.getElementById('val-bright').textContent = '100%';
      document.getElementById('tune-contrast').value = 100; document.getElementById('val-contrast').textContent = '100%';
      document.getElementById('tune-saturation').value = 115; document.getElementById('val-sat').textContent = '115%';
      document.getElementById('tune-zoom').value = 100; document.getElementById('val-zoom').textContent = '1.0×';
    });

    // Autonomous Server Effects (also synced to live Studio preview!)
    document.querySelectorAll('#server-fx-grid .fx-tile').forEach((tile) => {
      tile.addEventListener('click', async () => {
        document.querySelectorAll('#server-fx-grid .fx-tile').forEach((t) => t.classList.remove('active'));
        tile.classList.add('active');
        this.stopStream();
        const effect = tile.dataset.serverFx;
        this.sources.stopStreams();
        this.sources.activeType = 'effect';
        this.sources.fxName = effect;
        this.sources.fxColor1 = document.getElementById('fx-color1').value;
        this.sources.fxColor2 = document.getElementById('fx-color2').value;
        this._markActiveSource('effect', `Effet serveur : ${tile.querySelector('strong').textContent}`);
        await this._startServerEffect(effect);
      });
    });
    document.getElementById('btn-stop-server-fx').addEventListener('click', async () => {
      await fetch(`api/effect/stop?target=${encodeURIComponent(this.targetDevice || 'all')}`, { method: 'POST' });
      document.querySelectorAll('#server-fx-grid .fx-tile').forEach((t) => t.classList.remove('active'));
      this.toast('Effet serveur arrêté', 'ok');
    });
    ['fx-speed', 'fx-scale', 'fx-color1', 'fx-color2'].forEach((id) => {
      document.getElementById(id).addEventListener('input', () => {
        const sp = Number(document.getElementById('fx-speed').value) / 100;
        const sc = Number(document.getElementById('fx-scale').value) / 100;
        document.getElementById('val-fx-speed').textContent = `${sp.toFixed(1)}×`;
        document.getElementById('val-fx-scale').textContent = `${sc.toFixed(1)}×`;
        this.sources.fxSpeed = sp;
        this.sources.fxScale = sc;
        this.sources.fxColor1 = document.getElementById('fx-color1').value;
        this.sources.fxColor2 = document.getElementById('fx-color2').value;
        const activeTile = document.querySelector('#server-fx-grid .fx-tile.active');
        if (activeTile) this._startServerEffect(activeTile.dataset.serverFx, true);
      });
    });

    // Audio Visualizer (WLED AudioSync UDP 11988 OR Browser Mic)
    this.audioSourceMode = 'wled';
    document.querySelectorAll('#audio-source-group .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#audio-source-group .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.audioSourceMode = btn.dataset.audioSrc;
        document.getElementById('btn-start-audio').textContent =
          this.audioSourceMode === 'wled'
            ? '📡 Activer le Visualiseur (Micro WLED Autonome)'
            : '🎤 Activer le Visualiseur (Micro PC / Mobile)';
      });
    });
    document.querySelectorAll('#audio-mode-grid .fx-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        document.querySelectorAll('#audio-mode-grid .fx-tile').forEach((t) => t.classList.remove('active'));
        tile.classList.add('active');
        this.sources.audioMode = tile.dataset.audioMode;
        if (this.audioSourceMode === 'wled' && this.wledAudioActive) {
          this._startWLEDAudioVisualizer(true);
        }
      });
    });
    document.getElementById('audio-gain').addEventListener('input', (e) => {
      this.sources.audioGain = Number(e.target.value) / 100;
      document.getElementById('val-audio-gain').textContent = `${this.sources.audioGain.toFixed(1)}×`;
      if (this.audioSourceMode === 'wled' && this.wledAudioActive) {
        this._startWLEDAudioVisualizer(true);
      }
    });
    document.getElementById('btn-start-audio').addEventListener('click', () => {
      if (this.audioSourceMode === 'wled') {
        this._startWLEDAudioVisualizer(false);
      } else {
        this.wledAudioActive = false;
        this.selectSource('audio');
        this.switchView('studio');
      }
    });

    // Overlay Text & Clock (enhanced + 1-click stream button)
    document.getElementById('btn-stream-text').addEventListener('click', () => {
      document.getElementById('overlay-enabled').checked = true;
      this.pipeline.overlay.enabled = true;
      if (this.pipeline.overlay.bg === 'none') {
        this.pipeline.overlay.bg = 'solid';
        document.getElementById('overlay-bg').value = 'solid';
      }
      this.pipeline.overlay.scrollX = this.pipeline.width;
      this.sources.stopStreams();
      this.sources.activeType = 'text';
      this._markActiveSource('text', 'Texte & Horloge en direct');
      if (!this.streaming) this.startStream();
      this.toast('Diffusion du texte lancée sur WLED !', 'ok');
    });
    document.getElementById('overlay-enabled').addEventListener('change', (e) => {
      this.pipeline.overlay.enabled = e.target.checked;
      this.pipeline.overlay.scrollX = this.pipeline.width;
    });
    document.getElementById('overlay-text').addEventListener('input', (e) => { this.pipeline.overlay.text = e.target.value; });
    document.getElementById('overlay-color').addEventListener('input', (e) => { this.pipeline.overlay.color = e.target.value; });
    document.getElementById('overlay-bg').addEventListener('change', (e) => { this.pipeline.overlay.bg = e.target.value; });
    document.getElementById('overlay-font').addEventListener('change', (e) => { this.pipeline.overlay.font = e.target.value; });
    document.getElementById('overlay-speed').addEventListener('input', (e) => {
      this.pipeline.overlay.speed = Number(e.target.value);
      document.getElementById('val-overlay-speed').textContent = e.target.value;
    });
    document.getElementById('overlay-size').addEventListener('input', (e) => {
      this.pipeline.overlay.size = Number(e.target.value);
      document.getElementById('val-overlay-size').textContent = `${e.target.value} px`;
    });

    // Autonomous Clock & Weather + Flash Notify + Daily Scheduler
    document.getElementById('btn-start-clock').addEventListener('click', async () => {
      this.stopStream();
      const color = document.getElementById('clock-color').value;
      await fetch('api/clock/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ color, target: this.targetDevice || 'all' }),
      });
      this.toast('Horloge & Météo autonome démarrée !', 'ok');
    });
    document.getElementById('btn-save-weather').addEventListener('click', async () => {
      const wc = {
        city: document.getElementById('weather-city').value.trim() || 'Paris',
        lat: Number(document.getElementById('weather-lat').value) || 48.8566,
        lon: Number(document.getElementById('weather-lon').value) || 2.3522,
      };
      await fetch('api/weather', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wc),
      });
      this.toast(`Position météo enregistrée (${wc.city})`, 'ok');
    });
    document.getElementById('btn-send-notify').addEventListener('click', async () => {
      const text = document.getElementById('notify-text').value.trim();
      if (!text) return this.toast('Entrez un message d’alerte', 'err');
      const color = document.getElementById('notify-color').value;
      const duration = Number(document.getElementById('notify-duration').value) || 8;
      await fetch('api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, color, duration, target: this.targetDevice || 'all' }),
      });
      this.toast(`Notification "${text}" envoyée (${duration}s) !`, 'ok');
    });
    document.getElementById('btn-sched-add').addEventListener('click', async () => {
      const rule = {
        id: `sch-${Date.now()}`,
        enabled: true,
        time: document.getElementById('sched-time').value || '18:00',
        action: document.getElementById('sched-action').value,
        target: document.getElementById('sched-target').value.trim() || 'fire',
      };
      const rules = [...(this.config.schedules || []), rule];
      await fetch('api/schedules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rules),
      });
      this.config.schedules = rules;
      this._renderSchedules();
      this.toast(`Règle ${rule.time} ajoutée`, 'ok');
    });

    // Live Domotics Widget & Countdown
    document.getElementById('btn-start-widget')?.addEventListener('click', async () => {
      this.stopStream();
      const label = document.getElementById('widget-label').value.trim();
      const value = document.getElementById('widget-value').value.trim();
      const color = document.getElementById('widget-color').value;
      await fetch('api/widget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, value, color, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`Widget "${label} ${value}" affiché sur le serveur !`, 'ok');
    });

    document.getElementById('btn-start-countdown')?.addEventListener('click', async () => {
      this.stopStream();
      const title = document.getElementById('cd-title').value.trim();
      const targetDate = document.getElementById('cd-date').value;
      const seconds = Number(document.getElementById('cd-seconds').value) || 0;
      await fetch('api/countdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, targetDate, seconds, color: '#f97316', target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`Compte à rebours "${title || 'Timer'}" lancé !`, 'ok');
    });

    // Pomodoro, Air Quality (AQI/UV), Sunrise Wake-up Lamp & Adaptive Day/Night
    document.getElementById('btn-start-pomodoro')?.addEventListener('click', async () => {
      this.stopStream();
      const workMin = Number(document.getElementById('pomo-work')?.value) || 25;
      const breakMin = Number(document.getElementById('pomo-break')?.value) || 5;
      const t = encodeURIComponent(this.targetDevice || 'all');
      await fetch(`api/pomodoro/start?target=${t}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workMin, breakMin }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`🍅 Pomodoro lancé (${workMin}m Focus / ${breakMin}m Pause) !`, 'ok');
    });

    document.getElementById('btn-start-aqi')?.addEventListener('click', async () => {
      this.stopStream();
      const t = encodeURIComponent(this.targetDevice || 'all');
      await fetch(`api/aqi/start?target=${t}`, { method: 'POST' });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast('🍃 Widget Qualité de l’Air (AQI) & UV lancé !', 'ok');
    });

    document.getElementById('btn-start-sunrise')?.addEventListener('click', async () => {
      this.stopStream();
      const durationMin = Number(document.getElementById('sunrise-min')?.value) || 15;
      const t = encodeURIComponent(this.targetDevice || 'all');
      await fetch(`api/sunrise/start?target=${t}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ durationMin }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`🌅 Simulation d’aube progressive lancée (${durationMin} min) !`, 'ok');
    });

    document.getElementById('btn-save-autodim')?.addEventListener('click', async () => {
      const payload = {
        enabled: Boolean(document.getElementById('autodim-enabled')?.checked),
        dayBrightness: Math.max(5, Math.min(100, Number(document.getElementById('autodim-day')?.value) || 100)) / 100,
        nightBrightness: Math.max(5, Math.min(100, Number(document.getElementById('autodim-night')?.value) || 20)) / 100,
      };
      const resp = await fetch('api/autodim', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        this.config.autoDim = await resp.json();
        this.toast(`🌙 Luminosité Jour/Nuit ${payload.enabled ? 'activée' : 'désactivée'} !`, 'ok');
      }
    });

    // Tap Tempo / BPM sync for effects
    this._tapTimes = [];
    document.getElementById('btn-tap-tempo')?.addEventListener('click', () => {
      const now = performance.now();
      if (this._tapTimes.length > 0 && now - this._tapTimes[this._tapTimes.length - 1] > 2500) {
        this._tapTimes = [];
      }
      this._tapTimes.push(now);
      if (this._tapTimes.length > 6) this._tapTimes.shift();
      if (this._tapTimes.length >= 2) {
        let sum = 0;
        for (let i = 1; i < this._tapTimes.length; i++) sum += this._tapTimes[i] - this._tapTimes[i - 1];
        const bpm = Math.max(40, Math.min(240, Math.round(60000 / (sum / (this._tapTimes.length - 1)))));
        const speedPct = Math.max(20, Math.min(300, Math.round((bpm / 120) * 100)));
        const speedEl = document.getElementById('fx-speed');
        if (speedEl) {
          speedEl.value = speedPct;
          document.getElementById('val-fx-speed').textContent = `${(speedPct / 100).toFixed(1)}×`;
        }
        const bpmBadge = document.getElementById('val-tap-bpm');
        if (bpmBadge) bpmBadge.textContent = `${bpm} BPM`;
        if (this.serverRunning && this.activeServerEffect) {
          this.startServerEffect(this.activeServerEffect);
        }
      }
    });

    // Sparkline Chart & Now Playing
    document.getElementById('btn-start-sparkline')?.addEventListener('click', async () => {
      this.stopStream();
      const label = document.getElementById('spark-label')?.value.trim() || 'DATA';
      const raw = document.getElementById('spark-values')?.value || '';
      const values = raw.split(/[,;\s]+/).map(Number).filter((n) => !Number.isNaN(n));
      const color = document.getElementById('spark-color')?.value || '#34d399';
      await fetch('api/sparkline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, values, color, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`📈 Graphique Sparkline "${label}" affiché !`, 'ok');
    });

    document.getElementById('btn-start-nowplaying')?.addEventListener('click', async () => {
      this.stopStream();
      const artist = document.getElementById('np-artist')?.value.trim() || '';
      const title = document.getElementById('np-title')?.value.trim() || 'Music';
      const imageUrl = document.getElementById('np-image')?.value.trim() || '';
      await fetch('api/nowplaying', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artist, title, imageUrl, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`🎵 Now Playing "${artist ? artist + ' - ' : ''}${title}" lancé !`, 'ok');
    });

    // Multi-Panel Scenes Builder
    this._sceneDraft = [];
    document.getElementById('btn-scene-add-item')?.addEventListener('click', () => {
      const devId = document.getElementById('scene-item-dev')?.value;
      const rawMode = document.getElementById('scene-item-mode')?.value || 'effect:fire';
      if (!devId) return this.toast('Ajoutez d’abord un panneau WLED', 'err');
      const [mode, value] = rawMode.split(':');
      this._sceneDraft = this._sceneDraft.filter((x) => x.deviceId !== devId);
      this._sceneDraft.push({ deviceId: devId, mode, value: value || '' });
      this._renderSceneDraft();
    });
    document.getElementById('btn-scene-save')?.addEventListener('click', async () => {
      if (this._sceneDraft.length === 0) return this.toast('Associez au moins un panneau avant de sauvegarder', 'err');
      const name = document.getElementById('scene-name')?.value.trim() || 'Ma Scène';
      const resp = await fetch('api/scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, items: this._sceneDraft }),
      });
      if (resp.ok) {
        this._sceneDraft = [];
        await this.loadConfig();
        this._renderSceneDraft();
        this.toast(`🎭 Scène "${name}" sauvegardée !`, 'ok');
      }
    });

    // Native MQTT Bridge Settings
    document.getElementById('btn-save-mqtt')?.addEventListener('click', async () => {
      const payload = {
        enabled: Boolean(document.getElementById('mqtt-enabled')?.checked),
        broker: document.getElementById('mqtt-broker')?.value.trim() || '',
        topicPrefix: document.getElementById('mqtt-prefix')?.value.trim() || 'wled-studio',
        username: document.getElementById('mqtt-user')?.value.trim() || '',
        password: document.getElementById('mqtt-pass')?.value || '',
      };
      const resp = await fetch('api/mqtt', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        this.toast(`📡 Configuration MQTT ${payload.enabled ? 'activée' : 'enregistrée'} !`, 'ok');
        setTimeout(() => this._loadMQTTStatus(), 1200);
      }
    });

    // Live Artistic Filter (GameBoy, Thermal, Cyberpunk, Dither)
    document.getElementById('tune-art-filter')?.addEventListener('change', (e) => {
      this.pipeline.tuning.artFilter = e.target.value || 'none';
    });

    // RSS & Crypto Tickers
    document.getElementById('btn-start-rss')?.addEventListener('click', async () => {
      this.stopStream();
      const url = document.getElementById('rss-url')?.value.trim() || '';
      await fetch('api/rss/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast('📰 Bandeau RSS lancé sur le serveur !', 'ok');
    });

    document.getElementById('btn-start-crypto')?.addEventListener('click', async () => {
      this.stopStream();
      const coins = document.getElementById('crypto-coins')?.value.trim() || 'bitcoin,ethereum,solana';
      await fetch('api/crypto/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coins, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast('₿ Ticker Crypto lancé sur le serveur !', 'ok');
    });

    // Uptime Monitor
    document.getElementById('btn-up-add')?.addEventListener('click', async () => {
      const name = document.getElementById('up-name')?.value.trim() || 'Service';
      const url = document.getElementById('up-url')?.value.trim();
      if (!url) return this.toast('Entrez une URL ou IP:Port', 'err');
      await fetch('api/uptime', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, url, enabled: true }),
      });
      document.getElementById('up-name').value = '';
      document.getElementById('up-url').value = '';
      await this.loadConfig();
      this.toast(`🩺 Surveillance ajoutée pour "${name}"`, 'ok');
    });

    // Room Groups
    document.getElementById('btn-room-save')?.addEventListener('click', async () => {
      const name = document.getElementById('room-name')?.value.trim();
      const deviceIds = Array.from(document.querySelectorAll('#room-dev-checks input:checked')).map((el) => el.value);
      if (!name || deviceIds.length === 0) return this.toast('Nommez la pièce et cochez au moins 1 panneau', 'err');
      await fetch('api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, deviceIds }),
      });
      document.getElementById('room-name').value = '';
      await this.loadConfig();
      this.toast(`🏠 Pièce "${name}" créée (${deviceIds.length} panneau(x)) !`, 'ok');
    });

    // Copy Collaborative /draw link
    document.getElementById('btn-copy-draw')?.addEventListener('click', () => {
      const base = location.pathname.endsWith('/') ? location.pathname : location.pathname.replace(/[^/]*$/, '');
      const url = `${location.origin}${base}draw`;
      navigator.clipboard?.writeText(url).catch(() => {});
      this.toast(`🖌️ Lien Tableau Blanc copié : ${url}`, 'ok');
    });

    // Full Backup / Restore (Config + Pixel Art Animations)
    document.getElementById('btn-export-config').addEventListener('click', async () => {
      try {
        const resp = await fetch('api/backup');
        const blob = await resp.blob();
        downloadBlob(blob, 'wled-studio-backup.json');
        this.toast('💾 Sauvegarde complète téléchargée (Config + Animations) !', 'ok');
      } catch {
        const blob = new Blob([JSON.stringify(this.config, null, 2)], { type: 'application/json' });
        downloadBlob(blob, 'wled-studio-config.json');
      }
    });
    document.getElementById('import-config-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed.config && Array.isArray(parsed.animations)) {
          const resp = await fetch('api/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: text,
          });
          if (!resp.ok) throw new Error();
          await this.loadConfig();
          await this.animator.loadLibrary();
          this.toast(`📥 Backup restauré (config + ${parsed.animations.length} animation(s)) !`, 'ok');
        } else {
          await fetch('api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed) });
          await this.loadConfig();
          this.toast('Configuration importée avec succès', 'ok');
        }
      } catch {
        this.toast('Fichier de sauvegarde invalide', 'err');
      } finally {
        e.target.value = '';
      }
    });
  }

  async selectSource(type) {
    document.getElementById('media-controls').classList.add('hidden');
    document.getElementById('camera-controls').classList.add('hidden');

    try {
      if (type === 'screen') {
        await this.sources.startScreen();
        this._markActiveSource('screen', 'Capture Écran / Fenêtre');
        if (!this.streaming) this.startStream();
      } else if (type === 'camera') {
        await this.sources.startCamera();
        document.getElementById('camera-controls').classList.remove('hidden');
        this._markActiveSource('camera', 'Caméra en direct');
        if (!this.streaming) this.startStream();
      } else if (type === 'media') {
        document.getElementById('media-file-input').click();
      } else if (type === 'audio') {
        await this.sources.startAudio();
        this._markActiveSource('audio', 'Visualiseur Audio FFT');
        if (!this.streaming) this.startStream();
      } else if (type === 'effect') {
        this.sources.stopStreams();
        this.sources.activeType = 'effect';
        this._markActiveSource('effect', 'Effet Live (Navigateur)');
        if (!this.streaming) this.startStream();
      } else if (type === 'animation') {
        this.sources.stopStreams();
        this.sources.activeType = 'animation';
        this._markActiveSource('animation', 'Studio Animation Pixel Art');
        this.switchView('create');
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ source: type }));
      }
    } catch (err) {
      this.toast(err.message || 'Impossible de démarrer cette source', 'err');
    }
  }

  async _openMediaFile(file) {
    try {
      const kind = await this.sources.loadMediaFile(file);
      const label = kind === 'video' ? 'Vidéo' : kind === 'gif' ? 'GIF animé' : 'Image';
      this._markActiveSource('media', `${label} : ${file.name}`);
      document.getElementById('media-controls').classList.toggle('hidden', kind !== 'video');
      if (!this.streaming) this.startStream();
    } catch (err) {
      this.toast(err.message, 'err');
    }
  }

  _markActiveSource(type, label) {
    document.querySelectorAll('.source-card').forEach((c) => c.classList.toggle('active', c.dataset.source === type));
    document.getElementById('active-source-subtitle').textContent = label;
  }

  async _startServerEffect(effect, silent = false) {
    const params = {
      speed: Number(document.getElementById('fx-speed').value) / 100,
      scale: Number(document.getElementById('fx-scale').value) / 100,
      color: document.getElementById('fx-color1').value,
      color1: document.getElementById('fx-color1').value,
      color2: document.getElementById('fx-color2').value,
    };
    await fetch('api/effect/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ effect, params, target: this.targetDevice || 'all' }),
    });
    if (!silent) this.toast(`Effet serveur "${effect}" lancé (mode autonome)`, 'ok');
  }

  _finishGIFRecording() {
    if (!this.gifEncoder) return;
    const blob = this.gifEncoder.finish();
    this.gifEncoder = null;
    document.getElementById('btn-record-gif').classList.remove('recording');
    downloadBlob(blob, `wled-${this.pipeline.width}x${this.pipeline.height}.gif`);
    this.toast(`GIF exporté (${this.gifFrames} images)`, 'ok');
  }

  async _startWLEDAudioVisualizer(silent = false) {
    this.stopStream();
    this.wledAudioActive = true;
    const mode = this.sources.audioMode || 'bars';
    await fetch('api/effect/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        effect: `audio:${mode}`,
        params: { gain: this.sources.audioGain || 1.5 },
        target: this.targetDevice || 'all',
      }),
    });
    if (!silent) {
      this.toast(`Visualiseur Micro WLED (${mode}) lancé en mode autonome !`, 'ok');
    }
  }

  async _pollStats() {
    try {
      const resp = await fetch('api/stats');
      const data = await resp.json();
      const s = data.stream;
      const srv = data.server;
      const as = data.audioSync;
      document.getElementById('stat-fps').textContent = Math.round(s.fps || 0);
      document.getElementById('stat-kbps').textContent = Math.round(s.kbps || 0);
      document.getElementById('stat-devs').textContent = s.activeDevices || 0;

      const asEl = document.getElementById('audiosync-status');
      if (asEl && as) {
        if (as.active) {
          asEl.innerHTML = `<span style="color:#86efac;font-weight:600;">● Signal Micro WLED reçu</span> (${as.senderIp || 'LAN'} • AudioSync v${as.version} • Pic ${Math.round(as.majorPeakHz || 0)} Hz)`;
        } else {
          asEl.innerHTML = `⏳ En attente de paquets WLED AudioSync (UDP 11988) — activez <em>AudioReactive → UDP Sync : Send</em> dans WLED.`;
        }
      }

      const pill = document.getElementById('stream-status-pill');
      const label = document.getElementById('status-label');
      const devEngines = data.deviceEngines || {};
      const anyServerRunning = Boolean(srv.running) || Object.keys(devEngines).length > 0;
      this.serverRunning = anyServerRunning;
      this._updateStreamButton();

      pill.classList.remove('live', 'server-mode');
      if (anyServerRunning && !this.streaming) {
        pill.classList.add('server-mode');
        const activeName = (this.targetDevice !== 'all' && devEngines[this.targetDevice]?.effect)
          || (srv.running ? srv.effect : Object.values(devEngines)[0]?.effect || 'actif');
        label.textContent = `SERVEUR 24/7 • ${activeName}`;
        const sub = document.getElementById('active-source-subtitle');
        if (sub) sub.textContent = `🟢 En cours sur le serveur : ${activeName}`;
      } else if (s.active || this.streaming) {
        pill.classList.add('live');
        label.textContent = `LIVE • ${s.source || 'web'}`;
      } else {
        label.textContent = 'En veille';
      }
    } catch {}
  }

  async _loadNetworkQR() {
    try {
      const resp = await fetch('api/network');
      const net = await resp.json();
      const ips = net.ips && net.ips.length ? net.ips : [location.hostname];
      const httpPort = net.port || location.port || 8090;
      const httpsPort = net.httpsPort || '';
      const primaryUrl = httpsPort
        ? `https://${ips[0]}:${httpsPort}`
        : `${location.protocol}//${ips[0]}:${httpPort}`;
      document.getElementById('qr-container').innerHTML = renderQRCodeSVG(primaryUrl);
      const pills = [];
      for (const ip of ips) {
        if (httpsPort) {
          pills.push(`<a class="lan-url-pill" href="https://${ip}:${httpsPort}" style="text-decoration:none;">🔒 https://${ip}:${httpsPort} (Caméra &amp; Micro LAN)</a>`);
        }
        pills.push(`<a class="lan-url-pill" href="http://${ip}:${httpPort}" style="text-decoration:none;color:var(--muted);">🌐 http://${ip}:${httpPort} (HTTP)</a>`);
      }
      document.getElementById('lan-urls').innerHTML = pills.join('');
    } catch {}
  }

  _refreshTargetSelect() {
    const sel = document.getElementById('target-device-select');
    if (!sel) return;
    const saved = localStorage.getItem('wledStudio.targetDevice') || this.targetDevice || 'all';
    const devs = this.config?.devices || [];
    const rooms = this.config?.rooms || [];
    sel.innerHTML = `<option value="all">${this.i18n.t('top.all_wall', '🧩 Toutes (Mur)')}</option>` +
      rooms.map((r) => `<option value="room:${r.id}">🏠 ${r.name} (${(r.deviceIds || []).length})</option>`).join('') +
      devs.map((d) => `<option value="${d.id}">📍 ${d.name} (${d.width}×${d.height})</option>`).join('');
    const valid = devs.some((d) => d.id === saved) || rooms.some((r) => `room:${r.id}` === saved);
    sel.value = valid ? saved : 'all';
    this.targetDevice = sel.value;

    // Apply restored target matrix dimensions immediately
    const activeDev = devs.find((d) => d.id === this.targetDevice);
    if (activeDev) {
      this.pipeline.setSize(activeDev.width, activeDev.height);
      this.animator.setMatrixSize(activeDev.width, activeDev.height);
      this.arcade.setMatrixSize(activeDev.width, activeDev.height);
    }
  }

  _renderRoomsUI() {
    const checks = document.getElementById('room-dev-checks');
    const devs = this.config?.devices || [];
    if (checks) {
      checks.innerHTML = devs.map((d) =>
        `<label class="toggle-inline"><input type="checkbox" value="${d.id}" /><span>${d.name}</span></label>`
      ).join('');
    }
    const list = document.getElementById('rooms-list');
    if (!list) return;
    const rooms = this.config?.rooms || [];
    if (rooms.length === 0) {
      list.innerHTML = `<div class="muted-sm">Aucune pièce créée.</div>`;
      return;
    }
    list.innerHTML = rooms.map((r) => `
      <div class="pl-row">
        <div><strong>🏠 ${r.name}</strong> <span class="badge">${(r.deviceIds || []).length} panneau(x)</span></div>
        <button class="btn btn-danger btn-sm" data-rm-del="${r.id}">✕</button>
      </div>
    `).join('');
    list.querySelectorAll('[data-rm-del]').forEach((b) => b.addEventListener('click', async () => {
      await fetch(`api/rooms/${encodeURIComponent(b.dataset.rmDel)}`, { method: 'DELETE' });
      await this.loadConfig();
    }));
  }

  async _loadUptimeStatus() {
    const list = document.getElementById('uptime-list');
    if (!list) return;
    try {
      const resp = await fetch('api/uptime');
      if (!resp.ok) return;
      const data = await resp.json();
      const checks = data.checks || [];
      const statuses = data.statuses || {};
      if (checks.length === 0) {
        list.innerHTML = `<div class="muted-sm">Aucun service surveillé.</div>`;
        return;
      }
      list.innerHTML = checks.map((c) => {
        const st = statuses[c.id];
        const badge = !st
          ? `<span class="badge">⏳ …</span>`
          : st.up
            ? `<span class="badge" style="color:#22c55e;">● UP (${st.latencyMs}ms)</span>`
            : `<span class="badge" style="color:#ef4444;">● DOWN</span>`;
        return `
          <div class="pl-row">
            <div><strong>${c.name}</strong> ${badge} <span class="muted-sm">${c.url}</span></div>
            <button class="btn btn-danger btn-sm" data-up-del="${c.id}">✕</button>
          </div>
        `;
      }).join('');
      list.querySelectorAll('[data-up-del]').forEach((b) => b.addEventListener('click', async () => {
        await fetch(`api/uptime/${encodeURIComponent(b.dataset.upDel)}`, { method: 'DELETE' });
        await this.loadConfig();
      }));
    } catch {}
  }

  _renderSchedules() {
    const el = document.getElementById('schedules-list');
    if (!el) return;
    const rules = this.config?.schedules || [];
    if (rules.length === 0) {
      el.innerHTML = `<div class="muted-sm">Aucune règle planifiée (ex: 18:00 Playlist, 23:00 Blackout).</div>`;
      return;
    }
    el.innerHTML = rules.map((r) => `
      <div class="pl-row">
        <div><strong>${r.time}</strong> → ${r.action}${r.action === 'effect' || r.action === 'animation' ? ` (${r.target})` : ''}</div>
        <button class="btn btn-ghost btn-sm" data-sched-del="${r.id}">✕</button>
      </div>
    `).join('');
    el.querySelectorAll('[data-sched-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const next = rules.filter((x) => x.id !== b.dataset.schedDel);
        await fetch('api/schedules', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        });
        this.config.schedules = next;
        this._renderSchedules();
      });
    });
  }

  _handleURLShortcuts() {
    const q = new URLSearchParams(location.search);
    if (q.get('view')) this.switchView(q.get('view'));
    if (q.get('source')) this.selectSource(q.get('source'));
  }

  _initPWA() {
    // Skip Service Worker when running inside Home Assistant Ingress proxy
    if ('serviceWorker' in navigator && !location.pathname.includes('/hassio_ingress/')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    let deferredPrompt = null;
    const installBtn = document.getElementById('btn-install-pwa');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      installBtn.classList.remove('hidden');
    });
    installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      installBtn.classList.add('hidden');
    });
  }

  _renderSceneDraft() {
    const el = document.getElementById('scene-draft-pills');
    if (!el) return;
    const devs = this.config?.devices || [];
    el.innerHTML = (this._sceneDraft || []).map((it) => {
      const d = devs.find((x) => x.id === it.deviceId);
      return `<span class="badge">${d ? d.name : it.deviceId}: ${it.value || it.mode}</span>`;
    }).join('');
  }

  _renderScenesUI() {
    const devSel = document.getElementById('scene-item-dev');
    if (devSel) {
      const devs = this.config?.devices || [];
      devSel.innerHTML = devs.length
        ? devs.map((d) => `<option value="${d.id}">${d.name}</option>`).join('')
        : `<option value="">(Aucun panneau)</option>`;
    }
    const listEl = document.getElementById('scenes-list');
    if (!listEl) return;
    const scenes = this.config?.scenes || [];
    if (scenes.length === 0) {
      listEl.innerHTML = `<div class="muted-sm">Aucune scène enregistrée.</div>`;
      return;
    }
    listEl.innerHTML = scenes.map((sc) => `
      <div class="pl-row">
        <div><strong>🎭 ${sc.name}</strong> <span class="badge">${(sc.items || []).length} panneau(x)</span></div>
        <div class="row-gap">
          <button class="btn btn-server btn-sm" data-sc-play="${sc.id}">▶ Lancer</button>
          <button class="btn btn-soft btn-sm" data-sc-hook="${sc.id}" title="Copier Webhook">🔗</button>
          <button class="btn btn-danger btn-sm" data-sc-del="${sc.id}">✕</button>
        </div>
      </div>
    `).join('');
    listEl.querySelectorAll('[data-sc-play]').forEach((b) => b.addEventListener('click', async () => {
      this.stopStream();
      await fetch(`api/scene/play/${encodeURIComponent(b.dataset.scPlay)}`, { method: 'POST' });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast('🎭 Scène multi-panneaux lancée !', 'ok');
    }));
    listEl.querySelectorAll('[data-sc-hook]').forEach((b) => b.addEventListener('click', () => {
      const url = `${location.origin}/api/scene/play/${encodeURIComponent(b.dataset.scHook)}`;
      navigator.clipboard?.writeText(`curl -X POST "${url}"`).catch(() => {});
      this.toast(`Webhook Scène copié : POST ${url}`, 'ok');
    }));
    listEl.querySelectorAll('[data-sc-del]').forEach((b) => b.addEventListener('click', async () => {
      await fetch(`api/scenes/${encodeURIComponent(b.dataset.scDel)}`, { method: 'DELETE' });
      await this.loadConfig();
    }));
  }

  async _loadMQTTStatus() {
    try {
      const resp = await fetch('api/mqtt');
      if (!resp.ok) return;
      const st = await resp.json();
      const en = document.getElementById('mqtt-enabled');
      if (en) en.checked = Boolean(st.enabled);
      const br = document.getElementById('mqtt-broker');
      if (br && st.broker) br.value = st.broker;
      const pr = document.getElementById('mqtt-prefix');
      if (pr && st.topicPrefix) pr.value = st.topicPrefix;
      const us = document.getElementById('mqtt-user');
      if (us && st.username) us.value = st.username;
      const line = document.getElementById('mqtt-status-line');
      if (line && st.enabled) {
        line.innerHTML = st.connected
          ? `<span style="color:#22c55e;">● Connecté à ${st.broker}</span> (<code>${st.topicPrefix}/#</code>)`
          : `<span style="color:#f59e0b;">● Déconnecté</span> ${st.lastError ? `(${st.lastError})` : ''}`;
      }
    } catch {}
  }

  toast(msg, kind = '') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    document.getElementById('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

window.addEventListener('DOMContentLoaded', () => {
  window.wledStudio = new WLEDStudioApp();
});
