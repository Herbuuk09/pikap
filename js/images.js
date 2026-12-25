// Kullanıcının seçtiği görseller. Yalnızca küçültülmüş kare kopya saklanır; özgün dosyaya dokunulmaz.
// Şarkı görselleri çok olabileceği için IndexedDB'de durur.
(() => {
  'use strict';
  const images = new Map(); // Şarkının fileKey'i → data: adresi
  let opening = null;
  function store(mode, action) {
    opening ||= new Promise((resolve, reject) => {
      const request = indexedDB.open('pikap-gorseller', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('sarkilar');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return opening.then(database => new Promise((resolve, reject) => {
      const transaction = database.transaction('sarkilar', mode);
      const result = action(transaction.objectStore('sarkilar'));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    }));
  }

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
      const valid = Object.entries(entries).filter(([, image]) => /^data:image\/[a-z]+;base64,[\w+/=]+$/.test(image));
      if (valid.length) await store('readwrite', songs => valid.forEach(([key, image]) => songs.put(image, key)));
    },
    async load() {
      const [keys, values] = await store('readonly', songs => [songs.getAllKeys(), songs.getAll()]);
      keys.result.forEach((key, index) => images.set(key, values.result[index]));
    },
    async set(key, image) {
      await store('readwrite', songs => songs.put(image, key));
      images.set(key, image);
      navigator.storage?.persist?.();
    },
    async remove(key) {
      if (!images.delete(key)) return;
      await store('readwrite', songs => songs.delete(key));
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
