// Selamlama ve hesap penceresi. Ad yalnızca bu telefonda saklanır; internete bir şey gönderilmez.
// Güncelleme düğmesi GitHub'daki son sürüme baktırır.
(() => {
  'use strict';
  const { storageGet, storageSet } = window.PikapStorage;
  const PERSON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z"/></svg>';
  let name = '';

  function greeting(hour = new Date().getHours()) {
    const text = hour < 5 || hour >= 23 ? T`İyi geceler` : hour < 12 ? T`Günaydın` : hour < 18 ? T`İyi günler` : T`İyi akşamlar`;
    return `${text}${name && ` ${name}`}!`;
  }
  function fillAvatar(node) {
    if (name) node.textContent = [...name][0].toLocaleUpperCase(PikapText.language); else node.innerHTML = PERSON;
  }
  function refresh() {
    fillAvatar(document.getElementById('accountBtn'));
    if (document.body.dataset.view === 'home') document.getElementById('viewTitle').textContent = greeting();
  }
  function duration(seconds) {
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? T`${minutes} dk` : T`${Math.floor(minutes / 60)} sa ${minutes % 60} dk`;
  }
  function open() {
    const { trackCount, seconds } = window.PikapPlayer.summary();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<form class="modal-card account-card" role="dialog" aria-label="${T`Hesap`}">
      <div class="stats-head"><h2>${T`Hesap`}</h2><button type="button" class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <div class="avatar"></div>
      <input class="group-modal-input" type="text" maxlength="20" placeholder="${T`Adın`}" aria-label="${T`Adın`}" autocomplete="off">
      <div class="account-stats"><div><b>${trackCount}</b><span>${T`parça`}</span></div><div><b>${duration(seconds)}</b><span>${T`dinledin`}</span></div></div>
      <div class="modal-actions"><button type="button" class="modal-btn modal-btn-secondary">${T`İstatistikler`}</button><button class="modal-btn modal-btn-primary">${T`Kaydet`}</button></div>
      <button type="button" class="account-sound">${T`Ses ayarları`}<span>${T`Ekolayzer, ses eşitleme, geçiş`}</span></button>
      <div class="account-language"><span>${T`Dil`}</span><div class="language-chips" role="group" aria-label="${T`Dil`}"><button type="button" class="range-chip" data-language="tr">Türkçe</button><button type="button" class="range-chip" data-language="en">English</button></div></div>
      <button type="button" class="account-widget">${T`Ana ekrana widget ekle`}<span>${T`Çalan parça ve düğmeler`}</span></button>
      <button type="button" class="account-backup">${T`Yedekleme`}<span>${T`OneDrive veya Google Drive`}</span></button>
      <button type="button" class="account-update">${T`Güncellemeleri denetle`}<span></span></button>
    </form>`;
    const close = () => overlay.remove();
    const input = overlay.querySelector('input');
    input.value = name;
    fillAvatar(overlay.querySelector('.avatar'));
    overlay.onclick = event => { if (event.target === overlay) close(); };
    overlay.querySelector('.stats-close').onclick = close;
    overlay.querySelector('.account-sound').onclick = () => { close(); window.PikapPlayback.open(); };
    overlay.querySelectorAll('[data-language]').forEach(button => {
      const active = button.dataset.language === PikapText.language;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.onclick = () => PikapText.setLanguage(button.dataset.language);
    });
    const widget = overlay.querySelector('.account-widget');
    widget.hidden = !window.PikapNative.canAddWidget();
    widget.onclick = () => { close(); window.PikapNative.addWidget(); };
    overlay.querySelector('.account-backup').onclick = () => { close(); window.PikapBackup.open(); };
    overlay.querySelector('.modal-btn-secondary').onclick = () => { close(); document.getElementById('statsBtn').click(); };
    if (!window.PikapNative.selfUpdates()) { // Play Store sürümü: yalnızca sürüm yazar.
      const button = overlay.querySelector('.account-update');
      button.disabled = true;
      button.replaceChildren(document.createElement('span'));
    }
    overlay.querySelector('.account-update span').textContent = T`Yüklü sürüm: ${window.PikapNative.version()}`;
    overlay.querySelector('.account-update').onclick = () => {
      overlay.querySelector('.account-update span').textContent = T`Kontrol ediliyor…`;
      window.PikapNative.checkForUpdate();
    };
    overlay.querySelector('form').onsubmit = event => {
      event.preventDefault();
      name = input.value.trim().replace(/\s+/g, ' ');
      storageSet('profile', { name });
      refresh();
      close();
    };
    document.body.appendChild(overlay);
  }

  function updateChecked(current) {
    if (current === false) document.querySelector('.account-card')?.parentElement.remove(); // Güncelleme sorusu açılır.
    const note = document.querySelector('.account-update span');
    if (note) note.textContent = current ? T`Uygulama güncel: ${window.PikapNative.version()}` : T`Kontrol edilemedi. İnternet bağlantını kontrol et.`;
  }

  window.PikapAccount = Object.freeze({ greeting, updateChecked });
  document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('accountBtn').onclick = open;
    const saved = await storageGet('profile');
    if (typeof saved?.name === 'string') name = saved.name.slice(0, 20);
    refresh();
  });
  // Uygulama saatler sonra yeniden açılınca selam güncellensin.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
