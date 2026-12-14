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
  blackout: '⬛ Blackout',
};

const PX_PER_SEC = 30;

export class SequencerPro {
  constructor(app) {
    this.app = app;
    this.stageCanvas = document.getElementById('seq-stage-canvas');
    this.stageCtx = this.stageCanvas?.getContext('2d');
    this.waveCanvas = document.getElementById('seq-wave-canvas');
    this.waveCtx = this.waveCanvas?.getContext('2d');
    this.rulerEl = document.getElementById('seq-ruler');
    this.tracksEl = document.getElementById('seq-tracks');

    this.seq = {
      id: '',
      name: 'Mon Show LED',
      durationSec: 30,
      bpm: 120,
      loop: true,
      audioFile: '',
      audioName: '',
      audioOffsetMs: 0,
      tracks: [],
    };
    this.selected = null; // { trackIdx, clipIdx }
    this.playing = false;
    this.playTime = 0;
    this._lastRaf = 0;
    this._audioEl = new Audio();
    this._audioEl.crossOrigin = 'anonymous';
    this._wavePeaks = null;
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
      this.seq.durationSec = Math.max(5, Math.min(600, Number(e.target.value) || 30));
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

    // Audio Upload (MP3/WAV/OGG -> stored on Go server for HA/DLNA & decoded locally for Waveform!)
    const audioIn = document.getElementById('seq-audio-file');
    document.getElementById('btn-seq-upload-audio')?.addEventListener('click', () => audioIn?.click());
    audioIn?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      audioIn.value = '';
      await this.uploadAudio(file);
    });
    document.getElementById('btn-seq-auto-lyrics')?.addEventListener('click', () => this.fetchSyncedLyrics(false));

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
    ['seq-clip-effect', 'seq-clip-text', 'seq-clip-start', 'seq-clip-end', 'seq-clip-c1', 'seq-clip-c2', 'seq-clip-speed', 'seq-clip-fin', 'seq-clip-fout']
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

    // Click on ruler or waveform to scrub playhead
    const scrub = (e, el) => {
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, e.clientX - rect.left);
      this.playTime = Math.min(this.seq.durationSec, x / PX_PER_SEC);
      if (this._audioEl.src) {
        try { this._audioEl.currentTime = this.playTime; } catch {}
      }
      this._updatePlayhead();
      this.renderStage(this.playTime);
    };
    this.rulerEl?.addEventListener('pointerdown', (e) => scrub(e, this.rulerEl));
    this.waveCanvas?.addEventListener('pointerdown', (e) => scrub(e, this.waveCanvas));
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

  async uploadAudio(file) {
    const fd = new FormData();
    fd.append('audio', file);
    this.app.toast(`⏳ Envoi de "${file.name}" vers le serveur...`, 'ok');
    const resp = await fetch('api/audio/upload', { method: 'POST', body: fd });
    if (!resp.ok) {
      this.app.toast('Échec de l’envoi audio (max 15 Mo, MP3/WAV/OGG)', 'err');
      return;
    }
    const info = await resp.json();
    this.seq.audioFile = info.file;
    this.seq.audioName = info.name || file.name;
    const lbl = document.getElementById('seq-audio-label');
    if (lbl) lbl.textContent = `🎵 ${this.seq.audioName}`;
    this._audioEl.src = info.url;

    // Decode waveform peaks locally via Web Audio API for crisp visual alignment!
    try {
      const ab = await file.arrayBuffer();
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const buf = await ac.decodeAudioData(ab);
      this.seq.durationSec = Math.max(5, Math.min(600, Math.ceil(buf.duration)));
      const durEl = document.getElementById('seq-duration');
      if (durEl) durEl.value = String(this.seq.durationSec);
      const ch = buf.getChannelData(0);
      const bins = 400;
      const step = Math.max(1, Math.floor(ch.length / bins));
      const peaks = new Float32Array(bins);
      for (let i = 0; i < bins; i++) {
        let max = 0;
        const off = i * step;
        for (let j = 0; j < step && off + j < ch.length; j += 8) {
          const v = Math.abs(ch[off + j]);
          if (v > max) max = v;
        }
        peaks[i] = max;
      }
      this._wavePeaks = peaks;
      ac.close().catch(() => {});
    } catch {}
    this.renderTimeline();
    this.app.toast(`🎵 Piste "${this.seq.audioName}" prête (${this.seq.durationSec}s) — recherche auto des paroles...`, 'ok');
    // Automatically look up synced LRC lyrics from the cleaned filename!
    await this.fetchSyncedLyrics(true);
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

  async fetchSyncedLyrics(silentAuto = false) {
    const defaultQuery = this._cleanTitleFromFilename(this.seq.audioName || this.seq.name);
    const query = silentAuto
      ? defaultQuery
      : prompt('Titre & artiste de la chanson pour synchroniser automatiquement les paroles (LRC) :', defaultQuery);
    if (!query || !query.trim()) return;

    if (!silentAuto) this.app.toast(`🔍 Recherche des paroles synchronisées pour "${query.trim()}"...`, 'ok');
    try {
      const url = `api/lyrics/sync?q=${encodeURIComponent(query.trim())}&duration=${encodeURIComponent(this.seq.durationSec || 0)}`;
      const resp = await fetch(url);
      if (!resp.ok) {
        if (!silentAuto) this.app.toast('Aucune parole synchronisée trouvée pour ce titre — essayez "Artiste Titre".', 'err');
        return;
      }
      const data = await resp.json();
      const lines = data.lines || [];
      if (lines.length === 0) {
        if (!silentAuto) this.app.toast('Paroles trouvées sans timestamps LRC.', 'err');
        return;
      }

      if (this.seq.tracks.length === 0) this.syncTracksFromDevices(false);
      const trackIdx = this.selected ? this.selected.trackIdx : 0;
      const tr = this.seq.tracks[trackIdx];
      if (!tr) return;

      // Use physical Coro Prop effect automatically if user configured Coro LED zones, otherwise 2D Singing Face!
      const hasCoroProp = Boolean(this.app.config?.singingProp?.outline || this.app.config?.singingProp?.mouthRest);
      const fx = hasCoroProp ? 'singing-prop' : 'singing';

      // Expand sequence duration if song is longer
      const lastEnd = lines[lines.length - 1].endSec || this.seq.durationSec;
      if (lastEnd > this.seq.durationSec) {
        this.seq.durationSec = Math.min(600, Math.ceil(lastEnd + 2));
        const durEl = document.getElementById('seq-duration');
        if (durEl) durEl.value = String(this.seq.durationSec);
      }

      // Replace existing singing clips on this track with the freshly synced lyrics!
      tr.clips = tr.clips.filter((c) => c.effect !== 'singing' && c.effect !== 'singing-prop');
      lines.forEach((ln, i) => {
        tr.clips.push({
          id: `lrc-${Date.now()}-${i}`,
          effect: fx,
          startSec: Math.round(ln.startSec * 10) / 10,
          endSec: Math.round(ln.endSec * 10) / 10,
          color1: '#22c55e',
          color2: '#ff2e63',
          speed: 1.0,
          fadeIn: 0.1,
          fadeOut: 0.1,
          text: ln.text,
        });
      });

      this.selected = { trackIdx, clipIdx: Math.max(0, tr.clips.length - lines.length) };
      this._syncInspector();
      this.renderTimeline();
      this.renderStage(this.playTime);
      this.app.toast(`🎶 ${lines.length} lignes synchronisées (${data.artistName} — ${data.trackName}) ajoutées sur "${tr.name}" !`, 'ok');
    } catch {
      if (!silentAuto) this.app.toast('Erreur lors de la récupération des paroles synchronisées', 'err');
    }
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
    const lbl = document.getElementById('seq-audio-label');
    if (lbl) lbl.textContent = this.seq.audioName ? `🎵 ${this.seq.audioName}` : 'Aucune piste audio';
    if (this.seq.audioFile) this._audioEl.src = `api/audio/${encodeURIComponent(this.seq.audioFile)}`;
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
    if (this.seq.audioFile) {
      if (speakerId === 'browser') {
        try { this._audioEl.currentTime = this.playTime; } catch {}
        this._audioEl.play().catch(() => {});
      } else {
        fetch('api/speakers/play', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ speakerId, audioFile: this.seq.audioFile }),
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
    this.playTime += dt;
    if (this.playTime >= this.seq.durationSec) {
      if (this.seq.loop) {
        this.playTime = 0;
        if (this._audioEl.src && !this._audioEl.paused) {
          try { this._audioEl.currentTime = 0; } catch {}
        }
      } else {
        this.stopPreview();
        return;
      }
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
    const totalW = Math.max(640, Math.round(this.seq.durationSec * PX_PER_SEC));

    // Ruler ticks every 2s
    this.rulerEl.style.width = `${totalW}px`;
    let rulerHTML = '';
    for (let s = 0; s <= this.seq.durationSec; s += 2) {
      rulerHTML += `<span style="position:absolute;left:${s * PX_PER_SEC}px;top:4px;border-left:1px solid var(--border);padding-left:3px;">${s}s</span>`;
    }
    rulerHTML += `<div class="seq-playhead" data-ph="1" style="left:${this.playTime * PX_PER_SEC}px;"></div>`;
    this.rulerEl.innerHTML = rulerHTML;

    // Waveform canvas
    if (this.waveCanvas && this.waveCtx) {
      this.waveCanvas.width = totalW;
      this.waveCanvas.style.width = `${totalW}px`;
      const wctx = this.waveCtx;
      wctx.clearRect(0, 0, totalW, 44);
      // Beat grid lines
      const beatSec = 60 / Math.max(40, this.seq.bpm || 120);
      wctx.strokeStyle = 'rgba(124,108,255,0.16)';
      for (let t = 0; t <= this.seq.durationSec; t += beatSec) {
        const x = t * PX_PER_SEC;
        wctx.beginPath(); wctx.moveTo(x, 0); wctx.lineTo(x, 44); wctx.stroke();
      }
      if (this._wavePeaks) {
        wctx.fillStyle = '#7c6cff';
        const barW = totalW / this._wavePeaks.length;
        for (let i = 0; i < this._wavePeaks.length; i++) {
          const h = Math.max(2, this._wavePeaks[i] * 38);
          wctx.fillRect(i * barW, (44 - h) / 2, Math.max(1, barW - 0.5), h);
        }
      }
    }

    // Track rows
    this.tracksEl.innerHTML = this.seq.tracks.map((tr, ti) => `
      <div class="seq-track-row">
        <div class="seq-track-head">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${tr.name}">${tr.name}</span>
          <button type="button" class="btn btn-soft btn-sm" style="padding:2px 6px;font-size:11px;" data-add-clip="${ti}">+ Effet</button>
        </div>
        <div class="seq-track-lane" data-lane="${ti}" style="width:${totalW}px;">
          ${tr.clips.map((c, ci) => {
            const left = Math.round(c.startSec * PX_PER_SEC);
            const width = Math.max(24, Math.round((c.endSec - c.startSec) * PX_PER_SEC));
            const isSel = this.selected && this.selected.trackIdx === ti && this.selected.clipIdx === ci;
            return `<div class="seq-clip ${isSel ? 'selected' : ''}" data-ti="${ti}" data-ci="${ci}" style="left:${left}px;width:${width}px;background:linear-gradient(90deg,${c.color1 || '#7c6cff'},${c.color2 || '#22d3ee'});">${FX_LABELS[c.effect] || c.effect}</div>`;
          }).join('')}
          <div class="seq-playhead" data-ph="1" style="left:${this.playTime * PX_PER_SEC}px;"></div>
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
        this._syncInspector();
        this.renderTimeline();
        this.renderStage(this.playTime);
      });
    });

    // Click & drag clips horizontally
    this.tracksEl.querySelectorAll('.seq-clip').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const ti = Number(el.dataset.ti);
        const ci = Number(el.dataset.ci);
        this.selected = { trackIdx: ti, clipIdx: ci };
        this._syncInspector();
        this.tracksEl.querySelectorAll('.seq-clip').forEach((c) => c.classList.remove('selected'));
        el.classList.add('selected');

        const clip = this.seq.tracks[ti].clips[ci];
        const dur = clip.endSec - clip.startSec;
        const startX = e.clientX;
        const origStart = clip.startSec;
        const onMove = (ev) => {
          const dx = (ev.clientX - startX) / PX_PER_SEC;
          const nextStart = Math.max(0, Math.min(this.seq.durationSec - dur, Math.round((origStart + dx) * 2) / 2));
          clip.startSec = nextStart;
          clip.endSec = nextStart + dur;
          el.style.left = `${Math.round(nextStart * PX_PER_SEC)}px`;
          this._syncInspector();
          this.renderStage(this.playTime);
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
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
    const px = `${Math.round(this.playTime * PX_PER_SEC)}px`;
    document.querySelectorAll('.seq-playhead[data-ph="1"]').forEach((ph) => { ph.style.left = px; });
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

      if (customMap) {
        // Real physical shape preview (Christmas tree, facade, heart, camera-mapped string)
        const nPts = Math.floor(customMap.length / 2);
        const step = Math.max(1, Math.floor(nPts / 120));
        for (let i = 0; i < nPts; i += step) {
          const nx = customMap[i * 2] / 1000;
          const ny = customMap[i * 2 + 1] / 1000;
          let r = 20, g = 25, b = 38;
          if (hasLight) {
            [r, g, b] = sampleEffectRGB(active.effect, nx * 11, ny * 11, 12, 12, localT, c1, c2);
            r *= alpha; g *= alpha; b *= alpha;
          }
          ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
          ctx.beginPath();
          ctx.arc(bx + 8 + nx * (boxW - 16), by + 8 + ny * (boxH - 16), 3.2, 0, Math.PI * 2);
          ctx.fill();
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
          let r = 24, g = 30, b = 44;
          if (hasLight) {
            [r, g, b] = sampleEffectRGB(active.effect, i, 0, count, 1, localT, c1, c2);
            r *= alpha; g *= alpha; b *= alpha;
          }
          ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
          const px = bx + 12 + (i / (count - 1)) * (boxW - 24);
          ctx.beginPath();
          ctx.arc(px, railY, Math.max(2.5, (boxW - 24) / (count * 2.5)), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (dtype === 'string') {
        // Draped LED garland / string preview!
        const count = 24;
        ctx.strokeStyle = 'rgba(148,163,184,0.28)';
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
          let r = 24, g = 30, b = 44;
          if (hasLight) {
            [r, g, b] = sampleEffectRGB(active.effect, u * 11, (py - by) / boxH * 11, 12, 12, localT, c1, c2);
            r *= alpha; g *= alpha; b *= alpha;
          }
          ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
          ctx.beginPath();
          ctx.arc(px, py, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 2D Matrix grid preview
        const cols = 12, rows = 12;
        const cellW = boxW / cols, cellH = boxH / rows;
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            let r = 16, g = 22, b = 34;
            if (hasLight) {
              [r, g, b] = sampleEffectRGB(active.effect, x, y, cols, rows, localT, c1, c2);
              r *= alpha; g *= alpha; b *= alpha;
            }
            ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
            ctx.beginPath();
            ctx.arc(bx + (x + 0.5) * cellW, by + (y + 0.5) * cellH, Math.min(cellW, cellH) * 0.34, 0, Math.PI * 2);
            ctx.fill();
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

function sampleEffectRGB(fx, x, y, w, h, t, c1, c2) {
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
