'use strict';
// Büyük arşivde hız ölçümü: node tests/hiz.cjs [şarkı sayısı] [yavaşlatma]. Süreler milisaniyedir.
// 4 yazılırsa işlemci dört kat yavaşlatılır (orta seviye telefon gibi). Edge bu yavaşlatmayla büyük listelerde bazen
// kendiliğinden çöker (0xc0000005); yavaşlatmasız ya da tek çekirdekte çökme olmaz.
const assert = require('node:assert/strict');
const count = Number(process.argv[2]) || 2000, SLOW = Number(process.argv[3]) || 1;
const song = index => ({ name: `Şarkı ${index}.wav`, size: 160000 + index, path: `/sarki/${index % 3}/${index}.wav`, type: 'audio/wav', title: `Şarkı ${index} ${['Gece', 'Deniz', 'Yağmur', 'İstanbul'][index % 4]}`, artist: `Sanatçı ${index % 200}`, album: `Albüm ${index % 300}`, duration: 0 });
require('./ortak.cjs')(5299, `Hız ölçümü (${count} şarkı)`, async ({ open }) => {
  const songs = Array.from({ length: count }, (_, index) => song(index)), rows = [];
  rows.push = (...items) => { items.forEach(([name, value]) => console.log(String(value).padStart(7), name)); return 0; }; // Sayfa çökse de o ana kadarki ölçümler görünür.
  const seed = ({ songs }) => {
    if (localStorage.getItem('pikap:mobile-library')) return;
    const put = (key, value) => localStorage.setItem(`pikap:${key}`, JSON.stringify(value)), key = song => `${song.name}::${song.size}`, now = Date.now();
    put('mobile-library', songs.map(({ name, size, path }) => ({ name, size, path })));
    put('tracks-v2', { schemaVersion: 2, tracks: Object.fromEntries(songs.map((song, index) => [key(song), { id: index + 1, fileKey: key(song), title: song.title, artist: song.artist, album: song.album, kind: 'song', dateAdded: now, playCount: index % 9 }])) });
    put('playlists', Array.from({ length: 40 }, (_, index) => ({ id: `g${index}`, name: `Liste ${index}` })));
    put('membership-filekeys', Object.fromEntries(songs.map((song, index) => [key(song), [`g${index % 40}`]])));
    put('play-log', Array.from({ length: 5000 }, (_, index) => { const song = songs[index * 7 % songs.length]; return { fileKey: key(song), name: song.title, artist: song.artist, album: song.album, ts: now - index * 600000, seconds: 180 }; }));
    put('loudness', Object.fromEntries(songs.map(song => [key(song), -14])));
    put('online-lyrics', false);
  };
  const prepare = async (page, list) => {
    await page.context().route('**/sarkilar', route => route.fulfill({ json: list }));
    page.setDefaultTimeout(60000);
    await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: SLOW });
  };
  // İş bitip ekran çizilene kadar geçen süre; üç denemenin ortancası
  const measure = async (page, name, action, before = '') => {
    const times = [];
    for (let i = 0; i < 3; i++) times.push(await page.evaluate(async ([action, before]) => {
      const paint = () => new Promise(done => requestAnimationFrame(() => setTimeout(done)));
      if (before) { new Function(before)(); await new Promise(done => setTimeout(done, 400)); }
      const start = performance.now();
      new Function(action)();
      await paint();
      return performance.now() - start;
    }, [action, before]));
    rows.push([name, Math.round(times.sort((a, b) => a - b)[1])]);
  };
  const page = await open({ init: seed, arg: { songs } });
  await prepare(page, songs);
  const starts = [];
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.last-info b')?.textContent.startsWith('Şarkı'), null, { polling: 30 });
    starts.push(await page.evaluate(() => performance.now()));
    await page.waitForTimeout(1200);
  }
  rows.push(['Açılış (ana sayfa dolana kadar)', Math.round(starts.sort((a, b) => a - b)[1])]);
  const home = "document.querySelector('.mobile-nav button').click()", list = "PikapLibrary.openLibrary('added')";
  await measure(page, 'Ana sayfaya dönüş', home, list);
  await measure(page, 'Eklenenler (bütün parçalar)', list, home);
  await measure(page, 'Müzikler (sanatçıya göre)', "document.querySelector('.kind-music').click()", "document.querySelectorAll('.mobile-nav button')[1].click(); document.querySelector('#groupBack').hidden || document.querySelector('#groupBack').click()").catch(error => rows.push(['Müzikler ölçülemedi: ' + error.message.slice(0, 80), 0]));
  await page.evaluate(() => PikapLibrary.openLibrary('added')); await page.waitForTimeout(400);
  rows.push(['Listedeki satır sayısı', await page.locator('.track-row').count()]);
  // Kaydırma: 60 karede en uzun kare ve geciken kare sayısı
  const scroll = await page.evaluate(async () => {
    const box = [...document.querySelectorAll('.playlist, .side')].find(node => node.scrollHeight > node.clientHeight + 50), gaps = [];
    let last = await new Promise(requestAnimationFrame);
    for (let i = 0; i < 90; i++) { box.scrollTop += 700; const now = await new Promise(requestAnimationFrame); gaps.push(now - last); last = now; }
    return { longest: Math.round(Math.max(...gaps)), late: gaps.filter(gap => gap > 34).length };
  });
  rows.push(['Hızlı kaydırma: en uzun kare', scroll.longest], ['Hızlı kaydırma: geciken kare (90 karede)', scroll.late]);
  // Sona inince bütün satırlar sırayla gelmiş olur ve son parça çalar
  const numbers = await page.evaluate(async () => {
    const box = [...document.querySelectorAll('.playlist, .side')].find(node => node.scrollHeight > node.clientHeight + 50);
    for (let top = 0; top < box.scrollHeight; top += 1200) { box.scrollTop = top; await new Promise(done => requestAnimationFrame(() => setTimeout(done))); }
    box.scrollTop = box.scrollHeight; await new Promise(done => setTimeout(done, 300));
    return [...document.querySelectorAll('.track-row')].map(row => Number(row.dataset.number));
  });
  assert.deepEqual(numbers, songs.map((_, index) => index + 1), 'satırlar eksiksiz ve sırayla gelir');
  await page.locator('.track-row').last().tap(); await page.waitForFunction(title => document.getElementById('trackTitle').textContent === title, songs.at(-1).title);
  await page.tap('#playerClose');
  await measure(page, 'Listeden şarkı çalma', "document.querySelectorAll('.track-row')[5 + Math.floor(Math.random() * 900 % 40)].click()", list);
  await measure(page, 'Sonraki şarkı', "document.getElementById('nextBtn').click()", 'void 0');
  await measure(page, 'Duraklat/Çal', "document.getElementById('playBtn').click()", 'void 0');
  await page.evaluate(() => { document.querySelector('#playerClose').click(); document.querySelectorAll('.mobile-nav button')[1].click(); }); await page.waitForTimeout(500);
  for (const query of ['ş', 'deniz', 'sanatçı 17']) {
    const time = await page.evaluate(async query => {
      const input = document.getElementById('searchInput'); input.value = ''; input.dispatchEvent(new Event('input')); await new Promise(done => setTimeout(done, 700));
      const start = performance.now(); input.value = query; input.dispatchEvent(new Event('input'));
      await new Promise(done => setTimeout(done, 101)); await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
      return performance.now() - start - 100; // yazarken beklenen 100 ms sayılmaz
    }, query);
    rows.push([`Arama: "${query}"`, Math.round(time)]);
  }
  await measure(page, 'İstatistikler', 'PikapPlayer.openStats()', "document.querySelector('.modal-overlay')?.remove()");
  rows.push(['Kayıtların boyutu (KB)', await page.evaluate(() => Math.round(Object.entries(localStorage).reduce((sum, [key, value]) => sum + key.length + value.length, 0) / 1024))]);
  await page.context().close();
  // 2.000 şarkıyı ilk kez ekleme; dosya kopyalama taklit edilir, yalnızca uygulamanın kendi yükü ölçülür
  const empty = await open({});
  await prepare(empty, songs);
  const added = await empty.evaluate(async songs => {
    window.PikapNative.copySong = (id, path) => queueMicrotask(() => window.PikapMobile.copied(id, path));
    window.PikapNative.measure = () => {};
    const start = performance.now();
    await window.PikapPlayer.addSongs(songs.map(song => ({ ...song, tags: { title: song.title, artist: song.artist, album: song.album } })));
    return performance.now() - start;
  }, songs);
  rows.push(['Hepsini ilk kez ekleme (dosya kopyalama hariç)', Math.round(added)]);
});
