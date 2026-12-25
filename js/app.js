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
  const tabsRow = document.getElementById('tabsRow');
  const statsBtn = document.getElementById('statsBtn');
  const persistNote = document.getElementById('persistNote');
  const selectionBar = document.getElementById('selectionBar');
  const selectionText = document.getElementById('selectionText');
  const clearSelectionBtn = document.getElementById('clearSelectionBtn');
  const selectionCreateGroupBtn = document.getElementById('selectionCreateGroupBtn');
  const groupAddBar = document.getElementById('groupAddBar');
  const groupAddTracksBtn = document.getElementById('groupAddTracksBtn');


  let tracks = [];        // PikapTrackModel records; playback URLs live separately.
  const trackUrls = new Map();
  let playlists = [];     // { id, name }
  let membership = {};    // trackId -> Set(playlistId)
  let currentTrackId = null;
  let currentFilter = 'all';
  let searchQuery = '';
  let activeView = 'home';   // home | search | library
  let libraryFilter = 'all'; // Kitaplıkta en son açık olan grup
  let queueFilter = 'all';   // Çalma sırası: sayfa veya arama değişse de korunur
  let isPlaying = false;
  let trackIdSeq = 1;
  let playlistIdSeq = 1;
  let openAddPopoverId = null;
  let openEditPopoverId = null;
  let selectedTrackIds = new Set();
  let suppressNextClick = false;
  let searchTimer;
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

  // ---------- Beğenilenler ----------
  // Uygulamanın kendi listesi: track.favorite'ten oluşur, silinemez, listelerin hep başında durur.

  const LIKED = 'liked';
  const LIKED_GROUP = Object.freeze({ id: LIKED, name: T`Beğenilenler` });
  const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="flame" d="M12 3c.6 3.2 5.8 5.4 5.8 10.6A5.8 5.8 0 0 1 12 20.5a5.8 5.8 0 0 1-5.8-6.2c0-2.3 1.2-3.8 2.3-5 .3 1.500 1 2.300 1.900 2.600C9.900 8.600 10.500 5.400 12 3z"/><path class="flame-core" d="M12.200 13c1.600 1.300 2 2.300 2 3.300a2.200 2.200 0 0 1-4.400 0c0-1.200 1.200-1.900 2.400-3.300z"/></svg>';
  const isInGroup = (track, id) => id === 'all' || (id === LIKED ? track.favorite : Boolean(membership[track.id]?.has(id)));
  const likeBtn = document.getElementById('likeBtn');
  likeBtn.innerHTML = FLAME;
  function showLiked(button, track) {
    button.classList.toggle('liked', Boolean(track?.favorite));
    button.setAttribute('aria-pressed', String(Boolean(track?.favorite)));
    button.setAttribute('aria-label', track?.favorite ? T`Beğenilenlerden çıkar` : T`Beğen`);
  }
  function setLiked(track, liked) {
    track.favorite = liked;
    persistTrack(track);
    if (track.id === currentTrackId) showLiked(likeBtn, track);
  }
  function toggleLike(track, button) {
    setLiked(track, !track.favorite);
    if (currentFilter === LIKED) renderPlaylist();
    else {
      const rowButton = playlistEl.querySelector(`.track-row[data-track-id="${track.id}"] .like-btn`);
      if (rowButton) showLiked(rowButton, track);
      updateNavButtons();
    }
    if (track.favorite) button.firstChild.animate([{ scale: .6 }, { scale: 1.35, offset: .45 }, { scale: 1 }], { duration: 380, easing: 'ease-out' });
  }
  likeBtn.onclick = () => { const track = getTrackById(currentTrackId); if (track) toggleLike(track, likeBtn); };

  // “Ice”, “ice” ve “ıce”; “şarkı” ve “sarki” aynı sayılır.
  const fold = text => text.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ı', 'i');
  function getFilteredTracks() {
    const query = fold(searchQuery.trim());
    return tracks.filter(t => {
      const matchesSearch = !query || fold(t.title).includes(query) || fold(t.artist).includes(query);
      return isInGroup(t, currentFilter) && matchesSearch;
    });
  }

  function getQueueTracks() {
    const queue = tracks.filter(t => isInGroup(t, queueFilter));
    return currentTrackId === null || queue.some(t => t.id === currentTrackId) ? queue : tracks;
  }

  function setView(view) {
    if (activeView === 'library' && view !== 'library') libraryFilter = currentFilter;
    activeView = view;
    currentFilter = view === 'library' ? libraryFilter : 'all';
    searchQuery = searchInput.value = '';
    clearTimeout(searchTimer);
    selectedTrackIds.clear();
    closeAllPopovers();
    renderTabs();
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
        !e.target.closest('.track-actions') && !e.target.closest('.popover')) {
      closeAllPopovers();
      renderPlaylist();
    }
  });

  function renderTabs() {
    tabsRow.innerHTML = '';
    const allChip = document.createElement('button');
    allChip.className = 'tab-chip' + (currentFilter === 'all' ? ' active' : '');
    allChip.textContent = T`Tümü`;
    allChip.onclick = () => { currentFilter = 'all'; renderTabs(); renderPlaylist(); updateSelectionUI(); };
    tabsRow.appendChild(allChip);

    const likedChip = document.createElement('button');
    likedChip.className = 'tab-chip liked-chip' + (currentFilter === LIKED ? ' active' : '');
    likedChip.innerHTML = `${FLAME}<span>${LIKED_GROUP.name}</span>`;
    likedChip.onclick = () => { currentFilter = LIKED; selectedTrackIds.clear(); renderTabs(); renderPlaylist(); updateSelectionUI(); };
    tabsRow.appendChild(likedChip);

    playlists.forEach(p => {
      const chip = document.createElement('button');
      chip.className = 'tab-chip' + (currentFilter === p.id ? ' active' : '');
      chip.onclick = () => { currentFilter = p.id; selectedTrackIds.clear(); renderTabs(); renderPlaylist(); updateSelectionUI(); };

      const label = document.createElement('span');
      label.textContent = p.name;
      chip.appendChild(label);

      const x = document.createElement('span');
      x.className = 'chip-x';
      x.textContent = '×';
      x.title = T`Listeyi sil`;
      x.onclick = (e) => {
        e.stopPropagation();
        showConfirmModal(T`"${p.name}" listesini silmek istiyor musunuz?`, () => {
          playlists = playlists.filter(pl => pl.id !== p.id);
          Object.keys(membership).forEach(tid => membership[tid].delete(p.id));
          if (currentFilter === p.id) currentFilter = 'all';
          persistLibraryState();
          removeGroupImage(p.id); // Numara yeni gruba verilebilir; eski görsel ona geçmesin.
          renderTabs();
          renderPlaylist();
        });
      };
      chip.appendChild(x);
      tabsRow.appendChild(chip);
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'tab-chip add-chip';
    addBtn.textContent = T`+ Yeni liste`;
    addBtn.onclick = showNewPlaylistForm;
    tabsRow.appendChild(addBtn);
    window.PikapBubble('tabs', tabsRow, tabsRow.querySelector('.active'), currentFilter);
  }

  function showNewPlaylistForm() {
    const form = document.createElement('div');
    form.className = 'new-playlist-form';
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = selectedTrackIds.size ? T`ör. Rock (seçilenler eklenecek)` : T`ör. Rock`;
    input.maxLength = 24;
    form.appendChild(input);
    tabsRow.replaceChild(form, tabsRow.lastChild);
    input.focus();

    let settled = false;
    function commit() {
      if (settled) return;
      settled = true;
      const name = input.value.trim();
      if (!name) { renderTabs(); renderPlaylist(); return; }
      const selectedIds = Array.from(selectedTrackIds);
      showConfirmModal(
        selectedIds.length
          ? T`"${name}" grubunu oluşturup ${selectedIds.length} seçili parçayı eklemek istiyor musunuz?`
          : T`"${name}" adlı grup oluşturulsun mu?`,
        () => {
          const p = { id: playlistIdSeq++, name };
          playlists.push(p);
          selectedIds.forEach(tid => {
            if (!membership[tid]) membership[tid] = new Set();
            membership[tid].add(p.id);
          });
          currentFilter = p.id;
          selectedTrackIds.clear();
          persistLibraryState();
          renderTabs();
          renderPlaylist();
          updateSelectionUI();
        },
        () => { renderTabs(); renderPlaylist(); }
      );
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      if (e.key === 'Escape') { settled = true; renderTabs(); }
    });
    input.addEventListener('blur', commit);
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
        renderTabs();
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

    const titleInput = field(T`Başlık`, track.title);
    const artistInput = field(T`Sanatçı`, track.artist);
    const albumInput = field(T`Albüm`, track.album);
    const albumArtistInput = field(T`Albüm sanatçısı`, track.albumArtist);
    const yearInput = field(T`Yıl`, track.year);
    const genreInput = field(T`Tür`, track.genre);
    const trackNumberInput = field(T`Parça numarası`, track.trackNumber);
    const discNumberInput = field(T`Disk numarası`, track.discNumber);
    const ratingInput = field(T`Puan (0–5)`, track.rating);
    [yearInput, trackNumberInput, discNumberInput, ratingInput].forEach(input => {
      input.type = 'number'; input.min = '0'; input.step = '1';
    });
    ratingInput.max = '5';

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
        albumArtist: albumArtistInput.value.trim(),
        year: yearInput.value ? Number(yearInput.value) : null,
        genre: genreInput.value.trim(),
        trackNumber: trackNumberInput.value ? Number(trackNumberInput.value) : null,
        discNumber: discNumberInput.value ? Number(discNumberInput.value) : null,
        rating: ratingInput.value ? Number(ratingInput.value) : null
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
    selectionBar.classList.toggle('show', count > 0 && currentFilter === 'all');
    selectionText.textContent = T`${count} parça seçildi`;
    groupAddBar.classList.toggle('show', currentFilter !== 'all');
  }

  function syncSelectionRows() {
    updateSelectionUI();
    playlistEl.querySelectorAll('.track-row').forEach(row => {
      row.classList.toggle('selected', selectedTrackIds.has(Number(row.dataset.trackId)));
      row.querySelector('.add-btn').title = selectedTrackIds.size && currentFilter === 'all'
        ? T`Seçilenlerden grup oluştur` : T`Listeye ekle`;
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

  // Uzun basınca seçim çubuğu açılıp listeyi kaydırır; parmak kalkarken altına gelen öğeye dokunulmuş sayılmaz.
  document.addEventListener('pointerdown', () => { suppressNextClick = false; }, true);
  document.addEventListener('click', event => {
    if (!suppressNextClick) return;
    suppressNextClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  function enableLongPress(row, id) {
    let timer = null, startX = 0, startY = 0;
    const cancel = () => { clearTimeout(timer); timer = null; };
    row.addEventListener('pointerdown', event => {
      if (currentFilter !== 'all' || event.target.closest('.track-actions, .popover')) return;
      startX = event.clientX; startY = event.clientY;
      timer = setTimeout(() => {
        timer = null;
        suppressNextClick = true;
        toggleSelection(id);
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
  function showCreateGroup(ids) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const card = document.createElement('div');
    card.className = 'modal-card';
    const title = document.createElement('h2');
    title.textContent = ids.length ? T`Seçilen parçalardan grup oluştur` : T`Yeni grup`;
    title.className = 'group-modal-title';
    const input = document.createElement('input');
    input.type = 'text'; input.maxLength = 40; input.placeholder = T`Grup adı`;
    input.className = 'group-modal-input';
    const info = document.createElement('p');
    info.textContent = ids.length ? T`${ids.length} parça bu gruba eklenecek.` : T`Parçaları sonraki ekranda ekleyebilirsin.`;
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

  groupAddTracksBtn.onclick = () => {
    if (currentFilter === 'all') return;
    const p = currentFilter === LIKED ? LIKED_GROUP : playlists.find(x => x.id === currentFilter);
    if (!p) return;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const card = document.createElement('div');
    card.className = 'modal-card stats-card';
    const head = document.createElement('div');
    head.className = 'stats-head';
    const h2 = document.createElement('h2');
    h2.textContent = T`"${p.name}" grubuna mevcut parçaları ekle`;
    const close = document.createElement('button');
    close.className = 'stats-close';
    close.textContent = '✕';
    const list = document.createElement('div');
    list.className = 'group-track-list';
    const chosen = new Set();
    tracks.forEach(t => {
      const label = document.createElement('label');
      label.className = 'popover-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isInGroup(t, p.id);
      if (cb.checked) chosen.add(t.id);
      cb.onchange = () => cb.checked ? chosen.add(t.id) : chosen.delete(t.id);
      const span = document.createElement('span');
      span.textContent = t.artist ? `${t.title} — ${t.artist}` : t.title;
      label.appendChild(cb); label.appendChild(span); list.appendChild(label);
    });
    const save = document.createElement('button');
    save.className = 'edit-save-btn';
    save.textContent = T`Grubu güncelle`;
    save.onclick = () => {
      tracks.forEach(t => {
        if (p.id === LIKED) { if (t.favorite !== chosen.has(t.id)) setLiked(t, chosen.has(t.id)); return; }
        if (!membership[t.id]) membership[t.id] = new Set();
        if (chosen.has(t.id)) membership[t.id].add(p.id);
        else membership[t.id].delete(p.id);
      });
      persistLibraryState();
      overlay.remove();
      renderTabs(); renderPlaylist(); updateSelectionUI();
    };
    close.onclick = () => overlay.remove();
    head.appendChild(h2); head.appendChild(close);
    card.appendChild(head); card.appendChild(list); card.appendChild(save);
    overlay.appendChild(card); document.body.appendChild(overlay);
  };

  // ---------- Track list rendering ----------

  function renderPlaylist() {
    const filtered = getFilteredTracks();

    if (tracks.length === 0) {
      playlistEl.innerHTML = '';
      playlistEl.appendChild(emptyState);
      updateNavButtons();
      updateSelectionUI();
      return;
    }
    if (filtered.length === 0) {
      playlistEl.innerHTML = '';
      const msg = document.createElement('div');
      msg.className = 'empty-state';
      msg.textContent = searchQuery ? T`Eşleşen parça bulunamadı.` : currentFilter === LIKED ? T`Henüz beğendiğin parça yok. Bir parçanın alevine dokun, burada görünsün.` : T`Bu listede henüz parça yok.`;
      playlistEl.appendChild(msg);
      updateNavButtons();
      updateSelectionUI();
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((t, i) => {
      const row = document.createElement('div');
      row.dataset.trackId = String(t.id);
      row.className = 'track-row' +
        (t.id === currentTrackId ? ' playing' : '') +
        (selectedTrackIds.has(t.id) ? ' selected' : '');
      row.addEventListener('click', (e) => {
        if (e.target.closest('.track-actions')) return;
        // Dokununca çalar; seçim başladıysa seçer. Açık menü varken yalnızca menü kapanır.
        if (openAddPopoverId !== null || openEditPopoverId !== null) return;
        if (selectedTrackIds.size) toggleSelection(t.id);
        else playFromList(t.id);
      });

      enableLongPress(row, t.id);

      const idx = document.createElement('button');
      idx.className = 'idx-btn';
      idx.title = (t.id === currentTrackId && isPlaying) ? T`Duraklat` : T`Çal`;

      const resting = document.createElement('span');
      resting.className = 'idx-resting';
      if (t.id === currentTrackId && isPlaying) {
        resting.innerHTML = '<div class="eq"><span></span><span></span><span></span></div>';
      } else {
        resting.textContent = i + 1;
      }

      idx.appendChild(resting);
      const info = document.createElement('div');
      info.className = 'track-info';
      const name = document.createElement('div');
      name.className = 'track-name';
      name.textContent = t.title;
      info.appendChild(name);
      if (t.artist) {
        const artistEl = document.createElement('div');
        artistEl.className = 'track-artist';
        artistEl.textContent = t.artist;
        info.appendChild(artistEl);
      }

      const actions = document.createElement('div');
      actions.className = 'track-actions';

      const like = document.createElement('button');
      like.className = 'track-action-btn like-btn';
      like.innerHTML = FLAME;
      showLiked(like, t);
      like.onclick = () => toggleLike(t, like);
      actions.appendChild(like);

      const addBtn = document.createElement('button');
      addBtn.className = 'track-action-btn add-btn';
      addBtn.title = selectedTrackIds.size > 0 && currentFilter === 'all' ? T`Seçilenlerden grup oluştur` : T`Listeye ekle`;
      addBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M20 6h-8l-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-5 8h-2v2h-1.5v-2h-2v-1.5h2v-2H15v2h2V14z"/></svg>';
      addBtn.onclick = (e) => {
        e.stopPropagation();
        if (selectedTrackIds.size > 0 && currentFilter === 'all') {
          showCreateGroupForSelected();
          return;
        }
        openEditPopoverId = null;
        openAddPopoverId = openAddPopoverId === t.id ? null : t.id;
        renderPlaylist();
      };
      actions.appendChild(addBtn);

      const moreBtn = document.createElement('button');
      moreBtn.className = 'track-action-btn more-btn';
      moreBtn.title = T`Düzenle`;
      moreBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8a2 2 0 100-4 2 2 0 000 4zm0 2a2 2 0 100 4 2 2 0 000-4zm0 6a2 2 0 100 4 2 2 0 000-4z"/></svg>';
      moreBtn.onclick = (e) => {
        e.stopPropagation();
        openAddPopoverId = null;
        openEditPopoverId = openEditPopoverId === t.id ? null : t.id;
        renderPlaylist();
      };
      actions.appendChild(moreBtn);

      const remove = document.createElement('button');
      remove.className = 'track-action-btn remove-btn';
      remove.title = T`Kaldır`;
      remove.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19a2 2 0 002 2h8a2 2 0 002-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
      remove.onclick = (e) => {
        e.stopPropagation();
        showConfirmModal(T`"${t.title}" listeden kaldırılsın mı? Pikap klasöründeki dosyası da silinir.`, () => removeTrack(t.id));
      };
      actions.appendChild(remove);

      row.appendChild(idx);
      row.appendChild(info);
      row.appendChild(actions);

      if (openAddPopoverId === t.id) row.appendChild(renderAddPopover(t));
      if (openEditPopoverId === t.id) row.appendChild(renderEditPopover(t));

      fragment.appendChild(row);
    });
    if (activeView === 'home') { renderHome(); fragment.prepend(homeTop); }
    playlistEl.replaceChildren(fragment);
    movePlayingBubble();
    updateNavButtons();
    updateSelectionUI();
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
      if (audio.paused) playAudio();
    }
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
    seek.style.setProperty('--played', Number(seek.max) > 0 ? seek.value / seek.max : 0);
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
    showLiked(likeBtn, track);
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
    needleDue = true;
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

  function syncPlaybackRows() {
    renderHome();
    playlistEl.querySelectorAll('.track-row').forEach((row, index) => {
      const active = Number(row.dataset.trackId) === currentTrackId;
      row.classList.toggle('playing', active);
      const button = row.querySelector('.idx-btn');
      button.title = active && isPlaying ? T`Çalıyor` : T`Çal`;
      button.setAttribute('aria-label', button.title);
      const resting = row.querySelector('.idx-resting');
      if (active && isPlaying) resting.innerHTML = '<div class="eq"><span></span><span></span><span></span></div>';
      else resting.textContent = index + 1;
    });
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
    <section><h2>${T`Son çalınanlar`}</h2><div class="shelf"></div></section><section><h2>${T`Çalma Listelerin`}</h2><div class="groups"></div></section><section><h2>${T`En çok dinlediklerin`}</h2><div class="shelf most-played"></div></section><h2>${T`Tüm parçalar`}</h2>`;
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
  [shelf, groupRow, mostPlayed, tabsRow].forEach(enableMouseDrag);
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
  function openGroup(id) {
    currentFilter = libraryFilter = id;
    library.openLibrary();
  }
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
  function pickGroupImage(id) {
    window.PikapImages.pick(async image => {
      if (!playlists.some(group => group.id === id)) return;
      if (!await storageSet(imageKey(id), image)) throw new Error('Kayıt alanı dolu');
      setGroupImage(id, image);
    }, showImageError);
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
    shelf.dataset.key = mostPlayed.dataset.key = '';
    renderHome();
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
  document.getElementById('imageBtn').onclick = () => { const track = getTrackById(currentTrackId); if (track) editTrackImage(track); };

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
    overlay.querySelector('p').textContent = !sleep ? T`Müzik ne zaman dursun?` : sleep.atEnd ? T`Bu parça bitince duracak.` : `${sleepMinutes()} dakika sonra duracak.`;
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

  function groupTile(name, className, action) {
    const tile = document.createElement('div'), open = document.createElement('button');
    const box = document.createElement('div'), label = document.createElement('b');
    tile.className = 'group-tile';
    box.className = className;
    label.textContent = name;
    open.append(box, label);
    open.onclick = action;
    tile.append(open);
    return { tile, box };
  }
  function renderGroups() {
    const key = JSON.stringify(playlists.map(({ id, name }) => [id, name]));
    if (groupRow.dataset.key === key) return;
    groupRow.dataset.key = key;
    const tiles = playlists.map(group => {
      const { tile, box } = groupTile(group.name, 'group-box', () => openGroup(group.id));
      const image = groupImages.get(group.id);
      if (image) box.style.backgroundImage = `url("${image}")`;
      const edit = document.createElement('button');
      edit.className = 'group-image-btn';
      edit.setAttribute('aria-label', image ? T`${group.name}: görseli değiştir` : T`${group.name}: görsel ekle`);
      edit.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M19 5v14H5V5h14m0-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-4.9 8.9-3 3.9L9 13.1 6 17h12z"/></svg>';
      edit.onclick = () => image ? showImageMenu(group.name, () => pickGroupImage(group.id), () => removeGroupImage(group.id)) : pickGroupImage(group.id);
      tile.append(edit);
      return tile;
    });
    const add = groupTile(T`Yeni grup`, 'group-box group-new', () => showCreateGroup([]));
    add.box.textContent = '+';
    const liked = groupTile(LIKED_GROUP.name, 'group-box group-liked', () => openGroup(LIKED));
    liked.box.innerHTML = FLAME;
    groupRow.replaceChildren(liked.tile, ...tiles, add.tile);
  }

  // Son dinlenen parça kaldığı yerden devam eder.
  function resumeLast() {
    if (homeTrackId !== currentTrackId) loadTrackById(homeTrackId, false, true, true);
    if (audio.paused) playAudio();
  }
  lastCard.addEventListener('click', event => {
    const onButton = Boolean(event.target.closest('.last-play')); // Çalmaya başlayınca simge değişir; önceden bakılır.
    if (onButton && isPlaying && homeTrackId === currentTrackId) { audio.pause(); return; }
    resumeLast();
    if (!onButton) library.openPlayer();
  });

  // ---------- Şarkı ekleme ----------

  function addTrack(song, url) {
    const fileKey = `${song.name}::${song.size}`;
    const existing = tracks.find(t => t.fileKey === fileKey);
    if (existing) return existing;
    const saved = trackRecords[fileKey] || {};
    const track = TrackModel.normalize({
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
      let failures = 0;
      for (const [index, song] of songs.entries()) {
        persistNote.textContent = T`${index + 1}/${songs.length} şarkı Pikap klasörüne kopyalanıyor…`;
        try {
          const { path, url } = await library.save(song);
          addTrack({ ...song, path }, url);
          if (currentTrackId === null) loadTrackById(tracks[0].id, false);
        } catch { failures++; }
      }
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
  });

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

  // ---------- Plak sesi ve yumuşak geçiş ----------

  const FADE_OUT = 5; // Parçanın sonunda sesin kısıldığı süre (saniye)
  const CROSS_IN = 2500; // Kesintisiz geçişte yeni şarkının açılma süresi (ms)
  let trackGain = 1; // Ses eşitleme
  let tail = null, tailGain = 1; // Kesintisiz geçişte biten şarkı
  let needleDue = false, fadeStart = 0, fadeLength = 1, volumeTimer;
  function shape(level) {
    if (sleep?.deadline) level = Math.min(level, (sleep.deadline - Date.now()) / 10000);
    return Math.min(Math.max(level, 0), 1) ** 1.5;
  }
  function fadeTail() {
    if (!tail) return;
    if (tail.ended || tail.paused || tail.error) stopTail();
    else tail.volume = shape((tail.duration - tail.currentTime) / FADE_OUT) * tailGain;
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
    if (!window.PikapPlayback.crossfade() || audio.paused || !(audio.duration >= 15) || audio.duration - audio.currentTime > FADE_OUT) return;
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
    let level = (performance.now() - fadeStart) / fadeLength;
    if (audio.duration >= 15) level = Math.min(level, (audio.duration - audio.currentTime) / FADE_OUT);
    level = shape(level);
    audio.volume = level * trackGain;
    fadeTail();
    if ((level < 1 || tail) && !audio.paused) volumeTimer = setTimeout(applyVolume, 50);
  }
  onAudio('play', () => {
    renderSleep();
    fadeStart = performance.now();
    fadeLength = tail ? CROSS_IN : needleDue ? 900 : 200;
    if (needleDue) window.PikapSound.needle();
    needleDue = false;
    applyVolume();
  });
  onAudio('timeupdate', () => { applyVolume(); checkSleep(); crossfade(); });

  // ---------- Playback controls ----------

  playBtn.addEventListener('click', () => {
    if (currentTrackId === null) return;
    if (audio.paused) playAudio(); else audio.pause();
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
  onAudio('pause', () => { stopTail(); savePosition(); setPlayingState(false); flushStint(); });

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
    needleDue = true;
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
    if (audio.paused) playAudio(); else audio.pause();
  }

  window.PikapPlayer = Object.freeze({
    togglePlayback,
    // Widget'tan gelir: kaldığı yerden çalar.
    async resume() { await libraryReady; if (audio.paused) togglePlayback(); },
    isPlaying: () => isPlaying,
    currentUrl: () => { const track = getTrackById(currentTrackId); return track ? trackUrls.get(track.fileKey) : ''; },
    volumeChanged() { trackGain = window.PikapPlayback.gain(getTrackById(currentTrackId)); applyVolume(); window.PikapPlayback.scan(tracks); },
    addSongs,
    setView,
    summary: () => ({ trackCount: tracks.length, seconds: tracks.reduce((sum, track) => sum + track.totalListeningSeconds, 0) }),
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
    const topTrackEntry = Object.entries(trackCounts).sort((a, b) => b[1] - a[1])[0];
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
  statsBtn.addEventListener('click', openStatsModal);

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
    await window.PikapEqualizer.connect(players);
    await restoreLibrary();
    window.PikapPlayback.scan(tracks);
    renderTabs();
    renderPlaylist();
    updateSelectionUI();
  })();
})();
