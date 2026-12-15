// WLED Device Manager, LAN Auto-Discovery, and Multi-Matrix Virtual Wall Mapper
import { confirmDialog } from './ui.js';

const DEFAULT_PORTS = { ddp: 4048, artnet: 6454, e131: 5568, twinkly: 7777 };
const WALL_COLORS = ['#8b5cf6', '#06b6d4', '#ec4899', '#10b981', '#f59e0b', '#3b82f6'];

export class DeviceManager {
  constructor(app) {
    this.app = app;
    this.listEl = document.getElementById('devices-list');
    this.discoveredEl = document.getElementById('discovered-panel');
    this.wallCanvas = document.getElementById('wall-map-canvas');
    this.wallCtx = this.wallCanvas.getContext('2d');
    this.modal = document.getElementById('device-modal');
    this.form = document.getElementById('device-form');

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-add-device').addEventListener('click', () => this.openModal(null));
    document.getElementById('modal-close').addEventListener('click', () => this.closeModal());
    document.getElementById('modal-cancel').addEventListener('click', () => this.closeModal());
    this.modal.querySelector('.modal-backdrop').addEventListener('click', () => this.closeModal());

    document.getElementById('dev-protocol').addEventListener('change', (e) => {
      document.getElementById('dev-port').value = DEFAULT_PORTS[e.target.value] || 4048;
    });
    document.getElementById('dev-type')?.addEventListener('change', (e) => {
      this._applyModalTypeUI(e.target.value, true);
    });

    document.getElementById('btn-probe-host').addEventListener('click', () => this.probeCurrentHost());
    document.getElementById('btn-discover-wled').addEventListener('click', () => this.discoverLAN());
    this.form.addEventListener('submit', (e) => this.saveForm(e));

    // 1-Click 2D Video Wall / Mosaic layouts
    document.querySelectorAll('[data-mosaic]').forEach((btn) => {
      btn.addEventListener('click', () => this.applyMosaicLayout(btn.dataset.mosaic));
    });
  }

  async applyMosaicLayout(mode) {
    const devs = (this.app.config?.devices || []).filter((d) => d.enabled);
    if (devs.length === 0) return this.app.toast('Ajoutez au moins un panneau WLED actif', 'err');

    const positions = [];
    if (mode === 'reset') {
      devs.forEach((d) => positions.push({ id: d.id, offsetX: 0, offsetY: 0 }));
    } else if (mode === 'row') {
      let curX = 0;
      devs.forEach((d) => {
        positions.push({ id: d.id, offsetX: curX, offsetY: 0 });
        curX += d.width || 16;
      });
    } else if (mode === 'col') {
      let curY = 0;
      devs.forEach((d) => {
        positions.push({ id: d.id, offsetX: 0, offsetY: curY });
        curY += d.height || 16;
      });
    } else if (mode === 'grid2x2') {
      const cols = 2;
      const colWidths = [0, 0];
      const rowHeights = [];
      devs.forEach((d, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        colWidths[c] = Math.max(colWidths[c] || 0, d.width || 16);
        rowHeights[r] = Math.max(rowHeights[r] || 0, d.height || 16);
      });
      devs.forEach((d, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        let ox = 0;
        for (let i = 0; i < c; i++) ox += colWidths[i];
        let oy = 0;
        for (let i = 0; i < r; i++) oy += rowHeights[i];
        positions.push({ id: d.id, offsetX: ox, offsetY: oy });
      });
    }

    const resp = await fetch('api/mosaic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ positions }),
    });
    if (resp.ok) {
      await this.app.loadConfig();
      const m = this.app.config.matrix;
      this.app.toast(`🧱 Mosaïque 2D appliquée — Mur virtuel ${m.width}×${m.height} (${devs.length} panneaux) !`, 'ok');
    }
  }

  render() {
    const cfg = this.app.config;
    if (!cfg) return;
    const devices = cfg.devices || [];
    document.getElementById('wall-dims-label').textContent = `${cfg.matrix.width}×${cfg.matrix.height}`;
    this._renderWallMap(cfg.matrix, devices);

    if (devices.length === 0) {
      this.listEl.innerHTML = `<div class="muted" style="padding:18px;text-align:center;">Aucun contrôleur WLED configuré. Cliquez sur <strong>Scanner le réseau</strong> ou <strong>+ Ajouter</strong>.</div>`;
      return;
    }

    this.listEl.innerHTML = devices.map((d, idx) => {
      const color = WALL_COLORS[idx % WALL_COLORS.length];
      const dtype = this.resolveDeviceType(d);
      const typeBadge = dtype === 'strip' ? '➖ Ruban 1D' : dtype === 'string' ? '🎄 Guirlande' : '🟦 Matrice 2D';
      const dimsLabel = dtype === 'strip' ? `${d.width * Math.max(1, d.height)} LEDs` : `${d.width}×${d.height}`;
      return `
        <div class="device-row">
          <div class="device-info">
            <div class="device-title">
              <span style="width:10px;height:10px;border-radius:50%;background:${d.enabled ? color : '#475569'};display:inline-block;"></span>
              <span>${escapeHTML(d.name)}</span>
              <span class="badge">${typeBadge}</span>
              <span class="badge">${d.protocol.toUpperCase()}</span>
            </div>
            <div class="device-meta">${escapeHTML(d.host)}:${d.port} • ${dimsLabel} @ (${d.offsetX},${d.offsetY}) • ${d.colorOrder}${d.serpentine && dtype === 'matrix' ? ' • Serpentin' : ''}${(d.customMap && d.customMap.length >= 4) ? ' • 🗺️ Forme mappée' : ''}</div>
            <div class="device-meta" data-health-host="${escapeHTML(d.host)}" style="margin-top:3px;opacity:.85;">🩺 …</div>
          </div>
          <div class="device-actions">
            <button class="btn btn-primary btn-sm" data-act="calibrate" data-id="${escapeHTML(d.id)}" title="Calibration Couleurs Pro (R/G/B, Température, Gamma) & Auto-Mapping Caméra">🎯 Calibrer</button>
            ${dtype !== 'matrix' ? `<button class="btn btn-soft btn-sm" data-act="to-matrix" data-id="${escapeHTML(d.id)}" title="Configurer cette guirlande/ruban comme panneau 2D virtuel">🟦 Mode Panneau</button>` : ''}
            <button class="btn btn-soft btn-sm" data-act="sync" data-id="${escapeHTML(d.id)}" data-host="${escapeHTML(d.host)}" title="Synchroniser automatiquement la résolution 2D et tester la connexion WLED">🔄 Sync</button>
            <button class="btn btn-soft btn-sm" data-act="presets" data-host="${escapeHTML(d.host)}" title="Charger les presets internes stockés dans cet ESP32">📋 Presets</button>
            <button class="btn btn-soft btn-sm" data-act="power-on" data-host="${escapeHTML(d.host)}" title="Allumer WLED">ON</button>
            <button class="btn btn-soft btn-sm" data-act="power-off" data-host="${escapeHTML(d.host)}" title="Éteindre WLED">OFF</button>
            <button class="btn btn-soft btn-sm" data-act="toggle" data-id="${escapeHTML(d.id)}">${d.enabled ? 'Actif' : 'Pause'}</button>
            <button class="btn btn-soft btn-sm" data-act="edit" data-id="${escapeHTML(d.id)}">Éditer</button>
            <button class="btn btn-danger btn-sm" data-act="delete" data-id="${escapeHTML(d.id)}">✕</button>
          </div>
        </div>
      `;
    }).join('');

    this.listEl.querySelectorAll('button[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => this._handleDeviceAction(btn.dataset));
    });

    // Probe live ESP32 WLED health telemetry (Wi-Fi RSSI, Power mA, Free RAM, Version)
    this.refreshHealth(devices);
  }

  refreshHealth(devices) {
    let totalMA = 0;
    let onlineCount = 0;
    const updateTotal = () => {
      const pEl = document.getElementById('devices-total-power');
      if (!pEl) return;
      const watts = (totalMA * 5) / 1000;
      const eurMonth = (watts / 1000) * 24 * 30 * 0.25;
      pEl.textContent = `⚡ ${watts.toFixed(1)} W (${totalMA} mA • ~${eurMonth.toFixed(2)} €/mois • ${onlineCount}/${devices.length} en ligne)`;
    };
    updateTotal();

    devices.forEach(async (d) => {
      if (!d.host) return;
      const el = this.listEl.querySelector(`[data-health-host="${CSS.escape(d.host)}"]`);
      if (!el) return;
      try {
        if (d.protocol === 'twinkly') {
          const resp = await fetch(`api/twinkly/probe?host=${encodeURIComponent(d.host)}&layout=0`);
          if (!resp.ok) throw new Error();
          const info = await resp.json();
          onlineCount++;
          updateTotal();
          const prod = info.product ? ` • ${escapeHTML(info.product)}` : '';
          const prof = info.ledProfile ? ` • ${escapeHTML(info.ledProfile)}` : '';
          el.innerHTML = `<span style="color:#22c55e;">● En ligne</span> • 🎄 Twinkly${prod} • ${info.ledCount || (d.width * d.height)} LEDs${prof}`;
          return;
        }
        const resp = await fetch(`api/wled/info?host=${encodeURIComponent(d.host)}`);
        if (!resp.ok) throw new Error();
        const info = await resp.json();
        onlineCount++;
        totalMA += Number(info.powerMa) || 0;
        updateTotal();
        const kb = info.freeHeap ? `${Math.round(info.freeHeap / 1024)} Ko` : '?';
        const pwr = info.powerMa ? `${info.powerMa} mA` : '0 mA';
        const rssi = info.rssi ? `${info.rssi} dBm` : '?';
        el.innerHTML = `<span style="color:#22c55e;">● En ligne</span> • v${escapeHTML(info.ver || '?')} • 📶 ${rssi} • ⚡ ${pwr} • 💾 ${kb}`;
      } catch {
        el.innerHTML = `<span style="color:#ef4444;">● Hors-ligne</span> (${escapeHTML(d.host)} injoignable)`;
      }
    });
  }

  async _handleDeviceAction({ act, id, host }) {
    const dev = this.app.config.devices.find((d) => d.id === id);
    if (act === 'calibrate' && dev) {
      this.app.calibration?.open(dev);
      return;
    }
    if (act === 'to-matrix' && dev) {
      const total = Math.max(16, (dev.width || 16) * Math.max(1, dev.height || 1));
      const side = Math.max(4, Math.round(Math.sqrt(total)));
      const h = Math.max(2, Math.floor(total / side));
      this.openModal({ ...dev, deviceType: 'matrix', width: side, height: h });
      this.app.toast(`Ajustez la grille virtuelle (ex. ${side}×${h}) puis enregistrez`, 'ok');
      return;
    }
    if (act === 'sync' && dev) {
      try {
        if (dev.protocol === 'twinkly') {
          const resp = await fetch(`api/twinkly/probe?host=${encodeURIComponent(dev.host)}&layout=1`);
          if (!resp.ok) throw new Error();
          const info = await resp.json();
          const updated = { ...dev };
          let changed = false;
          if (info.ledCount > 0 && (dev.width * Math.max(1, dev.height)) !== info.ledCount) {
            updated.width = info.ledCount;
            updated.height = 1;
            changed = true;
          }
          if (Array.isArray(info.customMap) && info.customMap.length >= 4) {
            updated.customMap = info.customMap;
            changed = true;
          }
          if (Array.isArray(info.customMap3d) && info.customMap3d.length >= 6) {
            updated.customMap3d = info.customMap3d;
            changed = true;
          }
          if (changed) {
            await fetch('api/devices', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(updated),
            });
            await this.app.loadConfig();
          }
          this.app.toast(`🎄 ${dev.name} synchronisé : ${info.ledCount} LEDs (${info.ledProfile || 'RGB'})${info.hasLayout ? (info.is3d ? ' + carte 3D' : ' + carte 2D') : ''} !`, 'ok');
          return;
        }
        const resp = await fetch(`api/wled/info?host=${encodeURIComponent(dev.host)}`);
        if (!resp.ok) throw new Error();
        const info = await resp.json();
        const updated = { ...dev };
        let changed = false;
        if (info.matrixW > 0 && info.matrixH > 0 && (info.matrixW !== dev.width || info.matrixH !== dev.height)) {
          updated.width = info.matrixW;
          updated.height = info.matrixH;
          changed = true;
        }
        if (changed) {
          await fetch('api/devices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updated),
          });
          await this.app.loadConfig();
          this.app.toast(`🔄 ${dev.name} synchronisé : ${updated.width}×${updated.height} (WLED v${info.ver}) !`, 'ok');
        } else {
          this.app.toast(`✅ ${dev.name} OK — WLED v${info.ver}, ${info.ledCount} LEDs, Wi-Fi ${info.rssi} dBm`, 'ok');
        }
      } catch {
        this.app.toast(`❌ Impossible de joindre ${dev.host}`, 'err');
      }
      return;
    }
    if (act === 'edit' && dev) {
      this.openModal(dev);
    } else if (act === 'toggle' && dev) {
      dev.enabled = !dev.enabled;
      await fetch(`api/devices/${encodeURIComponent(dev.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dev),
      });
      await this.app.loadConfig();
      this.app.toast(`${dev.name}: ${dev.enabled ? 'activé' : 'en pause'}`, 'ok');
    } else if (act === 'delete' && dev) {
      const ok = await confirmDialog({
        title: 'Supprimer ce contrôleur ?',
        message: `Le panneau "${dev.name}" (${dev.host}) et sa calibration seront retirés de la configuration.`,
        confirmText: 'Supprimer',
        danger: true,
      });
      if (!ok) return;
      await fetch(`api/devices/${encodeURIComponent(dev.id)}`, { method: 'DELETE' });
      await this.app.loadConfig();
      this.app.toast(`Contrôleur supprimé`, 'ok');
    } else if (act === 'presets' && host) {
      if (dev?.protocol === 'twinkly') {
        this.app.stopStream();
        await fetch(`api/effect/stop?target=${encodeURIComponent(dev.id)}`, { method: 'POST' }).catch(() => {});
        const r = await fetch(`api/twinkly/power?host=${encodeURIComponent(host)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ on: true, mode: 'movie' }),
        });
        if (r.ok) this.app.toast(`🎄 ${dev.name} repassé sur son effet natif Twinkly (mode Movie)`, 'ok');
        else this.app.toast(`Impossible de joindre Twinkly sur ${host}`, 'err');
        return;
      }
      try {
        const resp = await fetch(`api/wled/presets?host=${encodeURIComponent(host)}`);
        if (!resp.ok) throw new Error();
        const presets = await resp.json();
        if (!presets || presets.length === 0) {
          return this.app.toast(`Aucun preset interne trouvé sur ${host}`, 'err');
        }
        this.discoveredEl.innerHTML = `
          <div class="row-between mb-8"><strong>📋 Presets natifs stockés sur ${escapeHTML(host)} (hors-ligne) :</strong></div>
          <div class="row-gap">
            ${presets.map((p) => `<button class="btn btn-soft btn-sm" data-run-ps="${p.id}" data-ps-host="${escapeHTML(host)}">#${p.id} ${escapeHTML(p.name)}</button>`).join('')}
          </div>
        `;
        this.discoveredEl.classList.remove('hidden');
        this.discoveredEl.querySelectorAll('[data-run-ps]').forEach((b) => {
          b.addEventListener('click', async () => {
            this.app.stopStream();
            await fetch(`api/effect/stop?target=${encodeURIComponent(dev.id)}`, { method: 'POST' });
            const r = await fetch(`api/wled/preset/activate?host=${encodeURIComponent(b.dataset.psHost)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ps: Number(b.dataset.runPs) }),
            });
            if (r.ok) this.app.toast(`Preset interne #${b.dataset.runPs} activé sur ${b.dataset.psHost}`, 'ok');
          });
        });
      } catch {
        this.app.toast(`Impossible de lire les presets sur ${host}`, 'err');
      }
    } else if (act === 'power-on' || act === 'power-off') {
      const on = act === 'power-on';
      if (!on) {
        await fetch(`api/effect/stop?target=${encodeURIComponent(dev.id)}`, { method: 'POST' }).catch(() => {});
      }
      const isTwinkly = dev.protocol === 'twinkly';
      const resp = await fetch(
        isTwinkly
          ? `api/twinkly/power?host=${encodeURIComponent(host)}`
          : `api/wled/state?host=${encodeURIComponent(host)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ on }),
        }
      );
      if (resp.ok) this.app.toast(`${isTwinkly ? 'Twinkly' : 'WLED'} ${host} → ${on ? 'Allumé' : 'Éteint'}`, 'ok');
      else this.app.toast(`Impossible de joindre ${host}`, 'err');
    }
  }

  resolveDeviceType(dev) {
    if (!dev) return 'matrix';
    if (dev.deviceType === 'strip' || dev.deviceType === 'string' || dev.deviceType === 'matrix') return dev.deviceType;
    if (dev.height === 1 && dev.width > 1) return 'strip';
    if (Array.isArray(dev.customMap) && dev.customMap.length >= 4) return 'string';
    return 'matrix';
  }

  _applyModalTypeUI(type, adjustDims = false) {
    const wEl = document.getElementById('dev-w');
    const hEl = document.getElementById('dev-h');
    const wLabel = document.getElementById('dev-w-label');
    const hWrap = document.getElementById('dev-h-wrap');
    const serpWrap = document.getElementById('dev-serp-wrap');
    const hint = document.getElementById('dev-type-hint');
    if (type === 'strip') {
      if (adjustDims && Number(hEl.value) > 1) {
        wEl.value = Math.min(1500, Number(wEl.value) * Number(hEl.value));
        hEl.value = 1;
      }
      if (wLabel) wLabel.textContent = 'Nombre de LEDs';
      hWrap?.classList.add('hidden');
      serpWrap?.classList.add('hidden');
      if (hint) hint.textContent = 'Ruban 1D : aperçu en barre lumineuse, les jeux/horloges 2D sont masqués automatiquement.';
    } else if (type === 'string') {
      if (wLabel) wLabel.textContent = 'Largeur / LEDs';
      hWrap?.classList.remove('hidden');
      serpWrap?.classList.remove('hidden');
      if (hint) hint.textContent = 'Guirlande / Sapin / Façade : utilisez 🎯 Calibrer pour mapper la vraie forme (Sapin, Caméra, xLights), ou repassez en Panneau 2D pour un rideau LED.';
    } else {
      if (adjustDims && Number(hEl.value) <= 1) {
        const total = Math.max(16, Number(wEl.value) || 64);
        const side = Math.max(4, Math.round(Math.sqrt(total)));
        wEl.value = side;
        hEl.value = Math.max(2, Math.floor(total / side));
      }
      if (wLabel) wLabel.textContent = 'Largeur (px)';
      hWrap?.classList.remove('hidden');
      serpWrap?.classList.remove('hidden');
      if (hint) hint.textContent = 'Matrice 2D : affiche tous les outils (Horloge, Jeux, Tamagotchi, Pixel Art, Storyboard).';
    }
  }

  openModal(dev) {
    const isEdit = Boolean(dev);
    const dtype = this.resolveDeviceType(dev);
    document.getElementById('modal-dev-title').textContent = isEdit ? `Éditer ${dev.name}` : 'Ajouter un contrôleur WLED';
    document.getElementById('dev-id').value = dev?.id || '';
    document.getElementById('dev-name').value = dev?.name || 'WLED Matrice';
    document.getElementById('dev-host').value = dev?.host || '';
    if (document.getElementById('dev-type')) document.getElementById('dev-type').value = dtype;
    document.getElementById('dev-protocol').value = dev?.protocol || 'ddp';
    document.getElementById('dev-port').value = dev?.port || 4048;
    document.getElementById('dev-order').value = dev?.colorOrder || 'RGB';
    document.getElementById('dev-w').value = dev?.width || this.app.config.matrix.width;
    document.getElementById('dev-h').value = dtype === 'strip' ? 1 : (dev?.height || this.app.config.matrix.height);
    document.getElementById('dev-ox').value = dev?.offsetX ?? 0;
    document.getElementById('dev-oy').value = dev?.offsetY ?? 0;
    document.getElementById('dev-rot').value = dev?.rotation ?? 0;
    document.getElementById('dev-serp-dir').value = dev ? (dev.serpentine ? (dev.serpentineDir || 'horizontal') : 'none') : 'horizontal';
    document.getElementById('dev-univ').value = dev?.startUniverse ?? 1;
    document.getElementById('dev-enabled').checked = dev ? dev.enabled : true;
    document.getElementById('dev-flipx').checked = Boolean(dev?.flipX);
    document.getElementById('dev-flipy').checked = Boolean(dev?.flipY);
    document.getElementById('dev-mcast').checked = Boolean(dev?.multicast);
    this._applyModalTypeUI(dtype, false);
    this.modal.classList.remove('hidden');
  }

  closeModal() {
    this.modal.classList.add('hidden');
  }

  async saveForm(e) {
    e.preventDefault();
    const id = document.getElementById('dev-id').value;
    const existing = id ? (this.app.config?.devices || []).find((d) => d.id === id) : null;
    const dtype = document.getElementById('dev-type')?.value || 'matrix';
    const serpVal = document.getElementById('dev-serp-dir').value;
    const payload = {
      ...(existing || {}),
      id,
      name: document.getElementById('dev-name').value.trim(),
      deviceType: dtype,
      host: document.getElementById('dev-host').value.trim(),
      protocol: document.getElementById('dev-protocol').value,
      port: Number(document.getElementById('dev-port').value) || 4048,
      colorOrder: document.getElementById('dev-order').value,
      width: Number(document.getElementById('dev-w').value) || 32,
      height: dtype === 'strip' ? 1 : (Number(document.getElementById('dev-h').value) || 32),
      offsetX: Number(document.getElementById('dev-ox').value) || 0,
      offsetY: Number(document.getElementById('dev-oy').value) || 0,
      rotation: Number(document.getElementById('dev-rot').value) || 0,
      serpentineDir: serpVal === 'none' ? 'horizontal' : serpVal,
      startUniverse: Number(document.getElementById('dev-univ').value) || 1,
      enabled: document.getElementById('dev-enabled').checked,
      serpentine: dtype === 'strip' ? false : (serpVal !== 'none'),
      flipX: document.getElementById('dev-flipx').checked,
      flipY: document.getElementById('dev-flipy').checked,
      multicast: document.getElementById('dev-mcast').checked,
      brightness: existing?.brightness ?? 1.0,
      gamma: existing?.gamma ?? 1.0,
      priority: existing?.priority ?? 100,
      customMap: (this._pendingCustomMap && this._pendingCustomMap.length >= 4)
        ? this._pendingCustomMap
        : (existing?.customMap || []),
      customMap3d: (this._pendingCustomMap3D && this._pendingCustomMap3D.length >= 6)
        ? this._pendingCustomMap3D
        : (existing?.customMap3d || []),
    };

    const url = id ? `api/devices/${encodeURIComponent(id)}` : 'api/devices';
    const method = id ? 'PUT' : 'POST';
    const resp = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      this._pendingCustomMap = null;
      this.closeModal();
      await this.app.loadConfig();
      this.app.toast(`Contrôleur "${payload.name}" enregistré`, 'ok');
    } else {
      this.app.toast('Erreur lors de la sauvegarde', 'err');
    }
  }

  async probeCurrentHost() {
    const host = document.getElementById('dev-host').value.trim();
    if (!host) return this.app.toast('Entrez une IP WLED ou Twinkly d’abord', 'err');
    const proto = document.getElementById('dev-protocol')?.value || 'ddp';
    this._pendingCustomMap = null;

    if (proto === 'twinkly') {
      try {
        const resp = await fetch(`api/twinkly/probe?host=${encodeURIComponent(host)}`);
        if (!resp.ok) throw new Error();
        const info = await resp.json();
        if (info.name) document.getElementById('dev-name').value = info.name;
        if (info.ledCount > 0) {
          document.getElementById('dev-w').value = info.ledCount;
          document.getElementById('dev-h').value = 1;
        }
        const typeEl = document.getElementById('dev-type');
        if (typeEl) { typeEl.value = 'string'; this._applyModalTypeUI('string', false); }
        if (Array.isArray(info.customMap) && info.customMap.length >= 4) {
          this._pendingCustomMap = info.customMap;
          this._pendingCustomMap3D = Array.isArray(info.customMap3d) ? info.customMap3d : null;
          this.app.toast(`🎄 Twinkly détecté : ${info.name} (${info.ledCount} LEDs + carte ${info.is3d ? '3D' : '2D'} importée !)`, 'ok');
        } else {
          this.app.toast(`🎄 Twinkly détecté : ${info.name} (${info.ledCount} LEDs)`, 'ok');
        }
      } catch {
        this.app.toast(`Twinkly injoignable sur ${host}`, 'err');
      }
      return;
    }

    try {
      const resp = await fetch(`api/wled/info?host=${encodeURIComponent(host)}`);
      if (!resp.ok) throw new Error();
      const info = await resp.json();
      if (info.name) document.getElementById('dev-name').value = info.name;
      if (info.matrixW > 0 && info.matrixH > 0) {
        document.getElementById('dev-w').value = info.matrixW;
        document.getElementById('dev-h').value = info.matrixH;
      } else if (info.ledCount > 0) {
        document.getElementById('dev-w').value = info.ledCount;
        document.getElementById('dev-h').value = 1;
      }
      this.app.toast(`Détecté : ${info.name} (WLED ${info.ver}, ${info.ledCount} LEDs)`, 'ok');
    } catch {
      // Auto-fallback: check if this IP is actually a Twinkly controller!
      try {
        const tw = await fetch(`api/twinkly/probe?host=${encodeURIComponent(host)}`);
        if (tw.ok) {
          document.getElementById('dev-protocol').value = 'twinkly';
          document.getElementById('dev-port').value = 7777;
          return this.probeCurrentHost();
        }
      } catch {}
      this.app.toast(`Contrôleur injoignable sur ${host}`, 'err');
    }
  }

  async discoverLAN() {
    const btn = document.getElementById('btn-discover-wled');
    btn.disabled = true;
    btn.textContent = '⏳ Scan WLED + Twinkly...';
    try {
      const [wledResp, twResp] = await Promise.all([
        fetch('api/wled/discover').catch(() => null),
        fetch('api/twinkly/discover').catch(() => null),
      ]);
      const wledList = (wledResp && wledResp.ok ? await wledResp.json() : []) || [];
      const twList = (twResp && twResp.ok ? await twResp.json() : []) || [];
      const found = [
        ...wledList.map((f) => ({ ...f, _kind: 'wled' })),
        ...twList.map((f) => ({ ...f, _kind: 'twinkly' })),
      ];
      this._lastFound = found;
      if (found.length === 0) {
        this.discoveredEl.innerHTML = `<div class="muted">Aucun appareil WLED ou Twinkly détecté automatiquement sur le réseau local. Ajoutez-le manuellement avec son IP.</div>`;
      } else {
        this.discoveredEl.innerHTML = `
          <div class="row-between mb-8"><strong>${found.length} contrôleur(s) trouvé(s) (WLED + Twinkly) :</strong></div>
          <div class="row-gap">
            ${found.map((f, idx) => {
              const tag = f._kind === 'twinkly' ? '🎄 Twinkly' : '💡 WLED';
              const meta = f._kind === 'twinkly'
                ? `${f.ledCount} LEDs${f.is3d ? ' • Carte 3D prête' : (f.hasLayout ? ' • Carte 2D prête' : '')}`
                : (f.matrixW ? `${f.matrixW}×${f.matrixH}` : `${f.ledCount} LEDs`);
              return `
                <button class="btn btn-soft btn-sm" data-add-idx="${idx}">
                  + ${tag} ${escapeHTML(f.name || f.host)} (${escapeHTML(f.host)} • ${meta})
                </button>
              `;
            }).join('')}
          </div>
        `;
        this.discoveredEl.querySelectorAll('button[data-add-idx]').forEach((b) => {
          b.addEventListener('click', () => {
            const info = this._lastFound[Number(b.dataset.addIdx)];
            if (!info) return;
            if (info._kind === 'twinkly') {
              this._pendingCustomMap = Array.isArray(info.customMap) ? info.customMap : null;
              this._pendingCustomMap3D = Array.isArray(info.customMap3d) ? info.customMap3d : null;
              this.openModal({
                name: info.name || `Twinkly ${info.host}`,
                host: info.host,
                protocol: 'twinkly',
                deviceType: 'string',
                port: 7777,
                width: info.ledCount || 100,
                height: 1,
                offsetX: 0,
                offsetY: 0,
                enabled: true,
                serpentine: false,
                colorOrder: 'RGB',
                customMap: info.customMap || [],
                customMap3d: info.customMap3d || [],
              });
              if (info.is3d) {
                this.app.toast(`🎄 Carte 3D Twinkly (${Math.floor((info.customMap3d?.length || 0) / 3)} LEDs) déjà pré-chargée !`, 'ok');
              }
            } else {
              this._pendingCustomMap = null;
              this._pendingCustomMap3D = null;
              this.openModal({
                name: info.name || `WLED ${info.host}`,
                host: info.host,
                protocol: 'ddp',
                port: 4048,
                width: info.matrixW || info.ledCount || 32,
                height: info.matrixH || 1,
                offsetX: 0,
                offsetY: 0,
                enabled: true,
                serpentine: info.matrixH > 1,
                colorOrder: 'RGB',
              });
            }
          });
        });
      }
      this.discoveredEl.classList.remove('hidden');
    } catch {
      this.app.toast('Erreur lors du scan réseau', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '🔍 Scanner le réseau';
    }
  }

  _renderWallMap(matrix, devices) {
    const c = this.wallCanvas;
    const ctx = this.wallCtx;
    const rect = c.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || 640));
    const cssH = Math.max(180, Math.round(rect.height || 220));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(cssW * dpr) || c.height !== Math.round(cssH * dpr)) {
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isLight = document.documentElement.dataset.theme === 'light';
    const cw = cssW, ch = cssH;
    ctx.fillStyle = isLight ? '#f8fafc' : '#0b101d';
    ctx.fillRect(0, 0, cw, ch);

    // Subtle technical dot grid in background
    ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.12)';
    for (let gx = 16; gx < cw; gx += 20) {
      for (let gy = 16; gy < ch; gy += 20) {
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }

    const pad = 24;
    const scale = Math.min((cw - pad * 2) / Math.max(1, matrix.width), (ch - pad * 2) / Math.max(1, matrix.height));
    const mw = matrix.width * scale;
    const mh = matrix.height * scale;
    const ox = (cw - mw) / 2;
    const oy = (ch - mh) / 2;

    // Virtual canvas frame
    ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.03)' : 'rgba(255, 255, 255, 0.03)';
    ctx.fillRect(ox, oy, mw, mh);
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.25)' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(ox, oy, mw, mh);
    ctx.setLineDash([]);

    devices.forEach((d, i) => {
      const col = WALL_COLORS[i % WALL_COLORS.length];
      const rx = ox + d.offsetX * scale;
      const ry = oy + d.offsetY * scale;
      const rw = Math.max(24, d.width * scale);
      const rh = Math.max(24, d.height * scale);

      ctx.fillStyle = d.enabled ? `${col}${isLight ? '22' : '33'}` : 'rgba(100,116,139,0.16)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = d.enabled ? col : '#64748b';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);

      ctx.save();
      ctx.beginPath();
      ctx.rect(rx + 2, ry + 2, rw - 4, rh - 4);
      ctx.clip();
      ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(d.name, rx + 8, ry + 18);
      ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText(`${d.width}×${d.height} (${d.protocol.toUpperCase()})`, rx + 8, ry + 34);
      ctx.restore();
    });
  }
}

function escapeHTML(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}
