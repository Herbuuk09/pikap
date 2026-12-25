# Pikap

Telefondaki şarkıları çalan, gruplama ve dinleme istatistikleri sunan küçük bir telefon uygulaması. Android 8 ve üzerinde çalışır. Müzik için internet gerekmez; internet izni sözleri LRCLIB arşivinde aramak (Ses ayarlarından kapatılabilir), GitHub'daki son sürüme bakmak ve onaylarsanız indirip kurmak içindir.

## İndirme ve güncelleme

[**Pikap.apk dosyasını indir**](https://github.com/Herbuuk09/pikap/releases/latest/download/Pikap.apk) ve telefonda açıp kurun. Yeni sürüm çıkınca uygulama açılışta sorar, indirir ve Android'in kurulum penceresini açar; şarkılar ve ayarlar kalır. Elle bakmak için sağ üstteki **Hesap > Ayarlar > Güncellemeleri denetle**.

## Bilgisayarda çalıştırma

**Mobil Onizleme.bat** dosyasına çift tıklayın veya `npm start` çalıştırın. Uygulama telefon görünümünde açılır; `js/`, `css/` veya `mobil/web/` içinde bir dosya kaydedildiğinde kendini yeniler. Windows Müzik klasöründeki şarkıları, klasör boşsa deneme seslerini kullanır. Node.js dışında kurulum gerektirmez.

Claude içinde yan panelde açmak için `.claude/launch.json` içindeki `pikap` yapılandırması kullanılır.

## Telefona kurma

**Mobil APK Olustur.bat** `mobil/Pikap.apk` dosyasını üretir; USB hata ayıklaması açık bir telefon bağlıysa yükler. Yalnızca derlemek için `npm run apk`. Yeni sürüm yayınlamadan önce `package.json` içindeki `version` artırılır; APK, GitHub sürümüne `Pikap.apk` adıyla eklenir.

Derleme için JDK ile `C:\Android\Sdk` veya `ANDROID_HOME` altında `build-tools/36.0.0` ve `platforms/android-36` gerekir.

`mobil/imza/` APK imzasını tutar. Kaybolursa yeni sürüm eskisinin üzerine kurulamaz; yedekleyin ve paylaşmayın.

## Play Store

`npm run play`, `mobil/Pikap.aab` dosyasını üretir. Bu sürümde kurulum izni yoktur, uygulama kendini güncellemez. `C:\Android\Sdk` içinde `bundletool-all-1.18.3.jar` da gerekir. Yükleme anahtarı `mobil/imza/` içindedir. Mağaza metinleri ve görselleri `magaza/` klasöründedir; gizlilik politikası `docs/gizlilik.html` dosyasıdır ve GitHub Pages'te yayınlanır.

## Dosyalar

- `muzik-calar-duzeltilmis (1).html`: arayüzün ana HTML dosyası. Dosya listesi `mobil/sayfa.cjs` içindedir.
- `css/styles.css`: ana görünüm. `mobil/web/mobile.css`: telefon düzeni.
- `js/app.js`: kütüphane, gruplar, seçim, oynatma ve istatistikler.
- `js/account.js`: ana sayfadaki selamlama ve hesap penceresi (ad yalnızca telefonda saklanır).
- `js/bubble.js`: seçili öğenin arkasında kayan altın baloncuk. `css/inter.css`: gömülü Inter yazı tipi.
- `js/lyrics.js`: parça sözleri. `js/images.js`: şarkı ve grup görselleri. `js/playback.js`, `js/equalizer.js`: ses ayarları.
- `js/storage.js`, `js/track-model.js`: kayıt ve parça modeli.
- `mobil/web/mobile.js`: telefon katmanı; şarkı listesi, seçici, sayfalar ve Android bağlantısı.
- `mobil/android/`: Android penceresi, arka planda çalma, bildirim ve kulaklık kontrolleri.
- `mobil/android-github/`: yalnızca GitHub sürümündeki güncelleme. `mobil/android-play/`: Play Store sürümündeki boş karşılığı.

**Ekle**, Android'in dosya ekranını `Music/Pikap` klasöründe açar. Başka klasörden seçilen şarkılar bu klasöre kopyalanır; hepsi buradan çalınır. Klasör uygulama ilk açıldığında (Android 10 ve öncesinde ilk şarkı eklenirken) oluşur. Listeden kaldırmak, klasördeki dosyayı da siler. Bilgisayardaki önizleme dosya kopyalamaz.

## Kontrol

`npm install`, ardından `npm test`: veri modelini ve telefon arayüzünü kurulu Microsoft Edge ile dener.

## Yedekleme

Hesap > Yedekleme listeleri, sözleri, görselleri, istatistikleri ve istenirse şarkıları tek zip dosyasında toplar; yüklemeyi telefondaki OneDrive ya da Google Drive uygulaması yapar. Pikap'ın bu hesaplara erişimi yoktur.

## Dil

Arayüz Türkçe ve İngilizcedir. Yazılar kodda T`…` içinde Türkçe durur, İngilizceleri `js/i18n.js` sözlüğündedir. `node tests/diller.cjs` eksik çeviriyi yakalar ve ekranları iki dilde gezer.
