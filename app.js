/* Tampilan, meja bersama, dan koneksi.
   Orang pertama yang masuk menjadi pembuat meja: browsernya menjalankan permainan dan
   mengirim ke tiap pemain hanya hal yang boleh dilihat pemain itu. */
{
  // Nama meja di server pencari PeerJS. Ganti jika ingin meja lain.
  const TABLE = 'chicken-hand-meja-k7q2vx94tm';
  const WINDS = ['Timur', 'Selatan', 'Barat', 'Utara'];
  const WIND_CJK = ['東', '南', '西', '北'];
  const BOT_NAMES = ['Bot Jago', 'Bot Petok', 'Bot Kampung', 'Bot Pitik'];

  const app = document.getElementById('app');
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const store = {
    get(area, k) { try { return JSON.parse(window[area].getItem('mj-' + k)); } catch { return null; } },
    set(area, k, v) { try { v === null ? window[area].removeItem('mj-' + k) : window[area].setItem('mj-' + k, JSON.stringify(v)); } catch { /* penyimpanan tidak tersedia */ } }
  };

  let token = store.get('sessionStorage', 'token');
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join('');
    store.set('sessionStorage', 'token', token);
  }
  let myName = store.get('localStorage', 'name') || '';
  let sound = store.get('localStorage', 'sound') !== false;

  let mode = 'home';      // home | wait | host | guest
  let status = '';
  let G = null;           // keadaan lengkap, hanya di pembuat meja
  let P = null;           // paket terakhir yang ditampilkan
  let deadline = 0, sel = -1, hideResult = false;
  let peer = null, link = null, retry = 0, heard = 0, session = 0;
  const conns = new Map(); // kursi -> koneksi

  /* ---------- Suara dan pesan ---------- */
  let audio = null;
  function beep(freq, len = .09, vol = .08) {
    if (!sound) return;
    try {
      audio = audio || new AudioContext();
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + len);
      o.connect(g).connect(audio.destination);
      o.start(); o.stop(audio.currentTime + len);
    } catch { /* browser menolak suara */ }
  }
  let toastTimer;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 1800);
  }

  /* ---------- Pembuat meja ---------- */
  let botTimer, limitTimer, lastStep = -1, hostDeadline = 0;
  const botSeat = i => ({ name: BOT_NAMES[i], human: false, on: true });
  const plays = i => G.seats[i].human && G.seats[i].on;

  function newRoom(solo) {
    G = { solo, seats: [{ name: myName, human: true, on: true, token }, botSeat(1), botSeat(2), botSeat(3)], opts: { rounds: 1, limit: solo ? 0 : 30 }, s: null };
  }
  function packet(seat) {
    const s = G.s;
    return {
      t: 'sync', me: seat, solo: G.solo, opts: G.opts,
      seats: G.seats.map(({ name, human, on }) => ({ name, human, on })),
      v: s && MJ.view(s, seat), left: hostDeadline ? Math.max(0, hostDeadline - Date.now()) : 0
    };
  }
  function send(c, m) { try { if (c && c.open) c.send(m); } catch (e) { console.warn('Gagal mengirim', e); } }
  const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('');
  function record() {
    const s = G.s;
    if (G.solo || !s || s.phase !== 'end') return;
    if (!s.id) s.id = newId();
    const id = `${s.id}-${s.handNo}`;
    if (s.logged === id) return;
    s.logged = id;
    const r = REC.fromHand(id, G.seats, s.result, Date.now());
    REC.merge([r]);
    for (const c of conns.values()) send(c, { t: 'hist', list: [r] });
    if (document.getElementById('stats').open) fillStats();
  }
  function sync() {
    if (!G) return;
    record();
    schedule();
    store.set('sessionStorage', 'room', G);
    for (const [seat, c] of conns) send(c, packet(seat));
    receive(packet(0));
  }
  function schedule() {
    clearTimeout(botTimer); clearTimeout(limitTimer);
    const s = G.s;
    if (!s || s.phase === 'end') { hostDeadline = 0; lastStep = -1; return; }
    if (s.step !== lastStep) {
      lastStep = s.step;
      const sec = G.opts.limit && (s.phase === 'claim' ? Math.min(15, G.opts.limit) : G.opts.limit);
      hostDeadline = sec ? Date.now() + sec * 1000 : 0;
    }
    const bot = MJ.pending(s).find(i => !plays(i));
    if (bot !== undefined) botTimer = setTimeout(() => {
      if (MJ.act(s, bot, MJ.botAction(MJ.view(s, bot)))) sync();
    }, s.phase === 'claim' ? 450 : 750 + Math.random() * 500);
    if (hostDeadline) limitTimer = setTimeout(() => {
      const step = s.step;
      for (const i of MJ.pending(s)) if (s.step === step) MJ.act(s, i, MJ.autoAction(s, i));
      sync();
    }, Math.max(0, hostDeadline - Date.now()) + 300);
  }
  function hostDo(seat, m) {
    const s = G.s;
    if (m.t === 'act' && s && m.step === s.step && MJ.act(s, seat, m.a)) sync();
  }
  function onConnection(c) {
    let seat = -1;
    c.seen = Date.now();
    c.on('data', m => {
      c.seen = Date.now();
      if (!m || typeof m !== 'object' || !G) return;
      if (m.t === 'join' && seat < 0) {
        const name = String(m.name || '').trim().slice(0, 14) || 'Teman';
        const tok = String(m.token || '');
        seat = G.seats.findIndex((x, i) => i && x.human && x.token === tok);
        if (seat < 0) seat = G.seats.findIndex((x, i) => i && x.human && !x.on && x.name.toLowerCase() === name.toLowerCase());
        if (seat < 0) seat = G.seats.findIndex(x => !x.human);
        if (seat < 0) { send(c, { t: 'bye', msg: 'Meja sudah penuh, 4 orang sedang bermain.' }); setTimeout(() => c.close(), 500); return; }
        const old = conns.get(seat);
        if (old && old !== c) { send(old, { t: 'bye', msg: 'Kursi ini dibuka di tab lain.' }); setTimeout(() => old.close(), 500); }
        conns.set(seat, c);
        G.seats[seat] = { name, human: true, on: true, token: tok };
        // Samakan catatan semua orang di meja.
        REC.merge(m.hist);
        for (const x of conns.values()) send(x, { t: 'hist', list: REC.all() });
        toast(name + ' masuk');
        sync();
      } else if (conns.get(seat) !== c) return;
      else if (m.t === 'leave') { G.seats[seat] = botSeat(seat); conns.delete(seat); sync(); }
      else hostDo(seat, m);
    });
    c.gone = () => {
      if (!G || conns.get(seat) !== c) return;
      conns.delete(seat);
      toast(G.seats[seat].name + ' terputus');
      if (G.s) G.seats[seat].on = false; else G.seats[seat] = botSeat(seat);
      sync();
    };
    c.on('close', c.gone);
    c.on('error', c.gone);
  }
  setInterval(() => {
    const now = Date.now();
    if (mode === 'host') for (const c of [...conns.values()]) {
      if (now - c.seen > 25000) { c.gone(); c.close(); } else send(c, { t: 'ping' });
    }
    if (mode === 'guest' && link && link.open && now - heard > 25000) reconnect('Sambungan terputus, mencoba lagi…');
  }, 5000);

  /* ---------- Koneksi ---------- */
  function closePeer() {
    session++;
    if (peer) peer.destroy();
    peer = link = null;
    conns.clear();
  }
  function wait(msg) { status = msg; if (mode === 'wait' || mode === 'home') { mode = 'wait'; render(); } else toast(msg); }

  // Nama meja hanya bisa dipegang satu orang. Yang berhasil jadi pembuat meja, yang lain bergabung.
  function enter() {
    if (typeof Peer === 'undefined') { mode = 'home'; status = 'Bagian koneksi gagal dimuat. Periksa internet, lalu muat ulang halaman.'; return render(); }
    closePeer();
    const my = session;
    wait(G ? 'Membuka kembali meja…' : 'Mencari meja…');
    peer = new Peer(TABLE);
    peer.on('open', () => {
      if (my !== session) return;
      mode = 'host'; retry = 0; status = '';
      if (!G) newRoom(false);
      sync();
    });
    peer.on('connection', c => { if (my === session) onConnection(c); });
    peer.on('disconnected', () => setTimeout(() => {
      if (my === session && mode === 'host' && peer && peer.disconnected && !peer.destroyed) peer.reconnect();
    }, 3000));
    peer.on('error', e => {
      if (my !== session) return;
      if (e.type === 'unavailable-id' && mode !== 'host') {
        // Setelah muat ulang, server kadang masih mengingat sambungan lama kita.
        if (G && retry++ < 8) return void setTimeout(() => my === session && enter(), 2500);
        G = null; store.set('sessionStorage', 'room', null); retry = 0;
        join();
      } else if (mode !== 'host') again('Server pencari meja belum bisa dihubungi, mencoba lagi…', enter);
      else console.warn('Koneksi', e.type);
    });
  }
  function again(msg, fn) {
    closePeer();
    const my = session;
    wait(msg);
    setTimeout(() => my === session && fn(), 3000);
  }
  function reconnect(msg) { again(msg, join); }
  function join() {
    closePeer();
    const my = session;
    if (mode !== 'guest') wait('Bergabung ke meja…');
    peer = new Peer();
    const slow = setTimeout(() => {
      if (my === session) reconnect('Belum tersambung ke pembuat meja. Kalau terus begini, coba jaringan lain, misalnya hotspot.');
    }, 15000);
    peer.on('open', () => {
      if (my !== session) return;
      link = peer.connect(TABLE, { reliable: true });
      link.on('open', () => { heard = Date.now(); send(link, { t: 'join', name: myName, token, hist: REC.all() }); });
      link.on('data', m => {
        if (my !== session || !m) return;
        clearTimeout(slow);
        heard = Date.now();
        if (m.t === 'ping') send(link, { t: 'pong' });
        else if (m.t === 'hist') { if (REC.merge(m.list) && document.getElementById('stats').open) fillStats(); }
        else if (m.t === 'bye') { closePeer(); home(m.msg); }
        else if (m.t === 'sync') {
          mode = 'guest'; status = '';
          store.set('sessionStorage', 'guest', true);
          receive(m);
        }
      });
      link.on('close', () => { clearTimeout(slow); if (my === session) reconnect('Sambungan terputus, mencoba lagi…'); });
    });
    peer.on('error', e => {
      if (my !== session) return;
      clearTimeout(slow);
      // Belum pernah duduk dan mejanya sudah tidak ada: coba dari awal, mungkin kita yang membuka meja.
      if (e.type === 'peer-unavailable' && mode !== 'guest') again('Mencari meja…', enter);
      else reconnect('Menunggu pembuat meja kembali…');
    });
  }
  function home(msg = '') {
    clearTimeout(botTimer); clearTimeout(limitTimer);
    G = P = null; mode = 'home'; status = msg; retry = 0; lastStep = -1; hostDeadline = 0;
    store.set('sessionStorage', 'room', null);
    store.set('sessionStorage', 'guest', null);
    render();
  }
  function leave() {
    if (mode === 'guest') send(link, { t: 'leave' });
    for (const c of conns.values()) send(c, { t: 'bye', msg: 'Pembuat meja menutup permainan.' });
    const p = peer; peer = null; conns.clear(); session++;
    if (p) setTimeout(() => p.destroy(), 600); // beri waktu agar pesan terakhir terkirim
    home();
  }

  /* ---------- Menerima keadaan terbaru ---------- */
  function receive(p) {
    const old = P && P.v, v = p.v;
    if (!old || !v || String(old.hand) !== String(v.hand)) sel = -1;
    if (v && v.phase !== 'end') hideResult = false;
    P = p;
    deadline = p.left ? Date.now() + p.left : 0;
    if (old && v && old.step !== v.step && old.handNo === v.handNo) {
      for (let i = 0; i < 4; i++) {
        const a = old.melds[i], b = v.melds[i];
        const m = b.find((x, j) => !a[j] || a[j].k !== x.k);
        if (m) { toast(`${i === p.me ? 'Anda' : p.seats[i].name}: ${{ chow: 'Chow', pung: 'Pung', kong: 'Kong' }[m.k]}!`); beep(520, .18); }
      }
      if (v.phase === 'claim' && !v.last.rob) beep(260);
      if (v.phase === 'end') { beep(660, .2); setTimeout(() => beep(880, .35), 160); }
    }
    if (v && v.opts.length && (!old || old.step !== v.step)) beep(740, .12);
    render();
  }

  /* ---------- Tampilan ---------- */
  function render() {
    const key = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    app.innerHTML = (mode === 'host' || mode === 'guest') && P ? (P.v ? tableHTML() : lobbyHTML()) : homeHTML();
    if (key) { const el = app.querySelector(`[data-k="${key}"]`); if (el) el.focus({ preventScroll: true }); }
    tick();
  }
  const poster = () => `<div class="poster"><div class="fan">${[31, 9, 22, 4, 32].map((t, i) => TILE.svg(t).replace('<svg', `<svg style="--i:${i}"`)).join('')}</div>${TILE.chicken()}</div>`;

  function homeHTML() {
    const busy = mode === 'wait';
    return `<div class="home">${poster()}<section class="panel">
      <h1>Mahjong Chicken Hand</h1>
      <p>Satu meja untuk Anda dan teman, 1 sampai 4 orang. Kursi kosong diisi bot.</p>
      <label for="name">Nama Anda<input id="name" maxlength="14" autocomplete="nickname" value="${esc(myName)}" ${busy ? 'disabled' : ''}></label>
      <div class="row">${busy ? '<button class="btn ghost" data-do="cancel" data-k="cancel">Batal</button>'
        : `<button class="btn main" data-do="enter" data-k="enter">Masuk meja</button>
           <button class="btn" data-do="solo" data-k="solo">Main sendiri</button>
           <button class="btn ghost" data-do="stats" data-k="stats">Leaderboard</button>
           <button class="btn ghost" data-do="rules" data-k="rules">Cara main</button>`}</div>
      <p role="status">${esc(status)}</p></section></div>`;
  }
  function lobbyHTML() {
    const host = mode === 'host', n = P.seats.filter(s => s.human).length;
    const pick = (id, label, value, list) => `<label for="${id}">${label}<select id="${id}" data-k="${id}" ${host ? '' : 'disabled'}>${list.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    return `<div class="home">${poster()}<section class="panel">
      <h1>Ruang tunggu</h1>
      <p>${host ? 'Kirim tautan ini ke teman. Biarkan halaman ini tetap terbuka, karena permainan berjalan di browser Anda.' : 'Anda sudah masuk. Pembuat meja akan memulai permainan.'}</p>
      <ul class="seats">${P.seats.map((s, i) => `<li class="${s.human ? '' : 'bot'}"><span class="wind cjk">${WIND_CJK[i]}</span><b>${esc(s.name)}${i === P.me ? ' (Anda)' : ''}</b>${
        host && i && s.human ? `<button class="btn ghost" data-do="kick" data-i="${i}">Keluarkan</button>` : ''}</li>`).join('')}</ul>
      <div class="row">${pick('rounds', 'Panjang permainan', P.opts.rounds, [[1, '1 ronde'], [2, '2 ronde'], [4, '4 ronde']])}
        ${pick('limit', 'Batas waktu giliran', P.opts.limit, [[15, '15 detik'], [30, '30 detik'], [60, '60 detik'], [0, 'Tanpa batas']])}</div>
      <div class="row">${host ? `<button class="btn main" data-do="start" data-k="start">Mulai: ${n} orang, ${4 - n} bot</button><button class="btn" data-do="copy" data-k="copy">Salin tautan</button>` : ''}
        <button class="btn ghost" data-do="stats" data-k="stats">Leaderboard</button>
        <button class="btn ghost" data-do="leave" data-k="leave">Keluar</button></div></section></div>`;
  }

  const meldHTML = m => {
    const tiles = m.k === 'chow' ? [m.t, m.t + 1, m.t + 2] : Array(m.k === 'kong' ? 4 : 3).fill(m.t);
    return `<div class="meld">${tiles.map((t, i) => TILE.svg(m.closed && (i === 0 || i === 3) ? -1 : t)).join('')}</div>`;
  };
  function seatHTML(i, rel) {
    const v = P.v, s = P.seats[i], w = (i - v.dealer + 4) % 4;
    const now = v.phase === 'discard' && v.turn === i;
    const note = !s.human ? '' : s.on ? '' : ', digantikan bot';
    return `<div class="seat s${rel} ${now ? 'now' : ''}"><div class="who"><span class="wind cjk ${w ? '' : 'dealer'}" title="${WINDS[w]}${w ? '' : ', bandar'}">${WIND_CJK[w]}</span>
      <span><b>${esc(s.name)}</b><small>${v.scores[i]} poin${note}</small></span></div>
      ${rel ? `<div class="backs" aria-label="${v.counts[i]} ubin di tangan">${TILE.svg(-1).repeat(v.counts[i])}</div>` : ''}
      <div class="melds">${v.melds[i].map(meldHTML).join('')}</div></div>`;
  }
  function waitsHTML(v) {
    let h = v.hand;
    if (h.length % 3 === 2) { if (sel < 0) return ''; h = h.filter((_, i) => i !== sel); }
    const w = MJ.waits(h);
    if (!w.length) return '';
    const seen = MJ.seenCounts(v);
    return (v.hand.length % 3 === 2 ? 'Setelah dibuang, menunggu:' : 'Tangan siap, menunggu:') + w.map(t => `<span>${TILE.svg(t)} sisa ${Math.max(0, 4 - seen[t])}</span>`).join('');
  }
  function actsHTML(v) {
    const label = { win: 'Menang', pung: 'Pung', kong: 'Kong', chow: 'Chow', pass: 'Lewati' };
    const btns = v.opts.map((o, i) => {
      if (o.a === 'discard') return '';
      const tiles = o.a === 'chow' ? [o.t, o.t + 1, o.t + 2] : o.a === 'kong' ? [o.t] : [];
      return `<button class="btn ${o.a === 'win' ? 'win' : o.a === 'pass' ? 'ghost' : 'main'}" data-do="opt" data-i="${i}" data-k="opt${i}">${label[o.a]}${tiles.map(t => TILE.svg(t)).join('')}</button>`;
    }).join('');
    const mine = v.phase === 'discard' && v.turn === v.seat;
    let say = '', sub = '';
    if (mine) { say = 'Giliran Anda'; sub = sel < 0 ? 'Pilih ubin yang mau dibuang' : TILE.name(v.hand[sel]) + ': ketuk lagi untuk membuang'; }
    else if (v.phase === 'claim' && v.opts.length) { say = v.last.rob ? 'Rebut kong ini?' : `Ambil ${TILE.name(v.last.t)}?`; sub = 'Dari ' + esc(P.seats[v.last.from].name); }
    else if (v.phase === 'claim') say = 'Menunggu pemain lain';
    else if (v.phase === 'discard') say = `Giliran ${esc(P.seats[v.turn].name)}`;
    return `<div class="say">${say} <span id="time"></span><small>${sub}</small></div>${btns}${mine ? `<button class="btn ghost" data-do="hint" data-k="hint">Saran</button><button class="btn main" data-do="drop" data-k="drop" ${sel < 0 ? 'disabled' : ''}>Buang</button>` : ''}`;
  }
  function tableHTML() {
    const v = P.v, me = v.seat, mine = v.phase === 'discard' && v.turn === me;
    const fresh = v.drawn !== null ? v.hand.length - 1 : -1;
    return `<div class="table"><header class="bar"><p>Ronde ${WINDS[v.round]}, tangan ${v.handNo}</p>
        <button class="btn ghost" data-do="stats" data-k="stats">Skor</button>
        <button class="btn ghost" data-do="rules" data-k="rules">Aturan</button>
        <button class="btn ghost" data-do="sound" data-k="sound" aria-pressed="${sound}">Suara</button>
        <button class="btn ghost" data-do="leave" data-k="leave">Keluar</button></header>
      <div class="play">${[2, 3, 1].map(r => seatHTML((me + r) % 4, r)).join('')}
        <div class="mid">${[0, 1, 2, 3].map(r => {
          const i = (me + r) % 4, d = v.discards[i];
          return `<div class="pool p${r}">${d.map((t, k) => TILE.svg(t, v.last && !v.last.rob && v.last.from === i && k === d.length - 1 ? 'hot' : '')).join('')}</div>`;
        }).join('')}<div class="info"><strong>${v.wall}</strong>ubin tersisa</div></div></div>
      <section class="me">${seatHTML(me, 0)}
        <div class="waits">${v.phase === 'end' ? '' : waitsHTML(v)}</div>
        <div class="acts">${v.phase === 'end' ? '<div class="say">Tangan selesai</div><button class="btn main" data-do="show" data-k="show">Lihat hasil</button>' : actsHTML(v)}</div>
        <div class="hand">${v.hand.map((t, i) => `<button data-do="tile" data-i="${i}" data-k="h${i}" class="${i === sel ? 'sel' : ''} ${i === fresh ? 'new' : ''}" ${mine ? '' : 'disabled'}>${TILE.svg(t)}</button>`).join('')}</div>
      </section></div>${v.phase === 'end' && !hideResult ? resultHTML(v) : ''}`;
  }
  function resultHTML(v) {
    const r = v.result, nm = i => esc(P.seats[i].name);
    let head = 'Seri, ubin habis', how = 'Tidak ada yang menang. Bandar tetap.', body = '';
    if (r.winner !== null) {
      head = `${r.winner === v.seat ? 'Anda' : nm(r.winner)} menang`;
      how = (r.from === null ? `Mengambil sendiri ${TILE.name(r.tile)}` : `Dengan ${TILE.name(r.tile)} dari ${nm(r.from)}`) + `. Total ${r.faan} faan.`;
      body = `<div class="won"><div>${r.hand.map(t => TILE.svg(t)).join('')}</div>${r.melds.map(meldHTML).join('')}</div>
        <table><tbody>${r.items.map(([n, f]) => `<tr><td>${n}</td><td>${f} faan</td></tr>`).join('')}</tbody></table>`;
    }
    const order = [0, 1, 2, 3].sort((a, b) => v.scores[b] - v.scores[a]);
    return `<div class="over"><div class="card" role="dialog" aria-label="Hasil"><h2>${head}</h2><p>${how}</p>${body}
      <table><tbody>${order.map(i => `<tr><td>${nm(i)}</td><td>${r.pay[i] > 0 ? '+' : ''}${r.pay[i]}</td><td>${v.scores[i]} poin</td></tr>`).join('')}</tbody></table>
      ${v.over ? `<p><b>Permainan selesai. Skor tertinggi: ${order.filter(i => v.scores[i] === v.scores[order[0]]).map(nm).join(', ')}.</b></p>` : ''}
      <div class="row">${mode === 'host' ? `<button class="btn main" data-do="next" data-k="next">${v.over ? 'Main lagi dari awal' : 'Tangan berikutnya'}</button>` : `<p>Menunggu ${nm(0)} melanjutkan.</p>`}
        <button class="btn ghost" data-do="stats" data-k="stats2">Leaderboard</button><button class="btn ghost" data-do="hide" data-k="hide">Lihat meja</button></div></div></div>`;
  }
  function fillStats() {
    const list = REC.all(), top = REC.leaderboard(list), wins = list.filter(r => r.win >= 0).slice(-50).reverse();
    const when = t => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const who = (r, i) => esc(r.names[i]) + (r.human[i] ? '' : ' (bot)');
    document.getElementById('statsBody').innerHTML = `<h2>Leaderboard</h2>` + (top.length ? `<table class="num"><thead><tr><th>Pemain</th><th>Poin</th><th>Menang</th><th>Faan terbaik</th></tr></thead><tbody>${
      top.map((p, i) => `<tr><td>${i + 1}. ${esc(p.name)}</td><td>${p.points > 0 ? '+' : ''}${p.points}</td><td>${p.wins} dari ${p.hands}</td><td>${p.best === null ? '-' : p.best}</td></tr>`).join('')}</tbody></table>
      <h3>Riwayat menang</h3>${wins.length ? `<ol class="hist">${wins.map(r => `<li><div><b>${who(r, r.win)}</b> +${r.pay[r.win]} poin, ${r.faan} faan</div>
        <small>${esc(r.note)}. ${r.from < 0 ? 'Ambil sendiri' : 'Dari ' + who(r, r.from)}, ${when(r.at)}</small></li>`).join('')}</ol>` : '<p>Belum ada yang menang.</p>'}`
      : '<p>Belum ada catatan. Hasil setiap tangan di meja bersama muncul di sini.</p>') + '<p><small>Main sendiri tidak dicatat. Pakai nama yang sama setiap bermain agar poin Anda terkumpul.</small></p>';
  }
  function tick() {
    const el = document.getElementById('time');
    if (el) el.textContent = deadline ? `(${Math.max(0, Math.ceil((deadline - Date.now()) / 1000))} dtk)` : '';
  }
  setInterval(tick, 500);

  /* ---------- Tombol ---------- */
  function play(a) {
    const m = { t: 'act', a, step: P.v.step };
    if (mode === 'host') hostDo(0, m); else send(link, m);
  }
  function drop() { if (sel >= 0) play({ a: 'discard', t: P.v.hand[sel] }); }
  function readName() {
    const el = document.getElementById('name');
    myName = el.value.trim().slice(0, 14);
    if (!myName) { status = 'Isi nama dulu.'; render(); document.getElementById('name').focus(); return false; }
    store.set('localStorage', 'name', myName);
    return true;
  }
  const DO = {
    enter() { if (readName()) enter(); },
    solo() { if (!readName()) return; closePeer(); newRoom(true); mode = 'host'; G.s = MJ.newMatch(1); sync(); },
    cancel() { closePeer(); home(); },
    rules() { document.getElementById('rules').showModal(); },
    leave() {
      if (P && P.v && !P.solo && !leave.sure) {
        leave.sure = true; setTimeout(() => (leave.sure = false), 4000);
        return toast(mode === 'host' ? 'Permainan akan berakhir untuk semua. Tekan Keluar lagi.' : 'Tekan Keluar sekali lagi');
      }
      leave.sure = false;
      leave();
    },
    start() { G.s = MJ.newMatch(G.opts.rounds); sync(); },
    next() { if (G.s.over) G.s.id = newId(); if (MJ.next(G.s)) sync(); },
    stats() { fillStats(); document.getElementById('stats').showModal(); },
    kick(i) {
      const c = conns.get(i);
      conns.delete(i); G.seats[i] = botSeat(i);
      send(c, { t: 'bye', msg: 'Anda dikeluarkan dari meja.' });
      if (c) setTimeout(() => c.close(), 500);
      sync();
    },
    copy() {
      const url = location.href.split('#')[0];
      navigator.clipboard.writeText(url).then(() => toast('Tautan disalin'), () => toast(url));
    },
    sound() { sound = !sound; store.set('localStorage', 'sound', sound); render(); beep(740); },
    tile(i) { if (sel === i) drop(); else { sel = i; render(); } },
    drop,
    hint() { sel = P.v.hand.lastIndexOf(MJ.bestDiscard(P.v).t); render(); },
    opt(i) { play(P.v.opts[i]); },
    hide() { hideResult = true; render(); },
    show() { hideResult = false; render(); }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (b && !b.disabled) DO[b.dataset.do](+b.dataset.i);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'name') DO.enter(); });
  document.addEventListener('change', e => {
    if (mode === 'host' && G && !G.s && (e.target.id === 'rounds' || e.target.id === 'limit')) { G.opts[e.target.id] = +e.target.value; sync(); }
  });

  /* ---------- Lanjutkan setelah halaman dimuat ulang ---------- */
  const saved = store.get('sessionStorage', 'room');
  if (saved && saved.seats) {
    G = saved;
    G.seats.forEach((s, i) => { if (i && s.human) { if (G.s) s.on = false; else G.seats[i] = botSeat(i); } });
    if (G.solo) { mode = 'host'; sync(); } else enter();
  } else if (store.get('sessionStorage', 'guest') && myName) enter();
  else render();
}
