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
  window.PikapStorage = Object.freeze({ storageGet, storageSet, storageRemove, snapshot, replaceAll });
})();
