(() => {
  'use strict';
  async function storageGet(key) {
    try { return JSON.parse(localStorage.getItem('pikap:' + key)); } catch { return null; }
  }
  async function storageSet(key, value) {
    try { localStorage.setItem('pikap:' + key, JSON.stringify(value)); } catch {}
  }
  window.PikapStorage = Object.freeze({ storageGet, storageSet });
})();
