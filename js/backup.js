// Yedekleme penceresi. Yedek dosyasını Android tarafı hazırlar, yüklemeyi telefondaki OneDrive ya da Google Drive uygulaması yapar;
// Pikap bu hesapları görmez.
(() => {
  'use strict';
  const { storageGet, storageSet, snapshot, replaceAll } = window.PikapStorage;
  const CATALOG = 'mobile-library', LAST = 'last-backup';
  const CLOUDS = { onedrive: 'OneDrive', drive: 'Google Drive' };
  let cloud = 'onedrive'; // Son basılan düğme
  let busy = false, sheet = null, chosen = null;

  const day = time => new Date(time).toLocaleDateString(PikapText.language, { day: 'numeric', month: 'long', year: 'numeric' });
  const megabytes = bytes => bytes < 1048576 ? T`1 MB'tan az` : bytes < 1073741824 ? `${Math.round(bytes / 1048576)} MB` : `${(bytes / 1073741824).toFixed(1).replace('.', PikapText.decimal)} GB`;
  const part = selector => sheet?.isConnected ? sheet.querySelector(selector) : null;
  const catalogOf = data => { try { return JSON.parse(data[CATALOG]) || []; } catch { return []; } };

  function say(text, percent = null) {
    const note = part('.backup-note');
    if (!note) return;
    note.textContent = text;
    part('.last-bar').hidden = percent === null;
    part('.last-bar i').style.width = `${percent || 0}%`;
    sheet.querySelectorAll('.backup-actions button, .backup-songs input').forEach(node => { node.disabled = busy; });
  }

  async function collect(songs) {
    const storage = snapshot();
    delete storage[LAST];
    delete storage['welcome-step'];
    // Şifre buluta gitmez; geri yükleyen kişi yenisini koyar.
    if (storage.account) storage.account = JSON.stringify({ ...JSON.parse(storage.account), password: null });
    delete storage.equalizer; // Her telefonda ayrıca denenmesi gerekir.
    return JSON.stringify({ format: 1, created: Date.now(), songs, storage, images: window.PikapImages.all(), lyrics: await window.PikapLyrics.all() });
  }

  // restoreOnly: karşılama ekranında yalnızca geri yükleme gösterilir.
  async function open(restoreOnly = false) {
    sheet?.remove();
    sheet = document.createElement('div');
    sheet.className = 'modal-overlay';
    sheet.innerHTML = `<div class="modal-card update-card backup-card" role="dialog" aria-label="${T`Yedekleme`}">
      <div class="stats-head"><h2>${restoreOnly ? T`Yedekten geri yükle` : T`Yedekleme`}</h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <p class="group-modal-info">${T`Listelerin, görsellerin ve istatistiklerin tek dosya olarak seçtiğin buluta kaydedilir.`}</p>
      <label class="popover-item backup-songs"><input type="checkbox" checked><span></span></label>
      <p class="modal-message backup-note" role="status"></p><div class="last-bar" hidden><i></i></div>
      <div class="backup-actions"><button class="modal-btn modal-btn-primary" data-cloud="onedrive">${T`OneDrive'a yedekle`}</button><button class="modal-btn modal-btn-primary" data-cloud="drive">${T`Google Drive'a yedekle`}</button><button class="modal-btn modal-btn-secondary">${T`Yedekten geri yükle`}</button></div>
      <button class="update-browser" hidden>${T`Başka yere kaydet`}</button>
    </div>`;
    if (restoreOnly) {
      sheet.querySelector('.backup-card').classList.add('restore-only');
      sheet.querySelector('.group-modal-info').textContent = T`OneDrive, Google Drive ya da telefonundaki yedek dosyanı seç.`;
      sheet.querySelector('.modal-btn-secondary').textContent = T`Yedek dosyasını seç`;
    }
    const overlay = sheet, withSongs = overlay.querySelector('input');
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.stats-close').onclick = () => overlay.remove();
    const catalog = await storageGet(CATALOG) || [];
    overlay.querySelector('.backup-songs span').textContent = T`Şarkıları da ekle (${megabytes(catalog.reduce((sum, song) => sum + Math.max(0, song.size), 0))})`;
    overlay.querySelectorAll('[data-cloud]').forEach(button => { button.onclick = async () => {
      cloud = button.dataset.cloud;
      busy = true;
      part('.update-browser').hidden = true;
      say(T`Yedek hazırlanıyor…`, 0);
      window.PikapNative.backup(cloud, await collect(withSongs.checked), JSON.stringify(withSongs.checked ? catalog.map(song => song.path) : []));
    }; });
    overlay.querySelector('.modal-btn-secondary').onclick = () => window.PikapNative.chooseBackup();
    overlay.querySelector('.update-browser').onclick = () => { cloud = ''; window.PikapNative.shareBackup(); };
    document.body.append(overlay);
    if (restoreOnly) { say(''); return; }
    const last = await storageGet(LAST);
    say(busy ? T`Yedekleme sürüyor…` : last ? T`Son yedek: ${day(last.time || last) + (CLOUDS[last.cloud] ? `, ${CLOUDS[last.cloud]}` : '')}` : T`Henüz yedek almadın.`);
  }

  // Android'den: progress (yüzde), sent, missing (seçilen uygulama yok), failed (neden)
  function state(name, detail) {
    if (name === 'progress') { say(T`Yedek hazırlanıyor… %${detail}`, Number(detail)); return; }
    busy = false;
    if (name === 'sent') storageSet(LAST, { time: Date.now(), cloud });
    say({ sent: CLOUDS[cloud] ? T`Yedek hazır. ${CLOUDS[cloud]} ekranında klasörü seçip yüklemeyi onayla.` : T`Yedek hazır. Açılan ekranda klasörü seçip yüklemeyi onayla.`, missing: T`${CLOUDS[cloud]} uygulaması bu telefonda bulunamadı. Play Store'dan kurabilir ya da yedeği başka yere kaydedebilirsin.`, failed: name === 'failed' && T(detail) }[name]);
    const other = part('.update-browser');
    if (other) other.hidden = name !== 'missing';
  }

  // ---------- Geri yükleme ----------
  function choose(text) {
    chosen = null;
    try {
      const data = JSON.parse(text);
      if (data?.format === 1 && data.storage && typeof data.storage === 'object') chosen = data;
    } catch {}
    if (!chosen) { say(T`Bu dosya bir Pikap yedeği değil ya da bozuk.`); return; }
    const count = catalogOf(chosen.storage).length;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card"><p class="modal-message"></p><div class="modal-actions"><button class="modal-btn modal-btn-secondary">${T`Vazgeç`}</button><button class="modal-btn modal-btn-primary">${T`Geri yükle`}</button></div></div>`;
    overlay.querySelector('p').textContent = chosen.songs
      ? T`${day(chosen.created)} tarihli yedekte ${count} parça var. Listelerin ve istatistiklerin yedektekilerle değişir. Telefondaki şarkı dosyaların silinmez.`
      : T`${day(chosen.created)} tarihli yedekte ${count} parça var, şarkı dosyaları yok. Listelerin ve istatistiklerin yedektekilerle değişir. Telefondaki şarkı dosyaların silinmez.`;
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.modal-btn-secondary').onclick = () => overlay.remove();
    overlay.querySelector('.modal-btn-primary').onclick = () => {
      overlay.remove();
      busy = true;
      say(T`Geri yükleniyor…`);
      if (chosen.songs) window.PikapNative.restoreSongs(); else restored({});
    };
    document.body.append(overlay);
  }
  const restoring = count => say(T`Geri yükleniyor… ${count} şarkı hazır`);

  // paths: yedekteki dosya adı → telefondaki yol; şarkılar çıkarılamadıysa null
  async function restored(paths) {
    busy = false;
    if (!paths) { say(T`Geri yüklenemedi. Boş yeri ve bağlantını kontrol edip yeniden dene. Listelerin değişmedi.`); return; }
    try {
      const storage = Object.fromEntries(Object.entries(chosen.storage).filter(([, value]) => typeof value === 'string'));
      const key = song => `${song.name}::${song.size}`;
      const songs = catalogOf(storage).map(song => ({ ...song, path: paths[song.path.split('/').pop()] || song.path }));
      const known = new Set(songs.map(key));
      // Yedekte olmayan telefondaki şarkılar listede kalır.
      const others = (await storageGet(CATALOG) || []).filter(song => !known.has(key(song)));
      storage[CATALOG] = JSON.stringify([...songs, ...others]);
      storage[LAST] = JSON.stringify(chosen.created);
      const { equalizer, account } = snapshot();
      if (account) storage.account = account; // Bu telefonun şifresi ve girişi korunur.
      if (equalizer) storage.equalizer = equalizer; else delete storage.equalizer;
      await window.PikapImages.add(chosen.images || {});
      await window.PikapLyrics.add(chosen.lyrics || {});
      replaceAll(storage);
      window.PikapNative.reload();
    } catch (error) {
      console.warn('Geri yüklenemedi', error);
      say(T`Geri yüklenemedi. Listelerin değişmedi.`);
    }
  }

  window.PikapBackup = Object.freeze({ open, state, choose, restoring, restored });
})();
