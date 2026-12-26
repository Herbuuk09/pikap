'use strict';
// Telefon arayüzünü Edge'de gerçek dokunma olaylarıyla dener: node tests/mobil.cjs
const assert = require('node:assert/strict');
const { menu, account, closeAll } = require('./ortak.cjs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const shots = process.env.PIKAP_SHOTS;
const port = 5299;

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '../mobil/onizleme.cjs'), '--sessiz'], { env: { ...process.env, PIKAP_PORT: port } });
  let browser;
  try {
    await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', reject); });
    browser = await chromium.launch({ channel: 'msedge', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
    const context = await browser.newContext({ locale: 'tr-TR', viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    // Üç sabit deneme sesi: kullanıcının müzik klasöründen bağımsız çalışır.
    await context.addInitScript(() => localStorage.setItem('pikap:account', '{"remember":true,"password":null}')); // Karşılamayı hesap.cjs dener.
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !message.text().includes('404')) errors.push(message.text()); });
    const shot = name => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
    const settle = () => page.waitForTimeout(500);
    const onScreen = selector => page.locator(selector).evaluate(node => { const r = node.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; });
    const nav = name => page.locator('.mobile-nav button', { hasText: name }).tap();
    const playerOpen = () => page.evaluate(() => document.body.classList.contains('player-open'));
    const isPlayingRow = index => page.waitForFunction(i => document.querySelectorAll('.track-row')[i].classList.contains('playing') && !document.getElementById('audio').paused, index);
    // Play Store sürümü güncelleme düğmesi göstermez, yalnızca sürümü yazar
    await page.goto(`http://localhost:${port}/uygulama.html?magaza`);
    await account(page, 'settings');
    assert.equal(await page.locator('.account-update').isDisabled(), true);
    assert.equal((await page.locator('.account-update').innerText()).trim(), 'Yüklü sürüm: önizleme');
    await page.goto(`http://localhost:${port}/uygulama.html`);

    await page.waitForSelector('.mobile-nav');
    assert.deepEqual(await page.locator('.mobile-nav button').allInnerTexts(), ['Ana Sayfa', 'Ara', 'Kitaplığın', 'Ekle']);
    await shot('1-bos');
    await nav('Ekle');
    assert.equal(await page.locator('.nav-add .bubble').count(), 1, 'Ekle baloncuğu yayılır');
    await page.waitForSelector('.song-picker .popover-item');
    await page.waitForFunction(() => !document.querySelector('.nav-add .bubble'));
    await shot('2-secici');
    await page.tap('.song-picker > .popover-item');
    await page.tap('.song-picker .edit-save-btn');
    await page.waitForFunction(() => document.querySelector('.last-card') && !document.getElementById('persistNote').textContent);
    const showSongs = () => page.evaluate(() => PikapLibrary.openLibrary('added'));
    assert.equal(await page.locator('.track-row').count(), 0, 'ana sayfada parça listesi yok');
    for (const hidden of ['#searchInput', '#libraryLayout', '#groupBack', '#groupBar', '#groupCover']) assert.equal(await page.locator(hidden).isVisible(), false, `ana sayfada ${hidden} olmamalı`);
    await showSongs();
    const count = await page.locator('.track-row').count();
    assert.ok(count >= 3);

    const row = index => page.locator('.track-row').nth(index);
    // Güncelleme sorusu
    await page.evaluate(() => PikapMobile.updateAvailable('9.8.7'));
    assert.match(await page.locator('.update-card').innerText(), /9\.8\.7/);
    await page.waitForTimeout(300); await shot('2-guncelleme');
    assert.equal(await page.evaluate(() => PikapMobile.back()), true);
    assert.equal(await page.locator('.update-card').count(), 0);
    assert.equal(await page.evaluate(() => Boolean(window.updateOpened)), false, 'geri tuşu güncellemez');
    await page.evaluate(() => PikapMobile.updateAvailable('9.8.7'));
    await page.tap('.update-card .modal-btn-primary');
    assert.match(await page.locator('.update-card .modal-message').innerText(), /İndiriliyor/);
    assert.equal(await page.locator('.update-card .modal-btn-primary').isDisabled(), true);
    await shot('2-indiriliyor');
    await page.waitForSelector('.update-browser', { state: 'visible' });
    assert.equal(await page.locator('.update-card .modal-btn-primary').innerText(), 'Tekrar dene');
    await page.tap('.update-browser');
    assert.equal(await page.evaluate(() => window.updateOpened), true);
    assert.equal(await page.locator('.update-card').count(), 0);
    // Zaten ekli şarkılar yeniden eklenmez, vazgeçince bir şey olmaz
    await page.evaluate(() => PikapMobile.songs([]));
    assert.equal(await page.locator('.modal-overlay').count(), 0);
    await nav('Ekle');
    await page.tap('.song-picker > .popover-item');
    await page.tap('.song-picker .edit-save-btn');
    assert.match(await page.locator('.song-picker').innerText(), /Zaten ekli/);
    await page.evaluate(() => PikapMobile.back());
    assert.equal(await page.locator('.track-row').count(), count);
    // Selamlama ve hesap
    await nav('Ana Sayfa');
    const heading = () => page.locator('#viewTitle').innerText();
    assert.match(await heading(), /^(Günaydın|İyi günler|İyi akşamlar|İyi geceler)!$/);
    assert.deepEqual(await page.evaluate(() => [4, 5, 12, 18, 23].map(hour => PikapAccount.greeting(hour))), ['İyi geceler!', 'Günaydın!', 'İyi günler!', 'İyi akşamlar!', 'İyi geceler!']);
    assert.equal(await page.locator('.last-info small').innerText(), 'Dinlemeye başla');
    assert.equal(await page.locator('.shelf:visible').count(), 0, 'henüz bir şey çalınmadı');
    await page.tap('#accountBtn'); await page.tap('.drawer-profile');
    await page.tap('.account-name'); await page.fill('.account-card input', '  irem <b> ');
    await shot('2-hesap');
    await page.press('.account-card input', 'Enter'); assert.equal(await page.inputValue('.account-card input'), 'irem <b>'); await closeAll(page);
    assert.match(await heading(), / irem <b>!$/);
    assert.equal(await page.locator('#accountBtn').innerText(), 'İ');
    await account(page, 'update');
    await page.waitForFunction(() => /Uygulama güncel/.test(document.querySelector('.account-update').innerText));
    assert.equal(await page.evaluate(() => PikapMobile.back()), true);
    assert.equal(await page.evaluate(() => PikapMobile.back()), true);
    assert.equal(await page.locator('.account-card').count(), 0);
    await showSongs(); await row(1).locator('.track-name').tap();
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').currentTime > 0.2);
    assert.ok(await row(1).evaluate(node => node.classList.contains('playing')));
    assert.equal(await page.evaluate(() => window.lastNativeState[2]), true, 'bildirim çalıyor');
    assert.equal(await playerOpen(), true, 'parçaya dokununca oynatıcı açılır');
    await settle(); await shot('3-oynatici');
    await page.tap('#playerClose');
    assert.equal(await playerOpen(), false);
    await settle(); await shot('3-ana-sayfa');
    await showSongs(); await row(1).locator('.track-name').tap();
    assert.equal(await playerOpen(), true);
    assert.equal(await page.evaluate(() => document.getElementById('audio').paused), false, 'çalan parçaya dokunmak durdurmaz');
    assert.equal(await page.evaluate(() => PikapMobile.back()), true);

    // Bildirim ve kulaklık komutları
    await showSongs();
    await page.evaluate(() => PikapMobile.command('seek', 10));
    await page.waitForFunction(() => document.getElementById('audio').currentTime >= 10 && window.lastNativeState[4] >= 9);
    await page.waitForFunction(() => { const played = Number(document.getElementById('seek').style.getPropertyValue('--played')); return played >= .5 && played < .7; }); // 20 saniyelik parçanın yarısı dolu
    await page.evaluate(() => PikapMobile.command('next', 0));
    await page.waitForFunction(() => document.querySelectorAll('.track-row')[2].classList.contains('playing') && !document.getElementById('audio').paused);
    await page.evaluate(() => PikapMobile.command('toggle', 0));
    await page.waitForFunction(() => document.getElementById('audio').paused && window.lastNativeState[2] === false);
    await page.tap('.now-play');
    await page.waitForFunction(() => !document.getElementById('audio').paused);

    // Parça bitince sıradakine geçer
    await page.evaluate(() => { const audio = document.getElementById('audio'); audio.currentTime = audio.duration - 0.3; });
    await page.waitForFunction(() => !document.querySelectorAll('.track-row')[2].classList.contains('playing') && !document.getElementById('audio').paused);
    assert.equal(await playerOpen(), false, 'sıradaki parça kendiliğinden başlayınca ekran değişmez');

    // Çalma şeridini kaydırma: sola sonraki, sağa önceki, kısa hareket hiçbiri
    assert.equal(await page.locator('.now-next').count(), 0);
    const swipe = async distance => {
      const bar = await page.locator('.now-info').boundingBox();
      const x = bar.x + bar.width / 2, y = bar.y + bar.height / 2;
      const touch = await context.newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 6; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + distance * i / 6, y }] });
      await page.waitForTimeout(250); // Parmak kaldırılmadan bekler. Burada ekran görüntüsü alınmaz: dokunma benzetimini bozar.
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await settle();
    };
    const title = () => page.locator('.now-info b').innerText();
    const first = await title();
    await swipe(-30); assert.equal(await title(), first, 'kısa kaydırma');
    await swipe(-100); assert.notEqual(await title(), first, 'sonraki');
    await swipe(100); assert.equal(await title(), first, 'önceki');
    assert.equal(await playerOpen(), false, 'kaydırmak oynatıcıyı açmaz');
    assert.equal(await page.evaluate(() => document.getElementById('audio').paused), false);
    await page.tap('.now-play');
    await page.waitForFunction(() => document.getElementById('audio').paused);
    await swipe(-100);
    assert.notEqual(await title(), first);
    assert.equal(await page.evaluate(() => document.getElementById('audio').paused), true, 'duraklatılmışken kaydırmak başlatmaz');
    await swipe(100); await page.tap('.now-play');

    // Tek baloncuk vardır ve seçimle birlikte kayar
    assert.equal(await page.locator('.mobile-nav .bubble').count(), 1);
    assert.equal(await page.locator('.playlist .bubble').count(), 1);
    await nav('Ana Sayfa'); await settle();
    await page.locator('.mobile-nav button', { hasText: 'Kitaplığın' }).tap();
    assert.deepEqual(await page.evaluate(() => document.querySelector('.mobile-nav .active .bubble').getAnimations().length), 1, 'alttaki baloncuk kayar');
    assert.equal(await page.locator('.track-row').count(), 0, 'kitaplıkta yalnızca gruplar durur');
    await settle();
    assert.ok(await page.evaluate(() => { const [a, b] = ['.bubble', ''].map(s => document.querySelector(`.mobile-nav .active .nav-icon ${s}`.trim()).getBoundingClientRect()); return Math.abs(a.x - b.x) < 1 && Math.abs(a.width - b.width) < 1; }), 'baloncuk yerine oturur');
    await nav('Ana Sayfa');
    assert.ok(await page.evaluate(() => document.fonts.check('600 16px Inter', 'Şarkı ğüİı')), 'Inter yüklü');

    // Son dinlenen kartı ve son çalınanlar
    const card = () => page.locator('.last-info b').innerText();
    assert.equal(await card(), await title());
    const older = await page.locator('.shelf button b').first().innerText();
    assert.notEqual(older, await card(), 'karttaki parça rafta tekrar etmez');
    await page.locator('.last-play').tap();
    await page.waitForFunction(() => document.getElementById('audio').paused);
    assert.equal(await playerOpen(), false);
    await page.locator('.last-play').tap();
    await page.waitForFunction(() => !document.getElementById('audio').paused);
    assert.equal(await playerOpen(), false, 'karttaki oynat düğmesi oynatıcıyı açmaz');
    // Parça sayfasında alttaki menü ve şerit görünmez, kapatınca geri gelir
    await page.locator('.last-info b').tap(); await settle(); await shot('3-parca-sayfasi');
    assert.deepEqual(await page.evaluate(() => { const dock = document.querySelector('.dock'); return [getComputedStyle(dock).visibility, dock.getBoundingClientRect().top >= innerHeight]; }), ['hidden', true]);
    await page.tap('#playerClose'); await settle();
    assert.ok(await page.evaluate(() => { const dock = document.querySelector('.dock'); return getComputedStyle(dock).visibility === 'visible' && dock.getBoundingClientRect().bottom <= innerHeight; }));
    // Şeritte başka parça varken de yalnızca karttaki parçayı çalar
    await page.locator('.last-play').tap();
    await page.waitForFunction(() => document.getElementById('audio').paused && !document.querySelector('.last-card.playing')); // Duraklatma arayüze de yansısın
    await page.evaluate(() => PikapPlayer.next());
    assert.notEqual(await title(), await card());
    await page.locator('.last-play').tap();
    await page.waitForFunction(() => !document.getElementById('audio').paused);
    assert.equal(await title(), await card());
    assert.equal(await playerOpen(), false, 'başka parça varken de oynatıcıyı açmaz');
    await page.locator('.last-info b').tap();
    assert.equal(await playerOpen(), true, 'kartın geri kalanı oynatıcıyı açar');
    assert.equal(await page.evaluate(() => document.getElementById('audio').paused), false, 'çalan parça çalmaya devam eder');
    await page.tap('#playerClose');
    await page.locator('.last-play').tap();
    await page.waitForFunction(() => document.getElementById('audio').paused && !document.querySelector('.last-card.playing'));
    await page.locator('.last-info b').tap(); await settle();
    assert.equal(await playerOpen(), true);
    assert.equal(await page.evaluate(() => document.getElementById('audio').paused), true, 'duraklatılmış parça yalnızca açılır, çalmaz');
    // Alt şeritteki ince çizgi parçanın neresinde olunduğunu gösterir
    await page.tap('#playerClose');
    await page.evaluate(() => { const audio = document.getElementById('audio'); audio.currentTime = audio.duration / 2; });
    await page.waitForFunction(() => Math.abs(parseFloat(document.querySelector('.now-line').style.getPropertyValue('--played')) - .5) < .05);
    await shot('4-serit-cizgisi');
    await page.evaluate(() => PikapPlayer.next());
    assert.notEqual(await title(), await card());
    assert.ok(await page.evaluate(() => parseFloat(document.querySelector('.now-line').style.getPropertyValue('--played')) < .1), 'yeni parçada çizgi başa döner');
    await page.evaluate(() => document.getElementById('audio').pause());
    await page.locator('.last-info b').tap();
    await page.waitForFunction(() => !document.getElementById('audio').paused);
    assert.equal(await playerOpen(), true);
    await page.tap('#playerClose');
    await page.locator('.now-info b').waitFor(); // Şerit yerine kayarak döner.
    assert.equal(await title(), await card(), 'açık olmayan parça açılıp çalar');
    assert.deepEqual(await page.evaluate(() => ['.playlist', '.deck', '.shelf'].map(s => getComputedStyle(document.querySelector(s)).scrollbarWidth)), ['none', 'none', 'none']);
    await page.locator('.shelf button').first().tap();
    assert.equal(await playerOpen(), true);
    await page.waitForFunction(name => document.querySelector('.last-info b').textContent === name, older);
    await page.tap('#playerClose'); await settle(); await shot('4-ana-sayfa-dolu');

    // Uzun basma menüyü açar, Seç seçimi başlatır; sonraki dokunuşlar seçime ekler, geri tuşu seçimi temizler
    const client = await context.newCDPSession(page);
    await showSongs();
    await row(0).evaluate(node => node.scrollIntoView({ block: 'center' }));
    const box = await row(0).locator('.track-name').boundingBox();
    const point = { x: box.x + 20, y: box.y + 5 };
    const longPress = async () => {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await page.waitForTimeout(700);
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await longPress();
    assert.equal(await page.locator('.track-menu').count(), 1, 'uzun basma, parmak kalkınca menü kapanmaz');
    await page.tap('.menu-select');
    assert.equal(await page.locator('.track-row.selected').count(), 1);
    assert.equal(await playerOpen(), false, 'uzun basma altındaki öğeyi açmaz');
    await row(1).locator('.track-name').tap();
    assert.equal(await page.locator('.track-row.selected').count(), 2);
    await shot('4-secim');
    assert.equal(await page.evaluate(() => PikapMobile.back()), true);
    assert.equal(await page.locator('.track-row.selected').count(), 0);

    // Seçilenlerden grup
    await row(0).evaluate(node => node.scrollIntoView({ block: 'center' }));
    const again = await row(0).locator('.track-name').boundingBox();
    point.y = again.y + 5;
    await longPress(); await page.tap('.menu-select');
    await page.tap('#selectionCreateGroupBtn');
    await page.fill('.group-modal-input', 'Yol');
    await page.tap('.modal-btn-primary');
    assert.equal(await page.locator('.track-row').count(), 1);
    assert.equal(await heading(), 'Yol');
    await shot('5-kitaplik');
    // Gruptan çalınca sıra grupta kalır; sayfa değişince bozulmaz
    await row(0).locator('.track-name').tap();
    assert.equal(await page.locator('#nextBtn').isDisabled(), true, 'tek parçalık grup');
    await showSongs();
    assert.equal(await page.locator('.track-row').count(), count);
    assert.equal(await page.locator('#nextBtn').isDisabled(), true);

    // Ana sayfadaki grup kutuları: boş başlar, görsel eklenir
    const box1 = page.locator('.group-tile', { hasText: 'Yol' }), picture = () => box1.locator('.group-box').evaluate(node => node.style.backgroundImage);
    // En çok dinlenenler: süreye göre sıralı, dokununca çalar
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('pikap:tracks-v2')), seconds = [30, 300, 5];
      Object.values(saved.tracks).sort((a, b) => a.id - b.id).forEach((track, index) => { track.totalListeningSeconds = seconds[index] || 0; });
      if (!document.getElementById('audio').paused) document.getElementById('audio').pause();
      window.addEventListener('pagehide', () => localStorage.setItem('pikap:tracks-v2', JSON.stringify(saved)));
    });
    await page.reload();
    await page.waitForSelector('.last-card');
    const most = page.locator('.most-played button');
    assert.deepEqual(await most.locator('span').allInnerTexts(), ['5 dk', "1 dk'dan az"], 'çok az dinlenen girmez');
    assert.equal(await most.first().locator('b').innerText(), 'Deneme sesi 2');
    await most.first().scrollIntoViewIfNeeded(); await settle(); await shot('5-en-cok');
    await most.first().tap();
    assert.equal(await playerOpen(), true);
    assert.equal(await page.locator('#trackTitle').textContent(), 'Deneme sesi 2');
    await page.tap('#playerClose');
    const headings = await page.locator('.home-top h2').allInnerTexts();
    assert.deepEqual(headings.slice(-2), ['Çalma Listelerin', 'En çok dinlediklerin']);
    assert.equal(await picture(), '');
    const png = Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement('canvas'), paint = canvas.getContext('2d');
      canvas.width = 900; canvas.height = 500;
      paint.fillStyle = '#4f7f86'; paint.fillRect(0, 0, 900, 500);
      paint.fillStyle = '#dba63c'; paint.arc(450, 250, 150, 0, 7); paint.fill();
      return canvas.toDataURL().split(',')[1];
    }), 'base64');
    const pick = async (target, file) => { const chooser = page.waitForEvent('filechooser'); await target.tap(); await (await chooser).setFiles(file); };
    const openBox = async name => { await nav('Kitaplığın'); await page.locator('.group-grid .group-tile', { hasText: name }).locator('.group-box').tap(); assert.equal(await heading(), name); };
    const imageCount = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('group-image')).length);
    assert.equal(await box1.locator('button').count(), 1, 'kutuda görsel düğmesi yok');
    // Kapak, ad ve açıklama Ayrıntılar'da; Kaydet'e basılmadan değişmez
    await openBox('Yol'); await page.tap('#groupDetailsBtn'); await settle(); await shot('5-ayrinti-bos');
    assert.equal(await page.inputValue('#detailName'), 'Yol'); assert.equal(await page.locator('.cover-links').isVisible(), false);
    await pick(page.locator('.cover-pick'), { name: 'bozuk.png', mimeType: 'image/png', buffer: Buffer.from('x') });
    await page.waitForFunction(() => /Görsel eklenemedi/.test(document.querySelector('.toast')?.textContent));
    await pick(page.locator('.cover-pick'), { name: 'kapak.png', mimeType: 'image/png', buffer: png });
    await page.waitForSelector('.cover-pick.has-cover'); await page.tap('.details-card .modal-btn-secondary');
    assert.equal(await imageCount(), 0, 'vazgeçince kapak kaydolmaz'); assert.equal(await page.locator('#groupCover').isVisible(), false);
    await page.tap('#groupDetailsBtn'); await pick(page.locator('.cover-pick'), { name: 'kapak.png', mimeType: 'image/png', buffer: png }); await page.waitForSelector('.cover-pick.has-cover');
    await page.fill('#detailName', '  '); await page.tap('.details-card .modal-btn-primary'); assert.equal(await page.locator('.field-error').innerText(), 'Grup adı yaz.');
    await page.fill('#detailName', 'Yol'); await page.fill('#detailNote', ' Uzun yol <b>şarkıları</b> '); await settle(); await shot('5-ayrinti-dolu'); await page.tap('.details-card .modal-btn-primary');
    await page.waitForSelector('#groupCover:not([hidden])'); assert.equal(await page.locator('#groupNote').innerText(), 'Uzun yol <b>şarkıları</b>'); await settle(); await shot('5-grup-dolu');
    const place = selector => page.locator(selector).boundingBox();
    for (const button of ['#groupAddTracksBtn', '#groupDetailsBtn', '#groupMoreBtn']) assert.equal((await place(button)).height, 32, 'düğmeler küçük');
    assert.ok((await place('#viewTitle')).y >= (await place('#groupBack')).y + (await place('#groupBack')).height, 'ad geri düğmesinin altında');
    assert.ok((await place('#groupAddTracksBtn')).x < (await place('#groupDetailsBtn')).x && (await place('#groupDetailsBtn')).x < (await place('#groupMoreBtn')).x);
    await nav('Ana Sayfa');
    await page.waitForFunction(() => document.querySelector('.group-box:not(.group-added)').style.backgroundImage.startsWith('url("data:image/jpeg'));
    await box1.scrollIntoViewIfNeeded(); await settle(); await shot('5-gruplar');
    await box1.locator('.group-box').tap({ position: { x: 20, y: 20 } });
    assert.equal(await heading(), 'Yol');
    assert.equal(await page.locator('.track-row').count(), 1);
    // Oynatıcı kapanınca (ok ya da geri tuşu) çalınan grupta, kaydırılan yerde kalınır
    await page.locator('.track-name').first().tap(); assert.equal(await playerOpen(), true);
    await page.tap('#playerClose'); assert.equal(await playerOpen(), false); assert.equal(await heading(), 'Yol'); assert.equal(await page.locator('.track-row').count(), 1);
    await page.tap('.now-info'); await page.evaluate(() => PikapMobile.back()); assert.equal(await playerOpen(), false); assert.equal(await heading(), 'Yol');
    await showSongs(); const tall = await page.addStyleTag({ content: '.track-row { min-height: 320px !important; }' }); await settle();
    const scrollEnd = await page.evaluate(() => { const list = document.getElementById('playlist'); list.scrollTop = 9999; return list.scrollTop; }); assert.ok(scrollEnd > 20);
    await page.evaluate(() => document.querySelectorAll('.track-row')[0].click()); await settle(); assert.equal(await playerOpen(), true); await page.evaluate(() => document.getElementById('playerClose').click()); await settle();
    assert.equal(await page.evaluate(() => document.getElementById('playlist').scrollTop), scrollEnd, 'liste kaydırılan yerde kalır'); assert.equal(await heading(), 'Eklenenler');
    await tall.evaluate(node => node.remove());
    // Kutular sığmayınca parmakla ve fareyle yana kayar; kaydırmak grubu açmaz
    await nav('Ana Sayfa');
    await page.evaluate(() => {
      const row = document.querySelector('.groups');
      for (let i = 0; i < 4; i++) row.prepend(row.firstChild.cloneNode(true));
      row.scrollIntoView({ block: 'center' });
    });
    const scrolled = () => page.locator('.groups').evaluate(node => Math.round(node.scrollLeft));
    const strip = await page.locator('.groups').boundingBox(), mid = strip.y + 40;
    assert.equal(await scrolled(), 0);
    await page.mouse.move(300, mid); await page.mouse.down(); await page.mouse.move(100, mid, { steps: 5 }); await page.mouse.up();
    assert.equal(await scrolled(), 200, 'fareyle kayar');
    await page.locator('.groups').evaluate(node => { node.scrollLeft = 0; });
    const finger = await context.newCDPSession(page);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: mid }] });
    for (let i = 1; i <= 8; i++) { await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 300 - i * 25, y: mid }] }); await page.waitForTimeout(16); }
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle();
    assert.ok(await scrolled() > 100, 'parmakla kayar');
    assert.equal(await page.evaluate(() => document.body.dataset.view), 'home', 'kaydırmak grubu açmaz');
    await page.locator('.groups').evaluate(node => { for (let i = 0; i < 4; i++) node.firstChild.remove(); });
    // Kutudan yeni grup: sormadan oluşur ve açılır; silinince görseli de silinir
    await nav('Ana Sayfa');
    await page.locator('.group-tile', { hasText: 'Yeni grup' }).tap();
    assert.equal(await page.locator('.modal-overlay').count(), 0); assert.equal(await heading(), 'Yeni grup'); await settle(); await shot('5-grup-yeni');
    // Parça Ekle: + hemen ekler, yeniden basınca çıkarır; kaydetme düğmesi yok
    await page.tap('#groupAddTracksBtn'); assert.equal(await page.locator('.pick-row').count(), 3); assert.equal(await page.locator('.pick-card .edit-save-btn').count(), 0);
    const plus = page.locator('.pick-btn'); await plus.nth(0).tap(); await plus.nth(2).tap(); await settle(); await shot('5-parca-ekle');
    assert.deepEqual(await plus.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-pressed'))), ['true', 'false', 'true']); assert.equal(await page.locator('.pick-group').innerText(), 'Yeni grup · 2 parça');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.pick-row')].every(row => row.lastChild.getBoundingClientRect().right <= innerWidth && row.lastChild.getBoundingClientRect().left >= row.children[4].getBoundingClientRect().right)), '+ en sağda');
    await page.evaluate(() => PikapMobile.back()); assert.equal(await heading(), 'Yeni grup'); assert.equal(await page.locator('.track-row').count(), 2);
    await page.tap('#groupAddTracksBtn'); await plus.nth(0).tap(); await plus.nth(2).tap(); await page.tap('.pick-card .stats-close'); assert.equal(await page.locator('.track-row').count(), 0);
    await nav('Ana Sayfa'); await page.locator('.group-new').first().tap(); assert.equal(await heading(), 'Yeni grup 2');
    await page.tap('#groupMoreBtn'); await settle(); await shot('5-grup-menu'); await page.tap('.menu-remove'); await page.tap('.modal-btn-primary'); assert.equal(await heading(), 'Kitaplığın');
    await page.locator('.group-grid .group-tile').nth(2).locator('.group-box').tap(); await page.tap('#groupDetailsBtn'); await page.fill('#detailName', 'Geçici');
    const temporary = page.locator('.group-tile', { hasText: 'Geçici' });
    await pick(page.locator('.cover-pick'), { name: 'kapak.png', mimeType: 'image/png', buffer: png }); await page.waitForSelector('.cover-pick.has-cover'); await page.tap('.details-card .modal-btn-primary');
    await page.waitForFunction(() => Object.keys(localStorage).filter(key => key.includes('group-image')).length === 2);
    await nav('Kitaplığın');
    assert.deepEqual(await page.locator('.group-grid b').allInnerTexts(), ['Eklenenler', 'Yol', 'Geçici', 'Yeni grup']);
    assert.deepEqual(await page.locator('.group-grid small').allInnerTexts(), ['3 parça', '1 parça', '0 parça', '']);
    await settle(); await shot('5-kitaplik-gruplar');
    await page.locator('.group-grid .group-tile', { hasText: 'Geçici' }).locator('.group-box').tap({ position: { x: 20, y: 60 } });
    await page.evaluate(() => PikapMobile.back());
    assert.equal(await heading(), 'Kitaplığın', 'geri tuşu gruptan kitaplığa döner');
    await page.locator('.group-grid .group-tile', { hasText: 'Geçici' }).locator('.group-box').tap({ position: { x: 20, y: 60 } });
    await page.tap('#groupMoreBtn'); await page.tap('.menu-remove');
    await page.tap('.modal-btn-primary');
    assert.equal(await heading(), 'Kitaplığın');
    assert.equal(await page.locator('.group-grid .group-tile', { hasText: 'Geçici' }).count(), 0);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('group-image')).length), 1);
    await nav('Ana Sayfa');
    assert.equal(await temporary.count(), 0);

    // Aramadan çalınca sıra bütün parçalardır
    await nav('Ara');
    assert.notEqual(await page.evaluate(() => document.activeElement.id), 'searchInput', 'klavye kendiliğinden açılmaz');
    await page.tap('#searchInput');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'searchInput');
    await page.fill('#searchInput', 'sesi 2');
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 1);
    await shot('5-ara');
    await row(0).locator('.track-name').tap();
    assert.equal(await playerOpen(), true);
    assert.equal(await page.locator('#nextBtn').isEnabled(), true);
    await page.tap('#nextBtn');
    await page.tap('#playerClose');
    await showSongs(); await isPlayingRow(2);

    // Düzenleme alt menüsü ve geri tuşu
    await menu(row(0), 'edit');
    await page.waitForSelector('.popover');
    assert.ok(await onScreen('.popover'));
    await settle(); await shot('5-duzenle');
    assert.equal(await page.evaluate(() => PikapMobile.back()), true);
    assert.equal(await page.locator('.popover').count(), 0);

    await nav('Ana Sayfa');
    await page.evaluate(() => PikapPlayer.openStats()); await settle(); await shot('6-istatistik');
    await closeAll(page);
    assert.equal(await page.locator('.modal-overlay').count(), 0);

    // Kaldırma onay ister; yeniden açılınca liste ve grup korunur
    await showSongs();
    await menu(row(2), 'remove');
    await page.tap('.modal-btn-primary');
    await page.waitForFunction(total => document.querySelectorAll('.track-row').length === total, count - 1);
    await nav('Ana Sayfa');
    assert.equal(await page.evaluate(() => PikapMobile.back()), false, 'ana sayfada geri tuşu uygulamayı küçültür');
    await page.locator('.last-play').scrollIntoViewIfNeeded();
    if (await page.evaluate(() => document.getElementById('audio').paused)) await page.locator('.last-play').tap();
    await page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').currentTime > 0);
    const lastTitle = await card();
    await page.evaluate(() => PikapMobile.command('seek', 8));
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('.last-card');
    await page.waitForFunction(() => document.getElementById('audio').currentTime >= 8);
    const ring = await page.locator('.last-ring-fill').evaluate(node => parseFloat(node.style.strokeDasharray));
    assert.ok(ring >= 40 && ring < 60, `halka kalınan yeri gösterir: ${ring}`); // 20 saniyenin 8'i
    assert.equal(await card(), lastTitle, 'yeniden açılınca son dinlenen parça kaldığı yerden bekler');
    assert.equal(await page.evaluate(() => document.getElementById('audio').paused), true);
    assert.match(await heading(), / irem <b>!$/);
    await nav('Kitaplığın');
    assert.equal(await page.locator('.group-grid .group-tile', { hasText: 'Yol' }).count(), 1);
    assert.match(await picture(), /^url\("data:image\/jpeg/, 'görsel yeniden açılınca durur');
    await openBox('Yol'); assert.equal(await page.locator('#groupNote').innerText(), 'Uzun yol <b>şarkıları</b>', 'açıklama durur');
    await page.tap('#groupDetailsBtn'); await page.tap('.cover-remove'); await page.tap('.details-card .modal-btn-primary'); assert.equal(await page.locator('#groupCover').isVisible(), false); await nav('Kitaplığın');
    assert.equal(await picture(), '', 'görsel kaldırılır');
    assert.equal(await page.locator('#playBtn').isEnabled(), true);

    await page.setViewportSize({ width: 800, height: 360 }); await settle();
    await shot('10-yatay-liste');
    await page.tap('.now-info'); await settle();

    for (const [width, height, name] of [[390, 844, '7-oynatici'], [320, 568, '8-kucuk'], [800, 360, '9-yatay']]) {
      await page.setViewportSize({ width, height }); await settle(); await shot(name);
      assert.ok(await onScreen('#playBtn'), `${name} sığmalı`);
      assert.ok(await page.locator('#playBtn').evaluate(node => node.offsetWidth === node.offsetHeight), `${name} oynat düğmesi yuvarlak`);
      await page.mouse.move(width / 2, height / 3); await page.mouse.wheel(200, 0); await page.waitForTimeout(200);
      assert.equal(await page.locator('#deck').evaluate(deck => deck.scrollLeft), 0, `${name} oynatıcı yana kaymaz`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} taşma`);
    }
    await page.evaluate(() => PikapMobile.songs(null));
    assert.ok(await page.locator('.song-picker').isVisible());
    assert.deepEqual(errors, []);
    console.log('Mobil arayüz kontrolleri geçti.');
  } finally {
    await browser?.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
