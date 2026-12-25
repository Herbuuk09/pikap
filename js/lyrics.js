// Parça sözleri: oynatıcıda düğmelerin altında durur, kaydırınca okunur.
// Üç yoldan gelir: şarkı dosyasının içinden, seçilen bir dosyadan (.lrc, .srt, .vtt, .txt) ya da yapıştırılarak. Pikap internetten söz indirmez.
(() => {
  'use strict';
  const store = window.PikapStorage.table('pikap-sozler', 'sozler'); // Şarkının fileKey'i → metin; boşsa kullanıcı kaldırmıştır
  const MAX = 1024 * 1024;
  const texts = new Map();
  let track = null, shown = null, lines = [], active = -1, touched = 0, readId = 0, reading = null;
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

  async function save(key, text) {
    await store.set(key, text);
    texts.set(key, text);
    if (track?.fileKey === key) render();
  }

  // ---------- Oynatıcıdaki bölüm ----------
  function render() {
    const enabled = Boolean(track) && track.kind !== 'music', text = enabled ? texts.get(track.fileKey) || '' : '';
    const key = enabled ? `${track.fileKey}\n${text}` : '';
    if (key === shown) return;
    shown = key;
    active = -1;
    lines = text ? parse(text) : [];
    section.hidden = !enabled;
    section.querySelector('.lyrics-edit').hidden = !text;
    section.classList.toggle('timed', lines[0]?.time !== undefined);
    if (!text) {
      const note = document.createElement('p'), add = document.createElement('button');
      note.className = 'lyrics-note';
      note.textContent = T`Bu parçanın sözleri henüz yok.`;
      add.className = 'modal-btn lyrics-add';
      add.textContent = T`Söz ekle`;
      add.onclick = edit;
      body.replaceChildren(note, add);
      return;
    }
    body.replaceChildren(...lines.map(line => {
      const row = document.createElement(line.time === undefined ? 'p' : 'button');
      row.textContent = line.text || (line.time === undefined ? '' : '♪');
      if (line.time !== undefined) row.onclick = () => { touched = 0; window.PikapPlayer.seek(line.time); };
      return row;
    }));
  }

  function show(next) {
    track = next || null;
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
    if (id !== readId || !text || !track || reading !== track.fileKey || texts.has(track.fileKey)) return;
    const tidy = clean(text);
    if (tidy) save(track.fileKey, tidy).catch(error => console.warn('Sözler kaydedilemedi', error));
  }

  // Söylenen satırı parlatır. Kullanıcı sözleri okuyorsa ve elini çektiyse satırı ortada tutar.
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
    if (deck.scrollTop < 40 || Date.now() - touched < 4000 || !document.body.classList.contains('player-open')) return;
    deck.scrollBy({ top: place.top + place.height / 2 - view.top - view.height * .4, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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
      <button class="edit-save-btn">${T`Kaydet`}</button></div>`;
    const part = selector => overlay.querySelector(selector);
    const area = part('textarea'), problem = part('.lyrics-error');
    part('h2').textContent = title;
    area.value = before;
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
  ['touchstart', 'touchmove', 'wheel'].forEach(type => deck.addEventListener(type, () => { touched = Date.now(); }, { passive: true }));

  window.PikapLyrics = Object.freeze({
    show, time, found,
    all: async () => { await ready; return Object.fromEntries(texts); },
    async add(entries) { await store.add(Object.entries(entries).filter(([, text]) => typeof text === 'string')); },
    async remove(key) { if (texts.delete(key)) await store.remove(key); }
  });
})();
