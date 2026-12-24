// Seçili öğenin arkasındaki altın baloncuk. Seçim değişince eski yerinden yenisine esneyerek kayar.
// key: baloncuk grubu, target: seçili öğe (yoksa null), id: neyin seçili olduğu.
(() => {
  'use strict';
  const last = new Map();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  window.PikapBubble = (key, container, target, id) => {
    container.querySelectorAll('.bubble').forEach(node => { if (node.parentElement !== target) node.remove(); });
    if (!target) { last.delete(key); return; }
    let bubble = target.querySelector(':scope > .bubble');
    if (!bubble) {
      bubble = document.createElement('span');
      bubble.className = 'bubble';
      target.prepend(bubble);
    }
    const box = target.getBoundingClientRect(), frame = container.getBoundingClientRect();
    if (!box.width) { last.delete(key); return; } // Sayfa görünmüyor.
    const place = { id, x: box.left - frame.left + container.scrollLeft, y: box.top - frame.top + container.scrollTop, width: box.width, height: box.height };
    const from = last.get(key);
    last.set(key, place);
    if (from?.id === id || still.matches) return;
    if (!from) {
      bubble.animate([{ transform: 'scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.3,1.5,.5,1)' });
      return;
    }
    const at = (x, y, width, height) => ({ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, right: 'auto', bottom: 'auto' });
    const x = from.x - place.x, y = from.y - place.y;
    // Yolun ortasında iki ucu birden kaplayacak kadar uzar, sonra hedefte toparlanır.
    const stretch = at(Math.min(x, 0) * .55, Math.min(y, 0) * .55, Math.abs(x) * .55 + place.width, Math.abs(y) * .55 + place.height);
    if (x > 0) stretch.left = '0px';
    if (y > 0) stretch.top = '0px';
    bubble.animate([
      { ...at(x, y, from.width, from.height), easing: 'cubic-bezier(.4,0,.7,.6)' },
      { ...stretch, offset: .45, easing: 'cubic-bezier(.2,.8,.3,1.15)' },
      at(0, 0, place.width, place.height)
    ], { duration: 420 });
  };
  // Basılan düğmenin ortasından yayılıp sönen baloncuk.
  window.PikapBurst = target => {
    if (still.matches) return;
    target.querySelector(':scope > .bubble')?.remove();
    const bubble = document.createElement('span');
    bubble.className = 'bubble';
    target.prepend(bubble);
    bubble.animate([
      { transform: 'scale(.15)', opacity: 1 },
      { transform: 'scale(1.12)', opacity: 1, offset: .4 },
      { transform: 'scale(1)', opacity: 1, offset: .6 },
      { transform: 'scale(1.35)', opacity: 0 }
    ], { duration: 650, easing: 'ease-out' }).finished.then(() => bubble.remove(), () => {});
  };
})();
