(() => {
  'use strict';
  async function storageGet(key) {
    try { return JSON.parse(localStorage.getItem('pikap:' + key)); } catch { return null; }
  }
  async function storageSet(key, value) {
    try { localStorage.setItem('pikap:' + key, JSON.stringify(value)); return true; } catch { return false; }
  }
  const storageRemove = key => localStorage.removeItem('pikap:' + key);
  window.PikapStorage = Object.freeze({ storageGet, storageSet, storageRemove });
})();
