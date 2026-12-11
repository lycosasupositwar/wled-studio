// Simplified Appearance Manager: 2 clean themes (Dark / Light), Accent Color & LED Preview Style
// Single adaptive layout (desktop sidebar + 5-item mobile bottom bar) per UX Audit.

const STORAGE_KEY = 'wledStudio.appearance.v2';

const DEFAULTS = {
  theme: 'light',       // light | dark
  accent: 'violet',     // violet | blue | emerald | rose | amber | cyan
  ledStyle: 'dots',     // dots | glow | pixel
  density: 'comfortable', // comfortable | compact
};

export class AppearanceManager {
  constructor(app) {
    this.app = app;
    this.state = this._load();
    this.apply();
    this._bindEvents();
  }

  _load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      const theme = saved.theme === 'dark' ? 'dark' : 'light';
      return { ...DEFAULTS, ...saved, theme };
    } catch {
      return { ...DEFAULTS };
    }
  }

  _save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch {}
  }

  apply() {
    const html = document.documentElement;
    html.setAttribute('data-theme', this.state.theme);
    html.setAttribute('data-accent', this.state.accent);
    html.setAttribute('data-led-style', this.state.ledStyle);
    html.setAttribute('data-density', this.state.density || 'comfortable');
    html.removeAttribute('data-layout');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', this.state.theme === 'light' ? '#f8fafc' : '#0b0f19');

    if (this.app.pipeline) {
      this.app.pipeline.ledMode = this.state.ledStyle !== 'pixel';
      this.app.pipeline.ledStyle = this.state.ledStyle;
    }

    document.querySelectorAll('[data-pick-theme]').forEach((el) => {
      el.classList.toggle('active', el.dataset.pickTheme === this.state.theme);
    });
    document.querySelectorAll('[data-pick-accent]').forEach((el) => {
      el.classList.toggle('active', el.dataset.pickAccent === this.state.accent);
    });
    document.querySelectorAll('[data-pick-led]').forEach((el) => {
      el.classList.toggle('active', el.dataset.pickLed === this.state.ledStyle);
    });
    document.querySelectorAll('[data-pick-density]').forEach((el) => {
      el.classList.toggle('active', el.dataset.pickDensity === (this.state.density || 'comfortable'));
    });
  }

  _bindEvents() {
    document.querySelectorAll('[data-pick-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.theme = btn.dataset.pickTheme === 'light' ? 'light' : 'dark';
        this._save();
        this.apply();
      });
    });

    document.querySelectorAll('[data-pick-accent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.accent = btn.dataset.pickAccent;
        this._save();
        this.apply();
      });
    });

    document.querySelectorAll('[data-pick-led]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.ledStyle = btn.dataset.pickLed;
        this._save();
        this.apply();
      });
    });

    document.querySelectorAll('[data-pick-density]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.density = btn.dataset.pickDensity === 'compact' ? 'compact' : 'comfortable';
        this._save();
        this.apply();
      });
    });
  }
}
