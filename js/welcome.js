// Karşılama: kayıt, giriş ve ilk ayarlar. Hesap yalnızca bu telefondadır; şifre olduğu gibi değil, geri çevrilemeyen özeti saklanır.
(() => {
  'use strict';
  const { storageGet, storageSet, storageRemove } = window.PikapStorage;
  const theme = window.PikapTheme, profile = window.PikapAccount;
  const MIN = 2, MAX = 20, MIN_PASSWORD = 4, ROUNDS = 150000, SHORT_WAIT = 1300;
  const canLock = Boolean(window.crypto?.subtle); // Olmayan telefonda şifre sorulmaz.
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let screen = null, step = '', ownerAsked = null;

  function el(tag, className = '', text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
  }
  function toast(text) {
    document.querySelector('.toast')?.remove();
    const note = el('div', 'toast', text);
    note.setAttribute('role', 'status');
    document.body.append(note);
    setTimeout(() => note.remove(), 4500);
  }

  // ---------- Hesap ----------
  const pack = bytes => btoa(String.fromCharCode(...bytes)), unpack = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  async function digest(password, salt) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return pack(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, key, 256)));
  }
  async function seal(password) {
    if (!password) return null;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return { salt: pack(salt), hash: await digest(password, salt) };
  }
  const matches = async (password, saved) => !saved || await digest(password, unpack(saved.salt)) === saved.hash;
  const enter = () => sessionStorage.setItem('pikap-open', '1'); // Dil değişip sayfa yenilenince yeniden sorulmaz.

  const tidy = name => name.trim().replace(/\s+/g, ' ');
  function nameError(name) {
    const length = [...tidy(name)].length;
    return !length ? T`Kullanıcı adı zorunlu.` : length < MIN || length > MAX ? T`Kullanıcı adı ${MIN}-${MAX} karakter olmalı.` : '';
  }
  const passwordError = password => password && [...password].length < MIN_PASSWORD ? T`Şifre en az ${MIN_PASSWORD} karakter olmalı.` : '';

  // İçinde "Zorunlu alan" ya da "İsteğe bağlı" yazan kutu. Yazmaya başlayınca kaybolur; şifrede yerine Göster düğmesi gelir.
  function field({ label, tag, secret, value = '', check }) {
    const box = el('div', 'field'), input = el('input'), row = el('div', 'field-box'), mark = el('span', 'field-tag', tag), error = el('p', 'field-error');
    input.type = secret ? 'password' : 'text';
    input.placeholder = label;
    input.setAttribute('aria-label', tag ? `${label}, ${tag}` : label);
    input.autocomplete = 'off';
    input.autocapitalize = 'none';
    input.spellcheck = false;
    input.value = value;
    error.setAttribute('role', 'alert');
    const eye = el('button', 'field-eye', T`Göster`);
    eye.onclick = () => {
      input.type = input.type === 'password' ? 'text' : 'password';
      eye.textContent = input.type === 'password' ? T`Göster` : T`Gizle`;
    };
    let touched = false, timer;
    function show(message) {
      error.textContent = message;
      box.classList.toggle('wrong', Boolean(message));
      input.setAttribute('aria-invalid', String(Boolean(message)));
      return !message;
    }
    function refresh() {
      mark.hidden = Boolean(input.value) || !tag;
      eye.hidden = !secret || !input.value;
    }
    input.oninput = () => {
      refresh();
      clearTimeout(timer);
      if (secret) { show(touched ? check(input.value) : ''); return; }
      // Uzun ad hemen, kısa ad yazmayı bırakınca uyarılır.
      const error = check(input.value), long = [...tidy(input.value)].length > MAX;
      show(long ? error : '');
      if (error && !long) timer = setTimeout(() => show(error), SHORT_WAIT);
    };
    input.onblur = () => { if (secret && input.value) { touched = true; show(check(input.value)); } };
    row.append(input, mark, eye);
    box.append(row, error);
    refresh();
    return { box, input, show, valid() { clearTimeout(timer); touched = true; const good = show(check(input.value)); if (!good) input.focus(); return good; } };
  }
  function rememberRow(on) {
    const button = el('button', 'switch-row remember');
    button.setAttribute('role', 'switch');
    button.innerHTML = '<span><b></b><small></small></span><i></i>';
    button.querySelector('b').textContent = T`Beni hatırla`;
    const show = () => {
      button.setAttribute('aria-checked', String(on));
      button.querySelector('small').textContent = on ? T`Uygulama doğrudan açılır.` : T`Her açılışta giriş ekranı gelir.`;
    };
    button.onclick = () => { on = !on; show(); };
    show();
    return { button, value: () => on };
  }
  const primary = text => { const button = el('button', 'modal-btn modal-btn-primary welcome-go', text); button.type = 'submit'; return button; };
  // Çift dokunma iki kez kaydetmesin.
  function onSubmit(form, action) {
    let busy = false;
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      try { await action(); } catch (error) { console.warn('Hesap işlemi yapılamadı', error); toast(T`Olmadı. Yeniden dene.`); } finally { busy = false; }
    };
  }

  // ---------- Ekranlar ----------
  function hero(text) {
    const box = el('div', 'welcome-hero');
    box.innerHTML = '<div class="welcome-disc" aria-hidden="true"><span>PIKAP</span></div><h1></h1>';
    box.querySelector('h1').textContent = text;
    return box;
  }
  function put(name, ...nodes) {
    step = name;
    screen.className = `welcome welcome-${name}`;
    screen.replaceChildren(...nodes);
    screen.scrollTop = 0;
  }
  // Eski ekran yana kayıp söner, yenisi parça parça öteki yandan gelir. way: 1 ileri, -1 geri
  let moving = false;
  const pieces = () => [...screen.children].flatMap(node => node.matches('form') ? [...node.children] : node);
  async function slide(way, name, ...nodes) {
    if (still.matches || !step) { put(name, ...nodes); return; }
    if (moving) return;
    moving = true;
    screen.style.pointerEvents = 'none';
    await Promise.all(pieces().map(node => node.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-56 * way}px)` }], { duration: 220, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished));
    put(name, ...nodes);
    pieces().forEach((node, index) => node.animate([{ opacity: 0, transform: `translateX(${72 * way}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, delay: index * 55, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }));
    screen.style.pointerEvents = '';
    moving = false;
  }
  const dots = active => { const row = el('div', 'welcome-dots'); row.setAttribute('aria-hidden', 'true'); for (let i = 0; i < 3; i++) row.append(el('i', i === active ? 'active' : '')); return row; };

  // Kayıttan vazgeçip ya da girişi atlayıp öteki profile geçilebilir.
  function addProfiles(form) {
    profile.otherProfiles().then(rows => {
      if (!rows.length) return;
      const box = el('div', 'welcome-profiles');
      box.append(el('p', 'welcome-note', T`Diğer profiller`), ...rows);
      form.append(box);
    });
  }
  function registerForm() {
    const form = el('form', 'welcome-form'), old = profile.get().name;
    form.noValidate = true;
    const name = field({ label: T`Kullanıcı adı`, tag: T`Zorunlu alan`, value: old, check: nameError });
    const password = field({ label: T`Şifre`, tag: T`İsteğe bağlı`, secret: true, check: passwordError });
    password.input.autocomplete = 'new-password';
    const remember = rememberRow(true);
    form.append(name.box);
    if (canLock) form.append(password.box);
    form.append(remember.button, primary(T`Kaydol`));
    addProfiles(form);
    onSubmit(form, async () => {
      const good = name.valid();
      if (!password.valid() || !good) { if (!good) name.input.focus(); return; }
      const sealed = await seal(password.input.value);
      if (!await storageSet('account', { remember: remember.value(), password: sealed })) throw new Error('Kayıt alanı dolu');
      profile.set({ name: tidy(name.input.value) });
      enter();
      if (await storageGet('profile-since')) { finish(); return; } // Sonradan eklenen profile özelleştirmeler sorulmaz.
      storageSet('welcome-step', 'look');
      lookScreen();
    });
    return form;
  }
  // Plak dört tur döner, sonra yukarı kayar ve form belirir. Dokununca beklemeden geçer.
  function registerScreen() {
    const top = hero(T`HOŞ GELDİN :)`), form = registerForm();
    put('intro', top);
    let done = false;
    const next = () => {
      if (done || step !== 'intro') return;
      done = true;
      const before = top.getBoundingClientRect();
      step = 'register';
      screen.className = 'welcome welcome-register';
      screen.append(form);
      if (still.matches) return;
      const after = top.getBoundingClientRect(), easing = 'cubic-bezier(.3,0,.1,1)';
      top.animate([{ transform: `translateY(${before.top + before.height / 2 - after.top - after.height / 2}px) scale(${before.height / after.height})` }, { transform: 'none' }], { duration: 700, easing });
      form.animate([{ opacity: 0, transform: 'translateY(60px)' }, { opacity: 1, transform: 'none' }], { duration: 550, delay: 250, easing, fill: 'backwards' });
    };
    screen.onclick = next;
    setTimeout(next, still.matches ? 1200 : 4400);
  }

  async function loginScreen() {
    const account = await storageGet('account'), form = el('form', 'welcome-form');
    form.noValidate = true;
    const who = el('div', 'welcome-who'), picture = el('div', 'avatar');
    profile.fill(picture);
    who.append(picture, el('b', '', profile.get().name));
    form.append(who);
    const password = field({ label: T`Şifre`, secret: true, check: () => '' });
    password.input.autocomplete = 'current-password';
    const remember = rememberRow(account.remember);
    if (account.password) form.append(password.box);
    form.append(remember.button, primary(T`Giriş yap`));
    onSubmit(form, async () => {
      if (!await matches(password.input.value, account.password)) {
        password.show(password.input.value ? T`Şifre yanlış.` : T`Şifreni yaz.`);
        password.input.focus();
        return;
      }
      await storageSet('account', { remember: remember.value(), password: account.password });
      enter();
      if (await storageGet('welcome-step')) lookScreen(); else finish();
    });
    if (account.password) {
      const forgot = el('button', 'welcome-link', T`Şifremi unuttum`);
      forgot.onclick = () => forgotPassword(async () => { enter(); if (await storageGet('welcome-step')) lookScreen(); else finish(); });
      form.append(forgot);
    }
    addProfiles(form);
    put('login', hero(T`TEKRAR HOŞ GELDİN :)`), form);
  }

  // Sıfırlama e-postası gönderilemez; telefonun kendi kilidini açabilen kişi şifreyi kaldırabilir.
  function forgotPassword(after) {
    ownerAsked = after;
    window.PikapNative.confirmOwner(T`Şifreni kaldır`, T`Pikap şifresini kaldırmak için telefonunun kilidini aç.`);
  }
  async function ownerConfirmed(result) {
    const after = ownerAsked;
    ownerAsked = null;
    if (!after) return;
    if (result === 'missing') { toast(T`Telefonunda ekran kilidi yok. Önce bir ekran kilidi koy, sonra yeniden dene.`); return; }
    if (result !== 'yes') return;
    await storageSet('account', { ...await storageGet('account'), password: null, signedOut: false });
    toast(T`Şifre kaldırıldı. Hesap bölümünden yenisini koyabilirsin.`);
    after();
  }

  // ---------- Özelleştirme parçaları (Hesap > Görünüm de kullanır) ----------
  function choices(label, items, current, change) {
    const row = el('div', 'choice-row');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', label);
    items.forEach(([value, name, paint]) => {
      const button = el('button', 'choice');
      button.dataset.value = value;
      button.setAttribute('aria-label', name);
      button.style.background = paint;
      const show = () => button.setAttribute('aria-pressed', String(current() === value));
      button.onclick = () => { change(value); row.querySelectorAll('.choice').forEach(node => node.setAttribute('aria-pressed', String(node === button))); };
      show();
      row.append(button);
    });
    return row;
  }
  const section = (title, ...nodes) => { const box = el('section', 'welcome-section'); box.append(el('h2', '', title), ...nodes); return box; };
  const colorRow = () => choices(T`Uygulama rengi`, [['gold', T`Altın`], ['brick', T`Kiremit`], ['green', T`Yeşil`], ['blue', T`Mavi`], ['purple', T`Mor`], ['rose', T`Gül`]].map(([value, name]) => [value, name, theme.COLORS[value]]), () => theme.get().color, color => theme.set({ color }));
  const bodyRow = () => choices(T`Pikap gövdesi`, [['dark', T`Koyu`], ['wood', T`Ahşap`], ['cream', T`Krem`]].map(([value, name]) => [value, name, `linear-gradient(150deg, ${theme.BODIES[value]})`]), () => theme.get().body, body => theme.set({ body }));
  function languageRow() {
    const row = el('div', 'language-chips');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', T`Dil`);
    [['tr', 'Türkçe'], ['en', 'English']].forEach(([code, name]) => {
      const button = el('button', 'range-chip', name), active = code === PikapText.language;
      button.dataset.language = code;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.onclick = () => PikapText.setLanguage(code);
      row.append(button);
    });
    return row;
  }

  function lookScreen(way = 1) {
    const form = el('form', 'welcome-form'), rows = el('div', 'sound-rows');
    window.PikapPlayback.settings(rows);
    form.append(section(T`Uygulama rengi`, colorRow()), section(T`Pikap gövdesi`, bodyRow()), section(T`Dil`, languageRow()), section(T`Ayarlar`, rows), primary(T`Devam`));
    form.onsubmit = event => { event.preventDefault(); storageSet('welcome-step', 'songs'); songsScreen(); };
    slide(way, 'look', dots(1), el('h1', '', T`Zevkine göre ayarla`), el('p', 'welcome-note', T`Hepsini sonra Hesap bölümünden değiştirebilirsin.`), form);
  }
  function songsScreen() {
    const form = el('form', 'welcome-form'), who = el('div', 'welcome-who'), picture = el('div', 'avatar');
    profile.fill(picture);
    who.append(picture, el('b', '', profile.get().name));
    const skip = el('button', 'welcome-link welcome-skip', T`Eklemeden devam et`);
    skip.onclick = finish;
    form.append(who, section(T`Profil fotoğrafı`, profile.pictures(() => profile.fill(picture))),
      section(T`Parça ekle`, el('p', 'welcome-note', T`Telefonundaki şarkıları seç. İstediğin zaman Ekle düğmesinden yenilerini eklersin.`)), primary(T`Parça ekle`), skip);
    form.onsubmit = event => { event.preventDefault(); finish(); window.PikapNative.requestSongs(); };
    slide(1, 'songs', dots(2), el('h1', '', T`Son bir adım`), form);
  }
  function finish() {
    storageRemove('welcome-step');
    step = '';
    document.documentElement.classList.remove('welcoming');
    const old = screen;
    screen = null;
    if (still.matches) { old.remove(); return; }
    old.style.pointerEvents = 'none';
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).onfinish = () => old.remove();
  }
  // Geri tuşu: ayarlarda bir adım geri gider; kayıt ve girişte uygulamadan çıkar (null: karşılama açık değil)
  function back() {
    if (!screen) return null;
    if (moving) return true;
    if (step !== 'songs') return false;
    storageSet('welcome-step', 'look');
    lookScreen(-1);
    return true;
  }

  // ---------- Hesap bölümünden açılan pencereler ----------
  function sheet(title, className) {
    const overlay = el('div', 'modal-overlay'), card = el('form', `modal-card ${className}`), head = el('div', 'stats-head'), close = el('button', 'stats-close', '✕');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', title);
    card.noValidate = true;
    close.setAttribute('aria-label', T`Kapat`);
    close.onclick = () => overlay.remove();
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    card.onsubmit = event => event.preventDefault();
    head.append(el('h2', '', title), close);
    card.append(head);
    overlay.append(card);
    document.body.append(overlay);
    return { card, close: () => overlay.remove() };
  }
  function openLook() {
    const { card } = sheet(T`Görünüm`, 'look-card'), rows = el('div', 'sound-rows');
    [['recent', T`Son çalınanlar`], ['lists', T`Çalma Listelerin`], ['top', T`En çok dinlediklerin`]].forEach(([name, label]) => {
      const button = el('button', 'switch-row');
      button.dataset.section = name;
      button.setAttribute('role', 'switch');
      button.innerHTML = '<span><b></b></span><i></i>';
      button.querySelector('b').textContent = label;
      const show = () => button.setAttribute('aria-checked', String(!theme.get().hidden.includes(name)));
      button.onclick = () => {
        const { hidden } = theme.get();
        theme.set({ hidden: hidden.includes(name) ? hidden.filter(other => other !== name) : [...hidden, name] });
        show();
      };
      show();
      rows.append(button);
    });
    card.append(section(T`Uygulama rengi`, colorRow()), section(T`Pikap gövdesi`, bodyRow()), section(T`Ana sayfadaki bölümler`, el('p', 'sound-hint', T`Kapattığın bölüm ana sayfada görünmez.`), rows));
  }
  async function openLogin() {
    const account = await storageGet('account') || { remember: true, password: null }, { card, close } = sheet(T`Şifre ve giriş`, 'login-card');
    const old = field({ label: T`Şu anki şifre`, secret: true, check: () => '' });
    const fresh = field({ label: account.password ? T`Yeni şifre` : T`Şifre`, tag: T`İsteğe bağlı`, secret: true, check: passwordError });
    const remember = rememberRow(account.remember), save = primary(T`Kaydet`);
    fresh.input.autocomplete = 'new-password';
    if (account.password) card.append(old.box);
    if (canLock) card.append(fresh.box);
    card.append(remember.button, el('p', 'welcome-note', T`Şifre, Beni hatırla kapalıyken uygulama açılınca sorulur.`), save);
    const checkOld = async () => {
      if (await matches(old.input.value, account.password)) return true;
      old.show(old.input.value ? T`Şifre yanlış.` : T`Şifreni yaz.`);
      old.input.focus();
      return false;
    };
    if (account.password) {
      const remove = el('button', 'welcome-link', T`Şifreyi kaldır`), forgot = el('button', 'welcome-link', T`Şifremi unuttum`);
      remove.onclick = async () => { if (!await checkOld()) return; await storageSet('account', { ...account, password: null }); close(); toast(T`Şifre kaldırıldı.`); };
      forgot.onclick = () => forgotPassword(close);
      card.append(remove, forgot);
    }
    onSubmit(card, async () => {
      if (!fresh.valid()) return;
      // Şifreli hesapta her değişiklik için şu anki şifre istenir.
      if (!await checkOld()) return;
      const password = fresh.input.value ? await seal(fresh.input.value) : account.password;
      if (!await storageSet('account', { remember: remember.value(), password })) throw new Error('Kayıt alanı dolu');
      close();
      toast(T`Kaydedildi.`);
    });
  }

  // Yalnızca girişi kapatır; şarkılar, listeler ve ayarlar telefonda kalır.
  function signOut() {
    const { card, close } = sheet(T`Hesaptan çık`, 'signout-card'), actions = el('div', 'modal-actions');
    const cancel = el('button', 'modal-btn modal-btn-secondary', T`Vazgeç`), leave = el('button', 'modal-btn modal-btn-primary', T`Çık`);
    cancel.onclick = close;
    leave.type = 'submit';
    actions.append(cancel, leave);
    card.append(el('p', 'modal-message', T`Giriş ekranına dönersin. Şarkıların, listelerin ve ayarların silinmez.`), actions);
    onSubmit(card, async () => {
      if (!await storageSet('account', { remember: true, password: null, ...await storageGet('account'), signedOut: true })) throw new Error('Kayıt alanı dolu');
      sessionStorage.removeItem('pikap-open');
      window.PikapPlayer.stop();
      window.PikapNative.reload();
    });
  }

  window.PikapWelcome = Object.freeze({ back, signOut, nameError, openLook, openLogin, ownerConfirmed });
  if (theme.start) {
    screen = el('main', 'welcome');
    document.body.append(screen);
    document.addEventListener('DOMContentLoaded', async () => {
      await profile.ready;
      if (theme.start === 'register') registerScreen();
      else if (theme.start === 'login') loginScreen();
      else if (await storageGet('welcome-step') === 'songs') songsScreen(); else lookScreen();
    });
  }
})();
