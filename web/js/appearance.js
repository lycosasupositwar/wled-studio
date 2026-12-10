// Appearance Manager: 5 Themes + 6 UI Layouts + 6 Accent Colors + 3 LED Preview Styles

export class AppearanceManager {
  constructor(app) {
    this.app = app;
    this.modal = document.getElementById('appearance-modal');
    this.state = {
      theme: localStorage.getItem('wledStudio.theme') || 'neon',
      layout: localStorage.getItem('wledStudio.layout') || 'studio',
      accent: localStorage.getItem('wledStudio.accent') || 'violet',
      ledStyle: localStorage.getItem('wledStudio.ledStyle') || 'round',
    };

    // Auto-select Home Assistant theme + Topbar Tabs layout when opened inside HA Ingress for the first time!
    if (!localStorage.getItem('wledStudio.theme') && location.pathname.includes('/hassio_ingress/')) {
      this.state.theme = 'ha';
      this.state.layout = 'topbar-tabs';
    }

    this.apply();
    this._bindEvents();
  }

  apply() {
    const html = document.documentElement;
    html.dataset.theme = this.state.theme;
    html.dataset.layout = this.state.layout;
    if (this.state.accent === 'violet') {
      delete html.dataset.accent;
    } else {
      html.dataset.accent = this.state.accent;
    }

    if (this.app.pipeline) {
      this.app.pipeline.ledStyle = this.state.ledStyle;
      this.app.pipeline.ledMode = this.state.ledStyle !== 'pixel';
    }

    // Update active state on picker buttons
    document.querySelectorAll('[data-pick-theme]').forEach((b) =>
      b.classList.toggle('active', b.dataset.pickTheme === this.state.theme)
    );
    document.querySelectorAll('[data-pick-layout]').forEach((b) =>
      b.classList.toggle('active', b.dataset.pickLayout === this.state.layout)
    );
    document.querySelectorAll('[data-pick-accent]').forEach((b) =>
      b.classList.toggle('active', b.dataset.pickAccent === this.state.accent)
    );
    document.querySelectorAll('[data-pick-led]').forEach((b) =>
      b.classList.toggle('active', b.dataset.pickLed === this.state.ledStyle)
    );
  }

  _save() {
    localStorage.setItem('wledStudio.theme', this.state.theme);
    localStorage.setItem('wledStudio.layout', this.state.layout);
    localStorage.setItem('wledStudio.accent', this.state.accent);
    localStorage.setItem('wledStudio.ledStyle', this.state.ledStyle);
  }

  open() {
    this.modal?.classList.remove('hidden');
  }

  close() {
    this.modal?.classList.add('hidden');
  }

  _bindEvents() {
    document.getElementById('btn-open-appearance')?.addEventListener('click', () => this.open());
    document.getElementById('appearance-close')?.addEventListener('click', () => this.close());
    this.modal?.querySelector('.modal-backdrop')?.addEventListener('click', () => this.close());

    document.querySelectorAll('[data-pick-theme]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.theme = b.dataset.pickTheme;
        this._save();
        this.apply();
      });
    });
    document.querySelectorAll('[data-pick-layout]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.layout = b.dataset.pickLayout;
        this._save();
        this.apply();
      });
    });
    document.querySelectorAll('[data-pick-accent]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.accent = b.dataset.pickAccent;
        this._save();
        this.apply();
      });
    });
    document.querySelectorAll('[data-pick-led]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.ledStyle = b.dataset.pickLed;
        this._save();
        this.apply();
      });
    });
  }
}
