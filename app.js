/* Tampilan, room, dan koneksi.
   Room master membuat room dan mendapat kode 5 digit; teman masuk dengan kode itu. Browser room master menjalankan permainan dan
   mengirim ke tiap pemain hanya hal yang boleh dilihat pemain itu. */
{
  // Awalan nama room di server pencari PeerJS, diikuti kode room.
  const PREFIX = 'chicken-hand-k7q2vx94tm-';
  const isCode = c => typeof c === 'string' && /^\d{5}$/.test(c);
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
  const savedSound = store.get('localStorage', 'sound');
  FX.mode = savedSound === false ? 'senyap' : savedSound;

  let mode = 'home';      // home | wait | host | guest
  let status = '';
  let G = null;           // keadaan lengkap, hanya di room master
  let P = null;           // paket terakhir yang ditampilkan
  let deadline = 0, sel = -1, hideResult = false;
  let relay = null;       // jalur cadangan, hanya di room master
  let tries = [];         // sambungan cadangan yang sedang dicoba pemain
  let peer = null, link = null, heard = 0, session = 0;
  let code = '';          // kode room yang sedang dipakai
  let typed = '';         // isi kolom kode di halaman depan
  let seated = false;     // pernah duduk di room ini, jadi tunggu room master bila ia hilang
  const conns = new Map(); // kursi -> koneksi

  /* ---------- Pesan ---------- */
  let toastTimer;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 1800);
  }

  /* ---------- Room master ---------- */
  let botTimer, limitTimer, lastStep = -1, stepAt = 0;
  const BOTS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], botLevel = v => (BOTS.some(b => b[0] === v) ? v : 'medium');
  const botSeat = i => ({ name: BOT_NAMES[i], human: false, on: true });
  const plays = i => G.seats[i].human && G.seats[i].on;

  function newRoom(solo) {
    G = { solo, code, seats: [{ name: myName, human: true, on: true, token }, botSeat(1), botSeat(2), botSeat(3)], opts: { rounds: 1, limit: solo ? 0 : 30, level: store.get('localStorage', 'level') === 1 ? 1 : 0, bot: botLevel(store.get('localStorage', 'bot')) }, s: null };
  }
  const dueOf = seat => G.s && G.s.phase !== 'end' ? MJ.due(G.s, seat, stepAt, G.opts.limit, plays) : { at: 0, longgar: false };
  function packet(seat) {
    const s = G.s, d = dueOf(seat);
    return {
      t: 'sync', me: seat, solo: G.solo, code: G.code, opts: G.opts,
      seats: G.seats.map(({ name, human, on }) => ({ name, human, on })),
      v: s && MJ.view(s, seat), left: d.at ? Math.max(0, d.at - Date.now()) : 0, longgar: d.longgar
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
    REC.merge([r]); PUSAT.add('mj-history', r);
    for (const c of conns.values()) send(c, { t: 'hist', list: [r] });
    if (document.getElementById('stats').open) fillStats();
  }
  function sync() {
    if (!G) return;
    record();
    schedule();
    store.set('sessionStorage', 'room', G);
    for (const [seat, c] of conns) send(c, packet(seat));
    receive(JSON.parse(JSON.stringify(packet(0)))); // salinan, agar bisa dibandingkan dengan keadaan sebelumnya
  }
  function schedule() {
    clearTimeout(botTimer); clearTimeout(limitTimer);
    const s = G.s;
    if (!s || s.phase === 'end') { lastStep = -1; return; }
    if (s.step !== lastStep) { lastStep = s.step; stepAt = Date.now(); }
    const bot = MJ.pending(s).find(i => !plays(i));
    if (bot !== undefined) botTimer = setTimeout(() => {
      if (MJ.act(s, bot, MJ.botAction(MJ.view(s, bot), botLevel(G.opts.bot)))) sync();
    }, s.phase === 'claim' ? 450 : 750 + Math.random() * 500);
    const wajib = MJ.pending(s).map(i => ({ i, ...dueOf(i) })).filter(d => d.at && !d.longgar), first = Math.min(...wajib.map(d => d.at));
    if (wajib.length) limitTimer = setTimeout(() => {
      const step = s.step;
      for (const d of wajib) if (d.at <= first && s.step === step) MJ.act(s, d.i, MJ.autoAction(s, d.i));
      sync();
    }, Math.max(0, first - Date.now()) + (s.expert ? 900 : 300)); // kelonggaran untuk sambungan yang lambat
  }
  function hostDo(seat, m) {
    const s = G.s;
    if (m.t === 'act' && s && m.step === s.step && MJ.act(s, seat, m.a)) sync();
  }
  // Dikirim sedikit demi sedikit karena server cadangan membatasi ukuran pesan.
  function sendHist(c) {
    const list = REC.all();
    for (let i = 0; i < list.length; i += 150) send(c, { t: 'hist', list: list.slice(i, i + 150) });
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
        if (seat < 0) { send(c, { t: 'bye', msg: 'Room sudah penuh, 4 orang sedang bermain.' }); setTimeout(() => c.close(), 500); return; }
        const old = conns.get(seat);
        if (old && old !== c) { send(old, { t: 'bye', msg: 'Kursi ini dibuka di tab lain.' }); setTimeout(() => old.close(), 500); }
        conns.set(seat, c);
        G.seats[seat] = { name, human: true, on: true, token: tok };
        sendHist(c);
        toast(name + ' masuk');
        sync();
      } else if (conns.get(seat) !== c) return;
      else if (m.t === 'hist') {
        // Samakan catatan semua orang di room.
        if (!REC.merge(m.list)) return;
        for (const x of conns.values()) if (x !== c) send(x, { t: 'hist', list: m.list });
        if (document.getElementById('stats').open) fillStats();
      } else if (m.t === 'hi') send(c, packet(seat));
      else if (m.t === 'chat') hostChat(seat, m);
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
    if (relay) relay.end();
    tries.forEach(c => c.end());
    tries = [];
    peer = link = relay = null;
    conns.clear();
  }
  function wait(msg) { status = msg; if (mode === 'wait' || mode === 'home') { mode = 'wait'; render(); } else toast(msg); }

  function noNetwork() {
    if (typeof Peer !== 'undefined' || RELAY.available()) return false;
    mode = 'home'; status = 'Bagian koneksi gagal dimuat. Periksa internet, lalu muat ulang halaman.';
    render();
    return true;
  }
  // Room master: buka room baru, atau buka lagi room yang tersimpan di G setelah muat ulang.
  // Room terbuka di server PeerJS dan di server cadangan. Salah satu saja sudah cukup.
  function openRoom() {
    if (noNetwork()) return;
    closePeer();
    code = G ? G.code : String(10000 + crypto.getRandomValues(new Uint32Array(1))[0] % 90000);
    const my = session, alive = () => my === session;
    let peerBad = false, relayUp = false;
    wait(G ? `Membuka kembali room ${code}…` : 'Membuat room…');
    const ready = () => {
      if (!alive() || mode === 'host') return;
      mode = 'host'; status = '';
      if (!G) newRoom(false);
      sync();
    };
    const viaRelay = () => { if (peerBad && relayUp) ready(); };
    if (RELAY.available()) relay = RELAY.host(PREFIX + code, {
      accept: () => alive() && mode === 'host',
      onConn: onConnection,
      onBack: () => { if (alive() && mode === 'host') sync(); },
      onReady: () => { relayUp = true; viaRelay(); }
    });
    setTimeout(() => { peerBad = true; viaRelay(); }, 6000);
    const openPeer = () => {
      if (typeof Peer === 'undefined') { peerBad = true; return viaRelay(); }
      const p = peer = new Peer(PREFIX + code);
      let opened = false, failed = false;
      p.on('open', () => { opened = true; ready(); });
      p.on('connection', c => { if (alive()) onConnection(c); });
      p.on('disconnected', () => setTimeout(() => {
        if (alive() && opened && p.disconnected && !p.destroyed) p.reconnect();
      }, 3000));
      p.on('error', e => {
        if (!alive() || opened || failed) return;
        failed = true;
        // Kode sudah dipakai room lain: ambil kode baru. Setelah muat ulang, itu sisa sambungan kita sendiri.
        if (e.type === 'unavailable-id' && !G) return void setTimeout(() => alive() && openRoom(), 300);
        peerBad = true;
        viaRelay();
        if (mode !== 'host' && e.type !== 'unavailable-id') wait('Server utama tidak bisa dihubungi, memakai jalur cadangan…');
        setTimeout(() => { if (alive()) { p.destroy(); openPeer(); } }, mode === 'host' && e.type !== 'unavailable-id' ? 15000 : 3000);
      });
    };
    openPeer();
  }
  function again(msg, fn) {
    closePeer();
    const my = session;
    wait(msg);
    setTimeout(() => my === session && fn(), 3000);
  }
  function reconnect(msg) { again(msg, join); }
  // Coba langsung antarbrowser dulu. Kalau gagal atau lambat, server cadangan ikut dicoba bersamaan
  // dan yang tersambung lebih dulu yang dipakai.
  function join() {
    if (noNetwork()) return;
    closePeer();
    const my = session, alive = () => my === session;
    let won = false, missing = false, started = false;
    if (mode !== 'guest') wait(`Masuk ke room ${code}…`);

    const take = c => {
      if (!alive() || won) return c.end ? c.end() : c.close();
      won = true;
      link = c;
      tries.forEach(x => { if (x !== c) x.end(); });
      if (c.relay && peer) { peer.destroy(); peer = null; }
      heard = Date.now();
      c.on('data', m => {
        if (!alive() || !m) return;
        heard = Date.now();
        if (m.t === 'ping') send(c, { t: 'pong' });
        else if (m.t === 'hist') { if (REC.merge(m.list) && document.getElementById('stats').open) fillStats(); }
        else if (m.t === 'chat') hear(m);
        else if (m.t === 'bye') { closePeer(); home(m.msg); }
        else if (m.t === 'sync') {
          mode = 'guest'; status = ''; seated = true;
          store.set('sessionStorage', 'guest', code);
          receive(m);
        }
      });
      c.on('close', () => { if (alive()) reconnect('Sambungan terputus, mencoba lagi…'); });
      send(c, { t: 'join', name: myName, token });
      sendHist(c);
    };
    const startRelays = () => {
      if (!alive() || won || started || !RELAY.available()) return;
      started = true;
      if (mode !== 'guest') wait(`Masuk ke room ${code} lewat jalur cadangan…`);
      for (let i = 0; i < RELAY.routes; i++) {
        const c = RELAY.guest(PREFIX + code, i, () => { if (alive() && link === c) send(c, { t: 'hi' }); });
        c.on('open', () => take(c));
        tries.push(c);
      }
    };
    const giveUp = () => {
      if (!alive() || won) return;
      if (missing && !seated) { closePeer(); return home(`Room ${code} tidak ditemukan. Periksa lagi kodenya.`); }
      reconnect(seated ? 'Menunggu room master kembali…' : 'Belum tersambung ke room master, mencoba lagi…');
    };
    setTimeout(startRelays, 3500);
    setTimeout(giveUp, 20000);
    if (typeof Peer === 'undefined') return startRelays();
    const p = peer = new Peer();
    p.on('open', () => {
      if (!alive() || won) return;
      const c = p.connect(PREFIX + code, { reliable: true });
      c.on('open', () => take(c));
      c.on('close', startRelays);
      c.on('error', startRelays);
    });
    p.on('error', e => {
      if (!alive() || won) return;
      // Room master mungkin hanya terbuka di server cadangan, jadi periksa di sana sebelum menyerah.
      if (e.type === 'peer-unavailable') { missing = true; setTimeout(giveUp, 8000); }
      startRelays();
    });
  }
  function home(msg = '') {
    clearTimeout(botTimer); clearTimeout(limitTimer); clearTimeout(resultTimer);
    FX.clear(); endChat();
    G = P = null; mode = 'home'; status = msg; seated = false; lastStep = -1;
    store.set('sessionStorage', 'room', null);
    store.set('sessionStorage', 'guest', null);
    render();
  }
  function leave() {
    counted = false; CATAT.batal();
    if (mode === 'guest') send(link, { t: 'leave' });
    for (const c of conns.values()) send(c, { t: 'bye', msg: 'Room master menutup room.' });
    const p = peer, r = relay, l = link;
    peer = relay = link = null; tries = []; conns.clear(); session++;
    setTimeout(() => { if (p) p.destroy(); if (r) r.end(); if (l && l.end) l.end(); }, 800); // beri waktu agar pesan terakhir terkirim
    home();
  }

  /* ---------- Chat ---------- */
  // Singlish: tulisan di tombol, ejaan untuk suara Inggris, Tionghoa, dan Indonesia, lalu kecepatan bicara
  const QUICK = [
    ['U can play or not?', { en: 'You can play or not?', zh: 'You can play or not 啊？', id: 'Yu ken plei o not?' }],
    ['Faster lah!', { en: 'Faster lah!', zh: 'Faster 啦！', id: 'Fasté la!' }],
    ['Walao eh, why like that?', { en: 'Wah lao eh, why like that?', zh: '哇佬欸，why like that 啊？', id: 'Walau é, wai laik det?' }],
    ['Wah, so lucky ah!', { en: 'Wah, so lucky ah!', zh: '哇，so lucky 啊！', id: 'Wah, so laki ah!' }],
    ['Thank you, boss!', { en: 'Thank you ah, boss!', zh: 'Thank you 啊，boss！', id: 'Tengkyu ah, bos!' }],
    ['Noob lah!', { en: 'Noob lah!', zh: 'Noob 啦！', id: 'Nub la!' }],
    ['So slow!', { en: 'So slow!', zh: 'So slow 啊！', id: 'So slou!' }],
    ['Cry lah!', { en: 'Cry lah!', zh: 'Cry 啦！', id: 'Krai la!' }],
    ['Too easy!', { en: 'Too easy!', zh: 'Too easy 啦！', id: 'Tu isi!' }],
    ['Sleeping ah?', { en: 'Sleeping ah?', zh: 'Sleeping 啊？', id: 'Sliping ah?' }],
    ['Wrong tile!', { en: 'Wrong tile!', zh: 'Wrong tile 啦！', id: 'Rong tail!' }],
    ['Scared ah?', { en: 'Scared ah?', zh: 'Scared 啊？', id: 'Skérd ah?' }],
    ['Bye bye!', { en: 'Bye bye!', zh: 'Bye bye 啦！', id: 'Bai bai!' }],
    ['Give up lah!', { en: 'Give up lah!', zh: 'Give up 啦！', id: 'Giv ap la!' }],
    ['Blind ah?', { en: 'Blind ah?', zh: 'Blind 啊？', id: 'Blaind ah?' }],
    ['Aiyo, so weak!', { en: 'Aiyo, so weak!', zh: '哎哟，so weak 啊！', id: 'Aiyo, so wik!' }],
    ['NYAKKKK', { en: 'Nyaaaak!', zh: 'Nyaaaak!', id: 'Nyaaak!' }, .7] // tampil paling atas
  ];
  const CHAT_MAX = 120;
  const chatBox = document.getElementById('chat'), chatLog = document.getElementById('chatLog'), chatText = document.getElementById('chatText'), bubbles = document.getElementById('bubbles');
  // Teriak nama: huruf vokal pertama dan terakhir dipanjangkan, misalnya Steven menjadi Steeeeeeveeeenn ahhhh.
  const calledName = name => String(name || '').replace(/^Bot /, '').trim() || 'Teman';
  function shoutName(name) {
    const s = calledName(name), at = [...s.matchAll(/[aiueo]/gi)].map(m => m.index), first = at[0], last = at[at.length - 1];
    const long = [...s.matchAll(/[\s\S]/gu)].map(({ 0: c, index: i }) => i === first ? c + c.toLowerCase().repeat(5) : i === last ? c + c.toLowerCase().repeat(3) : c).join('');
    return long.replace(/[b-df-hj-np-tv-z]$/i, c => c + c.toLowerCase().repeat(at.length ? 1 : 4)) + ' ahhhh';
  }
  const quickBox = document.getElementById('quick');
  let quickSeen = '';
  function fillQuick() {
    const btn = ([t], i) => `<button class="btn" data-do="quick" data-i="${i}">${esc(t)}</button>`, top = QUICK.length - 1;
    const html = btn(QUICK[top], top).replace('"btn"', '"btn top"') + (P ? [1, 2, 3].map(r => (P.me + r) % 4).map(i => `<button class="btn shout" data-do="shout" data-i="${i}">${esc(shoutName(P.seats[i].name))}</button>`).join('') : '')
      + QUICK.slice(0, top).map(btn).join('');
    if (html !== quickSeen) quickBox.innerHTML = quickSeen = html;
  }
  let unread = 0, chatAt = 0;
  const chatTimes = [[], [], [], []]; // batas kiriman per kursi, dijaga room master
  const chatLabel = () => 'Chat' + (unread ? ` (${unread})` : '');
  const chatBtn = k => `<button class="btn ghost chat ${unread ? 'unread' : ''}" data-do="chat" data-k="${k}">${chatLabel()}</button>`;
  // Perbarui tombolnya saja, tanpa menggambar ulang meja.
  function markChat() {
    for (const b of app.querySelectorAll('[data-do="chat"]')) { b.textContent = chatLabel(); b.classList.toggle('unread', unread > 0); }
  }
  function openChat(on) {
    chatBox.hidden = !on;
    if (on) fillQuick();
    if (on) { unread = 0; markChat(); bubbles.innerHTML = ''; chatLog.scrollTop = chatLog.scrollHeight; }
  }
  function endChat() { openChat(false); unread = 0; chatLog.innerHTML = bubbles.innerHTML = ''; chatText.value = ''; }
  function hostChat(seat, m) {
    const now = Date.now(), recent = chatTimes[seat] = chatTimes[seat].filter(t => now - t < 5000);
    const q = Number.isInteger(m.q) && QUICK[m.q] ? m.q : -1, to = q < 0 && Number.isInteger(m.to) && G.seats[m.to] && m.to !== seat ? m.to : -1;
    const text = q >= 0 ? '' : to >= 0 ? shoutName(G.seats[to].name) : String(m.text || '').trim().slice(0, CHAT_MAX);
    if ((q < 0 && !text) || recent.length >= 5) return;
    recent.push(now);
    const msg = { t: 'chat', from: seat, name: G.seats[seat].name, q, to, text };
    for (const c of conns.values()) send(c, msg);
    hear(msg);
  }
  function sendChat(m) {
    if (Date.now() - chatAt < 1200) { toast('Sabar, jangan spam'); return false; }
    if (mode === 'guest' && !(link && link.open)) { toast('Belum tersambung, coba lagi sebentar'); return false; }
    chatAt = Date.now();
    if (mode === 'host') hostChat(0, m); else send(link, { t: 'chat', ...m });
    return true;
  }
  function hear(m) {
    if (!P) return;
    const quick = QUICK[m.q], text = quick ? quick[0] : String(m.text || '').slice(0, CHAT_MAX), mine = m.from === P.me;
    if (!text) return;
    const li = document.createElement('li'), who = document.createElement('b');
    who.textContent = mine ? 'Anda' : String(m.name || 'Teman').slice(0, 14);
    li.append(who, ' ' + text);
    if (mine) li.className = 'mine';
    chatLog.append(li);
    while (chatLog.children.length > 60) chatLog.firstChild.remove();
    chatLog.scrollTop = chatLog.scrollHeight;
    if (chatBox.hidden) { if (!mine) { unread++; markChat(); } bubble(m.from, who.textContent, text); }
    if (quick) FX.chat(quick[1], quick[2]);
    else if (P.seats[m.to]) { const n = calledName(P.seats[m.to].name); FX.chat({ en: n + ', aaaah!', zh: n + '，啊啊啊！', id: n + ', aaaah!' }, .6); } // pelan, supaya namanya terdengar panjang
    else if (!mine) FX.play('chat');
  }
  // Balon di dekat kursi pengirim. Di ruang tunggu belum ada kursi di meja, jadi memakai pesan biasa.
  function bubble(seat, name, text) {
    const rel = (seat - P.me + 4) % 4, at = app.querySelector('.table .seat.s' + rel);
    if (!at) return toast(`${name}: ${text}`);
    const old = bubbles.querySelector(`[data-seat="${seat}"]`);
    if (old) old.remove();
    const el = document.createElement('div'), who = document.createElement('b');
    el.dataset.seat = seat; who.textContent = name;
    el.append(who, text);
    bubbles.append(el); place(el);
    setTimeout(() => el.remove(), 4500);
  }
  function place(el) {
    const rel = (el.dataset.seat - P.me + 4) % 4, at = app.querySelector('.table .seat.s' + rel);
    if (!at) return el.remove();
    const r = at.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + (rel ? (r.width - w) / 2 : 0))) + 'px';
    el.style.top = Math.max(8, Math.min(innerHeight - h - 8, rel ? r.bottom + 6 : r.top - h - 6)) + 'px';
  }
  addEventListener('resize', () => { for (const el of [...bubbles.children]) place(el); }); // keyboard HP menutup, atau layar diputar
  document.getElementById('chatForm').addEventListener('submit', e => {
    e.preventDefault();
    const text = chatText.value.trim();
    if (!text) return;
    // Kotaknya ditutup dulu seperti quick chat, supaya popup-nya terlihat di meja.
    openChat(false); chatText.blur();
    if (sendChat({ text })) chatText.value = ''; else { openChat(true); chatText.focus(); }
  });
  chatBox.addEventListener('keydown', e => { if (e.key === 'Escape') openChat(false); });

  /* ---------- Susunan ubin di tangan ---------- */
  // null berarti otomatis. Setelah digeser, isinya urutan ubin buatan pemain; hanya ada di browser ini.
  let manual = null, dropped = -1, freshMoved = false;
  let drag = null, skipClick = false;
  const shown = () => manual || P.v.hand;

  // Cocokkan susunan manual dengan tangan terbaru: buang yang sudah pergi, tambah yang baru di ujung.
  function reconcile(hand) {
    const want = MJ.count(hand), have = MJ.count(manual);
    const take = i => { have[manual[i]]--; manual.splice(i, 1); };
    if (dropped >= 0 && have[manual[dropped]] > want[manual[dropped]]) take(dropped);
    for (let i = manual.length - 1; i >= 0; i--) if (have[manual[i]] > want[manual[i]]) take(i);
    for (const t of hand) if (have[t] < want[t]) { manual.push(t); have[t]++; }
    dropped = -1;
  }
  const myTurn = () => !!(P && P.v && P.v.phase === 'discard' && P.v.turn === P.v.seat);
  function moveDrag(e) {
    const { el } = drag, box = el.parentNode;
    // Cukup jauh di atas tangan berarti ubin dibawa ke meja.
    drag.out = e.clientY < box.getBoundingClientRect().top - 50;
    box.closest('.table').classList.toggle('dropping', drag.out && myTurn());
    const over = !drag.out && [...box.children].find(b => {
      if (b === el) return false;
      const r = b.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (over) {
      // Yang dipindah ubin lain, supaya ubin yang sedang disentuh tidak lepas dari jari.
      if (el.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING) {
        for (let n; (n = el.nextElementSibling);) { box.insertBefore(n, el); if (n === over) break; }
      } else {
        for (let n; (n = el.previousElementSibling);) { el.after(n); if (n === over) break; }
      }
    }
    el.style.transform = 'none';
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${e.clientX - drag.dx - r.left}px, ${e.clientY - drag.dy - r.top}px) scale(1.06)`;
  }
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.on) return;
    pressAt = 0;
    skipClick = true; setTimeout(() => (skipClick = false), 50);
    const now = P && P.v ? shown() : [];
    // Tangan boleh bertambah ubin baru selama menggeser. Kalau berubah selain itu, batalkan geseran.
    const same = e.type === 'pointerup' && d.base.every((t, i) => now[i] === t);
    if (same && d.out) {
      if (myTurn()) { sel = +d.el.dataset.i; render(); return drop(); }
      toast('Belum giliran Anda');
    } else if (same) {
      const order = [...d.el.parentNode.children].map(b => +b.dataset.i);
      for (let i = order.length; i < now.length; i++) order.push(i);
      if (order.some((x, i) => x !== i)) {
        if (order[order.length - 1] !== now.length - 1) freshMoved = true;
        manual = order.map(i => now[i]);
        sel = sel < 0 ? -1 : order.indexOf(sel);
      }
    }
    render();
  }
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('.hand button');
    if (!el || drag || e.button || !P || !P.v || P.v.phase === 'end') return;
    const r = el.getBoundingClientRect();
    drag = { el, id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, base: shown().slice(), on: false };
  });
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      if (!drag.el.isConnected) { drag = null; return; }
      drag.on = true;
      drag.el.classList.add('drag');
    }
    moveDrag(e);
  });
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  /* ---------- Menerima keadaan terbaru ---------- */
  let resultTimer, picking = null, popKey = '';
  const expert = () => !!(P && P.opts.level);
  function receive(p) {
    const old = P && P.v, v = p.v;
    if (!old || !v || String(old.hand) !== String(v.hand)) sel = -1;
    if (v && v.phase !== 'end') hideResult = false;
    if (!old || !v || old.handNo !== v.handNo) manual = null;
    if (manual) reconcile(v.hand);
    if (!old || !v || old.step !== v.step) freshMoved = false;
    if (!old || !v || old.step !== v.step) picking = null;
    P = p;
    if (!chatBox.hidden) fillQuick();
    deadline = p.left ? Date.now() + p.left : 0;
    const who = i => (i === p.me ? 'Anda' : p.seats[i].name), total = x => x.discards.reduce((n, d) => n + d.length, 0);
    let called = false;
    const claim = old && old.phase === 'claim' ? old.said && old.said !== 'pass' ? old.said
      : !old.said && !expert() && (old.opts.find(o => o.a === 'pung' || o.a === 'chow') || {}).a : null;
    const beaten = (i, by) => { if (claim && i !== p.me) toast(`${{ chow: 'Chow', pung: 'Pong', kong: 'Kong', win: 'Menang' }[claim]} Anda didahului: ${by} ${p.seats[i].name}`); };
    if (!v || v.phase !== 'end') clearTimeout(resultTimer);
    if (old && v && old.step !== v.step && old.handNo === v.handNo) {
      for (let i = 0; i < 4; i++) {
        const a = old.melds[i], b = v.melds[i];
        const m = b.find((x, j) => !a[j] || a[j].k !== x.k);
        if (m) { called = true; beaten(i, { chow: 'chow', pung: 'pong', kong: 'kong' }[m.k]); FX.call({ chow: 'chow', pung: 'pong', kong: 'kong' }[m.k], who(i), meldTiles(m)); }
      }
      if (v.phase === 'end') {
        const r = v.result;
        if (r.winner === null) FX.play('seri');
        else {
          // Efek menang dulu, baru papan hasil.
          beaten(r.winner, 'kemenangan');
          FX.win(who(r.winner), r.hand, 3600);
          hideResult = true;
          resultTimer = setTimeout(() => { hideResult = false; render(); }, 3400);
        }
      } else if (total(v) > total(old)) FX.play('discard');
    }
    if (v && v.phase !== 'end' && (!old || old.handNo !== v.handNo || old.phase === 'end')) { FX.clear(); FX.play('shuffle'); }
    else if (v && v.opts.length && old.step !== v.step && !called) {
      // Di Expert tidak ada bunyi "bisa diambil"; hanya bunyi saat giliran mengambil ubin.
      if (!expert() || v.phase !== 'claim') FX.play(v.phase === 'claim' ? 'claim' : 'turn');
      else if (iDraw(v)) FX.play('turn');
    }
    render();
  }

  /* ---------- Tampilan ---------- */
  let pressAt = 0, stale = false, shownStep = -1, releaseTimer;
  const release = () => { pressAt = 0; if (stale) render(); };
  document.addEventListener('pointerdown', e => { clearTimeout(releaseTimer); if (e.target.closest('[data-do]')) pressAt = Date.now(); }, true);
  // Klik datang sedikit setelah jari diangkat.
  document.addEventListener('pointerup', () => { if (pressAt) releaseTimer = setTimeout(release, 120); }, true);
  document.addEventListener('pointercancel', release, true);
  // Tombol yang ditekan milik keadaan yang sudah lewat?
  function late() {
    if (P && P.v && shownStep === P.v.step) return false;
    toast('Telat sedikit, permainan sudah lanjut');
    render();
    return true;
  }
  // Statistik: satu permainan dimulai saat meja pertama muncul dan selesai saat semua ronde habis.
  let counted = false;
  function count() {
    const v = P && P.v; if (!v) return;
    if (v.over) { if (counted) { counted = false; const top = Math.max(...v.scores); CATAT.selesai({ hasil: v.scores[P.me] === top ? 'menang' : 'kalah' }); } }
    else if (!counted) { counted = true; CATAT.mulai({ cara: P.solo ? 'bot' : 'room', peran: P.solo ? undefined : mode === 'host' ? 'pembuat' : 'tamu', pemain: P.seats.filter(s => s.human).length }); }
  }
  function render() {
    count();
    FX.music(!!(P && P.v && P.v.phase !== 'end' && (mode === 'host' || mode === 'guest')));
    // Jangan ganti tombol yang sedang ditekan, karena tekanannya akan hilang. Gambar ulang setelah dilepas.
    if (Date.now() - pressAt < 1500) { stale = true; return; }
    stale = false;
    if (drag && drag.on) return; // tunggu sampai ubin dilepas
    const key = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    shownStep = P && P.v ? P.v.step : -1;
    app.innerHTML = (mode === 'host' || mode === 'guest') && P ? (P.v ? tableHTML() : lobbyHTML()) : homeHTML();
    if (key) { const el = app.querySelector(`[data-k="${key}"]`); if (el) el.focus({ preventScroll: true }); }
    tick();
  }
  const poster = () => `<div class="poster"><div class="fan">${[31, 9, 22, 4, 32].map((t, i) => TILE.svg(t).replace('<svg', `<svg style="--i:${i}"`)).join('')}</div>${TILE.chicken()}</div>`;

  function homeHTML() {
    const busy = mode === 'wait';
    return `<div class="home">${poster()}<section class="panel">
      <h1>Mahjong Chicken Hand</h1>
      <p>Main bersama teman, 1 sampai 4 orang. Kursi kosong diisi bot.</p>
      <label for="name">Nama Anda<input id="name" maxlength="14" autocomplete="nickname" value="${esc(myName)}" ${busy ? 'disabled' : ''}></label>
      ${busy ? '' : `<div class="join"><label for="code">Kode room<input id="code" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="5 digit" value="${esc(typed)}"></label>
        <button class="btn main" data-do="join" data-k="join">Masuk room</button></div>`}
      <div class="row">${busy ? '<button class="btn ghost" data-do="cancel" data-k="cancel">Batal</button>'
        : `<button class="btn" data-do="create" data-k="create">Buat room baru</button>
           <button class="btn ghost" data-do="solo" data-k="solo">Main sendiri</button>
           <button class="btn ghost" data-do="stats" data-k="stats">Leaderboard</button>
           <button class="btn ghost" data-do="rules" data-k="rules">Cara main</button>
           <a class="btn ghost" href="../game/" data-k="lain">Game lain</a>`}</div>
      <p role="status">${esc(status)}</p></section></div>`;
  }
  function lobbyHTML() {
    const host = mode === 'host', n = P.seats.filter(s => s.human).length;
    const pick = (id, label, value, list) => `<label for="${id}">${label}<select id="${id}" data-k="${id}" ${host ? '' : 'disabled'}>${list.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    return `<div class="home lobby">${poster()}<section class="panel">
      <h1>${P.solo ? 'Main sendiri' : `Room <span class="code">${esc(P.code)}</span>`}</h1>
      <p>${P.solo ? 'Anda melawan 3 bot. Hasilnya tidak dicatat di leaderboard.' : host ? 'Anda room master. Bagikan kode ini ke teman, dan biarkan halaman ini tetap terbuka karena permainan berjalan di browser Anda.' : 'Anda sudah masuk. Room master akan memulai permainan.'}</p>
      <ul class="seats">${P.seats.map((s, i) => `<li class="${s.human ? '' : 'bot'}"><span class="wind cjk">${WIND_CJK[i]}</span><b>${esc(s.name)}${i === P.me ? ' (Anda)' : ''}${i || P.solo ? '' : '<small>Room master</small>'}</b>${
        host && i && s.human ? `<button class="btn ghost" data-do="kick" data-i="${i}">Keluarkan</button>` : ''}</li>`).join('')}</ul>
      ${pick('level', 'Petunjuk game', P.opts.level || 0, [[0, 'Easy, dengan petunjuk'], [1, 'Expert, tanpa petunjuk']])}
      <p class="about">${P.opts.level ? 'Expert: game tidak memberi tahu apa pun. Anda sendiri yang harus sadar bisa chow, pong, kong, atau menang.' : 'Easy: game memberi tahu saat Anda bisa chow, pong, kong, atau menang.'}</p>
      ${pick('bot', 'Kemampuan bot', botLevel(P.opts.bot), BOTS)}
      <p class="about">${{ easy: 'Easy: seperti pemula, sering salah buang dan asal mengambil.', medium: 'Medium: cepat jadi, tetapi tidak mengejar faan besar.', hard: 'Hard: menimbang faan, peluang, dan bahaya ubin yang dibuang.' }[botLevel(P.opts.bot)]}</p>
      <div class="row">${pick('rounds', 'Panjang permainan', P.opts.rounds, [[1, '1 ronde'], [2, '2 ronde'], [4, '4 ronde']])}
        ${pick('limit', 'Batas waktu giliran', P.opts.limit, [[15, '15 detik'], [30, '30 detik'], [60, '60 detik'], [0, 'Tanpa batas']])}</div>
      <div class="row">${host ? `<button class="btn main" data-do="start" data-k="start">Mulai${P.solo ? '' : `: ${n} orang, ${4 - n} bot`}</button>${P.solo ? '' : '<button class="btn" data-do="copy" data-k="copy">Salin undangan</button>'}` : ''}
        ${P.solo ? '' : chatBtn('chat')}
        <button class="btn ghost" data-do="stats" data-k="stats">Leaderboard</button>
        <button class="btn ghost" data-do="leave" data-k="leave">Keluar</button></div></section></div>`;
  }

  const meldTiles = m => (m.k === 'chow' ? [m.t, m.t + 1, m.t + 2] : Array(m.k === 'kong' ? 4 : 3).fill(m.t));
  const meldHTML = m => {
    return `<div class="meld">${meldTiles(m).map((t, i) => TILE.svg(m.closed && (i === 0 || i === 3) ? -1 : t)).join('')}</div>`;
  };
  function seatHTML(i, rel) {
    const v = P.v, s = P.seats[i], w = (i - v.dealer + 4) % 4;
    const now = v.phase === 'discard' && v.turn === i;
    const note = !s.human ? '' : s.on ? '' : ', digantikan bot';
    return `<div class="seat s${rel} ${now ? 'now' : ''}"><div class="who"><span class="wind cjk ${w ? '' : 'dealer'}" title="${WINDS[w]}${w ? '' : ', bandar'}">${WIND_CJK[w]}</span>
      <span><b>${esc(s.name)}</b><small>${v.scores[i]} poin${note}</small></span></div>
      ${rel ? `<div class="backs" aria-label="${v.counts[i]} ubin di tangan">${TILE.svg(-1).repeat(v.counts[i])}</div>` : manual && v.phase !== 'end' ? '<button class="btn ghost" data-do="sort" data-k="sort">Urutkan</button>' : ''}
      ${rel ? '' : chatBtn('chat')}<div class="melds">${v.melds[i].map(meldHTML).join('')}</div></div>`;
  }
  function waitsHTML(v) {
    let h = shown();
    if (h.length % 3 === 2) { if (sel < 0) return ''; h = h.filter((_, i) => i !== sel); }
    const w = MJ.waits(h);
    if (!w.length) return '';
    const seen = MJ.seenCounts(v);
    return (v.hand.length % 3 === 2 ? 'Setelah dibuang, menunggu:' : 'Tangan siap, menunggu:') + w.map(t => `<span>${TILE.svg(t)} sisa ${Math.max(0, 4 - seen[t])}</span>`).join('');
  }
  function actsHTML(v) {
    const label = { win: 'Menang', pung: 'Pong', kong: 'Kong', chow: 'Chow', pass: 'Lewati' };
    const btns = v.opts.map((o, i) => {
      if (o.a === 'discard') return '';
      const tiles = o.a === 'chow' ? [o.t, o.t + 1, o.t + 2] : o.a === 'kong' ? [o.t] : [];
      return `<button class="btn ${o.a === 'win' ? 'win' : o.a === 'pass' ? 'ghost' : 'main'}" data-do="opt" data-i="${i}" data-k="opt${i}">${label[o.a]}${tiles.map(t => TILE.svg(t)).join('')}</button>`;
    }).join('');
    const mine = v.phase === 'discard' && v.turn === v.seat;
    let say = '', sub = '';
    if (mine) { say = 'Giliran Anda'; sub = sel < 0 ? 'Ketuk ubin, atau seret ke meja untuk membuang' : TILE.name(shown()[sel]) + ': ketuk lagi untuk membuang'; }
    else if (v.phase === 'claim' && v.opts.length) { say = v.last.rob ? 'Rebut kong ini?' : `Ambil ${TILE.name(v.last.t)}?`; sub = masih() && P.opts.limit ? 'Masih bisa diambil' : 'Dari ' + esc(P.seats[v.last.from].name); }
    else if (v.phase === 'claim') say = waiting(v);
    else if (v.phase === 'discard') say = `Giliran ${esc(P.seats[v.turn].name)}`;
    return `<div class="say">${say} <span id="time"></span><small>${sub}</small></div>${btns}${mine ? `<button class="btn main" data-do="drop" data-k="drop" ${sel < 0 ? 'disabled' : ''}>Buang</button>` : ''}`;
  }
  /* ---------- Mode Expert ---------- */
  const ASK = ['pass', 'chow', 'pung', 'kong', 'win'];
  const SAID = { chow: 'Chow dicatat, pong pemain lain didahulukan', pung: 'Pong dicatat, menunggu pemain lain', kong: 'Kong dicatat, menunggu pemain lain', win: 'Menang dicatat, menunggu pemain lain' };
  // Waktu minimal sudah habis, tetapi pemain berikutnya belum mengambil ubin.
  const masih = () => !!P.longgar && Date.now() >= deadline;
  const waiting = v => SAID[v.said] || 'Menunggu pemain lain';
  const iDraw = v => v.phase === 'claim' && !v.last.rob && (v.last.from + 1) % 4 === v.seat;
  const MOCK = {
    chow: ['Chow dari mana? Itu ubin apa coba, dilihat dulu!', 'Mau chow? Mimpi dulu sana!', 'Tidak bisa chow! Hitung 1, 2, 3 dulu yang benar.', 'Petok petok! Belum nyambung itu ubinnya.'],
    left: ['Chow cuma boleh dari pemain di kiri. Baca aturan dulu, bos!', 'Itu bukan buangan dari kiri. Jangan serakah!'],
    pung: ['Pong apaan? Ubin kembarnya mana?', 'Tidak bisa pong! Matanya dibuka dulu.', 'Pong pong pala lu peyang! Tidak ada pasangannya.', 'Pong halu! Coba cek lagi tangannya.'],
    kong: ['Kong? Kingkong kali! Ubinnya kurang.', 'Tidak bisa kong! Berhitung sampai 4 dulu.', 'Kong kosong! Tidak ada empat kembar di situ.'],
    win: ['Menang? Halu tingkat dewa!', 'Belum menang, jangan geer!', 'Ayam pun tahu itu belum jadi.', 'Sabar, belum waktunya pesta.'],
    early: ['Belum ada yang bisa diambil. Sabar dikit!', 'Buru-buru amat, ngejar angkot?', 'Tunggu ada yang buang dulu, baru teriak.'],
    late: ['Sudah ambil ubin, masa mau rebut lagi? Buang satu dulu!', 'Telat! Sekarang waktunya buang ubin.'],
    again: ['Sudah ambil, mau nambah lagi? Ini bukan prasmanan!', 'Ubinmu sudah cukup. Buang satu dulu!']
  };
  const mock = k => FX.mock(MOCK[k][Math.floor(Math.random() * MOCK[k].length)]);
  function expertHTML(v) {
    const open = v.phase === 'claim' && v.opts.length > 0, mine = myTurn();
    if (picking) {
      const list = v.opts.map((o, i) => [o, i]).filter(([o]) => o.a === picking);
      return `<div class="say">${picking === 'chow' ? 'Chow yang mana?' : 'Kong yang mana?'} <span id="time"></span></div>${list.map(([o, i]) =>
        `<button class="btn main" data-do="opt" data-i="${i}" data-k="opt${i}">${(picking === 'chow' ? [o.t, o.t + 1, o.t + 2] : [o.t]).map(t => TILE.svg(t)).join('')}</button>`).join('')}<button class="btn ghost" data-do="unpick" data-k="unpick">Batal</button>`;
    }
    let say = `Giliran ${esc(P.seats[v.turn].name)}`, sub = '';
    if (mine) { say = 'Giliran Anda'; sub = sel < 0 ? 'Ketuk ubin, atau seret ke meja untuk membuang' : TILE.name(shown()[sel]) + ': ketuk lagi untuk membuang'; }
    else if (v.phase === 'claim') {
      const who = v.last.from === v.seat ? 'Anda' : esc(P.seats[v.last.from].name);
      say = `${who} ${v.last.rob ? 'mau kong' : 'membuang'} ${TILE.name(v.last.t)}`;
      sub = !open ? waiting(v) : iDraw(v) ? 'Giliran Anda mengambil ubin' : v.last.rob ? 'Diam saja, atau rebut?' : masih() ? 'Masih bisa direbut, menunggu ' + esc(P.seats[(v.last.from + 1) % 4].name) : !deadline ? 'Kesempatan terakhir!' : 'Mau direbut?';
    }
    const label = [open && !iDraw(v) ? 'Lewati' : 'Ambil ubin', 'Chow', 'Pong', 'Kong', 'Menang'];
    return `<div class="say">${say} <span id="time"></span><small>${sub}</small></div>${mine ? `<button class="btn main" data-do="drop" data-k="drop" ${sel < 0 ? 'disabled' : ''}>Buang</button>` : ''}
      <div class="asks">${label.map((t, i) => `<button class="btn a${i}" data-do="ask" data-i="${i}" data-k="ask${i}">${t}</button>`).join('')}</div>`;
  }
  function ask(i) {
    if (late()) return;
    const v = P.v, k = ASK[i], open = v.phase === 'claim' && v.opts.length > 0, mine = myTurn();
    if (!open && !mine) return v.phase === 'claim' ? toast(waiting(v)) : mock('early');
    if (k === 'pass') return open ? play({ a: 'pass' }) : mock('again');
    const list = v.opts.filter(o => o.a === k);
    if (list.length === 1) return play(list[0]);
    if (list.length) { picking = k; return render(); }
    if (mine && (k === 'chow' || k === 'pung')) return mock('late');
    mock(k === 'chow' && !iDraw(v) ? 'left' : k);
  }

  const SOUND = { musik: 'Musik', efek: 'Efek', senyap: 'Senyap' };
  function tableHTML() {
    // Ubin yang baru dibuang tampil besar di depan pembuangnya sampai ada buangan berikutnya.
    const hot = P.v.last && !P.v.last.rob && P.v.phase !== 'end' ? P.v.last.from : -1;
    const key = hot < 0 ? '' : `${P.v.handNo}-${hot}-${P.v.discards[hot].length}`, pop = key !== popKey;
    popKey = key;
    const v = P.v, me = v.seat, mine = v.phase === 'discard' && v.turn === me;
    const fresh = v.drawn !== null && !freshMoved ? v.hand.length - 1 : -1;
    return `<div class="table"><header class="bar"><p><span class="wide">Ronde </span>${WINDS[v.round]}, tangan ${v.handNo}${P.solo ? '' : `<small>Room ${esc(P.code)}${expert() ? ', Expert' : ''}</small>`}${P.solo && expert() ? '<small>Expert</small>' : ''}</p>
        <button class="btn ghost" data-do="stats" data-k="stats">Skor</button>
        <button class="btn ghost" data-do="rules" data-k="rules">Aturan</button>
        <button class="btn ghost" data-do="sound" data-k="sound" aria-label="Ganti suara, sekarang ${SOUND[FX.mode]}">${SOUND[FX.mode]}</button>
        <button class="btn ghost" data-do="leave" data-k="leave">Keluar</button></header>
      <div class="play">${[2, 3, 1].map(r => seatHTML((me + r) % 4, r)).join('')}
        <div class="mid">${[0, 1, 2, 3].map(r => {
          const i = (me + r) % 4, d = v.discards[i];
          return `<div class="pool p${r}">${d.map((t, k) => TILE.svg(t, i === hot && k === d.length - 1 ? 'hot' + (pop ? ' pop' : '') : '')).join('')}</div>`;
        }).join('')}<div class="info"><strong>${v.wall}</strong>ubin tersisa</div></div></div>
      <section class="me">${seatHTML(me, 0)}
        <div class="waits">${v.phase === 'end' || expert() ? '' : waitsHTML(v)}</div>
        <div class="acts">${v.phase === 'end' ? '<div class="say">Tangan selesai</div><button class="btn main" data-do="show" data-k="show">Lihat hasil</button>' : expert() ? expertHTML(v) : actsHTML(v)}</div>
        <div class="hand ${mine ? 'mine' : ''}">${shown().map((t, i) => `<button data-do="tile" data-i="${i}" data-k="h${i}" class="${i === sel ? 'sel' : ''} ${i === fresh ? 'new' : ''}">${TILE.svg(t)}</button>`).join('')}</div>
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
        <button class="btn ghost" data-do="stats" data-k="stats2">Leaderboard</button>${chatBtn('chat2')}<button class="btn ghost" data-do="hide" data-k="hide">Lihat meja</button></div></div></div>`;
  }
  let statsState = '';
  function syncStats() { if (!PUSAT.on) return; statsState = 'muat'; PUSAT.sync('mj-history', REC.all, REC.merge).then(s => { statsState = s; fillStats(); }); }
  function fillStats() {
    const list = REC.all(), top = REC.leaderboard(list), wins = list.filter(r => r.win >= 0).slice(-50).reverse();
    const when = t => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const who = (r, i) => esc(r.names[i]) + (r.human[i] ? '' : ' (bot)');
    document.getElementById('statsBody').innerHTML = `<h2>Leaderboard</h2>` + (top.length ? `<table class="num"><thead><tr><th>Pemain</th><th>Poin</th><th>Menang</th><th>Faan terbaik</th></tr></thead><tbody>${
      top.map((p, i) => `<tr><td>${i + 1}. ${esc(p.name)}</td><td>${p.points > 0 ? '+' : ''}${p.points}</td><td>${p.wins} dari ${p.hands}</td><td>${p.best === null ? '-' : p.best}</td></tr>`).join('')}</tbody></table>
      <h3>Riwayat menang</h3>${wins.length ? `<ol class="hist">${wins.map(r => `<li><div><b>${who(r, r.win)}</b> +${r.pay[r.win]} poin, ${r.faan} faan</div>
        <small>${esc(r.note)}. ${r.from < 0 ? 'Ambil sendiri' : 'Dari ' + who(r, r.from)}, ${when(r.at)}</small></li>`).join('')}</ol>` : '<p>Belum ada yang menang.</p>'}`
      : '<p>Belum ada catatan. Hasil setiap tangan di room muncul di sini.</p>') + '<p><small>Main sendiri tidak dicatat. Pakai nama yang sama setiap bermain agar poin Anda terkumpul. ' + PUSAT.note(statsState) + '</small></p>';
  }
  let ticked = 0;
  function tick() {
    const el = document.getElementById('time'), left = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0;
    if (el) el.textContent = deadline && (left || !(P && P.longgar)) ? `(${left} dtk)` : '';
    if (ticked && !left && P && P.longgar) { ticked = 0; render(); }
    if (stale && Date.now() - pressAt >= 1500) render();
    if (left !== ticked && left > 0 && left <= 5 && P && P.v && P.v.opts.length && !(expert() && P.v.phase === 'claim')) FX.play('tick');
    ticked = left;
  }
  setInterval(tick, 500);

  /* ---------- Tombol ---------- */
  function play(a) {
    const m = { t: 'act', a, step: P.v.step };
    if (mode === 'host') hostDo(0, m); else send(link, m);
  }
  function drop() { if (sel >= 0) { dropped = sel; play({ a: 'discard', t: shown()[sel] }); } }
  function readName() {
    const el = document.getElementById('name');
    myName = el.value.trim().slice(0, 14);
    if (!myName) { status = 'Isi nama dulu.'; render(); document.getElementById('name').focus(); return false; }
    store.set('localStorage', 'name', myName);
    return true;
  }
  const DO = {
    create() { if (readName()) { G = null; openRoom(); } },
    join() {
      if (!readName()) return;
      if (!isCode(typed)) { status = 'Kode room terdiri dari 5 angka.'; render(); return document.getElementById('code').focus(); }
      code = typed; seated = false;
      join();
    },
    solo() { if (!readName()) return; closePeer(); code = ''; newRoom(true); mode = 'host'; sync(); },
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
    start() { G.s = MJ.newMatch(G.opts.rounds, !!G.opts.level); sync(); },
    next() { if (G.s.over) G.s.id = newId(); if (MJ.next(G.s)) sync(); },
    stats() { syncStats(); fillStats(); document.getElementById('stats').showModal(); },
    kick(i) {
      const c = conns.get(i);
      conns.delete(i); G.seats[i] = botSeat(i);
      send(c, { t: 'bye', msg: 'Anda dikeluarkan dari room.' });
      if (c) setTimeout(() => c.close(), 500);
      sync();
    },
    copy() {
      const url = `${location.href.split('#')[0]}#${code}`;
      navigator.clipboard.writeText(`Ayo main mahjong! Kode room: ${code}\n${url}`).then(() => toast('Kode dan tautan disalin'), () => toast(url));
    },
    sound() {
      store.set('localStorage', 'sound', FX.next());
      toast({ musik: 'Musik dan efek suara menyala', efek: 'Efek suara saja', senyap: 'Semua suara mati' }[FX.mode]);
      render(); FX.play('turn');
    },
    chat() { openChat(chatBox.hidden); },
    closeChat() { openChat(false); },
    shout(i) { openChat(false); if (!sendChat({ to: i, text: shoutName(P.seats[i].name) })) openChat(true); },
    quick(i) { openChat(false); if (!sendChat({ q: i })) openChat(true); },
    sort() { manual = null; sel = -1; render(); },
    tile(i) { if (shownStep !== P.v.step) return render(); if (P.v.phase !== 'discard' || P.v.turn !== P.v.seat) return; if (sel === i) drop(); else { sel = i; render(); } },
    drop,
    opt(i) { if (!late() && P.v.opts[i]) play(P.v.opts[i]); },
    ask,
    unpick() { picking = null; render(); },
    hide() { hideResult = true; render(); },
    show() { clearTimeout(resultTimer); FX.clear(); hideResult = false; render(); }
  };
  document.addEventListener('click', e => {
    if (skipClick) { skipClick = false; return; }
    const b = e.target.closest('[data-do]');
    pressAt = 0;
    if (b && !b.disabled) DO[b.dataset.do](+b.dataset.i);
    if (stale) render();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'code') DO.join(); });
  document.addEventListener('input', e => {
    if (e.target.id === 'code') typed = e.target.value = e.target.value.replace(/\D/g, '').slice(0, 5);
    if (e.target.id === 'name') myName = e.target.value;
  });
  // Tautan undangan membawa kode setelah tanda #.
  const fromLink = () => { const c = location.hash.slice(1); if (isCode(c)) typed = c; };
  window.addEventListener('hashchange', () => { fromLink(); if (mode === 'home') render(); });
  fromLink();
  document.addEventListener('change', e => {
    if (mode === 'host' && G && !G.s && ['rounds', 'limit', 'level', 'bot'].includes(e.target.id)) {
      if (e.target.id === 'bot') { G.opts.bot = botLevel(e.target.value); store.set('localStorage', 'bot', G.opts.bot); return sync(); }
      G.opts[e.target.id] = +e.target.value;
      if (e.target.id === 'level') store.set('localStorage', 'level', G.opts.level);
      sync();
    }
  });

  /* ---------- Lanjutkan setelah halaman dimuat ulang ---------- */
  const saved = store.get('sessionStorage', 'room');
  const wasIn = store.get('sessionStorage', 'guest');
  if (saved && saved.seats && (saved.solo || isCode(saved.code))) {
    G = saved;
    G.seats.forEach((s, i) => { if (i && s.human) { if (G.s) s.on = false; else G.seats[i] = botSeat(i); } });
    if (G.solo) { mode = 'host'; sync(); } else openRoom();
  } else if (isCode(wasIn) && myName) { code = wasIn; seated = true; join(); }
  else render();
}
