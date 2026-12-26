// Telefon katmanı. js/app.js'ten önce yüklenir ve ona PikapLibrary arayüzünü sağlar.
// window.PikapNative: Android'de MainActivity.Bridge, önizlemede mobil/web/onizleme-native.js.
(() => {
  'use strict';
  const native = window.PikapNative;
  const copies = new Map(); // Süren kopyalamalar
  let copyId = 0;
  const { storageGet, storageSet } = window.PikapStorage;
  const CATALOG = 'mobile-library';
  let catalog = [], listed = new Set(); // listed: katalogdaki şarkıların anahtarları
  let ui = null;

  const keyOf = song => `${song.name}::${song.size}`;
  const urlOf = path => native.songUrl ? native.songUrl(path) : 'file://' + path.split('/').map(encodeURIComponent).join('/');
  const withTags = ({ name, size, path, title, artist, album, duration }) => ({ name, size, path, tags: { title, artist, album, duration } });
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Bildirimin kapağı: koyu zeminde şarkının plağı. Android 13 ve sonrası bildirimin renklerini de bundan alır.
  async function drawCover({ color, image }) {
    const SIZE = 512, MID = SIZE / 2, DISC = 184;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const paint = canvas.getContext('2d');
    const circle = (radius, x = MID, y = MID) => { paint.beginPath(); paint.arc(x, y, radius, 0, Math.PI * 2); };
    // Uygulamanın zemini gibi: kahverengi üstünde altın ve kiremit ışıklar. Android bildirimi bu resimle boyar.
    const back = paint.createLinearGradient(0, 0, SIZE, SIZE);
    back.addColorStop(0, '#6b4a1e'); back.addColorStop(.5, '#4a3019'); back.addColorStop(1, '#5a2c1a');
    paint.fillStyle = back;
    paint.fillRect(0, 0, SIZE, SIZE);
    [[60, 40, 330, `rgba(${PikapTheme.rgb()},.55)`], [500, 330, 300, 'rgba(176,83,47,.6)'], [70, 500, 260, `rgba(${PikapTheme.rgb()},.32)`]].forEach(([x, y, radius, light]) => {
      const glow = paint.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, light); glow.addColorStop(1, 'transparent');
      paint.fillStyle = glow;
      paint.fillRect(0, 0, SIZE, SIZE);
    });
    paint.shadowColor = 'rgba(20,10,4,.65)'; paint.shadowBlur = 40; paint.shadowOffsetY = 14;
    paint.fillStyle = '#1c140d'; circle(DISC); paint.fill();
    paint.shadowColor = 'transparent';
    paint.strokeStyle = '#38291b'; paint.lineWidth = 2;
    for (let radius = 84; radius < DISC - 4; radius += 8) { circle(radius); paint.stroke(); }
    const label = image ? 116 : 74;
    // Plağın iki yanındaki ince parıltı
    const shine = paint.createConicGradient(-.9, MID, MID);
    [[0, .26], [.1, 0], [.5, 0], [.6, .2], [.7, 0], [.94, 0], [1, .26]].forEach(([at, light]) => shine.addColorStop(at, `rgba(255,214,150,${light})`));
    paint.fillStyle = shine; circle(DISC); paint.fill();
    paint.strokeStyle = `rgba(${PikapTheme.rgb()},.5)`; paint.lineWidth = 3; circle(DISC); paint.stroke();
    paint.save();
    circle(label); paint.clip();
    paint.fillStyle = color; paint.fillRect(0, 0, SIZE, SIZE);
    if (image) {
      const picture = new Image();
      picture.src = image;
      await picture.decode();
      paint.drawImage(picture, MID - label, MID - label, label * 2, label * 2);
    }
    paint.restore();
    paint.fillStyle = '#0a0805'; circle(9); paint.fill();
    return canvas.toDataURL('image/jpeg', .9);
  }
  let shownCover = '';
  async function publishCover(cover) {
    const key = cover ? cover.color + cover.image : '';
    if (key === shownCover) return;
    shownCover = key;
    try {
      const picture = cover ? await drawCover(cover) : '';
      if (key === shownCover) native.cover(picture); // Çizilirken parça değişmiş olabilir.
    } catch (error) { console.warn('Bildirim kapağı çizilemedi', error); }
  }

  // Bildirimi yalnızca bir şey değiştiğinde günceller; geçen süreyi Android kendisi sayar.
  let last = { key: '', time: 0, at: 0 };
  function publish(state) {
    ui?.update(state);
    publishCover(state.cover);
    if (!state.track) {
      if (last.key) native.state('', '', false, false, 0, 0);
      last.key = '';
      return;
    }
    const now = performance.now();
    const key = JSON.stringify([state.track.title, state.track.artist, state.playing, state.canNavigate, state.duration]);
    const expected = last.time + (state.playing ? (now - last.at) / 1000 : 0);
    if (key === last.key && Math.abs(state.currentTime - expected) < 1.5) return;
    last = { key, time: state.currentTime, at: now };
    native.state(state.track.title, state.track.artist, state.playing, state.canNavigate, state.currentTime, state.duration);
  }

  // Yüzlerce şarkı eklenirken bütün katalog her şarkıda değil, en çok yarım saniyede bir yazılır.
  let catalogTimer = null;
  function saveCatalog() {
    clearTimeout(catalogTimer);
    catalogTimer = null;
    storageSet(CATALOG, catalog);
  }
  const saveSoon = () => { catalogTimer ||= setTimeout(saveCatalog, 500); };
  addEventListener('pagehide', () => { if (catalogTimer) saveCatalog(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && catalogTimer) saveCatalog(); });

  window.PikapLibrary = Object.freeze({
    flush() { if (catalogTimer) saveCatalog(); },
    publish,
    openPlayer: () => ui.openPlayer(),
    showProgress: played => ui?.showProgress(played), // Açılışta son parça çubuktan önce yüklenir
    openLibrary: group => ui.go('library', group),
    async load() {
      catalog = await storageGet(CATALOG) || [];
      listed = new Set(catalog.map(keyOf));
      const found = JSON.parse(await native.exists(JSON.stringify(catalog.map(song => song.path))));
      const songs = catalog.filter((_, index) => found[index]);
      return { missing: catalog.length - songs.length, songs: songs.map(song => ({ ...song, url: urlOf(song.path) })) };
    },
    // Şarkıyı telefondaki Music/Pikap klasörüne kopyalar; kopyanın yerini ve çalma adresini döndürür.
    async save({ name, size, path }) {
      const copy = await new Promise((resolve, reject) => {
        copies.set(++copyId, { resolve, reject });
        native.copySong(copyId, path, name, size);
      });
      const key = keyOf({ name, size });
      if (listed.has(key)) catalog = catalog.filter(song => keyOf(song) !== key);
      listed.add(key);
      catalog.push({ name, size, path: copy });
      saveSoon();
      return { path: copy, url: urlOf(copy) };
    },
    // Listeden çıkarır ve Pikap klasöründeki dosyasını siler.
    async remove(fileKey) {
      const song = catalog.find(item => keyOf(item) === fileKey);
      catalog = catalog.filter(item => item !== song);
      listed.delete(fileKey);
      saveCatalog();
      return !song || native.removeSong(song.path);
    }
  });

  // ---------- Seçilen şarkılar ----------
  function openSheet(title) {
    const overlay = el('div', 'modal-overlay');
    const card = el('div', 'modal-card stats-card song-picker');
    const head = el('div', 'stats-head');
    const close = el('button', 'stats-close', '✕');
    close.setAttribute('aria-label', T`Kapat`);
    close.onclick = () => overlay.remove();
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    head.append(el('h2', '', title), close);
    card.append(head);
    overlay.append(card);
    document.body.append(overlay);
    return { overlay, card };
  }

  function showSongs(songs) {
    if (!songs) {
      const { overlay, card } = openSheet(T`Müzik izni gerekli`);
      const settings = el('button', 'edit-save-btn', T`Ayarları aç`);
      settings.onclick = () => { overlay.remove(); native.openSettings(); };
      card.append(el('p', 'modal-message', T`Pikap klasöründeki şarkıları çalmak için müzik ve ses iznini verin.`), settings);
      return;
    }
    if (!songs.length) return;
    const known = new Set(catalog.map(keyOf)), paths = new Set(catalog.map(song => song.path));
    const chosen = songs.filter(song => !paths.has(song.path) && !known.has(keyOf(song)) && known.add(keyOf(song)));
    if (!chosen.length) { openSheet(T`Zaten ekli`).card.append(el('p', 'modal-message', T`Seçtiğin şarkılar listede var.`)); return; }
    ui.go('home');
    window.PikapPlayer.addSongs(chosen.map(withTags));
  }

  // ---------- Güncelleme ----------
  let updateCard = null;
  function openUpdate(version) {
    updateCard?.remove();
    const overlay = updateCard = el('div', 'modal-overlay'), card = el('div', 'modal-card update-card');
    const later = el('button', 'modal-btn modal-btn-secondary', T`Daha sonra`), start = el('button', 'modal-btn modal-btn-primary', T`Güncelle`);
    const browser = el('button', 'update-browser', T`Tarayıcıda indir`), bar = el('div', 'last-bar'), actions = el('div', 'modal-actions');
    const message = el('p', 'modal-message', T`Pikap ${version} çıktı. Güncellemek ister misin? Şarkıların ve listelerin kalır.`);
    message.setAttribute('role', 'status');
    bar.append(el('i'));
    bar.hidden = browser.hidden = true;
    later.onclick = () => overlay.remove();
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    start.onclick = () => { updateState('progress', '0'); native.startUpdate(); };
    browser.onclick = () => { overlay.remove(); native.openUpdate(); };
    actions.append(later, start);
    card.append(el('h2', 'group-modal-title', T`Yeni sürüm var`), message, bar, actions, browser);
    overlay.append(card);
    document.body.append(overlay);
  }
  function updateState(state, detail) {
    if (!updateCard?.isConnected) return;
    const part = selector => updateCard.querySelector(selector);
    const start = part('.modal-btn-primary');
    part('.modal-message').textContent = {
      progress: T`İndiriliyor… %${detail}`,
      permission: T`Açılan ekranda Pikap için “Bu kaynaktan izin ver”i aç, sonra geri dön. Bu yalnızca bir kez gerekir.`,
      confirm: T`İndi. Açılan pencerede Güncelle'ye dokun.`,
      failed: state === 'failed' && T(detail)
    }[state];
    part('.last-bar').hidden = state !== 'progress';
    if (state === 'progress') part('.last-bar i').style.width = `${detail}%`;
    start.disabled = state === 'progress';
    start.textContent = state === 'progress' ? T`İndiriliyor` : state === 'failed' ? T`Tekrar dene` : T`Güncelle`;
    part('.update-browser').hidden = state !== 'failed';
  }

  // ---------- Sayfalar ve alt çubuk ----------
  // Çalma şeridi: sola kaydırınca sonraki, sağa kaydırınca önceki parça.
  let swipeEnabled = false;
  // Oynatıcıda aynı hareket plağı sürükler (disc); plağın değişimini js/app.js canlandırır.
  function enableSwipe(bar, info, { play, disc = false }) {
    const THRESHOLD = 56;
    let drag = null, moved = false;
    const slide = (from, to, options) => info.animate(
      [from, to].map(([x, opacity]) => ({ translate: `${x}px`, opacity })), { duration: 150, easing: 'ease-out', ...options });
    bar.addEventListener('pointerdown', event => {
      moved = false;
      if (!event.isPrimary || event.button !== 0 || play?.contains(event.target)) return;
      drag = { id: event.pointerId, x: event.clientX, offset: 0, scale: disc ? parseFloat(getComputedStyle(bar).zoom) || 1 : 1 };
    });
    bar.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const distance = event.clientX - drag.x;
      if (!moved) {
        if (Math.abs(distance) < 10) return;
        moved = true;
        bar.setPointerCapture(event.pointerId);
      }
      // Geçilecek parça yoksa şerit hafifçe esner ve geri döner.
      drag.offset = (swipeEnabled ? distance : distance * .2) / drag.scale;
      info.style.translate = `${drag.offset}px`;
      if (!disc) info.style.opacity = 1 - Math.min(Math.abs(drag.offset) / 260, .7);
    });
    async function end(event) {
      if (drag?.id !== event.pointerId) return;
      const { offset } = drag, opacity = info.style.opacity || 1;
      drag = null;
      const change = moved && event.type === 'pointerup' && swipeEnabled && Math.abs(offset) >= THRESHOLD;
      const go = () => { if (offset < 0) window.PikapPlayer.next(); else window.PikapPlayer.previous(); };
      if (change && disc) { go(); return; }
      info.style.translate = info.style.opacity = '';
      if (!moved) return;
      if (!change) { slide([offset, opacity], [0, 1]); return; }
      const side = Math.sign(offset);
      await slide([offset, opacity], [side * 160, 0]).finished;
      go();
      slide([side * -90, 0], [0, 1]);
    }
    // Hızlı kaydırmayı tarayıcı savurma sayıp sonraki ilk dokunuşu yutmasın.
    bar.addEventListener('touchmove', event => { if (moved && event.cancelable) event.preventDefault(); }, { passive: false });
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
    bar.addEventListener('click', event => { if (moved && !play?.contains(event.target)) { event.stopPropagation(); moved = false; } }, true);
  }

  function createUI() {
    const icon = path => `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
    const PLAY = 'M8 5v14l11-7z', PAUSE = 'M6 5h4v14H6zm8 0h4v14h-4z';
    const bar = el('div', 'now-bar');
    const info = el('button', 'now-info');
    const title = el('b'), artist = el('span');
    info.append(title, artist);
    const play = el('button', 'now-play');
    const line = el('div', 'now-line'); // Parçanın neresinde olunduğunu gösteren ince çizgi
    line.style.setProperty('--played', document.getElementById('seek').style.getPropertyValue('--played') || 0);
    bar.append(info, play, line);
    const VIEWS = {
      home: [T`Ana Sayfa`, 'M12 3.2 3 10.6V20a1 1 0 0 0 1 1h5.5v-6.5h5V21H20a1 1 0 0 0 1-1v-9.4z'],
      search: [T`Ara`, 'M10.5 3a7.5 7.5 0 1 0 4.6 13.4l4.5 4.5 1.4-1.4-4.5-4.5A7.5 7.5 0 0 0 10.5 3zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z'],
      library: [T`Kitaplığın`, 'M4 4h2v16H4zm4 0h2v16H8zm5.2.6 1.9-.6 5 15.2-1.9.6z']
    };
    const nav = el('nav', 'mobile-nav');
    nav.setAttribute('aria-label', T`Sayfalar`);
    function navButton(label, path, action) {
      const button = el('button');
      const mark = el('span', 'nav-icon');
      mark.innerHTML = icon(path);
      button.append(mark, el('span', '', label));
      button.onclick = action;
      nav.append(button);
      return button;
    }
    const buttons = Object.entries(VIEWS).map(([name, [label, path]]) => [name, navButton(label, path, () => go(name))]);
    const add = navButton(T`Ekle`, 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z', () => {
      window.PikapBurst(add.querySelector('.nav-icon'));
      setTimeout(() => native.requestSongs(), 180); // Baloncuk pencerenin altında kalmadan görünsün.
    });
    add.classList.add('nav-add');
    const dock = el('div', 'dock');
    dock.append(bar, nav);
    document.querySelector('.app').after(dock);

    let view = '', playerOpen = false, playing = null;
    function render() {
      document.body.dataset.view = view;
      document.body.classList.toggle('player-open', playerOpen);
      buttons.forEach(([name, button]) => {
        const active = !playerOpen && name === view;
        button.classList.toggle('active', active);
        button.setAttribute('aria-current', active ? 'page' : 'false');
      });
      window.PikapBubble('nav', nav, playerOpen ? null : nav.querySelector('.active .nav-icon'), view);
    }
    function go(name, group) {
      view = name;
      playerOpen = false;
      render();
      document.getElementById('viewTitle').textContent = view === 'home' ? window.PikapAccount.greeting() : VIEWS[view][0];
      window.PikapPlayer.setView(name, group);
    }
    function openPlayer() {
      document.activeElement?.blur(); // Arama klavyesini kapatır.
      if (!playerOpen) { document.getElementById('deck').scrollTop = 0; window.PikapLyrics.opened(); }
      playerOpen = true;
      render();
    }
    // Altta duran sayfa olduğu gibi kalır: açık grup, arama ve kaydırılan yer.
    function closePlayer() {
      playerOpen = false;
      render();
    }
    info.onclick = openPlayer;
    play.onclick = () => window.PikapPlayer.togglePlayback();
    enableSwipe(bar, info, { play });
    enableSwipe(document.querySelector('.platter-wrap'), document.getElementById('platter'), { disc: true });
    // Basılı tutulan düğmede baloncuğun silik hali belirir.
    dock.addEventListener('pointerdown', event => event.target.closest('button')?.classList.add('pressing'));
    ['pointerup', 'pointercancel'].forEach(type => document.addEventListener(type, () => dock.querySelectorAll('.pressing').forEach(button => button.classList.remove('pressing'))));
    document.getElementById('playerClose').onclick = closePlayer;
    go('home');
    return {
      showProgress: played => line.style.setProperty('--played', played),
      go, openPlayer, closePlayer, atHome: () => view === 'home',
      update({ track, playing: now, canNavigate }) {
        document.body.classList.toggle('has-track', Boolean(track));
        title.textContent = track?.title || '';
        artist.textContent = track?.artist || '';
        swipeEnabled = canNavigate;
        if (playing === now) return;
        playing = now;
        play.innerHTML = icon(now ? PAUSE : PLAY);
        play.setAttribute('aria-label', now ? T`Duraklat` : T`Çal`);
      }
    };
  }

  document.addEventListener('DOMContentLoaded', () => { ui = createUI(); });

  // Android tarafının çağırdığı işlevler.
  window.PikapMobile = Object.freeze({
    songs: showSongs,
    copied(id, path) {
      const { resolve, reject } = copies.get(id);
      copies.delete(id);
      if (path) resolve(path); else reject(new Error('Şarkı kopyalanamadı.'));
    },
    measured: (id, level) => window.PikapPlayback.measured(id, level),
    lyricsSearched: (id, status, body, wait) => window.PikapLyrics.searched(id, status, body, wait),
    lyricsRead: (id, text) => window.PikapLyrics.found(id, text),
    startPlaying: () => window.PikapPlayer.resume(),
    backupState: (state, detail) => window.PikapBackup.state(state, detail),
    backupChosen: text => window.PikapBackup.choose(text),
    backupRestoring: count => window.PikapBackup.restoring(count),
    backupRestored: paths => window.PikapBackup.restored(paths),
    ownerConfirmed: result => window.PikapWelcome.ownerConfirmed(result),
    updateAvailable: openUpdate,
    updateState,
    // true: uygulama güncel, null: kontrol edilemedi, false: yeni sürüm var (ayrıca sorulur)
    updateChecked: current => window.PikapAccount.updateChecked(current),
    command(name, value) {
      const player = window.PikapPlayer;
      ({ toggle: player.togglePlayback, previous: player.previous, next: player.next, stop: player.stop, seek: () => player.seek(value) })[name]?.();
    },
    // true dönerse geri tuşu uygulama içinde işlenmiştir.
    back() {
      const overlay = [...document.querySelectorAll('.modal-overlay')].pop();
      if (overlay) { (overlay.querySelector('.stats-close') || overlay).click(); return true; }
      const welcome = window.PikapWelcome.back();
      if (welcome !== null) return welcome;
      if (document.querySelector('.popover')) { document.body.click(); return true; }
      if (document.body.classList.contains('player-open')) { ui.closePlayer(); return true; }
      if (document.getElementById('selectionBar').classList.contains('show')) { document.getElementById('clearSelectionBtn').click(); return true; }
      if (!document.getElementById('groupBack').hidden) { document.getElementById('groupBack').click(); return true; }
      if (!ui.atHome()) { ui.go('home'); return true; }
      return false;
    }
  });
})();
