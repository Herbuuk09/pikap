// Yalnızca bilgisayardaki önizlemede kullanılır; APK'ya girmez. MainActivity.Bridge'in yerini tutar.
window.PikapNative = {
  songUrl: path => path,
  requestSongs: () => fetch('/sarkilar').then(response => response.json()).then(showFiles),
  exists: paths => {
    const request = new XMLHttpRequest();
    request.open('GET', '/sarkilar', false);
    request.send();
    const known = new Set(JSON.parse(request.responseText).map(song => song.path));
    return JSON.stringify(JSON.parse(paths).map(path => known.has(path)));
  },
  // Önizleme dosya kopyalamaz; telefondaki akışı taklit eder.
  copySong: (id, path) => { setTimeout(() => window.PikapMobile.copied(id, path), 60); },
  removeSong: () => true,
  openSettings() {},
  version: () => window.PikapText.language === 'tr' ? 'önizleme' : 'preview',
  selfUpdates: () => !location.search.includes('magaza'),
  checkForUpdate: () => setTimeout(() => window.PikapMobile.updateChecked(true), 300),
  startUpdate() {
    let percent = 0;
    const timer = setInterval(() => {
      window.PikapMobile.updateState('progress', String(percent += 20));
      if (percent < 100) return;
      clearInterval(timer);
      window.PikapMobile.updateState('failed', 'Önizlemede kurulum yapılmaz.');
    }, 120);
  },
  openUpdate() { window.updateOpened = true; },
  backup(cloud, data, songs) {
    window.lastBackup = { cloud, data, songs: JSON.parse(songs) };
    window.PikapMobile.backupState('progress', '60');
    setTimeout(() => window.PikapMobile.backupState(window.withoutOneDrive ? 'missing' : 'sent', ''), 300);
  },
  shareBackup: () => window.PikapMobile.backupState('sent', ''),
  chooseBackup: () => window.PikapMobile.backupChosen(window.lastBackup?.data || ''),
  restoreSongs: () => setTimeout(() => window.PikapMobile.backupRestored({}), 60),
  reload: () => location.reload(),
  confirmOwner: () => setTimeout(() => window.PikapMobile.ownerConfirmed(window.testOwner || 'yes'), 60),
  language: code => { window.nativeLanguage = code; },
  canAddWidget: () => true,
  addWidget() { window.widgetAsked = true; },
  measure: (id, path) => { (window.measuredPaths ||= []).push(path); setTimeout(() => window.PikapMobile.measured(id, window.testLevels?.[decodeURIComponent(path.split('/').pop())] ?? null), 20); },
  // Testler internete çıkmaz; yanıtı window.testArchive verir.
  searchLyrics(id, query) {
    (window.lyricSearches ||= []).push(query);
    const answer = (status, body = '', wait = 0) => window.PikapMobile.lyricsSearched(id, status, body, wait);
    if (navigator.webdriver) { setTimeout(() => window.testArchive === undefined ? answer(200, '[]') : answer(...window.testArchive), 60); return; }
    fetch(`https://lrclib.net/api/search?${query}`).then(async response => answer(response.status, await response.text(), Number(response.headers.get('Retry-After')))).catch(() => answer(0));
  },
  readLyrics: (id, path) => setTimeout(() => window.PikapMobile.lyricsRead(id, window.testLyrics?.[decodeURIComponent(path.split('/').pop())] ?? null), 20),
  cover: picture => { window.lastNativeCover = picture; },
  state: (...state) => { window.lastNativeState = state; }
};
// Android'in dosya ekranının yerine geçer; telefonda bu pencere görünmez.
function showFiles(songs) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal-card stats-card song-picker"><div class="stats-head"><h2>Music / Pikap</h2><button class="stats-close">✕</button></div>
    <p class="group-modal-info">Önizleme: telefonda burada Android'in dosya ekranı açılır.</p>
    <label class="popover-item"><input type="checkbox"><span>Tümünü seç</span></label><div class="group-track-list" style="flex:1;min-height:0"></div><button class="edit-save-btn">Seç</button></div>`;
  const list = overlay.querySelector('.group-track-list'), all = overlay.querySelector('input');
  songs.forEach(song => {
    const row = document.createElement('label'), text = document.createElement('span');
    row.className = 'popover-item';
    row.innerHTML = '<input type="checkbox">';
    text.textContent = song.name;
    row.append(text);
    list.append(row);
  });
  const boxes = [...list.querySelectorAll('input')];
  all.onchange = () => boxes.forEach(box => { box.checked = all.checked; });
  overlay.querySelector('.stats-close').onclick = () => overlay.remove();
  overlay.querySelector('.edit-save-btn').onclick = () => { overlay.remove(); window.PikapMobile.songs(songs.filter((_, index) => boxes[index].checked)); };
  document.body.append(overlay);
}
new EventSource('/degisiklik').onmessage = () => location.reload();
