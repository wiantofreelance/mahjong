/* Statistik kunjungan lewat Google Analytics. File ini sama persis di repo game dan mahjong.
   Yang dikirim: halaman, mulai dan selesai main, lamanya, jumlah pemain, dan karakter.
   Tidak pernah dikirim: nama pemain, kode room (ada di belakang # pada alamat), dan isi chat.
   Selain itu, setiap kali halaman dibuka ada satu baris di Firebase, bagian "buka": jam WIB, halaman, HP atau komputer,
   dan kode acak per browser. Aturannya hanya boleh menambah; yang bisa membacanya hanya pemilik, lewat Firebase console.
   Mati selama ID kosong, dan di luar alamat resminya, supaya percobaan di komputer sendiri tidak ikut terhitung. */
(function (root) {
  'use strict';
  const ID = 'G-E21VMV1HP9'; // measurementId
  const HOST = 'wiantofreelance.github.io', LOG = 'https://game-wianto-default-rtdb.asia-southeast1.firebasedatabase.app/buka/';
  const HALAMAN = { '/mahjong/': 'Mahjong', '/game/': 'Pilih Game', '/game/kribo/': 'Joget Kribo', '/game/senam/': 'Senam Kribo', '/game/jagoan/': 'Jagoan RT', '/game/cerdas/': 'Adu Cerdas', '/game/balap/': 'Balap Kampung', '/game/zona/': 'Zona Merah' };
  const loc = root.location || {}, on = /^G-[A-Z0-9]+$/.test(ID) && loc.hostname === HOST;
  const OK = ['cara', 'peran', 'pemain', 'karakter', 'hasil', 'detik']; // hanya isian ini yang boleh dikirim
  let now = null; // permainan yang sedang berjalan
  function gtag() { root.dataLayer.push(arguments); }
  if (on) {
    root.dataLayer = root.dataLayer || [];
    gtag('js', new Date());
    gtag('config', ID, { page_location: loc.origin + loc.pathname, allow_google_signals: false, allow_ad_personalization_signals: false });
    const s = root.document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID; root.document.head.append(s);
  }
  const api = {
    on,
    kirim(name, x = {}) { if (on) gtag('event', name, x); },
    // cara: 'bot' | 'room' | 'berdua'. peran: 'pembuat' | 'tamu', supaya satu room bisa dihitung sekali.
    mulai(x) { api.batal(); now = { x, at: Date.now() }; api.kirim('main_mulai', rapi(x)); },
    selesai(x) { if (!now) return; const g = now; now = null; api.kirim('main_selesai', rapi({ ...g.x, ...x, detik: lama(g) })); },
    batal() { if (!now) return; const g = now; now = null; api.kirim('main_batal', rapi({ ...g.x, detik: lama(g) })); }
  };
  const lama = g => Math.round((Date.now() - g.at) / 1000);
  const rapi = x => Object.fromEntries(OK.filter(k => x[k] !== undefined && x[k] !== null).map(k => [k, x[k]]));
  if (root.addEventListener) root.addEventListener('pagehide', () => api.batal());
  function kode() {
    let k = null; try { k = root.localStorage.getItem('kode-pengunjung'); } catch {}
    if (!/^[A-Z0-9]{4}$/.test(k || '')) { k = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); try { root.localStorage.setItem('kode-pengunjung', k); } catch {} }
    return k;
  }
  if (on && root.fetch) {
    const nav = root.navigator || {}, ua = nav.userAgent || '', hp = /Mobi|Android|iPhone|iPad/.test(ua) || /Macintosh/.test(ua) && nav.maxTouchPoints > 1;
    const [hari, jam] = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 19).split('T'); // WIB, di mana pun pemainnya
    const isi = (HALAMAN[(loc.pathname || '').replace(/index\.html$/, '')] || 'Lainnya') + ', ' + (hp ? 'HP' : 'Komputer');
    root.fetch(LOG + hari + '/' + jam.replace(/:/g, '-') + '_' + kode() + '.json?print=silent', { method: 'PUT', body: JSON.stringify(isi), keepalive: true }).catch(() => {});
  }
  root.CATAT = api;
})(globalThis);
