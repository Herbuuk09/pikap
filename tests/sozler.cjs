'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('./ortak.cjs')(5236, 'Söz kontrolleri', async ({ open, errors }) => {
  const page = await open({ init: () => { window.testLyrics = { 'Deneme sesi 2.wav': '\uFEFFDosyadan gelen ilk satır\r\nİkinci satır' }; } });
  const saved = () => page.waitForSelector('.lyrics-card', { state: 'detached' });
  const rows = () => page.locator('.lyrics-body > *').allInnerTexts();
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
    await page.locator('.track-row', { hasText: name }).locator('.more-btn').tap();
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
  assert.ok((await page.locator('#lyrics').boundingBox()).y < (await page.locator('.mobile-nav').boundingBox()).y, 'sözlerin başı kaydırmadan görünür');
  await page.tap('.lyrics-add'); await page.waitForTimeout(250); await page.shot('s-2-ekle');
  await page.tap('.lyrics-card .edit-save-btn');
  assert.match(await page.locator('.lyrics-error').innerText(), /Önce sözleri/);

  // Zamanlı dosya: satır parlar, dokununca oraya gider, kendi kayar
  const lrc = ['[ar:Biri]', '[00:00.00]Başlangıç satırı', ...Array.from({ length: 18 }, (_, i) => `[00:${String(i + 1).padStart(2, '0')}.00]Satır ${i + 1}`)].join('\n');
  await pick('ses.lrc', lrc);
  await page.tap('.lyrics-card .edit-save-btn'); await saved();
  assert.equal((await rows()).length, 19);
  await page.evaluate(() => { document.getElementById('deck').scrollTop = 0; PikapPlayer.seek(6.1); });
  await page.waitForFunction(() => /^Satır [67]$/.test(document.querySelector('.lyrics-body .active')?.textContent));
  assert.equal(await page.locator('#deck').evaluate(deck => deck.scrollTop), 0, 'en üstteyken plak yerinde kalır');
  await page.shot('s-3-ust');
  await page.mouse.move(195, 300); await page.mouse.wheel(0, 420); await page.waitForTimeout(300);
  assert.ok(await page.locator('#deck').evaluate(deck => deck.scrollTop) > 100, 'kaydırınca sözler açılır');
  await page.shot('s-4-sozler');
  await page.locator('.lyrics-body > *').nth(13).evaluate(node => node.click());
  await page.waitForFunction(() => document.getElementById('audio').currentTime >= 13);
  await page.waitForTimeout(1600);
  const place = await page.locator('.lyrics-body .active').boundingBox();
  assert.ok(place.y > 150 && place.y < 550, `söylenen satır ekranda: ${place.y}`);
  await page.shot('s-5-takip');
  await page.evaluate(() => PikapPlayer.togglePlayback());

  // Şarkı dosyasının içindeki sözler kendiliğinden gelir
  await play('Deneme sesi 2');
  assert.deepEqual(await rows(), ['Dosyadan gelen ilk satır', 'İkinci satır']);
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
  await page.tap('#playerClose'); await page.tap('#accountBtn'); await page.tap('.account-backup'); await page.tap('[data-cloud="drive"]');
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
