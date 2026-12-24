// iPhone (ana ekrana kurulan web) sürümü. Android'deki MainActivity.Bridge'in yerini tutar.
// Şarkılar IndexedDB'de, yani uygulamanın telefondaki kendi deposunda durur; hiçbir yere gönderilmez.
(() => {
  'use strict';
  const VERSION = '__SURUM__';
  const agent = navigator.userAgent;
  const isApple = /iPhone|iPad|iPod/.test(agent) || (agent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const urls = new Map();   // Kayıtlı şarkı → çalma adresi
  const chosen = new Map(); // Seçilen, henüz kaydedilmemiş dosyalar
  let sequence = 0, playing = false;
  document.documentElement.classList.add('web');

  // ---------- Şarkı deposu ----------
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('pikap', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('sarkilar');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.catch(() => {});
  async function store(mode, action) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('sarkilar', mode);
      const request = action(transaction.objectStore('sarkilar'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }

  // ---------- MP3 etiketleri (ID3v2) ----------
  async function readTags(file) {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (String.fromCharCode(...head.slice(0, 3)) !== 'ID3' || head[3] < 3 || head[3] > 4) return {};
    const synchsafe = (bytes, at) => bytes[at] << 21 | bytes[at + 1] << 14 | bytes[at + 2] << 7 | bytes[at + 3];
    const data = new Uint8Array(await file.slice(10, 10 + Math.min(synchsafe(head, 6), 1 << 20)).arrayBuffer());
    const names = { TIT2: 'title', TPE1: 'artist', TALB: 'album' }, tags = {};
    for (let at = 0; at + 10 < data.length && data[at];) {
      const size = head[3] === 4 ? synchsafe(data, at + 4) : new DataView(data.buffer).getUint32(at + 4);
      const name = names[String.fromCharCode(...data.slice(at, at + 4))];
      if (name && size > 1) {
        const encoding = ['windows-1254', 'utf-16', 'utf-16be', 'utf-8'][data[at + 10]] || 'utf-8';
        tags[name] = new TextDecoder(encoding).decode(data.slice(at + 11, at + 10 + size)).split('\0')[0].trim();
      }
      at += 10 + size;
    }
    return tags;
  }

  function pickFiles() {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'audio/*,.mp3,.m4a,.aac,.wav,.flac,.aif,.aiff';
    input.hidden = true;
    input.onchange = async () => {
      input.remove();
      const songs = [];
      for (const file of input.files) {
        const path = `secilen:${++sequence}`;
        chosen.set(path, file);
        songs.push({ name: file.name, size: file.size, path, title: '', artist: '', album: '', duration: 0, ...await readTags(file).catch(() => ({})) });
      }
      window.PikapMobile.songs(songs);
    };
    input.addEventListener('cancel', () => input.remove());
    document.body.append(input); // iOS sayfada olmayan girişin seçimini kaybedebiliyor.
    input.click();
  }

  // ---------- Kilit ekranı ve kulaklık ----------
  const command = (name, value) => window.PikapMobile.command(name, value);
  if (navigator.mediaSession) {
    const handlers = {
      play: () => { if (!playing) command('toggle'); }, pause: () => { if (playing) command('toggle'); },
      previoustrack: () => command('previous'), nexttrack: () => command('next'), seekto: event => command('seek', event.seekTime)
    };
    Object.entries(handlers).forEach(([name, handler]) => { try { navigator.mediaSession.setActionHandler(name, handler); } catch {} });
  }

  // ---------- Güncelleme ----------
  async function newVersion() {
    const response = await fetch('surum.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Sunucu yanıtı: ${response.status}`);
    const { version } = await response.json();
    return version === VERSION ? null : version;
  }
  let asked = null;
  async function checkSilently() {
    if (!installed) return;
    const version = await newVersion().catch(() => null);
    if (!version || version === asked) return;
    asked = version;
    window.PikapMobile.updateAvailable(version);
  }
  async function installUpdate() {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
    const worker = registration.waiting || registration.installing;
    if (!worker) throw new Error('Yeni dosyalar henüz hazır değil');
    if (worker.state === 'installing') await new Promise((resolve, reject) => {
      worker.onstatechange = () => { if (worker.state === 'installed') resolve(); else if (worker.state === 'redundant') reject(new Error('İndirilemedi')); };
    });
    window.PikapMobile.updateState('progress', '100');
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    worker.postMessage('etkinlestir');
  }

  window.PikapNative = {
    inFolder: false,
    requestSongs: pickFiles,
    songUrl: path => urls.get(path),
    async exists(paths) {
      try {
        await store('readonly', songs => {
          const request = songs.openCursor();
          request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor) return;
            urls.set(cursor.key, URL.createObjectURL(cursor.value));
            cursor.continue();
          };
          return request;
        });
      } catch (error) { console.warn('Şarkı deposu açılamadı', error); }
      return JSON.stringify(JSON.parse(paths).map(path => urls.has(path)));
    },
    async copySong(id, source) {
      const file = chosen.get(source), path = `kayit:${crypto.randomUUID()}`;
      chosen.delete(source);
      try {
        await store('readwrite', songs => songs.put(file, path));
        urls.set(path, URL.createObjectURL(file));
        window.PikapMobile.copied(id, path);
        navigator.storage?.persist?.();
      } catch (error) {
        console.warn('Şarkı kaydedilemedi', error);
        window.PikapMobile.copied(id, null);
      }
    },
    async removeSong(path) {
      try { await store('readwrite', songs => songs.delete(path)); } catch { return false; }
      URL.revokeObjectURL(urls.get(path));
      urls.delete(path);
      return true;
    },
    state(title, artist, now, canNavigate, position, duration) {
      playing = now;
      const session = navigator.mediaSession;
      if (!session) return;
      if (session.metadata?.title !== title || session.metadata?.artist !== artist) {
        session.metadata = title ? new MediaMetadata({ title, artist, album: 'Pikap', artwork: [{ src: 'ikon-512.png', sizes: '512x512', type: 'image/png' }] }) : null;
      }
      session.playbackState = !title ? 'none' : now ? 'playing' : 'paused';
      if (duration > 0) try { session.setPositionState({ duration, position: Math.min(position, duration), playbackRate: 1 }); } catch {}
    },
    openSettings() {},
    version: () => VERSION,
    selfUpdates: () => true,
    openUpdate: () => location.reload(),
    async checkForUpdate() {
      try {
        const version = await newVersion();
        window.PikapMobile.updateChecked(!version);
        if (version) window.PikapMobile.updateAvailable(version);
      } catch { window.PikapMobile.updateChecked(null); }
    },
    startUpdate() {
      installUpdate().catch(error => {
        console.warn(error);
        window.PikapMobile.updateState('failed', 'Güncelleme indirilemedi. İnternet bağlantını kontrol edip biraz sonra tekrar dene.');
      });
    }
  };

  // ---------- Kurulum anlatımı ----------
  // Safari sekmesindeki depo, ana ekrandaki uygulamadan ayrıdır; şarkılar kurulumdan sonra eklenmelidir.
  function showGuide() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay install-guide';
    overlay.innerHTML = `<div class="modal-card"><img src="ikon-180.png" alt="" width="76" height="76"><h2 class="group-modal-title">Pikap'ı kur</h2>${isApple
      ? '<ol><li>Safari\'de <b>Paylaş</b> düğmesine dokun <span>(kare içinde yukarı ok)</span></li><li><b>Ana Ekrana Ekle</b>\'yi seç</li><li><b>Ekle</b>\'ye dokun, Pikap\'ı ana ekrandan aç</li></ol><p>Şarkılarını kurduktan sonra ekle.</p>'
      : '<p>Android telefonda uygulamayı APK olarak kur.</p><a class="modal-btn modal-btn-primary" href="https://github.com/Herbuuk09/pikap/releases/latest/download/Pikap.apk">Pikap.apk indir</a>'}
      <button class="modal-btn modal-btn-secondary">Kurmadan dene</button></div>`;
    overlay.querySelector('button').onclick = () => overlay.remove();
    document.body.append(overlay);
  }

  document.addEventListener('DOMContentLoaded', () => {
    navigator.serviceWorker?.register('sw.js').catch(error => console.warn('Çevrimdışı kullanım hazırlanamadı', error));
    if (!installed) showGuide();
    checkSilently();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkSilently(); });
})();
