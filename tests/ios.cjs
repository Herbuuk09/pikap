'use strict';
// iPhone sürümü: kurulum, kalıcı şarkılar, internetsiz açılış ve güncelleme. Kurulu Microsoft Edge ile, iPhone ekranı taklit edilerek dener.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { build } = require('../ios/derle.cjs');
const { version } = require('../package.json');
const shots = process.env.PIKAP_SHOTS;
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function wav(seconds) {
  const samples = 8000 * seconds, data = Buffer.alloc(44 + samples, 128);
  data.write('RIFF', 0); data.writeUInt32LE(36 + samples, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(8000, 24); data.writeUInt32LE(8000, 28);
  data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34); data.write('data', 36); data.writeUInt32LE(samples, 40);
  return data;
}
// Etiketleri olan, içi boş bir MP3
function tagged(title, artist) {
  const frame = (id, text) => { const body = Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(text, 'utf16le')]), head = Buffer.alloc(10); head.write(id); head.writeUInt32BE(body.length, 4); return Buffer.concat([head, body]); };
  const frames = Buffer.concat([frame('TIT2', title), frame('TPE1', artist)]);
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, frames.length >> 7, frames.length & 127]), frames, Buffer.alloc(64)]);
}

(async () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'pikap-ios-'));
  build(site);
  const server = http.createServer((request, response) => {
    const name = new URL(request.url, 'http://x').pathname.replace(/^\/pikap\//, '') || 'index.html';
    fs.readFile(path.join(site, name), (error, data) => error ? response.writeHead(404).end() : response.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'text/plain' }).end(data));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = `http://localhost:${server.address().port}/pikap/`;
  const browser = await chromium.launch({ channel: 'msedge', args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const options = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' };
    const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

    // Safari sekmesi: kurulum anlatılır
    const tab = await browser.newContext(options), visitor = await tab.newPage();
    await visitor.goto(address);
    assert.match(await visitor.locator('.install-guide').innerText(), /Ana Ekrana Ekle/);
    await visitor.waitForTimeout(300); await shot(visitor, 'ios-1-kurulum');
    await tab.close();

    // Ana ekrandan açılmış uygulama
    const context = await browser.newContext(options);
    await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(address);
    assert.equal(await page.locator('.install-guide').count(), 0);
    const add = async files => {
      const chooser = page.waitForEvent('filechooser');
      await page.locator('.nav-add').tap();
      await (await chooser).setFiles(files);
    };
    await add([{ name: 'Bir.wav', mimeType: 'audio/wav', buffer: wav(20) }, { name: 'İki.wav', mimeType: 'audio/wav', buffer: wav(21) }, { name: 'dosya.mp3', mimeType: 'audio/mpeg', buffer: tagged('Şarkı ğüİ', 'Çınar') }]);
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 3 && !document.getElementById('persistNote').textContent);
    assert.match(await page.locator('.track-row').nth(2).innerText(), /Şarkı ğüİ\s+Çınar/, 'MP3 etiketleri okunur');
    await page.locator('.track-row .track-name').first().tap();
    await page.waitForFunction(() => { const audio = document.getElementById('audio'); return !audio.paused && audio.currentTime > 0.2; });
    assert.deepEqual(await page.evaluate(() => [navigator.mediaSession.metadata.title, navigator.mediaSession.playbackState]), ['Bir', 'playing']);
    await page.waitForTimeout(400); await shot(page, 'ios-2-oynatici');
    await page.tap('#playerClose');

    // İnternet kapalıyken yeniden açılır, şarkılar durur ve çalar
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    server.closeAllConnections();
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 3);
    await page.locator('.track-row .track-name').nth(1).tap();
    await page.waitForFunction(() => { const audio = document.getElementById('audio'); return !audio.paused && audio.currentTime > 0.2; });
    await page.tap('#playerClose');
    await page.tap('#accountBtn'); await page.tap('.account-update');
    await page.waitForFunction(() => /Kontrol edilemedi/.test(document.querySelector('.account-update').innerText));
    await page.tap('.stats-close');
    await context.setOffline(false);

    // Silme kalıcıdır
    await page.locator('.track-row').nth(2).locator('.remove-btn').tap();
    assert.match(await page.locator('.modal-message').innerText(), /Pikap'a kaydedilen/);
    await page.tap('.modal-btn-primary');
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 2);

    // Güncelleme: sorulur, onaylanınca geçilir, şarkılar kalır
    await page.tap('#accountBtn'); await page.tap('.account-update');
    await page.waitForFunction(() => /Uygulama güncel/.test(document.querySelector('.account-update').innerText));
    await page.tap('.stats-close');
    build(site, '99.0.0');
    await page.reload();
    await page.waitForSelector('.update-card');
    assert.equal(await page.evaluate(() => PikapNative.version()), version, 'onaysız geçilmez');
    await Promise.all([page.waitForEvent('load'), page.locator('.update-card .modal-btn-primary').tap()]);
    await page.waitForFunction(() => PikapNative.version() === '99.0.0' && document.querySelectorAll('.track-row').length === 2);
    assert.equal(await page.locator('.update-card').count(), 0);
    await page.waitForTimeout(400); await shot(page, 'ios-3-ana-sayfa');
    assert.equal((await page.evaluate(() => caches.keys())).length, 1, 'eski dosyalar temizlenir');
    assert.deepEqual(errors, []);
    console.log('iPhone sürümü kontrolleri geçti.');
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
    fs.rmSync(site, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
