'use strict';
// Karşılama, kayıt, giriş, şifre ve görünüm.
const assert = require('node:assert/strict');
const { account, closeAll } = require('./ortak.cjs');
require('./ortak.cjs')(5297, 'Hesap kontrolleri', async ({ open, errors }) => {
  const stored = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(`pikap:${key}`)), key);
  const fits = async (page, name) => { await page.waitForTimeout(900); await page.shot(name); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.welcome, .welcome *, .modal-card, .modal-card *, .account-card, .account-card *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline' && !node.closest('.welcome-disc, .account-record, input') && !node.matches('.welcome-hero')).map(node => node.className)), [], `${name}: taşma`); };
  const message = (page, selector, text) => page.waitForFunction(([selector, text]) => [...document.querySelectorAll(selector)].some(node => node.textContent === text), [selector, text]);
  // Yeni sekme = uygulamanın baştan açılması; aynı sekmede yenileme oturumu korur.
  const restart = async page => { const context = page.context(), url = page.url(); await page.close(); const next = await context.newPage(); next.shot = file => process.env.PIKAP_SHOTS && next.screenshot({ path: require('node:path').join(process.env.PIKAP_SHOTS, `${file}.png`) }); next.setDefaultTimeout(6000); next.on('pageerror', error => errors.push(error.message)); await next.goto(url); return next; };

  async function fresh() {
    let page = await open({ account: null });
    const time = Date.now();
    await page.waitForSelector('.welcome-intro h1'); assert.equal(await page.locator('.welcome h1').innerText(), 'HOŞ GELDİN :)');
    assert.equal(await page.locator('.welcome input').count(), 0); await page.waitForTimeout(1200); await page.shot('h-1-hosgeldin');
    await page.waitForSelector('.welcome-register form'); assert.ok(Date.now() - time > 3800, 'plak dört tur döner');
    await fits(page, 'h-2-kayit');
    assert.deepEqual(await page.locator('.field-tag').allInnerTexts(), ['Zorunlu alan', 'İsteğe bağlı']);
    assert.equal(await page.evaluate(() => PikapMobile.back()), false, 'geri tuşu kaydı atlatmaz');
    const name = page.locator('.field input').first(), password = page.locator('.field input').nth(1), error = page.locator('.field-error').first();
    await page.tap('.welcome-go'); assert.equal(await error.innerText(), 'Kullanıcı adı zorunlu.');
    await name.fill('a'); await page.waitForTimeout(900); assert.equal(await error.innerText(), '', 'kısa ad hemen uyarılmaz'); await page.waitForTimeout(600); assert.equal(await error.innerText(), 'Kullanıcı adı 2-20 karakter olmalı.');
    await name.fill('ab'); assert.equal(await error.innerText(), ''); await name.fill('a'); await name.fill('abc'); await page.waitForTimeout(1500); assert.equal(await error.innerText(), '', 'düzeltilen ad uyarılmaz');
    await name.fill('a'.repeat(20)); assert.equal(await error.innerText(), '');
    await name.fill('a'.repeat(21)); assert.equal(await error.innerText(), 'Kullanıcı adı 2-20 karakter olmalı.');
    assert.equal(await page.locator('.field-tag').first().isVisible(), false); assert.equal(await page.locator('.welcome-register :is(.welcome-link, .welcome-note)').count(), 0); await fits(page, 'h-3-uzun-ad');
    await page.tap('.welcome-go'); assert.equal(await stored(page, 'account'), null);
    await name.fill('  deniz   k '); assert.equal(await error.innerText(), '');
    await password.fill('123'); await page.tap('.welcome-go'); assert.equal(await page.locator('.field-error').nth(1).innerText(), 'Şifre en az 4 karakter olmalı.');
    await password.fill('gizli-şifre'); await page.tap('.field-eye:visible'); assert.equal(await password.getAttribute('type'), 'text');
    await page.tap('.remember'); assert.equal(await page.locator('.remember').getAttribute('aria-checked'), 'false');
    await page.evaluate(() => { const old = Element.prototype.animate; window.slides = 0; Element.prototype.animate = function (...args) { if (this.closest('.welcome')) window.slides++; return old.apply(this, args); }; });
    await page.tap('.welcome-go'); await page.waitForTimeout(330); await page.shot('h-3b-gecis'); await page.waitForSelector('.welcome-look'); assert.ok(await page.evaluate(() => window.slides) > 8, 'ekran animasyonla değişir');
    const saved = await stored(page, 'account');
    assert.equal(saved.remember, false); assert.ok(!JSON.stringify(await page.evaluate(() => ({ ...localStorage }))).includes('gizli'), 'şifre açık saklanmaz');
    await fits(page, 'h-4-ayarla');
    // Renk hemen değişir ve kalır; dil değişince aynı adımda devam edilir
    await page.tap('[data-value="blue"]'); assert.equal(await page.locator('.welcome-go').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(95, 160, 184)');
    await page.tap('[data-value="wood"]'); await page.tap('.set-lyrics'); assert.equal(await stored(page, 'online-lyrics'), false);
    await fits(page, 'h-5-mavi');
    await Promise.all([page.waitForEvent('load'), page.tap('[data-language="en"]')]);
    await page.waitForSelector('.welcome-look'); assert.equal(await page.locator('.welcome h1').innerText(), 'Make it yours'); assert.equal(await page.locator('[data-value="blue"]').getAttribute('aria-pressed'), 'true');
    await Promise.all([page.waitForEvent('load'), page.tap('[data-language="tr"]')]); await page.waitForSelector('.welcome-look');
    await page.tap('.welcome-go'); await page.waitForSelector('.welcome-songs'); await fits(page, 'h-6-son');
    assert.equal(await page.evaluate(() => PikapMobile.back()), true); await page.waitForSelector('.welcome-look'); await page.tap('.welcome-go');
    // Yarıda kapatılırsa girişten sonra kalan adımdan sürer
    page = await restart(page); await page.waitForSelector('.welcome-login'); await fits(page, 'h-7-giris');
    assert.equal(await page.locator('.welcome-who b').innerText(), 'deniz k');
    await page.tap('.welcome-go'); await message(page, '.field-error', 'Şifreni yaz.');
    await page.fill('.field input', 'yanlış'); await page.tap('.welcome-go'); await page.waitForFunction(() => document.querySelector('.field-error').textContent === 'Şifre yanlış.');
    assert.equal(await page.evaluate(() => PikapMobile.back()), false);
    await page.fill('.field input', 'gizli-şifre'); await page.tap('.welcome-go'); await page.waitForSelector('.welcome-look'); await page.tap('.welcome-go');
    // Fotoğraf
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
    await page.tap('[data-picture="disc:1"]'); assert.equal((await stored(page, 'profile')).picture, 'disc:1'); await page.shot('h-8-plak');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.tap('[data-picture="photo"]')]);
    await chooser.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: png }); await page.waitForSelector('.welcome .has-photo');
    await page.tap('.welcome-skip'); await page.waitForSelector('.welcome', { state: 'detached' });
    assert.match(await page.locator('#viewTitle').innerText(), / deniz k!$/); assert.ok(await page.locator('#accountBtn.has-photo').count()); assert.deepEqual(await page.evaluate(() => { const button = document.getElementById('accountBtn'), look = () => getComputedStyle(button), size = look().backgroundSize; button.classList.replace('has-photo', 'has-disc'); const image = button.style.backgroundImage; button.style.backgroundImage = ''; button.style.setProperty('--disc', 'red'); const disc = look().backgroundImage.startsWith('radial'); button.style.setProperty('--disc', ''); button.classList.replace('has-disc', 'has-photo'); button.style.backgroundImage = image; return [size, disc]; }), ['cover', true], 'altın zemin fotoğrafı ve plağı bozmaz'); await page.shot('h-9-ana-sayfa');
    await page.reload(); await page.waitForTimeout(400); assert.equal(await page.locator('.welcome').count(), 0, 'yenileme şifre sormaz');

    // Şarkılar ve görünüm
    await page.evaluate(() => { document.querySelector('.nav-add').click(); }); await page.tap('.song-picker > .popover-item'); await page.tap('.song-picker .edit-save-btn'); await page.waitForSelector('.last-card:visible');
    await page.waitForFunction(() => !document.getElementById('persistNote').textContent);
    await account(page); await fits(page, 'h-10-hesap'); assert.ok(await page.locator('.account-disc .has-photo').count()); assert.deepEqual((await page.locator('.account-stats span').allInnerTexts()).map(text => text.replace(/\s+/g, ' ')), ['3 parça', '0 dk dinledin', '0 liste']); assert.match(await page.locator('.account-since').innerText(), /^Standart üyelik \(\p{L}+ 20\d\d\)$/u);
    await page.tap('.account-record'); await fits(page, 'h-10b-foto'); await page.locator('.picture-style button').nth(1).tap(); await fits(page, 'h-10d-sade'); assert.ok(await page.locator('.account-record.plain').count()); assert.equal((await stored(page, 'profile')).plain, true); assert.equal(await page.locator('.account-disc').evaluate(node => getComputedStyle(node).animationName), 'none'); await page.locator('.picture-style button').first().tap(); assert.equal(await page.locator('.account-record.plain').count(), 0); await page.locator('.picture-style button').nth(1).tap(); await page.tap('[data-picture=""]'); assert.equal(await page.locator('.account-disc .avatar').innerText(), 'D'); await page.tap('.account-record'); assert.equal(await page.locator('.picture-row').count(), 0); assert.equal(await page.locator('#accountBtn').innerText(), 'D');
    await page.tap('.account-name'); assert.equal(await page.inputValue('.account-card input'), 'deniz k'); await page.fill('.account-card input', 'x'); await page.press('.account-card input', 'Enter'); assert.equal(await page.locator('.account-card .field-error').innerText(), 'Kullanıcı adı 2-20 karakter olmalı.');
    await fits(page, 'h-10c-ad'); await page.locator('.account-card input').blur(); assert.equal(await page.inputValue('.account-card input'), 'deniz k', 'geçersiz ad eskisine döner'); await page.fill('.account-card input', 'deniz can'); assert.equal((await stored(page, 'profile')).name, 'deniz can', 'yazdıkça kaydedilir'); await page.fill('.account-card input', 'deniz k'); await page.press('.account-card input', 'Enter'); assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY'); const pen = await page.evaluate(() => { const box = name => document.querySelector(name).getBoundingClientRect(); return box('.account-name svg').left - box('.name-fit').right; }); assert.ok(pen >= 0 && pen < 16, 'kalem adın hemen sağında');
    await page.tap('.account-look'); await fits(page, 'h-11-gorunum'); const lists = page.locator('.home-top section').nth(1);
    assert.notEqual(await lists.evaluate(node => getComputedStyle(node).display), 'none'); await page.tap('[data-section="lists"]'); assert.equal(await lists.isVisible(), false); assert.equal(await page.evaluate(() => PikapMobile.back()), true); assert.ok(await page.locator('.account-card').count(), 'geri tuşu Hesap sayfasına döner'); await account(page, 'settings'); await fits(page, 'h-11b-ayarlar'); await closeAll(page);
    await page.tap('.last-info b'); await page.waitForTimeout(400); await page.shot('h-12-oynatici'); await page.tap('#playerClose');

    // Yedekte şifre yok; geri yükleme bu telefonun girişini değiştirmez
    await account(page, 'backup'); await page.tap('[data-cloud="drive"]'); await page.waitForFunction(() => window.lastBackup);
    const backup = await page.evaluate(() => window.lastBackup.data);
    assert.equal(JSON.parse(JSON.parse(backup).storage.account).password, null); assert.ok(!backup.includes(saved.password.hash)); await page.waitForTimeout(400);
    await page.tap('.backup-actions .modal-btn-secondary'); await Promise.all([page.waitForEvent('load'), page.locator('.modal-btn-primary', { hasText: 'Geri yükle' }).tap()]);
    assert.deepEqual(await stored(page, 'account'), saved);

    // Şifre değiştirme ve unutma
    await account(page, 'login'); await fits(page, 'h-13-sifre');
    const fields = page.locator('.login-card .field input');
    await fields.nth(1).fill('yeni1'); await page.tap('.login-card .welcome-go'); await message(page, '.login-card .field-error', 'Şifreni yaz.');
    await fields.first().fill('gizli-şifre'); await page.tap('.login-card .welcome-go'); await page.waitForSelector('.login-card', { state: 'detached' }); await closeAll(page);
    assert.notEqual((await stored(page, 'account')).password.hash, saved.password.hash);
    page = await restart(page); await page.waitForSelector('.welcome-login'); await page.fill('.field input', 'yeni1'); await page.tap('.welcome-go'); await page.waitForSelector('.welcome', { state: 'detached' });
    page = await restart(page); await page.evaluate(() => { window.testOwner = 'missing'; }); await page.tap('.welcome-link'); await page.waitForSelector('.toast'); await fits(page, 'h-14-kilit-yok');
    await page.evaluate(() => { window.testOwner = 'no'; }); await page.tap('.welcome-link'); await page.waitForTimeout(200); assert.ok(await page.locator('.welcome-login').count());
    await page.evaluate(() => { window.testOwner = 'yes'; PikapMobile.ownerConfirmed('yes'); }); assert.ok((await stored(page, 'account')).password, 'istenmeden kaldırılmaz');
    await page.tap('.welcome-link'); await page.waitForSelector('.welcome', { state: 'detached' }); assert.equal((await stored(page, 'account')).password, null);
    // Şifresiz ve hatırlanmayan: yalnızca giriş düğmesi; hatırla açılınca bir daha sorulmaz
    page = await restart(page); await page.waitForSelector('.welcome-login'); assert.equal(await page.locator('.field').count(), 0); await page.tap('.remember'); await page.tap('.welcome-go'); await page.waitForSelector('.welcome', { state: 'detached' });
    page = await restart(page); await page.waitForTimeout(400); assert.equal(await page.locator('.welcome').count(), 0);

    // Çıkış: hatırla açık olsa da giriş ekranı gelir, uygulama kapanıp açılınca da; şarkılar ve ayarlar kalır
    const kept = () => page.evaluate(() => ['mobile-library', 'playlists', 'look', 'profile'].map(key => localStorage.getItem(`pikap:${key}`)));
    const before = await kept();
    await account(page, 'signout'); await fits(page, 'h-15-cikis'); await page.tap('.signout-card .modal-btn-secondary'); assert.equal(await page.locator('.modal-overlay').count(), 1);
    await account(page, 'signout'); await Promise.all([page.waitForEvent('load'), page.tap('.signout-card .modal-btn-primary')]); await page.waitForSelector('.welcome-login');
    page = await restart(page); await page.waitForSelector('.welcome-login'); assert.equal(await page.evaluate(() => PikapMobile.back()), false); assert.equal(await page.locator('.remember').getAttribute('aria-checked'), 'true');
    await page.tap('.welcome-go'); await page.waitForSelector('.welcome', { state: 'detached' }); assert.deepEqual(await kept(), before);
    page = await restart(page); await page.waitForTimeout(400); assert.equal(await page.locator('.welcome').count(), 0);
    // Şifreli hesapta çıkınca şifre sorulur
    await account(page, 'login'); await page.fill('.login-card .field input', 'son-1'); await page.tap('.login-card .welcome-go'); await page.waitForSelector('.login-card', { state: 'detached' }); await closeAll(page);
    await account(page, 'signout'); await Promise.all([page.waitForEvent('load'), page.tap('.signout-card .modal-btn-primary')]); await page.waitForSelector('.welcome-login');
    await page.tap('.welcome-go'); await message(page, '.field-error', 'Şifreni yaz.'); await page.fill('.field input', 'son-1'); await page.tap('.welcome-go'); await page.waitForSelector('.welcome', { state: 'detached' });
  }

  // Eski sürümden gelen kullanıcı: adı hazır gelir ama kaydolması gerekir; İngilizce, küçük ve yatay ekran
  async function existing() {
    const page = await open({ account: null, locale: 'en-GB', width: 320, height: 568, init: () => { if (!localStorage.getItem('pikap:profile')) localStorage.setItem('pikap:profile', '{"name":"Old user"}'); } });
    await page.waitForSelector('.welcome-intro h1'); await fits(page, 'h-20-kucuk'); await page.tap('.welcome'); await page.waitForSelector('.welcome-register form'); await fits(page, 'h-21-kucuk-kayit');
    assert.equal(await page.locator('.field input').first().inputValue(), 'Old user');
    await page.reload(); await page.tap('.welcome'); await page.waitForSelector('.welcome-register form'); // Kaydolmadan geçilmez
    await page.setViewportSize({ width: 740, height: 360 }); await fits(page, 'h-23-yatay'); await page.locator('.welcome-go').scrollIntoViewIfNeeded();
    await page.tap('.welcome-go'); await page.waitForSelector('.welcome-look'); await page.setViewportSize({ width: 320, height: 568 }); await fits(page, 'h-24-kucuk-ayar');
    await page.tap('.welcome-go'); await fits(page, 'h-25-kucuk-son');
    const texts = await page.evaluate(() => document.querySelector('.welcome').innerText); assert.ok(!/[çğıöşüİ]/.test(texts), texts);
    await page.tap('.welcome-go'); await page.waitForSelector('.song-picker'); assert.equal(await stored(page, 'welcome-step'), null); assert.deepEqual((await stored(page, 'account')), { remember: true, password: null });
  }
  await Promise.all([fresh(), existing()]);
  assert.deepEqual(errors, []);
});
