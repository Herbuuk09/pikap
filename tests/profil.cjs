'use strict';
// Ara sayfası, soldan açılan panel, profiller ve kitaplığın liste görünümü: node tests/profil.cjs
const assert = require('node:assert/strict');
const { account, closeAll } = require('./ortak.cjs');
require('./ortak.cjs')(5239, 'Profil ve arama kontrolleri', async ({ open, errors }) => {
  const nav = (page, index) => page.locator('.mobile-nav button').nth(index).tap();
  const stored = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(`pikap:${key}`)), key);

  async function search() {
    const page = await open();
    const rows = () => page.locator('.track-row .track-name').allInnerTexts();
    await page.addSongs();
    await nav(page, 1); await page.waitForTimeout(300); await page.shot('a-1-ara');
    assert.equal(await page.locator('.search-row > svg').count(), 0, 'büyüteç yok');
    assert.deepEqual(await page.locator('.kind-box b').allInnerTexts(), ['Şarkılar', 'Müzikler', 'Podcastler', 'Sesli kitaplar']);
    assert.equal(await page.locator('.kind-boxes + .home-top .shelf button').count(), 3, 'rastgele öneriler');

    // Yazınca çarpı çıkar, kutular gizlenir; açılan parça son arananlara girer
    assert.equal(await page.locator('#searchClear').isVisible(), false);
    await page.tap('#searchInput'); assert.ok(await page.locator('.recent-search p').isVisible()); assert.equal(await page.locator('.kind-box').count(), 0);
    await page.fill('#searchInput', 'sesi 2'); await page.waitForTimeout(200);
    assert.deepEqual(await rows(), ['Deneme sesi 2']); assert.equal(await page.locator('.kind-box').count(), 0); await page.shot('a-2-sonuc');
    await page.locator('.track-name').first().tap(); await page.waitForTimeout(500); await page.tap('#playerClose'); await page.waitForTimeout(400);
    assert.equal(await page.inputValue('#searchInput'), 'sesi 2');
    await page.tap('#searchClear'); assert.equal(await page.inputValue('#searchInput'), ''); assert.equal(await page.locator('#searchClear').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'searchInput', 'klavye açık kalır');
    assert.deepEqual(await rows(), ['Deneme sesi 2']);
    await page.fill('#searchInput', 'sesi 3'); await page.waitForTimeout(200); await page.locator('.track-name').first().tap(); await page.waitForTimeout(500); await page.tap('#playerClose'); await page.waitForTimeout(400);
    await page.tap('#searchClear'); await page.waitForTimeout(200); await page.shot('a-3-son-arananlar'); assert.deepEqual(await rows(), ['Deneme sesi 3', 'Deneme sesi 2']);
    await page.fill('#searchInput', 'zzz'); await page.waitForTimeout(200); await page.shot('a-4-yok'); assert.ok(await page.locator('.empty-state').isVisible()); assert.equal((await rows()).length, 2);
    await page.evaluate(() => PikapMobile.back()); assert.equal(await page.locator('.kind-box').count(), 4, 'geri tuşu kutulara döner');
    await page.reload(); await page.waitForTimeout(400); await nav(page, 1); await page.tap('#searchInput'); assert.equal((await rows()).length, 2, 'yenileyince kalır');
    await page.tap('.recent-head button'); assert.equal((await rows()).length, 0);

    // Kitaplık: sayı yok, düğme liste görünümüne geçirir ve seçim kalır
    await nav(page, 2); await page.waitForTimeout(300); assert.equal(await page.locator('#libraryNote').count(), 0); await page.shot('a-5-kutu');
    await page.tap('#libraryLayout'); await page.waitForTimeout(200); await page.shot('a-6-liste');
    const [first, second] = await page.locator('.group-grid .group-tile').evaluateAll(tiles => tiles.map(tile => tile.getBoundingClientRect().toJSON()));
    assert.ok(second.top >= first.bottom && first.height < 90, 'alt alta satırlar');
    await page.reload(); await page.waitForTimeout(400); await nav(page, 2); assert.equal(await page.locator('.group-grid.as-list').count(), 1);
    await page.tap('.group-added'); assert.equal(await page.locator('#libraryLayout').isVisible(), false);
  }

  async function drawer() {
    const page = await open({ width: 360, height: 640, account: null, init: () => { if (localStorage.getItem('hazir')) return; localStorage.setItem('hazir', '1'); localStorage.setItem('pikap:account', '{"remember":true,"password":null}'); } });
    const mark = () => page.evaluate(() => { window.oldPage = true; }), fresh = () => page.waitForFunction(() => !window.oldPage && document.readyState === 'complete' && window.PikapPlayer);
    await page.addSongs();
    await page.evaluate(() => PikapAccount.set({ name: 'Deniz' })); await nav(page, 2); await page.tap('.group-grid .group-new'); await nav(page, 0);
    const openDrawer = async () => { await page.tap('#accountBtn'); await page.waitForTimeout(350); };
    await openDrawer(); await page.shot('a-7-panel');
    const box = await page.locator('.drawer').boundingBox(); assert.ok(box.x === 0 && box.width < 310, 'ekranın tamamını kaplamaz');
    assert.equal(await page.locator('.drawer-profile b').innerText(), 'Deniz');
    const tops = await page.locator('.drawer > button').evaluateAll(nodes => nodes.map(node => node.innerText.split('\n').at(-1).trim())); assert.deepEqual(tops, ['Hesabını gör', 'Profil ekle', 'İstatistikler', 'Ayarlar']);
    await page.touchscreen.tap(345, 300); await page.waitForTimeout(350); assert.equal(await page.locator('.drawer').count(), 0, 'boşluğa dokununca kapanır');
    await openDrawer(); await page.mouse.move(220, 300); await page.mouse.down(); await page.mouse.move(80, 302, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(350); assert.equal(await page.locator('.drawer').count(), 0, 'sola kaydırınca kapanır');
    await openDrawer(); await page.mouse.move(220, 300); await page.mouse.down(); await page.mouse.move(190, 302, { steps: 6 }); await page.waitForTimeout(100); await page.mouse.up(); await page.waitForTimeout(300); assert.equal(await page.locator('.drawer').count(), 1, 'az kaydırınca geri gelir');
    await page.evaluate(() => PikapMobile.back()); await page.waitForTimeout(350); assert.equal(await page.locator('.drawer').count(), 0, 'geri tuşu kapatır');
    await openDrawer(); await page.tap('.drawer-stats'); await page.waitForTimeout(200); await page.shot('a-8-istatistik'); assert.ok(await page.locator('.stats-grid').isVisible()); await closeAll(page);
    await openDrawer(); await page.tap('.drawer-settings'); await page.waitForTimeout(150); assert.equal(await page.locator('.account-delete').isVisible(), false, 'tek profil silinmez'); await closeAll(page);

    // Şifreli ilk profil; ikinci profil kendi kaydıyla başlar, şarkılar ortaktır
    await account(page, 'login'); await page.fill('.login-card input', 'gizli1'); await page.tap('.login-card .welcome-go'); await page.waitForSelector('.login-card', { state: 'detached' }); await closeAll(page);
    await page.evaluate(() => PikapTheme.set({ color: 'blue' }));
    await openDrawer(); await mark(); await page.tap('.drawer-add'); await fresh();
    await page.waitForSelector('.welcome-intro'); await page.tap('.welcome'); await page.waitForSelector('.welcome-profiles button'); await page.waitForTimeout(900); await page.shot('a-9-yeni-profil');
    assert.equal(await page.inputValue('.welcome-form input'), '');
    // Vazgeçip dönünce şifre sorulur
    await mark(); await page.tap('.welcome-profiles button'); await fresh(); await page.waitForSelector('.welcome-login'); assert.equal(await page.locator('.welcome-who b').innerText(), 'Deniz');
    assert.equal(await page.locator('.welcome-profiles').count(), 0, 'yarım kalan profil saklanmaz');
    await page.fill('.welcome-form input', 'gizli1'); await page.tap('.welcome-go'); await page.waitForSelector('.welcome', { state: 'detached' });
    assert.equal((await stored(page, 'playlists')).length, 1); assert.equal((await stored(page, 'look')).color, 'blue');
    await openDrawer(); await mark(); await page.tap('.drawer-add'); await fresh(); await page.waitForSelector('.welcome-intro'); await page.tap('.welcome'); await page.waitForTimeout(900);
    await page.fill('.welcome-form input >> nth=0', 'Ece'); await page.tap('.welcome-go'); await page.waitForSelector('.welcome', { state: 'detached' });
    assert.match(await page.locator('#viewTitle').innerText(), /Ece!$/); assert.equal((await stored(page, 'playlists') || []).length, 0); assert.equal((await stored(page, 'look')).color, 'blue', 'özelleştirme sorulmaz, görünüm aynı kalır'); assert.equal(await stored(page, 'welcome-step'), null);
    await page.showSongs(); assert.equal(await page.locator('.track-row').count(), 3, 'şarkılar ortak'); await nav(page, 0);
    assert.ok(Object.values((await stored(page, 'tracks-v2')).tracks).every(track => track.playCount === 0), 'sayaçlar sıfırdan'); assert.equal(await page.evaluate(() => PikapPlayer.summary().seconds), 0);
    await openDrawer(); await page.waitForSelector('.profile-row'); await page.shot('a-10-profiller'); assert.equal(await page.locator('.profile-row svg').count(), 1, 'şifreli profil kilitli görünür'); await closeAll(page); await page.waitForTimeout(300);

    // Yedekte iki profil de var, şifre yok; geri yükleyince ikisi de durur
    await account(page, 'backup'); await page.tap('[data-cloud="drive"]'); await page.waitForFunction(() => window.lastBackup);
    const backup = JSON.parse(await page.evaluate(() => window.lastBackup.data)); assert.deepEqual(Object.keys(backup.profiles), ['1']); assert.ok(!JSON.stringify(backup).includes('hash'), 'şifre yedeğe girmez'); await closeAll(page);
    await account(page, 'backup'); await page.evaluate(data => PikapMobile.backupChosen(data), JSON.stringify(backup)); await mark(); await page.locator('.modal-btn-primary').last().tap(); await fresh(); await page.waitForTimeout(300);
    await openDrawer(); await page.waitForSelector('.profile-row'); assert.equal(await page.locator('.profile-row svg').count(), 1, 'geri yükleyince telefondaki şifre durur'); await closeAll(page); await page.waitForTimeout(300);

    // Bu profili silince ötekine geçilir
    await openDrawer(); await page.tap('.drawer-settings'); await page.tap('.account-delete'); await page.waitForTimeout(200); await page.shot('a-11-sil'); await mark(); await page.tap('.delete-profile .modal-btn-primary'); await fresh();
    await page.waitForSelector('.welcome-login'); await page.fill('.welcome-form input', 'gizli1'); await page.tap('.welcome-go'); await page.waitForSelector('.welcome', { state: 'detached' });
    assert.match(await page.locator('#viewTitle').innerText(), /Deniz!$/); assert.deepEqual(await page.evaluate(() => PikapProfiles.list()), []); assert.equal((await stored(page, 'playlists')).length, 1);
  }
  await Promise.all([search(), drawer()]);
  assert.deepEqual(errors, []);
});
