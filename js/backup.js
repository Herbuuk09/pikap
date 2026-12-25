// Yedekleme penceresi. Yedek dosyasını Android tarafı hazırlar, yüklemeyi telefondaki OneDrive ya da Google Drive uygulaması yapar;
// Pikap internete çıkmaz ve bu hesapları görmez.
(() => {
  'use strict';
  const { storageGet, storageSet, snapshot, replaceAll } = window.PikapStorage;
  const CATALOG = 'mobile-library', LAST = 'last-backup';
  const CLOUDS = { onedrive: 'OneDrive', drive: 'Google Drive' };
  let cloud = 'onedrive'; // Son basılan düğme
  let busy = false, sheet = null, chosen = null;

  const day = time => new Date(time).toLocaleDateString('tr', { day: 'numeric', month: 'long', year: 'numeric' });
  const megabytes = bytes => bytes < 1048576 ? '1 MB\'tan az' : bytes < 1073741824 ? `${Math.round(bytes / 1048576)} MB` : `${(bytes / 1073741824).toFixed(1).replace('.', ',')} GB`;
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

  function collect(songs) {
    const storage = snapshot();
    delete storage[LAST];
    return JSON.stringify({ format: 1, created: Date.now(), songs, storage, images: window.PikapImages.all() });
  }

  async function open() {
    sheet?.remove();
    sheet = document.createElement('div');
    sheet.className = 'modal-overlay';
    sheet.innerHTML = `<div class="modal-card update-card backup-card" role="dialog" aria-label="Yedekleme">
      <div class="stats-head"><h2>Yedekleme</h2><button class="stats-close" aria-label="Kapat">✕</button></div>
      <p class="group-modal-info">Listelerin, beğenilerin, görsellerin ve istatistiklerin tek dosya olarak seçtiğin buluta kaydedilir.</p>
      <label class="popover-item backup-songs"><input type="checkbox" checked><span></span></label>
      <p class="modal-message backup-note" role="status"></p><div class="last-bar" hidden><i></i></div>
      <div class="backup-actions"><button class="modal-btn modal-btn-primary" data-cloud="onedrive">OneDrive'a yedekle</button><button class="modal-btn modal-btn-primary" data-cloud="drive">Google Drive'a yedekle</button><button class="modal-btn modal-btn-secondary">Yedekten geri yükle</button></div>
      <button class="update-browser" hidden>Başka yere kaydet</button>
    </div>`;
    const overlay = sheet, withSongs = overlay.querySelector('input');
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.stats-close').onclick = () => overlay.remove();
    const catalog = await storageGet(CATALOG) || [];
    overlay.querySelector('.backup-songs span').textContent = `Şarkıları da ekle (${megabytes(catalog.reduce((sum, song) => sum + Math.max(0, song.size), 0))})`;
    overlay.querySelectorAll('[data-cloud]').forEach(button => { button.onclick = () => {
      cloud = button.dataset.cloud;
      busy = true;
      part('.update-browser').hidden = true;
      say('Yedek hazırlanıyor…', 0);
      window.PikapNative.backup(cloud, collect(withSongs.checked), JSON.stringify(withSongs.checked ? catalog.map(song => song.path) : []));
    }; });
    overlay.querySelector('.modal-btn-secondary').onclick = () => window.PikapNative.chooseBackup();
    overlay.querySelector('.update-browser').onclick = () => { cloud = ''; window.PikapNative.shareBackup(); };
    document.body.append(overlay);
    const last = await storageGet(LAST);
    say(busy ? 'Yedekleme sürüyor…' : last ? `Son yedek: ${day(last.time || last)}${CLOUDS[last.cloud] ? `, ${CLOUDS[last.cloud]}` : ''}` : 'Henüz yedek almadın.');
  }

  // Android'den: progress (yüzde), sent, missing (seçilen uygulama yok), failed (neden)
  function state(name, detail) {
    if (name === 'progress') { say(`Yedek hazırlanıyor… %${detail}`, Number(detail)); return; }
    busy = false;
    if (name === 'sent') storageSet(LAST, { time: Date.now(), cloud });
    say({ sent: `Yedek hazır. ${CLOUDS[cloud] ? `${CLOUDS[cloud]} ekranında` : 'Açılan ekranda'} klasörü seçip yüklemeyi onayla.`, missing: CLOUDS[cloud] + ' uygulaması bu telefonda bulunamadı. Play Store\'dan kurabilir ya da yedeği başka yere kaydedebilirsin.', failed: detail }[name]);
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
    if (!chosen) { say('Bu dosya bir Pikap yedeği değil ya da bozuk.'); return; }
    const count = catalogOf(chosen.storage).length;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = '<div class="modal-card"><p class="modal-message"></p><div class="modal-actions"><button class="modal-btn modal-btn-secondary">Vazgeç</button><button class="modal-btn modal-btn-primary">Geri yükle</button></div></div>';
    overlay.querySelector('p').textContent = `${day(chosen.created)} tarihli yedekte ${count} parça var${chosen.songs ? '' : ', şarkı dosyaları yok'}. Listelerin, beğenilerin ve istatistiklerin yedektekilerle değişir. Telefondaki şarkı dosyaların silinmez.`;
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.modal-btn-secondary').onclick = () => overlay.remove();
    overlay.querySelector('.modal-btn-primary').onclick = () => {
      overlay.remove();
      busy = true;
      say('Geri yükleniyor…');
      if (chosen.songs) window.PikapNative.restoreSongs(); else restored({});
    };
    document.body.append(overlay);
  }
  const restoring = count => say(`Geri yükleniyor… ${count} şarkı hazır`);

  // paths: yedekteki dosya adı → telefondaki yol; şarkılar çıkarılamadıysa null
  async function restored(paths) {
    busy = false;
    if (!paths) { say('Geri yüklenemedi. Boş yeri ve bağlantını kontrol edip yeniden dene. Listelerin değişmedi.'); return; }
    try {
      const storage = Object.fromEntries(Object.entries(chosen.storage).filter(([, value]) => typeof value === 'string'));
      const key = song => `${song.name}::${song.size}`;
      const songs = catalogOf(storage).map(song => ({ ...song, path: paths[song.path.split('/').pop()] || song.path }));
      const known = new Set(songs.map(key));
      // Yedekte olmayan telefondaki şarkılar listede kalır.
      const others = (await storageGet(CATALOG) || []).filter(song => !known.has(key(song)));
      storage[CATALOG] = JSON.stringify([...songs, ...others]);
      storage[LAST] = JSON.stringify(chosen.created);
      await window.PikapImages.add(chosen.images || {});
      replaceAll(storage);
      location.reload();
    } catch (error) {
      console.warn('Geri yüklenemedi', error);
      say('Geri yüklenemedi. Listelerin değişmedi.');
    }
  }

  window.PikapBackup = Object.freeze({ open, state, choose, restoring, restored });
})();
