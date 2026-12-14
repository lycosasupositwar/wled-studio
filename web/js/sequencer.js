// Sequencer Pro (Advanced xLights-like Multi-Track Timeline, Audio Waveform, Stage Preview & HA/DLNA Speaker Sync)

const FX_LABELS = {
  bars: '📊 Bars',
  pinwheel: '🌀 Pinwheel',
  spiral: '🍥 Spirale',
  butterfly: '🦋 Butterfly',
  meteors: '☄️ Météores',
  fire: '🔥 Feu',
  waves: '🌊 Vagues',
  rainbow: '🌈 Arc-en-ciel',
  strobe: '⚡ Strobe',
  gradient: '🎨 Dégradé',
  solid: '🟦 Uni',
  text: '💬 Texte',
  singing: '🎤 Chantant',
  'singing-prop': '🎄 Prop Coro',
  animation: '🎨 Animation',
  blackout: '⬛ Blackout',
};

const PX_PER_SEC = 30;

export class SequencerPro {
  constructor(app) {
    this.app = app;
    this.stageCanvas = document.getElementById('seq-stage-canvas');
    this.stageCtx = this.stageCanvas?.getContext('2d');
    this.audioLaneEl = document.getElementById('seq-audio-lane');
    this.rulerEl = document.getElementById('seq-ruler');
    this.tracksEl = document.getElementById('seq-tracks');

    this.pxPerSec = 24;
    this.snapEnabled = true;
    this.selectedAudioIdx = -1;

    this.seq = {
      id: '',
      name: 'Mon Show LED',
      durationSec: 30,
      bpm: 120,
      loop: true,
      audioFile: '',
      audioName: '',
      audioClips: [],
      audioOffsetMs: 0,
      tracks: [],
    };
    this.selected = null; // { trackIdx, clipIdx }
    this.playing = false;
    this.playTime = 0;
    this._lastRaf = 0;
    this._audioEl = new Audio();
    this._audioEl.crossOrigin = 'anonymous';
    this._activeAudioFile = '';
    this._wavePeaksMap = new Map(); // file -> Float32Array (visual waveform)
    this._vocalEnvMap = new Map();  // file -> { fps: 16, env: Float32Array } (300-3000 Hz vocal-band envelope!)
    this._stageBgImg = null;
    this._savedList = [];

    this._initAdvancedToggle();
    this._bindEvents();
    this._loadHAConfig();
  }

  _initAdvancedToggle() {
    const key = 'wledStudio.advancedStudio';
    const enabled = localStorage.getItem(key) === 'true';
    const chk = document.getElementById('toggle-advanced-studio');
    if (chk) chk.checked = enabled;
    this._applyAdvancedVisibility(enabled);

    chk?.addEventListener('change', (e) => {
      const on = Boolean(e.target.checked);
      localStorage.setItem(key, on ? 'true' : 'false');
      this._applyAdvancedVisibility(on);
      if (on) {
        this.syncTracksFromDevices();
        this.refreshSpeakers();
        this.app.toast('🎛️ Mode Studio Avancé (Séquenceur Pro) activé !', 'ok');
      } else {
        this.stopPreview();
        this.app.toast('Mode Studio Avancé masqué', 'ok');
      }
    });
  }

  _applyAdvancedVisibility(enabled) {
    document.querySelectorAll('.adv-studio-only').forEach((el) => el.classList.toggle('hidden', !enabled));
    if (!enabled && document.getElementById('view-sequencer')?.classList.contains('active')) {
      document.querySelector('.nav-item[data-view="overview"]')?.click();
    }
  }

  async _loadHAConfig() {
    try {
      const resp = await fetch('api/ha-config');
      if (!resp.ok) return;
      const ha = await resp.json();
      const urlEl = document.getElementById('ha-url');
      if (urlEl && ha.url) urlEl.value = ha.url;
      const badge = document.getElementById('ha-conn-badge');
      if (badge) {
        if (ha.supervisorAuto) badge.textContent = '🟢 Add-on HA connecté automatiquement';
        else if (ha.url && ha.hasToken) badge.textContent = '🟢 Home Assistant configuré';
        else badge.textContent = 'Non connecté (DLNA Wi-Fi toujours dispo)';
      }
    } catch {}
  }

  _bindEvents() {
    // Home Assistant Speaker Config in Settings
    document.getElementById('btn-save-ha')?.addEventListener('click', async () => {
      const url = document.getElementById('ha-url')?.value.trim() || '';
      const token = document.getElementById('ha-token')?.value.trim() || '';
      const resp = await fetch('api/ha-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, token }),
      });
      if (resp.ok) {
        document.getElementById('ha-token').value = '';
        await this._loadHAConfig();
        await this.refreshSpeakers();
        this.app.toast('🏠 Connexion Home Assistant enregistrée !', 'ok');
      }
    });
    document.getElementById('btn-test-speakers')?.addEventListener('click', async () => {
      const count = await this.refreshSpeakers();
      this.app.toast(`🔊 ${count} enceinte(s) HA / Wi-Fi DLNA trouvée(s) !`, count > 0 ? 'ok' : 'err');
    });

    // Dedicated Speakers Section in Contrôleurs WLED & réseau
    document.getElementById('btn-scan-speakers-section')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-scan-speakers-section');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ Scan en cours...'; }
      try {
        const count = await this.refreshSpeakers();
        this.app.toast(`🔊 ${count} enceinte(s) détectée(s) / enregistrée(s)`, count > 0 ? 'ok' : 'err');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🔍 Scanner les enceintes'; }
      }
    });
    document.getElementById('btn-spk-add')?.addEventListener('click', async () => {
      const nameEl = document.getElementById('spk-add-name');
      const kindEl = document.getElementById('spk-add-kind');
      const tgtEl = document.getElementById('spk-add-target');
      const name = nameEl?.value.trim() || '';
      const kind = kindEl?.value || 'ha';
      const target = tgtEl?.value.trim() || '';
      if (!name || !target) return this.app.toast('Indiquez un nom et une entité HA ou IP/URL DLNA', 'err');
      const resp = await fetch('api/speakers/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, kind, target }),
      });
      if (resp.ok) {
        if (nameEl) nameEl.value = '';
        if (tgtEl) tgtEl.value = '';
        await this.refreshSpeakers();
        this.app.toast(`🔊 Enceinte "${name}" ajoutée !`, 'ok');
      } else {
        this.app.toast('Impossible d’ajouter cette enceinte', 'err');
      }
    });

    // Sequencer Transport & Metadata
    document.getElementById('btn-seq-play')?.addEventListener('click', () => this.togglePreview());
    document.getElementById('btn-seq-stop')?.addEventListener('click', () => this.stopPreview());
    document.getElementById('btn-seq-sync-tracks')?.addEventListener('click', () => this.syncTracksFromDevices(true));
    document.getElementById('btn-seq-refresh-speakers')?.addEventListener('click', async () => {
      const count = await this.refreshSpeakers();
      this.app.toast(`🔊 ${count} enceinte(s) détectée(s)`, 'ok');
    });
    document.getElementById('btn-seq-stop-speaker')?.addEventListener('click', async () => {
      const speakerId = document.getElementById('seq-speaker-select')?.value || 'browser';
      this._audioEl.pause();
      if (speakerId !== 'browser') {
        await fetch('api/speakers/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ speakerId }),
        });
      }
      this.app.toast('🔇 Lecture audio arrêtée', 'ok');
    });

    document.getElementById('seq-name')?.addEventListener('input', (e) => { this.seq.name = e.target.value; });
    document.getElementById('seq-duration')?.addEventListener('change', (e) => {
      this.seq.durationSec = Math.max(5, Math.min(7200, Number(e.target.value) || 30));
      this.renderTimeline();
    });
    document.getElementById('seq-bpm')?.addEventListener('change', (e) => {
      this.seq.bpm = Math.max(40, Math.min(240, Number(e.target.value) || 120));
      this.renderTimeline();
    });
    document.getElementById('seq-loop')?.addEventListener('change', (e) => { this.seq.loop = e.target.checked; });
    document.getElementById('seq-audio-offset')?.addEventListener('input', (e) => {
      this.seq.audioOffsetMs = Number(e.target.value) || 0;
      const el = document.getElementById('val-seq-offset');
      if (el) el.textContent = `${this.seq.audioOffsetMs >= 0 ? '+' : ''}${this.seq.audioOffsetMs} ms`;
    });

    // Multi-Audio Upload (1 or multiple MP3/WAV/OGG chained sequentially; base duration = total music duration!)
    const audioIn = document.getElementById('seq-audio-file');
    document.getElementById('btn-seq-upload-audio')?.addEventListener('click', () => audioIn?.click());
    audioIn?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;
      audioIn.value = '';
      for (const f of files) {
        await this.uploadAudio(f);
      }
    });
    document.getElementById('btn-seq-auto-lyrics')?.addEventListener('click', () => this.fetchAllSyncedLyrics(false));
    document.getElementById('btn-seq-align-wave')?.addEventListener('click', () => this.alignExistingSingingClipsToWaveform());
    document.getElementById('btn-seq-gen-sing')?.addEventListener('click', () => this.generateSingingBlock());

    // Stage Background Photo (House / Room preview)
    const bgIn = document.getElementById('seq-stage-bg');
    document.getElementById('btn-seq-stage-bg')?.addEventListener('click', () => bgIn?.click());
    bgIn?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      bgIn.value = '';
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        this._stageBgImg = img;
        URL.revokeObjectURL(url);
        this.renderStage(this.playTime);
      };
      img.src = url;
    });

    // Demo Show 1-click generator
    document.getElementById('btn-seq-add-demo')?.addEventListener('click', () => this.loadDemoShow());

    // Save / Load / Delete / Play on Server 24/7 + Speaker
    document.getElementById('btn-seq-save')?.addEventListener('click', () => this.saveSequence());
    document.getElementById('btn-seq-del')?.addEventListener('click', () => this.deleteCurrentSequence());
    document.getElementById('seq-saved-select')?.addEventListener('change', (e) => {
      const found = this._savedList.find((s) => s.id === e.target.value);
      if (found) this.loadSequence(found);
    });
    document.getElementById('btn-seq-play-server')?.addEventListener('click', () => this.playOnServer());

    // Clip Inspector live editing
    const bindInsp = (id, fn) => {
      document.getElementById(id)?.addEventListener('input', fn);
      document.getElementById(id)?.addEventListener('change', fn);
    };
    const updateSelClip = () => {
      const clip = this._getSelectedClip();
      if (!clip) return;
      clip.effect = document.getElementById('seq-clip-effect').value;
      clip.animationId = document.getElementById('seq-clip-anim')?.value || '';
      clip.character = document.getElementById('seq-clip-char')?.value || 'tree';
      clip.text = document.getElementById('seq-clip-text').value;
      clip.startSec = Math.max(0, Number(document.getElementById('seq-clip-start').value) || 0);
      clip.endSec = Math.max(clip.startSec + 0.5, Number(document.getElementById('seq-clip-end').value) || (clip.startSec + 4));
      clip.color1 = document.getElementById('seq-clip-c1').value;
      clip.color2 = document.getElementById('seq-clip-c2').value;
      clip.speed = Math.max(0.2, Number(document.getElementById('seq-clip-speed').value) || 1);
      clip.fadeIn = Math.max(0, Number(document.getElementById('seq-clip-fin').value) || 0);
      clip.fadeOut = Math.max(0, Number(document.getElementById('seq-clip-fout').value) || 0);
      this.renderTimeline();
      this.renderStage(this.playTime);
    };
    ['seq-clip-effect', 'seq-clip-anim', 'seq-clip-char', 'seq-clip-text', 'seq-clip-start', 'seq-clip-end', 'seq-clip-c1', 'seq-clip-c2', 'seq-clip-speed', 'seq-clip-fin', 'seq-clip-fout']
      .forEach((id) => bindInsp(id, updateSelClip));

    document.getElementById('btn-seq-del-clip')?.addEventListener('click', () => {
      if (!this.selected) return;
      const tr = this.seq.tracks[this.selected.trackIdx];
      if (!tr) return;
      tr.clips.splice(this.selected.clipIdx, 1);
      this.selected = null;
      this.renderTimeline();
      this.renderStage(this.playTime);
    });

    // Click on ruler or audio lane background to scrub playhead
    const scrub = (e, el) => {
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, e.clientX - rect.left);
      this.playTime = Math.min(this.seq.durationSec, x / this.pxPerSec);
      if (this.playing) this._syncBrowserAudio(this.playTime, true);
      this._updatePlayhead();
      this.renderStage(this.playTime);
    };
    this.rulerEl?.addEventListener('pointerdown', (e) => scrub(e, this.rulerEl));
    this.audioLaneEl?.addEventListener('pointerdown', (e) => {
      if (e.target === this.audioLaneEl) scrub(e, this.audioLaneEl);
    });

    // Pro Timeline Toolbar: Zoom, Snap, Split, Duplicate & Keyboard Shortcuts
    const setZoom = (val) => {
      this.pxPerSec = Math.max(6, Math.min(80, Math.round(val)));
      const zEl = document.getElementById('seq-zoom');
      if (zEl) zEl.value = String(this.pxPerSec);
      this.renderTimeline();
    };
    document.getElementById('seq-zoom')?.addEventListener('input', (e) => setZoom(Number(e.target.value)));
    document.getElementById('btn-seq-zoom-in')?.addEventListener('click', () => setZoom(this.pxPerSec + 8));
    document.getElementById('btn-seq-zoom-out')?.addEventListener('click', () => setZoom(this.pxPerSec - 8));
    document.getElementById('btn-seq-zoom-fit')?.addEventListener('click', () => {
      const wrap = document.getElementById('seq-timeline-scroll');
      const avail = Math.max(300, (wrap?.clientWidth || 760) - 165);
      setZoom(avail / Math.max(10, this.seq.durationSec));
    });
    document.getElementById('seq-snap')?.addEventListener('change', (e) => { this.snapEnabled = e.target.checked; });
    document.getElementById('btn-seq-split')?.addEventListener('click', () => this.splitSelectedAtPlayhead());
    document.getElementById('btn-seq-dup')?.addEventListener('click', () => this.duplicateSelected());
    document.querySelectorAll('[data-shift-lyrics]').forEach((btn) => {
      btn.addEventListener('click', () => this.shiftAllLyrics(Number(btn.dataset.shiftLyrics)));
    });

    window.addEventListener('keydown', (e) => {
      const seqView = document.getElementById('view-sequencer');
      if (!seqView || !seqView.classList.contains('active')) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') { e.preventDefault(); this.togglePreview(); }
      else if (e.key === 's' || e.key === 'S') { e.preventDefault(); this.splitSelectedAtPlayhead(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); this.duplicateSelected(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.selectedAudioIdx >= 0) {
          e.preventDefault();
          this.seq.audioClips.splice(this.selectedAudioIdx, 1);
          this.selectedAudioIdx = -1;
          this._syncTotalDurationFromClips();
          this._renderAudioChips();
          this.renderTimeline();
        } else if (this.selected) {
          e.preventDefault();
          document.getElementById('btn-seq-del-clip')?.click();
        }
      }
    });
  }

  _snap(sec) {
    if (!this.snapEnabled) return Math.round(sec * 10) / 10;
    const step = this.pxPerSec >= 35 ? 0.25 : 0.5;
    return Math.round(sec / step) * step;
  }

  _syncTotalDurationFromClips() {
    let maxEnd = 0;
    (this.seq.audioClips || []).forEach((c) => { maxEnd = Math.max(maxEnd, (c.startSec || 0) + (c.durationSec || 0)); });
    if (maxEnd >= 5) {
      this.seq.durationSec = Math.min(7200, Math.ceil(maxEnd));
      const durEl = document.getElementById('seq-duration');
      if (durEl) durEl.value = String(this.seq.durationSec);
    }
  }

  splitSelectedAtPlayhead() {
    const t = Math.round(this.playTime * 10) / 10;
    if (this.selectedAudioIdx >= 0) {
      const ac = this.seq.audioClips?.[this.selectedAudioIdx];
      if (!ac || t <= ac.startSec + 0.5 || t >= ac.startSec + ac.durationSec - 0.5) {
        return this.app.toast('Placez le curseur rouge à l’intérieur du bloc audio pour le couper', 'err');
      }
      const leftDur = Math.round((t - ac.startSec) * 10) / 10;
      const rightDur = Math.round((ac.durationSec - leftDur) * 10) / 10;
      const rightClip = {
        ...ac,
        id: `aud-${Date.now()}`,
        startSec: t,
        durationSec: rightDur,
        trimStartSec: Math.round(((ac.trimStartSec || 0) + leftDur) * 10) / 10,
      };
      ac.durationSec = leftDur;
      this.seq.audioClips.splice(this.selectedAudioIdx + 1, 0, rightClip);
      this._renderAudioChips();
      this.renderTimeline();
      return this.app.toast('✂️ Bloc audio coupé au curseur !', 'ok');
    }
    const clip = this._getSelectedClip();
    if (!clip) return this.app.toast('Sélectionnez d’abord un bloc (audio ou effet) à couper', 'err');
    if (t <= clip.startSec + 0.3 || t >= clip.endSec - 0.3) {
      return this.app.toast('Placez le curseur rouge à l’intérieur du bloc pour le couper', 'err');
    }
    const tr = this.seq.tracks[this.selected.trackIdx];
    const right = { ...clip, id: `c-${Date.now()}`, startSec: t };
    clip.endSec = t;
    tr.clips.splice(this.selected.clipIdx + 1, 0, right);
    this._syncInspector();
    this.renderTimeline();
    this.app.toast('✂️ Bloc d’effet coupé au curseur !', 'ok');
  }

  shiftAllLyrics(deltaSec) {
    if (!deltaSec) return;
    let moved = 0;
    for (const tr of this.seq.tracks) {
      for (const c of tr.clips) {
        if (c.effect === 'singing' || c.effect === 'singing-prop') {
          const dur = c.endSec - c.startSec;
          const ns = Math.max(0, Math.min(this.seq.durationSec - 0.2, Math.round((c.startSec + deltaSec) * 100) / 100));
          c.startSec = ns;
          c.endSec = Math.min(this.seq.durationSec, Math.round((ns + dur) * 100) / 100);
          moved++;
        }
      }
    }
    this._syncInspector();
    this.renderTimeline();
    this.renderStage(this.playTime);
    this.app.toast(`🎶 ${moved} blocs paroles décalés de ${deltaSec > 0 ? '+' : ''}${deltaSec}s`, 'ok');
  }

  duplicateSelected() {
    if (this.selectedAudioIdx >= 0) {
      const ac = this.seq.audioClips?.[this.selectedAudioIdx];
      if (!ac) return;
      const copy = { ...ac, id: `aud-${Date.now()}`, startSec: Math.round((ac.startSec + ac.durationSec) * 10) / 10 };
      this.seq.audioClips.push(copy);
      this.selectedAudioIdx = this.seq.audioClips.length - 1;
      this._syncTotalDurationFromClips();
      this._renderAudioChips();
      this.renderTimeline();
      return this.app.toast('📋 Bloc audio dupliqué !', 'ok');
    }
    const clip = this._getSelectedClip();
    if (!clip) return this.app.toast('Sélectionnez d’abord un bloc à dupliquer', 'err');
    const tr = this.seq.tracks[this.selected.trackIdx];
    const dur = clip.endSec - clip.startSec;
    const ns = Math.min(this.seq.durationSec - 0.5, clip.endSec);
    const copy = { ...clip, id: `c-${Date.now()}`, startSec: ns, endSec: Math.min(this.seq.durationSec, ns + dur) };
    tr.clips.push(copy);
    this.selected = { trackIdx: this.selected.trackIdx, clipIdx: tr.clips.length - 1 };
    this._syncInspector();
    this.renderTimeline();
    this.app.toast('📋 Bloc dupliqué !', 'ok');
  }

  onConfigLoaded(cfg) {
    this._savedList = cfg?.sequences || [];
    const sel = document.getElementById('seq-saved-select');
    if (sel) {
      const cur = this.seq.id;
      sel.innerHTML = `<option value="">-- Charger un show (${this._savedList.length}) --</option>` +
        this._savedList.map((s) => `<option value="${s.id}" ${s.id === cur ? 'selected' : ''}>${s.name} (${Math.round(s.durationSec)}s)</option>`).join('');
    }
    if (this.seq.tracks.length === 0) {
      this.syncTracksFromDevices(false);
    }
    this.refreshSpeakers();
    this.refreshAnimationsList();
  }

  async refreshAnimationsList() {
    const sel = document.getElementById('seq-clip-anim');
    if (!sel) return;
    try {
      const resp = await fetch('api/animations');
      if (!resp.ok) return;
      const list = await resp.json();
      const prev = sel.value;
      sel.innerHTML = `<option value="">-- Choisir une animation (${list.length}) --</option>` +
        list.map((a) => `<option value="${a.id}">${a.height === 1 ? '🎄 3D/1D' : '🎨 2D'} ${a.name} (${a.width}×${a.height}, ${(a.frames || []).length} fr)</option>`).join('');
      if (prev) sel.value = prev;
    } catch {}
  }

  syncTracksFromDevices(notify = false) {
    const devs = this.app.config?.devices || [];
    const existingByTarget = new Map(this.seq.tracks.map((t) => [t.targetId, t]));
    const nextTracks = [];
    if (devs.length === 0) {
      nextTracks.push(existingByTarget.get('all') || { targetId: 'all', name: '🧩 Tous les contrôleurs LED', muted: false, clips: [] });
    } else {
      for (const d of devs) {
        const dt = this.app.devices ? this.app.devices.resolveDeviceType(d) : (d.height === 1 ? 'strip' : 'matrix');
        const icon = dt === 'strip' ? '➖' : (dt === 'string' ? '🎄' : '🟦');
        const prev = existingByTarget.get(d.id);
        nextTracks.push(prev ? { ...prev, name: `${icon} ${d.name}` } : { targetId: d.id, name: `${icon} ${d.name}`, muted: false, clips: [] });
      }
    }
    this.seq.tracks = nextTracks;
    this.renderTimeline();
    this.renderStage(this.playTime);
    if (notify) this.app.toast(`${nextTracks.length} piste(s) synchronisée(s) avec vos panneaux`, 'ok');
  }

  async refreshSpeakers() {
    const sel = document.getElementById('seq-speaker-select');
    const listEl = document.getElementById('speakers-section-list');
    const prev = sel?.value || 'browser';
    try {
      const resp = await fetch('api/speakers');
      if (!resp.ok) return 0;
      const data = await resp.json();
      const list = data.speakers || [];
      if (sel) {
        sel.innerHTML = `<option value="browser">💻 Navigateur local (aperçu)</option>` +
          list.map((sp) => `<option value="${sp.id}">${sp.name}</option>`).join('');
        if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
      }
      if (listEl) {
        listEl.textContent = '';
        if (list.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'muted-sm';
          empty.textContent = 'Aucune enceinte détectée pour le moment. Connectez Home Assistant dans Paramètres ou ajoutez une enceinte manuellement ci-dessus.';
          listEl.append(empty);
        } else {
          for (const sp of list) {
            const row = document.createElement('div');
            row.className = 'pl-row';
            const left = document.createElement('div');
            const title = document.createElement('strong');
            title.textContent = sp.name;
            left.append(title);
            const badge = document.createElement('span');
            badge.className = 'badge';
            badge.style.marginLeft = '8px';
            badge.textContent = sp.customId ? 'Manuelle' : (sp.kind === 'ha' ? 'Home Assistant' : 'Wi-Fi DLNA');
            left.append(badge);
            if (sp.target) {
              const sub = document.createElement('div');
              sub.className = 'muted-sm mono-sm';
              sub.textContent = sp.target;
              left.append(sub);
            }
            const right = document.createElement('div');
            right.className = 'row-gap';
            const stopBtn = document.createElement('button');
            stopBtn.type = 'button';
            stopBtn.className = 'btn btn-soft btn-sm';
            stopBtn.textContent = '🔇 Stop';
            stopBtn.addEventListener('click', async () => {
              await fetch('api/speakers/stop', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ speakerId: sp.id }),
              });
              this.app.toast(`🔇 Stop envoyé à ${sp.name}`, 'ok');
            });
            right.append(stopBtn);
            if (sp.customId) {
              const delBtn = document.createElement('button');
              delBtn.type = 'button';
              delBtn.className = 'btn btn-danger btn-sm';
              delBtn.textContent = '✕';
              delBtn.addEventListener('click', async () => {
                await fetch(`api/speakers/custom/${encodeURIComponent(sp.customId)}`, { method: 'DELETE' });
                await this.refreshSpeakers();
                this.app.toast('Enceinte supprimée', 'ok');
              });
              right.append(delBtn);
            }
            row.append(left, right);
            listEl.append(row);
          }
        }
      }
      return list.length;
    } catch {
      return 0;
    }
  }

  _resolveSingingSpec(trackIdx = 0) {
    const pick = document.getElementById('seq-sing-style')?.value || 'choir';
    const roster = [
      { fx: 'singing', character: 'tree', color1: '#22c55e', color2: '#ff2e63' },
      { fx: 'singing', character: 'bulb', color1: '#facc15', color2: '#ff5078' },
      { fx: 'singing', character: 'snowman', color1: '#e2e8f0', color2: '#38bdf8' },
      { fx: 'singing', character: 'pumpkin', color1: '#f97316', color2: '#facc15' },
    ];
    if (pick === 'choir') return roster[trackIdx % roster.length];
    if (pick === 'singing-prop') return { fx: 'singing-prop', character: 'tree', color1: '#22c55e', color2: '#ff2e63' };
    if (pick === 'tree' || pick === 'bulb' || pick === 'snowman' || pick === 'pumpkin') {
      return roster.find((r) => r.character === pick) || roster[0];
    }
    const hasCoroProp = Boolean(this.app.config?.singingProp?.outline || this.app.config?.singingProp?.mouthRest);
    return hasCoroProp
      ? { fx: 'singing-prop', character: 'tree', color1: '#22c55e', color2: '#ff2e63' }
      : roster[trackIdx % roster.length];
  }

  _recalcAudioLayout() {
    if (!Array.isArray(this.seq.audioClips)) this.seq.audioClips = [];
    let cursor = 0;
    for (const c of this.seq.audioClips) {
      c.startSec = Math.round(cursor * 10) / 10;
      cursor += Math.max(1, Number(c.durationSec) || 30);
    }
    if (this.seq.audioClips.length > 0) {
      this.seq.durationSec = Math.max(5, Math.min(7200, Math.ceil(cursor)));
      this.seq.audioFile = this.seq.audioClips[0].file;
      this.seq.audioName = this.seq.audioClips.map((c) => c.name).join(' + ');
      const durEl = document.getElementById('seq-duration');
      if (durEl) durEl.value = String(this.seq.durationSec);
    }
    this._renderAudioChips();
  }

  _renderAudioChips() {
    const lbl = document.getElementById('seq-audio-label');
    const listEl = document.getElementById('seq-audio-list');
    const clips = this.seq.audioClips || [];
    if (lbl) {
      lbl.textContent = clips.length === 0
        ? 'Aucune piste audio'
        : `🎵 ${clips.length} morceau(x) • ${Math.round(this.seq.durationSec)}s`;
    }
    if (!listEl) return;
    if (clips.length === 0) {
      listEl.classList.add('hidden');
      listEl.textContent = '';
      return;
    }
    listEl.classList.remove('hidden');
    listEl.textContent = '';
    clips.forEach((c, idx) => {
      const chip = document.createElement('span');
      chip.className = 'badge';
      chip.style.display = 'inline-flex';
      chip.style.alignItems = 'center';
      chip.style.gap = '6px';
      chip.append(document.createTextNode(`${idx + 1}. ${c.name} (${Math.round(c.durationSec)}s)`));
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '✕';
      del.style.cssText = 'border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px;';
      del.addEventListener('click', () => {
        this.seq.audioClips.splice(idx, 1);
        this._recalcAudioLayout();
        this.renderTimeline();
      });
      chip.append(del);
      listEl.append(chip);
    });
  }

  _probeAudioDuration(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const a = new Audio();
      a.preload = 'metadata';
      const done = (dur) => {
        clearTimeout(timer);
        a.onloadedmetadata = null;
        a.onerror = null;
        a.src = '';
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(dur) && dur > 0 ? dur : 30);
      };
      const timer = setTimeout(() => done(30), 4000);
      a.onloadedmetadata = () => done(a.duration);
      a.onerror = () => done(30);
      a.src = url;
    });
  }

  async _decodeWaveformSafe(file, remoteKey, durSec) {
    // True acoustic waveform decoded at 8 kHz via OfflineAudioContext (~6x less RAM than 48 kHz AudioContext!)
    const bins = Math.min(600, Math.max(120, Math.round(durSec * 3)));
    const peaks = new Float32Array(bins);
    try {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC || file.size > 30 * 1024 * 1024) throw new Error('skip');
      const ab = await file.arrayBuffer();
      const oac = new OAC(1, 1, 8000); // 8 kHz target rate -> ~7-15 MB instead of 100+ MB!
      const buf = await oac.decodeAudioData(ab);
      const ch = buf.getChannelData(0);
      const step = Math.max(1, Math.floor(ch.length / bins));
      let globalMax = 0.001;
      for (let i = 0; i < bins; i++) {
        const off = i * step;
        let peak = 0;
        let sumSq = 0;
        let cnt = 0;
        const stride = Math.max(1, Math.floor(step / 64));
        for (let j = 0; j < step && off + j < ch.length; j += stride) {
          const v = Math.abs(ch[off + j]);
          if (v > peak) peak = v;
          sumSq += v * v;
          cnt++;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, cnt));
        const val = rms * 0.65 + peak * 0.35; // Audacity/xLights style dynamic blend
        peaks[i] = val;
        if (val > globalMax) globalMax = val;
      }
      for (let i = 0; i < bins; i++) {
        peaks[i] = Math.min(1, Math.pow(peaks[i] / globalMax, 0.85));
      }

      // Extract high-resolution 16 Hz (62.5 ms) VOCAL-BAND (300-3000 Hz) RMS envelope for real wave lip-sync!
      const sr = buf.sampleRate || 8000;
      const envFps = 16;
      const hop = Math.max(1, Math.floor(sr / envFps));
      const nFrames = Math.max(1, Math.ceil(ch.length / hop));
      const vocalEnv = new Float32Array(nFrames);
      // Simple 1st-order high-pass (~300 Hz, strips kick drums/bass) + low-pass (~3000 Hz, strips hi-hat hiss)
      let hp = 0, prevX = 0, lp = 0;
      let envMax = 0.001;
      for (let f = 0; f < nFrames; f++) {
        const start = f * hop;
        const end = Math.min(ch.length, start + hop);
        let sumSq = 0;
        for (let i = start; i < end; i++) {
          const x = ch[i];
          hp = 0.78 * (hp + x - prevX);
          prevX = x;
          lp = lp + 0.55 * (hp - lp);
          sumSq += lp * lp;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, end - start));
        vocalEnv[f] = rms;
        if (rms > envMax) envMax = rms;
      }
      for (let f = 0; f < nFrames; f++) {
        vocalEnv[f] = Math.min(1, vocalEnv[f] / envMax);
      }
      this._vocalEnvMap.set(remoteKey, { fps: envFps, env: vocalEnv });
    } catch {
      for (let i = 0; i < bins; i++) {
        peaks[i] = 0.15 + 0.55 * Math.abs(Math.sin(i * 0.25) * Math.cos(i * 0.09));
      }
    }
    this._wavePeaksMap.set(remoteKey, peaks);
    this._bakeAllSingingMouthTracks();
    this.renderTimeline();
  }

  _bakeMouthTrackForClip(clip) {
    if (!clip || (clip.effect !== 'singing' && clip.effect !== 'singing-prop')) return false;
    const aClips = this.seq.audioClips || [];
    const ac = aClips.find((c) => clip.startSec >= c.startSec - 0.5 && clip.startSec < c.startSec + c.durationSec);
    if (!ac) return false;
    const vData = this._vocalEnvMap.get(ac.file);
    if (!vData || !vData.env || vData.env.length === 0) return false;

    const fps = vData.fps || 16;
    const env = vData.env;
    const dur = Math.max(0.2, (clip.endSec || 5) - (clip.startSec || 0));
    const nFrames = Math.max(2, Math.min(4800, Math.ceil(dur * fps)));
    const baseFileSec = Math.max(0, (ac.trimStartSec || 0) + (clip.startSec - ac.startSec));

    // Sample local vocal envelope slice for this lyric phrase
    const vals = new Float32Array(nFrames);
    const sorted = [];
    for (let f = 0; f < nFrames; f++) {
      const idx = Math.floor((baseFileSec + f / fps) * fps);
      const v = (idx >= 0 && idx < env.length) ? env[idx] : 0;
      vals[f] = v;
      sorted.push(v);
    }
    sorted.sort((a, b) => a - b);
    // Adaptive dynamic range per phrase so both soft verses & loud choruses articulate crisply!
    const floor = sorted[Math.floor(sorted.length * 0.14)] || 0;
    const ceil = Math.max(floor + 0.04, sorted[Math.floor(sorted.length * 0.94)] || 0.2);

    let track = '';
    let prevMouth = 0;
    for (let f = 0; f < nFrames; f++) {
      const v = vals[f];
      const prevV = f > 0 ? vals[f - 1] : v;
      const norm = Math.max(0, Math.min(1, (v - floor) / (ceil - floor)));
      const rise = (v - prevV) / (ceil - floor);
      const prog = f / nFrames;
      const vowelHint = syllableMouthAtJS(clip.text || 'LA LA', prog, -1);

      let m = 0;
      if (v < 0.035 || (norm < 0.16 && rise < 0.08)) {
        m = 0; // Real silence / breath dip -> mouth closed!
      } else if (norm < 0.38) {
        m = (vowelHint === 2) ? 2 : 1; // Soft vocal -> narrow E/I or small O
      } else if (norm < 0.68) {
        m = (vowelHint === 2) ? 2 : 3; // Medium vocal -> O or medium open
      } else {
        m = 4; // Strong vocal peak -> wide open A/belt!
      }
      // Gentle hysteresis on sudden 1-frame drop from wide open to closed
      if (prevMouth === 4 && m === 0 && f + 1 < nFrames && vals[f + 1] > floor + (ceil - floor) * 0.3) {
        m = 2;
      }
      prevMouth = m;
      track += String(m);
    }
    clip.mouthTrack = track;
    return true;
  }

  _bakeAllSingingMouthTracks() {
    let count = 0;
    for (const tr of (this.seq.tracks || [])) {
      for (const c of (tr.clips || [])) {
        if (this._bakeMouthTrackForClip(c)) count++;
      }
    }
    return count;
  }

  async uploadAudio(file) {
    try {
      const fd = new FormData();
      fd.append('audio', file);
      this.app.toast(`⏳ Envoi de "${file.name}" vers le serveur...`, 'ok');
      const resp = await fetch('api/audio/upload', { method: 'POST', body: fd });
      if (!resp.ok) {
        let msg = 'Échec de l’envoi audio (max 60 Mo, MP3/WAV/OGG/M4A/FLAC)';
        try {
          const errObj = await resp.json();
          if (errObj?.error) msg = errObj.error;
        } catch {}
        this.app.toast(msg, 'err');
        return;
      }
      const info = await resp.json();

      // Zero-RAM instant duration probe via HTMLAudioElement metadata
      const durSec = Math.max(2, await this._probeAudioDuration(file));

      if (!Array.isArray(this.seq.audioClips)) this.seq.audioClips = [];
      const newClip = {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file: info.file,
        name: info.name || file.name,
        startSec: 0,
        durationSec: Math.round(durSec * 10) / 10,
        trimStartSec: 0,
        origDurationSec: Math.round(durSec * 10) / 10,
      };
      this.seq.audioClips.push(newClip);
      this._recalcAudioLayout();
      this.renderTimeline();
      this.app.toast(`🎵 "${newClip.name}" ajouté (${Math.round(durSec)}s) — durée totale : ${this.seq.durationSec}s !`, 'ok');

      // Decode real 8 kHz acoustic waveform first so LRC lyrics can auto-align onto vocal onsets!
      await this._decodeWaveformSafe(file, info.file, durSec);

      // Automatically look up synced LRC lyrics and align them to the acoustic waveform!
      await this.fetchSyncedLyricsForClip(newClip, true);
    } catch (err) {
      console.error('[Sequencer] uploadAudio error:', err);
      this.app.toast(`Erreur lors de l’import audio : ${err?.message || 'connexion interrompue'}`, 'err');
    }
  }

  _cleanTitleFromFilename(name) {
    return String(name || '')
      .replace(/\.[^.]+$/, '')
      .replace(/^\d+[\s._-]+/, '')
      .replace(/[\(\[][^\)\]]*(official|video|lyrics|audio|hd|4k|hq|remix|remaster)[^\)\]]*[\)\]]/gi, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  async fetchAllSyncedLyrics(silentAuto = false) {
    const clips = this.seq.audioClips || [];
    if (clips.length > 0) {
      let totalLines = 0;
      for (const c of clips) {
        totalLines += await this.fetchSyncedLyricsForClip(c, silentAuto && clips.length > 1);
      }
      if (totalLines > 0) {
        this.app.toast(`🎶 ${totalLines} lignes synchronisées générées sur ${clips.length} musique(s) !`, 'ok');
      }
      return;
    }
    // No audio clip uploaded yet: prompt for a title and sync from 0s
    await this.fetchSyncedLyricsForClip({ name: this.seq.name, startSec: 0, durationSec: this.seq.durationSec }, false);
  }

  _alignLyricsToWaveform(lines, audioClip, force = false) {
    const peaks = audioClip?.file ? this._wavePeaksMap.get(audioClip.file) : null;
    if (!peaks || peaks.length < 30 || !lines || lines.length === 0) {
      return { lines, shiftSec: 0, aligned: false };
    }
    const origDur = Math.max(1, Number(audioClip.origDurationSec || audioClip.durationSec) || 30);
    const trimStart = Number(audioClip.trimStartSec) || 0;
    const binsPerSec = peaks.length / origDur;

    // Precompute smoothed onset (positive energy attack) per bin
    const onset = new Float32Array(peaks.length);
    let meanP = 0;
    for (let i = 0; i < peaks.length; i++) {
      meanP += peaks[i];
      if (i > 0) onset[i] = Math.max(0, peaks[i] - peaks[i - 1] * 0.85);
    }
    meanP /= peaks.length;

    const sampleEnergy = (tLocal) => {
      const idx = Math.floor((tLocal + trimStart) * binsPerSec);
      if (idx < 0 || idx >= peaks.length) return 0;
      return peaks[idx];
    };
    const sampleOnset = (tLocal) => {
      const idx = Math.floor((tLocal + trimStart) * binsPerSec);
      if (idx < 1 || idx >= peaks.length - 1) return 0;
      return Math.max(onset[idx - 1], onset[idx], onset[idx + 1]);
    };

    // 1. Global cross-correlation sweep (-6.0s .. +6.0s in 0.1s steps) to fix intro / version offset!
    const scoreShift = (shift) => {
      let score = 0;
      for (const ln of lines) {
        const s = ln.startSec + shift;
        const e = ln.endSec + shift;
        if (s < 0 || s >= origDur) { score -= 1.2; continue; }
        // Strong reward for vocal attack right at phrase start + sustained energy during phrase
        score += sampleOnset(s) * 2.4;
        const mid = (s + Math.min(origDur, e)) * 0.5;
        score += (sampleEnergy(s + 0.15) + sampleEnergy(mid) - meanP * 1.1) * 1.1;
        // Slight reward if energy right before phrase start is lower (pause before singing)
        score += (sampleEnergy(s + 0.15) - sampleEnergy(s - 0.25)) * 0.7;
      }
      // Small gentle prior favoring smaller shifts when scores are tied
      return score - Math.abs(shift) * 0.04;
    };

    const baseScore = scoreShift(0);
    let bestShift = 0;
    let bestScore = baseScore;
    for (let k = -60; k <= 60; k++) {
      const sh = Math.round(k * 0.1 * 10) / 10;
      const sc = scoreShift(sh);
      if (sc > bestScore) {
        bestScore = sc;
        bestShift = sh;
      }
    }
    // Only apply global shift if it meaningfully improves alignment (or user clicked manual align)
    if (!force && bestScore < baseScore * 1.06) {
      bestShift = 0;
    }

    // 2. Per-line micro-snap (±0.45s) onto local vocal attack + trailing silence trim
    const out = lines.map((ln) => {
      let s = Math.max(0, ln.startSec + bestShift);
      let e = Math.max(s + 0.4, ln.endSec + bestShift);

      let bestLocalS = s;
      let bestAttack = sampleOnset(s) + (sampleEnergy(s + 0.15) - sampleEnergy(s - 0.2)) * 0.6;
      for (let d = -0.45; d <= 0.45; d += 0.08) {
        const cand = s + d;
        if (cand < 0 || cand >= e - 0.35) continue;
        const atk = sampleOnset(cand) + (sampleEnergy(cand + 0.15) - sampleEnergy(cand - 0.2)) * 0.6 - Math.abs(d) * 0.12;
        if (atk > bestAttack + 0.04) {
          bestAttack = atk;
          bestLocalS = cand;
        }
      }
      s = Math.round(bestLocalS * 10) / 10;
      // Gently trim dead silence at the very end of long phrases
      while (e - s > 0.8 && sampleEnergy(e - 0.1) < meanP * 0.22) {
        e -= 0.15;
      }
      e = Math.max(s + 0.4, Math.round(e * 10) / 10);
      return { ...ln, startSec: s, endSec: e };
    });

    return { lines: out, shiftSec: bestShift, aligned: true };
  }

  alignExistingSingingClipsToWaveform() {
    const aClips = this.seq.audioClips || [];
    if (aClips.length === 0) return this.app.toast('Importez d’abord une musique pour aligner sur sa forme d’onde', 'err');
    let totalAligned = 0;
    let lastShift = 0;
    for (const ac of aClips) {
      if (!this._wavePeaksMap.get(ac.file)) continue;
      const baseOff = Number(ac.startSec) || 0;
      const maxEnd = baseOff + (Number(ac.durationSec) || this.seq.durationSec);
      for (const tr of this.seq.tracks) {
        const singingClips = tr.clips.filter((c) =>
          (c.effect === 'singing' || c.effect === 'singing-prop') &&
          c.startSec >= baseOff - 0.5 && c.startSec < maxEnd
        );
        if (singingClips.length === 0) continue;
        const relLines = singingClips.map((c) => ({
          startSec: Math.max(0, c.startSec - baseOff),
          endSec: Math.max(0.4, c.endSec - baseOff),
          text: c.text || '',
        }));
        const res = this._alignLyricsToWaveform(relLines, ac, true);
        if (res.aligned) {
          singingClips.forEach((c, idx) => {
            c.startSec = Math.round((baseOff + res.lines[idx].startSec) * 10) / 10;
            c.endSec = Math.min(maxEnd, Math.round((baseOff + res.lines[idx].endSec) * 10) / 10);
          });
          totalAligned += singingClips.length;
          lastShift = res.shiftSec;
        }
      }
    }
    if (totalAligned === 0) {
      return this.app.toast('Aucun bloc chantant ou forme d’onde disponible à recaler', 'err');
    }
    this._bakeAllSingingMouthTracks();
    this.renderTimeline();
    this.renderStage(this.playTime);
    const sign = lastShift >= 0 ? '+' : '';
    this.app.toast(`🎯 ${totalAligned} blocs chantants recalés + synchro labiale vocale 16 Hz calculée (${sign}${lastShift.toFixed(1)}s) !`, 'ok');
  }

  async fetchSyncedLyricsForClip(audioClip, silentAuto = false) {
    const defaultQuery = this._cleanTitleFromFilename(audioClip.name || this.seq.name);
    const query = silentAuto
      ? defaultQuery
      : prompt(`Titre & artiste pour "${audioClip.name || 'la chanson'}" (paroles LRC auto) :`, defaultQuery);
    if (!query || !query.trim()) return 0;

    if (!silentAuto) this.app.toast(`🔍 Recherche des paroles LRC pour "${query.trim()}"...`, 'ok');
    try {
      const url = `api/lyrics/sync?q=${encodeURIComponent(query.trim())}&duration=${encodeURIComponent(audioClip.durationSec || 0)}`;
      const resp = await fetch(url);
      if (!resp.ok) {
        if (!silentAuto) this.app.toast(`Aucune parole LRC trouvée pour "${query.trim()}"`, 'err');
        return 0;
      }
      const data = await resp.json();
      const rawLines = data.lines || [];
      if (rawLines.length === 0) return 0;
      const alignedRes = this._alignLyricsToWaveform(rawLines, audioClip, false);
      const lines = alignedRes.lines;

      if (this.seq.tracks.length === 0) this.syncTracksFromDevices(false);
      const pickMode = document.getElementById('seq-sing-style')?.value || 'choir';
      const targetTrackIndices = (pickMode === 'choir' && this.seq.tracks.length > 1)
        ? this.seq.tracks.map((_, idx) => idx)
        : [this.selected ? this.selected.trackIdx : 0];

      const baseOff = Number(audioClip.startSec) || 0;
      const maxEnd = baseOff + (Number(audioClip.durationSec) || this.seq.durationSec);
      let added = 0;

      targetTrackIndices.forEach((ti) => {
        const tr = this.seq.tracks[ti];
        if (!tr) return;
        const spec = this._resolveSingingSpec(ti);
        // Remove previous singing clips only within this song's time window
        tr.clips = tr.clips.filter((c) => !(
          (c.effect === 'singing' || c.effect === 'singing-prop') &&
          c.startSec >= baseOff - 0.1 && c.startSec < maxEnd
        ));
        lines.forEach((ln, i) => {
          const s = Math.round((baseOff + ln.startSec) * 10) / 10;
          const e = Math.min(maxEnd, Math.round((baseOff + ln.endSec) * 10) / 10);
          if (e <= s + 0.1) return;
          // In Choir mode with 2+ tracks: alternate soloists on verses & sing together every 3rd line!
          const isChorusLine = (i % 3 === 2);
          if (targetTrackIndices.length > 1 && !isChorusLine && (i % targetTrackIndices.length) !== ti) {
            return;
          }
          tr.clips.push({
            id: `lrc-${Date.now()}-${ti}-${i}-${Math.random().toString(36).slice(2, 5)}`,
            effect: spec.fx,
            character: spec.character,
            startSec: s,
            endSec: e,
            color1: spec.color1,
            color2: spec.color2,
            speed: 1.0,
            fadeIn: 0.08,
            fadeOut: 0.08,
            text: ln.text,
          });
          added++;
        });
      });

      const firstTi = targetTrackIndices[0] || 0;
      const firstTr = this.seq.tracks[firstTi];
      this.selected = firstTr && firstTr.clips.length > 0 ? { trackIdx: firstTi, clipIdx: firstTr.clips.length - 1 } : null;
      this._bakeAllSingingMouthTracks();
      this._syncInspector();
      this.renderTimeline();
      this.renderStage(this.playTime);
      if (silentAuto) {
        const modeTxt = targetTrackIndices.length > 1 ? `en chœur sur ${targetTrackIndices.length} pistes` : `sur "${firstTr?.name}"`;
        const waveTxt = alignedRes.aligned && Math.abs(alignedRes.shiftSec) >= 0.1
          ? ` • recalé onde ${alignedRes.shiftSec >= 0 ? '+' : ''}${alignedRes.shiftSec.toFixed(1)}s`
          : (alignedRes.aligned ? ' • calé sur l’onde' : '');
        this.app.toast(`🎶 ${added} blocs chantants (${data.artistName} — ${data.trackName}) générés ${modeTxt}${waveTxt} !`, 'ok');
      }
      return added;
    } catch {
      if (!silentAuto) this.app.toast('Erreur lors de la récupération des paroles synchronisées', 'err');
      return 0;
    }
  }

  generateSingingBlock() {
    if (this.seq.tracks.length === 0) this.syncTracksFromDevices(false);
    const trackIdx = this.selected ? this.selected.trackIdx : 0;
    const tr = this.seq.tracks[trackIdx];
    if (!tr) return;
    const text = prompt('Paroles / phrase à faire chanter sur la piste :', 'JOYEUX NOEL A TOUS ! LA LA LA !');
    if (!text || !text.trim()) return;
    const spec = this._resolveSingingSpec(trackIdx);
    const start = Math.min(Math.max(0, this.seq.durationSec - 2), Math.round(this.playTime * 2) / 2);
    const end = Math.min(this.seq.durationSec, start + 8);
    tr.clips.push({
      id: `sing-${Date.now()}`,
      effect: spec.fx,
      character: spec.character,
      startSec: start,
      endSec: end,
      color1: spec.color1,
      color2: spec.color2,
      speed: 1.0,
      fadeIn: 0.15,
      fadeOut: 0.15,
      text: text.trim(),
    });
    this.selected = { trackIdx, clipIdx: tr.clips.length - 1 };
    this._bakeMouthTrackForClip(tr.clips[tr.clips.length - 1]);
    this._syncInspector();
    this.renderTimeline();
    this.renderStage(this.playTime);
    this.app.toast(`🎤 Effet chantant (${spec.character}) ajouté sur "${tr.name}" !`, 'ok');
  }

  loadDemoShow() {
    this.syncTracksFromDevices(false);
    this.seq.name = 'Show Démo xLights';
    this.seq.durationSec = 24;
    const nameEl = document.getElementById('seq-name');
    if (nameEl) nameEl.value = this.seq.name;
    const durEl = document.getElementById('seq-duration');
    if (durEl) durEl.value = '24';

    const presets = [
      { effect: 'waves', startSec: 0, endSec: 6, color1: '#3b82f6', color2: '#22d3ee', speed: 1.2, fadeIn: 0.8, fadeOut: 0.5 },
      { effect: 'pinwheel', startSec: 6, endSec: 12, color1: '#ec4899', color2: '#a855f7', speed: 1.4, fadeIn: 0.4, fadeOut: 0.4 },
      { effect: 'meteors', startSec: 12, endSec: 18, color1: '#facc15', color2: '#f97316', speed: 1.5, fadeIn: 0.3, fadeOut: 0.3 },
      { effect: 'butterfly', startSec: 18, endSec: 24, color1: '#10b981', color2: '#06b6d4', speed: 1.3, fadeIn: 0.4, fadeOut: 0.8 },
    ];
    this.seq.tracks.forEach((tr, ti) => {
      tr.clips = presets.map((p, ci) => ({
        ...p,
        id: `c-${ti}-${ci}-${Date.now()}`,
        effect: ti % 2 === 1 && ci === 1 ? 'fire' : (ti % 2 === 1 && ci === 2 ? 'bars' : p.effect),
      }));
    });
    this.selected = { trackIdx: 0, clipIdx: 0 };
    this._syncInspector();
    this.renderTimeline();
    this.renderStage(0);
    this.app.toast('✨ Show démo multi-pistes généré ! Cliquez sur Lire Aperçu ou Lancer sur Serveur.', 'ok');
  }

  loadSequence(seq) {
    this.seq = JSON.parse(JSON.stringify(seq));
    if (!Array.isArray(this.seq.audioClips) || this.seq.audioClips.length === 0) {
      this.seq.audioClips = this.seq.audioFile
        ? [{ id: 'aud-0', file: this.seq.audioFile, name: this.seq.audioName || this.seq.audioFile, startSec: 0, durationSec: this.seq.durationSec || 30 }]
        : [];
    }
    const nameEl = document.getElementById('seq-name');
    if (nameEl) nameEl.value = this.seq.name || 'Mon Show';
    const durEl = document.getElementById('seq-duration');
    if (durEl) durEl.value = String(Math.round(this.seq.durationSec || 30));
    const bpmEl = document.getElementById('seq-bpm');
    if (bpmEl) bpmEl.value = String(this.seq.bpm || 120);
    const loopEl = document.getElementById('seq-loop');
    if (loopEl) loopEl.checked = Boolean(this.seq.loop);
    const offEl = document.getElementById('seq-audio-offset');
    if (offEl) offEl.value = String(this.seq.audioOffsetMs || 0);
    const valOff = document.getElementById('val-seq-offset');
    if (valOff) valOff.textContent = `${this.seq.audioOffsetMs || 0} ms`;
    this._renderAudioChips();
    this.selected = null;
    this.renderTimeline();
    this.renderStage(0);
    this.app.toast(`📂 Show "${this.seq.name}" chargé !`, 'ok');
  }

  async saveSequence() {
    this.seq.name = document.getElementById('seq-name')?.value.trim() || 'Mon Show LED';
    const resp = await fetch('api/sequences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.seq),
    });
    if (resp.ok) {
      const saved = await resp.json();
      this.seq.id = saved.id;
      await this.app.loadConfig();
      this.app.toast(`💾 Show "${saved.name}" sauvegardé !`, 'ok');
    }
  }

  async deleteCurrentSequence() {
    if (!this.seq.id) return this.app.toast('Sélectionnez d’abord un show sauvegardé', 'err');
    await fetch(`api/sequences/${encodeURIComponent(this.seq.id)}`, { method: 'DELETE' });
    this.seq.id = '';
    await this.app.loadConfig();
    this.app.toast('Show supprimé', 'ok');
  }

  async playOnServer() {
    this.stopPreview();
    this.app.stopStream();
    const speakerId = document.getElementById('seq-speaker-select')?.value || 'browser';
    const resp = await fetch('api/sequences/play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sequence: this.seq, speakerId }),
    });
    if (resp.ok) {
      this.app.serverRunning = true;
      this.app._updateStreamButton();
      if (speakerId === 'browser' && this.seq.audioFile) {
        this._audioEl.currentTime = 0;
        this._audioEl.play().catch(() => {});
      }
      const spMsg = speakerId !== 'browser' && this.seq.audioFile ? ' + musique sur enceinte' : '';
      this.app.toast(`🟢 Show "${this.seq.name}" lancé sur le serveur${spMsg} !`, 'ok');
    }
  }

  _syncBrowserAudio(tSec, forceSeek = false) {
    const clips = this.seq.audioClips || [];
    const active = clips.find((c) => tSec >= c.startSec && tSec < c.startSec + c.durationSec);
    if (!active) {
      if (!this._audioEl.paused) this._audioEl.pause();
      return;
    }
    const localPos = Math.max(0, (active.trimStartSec || 0) + (tSec - active.startSec));
    if (this._activeAudioFile !== active.file) {
      this._activeAudioFile = active.file;
      this._audioEl.src = `api/audio/${encodeURIComponent(active.file)}`;
      try { this._audioEl.currentTime = localPos; } catch {}
      this._audioEl.play().catch(() => {});
    } else if (forceSeek || Math.abs((this._audioEl.currentTime || 0) - localPos) > 0.65) {
      try { this._audioEl.currentTime = localPos; } catch {}
      if (this._audioEl.paused) this._audioEl.play().catch(() => {});
    }
  }

  togglePreview() {
    if (this.playing) {
      this.playing = false;
      this._audioEl.pause();
      const btn = document.getElementById('btn-seq-play');
      if (btn) btn.textContent = '▶ Lire Aperçu';
      return;
    }
    this.playing = true;
    this._lastRaf = performance.now();
    const btn = document.getElementById('btn-seq-play');
    if (btn) btn.textContent = '⏸ Pause';

    const speakerId = document.getElementById('seq-speaker-select')?.value || 'browser';
    const clips = this.seq.audioClips || [];
    if (clips.length > 0) {
      if (speakerId === 'browser') {
        this._syncBrowserAudio(this.playTime, true);
      } else {
        const cur = clips.find((c) => this.playTime >= c.startSec && this.playTime < c.startSec + c.durationSec) || clips[0];
        fetch('api/speakers/play', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ speakerId, audioFile: cur.file }),
        }).catch(() => {});
      }
    }
    requestAnimationFrame((now) => this._tickPreview(now));
  }

  stopPreview() {
    this.playing = false;
    this.playTime = 0;
    this._audioEl.pause();
    try { this._audioEl.currentTime = 0; } catch {}
    const btn = document.getElementById('btn-seq-play');
    if (btn) btn.textContent = '▶ Lire Aperçu';
    this._updatePlayhead();
    this.renderStage(0);
  }

  _tickPreview(now) {
    if (!this.playing) return;
    const dt = Math.min(0.1, (now - this._lastRaf) / 1000);
    this._lastRaf = now;

    const speakerId = document.getElementById('seq-speaker-select')?.value || 'browser';
    const clips = this.seq.audioClips || [];
    // Lock playhead directly to the browser <audio> clock when playing locally -> ZERO drift!
    if (speakerId === 'browser' && clips.length > 0 && !this._audioEl.paused && this._activeAudioFile) {
      const activeClip = clips.find((c) => c.file === this._activeAudioFile && this.playTime >= c.startSec - 0.2 && this.playTime <= c.startSec + c.durationSec + 0.5);
      if (activeClip) {
        this.playTime = activeClip.startSec + Math.max(0, (this._audioEl.currentTime || 0) - (activeClip.trimStartSec || 0));
      } else {
        this.playTime += dt;
      }
    } else {
      this.playTime += dt;
    }

    if (this.playTime >= this.seq.durationSec) {
      if (this.seq.loop) {
        this.playTime = 0;
      } else {
        this.stopPreview();
        return;
      }
    }
    if (speakerId === 'browser' && clips.length > 0) {
      this._syncBrowserAudio(this.playTime, false);
    }
    this._updatePlayhead();
    this.renderStage(this.playTime);
    requestAnimationFrame((t) => this._tickPreview(t));
  }

  _getSelectedClip() {
    if (!this.selected) return null;
    return this.seq.tracks[this.selected.trackIdx]?.clips?.[this.selected.clipIdx] || null;
  }

  _syncInspector() {
    const c = this._getSelectedClip();
    if (!c) return;
    document.getElementById('seq-clip-effect').value = c.effect || 'bars';
    const animEl = document.getElementById('seq-clip-anim');
    if (animEl) animEl.value = c.animationId || '';
    const charEl = document.getElementById('seq-clip-char');
    if (charEl) charEl.value = c.character || 'tree';
    document.getElementById('seq-clip-text').value = c.text || '';
    document.getElementById('seq-clip-start').value = String(c.startSec ?? 0);
    document.getElementById('seq-clip-end').value = String(c.endSec ?? 5);
    document.getElementById('seq-clip-c1').value = c.color1 || '#7c6cff';
    document.getElementById('seq-clip-c2').value = c.color2 || '#22d3ee';
    document.getElementById('seq-clip-speed').value = String(c.speed ?? 1);
    document.getElementById('seq-clip-fin').value = String(c.fadeIn ?? 0.5);
    document.getElementById('seq-clip-fout').value = String(c.fadeOut ?? 0.5);
  }

  renderTimeline() {
    if (!this.tracksEl || !this.rulerEl) return;
    const pps = this.pxPerSec;
    const totalW = Math.max(640, Math.round(this.seq.durationSec * pps));

    // Dynamic ruler tick spacing based on zoom
    const tickStep = pps < 10 ? 15 : (pps < 18 ? 10 : (pps < 35 ? 5 : 2));
    this.rulerEl.style.width = `${totalW}px`;
    let rulerHTML = '';
    for (let s = 0; s <= this.seq.durationSec; s += tickStep) {
      const mm = Math.floor(s / 60), ss = s % 60;
      const lbl = mm > 0 ? `${mm}:${String(ss).padStart(2, '0')}` : `${s}s`;
      rulerHTML += `<span style="position:absolute;left:${Math.round(s * pps)}px;top:4px;border-left:1px solid var(--border);padding-left:3px;">${lbl}</span>`;
    }
    rulerHTML += `<div class="seq-playhead" data-ph="1" style="left:${Math.round(this.playTime * pps)}px;"></div>`;
    this.rulerEl.innerHTML = rulerHTML;

    // Interactive Audio Lane (draggable, left/right trimmable clips with live waveform!)
    if (this.audioLaneEl) {
      this.audioLaneEl.style.width = `${totalW}px`;
      const aClips = this.seq.audioClips || [];
      const colors = ['#7c6cff', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];
      this.audioLaneEl.innerHTML = aClips.map((ac, ci) => {
        const left = Math.round(ac.startSec * pps);
        const width = Math.max(24, Math.round(ac.durationSec * pps));
        const col = colors[ci % colors.length];
        const selCls = this.selectedAudioIdx === ci ? 'selected' : '';
        return `
          <div class="seq-audio-clip ${selCls}" data-aci="${ci}" style="left:${left}px;width:${width}px;background:${col}cc;">
            <div class="seq-handle seq-handle-l" data-ahandle="l" title="Rogner le début"></div>
            <canvas data-ac-wave="${ci}" width="${Math.min(1200, Math.max(80, width))}" height="44" style="width:100%;height:44px;"></canvas>
            <div class="seq-audio-clip-label">🎵 ${ac.name} (${Math.round(ac.durationSec)}s)</div>
            <div class="seq-handle seq-handle-r" data-ahandle="r" title="Rogner la fin"></div>
          </div>
        `;
      }).join('') + `<div class="seq-playhead" data-ph="1" style="left:${Math.round(this.playTime * pps)}px;"></div>`;

      // Draw each audio clip's trimmed waveform
      aClips.forEach((ac, ci) => {
        const cv = this.audioLaneEl.querySelector(`canvas[data-ac-wave="${ci}"]`);
        const peaks = this._wavePeaksMap.get(ac.file);
        if (!cv || !peaks) return;
        const wctx = cv.getContext('2d');
        const origDur = Math.max(1, ac.origDurationSec || ac.durationSec);
        const startRatio = Math.max(0, Math.min(0.99, (ac.trimStartSec || 0) / origDur));
        const endRatio = Math.max(startRatio + 0.01, Math.min(1, ((ac.trimStartSec || 0) + ac.durationSec) / origDur));
        const i0 = Math.floor(startRatio * peaks.length);
        const i1 = Math.max(i0 + 1, Math.floor(endRatio * peaks.length));
        const sliceLen = i1 - i0;
        wctx.clearRect(0, 0, cv.width, cv.height);
        const midY = cv.height / 2;
        const barW = cv.width / sliceLen;
        // Subtle center axis
        wctx.fillStyle = 'rgba(255,255,255,0.18)';
        wctx.fillRect(0, midY - 0.5, cv.width, 1);
        for (let i = 0; i < sliceLen; i++) {
          const amp = Math.max(1.5, peaks[i0 + i] * (cv.height * 0.44));
          const x = i * barW;
          const w = Math.max(1, barW - 0.6);
          wctx.fillStyle = 'rgba(255,255,255,0.68)';
          wctx.fillRect(x, midY - amp, w, amp);
          wctx.fillStyle = 'rgba(255,255,255,0.38)';
          wctx.fillRect(x, midY, w, amp);
        }
      });

      // Drag & Resize handles on Audio Clips
      this.audioLaneEl.querySelectorAll('.seq-audio-clip').forEach((el) => {
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          const ci = Number(el.dataset.aci);
          this.selectedAudioIdx = ci;
          this.selected = null;
          this.audioLaneEl.querySelectorAll('.seq-audio-clip').forEach((x) => x.classList.remove('selected'));
          this.tracksEl.querySelectorAll('.seq-clip').forEach((x) => x.classList.remove('selected'));
          el.classList.add('selected');

          const ac = this.seq.audioClips[ci];
          const handle = e.target.dataset?.ahandle || 'move';
          const startX = e.clientX;
          const origStart = ac.startSec;
          const origDur = ac.durationSec;
          const origTrim = ac.trimStartSec || 0;
          const maxFileDur = ac.origDurationSec || (origTrim + origDur);

          const onMove = (ev) => {
            const dxSec = (ev.clientX - startX) / this.pxPerSec;
            if (handle === 'move') {
              ac.startSec = Math.max(0, this._snap(origStart + dxSec));
              el.style.left = `${Math.round(ac.startSec * this.pxPerSec)}px`;
            } else if (handle === 'r') {
              const maxDur = Math.max(1, maxFileDur - origTrim);
              ac.durationSec = Math.max(1, Math.min(maxDur, this._snap(origDur + dxSec)));
              el.style.width = `${Math.max(24, Math.round(ac.durationSec * this.pxPerSec))}px`;
            } else if (handle === 'l') {
              const delta = Math.max(-origTrim, Math.min(origDur - 1, this._snap(dxSec)));
              if (origStart + delta >= 0) {
                ac.startSec = Math.round((origStart + delta) * 10) / 10;
                ac.trimStartSec = Math.round((origTrim + delta) * 10) / 10;
                ac.durationSec = Math.round((origDur - delta) * 10) / 10;
                el.style.left = `${Math.round(ac.startSec * this.pxPerSec)}px`;
                el.style.width = `${Math.max(24, Math.round(ac.durationSec * this.pxPerSec))}px`;
              }
            }
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            this._syncTotalDurationFromClips();
            this._renderAudioChips();
            this.renderTimeline();
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      });
    }

    // Track rows (with Left & Right resize handles on every LED effect clip!)
    this.tracksEl.innerHTML = this.seq.tracks.map((tr, ti) => `
      <div class="seq-track-row">
        <div class="seq-track-head">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${tr.name}">${tr.name}</span>
          <button type="button" class="btn btn-soft btn-sm" style="padding:2px 6px;font-size:11px;" data-add-clip="${ti}">+ Effet</button>
        </div>
        <div class="seq-track-lane" data-lane="${ti}" style="width:${totalW}px;">
          ${tr.clips.map((c, ci) => {
            const left = Math.round(c.startSec * pps);
            const width = Math.max(22, Math.round((c.endSec - c.startSec) * pps));
            const isSel = this.selected && this.selected.trackIdx === ti && this.selected.clipIdx === ci;
            const label = (c.effect === 'singing' || c.effect === 'singing-prop' || c.effect === 'text') && c.text
              ? `${FX_LABELS[c.effect] || c.effect} : ${c.text}`
              : (FX_LABELS[c.effect] || c.effect);
            return `
              <div class="seq-clip ${isSel ? 'selected' : ''}" data-ti="${ti}" data-ci="${ci}" style="left:${left}px;width:${width}px;background:linear-gradient(90deg,${c.color1 || '#7c6cff'},${c.color2 || '#22d3ee'});" title="${label}">
                <div class="seq-handle seq-handle-l" data-chandle="l"></div>
                <span style="padding:0 6px;overflow:hidden;text-overflow:ellipsis;">${label}</span>
                <div class="seq-handle seq-handle-r" data-chandle="r"></div>
              </div>
            `;
          }).join('')}
          <div class="seq-playhead" data-ph="1" style="left:${Math.round(this.playTime * pps)}px;"></div>
        </div>
      </div>
    `).join('');

    this.tracksEl.querySelectorAll('[data-add-clip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ti = Number(btn.dataset.addClip);
        const tr = this.seq.tracks[ti];
        const start = Math.min(this.seq.durationSec - 2, Math.round(this.playTime * 2) / 2);
        const end = Math.min(this.seq.durationSec, start + 5);
        tr.clips.push({
          id: `c-${Date.now()}`,
          effect: 'bars',
          startSec: start,
          endSec: end,
          color1: '#7c6cff',
          color2: '#22d3ee',
          speed: 1.0,
          fadeIn: 0.4,
          fadeOut: 0.4,
          text: '',
        });
        this.selected = { trackIdx: ti, clipIdx: tr.clips.length - 1 };
        this.selectedAudioIdx = -1;
        this._syncInspector();
        this.renderTimeline();
        this.renderStage(this.playTime);
      });
    });

    // Click, Drag & Left/Right Resize LED effect clips
    this.tracksEl.querySelectorAll('.seq-clip').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const ti = Number(el.dataset.ti);
        const ci = Number(el.dataset.ci);
        this.selected = { trackIdx: ti, clipIdx: ci };
        this.selectedAudioIdx = -1;
        this._syncInspector();
        this.tracksEl.querySelectorAll('.seq-clip').forEach((c) => c.classList.remove('selected'));
        this.audioLaneEl?.querySelectorAll('.seq-audio-clip').forEach((c) => c.classList.remove('selected'));
        el.classList.add('selected');

        const clip = this.seq.tracks[ti].clips[ci];
        const handle = e.target.dataset?.chandle || 'move';
        const dur = clip.endSec - clip.startSec;
        const startX = e.clientX;
        const origStart = clip.startSec;
        const origEnd = clip.endSec;

        const onMove = (ev) => {
          const dx = (ev.clientX - startX) / this.pxPerSec;
          if (handle === 'move') {
            const ns = Math.max(0, Math.min(this.seq.durationSec - dur, this._snap(origStart + dx)));
            clip.startSec = ns;
            clip.endSec = Math.round((ns + dur) * 10) / 10;
            el.style.left = `${Math.round(ns * this.pxPerSec)}px`;
          } else if (handle === 'r') {
            clip.endSec = Math.max(clip.startSec + 0.5, Math.min(this.seq.durationSec, this._snap(origEnd + dx)));
            el.style.width = `${Math.max(22, Math.round((clip.endSec - clip.startSec) * this.pxPerSec))}px`;
          } else if (handle === 'l') {
            clip.startSec = Math.max(0, Math.min(clip.endSec - 0.5, this._snap(origStart + dx)));
            el.style.left = `${Math.round(clip.startSec * this.pxPerSec)}px`;
            el.style.width = `${Math.max(22, Math.round((clip.endSec - clip.startSec) * this.pxPerSec))}px`;
          }
          this._syncInspector();
          this.renderStage(this.playTime);
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          this._bakeMouthTrackForClip(clip);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    });
  }

  _updatePlayhead() {
    const tc = document.getElementById('seq-timecode');
    if (tc) {
      const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
      tc.textContent = `${fmt(this.playTime)} / ${fmt(this.seq.durationSec)}`;
    }
    const px = `${Math.round(this.playTime * this.pxPerSec)}px`;
    document.querySelectorAll('.seq-playhead[data-ph="1"]').forEach((ph) => { ph.style.left = px; });
  }

  _waveLevelAt(tSec) {
    const aClips = this.seq.audioClips || [];
    const ac = aClips.find((c) => tSec >= c.startSec && tSec < c.startSec + c.durationSec);
    if (!ac) return -1;
    const peaks = this._wavePeaksMap.get(ac.file);
    if (!peaks || peaks.length === 0) return -1;
    const origDur = Math.max(1, Number(ac.origDurationSec || ac.durationSec) || 30);
    const localT = (ac.trimStartSec || 0) + (tSec - ac.startSec);
    const idx = Math.max(0, Math.min(peaks.length - 1, Math.floor((localT / origDur) * peaks.length)));
    return peaks[idx];
  }

  renderStage(tSec) {
    if (!this.stageCtx || !this.stageCanvas) return;
    const ctx = this.stageCtx;
    const cw = this.stageCanvas.width, ch = this.stageCanvas.height;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, cw, ch);
    if (this._stageBgImg) {
      ctx.globalAlpha = 0.45;
      ctx.drawImage(this._stageBgImg, 0, 0, cw, ch);
      ctx.globalAlpha = 1.0;
    }

    const tracks = this.seq.tracks;
    if (tracks.length === 0) return;
    const pad = 16;
    const boxW = Math.floor((cw - pad * (tracks.length + 1)) / tracks.length);
    const boxH = ch - 46;

    const devs = this.app.config?.devices || [];
    const waveLvl = this._waveLevelAt(tSec);
    tracks.forEach((tr, idx) => {
      const bx = pad + idx * (boxW + pad);
      const by = 14;
      const dev = devs.find((d) => d.id === tr.targetId);
      const dtype = this.app.devices ? this.app.devices.resolveDeviceType(dev) : (dev?.height === 1 ? 'strip' : 'matrix');
      const customMap = (dev && Array.isArray(dev.customMap) && dev.customMap.length >= 4) ? dev.customMap : null;

      ctx.fillStyle = 'rgba(2,6,23,0.82)';
      ctx.strokeStyle = 'rgba(148,163,184,0.35)';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      const active = tr.clips.find((c) => tSec >= c.startSec && tSec <= c.endSec);
      const hasLight = Boolean(active && active.effect !== 'blackout');
      const localT = hasLight ? (tSec - active.startSec) * (active.speed || 1) : 0;
      const clipDur = hasLight ? Math.max(0.05, active.endSec - active.startSec) : 1;
      let alpha = 1;
      if (hasLight) {
        if (active.fadeIn > 0 && (tSec - active.startSec) < active.fadeIn) alpha = Math.min(alpha, (tSec - active.startSec) / active.fadeIn);
        if (active.fadeOut > 0 && (clipDur - (tSec - active.startSec)) < active.fadeOut) alpha = Math.min(alpha, (clipDur - (tSec - active.startSec)) / active.fadeOut);
      }
      const c1 = hasLight ? hexToRGB(active.color1 || '#7c6cff') : [0, 0, 0];
      const c2 = hasLight ? hexToRGB(active.color2 || '#22d3ee') : [0, 0, 0];

      const drawStageLed = (cx, cy, rad, r, g, b, lit) => {
        if (lit && (r + g + b) >= 18) {
          ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
          ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(148,163,184,0.52)';
          ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(226,232,240,0.42)';
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      };

      if (customMap) {
        // Real physical shape preview (Christmas tree, facade, heart, camera-mapped string)
        const nPts = Math.floor(customMap.length / 2);
        const step = Math.max(1, Math.floor(nPts / 120));
        for (let i = 0; i < nPts; i += step) {
          const nx = customMap[i * 2] / 1000;
          const ny = customMap[i * 2 + 1] / 1000;
          let r = 0, g = 0, b = 0;
          if (hasLight) {
            [r, g, b] = sampleEffectRGB(active.effect, nx * 15, ny * 15, 16, 16, localT, c1, c2, active, waveLvl);
            r *= alpha; g *= alpha; b *= alpha;
          }
          drawStageLed(bx + 8 + nx * (boxW - 16), by + 8 + ny * (boxH - 16), 3.2, r, g, b, hasLight);
        }
      } else if (dtype === 'strip') {
        // 1D LED Strip horizontal rail preview!
        const count = 24;
        const railY = by + boxH / 2;
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(bx + 10, railY); ctx.lineTo(bx + boxW - 10, railY); ctx.stroke();
        ctx.lineWidth = 1;
        for (let i = 0; i < count; i++) {
          let r = 0, g = 0, b = 0;
          if (hasLight) {
            [r, g, b] = sampleEffectRGB(active.effect, i, 0, count, 1, localT, c1, c2, active, waveLvl);
            r *= alpha; g *= alpha; b *= alpha;
          }
          const px = bx + 12 + (i / (count - 1)) * (boxW - 24);
          drawStageLed(px, railY, Math.max(2.6, (boxW - 24) / (count * 2.5)), r, g, b, hasLight);
        }
      } else if (dtype === 'string') {
        // Draped LED garland / string preview!
        const count = 24;
        ctx.strokeStyle = 'rgba(148,163,184,0.32)';
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const u = i / (count - 1);
          const px = bx + 12 + u * (boxW - 24);
          const py = by + 26 + Math.abs(Math.sin(u * Math.PI * 3)) * (boxH - 52);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        for (let i = 0; i < count; i++) {
          const u = i / (count - 1);
          const px = bx + 12 + u * (boxW - 24);
          const py = by + 26 + Math.abs(Math.sin(u * Math.PI * 3)) * (boxH - 52);
          let r = 0, g = 0, b = 0;
          if (hasLight) {
            [r, g, b] = sampleEffectRGB(active.effect, u * 15, (py - by) / boxH * 15, 16, 16, localT, c1, c2, active, waveLvl);
            r *= alpha; g *= alpha; b *= alpha;
          }
          drawStageLed(px, py, 3.6, r, g, b, hasLight);
        }
      } else {
        // 2D Matrix grid preview (16x16 so Singing Faces & detailed effects are crisp!)
        const cols = 16, rows = 16;
        const cellW = boxW / cols, cellH = boxH / rows;
        const rad = Math.min(cellW, cellH) * 0.36;
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            let r = 0, g = 0, b = 0;
            if (hasLight) {
              [r, g, b] = sampleEffectRGB(active.effect, x, y, cols, rows, localT, c1, c2, active, waveLvl);
              r *= alpha; g *= alpha; b *= alpha;
            }
            drawStageLed(bx + (x + 0.5) * cellW, by + (y + 0.5) * cellH, rad, r, g, b, hasLight);
          }
        }
      }

      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(tr.name.slice(0, 18), bx + 4, by + boxH + 16);
    });
  }
}

function hexToRGB(hex) {
  const h = (hex || '#7c6cff').replace('#', '');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}

function hsvRGB(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  let r, g, b;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break; case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break; case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break; default: r = v; g = p; b = q; break;
  }
  return [r * 255, g * 255, b * 255];
}

function phonemeForChar(ch) {
  if (' .,;:-MBPmbp'.includes(ch)) return 0;
  if ('EÉÈÊIYeéèêiy'.includes(ch)) return 1;
  if ('OÔUÛÙWoôuûùw'.includes(ch)) return 2;
  if ('AÀÂaàâ!'.includes(ch)) return 4;
  return 3;
}

const _syllableCache = new Map();
const _VOWELS_RE = /[aàâeéèêiîïoôuûùy]/;

function buildSyllableTimelineJS(text) {
  const key = String(text || '').toLowerCase().trim();
  if (_syllableCache.has(key)) return _syllableCache.get(key);
  const segs = [];
  for (let i = 0; i < key.length;) {
    const ch = key[i];
    if (ch === "'" || ch === '’' || ch === '"' || ch === 'h') { i++; continue; }
    if (',;:.!?-'.includes(ch)) { segs.push({ mouth: 0, w: 1.5 }); i++; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      segs.push({ mouth: 0, w: 0.75 });
      while (i < key.length && (key[i] === ' ' || key[i] === '\t')) i++;
      continue;
    }
    if (ch === 'm' || ch === 'b' || ch === 'p') { segs.push({ mouth: 0, w: 0.45 }); i++; continue; }
    if (_VOWELS_RE.test(ch)) {
      let j = i, hasO = false, hasA = false;
      while (j < key.length && _VOWELS_RE.test(key[j])) {
        if ('oôuûù'.includes(key[j])) hasO = true;
        else if ('aàâ'.includes(key[j])) hasA = true;
        j++;
      }
      if (j - i === 1 && ch === 'e' && i > 0 && !_VOWELS_RE.test(key[i - 1]) && (j === key.length || ' ,.'.includes(key[j]))) {
        i = j; continue;
      }
      if (hasA && !hasO) segs.push({ mouth: 4, w: 3.0 });
      else if (hasO) segs.push({ mouth: 2, w: 2.8 });
      else segs.push({ mouth: 1, w: 2.6 });
      i = j; continue;
    }
    let j = i;
    while (j < key.length && !_VOWELS_RE.test(key[j]) && !" mbp'’\",.!?".includes(key[j])) j++;
    segs.push({ mouth: 3, w: 0.55 });
    i = Math.max(i + 1, j);
  }
  const totalW = segs.reduce((a, s) => a + s.w, 0);
  const res = { segs, totalW };
  if (_syllableCache.size > 200) _syllableCache.clear();
  _syllableCache.set(key, res);
  return res;
}

function syllableMouthAtJS(text, progress, waveLvl = -1) {
  if (progress < 0 || progress >= 0.93) return 0;
  // Acoustic silence gating: close mouth cleanly when audio track is quiet!
  if (waveLvl >= 0 && waveLvl < 0.14) return 0;
  const { segs, totalW } = buildSyllableTimelineJS(text);
  if (!segs.length || totalW <= 0) return 0;
  const target = (progress / 0.93) * totalW;
  let acc = 0, mouth = 0;
  for (const s of segs) {
    acc += s.w;
    if (target <= acc) { mouth = s.mouth; break; }
  }
  // Boost mouth opening slightly on loud chorus peaks!
  if (waveLvl > 0.72 && mouth === 3) mouth = 4;
  return mouth;
}

function sampleSingingFaceRGB(x, y, w, h, t, c1, c2, clip, waveLvl = -1) {
  const txt = (clip && clip.text) ? clip.text : 'LA LA LA !';
  const clipDur = clip ? Math.max(0.2, (clip.endSec || 5) - (clip.startSec || 0)) : 4;
  let mouth = 0;
  if (clip && typeof clip.mouthTrack === 'string' && clip.mouthTrack.length > 0) {
    const idx = Math.floor(Math.max(0, t) * 16);
    mouth = (idx >= 0 && idx < clip.mouthTrack.length) ? (Number(clip.mouthTrack[idx]) || 0) : 0;
  } else {
    const progress = Math.max(0, t) / clipDur;
    mouth = syllableMouthAtJS(txt, progress, waveLvl);
  }
  const blink = (t % 3.6) > 3.44;
  const char = (clip && clip.character) ? clip.character : 'tree';

  if (h === 1) {
    const cx = (w - 1) / 2;
    const half = (mouth / 4) * (w * 0.44);
    if (mouth > 0 && Math.abs(x - cx) <= half) return c2;
    return [c1[0] * 0.25, c1[1] * 0.25, c1[2] * 0.25];
  }

  const cx = (w - 1) / 2;
  const nx = (x - cx) / Math.max(1, w * 0.5);
  const ny = y / Math.max(1, h - 1);

  // 1. Eyes (white / yellow / cyan)
  const eyeY = Math.round(h * 0.40);
  const eyeOffX = Math.max(2, Math.round(w * 0.20));
  const lx = Math.round(cx) - eyeOffX, rx = Math.round(cx) + eyeOffX;
  const eyeR = Math.max(1, Math.floor(Math.min(w, h) / 12));
  for (const ex of [lx, rx]) {
    if (blink) {
      if (y === eyeY && Math.abs(x - ex) <= eyeR) return [255, 255, 255];
    } else if ((x - ex) * (x - ex) + (y - eyeY) * (y - eyeY) <= eyeR * eyeR) {
      return char === 'pumpkin' ? [250, 225, 45] : (char === 'snowman' ? [56, 189, 248] : [255, 255, 255]);
    }
  }

  // 2. 5-shape animated singing mouth (lip-synced to lyrics!)
  const mouthY = Math.round(h * 0.68);
  const mw = Math.max(2, Math.round(w * 0.26));
  const mh = Math.max(1, Math.round(h * 0.14));
  const dx = x - Math.round(cx);
  const dy = y - mouthY;
  if (mouth === 0 && dy === 0 && Math.abs(dx) <= mw - 1) return c2;
  if (mouth === 1 && Math.abs(dx) <= mw && dy === (Math.abs(dx) >= mw - 0.5 ? -1 : 0)) return c2;
  if (mouth === 2) {
    const rad = Math.max(1.2, mh * 0.95);
    const d = Math.hypot(dx, dy);
    if (d <= rad + 0.4 && d >= rad - 0.95) return c2;
  }
  if (mouth === 3) {
    const rxM = mw * 0.85, ryM = Math.max(1.2, mh * 0.95);
    const ev = (dx * dx) / (rxM * rxM) + (dy * dy) / (ryM * ryM);
    if (ev <= 1.15 && ev >= 0.35) return c2;
  }
  if (mouth === 4) {
    const rxM = mw * 1.05, ryM = Math.max(1.8, mh * 1.35);
    const ev = (dx * dx) / (rxM * rxM) + (dy * dy) / (ryM * ryM);
    if (ev <= 1.1) return ev >= 0.55 ? c2 : [c2[0] * 0.5, c2[1] * 0.5, c2[2] * 0.5];
  }

  // 3. Character silhouette (Tree / Bulb / Snowman / Pumpkin)
  if (char === 'bulb') {
    if (ny <= 0.76) {
      const dist = Math.hypot(nx, (ny - 0.38) / 0.42);
      if (dist <= 0.92) return dist >= 0.72 ? c1 : [c1[0] * 0.2, c1[1] * 0.2, c1[2] * 0.2];
    } else if (Math.abs(nx) < 0.36) {
      return [140, 145, 160];
    }
    return [8, 12, 20];
  }
  if (char === 'snowman') {
    if (ny < 0.18 && Math.abs(nx) < 0.42) return [50, 65, 110];
    if (ny >= 0.18 && ny < 0.24 && Math.abs(nx) < 0.62) return [220, 45, 55];
    const dist = Math.hypot(nx, (ny - 0.60) / 0.42);
    if (dist <= 0.92) return dist >= 0.74 ? c1 : [c1[0] * 0.18, c1[1] * 0.18, c1[2] * 0.18];
    return [8, 12, 20];
  }
  if (char === 'pumpkin') {
    if (ny < 0.16 && Math.abs(nx) < 0.14) return [34, 197, 94];
    const dist = Math.hypot(nx * 0.95, (ny - 0.56) / 0.44);
    if (dist <= 0.94) return dist >= 0.75 ? c1 : [c1[0] * 0.2, c1[1] * 0.2, c1[2] * 0.2];
    return [8, 12, 20];
  }
  // Default: Singing Christmas Tree (star + green outline + trunk)
  if (ny < 0.14 && Math.abs(nx) < 0.16) return [250, 204, 21];
  if (ny >= 0.14 && ny <= 0.86) {
    const halfW = 0.12 + (ny - 0.14) * 1.12;
    if (Math.abs(nx) <= halfW) {
      const edge = Math.abs(nx) > halfW - 0.22 || ny > 0.80;
      return edge ? c1 : [c1[0] * 0.18, c1[1] * 0.18, c1[2] * 0.18];
    }
  } else if (ny > 0.86 && Math.abs(nx) < 0.18) {
    return [130, 75, 30];
  }
  return [8, 12, 20];
}

function sampleEffectRGB(fx, x, y, w, h, t, c1, c2, clip = null, waveLvl = -1) {
  if (fx === 'singing' || fx === 'singing-prop') {
    return sampleSingingFaceRGB(x, y, w, h, t, c1, c2, clip, waveLvl);
  }
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  if (fx === 'solid') return c1;
  if (fx === 'strobe') return Math.floor(t * 10) % 2 === 0 ? c1 : [0, 0, 0];
  if (fx === 'bars') {
    const coord = h === 1 ? (x / Math.max(2, w / 8) + t * 3.0) : (y / 3 + t * 2.5);
    return Math.floor(coord) % 2 === 0 ? c1 : c2;
  }
  if (fx === 'pinwheel') {
    const m = h === 1
      ? (Math.sin((Math.abs(x - cx) / Math.max(1, w * 0.5)) * 8 - t * 4.5) + 1) * 0.5
      : (Math.sin((Math.atan2(y - cy, x - cx) + t * 2.8) * 4) + 1) * 0.5;
    return [c1[0] * (1 - m) + c2[0] * m, c1[1] * (1 - m) + c2[1] * m, c1[2] * (1 - m) + c2[2] * m];
  }
  if (fx === 'spiral') {
    const m = (Math.sin(Math.hypot(x - cx, y - cy) * 0.7 - Math.atan2(y - cy, x - cx) * 2 - t * 4) + 1) * 0.5;
    return [c1[0] * (1 - m) + c2[0] * m, c1[1] * (1 - m) + c2[1] * m, c1[2] * (1 - m) + c2[2] * m];
  }
  if (fx === 'butterfly') {
    const nx = x / w, ny = y / h;
    const n = Math.sin((nx * nx - ny * ny) * 6 + t * 2.2) + Math.cos(nx * ny * 8 - t * 1.8);
    return hsvRGB(Math.abs(n * 0.25 + t * 0.12) % 1, 0.95, 1);
  }
  if (fx === 'meteors') {
    if (h === 1) {
      const tail = Math.max(4, w * 0.16);
      const head = (t * Math.max(10, w * 0.45)) % (w + tail);
      const d = head - x;
      if (d >= 0 && d < tail) { const k = 1 - d / tail; return [c1[0] * k, c1[1] * k, c1[2] * k]; }
      return [0, 0, 0];
    }
    const ph = (t * 6 + ((x * 37) % 19) * 0.7) % (h + 6);
    const d = ph - y;
    if (d >= 0 && d < 4.5) { const k = 1 - d / 4.5; return [c1[0] * k, c1[1] * k, c1[2] * k]; }
    return [0, 0, 0];
  }
  if (fx === 'fire') {
    const heat = h === 1
      ? Math.max(0, Math.min(1, 0.45 + 0.35 * Math.sin(x * 0.45 + t * 6.5) + 0.25 * Math.cos(x * 1.1 - t * 9.2)))
      : Math.max(0, Math.min(1, (1 - y / Math.max(1, h - 1)) * 0.85 + (0.5 + 0.5 * Math.sin(x * 1.3 + t * 7) * Math.cos(y * 0.9 - t * 9)) * 0.35 - 0.15));
    return [Math.min(255, heat * 320), Math.max(0, (heat - 0.35) * 280), Math.max(0, (heat - 0.78) * 260)];
  }
  if (fx === 'waves') {
    if (h === 1) {
      const k = 0.5 + 0.5 * Math.sin(x * 0.35 - t * 5.0);
      return [c1[0] * k + c2[0] * (1 - k), c1[1] * k + c2[1] * (1 - k), c1[2] * k + c2[2] * (1 - k)];
    }
    const wp = cy + Math.sin(x * 0.55 + t * 4.5) * (h * 0.32);
    const k = Math.max(0, 1 - Math.abs(y - wp) / Math.max(1.5, h * 0.22));
    return [c1[0] * k + c2[0] * (1 - k) * 0.25, c1[1] * k + c2[1] * (1 - k) * 0.25, c1[2] * k + c2[2] * (1 - k) * 0.25];
  }
  if (fx === 'gradient') {
    const m = 0.5 - 0.5 * Math.cos(((x / w + t * 0.25) % 1) * Math.PI * 2);
    return [c1[0] * (1 - m) + c2[0] * m, c1[1] * (1 - m) + c2[1] * m, c1[2] * (1 - m) + c2[2] * m];
  }
  return hsvRGB(((x + y) / (w + h) + t * 0.35) % 1, 0.95, 1);
}
