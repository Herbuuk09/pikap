// Parça sözleri: oynatıcıda düğmelerin altında durur, kaydırınca okunur.
// Dört yoldan gelir: şarkı dosyasının içinden, internetteki LRCLIB arşivinden, seçilen bir dosyadan (.lrc, .srt, .vtt, .txt) ya da yapıştırılarak.
(() => {
  'use strict';
  const store = window.PikapStorage.table('pikap-sozler', 'sozler'); // Şarkının fileKey'i → metin; boşsa kullanıcı kaldırmıştır
  const MAX = 1024 * 1024;
  const texts = new Map();
  let track = null, shown = null, lines = [], active = -1, touched = 0, atRecord = false, readId = 0, reading = null;
  const deck = document.getElementById('deck'), section = document.getElementById('lyrics'), body = section.querySelector('.lyrics-body');

  const ready = store.all().then(saved => saved.forEach(([key, text]) => texts.set(key, text)), error => console.warn('Sözler açılamadı', error));

  const seconds = (hours, minutes, rest) => Number(hours || 0) * 3600 + Number(minutes) * 60 + Number(rest.replace(',', '.'));
  // [dk:sn.ss] işaretli satırlar zamanlarına göre dizilir; işaret yoksa metin olduğu gibi kalır.
  function parse(text) {
    const timed = [], offset = Number(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(text)?.[1] || 0) / 1000;
    const plain = text.split('\n').map(line => line.trim()).filter(line => !/^\[(ar|ti|al|au|by|re|ve|la|length|offset|tool|#)\s*:.*\]$/i.test(line));
    for (const line of plain) {
      const marks = /^(?:\[\d+:\d{1,2}(?:[.:,]\d+)?\]\s*)+/.exec(line)?.[0];
      if (!marks) continue;
      const words = line.slice(marks.length).replace(/<\d+:\d{1,2}(?:[.:]\d+)?>/g, '').trim();
      for (const [, minutes, rest] of marks.matchAll(/\[(\d+):([^\]]+)\]/g)) timed.push({ time: Math.max(0, seconds(0, minutes, rest.replace(':', '.')) - offset), text: words });
    }
    if (timed.length) return timed.sort((a, b) => a.time - b.time);
    return plain.join('\n').trim().split('\n').map(text => ({ text }));
  }
  // Podcast ve kitap altyazıları (.srt, .vtt) aynı [dk:sn] biçimine çevrilir.
  function fromSubtitles(text) {
    return text.split(/\n\s*\n/).map(block => {
      const rows = block.trim().split('\n'), index = rows.findIndex(row => row.includes('-->'));
      const start = index < 0 ? null : /^\s*(?:(\d+):)?(\d+):(\d+[.,]\d+)/.exec(rows[index]);
      if (!start) return '';
      const time = seconds(start[1], start[2], start[3]), words = rows.slice(index + 1).join(' ').replace(/<[^>]*>/g, '').trim();
      return words && `[${String(Math.floor(time / 60)).padStart(2, '0')}:${(time % 60).toFixed(2).padStart(5, '0')}]${words}`;
    }).filter(Boolean).join('\n');
  }
  function clean(text) {
    const tidy = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replaceAll('\0', '').trim();
    return tidy.includes('-->') ? fromSubtitles(tidy) || tidy : tidy;
  }
  async function readFile(file) {
    if (file.size > MAX) throw new Error('Dosya çok büyük');
    const data = new Uint8Array(await file.arrayBuffer());
    const wide = data[0] === 0xFF && data[1] === 0xFE ? 'utf-16le' : data[0] === 0xFE && data[1] === 0xFF ? 'utf-16be' : '';
    if (!wide && data.includes(0)) throw new Error('Metin dosyası değil');
    try { return clean(new TextDecoder(wide || 'utf-8', { fatal: true }).decode(data)); }
    catch { return clean(new TextDecoder('windows-1254').decode(data)); } // Eski Türkçe metin dosyaları
  }

  // ---------- İnternetteki arşiv ----------
  // Yalnızca şarkılar aranır; adı, sanatçısı ve süresi tutmayan kayıt alınmaz. Arşive şarkının adı ve sanatçısı gider.
  const { storageGet, storageSet } = window.PikapStorage;
  const RETRY = 30 * 86400000; // Bulunamayan şarkı bir ay sonra yeniden aranır
  let online = true, misses = {}, search = null, searchId = 0, blocked = 0, searchTimer;
  const onlineReady = Promise.all([storageGet('online-lyrics'), storageGet('lyrics-misses')]).then(([enabled, saved]) => {
    online = enabled !== false;
    if (saved && typeof saved === 'object') misses = saved;
  });
  const isTimed = text => /^\s*\[\d+:\d/m.test(text);
  const simple = text => String(text || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ı', 'i').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const alike = (one, two) => Boolean(one && two) && (` ${one} `.includes(` ${two} `) || ` ${two} `.includes(` ${one} `));
  // "Sanatçı - Şarkı (Official Video)" gibi dosya adlarını ayırır.
  function nameOf({ title, artist }) {
    let name = title.replace(/[([][^)\]]*(official|video|audio|lyric|visuali[sz]er|klip|clip|sözleri|remaster|\bh[dq]\b|4k)[^)\]]*[)\]]/gi, '').replaceAll('_', ' ').replace(/\s+/g, ' ').trim();
    let singer = /^<?unknown>?$/i.test(artist.trim()) ? '' : artist.split(/;|,|\s+(?:feat|ft)\.?\s+/i)[0].trim();
    const pair = /^(.+?)\s+[-–—]\s+(.+)$/.exec(name);
    if (pair && (!singer || alike(simple(pair[1]), simple(singer)))) { singer ||= pair[1]; name = pair[2]; }
    return { name: name || title, singer };
  }
  function choose(records, { name, singer, duration }) {
    const wanted = simple(name), by = simple(singer);
    const fits = records.filter(item => item && !item.instrumental && alike(simple(item.trackName), wanted) && (by ? alike(simple(item.artistName), by) : simple(item.trackName) === wanted))
      .map(item => ({ item, gap: Math.abs(item.duration - duration), exact: simple(item.trackName) === wanted ? 0 : 1 })).sort((a, b) => a.exact - b.exact || a.gap - b.gap);
    const timed = fits.find(({ item, gap }) => gap <= 3 && typeof item.syncedLyrics === 'string' && isTimed(item.syncedLyrics));
    // Sanatçı bilinmiyorsa düz söz başka şarkının olabilir.
    const plain = by && fits.find(({ item, gap }) => gap <= 8 && typeof item.plainLyrics === 'string' && item.plainLyrics.trim());
    return clean(timed?.item.syncedLyrics || plain?.item.plainLyrics || '');
  }
  function find(song, asked) {
    if (search || Date.now() < blocked) { if (asked) alertNote(T`Şu anda aranamıyor. Biraz sonra yeniden dene.`); return; }
    const duration = song.duration || (track?.fileKey === song.fileKey ? document.getElementById('audio').duration : 0);
    const { name, singer } = nameOf(song);
    search = { id: ++searchId, fileKey: song.fileKey, asked, name, singer, duration, before: texts.get(song.fileKey) };
    render();
    window.PikapNative.searchLyrics(searchId, new URLSearchParams({ track_name: name, ...(singer && { artist_name: singer }) }).toString());
  }
  // Şarkı değiştikten biraz sonra arar; hızlıca geçilen şarkılar için istek gitmez.
  function findLater(song) {
    clearTimeout(searchTimer);
    onlineReady.then(() => {
      if (!online || track !== song || song.kind !== 'song' || Date.now() - (misses[song.fileKey] || 0) < RETRY) return;
      searchTimer = setTimeout(() => { if (online && track?.fileKey === song.fileKey && song.kind === 'song') find(song, false); }, 1200);
    });
  }
  // Android'den: HTTP durumu (bağlantı yoksa 0), yanıt ve beklenecek saniye
  async function searched(id, status, body, wait) {
    if (search?.id !== id) return;
    const job = search;
    search = null;
    if (status === 429 || status === 503) blocked = Date.now() + (wait || 60) * 1300;
    let text = '', failed = status !== 200;
    if (!failed) { try { text = choose(JSON.parse(body), job); } catch (error) { console.info('Arşiv yanıtı okunamadı', error); failed = true; } }
    // Ararken kullanıcı sözleri değiştirdiyse ya da eşleştiriyorsa onunki kalır.
    const free = texts.get(job.fileKey) === job.before && syncJob?.fileKey !== job.fileKey, had = Boolean(job.before);
    const better = text && (!had || isTimed(text));
    if (better && free) await save(job.fileKey, text).catch(error => { console.warn('Sözler kaydedilemedi', error); });
    else if (!failed) { misses[job.fileKey] = Date.now(); storageSet('lyrics-misses', misses); }
    render();
    if (job.asked && !better) alertNote(failed ? T`İnternete bağlanılamadı.` : had ? T`İnternette zamanlı söz bulunamadı.` : T`Sözler internette bulunamadı.`);
  }
  function findButton() {
    const button = document.createElement('button');
    button.className = 'modal-btn lyrics-find';
    button.textContent = search?.fileKey === track.fileKey ? T`İnternette aranıyor…` : T`İnternette ara`;
    button.disabled = search?.fileKey === track.fileKey;
    button.onclick = () => find(track, true);
    return button;
  }

  async function save(key, text) {
    await store.set(key, text);
    texts.set(key, text);
    if (track?.fileKey === key) render();
  }

  // ---------- Oynatıcıdaki bölüm ----------
  function render() {
    const enabled = Boolean(track) && track.kind !== 'music', text = enabled ? texts.get(track.fileKey) || '' : '';
    const key = enabled ? `${track.fileKey}\n${track.kind}\n${search?.fileKey === track.fileKey}\n${text}` : '';
    if (key === shown) return;
    shown = key;
    active = -1;
    lines = text ? parse(text) : [];
    section.hidden = !enabled;
    section.querySelector('.lyrics-edit').hidden = !text;
    section.classList.toggle('timed', lines[0]?.time !== undefined);
    if (!enabled) { body.replaceChildren(); return; }
    if (!text) {
      const note = document.createElement('p'), add = document.createElement('button');
      note.className = 'lyrics-note';
      note.textContent = T`Bu parçanın sözleri henüz yok.`;
      add.className = 'modal-btn lyrics-add';
      add.textContent = T`Söz ekle`;
      add.onclick = edit;
      body.replaceChildren(note, ...(track.kind === 'song' ? [findButton()] : []), add);
      return;
    }
    const rows = lines.map(line => {
      const row = document.createElement(line.time === undefined ? 'p' : 'button');
      const words = line.text || (line.time === undefined ? '' : '♪');
      if (line.time === undefined) row.textContent = words;
      else { // Kalın hâlinin yeri baştan ayrılır (data-words); satır büyüyünce alttakiler oynamaz.
        const span = document.createElement('span');
        span.textContent = row.dataset.words = words;
        row.append(span);
      }
      if (line.time !== undefined) row.onclick = () => { touched = 0; window.PikapPlayer.seek(line.time); };
      return row;
    });
    if (lines[0].time === undefined) {
      const button = document.createElement('button');
      button.className = 'modal-btn lyrics-sync';
      button.textContent = T`Sözleri şarkıyla eşleştir`;
      button.onclick = sync;
      rows.unshift(...(track.kind === 'song' ? [findButton()] : []), button);
    }
    body.replaceChildren(...rows);
  }

  function show(next) {
    if (next?.fileKey !== track?.fileKey) atRecord = false;
    track = next || null;
    if (syncJob) { if (syncJob.fileKey === track?.fileKey) syncJob.draw(); else syncJob.close(); }
    render();
    if (!track || track.kind === 'music' || !track.filePath || reading === track.fileKey) return;
    const { fileKey, filePath } = track;
    reading = fileKey;
    ready.then(() => {
      if (track?.fileKey !== fileKey) return;
      render();
      if (!texts.has(fileKey)) window.PikapNative.readLyrics(++readId, filePath);
    });
  }
  // Android'den: şarkı dosyasının içindeki sözler; yoksa null
  function found(id, text) {
    if (id !== readId || !track || reading !== track.fileKey || texts.has(track.fileKey)) return;
    const tidy = clean(text || ''), song = track;
    if (tidy) save(song.fileKey, tidy).catch(error => console.warn('Sözler kaydedilemedi', error));
    if (!isTimed(tidy)) findLater(song); // Zamanlısı varsa dosyadaki düz sözün yerine geçer.
  }

  // Söylenen satırı parlatır ve sözleri şarkıyla birlikte kaydırır. En üstteyken plak, satır ekranın altına yaklaşana kadar yerinde kalır.
  // Kullanıcı kaydırıyorsa ya da plağı görmek için yukarı çıktıysa (atRecord) karışmaz.
  function time(now) {
    if (lines[0]?.time === undefined) return;
    let index = lines.length - 1;
    while (index >= 0 && lines[index].time > now + .15) index--;
    if (index === active) return;
    body.children[active]?.classList.remove('active');
    active = index;
    const row = body.children[index];
    if (!row) return;
    row.classList.add('active');
    const view = deck.getBoundingClientRect(), place = row.getBoundingClientRect();
    if (Date.now() - touched < 4000 || !document.body.classList.contains('player-open')) return;
    if (deck.scrollTop < 40 && (atRecord || place.bottom < view.bottom - 24)) return;
    deck.scrollBy({ top: place.top + place.height / 2 - view.top - view.height * .4, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // ---------- Şarkıyla eşleştirme ----------
  // Şarkı çalarken her satırın başladığı anda düğmeye basılır; zamanlar .lrc biçiminde saklanır.
  let syncJob = null;
  const REACTION = .25; // Duyup basana kadar geçen süre (saniye)
  const stamp = time => `[${String(Math.floor(time / 60)).padStart(2, '0')}:${(Math.floor(time % 60 * 100) / 100).toFixed(2).padStart(5, '0')}]`;
  function sync() {
    const { fileKey, title } = track, marks = [], player = () => document.getElementById('audio');
    const words = lines.map(line => line.text).filter(text => text && !/^\[[^\]]*\]$/.test(text)); // [Nakarat] gibi başlıklar söylenmez.
    if (!words.length) return;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="sync-screen" role="dialog"><div class="stats-head"><h2></h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <p class="group-modal-info">${T`Şarkı baştan çalar. Büyük yazılı satır söylenmeye başlayınca alttaki düğmeye bas.`}</p>
      <div class="sync-lines"><p class="done"></p><p class="next" aria-live="polite"></p><p></p><p></p></div>
      <p class="sync-count"></p><button class="sync-mark"></button>
      <div class="sync-tools"><button class="modal-btn sync-undo">${T`Geri al`}</button><button class="modal-btn sync-restart">${T`Baştan başla`}</button></div></div>`;
    const part = selector => overlay.querySelector(selector), rows = overlay.querySelectorAll('.sync-lines p');
    part('h2').textContent = title;
    const close = () => { overlay.remove(); syncJob = null; };
    const play = time => { window.PikapPlayer.seek(time); if (player().paused) window.PikapPlayer.togglePlayback(); };
    function draw() {
      rows.forEach((row, index) => { const text = words[marks.length + index - 1] || ''; if (row.textContent !== text) row.textContent = text; });
      part('.sync-count').textContent = T`${Math.min(marks.length + 1, words.length)} / ${words.length} satır`;
      part('.sync-mark').textContent = player().paused ? T`Devam et` : T`Şimdi söyleniyor`;
      part('.sync-undo').disabled = !marks.length;
    }
    // Şarkı satırlardan önce biterse kalanlar sona eşit aralıkla dağıtılır.
    async function finish() {
      const from = marks.at(-1), end = Math.max(player().duration || 0, from), left = words.length - marks.length;
      for (let i = 1; i <= left; i++) marks.push(from + (end - from) * i / (left + 1));
      close();
      try { await save(fileKey, words.map((text, index) => stamp(marks[index]) + text).join('\n')); }
      catch (error) { console.warn('Eşleştirme kaydedilemedi', error); alertNote(T`Eşleştirme kaydedilemedi. Telefonda boş yer aç.`); }
    }
    part('.sync-mark').onclick = () => {
      if (player().paused) { window.PikapPlayer.togglePlayback(); return; }
      marks.push(Math.max(marks.at(-1) || 0, player().currentTime - REACTION, 0));
      if (marks.length === words.length) finish(); else draw();
    };
    part('.sync-undo').onclick = () => { play(Math.max(0, marks.pop() - 3)); draw(); };
    part('.sync-restart').onclick = () => { marks.length = 0; play(0); draw(); };
    part('.stats-close').onclick = close;
    syncJob = { fileKey, close, draw, end: () => { if (marks.length) finish(); else draw(); } };
    document.body.append(overlay);
    play(0);
    draw();
  }
  function alertNote(text) {
    const note = document.createElement('div');
    note.className = 'toast';
    note.setAttribute('role', 'status');
    note.textContent = text;
    document.body.append(note);
    setTimeout(() => note.remove(), 3500);
  }

  // ---------- Ekleme ve düzenleme ----------
  function edit() {
    const { fileKey, title } = track, before = texts.get(fileKey) || '';
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card lyrics-card" role="dialog" aria-label="${T`Sözler`}"><div class="stats-head"><h2></h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <p class="group-modal-info">${T`Sözleri buraya yapıştır ya da bir dosya seç. Zamanlı dosyalarda (.lrc, .srt, .vtt) söylenen satır parlar.`}</p>
      <textarea class="group-modal-input" rows="9" aria-label="${T`Sözler`}" placeholder="${T`Sözleri yapıştır`}"></textarea>
      <p class="lyrics-error" role="status"></p>
      <button class="modal-btn modal-btn-secondary lyrics-file">${T`Dosyadan seç`}</button>
      <button class="modal-btn modal-btn-secondary lyrics-file lyrics-again">${T`Yeniden eşleştir`}</button>
      <button class="edit-save-btn">${T`Kaydet`}</button></div>`;
    const part = selector => overlay.querySelector(selector);
    const area = part('textarea'), problem = part('.lyrics-error');
    part('h2').textContent = title;
    area.value = before;
    part('.lyrics-again').hidden = !section.classList.contains('timed');
    part('.lyrics-again').onclick = () => { overlay.remove(); sync(); };
    area.oninput = () => { problem.textContent = ''; };
    part('.stats-close').onclick = () => overlay.remove(); // Dışına dokununca kapanmaz; yazılan kaybolmasın.
    part('.lyrics-file').onclick = () => {
      const input = document.createElement('input');
      input.type = 'file'; // Telefonlar .lrc türünü tanımadığı için süzgeç yok.
      input.hidden = true;
      input.onchange = async () => {
        input.remove();
        if (!input.files[0]) return;
        try { area.value = await readFile(input.files[0]); problem.textContent = ''; }
        catch (error) { console.info('Söz dosyası okunamadı', error); problem.textContent = T`Bu dosyada okunabilir metin yok.`; }
      };
      input.addEventListener('cancel', () => input.remove());
      document.body.append(input);
      input.click();
    };
    part('.edit-save-btn').onclick = async () => {
      const text = clean(area.value);
      if (!text && !before) { problem.textContent = T`Önce sözleri yapıştır ya da bir dosya seç.`; return; }
      try { await save(fileKey, text); overlay.remove(); }
      catch (error) { console.warn('Sözler kaydedilemedi', error); problem.textContent = T`Sözler kaydedilemedi. Telefonda boş yer aç.`; }
    };
    document.body.append(overlay);
  }

  section.querySelector('.lyrics-edit').onclick = edit;
  ['touchmove', 'wheel'].forEach(type => deck.addEventListener(type, () => { touched = Date.now(); }, { passive: true }));
  deck.addEventListener('scroll', () => { if (Date.now() - touched < 4000) atRecord = deck.scrollTop < 40; }, { passive: true });

  window.PikapLyrics = Object.freeze({
    show, time, found, searched,
    opened() { touched = 0; atRecord = false; }, // Oynatıcı en üstten açıldı
    isOnline: () => online,
    setOnline(value) { online = value; storageSet('online-lyrics', value); },
    syncing: () => Boolean(syncJob),
    ended() { if (!syncJob) return false; syncJob.end(); return true; }, // Şarkı bitti; eşleştirme sürüyorsa true
    all: async () => { await ready; return Object.fromEntries(texts); },
    async add(entries) { await store.add(Object.entries(entries).filter(([, text]) => typeof text === 'string')); },
    async remove(key) { if (texts.delete(key)) await store.remove(key); }
  });
})();
