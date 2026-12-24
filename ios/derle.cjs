'use strict';
// iPhone sürümünü docs/ klasörüne hazırlar: npm run ios. GitHub Pages bu klasörü yayınlar.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { root, files } = require('../mobil/sayfa.cjs');

function build(out, version = require('../package.json').version) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
  const site = Object.fromEntries(Object.entries(files).map(([name, source]) => [name, read(source)]));
  const insert = (before, text) => {
    if (!site['index.html'].includes(before)) throw new Error(`Sayfada bulunamadı: ${before}`);
    site['index.html'] = site['index.html'].replace(before, () => text + before);
  };
  site['index.html'] = site['index.html'].replace('initial-scale=1.0', 'initial-scale=1.0, viewport-fit=cover');
  insert('<script src="js/storage.js"', `<link rel="stylesheet" href="css/web.css">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="ikon-180.png">
<link rel="icon" href="ikon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Pikap">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
`);
  insert('<script src="js/account.js"', '<script src="js/web-native.js" defer></script>\n');
  site['css/web.css'] = read('ios/web.css');
  site['js/web-native.js'] = read('ios/web-native.js').replace('__SURUM__', version);
  site['manifest.webmanifest'] = JSON.stringify({
    name: 'Pikap', short_name: 'Pikap', lang: 'tr', id: './', start_url: './', scope: './', display: 'standalone',
    background_color: '#16130f', theme_color: '#16130f',
    icons: [192, 512].map(size => ({ src: `ikon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' }))
  }, null, 2);
  for (const size of [180, 192, 512]) site[`ikon-${size}.png`] = fs.readFileSync(path.join(__dirname, `ikon-${size}.png`));
  const hash = crypto.createHash('sha256');
  Object.entries(site).forEach(([name, content]) => hash.update(name).update(content));
  site['sw.js'] = read('ios/sw.js').replaceAll('__OZET__', hash.digest('hex').slice(0, 12)).replace('__DOSYALAR__', JSON.stringify(Object.keys(site)));
  site['gizlilik.html'] = read('ios/gizlilik.html'); // Uygulamanın parçası değildir; önbelleğe girmez.
  site['surum.json'] = JSON.stringify({ version });
  site['.nojekyll'] = '';
  for (const [name, content] of Object.entries(site)) {
    fs.mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
    fs.writeFileSync(path.join(out, name), content);
  }
}
module.exports = { build };
if (require.main === module) {
  build(path.join(root, 'docs'));
  console.log('Hazır: docs/');
}
