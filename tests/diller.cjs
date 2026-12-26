'use strict';
// Türkçe ve İngilizce arayüz: sözlük eksiksiz mi, her ekranda doğru dil mi görünüyor: node tests/diller.cjs
const assert = require('node:assert/strict');
const { menu, account, closeAll } = require('./ortak.cjs');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const { files } = require('../mobil/sayfa.cjs');

// Kaynakta T ile yazılan her metin
const used = new Set();
// Android'de sayfa kendini yenileyemez (shouldOverrideUrlLoading durdurur); PikapNative.reload kullanılır.
for (const [name, source] of Object.entries(files)) if (name.endsWith('.js') && !source.includes('onizleme')) assert.ok(!/location\.(reload|href|assign|replace)/.test(fs.readFileSync(path.join(root, source), 'utf8')), `sayfa kendini yenilememeli: ${name}`);
for (const [name, source] of Object.entries(files)) {
  if (!name.endsWith('.js') || name === 'js/i18n.js') continue;
  const text = fs.readFileSync(path.join(root, source), 'utf8');
  for (let at = text.indexOf('T`'); at >= 0; at = text.indexOf('T`', at + 2)) {
    if (/[\w$]/.test(text[at - 1])) continue;
    let key = '', count = 0;
    for (let i = at + 2; text[i] !== '`'; i++) {
      if (text[i] !== '$' || text[i + 1] !== '{') { key += text[i]; continue; }
      let depth = 1;
      for (i += 2; depth; i++) { if (text[i] === '{') depth++; if (text[i] === '}') depth--; }
      i--;
      key += `{${count++}}`;
    }
    used.add(key);
  }
}

require('./ortak.cjs')(5296, 'Dil kontrolleri', async ({ open, errors }) => {
  await Promise.all([['tr', 'tr-TR'], ['en', 'en-GB']].map(async ([language, locale]) => {
    const page = await open({ locale });
    const dictionary = await page.evaluate(() => PikapText.dictionary);
    const english = new Set(Object.entries(dictionary).filter(([key, value]) => key !== value).flatMap(([, value]) => value));
    if (language === 'tr') {
      assert.deepEqual([...used].filter(key => !(key in dictionary)), [], 'İngilizcesi olmayan yazılar');
      for (const [key, value] of Object.entries(dictionary)) for (const text of [value].flat()) {
        assert.deepEqual((text.match(/\{\d\}/g) || []).sort(), (key.match(/\{\d\}/g) || []).sort(), `değerler uyuşmalı: ${key}`);
        assert.ok(!/[çğıöşüÇĞİÖŞÜ]/.test(text), `İngilizcede Türkçe harf: ${text}`);
      }
    }
    
    // Yalnızca Türkçe metinlerde geçen sözcükler; sözlüğe hiç bağlanmamış yazıyı da yakalar.
    const words = text => text.toLocaleLowerCase('tr').match(/\p{L}{4,}/gu) || [];
    const englishWords = new Set(Object.values(dictionary).flat().flatMap(words)), turkishWords = new Set(Object.keys(dictionary).flatMap(words).filter(word => !englishWords.has(word)));
    // Görünen bütün yazılar ve etiketler; şarkı adları dışında yanlış dilde olmamalı
    async function check(screen) {
      await page.waitForTimeout(250);
      await page.shot(`d-${language}-${screen}`);
      const texts = await page.evaluate(() => {
        const found = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) { const text = walker.currentNode.data.trim(); if (text && walker.currentNode.parentElement.tagName !== 'SCRIPT') found.push(text); }
        document.querySelectorAll('[title], [aria-label], [placeholder]').forEach(node => ['title', 'aria-label', 'placeholder'].forEach(name => node.getAttribute(name) && found.push(node.getAttribute(name))));
        return found;
      });
      const wrong = texts.filter(text => text !== 'Türkçe' && text !== 'English' && !/^Deneme sesi|^DENEME/.test(text))
        .filter(text => language === 'en' ? words(text.replace(/Deneme sesi \d/g, '')).some(word => turkishWords.has(word)) || /[çğıöşüÇĞİÖŞÜ]/.test(text) || (text in dictionary && dictionary[text] !== text && !english.has(text)) : english.has(text) && !(text in dictionary));
      assert.deepEqual(wrong, [], `${language} / ${screen}`);
      const overflow = await page.evaluate(() => [...document.querySelectorAll('.modal-card, .modal-card button, .account-card, .account-card button:not(.account-record), .mobile-nav button, .popover')].filter(node => node.getClientRects().length && (node.scrollWidth > node.clientWidth + 1 || node.getBoundingClientRect().right > innerWidth + 1)).map(node => node.className + ': ' + node.innerText.slice(0, 40)));
      assert.deepEqual(overflow, [], `${language} / ${screen}: taşan yazı`);
    }
    const back = () => page.evaluate(() => PikapMobile.back());
    const nav = index => page.locator('.mobile-nav button').nth(index).tap();
    assert.equal(await page.evaluate(() => window.nativeLanguage), language, 'bildirim ve widget aynı dili alır');
    await check('bos');
    await page.tap('.mobile-nav button:nth-child(4)'); await page.waitForSelector('.song-picker'); await back(); // Ekle penceresi Android'indir.
    await page.addSongs(); await check('eklenenler'); await nav(0);
    await check('ana-sayfa'); await page.showSongs();
    await page.locator('.track-row .track-name').first().tap();
    await page.waitForFunction(() => document.getElementById('audio').currentTime > .3);
    await check('oynatici');
    await page.tap('.lyrics-add'); await check('soz-ekle'); await page.tap('.lyrics-card .edit-save-btn'); await check('soz-bos');
    await page.fill('.lyrics-card textarea', 'La la\nLo lo'); await page.tap('.lyrics-card .edit-save-btn'); await page.tap('.lyrics-sync'); await check('eslestir'); await page.tap('.stats-close'); await page.tap('.lyrics-edit');
    await page.fill('.lyrics-card textarea', '[00:01.00]La la'); await page.tap('.lyrics-card .edit-save-btn'); await page.waitForSelector('.lyrics-card', { state: 'detached' }); await check('soz-var');
    for (let i = 0; i < 4; i++) { await page.tap('#repeatBtn'); await check('tekrar'); }
    await page.tap('#shuffleBtn'); await check('karistir'); await page.tap('#shuffleBtn');
    await page.tap('#eqBtn'); await check('ekolayzer'); await page.tap('.eq-switch');
    await page.waitForFunction(() => document.querySelector('.eq-switch').getAttribute('aria-checked') === 'true'); await check('ekolayzer-acik'); await back();
    await page.tap('#sleepBtn'); await check('uyku');
    await page.locator('.sleep-options button').first().tap(); await check('uyku-kuruldu');
    await page.tap('#sleepBtn'); await check('uyku-surer'); await page.locator('.sleep-options button').nth(4).tap();
    await page.tap('#sleepBtn'); await check('uyku-parca'); await page.locator('.sleep-options button').last().tap();

    await page.tap('#playerClose'); await page.showSongs();
    await menu(page.locator('.track-row').first(), 'add'); await check('listeye-ekle'); await back();
    await menu(page.locator('.track-row').first(), 'edit'); await check('duzenle'); await back();
    await menu(page.locator('.track-row').first(), 'remove'); await check('kaldir'); await page.tap('.modal-btn-secondary');
    const name = page.locator('.track-row .track-name').first();
    await name.scrollIntoViewIfNeeded();
    await name.dispatchEvent('pointerdown', { isPrimary: true, clientX: 100, clientY: 500 }); await page.waitForTimeout(520); await name.dispatchEvent('pointerup', { isPrimary: true });
    await check('uzun-basma'); await page.tap('.menu-select'); await check('secim'); await page.tap('#selectionKindBtn'); await check('kategori'); await back();
    await page.tap('#selectionCreateGroupBtn'); await check('secimden-grup');
    await page.fill('.group-modal-input', 'Mix'); await page.tap('.modal-btn-primary');
    await check('grup');
    await page.tap('#groupAddTracksBtn'); await check('gruba-ekle'); await back();
    await page.tap('#groupBack'); await check('kitaplik');
    await page.locator('.group-grid .group-new').tap(); await check('bos-liste');
    await page.tap('#groupDetailsBtn'); await page.fill('#detailName', ''); await page.tap('.details-card .modal-btn-primary'); await check('ayrintilar'); await page.fill('#detailName', 'B'); await page.fill('#detailNote', 'C'); await page.tap('.details-card .modal-btn-primary');
    await page.tap('#groupMoreBtn'); await check('grup-menusu'); await page.tap('.menu-remove'); await check('liste-sil'); await page.locator('.modal-btn-primary').tap();
    await nav(0); await page.evaluate(() => PikapPlayer.openStats()); await check('istatistik'); await closeAll(page);
    await nav(2); await page.tap('#libraryLayout'); await check('kitaplik-liste'); await page.tap('#libraryLayout');
    await nav(1); await page.tap('#searchInput'); await check('son-arananlar'); await back(); await check('ara'); await page.tap('.kind-music'); await check('muzikler'); await back(); await page.tap('.kind-podcast'); await check('podcast-yok'); await back(); await page.tap('.kind-song'); await check('tum-sarkilar'); await back(); await page.tap('.kind-book'); await check('tum-kitaplar'); await back(); await page.fill('#searchInput', 'zzz'); await check('sonuc-yok'); await page.fill('#searchInput', 'DENEME SESI 2'); await page.waitForTimeout(200);
    assert.equal(await page.locator('.track-row').count(), 1, 'aramada büyük/küçük ve ı/i farkı yok');
    await nav(0);
    await page.tap('.groups .group-tile:nth-child(2) > button:first-child'); await nav(0);

    await page.tap('#accountBtn'); await check('panel'); await page.tap('.drawer-profile'); await check('hesap');
    await page.tap('.account-look'); await check('gorunum'); await back(); await account(page, 'signout'); await check('cikis'); await back(); await account(page, 'login'); await check('sifre-ve-giris'); await back(); await page.tap('.account-record'); await page.tap('.account-name'); await check('profil'); await page.tap('.account-settings'); await check('ayarlar'); await back();
    await page.tap('.account-sound'); await check('ses-ayarlari'); await back();
    await account(page, 'update'); await check('guncelleme'); await page.waitForTimeout(200); await check('guncel');
    await page.evaluate(() => PikapMobile.updateChecked(null)); await check('denetlenemedi');
    await page.tap('.account-widget'); assert.equal(await page.evaluate(() => window.widgetAsked), true);
    await account(page, 'backup'); await check('yedek');
    await page.evaluate(() => { window.withoutOneDrive = true; }); await page.tap('[data-cloud="onedrive"]'); await page.waitForTimeout(350); await check('yedek-yok');
    await page.evaluate(() => { window.withoutOneDrive = false; }); await page.tap('[data-cloud="drive"]'); await page.waitForTimeout(100); await check('yedek-surer'); await page.waitForTimeout(300); await check('yedek-hazir');
    await page.evaluate(() => PikapMobile.backupState('failed', 'Yedek hazırlanamadı. Telefonda yeterli boş yer olduğundan emin ol.')); await check('yedek-hata');
    await page.evaluate(() => PikapMobile.backupChosen('x')); await check('yedek-bozuk');
    await page.evaluate(() => PikapMobile.backupRestoring(1)); await check('geri-1'); await page.evaluate(() => PikapMobile.backupRestored(null)); await check('geri-hata');
    await page.tap('.backup-actions .modal-btn-secondary'); await check('geri-onay'); await page.locator('.modal-btn-secondary').last().tap(); await back();
    await page.evaluate(() => PikapMobile.updateAvailable('9.9.9')); await check('yeni-surum');
    for (const [state, detail] of [['progress', '40'], ['permission', ''], ['confirm', ''], ...['Kurulum iptal edildi.', 'Android güncellemeyi kuramadı.', 'Kurulum izni ekranı açılamadı.', 'Güncelleme indirilemedi. İnternet bağlantını kontrol et.', 'Kurulum için izin verilmedi.'].map(text => ['failed', text])]) {
      await page.evaluate(([state, detail]) => PikapMobile.updateState(state, detail), [state, detail]); await check(`surum-${state}`);
    }
    await back();
    await page.evaluate(() => PikapMobile.songs(null)); await check('izin'); await back();
    await page.evaluate(() => PikapMobile.songs(JSON.parse(localStorage.getItem('pikap:mobile-library')))); await check('zaten-ekli'); await back();

    // Küçük ekranda da sığar
    await closeAll(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.tap('#accountBtn'); await page.tap('.drawer-profile'); await check('kucuk-hesap');
    await page.locator('.account-signout').scrollIntoViewIfNeeded(); await check('kucuk-hesap-alt');
    assert.equal(await page.evaluate(() => { const box = document.querySelector('.account-overlay'), end = document.querySelector('.account-signout').getBoundingClientRect(); return box.scrollWidth === box.clientWidth && end.top >= 0 && end.bottom <= innerHeight; }), true, 'hesap sayfası kaydırınca sonuna kadar görünür');
    await back(); await page.tap('.last-info b'); await page.tap('#eqBtn'); await check('kucuk-ekolayzer'); await back();
    await page.setViewportSize({ width: 390, height: 800 });

    // Dil değişince arayüz öteki dile geçer, listeler durur ve seçim hatırlanır
    await page.tap('#playerClose'); await account(page, 'settings');
    const other = language === 'tr' ? 'en' : 'tr';
    await Promise.all([page.waitForEvent('load'), page.tap(`[data-language="${other}"]`)]);
    await page.waitForSelector('.last-card');
    assert.equal(await page.evaluate(() => document.documentElement.lang), other);
    assert.equal(await page.evaluate(() => window.nativeLanguage), other);
    assert.equal(await page.locator('.mobile-nav button').first().innerText(), other === 'en' ? 'Home' : 'Ana Sayfa');
    assert.match(await page.locator('#viewTitle').innerText(), other === 'en' ? /^Good/ : /^(İyi|Günaydın)/);
    await page.showSongs(); assert.equal(await page.locator('.track-row').count(), 3);
    await page.reload(); await page.waitForSelector('.last-card');
    assert.equal(await page.evaluate(() => PikapText.language), other);
    await page.context().close();
  }));
  assert.deepEqual(errors, []);
});
