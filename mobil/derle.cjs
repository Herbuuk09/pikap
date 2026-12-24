'use strict';
// APK üretir: npm run apk. Gradle ve Android Studio gerekmez. "--kur" bağlı telefona yükler.
// "--play" (npm run play) Play Store için kendini güncellemeyen, internet izni olmayan Pikap.aab üretir.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { root, files } = require('./sayfa.cjs');
const { version } = require('../package.json');

const MIN_SDK = '26', TARGET_SDK = '36', BUILD_TOOLS = '36.0.0';
const sdk = [process.env.ANDROID_HOME, 'C:\\Android\\Sdk', path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')]
  .find(folder => folder && fs.existsSync(path.join(folder, 'build-tools', BUILD_TOOLS)) && fs.existsSync(path.join(folder, 'platforms', `android-${TARGET_SDK}`)));
if (!sdk) { console.error(`Android SDK bulunamadı (build-tools ${BUILD_TOOLS} ve platforms android-${TARGET_SDK} gerekli).`); process.exit(1); }
const tools = path.join(sdk, 'build-tools', BUILD_TOOLS);
const androidJar = path.join(sdk, 'platforms', `android-${TARGET_SDK}`, 'android.jar');
const play = process.argv.includes('--play');
const bundletool = path.join(sdk, 'bundletool-all-1.18.3.jar');
if (play && !fs.existsSync(bundletool)) { console.error(`bundletool bulunamadı: ${bundletool}`); process.exit(1); }
const work = path.join(__dirname, play ? '.gecici-play' : '.gecici');
const apk = path.join(__dirname, 'Pikap.apk');
const java = name => process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', `${name}.exe`) : name;
// Göreli yollar, kullanıcı adındaki Türkçe karakterlerin araçları bozmasını önler.
const run = (file, args) => execFileSync(file, args, { cwd: work, stdio: 'inherit' });

fs.rmSync(work, { recursive: true, force: true });
for (const folder of ['assets/css', 'assets/js', 'classes', 'dex', ...(play ? ['base'] : [])]) fs.mkdirSync(path.join(work, folder), { recursive: true });
fs.cpSync(path.join(__dirname, 'android'), work, { recursive: true });
fs.cpSync(path.join(__dirname, play ? 'android-play' : 'android-github'), path.join(work, 'java'), { recursive: true });
if (play) {
  const manifest = path.join(work, 'AndroidManifest.xml');
  const text = fs.readFileSync(manifest, 'utf8').replace(/ *<!-- github\b[^]*?<!-- \/github -->\r?\n/g, '');
  if (/INTERNET|INSTALL|Installer/.test(text)) throw new Error('Play Store sürümünde kendini güncelleme izni kaldı.');
  fs.writeFileSync(manifest, text);
}
for (const [target, source] of Object.entries(files)) fs.copyFileSync(path.join(root, source), path.join(work, 'assets', target));

const [major, minor, patch] = version.split('.').map(Number);
run(path.join(tools, 'aapt2.exe'), ['compile', '--dir', 'res', '-o', 'res.zip']);
run(path.join(tools, 'aapt2.exe'), ['link', '-I', androidJar, '--manifest', 'AndroidManifest.xml', '--java', 'java',
  '--min-sdk-version', MIN_SDK, '--target-sdk-version', TARGET_SDK,
  '--version-code', String(major * 10000 + minor * 100 + patch), '--version-name', version,
  ...(play ? ['--proto-format'] : []), '-o', 'app.apk', 'res.zip']);
const list = (folder, extension) => fs.readdirSync(path.join(work, folder), { recursive: true }).map(String)
  .filter(name => name.endsWith(extension)).map(name => `${folder}/${name.replaceAll('\\', '/')}`);
run(java('javac'), ['--release', '11', '-Xlint:-options', '-encoding', 'UTF-8', '-classpath', androidJar, '-d', 'classes', ...list('java', '.java')]);
run(java('java'), ['-cp', path.join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', MIN_SDK, '--lib', androidJar, '--output', 'dex', ...list('classes', '.class')]);

if (play) { buildBundle(); process.exit(); }

// Play Store paketi. Yükleme anahtarı APK imzasından ayrıdır: Google en az 2048 bit RSA ister.
function buildBundle() {
  const at = name => path.join(work, 'base', name);
  execFileSync(java('jar'), ['--extract', '--file', '../app.apk'], { cwd: at('.'), stdio: 'inherit' });
  for (const folder of ['manifest', 'dex']) fs.mkdirSync(at(folder), { recursive: true });
  fs.renameSync(at('AndroidManifest.xml'), at('manifest/AndroidManifest.xml'));
  fs.copyFileSync(path.join(work, 'dex/classes.dex'), at('dex/classes.dex'));
  fs.cpSync(path.join(work, 'assets'), at('assets'), { recursive: true });
  run(java('jar'), ['--create', '--no-manifest', '--file', 'base.zip', '-C', 'base', '.']);
  run(java('java'), ['-jar', bundletool, 'build-bundle', '--modules=base.zip', '--output=Pikap.aab']);
  const folder = path.join(__dirname, 'imza'), password = path.join(folder, 'play-parola.txt');
  if (!fs.existsSync(path.join(folder, 'play-yukleme.p12'))) {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(password, randomBytes(24).toString('hex'));
    run(java('keytool'), ['-genkeypair', '-keystore', '../imza/play-yukleme.p12', '-storetype', 'PKCS12', '-storepass:file', '../imza/play-parola.txt',
      '-alias', 'yukleme', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '20000', '-dname', 'CN=Pikap']);
  }
  run(java('jarsigner'), ['-keystore', '../imza/play-yukleme.p12', '-storetype', 'PKCS12', '-storepass:file', '../imza/play-parola.txt',
    '-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256', 'Pikap.aab', 'yukleme']);
  const bundle = path.join(__dirname, 'Pikap.aab');
  fs.copyFileSync(path.join(work, 'Pikap.aab'), bundle);
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`\nHazır: ${bundle} (${(fs.statSync(bundle).size / 1024).toFixed(0)} KB)`);
}

// assets aapt2 yerine jar ile eklenir: aapt2 Windows'ta adlara ters eğik çizgi yazar, Android bunları bulamaz.
run(java('jar'), ['--update', '--no-manifest', '--file', 'app.apk', '-C', 'dex', 'classes.dex', 'assets']);
run(path.join(tools, 'zipalign.exe'), ['-f', '4', 'app.apk', 'aligned.apk']);

// Güncellemelerin kurulabilmesi için her derlemede aynı imza kullanılır.
const signing = path.join(__dirname, 'imza');
const key = path.join(signing, 'pikap.p12'), password = path.join(signing, 'parola.txt');
if (!fs.existsSync(key)) {
  fs.mkdirSync(signing, { recursive: true });
  fs.writeFileSync(password, randomBytes(24).toString('hex'));
  run(java('keytool'), ['-genkeypair', '-keystore', '../imza/pikap.p12', '-storetype', 'PKCS12', '-storepass:file', '../imza/parola.txt',
    '-alias', 'pikap', '-keyalg', 'EC', '-groupname', 'secp256r1', '-validity', '20000', '-dname', 'CN=Pikap']);
}
run(java('java'), ['-jar', path.join(tools, 'lib', 'apksigner.jar'), 'sign', '--ks', '../imza/pikap.p12', '--ks-pass', 'file:../imza/parola.txt',
  '--v1-signing-enabled', 'false', '--v4-signing-enabled', 'false', '--min-sdk-version', MIN_SDK, '--out', 'signed.apk', 'aligned.apk']);
fs.copyFileSync(path.join(work, 'signed.apk'), apk);
fs.rmSync(work, { recursive: true, force: true });
console.log(`\nHazır: ${apk} (${(fs.statSync(apk).size / 1024).toFixed(0)} KB)`);

if (process.argv.includes('--kur')) {
  const adb = path.join(sdk, 'platform-tools', 'adb.exe');
  const devices = execFileSync(adb, ['devices'], { encoding: 'utf8' }).split('\n').filter(line => /\tdevice\s*$/.test(line));
  if (devices.length === 1) execFileSync(adb, ['install', '-r', apk], { stdio: 'inherit' });
  else console.log('Bağlı tek bir telefon bulunamadı. Pikap.apk dosyasını telefona gönderip açarak kurabilirsiniz.');
}
