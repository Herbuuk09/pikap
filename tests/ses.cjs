'use strict';
// Kesintisiz geçiş, ses eşitleme ve ekolayzer: node tests/ses.cjs
const assert = require('node:assert/strict');
const { account, closeAll } = require('./ortak.cjs');
require('./ortak.cjs')(5297, 'Ses kontrolleri', async ({ open, errors }) => {
  const init = () => {
    window.testLevels = { 'Deneme sesi 2.wav': -10 };
    // Hoparlöre gidenin aynısını ölçer.
    window.taps = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target instanceof AudioDestinationNode && this instanceof GainNode && this.gain.value) {
        const tap = this.context.createAnalyser();
        tap.fftSize = 8192;
        connect.call(this, tap);
        window.taps.push(tap);
      }
      return connect.call(this, target, ...rest);
    };
    window.loudness = () => {
      const samples = new Float32Array(8192);
      window.taps[0].getFloatTimeDomainData(samples);
      return 10 * Math.log10(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
    };
  };
  const page = await open({ init });
  await page.addSongs();
  const title = () => page.locator('#trackTitle').textContent();
  const time = value => page.evaluate(value => { document.getElementById('audio').currentTime = value; }, value);
  const until = (test, arg) => page.waitForFunction(test, arg);
  const playing = () => page.evaluate(() => [...document.querySelectorAll('audio')].filter(player => !player.paused).length);

  // Ses eşitleme: -10 dB'lik şarkı -16 dB'ye iner, ölçülemeyen olduğu gibi kalır
  await until(() => Object.keys(JSON.parse(localStorage.getItem('pikap:loudness')) || {}).length === 3);
  assert.equal(await page.evaluate(() => window.measuredPaths.length), 3, 'her şarkı bir kez ölçülür');
  await page.locator('.track-row', { hasText: 'Deneme sesi 1' }).locator('.track-name').tap();
  await until(() => !document.getElementById('audio').paused && document.getElementById('audio').volume === 1);

  // Kesintisiz geçiş: iki şarkı bir süre birlikte çalar, biri kısılırken öteki açılır
  await time(14.6);
  await until(() => document.getElementById('trackTitle').textContent === 'Deneme sesi 2');
  assert.equal(await playing(), 2, 'eski şarkı alttan sürer');
  assert.equal(await page.locator('#audio').count(), 1);
  await until(() => { const [a, b] = [...document.querySelectorAll('audio')].sort((x, y) => x.currentTime - y.currentTime); return a.volume > .3 && b.volume < .4 && b.volume > 0 && !b.paused; });
  await until(() => Math.abs(document.getElementById('audio').volume - .501) < .002);
  await until(() => [...document.querySelectorAll('audio')].filter(player => !player.paused).length === 1);
  const position = await page.evaluate(() => document.getElementById('audio').currentTime);
  assert.ok(position > 3 && position < 8, `yeni şarkı kesilmeden sürer: ${position}`);
  assert.equal(await page.evaluate(() => PikapPlayer.isPlaying()), true);

  // Duraklatınca ses kısılarak susar, sürdürünce yavaşça açılır; arada fikir değiştirilebilir
  const volumes = async () => { const seen = []; for (let i = 0; i < 10; i++) { seen.push(await page.evaluate(() => { const player = document.getElementById('audio'); return player.paused ? 0 : player.volume; })); await page.waitForTimeout(35); } return seen; };
  const falls = list => list.every((value, i) => !i || value <= list[i - 1] + .001), rises = list => list.every((value, i) => !i || value >= list[i - 1] - .001);
  await page.evaluate(() => PikapPlayer.togglePlayback());
  assert.equal(await page.evaluate(() => PikapPlayer.isPlaying()), false, 'düğme hemen değişir');
  const down = await volumes();
  assert.ok(falls(down) && down[0] > .3 && down.some(value => value > .02 && value < .3), `yavaşça kısılır: ${down}`);
  await until(() => document.getElementById('audio').paused);
  await page.evaluate(() => PikapPlayer.togglePlayback());
  const up = await volumes();
  assert.ok(rises(up) && up[1] < .2 && up[9] > .2, `yavaşça açılır: ${up}`);
  await until(() => document.getElementById('audio').volume > .5);
  await page.evaluate(() => PikapPlayer.togglePlayback()); await page.waitForTimeout(100);
  await page.evaluate(() => PikapPlayer.togglePlayback());
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => PikapPlayer.isPlaying() && !document.getElementById('audio').paused), true, 'kısılırken basınca sürer');
  await until(() => document.getElementById('audio').volume > .5);
  // Kısılırken başka parçaya geçince eskisi hemen susar; kulaklık çıkınca beklemeden durur
  await page.evaluate(() => { PikapPlayer.togglePlayback(); PikapMobile.command('stop'); });
  assert.equal(await playing(), 0);
  await page.evaluate(() => PikapPlayer.togglePlayback()); await until(() => document.getElementById('audio').volume > .5);

  // Üst üste çalarken duraklatmak ikisini de durdurur; elle değiştirmek eskisini susturur
  await time(14.6);
  await until(() => document.getElementById('trackTitle').textContent === 'Deneme sesi 3');
  await page.tap('#playBtn');
  await until(() => [...document.querySelectorAll('audio')].every(player => player.paused));
  await page.tap('#playBtn');
  await until(() => !document.getElementById('audio').paused);
  await time(14.6);
  await until(() => document.getElementById('trackTitle').textContent === 'Deneme sesi 1');
  await page.evaluate(() => PikapPlayer.next());
  await page.waitForTimeout(300);
  assert.equal(await playing(), 1);
  assert.equal(await title(), 'Deneme sesi 2');

  // "Parça bitince" ve sürekli tekrar geçişi başlatmaz
  await page.tap('#sleepBtn'); await page.locator('.sleep-options button', { hasText: 'Parça bitince' }).tap();
  await time(17); await page.waitForTimeout(700);
  assert.equal(await title(), 'Deneme sesi 2');
  await time(1);
  await page.tap('#sleepBtn'); await page.locator('.sleep-options button', { hasText: 'Zamanlayıcıyı kapat' }).tap();
  for (let i = 0; i < 3; i++) await page.tap('#repeatBtn');
  await time(17); await page.waitForTimeout(700);
  assert.equal(await title(), 'Deneme sesi 2');
  assert.equal(await playing(), 1);
  await time(1); await page.tap('#repeatBtn');

  // Ayarlar: kapatılınca eşitleme hemen, geçiş sonraki parçada bırakılır
  await page.tap('#playerClose'); await page.locator('.mobile-nav button').first().tap(); await account(page, 'sound');
  await page.waitForTimeout(300); await page.shot('s-1-ses-ayarlari');
  await page.tap('.set-normalize');
  await until(() => document.getElementById('audio').volume === 1);
  await page.tap('.set-crossfade');
  assert.equal(await page.locator('.set-crossfade').getAttribute('aria-checked'), 'false');
  await page.tap('.open-eq');

  // Ekolayzer: açılınca ses sürer; bantlar gerçekten değişir (deneme sesi 330 Hz)
  assert.equal(await page.evaluate(() => window.taps.length), 0, 'açılmadıkça ses doğrudan çalar');
  await page.tap('.eq-switch');
  await until(() => document.querySelector('.eq-switch').getAttribute('aria-checked') === 'true');
  await page.waitForTimeout(500);
  const flat = await page.evaluate(() => loudness());
  assert.ok(flat > -30, `ses gelir: ${flat}`);
  await page.locator('.eq-presets button', { hasText: 'Tiz' }).tap(); await page.waitForTimeout(500);
  const treble = await page.evaluate(() => loudness());
  assert.ok(flat - treble > 1 && flat - treble < 5, `tiz açılınca 330 Hz geride kalır ama ses çok kısılmaz: ${flat} → ${treble}`);
  await page.shot('s-2-ekolayzer');
  await page.locator('.eq-bands input').nth(1).evaluate(node => { node.value = 12; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => loudness()) > flat + 3, 'bant yükselince o ses düz hâlinden belirgin yüksek duyulur');
  assert.equal(await page.locator('.eq-bands output').nth(1).innerText(), '+12 dB');
  await page.tap('.eq-switch'); await page.waitForTimeout(500);
  assert.ok(Math.abs(await page.evaluate(() => loudness()) - flat) < 1, 'kapatınca ses eski hâline döner');
  await page.tap('.eq-switch');
  await until(() => document.querySelector('.eq-switch').getAttribute('aria-checked') === 'true');

  // Kapalı geçişte parça sonuna kadar çalar, ekolayzer yeniden açılınca hatırlanır
  await page.evaluate(() => PikapMobile.back());
  const before = await page.evaluate(() => document.getElementById('trackTitle').textContent);
  await time(17); await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.getElementById('trackTitle').textContent), before);
  assert.equal(await playing(), 1);
  await until(old => document.getElementById('trackTitle').textContent !== old, before);
  await page.reload();
  await page.waitForSelector('.last-play');
  await page.evaluate(() => PikapMobile.startPlaying()); // Widget'tan açılış
  await until(() => window.taps.length === 1 && loudness() > -40);
  assert.equal(await page.evaluate(() => window.measuredPaths), undefined, 'ölçülen şarkı yeniden ölçülmez');

  // Sesi sayfadan geçiremeyen telefonda ekolayzer açılmaz, müzik sürer
  const old = await open({ init: () => { AnalyserNode.prototype.getFloatTimeDomainData = samples => samples.fill(0); } });
  await old.addSongs();
  await old.locator('.track-row .track-name').first().tap();
  await old.tap('#eqBtn'); await old.tap('.eq-switch');
  await old.waitForFunction(() => document.querySelector('.eq-switch small').textContent.includes('desteklemiyor'));
  assert.equal(await old.locator('.eq-switch').getAttribute('aria-checked'), 'false');
  assert.equal(await old.evaluate(() => PikapPlayer.isPlaying()), true);
  assert.deepEqual(errors, []);
});
