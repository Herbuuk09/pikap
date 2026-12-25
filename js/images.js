// Kullanıcının seçtiği görseller. Yalnızca küçültülmüş kare kopya saklanır; özgün dosyaya dokunulmaz.
// Şarkı görselleri çok olabileceği için IndexedDB'de durur.
(() => {
  'use strict';
  const images = new Map(); // Şarkının fileKey'i → data: adresi
  const store = window.PikapStorage.table('pikap-gorseller', 'sarkilar');

  async function shrink(file) {
    const SIZE = 320;
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext('2d');
    context.fillStyle = '#2a2119'; // Saydam görsellerin zemini
    context.fillRect(0, 0, SIZE, SIZE);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', .85);
  }

  window.PikapImages = Object.freeze({
    get: key => images.get(key),
    all: () => Object.fromEntries(images),
    // Yedekten gelen görseller; aynı şarkınınki değişir, ötekiler kalır.
    async add(entries) {
      await store.add(Object.entries(entries).filter(([, image]) => /^data:image\/[a-z]+;base64,[\w+/=]+$/.test(image)));
    },
    async load() {
      (await store.all()).forEach(([key, image]) => images.set(key, image));
    },
    async set(key, image) {
      await store.set(key, image);
      images.set(key, image);
    },
    async remove(key) {
      if (!images.delete(key)) return;
      await store.remove(key);
    },
    // Telefonun görsel ekranını açar; seçilen görselin küçük kopyasını onPick'e verir.
    pick(onPick, onError) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.hidden = true;
      input.onchange = async () => {
        input.remove();
        if (!input.files[0]) return;
        try { await onPick(await shrink(input.files[0])); }
        catch (error) { console.warn('Görsel eklenemedi', error); onError(); }
      };
      input.addEventListener('cancel', () => input.remove());
      document.body.append(input);
      input.click();
    }
  });
})();
