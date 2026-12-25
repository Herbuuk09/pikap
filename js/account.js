// Selamlama ve hesap penceresi. Ad yalnızca bu telefonda saklanır; internete bir şey gönderilmez.
// Güncelleme düğmesi GitHub'daki son sürüme baktırır.
(() => {
  'use strict';
  const { storageGet, storageSet } = window.PikapStorage;
  const PERSON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z"/></svg>';
  let name = '';

  function greeting(hour = new Date().getHours()) {
    const text = hour < 5 || hour >= 23 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
    return `${text}${name && ` ${name}`}!`;
  }
  function fillAvatar(node) {
    if (name) node.textContent = [...name][0].toLocaleUpperCase('tr'); else node.innerHTML = PERSON;
  }
  function refresh() {
    fillAvatar(document.getElementById('accountBtn'));
    if (document.body.dataset.view === 'home') document.getElementById('viewTitle').textContent = greeting();
  }
  function duration(seconds) {
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? `${minutes} dk` : `${Math.floor(minutes / 60)} sa ${minutes % 60} dk`;
  }
  function open() {
    const { trackCount, seconds } = window.PikapPlayer.summary();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<form class="modal-card account-card" role="dialog" aria-label="Hesap">
      <div class="stats-head"><h2>Hesap</h2><button type="button" class="stats-close" aria-label="Kapat">✕</button></div>
      <div class="avatar"></div>
      <input class="group-modal-input" type="text" maxlength="20" placeholder="Adın" aria-label="Adın" autocomplete="off">
      <div class="account-stats"><div><b>${trackCount}</b><span>parça</span></div><div><b>${duration(seconds)}</b><span>dinledin</span></div></div>
      <div class="modal-actions"><button type="button" class="modal-btn modal-btn-secondary">İstatistikler</button><button class="modal-btn modal-btn-primary">Kaydet</button></div>
      <button type="button" class="account-sound">Plak sesi<span></span></button>
      <button type="button" class="account-backup">Yedekleme<span>OneDrive'a yedekle veya geri yükle</span></button>
      <button type="button" class="account-update">Güncellemeleri denetle<span></span></button>
    </form>`;
    const close = () => overlay.remove();
    const input = overlay.querySelector('input');
    input.value = name;
    fillAvatar(overlay.querySelector('.avatar'));
    overlay.onclick = event => { if (event.target === overlay) close(); };
    overlay.querySelector('.stats-close').onclick = close;
    const sound = overlay.querySelector('.account-sound');
    const showSound = () => {
      const on = window.PikapSound.isEnabled();
      sound.setAttribute('aria-pressed', String(on));
      sound.lastChild.textContent = on ? 'Açık: parça başlarken iğne sesi duyulur' : 'Kapalı';
    };
    sound.onclick = () => { window.PikapSound.setEnabled(!window.PikapSound.isEnabled()); showSound(); };
    showSound();
    overlay.querySelector('.account-backup').onclick = () => { close(); window.PikapBackup.open(); };
    overlay.querySelector('.modal-btn-secondary').onclick = () => { close(); document.getElementById('statsBtn').click(); };
    if (!window.PikapNative.selfUpdates()) { // Play Store sürümü: yalnızca sürüm yazar.
      const button = overlay.querySelector('.account-update');
      button.disabled = true;
      button.replaceChildren(document.createElement('span'));
    }
    overlay.querySelector('.account-update span').textContent = `Yüklü sürüm: ${window.PikapNative.version()}`;
    overlay.querySelector('.account-update').onclick = () => {
      overlay.querySelector('.account-update span').textContent = 'Kontrol ediliyor…';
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
    if (note) note.textContent = current ? `Uygulama güncel: ${window.PikapNative.version()}` : 'Kontrol edilemedi. İnternet bağlantını kontrol et.';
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
