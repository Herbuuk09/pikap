// Uygulama rengi, pikap gövdesi ve ana sayfa bölümleri. Sayfa çizilmeden çalışır ki eski renk bir an bile görünmesin.
(() => {
  'use strict';
  const COLORS = { gold: '#c9982e', brick: '#d0764c', green: '#8fa85c', blue: '#5fa0b8', purple: '#a883c4', rose: '#d17e92' };
  const BODIES = { dark: ['#322a22', '#211b15'], wood: ['#7a4e2b', '#42270f'], cream: ['#d8c9ab', '#a6957a'] };
  const SECTIONS = ['recent', 'lists', 'top'];
  const root = document.documentElement, read = key => { try { return JSON.parse(localStorage.getItem(`pikap:${key}`)); } catch { return null; } };
  const saved = read('look') || {};
  const look = {
    color: Object.hasOwn(COLORS, saved.color) ? saved.color : 'gold',
    body: Object.hasOwn(BODIES, saved.body) ? saved.body : 'dark',
    hidden: Array.isArray(saved.hidden) ? saved.hidden.filter(name => SECTIONS.includes(name)) : []
  };
  const channels = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
  const mix = (one, two, share) => channels(one).map((value, index) => Math.round(value * share + channels(two)[index] * (1 - share))).join(',');
  const rgb = () => channels(COLORS[look.color]).join(',');
  function apply() {
    const color = COLORS[look.color], set = (name, value) => root.style.setProperty(name, value);
    set('--brass', color);
    set('--accent', rgb());
    set('--brass-dim', `rgb(${mix(color, '#16130f', .66)})`);
    set('--brass-light', `rgb(${mix(color, '#ffffff', .8)})`);
    BODIES[look.body].forEach((value, index) => set(`--body-${index + 1}`, value));
    root.dataset.hidden = look.hidden.join(' ');
  }
  // Açılışta ne gösterilecek: kayıt, giriş, yarım kalan ayarlar ya da doğrudan ana sayfa ('')
  const account = read('account');
  const start = !account ? 'register' : account.signedOut || !account.remember && !sessionStorage.getItem('pikap-open') ? 'login' : read('welcome-step') ? 'setup' : '';
  root.classList.toggle('welcoming', Boolean(start));
  apply();
  window.PikapTheme = Object.freeze({
    COLORS, BODIES, SECTIONS, start, rgb, get: () => ({ ...look }),
    set(change) { Object.assign(look, change); apply(); window.PikapStorage.storageSet('look', look); }
  });
})();
