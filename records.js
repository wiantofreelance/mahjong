/* Riwayat tangan dan leaderboard. Setiap pemain menyimpan salinannya sendiri di browser,
   dan salinan itu digabung setiap kali bertemu di room, jadi room master boleh berganti. */
(function (root) {
  'use strict';
  const KEY = 'mj-history', MAX = 3000;
  const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  let memory = [];

  // Catatan bisa datang dari browser lain, jadi bentuknya diperiksa dulu.
  function clean(r) {
    if (!r || typeof r.id !== 'string' || !/^[\w-]{3,40}$/.test(r.id)) return null;
    const four = (a, ok) => Array.isArray(a) && a.length === 4 && a.every(ok);
    if (!four(r.names, n => typeof n === 'string') || !four(r.human, b => typeof b === 'boolean') || !four(r.pay, n => isInt(n, -5000, 5000))) return null;
    if (!isInt(r.at, 0, 1e14) || !isInt(r.win, -1, 3) || !isInt(r.from, -1, 3) || !isInt(r.faan, 0, 100)) return null;
    return { id: r.id, at: r.at, names: r.names.map(n => n.slice(0, 14)), human: r.human, pay: r.pay, win: r.win, from: r.from, faan: r.faan, note: String(r.note || '').slice(0, 200) };
  }
  function all() {
    try {
      const a = JSON.parse(root.localStorage.getItem(KEY));
      if (Array.isArray(a)) return a;
    } catch { /* penyimpanan tidak tersedia */ }
    return memory;
  }
  function merge(list) {
    if (!Array.isArray(list)) return false;
    const map = new Map(all().map(r => [r.id, r]));
    const before = map.size;
    for (const x of list.slice(-MAX)) { const r = clean(x); if (r && !map.has(r.id)) map.set(r.id, r); }
    if (map.size === before) return false;
    memory = [...map.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-MAX);
    try { root.localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* tetap ada di memori */ }
    return true;
  }
  function fromHand(id, seats, result, at) {
    const won = result.winner !== null;
    return {
      id, at, names: seats.map(s => s.name), human: seats.map(s => s.human), pay: result.pay.slice(),
      win: won ? result.winner : -1, from: won && result.from !== null ? result.from : -1,
      faan: won ? result.faan : 0, note: won ? result.items.map(i => i[0]).join(', ') : ''
    };
  }
  // Bot tidak ikut leaderboard. Nama yang sama dianggap orang yang sama.
  function leaderboard(list) {
    const rows = new Map();
    for (const r of list) r.names.forEach((name, i) => {
      if (!r.human[i]) return;
      const k = name.trim().toLowerCase();
      const p = rows.get(k) || { name, hands: 0, wins: 0, points: 0, best: null };
      p.name = name; p.hands++; p.points += r.pay[i];
      if (r.win === i) { p.wins++; p.best = Math.max(p.best === null ? 0 : p.best, r.faan); }
      rows.set(k, p);
    });
    return [...rows.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name));
  }
  const api = { all, merge, fromHand, leaderboard, clean };
  root.REC = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
