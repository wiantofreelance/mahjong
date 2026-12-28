/* Jalur cadangan untuk pemain yang jaringannya tidak bisa tersambung langsung, misalnya data seluler.
   Pesan lewat server MQTT umum lewat WebSocket. Isinya dienkripsi dengan kunci yang dibuat
   ulang untuk tiap pemain, jadi server itu dan orang lain yang memakainya tidak bisa membacanya. */
(function (root) {
  'use strict';
  const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
  const available = () => typeof root.mqtt !== 'undefined' && !!(root.crypto && root.crypto.subtle);
  const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

  function toText(buf) {
    const b = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  }
  const toBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function newKeys() {
    const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveKey']);
    return { priv: pair.privateKey, pub: toText(await crypto.subtle.exportKey('raw', pair.publicKey)) };
  }
  async function sharedKey(priv, theirs) {
    const pub = await crypto.subtle.importKey('raw', toBytes(theirs), CURVE, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const client = i => root.mqtt.connect(BROKERS[i], { clientId: 'mj' + randomId().slice(0, 18), reconnectPeriod: 3000, connectTimeout: 8000, keepalive: 30 });

  // Dipakai seperti koneksi PeerJS: open, send, on, close.
  class Conn {
    constructor(publish) {
      Object.assign(this, { publish, open: false, relay: true, key: null, fns: {}, out: Promise.resolve(), inn: Promise.resolve() });
    }
    on(e, fn) { (this.fns[e] = this.fns[e] || []).push(fn); }
    emit(e, x) { (this.fns[e] || []).forEach(fn => fn(x)); }
    send(m) { // berantai supaya urutan pesan tetap
      this.out = this.out.then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify(m)));
        this.publish({ n: toText(iv), d: toText(d) });
      }).catch(e => console.warn('Gagal mengirim lewat jalur cadangan', e));
    }
    take(p) {
      this.inn = this.inn.then(async () => {
        const d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBytes(p.n) }, this.key, toBytes(p.d));
        if (this.open) this.emit('data', JSON.parse(new TextDecoder().decode(d)));
      }).catch(() => { /* bukan pesan yang sah untuk kita */ });
    }
    close() { if (!this.open) return; this.open = false; this.emit('close'); }
  }
  const parse = buf => { try { const p = JSON.parse(buf.toString()); return p && typeof p === 'object' ? p : null; } catch { return null; } };

  // Room master mendengarkan di semua server, jadi pemain boleh memakai yang mana saja.
  function host(base, { accept, onConn, onBack, onReady }) {
    const clients = BROKERS.map((_, i) => {
      const c = client(i), conns = new Map();
      let first = true;
      c.on('connect', () => {
        c.subscribe(base + '/h', e => { if (!e) onReady(); });
        if (first) c.publish(base + '/all', '{"x":1}'); // pemain dari sebelum muat ulang harus menyambung lagi
        else onBack();
        first = false;
      });
      c.on('error', () => { /* mencoba lagi sendiri */ });
      c.on('message', async (_topic, buf) => {
        const p = parse(buf);
        if (!p || typeof p.g !== 'string' || !/^[0-9a-f]{24}$/.test(p.g)) return;
        const reply = m => c.publish(`${base}/g/${p.g}`, JSON.stringify(m));
        const old = conns.get(p.g);
        if (p.d) return old && old.open ? old.take(p) : reply({ x: 1 });
        if (typeof p.k !== 'string' || !accept()) return;
        if (old) return old.pub && reply({ k: old.pub });
        const conn = new Conn(reply);
        conns.set(p.g, conn);
        try {
          const keys = await newKeys();
          conn.key = await sharedKey(keys.priv, p.k);
          conn.pub = keys.pub;
        } catch { conns.delete(p.g); return; }
        conn.open = true;
        conn.on('close', () => conns.delete(p.g));
        onConn(conn);
        reply({ k: conn.pub });
      });
      return c;
    });
    return { end() { clients.forEach(c => c.end(true)); } };
  }

  function guest(base, i, onBack) {
    const g = randomId(), c = client(i);
    const conn = new Conn(m => c.publish(base + '/h', JSON.stringify({ g, ...m })));
    let keys = null, busy = false, timer = null;
    const hello = () => { if (!conn.key && keys && c.connected) c.publish(base + '/h', JSON.stringify({ g, k: keys.pub })); };
    newKeys().then(k => { keys = k; hello(); });
    c.on('connect', () => {
      c.subscribe([`${base}/g/${g}`, base + '/all'], () => { conn.open ? onBack() : hello(); });
    });
    c.on('error', () => { /* mencoba lagi sendiri */ });
    timer = setInterval(hello, 2000);
    c.on('message', async (_topic, buf) => {
      const p = parse(buf);
      if (!p) return;
      if (p.x) return conn.close();
      if (p.d) return conn.take(p);
      if (typeof p.k !== 'string' || conn.key || busy || !keys) return;
      busy = true;
      try { conn.key = await sharedKey(keys.priv, p.k); } catch { busy = false; return; }
      clearInterval(timer);
      conn.open = true;
      conn.emit('open');
    });
    conn.end = () => { clearInterval(timer); conn.open = false; c.end(true); };
    return conn;
  }
  root.RELAY = { available, host, guest, routes: BROKERS.length };
})(globalThis);
