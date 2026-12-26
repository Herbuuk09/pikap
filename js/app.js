(() => {
  'use strict';
  // İki oynatıcı: biri çalar, öteki kesintisiz geçişte sıradaki şarkıyı üstlenir. audio her zaman geçerli olandır.
  const players = [document.getElementById('audio'), new Audio()];
  players[1].preload = 'metadata';
  document.body.append(players[1]);
  let audio = players[0];
  const onAudio = (type, action) => players.forEach(player => player.addEventListener(type, event => { if (player === audio) action(event); }));
  const platter = document.getElementById('platter');
  const tonearm = document.getElementById('tonearm');
  const labelTextPath = document.getElementById('labelTextPath');
  const trackTitle = document.getElementById('trackTitle');
  const trackSub = document.getElementById('trackSub');
  const playBtn = document.getElementById('playBtn');
  const playIcon = document.getElementById('playIcon');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const shuffleBtn = document.getElementById('shuffleBtn');
  const repeatBtn = document.getElementById('repeatBtn');
  const repeatBadge = document.getElementById('repeatBadge');
  const seek = document.getElementById('seek');
  const curTime = document.getElementById('curTime');
  const durTime = document.getElementById('durTime');
  const playlistEl = document.getElementById('playlist');
  const emptyState = document.getElementById('emptyState');
  const searchInput = document.getElementById('searchInput');
  const searchClear = document.getElementById('searchClear');
  const kindChips = document.getElementById('kindChips');
  const libraryLayout = document.getElementById('libraryLayout');
  const groupBack = document.getElementById('groupBack');
  const persistNote = document.getElementById('persistNote');
  const selectionBar = document.getElementById('selectionBar');
  const selectionText = document.getElementById('selectionText');
  const clearSelectionBtn = document.getElementById('clearSelectionBtn');
  const selectionCreateGroupBtn = document.getElementById('selectionCreateGroupBtn');
  const groupBar = document.getElementById('groupBar');
  const groupCover = document.getElementById('groupCover');
  const groupAddTracksBtn = document.getElementById('groupAddTracksBtn');


  let tracks = [];        // PikapTrackModel records; playback URLs live separately.
  const trackUrls = new Map();
  let playlists = [];     // { id, name, note? }
  let membership = {};    // trackId -> Set(playlistId)
  let currentTrackId = null;
  let currentFilter = 'all'; // 'all', grup numarası, ADDED ya da 'kind:podcast' gibi bir kategori
  let searchQuery = '';
  let activeView = 'home';   // home | search | library
  let homeFilter = 'all';    // Ana sayfada seçili kategori
  let queueFilter = 'all';   // Çalma sırası: sayfa veya arama değişse de korunur
  let isPlaying = false;
  let trackIdSeq = 1;
  let playlistIdSeq = 1;
  let openAddPopoverId = null;
  let openEditPopoverId = null;
  let selectedTrackIds = new Set();
  let suppressNextClick = false;
  let searchTimer;
  let searching = false;     // Arama kutusuna dokunuldu: kutuların yerinde son arananlar durur
  let recentSearches = [];   // Aramadan açılan parçaların anahtarları, en yenisi başta
  let suggestedIds = [];
  let savedMembershipByFileKey = {};
  const groupImages = new Map(); // Grup → küçük görsel (data: adresi)
  let libraryReady;
  const library = window.PikapLibrary; // mobil/web/mobile.js

  let shuffleOn = false;
  let shuffleQueue = [];
  let shuffleHistory = [];

  let repeatMode = 0;
  let remainingRepeats = 0;

  let trackRecords = Object.create(null); // Persistent v2 records keyed by fileKey.
  let playCountedForLoad = false;
  let playLog = [];       // [{fileKey, name, artist, album, ts, seconds}] (persisted)
  let stintStartTime = null;
  let stintTrackId = null;

  const ICON_PLAY = '<path d="M8 5v14l11-7z"/>';
  const ICON_PAUSE = '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>';
  const MAX_LABEL_CHARS = 18;

  // ---------- Persistence helpers (graceful no-op if unavailable) ----------

  const { storageGet, storageSet, storageRemove } = window.PikapStorage;

  function persistLibraryState() {
    storageSet('playlists', playlists);
    const byFileKey = { ...savedMembershipByFileKey };
    const validGroups = new Set(playlists.map(playlist => playlist.id));
    Object.keys(byFileKey).forEach(key => {
      byFileKey[key] = byFileKey[key].filter(id => validGroups.has(id));
      if (!byFileKey[key].length) delete byFileKey[key];
    });
    tracks.forEach(t => {
      const ids = membership[t.id] ? Array.from(membership[t.id]) : [];
      if (ids.length) byFileKey[t.fileKey] = ids;
      else delete byFileKey[t.fileKey];
    });
    savedMembershipByFileKey = byFileKey;
    storageSet('membership-filekeys', byFileKey);
  }

  const TrackModel = window.PikapTrackModel;
  let trackSaveTimer = null;
  const editableText = element => (element?.nodeType === 1 ? element : element?.parentElement)?.closest('input, textarea, [contenteditable="true"]');
  document.addEventListener('selectstart', event => {
    if (!editableText(event.target)) event.preventDefault();
  });
  document.addEventListener('dragstart', event => {
    if (!editableText(event.target)) event.preventDefault();
  });
  function saveTrackRecords() {
    clearTimeout(trackSaveTimer);
    trackSaveTimer = null;
    storageSet('tracks-v2', { schemaVersion: 2, tracks: trackRecords });
  }
  function persistTrack(track, deferred = false) {
    trackRecords[track.fileKey] = TrackModel.serialize(track);
    if (track.id === currentTrackId) window.PikapLyrics.show(track); // Kategorisi değişmiş olabilir.
    if (deferred) {
      clearTimeout(trackSaveTimer);
      trackSaveTimer = setTimeout(saveTrackRecords, 100);
    } else saveTrackRecords();
  }

  // ---------- Small helpers ----------

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }
  function cleanName(filename) { return filename.replace(/\.[^/.]+$/, ''); }
  function truncateForLabel(name) {
    const upper = (name || '').toUpperCase();
    return upper.length > MAX_LABEL_CHARS ? upper.slice(0, MAX_LABEL_CHARS - 1) + '…' : upper;
  }
  function setLabelText(name) { labelTextPath.textContent = truncateForLabel(name); }
  function getTrackById(id) { return tracks.find(t => t.id === id); }

  // ---------- Eklenenler ----------
  // Uygulamanın kendi listesi: eklenen bütün parçalar. Silinemez, listelerin hep başında durur.

  const ADDED = 'added';
  const ADDED_GROUP = Object.freeze({ id: ADDED, name: T`Eklenenler` });
  const ADDED_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 5h11v2H4zm0 5h11v2H4zm0 5h7v2H4zm14-9v8.200A2.900 2.900 0 1 0 19.800 17V9H22V6z"/></svg>';
  const isKind = filter => String(filter).startsWith('kind:');
  const isInGroup = (track, id) => id === 'all' || id === ADDED || (isKind(id) ? track.kind === id.slice(5) || id === 'kind:music' && track.kind === 'song' : Boolean(membership[track.id]?.has(id)));
  const ownGroup = () => playlists.find(group => group.id === currentFilter); // Kullanıcının açık olan grubu
  // “Ice”, “ice” ve “ıce”; “şarkı” ve “sarki” aynı sayılır.
  const fold = text => text.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ı', 'i');
  // Aranan adlar bir kez sadeleştirilir; yazdıkça bütün arşiv yeniden işlenmez.
  const folded = new Map();
  function foldName(text) {
    let result = folded.get(text);
    if (result === undefined) folded.set(text, result = fold(text));
    return result;
  }
  function getFilteredTracks() {
    const query = fold(searchQuery.trim());
    return arrange(tracks.filter(t => {
      const matchesSearch = !query || foldName(t.title).includes(query) || foldName(t.artist).includes(query);
      return isInGroup(t, currentFilter) && matchesSearch;
    }), currentFilter);
  }

  function getQueueTracks() {
    const queue = arrange(tracks.filter(t => isInGroup(t, queueFilter)), queueFilter);
    return currentTrackId === null || queue.some(t => t.id === currentTrackId) ? queue : tracks;
  }

  // ---------- Kategoriler ----------
  // Her parça bir şarkı, müzik (sözsüz), podcast ya da sesli kitaptır (track.kind). "Müzikler" şarkıları ve müzikleri sanatçıya göre dizer.

  const KINDS = [
    { id: 'song', one: T`Şarkı`, many: T`Şarkılar`, all: T`Tüm Şarkılar`, icon: 'M12 3v10.6A4 4 0 1 0 14 17V7h5V3z' },
    { id: 'music', one: T`Müzik`, many: T`Müzikler`, all: T`Tüm Müzikler`, icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 3.500a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z' },
    { id: 'podcast', one: T`Podcast`, many: T`Podcastler`, all: T`Tüm Podcastler`, icon: 'M12 2a4 4 0 0 1 4 4v5a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4zM5 11h2a5 5 0 0 0 10 0h2a7 7 0 0 1-6 6.900V22h-2v-4.100A7 7 0 0 1 5 11z' },
    { id: 'book', one: T`Sesli kitap`, many: T`Sesli kitaplar`, all: T`Tüm Sesli Kitaplar`, icon: 'M3 5c3-1 6-.7 8 .8V20c-2-1.4-5-1.7-8-.8zm18 0c-3-1-6-.7-8 .8V20c2-1.4 5-1.7 8-.8z' }
  ];
  const kindIcon = kind => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${kind.icon}"/></svg>`;
  const byArtist = new Intl.Collator(PikapText.language).compare;
  // Müzikler sanatçıya göre dizilir, adı bilinmeyenler sona kalır; öteki listeler ekleme sırasında durur.
  function arrange(list, filter) {
    return filter !== 'kind:music' ? list : list.sort((a, b) => (!a.artist - !b.artist) || byArtist(a.artist, b.artist));
  }
  // Adından ya da klasöründen belli olan podcast ve kitaplar; gerisini kullanıcı seçer.
  function guessKind({ name, path, tags }) {
    const text = fold(`${path || ''} ${name} ${tags?.album || ''}`);
    return /podcast/.test(text) ? 'podcast' : /audiobook|sesli kitap|\.m4b/.test(text) ? 'book' : 'song';
  }
  function setKind(list, kind) {
    list.forEach(track => { track.kind = kind; persistTrack(track, true); });
    saveTrackRecords();
  }
  [{ id: 'all', many: T`Tümü` }, ...KINDS.filter(kind => kind.id !== 'music')].forEach(({ id, many }) => {
    const chip = document.createElement('button');
    chip.className = 'tab-chip';
    chip.dataset.filter = id === 'all' ? id : `kind:${id}`;
    chip.textContent = many;
    chip.onclick = () => { homeFilter = chip.dataset.filter; setView('home'); };
    kindChips.append(chip);
  });
  // ---------- Ara sayfası ----------
  // Kutuya dokununca o kategorinin sayfası açılır ("Tüm Şarkılar") ve arama onun içinde yapılır.
  function kindBox(kind) {
    const box = document.createElement('button'), list = tracks.filter(track => isInGroup(track, `kind:${kind.id}`));
    box.className = `kind-box kind-${kind.id}`;
    box.innerHTML = `<span><b>${kind.many}</b><small></small></span>${kindIcon(kind)}`;
    box.querySelector('small').textContent = kind.id === 'music'
      ? T`${new Set(list.map(track => track.artist).filter(Boolean)).size} sanatçı` : T`${list.length} parça`;
    box.onclick = () => {
      currentFilter = `kind:${kind.id}`;
      selectedTrackIds.clear();
      closeAllPopovers();
      renderPlaylist();
      playlistEl.scrollTop = 0;
    };
    return box;
  }
  const searchTop = document.createElement('div');
  searchTop.innerHTML = `<div class="kind-boxes"></div><section class="home-top"><h2>${T`Şunları mı arıyorsun?`}</h2><div class="shelf"></div></section>`;
  const kindBoxes = searchTop.querySelector('.kind-boxes'), suggestions = searchTop.querySelector('.shelf');
  function suggest() {
    const pool = tracks.map(track => track.id);
    suggestedIds = Array.from({ length: Math.min(8, pool.length) }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  function renderSearchTop() {
    if (!suggestedIds.some(getTrackById)) suggest();
    fillShelf(suggestions, suggestedIds.map(getTrackById).filter(Boolean), track => track.artist);
    kindBoxes.replaceChildren(...KINDS.map(kindBox));
    return searchTop;
  }
  // Aramadan açılan son parçalar
  const recentSearch = document.createElement('div');
  recentSearch.className = 'recent-search';
  recentSearch.innerHTML = `<div class="recent-head"><h2>${T`Son arananlar`}</h2><button>${T`Temizle`}</button></div><p>${T`Arayıp açtığın parçalar burada görünecek.`}</p><div class="track-part"></div>`;
  recentSearch.querySelector('button').onclick = () => { recentSearches = []; storageSet('recent-searches', recentSearches); renderPlaylist(); };
  function renderRecentSearch() {
    const list = recentSearches.map(key => tracks.find(track => track.fileKey === key)).filter(Boolean);
    recentSearch.querySelector('button').hidden = !list.length;
    recentSearch.querySelector('p').hidden = Boolean(list.length);
    recentSearch.lastChild.replaceChildren(trackRows(list, 0, list.length));
    return recentSearch;
  }
  function rememberSearch(track) {
    recentSearches = [track.fileKey, ...recentSearches.filter(key => key !== track.fileKey)].slice(0, 12);
    storageSet('recent-searches', recentSearches);
    if (recentSearch.isConnected) renderPlaylist();
  }
  document.getElementById('selectionKindBtn').onclick = () => {
    const chosen = tracks.filter(track => selectedTrackIds.has(track.id));
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card kind-card" role="dialog"><div class="stats-head"><h2></h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div></div>`;
    overlay.querySelector('h2').textContent = T`${chosen.length} parçanın kategorisi`;
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.stats-close').onclick = () => overlay.remove();
    KINDS.forEach(kind => {
      const button = document.createElement('button');
      button.className = 'kind-option';
      button.innerHTML = `${kindIcon(kind)}<b>${kind.one}</b>`;
      button.onclick = () => { overlay.remove(); setKind(chosen, kind.id); selectedTrackIds.clear(); renderPlaylist(); };
      overlay.firstChild.append(button);
    });
    document.body.append(overlay);
  };

  // group: yalnızca kitaplıkta, açılacak grup. Verilmezse grupların hepsi görünür.
  function setView(view, group = 'all') {
    activeView = view;
    currentFilter = view === 'library' ? group : view === 'home' ? homeFilter : 'all';
    searchQuery = searchInput.value = '';
    searching = false;
    searchInput.blur();
    if (view === 'search') suggest();
    clearTimeout(searchTimer);
    selectedTrackIds.clear();
    closeAllPopovers();
    renderPlaylist();
    playlistEl.scrollTop = 0;
  }

  function showConfirmModal(message, onYes, onNo) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const card = document.createElement('div');
    card.className = 'modal-card';
    const msg = document.createElement('p');
    msg.className = 'modal-message';
    msg.textContent = message;
    const actions = document.createElement('div');
    actions.className = 'modal-actions';
    const noBtn = document.createElement('button');
    noBtn.className = 'modal-btn modal-btn-secondary';
    noBtn.textContent = T`Hayır`;
    const yesBtn = document.createElement('button');
    yesBtn.className = 'modal-btn modal-btn-primary';
    yesBtn.textContent = T`Evet`;

    function close() { overlay.remove(); document.removeEventListener('keydown', escHandler); }
    function escHandler(e) { if (e.key === 'Escape') { close(); if (onNo) onNo(); } }

    noBtn.onclick = () => { close(); if (onNo) onNo(); };
    yesBtn.onclick = () => { close(); onYes(); };
    overlay.onclick = (e) => { if (e.target === overlay) { close(); if (onNo) onNo(); } };
    document.addEventListener('keydown', escHandler);

    actions.appendChild(noBtn);
    actions.appendChild(yesBtn);
    card.appendChild(msg);
    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    yesBtn.focus();
  }

  // ---------- Playlists (tabs) ----------

  function closeAllPopovers() { openAddPopoverId = null; openEditPopoverId = null; }

  document.addEventListener('click', (e) => {
    if ((openAddPopoverId !== null || openEditPopoverId !== null) &&
        !e.target.closest('.popover')) {
      closeAllPopovers();
      renderPlaylist();
    }
  });

  const openKind = () => activeView === 'search' && KINDS.find(({ id }) => currentFilter === `kind:${id}`); // Aramada açılan kategori sayfası
  // Sayfa başlığı ve hesap düğmesinin yanı: ana sayfada kategoriler, aramada kutu, kitaplıkta sayılar.
  function renderHead() {
    kindChips.querySelectorAll('button').forEach(chip => {
      const active = chip.dataset.filter === currentFilter;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
    window.PikapBubble('kinds', kindChips, kindChips.querySelector('.active'), currentFilter);
    const group = currentFilter === ADDED ? ADDED_GROUP : ownGroup();
    const own = ownGroup(), cover = own && groupImages.get(own.id);
    document.body.classList.toggle('group-open', Boolean(own));
    groupCover.hidden = !cover;
    groupCover.style.backgroundImage = cover ? `url("${cover}")` : '';
    document.getElementById('groupNote').textContent = own?.note || '';
    const kind = openKind();
    groupBack.hidden = !group && !kind && !(activeView === 'search' && searching);
    searchClear.hidden = !searchInput.value;
    searchInput.placeholder = kind ? T`${kind.many} içinde ara...` : T`Parça ara...`;
    if (activeView === 'search') document.getElementById('viewTitle').textContent = kind ? kind.all : T`Ara`;
    libraryLayout.hidden = activeView !== 'library' || Boolean(group);
    if (activeView !== 'library') return;
    document.getElementById('viewTitle').textContent = group ? group.name : T`Kitaplığın`;
  }
  groupBack.onclick = () => { if (activeView === 'search') setView('search'); else library.openLibrary(); };
  function askDeleteGroup(group) {
    showConfirmModal(T`"${group.name}" listesini silmek istiyor musunuz?`, () => {
      playlists = playlists.filter(item => item.id !== group.id);
      Object.keys(membership).forEach(id => membership[id].delete(group.id));
      persistLibraryState();
      removeGroupImage(group.id); // Numara yeni gruba verilebilir; eski görsel ona geçmesin.
      library.openLibrary();
    });
  }
  document.getElementById('groupMoreBtn').onclick = event => {
    const group = ownGroup(), place = event.currentTarget.getBoundingClientRect();
    openMenu(group.name, place.right, place.bottom - 8, item => item('menu-remove', T`Grubu sil`, REMOVE_ICON, () => askDeleteGroup(group)));
  };
  document.getElementById('groupDetailsBtn').onclick = () => openGroupDetails(ownGroup());

  // Grubun adı, açıklaması ve kapağı. Kaydet'e basılmadan hiçbiri değişmez.
  function openGroupDetails(group) {
    let cover = groupImages.get(group.id) || null;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<form class="modal-card details-card" role="dialog" aria-label="${T`Ayrıntılar`}">
      <div class="stats-head"><h2>${T`Ayrıntılar`}</h2><button type="button" class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <button type="button" class="cover-pick"><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true"><path d="M19 5v14H5V5h14m0-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-4.9 8.9-3 3.9L9 13.1 6 17h12z"/></svg><span>${T`Kapak ekle`}</span></button>
      <div class="cover-links"><button type="button" class="cover-change">${T`Değiştir`}</button><button type="button" class="cover-remove">${T`Kaldır`}</button></div>
      <label class="field-label" for="detailName">${T`Grup adı`}</label><input class="group-modal-input" id="detailName" type="text" maxlength="40" autocomplete="off"><p class="field-error" role="alert"></p>
      <label class="field-label" for="detailNote">${T`Açıklama`}</label><textarea class="group-modal-input" id="detailNote" maxlength="200" placeholder="${T`İsteğe bağlı`}"></textarea>
      <div class="modal-actions"><button type="button" class="modal-btn modal-btn-secondary">${T`Vazgeç`}</button><button class="modal-btn modal-btn-primary">${T`Kaydet`}</button></div></form>`;
    const part = selector => overlay.querySelector(selector);
    const name = part('#detailName'), note = part('#detailNote'), close = () => overlay.remove();
    const showCover = () => {
      const button = part('.cover-pick');
      button.style.backgroundImage = cover ? `url("${cover}")` : '';
      button.classList.toggle('has-cover', Boolean(cover));
      button.setAttribute('aria-label', cover ? T`Kapak fotoğrafını değiştir` : T`Kapak ekle`);
      part('.cover-links').hidden = !cover;
    };
    showCover();
    name.value = group.name;
    note.value = group.note || '';
    part('.cover-pick').onclick = part('.cover-change').onclick = () => window.PikapImages.pick(image => { cover = image; showCover(); }, showImageError);
    part('.cover-remove').onclick = () => { cover = null; showCover(); };
    part('.stats-close').onclick = part('.modal-btn-secondary').onclick = close;
    part('form').onsubmit = async event => {
      event.preventDefault();
      if (!name.value.trim()) { part('.field-error').textContent = T`Grup adı yaz.`; name.focus(); return; }
      if (cover !== (groupImages.get(group.id) || null)) {
        if (!cover) removeGroupImage(group.id);
        else if (await storageSet(imageKey(group.id), cover)) setGroupImage(group.id, cover);
        else { showImageError(); return; }
      }
      group.name = name.value.trim();
      group.note = note.value.trim();
      persistLibraryState();
      close();
      renderPlaylist();
    };
    document.body.append(overlay);
  }

  function renderAddPopover(track) {
    const pop = document.createElement('div');
    pop.className = 'popover';
    const label = document.createElement('div');
    label.className = 'popover-label';
    label.textContent = T`Listeye ekle`;
    pop.appendChild(label);

    if (playlists.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'popover-empty';
      empty.textContent = T`Henüz liste yok.`;
      pop.appendChild(empty);
    } else {
      playlists.forEach(p => {
        const item = document.createElement('label');
        item.className = 'popover-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!(membership[track.id] && membership[track.id].has(p.id));
        cb.onchange = () => {
          if (!membership[track.id]) membership[track.id] = new Set();
          if (cb.checked) membership[track.id].add(p.id); else membership[track.id].delete(p.id);
          persistLibraryState();
        };
        const span = document.createElement('span');
        span.textContent = p.name;
        item.appendChild(cb);
        item.appendChild(span);
        pop.appendChild(item);
      });
    }

    const newRow = document.createElement('div');
    newRow.className = 'popover-new';
    const newInput = document.createElement('input');
    newInput.type = 'text';
    newInput.placeholder = T`Yeni liste adı`;
    newInput.maxLength = 24;
    const newBtn = document.createElement('button');
    newBtn.textContent = T`Ekle`;
    function createAndAssign() {
      const name = newInput.value.trim();
      if (!name) return;
      showConfirmModal(T`"${name}" adlı listeyi oluşturup bu parçaya eklemek istiyor musunuz?`, () => {
        const p = { id: playlistIdSeq++, name };
        playlists.push(p);
        if (!membership[track.id]) membership[track.id] = new Set();
        membership[track.id].add(p.id);
        persistLibraryState();
        renderPlaylist();
      });
    }
    newBtn.onclick = (e) => { e.stopPropagation(); createAndAssign(); };
    newInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); createAndAssign(); } });
    newRow.appendChild(newInput);
    newRow.appendChild(newBtn);
    pop.appendChild(newRow);
    pop.onclick = (e) => e.stopPropagation();
    return pop;
  }

  function renderEditPopover(track) {
    const pop = document.createElement('div');
    pop.className = 'popover';
    const label = document.createElement('div');
    label.className = 'popover-label';
    label.textContent = T`Parçayı düzenle`;
    pop.appendChild(label);

    function field(labelText, value) {
      const wrap = document.createElement('div');
      wrap.className = 'edit-field';
      const l = document.createElement('label');
      l.textContent = labelText;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = value ?? '';
      inp.id = `track-${track.id}-field-${pop.children.length}`;
      l.htmlFor = inp.id;
      wrap.appendChild(l);
      wrap.appendChild(inp);
      pop.appendChild(wrap);
      return inp;
    }

    let kind = track.kind;
    const kindRow = document.createElement('div');
    kindRow.className = 'kind-choice';
    kindRow.setAttribute('role', 'group');
    kindRow.setAttribute('aria-label', T`Kategori`);
    KINDS.forEach(({ id, one }) => {
      const button = document.createElement('button');
      button.className = 'range-chip';
      button.textContent = one;
      button.onclick = () => { kind = id; showKind(); };
      kindRow.append(button);
    });
    const showKind = () => KINDS.forEach(({ id }, index) => {
      kindRow.children[index].classList.toggle('active', id === kind);
      kindRow.children[index].setAttribute('aria-pressed', String(id === kind));
    });
    showKind();
    pop.appendChild(kindRow);

    const titleInput = field(T`Başlık`, track.title);
    const artistInput = field(T`Sanatçı`, track.artist);
    const albumInput = field(T`Albüm`, track.album);
    const albumArtistInput = field(T`Albüm sanatçısı`, track.albumArtist);
    const yearInput = field(T`Yıl`, track.year);
    const genreInput = field(T`Tür`, track.genre);
    const trackNumberInput = field(T`Parça numarası`, track.trackNumber);
    const discNumberInput = field(T`Disk numarası`, track.discNumber);
    [yearInput, trackNumberInput, discNumberInput].forEach(input => {
      input.type = 'number'; input.min = '0'; input.step = '1';
    });

    const imageBtn = document.createElement('button');
    imageBtn.className = 'modal-btn modal-btn-secondary edit-image-btn';
    imageBtn.textContent = window.PikapImages.get(track.fileKey) ? T`Görseli değiştir` : T`Görsel ekle`;
    imageBtn.onclick = () => { closeAllPopovers(); renderPlaylist(); editTrackImage(track); };
    pop.appendChild(imageBtn);

    const saveBtn = document.createElement('button');
    saveBtn.className = 'edit-save-btn';
    saveBtn.textContent = T`Kaydet`;
    saveBtn.onclick = async (e) => {
      e.stopPropagation();
      const newTitle = titleInput.value.trim() || track.title;
      const newArtist = artistInput.value.trim();
      const newAlbum = albumInput.value.trim();
      track.title = newTitle;
      track.artist = newArtist;
      track.album = newAlbum;
      Object.assign(track, TrackModel.normalize({
        ...track,
        kind,
        albumArtist: albumArtistInput.value.trim(),
        year: yearInput.value ? Number(yearInput.value) : null,
        genre: genreInput.value.trim(),
        trackNumber: trackNumberInput.value ? Number(trackNumberInput.value) : null,
        discNumber: discNumberInput.value ? Number(discNumberInput.value) : null
      }));
      persistTrack(track);
      if (track.id === currentTrackId) {
        trackTitle.textContent = track.title;
        setLabelText(track.title);
      }
      trackSub.textContent = getTrackById(currentTrackId)?.artist || trackSub.textContent;
      publishState();
      openEditPopoverId = null;
      renderPlaylist();
    };
    pop.appendChild(saveBtn);
    pop.onclick = (e) => e.stopPropagation();
    return pop;
  }


  // ---------- Multi-selection ----------
  function updateSelectionUI() {
    const count = selectedTrackIds.size;
    selectionBar.classList.toggle('show', count > 0 && !ownGroup());
    selectionText.textContent = T`${count} parça seçildi`;
    groupBar.classList.toggle('show', Boolean(ownGroup()));
  }

  function syncSelectionRows() {
    updateSelectionUI();
    playlistEl.querySelectorAll('.track-row').forEach(row => {
      row.classList.toggle('selected', selectedTrackIds.has(Number(row.dataset.trackId)));
    });
  }

  function clearSelection() {
    selectedTrackIds.clear();
    syncSelectionRows();
  }

  function toggleSelection(id) {
    if (!selectedTrackIds.delete(id)) selectedTrackIds.add(id);
    syncSelectionRows();
  }

  const REMOVE_ICON = 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.500l-1-1h-5l-1 1H5v2h14z';
  // Dokunulan yerin yanında açılan küçük menü; fill, item(...) ile satırları ekler.
  function openMenu(title, x, y, fill) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay menu-overlay';
    overlay.innerHTML = '<div class="track-menu" role="menu"><p></p></div>';
    const menu = overlay.firstChild;
    menu.setAttribute('aria-label', title);
    menu.firstChild.textContent = title;
    fill((className, label, icon, action) => {
      const button = document.createElement('button');
      button.className = className;
      button.setAttribute('role', 'menuitem');
      button.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="${icon}"/></svg><span></span>`;
      button.lastChild.textContent = label;
      button.onclick = () => { overlay.remove(); action(); };
      menu.append(button);
    });
    // Açık alt menüyü kapatan sayfa dinleyicisi bu dokunuşu görmesin.
    overlay.onclick = event => { event.stopPropagation(); if (event.target === overlay) overlay.remove(); };
    document.body.append(overlay);
    menu.style.left = `${Math.max(12, Math.min(x - 30, innerWidth - menu.offsetWidth - 12))}px`;
    menu.style.top = `${Math.max(12, Math.min(y + 14, innerHeight - menu.offsetHeight - 12))}px`;
  }
  // Listedeki parçaya uzun basınca
  function openTrackMenu(id, x, y) {
    const track = getTrackById(id);
    if (!track) return;
    openMenu(track.title, x, y, item => {
      item('menu-edit', T`Bilgileri düzenle`, 'M3 17.250V21h3.750L17.800 9.900l-3.750-3.750zM20.700 7a1 1 0 0 0 0-1.400L18.400 3.300a1 1 0 0 0-1.400 0l-1.800 1.800 3.750 3.750z', () => { openEditPopoverId = id; renderPlaylist(); });
      item('menu-add', T`Listeye ekle`, 'M4 6h11v2H4zm0 5h11v2H4zm0 5h7v2H4zm13-2h2v3h3v2h-3v3h-2v-3h-3v-2h3z', () => { openAddPopoverId = id; renderPlaylist(); });
      if (!ownGroup()) item('menu-select', T`Seç`, 'M9 16.200 4.800 12l-1.400 1.400L9 19 21 7l-1.400-1.400z', () => toggleSelection(id));
      item('menu-remove', T`Sil`, REMOVE_ICON, () => askRemove(track));
    });
  }
  const askRemove = track => showConfirmModal(T`"${track.title}" listeden kaldırılsın mı? Pikap klasöründeki dosyası da silinir.`, () => removeTrack(track.id));

  // Uzun basınca menü ya da seçim çubuğu açılır; parmak kalkarken altına gelen öğeye dokunulmuş sayılmaz.
  document.addEventListener('pointerdown', () => { suppressNextClick = false; }, true);
  document.addEventListener('click', event => {
    if (!suppressNextClick || !event.isTrusted) return; // Geri tuşunun yaptığı kapatma yutulmasın.
    suppressNextClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  function enableLongPress(row, id) {
    let timer = null, startX = 0, startY = 0;
    const cancel = () => { clearTimeout(timer); timer = null; };
    row.addEventListener('pointerdown', event => {
      if (event.target.closest('.popover')) return;
      startX = event.clientX; startY = event.clientY;
      timer = setTimeout(() => {
        timer = null;
        suppressNextClick = true;
        if (selectedTrackIds.size) toggleSelection(id); else openTrackMenu(id, startX, startY);
        navigator.vibrate?.(15);
      }, 450);
    });
    row.addEventListener('pointermove', event => {
      if (timer !== null && Math.hypot(event.clientX - startX, event.clientY - startY) > 10) cancel();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => row.addEventListener(type, cancel));
    row.addEventListener('contextmenu', event => event.preventDefault());
  }

  clearSelectionBtn.onclick = clearSelection;

  function showCreateGroupForSelected() {
    if (selectedTrackIds.size) showCreateGroup(Array.from(selectedTrackIds));
  }
  // Adını sormadan açar; ad Ayrıntılar'dan değişir. Aynı ad varsa sonuna numara gelir.
  function createEmptyGroup() {
    const base = T`Yeni grup`, taken = new Set(playlists.map(group => group.name));
    let name = base;
    for (let number = 2; taken.has(name); number++) name = `${base} ${number}`;
    const group = { id: playlistIdSeq++, name };
    playlists.push(group);
    persistLibraryState();
    openGroup(group.id);
  }
  function showCreateGroup(ids) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const card = document.createElement('div');
    card.className = 'modal-card';
    const title = document.createElement('h2');
    title.textContent = T`Seçilen parçalardan grup oluştur`;
    title.className = 'group-modal-title';
    const input = document.createElement('input');
    input.type = 'text'; input.maxLength = 40; input.placeholder = T`Grup adı`;
    input.className = 'group-modal-input';
    const info = document.createElement('p');
    info.textContent = T`${ids.length} parça bu gruba eklenecek.`;
    info.className = 'group-modal-info';
    const actions = document.createElement('div'); actions.className = 'modal-actions';
    const cancel = document.createElement('button'); cancel.className='modal-btn modal-btn-secondary'; cancel.textContent=T`İptal`;
    const create = document.createElement('button'); create.className='modal-btn modal-btn-primary'; create.textContent=T`Grup oluştur`;
    function close(){ overlay.remove(); document.removeEventListener('keydown', onKey); }
    function commit(){
      const name=input.value.trim(); if(!name){ input.focus(); return; }
      const p={id:playlistIdSeq++,name}; playlists.push(p);
      ids.forEach(id=>{ if(!membership[id]) membership[id]=new Set(); membership[id].add(p.id); });
      persistLibraryState(); close(); openGroup(p.id);
    }
    function onKey(e){ if(e.key==='Escape') close(); if(e.key==='Enter' && document.activeElement===input) commit(); }
    cancel.onclick=close; create.onclick=commit; overlay.onclick=e=>{if(e.target===overlay)close()};
    document.addEventListener('keydown',onKey);
    actions.append(cancel,create); card.append(title,input,info,actions); overlay.appendChild(card); document.body.appendChild(overlay); input.focus();
  }

  selectionCreateGroupBtn.onclick = showCreateGroupForSelected;

  // Bütün parçalar, listelerdeki düzenle; en sağdaki düğme hemen ekler, eklenmişse çıkarır.
  groupAddTracksBtn.onclick = () => {
    const group = ownGroup();
    if (!group) return;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay account-overlay';
    overlay.innerHTML = `<div class="pick-card" role="dialog" aria-label="${T`Parça Ekle`}">
      <div class="stats-head"><h2>${T`Parça Ekle`}</h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div><p class="pick-group"></p></div>`;
    const card = overlay.firstChild, list = tracks.slice(), watcher = watchChunks();
    const showCount = () => { card.querySelector('.pick-group').textContent = `${group.name} · ${T`${list.filter(track => isInGroup(track, group.id)).length} parça`}`; };
    function pickRow(track, index) {
      const row = document.createElement('div'), button = document.createElement('button');
      row.className = 'pick-row';
      button.className = 'pick-btn';
      const show = () => {
        const added = isInGroup(track, group.id);
        button.classList.toggle('added', added);
        button.setAttribute('aria-pressed', String(added));
        button.setAttribute('aria-label', added ? T`${track.title}: gruptan çıkar` : T`${track.title}: gruba ekle`);
        button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${added ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14'}"/></svg>`;
      };
      button.onclick = () => {
        const groups = membership[track.id] ||= new Set();
        if (!groups.delete(group.id)) groups.add(group.id);
        persistLibraryState();
        show();
        showCount();
      };
      show();
      const cover = cell('track-cover', '');
      paintCover(cover, track);
      row.append(cell('pick-number', index + 1), cover, trackInfo(track), cell('track-album', track.album || '–'), cell('track-time', track.duration ? formatTime(track.duration) : '–'), button);
      return row;
    }
    if (list.length) {
      const head = document.createElement('div');
      head.className = 'track-head pick-head';
      head.append(...[0, 1, 2, 4].map(index => listHead.children[index].cloneNode(true)));
      card.append(head);
    } else card.append(cell('pick-empty', T`Önce alttaki Ekle düğmesiyle Pikap'a şarkı ekle.`));
    for (let start = 0; start < list.length; start += CHUNK) {
      const part = document.createElement('div'), rows = list.slice(start, start + CHUNK);
      part.fill = () => { part.fill = null; part.style.height = ''; part.append(...rows.map((track, index) => pickRow(track, start + index))); };
      if (start < CHUNK * 2) part.fill();
      else { part.style.height = `${rows.length * ROW_HEIGHT}px`; watcher.observe(part); }
      card.append(part);
    }
    showCount();
    card.querySelector('.stats-close').onclick = () => { watcher.disconnect(); overlay.remove(); renderPlaylist(); };
    document.body.append(overlay);
  };

  // ---------- Track list rendering ----------

  function renderPlaylist() {
    const filtered = getFilteredTracks();
    renderHead();
    const searchHome = activeView === 'search' && currentFilter === 'all', typed = Boolean(searchQuery.trim());

    if (activeView === 'library' && currentFilter === 'all') {
      renderGroups();
      playlistEl.replaceChildren(groupGrid);
      updateNavButtons();
      updateSelectionUI();
      return;
    }
    if (tracks.length === 0) {
      playlistEl.replaceChildren(...(searchHome && !typed ? [renderSearchTop()] : []), ...(ownGroup() ? [] : [emptyState]));
      updateNavButtons();
      updateSelectionUI();
      return;
    }
    // Ana sayfada kartlar ve raflar, aramada kutular: parçalar kategori seçilince ya da yazınca listelenir.
    if (currentFilter === 'all' && (activeView === 'home' || !typed)) {
      if (activeView === 'home') renderHome();
      playlistEl.replaceChildren(activeView === 'home' ? homeTop : searching ? renderRecentSearch() : renderSearchTop());
      updateNavButtons();
      updateSelectionUI();
      return;
    }
    if (filtered.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'empty-state';
      msg.textContent = searchQuery ? T`Eşleşen parça bulunamadı.` : T`Burada henüz bir şey yok. Parçaya uzun basıp kategorisini değiştirebilirsin.`;
      playlistEl.replaceChildren(...(ownGroup() ? [] : [msg]), ...(searchHome && recentSearches.length ? [renderRecentSearch()] : []));
      updateNavButtons();
      updateSelectionUI();
      return;
    }

    chunkWatcher.disconnect();
    const parts = [];
    for (let start = 0; start < filtered.length; start += CHUNK) {
      const part = document.createElement('div'), end = Math.min(start + CHUNK, filtered.length);
      part.className = 'track-part';
      part.fill = () => { part.fill = null; part.style.height = ''; part.append(trackRows(filtered, start, end)); };
      const wanted = filtered.slice(start, end).some(t => t.id === openAddPopoverId || t.id === openEditPopoverId);
      if (start < CHUNK * 2 || wanted) part.fill();
      else { part.style.height = `${(end - start) * ROW_HEIGHT}px`; chunkWatcher.observe(part); }
      parts.push(part);
    }
    playlistEl.replaceChildren(listHead, ...parts);
    movePlayingBubble();
    updateNavButtons();
    updateSelectionUI();
  }

  // Uzun listelerde satırlar yirmi beşer oluşturulur: ilk elli hemen, gerisi kaydırınca ekrana yaklaştıkça.
  const CHUNK = 25, ROW_HEIGHT = 57;
  const watchChunks = () => new IntersectionObserver((entries, watcher) => entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    watcher.unobserve(target);
    target.fill?.();
  }), { rootMargin: '1500px 0px' });
  const chunkWatcher = watchChunks();
  const addedDate = new Intl.DateTimeFormat(PikapText.language === 'tr' ? 'tr' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  function cell(className, text) {
    const node = document.createElement('span');
    node.className = className;
    node.textContent = text;
    return node;
  }
  const listHead = document.createElement('div'); // Sütun adları: #, Başlık, Albüm, Eklenme, süre
  listHead.className = 'track-head';
  listHead.append(cell('', '#'), cell('head-title', T`Başlık`), cell('', T`Albüm`), cell('', T`Eklenme`), cell('head-time', ''));
  listHead.lastChild.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" role="img" aria-label="${T`Süre`}"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
  // Şarkının görseli; yoksa küçük bir plak.
  function paintCover(node, track) {
    const image = window.PikapImages.get(track.fileKey);
    node.style.setProperty('--disc', discColor(track));
    node.style.backgroundImage = image ? `url("${image}")` : '';
  }

  function trackInfo(track) {
    const info = document.createElement('div'), name = document.createElement('div');
    info.className = 'track-info';
    name.className = 'track-name';
    name.textContent = track.title;
    info.append(name);
    if (track.artist) {
      const artist = document.createElement('div');
      artist.className = 'track-artist';
      artist.textContent = track.artist;
      info.append(artist);
    }
    return info;
  }

  function trackRows(filtered, start, end) {
    const fragment = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      const t = filtered[i];
      if (currentFilter === 'kind:music' && (!i || filtered[i - 1].artist !== t.artist)) {
        const heading = document.createElement('h2');
        heading.className = 'artist-heading';
        heading.textContent = t.artist || T`Bilinmeyen sanatçı`;
        fragment.append(heading);
      }
      const row = document.createElement('div');
      row.dataset.trackId = String(t.id);
      row.className = 'track-row' +
        (t.id === currentTrackId ? ' playing' : '') +
        (selectedTrackIds.has(t.id) ? ' selected' : '');
      row.addEventListener('click', (e) => {
        // Dokununca çalar; seçim başladıysa seçer. Açık menü varken yalnızca menü kapanır.
        if (openAddPopoverId !== null || openEditPopoverId !== null) return;
        if (selectedTrackIds.size) toggleSelection(t.id);
        else playFromList(t.id);
      });

      enableLongPress(row, t.id);

      row.dataset.number = i + 1;
      const idx = document.createElement('button');
      idx.className = 'idx-btn';
      const resting = document.createElement('span');
      resting.className = 'idx-resting';
      idx.appendChild(resting);
      const cover = cell('track-cover', '');
      paintCover(cover, t);
      row.append(idx, cover, trackInfo(t), cell('track-album', t.album || '–'), cell('track-date', addedDate.format(t.dateAdded)), cell('track-time', t.duration ? formatTime(t.duration) : '–'));
      paintRow(row, t.id === currentTrackId);

      if (openAddPopoverId === t.id) row.appendChild(renderAddPopover(t));
      if (openEditPopoverId === t.id) row.appendChild(renderEditPopover(t));

      fragment.appendChild(row);
    }
    return fragment;
  }

  // ---------- Playback / track loading ----------

  // Listeden seçilen parçayı çalar ve oynatıcı ekranını açar.
  function playFromList(id) {
    if (queueFilter !== currentFilter) {
      queueFilter = currentFilter;
      shuffleQueue = [];
      shuffleHistory = [];
    }
    if (id !== currentTrackId) loadTrackById(id, true, true);
    else {
      updateNavButtons();
      if (stopped()) playAudio();
    }
    if (activeView === 'search' && (searching || searchQuery.trim())) rememberSearch(getTrackById(id));
    library.openPlayer();
  }

  function markSkipped() {
    const track = getTrackById(currentTrackId);
    if (!track || !playCountedForLoad || audio.ended) return;
    track.skipCount++;
    persistTrack(track);
  }

  // Çubuğu konumlar; yuvarlağın solunu doldurur.
  function showPosition(time) {
    seek.value = time;
    const played = Number(seek.max) > 0 ? seek.value / seek.max : 0;
    seek.style.setProperty('--played', played);
    library.showProgress(played);
  }

  // Eski plak kayıp gider, yenisi karşı taraftan gelir. direction: 1 sonraki, -1 önceki.
  let discAnimation = null, armTimer;
  function changeDisc(track, direction) {
    const from = parseFloat(platter.style.translate) || 0; // Parmakla sürüklendiyse oradan devam eder.
    platter.style.translate = '';
    platter.parentElement.querySelector('.leaving')?.remove();
    discAnimation?.cancel();
    const animate = direction && document.body.classList.contains('player-open') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let leaving;
    if (animate) {
      leaving = platter.cloneNode(true);
      [leaving, ...leaving.querySelectorAll('[id]')].forEach(node => node.removeAttribute('id'));
      leaving.classList.add('leaving');
      leaving.style.transform = getComputedStyle(platter).transform;
      platter.after(leaving);
    }
    paintDisc(platter, track);
    setLabelText(track ? track.title : T`Bir parça seçin`);
    if (!animate) return;
    const away = document.getElementById('deck').clientWidth / 2 + 160;
    leaving.animate([{ translate: `${from}px` }, { translate: `${-direction * away}px` }], { duration: 360, easing: 'ease-in', fill: 'forwards' })
      .finished.then(() => leaving.remove(), () => {});
    discAnimation = platter.animate([{ translate: `${direction * away}px` }, { translate: '0px' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.25,1)' });
    tonearm.classList.add('lifted'); // Plak değişirken kol kalkar.
    clearTimeout(armTimer);
    armTimer = setTimeout(() => tonearm.classList.remove('lifted'), 480);
  }

  function loadTrackById(id, autoplay, userInitiated = false, resume = false, direction = 0) {
    if (userInitiated && id !== currentTrackId) markSkipped();
    flushStint();
    const t = getTrackById(id);
    if (!t) return;
    if (pauseStart) { pauseStart = 0; audio.pause(); }
    stopTail();
    trackGain = window.PikapPlayback.gain(t);
    currentTrackId = id;
    playCountedForLoad = false;
    pendingSeek = resume ? resumeTime(t) : 0;
    audio.src = trackUrls.get(t.fileKey);
    showPosition(0);
    curTime.textContent = durTime.textContent = '0:00';
    trackTitle.textContent = t.title;
    const filtered = getQueueTracks();
    const pos = filtered.findIndex(x => x.id === id);
    trackSub.textContent = t.artist ? t.artist : (pos >= 0 ? T`Parça ${pos + 1} / ${filtered.length}` : t.title);
    changeDisc(t, direction);
    playBtn.disabled = false;
    seek.disabled = false;
    remainingRepeats = repeatMode === 3 ? 0 : repeatMode;
    updateNavButtons();
    if (autoplay) playAudio();
    publishState();
    syncPlaybackRows();
  }

  function updateNavButtons() {
    const filtered = getQueueTracks();
    const hasMultiple = filtered.length > 1 && filtered.some(t => t.id === currentTrackId);
    prevBtn.disabled = !hasMultiple;
    nextBtn.disabled = !hasMultiple;
  }

  async function removeTrack(id) {
    const wasPlayingThis = id === currentTrackId;
    const track = getTrackById(id);
    if (!track) return;
    const fileKey = track.fileKey;
    if (wasPlayingThis) flushStint();
    trackUrls.delete(track.fileKey);
    window.PikapImages.remove(fileKey).catch(() => {});
    window.PikapLyrics.remove(fileKey).catch(() => {});
    tracks = tracks.filter(t => t.id !== id);
    delete membership[id];
    delete savedMembershipByFileKey[fileKey];
    selectedTrackIds.delete(id);
    shuffleQueue = shuffleQueue.filter(x => x !== id);
    shuffleHistory = shuffleHistory.filter(x => x !== id);
    delete trackRecords[fileKey];
    storageSet('tracks-v2', { schemaVersion: 2, tracks: trackRecords });
    persistLibraryState();

    if (tracks.length === 0) {
      currentTrackId = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      showPosition(0);
      curTime.textContent = durTime.textContent = '0:00';
      trackTitle.textContent = T`Çalınmıyor`;
      trackSub.textContent = T`Ekle düğmesiyle şarkı ekleyin`;
      changeDisc(null, 0);
      playBtn.disabled = true;
      seek.disabled = true;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      setPlayingState(false);
    } else if (wasPlayingThis) {
      const filtered = getQueueTracks();
      const next = filtered[0] || tracks[0];
      loadTrackById(next.id, isPlaying);
    }
    updateSelectionUI();
    renderPlaylist();
    if (!await library.remove(fileKey)) persistNote.textContent = T`Parça listeden kaldırıldı ama dosyası silinemedi.`;
  }

  function movePlayingBubble() {
    window.PikapBubble('playing', playlistEl, playlistEl.querySelector('.track-row.playing'), currentTrackId);
  }

  function paintRow(row, active) {
    row.classList.toggle('playing', active);
    const button = row.querySelector('.idx-btn'), resting = button.firstElementChild, moving = active && isPlaying;
    button.title = moving ? T`Çalıyor` : T`Çal`;
    button.setAttribute('aria-label', button.title);
    if (moving) resting.innerHTML = '<div class="eq"><span></span><span></span><span></span></div>';
    else resting.textContent = row.dataset.number;
  }

  function syncPlaybackRows() {
    renderHome();
    // Yalnızca çalan ve az önce çalan satır değişir; uzun listenin hepsine dokunulmaz.
    const now = playlistEl.querySelector(`.track-row[data-track-id="${currentTrackId}"]`);
    playlistEl.querySelectorAll('.track-row.playing').forEach(row => { if (row !== now) paintRow(row, false); });
    if (now) paintRow(now, true);
    movePlayingBubble();
  }

  function setPlayingState(playing) {
    isPlaying = playing;
    window.PikapEqualizer.active(playing);
    playIcon.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    platter.classList.toggle('spinning', playing);
    tonearm.classList.toggle('active', playing);
    playBtn.title = playing ? T`Duraklat` : T`Çal`;
    publishState();
    syncPlaybackRows();
  }

  // ---------- Ana sayfa: son dinlenen ve son çalınanlar ----------

  const homeTop = document.createElement('div');
  homeTop.className = 'home-top';
  homeTop.innerHTML = `<div class="last-card"><div class="disc"></div><div class="last-info"><small></small><b></b><span></span></div><button class="last-play"><svg class="last-ring" viewBox="0 0 58 58" aria-hidden="true"><circle cx="29" cy="29" r="26"/><circle class="last-ring-fill" cx="29" cy="29" r="26" pathLength="100"/></svg><svg class="last-icon" viewBox="0 0 24 24" width="28" height="28" fill="currentColor"></svg></button></div>
    <section><h2>${T`Son çalınanlar`}</h2><div class="shelf"></div></section><section><h2>${T`Çalma Listelerin`}</h2><div class="groups"></div></section><section><h2>${T`En çok dinlediklerin`}</h2><div class="shelf most-played"></div></section>`;
  const lastCard = homeTop.querySelector('.last-card');
  const shelf = homeTop.querySelector('.shelf');
  const mostPlayed = homeTop.querySelector('.most-played');
  const groupRow = homeTop.querySelector('.groups');
  // Dokunmatikte satırlar kendiliğinden kayar; bilgisayarda fareyle tutup kaydırmayı bu sağlar.
  function enableMouseDrag(row) {
    let drag = null;
    row.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button === 0) drag = { x: event.clientX, left: row.scrollLeft, moved: false };
    });
    row.addEventListener('pointermove', event => {
      if (!drag) return;
      if (!event.buttons) { drag = null; return; } // Düğme satırın dışında bırakılmış.
      const distance = event.clientX - drag.x;
      if (!drag.moved) {
        if (Math.abs(distance) < 6) return;
        drag.moved = true;
        row.setPointerCapture(event.pointerId); // Bırakınca alttaki kutu tıklanmış sayılmaz.
      }
      row.scrollLeft = drag.left - distance;
    });
    ['pointerup', 'pointercancel'].forEach(type => row.addEventListener(type, () => { drag = null; }));
  }
  const groupGrid = document.createElement('div'); // Kitaplık: grupların hepsi
  groupGrid.className = 'group-grid';
  [shelf, groupRow, mostPlayed, kindChips, suggestions].forEach(enableMouseDrag);
  const DISC_COLORS = ['#c9982e', '#b0532f', '#7d8a4a', '#4f7f86', '#8c5a7c', '#b87d4b'];
  const discColor = track => DISC_COLORS[track.id % DISC_COLORS.length];
  let lastPosition = null; // { fileKey, time }: son dinlenen parçada kalınan yer
  let positionSavedAt = 0;
  let pendingSeek = 0;     // Parça yüklenince gidilecek yer
  let homeTrackId = null;

  function savePosition() {
    const track = getTrackById(currentTrackId);
    if (!track || !audio.currentTime) return;
    const nearEnd = audio.duration - audio.currentTime < 5;
    lastPosition = { fileKey: track.fileKey, time: nearEnd ? 0 : audio.currentTime };
    positionSavedAt = Date.now();
    storageSet('last-position', lastPosition);
  }
  const resumeTime = track => lastPosition?.fileKey === track.fileKey ? lastPosition.time : 0;
  function recentTracks() {
    return tracks.filter(track => track.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 11);
  }
  function renderHomeProgress() {
    const track = getTrackById(homeTrackId);
    if (!track) return;
    const time = track.id === currentTrackId ? pendingSeek || audio.currentTime : resumeTime(track);
    const percent = track.duration ? Math.min(time / track.duration, 1) * 100 : 0;
    const ring = lastCard.querySelector('.last-ring-fill');
    ring.style.strokeDasharray = `${percent} 100`;
    ring.style.opacity = percent ? 1 : 0; // Sıfırken yuvarlak uç nokta gibi görünmesin.
  }
  function renderHome() {
    if (!tracks.length) return;
    const recent = recentTracks();
    const track = recent[0] || getTrackById(currentTrackId) || tracks[0];
    const playing = isPlaying && track.id === currentTrackId;
    homeTrackId = track.id;
    paintDisc(lastCard.querySelector('.disc'), track);
    lastCard.classList.toggle('playing', playing);
    lastCard.querySelector('small').textContent = playing ? T`Şimdi çalıyor` : recent.length ? T`Son dinlediğin` : T`Dinlemeye başla`;
    lastCard.querySelector('b').textContent = track.title;
    lastCard.querySelector('span').textContent = track.artist;
    lastCard.querySelector('.last-icon').innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    lastCard.querySelector('button').setAttribute('aria-label', playing ? T`Duraklat` : T`Devam et`);
    renderHomeProgress();
    renderGroups();

    fillShelf(shelf, recent.slice(1), track => track.artist);
    renderMostPlayed();
  }
  // Toplam dinleme süresine göre sıralanır; birkaç saniye bakılıp geçilenler sayılmaz.
  function renderMostPlayed() {
    const most = tracks.filter(track => track.totalListeningSeconds >= 10)
      .sort((a, b) => b.totalListeningSeconds - a.totalListeningSeconds).slice(0, 10);
    fillShelf(mostPlayed, most, ({ totalListeningSeconds: seconds }) => seconds < 60 ? T`1 dk'dan az` : T`${Math.floor(seconds / 60)} dk`);
  }
  function fillShelf(row, list, detail) {
    row.parentElement.hidden = !list.length;
    const key = JSON.stringify(list.map(track => [track.id, track.title, detail(track)]));
    if (row.dataset.key === key) return;
    row.dataset.key = key;
    row.replaceChildren(...list.map(track => {
      const item = document.createElement('button');
      const disc = document.createElement('div');
      disc.className = 'disc';
      paintDisc(disc, track);
      const title = document.createElement('b');
      title.textContent = track.title;
      const note = document.createElement('span');
      note.textContent = detail(track);
      item.append(disc, title, note);
      item.onclick = () => playFromList(track.id);
      return item;
    }));
    row.scrollLeft = 0;
  }

  // ---------- Ana sayfa: gruplar ----------

  const imageKey = id => `group-image:${id}`;
  const openGroup = id => library.openLibrary(id);
  function setGroupImage(id, image) {
    if (image) groupImages.set(id, image); else groupImages.delete(id);
    groupRow.dataset.key = '';
    renderGroups();
  }
  function removeGroupImage(id) {
    storageRemove(imageKey(id));
    setGroupImage(id, null);
  }
  function showImageError() {
    const note = document.createElement('div');
    note.className = 'toast';
    note.setAttribute('role', 'status');
    note.textContent = T`Görsel eklenemedi. Başka bir görsel dene.`;
    document.body.append(note);
    setTimeout(() => note.remove(), 3500);
  }
  function showImageMenu(name, change, remove) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card"><h2 class="group-modal-title"></h2><div class="modal-actions">
      <button class="modal-btn modal-btn-secondary">${T`Görseli kaldır`}</button><button class="modal-btn modal-btn-primary">${T`Değiştir`}</button></div></div>`;
    overlay.querySelector('h2').textContent = name;
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.modal-btn-secondary').onclick = () => { overlay.remove(); remove(); };
    overlay.querySelector('.modal-btn-primary').onclick = () => { overlay.remove(); change(); };
    document.body.append(overlay);
  }

  // ---------- Şarkı görselleri ----------

  // Plağın göbeğini boyar; şarkının görseli varsa göbekte o durur.
  function paintDisc(disc, track) {
    const image = track && window.PikapImages.get(track.fileKey);
    disc.style.setProperty('--disc', track ? discColor(track) : DISC_COLORS[0]);
    disc.style.setProperty('--cover', image ? `url("${image}")` : 'none');
    disc.classList.toggle('has-image', Boolean(image));
  }
  function refreshImages() {
    const track = getTrackById(currentTrackId);
    paintDisc(platter, track);
    playlistEl.querySelectorAll('.track-row').forEach(row => paintCover(row.querySelector('.track-cover'), getTrackById(Number(row.dataset.trackId))));
    shelf.dataset.key = mostPlayed.dataset.key = suggestions.dataset.key = '';
    renderHome();
    if (searchTop.isConnected) renderSearchTop();
    publishState();
  }
  function editTrackImage(track) {
    const change = () => window.PikapImages.pick(async image => {
      if (!getTrackById(track.id)) return;
      await window.PikapImages.set(track.fileKey, image);
      refreshImages();
    }, showImageError);
    if (!window.PikapImages.get(track.fileKey)) { change(); return; }
    showImageMenu(track.title, change, async () => {
      await window.PikapImages.remove(track.fileKey).catch(showImageError);
      refreshImages();
    });
  }

  // ---------- Uyku zamanlayıcısı ----------

  const sleepBtn = document.getElementById('sleepBtn');
  let sleep = null; // { deadline } ya da { atEnd: true }
  const sleepMinutes = () => Math.max(1, Math.ceil((sleep.deadline - Date.now()) / 60000));
  function renderSleep() {
    if (sleep?.deadline <= Date.now()) sleep = null; // Duraklatılmışken süresi doldu.
    sleepBtn.classList.toggle('active', Boolean(sleep));
    sleepBtn.querySelector('span').textContent = !sleep ? '' : sleep.atEnd ? T`son` : sleepMinutes();
    sleepBtn.setAttribute('aria-label', !sleep ? T`Uyku zamanlayıcısı` : sleep.atEnd ? T`Uyku zamanlayıcısı: parça bitince` : T`Uyku zamanlayıcısı: ${sleepMinutes()} dakika kaldı`);
  }
  function checkSleep() {
    if (!sleep?.deadline) return;
    if (Date.now() >= sleep.deadline) audio.pause();
    renderSleep();
  }
  sleepBtn.onclick = () => {
    renderSleep();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card sleep-card" role="dialog" aria-label="${T`Uyku zamanlayıcısı`}"><div class="stats-head"><h2>${T`Uyku zamanlayıcısı`}</h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <p class="group-modal-info"></p><div class="sleep-options"></div></div>`;
    const close = () => overlay.remove();
    overlay.onclick = event => { if (event.target === overlay) close(); };
    overlay.querySelector('.stats-close').onclick = close;
    overlay.querySelector('p').textContent = !sleep ? T`Müzik ne zaman dursun?` : sleep.atEnd ? T`Bu parça bitince duracak.` : T`${sleepMinutes()} dakika sonra duracak.`;
    const choose = (text, value, className = '') => {
      const button = document.createElement('button');
      button.className = `modal-btn modal-btn-secondary ${className}`;
      button.textContent = text;
      button.onclick = () => { sleep = value(); renderSleep(); applyVolume(); close(); };
      overlay.querySelector('.sleep-options').append(button);
    };
    [15, 30, 45, 60].forEach(minutes => choose(T`${minutes} dk`, () => ({ deadline: Date.now() + minutes * 60000 })));
    choose(T`Parça bitince`, () => ({ atEnd: true }), 'wide');
    if (sleep) choose(T`Zamanlayıcıyı kapat`, () => null, 'wide');
    document.body.append(overlay);
  };

  function groupTile(name, className, action, note = '') {
    const tile = document.createElement('div'), open = document.createElement('button');
    const box = document.createElement('div'), label = document.createElement('b');
    tile.className = 'group-tile';
    box.className = className;
    label.textContent = name;
    const small = document.createElement('small');
    small.textContent = note;
    open.append(box, label, small);
    open.onclick = action;
    tile.append(open);
    return { tile, box };
  }
  function renderGroups() {
    const counts = new Map([[ADDED, tracks.length]]);
    tracks.forEach(track => membership[track.id]?.forEach(id => counts.set(id, (counts.get(id) || 0) + 1)));
    const count = id => counts.get(id) || 0;
    const key = JSON.stringify([count(ADDED), ...playlists.map(({ id, name }) => [id, name, count(id)])]);
    if (groupRow.dataset.key === key) return;
    groupRow.dataset.key = key;
    groupRow.replaceChildren(...groupTiles(count));
    groupGrid.replaceChildren(...groupTiles(count));
  }
  function groupTiles(count) {
    const tiles = playlists.map(group => {
      const { tile, box } = groupTile(group.name, 'group-box', () => openGroup(group.id), T`${count(group.id)} parça`);
      const image = groupImages.get(group.id);
      if (image) box.style.backgroundImage = `url("${image}")`;
      return tile;
    });
    const add = groupTile(T`Yeni grup`, 'group-box group-new', createEmptyGroup);
    add.box.textContent = '+';
    const added = groupTile(ADDED_GROUP.name, 'group-box group-added', () => openGroup(ADDED), T`${count(ADDED)} parça`);
    added.box.innerHTML = ADDED_ICON;
    return [added.tile, ...tiles, add.tile];
  }

  // Kitaplıktaki gruplar kutu ya da liste olarak durur; düğmede öteki görünümün simgesi vardır.
  let groupsAsList = false;
  function showLayout() {
    groupGrid.classList.toggle('as-list', groupsAsList);
    libraryLayout.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${groupsAsList
      ? '<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>'
      : '<path d="M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01"/>'}</svg>`;
    libraryLayout.setAttribute('aria-label', groupsAsList ? T`Kutu olarak göster` : T`Liste olarak göster`);
  }
  libraryLayout.onclick = () => { groupsAsList = !groupsAsList; storageSet('library-list', groupsAsList); showLayout(); };
  showLayout();

  // Son dinlenen parça kaldığı yerden devam eder.
  function resumeLast() {
    if (homeTrackId !== currentTrackId) loadTrackById(homeTrackId, false, true, true);
    if (stopped()) playAudio();
  }
  lastCard.addEventListener('click', event => {
    const onButton = Boolean(event.target.closest('.last-play')); // Çalmaya başlayınca simge değişir; önceden bakılır.
    if (onButton && isPlaying && homeTrackId === currentTrackId) { pauseAudio(); return; }
    // Kartın geri kalanı parçanın sayfasını açar: şeritteki parça olduğu gibi kalır, başka parça açılıp çalar.
    if (onButton || homeTrackId !== currentTrackId) resumeLast();
    if (!onButton) library.openPlayer();
  });

  // ---------- Şarkı ekleme ----------

  function addTrack(song, url) {
    const fileKey = `${song.name}::${song.size}`;
    if (trackUrls.has(fileKey)) return tracks.find(t => t.fileKey === fileKey);
    const saved = trackRecords[fileKey] || {};
    const track = TrackModel.normalize({
      kind: saved.kind || guessKind(song),
      ...song.tags, // Etiketler telefonun medya kütüphanesinden gelir.
      ...saved,
      id: saved.id || trackIdSeq++,
      fileKey,
      title: saved.title || song.tags?.title || cleanName(song.name),
      filePath: song.path,
      format: song.name.split('.').pop().toLowerCase()
    });
    trackUrls.set(fileKey, url);
    tracks.push(track);
    persistTrack(track, true);
    const savedGroups = savedMembershipByFileKey[fileKey] || [];
    if (savedGroups.length) membership[track.id] = new Set(savedGroups);
    return track;
  }

  async function restoreLibrary() {
    const { songs, missing } = await library.load();
    const order = song => trackRecords[`${song.name}::${song.size}`]?.id || 0;
    songs.sort((a, b) => order(a) - order(b)).forEach(song => addTrack(song, song.url));
    // En son dinlenen parça, kaldığı yerden hazır bekler.
    if (tracks.length) loadTrackById((recentTracks()[0] || tracks[0]).id, false, false, true);
    if (missing) persistNote.textContent = T`${missing} şarkı telefonda bulunamadı veya okunamadı.`;
  }

  let adding = Promise.resolve(); // Üst üste eklemeler sırayla yapılır.
  function addSongs(songs) {
    adding = adding.then(async () => {
      await libraryReady;
      homeFilter = currentFilter = 'all'; // Eklenenler görünsün.
      let failures = 0;
      for (const [index, song] of songs.entries()) {
        persistNote.textContent = T`${index + 1}/${songs.length} şarkı Pikap klasörüne kopyalanıyor…`;
        try {
          const { path, url } = await library.save(song);
          addTrack({ ...song, path }, url);
          if (currentTrackId === null) loadTrackById(tracks[0].id, false);
        } catch { failures++; }
      }
      library.flush();
      saveTrackRecords();
      window.PikapPlayback.scan(tracks);
      persistNote.textContent = failures ? T`${failures} şarkı kopyalanamadı. Telefondaki boş alanı kontrol edin.` : '';
      renderPlaylist();
    });
    return adding;
  }

  // ---------- Search ----------
  searchInput.addEventListener('input', (event) => {
    searchQuery = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderPlaylist, 100);
    searchClear.hidden = !searchQuery;
  });
  searchInput.addEventListener('focus', () => {
    if (searching || currentFilter !== 'all') return;
    searching = true;
    renderPlaylist();
    playlistEl.scrollTop = 0;
  });
  searchClear.onpointerdown = event => event.preventDefault(); // Klavye kapanmasın.
  searchClear.onclick = () => {
    clearTimeout(searchTimer);
    searchQuery = searchInput.value = '';
    renderPlaylist();
    searchInput.focus();
  };

  // ---------- Listening stats tracking ----------

  function flushStint() {
    if (stintStartTime === null || stintTrackId === null) { stintStartTime = null; stintTrackId = null; return; }
    const track = getTrackById(stintTrackId);
    const elapsedSec = (performance.now() - stintStartTime) / 1000;
    stintStartTime = null;
    stintTrackId = null;
    if (!track || elapsedSec <= 0) return;
    track.totalListeningSeconds += elapsedSec;
    persistTrack(track);
    renderMostPlayed();
    const entry = { fileKey: track.fileKey, title: track.title, artist: track.artist || '', album: track.album || '', ts: Date.now(), seconds: elapsedSec };
    playLog.push(entry);
    if (playLog.length > 5000) playLog.splice(0, playLog.length - 5000);
    storageSet('play-log', playLog);
  }
  window.addEventListener('beforeunload', () => {
    flushStint();
    if (trackSaveTimer !== null) saveTrackRecords();
  });

  function playAudio() {
    if (pauseStart) { // Kısılırken yeniden çal denirse ses bulunduğu yerden yükselir.
      fadeLength = FADE_IN;
      fadeStart = performance.now() - pauseLevel() * FADE_IN;
      pauseStart = 0;
      setPlayingState(true);
      applyVolume();
      return;
    }
    window.PikapEqualizer.active(true);
    audio.play().catch(error => {
      if (error.name === 'AbortError') return; // Hızlı parça değişiminde önceki istek iptal olur.
      setPlayingState(false);
      trackSub.textContent = T`Bu dosya çalınamadı. Dosya biçimini veya erişim iznini kontrol edin.`;
    });
  }
  onAudio('error', () => {
    setPlayingState(false);
    flushStint();
    trackSub.textContent = T`Ses dosyası yüklenemedi.`;
  });

  // ---------- Yumuşak geçiş ----------

  const FADE_OUT = 5; // Parçanın sonunda sesin kısıldığı süre (saniye)
  const CROSS_IN = 2500; // Kesintisiz geçişte yeni şarkının açılma süresi (ms)
  const FADE_IN = 500;   // Çalmaya başlarken sesin açılma süresi (ms)
  const FADE_PAUSE = 300; // Duraklatırken kısılma süresi (ms)
  let pauseStart = 0;     // Kısılma başladıysa zamanı; bitince parça gerçekten durur
  const pauseLevel = () => pauseStart ? Math.max(0, 1 - (performance.now() - pauseStart) / FADE_PAUSE) : 1;
  const stopped = () => audio.paused || pauseStart > 0;
  let trackGain = 1; // Ses eşitleme
  let tail = null, tailGain = 1; // Kesintisiz geçişte biten şarkı
  let fadeStart = 0, fadeLength = 1, volumeTimer;
  function shape(level) {
    if (sleep?.deadline) level = Math.min(level, (sleep.deadline - Date.now()) / 10000);
    return Math.min(Math.max(level, 0), 1) ** 1.5;
  }
  // Arayüz hemen durur, ses arkasından kısılarak susar.
  function pauseAudio() {
    if (stopped()) return;
    if (audio.duration - audio.currentTime < 1.5) { audio.pause(); return; } // Kısılırken parça bitip sıradakine geçmesin.
    pauseStart = performance.now();
    setPlayingState(false);
    applyVolume();
  }
  function fadeTail() {
    if (!tail) return;
    if (tail.ended || tail.paused || tail.error) stopTail();
    else tail.volume = shape(Math.min((tail.duration - tail.currentTime) / FADE_OUT, pauseLevel())) * tailGain;
  }
  function stopTail() {
    if (!tail) return;
    const old = tail;
    tail = null;
    old.pause();
    old.removeAttribute('src');
    old.load();
  }
  players.forEach(player => ['timeupdate', 'ended', 'error'].forEach(type => player.addEventListener(type, () => { if (player === tail) fadeTail(); })));
  // Şarkının son saniyelerinde sıradakini öteki oynatıcıda başlatır; biten kısılarak alttan sürer.
  function crossfade() {
    if (!window.PikapPlayback.crossfade() || window.PikapLyrics.syncing() || stopped() || !(audio.duration >= 15) || audio.duration - audio.currentTime > FADE_OUT) return;
    if (sleep?.atEnd || repeatMode === 3 || (repeatMode > 0 && remainingRepeats > 0) || nextBtn.disabled) return;
    const old = audio, oldGain = trackGain;
    stopTail();
    audio = players.find(player => player !== old);
    old.removeAttribute('id');
    audio.id = 'audio';
    audio.volume = 0;
    advanceToNext(true);
    tail = old;
    tailGain = oldGain;
  }
  function applyVolume() {
    clearTimeout(volumeTimer);
    if (pauseStart && !pauseLevel()) { audio.pause(); return; }
    let level = Math.min((performance.now() - fadeStart) / fadeLength, pauseLevel());
    if (audio.duration >= 15) level = Math.min(level, (audio.duration - audio.currentTime) / FADE_OUT);
    level = shape(level);
    audio.volume = level * trackGain;
    fadeTail();
    if ((level < 1 || tail || pauseStart) && !audio.paused) volumeTimer = setTimeout(applyVolume, 50);
  }
  onAudio('play', () => {
    renderSleep();
    fadeStart = performance.now();
    fadeLength = tail ? CROSS_IN : FADE_IN;
    applyVolume();
  });
  onAudio('timeupdate', () => { window.PikapLyrics.time(audio.currentTime); applyVolume(); checkSleep(); crossfade(); });

  // ---------- Playback controls ----------

  playBtn.addEventListener('click', () => {
    if (currentTrackId === null) return;
    if (stopped()) playAudio(); else pauseAudio();
  });

  onAudio('play', () => setPlayingState(true));
  onAudio('playing', () => {
    const track = getTrackById(currentTrackId);
    if (!track) return;
    if (!playCountedForLoad) {
      track.playCount++;
      playCountedForLoad = true;
    }
    track.lastPlayed = Date.now();
    persistTrack(track);
    renderHome();
    movePlayingBubble(); // Üstteki bölüm büyüyünce satır kayar.
    if (stintStartTime === null) {
      stintStartTime = performance.now();
      stintTrackId = currentTrackId;
    }
  });
  onAudio('waiting', flushStint);
  onAudio('seeking', flushStint);
  onAudio('pause', () => { pauseStart = 0; stopTail(); savePosition(); setPlayingState(false); flushStint(); });

  function buildShuffleQueue(filtered) {
    const ids = filtered.map(t => t.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  }

  function getNextShuffledId(filtered) {
    const validIds = new Set(filtered.map(t => t.id));
    shuffleQueue = shuffleQueue.filter(id => validIds.has(id));
    if (shuffleQueue.length === 0) {
      shuffleQueue = buildShuffleQueue(filtered);
      if (shuffleQueue.length > 1 && shuffleQueue[0] === currentTrackId) {
        const swapIdx = 1 + Math.floor(Math.random() * (shuffleQueue.length - 1));
        [shuffleQueue[0], shuffleQueue[swapIdx]] = [shuffleQueue[swapIdx], shuffleQueue[0]];
      }
    }
    return shuffleQueue.shift();
  }

  function advanceToNext(fromEnded) {
    const filtered = getQueueTracks();
    const pos = filtered.findIndex(t => t.id === currentTrackId);
    if (filtered.length < 2 || pos < 0) { if (fromEnded) setPlayingState(false); return; }
    if (shuffleOn) {
      if (currentTrackId !== null) shuffleHistory.push(currentTrackId);
      const nextId = getNextShuffledId(filtered);
      if (nextId !== undefined) loadTrackById(nextId, fromEnded || isPlaying, !fromEnded, false, 1);
      else setPlayingState(false);
    } else {
      const next = filtered[(pos + 1) % filtered.length];
      loadTrackById(next.id, fromEnded || isPlaying, !fromEnded, false, 1);
    }
  }

  onAudio('ended', () => {
    flushStint();
    playCountedForLoad = false;
    if (window.PikapLyrics.ended()) { setPlayingState(false); return; } // Sözler eşleştirilirken sıradakine geçilmez.
    if (sleep?.atEnd) { sleep = null; renderSleep(); setPlayingState(false); return; }
    if (repeatMode === 3) { audio.currentTime = 0; playAudio(); return; }
    if (repeatMode > 0 && remainingRepeats > 0) { remainingRepeats--; audio.currentTime = 0; playAudio(); return; }
    advanceToNext(true);
  });

  prevBtn.addEventListener('click', () => {
    const filtered = getQueueTracks();
    const pos = filtered.findIndex(t => t.id === currentTrackId);
    if (filtered.length < 2 || pos < 0) return;
    if (shuffleOn) {
      if (shuffleHistory.length > 0) {
        const prevId = shuffleHistory.pop();
        if (currentTrackId !== null) shuffleQueue.unshift(currentTrackId);
        if (getTrackById(prevId)) { loadTrackById(prevId, isPlaying, true, false, -1); return; }
      }
      const nextId = getNextShuffledId(filtered);
      if (nextId !== undefined) loadTrackById(nextId, isPlaying, true, false, -1);
      return;
    }
    const prev = filtered[(pos - 1 + filtered.length) % filtered.length];
    loadTrackById(prev.id, isPlaying, true, false, -1);
  });

  nextBtn.addEventListener('click', () => {
    const filtered = getQueueTracks();
    const pos = filtered.findIndex(t => t.id === currentTrackId);
    if (filtered.length < 2 || pos < 0) return;
    advanceToNext(false);
  });

  shuffleBtn.addEventListener('click', () => {
    shuffleOn = !shuffleOn;
    shuffleQueue = [];
    shuffleHistory = [];
    shuffleBtn.classList.toggle('active', shuffleOn);
    shuffleBtn.setAttribute('aria-pressed', String(shuffleOn));
    shuffleBtn.title = shuffleOn ? T`Karıştır (açık)` : T`Karıştır`;
  });

  repeatBtn.addEventListener('click', () => {
    repeatMode = (repeatMode + 1) % 4;
    remainingRepeats = repeatMode === 3 ? 0 : repeatMode;
    repeatBtn.classList.toggle('active', repeatMode > 0);
    repeatBtn.setAttribute('aria-pressed', String(repeatMode > 0));
    if (repeatMode === 0) {
      repeatBtn.title = T`Tekrarla (kapalı)`;
      repeatBadge.classList.remove('show');
      repeatBadge.textContent = '';
    } else if (repeatMode === 3) {
      repeatBtn.title = T`Tekrarla (sürekli döngü)`;
      repeatBadge.classList.add('show');
      repeatBadge.textContent = '∞';
    } else {
      repeatBtn.title = T`Tekrarla (${repeatMode} kez)`;
      repeatBadge.classList.add('show');
      repeatBadge.textContent = String(repeatMode);
    }
  });

  onAudio('loadedmetadata', () => { seek.max = Number.isFinite(audio.duration) ? audio.duration : 0; const track = getTrackById(currentTrackId); if (track && Number.isFinite(audio.duration)) { track.duration = audio.duration; persistTrack(track); } durTime.textContent = formatTime(audio.duration); });
  onAudio('loadedmetadata', () => { if (pendingSeek) audio.currentTime = pendingSeek; pendingSeek = 0; });
  onAudio('timeupdate', () => {
    renderHomeProgress();
    if (isPlaying && Date.now() - positionSavedAt > 5000) savePosition();
  });
  onAudio('timeupdate', () => { showPosition(audio.currentTime); curTime.textContent = formatTime(audio.currentTime); });
  seek.addEventListener('input', () => { showPosition(seek.value); if (Number.isFinite(audio.duration)) audio.currentTime = Number(seek.value); });


  // Alt çubuğu ve Android bildirimini günceller.
  function publishState() {
    if (!window.PikapPlayer) return;
    const track = getTrackById(currentTrackId);
    window.PikapLyrics.show(track);
    library.publish({
      track, cover: track && { color: discColor(track), image: window.PikapImages.get(track.fileKey) || '' }, playing: isPlaying, canNavigate: !nextBtn.disabled,
      currentTime: audio.currentTime, duration: Number.isFinite(audio.duration) ? audio.duration : 0
    });
  }

  function togglePlayback() {
    if (currentTrackId === null) {
      const first = getQueueTracks()[0] || tracks[0];
      if (first) loadTrackById(first.id, true);
      return;
    }
    if (stopped()) playAudio(); else pauseAudio();
  }

  window.PikapPlayer = Object.freeze({
    togglePlayback,
    // Widget'tan gelir: kaldığı yerden çalar.
    async resume() { await libraryReady; if (stopped()) togglePlayback(); },
    stop: () => audio.pause(), // Kulaklık çıkınca ses hoparlörden sürmesin diye hemen susar.
    isPlaying: () => isPlaying,
    currentUrl: () => { const track = getTrackById(currentTrackId); return track ? trackUrls.get(track.fileKey) : ''; },
    volumeChanged() { trackGain = window.PikapPlayback.gain(getTrackById(currentTrackId)); applyVolume(); window.PikapPlayback.scan(tracks); },
    addSongs,
    setView,
    // Profil değişmeden önce bekleyen kayıtları yazar.
    flush() { if (isPlaying) savePosition(); flushStint(); saveTrackRecords(); },
    openStats: () => openStatsModal(),
    summary: () => ({ trackCount: tracks.length, groupCount: playlists.length, since: Math.min(...tracks.map(track => track.dateAdded).filter(Boolean), ...playLog.slice(0, 1).map(entry => entry.ts), Date.now()), seconds: tracks.reduce((sum, track) => sum + track.totalListeningSeconds, 0) }),
    previous: () => prevBtn.click(),
    next: () => nextBtn.click(),
    seek: value => { if (Number.isFinite(audio.duration)) audio.currentTime = value; }
  });
  onAudio('timeupdate', publishState);
  onAudio('loadedmetadata', publishState);
  window.addEventListener('pagehide', () => {
    if (isPlaying) savePosition();
    flushStint();
    if (trackSaveTimer !== null) saveTrackRecords();
  });

  // ---------- Statistics ----------

  function computeSummaryStats() {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();
    let todaySeconds = 0;
    const artistSeconds = {}, albumSeconds = {}, trackCounts = {}, trackDisplay = {};
    const hourSeconds = new Array(24).fill(0);
    playLog.forEach(e => {
      if (e.ts >= todayMs) todaySeconds += e.seconds;
      if (e.artist) artistSeconds[e.artist] = (artistSeconds[e.artist] || 0) + e.seconds;
      if (e.album) albumSeconds[e.album] = (albumSeconds[e.album] || 0) + e.seconds;
      const key = e.fileKey || e.title;
      if (!trackRecords[key]) trackCounts[key] = (trackCounts[key] || 0) + 1;
      trackDisplay[key] = e.title;
      hourSeconds[new Date(e.ts).getHours()] += e.seconds;
    });
    Object.values(trackRecords).forEach(track => {
      trackCounts[track.fileKey] = track.playCount;
      trackDisplay[track.fileKey] = track.title;
    });
    const topArtist = Object.entries(artistSeconds).sort((a, b) => b[1] - a[1])[0];
    const topAlbum = Object.entries(albumSeconds).sort((a, b) => b[1] - a[1])[0];
    const topTrackEntry = Object.entries(trackCounts).filter(([, count]) => count).sort((a, b) => b[1] - a[1])[0];
    return {
      todayMinutes: Math.round(todaySeconds / 60),
      topArtist: topArtist ? { name: topArtist[0], minutes: Math.round(topArtist[1] / 60) } : null,
      topAlbum: topAlbum ? { name: topAlbum[0], minutes: Math.round(topAlbum[1] / 60) } : null,
      topTrack: topTrackEntry ? { name: trackDisplay[topTrackEntry[0]], count: topTrackEntry[1] } : null,
      hourSeconds
    };
  }

  function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function computeRangeDaily(days) {
    const buckets = {};
    const order = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now); d.setDate(d.getDate() - i); d.setHours(0, 0, 0, 0);
      const key = localDateKey(d);
      buckets[key] = 0;
      order.push(key);
    }
    playLog.forEach(e => {
      const key = localDateKey(new Date(e.ts));
      if (key in buckets) buckets[key] += e.seconds;
    });
    return order.map(date => ({ date, minutes: buckets[date] / 60 }));
  }

  function openStatsModal() {
    const wasListening = stintStartTime !== null;
    flushStint();
    if (wasListening) { stintStartTime = performance.now(); stintTrackId = currentTrackId; }
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const card = document.createElement('div');
    card.className = 'modal-card stats-card';

    const head = document.createElement('div');
    head.className = 'stats-head';
    const h2 = document.createElement('h2');
    h2.textContent = T`İstatistikler`;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'stats-close';
    closeBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
    function close() { overlay.remove(); document.removeEventListener('keydown', esc); }
    function esc(e) { if (e.key === 'Escape') close(); }
    closeBtn.onclick = close;
    overlay.onclick = (e) => { if (e.target === overlay) close(); };
    document.addEventListener('keydown', esc);
    head.appendChild(h2);
    head.appendChild(closeBtn);
    card.appendChild(head);

    const stats = computeSummaryStats();
    const grid = document.createElement('div');
    grid.className = 'stats-grid';

    function tile(label, value, sub) {
      const t = document.createElement('div');
      t.className = 'stat-tile';
      const l = document.createElement('div'); l.className = 'stat-tile-label'; l.textContent = label;
      const v = document.createElement('div'); v.className = 'stat-tile-value'; v.textContent = value;
      t.appendChild(l); t.appendChild(v);
      if (sub) { const s = document.createElement('div'); s.className = 'stat-tile-sub'; s.textContent = sub; t.appendChild(s); }
      return t;
    }

    grid.appendChild(tile(T`Bugün dinlenen`, T`${stats.todayMinutes} dk`));
    grid.appendChild(tile(T`En çok dinlenen sanatçı`, stats.topArtist ? stats.topArtist.name : '—', stats.topArtist ? T`${stats.topArtist.minutes} dk` : T`Henüz veri yok`));
    grid.appendChild(tile(T`En çok dinlenen albüm`, stats.topAlbum ? stats.topAlbum.name : '—', stats.topAlbum ? T`${stats.topAlbum.minutes} dk` : T`Henüz veri yok`));
    grid.appendChild(tile(T`En çok tekrar edilen parçalar`, stats.topTrack ? stats.topTrack.name : '—', stats.topTrack ? T`${stats.topTrack.count} kez` : T`Henüz veri yok`));
    card.appendChild(grid);

    const hourTitle = document.createElement('div');
    hourTitle.className = 'stats-section-title';
    hourTitle.textContent = T`Günün hangi saatinde dinliyorsun`;
    card.appendChild(hourTitle);

    const hourChart = document.createElement('div');
    hourChart.className = 'hour-chart';
    const maxHour = Math.max(1, ...stats.hourSeconds);
    stats.hourSeconds.forEach((sec, h) => {
      const wrap = document.createElement('div');
      wrap.className = 'hour-bar-wrap';
      const bar = document.createElement('div');
      bar.className = 'hour-bar';
      bar.style.height = `${Math.max(2, (sec / maxHour) * 100)}%`;
      bar.title = `${h}:00 – ${Math.round(sec / 60)} dk`;
      wrap.appendChild(bar);
      hourChart.appendChild(wrap);
    });
    card.appendChild(hourChart);

    const hourLabels = document.createElement('div');
    hourLabels.className = 'hour-labels';
    [0, 6, 12, 18, 23].forEach(h => {
      const s = document.createElement('span');
      s.textContent = `${h}:00`;
      hourLabels.appendChild(s);
    });
    card.appendChild(hourLabels);

    const rangeTitle = document.createElement('div');
    rangeTitle.className = 'stats-section-title';
    rangeTitle.textContent = T`Dinleme geçmişi`;
    card.appendChild(rangeTitle);

    const chips = document.createElement('div');
    chips.className = 'range-chips';
    const rangeScroll = document.createElement('div');
    rangeScroll.className = 'range-chart-scroll';
    const rangeChart = document.createElement('div');
    rangeChart.className = 'range-chart';
    rangeScroll.appendChild(rangeChart);

    function renderRange(days) {
      rangeChart.innerHTML = '';
      const data = computeRangeDaily(days);
      const maxMin = Math.max(1, ...data.map(d => d.minutes));
      data.forEach(d => {
        const wrap = document.createElement('div');
        wrap.className = 'range-bar-wrap';
        const bar = document.createElement('div');
        bar.className = 'range-bar';
        bar.style.height = `${Math.max(1, (d.minutes / maxMin) * 100)}%`;
        bar.title = `${d.date} – ${Math.round(d.minutes)} dk`;
        wrap.appendChild(bar);
        rangeChart.appendChild(wrap);
      });
      rangeScroll.scrollLeft = rangeScroll.scrollWidth;
    }

    [7, 30, 365].forEach(days => {
      const chip = document.createElement('button');
      chip.className = 'range-chip' + (days === 7 ? ' active' : '');
      chip.textContent = T`${days} gün`;
      chip.onclick = () => {
        chips.querySelectorAll('.range-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        window.PikapBubble('range', chips, chip, days);
        renderRange(days);
      };
      chips.appendChild(chip);
    });
    card.appendChild(chips);
    card.appendChild(rangeScroll);
    renderRange(7);

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    window.PikapBubble('range', chips, chips.firstChild, 7);
  }

  // ---------- Init ----------
  libraryReady = (async function init() {
    const [savedMeta, savedLog, savedPlaylists, savedMembership, savedTracks, savedPosition] = await Promise.all(['track-meta', 'play-log', 'playlists', 'membership-filekeys', 'tracks-v2', 'last-position'].map(storageGet));
    if (Array.isArray(savedLog)) playLog = savedLog.filter(entry => Number.isFinite(entry.ts) && Number.isFinite(entry.seconds) && entry.seconds > 0).slice(-5000).map(({ name, ...entry }) => ({ ...entry, title: entry.title || name || '' }));
    if (savedTracks?.schemaVersion === 2 && savedTracks.tracks && typeof savedTracks.tracks === 'object') {
      Object.entries(savedTracks.tracks).forEach(([fileKey, record]) => {
        trackRecords[fileKey] = TrackModel.normalize({ ...record, fileKey, handle: null });
      });
    } else {
      trackRecords = TrackModel.migrate(savedMeta, playLog);
      storageSet('tracks-v2', { schemaVersion: 2, tracks: trackRecords });
    }
    trackIdSeq = Math.max(0, ...Object.values(trackRecords).map(track => track.id || 0)) + 1;
    if (Array.isArray(savedPlaylists)) {
      playlists = savedPlaylists;
      playlistIdSeq = playlists.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;
      for (const { id } of playlists) {
        const image = await storageGet(imageKey(id));
        if (typeof image === 'string' && image.startsWith('data:image/')) groupImages.set(id, image);
      }
    }
    window.PikapImages.load().then(refreshImages, error => console.warn('Görseller açılamadı', error));
    if (Number.isFinite(savedPosition?.time)) lastPosition = savedPosition;
    if (savedMembership && typeof savedMembership === 'object') savedMembershipByFileKey = savedMembership;
    groupsAsList = await storageGet('library-list') === true;
    showLayout();
    const savedSearches = await storageGet('recent-searches');
    if (Array.isArray(savedSearches)) recentSearches = savedSearches.filter(key => typeof key === 'string').slice(0, 12);
    await window.PikapEqualizer.connect(players);
    await restoreLibrary();
    window.PikapPlayback.scan(tracks);
    renderPlaylist();
    updateSelectionUI();
  })();
})();
