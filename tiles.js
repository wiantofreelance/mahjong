/* Gambar ubin sebagai simbol SVG, dan ayam di halaman depan. */
const TILE = (() => {
  const RED = '#c8321f', GREEN = '#1c7a4d', BLUE = '#1f4f8f';
  const NUM = '一二三四五六七八九';
  const HONOR = ['東', '南', '西', '北', '中', '發', ''];
  const NAMES = ['Angin Timur', 'Angin Selatan', 'Angin Barat', 'Angin Utara', 'Naga Merah', 'Naga Hijau', 'Naga Putih'];
  const CORNER = ['T', 'S', 'B', 'U', '', '', ''];
  const name = t => (t >= 27 ? NAMES[t - 27] : `${t % 9 + 1} ${['Karakter', 'Bambu', 'Lingkaran'][Math.floor(t / 9)]}`);

  const txt = (s, x, y, size, fill) => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" class="cjk">${s}</text>`;
  const grid = (rows, top, bottom) => rows.flatMap((n, r) => {
    const y = rows.length === 1 ? (top + bottom) / 2 : top + r * (bottom - top) / (rows.length - 1);
    return Array.from({ length: n }, (_, i) => [30 + (i - (n - 1) / 2) * (n === 4 ? 12 : n === 3 ? 16 : 20), y]);
  });

  function dots(n) {
    const pos = n === 1 ? [[30, 42]] : n === 3 ? [[15, 24], [30, 42], [45, 60]]
      : n === 7 ? [[21, 19], [33, 25], [45, 31], ...grid([2, 2], 49, 66)]
      : n === 5 ? [...grid([2, 1, 2], 23, 61)] : grid({ 2: [1, 1], 4: [2, 2], 6: [2, 2, 2], 8: [2, 2, 2, 2], 9: [3, 3, 3] }[n], n === 8 ? 18 : 22, n === 8 ? 67 : 62);
    const r = n === 1 ? 19 : n === 8 ? 6.6 : n > 5 ? 7.5 : 9;
    return pos.map(([x, y], i) => {
      const c = n === 1 ? RED : [BLUE, GREEN, RED][n === 9 ? Math.floor(i / 3) : n === 7 ? (i < 3 ? 1 : 2) : i % 3 === 2 ? 2 : i % 2];
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * .62}" fill="none" stroke="#fbf6e6" stroke-width="${r * .16}"/><circle cx="${x}" cy="${y}" r="${r * .25}" fill="#fbf6e6"/>`;
    }).join('');
  }
  function sticks(n) {
    if (n === 1) return bird();
    const rows = { 2: [1, 1], 3: [1, 2], 4: [2, 2], 5: [2, 1, 2], 6: [3, 3], 7: [1, 3, 3], 8: [4, 4], 9: [3, 3, 3] }[n];
    const h = rows.length === 3 ? 17 : 24;
    return grid(rows, rows.length === 3 ? 21 : 28, rows.length === 3 ? 63 : 58).map(([x, y], i) => {
      const red = (n === 5 && i === 2) || (n === 7 && i === 0) || (n === 9 && i % 3 === 1);
      const c = red ? RED : GREEN;
      return `<rect x="${x - 3.6}" y="${y - h / 2}" width="7.2" height="${h}" rx="3.4" fill="${c}"/><path d="M${x - 4.6} ${y}h9.2" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/><path d="M${x} ${y - h / 2 + 3}v${h / 2 - 5.5}M${x} ${y + 3}v${h / 2 - 5.5}" stroke="#fbf6e6" stroke-width="1.2" stroke-linecap="round" opacity=".75"/>`;
    }).join('');
  }
  // 1 bambu memakai burung, seperti pada ubin mahjong biasa.
  function bird() {
    const eye = (x, y, c) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${GREEN}"/><circle cx="${x}" cy="${y}" r="2.4" fill="${c}"/>`;
    return `<path d="M34 50C40 42 45 32 46 21M35 52C43 47 49 41 52 34M35 54C43 53 49 51 53 47" fill="none" stroke="${GREEN}" stroke-width="3" stroke-linecap="round"/>
      ${eye(46, 20, RED)}${eye(52, 33, BLUE)}${eye(53, 46, RED)}
      <path d="M24 60v7M30 60v7" stroke="${RED}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M8 68.500h44" stroke="${GREEN}" stroke-width="4" stroke-linecap="round"/><path d="M20 66v5M39 66v5" stroke="#fbf6e6" stroke-width="1.4"/>
      <path d="M13 30c0-6 4-9 9-9s8 4 8 9c0 6 9 10 10 19 0 8-6 13-14 13-9 0-14-6-13-14 1-6 3-9 2-13-1-2-2-3-2-5z" fill="${BLUE}"/>
      <path d="M22 43c7-1 14 2 16 9-5 5-14 5-18-1-1-3 0-6 2-8z" fill="${RED}"/><path d="M25 47c4 0 7 1 9 4" fill="none" stroke="#fbf6e6" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M13.500 27 6 31l8 2z" fill="#e0a11f"/><path d="M20 21l-3-5M23 21v-6M26 22l3-5" stroke="${RED}" stroke-width="2" stroke-linecap="round"/>
      <circle cx="19.500" cy="28" r="2.600" fill="#fbf6e6"/><circle cx="19" cy="28" r="1.300" fill="#1d2b3a"/>`;
  }
  function face(t) {
    const n = t % 9 + 1;
    if (t < 9) return txt(NUM[n - 1], 30, 37, 29, BLUE) + txt('萬', 30, 70, 31, RED);
    if (t < 18) return sticks(n);
    if (t < 27) return dots(n);
    if (t === 33) return `<rect x="13" y="16" width="34" height="50" rx="4" fill="none" stroke="${BLUE}" stroke-width="4"/><rect x="19" y="22" width="22" height="38" rx="2" fill="none" stroke="${BLUE}" stroke-width="1.6"/>`;
    return txt(HONOR[t - 27], 30, 58, 43, t === 31 ? RED : t === 32 ? GREEN : '#1d2b3a');
  }
  function chickenShape() {
    return `
      <path d="M150 118c30-8 44-34 38-66 14 12 20 30 14 48 10-6 14-14 15-24 10 34-8 74-46 88z" fill="#1c7a4d"/>
      <path d="M146 122c24-10 34-30 30-58 12 24 6 52-16 72z" fill="#c8321f"/>
      <path d="M58 60c0-24 16-40 36-40 22 0 34 16 34 38 0 18 14 34 34 40 14 5 20 18 16 34-6 34-34 54-68 54-40 0-66-26-64-62 1-22 12-34 12-64z" fill="#f6c445"/>
      <path d="M46 124c-1 36 25 62 64 62 34 0 62-20 68-54-22 22-50 30-80 24-24-5-42-16-52-32z" fill="#df9a22"/>
      <path d="M96 112c22-6 44 0 58 14-8 24-30 34-52 26-14-6-16-28-6-40z" fill="#e8641f"/>
      <path d="M66 32c-8-14 2-26 12-18 2-14 18-16 22-4 10-8 22 2 16 16-14-10-36-8-50 6z" fill="#c8321f"/>
      <path d="M60 56 34 68l27 9z" fill="#e8641f"/>
      <path d="M62 78c-10 6-10 22 0 24 9-2 11-16 6-24z" fill="#c8321f"/>
      <circle cx="82" cy="54" r="7" fill="#1d2b3a"/><circle cx="80" cy="51.500" r="2.300" fill="#fff"/>
      <path d="M92 184v24m-14 6 14-7 12 7M126 183v25m-14 6 14-7 12 7" fill="none" stroke="#e8641f" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  document.getElementById('defs').innerHTML = '<svg width="0" height="0">' + Array.from({ length: 34 }, (_, t) => {
    const corner = t < 27 ? t % 9 + 1 : CORNER[t - 27];
    return `<symbol id="t${t}" viewBox="0 0 60 80"><rect width="60" height="80" rx="8" fill="#c9bb93"/><rect width="60" height="75" rx="8" fill="#fbf6e6"/>${face(t)}${corner ? `<text x="5" y="14" font-size="13" font-weight="800" fill="#5b5647">${corner}</text>` : ''}</symbol>`;
  }).join('') + '<symbol id="tb" viewBox="0 0 60 80"><rect width="60" height="80" rx="8" fill="#e9dfc2"/><rect width="60" height="74" rx="8" fill="#d8402b"/><rect x="7" y="7" width="46" height="60" rx="5" fill="none" stroke="#f08a6c" stroke-width="2.500"/></symbol></svg>';
  document.getElementById('defs').hidden = false;

  const svg = (t, cls = '') => `<svg class="t ${cls}" viewBox="0 0 60 80" role="img" aria-label="${t < 0 ? 'Ubin tertutup' : name(t)}"><use href="#${t < 0 ? 'tb' : 't' + t}"/></svg>`;
  const chicken = () => `<svg class="chicken" viewBox="20 0 215 222" aria-hidden="true">${chickenShape()}</svg>`;
  return { svg, name, chicken };
})();
