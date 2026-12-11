// Shared Reusable UI Components (Phase 1 — Design System)
// ConfirmDialog, Collapsible Sidebar, Mobile Drawer, Density Toggle & Effect Search

export function confirmDialog({
  title = 'Confirmer l’action',
  message = 'Êtes-vous sûr de vouloir continuer ?',
  confirmText = 'Confirmer',
  cancelText = 'Annuler',
  danger = true,
} = {}) {
  return new Promise((resolve) => {
    let modal = document.getElementById('confirm-dialog-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'confirm-dialog-modal';
      modal.className = 'modal hidden';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'confirm-dialog-title');
      modal.innerHTML = `
        <div class="modal-backdrop"></div>
        <div class="modal-card confirm-modal-card">
          <div class="modal-header">
            <h3 id="confirm-dialog-title"></h3>
            <button type="button" id="confirm-dialog-x" class="icon-btn" aria-label="Fermer">✕</button>
          </div>
          <div class="modal-body">
            <p id="confirm-dialog-msg" class="muted-sm" style="font-size:14px;line-height:1.5;margin:0;"></p>
            <div class="confirm-actions">
              <button type="button" id="confirm-dialog-cancel" class="btn btn-soft"></button>
              <button type="button" id="confirm-dialog-ok" class="btn"></button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }

    const prevFocus = document.activeElement;
    const titleEl = modal.querySelector('#confirm-dialog-title');
    const msgEl = modal.querySelector('#confirm-dialog-msg');
    const okBtn = modal.querySelector('#confirm-dialog-ok');
    const cancelBtn = modal.querySelector('#confirm-dialog-cancel');
    const xBtn = modal.querySelector('#confirm-dialog-x');
    const backdrop = modal.querySelector('.modal-backdrop');

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmText;
    cancelBtn.textContent = cancelText;
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';

    const finish = (result) => {
      modal.classList.add('hidden');
      document.removeEventListener('keydown', onKey);
      if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      resolve(result);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') finish(false);
    };

    okBtn.onclick = () => finish(true);
    cancelBtn.onclick = () => finish(false);
    xBtn.onclick = () => finish(false);
    backdrop.onclick = () => finish(false);
    document.addEventListener('keydown', onKey);

    modal.classList.remove('hidden');
    cancelBtn.focus();
  });
}

export function initShellUI(app) {
  // 1. Desktop collapsible sidebar (persisted)
  const shell = document.getElementById('app');
  const collapseBtn = document.getElementById('btn-sidebar-collapse');
  const savedCollapsed = localStorage.getItem('wledStudio.sidebarCollapsed') === 'true';
  if (shell && savedCollapsed) shell.classList.add('sidebar-collapsed');
  collapseBtn?.addEventListener('click', () => {
    if (!shell) return;
    const next = shell.classList.toggle('sidebar-collapsed');
    localStorage.setItem('wledStudio.sidebarCollapsed', String(next));
    collapseBtn.setAttribute('aria-expanded', String(!next));
  });

  // 2. Mobile "Plus" drawer sheet for the 4 secondary workspaces
  const drawer = document.getElementById('mobile-more-drawer');
  const openDrawerBtn = document.getElementById('btn-mobile-more');
  const closeDrawer = () => drawer?.classList.add('hidden');
  openDrawerBtn?.addEventListener('click', () => drawer?.classList.toggle('hidden'));
  drawer?.querySelector('.mobile-drawer-backdrop')?.addEventListener('click', closeDrawer);
  drawer?.querySelector('#btn-mobile-drawer-close')?.addEventListener('click', closeDrawer);
  drawer?.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.switchView(btn.dataset.view);
      closeDrawer();
    });
  });

  // 3. Quick workspace shortcut cards in Vue d'ensemble
  document.querySelectorAll('[data-goto-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.switchView(btn.dataset.gotoView);
      if (btn.dataset.gotoSubtab) {
        document.querySelector(`.subtab-btn[data-subtab="${btn.dataset.gotoSubtab}"]`)?.click();
      }
    });
  });

  // 4. Sync persistent TopBar brightness slider with Sidebar brightness slider
  const topBri = document.getElementById('topbar-brightness');
  const topBriVal = document.getElementById('topbar-bri-val');
  const sideBri = document.getElementById('master-brightness');
  if (topBri && sideBri) {
    topBri.addEventListener('input', () => {
      sideBri.value = topBri.value;
      if (topBriVal) topBriVal.textContent = `${topBri.value}%`;
      sideBri.dispatchEvent(new Event('input', { bubbles: true }));
    });
    topBri.addEventListener('change', () => {
      sideBri.value = topBri.value;
      sideBri.dispatchEvent(new Event('change', { bubbles: true }));
    });
    sideBri.addEventListener('input', () => {
      topBri.value = sideBri.value;
      if (topBriVal) topBriVal.textContent = `${sideBri.value}%`;
    });
  }

  // 5. Effects gallery live search filter
  const fxSearch = document.getElementById('fx-search-input');
  fxSearch?.addEventListener('input', () => {
    const q = fxSearch.value.trim().toLowerCase();
    document.querySelectorAll('#view-effects .fx-tile').forEach((tile) => {
      const text = tile.textContent.toLowerCase();
      tile.style.display = (!q || text.includes(q)) ? '' : 'none';
    });
  });
}
