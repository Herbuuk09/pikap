'use strict';
// Oynatıcı: kayan plak, plak sesi, yumuşak geçiş, şarkı görseli, uyku zamanlayıcısı: node tests/oynatici.cjs
const assert = require('node:assert/strict');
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
      window.needles = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) { window.needles++; return start.apply(this, args); };
    });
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
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length >= 3 && !document.getElementById('persistNote').textContent);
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

    // Plak sesi yalnızca plak başlarken çıkar; ses yavaşça açılır
    await page.locator('.track-row .track-name').first().tap();
    await page.waitForFunction(() => window.needles === 1 && document.getElementById('audio').volume === 1);
    await page.tap('#playBtn'); await page.waitForFunction(() => document.getElementById('audio').paused);
    await page.tap('#playBtn'); await page.waitForFunction(() => !document.getElementById('audio').paused);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.needles), 1, 'duraklatıp sürdürmek plağı yeniden başlatmaz');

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
    await page.waitForFunction(() => !document.querySelector('.leaving') && !document.querySelector('.lifted') && window.needles === 2);
    await drag(120);
    await page.waitForFunction(() => !document.querySelector('.leaving'));
    assert.equal(await title(), first, 'sağa kaydırmak öncekine döner');
    assert.equal(await color(), firstColor);
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').volume === 1);

    // Kesintisiz geçiş kapalıyken parça biterken ses kısılır, sonra sıradaki başlar (açık hâli tests/ses.cjs'te)
    await page.evaluate(() => PikapPlayback.open()); await page.tap('.set-crossfade'); await page.tap('.stats-close');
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
    const chooser = page.waitForEvent('filechooser');
    await page.tap('#imageBtn');
    await (await chooser).setFiles({ name: 'kapak.png', mimeType: 'image/png', buffer: png });
    await page.waitForSelector('#platter.has-image');
    await page.waitForFunction(old => window.lastNativeCover !== old, before);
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

    // Beğenilenler: ilk sırada, silinemez; alevle eklenir ve çıkarılır
    await page.tap('#likeBtn');
    assert.equal(await page.locator('#likeBtn').getAttribute('aria-pressed'), 'true');
    await page.waitForTimeout(450); await shot('b-1-oynatici');
    await page.tap('#playerClose');
    assert.equal(await page.locator('.like-btn.liked').count(), 1, 'satırdaki alev de yanar');
    assert.equal(await page.locator('.group-tile b').first().innerText(), 'Beğenilenler');
    assert.equal(await page.locator('.group-tile').first().locator('.group-image-btn').count(), 0);
    await page.locator('.like-btn:not(.liked)').first().evaluate(node => node.scrollIntoView({ block: 'center' }));
    await page.locator('.like-btn:not(.liked)').first().tap();
    assert.equal(await page.locator('.like-btn.liked').count(), 2);
    assert.equal(await page.evaluate(() => document.body.classList.contains('player-open')), false, 'alev parçayı çalmaz');
    await page.waitForTimeout(450); await shot('b-2-ana-sayfa');
    await page.locator('.group-tile').first().locator('.group-box').tap();
    assert.equal(await page.locator('#viewTitle').innerText(), 'Beğenilenler');
    assert.equal(await page.locator('#groupDelete').isVisible(), false, 'silinemez');
    assert.equal(await page.locator('.track-row').count(), 2);
    assert.ok((await page.locator('#viewTitle').boundingBox()).y >= 0, 'sayfa başlığı yerinde durur');
    await page.waitForTimeout(450); await shot('b-3-begenilenler');
    await page.locator('.track-row .track-name').first().tap();
    const queue = new Set();
    for (let i = 0; i < 3; i++) { queue.add(await title()); await page.evaluate(() => PikapPlayer.next()); }
    assert.equal(queue.size, 2, 'sıra yalnızca beğenilenlerdir');
    await page.tap('#playerClose');
    await page.locator('.mobile-nav button', { hasText: 'Kitaplığın' }).tap();
    await page.locator('.group-grid .group-tile').first().locator('.group-box').tap();
    await page.tap('#groupAddTracksBtn');
    await page.locator('.group-track-list input:not(:checked)').first().tap();
    await page.tap('.edit-save-btn');
    assert.equal(await page.locator('.track-row').count(), 3, 'mevcut parçalardan da eklenir');
    await page.locator('.like-btn').last().tap();
    await page.locator('.like-btn').last().tap();
    assert.equal(await page.locator('.track-row').count(), 1, 'çıkarınca listeden düşer');
    const kept = await page.locator('.track-row .track-name').innerText();
    await page.locator('.mobile-nav button', { hasText: 'Ana Sayfa' }).tap();
    await page.locator('.track-row', { hasText: second }).locator('.track-name').tap();

    // Ses kapatılabilir; ayar ve görsel yeniden açılınca durur
    await page.tap('#playerClose');
    await page.tap('#accountBtn'); await page.waitForTimeout(200); await shot('p-5-hesap');
    await page.tap('.account-sound'); await page.tap('.set-needle');
    assert.equal(await page.locator('.set-needle').getAttribute('aria-checked'), 'false');
    await page.reload();
    await page.waitForSelector('.last-card .disc.has-image');
    await page.waitForTimeout(400); await shot('p-6-ana-sayfa');
    await page.locator('.last-info b').tap();
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').volume === 1);
    assert.equal(await page.evaluate(() => window.needles), 0, 'kapalıyken plak sesi çıkmaz');
    assert.equal(await title(), second);
    assert.deepEqual(await page.locator('.track-row:has(.liked) .track-name').allTextContents(), [kept], 'beğeniler kalıcıdır');

    // Yedekleme: OneDrive yoksa başka yol sunar; geri yükleyince beğeni, görsel ve ad geri gelir
    const openBackup = async () => { await page.tap('#accountBtn'); await page.tap('.account-backup'); await page.waitForFunction(() => document.querySelector('.backup-note').textContent); };
    const note = text => page.waitForFunction(text => document.querySelector('.backup-note').textContent.includes(text), text);
    await page.tap('#playerClose');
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
    await page.tap('.stats-close');
    const liked = () => page.locator('.track-row:has(.liked) .track-name').allTextContents();
    await page.locator('.like-btn.liked').evaluate(node => node.scrollIntoView({ block: 'center' }));
    await page.locator('.like-btn.liked').tap();
    assert.deepEqual(await liked(), []);
    await openBackup(); await note('Son yedek'); await note('Google Drive');
    await page.evaluate(() => PikapMobile.backupChosen('bozuk')); await note('Pikap yedeği değil');
    await page.tap('.backup-actions .modal-btn-secondary');
    assert.match(await page.locator('.modal-message').last().innerText(), /3 parça var, şarkı dosyaları yok/);
    await page.waitForTimeout(200); await shot('y-3-geri-yukle');
    await Promise.all([page.waitForEvent('load'), page.locator('.modal-btn-primary', { hasText: 'Geri yükle' }).tap()]);
    await page.waitForSelector('.last-card .disc.has-image');
    assert.deepEqual(await liked(), [kept], 'beğeni yedekten döner');
    assert.equal(await page.locator('.track-row').count(), 3);
    await page.locator('.last-info b').tap();

    await page.tap('#imageBtn');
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
