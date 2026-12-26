'use strict';
// Oynatıcı: kayan plak, yumuşak geçiş, şarkı görseli, uyku zamanlayıcısı: node tests/oynatici.cjs
const assert = require('node:assert/strict');
const { menu, account, closeAll } = require('./ortak.cjs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const shots = process.env.PIKAP_SHOTS;
const port = 5298;

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '../mobil/onizleme.cjs'), '--sessiz'], { env: { ...process.env, PIKAP_PORT: port } });
  let browser; const pageErrors = [];
  try {
    await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', reject); });
    browser = await chromium.launch({ channel: 'msedge', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
    const context = await browser.newContext({ locale: 'tr-TR', viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await context.addInitScript(() => {
      window.extraSounds = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) { window.extraSounds++; return start.apply(this, args); };
    });
    await context.addInitScript(() => localStorage.setItem('pikap:account', '{"remember":true,"password":null}')); // Karşılamayı hesap.cjs dener.
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = pageErrors;
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (['error', 'warning'].includes(message.type()) && !message.text().includes('404')) errors.push(message.text()); });
    const shot = name => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
    await page.goto(`http://localhost:${port}/uygulama.html`);
    await page.locator('.nav-add').tap();
    await page.tap('.song-picker > .popover-item');
    await page.tap('.song-picker .edit-save-btn');
    await page.waitForFunction(() => document.querySelector('.last-card') && !document.getElementById('persistNote').textContent);
    const showSongs = () => page.evaluate(() => PikapLibrary.openLibrary('added'));
    const touch = await context.newCDPSession(page);
    const finger = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const title = () => page.locator('#trackTitle').textContent();
    const color = () => page.locator('#platter').evaluate(node => getComputedStyle(node.querySelector('.label-face')).fill);
    const time = value => page.evaluate(value => { document.getElementById('audio').currentTime = value; }, value);
    const paused = () => page.evaluate(() => document.getElementById('audio').paused);

    // Basılı tutunca baloncuğun silik hali; bırakınca kaybolur
    const search = await page.locator('.mobile-nav button', { hasText: 'Ara' }).boundingBox();
    const glow = () => page.locator('.mobile-nav button', { hasText: 'Ara' }).locator('.nav-icon').evaluate(node => Number(getComputedStyle(node, '::after').opacity));
    assert.equal(await glow(), 0);
    await finger('touchStart', search.x + 30, search.y + 20);
    await page.waitForTimeout(400);
    assert.equal(await glow(), 1);
    await finger('touchEnd');
    await page.locator('.mobile-nav button', { hasText: 'Ana Sayfa' }).tap();
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.pressing').count(), 0);

    // Ses yavaşça açılır; şarkı dışında ses çıkmaz
    await showSongs(); await page.locator('.track-row .track-name').first().tap();
    await page.waitForFunction(() => document.getElementById('audio').volume === 1);
    await page.tap('#playBtn'); await page.waitForFunction(() => document.getElementById('audio').paused);
    await page.tap('#playBtn'); await page.waitForFunction(() => !document.getElementById('audio').paused);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.extraSounds), 0, 'plak sesi yok');

    // Plak parmakla kayar, yenisi başka renkte gelir
    const first = await title(), firstColor = await color();
    const disc = await page.locator('.platter-wrap').boundingBox(), y = disc.y + disc.height / 2, x = disc.x + disc.width / 2;
    const drag = async distance => {
      await finger('touchStart', x, y);
      for (let i = 1; i <= 6; i++) await finger('touchMove', x + distance * i / 6, y);
      await page.waitForTimeout(60);
      const moved = await page.locator('#platter').evaluate(node => parseFloat(node.style.translate));
      await finger('touchEnd');
      return moved;
    };
    assert.ok(await drag(-30) < -10, 'plak parmağı izler');
    await page.waitForTimeout(250);
    assert.equal(await title(), first, 'kısa hareket parçayı değiştirmez');
    await drag(-120);
    assert.equal(await page.locator('.platter.leaving').count(), 1, 'eski plak kayıp gider');
    assert.notEqual(await title(), first);
    assert.notEqual(await color(), firstColor);
    await page.waitForFunction(() => !document.querySelector('.leaving') && !document.querySelector('.lifted'));
    await drag(120);
    await page.waitForFunction(() => !document.querySelector('.leaving'));
    assert.equal(await title(), first, 'sağa kaydırmak öncekine döner');
    assert.equal(await color(), firstColor);
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').volume === 1);

    // Kesintisiz geçiş kapalıyken parça biterken ses kısılır, sonra sıradaki başlar (açık hâli tests/ses.cjs'te)
    await page.evaluate(() => PikapPlayback.open()); await page.waitForTimeout(150); await page.tap('.set-crossfade'); assert.equal(await page.evaluate(() => PikapPlayback.crossfade()), false, 'hızlı kaydırmadan sonraki ilk dokunuş kaybolmaz'); await page.tap('.stats-close');
    await time(17.5);
    await page.waitForFunction(() => { const { volume, currentTime } = document.getElementById('audio'); return currentTime > 18 && currentTime < 19.5 && volume < .3 && volume > 0; });
    await page.waitForFunction(old => document.getElementById('trackTitle').textContent !== old, first);
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').volume === 1);

    // Şarkı görseli: plağın göbeğinde durur, bildirim kapağına girer, yeniden açılınca kalır
    const second = await title();
    const png = Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement('canvas'), paint = canvas.getContext('2d');
      canvas.width = 800; canvas.height = 600;
      const sky = paint.createLinearGradient(0, 0, 0, 600); sky.addColorStop(0, '#27506b'); sky.addColorStop(1, '#e08a4a');
      paint.fillStyle = sky; paint.fillRect(0, 0, 800, 600);
      paint.fillStyle = '#f3d9a0'; paint.beginPath(); paint.arc(400, 330, 110, 0, 7); paint.fill();
      paint.fillStyle = '#1d2b36'; paint.fillRect(0, 430, 800, 170);
      return canvas.toDataURL().split(',')[1];
    }), 'base64');
    const before = await page.evaluate(() => window.lastNativeCover);
    assert.match(before, /^data:image\/jpeg;base64,/);
    await page.waitForTimeout(500); await shot('p-1-renkli');
    // Adın solunda başlayan iki satır, sağında ayarlar; altında önce çubuk, sonra düğmeler
    const place = selector => page.locator(selector).boundingBox();
    const [name, artist, tools, bar, play] = await Promise.all(['#trackTitle', '#trackSub', '.player-tools', '#seek', '#playBtn'].map(place));
    assert.ok(Math.abs(name.x - artist.x) <= 1 && artist.y > name.y && tools.x >= name.x + name.width && tools.y < artist.y + artist.height, 'ad solda, ayarlar sağda');
    assert.ok(bar.y > artist.y && play.y > bar.y, 'çubuk düğmelerin üstünde');
    assert.equal(await page.locator('.player-tools button').count(), 2);
    const editImage = async name => { await showSongs(); await menu(page.locator('.track-row', { hasText: name }), 'edit'); await page.tap('.edit-image-btn'); };
    const chooser = page.waitForEvent('filechooser');
    await editImage(second);
    await (await chooser).setFiles({ name: 'kapak.png', mimeType: 'image/png', buffer: png });
    await page.waitForSelector('#platter.has-image', { state: 'attached' });
    await page.waitForFunction(old => window.lastNativeCover !== old, before);
    await page.evaluate(() => PikapLibrary.openPlayer());
    await page.waitForTimeout(500); await shot('p-2-gorselli');
    if (shots) for (const [name, data] of [['p-kapak', before], ['p-kapak-gorselli', await page.evaluate(() => window.lastNativeCover)]]) require('node:fs').writeFileSync(path.join(shots, `${name}.jpg`), Buffer.from(data.split(',')[1], 'base64'));

    // Uyku zamanlayıcısı
    await page.tap('#sleepBtn'); await page.waitForTimeout(200); await shot('p-3-zamanlayici');
    await page.locator('.sleep-options button', { hasText: '15 dk' }).tap();
    assert.equal(await page.locator('#sleepBtn span').innerText(), '15');
    await shot('p-4-zamanlayici-acik');
    await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 15 * 60000 - 4000; }); // 4 saniye kaldı
    await time(2);
    await page.waitForFunction(() => { const { volume, paused } = document.getElementById('audio'); return !paused && volume < .3; });
    await page.waitForFunction(() => document.getElementById('audio').paused);
    assert.equal(await page.locator('#sleepBtn span').innerText(), '');
    await page.tap('#playBtn');
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').volume === 1);
    await page.tap('#sleepBtn');
    await page.locator('.sleep-options button', { hasText: 'Parça bitince' }).tap();
    const playing = await title();
    await time(19.6);
    await page.waitForFunction(() => document.getElementById('audio').ended && !document.getElementById('sleepBtn').classList.contains('active'));
    await page.waitForTimeout(500);
    assert.equal(await title(), playing, 'sıradaki parçaya geçmez');
    assert.equal(await paused(), true);
    await page.tap('#playBtn');
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').currentTime < 5);

    // Eklenenler: ilk sırada, silinemez, bütün parçalar içinde
    await page.tap('#playerClose'); await page.locator('.mobile-nav button').first().tap();
    assert.equal(await page.locator('.group-tile b').first().innerText(), 'Eklenenler');
    assert.equal(await page.locator('.track-row').count(), 0, 'ana sayfada parça listesi yok');
    await page.locator('.group-tile').first().locator('.group-box').tap();
    assert.equal(await page.locator('#viewTitle').innerText(), 'Eklenenler');
    for (const hidden of ['#groupBar']) assert.equal(await page.locator(hidden).isVisible(), false, hidden);
    assert.equal(await page.locator('.track-row').count(), 3);
    assert.deepEqual((await page.locator('.track-head > span').allInnerTexts()).map(text => text.trim()), ['#', 'Başlık', 'Albüm', 'Eklenme', '']);
    const cells = page.locator('.track-row').first();
    assert.match(await cells.locator('.track-date').innerText(), /^\d{1,2} \p{L}+ 20\d\d$/u); assert.match(await cells.locator('.track-time').innerText(), /^\d+:\d\d$/);
    assert.equal(await page.locator('.track-cover').evaluateAll(nodes => nodes.filter(node => node.style.backgroundImage.includes('data:image')).length), 1, 'görseli olan parçada görsel, ötekilerde plak');
    await page.waitForTimeout(450); await shot('b-3-eklenenler');
    await page.locator('.track-row', { hasText: second }).locator('.track-name').tap();

    // Ses ayarı ve görsel yeniden açılınca durur
    await page.tap('#playerClose'); await page.locator('.mobile-nav button').first().tap();
    await page.tap('#accountBtn'); await page.tap('.drawer-profile'); await page.waitForTimeout(200); await shot('p-5-hesap');
    await page.tap('.account-sound'); await page.tap('.set-normalize');
    assert.equal(await page.locator('.set-normalize').getAttribute('aria-checked'), 'false');
    await page.reload();
    await page.waitForSelector('.last-card .disc.has-image');
    await page.waitForTimeout(400); await shot('p-6-ana-sayfa');
    await page.locator('.last-info b').tap(); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.getElementById('audio').paused), true, 'açılışta kart yalnızca parçayı açar');
    await page.tap('#playBtn');
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').volume === 1);
    assert.equal(await page.evaluate(() => window.extraSounds), 0, 'plak sesi yok');
    assert.equal(await title(), second);

    // Yedekleme: OneDrive yoksa başka yol sunar; geri yükleyince beğeni, görsel ve ad geri gelir
    const openBackup = async () => { await account(page, 'backup'); await page.waitForFunction(() => document.querySelector('.backup-note').textContent); };
    const note = text => page.waitForFunction(text => document.querySelector('.backup-note').textContent.includes(text), text);
    await page.tap('#playerClose'); await page.locator('.mobile-nav button').first().tap();
    await openBackup();
    assert.match(await page.locator('.backup-songs').innerText(), /MB/);
    await note('Henüz yedek almadın'); await page.waitForTimeout(200); await shot('y-1-yedek');
    await page.evaluate(() => { window.withoutOneDrive = true; });
    await page.tap('[data-cloud="onedrive"]');
    await note('bulunamadı'); await shot('y-2-onedrive-yok');
    assert.ok(await page.locator('.update-browser').isVisible());
    await page.evaluate(() => { window.withoutOneDrive = false; });
    await page.tap('[data-cloud="onedrive"]');
    await note('Yedek hazır.');
    const backup = await page.evaluate(() => ({ songs: window.lastBackup.songs.length, data: JSON.parse(window.lastBackup.data) }));
    assert.equal(backup.songs, 3);
    assert.equal(Object.keys(backup.data.images).length, 1);
    await page.tap('.backup-songs input');
    await page.tap('[data-cloud="onedrive"]');
    await page.waitForFunction(() => window.lastBackup.songs.length === 0);
    await note('Yedek hazır.');
    assert.equal(await page.evaluate(() => window.lastBackup.cloud), 'onedrive');
    await page.tap('[data-cloud="drive"]');
    await page.waitForFunction(() => window.lastBackup.cloud === 'drive');
    await note('Yedek hazır. Google Drive');
    await closeAll(page);
    await showSongs(); await menu(page.locator('.track-row').last(), 'remove'); await page.tap('.modal-btn-primary');
    assert.equal(await page.locator('.track-row').count(), 2);
    await page.locator('.mobile-nav button').first().tap();
    await openBackup(); await note('Son yedek'); await note('Google Drive');
    await page.evaluate(() => PikapMobile.backupChosen('bozuk')); await note('Pikap yedeği değil');
    await page.tap('.backup-actions .modal-btn-secondary');
    assert.match(await page.locator('.modal-message').last().innerText(), /3 parça var, şarkı dosyaları yok/);
    await page.waitForTimeout(200); await shot('y-3-geri-yukle');
    await Promise.all([page.waitForEvent('load'), page.locator('.modal-btn-primary', { hasText: 'Geri yükle' }).tap()]);
    await page.waitForSelector('.last-card .disc.has-image');
    await showSongs(); assert.equal(await page.locator('.track-row').count(), 3, 'parça yedekten döner');
    await page.locator('.mobile-nav button').first().tap();
    await page.locator('.last-info b').tap();

    await editImage(second);
    await page.locator('.modal-overlay button', { hasText: 'Görseli kaldır' }).tap();
    await page.waitForFunction(() => !document.querySelector('.has-image'));
    assert.deepEqual(errors, []);
    console.log('Oynatıcı kontrolleri geçti.');
  } catch (error) { console.error('Sayfa hataları:', pageErrors); throw error;
  } finally {
    await browser?.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
