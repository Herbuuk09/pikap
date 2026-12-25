// Ekolayzer. Yalnızca açılınca devreye girer; hiç açılmadıysa ses doğrudan çalar.
(() => {
  'use strict';
  const { storageGet, storageSet } = window.PikapStorage;
  const BANDS = [60, 230, 910, 3600, 14000], LIMIT = 12;
  const PRESETS = [
    [T`Düz`, [0, 0, 0, 0, 0]], [T`Bas`, [7, 4, 0, 0, 0]], [T`Tiz`, [0, 0, 0, 4, 7]],
    [T`Vokal`, [-3, 0, 4, 4, 1]], [T`Rock`, [5, 3, -1, 3, 5]], [T`Pop`, [-1, 2, 4, 2, -1]]
  ];
  let settings = { on: false, gains: [0, 0, 0, 0, 0] };
  let players = [], context = null, preamp = null, filters = [], suspendTimer, busy = false;
  const ready = storageGet('equalizer').then(saved => {
    if (Array.isArray(saved?.gains) && saved.gains.length === BANDS.length && saved.gains.every(Number.isFinite)) settings = { on: saved.on === true, gains: saved.gains };
  });

  function build() {
    if (context) return;
    context = new AudioContext();
    preamp = context.createGain();
    filters = BANDS.map((frequency, index) => {
      const filter = context.createBiquadFilter();
      filter.type = index === 0 ? 'lowshelf' : index === BANDS.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = frequency;
      filter.Q.value = .9;
      return filter;
    });
    [preamp, ...filters].reduce((from, to) => (from.connect(to), to)).connect(context.destination);
    players.forEach(player => context.createMediaElementSource(player).connect(preamp));
  }
  function apply() {
    if (!context) return;
    const gains = settings.on ? settings.gains : BANDS.map(() => 0);
    filters.forEach((filter, index) => filter.gain.setTargetAtTime(gains[index], context.currentTime, .03));
    // Yükseltilen bant sesi bozmasın diye genel ses o kadar kısılır.
    preamp.gain.setTargetAtTime(10 ** (-Math.max(0, ...gains) / 20), context.currentTime, .03);
  }
  // Çalma başlayınca uyandırır, durunca pil harcamasın diye uyutur.
  function active(playing) {
    clearTimeout(suspendTimer);
    if (playing) {
      if (settings.on && !context) { build(); apply(); }
      context?.resume();
    } else if (context) suspendTimer = setTimeout(() => context.suspend(), 1500);
  }

  // Bazı telefonlarda ses sayfanın içinden geçemez ve müzik susar; açmadan önce sessizce denenir.
  async function works(url) {
    const player = new Audio(url), test = new AudioContext();
    try {
      const analyser = test.createAnalyser(), mute = test.createGain();
      mute.gain.value = 0;
      test.createMediaElementSource(player).connect(analyser).connect(mute).connect(test.destination);
      await Promise.all([test.resume(), player.play()]);
      if (player.duration > 10) player.currentTime = player.duration * .3;
      const samples = new Float32Array(analyser.fftSize);
      for (let i = 0; i < 30; i++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        analyser.getFloatTimeDomainData(samples);
        if (samples.some(value => Math.abs(value) > 1e-4)) return true;
      }
      return false;
    } catch (error) {
      console.warn('Ekolayzer denenemedi', error);
      return false;
    } finally {
      player.pause();
      player.removeAttribute('src');
      test.close();
    }
  }
  // Açılamazsa nedenini döndürür.
  async function setOn(on) {
    if (on && !context) {
      const url = window.PikapPlayer.currentUrl();
      if (!url) return T`Önce bir şarkı ekle.`;
      if (!await works(url)) return T`Bu telefon ekolayzeri desteklemiyor. Müzik eskisi gibi çalar.`;
      build();
      active(window.PikapPlayer.isPlaying());
    }
    settings.on = on;
    apply();
    storageSet('equalizer', settings);
    return '';
  }

  function open() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal-card eq-card" role="dialog" aria-label="${T`Ekolayzer`}"><div class="stats-head"><h2>${T`Ekolayzer`}</h2><button class="stats-close" aria-label="${T`Kapat`}">✕</button></div>
      <button class="switch-row eq-switch" role="switch"><span><b>${T`Ekolayzer`}</b><small></small></span><i></i></button>
      <div class="eq-presets"></div><div class="eq-bands"></div></div>`;
    const part = selector => overlay.querySelector(selector);
    overlay.onclick = event => { if (event.target === overlay) overlay.remove(); };
    part('.stats-close').onclick = () => overlay.remove();
    const sliders = [];
    function show(note = '') {
      part('.eq-switch').setAttribute('aria-checked', String(settings.on));
      part('small').textContent = note || (settings.on ? T`Açık` : T`Kapalı`);
      overlay.querySelectorAll('.eq-presets button').forEach((button, index) => button.classList.toggle('active', settings.on && PRESETS[index][1].join() === settings.gains.join()));
      sliders.forEach(({ slider, value }, index) => {
        const gain = settings.gains[index];
        slider.value = gain;
        slider.style.setProperty('--played', (gain + LIMIT) / (2 * LIMIT));
        value.textContent = `${gain > 0 ? '+' : ''}${gain} dB`;
      });
    }
    async function turn(on) {
      if (busy) return;
      busy = true;
      show(T`Deneniyor…`);
      const note = await setOn(on);
      busy = false;
      show(note);
    }
    function change(gains) {
      settings.gains = gains;
      if (settings.on) { apply(); storageSet('equalizer', settings); show(); }
      else { show(); turn(true); }
    }
    part('.eq-switch').onclick = () => turn(!settings.on);
    PRESETS.forEach(([name, gains]) => {
      const button = document.createElement('button');
      button.className = 'range-chip';
      button.textContent = name;
      button.onclick = () => change([...gains]);
      part('.eq-presets').append(button);
    });
    BANDS.forEach((band, index) => {
      const row = document.createElement('label'), name = document.createElement('span'), slider = document.createElement('input'), value = document.createElement('output');
      name.textContent = band < 1000 ? `${band} Hz` : `${band / 1000} kHz`.replace('.', PikapText.decimal);
      Object.assign(slider, { type: 'range', min: -LIMIT, max: LIMIT, step: 1 });
      slider.oninput = () => change(settings.gains.map((gain, i) => i === index ? Number(slider.value) : gain));
      row.append(name, slider, value);
      part('.eq-bands').append(row);
      sliders.push({ slider, value });
    });
    show();
    document.body.append(overlay);
  }

  window.PikapEqualizer = Object.freeze({ connect(elements) { players = elements; return ready; }, active, open, isOn: () => settings.on });
  document.addEventListener('DOMContentLoaded', () => { document.getElementById('eqBtn').onclick = open; });
})();
