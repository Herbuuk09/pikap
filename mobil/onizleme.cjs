'use strict';
// Telefon uygulamasını bilgisayarda açar: npm start. Kaynak dosya kaydedilince kendini yeniler.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { root, files } = require('./sayfa.cjs');

const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.slice(7) || process.env.PIKAP_PORT) || 5210;
const address = `http://localhost:${port}/`;
const types = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', aac: 'audio/aac', opus: 'audio/ogg' };

const frame = `<!DOCTYPE html><html lang="tr"><meta charset="utf-8"><title>Pikap Mobil</title><style>
body{margin:0;height:100vh;display:grid;place-items:center;background:#0b0907}
iframe{width:min(390px,100vw);height:min(844px,100vh);border:0;border-radius:24px;box-shadow:0 0 0 1px #3a3126}
</style><iframe src="/uygulama.html" allow="autoplay" title="Pikap telefon önizlemesi"></iframe></html>`;

// Testler tek tonlu, kısa sesleri ölçer; önizlemede ise ekolayzer duyulsun diye bas, akor ve zil içeren küçük bir ezgi çalar.
const testing = Boolean(process.env.PIKAP_PORT);
function melody(root) {
  const rate = 32000, count = rate * 20, wav = Buffer.alloc(44 + count * 2), beat = .5;
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
  const wave = (note, time) => Math.sin(2 * Math.PI * root * 2 ** (note / 12) * time), chords = [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], tune = [12, 16, 19, 16, 24, 19, 16, 14];
  for (let i = 0; i < count; i++) {
    const time = i / rate, step = Math.floor(time / beat), into = time % beat, half = time % (beat / 2), chord = chords[Math.floor(step / 4) % 4];
    const bass = (wave(chord[0] - 24, time) + .5 * wave(chord[0] - 12, time)) * Math.exp(-into * 3) * .28;
    const pad = chord.reduce((sum, note) => sum + wave(note, time), 0) * .05;
    const lead = (wave(tune[step % 8], time) + .3 * wave(tune[step % 8] + 12, time)) * Math.exp(-into * 5) * .14;
    const hat = (Math.random() * 2 - 1) * Math.exp(-half * 60) * .12;
    wav.writeInt16LE(Math.round((bass + pad + lead + hat) * Math.min(1, into * 200 + .2) * 32000), 44 + i * 2);
  }
  return wav;
}
function tone(frequency) {
  if (!testing) return melody(frequency);
  const rate = 8000, samples = rate * 20, wav = Buffer.alloc(44 + samples, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(samples, 40);
  for (let i = 0; i < samples; i++) wav[44 + i] = 128 + Math.round(20 * Math.sin(2 * Math.PI * frequency * i / rate));
  return wav;
}

// Windows Müzik klasörü; boşsa deneme sesleri.
function findSongs() {
  for (const folder of [path.join(os.homedir(), 'Music')]) {
    let names = [];
    try { names = fs.readdirSync(folder, { recursive: true }); } catch {}
    const songs = names.map(String).filter(name => types[path.extname(name).slice(1).toLowerCase()]).slice(0, 500).map(name => {
      const file = path.join(folder, name);
      const label = path.basename(name).replace(/^[0-9a-f]{8}-[0-9a-f-]{27}-/i, '');
      return { file, name: label, size: fs.statSync(file).size, type: types[path.extname(name).slice(1).toLowerCase()] };
    });
    if (songs.length) return songs;
  }
  return [['Deneme sesi 1', 220], ['Deneme sesi 2', 330], ['Deneme sesi 3', 440]].map(([title, frequency]) => {
    const data = tone(frequency);
    return { data, name: `${title}.wav`, size: data.length, type: 'audio/wav', artist: 'Pikap' };
  });
}
const songs = findSongs();

function sendSong(request, response, song) {
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
  const start = range ? Number(range[1]) : 0;
  const end = Math.min(range?.[2] ? Number(range[2]) : Infinity, song.size - 1);
  if (start > end) { response.writeHead(416).end(); return; }
  response.writeHead(range ? 206 : 200, {
    'Content-Type': song.type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${song.size}` })
  });
  if (song.data) response.end(song.data.subarray(start, end + 1));
  else fs.createReadStream(song.file, { start, end }).on('error', () => response.destroy()).pipe(response);
}

const watchers = new Set();
let reloadTimer;
for (const folder of ['js', 'css', 'mobil/web']) {
  fs.watch(path.join(root, folder), () => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => watchers.forEach(client => client.write('data: yenile\n\n')), 150);
  });
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, address).pathname;
  const send = (type, body) => response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
  try {
    if (url === '/') return send('text/html', frame);
    if (url === '/uygulama.html') return send('text/html', fs.readFileSync(path.join(root, files['index.html']), 'utf8').replace('<script src="js/mobile.js"', '<script src="js/onizleme-native.js" defer></script>\n<script src="js/mobile.js"'));
    if (url === '/js/onizleme-native.js') return send('text/javascript', fs.readFileSync(path.join(__dirname, 'web/onizleme-native.js')));
    if (url === '/sarkilar') return send('application/json', JSON.stringify(songs.map(({ name, size, type, artist }, index) => ({ name, size, type, path: `/sarki/${index}/${encodeURIComponent(name)}`, title: name.replace(/\.[^.]+$/, ''), artist: artist || '', album: '', duration: 0 }))));
    if (url === '/degisiklik') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }).write('\n');
      watchers.add(response);
      request.on('close', () => watchers.delete(response));
      return;
    }
    const song = songs[/^\/sarki\/(\d+)\//.exec(url)?.[1]];
    if (song) return sendSong(request, response, song);
    const source = files[url.slice(1)];
    if (source) return send(url.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(path.join(root, source)));
    response.writeHead(404).end();
  } catch (error) {
    console.error(error);
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(error.message);
  }
});

function openWindow() {
  if (process.argv.includes('--sessiz')) return;
  spawn('cmd', ['/c', 'start', '', 'msedge', `--app=${address}`, '--window-size=430,920'], { stdio: 'ignore', windowsHide: true });
}
server.on('error', error => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.log('Önizleme zaten çalışıyor, pencere açılıyor.');
  openWindow();
  setTimeout(() => process.exit(), 1000);
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Pikap Mobil önizlemesi: ${address}\nKapatmak için bu pencereyi kapatın.`);
  openWindow();
});
