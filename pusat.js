/* Leaderboard satu sumber. Semua catatan permainan dikumpulkan di satu Firebase Realtime Database,
   jadi isinya sama di semua HP. Salinan di browser tetap ada sebagai cadangan saat internet putus.
   File ini sama persis di repo game dan mahjong. Aturan keamanannya ada di firebase-rules.json (repo game). */
(function (root) {
  'use strict';
  const URL_PUSAT = 'https://game-wianto-default-rtdb.asia-southeast1.firebasedatabase.app';
  const LIMIT = 1500, CHUNK = 100;
  const api = {
    url: root.location && root.location.hostname === 'wiantofreelance.github.io' ? URL_PUSAT : '', // percobaan di komputer sendiri tidak ikut tercatat
    get on() { return !!api.url; },
    async call(path, options) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
      try { const r = await root.fetch(api.url.replace(/\/+$/, '') + '/papan/' + path, { ...options, signal: stop.signal }); if (!r.ok) throw new Error('Leaderboard: ' + r.status); return await r.json(); } finally { clearTimeout(timer); }
    },
    // Satu catatan baru. Yang gagal terkirim ikut dikirim saat leaderboard dibuka lagi.
    async add(game, rec) { if (!api.on) return false; try { await api.call(`${game}/${rec.id}.json`, { method: 'PUT', body: JSON.stringify(rec) }); return true; } catch { return false; } },
    // Mengambil semua catatan, lalu mengirim yang baru ada di perangkat ini. Hasil: 'mati' | 'ok' | 'gagal'.
    async sync(game, all, merge) {
      if (!api.on) return 'mati';
      try {
        const far = Object.values(await api.call(`${game}.json?orderBy="at"&limitToLast=${LIMIT}`) || {}).filter(r => r && r.id);
        merge(far);
        const ids = new Set(far.map(r => r.id)), oldest = far.length >= LIMIT ? Math.min(...far.map(r => r.at)) : 0;
        const mine = all().filter(r => !ids.has(r.id) && r.at >= oldest);
        for (let i = 0; i < mine.length; i += CHUNK) {
          const part = mine.slice(i, i + CHUNK);
          // Kalau satu catatan ditolak, misalnya sudah dikirim HP lain, sisanya dikirim satu per satu.
          try { await api.call(game + '.json', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(part.map(r => [r.id, r]))) }); } catch { for (const r of part) await api.add(game, r); }
        }
        return 'ok';
      } catch { return 'gagal'; }
    },
    note: s => s === 'ok' ? 'Leaderboard ini sama untuk semua pemain.' : s === 'gagal' ? 'Leaderboard bersama belum bisa dihubungi. Yang tampil adalah catatan di perangkat ini.' : s === 'muat' ? 'Mengambil catatan terbaru…' : ''
  };
  root.PUSAT = api;
})(globalThis);
