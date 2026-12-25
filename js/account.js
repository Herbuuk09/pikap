// Selamlama, profil ve hesap penceresi. Ad ve fotoğraf yalnızca bu telefonda saklanır, internete gönderilmez.
// Güncelleme düğmesi GitHub'daki son sürüme baktırır.
(() => {
  'use strict';
  const { storageGet, storageSet } = window.PikapStorage;
  const PERSON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z"/></svg>';
  const DISCS = ['#c9982e', '#b0532f', '#7d8a4a', '#4f7f86'];
  let name = '', picture = ''; // picture: fotoğraf (data:), 'disc:0' gibi hazır plak ya da boş (adın ilk harfi)

  function greeting(hour = new Date().getHours()) {
    const text = hour < 5 || hour >= 23 ? T`İyi geceler` : hour < 12 ? T`Günaydın` : hour < 18 ? T`İyi günler` : T`İyi akşamlar`;
    return `${text}${name && ` ${name}`}!`;
  }
  function fillAvatar(node) {
    const disc = DISCS[picture.slice(5)] && picture.startsWith('disc:');
    node.style.backgroundImage = picture && !disc ? `url("${picture}")` : '';
    node.style.setProperty('--disc', disc ? DISCS[picture.slice(5)] : '');
    node.classList.toggle('has-photo', Boolean(picture) && !disc);
    node.classList.toggle('has-disc', Boolean(disc));
    if (picture) node.textContent = ''; else if (name) node.textContent = [...name][0].toLocaleUpperCase(PikapText.language); else node.innerHTML = PERSON;
  }
  async function set(change) {
    ({ name, picture } = { name, picture, ...change });
    refresh();
    return storageSet('profile', { name, picture });
  }
  // Fotoğraf, adın ilk harfi ve hazır plaklar; seçilen hemen kaydedilir.
  function pictures(changed) {
    const row = document.createElement('div');
    row.className = 'picture-row';
    const button = (value, label, choose) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'choice';
      node.dataset.picture = value;
      node.setAttribute('aria-label', label);
      node.onclick = choose;
      row.append(node);
      return node;
    };
    const show = () => row.querySelectorAll('.choice').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.picture === (picture.startsWith('data:') ? 'photo' : picture))));
    const note = text => {
      const toast = document.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.textContent = text;
      document.body.append(toast);
      setTimeout(() => toast.remove(), 4500);
    };
    async function use(value) {
      const old = picture;
      if (!await set({ picture: value })) { await set({ picture: old }); throw new Error('Kayıt alanı dolu'); }
      show();
      changed();
    }
    button('photo', T`Fotoğraf seç`, () => window.PikapImages.pick(use, () => note(T`Görsel eklenemedi. Başka bir görsel dene.`))).innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M9 3 7.2 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/></svg>';
    button('', T`Adımın ilk harfi`, () => use('').catch(() => {})).textContent = name ? [...name][0].toLocaleUpperCase(PikapText.language) : '?';
    DISCS.forEach((color, index) => { const node = button(`disc:${index}`, T`Plak ${index + 1}`, () => use(`disc:${index}`).catch(() => {})); node.classList.add('has-disc'); node.style.setProperty('--disc', color); });
    show();
    return row;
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
      <button type="button" class="avatar" aria-label="${T`Profil fotoğrafı`}"></button>
      <input class="group-modal-input" type="text" placeholder="${T`Kullanıcı adı`}" aria-label="${T`Kullanıcı adı`}" autocomplete="off"><p class="field-error" role="alert"></p>
      <div class="account-stats"><div><b>${trackCount}</b><span>${T`parça`}</span></div><div><b>${duration(seconds)}</b><span>${T`dinledin`}</span></div></div>
      <div class="modal-actions"><button type="button" class="modal-btn modal-btn-secondary">${T`İstatistikler`}</button><button class="modal-btn modal-btn-primary">${T`Kaydet`}</button></div>
      <button type="button" class="account-look">${T`Görünüm`}<span>${T`Renk, pikap gövdesi, ana sayfa`}</span></button>
      <button type="button" class="account-login">${T`Şifre ve giriş`}<span>${T`Şifre, Beni hatırla`}</span></button>
      <button type="button" class="account-sound">${T`Ses ayarları`}<span>${T`Ekolayzer, ses eşitleme, geçiş`}</span></button>
      <div class="account-language"><span>${T`Dil`}</span><div class="language-chips" role="group" aria-label="${T`Dil`}"><button type="button" class="range-chip" data-language="tr">Türkçe</button><button type="button" class="range-chip" data-language="en">English</button></div></div>
      <button type="button" class="account-widget">${T`Ana ekrana widget ekle`}<span>${T`Çalan parça ve düğmeler`}</span></button>
      <button type="button" class="account-backup">${T`Yedekleme`}<span>${T`OneDrive veya Google Drive`}</span></button>
      <button type="button" class="account-update">${T`Güncellemeleri denetle`}<span></span></button>
      <button type="button" class="account-signout">${T`Hesaptan çık`}</button>
    </form>`;
    const close = () => overlay.remove();
    const input = overlay.querySelector('input');
    input.value = name;
    const avatar = overlay.querySelector('.avatar');
    fillAvatar(avatar);
    avatar.onclick = () => { const row = overlay.querySelector('.picture-row'); if (row) row.remove(); else avatar.after(pictures(() => fillAvatar(avatar))); };
    overlay.querySelector('.account-look').onclick = () => { close(); window.PikapWelcome.openLook(); };
    overlay.querySelector('.account-login').onclick = () => { close(); window.PikapWelcome.openLogin(); };
    overlay.onclick = event => { if (event.target === overlay) close(); };
    overlay.querySelector('.stats-close').onclick = close;
    overlay.querySelector('.account-sound').onclick = () => { close(); window.PikapPlayback.open(); };
    overlay.querySelectorAll('[data-language]').forEach(button => {
      const active = button.dataset.language === PikapText.language;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.onclick = () => PikapText.setLanguage(button.dataset.language);
    });
    overlay.querySelector('.account-signout').onclick = () => { close(); window.PikapWelcome.signOut(); };
    const widget = overlay.querySelector('.account-widget');
    widget.hidden = !window.PikapNative.canAddWidget();
    widget.onclick = () => { close(); window.PikapNative.addWidget(); };
    overlay.querySelector('.account-backup').onclick = () => { close(); window.PikapBackup.open(); };
    overlay.querySelector('.modal-btn-secondary').onclick = () => { close(); window.PikapPlayer.openStats(); };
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
      const error = window.PikapWelcome.nameError(input.value);
      overlay.querySelector('.field-error').textContent = error;
      if (error) { input.focus(); return; }
      set({ name: input.value.trim().replace(/\s+/g, ' ') });
      close();
    };
    document.body.appendChild(overlay);
  }

  function updateChecked(current) {
    if (current === false) document.querySelector('.account-card')?.parentElement.remove(); // Güncelleme sorusu açılır.
    const note = document.querySelector('.account-update span');
    if (note) note.textContent = current ? T`Uygulama güncel: ${window.PikapNative.version()}` : T`Kontrol edilemedi. İnternet bağlantını kontrol et.`;
  }

  const ready = storageGet('profile').then(saved => {
    if (typeof saved?.name === 'string') name = [...saved.name].slice(0, 20).join('');
    if (typeof saved?.picture === 'string' && /^(disc:[0-3]|data:image\/[a-z]+;base64,[\w+/=]+)$/.test(saved.picture)) picture = saved.picture;
  });
  window.PikapAccount = Object.freeze({ greeting, updateChecked, ready, set, pictures, fill: fillAvatar, get: () => ({ name, picture }) });
  document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('accountBtn').onclick = open;
    await ready;
    refresh();
  });
  // Uygulama saatler sonra yeniden açılınca selam güncellensin.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
