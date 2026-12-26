// Profiller: aynı telefondaki her kişinin adı, şifresi, listeleri, istatistikleri ve görünümü ayrıdır; şarkı dosyaları, görseller ve sözler ortaktır.
// Açık profilin kayıtları localStorage'da, ötekilerinki IndexedDB'de durur. Profil değişince yerleri değişir ve sayfa yeniden açılır.
(() => {
  'use strict';
  const { table, snapshot, replaceAll } = window.PikapStorage;
  const store = table('pikap-profiller', 'profiller'); // Profil numarası → { kayıt: JSON metni }
  const OWN = new Set(['profile', 'account', 'playlists', 'membership-filekeys', 'play-log', 'tracks-v2', 'track-meta', 'last-position', 'look', 'recent-searches', 'library-list', 'profile-id', 'profile-since', 'welcome-step']);
  const FIRST = '1'; // Profiller gelmeden önceki tek profil
  const read = (data, key) => { try { return JSON.parse(data[key]); } catch { return null; } };
  const idOf = data => read(data, 'profile-id') || FIRST;

  function split() {
    const own = {}, shared = {};
    Object.entries(snapshot()).forEach(([key, value]) => { (OWN.has(key) || key.startsWith('group-image:') ? own : shared)[key] = value; });
    return { own, shared, id: idOf(own) };
  }
  // Sayfa kapanırken taşınma yarım kaldıysa açık profil iki yerde birden görünür; geçerli olan açık olandır.
  const others = async () => (await store.all()).filter(([id]) => id !== idOf(snapshot()));

  // Bir profilde bilinen şarkı adı, sanatçı ve türler ötekinde de bilinir; sayaçlar kişiye özeldir.
  function shareTracks(target, source) {
    const known = read(target, 'tracks-v2')?.tracks || {}, tracks = { ...known };
    let id = Math.max(0, ...Object.values(known).map(track => track.id || 0));
    Object.entries(read(source, 'tracks-v2')?.tracks || {}).sort(([, a], [, b]) => (a.id || 0) - (b.id || 0)).forEach(([key, track]) => {
      if (!Object.hasOwn(tracks, key)) tracks[key] = { ...track, id: ++id, lastPlayed: null, playCount: 0, skipCount: 0, totalListeningSeconds: 0, favorite: false, rating: null };
    });
    return JSON.stringify({ schemaVersion: 2, tracks });
  }

  // next: açılacak profilin kayıtları. keep: şimdiki profil saklansın mı?
  let moving = false;
  async function move(next, keep) {
    if (moving) return;
    moving = true;
    try {
      window.PikapPlayer.flush();
      window.PikapLibrary.flush();
      const { own, shared, id } = split(), target = next(own);
      if (keep && own.account) await store.set(id, own); // Kaydı bitmemiş profil saklanmaz.
      replaceAll({ ...shared, ...target });
      await store.remove(idOf(target)).catch(() => {});
      window.PikapPlayer.stop();
      window.PikapNative.reload();
    } finally { moving = false; }
  }
  async function switchTo(id, keep = true) {
    const found = (await others()).find(([key]) => key === id);
    if (!found) return;
    const data = found[1], account = read(data, 'account') || { remember: true, password: null };
    sessionStorage.setItem('pikap-open', '1');
    // Şifreli profil giriş ekranıyla açılır.
    await move(own => ({ ...data, 'profile-id': JSON.stringify(id), 'tracks-v2': shareTracks(data, own), account: JSON.stringify({ ...account, signedOut: Boolean(account.password) }) }), keep);
  }
  // Yeni profil yalnızca ad ve şifre sorar; görünümü ekleyen profilinki gibi başlar.
  const add = () => move(own => ({ 'profile-id': JSON.stringify(String(Date.now())), 'profile-since': String(Date.now()), 'tracks-v2': shareTracks({}, own), ...(own.look && { look: own.look }) }), true);
  async function removeCurrent() {
    const [next] = await others();
    if (next) await switchTo(next[0], false);
  }
  const list = async () => (await others()).map(([id, data]) => {
    const { name = '', picture = '' } = read(data, 'profile') || {};
    return { id, name, picture, locked: Boolean(read(data, 'account')?.password) };
  });

  // ---------- Yedek ----------
  // Şifreler buluta gitmez.
  const collect = async () => Object.fromEntries((await others()).map(([id, data]) => [id, { ...data, account: JSON.stringify({ ...read(data, 'account'), password: null, signedOut: false }) }]));
  // Yedekteki öteki profilleri saklar, yedekte olmayanlar kalır. Yedekteki açık profilin bu telefondaki girişini döndürür.
  async function restore(profiles, storage) {
    const live = split(), opened = idOf(storage), kept = new Map(await others());
    if (live.own.account) kept.set(live.id, live.own);
    const add = Object.entries(profiles || {}).filter(([id, data]) => id !== opened && data && typeof data === 'object')
      .map(([id, data]) => [id, { ...data, 'profile-id': JSON.stringify(id), account: kept.get(id)?.account || data.account }]);
    if (live.id !== opened && live.own.account && !add.some(([id]) => id === live.id)) add.push([live.id, live.own]);
    await store.add(add);
    return kept.get(opened)?.account || storage.account || live.own.account;
  }

  window.PikapProfiles = Object.freeze({ list, add, switchTo, removeCurrent, collect, restore });
})();
