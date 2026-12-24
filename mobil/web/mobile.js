// Telefon katmanı. js/app.js'ten önce yüklenir ve ona PikapLibrary arayüzünü sağlar.
// window.PikapNative: Android'de MainActivity.Bridge, önizlemede mobil/web/onizleme-native.js.
(() => {
  'use strict';
  const native = window.PikapNative;
  const copies = new Map(); // Süren kopyalamalar
  let copyId = 0;
  const { storageGet, storageSet } = window.PikapStorage;
  const CATALOG = 'mobile-library';
  let catalog = [];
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

  // Bildirimi yalnızca bir şey değiştiğinde günceller; geçen süreyi Android kendisi sayar.
  let last = { key: '', time: 0, at: 0 };
  function publish(state) {
    ui?.update(state);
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

  window.PikapLibrary = Object.freeze({
    publish,
    openPlayer: () => ui.openPlayer(),
    openLibrary: () => ui.go('library'),
    async load() {
      catalog = await storageGet(CATALOG) || [];
      const found = JSON.parse(native.exists(JSON.stringify(catalog.map(song => song.path))));
      const songs = catalog.filter((_, index) => found[index]);
      return { missing: catalog.length - songs.length, songs: songs.map(song => ({ ...song, url: urlOf(song.path) })) };
    },
    // Şarkıyı telefondaki Music/Pikap klasörüne kopyalar; kopyanın yerini ve çalma adresini döndürür.
    async save({ name, size, path }) {
      const copy = await new Promise((resolve, reject) => {
        copies.set(++copyId, { resolve, reject });
        native.copySong(copyId, path, name);
      });
      catalog = catalog.filter(song => keyOf(song) !== `${name}::${size}`);
      catalog.push({ name, size, path: copy });
      storageSet(CATALOG, catalog);
      return { path: copy, url: urlOf(copy) };
    },
    // Listeden çıkarır ve Pikap klasöründeki kopyayı siler. Özgün dosyaya dokunulmaz.
    async remove(fileKey) {
      const song = catalog.find(item => keyOf(item) === fileKey);
      catalog = catalog.filter(item => item !== song);
      storageSet(CATALOG, catalog);
      return !song || native.removeSong(song.path);
    }
  });

  // ---------- Şarkı seçici ----------
  function openSheet(title) {
    const overlay = el('div', 'modal-overlay');
    const card = el('div', 'modal-card stats-card song-picker');
    const head = el('div', 'stats-head');
    const close = el('button', 'stats-close', '✕');
    close.setAttribute('aria-label', 'Kapat');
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
      const { overlay, card } = openSheet('Müzik izni gerekli');
      const settings = el('button', 'edit-save-btn', 'Ayarları aç');
      settings.onclick = () => { overlay.remove(); native.openSettings(); };
      card.append(el('p', 'modal-message', 'Telefondaki şarkıları listelemek için müzik ve ses iznini verin.'), settings);
      return;
    }
    const known = new Set(catalog.map(keyOf));
    const ownPaths = new Set(catalog.map(song => song.path));
    const available = songs.filter(song => !ownPaths.has(song.path) && !known.has(keyOf(song)) && known.add(keyOf(song)));
    const { overlay, card } = openSheet('Şarkı ekle');
    if (!available.length) {
      card.append(el('p', 'modal-message', songs.length ? 'Telefondaki bütün şarkılar zaten ekli.' : 'Telefonda şarkı bulunamadı. Şarkılarınızı Music veya Download klasörüne koyun.'));
      return;
    }
    const chosen = new Set();
    const search = el('input', 'group-modal-input');
    search.placeholder = 'Şarkı ara...';
    search.setAttribute('aria-label', 'Eklenecek şarkı ara');
    const all = el('label', 'popover-item');
    const allBox = el('input'); allBox.type = 'checkbox';
    all.append(allBox, el('span', '', 'Tümünü seç'));
    const list = el('div', 'group-track-list');
    const save = el('button', 'edit-save-btn');
    const rows = available.map(song => {
      const row = el('label', 'popover-item');
      const box = el('input'); box.type = 'checkbox';
      const text = song.artist ? `${song.title || song.name} — ${song.artist}` : song.title || song.name;
      box.onchange = () => { if (box.checked) chosen.add(song); else chosen.delete(song); refresh(); };
      row.append(box, el('span', '', text));
      list.append(row);
      return { song, row, box, text: text.toLocaleLowerCase('tr') };
    });
    const visible = () => rows.filter(item => !item.row.hidden);
    function refresh() {
      const shown = visible();
      allBox.checked = shown.length > 0 && shown.every(item => item.box.checked);
      save.disabled = !chosen.size;
      save.textContent = chosen.size ? `${chosen.size} şarkıyı ekle` : 'Şarkı seçin';
    }
    allBox.onchange = () => {
      const checked = allBox.checked;
      visible().forEach(item => { item.box.checked = checked; if (checked) chosen.add(item.song); else chosen.delete(item.song); });
      refresh();
    };
    search.oninput = () => {
      const query = search.value.trim().toLocaleLowerCase('tr');
      rows.forEach(item => { item.row.hidden = !item.text.includes(query); });
      refresh();
    };
    save.onclick = () => { overlay.remove(); ui.go('home'); window.PikapPlayer.addSongs(available.filter(song => chosen.has(song)).map(withTags)); };
    card.append(search, all, list, save);
    refresh();
  }

  // ---------- Sayfalar ve alt çubuk ----------
  // Çalma şeridi: sola kaydırınca sonraki, sağa kaydırınca önceki parça.
  let swipeEnabled = false;
  function enableSwipe(bar, info, play) {
    const THRESHOLD = 56;
    let drag = null, moved = false;
    const slide = (from, to, options) => info.animate(
      [from, to].map(([x, opacity]) => ({ transform: `translateX(${x}px)`, opacity })), { duration: 150, easing: 'ease-out', ...options });
    bar.addEventListener('pointerdown', event => {
      moved = false;
      if (!event.isPrimary || event.button !== 0 || play.contains(event.target)) return;
      drag = { id: event.pointerId, x: event.clientX, offset: 0 };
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
      drag.offset = swipeEnabled ? distance : distance * .2;
      info.style.transform = `translateX(${drag.offset}px)`;
      info.style.opacity = 1 - Math.min(Math.abs(drag.offset) / 260, .7);
    });
    async function end(event) {
      if (drag?.id !== event.pointerId) return;
      const { offset } = drag, opacity = info.style.opacity || 1;
      drag = null;
      info.style.transform = info.style.opacity = '';
      if (!moved) return;
      if (event.type !== 'pointerup' || !swipeEnabled || Math.abs(offset) < THRESHOLD) { slide([offset, opacity], [0, 1]); return; }
      const side = Math.sign(offset);
      await slide([offset, opacity], [side * 160, 0]).finished;
      if (side < 0) window.PikapPlayer.next(); else window.PikapPlayer.previous();
      slide([side * -90, 0], [0, 1]);
    }
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
    bar.addEventListener('click', event => { if (moved && !play.contains(event.target)) { event.stopPropagation(); moved = false; } }, true);
  }

  function createUI() {
    const icon = path => `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
    const PLAY = 'M8 5v14l11-7z', PAUSE = 'M6 5h4v14H6zm8 0h4v14h-4z';
    const bar = el('div', 'now-bar');
    const info = el('button', 'now-info');
    const title = el('b'), artist = el('span');
    info.append(title, artist);
    const play = el('button', 'now-play');
    bar.append(info, play);
    const VIEWS = {
      home: ['Ana Sayfa', 'M12 3.2 3 10.6V20a1 1 0 0 0 1 1h5.5v-6.5h5V21H20a1 1 0 0 0 1-1v-9.4z'],
      search: ['Ara', 'M10.5 3a7.5 7.5 0 1 0 4.6 13.4l4.5 4.5 1.4-1.4-4.5-4.5A7.5 7.5 0 0 0 10.5 3zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z'],
      library: ['Kitaplığın', 'M4 4h2v16H4zm4 0h2v16H8zm5.2.6 1.9-.6 5 15.2-1.9.6z']
    };
    const nav = el('nav', 'mobile-nav');
    nav.setAttribute('aria-label', 'Sayfalar');
    function navButton(label, path, action) {
      const button = el('button');
      const mark = el('span', 'nav-icon');
      mark.innerHTML = icon(path);
      button.append(mark, el('span', '', label));
      button.onclick = action;
      nav.append(button);
      return button;
    }
    const buttons = Object.entries(VIEWS).map(([name, [label, path]]) => [name, navButton(label, path, () => {
      go(name);
      if (name === 'search') document.getElementById('searchInput').focus();
    })]);
    const add = navButton('Ekle', 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z', () => {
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
      document.getElementById('viewTitle').textContent = view === 'home' ? window.PikapAccount.greeting() : VIEWS[view][0];
      buttons.forEach(([name, button]) => {
        const active = !playerOpen && name === view;
        button.classList.toggle('active', active);
        button.setAttribute('aria-current', active ? 'page' : 'false');
      });
      window.PikapBubble('nav', nav, playerOpen ? null : nav.querySelector('.active .nav-icon'), view);
    }
    function go(name) {
      view = name;
      playerOpen = false;
      render();
      window.PikapPlayer.setView(name);
    }
    function openPlayer() {
      document.activeElement?.blur(); // Arama klavyesini kapatır.
      playerOpen = true;
      render();
    }
    info.onclick = openPlayer;
    play.onclick = () => window.PikapPlayer.togglePlayback();
    enableSwipe(bar, info, play);
    document.getElementById('playerClose').onclick = () => go('home');
    go('home');
    return {
      go, openPlayer, atHome: () => view === 'home' && !playerOpen,
      update({ track, playing: now, canNavigate }) {
        document.body.classList.toggle('has-track', Boolean(track));
        title.textContent = track?.title || '';
        artist.textContent = track?.artist || '';
        swipeEnabled = canNavigate;
        if (playing === now) return;
        playing = now;
        play.innerHTML = icon(now ? PAUSE : PLAY);
        play.setAttribute('aria-label', now ? 'Duraklat' : 'Çal');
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
    updateAvailable(version) {
      const overlay = el('div', 'modal-overlay'), card = el('div', 'modal-card update-card'), actions = el('div', 'modal-actions');
      const later = el('button', 'modal-btn modal-btn-secondary', 'Daha sonra');
      const update = el('button', 'modal-btn modal-btn-primary', 'Güncelle');
      later.onclick = () => overlay.remove();
      update.onclick = () => { overlay.remove(); native.openUpdate(); };
      overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
      actions.append(later, update);
      card.append(el('h2', 'group-modal-title', 'Yeni sürüm var'),
        el('p', 'modal-message', `Pikap ${version} çıktı. Güncellemek ister misin? İnen dosyaya dokunup kur; şarkıların ve listelerin kalır.`), actions);
      overlay.append(card);
      document.body.append(overlay);
    },
    command(name, value) {
      const player = window.PikapPlayer;
      ({ toggle: player.togglePlayback, previous: player.previous, next: player.next, seek: () => player.seek(value) })[name]?.();
    },
    // true dönerse geri tuşu uygulama içinde işlenmiştir.
    back() {
      const overlay = [...document.querySelectorAll('.modal-overlay')].pop();
      if (overlay) { (overlay.querySelector('.stats-close') || overlay).click(); return true; }
      if (document.querySelector('.popover')) { document.body.click(); return true; }
      if (document.getElementById('selectionBar').classList.contains('show')) { document.getElementById('clearSelectionBtn').click(); return true; }
      if (!ui.atHome()) { ui.go('home'); return true; }
      return false;
    }
  });
})();
