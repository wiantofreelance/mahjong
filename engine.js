/* Aturan mahjong Hong Kong tanpa minimum faan. Tidak menyentuh DOM atau jaringan.
   Ubin 0-33: 0-8 karakter, 9-17 bambu, 18-26 lingkaran, 27-30 angin T/S/B/U, 31-33 naga merah/hijau/putih. */
(function (root) {
  'use strict';

  const suitOf = t => (t >= 27 ? 3 : Math.floor(t / 9));
  const sortTiles = a => a.sort((x, y) => x - y);
  const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  const LIMIT = 10;

  function count(tiles) {
    const c = new Array(34).fill(0);
    for (const t of tiles) c[t]++;
    return c;
  }
  function removeTiles(hand, tiles) {
    for (const t of tiles) {
      const i = hand.indexOf(t);
      if (i < 0) throw new Error('Ubin tidak ada di tangan: ' + t);
      hand.splice(i, 1);
    }
  }
  function randomInt(n) {
    const limit = Math.floor(4294967296 / n) * n;
    const buf = new Uint32Array(1);
    do root.crypto.getRandomValues(buf); while (buf[0] >= limit);
    return buf[0] % n;
  }
  function shuffledWall() {
    const w = [];
    for (let t = 0; t < 34; t++) w.push(t, t, t, t);
    for (let i = w.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [w[i], w[j]] = [w[j], w[i]];
    }
    return w;
  }

  /* ---------- Susunan menang ---------- */
  function isOrphans(tiles) {
    if (tiles.length !== 14) return false;
    const c = count(tiles);
    return ORPHANS.every(t => c[t] > 0) && ORPHANS.reduce((n, t) => n + c[t], 0) === 14;
  }
  function decompose(tiles) {
    const out = [];
    if (tiles.length % 3 !== 2) return out;
    const c = count(tiles);
    const sets = [];
    const walk = (pair, i) => {
      while (i < 34 && !c[i]) i++;
      if (i === 34) { out.push({ pair, sets: sets.slice() }); return; }
      if (c[i] >= 3) {
        c[i] -= 3; sets.push({ k: 'pung', t: i });
        walk(pair, i);
        sets.pop(); c[i] += 3;
      }
      if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
        c[i]--; c[i + 1]--; c[i + 2]--; sets.push({ k: 'chow', t: i });
        walk(pair, i);
        sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
      }
    };
    for (let p = 0; p < 34; p++) {
      if (c[p] < 2) continue;
      c[p] -= 2; walk(p, 0); c[p] += 2;
    }
    return out;
  }
  const isWin = tiles => isOrphans(tiles) || decompose(tiles).length > 0;

  function waits(tiles) {
    const out = [];
    const c = count(tiles);
    for (let t = 0; t < 34; t++) if (c[t] < 4 && isWin(tiles.concat(t))) out.push(t);
    return out;
  }

  /* ---------- Faan ---------- */
  function score(x) {
    if (isOrphans(x.hand)) return { faan: 13, items: [['Tiga belas yatim', 13]] };
    const all = x.hand.concat(...x.melds.map(m => (m.k === 'chow' ? [m.t, m.t + 1, m.t + 2] : [m.t])));
    const suits = new Set(all.map(suitOf));
    const honors = suits.delete(3);
    const concealed = x.melds.every(m => m.k === 'kong' && m.closed);
    let best = null;
    for (const d of decompose(x.hand)) {
      const sets = d.sets.concat(x.melds);
      const trip = sets.filter(s => s.k !== 'chow').map(s => s.t);
      const items = [];
      const add = (name, n) => items.push([name, n]);
      const dragons = trip.filter(t => t >= 31);
      const winds = trip.filter(t => t >= 27 && t <= 30);

      if (!suits.size) add('Semua angin dan naga', 10);
      else if (suits.size === 1) honors ? add('Satu jenis campur kehormatan', 3) : add('Satu jenis murni', 7);
      if (!honors && trip.length === 4 && all.every(t => t % 9 === 0 || t % 9 === 8)) add('Semua ujung (1 dan 9)', 10);
      if (trip.length === 4) add('Semua pong', 3);
      if (trip.length === 0) add('Semua chow', 1);
      if (winds.length === 4) add('Empat angin besar', 13);
      else if (winds.length === 3 && d.pair >= 27 && d.pair <= 30) add('Empat angin kecil', 6);
      if (dragons.length === 3) add('Tiga naga besar', 8);
      else if (dragons.length === 2 && d.pair >= 31) add('Tiga naga kecil', 5);
      else dragons.forEach(t => add('Pong naga ' + ['merah', 'hijau', 'putih'][t - 31], 1));
      if (winds.includes(27 + x.seatWind)) add('Pong angin kursi', 1);
      if (winds.includes(27 + x.roundWind)) add('Pong angin ronde', 1);
      if (concealed) add('Tangan tertutup', 1);
      if (x.self) add('Ambil sendiri', 1);
      if (x.kongDraw) add('Menang dari ubin kong', 1);
      if (x.rob) add('Merebut kong', 1);
      if (x.lastTile) add('Ubin terakhir', 1);
      const faan = items.reduce((n, i) => n + i[1], 0);
      if (!best || faan > best.faan) best = { faan, items };
    }
    if (best && !best.faan) best.items = [['Chicken hand', 0]];
    return best;
  }
  function basePoints(faan) {
    return [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128][Math.min(faan, LIMIT)];
  }

  /* ---------- Jarak ke tangan siap (untuk bot dan saran) ---------- */
  function shanten(c, melds) {
    let best = 8;
    const walk = (i, m, p, pair) => {
      const v = 8 - 2 * m - Math.min(p, 4 - m) - pair;
      if (v < best) best = v;
      while (i < 34 && !c[i]) i++;
      if (i >= 34 || best < 0) return;
      const run = i < 27;
      if (m < 4) {
        if (c[i] >= 3) { c[i] -= 3; walk(i, m + 1, p, pair); c[i] += 3; }
        if (run && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
          c[i]--; c[i + 1]--; c[i + 2]--;
          walk(i, m + 1, p, pair);
          c[i]++; c[i + 1]++; c[i + 2]++;
        }
      }
      if (c[i] >= 2) {
        c[i] -= 2;
        if (!pair) walk(i, m, p, 1);
        if (m + p < 4) walk(i, m, p + 1, pair);
        c[i] += 2;
      }
      if (run && m + p < 4) {
        if (i % 9 <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; walk(i, m, p + 1, pair); c[i]++; c[i + 1]++; }
        if (i % 9 <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; walk(i, m, p + 1, pair); c[i]++; c[i + 2]++; }
      }
      const keep = c[i];
      c[i] = 0; walk(i + 1, m, p, pair); c[i] = keep;
    };
    walk(0, melds, 0, 0);
    return best;
  }

  function seenCounts(v) {
    const seen = count(v.hand);
    v.discards.forEach(d => d.forEach(t => seen[t]++));
    v.melds.forEach(ms => ms.forEach(m => {
      if (m.k === 'chow') { seen[m.t]++; seen[m.t + 1]++; seen[m.t + 2]++; }
      else seen[m.t] += m.k === 'kong' ? 4 : 3;
    }));
    return seen;
  }
  function bestDiscard(v, hand = v.hand, meldN = v.melds[v.seat].length) {
    const c = count(hand);
    const seen = seenCounts(v);
    const rows = [];
    for (const t of new Set(hand)) {
      c[t]--; rows.push({ t, s: shanten(c, meldN) }); c[t]++;
    }
    const min = Math.min(...rows.map(r => r.s));
    const ties = rows.filter(r => r.s === min);
    for (const r of ties) {
      c[r.t]--;
      r.good = 0;
      for (let u = 0; u < 34; u++) {
        const near = c[u] || (u < 27 && [-2, -1, 1, 2].some(d => suitOf(u + d) === suitOf(u) && c[u + d]));
        if (!near || seen[u] >= 4) continue;
        c[u]++;
        if (shanten(c, meldN) < r.s) r.good += 4 - seen[u];
        c[u]--;
      }
      c[r.t]++;
      const n = r.t % 9;
      r.lone = r.t >= 27 ? 3 : n === 0 || n === 8 ? 2 : n === 1 || n === 7 ? 1 : 0;
    }
    ties.sort((a, b) => b.good - a.good || b.lone - a.lone || a.t - b.t);
    return { t: ties[0].t, s: min };
  }

  /* Bot hanya menerima view, jadi tidak pernah melihat tangan pemain lain. */
  function botAction(v) {
    const find = a => v.opts.find(o => o.a === a);
    if (find('win')) return find('win');
    const meldN = v.melds[v.seat].length;
    if (v.phase === 'discard') {
      const now = bestDiscard(v);
      for (const k of v.opts.filter(o => o.a === 'kong')) {
        const rest = v.hand.filter(t => t !== k.t);
        if (shanten(count(rest), k.kind === 'add' ? meldN : meldN + 1) <= now.s) return k;
      }
      return { a: 'discard', t: now.t };
    }
    const before = shanten(count(v.hand), meldN);
    const t = v.last.t;
    const seatWind = (v.seat - v.dealer + 4) % 4;
    const valuable = t >= 31 || t === 27 + seatWind || t === 27 + v.round;
    let pick = find('pass'), pickS = before;
    for (const o of v.opts) {
      let use;
      if (o.a === 'pung') use = [t, t];
      else if (o.a === 'kong') use = [t, t, t];
      else if (o.a === 'chow') { use = [o.t, o.t + 1, o.t + 2]; use.splice(use.indexOf(t), 1); }
      else continue;
      const rest = v.hand.slice();
      removeTiles(rest, use);
      const s = o.a === 'kong' ? shanten(count(rest), meldN + 1) : bestDiscard(v, rest, meldN + 1).s;
      if (s < pickS || (valuable && o.a !== 'chow' && s <= pickS)) { pick = o; pickS = s; }
    }
    return pick;
  }

  /* ---------- Jalannya permainan ---------- */
  function newMatch(rounds, expert = false) {
    const s = { rounds, expert, round: 0, dealer: 0, handNo: 0, scores: [0, 0, 0, 0], step: 0 };
    deal(s);
    return s;
  }
  function deal(s, wall) {
    s.wall = wall || shuffledWall();
    s.hands = [0, 1, 2, 3].map(() => sortTiles(s.wall.splice(-13)));
    s.melds = [[], [], [], []];
    s.discards = [[], [], [], []];
    s.last = s.result = null;
    s.resp = {}; s.claims = {};
    s.handNo++;
    draw(s, s.dealer, false);
  }
  function draw(s, seat, fromKong) {
    if (!s.wall.length) return finish(s, null);
    const t = fromKong ? s.wall.shift() : s.wall.pop();
    s.hands[seat].push(t);
    Object.assign(s, { drawn: t, turn: seat, phase: 'discard', kongDraw: fromKong, claims: {}, resp: {}, got: null });
    s.step++;
  }
  function options(s, seat) {
    const h = s.hands[seat];
    if (s.phase === 'claim') return s.claims[seat] && !s.resp[seat] ? s.claims[seat] : [];
    if (s.phase !== 'discard' || s.turn !== seat) return [];
    const o = [];
    if (s.drawn !== null) {
      if (isWin(h)) o.push({ a: 'win' });
      if (s.wall.length) {
        const c = count(h);
        for (let t = 0; t < 34; t++) {
          if (c[t] === 4) o.push({ a: 'kong', t, kind: 'closed' });
          else if (c[t] && s.melds[seat].some(m => m.k === 'pung' && m.t === t)) o.push({ a: 'kong', t, kind: 'add' });
        }
      }
    }
    else if (s.got && isWin(h)) o.push({ a: 'win' });
    for (const t of new Set(h)) o.push({ a: 'discard', t });
    return o;
  }
  function claimOptions(s, seat, t, from, rob) {
    const h = s.hands[seat], c = count(h), o = [];
    if (isWin(h.concat(t))) o.push({ a: 'win' });
    if (!rob && s.wall.length) {
      if (c[t] === 3) o.push({ a: 'kong', t, kind: 'open' });
      if (c[t] >= 2) o.push({ a: 'pung', t });
      if (seat === (from + 1) % 4 && t < 27) {
        for (let b = t - 2; b <= t; b++) {
          if (b < 0 || suitOf(b) !== suitOf(t) || b % 9 > 6) continue;
          if ([b, b + 1, b + 2].every(x => x === t || c[x])) o.push({ a: 'chow', t: b });
        }
      }
    }
    // Expert: semua pemain ditanya setiap kali, supaya jeda permainan tidak membocorkan siapa yang bisa mengambil.
    if (o.length || s.expert) o.push({ a: 'pass' });
    return o;
  }
  function openClaims(s, t, from, rob) {
    s.last = { t, from, rob };
    s.claims = {}; s.resp = {};
    for (let i = 1; i < 4; i++) {
      const seat = (from + i) % 4;
      const o = claimOptions(s, seat, t, from, rob);
      if (o.length) s.claims[seat] = o;
    }
    s.phase = 'claim';
    s.step++;
    if (!Object.keys(s.claims).length) noClaim(s);
  }
  function noClaim(s) {
    if (!s.last.rob) return draw(s, (s.last.from + 1) % 4, false);
    const { t, from } = s.last;
    removeTiles(s.hands[from], [t]);
    const m = s.melds[from].find(x => x.k === 'pung' && x.t === t);
    m.k = 'kong'; m.closed = false;
    sortTiles(s.hands[from]);
    s.last = null;
    draw(s, from, true);
  }
  function rank(s, seat, o) {
    const near = (4 - (seat - s.last.from + 4) % 4) / 10;
    return { win: 3 + near, kong: 2, pung: 2, chow: 1, pass: 0 }[o.a];
  }
  function resolve(s) {
    let best = 0, who = -1;
    for (const k in s.resp) {
      const r = rank(s, +k, s.resp[k]);
      if (r > best) { best = r; who = +k; }
    }
    for (const k in s.claims) {
      if (!s.resp[k] && s.claims[k].some(o => rank(s, +k, o) > best)) return;
    }
    if (who < 0) {
      if (Object.keys(s.claims).every(k => s.resp[k])) noClaim(s);
      return;
    }
    const o = s.resp[who], { t, from, rob } = s.last;
    if (o.a === 'win') return finish(s, who);
    s.discards[from].pop();
    const h = s.hands[who];
    s.last = null;
    if (o.a === 'chow') {
      const use = [o.t, o.t + 1, o.t + 2];
      use.splice(use.indexOf(t), 1);
      removeTiles(h, use);
      s.melds[who].push({ k: 'chow', t: o.t, from, got: t });
    } else {
      removeTiles(h, o.a === 'kong' ? [t, t, t] : [t, t]);
      s.melds[who].push({ k: o.a, t, from, closed: false });
    }
    if (o.a === 'kong') return draw(s, who, true);
    Object.assign(s, { turn: who, phase: 'discard', drawn: null, kongDraw: false, claims: {}, resp: {}, got: { t, from } });
    s.step++;
  }
  function finish(s, winner) {
    const pay = [0, 0, 0, 0];
    let stays = true;
    if (winner === null) s.result = { winner: null };
    else {
      // late: ubin buangan sudah diambil dengan chow atau pong, dan tangannya ternyata sudah jadi. Pembuang tetap yang membayar.
      const late = s.phase === 'discard' && s.drawn === null, self = s.phase === 'discard' && !late;
      const src = late ? s.got : s.last, rob = !self && !late && s.last.rob;
      const tile = self ? s.drawn : src.t;
      const hand = self || late ? s.hands[winner].slice() : s.hands[winner].concat(tile);
      const sc = score({
        hand, melds: s.melds[winner], self, kongDraw: self && s.kongDraw, rob,
        lastTile: !s.wall.length, seatWind: (winner - s.dealer + 4) % 4, roundWind: s.round
      });
      const base = basePoints(sc.faan);
      for (let i = 0; i < 4; i++) {
        if (i === winner) continue;
        const p = self || i === src.from ? base * 2 : base;
        pay[i] -= p; pay[winner] += p;
      }
      if (!self && !late && !rob) s.discards[s.last.from].pop();
      stays = winner === s.dealer;
      s.result = { winner, from: self ? null : src.from, tile, hand: sortTiles(hand), melds: s.melds[winner], faan: sc.faan, items: sc.items };
    }
    s.result.pay = pay;
    s.result.stays = stays;
    s.scores = s.scores.map((x, i) => x + pay[i]);
    s.over = !stays && s.dealer === 3 && s.round === s.rounds - 1;
    s.phase = 'end';
    s.claims = {}; s.resp = {};
    s.step++;
  }
  function next(s) {
    if (s.phase !== 'end') return false;
    if (s.over) {
      Object.assign(s, { round: 0, dealer: 0, handNo: 0, scores: [0, 0, 0, 0], over: false });
    } else if (!s.result.stays) {
      s.dealer = (s.dealer + 1) % 4;
      if (!s.dealer) s.round++;
    }
    deal(s);
    return true;
  }
  function act(s, seat, x) {
    if (!x) return false;
    const o = options(s, seat).find(k => k.a === x.a && (k.t === undefined || k.t === x.t) && (k.kind === undefined || k.kind === x.kind));
    if (!o) return false;
    if (s.phase === 'claim') { s.resp[seat] = o; resolve(s); return true; }
    if (o.a === 'win') finish(s, seat);
    else if (o.a === 'discard') {
      removeTiles(s.hands[seat], [o.t]);
      sortTiles(s.hands[seat]);
      s.discards[seat].push(o.t);
      s.drawn = s.got = null;
      openClaims(s, o.t, seat, false);
    } else if (o.kind === 'closed') {
      removeTiles(s.hands[seat], [o.t, o.t, o.t, o.t]);
      sortTiles(s.hands[seat]);
      s.melds[seat].push({ k: 'kong', t: o.t, closed: true });
      draw(s, seat, true);
    } else openClaims(s, o.t, seat, true);
    return true;
  }
  function pending(s) {
    if (s.phase === 'discard') return [s.turn];
    if (s.phase === 'claim') return Object.keys(s.claims).filter(k => !s.resp[k]).map(Number);
    return [];
  }
  function autoAction(s, seat) {
    if (s.phase === 'claim') return { a: 'pass' };
    const h = s.hands[seat];
    return { a: 'discard', t: s.drawn !== null ? s.drawn : h[h.length - 1] };
  }
  function view(s, seat) {
    return {
      seat, hand: s.hands[seat].slice(), counts: s.hands.map(h => h.length), melds: s.melds, discards: s.discards,
      wall: s.wall.length, phase: s.phase, turn: s.turn, drawn: s.turn === seat && s.phase === 'discard' ? s.drawn : null,
      last: s.last, opts: options(s, seat), said: s.phase === 'claim' && s.resp[seat] ? s.resp[seat].a : null, dealer: s.dealer, round: s.round, rounds: s.rounds, handNo: s.handNo,
      scores: s.scores, result: s.result, over: !!s.over, step: s.step
    };
  }

  const api = { suitOf, count, decompose, isWin, waits, score, basePoints, shanten, seenCounts, bestDiscard, botAction, newMatch, deal, next, act, pending, autoAction, view, options };
  root.MJ = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
