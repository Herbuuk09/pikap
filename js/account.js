// Selamlama, profil ve hesap sayfası. Ad ve fotoğraf yalnızca bu telefonda saklanır, internete gönderilmez.
// Güncelleme düğmesi GitHub'daki son sürüme baktırır.
(() => {
  'use strict';
  const { storageGet, storageSet } = window.PikapStorage;
  const PERSON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5z"/></svg>';
  const DISCS = ['#c9982e', '#b0532f', '#7d8a4a', '#4f7f86'];
  let plain = false; // Hesap sayfasında plak yerine yalnızca yuvarlak fotoğraf
  let since = 0; // Sonradan eklenen profilin başlangıcı
  let name = '', picture = ''; // picture: fotoğraf (data:), 'disc:0' gibi hazır plak ya da boş (adın ilk harfi)

  function greeting(hour = new Date().getHours()) {
    const text = hour < 5 || hour >= 23 ? T`İyi geceler` : hour < 12 ? T`Günaydın` : hour < 18 ? T`İyi günler` : T`İyi akşamlar`;
    return `${text}${name && ` ${name}`}!`;
  }
  function fillAvatar(node, who = { name, picture }) {
    const { name, picture } = who;
    const disc = DISCS[picture.slice(5)] && picture.startsWith('disc:');
    node.style.backgroundImage = picture && !disc ? `url("${picture}")` : '';
    node.style.setProperty('--disc', disc ? DISCS[picture.slice(5)] : '');
    node.classList.toggle('has-photo', Boolean(picture) && !disc);
    node.classList.toggle('has-disc', Boolean(disc));
    if (picture) node.textContent = ''; else if (name) node.textContent = [...name][0].toLocaleUpperCase(PikapText.language); else node.innerHTML = PERSON;
  }
  async function set(change) {
    ({ name, picture, plain } = { name, picture, plain, ...change });
    refresh();
    return storageSet('profile', { name, picture, plain });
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
  // Hesap sayfasındaki görünüm: dönen plağın ortasında ya da plaksız.
  function styles(changed) {
    const row = document.createElement('div');
    row.className = 'picture-style';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', T`Fotoğrafın görünümü`);
    const chips = [[false, T`Plağın ortasında`], [true, T`Yalnızca fotoğraf`]].map(([value, label]) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'range-chip';
      chip.textContent = label;
      chip.onclick = () => { set({ plain: value }); show(); changed(); };
      row.append(chip);
      return [value, chip];
    });
    const show = () => chips.forEach(([value, chip]) => { chip.classList.toggle('active', value === plain); chip.setAttribute('aria-pressed', String(value === plain)); });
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
  const svg = path => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const one = (count, word) => PikapText.language === 'en' && count === 1 ? word : '';
  const tile = (name, title, note, path) => `<button type="button" class="account-tile account-${name}">${svg(path)}<b>${title}</b><small>${note}</small></button>`;

  // Hesap sayfası: ortasında kullanıcının fotoğrafı olan dönen plak, dinleme özeti ve dört kutu. Kutuların pencereleri sayfanın üstünde açılır.
  function open() {
    if (document.querySelector('.account-card')) return;
    const { trackCount, groupCount, seconds, since: first } = window.PikapPlayer.summary(), start = since || first;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay account-overlay';
    overlay.innerHTML = `<div class="account-card" role="dialog" aria-label="${T`Hesap`}">
      <div class="stats-head"><h2>${T`Hesap`}</h2><button type="button" class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <button type="button" class="account-record" aria-label="${T`Profil fotoğrafı`}" aria-expanded="false"><span class="account-disc"><span class="avatar"></span></span><i>${svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>')}</i></button>
      <div class="account-pictures"></div>
      <label class="account-name"><span class="name-fit"><input type="text" size="1" aria-label="${T`Kullanıcı adı`}" placeholder="${T`Adını yaz`}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done"></span>${svg('<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>')}</label>
      <p class="field-error" role="alert"></p>
      <p class="account-since"></p>
      <div class="account-stats"><span><b>${trackCount}</b>${one(trackCount, 'song') || T`parça`}</span><span><b>${duration(seconds)}</b>${T`dinledin`}</span><span><b>${groupCount}</b>${one(groupCount, 'playlist') || T`liste`}</span></div>
      <div class="account-tiles">
        ${tile('look', T`Görünüm`, T`Renk, pikap gövdesi`, '<path d="M12 3a9 9 0 1 0 0 18c1.7 0 2-1 1.5-2-.7-1.5.2-3 2-3H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10z"/><path d="M7.5 12h.01M9.5 8h.01M14.5 8h.01"/>')}
        ${tile('sound', T`Ses`, T`Ekolayzer, geçiş, sözler`, '<path d="M6 4v7M6 15v5M12 4v3M12 11v9M18 4v9M18 17v3"/><circle cx="6" cy="13" r="2"/><circle cx="12" cy="9" r="2"/><circle cx="18" cy="15" r="2"/>')}
        ${tile('backup', T`Yedekleme`, T`OneDrive, Google Drive`, '<path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5 4.8 4.8 0 0 1 17.5 18"/><path d="M12 20v-8M9 14.500l3-3 3 3"/>')}
        ${tile('settings', T`Ayarlar`, T`Şifre, dil, güncelleme`, '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2.2 2.200M16.2 16.200l2.2 2.200M18.4 5.600l-2.2 2.200M7.8 16.200l-2.2 2.2"/>')}
      </div>
      <button type="button" class="account-signout">${svg('<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M10 12h10M17 8.5l3.5 3.5-3.5 3.5"/>')}${T`Hesaptan çık`}</button>
    </div>`;
    const part = selector => overlay.querySelector(selector);
    const close = () => overlay.remove();
    const avatar = part('.avatar'), record = part('.account-record'), input = part('.account-name input');
    const fit = () => { input.parentElement.dataset.text = input.value || input.placeholder; }; // Kutu yazı kadar geniştir; kalem adın hemen sağında durur.
    const show = () => { fillAvatar(avatar); record.classList.toggle('plain', plain); if (document.activeElement !== input) { input.value = name; fit(); } };
    show();
    part('.stats-close').onclick = close;
    record.onclick = () => {
      const box = part('.account-pictures'), opened = !box.firstChild;
      box.replaceChildren(...(opened ? [pictures(show), styles(show)] : []));
      record.setAttribute('aria-expanded', String(opened));
    };
    // Ad yerinde düzenlenir ve yazdıkça kaydedilir; geçersiz bırakılırsa eskisine döner.
    input.oninput = () => {
      fit();
      const error = window.PikapWelcome.nameError(input.value);
      part('.field-error').textContent = [...input.value.trim()].length > 2 ? error : ''; // Yazarken yalnızca uzun ad uyarılır.
      if (!error) { set({ name: input.value.trim().replace(/\s+/g, ' ') }); fillAvatar(avatar); }
    };
    input.onkeydown = event => {
      if (event.key !== 'Enter') return;
      const error = window.PikapWelcome.nameError(input.value);
      part('.field-error').textContent = error;
      if (!error) input.blur();
    };
    input.onblur = () => { part('.field-error').textContent = ''; show(); };
    part('.account-since').textContent = start ? T`Standart üyelik (${new Date(start).toLocaleDateString(PikapText.language, { month: 'long', year: 'numeric' })})` : '';
    part('.account-look').onclick = () => window.PikapWelcome.openLook();
    part('.account-sound').onclick = () => window.PikapPlayback.open();
    part('.account-backup').onclick = () => window.PikapBackup.open();
    part('.account-settings').onclick = () => openSettings(close);
    part('.account-signout').onclick = () => window.PikapWelcome.signOut();
    document.body.append(overlay);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) overlay.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }

  // Soldan açılan panel: profil, öteki profiller, istatistikler ve ayarlar. Sağındaki boşluğa dokununca ya da sola kaydırınca kapanır.
  async function openDrawer() {
    if (document.querySelector('.drawer')) return;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay drawer-overlay';
    overlay.innerHTML = `<aside class="drawer" role="dialog" aria-label="${T`Menü`}">
      <button type="button" class="drawer-profile"><span class="avatar"></span><span><b></b><small>${T`Hesabını gör`}</small></span></button>
      <div class="drawer-others"></div>
      <button type="button" class="drawer-row drawer-add">${svg('<path d="M12 5v14M5 12h14"/>')}${T`Profil ekle`}</button>
      <hr>
      <button type="button" class="drawer-row drawer-stats">${svg('<path d="M5 20v-7M12 20V4M19 20v-10"/>')}${T`İstatistikler`}</button>
      <button type="button" class="drawer-row drawer-settings">${svg('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2.2 2.200M16.2 16.200l2.2 2.200M18.4 5.600l-2.2 2.200M7.8 16.200l-2.2 2.2"/>')}${T`Ayarlar`}</button>
    </aside>`;
    const part = selector => overlay.querySelector(selector), drawer = part('.drawer'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let closing = false, offset = 0, drag = null, dragged = false;
    function close() {
      if (closing) return;
      closing = true;
      if (still) { overlay.remove(); return; }
      overlay.style.pointerEvents = 'none';
      drawer.animate([{ transform: `translateX(${offset}px)` }, { transform: 'translateX(-105%)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
      overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).onfinish = () => overlay.remove();
    }
    const leave = action => () => { overlay.remove(); action(); };
    overlay.onclick = event => { if (event.target === overlay) close(); };
    fillAvatar(part('.avatar'));
    part('.drawer-profile b').textContent = name || T`Adını yaz`;
    part('.drawer-profile').onclick = leave(open);
    part('.drawer-stats').onclick = leave(() => window.PikapPlayer.openStats());
    part('.drawer-settings').onclick = leave(() => openSettings(() => {}));
    part('.drawer-add').onclick = () => window.PikapProfiles.add().catch(profileError);
    overlay.addEventListener('pointerdown', event => { dragged = false; if (event.isPrimary) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp }; });
    overlay.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const x = event.clientX - drag.x;
      if (!dragged) {
        if (Math.abs(x) < 10 || Math.abs(x) < Math.abs(event.clientY - drag.y)) return;
        dragged = true;
        overlay.setPointerCapture(event.pointerId);
      }
      offset = Math.min(0, x);
      drawer.style.transform = `translateX(${offset}px)`;
    });
    const end = event => {
      if (drag?.id !== event.pointerId) return;
      const speed = offset / Math.max(1, event.timeStamp - drag.at);
      drag = null;
      if (!dragged) return;
      if (event.type === 'pointerup' && (offset < -70 || offset < -20 && speed < -.4)) { close(); return; }
      drawer.style.transform = '';
      if (!still) drawer.animate([{ transform: `translateX(${offset}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
      offset = 0;
    };
    overlay.addEventListener('touchmove', event => { if (dragged && event.cancelable) event.preventDefault(); }, { passive: false }); // Sonraki dokunuş yutulmasın.
    overlay.addEventListener('pointerup', end);
    overlay.addEventListener('pointercancel', end);
    overlay.addEventListener('click', event => { if (dragged && event.isTrusted) { event.stopPropagation(); dragged = false; } }, true);
    document.body.append(overlay);
    if (!still) {
      drawer.animate([{ transform: 'translateX(-105%)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.25,1)' });
      overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    }
    part('.drawer-others').append(...await otherProfiles());
  }
  const profileError = error => {
    console.warn('Profil değiştirilemedi', error);
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.textContent = T`Profil değiştirilemedi. Telefonda boş yer aç.`;
    document.body.append(toast);
    setTimeout(() => toast.remove(), 4500);
  };
  // Açık olmayan profiller; dokununca o profile geçilir. Giriş ekranı da kullanır.
  async function otherProfiles() {
    return (await window.PikapProfiles.list().catch(() => [])).map(profile => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'drawer-row profile-row';
      button.innerHTML = `<span class="avatar"></span><b></b>${profile.locked ? svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>') : ''}`;
      fillAvatar(button.firstChild, profile);
      button.querySelector('b').textContent = profile.name;
      button.onclick = () => window.PikapProfiles.switchTo(profile.id).catch(profileError);
      return button;
    });
  }
  function askDeleteProfile() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card delete-profile" role="dialog"><p class="modal-message"></p><div class="modal-actions"><button class="modal-btn modal-btn-secondary">${T`Vazgeç`}</button><button class="modal-btn modal-btn-primary">${T`Profili sil`}</button></div></div>`;
    overlay.querySelector('p').textContent = T`"${name}" profili silinsin mi? Listeleri, istatistikleri ve ayarları geri gelmez. Şarkı dosyaların silinmez.`;
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.modal-btn-secondary').onclick = () => overlay.remove();
    overlay.querySelector('.modal-btn-primary').onclick = () => window.PikapProfiles.removeCurrent().catch(profileError);
    document.body.append(overlay);
  }

  function openSettings(closePage) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card settings-card" role="dialog" aria-label="${T`Ayarlar`}">
      <div class="stats-head"><h2>${T`Ayarlar`}</h2><button type="button" class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <button type="button" class="account-login">${T`Şifre ve giriş`}<span>${T`Şifre, Beni hatırla`}</span></button>
      <div class="account-language"><span>${T`Dil`}</span><div class="language-chips" role="group" aria-label="${T`Dil`}"><button type="button" class="range-chip" data-language="tr">Türkçe</button><button type="button" class="range-chip" data-language="en">English</button></div></div>
      <button type="button" class="account-widget">${T`Ana ekrana widget ekle`}<span>${T`Çalan parça ve düğmeler`}</span></button>
      <button type="button" class="account-update">${T`Güncellemeleri denetle`}<span></span></button>
      <button type="button" class="account-delete" hidden>${T`Bu profili sil`}</button>
    </div>`;
    const close = () => overlay.remove();
    window.PikapProfiles.list().then(list => { overlay.querySelector('.account-delete').hidden = !list.length; }, () => {});
    overlay.querySelector('.account-delete').onclick = () => { close(); askDeleteProfile(); };
    overlay.onclick = event => { if (event.target === overlay) close(); };
    overlay.querySelector('.stats-close').onclick = close;
    overlay.querySelector('.account-login').onclick = () => { close(); window.PikapWelcome.openLogin(); };
    overlay.querySelectorAll('[data-language]').forEach(button => {
      const active = button.dataset.language === PikapText.language;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.onclick = () => PikapText.setLanguage(button.dataset.language);
    });
    const widget = overlay.querySelector('.account-widget');
    widget.hidden = !window.PikapNative.canAddWidget();
    widget.onclick = () => { close(); closePage(); window.PikapNative.addWidget(); };
    const update = overlay.querySelector('.account-update');
    if (!window.PikapNative.selfUpdates()) { // Play Store sürümü: yalnızca sürüm yazar.
      update.disabled = true;
      update.replaceChildren(document.createElement('span'));
    }
    const note = update.querySelector('span');
    note.textContent = T`Yüklü sürüm: ${window.PikapNative.version()}`;
    update.onclick = () => {
      note.textContent = T`Kontrol ediliyor…`;
      window.PikapNative.checkForUpdate();
    };
    document.body.append(overlay);
  }

  function updateChecked(current) {
    if (current === false) document.querySelector('.settings-card')?.parentElement.remove(); // Güncelleme sorusu açılır.
    const note = document.querySelector('.account-update span');
    if (note) note.textContent = current ? T`Uygulama güncel: ${window.PikapNative.version()}` : T`Kontrol edilemedi. İnternet bağlantını kontrol et.`;
  }

  const ready = storageGet('profile').then(saved => {
    plain = saved?.plain === true;
    if (typeof saved?.name === 'string') name = [...saved.name].slice(0, 20).join('');
    if (typeof saved?.picture === 'string' && /^(disc:[0-3]|data:image\/[a-z]+;base64,[\w+/=]+)$/.test(saved.picture)) picture = saved.picture;
  });
  storageGet('profile-since').then(time => { if (Number.isFinite(time)) since = time; });
  window.PikapAccount = Object.freeze({ greeting, otherProfiles, updateChecked, ready, set, pictures, fill: fillAvatar, get: () => ({ name, picture }) });
  document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('accountBtn').onclick = openDrawer;
    await ready;
    refresh();
  });
  // Uygulama saatler sonra yeniden açılınca selam güncellensin.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
