// Scene & Media Playlist Sequencer (chains effects, saved animations, texts, and media automatically)

export class PlaylistManager {
  constructor(app) {
    this.app = app;
    this.listEl = document.getElementById('playlist-items');
    this.items = [
      { id: 'pl-1', type: 'effect', value: 'plasma', label: 'Effet : Plasma', duration: 10 },
      { id: 'pl-2', type: 'text', value: 'WLED STUDIO • {TIME}', label: 'Texte : Heure & Titre', duration: 8 },
      { id: 'pl-3', type: 'effect', value: 'rainbow', label: 'Effet : Arc-en-Ciel', duration: 10 },
    ];
    this.running = false;
    this.currentIndex = 0;
    this.timer = null;

    this._bindEvents();
    this.render();
  }

  _bindEvents() {
    document.getElementById('btn-pl-add').addEventListener('click', () => this.addCurrentChoice());
    document.getElementById('btn-pl-toggle').addEventListener('click', () => {
      this.running ? this.stop() : this.start();
    });
  }

  addCurrentChoice() {
    const type = document.getElementById('pl-type').value;
    const duration = Math.max(2, Number(document.getElementById('pl-duration').value) || 10);
    const valInput = document.getElementById('pl-value').value.trim();

    let value = valInput;
    let label = '';
    if (type === 'effect') {
      value = valInput || 'plasma';
      label = `Effet : ${value}`;
    } else if (type === 'text') {
      value = valInput || 'HELLO WLED • {TIME}';
      label = `Texte : ${value.slice(0, 22)}`;
    } else if (type === 'animation') {
      const anim = this.app.animator.savedAnimations.find((a) => a.name.toLowerCase() === valInput.toLowerCase())
        || this.app.animator.savedAnimations[0];
      if (!anim) {
        return this.app.toast('Sauvegardez d’abord une animation dans le Studio', 'err');
      }
      value = anim.id;
      label = `Anim : ${anim.name}`;
    }

    this.items.push({ id: `pl-${Date.now()}`, type, value, label, duration });
    document.getElementById('pl-value').value = '';
    this.render();
  }

  start() {
    if (this.items.length === 0) return this.app.toast('La playlist est vide', 'err');
    this.running = true;
    this.currentIndex = 0;
    this._updateBtn();
    this._playStep();
    this.app.toast('Playlist démarrée', 'ok');
  }

  stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this._updateBtn();
    this.render();
  }

  _updateBtn() {
    const btn = document.getElementById('btn-pl-toggle');
    btn.textContent = this.running ? '⏹ Arrêter Playlist' : '▶ Lancer Playlist';
    btn.classList.toggle('streaming', this.running);
  }

  async _playStep() {
    if (!this.running || this.items.length === 0) return;
    const item = this.items[this.currentIndex];
    this.render();

    if (item.type === 'effect') {
      this.app.pipeline.overlay.enabled = false;
      this.app.sources.activeType = 'effect';
      this.app.sources.fxName = item.value;
      this.app._markActiveSource('effect', `Playlist : ${item.label}`);
      if (!this.app.streaming) this.app.startStream();
    } else if (item.type === 'text') {
      this.app.sources.activeType = 'text';
      this.app.pipeline.overlay.enabled = true;
      this.app.pipeline.overlay.bg = 'solid';
      this.app.pipeline.overlay.text = item.value;
      this.app.pipeline.overlay.scrollX = this.app.pipeline.width;
      this.app._markActiveSource('text', `Playlist : ${item.label}`);
      if (!this.app.streaming) this.app.startStream();
    } else if (item.type === 'animation') {
      const anim = this.app.animator.savedAnimations.find((a) => a.id === item.value);
      if (anim) {
        this.app.pipeline.overlay.enabled = false;
        this.app.animator._handleLibraryAction({ libAct: 'edit', id: anim.id });
        this.app.animator.playing = true;
        this.app.sources.activeType = 'animation';
        this.app._markActiveSource('animation', `Playlist : ${anim.name}`);
        if (!this.app.streaming) this.app.startStream();
      }
    }

    this.timer = setTimeout(() => {
      this.currentIndex = (this.currentIndex + 1) % this.items.length;
      this._playStep();
    }, item.duration * 1000);
  }

  render() {
    if (this.items.length === 0) {
      this.listEl.innerHTML = `<div class="muted-sm">Aucun élément dans la playlist.</div>`;
      return;
    }
    this.listEl.innerHTML = this.items.map((it, idx) => `
      <div class="pl-row ${this.running && idx === this.currentIndex ? 'active' : ''}">
        <div>
          <strong>${idx + 1}. ${escapeHTML(it.label)}</strong>
          <span class="mono-sm muted"> (${it.duration}s)</span>
        </div>
        <button class="btn btn-ghost btn-sm" data-pl-del="${it.id}">✕</button>
      </div>
    `).join('');

    this.listEl.querySelectorAll('[data-pl-del]').forEach((b) => {
      b.addEventListener('click', () => {
        this.items = this.items.filter((x) => x.id !== b.dataset.plDel);
        if (this.currentIndex >= this.items.length) this.currentIndex = 0;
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
