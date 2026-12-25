// İğnenin plağa değme sesi: kısa bir tok ses ve hafif cızırtı. Ses dosyası yoktur, telefonda üretilir.
(() => {
  'use strict';
  const { storageGet, storageSet } = window.PikapStorage;
  const LENGTH = 1.8;
  let enabled = true, context = null, record = null, source = null;
  storageGet('needle-sound').then(saved => { enabled = saved !== false; });

  function createRecord(rate) {
    const buffer = context.createBuffer(1, Math.round(rate * LENGTH), rate), data = buffer.getChannelData(0);
    let hiss = 0;
    for (let i = 0; i < data.length; i++) {
      const time = i / rate, edge = Math.min(1, time / .08, (LENGTH - time) / .7);
      hiss += (Math.random() * 2 - 1 - hiss) * .12; // Yumuşatılmış hışırtı
      const thump = time < .04 ? 0 : Math.sin(2 * Math.PI * 62 * (time - .04)) * Math.exp(-(time - .04) * 22);
      data[i] = hiss * .1 * edge + thump * .3;
    }
    for (let i = 0; i < 26; i++) { // Çıtırtılar
      const start = Math.floor((.08 + Math.random() * (LENGTH - .5)) * rate), level = .05 + Math.random() * .13;
      for (let j = 0; j < rate * .004; j++) data[start + j] += (Math.random() * 2 - 1) * level * Math.exp(-j / (rate * .0008));
    }
    return buffer;
  }
  async function needle() {
    if (!enabled) return;
    try {
      context ||= new AudioContext();
      record ||= createRecord(context.sampleRate);
      if (context.state !== 'running') await context.resume();
      source?.stop();
      const playing = source = context.createBufferSource();
      playing.buffer = record;
      playing.connect(context.destination);
      playing.onended = () => { if (source === playing) { source = null; context.suspend(); } }; // Boşta pil harcamasın.
      playing.start();
    } catch (error) { console.warn('Plak sesi çalınamadı', error); }
  }
  window.PikapSound = Object.freeze({
    needle,
    isEnabled: () => enabled,
    setEnabled(value) { enabled = value; storageSet('needle-sound', value); }
  });
})();
