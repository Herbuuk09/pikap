// Arayüz dili. Yazılar kodda Türkçe durur: T`${sayı} parça`. İngilizcesi aşağıdaki sözlükten gelir; {0}, {1} değerlerin yeridir.
// Dizi değerlerde ilki tekil, ikincisi çoğuldur (ilk sayıya bakılır). Eksik çeviriyi tests/diller.cjs yakalar.
(() => {
  'use strict';
  const EN = {
    // Sayfalar ve oynatıcı
    'Ana Sayfa': 'Home', 'Ana sayfa': 'Home', 'Ana sayfaya dön': 'Back to home', 'Ara': 'Search', 'Kitaplığın': 'Your Library', 'Ekle': 'Add', 'Sayfalar': 'Pages',
    'Uyku zamanlayıcısı': 'Sleep timer', 'Ekolayzer': 'Equalizer', 'Hesap': 'Account', 'Kapat': 'Close',
    'Bir parça seçin': 'Pick a song', 'Çalınmıyor': 'Nothing playing', 'Ekle düğmesiyle şarkı ekleyin': 'Add songs with the Add button',
    'Karıştır': 'Shuffle', 'Karıştır (açık)': 'Shuffle (on)', 'Önceki': 'Previous', 'Sonraki': 'Next', 'Çal': 'Play', 'Çalıyor': 'Playing', 'Duraklat': 'Pause', 'Çal/Duraklat': 'Play/Pause', 'Devam et': 'Resume',
    'Tekrarla (kapalı)': 'Repeat (off)', 'Tekrarla (sürekli döngü)': 'Repeat (loop)', 'Tekrarla ({0} kez)': ['Repeat ({0} time)', 'Repeat ({0} times)'], 'Çalma konumu': 'Playback position',
    'Parça {0} / {1}': 'Song {0} of {1}', 'Eklenenler': 'Added', '{0} içinde ara...': 'Search in {0}...',
    'Bu dosya çalınamadı. Dosya biçimini veya erişim iznini kontrol edin.': 'This file could not be played. Check its format or the app\'s permission.', 'Ses dosyası yüklenemedi.': 'The audio file could not be loaded.',
    // Ana sayfa
    'Günaydın': 'Good morning', 'İyi günler': 'Good afternoon', 'İyi akşamlar': 'Good evening', 'İyi geceler': 'Good night',
    'Şimdi çalıyor': 'Now playing', 'Son dinlediğin': 'Last played', 'Dinlemeye başla': 'Start listening',
    'Son çalınanlar': 'Recently played', 'Çalma Listelerin': 'Your Playlists', 'En çok dinlediklerin': 'Your most played', '1 dk\'dan az': 'Under 1 min', '{0} dk': '{0} min', '{0} sa {1} dk': '{0} h {1} min',
    'Tüm Şarkılar': 'All Songs', 'Tüm Müzikler': 'All Music', 'Tüm Podcastler': 'All Podcasts', 'Tüm Sesli Kitaplar': 'All Audiobooks',
    'Bilgileri düzenle': 'Edit details', 'Seç': 'Select', 'Sil': 'Delete',
    // Sözler
    'İnternette ara': 'Search online', 'İnternette aranıyor…': 'Searching online…', 'Sözler internette bulunamadı.': 'No lyrics found online.', 'İnternette zamanlı söz bulunamadı.': 'No synced lyrics found online.', 'İnternete bağlanılamadı.': 'Could not connect to the internet.', 'Şu anda aranamıyor. Biraz sonra yeniden dene.': 'Search is not available right now. Try again in a moment.',
    'Sözleri internetten bul': 'Find lyrics online', 'Çalan şarkının adı ve sanatçısı LRCLIB söz arşivinde aranır.': 'Looks up the title and artist of the current song in the LRCLIB lyrics archive.',
    'Sözleri şarkıyla eşleştir': 'Sync lyrics to the song', 'Yeniden eşleştir': 'Sync again', 'Şarkı baştan çalar. Büyük yazılı satır söylenmeye başlayınca alttaki düğmeye bas.': 'The song plays from the start. Tap the button below when the large line starts.',
    'Şimdi söyleniyor': 'It starts now', 'Geri al': 'Undo', 'Baştan başla': 'Start over', '{0} / {1} satır': 'Line {0} of {1}', 'Eşleştirme kaydedilemedi. Telefonda boş yer aç.': 'The sync could not be saved. Free up some space on your phone.',
    'Sözler': 'Lyrics', 'Sözleri düzenle': 'Edit lyrics', 'Bu parçanın sözleri henüz yok.': 'No lyrics for this one yet.', 'Söz ekle': 'Add lyrics', 'Sözleri yapıştır': 'Paste the lyrics', 'Dosyadan seç': 'Choose a file',
    'Sözleri buraya yapıştır ya da bir dosya seç. Zamanlı dosyalarda (.lrc, .srt, .vtt) söylenen satır parlar.': 'Paste the lyrics here or choose a file. With timed files (.lrc, .srt, .vtt) the current line lights up.',
    'Bu dosyada okunabilir metin yok.': 'This file has no readable text.', 'Önce sözleri yapıştır ya da bir dosya seç.': 'Paste the lyrics or choose a file first.', 'Sözler kaydedilemedi. Telefonda boş yer aç.': 'The lyrics could not be saved. Free up some space on your phone.',
    // Listeler
    'Parça ara': 'Search songs', 'Parça ara...': 'Search songs...', 'İstatistikler': 'Statistics', 'Tümü': 'All', '"{0}" listesini silmek istiyor musunuz?': 'Delete the list "{0}"?',
    // Kategoriler
    'Kategori': 'Category', 'Şarkı': 'Song', 'Şarkılar': 'Songs', 'Müzikler': 'Music', 'Müzik': 'Instrumental', 'Podcast': 'Podcast', 'Podcastler': 'Podcasts', 'Sesli kitap': 'Audiobook', 'Sesli kitaplar': 'Audiobooks', 'Kategorisini değiştir': 'Change category', '{0} parçanın kategorisi': ['Category of {0} item', 'Category of {0} items'],
    '{0} parça': ['{0} song', '{0} songs'], '{0} sanatçı': ['{0} artist', '{0} artists'], 'Bilinmeyen sanatçı': 'Unknown artist', 'Geri': 'Back',
    'Burada henüz bir şey yok. Parçaya uzun basıp kategorisini değiştirebilirsin.': 'Nothing here yet. Long-press an item to change its category.',
    'Hayır': 'No', 'Evet': 'Yes', 'İptal': 'Cancel', 'Vazgeç': 'Cancel', 'Kaydet': 'Save', 'Listeye ekle': 'Add to list', 'Henüz liste yok.': 'No lists yet.', 'Yeni liste adı': 'New list name', '"{0}" adlı listeyi oluşturup bu parçaya eklemek istiyor musunuz?': 'Create the list "{0}" and add this song to it?',
    'Henüz parça yok.': 'No songs yet.', 'Alttaki Ekle düğmesiyle telefonunuzdaki şarkıları ekleyin.': 'Use the Add button below to add songs from your phone.',
    'Eşleşen parça bulunamadı.': 'No matching songs.',
    '"{0}" listeden kaldırılsın mı? Pikap klasöründeki dosyası da silinir.': 'Remove "{0}"? Its file in the Pikap folder is deleted too.', 'Parça listeden kaldırıldı ama dosyası silinemedi.': 'The song was removed, but its file could not be deleted.',
    '{0} parça seçildi': ['{0} song selected', '{0} songs selected'], '0 parça seçildi': '0 songs selected', 'Seçimi temizle': 'Clear selection', 'Seçilenlerden grup oluştur': 'Create group from selection',
    'Parça Ekle': 'Add Songs', '{0}: gruba ekle': '{0}: add to group', '{0}: gruptan çıkar': '{0}: remove from group', 'Ayrıntılar': 'Details', 'Diğer seçenekler': 'More options', 'Grubu sil': 'Delete group', 'Kapak ekle': 'Add cover', 'Kapak fotoğrafını değiştir': 'Change cover photo', 'Kaldır': 'Remove', 'Açıklama': 'Description', 'Grup adı yaz.': 'Enter a group name.', 'Önce alttaki Ekle düğmesiyle Pikap\'a şarkı ekle.': 'Add songs to Pikap first with the Add button below.',
    'Seçilen parçalardan grup oluştur': 'Create a group from the selected songs', 'Yeni grup': 'New group', 'Grup adı': 'Group name', 'Grup oluştur': 'Create group', '{0} parça bu gruba eklenecek.': ['{0} song will be added to this group.', '{0} songs will be added to this group.'],
    
    // Parça düzenleme ve görseller
    'Eklenme': 'Added', 'Süre': 'Length', 'Parçayı düzenle': 'Edit song', 'Başlık': 'Title', 'Sanatçı': 'Artist', 'Albüm': 'Album', 'Albüm sanatçısı': 'Album artist', 'Yıl': 'Year', 'Tür': 'Genre', 'Parça numarası': 'Track number', 'Disk numarası': 'Disc number',
    'Görsel ekle': 'Add picture', 'Görseli değiştir': 'Change picture', 'Görseli kaldır': 'Remove picture', 'Değiştir': 'Change', 'Görsel eklenemedi. Başka bir görsel dene.': 'The picture could not be added. Try another one.',
    // Şarkı ekleme
    '{0}/{1} şarkı Pikap klasörüne kopyalanıyor…': 'Copying song {0} of {1} to the Pikap folder…', '{0} şarkı kopyalanamadı. Telefondaki boş alanı kontrol edin.': ['{0} song could not be copied. Check the free space on your phone.', '{0} songs could not be copied. Check the free space on your phone.'], '{0} şarkı telefonda bulunamadı veya okunamadı.': ['{0} song could not be found or read on this phone.', '{0} songs could not be found or read on this phone.'],
    'Müzik izni gerekli': 'Music permission needed', 'Ayarları aç': 'Open settings', 'Pikap klasöründeki şarkıları çalmak için müzik ve ses iznini verin.': 'Allow access to music and audio so Pikap can play the songs in its folder.', 'Zaten ekli': 'Already added', 'Seçtiğin şarkılar listede var.': 'The songs you picked are already in your list.',
    // Uyku zamanlayıcısı
    'son': 'end', 'Uyku zamanlayıcısı: parça bitince': 'Sleep timer: when the song ends', 'Uyku zamanlayıcısı: {0} dakika kaldı': ['Sleep timer: {0} minute left', 'Sleep timer: {0} minutes left'], 'Müzik ne zaman dursun?': 'When should the music stop?', 'Bu parça bitince duracak.': 'Stops when this song ends.', '{0} dakika sonra duracak.': ['Stops in {0} minute.', 'Stops in {0} minutes.'], 'Parça bitince': 'When the song ends', 'Zamanlayıcıyı kapat': 'Turn off timer',
    // İstatistikler
    'Bugün dinlenen': 'Listened today', 'En çok dinlenen sanatçı': 'Top artist', 'En çok dinlenen albüm': 'Top album', 'En çok tekrar edilen parçalar': 'Most repeated song', 'Henüz veri yok': 'No data yet', '{0} kez': ['{0} time', '{0} times'], 'Günün hangi saatinde dinliyorsun': 'When you listen during the day', 'Dinleme geçmişi': 'Listening history', '{0} gün': ['{0} day', '{0} days'],
    // Karşılama, giriş ve görünüm
    'Kullanıcı adı': 'Username', 'Kullanıcı adı zorunlu.': 'A username is required.', 'Kullanıcı adı {0}-{1} karakter olmalı.': 'The username must be {0}-{1} characters.', 'Şifre en az {0} karakter olmalı.': 'The password needs at least {0} characters.', 'Şifre': 'Password',
    'Şunları mı arıyorsun?': 'Looking for these?', 'Son arananlar': 'Recent searches', 'Temizle': 'Clear', 'Arayıp açtığın parçalar burada görünecek.': 'Songs you open from search will show up here.', 'Aramayı temizle': 'Clear search', 'Kutu olarak göster': 'Show as grid', 'Liste olarak göster': 'Show as list', 'Menü': 'Menu', 'Hesabını gör': 'View account', 'Profil ekle': 'Add profile', 'Profil değiştirilemedi. Telefonda boş yer aç.': "Couldn't switch profiles. Free up some space on your phone.", 'Profili sil': 'Delete profile', 'Bu profili sil': 'Delete this profile', '"{0}" profili silinsin mi? Listeleri, istatistikleri ve ayarları geri gelmez. Şarkı dosyaların silinmez.': 'Delete the profile "{0}"? Its lists, statistics and settings can\'t be recovered. Your song files are kept.', 'Diğer profiller': 'Other profiles',
    'Adını yaz': 'Enter your name', 'liste': 'playlists', 'Renk, pikap gövdesi': 'Colour, turntable body', 'Ses': 'Sound', 'Ekolayzer, geçiş, sözler': 'Equalizer, crossfade, lyrics', 'OneDrive, Google Drive': 'OneDrive, Google Drive', 'Şifre, dil, güncelleme': 'Password, language, updates', 'Standart üyelik ({0})': 'Standard membership ({0})',
    'Hesaptan çık': 'Sign out', 'Çık': 'Sign out', 'Giriş ekranına dönersin. Şarkıların, listelerin ve ayarların silinmez.': 'You will return to the sign-in screen. Your songs, playlists and settings are kept.',
    'Zorunlu alan': 'Required', 'İsteğe bağlı': 'Optional', 'Göster': 'Show', 'Gizle': 'Hide', 'Beni hatırla': 'Remember me',
    'Uygulama doğrudan açılır.': 'The app opens straight away.', 'Her açılışta giriş ekranı gelir.': 'The sign-in screen appears every time.', 'Kaydol': 'Sign up',
    'Olmadı. Yeniden dene.': 'That did not work. Try again.', 'HOŞ GELDİN :)': 'WELCOME :)', 'TEKRAR HOŞ GELDİN :)': 'WELCOME BACK :)', 'Giriş yap': 'Sign in', 'Şifre yanlış.': 'Wrong password.',
    'Şifreni yaz.': 'Enter your password.', 'Şifremi unuttum': 'Forgot password', 'Şifreni kaldır': 'Remove your password', 'Pikap şifresini kaldırmak için telefonunun kilidini aç.': 'Unlock your phone to remove the Pikap password.', 'Telefonunda ekran kilidi yok. Önce bir ekran kilidi koy, sonra yeniden dene.': 'Your phone has no screen lock. Set one up first, then try again.',
    'Şifre kaldırıldı. Hesap bölümünden yenisini koyabilirsin.': 'Password removed. You can set a new one under Account.', 'Uygulama rengi': 'App colour', 'Altın': 'Gold', 'Kiremit': 'Brick', 'Yeşil': 'Green',
    'Mavi': 'Blue', 'Mor': 'Purple', 'Gül': 'Rose', 'Pikap gövdesi': 'Turntable body', 'Koyu': 'Dark',
    'Ahşap': 'Wood', 'Krem': 'Cream', 'Ayarlar': 'Settings', 'Devam': 'Continue', 'Zevkine göre ayarla': 'Make it yours',
    'Hepsini sonra Hesap bölümünden değiştirebilirsin.': 'You can change all of this later under Account.', 'Eklemeden devam et': 'Continue without adding', 'Profil fotoğrafı': 'Profile photo', 'Parça ekle': 'Add songs', 'Telefonundaki şarkıları seç. İstediğin zaman Ekle düğmesinden yenilerini eklersin.': 'Pick songs from your phone. You can always add more with the Add button.',
    'Son bir adım': 'One last step', 'Görünüm': 'Appearance', 'Ana sayfadaki bölümler': 'Home page sections', 'Kapattığın bölüm ana sayfada görünmez.': 'Sections you turn off are hidden on the home page.', 'Fotoğrafın görünümü': 'Picture style', 'Plağın ortasında': 'On the record', 'Yalnızca fotoğraf': 'Picture only', 'Şifre ve giriş': 'Password and sign-in', 'Şu anki şifre': 'Current password',
    'Yeni şifre': 'New password', 'Şifre, Beni hatırla kapalıyken uygulama açılınca sorulur.': 'The password is asked when the app opens and Remember me is off.', 'Şifreyi kaldır': 'Remove password', 'Şifre kaldırıldı.': 'Password removed.', 'Kaydedildi.': 'Saved.',
    'Fotoğraf seç': 'Choose a photo', 'Adımın ilk harfi': 'First letter of my name', 'Plak {0}': 'Record {0}', 'Şifre, Beni hatırla': 'Password, Remember me',
    // Hesap
    'parça': 'songs', 'dinledin': 'listened', 'Dil': 'Language', 'Ses ayarları': 'Sound settings', 'Ana ekrana widget ekle': 'Add home screen widget', 'Çalan parça ve düğmeler': 'Current song and buttons',
    'Güncellemeleri denetle': 'Check for updates', 'Yüklü sürüm: {0}': 'Installed version: {0}', 'Kontrol ediliyor…': 'Checking…', 'Uygulama güncel: {0}': 'You are up to date: {0}', 'Kontrol edilemedi. İnternet bağlantını kontrol et.': 'Could not check. Check your internet connection.',
    // Ses ayarları ve ekolayzer
    'Kesintisiz geçiş': 'Crossfade', 'Şarkı biterken sıradaki başlar, arada sessizlik olmaz.': 'The next song starts as this one ends, with no silence between.', 'Ses eşitleme': 'Volume levelling', 'Çok yüksek kaydedilmiş şarkıları kısar, ses şarkıdan şarkıya zıplamaz.': 'Turns down very loud recordings so the volume stays even between songs.',
    'Açık': 'On', 'Kapalı': 'Off', 'Deneniyor…': 'Testing…', 'Düz': 'Flat', 'Bas': 'Bass', 'Tiz': 'Treble', 'Vokal': 'Vocal', 'Rock': 'Rock', 'Pop': 'Pop', 'Önce bir şarkı ekle.': 'Add a song first.', 'Bu telefon ekolayzeri desteklemiyor. Müzik eskisi gibi çalar.': 'This phone does not support the equalizer. Music keeps playing as before.',
    // Yedekleme
    'Yedekleme': 'Backup', 'Listelerin, görsellerin ve istatistiklerin tek dosya olarak seçtiğin buluta kaydedilir.': 'Your lists, pictures and statistics are saved as one file to the cloud you choose.', 'Şarkıları da ekle ({0})': 'Include songs ({0})', '1 MB\'tan az': 'under 1 MB',
    'OneDrive\'a yedekle': 'Back up to OneDrive', 'Google Drive\'a yedekle': 'Back up to Google Drive', 'Yedekten geri yükle': 'Restore from backup', 'Başka yere kaydet': 'Save somewhere else', 'Yedek hazırlanıyor…': 'Preparing backup…', 'Yedek hazırlanıyor… %{0}': 'Preparing backup… {0}%', 'Yedekleme sürüyor…': 'Backup in progress…', 'Son yedek: {0}': 'Last backup: {0}', 'Henüz yedek almadın.': 'No backup yet.',
    'Yedek hazır. {0} ekranında klasörü seçip yüklemeyi onayla.': 'Backup ready. Choose a folder in {0} and confirm the upload.', 'Yedek hazır. Açılan ekranda klasörü seçip yüklemeyi onayla.': 'Backup ready. Choose where to save it on the screen that opens.', '{0} uygulaması bu telefonda bulunamadı. Play Store\'dan kurabilir ya da yedeği başka yere kaydedebilirsin.': '{0} is not installed on this phone. Install it from the Play Store or save the backup somewhere else.',
    'Yedek hazırlanamadı. Telefonda yeterli boş yer olduğundan emin ol.': 'The backup could not be prepared. Make sure your phone has enough free space.', 'Bu dosya bir Pikap yedeği değil ya da bozuk.': 'This file is not a Pikap backup or is damaged.',
    '{0} tarihli yedekte {1} parça var. Listelerin ve istatistiklerin yedektekilerle değişir. Telefondaki şarkı dosyaların silinmez.': 'Backup from {0}, songs: {1}. Your lists and statistics are replaced by the ones in the backup. Song files on your phone are not deleted.', '{0} tarihli yedekte {1} parça var, şarkı dosyaları yok. Listelerin ve istatistiklerin yedektekilerle değişir. Telefondaki şarkı dosyaların silinmez.': 'Backup from {0}, songs: {1}, without the song files. Your lists and statistics are replaced by the ones in the backup. Song files on your phone are not deleted.',
    'Geri yükle': 'Restore', 'Geri yükleniyor…': 'Restoring…', 'Geri yükleniyor… {0} şarkı hazır': ['Restoring… {0} song ready', 'Restoring… {0} songs ready'], 'Geri yüklenemedi. Boş yeri ve bağlantını kontrol edip yeniden dene. Listelerin değişmedi.': 'Could not restore. Check your free space and connection, then try again. Your lists have not changed.', 'Geri yüklenemedi. Listelerin değişmedi.': 'Could not restore. Your lists have not changed.',
    // Güncelleme
    'Yeni sürüm var': 'Update available', 'Pikap {0} çıktı. Güncellemek ister misin? Şarkıların ve listelerin kalır.': 'Pikap {0} is out. Update now? Your songs and lists stay.', 'Daha sonra': 'Later', 'Güncelle': 'Update', 'Tarayıcıda indir': 'Download in browser', 'İndiriliyor… %{0}': 'Downloading… {0}%', 'İndiriliyor': 'Downloading', 'Tekrar dene': 'Try again',
    'Açılan ekranda Pikap için “Bu kaynaktan izin ver”i aç, sonra geri dön. Bu yalnızca bir kez gerekir.': 'On the screen that opens, turn on “Allow from this source” for Pikap, then come back. You only need to do this once.', 'İndi. Açılan pencerede Güncelle\'ye dokun.': 'Downloaded. Tap Update in the window that opens.',
    // Android'den gelen açıklamalar
    'Kurulum iptal edildi.': 'Installation cancelled.', 'Android güncellemeyi kuramadı.': 'Android could not install the update.', 'Kurulum izni ekranı açılamadı.': 'The install permission screen could not be opened.', 'Güncelleme indirilemedi. İnternet bağlantını kontrol et.': 'The update could not be downloaded. Check your internet connection.', 'Kurulum için izin verilmedi.': 'Permission to install was not given.'
  };

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('pikap:language')); } catch {}
  const language = saved === 'tr' || saved === 'en' ? saved : navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en';

  function T(text, ...values) {
    const key = typeof text === 'string' ? text : text.reduce((all, piece, index) => `${all}{${index - 1}}${piece}`);
    let result = key;
    if (language === 'en') {
      result = EN[key];
      if (Array.isArray(result)) result = result[values.find(value => Number.isFinite(Number(value))) == 1 ? 0 : 1];
      if (result === undefined) { console.warn('Çevirisi yok:', key); result = key; }
    }
    return result.replace(/\{(\d)\}/g, (_, index) => values[index]);
  }

  // Sayfadaki sabit yazılar; bu dosya öteki betiklerden önce çalıştığı için şarkı adları henüz yoktur.
  function translatePage() {
    document.documentElement.lang = language;
    if (language === 'tr') return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.data.trim();
      if (/\p{L}/u.test(text)) walker.currentNode.data = T(text);
    }
    document.querySelectorAll('[title], [aria-label], [placeholder]').forEach(node => ['title', 'aria-label', 'placeholder'].forEach(name => {
      if (node.hasAttribute(name)) node.setAttribute(name, T(node.getAttribute(name)));
    }));
  }

  window.T = T;
  window.PikapText = Object.freeze({
    language, dictionary: EN, decimal: language === 'tr' ? ',' : '.',
    async setLanguage(value) {
      if (value === language) return;
      await window.PikapStorage.storageSet('language', value);
      window.PikapNative.reload(); // Kalınan yer saklanır.
    }
  });
  translatePage();
  document.addEventListener('DOMContentLoaded', () => window.PikapNative.language(language));
})();
