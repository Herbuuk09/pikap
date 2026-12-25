'use strict';
// Kategoriler, hesap satırı ve arama kutuları: node tests/kategori.cjs
const assert = require('node:assert/strict');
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
  const edit = async (index, kind, artist) => {
    await page.locator('.more-btn').nth(index).tap();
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
  await page.waitForTimeout(200); await page.shot('k-6-secim');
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
  await page.waitForTimeout(300); await page.shot('k-8-ara');
  await box('music').tap();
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
  assert.equal(await box('podcast').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#searchInput').getAttribute('placeholder'), 'Podcastler içinde ara...');
  await page.waitForTimeout(200); await page.shot('k-11-kategoride-ara');
  await page.fill('#searchInput', all[1]); await page.waitForTimeout(250); assert.equal((await names()).length, 0, 'başka kategorideki çıkmaz');
  await page.fill('#searchInput', ''); await page.waitForTimeout(250);
  await box('podcast').tap();
  assert.equal((await names()).length, 0);
  await page.fill('#searchInput', 'deneme'); await page.waitForTimeout(250); assert.equal((await names()).length, 3, 'kutu seçilmeden hepsinde arar');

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
