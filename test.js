// Jalankan: node test.js
const assert = require('assert');
const M = require('./engine.js');

// "123m 456p 11z" -> ubin; z: 1-4 angin, 5-7 naga
const T = str => str.split(' ').flatMap(g => [...g.slice(0, -1)].map(n => +n - 1 + { m: 0, s: 9, p: 18, z: 27 }[g.slice(-1)]));
const sc = (hand, x = {}) => M.score({ hand: T(hand), melds: [], self: false, seatWind: 1, roundWind: 0, ...x });
const open = { k: 'chow', t: 9, from: 0, got: 9 };

assert(M.isWin(T('678m 234s 99s 345p 555p')));
assert(!M.isWin(T('678m 234s 89s 345p 555p')));
assert.deepStrictEqual(M.waits(T('23m 456m 789m 123p 55p')), T('147m'));

const chicken = sc('678m 99s 345p 555p', { melds: [open] });
assert.strictEqual(chicken.faan, 0);
assert.strictEqual(chicken.items[0][0], 'Chicken hand');
assert.strictEqual(sc('123m 456m 789s 234p 55p').faan, 2);            // semua chow + tertutup
assert.strictEqual(sc('111m 222m 333m 444m 55m').faan, 11);          // satu jenis murni + semua pung + tertutup
assert.strictEqual(sc('123m 55m 555z 678p', { melds: [open] }).faan, 1);
assert.strictEqual(sc('555z 666z 77z 123p', { melds: [open] }).faan, 5);
assert.strictEqual(sc('222z 123m 678p 55p', { melds: [open] }).faan, 1); // angin kursi
assert.strictEqual(sc('19m 19s 19p 12345677z').faan, 13);

assert.strictEqual(M.shanten(M.count(T('678m 234s 99s 345p 555p')), 0), -1);
assert.strictEqual(M.shanten(M.count(T('23m 456m 789m 123p 55p')), 0), 0);

// Riwayat dan leaderboard
const R = require('./records.js');
const seats = ['Ani', 'Budi', 'Bot', 'ani '].map((name, i) => ({ name, human: i !== 2 }));
const rec = (id, winner, pay, faan) => R.fromHand(id, seats, { winner, from: null, pay, faan, items: [['Semua pung', 3]] }, 1000);
const h1 = rec('aaa-1', 1, [-2, 6, -2, -2], 0), h2 = rec('aaa-2', null, [0, 0, 0, 0]), h3 = rec('aaa-3', 2, [-4, -4, 12, -4], 1);
assert(R.merge([h1, h2, h3]) && !R.merge([h1]) && R.all().length === 3);
assert(!R.merge([{ ...h1, id: '<b>' }, { ...h1, id: 'aaa-9', pay: ['x', 0, 0, 0] }, null, 5]) && !R.merge('x'));
const lb = R.leaderboard(R.all());
assert.deepStrictEqual(lb.map(p => [p.name.trim().toLowerCase(), p.points, p.wins]), [['budi', 2, 1], ['ani', -12, 0]]);
assert.strictEqual(lb[0].best, 0);

// Expert: pemain berikutnya yang buru-buru mengambil ubin tidak boleh menghilangkan pong pemain lain.
{
  const s = M.newMatch(1, true);
  s.hands[0] = T('5m 147m 258p 369s 123z 5z'); s.hands[1] = T('159m 159p 159s 1234z'); s.hands[2] = T('55m 19p 28s 1234567z'); s.hands[3] = T('28m 37p 46s 1234567z');
  s.drawn = 4;
  assert(M.act(s, 0, { a: 'discard', t: 4 }));
  const wall = s.wall.length;
  assert(M.act(s, 1, { a: 'pass' }) && !M.act(s, 1, { a: 'pass' }) && M.act(s, 3, { a: 'pass' }));
  assert(s.phase === 'claim' && s.wall.length === wall, 'ubin tidak boleh terambil sebelum semua mendapat kesempatan');
  assert(M.act(s, 2, { a: 'pung', t: 4 }) && s.turn === 2 && s.melds[2][0].k === 'pung');
}

// Kekuatan bot: medium harus jelas di atas easy, dan semua tingkat mengambil kemenangan kalau bisa.
{
  const sum = { easy: 0, medium: 0 }, L = ['medium', 'easy', 'easy', 'easy'];
  for (let g = 0; g < 40; g++) {
    const s = M.newMatch(1);
    for (;;) {
      if (s.phase === 'end') { s.result.pay.forEach((p, i) => { sum[L[(i + g) % 4]] += p; }); if (s.over) break; M.next(s); continue; }
      const i = M.pending(s)[0], v = M.view(s, i), lv = L[(i + g) % 4], a = M.botAction(v, lv);
      if (v.opts.some(o => o.a === 'win')) for (const l of ['easy', 'medium', 'hard']) assert.strictEqual(M.botAction(v, l).a, 'win');
      assert(M.act(s, i, a));
    }
  }
  assert(sum.medium > 0 && sum.easy < 0, 'medium harus menang atas easy');
}

// Permainan bot penuh: setiap langkah harus sah dan 136 ubin tidak boleh hilang atau bertambah.
const stat = { menang: 0, seri: 0, chicken: 0, faan: 0, chow: 0, pung: 0, kong: 0 };
let slowest = 0;
const LEVELS = ['easy', 'medium', 'hard'];
for (let g = 0; g < 60; g++) {
  const s = M.newMatch(1, g % 2 === 1); // bergantian Easy dan Expert
  for (let guard = 0; ; guard++) {
    assert(guard < 20000, 'permainan macet');
    if (s.phase !== 'end') {
      const p = M.pending(s);
      assert(p.length, 'tidak ada yang bisa jalan');
      const seat = p[Math.floor(Math.random() * p.length)];
      if (s.expert && s.phase === 'claim') assert.strictEqual(Object.keys(s.claims).length, 3, 'Expert harus menanya semua pemain');
      const v = M.view(s, seat);
      const t0 = performance.now();
      const a = M.botAction(v, LEVELS[(g + seat) % 3]); // tiap meja berisi ketiga tingkat bot
      slowest = Math.max(slowest, performance.now() - t0);
      assert(!M.act(s, (s.turn + 1) % 4, { a: 'discard', t: 99 }));
      assert(M.act(s, seat, a), 'langkah bot ditolak ' + JSON.stringify(a));
      if (s.phase === 'end') continue;
      const all = [...s.wall, ...s.hands.flat(), ...s.discards.flat(), ...s.melds.flat().flatMap(m => m.k === 'chow' ? [m.t, m.t + 1, m.t + 2] : Array(m.k === 'kong' ? 4 : 3).fill(m.t))];
      assert(M.count(all).every(n => n === 4), 'jumlah ubin salah');
      s.hands.forEach((h, i) => assert.strictEqual(h.length + 3 * s.melds[i].length, 13 + (s.phase === 'discard' && s.turn === i ? 1 : 0) + (s.phase === 'claim' && s.last.rob && s.last.from === i ? 1 : 0)));
      continue;
    }
    const r = s.result;
    assert.strictEqual(r.pay.reduce((a, b) => a + b), 0);
    if (r.winner === null) stat.seri++;
    else { stat.menang++; stat.faan += r.faan; if (!r.faan) stat.chicken++; }
    s.melds.flat().forEach(m => stat[m.k]++);
    if (s.over) break;
    M.next(s);
  }
}
// Batas waktu tiap pemain: kursi 0 membuang, kursi 1 pemain berikutnya dan bisa chow, kursi 2 bisa pong, kursi 3 tidak bisa apa-apa.
for (const expert of [0, 1]) for (const sec of [0, 15, 30, 60]) {
  const meja = () => { const s = M.newMatch(1, expert), d = [0, 9, 12, 15, 18, 21, 24, 27, 28, 29, 30, 31, 32]; s.hands = [[4, ...d.slice(1)], [3, 5, ...d.slice(2)], [4, 4, ...d.slice(2)], d.slice()]; s.hands[0].push(33); Object.assign(s, { turn: 0, drawn: 33 }); assert(M.act(s, 0, { a: 'discard', t: 4 })); return s; };
  const T = 1e6, ya = () => true, min = expert ? 5 : Math.min(15, sec), akhir = n => (n ? T + n * 1000 : 0); let s = meja();
  assert.deepStrictEqual(M.due(s, 1, T, sec, ya), { at: akhir(sec), longgar: false }, 'chow sampai batas giliran'); assert.deepStrictEqual(M.due(s, 2, T, sec, ya), { at: akhir(min), longgar: true });
  assert.deepStrictEqual(M.due(s, 3, T, sec, ya), { at: expert ? akhir(5) : 0, longgar: !!expert }); assert.deepStrictEqual(M.due(s, 2, T, sec, i => i !== 1), { at: akhir(min), longgar: false }, 'pemain berikutnya bot');
  for (const a of [{ a: 'pass' }, { a: 'chow', t: 3 }]) { s = meja(); const lama = M.due(s, 2, T, sec, ya).at; assert(M.act(s, 1, a) && s.phase === 'claim'); assert.deepStrictEqual(M.due(s, 2, T, sec, ya), { at: lama, longgar: false }, 'angka tidak melompat'); assert.strictEqual(M.due(s, 1, T, sec, ya).at, 0); }
  s = meja(); M.act(s, 2, { a: 'pass' }); if (expert) M.act(s, 3, { a: 'pass' }); assert(s.phase === 'claim' && M.options(s, 1).some(o => o.a === 'chow'), 'chow tetap bisa selama belum mengambil ubin'); assert(M.act(s, 1, { a: 'chow', t: 3 }) && s.phase === 'discard' && s.turn === 1);
  assert.deepStrictEqual(M.due(s, 3, T, sec, ya), { at: akhir(sec), longgar: false });
}
stat.faan = +(stat.faan / stat.menang).toFixed(2);
console.log('Semua tes lulus.', stat, 'langkah bot terlama', Math.round(slowest) + ' ms');
