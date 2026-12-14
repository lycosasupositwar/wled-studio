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
import { CalibrationStudio } from './calibration.js';
import { SequencerPro } from './sequencer.js';
import { Studio3D } from './studio3d.js';
import { confirmDialog, initShellUI } from './ui.js';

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
    this.calibration = new CalibrationStudio(this);
    this.sequencer = new SequencerPro(this);
    this.studio3d = new Studio3D(this);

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
    initShellUI(this);
    this._initNewFeatures();
    await this._pollStats();
    this._loadNetworkQR();
    this._handleURLShortcuts();
    this._startRenderLoop();
    setInterval(() => this._pollStats(), 1000);
    setInterval(() => this._pollServerPreview(), 110);
  }

  async _pollServerPreview() {
    if (document.hidden || !this.serverRunning || this.streaming || this._previewBusy) return;
    const overviewView = document.getElementById('view-overview');
    if (!overviewView || !overviewView.classList.contains('active')) return;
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
      this.sequencer?.onConfigLoaded(this.config);
      this.studio3d?.onConfigLoaded(this.config);
      if (this.config.singingProp) {
        const p = this.config.singingProp;
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v) el.value = v; };
        setVal('prop-outline', p.outline);
        setVal('prop-eyes-open', p.eyesOpen);
        setVal('prop-eyes-closed', p.eyesClosed);
        setVal('prop-mouth-rest', p.mouthRest);
        setVal('prop-mouth-o', p.mouthO);
        setVal('prop-mouth-open', p.mouthOpen);
        setVal('prop-col-outline', p.outlineColor);
        setVal('prop-col-eyes', p.eyesColor);
        setVal('prop-col-mouth', p.mouthColor);
      }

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

      // First-launch guided banner (shown when 0 controllers exist)
      const onboarding = document.getElementById('first-launch-banner');
      if (onboarding) {
        onboarding.classList.toggle('hidden', (this.config.devices || []).length > 0);
      }

      // Sync Multi-Panel Scenes UI, MQTT, Rooms, Uptime, Events, Macros, Tamadex & Kiosk
      this._renderScenesUI();
      this._renderRoomsUI();
      this._renderMacrosUI();
      this._renderTamadexUI();
      this._loadMQTTStatus();
      this._loadUptimeStatus();
      this._loadEventsLog();
      this._refreshHAYaml();
      this._applyKioskState();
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
    if (this.arcade) {
      this.arcade.stopGame();
    }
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

      // Mirror real hardware state: if neither server nor live stream is running, show LEDs OFF (no fake demo animation!)
      if (!this.streaming) {
        this.pipeline.renderBlack();
        return;
      }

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

  /* ---- Navigation (8 workspaces + backwards-compatible aliases) ---- */
  _initNavigation() {
    const alias = { display: 'overview', create: 'studio', arcade: 'tools', connect: 'settings' };
    const switchView = (rawName) => {
      const name = alias[rawName] || rawName;
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
      document.querySelectorAll('.nav-item, .mnav-item, .mobile-drawer-btn').forEach((b) =>
        b.classList.toggle('active', b.dataset.view === name)
      );
      if (name === 'devices') this.devices.render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    this.switchView = switchView;
    document.querySelectorAll('.sidebar [data-view], .mobile-nav [data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // First-launch onboarding CTA -> jump to Panneaux & scan network
    document.getElementById('btn-onboarding-add')?.addEventListener('click', () => {
      switchView('devices');
      this.devices.discoverLAN();
    });

    // Unified File dropdown menu in Pixel Art Editor
    const fBtn = document.getElementById('btn-file-menu');
    const fPop = document.getElementById('file-menu-pop');
    fBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      fPop?.classList.toggle('hidden');
    });
    fPop?.addEventListener('click', () => fPop.classList.add('hidden'));
    window.addEventListener('click', () => fPop?.classList.add('hidden'));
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
      this._applyDeviceTypeUI(dev || null);
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ target: this.targetDevice }));
      }
    });

    // Adaptive LED Type Banner Buttons (Show 2D tools override, Calibrate Shape, Convert to 2D Panel)
    document.getElementById('btn-dtype-show-all')?.addEventListener('click', (e) => {
      const html = document.documentElement;
      const next = html.dataset.showAll2d !== 'true';
      html.dataset.showAll2d = next ? 'true' : 'false';
      e.target.textContent = next ? 'Masquer outils 2D' : 'Afficher outils 2D';
    });
    const openActiveAsMatrix = () => {
      const devs = this.config?.devices || [];
      const dev = devs.find((d) => d.id === this.targetDevice) || (devs.length === 1 ? devs[0] : null);
      if (!dev) return this.switchView('devices');
      const total = Math.max(16, (dev.width || 16) * Math.max(1, dev.height || 1));
      const side = Math.max(4, Math.round(Math.sqrt(total)));
      const h = Math.max(2, Math.floor(total / side));
      this.devices.openModal({ ...dev, deviceType: 'matrix', width: side, height: h });
    };
    document.getElementById('btn-dtype-to-matrix')?.addEventListener('click', openActiveAsMatrix);
    document.getElementById('btn-create-to-matrix')?.addEventListener('click', openActiveAsMatrix);
    document.getElementById('btn-dtype-calibrate')?.addEventListener('click', () => {
      const devs = this.config?.devices || [];
      const dev = devs.find((d) => d.id === this.targetDevice) || (devs.length === 1 ? devs[0] : null);
      if (dev) this.calibration?.open(dev);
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
    document.getElementById('btn-blackout').addEventListener('click', () => this.blackout());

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

    // Overlay Text & Clock — Launches 24/7 crisp bitmap text directly on the Go server!
    document.getElementById('btn-stream-text').addEventListener('click', async () => {
      this.stopStream();
      const text = document.getElementById('overlay-text')?.value || 'WLED STUDIO {TIME}';
      const color = document.getElementById('overlay-color')?.value || '#ffffff';
      const bgMode = document.getElementById('overlay-bg')?.value || 'solid';
      const speed = Number(document.getElementById('overlay-speed')?.value ?? 28);
      const resp = await fetch('api/text/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          color,
          bg: bgMode === 'solid' ? '#000000' : '',
          speed,
          target: this.targetDevice || 'all',
        }),
      });
      if (resp.ok) {
        this.serverRunning = true;
        this._updateStreamButton();
        this._markActiveSource('text', `🟢 Texte 24/7 : ${text}`);
        this.toast('🟢 Texte net 24/7 lancé sur le serveur (vous pouvez fermer la page) !', 'ok');
      }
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
      const style = document.getElementById('clock-style')?.value || 'digital';
      await fetch('api/clock/style', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ style, color, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`🕒 Horloge (${style}) démarrée sur le serveur !`, 'ok');
    });

    document.getElementById('btn-start-weather-win')?.addEventListener('click', async () => {
      this.stopStream();
      const t = encodeURIComponent(this.targetDevice || 'all');
      await fetch(`api/weather-window/start?target=${t}`, { method: 'POST' });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast('🪟 Fenêtre Météo Vivante lancée !', 'ok');
    });

    // LED Pet / Tamagotchi (1 single active pet running 24/7 in background)
    document.getElementById('btn-pet-start')?.addEventListener('click', async () => {
      this.stopStream();
      const species = document.getElementById('pet-species')?.value || 'cat';
      const resp = await fetch('api/pet/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ species, target: this.targetDevice || 'all' }),
      });
      if (resp.ok) {
        const st = await resp.json();
        this._activePet = st;
        this._updatePetStatus(st);
        this.serverRunning = true;
        this._updateStreamButton();
        await this.loadConfig();
        this.toast(`🐾 ${st.variant || st.species} affiché sur le panneau (stats en direct conservées)`, 'ok');
      }
    });
    document.querySelectorAll('[data-pet-act]').forEach((b) => {
      b.addEventListener('click', async () => {
        const act = b.dataset.petAct;
        const species = document.getElementById('pet-species')?.value || 'cat';
        if (act === 'revive' && this._activePet?.alive) {
          this.toast('🐾 Impossible : votre Tamagotchi est encore vivant !', 'err');
          return;
        }
        const resp = await fetch('api/pet/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: act, species }),
        });
        if (resp.ok) {
          const st = await resp.json();
          this._activePet = st;
          this._updatePetStatus(st);
          if (act === 'revive') {
            await this.loadConfig();
            this.toast(`🥚 Gen ${st.generation || 1} — Nouvel œuf éclos : ${st.variant || st.species} [${(st.rarity || 'common').toUpperCase()}] !`, 'ok');
          } else if (st.sick && (act === 'feed' || act === 'play')) {
            this.toast(`🤒 Malade ! Il refuse de manger ou jouer — donnez-lui un médicament d'abord.`, 'err');
          } else if (act === 'guess-left' || act === 'guess-right') {
            this.toast(`🎮 ${st.lastGameResult || 'Manche jouée !'}`, 'ok');
          } else if (act === 'light') {
            this.toast(st.lightsOff ? '🌙 Lumière éteinte pour la nuit' : '💡 Lumière rallumée', 'ok');
          } else {
            this.toast(`🐾 Compagnon ravi !`, 'ok');
          }
        }
      });
    });

    // Zen / Festive 24/7 Modes (Aquarium, Aurora, Fireworks)
    document.querySelectorAll('[data-zen-mode]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.stopStream();
        const mode = btn.dataset.zenMode;
        await fetch('api/zen/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, target: this.targetDevice || 'all' }),
        });
        this.serverRunning = true;
        this._updateStreamButton();
        this.toast(`✨ Mode "${mode}" lancé sur le serveur !`, 'ok');
      });
    });

    // Spatial 360° Polar Effects + Optional Tree-Top Golden Star Multi-Zone
    document.querySelectorAll('[data-spatial-fx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.stopStream();
        const mode = btn.dataset.spatialFx;
        const treeStar = Boolean(document.getElementById('spatial-tree-star')?.checked);
        await fetch('api/spatial/effect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, treeStar, target: this.targetDevice || 'all' }),
        });
        this.serverRunning = true;
        this._updateStreamButton();
        this.toast(`🌀 Effet Spatial "${mode}" lancé${treeStar ? ' (+ ⭐ Étoile sommet)' : ''} !`, 'ok');
      });
    });

    // Live Sport Scoreboard
    this._scoreA = 0;
    this._scoreB = 0;
    const pushScore = async () => {
      document.getElementById('score-val-a').textContent = String(this._scoreA);
      document.getElementById('score-val-b').textContent = String(this._scoreB);
      this.stopStream();
      await fetch('api/scoreboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scoreA: this._scoreA, scoreB: this._scoreB,
          colorA: document.getElementById('score-col-a')?.value || '#22d3ee',
          colorB: document.getElementById('score-col-b')?.value || '#ec4899',
          target: this.targetDevice || 'all',
        }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
    };
    document.querySelectorAll('[data-score-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [team, delta] = btn.dataset.scoreBtn.split(',');
        if (team === 'a') this._scoreA = Math.max(0, this._scoreA + Number(delta));
        else this._scoreB = Math.max(0, this._scoreB + Number(delta));
        pushScore();
      });
    });
    document.getElementById('btn-score-reset')?.addEventListener('click', () => {
      this._scoreA = 0; this._scoreB = 0; pushScore();
    });

    // Visual DJ Launchpad Pads
    document.querySelectorAll('[data-lp]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const [pad, color] = btn.dataset.lp.split(',');
        fetch('api/launchpad', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pad, color, target: this.targetDevice || 'all' }),
        });
      });
    });

    // Voice Dictation (Web Speech API) for Notify & Scrolling Text
    document.getElementById('btn-dictate-notify')?.addEventListener('click', () => {
      this._startDictation((txt) => {
        const inp = document.getElementById('notify-text');
        if (inp) inp.value = txt.toUpperCase();
        document.getElementById('btn-send-notify')?.click();
      });
    });
    document.getElementById('btn-dictate-overlay')?.addEventListener('click', () => {
      this._startDictation((txt) => {
        const inp = document.getElementById('overlay-text');
        if (inp) {
          inp.value = txt;
          this.pipeline.overlay.text = txt;
        }
      });
    });

    // Mini Stream Deck Quick Macros
    document.getElementById('btn-macro-toggle-add')?.addEventListener('click', () => {
      document.getElementById('macro-add-form')?.classList.toggle('hidden');
    });
    document.getElementById('btn-macro-save')?.addEventListener('click', async () => {
      const label = document.getElementById('macro-label')?.value.trim();
      const action = document.getElementById('macro-action')?.value || 'notify';
      const value = document.getElementById('macro-value')?.value.trim() || label || 'HELLO';
      const color = document.getElementById('macro-color')?.value || '#8b5cf6';
      if (!label) return this.toast('Donnez un nom à votre bouton rapide', 'err');
      await fetch('api/macros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, action, value, color }),
      });
      document.getElementById('macro-label').value = '';
      document.getElementById('macro-value').value = '';
      document.getElementById('macro-add-form')?.classList.add('hidden');
      await this.loadConfig();
      this.toast(`🎛️ Bouton "${label}" ajouté au Stream Deck !`, 'ok');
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

    // Auto-VJ Party Mode
    document.getElementById('btn-start-autovj')?.addEventListener('click', async () => {
      this.stopStream();
      const intervalSec = Number(document.getElementById('autovj-interval')?.value) || 20;
      await fetch('api/autovj/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intervalSec, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast(`🎲 Auto-VJ lancé (changement toutes les ${intervalSec}s) !`, 'ok');
      setTimeout(() => this._loadEventsLog(), 500);
    });

    // Photo Palette Extractor (5 vibrant dominant colors)
    const palIn = document.getElementById('palette-photo-input');
    document.getElementById('btn-extract-palette')?.addEventListener('click', () => palIn?.click());
    palIn?.addEventListener('change', (e) => {
      if (e.target.files[0]) { this._extractPaletteFromPhoto(e.target.files[0]); palIn.value = ''; }
    });

    // Live Event Log & HA YAML Copy
    document.getElementById('btn-refresh-events')?.addEventListener('click', () => this._loadEventsLog());
    document.getElementById('btn-copy-ha-yaml')?.addEventListener('click', () => {
      const txt = document.getElementById('ha-yaml-preview')?.textContent || '';
      navigator.clipboard?.writeText(txt).catch(() => {});
      this.toast('📋 Automation YAML Home Assistant copiée !', 'ok');
    });

    // Kiosk / Child PIN Lock
    document.getElementById('btn-kiosk-toggle')?.addEventListener('click', () => this._toggleKioskLock());

    // Hands-Free Voice Assistant Commands (Topbar Mic)
    document.getElementById('btn-voice-cmd')?.addEventListener('click', () => {
      this._startDictation((txt) => this._runVoiceCommand(txt));
    });

    // Breathing Coherence, Sleep Timer & Board Game Night (Dice / Coin)
    document.getElementById('btn-start-breathing')?.addEventListener('click', async () => {
      this.stopStream();
      await fetch('api/breathing/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inhale: 5, exhale: 5, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
      this.toast('🧘 Cohérence Cardiaque lancée (5s inspirer / 5s expirer)', 'ok');
    });

    document.querySelectorAll('[data-sleep-min]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const minutes = Number(btn.dataset.sleepMin) || 0;
        await fetch('api/sleep-timer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ minutes }),
        });
        this.toast(minutes > 0 ? `😴 Sleep Timer activé (${minutes} min d'extinction douce)` : 'Sleep Timer annulé', 'ok');
      });
    });

    document.getElementById('btn-roll-dice')?.addEventListener('click', async () => {
      this.stopStream();
      if (this._boardgameTimer) { clearTimeout(this._boardgameTimer); this._boardgameTimer = null; }
      const t = encodeURIComponent(this.targetDevice || 'all');
      const el = document.getElementById('boardgame-result');
      if (el) el.textContent = '🎲 Le dé roule…';
      const resp = await fetch(`api/dice/roll?target=${t}`, { method: 'POST' });
      if (resp.ok) {
        const res = await resp.json();
        this.serverRunning = true;
        this._updateStreamButton();
        this._boardgameTimer = setTimeout(() => {
          this._boardgameTimer = null;
          if (el) el.textContent = `🎲 Résultat du dé : ${res.result} !`;
          this.toast(`🎲 Le dé tombe sur ${res.result} !`, 'ok');
        }, 2250);
      }
    });

    document.getElementById('btn-flip-coin')?.addEventListener('click', async () => {
      this.stopStream();
      if (this._boardgameTimer) { clearTimeout(this._boardgameTimer); this._boardgameTimer = null; }
      const t = encodeURIComponent(this.targetDevice || 'all');
      const el = document.getElementById('boardgame-result');
      if (el) el.textContent = '🪙 La pièce tourne…';
      const resp = await fetch(`api/coin/flip?target=${t}`, { method: 'POST' });
      if (resp.ok) {
        const res = await resp.json();
        this.serverRunning = true;
        this._updateStreamButton();
        this._boardgameTimer = setTimeout(() => {
          this._boardgameTimer = null;
          if (el) el.textContent = `🪙 Résultat : ${res.result} !`;
          this.toast(`🪙 C’est ${res.result} !`, 'ok');
        }, 1000);
      }
    });

    // Interactive Spatial Touch Ripple when clicking directly on #led-preview
    document.getElementById('led-preview')?.addEventListener('pointerdown', (e) => {
      if (this.streaming) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const palette = ['#22d3ee', '#ec4899', '#a855f7', '#22c55e', '#facc15', '#f97316'];
      const color = palette[Math.floor(Math.random() * palette.length)];
      fetch('api/spatial/ripple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nx, ny, color, target: this.targetDevice || 'all' }),
      });
      this.serverRunning = true;
      this._updateStreamButton();
    });

    // Category Sub-Tabs inside Server Mode (5 tabs) & Animation Studio (3 tabs)
    document.querySelectorAll('.subtabs-bar').forEach((bar) => {
      const group = bar.dataset.subtabs;
      const section = bar.closest('section');
      const buttons = bar.querySelectorAll('.subtab-btn');
      const activate = (targetId) => {
        buttons.forEach((b) => b.classList.toggle('active', b.dataset.subtab === targetId));
        section?.querySelectorAll(':scope > .subpanel').forEach((p) => {
          p.classList.toggle('active', p.dataset.subpanel === targetId);
        });
        localStorage.setItem(`wledStudio.subtab.${group}`, targetId);
      };
      buttons.forEach((btn) => btn.addEventListener('click', () => activate(btn.dataset.subtab)));
      const saved = localStorage.getItem(`wledStudio.subtab.${group}`);
      if (saved && Array.from(buttons).some((b) => b.dataset.subtab === saved)) {
        activate(saved);
      }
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
    const sub = document.getElementById('active-source-label') || document.getElementById('active-source-subtitle');
    if (sub) sub.textContent = label;

    // Reveal Image Tuning & Ambilight only when a device source (screen/media/camera) is active!
    const tuneCard = document.getElementById('device-tuning-card');
    if (tuneCard) {
      tuneCard.classList.toggle('hidden', !['screen', 'media', 'camera'].includes(type));
    }
    const runBadge = document.getElementById('active-run-badge');
    if (runBadge) {
      const isLocal = ['screen', 'media', 'camera', 'game', 'audio', 'text'].includes(type);
      runBadge.textContent = isLocal ? 'Cet appareil' : 'Serveur';
      runBadge.className = `mode-badge ${isLocal ? 'live' : 'server'}`;
    }
  }

  async blackout() {
    this.stopStream();
    const target = this.targetDevice || 'all';
    await fetch(`api/blackout?target=${encodeURIComponent(target)}`, { method: 'POST' });
    if (target === 'all') this.serverRunning = false;
    this._updateStreamButton();
    this.pipeline.renderBlack();
    this.toast('Blackout envoyé', 'ok');
  }

  startServerEffect(effect, silent = false) {
    return this._startServerEffect(effect, silent);
  }

  async _startServerEffect(effect, silent = false) {
    this.activeServerEffect = effect;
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
    this.serverRunning = true;
    this._updateStreamButton();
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
    if (document.hidden) return;
    try {
      const resp = await fetch('api/stats');
      if (!resp.ok) throw new Error('offline');
      const data = await resp.json();
      const connPill = document.getElementById('conn-status-pill');
      const connLbl = document.getElementById('conn-status-label');
      if (connPill && connLbl) {
        connPill.classList.remove('offline');
        connPill.classList.add('connected');
        connLbl.textContent = 'Connecté';
      }
      const s = data.stream;
      const srv = data.server;
      const as = data.audioSync;
      document.getElementById('stat-fps').textContent = s.active || this.streaming || srv.running ? Math.round(s.fps || 0) : '--';
      document.getElementById('stat-kbps').textContent = s.active || this.streaming || srv.running ? Math.round(s.kbps || 0) : '--';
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
        const sub = document.getElementById('active-source-subtitle');
        if (sub) sub.textContent = 'LEDs éteintes — choisissez un contenu pour le lancer';
        const mb = document.getElementById('source-mode-badge');
        if (mb) { mb.textContent = 'Éteint'; mb.className = 'mode-badge'; }
        this.pipeline.renderBlack();
      }
    } catch {
      const connPill = document.getElementById('conn-status-pill');
      const connLbl = document.getElementById('conn-status-label');
      if (connPill && connLbl) {
        connPill.classList.remove('connected');
        connPill.classList.add('offline');
        connLbl.textContent = 'Hors-ligne';
      }
    }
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
    sel.innerHTML = `<option value="all">${this.i18n.t('top.all_wall', '🧩 Tous les WLED')}</option>` +
      rooms.map((r) => `<option value="room:${r.id}">🏠 ${r.name} (${(r.deviceIds || []).length})</option>`).join('') +
      devs.map((d) => {
        const dt = this.devices ? this.devices.resolveDeviceType(d) : (d.height === 1 ? 'strip' : 'matrix');
        const ico = dt === 'strip' ? '➖' : (dt === 'string' ? '🎄' : '🟦');
        const sz = dt === 'strip' ? `${d.width * d.height} LEDs` : `${d.width}×${d.height}`;
        return `<option value="${d.id}">${ico} ${d.name} (${sz})</option>`;
      }).join('');
    const valid = devs.some((d) => d.id === saved) || rooms.some((r) => `room:${r.id}` === saved);
    sel.value = valid ? saved : 'all';
    this.targetDevice = sel.value;

    // Apply restored target matrix dimensions, DeviceType & Real-Shape CustomMap preview immediately
    const activeDev = devs.find((d) => d.id === this.targetDevice) || (devs.length === 1 ? devs[0] : null);
    if (activeDev && this.targetDevice === activeDev.id) {
      this.pipeline.setSize(activeDev.width, activeDev.height);
      this.animator.setMatrixSize(activeDev.width, activeDev.height);
      this.arcade.setMatrixSize(activeDev.width, activeDev.height);
    }
    this._applyDeviceTypeUI(activeDev);
  }

  _applyDeviceTypeUI(activeDev) {
    const dtype = this.devices ? this.devices.resolveDeviceType(activeDev) : 'matrix';
    this.pipeline.deviceType = dtype;
    this.pipeline.customMap = (activeDev && Array.isArray(activeDev.customMap) && activeDev.customMap.length >= 4)
      ? activeDev.customMap
      : null;

    const html = document.documentElement;
    html.dataset.deviceType = dtype;
    html.dataset.showAll2d = 'false';
    const showAllBtn = document.getElementById('btn-dtype-show-all');
    if (showAllBtn) showAllBtn.textContent = 'Afficher outils 2D';

    const banner = document.getElementById('device-type-banner');
    const bText = document.getElementById('device-type-banner-text');
    const calBtn = document.getElementById('btn-dtype-calibrate');
    const crBanner = document.getElementById('create-type-banner');
    const crText = document.getElementById('create-type-banner-text');

    if (dtype === 'strip') {
      banner?.classList.remove('hidden');
      calBtn?.classList.add('hidden');
      if (bText) bText.textContent = `➖ Ruban LED 1D (${activeDev.name}) — aperçu barre lumineuse actif, outils 2D masqués.`;
      crBanner?.classList.remove('hidden');
      if (crText) crText.textContent = `➖ Mode Ruban LED 1D : dessinez des segments/couleurs sur la ligne ou passez en mode Panneau 2D.`;
    } else if (dtype === 'string') {
      banner?.classList.remove('hidden');
      calBtn?.classList.remove('hidden');
      const mapped = this.pipeline.customMap ? 'forme réelle mappée' : 'aperçu guirlande (mappez votre sapin/façade dans Calibrer)';
      if (bText) bText.textContent = `🎄 Guirlande / Forme libre (${activeDev.name}) — ${mapped}.`;
      crBanner?.classList.remove('hidden');
      if (crText) crText.textContent = `🎄 Mode Guirlande : peignez vos couleurs librement, ou configurez cette guirlande en panneau 2D virtuel.`;
    } else {
      banner?.classList.add('hidden');
      crBanner?.classList.add('hidden');
    }

    // If user was on a now-hidden 2D-only subtab, switch cleanly to the first tab
    if (dtype !== 'matrix') {
      const hiddenActive = document.querySelector('.subtab-btn.active[data-matrix-only="true"]');
      if (hiddenActive) {
        const bar = hiddenActive.closest('.subtabs-bar');
        bar?.querySelector('.subtab-btn:not([data-matrix-only="true"])')?.click();
      }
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
      const ok = await confirmDialog({
        title: 'Supprimer ce groupe / pièce ?',
        message: 'Les panneaux ne seront pas supprimés, uniquement le groupe.',
        confirmText: 'Supprimer',
        danger: true,
      });
      if (!ok) return;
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
        const ok = await confirmDialog({
          title: 'Supprimer cette sonde Uptime ?',
          message: 'Ce service ne sera plus surveillé.',
          confirmText: 'Supprimer',
          danger: true,
        });
        if (!ok) return;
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
      const ok = await confirmDialog({
        title: 'Supprimer cette scène ?',
        message: 'Cette scène multi-panneaux sera supprimée.',
        confirmText: 'Supprimer',
        danger: true,
      });
      if (!ok) return;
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

  async _loadEventsLog() {
    const el = document.getElementById('events-log-list');
    if (!el) return;
    try {
      const resp = await fetch('api/events');
      if (!resp.ok) return;
      const list = await resp.json();
      if (!Array.isArray(list) || list.length === 0) {
        el.innerHTML = `<div class="muted-sm">Aucun événement enregistré pour l’instant.</div>`;
        return;
      }
      el.innerHTML = list.slice(0, 25).map((ev) => `
        <div class="pl-row" style="padding:5px 8px;">
          <div><span class="mono-sm muted">${ev.time}</span> <span class="badge">${ev.kind}</span> <span>${ev.message}</span></div>
        </div>
      `).join('');
    } catch {}
  }

  _refreshHAYaml() {
    const el = document.getElementById('ha-yaml-preview');
    if (!el) return;
    el.textContent = `alias: "WLED Studio — Alerte Sonnette"
trigger:
  - platform: state
    entity_id: binary_sensor.sonnette
    to: "on"
action:
  - service: wled_studio.notify
    data:
      text: "SONNETTE !"
      color: "#facc15"
      duration: 10`;
  }

  _extractPaletteFromPhoto(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 32; c.height = 32;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 32, 32);
      const data = ctx.getImageData(0, 0, 32, 32).data;
      URL.revokeObjectURL(url);

      // Quantize pixels into 32-step buckets and pick 5 most frequent distinct vibrant colors
      const buckets = new Map();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r + g + b < 45) continue; // skip near-black
        const qr = (r >> 5) << 5, qg = (g >> 5) << 5, qb = (b >> 5) << 5;
        const key = `${qr},${qg},${qb}`;
        const cur = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
        cur.r += r; cur.g += g; cur.b += b; cur.n++;
        buckets.set(key, cur);
      }
      const sorted = Array.from(buckets.values()).sort((a, b) => b.n - a.n);
      const picked = [];
      for (const b of sorted) {
        const cr = Math.round(b.r / b.n), cg = Math.round(b.g / b.n), cb = Math.round(b.b / b.n);
        const tooClose = picked.some((p) => Math.hypot(p[0] - cr, p[1] - cg, p[2] - cb) < 55);
        if (!tooClose) picked.push([cr, cg, cb]);
        if (picked.length >= 5) break;
      }
      if (picked.length === 0) return this.toast('Impossible d’extraire une palette', 'err');
      const hexes = picked.map(([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''));
      const c1 = document.getElementById('fx-color1');
      const c2 = document.getElementById('fx-color2');
      if (c1 && hexes[0]) c1.value = hexes[0];
      if (c2 && hexes[1]) c2.value = hexes[1];
      const sw = document.getElementById('extracted-swatches');
      if (sw) {
        sw.innerHTML = hexes.map((h) => `<button type="button" class="swatch" style="background:${h};width:20px;height:20px;" title="${h}"></button>`).join('');
      }
      this.toast(`🎨 Palette extraite (${hexes.length} couleurs) et appliquée aux effets !`, 'ok');
    };
    img.src = url;
  }

  _toggleKioskLock() {
    const inp = document.getElementById('kiosk-pin-input');
    const pin = (inp?.value || '').trim();
    const saved = localStorage.getItem('wledStudio.kioskPin') || '';
    if (!saved) {
      if (!/^\d{4}$/.test(pin)) return this.toast('Entrez un code PIN de 4 chiffres', 'err');
      localStorage.setItem('wledStudio.kioskPin', pin);
      if (inp) inp.value = '';
      this._applyKioskState();
      this.toast('🔒 Mode Kiosque activé (onglet Panneaux & Backup verrouillés)', 'ok');
    } else {
      if (pin !== saved) return this.toast('Code PIN incorrect', 'err');
      localStorage.removeItem('wledStudio.kioskPin');
      if (inp) inp.value = '';
      this._applyKioskState();
      this.toast('🔓 Mode Kiosque déverrouillé !', 'ok');
    }
  }

  _applyKioskState() {
    const locked = Boolean(localStorage.getItem('wledStudio.kioskPin'));
    const btn = document.getElementById('btn-kiosk-toggle');
    const lbl = document.getElementById('kiosk-status-lbl');
    if (btn) btn.textContent = locked ? '🔓 Déverrouiller' : '🔒 Verrouiller';
    if (lbl) lbl.textContent = locked
      ? '🔒 Verrouillé : entrez le PIN pour réactiver Panneaux & Backup.'
      : 'Verrouille les réglages Panneaux & Backup (tablette murale).';
    document.querySelectorAll('[data-view="devices"]').forEach((el) => el.classList.toggle('hidden', locked));
    const expBtn = document.getElementById('btn-export-config');
    if (expBtn) expBtn.disabled = locked;
  }

  _updatePetStatus(st) {
    const el = document.getElementById('pet-status-line');
    if (el && st) {
      const hasPet = Boolean(st.species);
      const isAlive = hasPet && st.alive !== false;
      const startBtn = document.getElementById('btn-pet-start');
      if (startBtn) startBtn.disabled = !hasPet;

      // Classic Gen-1 rule: care actions only when alive; "Faire éclore / Nouvel œuf" ONLY when no pet or dead!
      document.querySelectorAll('[data-pet-act]').forEach((btn) => {
        if (btn.dataset.petAct === 'revive') {
          btn.disabled = isAlive;
          btn.textContent = hasPet ? '🥚 Nouvel Œuf' : '🥚 Faire éclore un œuf';
          btn.title = isAlive
            ? 'Impossible tant que votre Tamagotchi est encore vivant'
            : (hasPet ? 'Faire éclore un nouvel œuf aléatoire' : 'Adopter votre premier compagnon aléatoire');
          btn.classList.toggle('btn-primary', !isAlive);
          btn.classList.toggle('btn-soft', isAlive);
        } else {
          btn.disabled = !isAlive;
        }
      });

      if (!hasPet) {
        el.innerHTML = `🥚 <strong>Aucun compagnon actif</strong> — Cliquez sur <strong>🥚 Faire éclore un œuf</strong> pour adopter votre premier Tamagotchi !`;
        return;
      }

      const rarStyles = {
        common:    { lbl: '⚪ Commun', bg: 'rgba(148,163,184,0.2)', col: '#94a3b8' },
        rare:      { lbl: '🔵 Rare', bg: 'rgba(59,130,246,0.22)', col: '#3b82f6' },
        epic:      { lbl: '🟣 Épique', bg: 'rgba(168,85,247,0.25)', col: '#c084fc' },
        legendary: { lbl: '🟡 Légendaire 👑', bg: 'rgba(250,204,21,0.25)', col: '#eab308' },
        shiny:     { lbl: '✨ SHINY (1%)', bg: 'linear-gradient(90deg,#ec4899,#eab308,#22d3ee)', col: '#ffffff' },
      };
      const rs = rarStyles[st.rarity] || rarStyles.common;
      const badge = `<span class="badge" style="background:${rs.bg};color:${rs.col};font-weight:700;">${rs.lbl}</span>`;
      const hearts = (v) => {
        const n = Math.max(0, Math.min(4, Math.ceil((v || 0) / 25)));
        return '❤️'.repeat(n) + '🤍'.repeat(4 - n);
      };
      if (!isAlive) {
        el.innerHTML = `${badge} <strong>👼 ${st.variant || st.species}</strong> (Gen ${st.generation || 1} • Âge ${st.age || 0}) — <strong style="color:#ef4444;">Décédé (${st.deathCause || 'Négligence'})</strong> • Cliquez sur <strong>🥚 Nouvel œuf</strong> pour recommencer.`;
        return;
      }
      const flags = [];
      if (st.needsAttention) flags.push('🔔 BIP !');
      if (st.lightsOff) flags.push('🌙 Lumière éteinte');
      if (st.poopCount > 0 || st.poop) flags.push(`💩×${st.poopCount || 1}`);
      if (st.sick) flags.push('🤒 Malade (médicament requis !)');
      el.innerHTML = `${badge} <strong>${st.variant || st.species}</strong> (Gen ${st.generation || 1} • ${st.stage || 'Bébé'} • Âge ${st.age || 0}) • 🍖 ${hearts(st.hunger)} • 😊 ${hearts(st.happiness)}${flags.length ? ' • <strong style="color:#f59e0b;">' + flags.join(' ') + '</strong>' : ''}`;
      const lBtn = document.getElementById('btn-pet-light');
      if (lBtn) lBtn.textContent = st.lightsOff ? '☀️ Allumer' : '💡 Lumière';
      if (st.needsAttention && !this._lastPetAlert && this._webNotifEnabled) {
        this._sendWebNotif('🔔 Tamagotchi LED', `${st.variant || st.species} a besoin de toi !`);
      }
      this._lastPetAlert = Boolean(st.needsAttention);
    }
  }

  _initNewFeatures() {
    // 1. Handover to Native WLED
    document.getElementById('btn-wled-handover')?.addEventListener('click', async () => {
      this.stopStream();
      const resp = await fetch(`api/wled/handover?target=${encodeURIComponent(this.targetDevice || 'all')}`, { method: 'POST' });
      if (resp.ok) {
        this.serverRunning = false;
        this._updateStreamButton();
        this.toast('⚡ Main rendue aux effets natifs WLED !', 'ok');
      }
    });

    // 2. Web Push / Browser Notifications (opt-in on explicit click)
    this._webNotifEnabled = localStorage.getItem('wledStudio.webNotif') === 'true' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
    const updateNotifUI = () => {
      const st = document.getElementById('web-notif-status');
      const btn = document.getElementById('btn-enable-web-notif');
      if (st) st.textContent = this._webNotifEnabled ? 'Actives (Tamagotchi & Uptime)' : 'Désactivées';
      if (btn) btn.textContent = this._webNotifEnabled ? '🔕 Désactiver' : '🔔 Activer les notifications';
    };
    updateNotifUI();
    document.getElementById('btn-enable-web-notif')?.addEventListener('click', async () => {
      if (typeof Notification === 'undefined') return this.toast('Notifications non supportées par ce navigateur', 'err');
      if (this._webNotifEnabled) {
        this._webNotifEnabled = false;
        localStorage.setItem('wledStudio.webNotif', 'false');
        updateNotifUI();
        return;
      }
      const perm = await Notification.requestPermission();
      this._webNotifEnabled = perm === 'granted';
      localStorage.setItem('wledStudio.webNotif', String(this._webNotifEnabled));
      updateNotifUI();
      if (this._webNotifEnabled) this._sendWebNotif('WLED Studio', 'Notifications activées pour Tamagotchi & Uptime !');
      else this.toast('Permission de notification refusée', 'err');
    });

    // 3. 1D Gradient & Garland Twinkle Creator
    const updateGradPreview = () => {
      const cols = Array.from(document.querySelectorAll('.grad1d-col')).map((el) => el.value);
      const bar = document.getElementById('grad1d-preview');
      if (bar && cols.length >= 2) bar.style.background = `linear-gradient(90deg, ${cols.join(', ')})`;
    };
    document.querySelectorAll('.grad1d-col').forEach((el) => el.addEventListener('input', updateGradPreview));
    updateGradPreview();
    document.getElementById('btn-grad1d-start')?.addEventListener('click', async () => {
      this.stopStream();
      const colors = Array.from(document.querySelectorAll('.grad1d-col')).map((el) => el.value);
      const motion = document.getElementById('grad1d-motion')?.value || 'flow';
      const speed = (Number(document.getElementById('grad1d-speed')?.value) || 100) / 100;
      const resp = await fetch('api/gradient1d/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ colors, motion, speed, target: this.targetDevice || 'all' }),
      });
      if (resp.ok) {
        this.serverRunning = true;
        this._updateStreamButton();
        this.toast(`🌈 Dégradé 1D (${motion}) lancé 24/7 !`, 'ok');
      }
    });

    // 4. Party Quiz Buzzer (/buzzer QR + live host board)
    const initBuzzerQR = async () => {
      const qrEl = document.getElementById('buzzer-qr');
      if (!qrEl) return;
      let baseUrl = `${location.origin}${location.pathname.endsWith('/') ? location.pathname : location.pathname.replace(/[^/]*$/, '')}`;
      try {
        const info = await (await fetch('api/network')).json();
        const ips = info.ips || [];
        if (ips.length && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
          baseUrl = `${location.protocol}//${ips[0]}:${info.httpPort || location.port || 8090}/`;
        }
      } catch {}
      qrEl.innerHTML = renderQRCodeSVG(`${baseUrl}buzzer`);
    };
    initBuzzerQR();

    const pollBuzzer = async (force = false) => {
      const wEl = document.getElementById('buzzer-winner');
      const sEl = document.getElementById('buzzer-scores');
      if (!wEl) return;
      const toolsView = document.getElementById('view-tools');
      if (!force && (document.hidden || !toolsView || !toolsView.classList.contains('active'))) return;
      try {
        const st = await (await fetch('api/buzzer/state')).json();
        if (st.locked) {
          wEl.textContent = `🏆 ${st.winnerName} a buzzé en premier ! (${st.buzzedAt || ''})`;
          wEl.style.borderColor = st.winnerColor || 'var(--accent)';
        } else {
          wEl.textContent = '🟢 En attente d’un buzz…';
          wEl.style.borderColor = 'var(--border)';
        }
        if (sEl) {
          const entries = Object.entries(st.scores || {}).sort((a, b) => b[1] - a[1]);
          sEl.textContent = '';
          if (entries.length) {
            for (const [n, sc] of entries) {
              const span = document.createElement('span');
              span.className = 'badge';
              span.append(document.createTextNode(`${n} : `));
              const strong = document.createElement('strong');
              strong.textContent = String(sc);
              span.append(strong);
              sEl.append(span);
            }
          } else {
            const empty = document.createElement('span');
            empty.className = 'muted-sm';
            empty.textContent = 'Aucun point attribué';
            sEl.append(empty);
          }
        }
      } catch {}
    };
    setInterval(() => pollBuzzer(false), 1200);
    document.getElementById('btn-buzzer-reset')?.addEventListener('click', async () => {
      await fetch('api/buzzer/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      pollBuzzer(true);
      this.toast('Buzzer déverrouillé — prêt pour la manche suivante !', 'ok');
    });
    document.getElementById('btn-buzzer-zero-scores')?.addEventListener('click', async () => {
      await fetch('api/buzzer/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zeroScores: true }) });
      pollBuzzer(true);
      this.toast('Compteurs remis à 0 (participants conservés)', 'ok');
    });
    document.getElementById('btn-buzzer-clear-players')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Réinitialiser tous les participants ?',
        message: 'Tous les joueurs et leurs scores seront supprimés de la partie en cours.',
        confirmText: 'Vider les participants',
        danger: true,
      });
      if (!ok) return;
      await fetch('api/buzzer/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clearPlayers: true }) });
      pollBuzzer(true);
      this.toast('Liste des participants réinitialisée', 'ok');
    });
    document.getElementById('btn-buzzer-point')?.addEventListener('click', async () => {
      await fetch('api/buzzer/score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delta: 1 }) });
      pollBuzzer(true);
    });

    // 5. Quick Door / Desk Status Signs (On Air, En Réunion, En Game, Pause, Dispo)
    document.querySelectorAll('[data-status-sign]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.stopStream();
        const status = btn.dataset.statusSign;
        const resp = await fetch('api/status-sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status, target: this.targetDevice || 'all' }),
        });
        if (resp.ok) {
          this.serverRunning = true;
          this._updateStreamButton();
          this.toast(`Statut "${btn.textContent.trim()}" affiché !`, 'ok');
        }
      });
    });

    // 5B. Singing Faces (Talking Tree, Singing Bulb, Snowman, Pumpkin)
    document.getElementById('btn-sing-start')?.addEventListener('click', async () => {
      this.stopStream();
      const character = document.getElementById('sing-char')?.value || 'tree';
      const reactive = (document.getElementById('sing-mode')?.value || 'text') === 'audio';
      const color = document.getElementById('sing-color')?.value || '#22c55e';
      const text = document.getElementById('sing-text')?.value.trim() || 'LA LA LA !';
      const resp = await fetch('api/singing/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ character, text, color, reactive, speed: 1.0, target: this.targetDevice || 'all' }),
      });
      if (resp.ok) {
        this.serverRunning = true;
        this._updateStreamButton();
        this.toast(`🎤 Forme chantante (${character}) lancée sur le serveur !`, 'ok');
      }
    });
    document.getElementById('sing-char')?.addEventListener('change', (e) => {
      const defaults = { tree: '#22c55e', bulb: '#facc15', snowman: '#e2e8f0', pumpkin: '#f97316' };
      const colEl = document.getElementById('sing-color');
      if (colEl && defaults[e.target.value]) colEl.value = defaults[e.target.value];
    });
    document.getElementById('btn-sing-speak')?.addEventListener('click', () => {
      document.getElementById('btn-sing-start')?.click();
      const text = document.getElementById('sing-text')?.value.trim();
      if (text && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = 'fr-FR';
          window.speechSynthesis.speak(u);
        } catch {}
      }
    });

    // Coro Singing Prop LED-zone finder & runner
    const readPropForm = () => ({
      outline: document.getElementById('prop-outline')?.value.trim() || '',
      eyesOpen: document.getElementById('prop-eyes-open')?.value.trim() || '',
      eyesClosed: document.getElementById('prop-eyes-closed')?.value.trim() || '',
      mouthRest: document.getElementById('prop-mouth-rest')?.value.trim() || '',
      mouthO: document.getElementById('prop-mouth-o')?.value.trim() || '',
      mouthOpen: document.getElementById('prop-mouth-open')?.value.trim() || '',
      outlineColor: document.getElementById('prop-col-outline')?.value || '#22c55e',
      eyesColor: document.getElementById('prop-col-eyes')?.value || '#ffffff',
      mouthColor: document.getElementById('prop-col-mouth')?.value || '#ff2e63',
    });
    const probePropLED = async (ledNum) => {
      const idx = Math.max(1, Number(ledNum) || 1);
      const sl = document.getElementById('prop-led-finder');
      const lbl = document.getElementById('val-prop-led-idx');
      if (sl) sl.value = String(idx);
      if (lbl) lbl.textContent = `LED #${idx}`;
      const devs = this.config?.devices || [];
      const dev = devs.find((d) => d.id === this.targetDevice) || devs[0];
      if (!dev) return this.toast('Ajoutez d’abord un contrôleur WLED / Twinkly', 'err');
      await fetch('api/calibrate/raw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: dev.id, mode: 'led', index: idx - 1, level: 220 }),
      });
    };
    document.getElementById('prop-led-finder')?.addEventListener('input', (e) => probePropLED(e.target.value));
    document.getElementById('btn-prop-led-prev')?.addEventListener('click', () => {
      const cur = Number(document.getElementById('prop-led-finder')?.value || 1);
      probePropLED(Math.max(1, cur - 1));
    });
    document.getElementById('btn-prop-led-next')?.addEventListener('click', () => {
      const cur = Number(document.getElementById('prop-led-finder')?.value || 1);
      probePropLED(cur + 1);
    });
    document.getElementById('btn-prop-save')?.addEventListener('click', async () => {
      const prop = readPropForm();
      const resp = await fetch('api/singing/prop', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prop),
      });
      if (resp.ok) this.toast('💾 Zones LED du Prop Coro enregistrées !', 'ok');
    });
    document.getElementById('btn-prop-start')?.addEventListener('click', async () => {
      this.stopStream();
      const prop = readPropForm();
      const reactive = (document.getElementById('sing-mode')?.value || 'text') === 'audio';
      const text = document.getElementById('sing-text')?.value.trim() || 'JOYEUX NOEL A TOUS !';
      await fetch('api/singing/prop', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(prop) });
      const resp = await fetch('api/singing/prop/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prop, text, reactive, speed: 1.0, target: this.targetDevice || 'all' }),
      });
      if (resp.ok) {
        this.serverRunning = true;
        this._updateStreamButton();
        this.toast('🎄 Prop Coro chantant lancé sur le serveur 24/7 !', 'ok');
      }
    });

    // 6. Decision Wheel / Random Picker
    document.getElementById('btn-wheel-spin')?.addEventListener('click', async () => {
      this.stopStream();
      if (this._wheelTimer) { clearTimeout(this._wheelTimer); this._wheelTimer = null; }
      const raw = document.getElementById('wheel-choices')?.value || '';
      const choices = raw.split(',').map((s) => s.trim()).filter(Boolean);
      const resEl = document.getElementById('wheel-result');
      if (resEl) resEl.textContent = '🎡 La roue tourne…';
      const resp = await fetch('api/wheel/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choices, target: this.targetDevice || 'all' }),
      });
      if (resp.ok) {
        const j = await resp.json();
        const delayMs = Number(j.spinDurationMs) || 4950;
        this.serverRunning = true;
        this._updateStreamButton();
        this.toast('🎡 La roulette tourne sur le panneau…', 'ok');
        this._wheelTimer = setTimeout(() => {
          this._wheelTimer = null;
          if (resEl) resEl.textContent = `🏆 ${j.winner}`;
          this.toast(`🎉 Résultat de la roulette : ${j.winner} !`, 'ok');
        }, delayMs);
      }
    });

    // 7. 1-Click Eco Mode (-40% global brightness, reversible!)
    this._ecoActive = false;
    this._preEcoBri = 100;
    document.getElementById('btn-eco-mode')?.addEventListener('click', (e) => {
      const slider = document.getElementById('master-brightness');
      if (!slider) return;
      if (!this._ecoActive) {
        this._preEcoBri = Number(slider.value) || 100;
        const ecoVal = Math.max(15, Math.round(this._preEcoBri * 0.6));
        slider.value = String(ecoVal);
        this._ecoActive = true;
        e.currentTarget.classList.add('btn-primary');
        e.currentTarget.classList.remove('btn-soft');
        e.currentTarget.textContent = `🌿 Mode Éco actif (${ecoVal}%)`;
      } else {
        slider.value = String(this._preEcoBri);
        this._ecoActive = false;
        e.currentTarget.classList.remove('btn-primary');
        e.currentTarget.classList.add('btn-soft');
        e.currentTarget.textContent = '🌿 Mode Éco';
      }
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  _sendWebNotif(title, body) {
    if (!this._webNotifEnabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try { new Notification(title, { body, icon: 'icons/icon-192.png' }); } catch {}
  }

  _renderTamadexUI() {
    const ap = this._activePet || this.config?.activePet || null;
    this._updatePetStatus(ap || {});
    const dex = this.config?.tamadex || [];
    const cnt = document.getElementById('tamadex-count');
    if (cnt) cnt.textContent = String(dex.length);
    const list = document.getElementById('tamadex-list');
    if (!list) return;
    if (dex.length === 0) {
      list.innerHTML = `<span class="muted-sm">Faites éclore votre premier œuf pour démarrer votre Tamadex !</span>`;
      return;
    }
    const icons = { cat: '🐱', robot: '🤖', alien: '👽', dragon: '🐉', dino: '🦖', ghost: '👻' };
    list.innerHTML = dex.map((e) => {
      const isActive = ap && ap.species === e.species && ap.rarity === e.rarity;
      return `
        <span class="badge" style="padding:6px 10px;${isActive ? 'background:rgba(124,108,255,0.22);border:1px solid var(--accent);font-weight:700;' : ''}" title="Découvert le ${e.foundAt || ''}">
          ${icons[e.species] || '🐾'} ${e.variant}${isActive ? (ap.alive ? ' • ● En vie' : ' • 👼 Ange') : ''}
        </span>
      `;
    }).join('');

    // Render Generation Memorial
    const mem = this.config?.petMemorial || [];
    const mCnt = document.getElementById('pet-memorial-count');
    if (mCnt) mCnt.textContent = String(mem.length);
    const mList = document.getElementById('pet-memorial-list');
    if (mList) {
      mList.innerHTML = mem.length
        ? mem.map((m) => `<div class="pl-row"><span><strong>Gen ${m.generation}</strong> — ${icons[m.species] || '🐾'} ${m.variant} (Âge ${m.age})</span><span class="muted-sm">${m.deathCause} • ${m.diedAt}</span></div>`).join('')
        : '<div class="muted-sm">Aucune génération passée pour le moment.</div>';
    }
  }

  async _runVoiceCommand(raw) {
    const q = raw.toLowerCase();
    const t = this.targetDevice || 'all';
    if (/(étein|etein|blackout|off|stop|arrêt|arret)/.test(q)) {
      this.blackout();
      return this.toast(`🗣️ "${raw}" → Extinction`, 'ok');
    }
    const briMatch = q.match(/(?:luminosit|bright|lumière|lumiere)[^0-9]*(\d{1,3})/);
    if (briMatch) {
      const pct = Math.max(5, Math.min(100, Number(briMatch[1])));
      const sl = document.getElementById('master-brightness');
      if (sl) { sl.value = pct; sl.dispatchEvent(new Event('input')); sl.dispatchEvent(new Event('change')); }
      return this.toast(`🗣️ Luminosité réglée à ${pct}%`, 'ok');
    }
    if (/(artifice|firework)/.test(q)) {
      await fetch('api/zen/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'fireworks', target: t }) });
    } else if (/(aquarium|poisson|fish)/.test(q)) {
      await fetch('api/zen/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'aquarium', target: t }) });
    } else if (/(aurore|aurora)/.test(q)) {
      await fetch('api/zen/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'aurora', target: t }) });
    } else if (/(horloge|heure|clock|time)/.test(q)) {
      await fetch('api/clock/style', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ style: 'digital', color: '#22d3ee', target: t }) });
    } else if (/(météo|meteo|weather)/.test(q)) {
      await fetch(`api/weather-window/start?target=${encodeURIComponent(t)}`, { method: 'POST' });
    } else if (/(tamagotchi|compagnon|chat|dragon|pet)/.test(q)) {
      const resp = await fetch('api/pet/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: t }) });
      if (!resp.ok) {
        return this.toast('🥚 Aucun compagnon actif : faites d’abord éclore un œuf dans Outils !', 'err');
      }
    } else if (/(respir|cohérence|coherence|breath)/.test(q)) {
      await fetch('api/breathing/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inhale: 5, exhale: 5, target: t }) });
    } else if (/(dé|dice)/.test(q)) {
      document.getElementById('btn-roll-dice')?.click();
      return;
    } else if (/(feu|fire)/.test(q)) {
      this.startServerEffect('fire');
      return;
    } else if (/(plasma|matrix|océan|ocean|arc|rainbow)/.test(q)) {
      const fx = q.includes('matrix') ? 'matrix' : q.includes('oc') ? 'ocean' : q.includes('arc') || q.includes('rain') ? 'rainbow' : 'plasma';
      this.startServerEffect(fx);
      return;
    } else {
      // Fallback: flash the spoken phrase on the LED matrix!
      await fetch('api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: raw.toUpperCase(), color: '#22d3ee', duration: 8, target: t }) });
      return this.toast(`🗣️ Affiché en flash : "${raw}"`, 'ok');
    }
    this.stopStream();
    this.serverRunning = true;
    this._updateStreamButton();
    this.toast(`🗣️ Commande exécutée : "${raw}"`, 'ok');
  }

  _startDictation(onResult) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return this.toast('Dictée vocale non supportée sur ce navigateur (utilisez Chrome / Safari HTTPS)', 'err');
    const rec = new SR();
    const langMap = { fr: 'fr-FR', en: 'en-US', de: 'de-DE', es: 'es-ES' };
    rec.lang = langMap[this.i18n.lang] || 'fr-FR';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    this.toast('🎙️ Parlez maintenant...', 'ok');
    rec.onresult = (e) => {
      const txt = e.results?.[0]?.[0]?.transcript || '';
      if (txt) onResult(txt);
    };
    rec.onerror = () => this.toast('Micro vocal interrompu ou refusé', 'err');
    rec.start();
  }

  _renderMacrosUI() {
    const grid = document.getElementById('macros-grid');
    if (!grid) return;
    const saved = this.config?.macros || [];
    const list = saved.length > 0 ? saved : [
      { id: 'def-1', label: '🔴 EN RÉUNION', color: '#ef4444', action: 'notify', value: 'EN REUNION !', builtin: true },
      { id: 'def-2', label: '🍕 À TABLE !', color: '#f97316', action: 'notify', value: 'A TABLE !', builtin: true },
      { id: 'def-3', label: '🪟 MÉTÉO LIVE', color: '#0ea5e9', action: 'weather-window', value: '', builtin: true },
      { id: 'def-4', label: '🐾 COMPAGNON', color: '#22c55e', action: 'pet', value: '', builtin: true },
    ];
    grid.innerHTML = list.map((m) => `
      <div class="row-gap" style="gap:3px;">
        <button class="btn btn-sm" data-macro-run="${m.id}" style="background:${m.color};color:#fff;border:none;">${m.label}</button>
        ${m.builtin ? '' : `<button class="btn btn-ghost btn-sm" data-macro-del="${m.id}" style="padding:4px 6px;">✕</button>`}
      </div>
    `).join('');

    grid.querySelectorAll('[data-macro-run]').forEach((b) => b.addEventListener('click', async () => {
      const m = list.find((x) => x.id === b.dataset.macroRun);
      if (!m) return;
      const t = this.targetDevice || 'all';
      if (m.action === 'notify') {
        await fetch('api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: m.value || m.label, color: m.color, duration: 10, target: t }) });
        this.toast(`⚡ Flash "${m.value || m.label}" envoyé !`, 'ok');
      } else if (m.action === 'weather-window') {
        this.stopStream();
        await fetch(`api/weather-window/start?target=${encodeURIComponent(t)}`, { method: 'POST' });
        this.serverRunning = true; this._updateStreamButton();
      } else if (m.action === 'pet') {
        const resp = await fetch('api/pet/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: t }) });
        if (!resp.ok) {
          this.toast('🥚 Aucun compagnon actif : faites d’abord éclore un œuf dans Outils !', 'err');
          return;
        }
        this.stopStream();
        this.serverRunning = true; this._updateStreamButton();
        this.toast('🐾 Compagnon affiché sur le panneau !', 'ok');
      } else if (m.action === 'blackout') {
        this.blackout();
      } else {
        this.startServerEffect(m.value || 'plasma');
      }
    }));

    grid.querySelectorAll('[data-macro-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Supprimer ce favori ?',
        message: 'Ce raccourci rapide sera retiré de la Vue d’ensemble.',
        confirmText: 'Supprimer',
        danger: true,
      });
      if (!ok) return;
      await fetch(`api/macros/${encodeURIComponent(b.dataset.macroDel)}`, { method: 'DELETE' });
      await this.loadConfig();
    }));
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
