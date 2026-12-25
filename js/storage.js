(() => {
  'use strict';
  async function storageGet(key) {
    try { return JSON.parse(localStorage.getItem('pikap:' + key)); } catch { return null; }
  }
  let frozen = false; // Geri yüklemeden sonra eski sayfa yeni kayıtların üzerine yazmasın.
  async function storageSet(key, value) {
    if (frozen) return false;
    try { localStorage.setItem('pikap:' + key, JSON.stringify(value)); return true; } catch { return false; }
  }
  const storageRemove = key => localStorage.removeItem('pikap:' + key);
  // Bütün kayıtlar: anahtar → JSON metni
  const snapshot = () => Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith('pikap:')).map(key => [key.slice(6), localStorage.getItem(key)]));
  function replaceAll(entries) {
    const old = snapshot();
    const write = data => {
      Object.keys(snapshot()).forEach(storageRemove);
      Object.entries(data).forEach(([key, value]) => localStorage.setItem('pikap:' + key, value));
    };
    try { write(entries); } catch (error) { write(old); throw error; }
    frozen = true;
  }
  // Şarkı başına büyük kayıtlar (görseller, sözler) IndexedDB'de durur: şarkının fileKey'i → değer
  function table(database, name) {
    let opening = null;
    function run(mode, action) {
      opening ||= new Promise((resolve, reject) => {
        const request = indexedDB.open(database, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return opening.then(opened => new Promise((resolve, reject) => {
        const transaction = opened.transaction(name, mode);
        const result = action(transaction.objectStore(name));
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      }));
    }
    return {
      async all() {
        const [keys, values] = await run('readonly', items => [items.getAllKeys(), items.getAll()]);
        return keys.result.map((key, index) => [key, values.result[index]]);
      },
      async add(entries) { if (entries.length) await run('readwrite', items => entries.forEach(([key, value]) => items.put(value, key))); },
      async set(key, value) {
        await run('readwrite', items => items.put(value, key));
        navigator.storage?.persist?.();
      },
      remove: key => run('readwrite', items => items.delete(key))
    };
  }
  window.PikapStorage = Object.freeze({ table, storageGet, storageSet, storageRemove, snapshot, replaceAll });
})();
