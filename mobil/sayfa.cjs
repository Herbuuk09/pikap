'use strict';
// Uygulamayı oluşturan dosyalar: adres → kaynak. Hem önizleme hem APK bunu kullanır.
const path = require('node:path');

module.exports = {
  root: path.resolve(__dirname, '..'),
  files: {
    'index.html': 'muzik-calar-duzeltilmis (1).html',
    'css/inter.css': 'css/inter.css',
    'css/styles.css': 'css/styles.css',
    'css/mobile.css': 'mobil/web/mobile.css',
    'js/i18n.js': 'js/i18n.js',
    'js/storage.js': 'js/storage.js',
    'js/bubble.js': 'js/bubble.js',
    'js/profiles.js': 'js/profiles.js',
    'js/images.js': 'js/images.js',
    'js/lyrics.js': 'js/lyrics.js',
    'js/equalizer.js': 'js/equalizer.js',
    'js/playback.js': 'js/playback.js',
    'js/backup.js': 'js/backup.js',
    'js/account.js': 'js/account.js',
    'js/theme.js': 'js/theme.js',
    'js/welcome.js': 'js/welcome.js',
    'js/mobile.js': 'mobil/web/mobile.js',
    'js/track-model.js': 'js/track-model.js',
    'js/app.js': 'js/app.js'
  }
};
