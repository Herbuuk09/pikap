// Ses ayarları: kesintisiz geçiş ve ses eşitleme.
(() => {
  'use strict';
  const { storageGet, storageSet } = window.PikapStorage;
  const TARGET = -16; // dB. Bundan yüksek kayıtlar kısılır; alçaklar yükseltilmez, ses bozulmaz.
  const options = { crossfade: true, normalize: true };
  let levels = {}; // fileKey → ortalama ses (dB); ölçülemediyse null
  let waiting = [], measuring = null, measureId = 0;
  const ready = Promise.all(['crossfade', 'normalize', 'loudness'].map(storageGet)).then(([crossfade, normalize, saved]) => {
    options.crossfade = crossfade !== false;
    options.normalize = normalize !== false;
    if (saved && typeof saved === 'object') levels = saved;
  });

  function gain(track) {
    const level = levels[track?.fileKey];
    return options.normalize && Number.isFinite(level) ? Math.min(1, 10 ** ((TARGET - level) / 20)) : 1;
  }
  // Şarkıları sırayla, telefonun boş zamanında ölçer. Her şarkı bir kez ölçülür.
  async function scan(tracks) {
    await ready;
    if (!options.normalize) return;
    const known = new Set(waiting.map(track => track.fileKey));
    waiting.push(...tracks.filter(track => track.filePath && !(track.fileKey in levels) && !known.has(track.fileKey) && track.fileKey !== measuring?.fileKey));
    if (!measuring) next();
  }
  function next() {
    measuring = options.normalize && waiting.shift() || null;
    if (measuring) window.PikapNative.measure(++measureId, measuring.filePath);
    else waiting = [];
  }
  function measured(id, level) {
    if (id !== measureId || !measuring) return;
    levels[measuring.fileKey] = Number.isFinite(level) ? Math.round(level * 10) / 10 : null;
    storageSet('loudness', levels);
    next();
  }

  // Ayar düğmelerini verilen kutuya ekler; karşılama ekranı da kullanır.
  function settings(box) {
    function row(className, name, note, isOn, change) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `switch-row ${className}`;
      button.setAttribute('role', 'switch');
      button.innerHTML = '<span><b></b><small></small></span><i></i>';
      button.querySelector('b').textContent = name;
      button.querySelector('small').textContent = note;
      const show = () => button.setAttribute('aria-checked', String(isOn()));
      button.onclick = () => { change(!isOn()); show(); };
      show();
      box.append(button);
    }
    row('set-lyrics', T`Sözleri internetten bul`, T`Çalan şarkının adı ve sanatçısı LRCLIB söz arşivinde aranır.`, window.PikapLyrics.isOnline, window.PikapLyrics.setOnline);
    const save = name => value => { options[name] = value; storageSet(name, value); };
    row('set-crossfade', T`Kesintisiz geçiş`, T`Şarkı biterken sıradaki başlar, arada sessizlik olmaz.`, () => options.crossfade, save('crossfade'));
    row('set-normalize', T`Ses eşitleme`, T`Çok yüksek kaydedilmiş şarkıları kısar, ses şarkıdan şarkıya zıplamaz.`, () => options.normalize, value => { save('normalize')(value); window.PikapPlayer.volumeChanged(); });
  }
  function open() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card sound-card" role="dialog" aria-label="${T`Ses ayarları`}"><div class="stats-head"><h2>${T`Ses ayarları`}</h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div><div class="sound-rows"></div></div>`;
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    overlay.querySelector('.stats-close').onclick = () => overlay.remove();
    settings(overlay.querySelector('.sound-rows'));
    const equalizer = document.createElement('button');
    equalizer.className = 'modal-btn modal-btn-primary open-eq';
    equalizer.textContent = T`Ekolayzer`;
    equalizer.onclick = () => { overlay.remove(); window.PikapEqualizer.open(); };
    overlay.querySelector('.sound-card').append(equalizer);
    document.body.append(overlay);
  }

  window.PikapPlayback = Object.freeze({ gain, scan, measured, open, settings, crossfade: () => options.crossfade });
})();
