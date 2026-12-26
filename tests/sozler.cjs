'use strict';
const assert = require('node:assert/strict');
const { menu, account, closeAll } = require('./ortak.cjs');
const fs = require('node:fs');
const path = require('node:path');

require('./ortak.cjs')(5236, 'Söz kontrolleri', async ({ open, errors }) => {
  const page = await open({ init: () => { window.testLyrics = { 'Deneme sesi 2.wav': '\uFEFFDosyadan gelen ilk satır\r\nİkinci satır' }; } });
  const saved = () => page.waitForSelector('.lyrics-card', { state: 'detached' });
  const rows = () => page.locator('.lyrics-body > *:not(.modal-btn)').allInnerTexts();
  const pick = async (name, text) => {
    const chooser = page.waitForEvent('filechooser');
    await page.tap('.lyrics-file');
    await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.isBuffer(text) ? text : Buffer.from(text) });
    await page.waitForTimeout(150);
  };
  const play = async name => {
    await page.showSongs();
    await page.locator('.track-row', { hasText: name }).locator('.track-name').tap();
    await page.waitForFunction(name => document.getElementById('trackTitle').textContent === name, name);
    await page.waitForTimeout(400);
  };
  const setKind = async (name, kind) => {
    await page.showSongs();
    await menu(page.locator('.track-row', { hasText: name }), 'edit');
    await page.locator('.popover button', { hasText: new RegExp(`^${kind}$`) }).tap();
    await page.shot(`s-kategori-${kind}`);
    await page.tap('.popover .edit-save-btn');
    await page.evaluate(() => PikapLibrary.openPlayer());
    await page.waitForTimeout(350);
  };
  await page.addSongs();

  // Sözü olmayan parça: davet görünür, boş kaydedilmez
  await play('Deneme sesi 1');
  assert.ok(await page.locator('.lyrics-add').isVisible());
  assert.equal(await page.locator('.lyrics-edit').isVisible(), false);
  await page.shot('s-1-bos');
  assert.ok((await page.locator('#lyrics').boundingBox()).y < page.viewportSize().height - 40, 'sözlerin başı kaydırmadan görünür');
  await page.tap('.lyrics-add'); await page.waitForTimeout(250); await page.shot('s-2-ekle');
  await page.tap('.lyrics-card .edit-save-btn');
  assert.match(await page.locator('.lyrics-error').innerText(), /Önce sözleri/);

  // Zamanlı dosya: satır parlar, dokununca oraya gider, kendi kayar
  const lrc = ['[ar:Biri]', '[00:00.00]Başlangıç satırı', ...Array.from({ length: 18 }, (_, i) => `[00:${String(i + 1).padStart(2, '0')}.00]Satır ${i + 1}`)].join('\n');
  await pick('ses.lrc', lrc);
  await page.tap('.lyrics-card .edit-save-btn'); await saved();
  assert.equal((await rows()).length, 19);
  await page.evaluate(() => { PikapPlayer.seek(.1); PikapLyrics.opened(); document.getElementById('deck').scrollTo({ top: 0, behavior: 'instant' }); });
  await page.waitForFunction(() => /^Başlangıç/.test(document.querySelector('.lyrics-body .active')?.textContent));
  assert.equal(await page.locator('#deck').evaluate(deck => deck.scrollTop), 0, 'satır görünürken plak yerinde kalır');
  await page.evaluate(() => PikapPlayer.seek(6.1));
  await page.waitForFunction(() => /^Satır [67]$/.test(document.querySelector('.lyrics-body .active')?.textContent));
  await page.waitForTimeout(900); await page.shot('s-3-ust');
  const middle = await page.locator('.lyrics-body .active').boundingBox();
  assert.ok(middle.y > 150 && middle.y < 550, `elle kaydırmadan sözler şarkıyla kayar: ${middle.y}`);
  // Plağı görmek için yukarı çıkınca geri çekilmez
  await page.evaluate(() => new Promise(done => document.getElementById('deck').addEventListener('scrollend', done, { once: true }))); // Süren kayma tekerleği yutar; parmak ise onu durdurur.
  await page.mouse.move(195, 300); await page.mouse.wheel(0, -2000); await page.waitForTimeout(5600);
  assert.equal(await page.locator('#deck').evaluate(deck => deck.scrollTop), 0, 'kullanıcı plağa çıktıysa orada kalır');
  await page.mouse.move(195, 300); await page.mouse.wheel(0, 420); await page.waitForTimeout(300);
  assert.ok(await page.locator('#deck').evaluate(deck => deck.scrollTop) > 100, 'kaydırınca sözler açılır');
  await page.shot('s-4-sozler');
  await page.locator('.lyrics-body > *').nth(13).evaluate(node => node.click());
  await page.waitForFunction(() => document.getElementById('audio').currentTime >= 13);
  await page.waitForTimeout(1600);
  // Söylenen satır kalın ve büyük; öteki satırların yeri oynamaz, uzun satır taşmaz
  const look = await page.evaluate(() => {
    const row = document.querySelector('.lyrics-body .active'), span = row.firstChild, words = span.textContent, style = getComputedStyle(span), rows = [...row.parentElement.children];
    const measure = () => rows.map(node => node.offsetTop).join();
    const long = 'Bu satır telefonda iki ya da üç satıra bölünecek kadar uzun yazılmış bir söz satırı olsun';
    span.textContent = row.dataset.words = long;
    const before = measure();
    row.classList.remove('active'); const after = measure(); row.classList.add('active');
    span.style.transition = 'none';
    const fits = span.getBoundingClientRect().right <= row.getBoundingClientRect().right + 1;
    span.style.transition = ''; span.textContent = row.dataset.words = words;
    return { weight: style.fontWeight, other: getComputedStyle(rows.find(node => node !== row).firstChild).fontWeight, scale: style.scale, still: before === after, fits };
  });
  assert.deepEqual({ ...look, scale: Number(look.scale) > 1 }, { weight: '700', other: '500', scale: true, still: true, fits: true });
  const place = await page.locator('.lyrics-body .active').boundingBox();
  assert.ok(place.y > 150 && place.y < 550, `söylenen satır ekranda: ${place.y}`);
  await page.shot('s-5-takip');
  await page.evaluate(() => PikapPlayer.togglePlayback());

  // Şarkı dosyasının içindeki sözler kendiliğinden gelir
  await play('Deneme sesi 2');
  await page.waitForTimeout(1600); assert.deepEqual(await rows(), ['Dosyadan gelen ilk satır', 'İkinci satır']);
  await page.tap('.lyrics-edit'); await page.fill('.lyrics-card textarea', ''); await page.tap('.lyrics-card .edit-save-btn'); await saved();
  assert.ok(await page.locator('.lyrics-add').isVisible(), 'sözler kaldırılır');

  // Müzik kategorisinde sözler yok; podcast ve sesli kitapta var
  await setKind('Deneme sesi 2', 'Müzik');
  assert.equal(await page.locator('#lyrics').isVisible(), false);
  await page.shot('s-6-muzik');
  for (const kind of ['Podcast', 'Sesli kitap', 'Şarkı']) { await setKind('Deneme sesi 2', kind); assert.equal(await page.locator('#lyrics').isVisible(), true, kind); }

  // Altyazı, eski Türkçe kodlama, okunamayan dosya
  await page.tap('.lyrics-add');
  await pick('resim.png', Buffer.from([1, 0, 2, 0, 3]));
  assert.match(await page.locator('.lyrics-error').innerText(), /okunabilir metin yok/);
  await pick('eski.txt', Buffer.from([0xDE, 0x61, 0x72, 0x6B, 0xFD])); // windows-1254
  assert.equal(await page.inputValue('.lyrics-card textarea'), 'Şarkı');
  await pick('bolum.srt', '1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Merhaba</i>\r\ndünya\r\n\r\n2\r\n01:00:02,000 --> 01:00:04,000\r\nSon');
  assert.equal(await page.inputValue('.lyrics-card textarea'), '[00:01.50]Merhaba dünya\n[60:02.00]Son');
  await page.fill('.lyrics-card textarea', '<b>Kalın</b> değil\n\nİkinci kıta'); await page.tap('.lyrics-card .edit-save-btn'); await saved();
  assert.equal((await rows())[0], '<b>Kalın</b> değil', 'söz metni sayfada çalıştırılmaz');
  assert.equal((await rows()).length, 3);

  // Zamansız sözler şarkı çalarken eşleştirilir; sonra satır parlar ve dokununca oraya atlar
  await page.tap('.lyrics-edit'); await page.fill('.lyrics-card textarea', '[Nakarat]\nBirinci\n\nİkinci\nÜçüncü\nDördüncü'); await page.tap('.lyrics-card .edit-save-btn'); await saved();
  const at = () => page.evaluate(() => document.getElementById('audio').currentTime);
  const mark = async time => { await page.waitForFunction(time => document.getElementById('audio').currentTime >= time, time); await page.tap('.sync-mark'); };
  const text = () => page.evaluate(() => PikapLyrics.all().then(all => Object.entries(all).find(([key]) => key.startsWith('Deneme sesi 2'))[1]));
  await page.tap('.lyrics-sync');
  assert.ok(await at() < 1.5, 'şarkı baştan çalar');
  assert.equal(await page.locator('.sync-lines .next').innerText(), 'Birinci');
  await mark(1); assert.equal(await page.locator('.sync-lines .next').innerText(), 'İkinci'); await page.shot('s-9-eslestir');
  await mark(2); await page.tap('.sync-undo'); assert.equal(await page.locator('.sync-lines .next').innerText(), 'İkinci');
  await mark(2.5); await mark(3.5);
  await page.setViewportSize({ width: 800, height: 360 }); await page.waitForTimeout(200); await page.shot('s-9-yatay');
  const button = await page.locator('.sync-tools').boundingBox(); assert.ok(button.y + button.height <= 360, 'yatayda sığar');
  await page.setViewportSize({ width: 390, height: 800 });
  await mark(4.5);
  await page.waitForSelector('.lyrics.timed');
  const times = (await text()).split('\n').map(line => Number(line.slice(4, 9)));
  assert.equal(times.length, 4); [.75, 2.25, 3.25, 4.25].forEach((time, index) => assert.ok(times[index] >= time - .05 && times[index] < time + 1.2, `${times}`));
  await page.locator('.lyrics-body button', { hasText: 'Üçüncü' }).tap();
  await page.waitForFunction(() => document.querySelector('.lyrics-body .active')?.textContent === 'Üçüncü');
  // Şarkı bitince sıradakine geçmez; kalan satırlar sona dağıtılır
  await page.tap('.lyrics-edit'); await page.shot('s-10-duzenle'); await page.tap('.lyrics-again');
  await mark(1); await page.evaluate(() => PikapPlayer.seek(19)); await page.waitForSelector('.sync-screen', { state: 'detached' });
  assert.equal(await page.locator('#trackTitle').innerText(), 'Deneme sesi 2');
  await page.waitForFunction(() => document.querySelectorAll('.lyrics.timed .lyrics-body > button').length === 4);
  assert.match((await text()).split('\n').at(-1), /^\[00:1[4-6]/);
  // Kapatınca eski zamanlar kalır
  const before = await text();
  await page.tap('.lyrics-edit'); await page.tap('.lyrics-again'); await mark(.5); await page.evaluate(() => PikapMobile.back());
  assert.equal(await page.locator('.sync-screen').count(), 0); assert.equal(await text(), before);
  await page.tap('.lyrics-edit'); await page.fill('.lyrics-card textarea', '<b>Kalın</b> değil\n\nİkinci kıta'); await page.tap('.lyrics-card .edit-save-btn'); await saved();

  // İnternetteki arşiv: yalnızca adı, sanatçısı ve süresi tutan zamanlı söz alınır; elle yazılan söz kendiliğinden değişmez
  const record = (more) => ({ trackName: 'Deneme Sesi 3', artistName: 'Pikap', duration: 20, instrumental: false, plainLyrics: 'Düz söz', syncedLyrics: '[00:01.00] Arşivden bir\n[00:03.00] Arşivden iki', ...more });
  const archive = (...answer) => page.evaluate(answer => { window.testArchive = answer; window.lyricSearches = []; }, answer);
  const searches = () => page.evaluate(() => window.lyricSearches);
  const lyrics = () => page.locator('.lyrics-body > *:not(.modal-btn)').allInnerTexts();
  await page.waitForTimeout(1500); assert.equal((await page.evaluate(() => window.lyricSearches || [])).filter(query => query.includes('2')).length, 1, 'dosyadaki düz söz için bir kez aranır');
  await archive(200, JSON.stringify([record({ artistName: 'Başkası' }), record({ duration: 90 }), record({ trackName: 'Başka şarkı' })]));
  await play('Deneme sesi 3'); assert.equal((await searches()).length, 0, 'hemen aranmaz');
  await page.waitForFunction(() => window.lyricSearches.length === 1); await page.waitForTimeout(200);
  assert.deepEqual(await searches(), ['track_name=Deneme+sesi+3&artist_name=Pikap'], 'arşive yalnızca ad ve sanatçı gider');
  assert.deepEqual(await lyrics(), ['Bu parçanın sözleri henüz yok.'], 'tutmayan kayıt alınmaz'); await page.shot('s-11-yok');
  await archive(0); await page.tap('.lyrics-find'); await page.locator('.toast', { hasText: 'İnternete bağlanılamadı' }).first().waitFor();
  await archive(200, JSON.stringify([record({ duration: 27, syncedLyrics: null }), record({ duration: 21 })])); await page.tap('.lyrics-find');
  await page.waitForSelector('.lyrics.timed'); assert.deepEqual(await lyrics(), ['Arşivden bir', 'Arşivden iki']); await page.shot('s-12-bulundu');
  await page.waitForFunction(() => document.querySelector('.lyrics-body .active'));
  await page.tap('.lyrics-edit'); await page.fill('.lyrics-card textarea', 'Benim yazdığım'); await page.tap('.lyrics-card .edit-save-btn'); await saved();
  await archive(200, JSON.stringify([record({ syncedLyrics: null })])); await page.waitForTimeout(1500); assert.equal((await searches()).length, 0);
  await page.shot('s-13-duz'); await page.tap('.lyrics-find'); await page.locator('.toast', { hasText: 'zamanlı söz bulunamadı' }).first().waitFor(); assert.deepEqual(await lyrics(), ['Benim yazdığım']);
  await archive(429, '', 1); await page.tap('.lyrics-find'); await page.waitForFunction(() => window.lyricSearches.length === 1); await page.waitForTimeout(200);
  await page.tap('.lyrics-find'); await page.locator('.toast', { hasText: 'Şu anda aranamıyor' }).first().waitFor(); assert.equal((await searches()).length, 1, 'arşiv bekle derse beklenir');
  // Kapatılınca kendiliğinden aramaz
  await page.evaluate(() => { PikapPlayback.open(); }); await page.tap('.set-lyrics'); assert.equal(await page.locator('.set-lyrics').getAttribute('aria-checked'), 'false'); await page.shot('s-14-ayar'); await page.tap('.stats-close');
  await page.evaluate(() => { localStorage.removeItem('pikap:lyrics-misses'); }); await page.tap('.lyrics-edit'); await page.fill('.lyrics-card textarea', ''); await page.tap('.lyrics-card .edit-save-btn'); await saved();
  await page.reload(); await page.waitForSelector('.last-card'); await play('Deneme sesi 3'); await page.waitForTimeout(1600);
  assert.equal(await page.evaluate(() => (window.lyricSearches || []).length), 0);
  await play('Deneme sesi 2');

  // Küçük ve yatay ekran
  for (const [width, height] of [[320, 568], [800, 360]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(300); await page.shot(`s-7-${width}`);
    await page.locator('.lyrics-body > *').last().scrollIntoViewIfNeeded();
    await page.locator('#deck').evaluate(deck => { deck.scrollTop = deck.scrollHeight; });
    await page.waitForTimeout(100); await page.shot(`s-8-${width}`);
    const last = await page.locator('.lyrics-body > *').last().boundingBox(), nav = await page.locator('.dock').boundingBox();
    assert.ok(last.y + last.height <= nav.y + 1, `${width}: son satır alt çubuğun üstünde`);
    assert.ok(await page.locator('#deck').evaluate(deck => deck.scrollWidth <= deck.clientWidth), `${width}: yana taşmaz`);
  }
  await page.setViewportSize({ width: 390, height: 800 });

  // Yedeğe girer, yeniden açılınca durur
  await page.tap('#playerClose'); await page.locator('.mobile-nav button').first().tap(); await account(page, 'backup'); await page.tap('[data-cloud="drive"]');
  await page.waitForFunction(() => window.lastBackup);
  const backup = JSON.parse(await page.evaluate(() => window.lastBackup.data)).lyrics;
  assert.equal(Object.values(backup).filter(Boolean).length, 2);
  await page.reload(); await page.waitForSelector('.last-card');
  await page.evaluate(() => PikapLyrics.add({ 'yeni::1': 'Yedekten', bozuk: 5 }));
  await play('Deneme sesi 2');
  assert.equal((await rows())[2], 'İkinci kıta');
  assert.deepEqual(errors, []);
  if (process.env.PIKAP_SHOTS) fs.accessSync(path.join(process.env.PIKAP_SHOTS, 's-5-takip.png'));
});
