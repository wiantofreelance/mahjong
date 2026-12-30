/* Statistik kunjungan lewat Google Analytics. File ini sama persis di repo game dan mahjong.
   Yang dikirim: halaman, mulai dan selesai main, lamanya, jumlah pemain, dan karakter.
   Tidak pernah dikirim: nama pemain, kode room (ada di belakang # pada alamat), dan isi chat.
   Mati selama ID kosong, dan di luar alamat resminya, supaya percobaan di komputer sendiri tidak ikut terhitung. */
(function (root) {
  'use strict';
  const ID = 'G-E21VMV1HP9'; // measurementId
  const HOST = 'wiantofreelance.github.io', TEKS = 'Web ini mencatat statistik kunjungan lewat Google Analytics, tanpa nama pemain, kode room, atau isi chat.';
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
    on, teks: () => on ? TEKS : '',
    kirim(name, x = {}) { if (on) gtag('event', name, x); },
    // cara: 'bot' | 'room' | 'berdua'. peran: 'pembuat' | 'tamu', supaya satu room bisa dihitung sekali.
    mulai(x) { api.batal(); now = { x, at: Date.now() }; api.kirim('main_mulai', rapi(x)); },
    selesai(x) { if (!now) return; const g = now; now = null; api.kirim('main_selesai', rapi({ ...g.x, ...x, detik: lama(g) })); },
    batal() { if (!now) return; const g = now; now = null; api.kirim('main_batal', rapi({ ...g.x, detik: lama(g) })); }
  };
  const lama = g => Math.round((Date.now() - g.at) / 1000);
  const rapi = x => Object.fromEntries(OK.filter(k => x[k] !== undefined && x[k] !== null).map(k => [k, x[k]]));
  if (root.addEventListener) root.addEventListener('pagehide', () => api.batal());
  if (on && root.document) { const el = root.document.querySelector('[data-catat]'); if (el) { el.textContent = TEKS; el.hidden = false; } }
  root.CATAT = api;
})(globalThis);
