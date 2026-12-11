// Autonomous 24/7 Server Playlist Sequencer (persisted in Go config.json)

export class PlaylistManager {
  constructor(app) {
    this.app = app;
    this.listEl = document.getElementById('playlist-items');
    this.items = [];
    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-pl-add').addEventListener('click', () => this.addItem());
    document.getElementById('btn-pl-toggle').addEventListener('click', () => this.startServer());
    document.getElementById('btn-pl-stop').addEventListener('click', () => this.stopServer());
  }

  load(items) {
    this.items = Array.isArray(items) ? items : [];
    this.render();
  }

  async save() {
    await fetch('api/playlist', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.items),
    });
  }

  async addItem() {
    const type = document.getElementById('pl-type').value;
    const duration = Math.max(2, Number(document.getElementById('pl-duration').value) || 15);
    const rawVal = document.getElementById('pl-value').value.trim();

    let value = rawVal;
    if (type === 'effect') {
      value = rawVal || 'plasma';
    } else if (type === 'text') {
      value = rawVal || 'WLED STUDIO';
    } else if (type === 'animation') {
      const anim = this.app.animator.savedAnimations.find(
        (a) => a.name.toLowerCase() === rawVal.toLowerCase() || a.id === rawVal
      ) || this.app.animator.savedAnimations[0];
      if (!anim) {
        return this.app.toast('Sauvegardez d’abord une animation dans le Studio', 'err');
      }
      value = anim.id;
    }

    this.items.push({ id: `sp-${Date.now()}`, type, value, duration });
    document.getElementById('pl-value').value = '';
    await this.save();
    this.render();
  }

  async startServer() {
    if (this.items.length === 0) return this.app.toast('La playlist est vide', 'err');
    this.app.stopStream();
    await this.save();
    const t = encodeURIComponent(this.app.targetDevice || 'all');
    const resp = await fetch(`api/playlist/start?target=${t}`, { method: 'POST' });
    if (resp.ok) {
      this.app.serverRunning = true;
      this.app._updateStreamButton();
      this.app.toast('Playlist 24/7 lancée sur le serveur !', 'ok');
    }
  }

  async stopServer() {
    const rawTarget = this.app.targetDevice || 'all';
    const t = encodeURIComponent(rawTarget);
    await fetch(`api/playlist/stop?target=${t}`, { method: 'POST' });
    if (rawTarget === 'all') this.app.serverRunning = false;
    this.app._updateStreamButton();
    this.app.toast('Playlist serveur arrêtée', 'ok');
  }

  _labelFor(it) {
    if (it.type === 'clock') return '🕒 Horloge & Météo';
    if (it.type === 'text') return `💬 ${it.value}`;
    if (it.type === 'animation') {
      const anim = this.app.animator.savedAnimations.find((a) => a.id === it.value);
      return `🎨 ${anim ? anim.name : it.value}`;
    }
    return `✨ Effet : ${it.value}`;
  }

  render() {
    if (this.items.length === 0) {
      this.listEl.innerHTML = `<div class="muted-sm">Aucun élément dans la playlist serveur.</div>`;
      return;
    }
    this.listEl.innerHTML = this.items.map((it, idx) => `
      <div class="pl-row">
        <div>
          <strong>${idx + 1}. ${escapeHTML(this._labelFor(it))}</strong>
          <span class="mono-sm muted"> (${it.duration}s)</span>
        </div>
        <button class="btn btn-ghost btn-sm" data-pl-del="${it.id}">✕</button>
      </div>
    `).join('');

    this.listEl.querySelectorAll('[data-pl-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        this.items = this.items.filter((x) => x.id !== b.dataset.plDel);
        await this.save();
        this.render();
      });
    });
  }
}

function escapeHTML(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}
