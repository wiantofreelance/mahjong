/* Suara dan efek besar di tengah layar. Semua suara dibuat langsung oleh browser, tanpa file audio. */
const FX = (() => {
  const MODES = ['musik', 'efek', 'senyap'];
  let mode = 'musik', touched = false, ctx = null, master = null, noise = null;

  function ready() {
    if (mode === 'senyap' || !touched) return false;
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createDynamicsCompressor();
        master.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') ctx.resume();
      return ctx.state === 'running';
    } catch { return false; }
  }
  // Browser baru mengizinkan suara setelah layar disentuh.
  // iPhone juga baru mengizinkan suara bicara setelah satu ucapan dimulai oleh sentuhan.
  let voiceOpen = false;
  for (const e of ['pointerup', 'keydown']) document.addEventListener(e, () => {
    touched = true; ready();
    if (voiceOpen || !('speechSynthesis' in window)) return;
    voiceOpen = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* tidak ada suara bicara */ }
  }, true);

  function env(vol, at, len) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + .008);
    g.gain.exponentialRampToValueAtTime(.0001, at + len);
    g.connect(master);
    return g;
  }
  function tone(freq, { at = 0, len = .2, vol = .15, type = 'triangle', to = freq } = {}) {
    const t = ctx.currentTime + at, o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    o.connect(env(vol, t, len));
    o.start(t); o.stop(t + len + .02);
  }
  function hiss(freq, { at = 0, len = .05, vol = .3, q = 1.2 } = {}) {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(env(vol, t, len));
    s.start(t, Math.random() * .5); s.stop(t + len + .02);
  }
  const clack = (at = 0, vol = .5) => {
    hiss(2600, { at, len: .045, vol });
    tone(900, { at, len: .05, vol: vol * .4, to: 420 });
    tone(190, { at, len: .09, vol: vol * .5, type: 'sine', to: 110 });
  };
  const drum = (at = 0, vol = .6) => { tone(150, { at, len: .4, vol, type: 'sine', to: 48 }); hiss(300, { at, len: .12, vol: vol * .5 }); };
  const gong = (at = 0, vol = .16) => [196, 293, 411, 587, 742].forEach((f, i) => tone(f, { at, len: 2.2 - i * .3, vol: vol / (1 + i * .5), type: 'sine', to: f * .985 }));

  const SOUNDS = {
    discard: () => clack(),
    turn: () => { tone(784, { len: .16, vol: .13 }); tone(1046, { at: .11, len: .26, vol: .13 }); },
    claim: () => { tone(988, { len: .1, vol: .13, type: 'square' }); tone(988, { at: .14, len: .14, vol: .13, type: 'square' }); },
    tick: () => tone(1200, { len: .05, vol: .09, type: 'square' }),
    shuffle: () => { for (let i = 0; i < 16; i++) clack(i * .06 + Math.random() * .04, .16 + Math.random() * .14); },
    chow: () => { clack(0, .6); clack(.08, .6); [523, 659, 784].forEach((f, i) => tone(f, { at: .12 + i * .07, len: .22, vol: .16 })); },
    pong: () => { drum(); clack(.02, .7); drum(.16, .7); tone(392, { at: .16, len: .3, vol: .16, type: 'square', to: 523 }); },
    kong: () => { drum(0, .7); drum(.13, .7); drum(.26, .8); gong(.28, .3); },
    win: () => {
      gong(0, .34); drum(0, .8);
      [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, { at: .15 + i * .13, len: i === 6 ? .9 : .2, vol: .2, type: 'square' }));
      for (let i = 0; i < 12; i++) hiss(3000 + Math.random() * 3000, { at: .9 + i * .1, len: .12, vol: .12 });
    },
    mock: () => { [392, 370, 349].forEach((q, i) => tone(q, { at: i * .22, len: .2, vol: .15, type: 'sawtooth', to: q * .94 })); tone(330, { at: .66, len: .7, vol: .16, type: 'sawtooth', to: 220 }); },
    chat: () => { tone(660, { len: .09, vol: .12 }); tone(880, { at: .08, len: .14, vol: .12 }); },
    seri: () => [440, 392, 330].forEach((f, i) => tone(f, { at: i * .2, len: .35, vol: .13 }))
  };
  function play(name) {
    if (ready()) return SOUNDS[name]();
    // Sentuhan pertama: suara baru siap sesaat kemudian.
    const at = Date.now();
    if (ctx && touched && mode !== 'senyap') ctx.resume().then(() => { if (Date.now() - at < 400) SOUNDS[name](); }, () => {});
  }
  function say(word) {
    if (mode === 'senyap' || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(word);
      u.lang = 'en-US'; u.rate = 1; u.pitch = 1.15;
      speechSynthesis.speak(u);
    } catch { /* tidak ada suara bicara */ }
  }

  // Quick chat Singlish. Suara Inggris Singapura jarang ada, jadi berikutnya suara Tionghoa lalu Indonesia
  // yang membaca kalimat Inggris, karena logatnya lebih dekat daripada suara Inggris Amerika.
  const ACCENTS = [['en', /^en[-_]sg/i], ['zh', /^yue|^zh[-_](hant[-_])?hk/i], ['zh', /^(zh|cmn)/i], ['en', /^en[-_](my|hk)/i], ['id', /^(id|in|ms)([-_]|$)/i], ['en', /^en/i]];
  function chat(say, rate = 1) {
    if (mode === 'senyap' || !touched || !('speechSynthesis' in window)) return;
    try {
      if (speechSynthesis.pending) speechSynthesis.cancel(); // jangan menumpuk antrean
      const all = speechSynthesis.getVoices();
      let kind = 'id', voice = null;
      for (const [k, re] of ACCENTS) if ((voice = all.find(v => re.test(v.lang)))) { kind = k; break; }
      const u = new SpeechSynthesisUtterance(say[kind]);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang.replace('_', '-') : 'id-ID';
      u.rate = rate; u.pitch = 1.1;
      speechSynthesis.speak(u);
    } catch { /* tidak ada suara bicara */ }
  }
  if ('speechSynthesis' in window) speechSynthesis.getVoices(); // daftar suara dimuat di latar belakang

  // Musik latar pelan: petikan acak pada tangga nada pentatonik.
  const SCALE = [294, 330, 392, 440, 494, 587, 659, 784];
  let on = false, beat = 0, note = 3;
  setInterval(() => {
    if (!on || mode !== 'musik' || document.hidden || !ready()) return;
    if (beat % 8 === 0) tone(147, { len: 2.4, vol: .035, type: 'sine' });
    if (beat % 2 === 0 || Math.random() < .3) {
      note = Math.max(0, Math.min(SCALE.length - 1, note + Math.floor(Math.random() * 5) - 2));
      tone(SCALE[note], { len: .9, vol: .032 });
    }
    beat++;
  }, 420);

  /* ---------- Tulisan besar ---------- */
  const box = document.getElementById('shout');
  let timer;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(kind, html, ms) {
    box.className = 'on ' + kind;
    box.innerHTML = html;
    clearTimeout(timer);
    timer = setTimeout(clear, ms);
  }
  function clear() { clearTimeout(timer); box.className = ''; box.innerHTML = ''; }
  const card = (word, name, tiles) => {
    const el = document.createElement('b');
    el.textContent = name;
    return `<div class="burst"></div><div class="word">${word}</div><div class="by">${el.outerHTML}<span>${tiles.map(t => TILE.svg(t)).join('')}</span></div>`;
  };
  function call(kind, name, tiles) {
    show(kind, card({ chow: 'CHOW!', pong: 'PONG!', kong: 'KONG!' }[kind], name, tiles), 1600);
    play(kind); say(kind);
  }
  function win(name, tiles, ms) {
    const colors = ['#f6c445', '#d8402b', '#fbf6e6', '#1c7a4d', '#e8641f'];
    const bits = still() ? '' : Array.from({ length: 70 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${colors[i % 5]};--d:${(Math.random() * .9).toFixed(2)}s;--t:${(1.6 + Math.random() * 1.4).toFixed(2)}s;--x:${Math.round(Math.random() * 160 - 80)}px;--r:${Math.round(Math.random() * 900)}deg"></i>`).join('');
    show('win', `<div class="bits">${bits}</div>` + card('MAHJONG!', name, tiles), ms);
    play('win'); say('Mahjong!');
  }
  // Ejekan mode Expert, hanya di layar pemain yang salah tekan.
  function mock(text) {
    show('mock', `<div class="joke">${TILE.chicken()}<p>${text}</p></div>`, 2600);
    play('mock');
  }
  return {
    play, call, win, mock, chat, clear,
    music(x) { on = x; },
    get mode() { return mode; },
    set mode(m) { mode = MODES.includes(m) ? m : 'musik'; if (mode === 'senyap' && 'speechSynthesis' in window) speechSynthesis.cancel(); },
    next() { this.mode = MODES[(MODES.indexOf(mode) + 1) % 3]; return mode; }
  };
})();
