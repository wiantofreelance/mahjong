// Uji semua kemungkinan mengambil buangan, di mode Easy dan Expert. Jalankan: node test-klaim.js
const assert = require('assert');
const M = require('./engine.js');
const suit = t => (t < 27 ? Math.floor(t / 9) : 3 + t);
const n = {}, tick = k => (n[k] = (n[k] || 0) + 1);
const problems = [];
const check = (name, fn) => { try { fn(); } catch (e) { problems.push(name + ': ' + e.message.split('\n')[0]); } };

// Penghitung menang terpisah dari mesin permainan: coba semua pasangan, lalu habiskan sisanya menjadi set.
function wins(hand) {
  const c = Array(34).fill(0); hand.forEach(t => c[t]++);
  const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  if (hand.length === 14 && orphans.every(t => c[t]) && orphans.reduce((a, t) => a + c[t], 0) === 14) return true;
  const sets = () => {
    const i = c.findIndex(x => x);
    if (i < 0) return true;
    let ok = false;
    if (c[i] >= 3) { c[i] -= 3; ok = sets(); c[i] += 3; }
    if (!ok && i < 27 && i % 9 < 7 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; ok = sets(); c[i]++; c[i + 1]++; c[i + 2]++; }
    return ok;
  };
  return c.some((x, i) => { if (x < 2) return false; c[i] -= 2; const ok = sets(); c[i] += 2; return ok; });
}
// Jawaban yang seharusnya untuk satu pemain atas satu buangan.
function expected(hand, t, isLeft, wall) {
  const has = x => x >= 0 && x < 27 && suit(x) === suit(t) && hand.includes(x), same = hand.filter(x => x === t).length, o = [];
  if (wins([...hand, t])) o.push('win');
  if (wall) {
    if (same === 3) o.push('kong');
    if (same >= 2) o.push('pung');
    if (isLeft && t < 27) {
      if (has(t - 2) && has(t - 1)) o.push('chow' + (t - 2));
      if (has(t - 1) && has(t + 1)) o.push('chow' + (t - 1));
      if (has(t + 1) && has(t + 2)) o.push('chow' + t);
    }
  }
  return o.sort();
}
const names = o => o.filter(x => x.a !== 'pass' && x.a !== 'discard').map(x => x.a + (x.a === 'chow' ? x.t : '')).sort();
// 13 ubin yang tidak bisa mengambil t
const dull = t => [0, 1, 2].filter(k => k !== suit(t)).flatMap(k => [0, 3, 6].map(x => k * 9 + x)).concat([27, 28, 29, 30, 31, 32, 33, 1, 4, 7].map(x => (x < 9 ? (suit(t) === 0 ? 9 + x : x) : x))).slice(0, 13);
// Pemain `from` membuang t; hands berisi tangan pemain lain.
function table(t, from, hands, expert) {
  const s = M.newMatch(1, expert);
  for (let i = 0; i < 4; i++) s.hands[i] = (hands[i] || dull(t)).slice().sort((a, b) => a - b);
  s.hands[from].push(t);
  Object.assign(s, { turn: from, dealer: from, drawn: t });
  assert(M.act(s, from, { a: 'discard', t }), 'buangan ditolak');
  return s;
}
const passRest = (s, except) => { for (const i of M.pending(s)) if (i !== except && s.phase === 'claim') M.act(s, i, { a: 'pass' }); };

for (const expert of [false, true]) {
  const mode = expert ? 'Expert' : 'Easy';
  // 1. Chow: setiap angka, setiap jenis, setiap susunan tetangga, setiap posisi duduk, dan setiap pilihan.
  for (let t = 0; t < 27; t++) for (let bits = 0; bits < 16; bits++) for (let from = 0; from < 4; from++) for (let gap = 1; gap < 4; gap++) {
    const near = [-2, -1, 1, 2].filter((d, i) => bits >> i & 1).map(d => t + d).filter(x => x >= 0 && x < 27 && suit(x) === suit(t));
    const hand = [...near, ...dull(t)].slice(0, 13), me = (from + gap) % 4;
    check(`${mode} chow ${t} ${bits} jarak ${gap}`, () => {
      const want = expected(hand, t, gap === 1, 1);
      const s = table(t, from, { [me]: hand }, expert);
      assert.deepStrictEqual(names(M.options(s, me)), want);
      tick(mode + ' chow diperiksa');
      for (const w of want) {
        const b = +w.slice(4), z = table(t, from, { [me]: hand }, expert);
        assert(M.act(z, me, { a: 'chow', t: b }), 'chow ditolak');
        passRest(z, me);
        assert(z.phase === 'discard' && z.turn === me && z.hands[me].length === 11);
        assert.deepStrictEqual([z.melds[me][0].k, z.melds[me][0].t], ['chow', b]);
        const left = hand.slice(); [b, b + 1, b + 2].filter(x => x !== t).forEach(x => left.splice(left.indexOf(x), 1));
        assert.deepStrictEqual(z.hands[me], left.sort((a, c) => a - c));
        tick(mode + ' chow dijalankan');
      }
    });
  }
  // 2. Pong dan kong: semua 34 ubin, 0 sampai 3 kembar, semua posisi.
  for (let t = 0; t < 34; t++) for (let k = 0; k < 4; k++) for (let from = 0; from < 4; from++) for (let gap = 1; gap < 4; gap++) {
    const hand = [...Array(k).fill(t), ...dull(t).filter(x => x !== t)].slice(0, 13), me = (from + gap) % 4;
    check(`${mode} pong ${t} x${k} jarak ${gap}`, () => {
      while (hand.length < 13) hand.push(suit(t) === 0 ? 17 : 8);
      const want = expected(hand, t, gap === 1, 1);
      assert.deepStrictEqual(names(M.options(table(t, from, { [me]: hand }, expert), me)), want);
      tick(mode + ' pong/kong diperiksa');
      for (const w of want.filter(x => x === 'pung' || x === 'kong')) {
        const z = table(t, from, { [me]: hand }, expert);
        assert(M.act(z, me, { a: w, t, kind: w === 'kong' ? 'open' : undefined }), w + ' ditolak');
        passRest(z, me);
        assert(z.phase === 'discard' && z.turn === me && z.melds[me][0].k === w);
        assert.strictEqual(z.hands[me].length, 11);
        tick(`${mode} ${w} dijalankan`);
      }
    });
  }
  // 3. Rebutan: setiap gabungan kemampuan, setiap pilihan ambil atau lewati, setiap urutan menekan.
  const T5 = 4, can = {
    none: dull(T5), chow: [3, 5, ...dull(T5)].slice(0, 13), pung: [4, 4, ...dull(T5)].slice(0, 13),
    win: [3, 5, 9, 10, 11, 12, 13, 14, 18, 19, 20, 24, 24]
  };
  const orders = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
  for (const a of ['none', 'chow', 'pung', 'win']) for (const b of ['none', 'pung', 'win']) for (const c of ['none', 'pung', 'win']) {
    if ([a, b, c].filter(x => x === 'pung').length > 1) continue;
    for (let use = 0; use < 8; use++) for (const ord of orders) check(`${mode} rebutan ${a}/${b}/${c} pilih ${use} urutan ${ord}`, () => {
      const kinds = [null, a, b, c], s = table(T5, 0, { 1: can[a], 2: can[b], 3: can[c] }, expert), wall = s.wall.length;
      const act = i => (use >> (i - 1) & 1 && kinds[i] !== 'none' ? kinds[i] : 'pass');
      for (const i of ord) if (s.phase === 'claim' && M.options(s, i).length) assert(M.act(s, i, { a: act(i), t: act(i) === 'chow' ? 3 : act(i) === 'pung' ? 4 : undefined }));
      const w = [1, 2, 3].find(i => act(i) === 'win'), p = [1, 2, 3].find(i => act(i) === 'pung');
      if (w) assert(s.phase === 'end' && s.result.winner === w && s.result.from === 0, `harusnya kursi ${w} menang`);
      else if (p) assert(s.turn === p && s.melds[p].length === 1, `harusnya kursi ${p} pong`);
      else if (act(1) === 'chow') assert(s.turn === 1 && s.melds[1][0].k === 'chow', 'harusnya chow');
      else assert(s.turn === 1 && s.phase === 'discard' && s.wall.length <= wall && !s.melds[1].length, 'harusnya pemain berikutnya mengambil ubin');
      tick(mode + ' rebutan');
    });
  }
  // 4. Terlanjur chow atau pong padahal tangannya sudah jadi: menang tetap boleh, dibayar oleh pembuang.
  const ready = { chow: can.win, pung: [4, 4, 9, 10, 11, 12, 13, 14, 18, 19, 20, 24, 24] };
  for (const k of ['chow', 'pung']) check(`${mode} terlanjur ${k} lalu menang`, () => {
    const s = table(T5, 0, { 1: ready[k] }, expert);
    assert(names(M.options(s, 1)).includes('win'));
    assert(M.act(s, 1, { a: k, t: k === 'chow' ? 3 : 4 })); passRest(s, 1);
    assert(s.phase === 'discard' && s.turn === 1);
    assert(M.act(s, 1, { a: 'win' }), 'menang ditolak setelah ' + k);
    const r = s.result;
    assert.deepStrictEqual([r.winner, r.from, r.tile], [1, 0, 4]);
    assert(r.pay[0] === 2 * r.pay[2] && r.pay[2] === r.pay[3] && r.pay.reduce((x, y) => x + y) === 0);
    assert.strictEqual(r.hand.length, 11);
    tick(mode + ' terlanjur lalu menang');
  });
  check(mode + ' chow biasa', () => {
    const s = table(T5, 0, { 1: can.chow }, expert);
    M.act(s, 1, { a: 'chow', t: 3 }); passRest(s, 1);
    assert(!M.act(s, 1, { a: 'win' }), 'menang palsu diterima');
  });
  // 5. Pemain asal pencet: langkah acak, termasuk yang tidak sah, di banyak permainan penuh.
  check(mode + ' permainan acak', () => {
    const stop = Date.now() + 12000;
    for (let g = 0; g < 150 && Date.now() < stop; g++) {
      const s = M.newMatch(1, expert);
      for (let hands = 0; hands < 6; hands++) {
        while (s.phase !== 'end') {
          const p = M.pending(s), seat = p[Math.floor(Math.random() * p.length)], o = M.options(s, seat);
          assert(p.length, 'macet');
          if (s.phase === 'claim' && !s.last.rob && !Object.keys(s.resp).length) for (let i = 0; i < 4; i++) if (i !== s.last.from) {
            assert.deepStrictEqual(names(M.options(s, i)), expected(s.hands[i], s.last.t, i === (s.last.from + 1) % 4, s.wall.length), 'pilihan salah');
            tick(mode + ' buangan acak dicocokkan');
          }
          if (s.phase === 'discard') assert.strictEqual(o.some(x => x.a === 'win'), wins(s.hands[seat]), 'tombol menang salah');
          const before = JSON.stringify(s);
          for (const a of ['win', 'pung', 'kong', 'chow', 'pass']) if (!o.some(x => x.a === a)) assert(!M.act(s, seat, { a, t: 5 }), 'langkah tidak sah diterima: ' + a);
          assert(!M.act(s, [0, 1, 2, 3].find(i => !p.includes(i)), { a: 'pass' }), 'bukan gilirannya');
          assert.strictEqual(JSON.stringify(s), before);
          const pick = o.filter(x => x.a !== 'win' || Math.random() < .5);
          assert(M.act(s, seat, pick[Math.floor(Math.random() * pick.length)] || o[0]));
          if (s.phase !== 'end') {
            const all = [...s.wall, ...s.hands.flat(), ...s.discards.flat(), ...s.melds.flat().flatMap(m => (m.k === 'chow' ? [m.t, m.t + 1, m.t + 2] : Array(m.k === 'kong' ? 4 : 3).fill(m.t)))];
            assert(M.count(all).every(x => x === 4), 'ubin hilang atau bertambah');
          }
        }
        assert.strictEqual(s.result.pay.reduce((x, y) => x + y), 0);
        tick(mode + ' tangan acak selesai');
        if (s.over) break;
        M.next(s);
      }
    }
  });
}
console.log(n);
console.log(problems.length ? `${problems.length} MASALAH:\n` + problems.slice(0, 15).join('\n') : 'Semua kemungkinan lulus.');
process.exitCode = problems.length ? 1 : 0;
