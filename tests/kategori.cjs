'use strict';
// Kategoriler, hesap satırı ve arama kutuları: node tests/kategori.cjs
const assert = require('node:assert/strict');
const { menu } = require('./ortak.cjs');
const fs = require('node:fs');
const path = require('node:path');
require('./ortak.cjs')(5295, 'Kategori kontrolleri', async ({ open, errors }) => {
  const page = await open();
  const nav = index => page.locator('.mobile-nav button').nth(index).tap();
  const names = () => page.locator('.track-row .track-name').allInnerTexts();
  const chip = text => page.locator('.kind-chips .tab-chip', { hasText: text });
  const box = kind => page.locator(`.kind-${kind}`);
  const avatar = () => page.locator('#accountBtn').boundingBox();

  // Hiç şarkı yokken de düzen yerinde; hesap düğmesi her sayfada aynı noktada
  await page.waitForTimeout(300);
  const place = await avatar();
  assert.deepEqual(await page.locator('.kind-chips .tab-chip').allInnerTexts(), ['Tümü', 'Şarkılar', 'Podcastler', 'Sesli kitaplar']);
  await page.shot('k-1-bos-ana');
  await nav(1); await page.waitForTimeout(300);
  assert.deepEqual(await page.locator('.kind-box b').allInnerTexts(), ['Şarkılar', 'Müzikler', 'Podcastler', 'Sesli kitaplar']);
  assert.ok((await box('song').boundingBox()).y > (await page.locator('.search-row').boundingBox()).y, 'kutular aramanın altında');
  assert.equal(await page.locator('#accountBtn').isVisible(), false, 'hesap yalnızca ana sayfada'); await page.shot('k-2-bos-ara');
  await nav(2); await page.waitForTimeout(300);
  assert.equal(await page.locator('#accountBtn').isVisible(), false); await page.shot('k-3-bos-kitaplik');
  assert.deepEqual(await page.locator('.group-grid b').allInnerTexts(), ['Eklenenler', 'Yeni grup']);

  await page.addSongs();
  const all = await names();
  assert.equal(await page.locator('.track-row button:not(.idx-btn)').count(), 0, 'satırda düğme yok'); assert.equal(await page.locator('#libraryLayout').isVisible(), false, 'grup sayfasında görünüm düğmesi yok'); assert.ok(await page.locator('#groupBack').isVisible());
  const edit = async (index, kind, artist) => {
    await menu(page.locator('.track-row').nth(index), 'edit');
    if (kind) await page.locator('.kind-choice button', { hasText: kind }).tap();
    if (artist !== undefined) await page.locator('.edit-field input').nth(1).fill(artist);
    if (index === 0) { await page.waitForTimeout(300); await page.shot('k-4-duzenle'); }
    await page.locator('.popover .edit-save-btn').tap();
  };
  await edit(0, 'Podcast');
  await nav(0); await page.waitForTimeout(500); await page.shot('k-10-ana'); assert.equal((await names()).length, 0, 'ana sayfada parça listesi yok');
  await chip('Podcastler').tap();
  assert.deepEqual(await names(), [all[0]]);
  assert.equal(await page.locator('.last-card').count(), 0, 'kategoride yalnızca liste');
  assert.deepEqual(await avatar(), place);
  await page.waitForTimeout(500); await page.shot('k-5-podcastler');
  // Kategoriden çalınca sıra o kategoridir; dönünce etiket seçili kalır
  await page.locator('.track-name').first().tap();
  assert.equal(await page.locator('#nextBtn').isDisabled(), true);
  await page.tap('#playerClose');
  assert.equal(await chip('Podcastler').getAttribute('aria-pressed'), 'true');
  await chip('Sesli kitaplar').tap();
  assert.match(await page.locator('.empty-state').innerText(), /henüz bir şey yok/);
  await chip('Şarkılar').tap();
  assert.deepEqual(await names(), all.slice(1));

  // Birkaç parçanın kategorisi birlikte değişir
  const row = page.locator('.track-row .track-name').first();
  await row.dispatchEvent('pointerdown', { isPrimary: true, clientX: 100, clientY: 300 }); await page.waitForTimeout(520); await row.dispatchEvent('pointerup', { isPrimary: true });
  await page.waitForTimeout(200); await page.shot('k-6-menu');
  assert.deepEqual(await page.locator('.track-menu button').allInnerTexts(), ['Bilgileri düzenle', 'Listeye ekle', 'Seç', 'Sil']);
  await page.tap('.menu-select'); await page.waitForTimeout(200); await page.shot('k-6-secim');
  await page.tap('#selectionKindBtn'); await page.waitForTimeout(250); await page.shot('k-7-kategori');
  await page.locator('.kind-option', { hasText: 'Sesli kitap' }).tap();
  assert.deepEqual(await names(), [all[2]]);
  await chip('Sesli kitaplar').tap();
  assert.deepEqual(await names(), [all[1]]);

  // Arama kutuları: kategoriye göre süzer, yazınca yer açar, ikinci dokunuş hepsini getirir
  await chip('Tümü').tap(); await page.showSongs();
  await edit(1, 'Şarkı', 'Zeki'); await edit(2, null, 'Ayla');
  await nav(1);
  assert.deepEqual(await page.locator('.kind-box small').allInnerTexts(), ['2 parça', '2 sanatçı', '1 parça', '0 parça']);
  assert.equal((await names()).length, 0, 'kutu seçilmeden liste yok');
  const heading = () => page.locator('#viewTitle').innerText();
  await page.waitForTimeout(300); await page.shot('k-8-ara');
  await box('music').tap();
  assert.equal(await heading(), 'Tüm Müzikler'); assert.equal(await page.locator('.kind-box').count(), 0, 'kategori kendi sayfasında açılır');
  assert.deepEqual(await page.locator('.artist-heading').allInnerTexts(), ['Ayla', 'Zeki']);
  assert.deepEqual(await names(), [all[2], all[1]]);
  await page.waitForTimeout(300); await page.shot('k-9-muzikler');
  await page.locator('.track-name').first().tap();
  await page.evaluate(() => PikapPlayer.next());
  assert.equal(await page.locator('#trackTitle').textContent(), all[1], 'sıra ekrandaki dizilişle aynı');
  await page.tap('#playerClose'); await nav(1);
  await box('podcast').tap();
  await page.fill('#searchInput', 'deneme'); await page.waitForTimeout(250);
  assert.deepEqual(await names(), [all[0]], 'arama seçili kategoride');
  assert.equal(await heading(), 'Tüm Podcastler');
  assert.equal(await page.locator('#searchInput').getAttribute('placeholder'), 'Podcastler içinde ara...');
  await page.waitForTimeout(200); await page.shot('k-11-kategoride-ara');
  await page.fill('#searchInput', all[1]); await page.waitForTimeout(250); assert.equal((await names()).length, 0, 'başka kategorideki çıkmaz');
  await page.evaluate(() => PikapMobile.back());
  assert.equal(await heading(), 'Ara'); assert.equal(await box('podcast').isVisible(), true, 'geri tuşu kutulara döner');
  await box('book').tap(); assert.equal(await heading(), 'Tüm Sesli Kitaplar'); await page.tap('#groupBack');
  await box('song').tap(); assert.equal(await heading(), 'Tüm Şarkılar'); await page.waitForTimeout(300); await page.shot('k-12-tum-sarkilar'); await nav(1);
  assert.equal((await names()).length, 0);
  await page.fill('#searchInput', 'deneme'); await page.waitForTimeout(250); assert.equal((await names()).length, 3, 'kutu seçilmeden hepsinde arar');

  // Uzun basınca küçük menü: düzenle, listeye ekle, sil; dışına dokununca kapanır
  await page.showSongs();
  const hold = async index => { const target = page.locator('.track-row .track-name').nth(index), at = await target.boundingBox(); await target.dispatchEvent('pointerdown', { isPrimary: true, clientX: at.x + 40, clientY: at.y + 10 }); await page.waitForSelector('.track-menu'); await target.dispatchEvent('pointerup', { isPrimary: true }); };
  await hold(2);
  const card = await page.locator('.track-menu').boundingBox(); assert.ok(card.x >= 0 && card.x + card.width <= 390 && card.y + card.height <= 800, 'menü ekrana sığar');
  await page.tap('.menu-edit'); assert.ok(await page.locator('.popover .edit-save-btn').isVisible()); assert.equal(await page.locator('.popover', { hasText: 'Puan' }).count(), 0);
  await page.evaluate(() => PikapMobile.back());
  await hold(1); await page.tap('.menu-add'); assert.ok(await page.locator('.popover').isVisible()); await page.evaluate(() => PikapMobile.back());
  await hold(0); await page.evaluate(() => PikapMobile.back()); assert.equal(await page.locator('.track-menu').count(), 0);
  await hold(0); await page.tap('.menu-remove'); assert.match(await page.locator('.modal-message').innerText(), /kaldırılsın mı/); await page.tap('.modal-btn-secondary');
  assert.equal((await names()).length, 3);

  // Yeniden açılınca durur; adı belli olanlar kendiliğinden ayrılır
  await page.reload(); await page.waitForSelector('.last-card');
  await chip('Podcastler').tap();
  assert.deepEqual(await names(), [all[0]]);
  await page.evaluate(() => PikapPlayer.addSongs([['Podcast 12.mp3', '/a/Podcast 12.mp3'], ['Kitap.m4b', '/a/Kitap.m4b'], ['Bolum.mp3', '/sd/Audiobooks/Bolum.mp3']].map(([name, path]) => ({ name, path, size: 5 }))));
  await chip('Podcastler').tap(); assert.equal((await names()).length, 2);
  await chip('Sesli kitaplar').tap(); assert.equal((await names()).length, 2);

  if (process.env.PIKAP_SHOTS) fs.writeFileSync(path.join(process.env.PIKAP_SHOTS, 'kapak.jpg'), Buffer.from((await page.evaluate(() => window.lastNativeCover)).split(',')[1], 'base64'));
  assert.deepEqual(errors, []);
});
