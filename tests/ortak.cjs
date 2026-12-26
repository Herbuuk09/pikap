'use strict';
// Önizleme sunucusunu ve telefon boyutunda bir tarayıcıyı açar; test bitince kapatır.
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

module.exports = async function run(port, name, test) {
  const server = spawn(process.execPath, [path.join(__dirname, '../mobil/onizleme.cjs'), '--sessiz'], { env: { ...process.env, PIKAP_PORT: port } });
  const errors = [];
  let browser;
  try {
    await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', reject); });
    browser = await chromium.launch({ channel: 'msedge', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
    async function open({ locale = 'tr-TR', width = 390, height = 800, init, arg, query = '', account = { remember: true, password: null } } = {}) {
      const context = await browser.newContext({ viewport: { width, height }, locale, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      // Karşılama ekranını yalnızca hesap.cjs dener.
      if (account) await context.addInitScript(saved => { if (!localStorage.getItem('pikap:account')) localStorage.setItem('pikap:account', saved); }, JSON.stringify(account));
      if (init) await context.addInitScript(init, arg);
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (['error', 'warning'].includes(message.type()) && !message.text().includes('404')) errors.push(message.text()); });
      page.shot = file => process.env.PIKAP_SHOTS && page.screenshot({ path: path.join(process.env.PIKAP_SHOTS, `${file}.png`) });
      page.showSongs = () => page.evaluate(() => PikapLibrary.openLibrary('added')); // Eklenenler
      page.addSongs = async () => {
        await page.locator('.nav-add').tap();
        await page.tap('.song-picker > .popover-item');
        await page.tap('.song-picker .edit-save-btn');
        await page.waitForFunction(() => document.querySelector('.last-card') && !document.getElementById('persistNote').textContent);
        await page.showSongs();
      };
      await page.goto(`http://localhost:${port}/uygulama.html${query}`);
      return page;
    }
    await test({ open, errors });
    console.log(`${name} geçti.`);
  } catch (error) {
    console.error('Sayfa hataları:', errors);
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.kill();
  }
};

// Hesap sayfasını (kapalıysa) açar ve içindekine dokunur: look, sound, backup, settings, signout ya da Ayarlar'daki login, widget, update
module.exports.account = async (page, item) => {
  if (!await page.locator('.account-card').count()) { await page.tap('#accountBtn'); await page.tap('.drawer-profile'); }
  if (['login', 'widget', 'update'].includes(item) && !await page.locator('.settings-card').count()) await page.tap('.account-settings');
  if (item) await page.tap(`.account-${item}`);
};
// Açık bütün pencereleri geri tuşuyla kapatır.
module.exports.closeAll = async page => { while (await page.locator('.modal-overlay').count()) await page.evaluate(() => PikapMobile.back()); };

// Listedeki parçaya uzun basar ve açılan menüden seçer: edit, add, select, remove
module.exports.menu = async (row, item) => {
  const name = row.locator('.track-name'), page = row.page();
  await name.scrollIntoViewIfNeeded();
  const { x, y } = await name.boundingBox();
  await name.dispatchEvent('pointerdown', { isPrimary: true, clientX: x + 20, clientY: y + 5 });
  await page.waitForSelector('.track-menu');
  await name.dispatchEvent('pointerup', { isPrimary: true });
  if (item) await page.tap(`.menu-${item}`);
};
