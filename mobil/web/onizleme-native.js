// Yalnızca bilgisayardaki önizlemede kullanılır; APK'ya girmez. MainActivity.Bridge'in yerini tutar.
window.PikapNative = {
  songUrl: path => path,
  requestSongs: () => fetch('/sarkilar').then(response => response.json()).then(songs => window.PikapMobile.songs(songs)),
  exists: paths => {
    const request = new XMLHttpRequest();
    request.open('GET', '/sarkilar', false);
    request.send();
    const known = new Set(JSON.parse(request.responseText).map(song => song.path));
    return JSON.stringify(JSON.parse(paths).map(path => known.has(path)));
  },
  // Önizleme dosya kopyalamaz; telefondaki akışı taklit eder.
  copySong: (id, path) => { setTimeout(() => window.PikapMobile.copied(id, path), 60); },
  removeSong: () => true,
  openSettings() {},
  version: () => 'önizleme',
  openUpdate() { window.updateOpened = true; },
  state: (...state) => { window.lastNativeState = state; }
};
new EventSource('/degisiklik').onmessage = () => location.reload();
