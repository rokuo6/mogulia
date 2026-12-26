// 把网页版用代码画的背景、图标、按钮烘成 PNG，给 Godot 版用（480×270 画布，1:1 像素）。
// 用法：node pingpong/tools/bake_godot.js     需要 playwright
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'godot', 'pingpong', 'art');
(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(root, q.url.split('?')[0]), 'utf8', (e, d) => {
    if (!e && q.url.endsWith('/pingpong.js')) d = d.replace('return { open, close,', 'return { _x: { drawWall, drawEasel, drawBust, icon, panel, glyph, ICON, DIG, LET, mk }, open, close,');
    r.writeHead(e ? 404 : 200, { 'content-type': q.url.endsWith('.html') ? 'text/html' : 'text/javascript' }); r.end(d);
  })).listen(0);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto(`http://localhost:${srv.address().port}/pingpong/index.html`); await p.waitForFunction(() => PingPong._g() && PingPong._g().L);
  const files = await p.evaluate(() => {
    const G = PingPong._g(), X = PingPong._x, L = G.L, o = {}, put = (n, c) => { o[n] = c.toDataURL('image/png'); }, draw = (n, w, h, f) => { const c = X.mk(w, h); f(c.getContext('2d'), w, h); put(n, c); };
    if (L.W !== 480 || L.H !== 270) throw new Error('canvas is ' + L.W + 'x' + L.H);
    put('wall', G.wall.m.material.map.image); put('easel', G.easel.m.material.map.image); put('bust', G.bust.m.material.map.image); put('net', G.net.material.map.image); put('face_tutu', G.face);
    for (const n of ['note', 'bang', 'anger', 'sweat', 'dots', 'heart', 'hand', 'paddle', 'magnet', 'mouse']) { const r = X.ICON[n]; draw('icon_' + n, Math.max(...r.map(s => s.length)), r.length, g => X.icon(g, n, 0, 0)); }
    X.DIG.forEach((d, i) => draw('digit_' + i, 10, 14, g => X.glyph(g, d, 0, 0, 2, '#fff8ec')));
    draw('score_red', 28, 21, (g, w, h) => X.panel(g, 0, 0, w, h, '#c93b3b', '#ef6d5c', '#982c38')); draw('score_blue', 28, 21, (g, w, h) => X.panel(g, 0, 0, w, h, '#2f62b8', '#5a94ea', '#234a8f'));
    const s = 6, word = (w, win) => [...w].forEach((ch, i) => draw(`${win ? 'win' : 'lose'}_${i}`, 5 * s + 2, 7 * s + 4, g => { for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1], [0, 2], [1, 2], [-1, 2]]) X.glyph(g, X.LET[ch], 1 + a, 1 + b, s, '#2a1c33'); X.glyph(g, X.LET[ch], 1, 1, s, win ? '#ffd75a' : '#a9b8e8'); g.beginPath(); g.rect(1, 1, 5 * s, 3 * s); g.clip(); X.glyph(g, X.LET[ch], 1, 1, s, win ? '#fff0b0' : '#dbe4ff'); })); word('WIN', true); word('LOSE', false);
    const names = { lv0: 'btn_easy', lv1: 'btn_normal', lv2: 'btn_hard', again: 'btn_again', menu: 'btn_menu', leave: 'btn_close', mute: 'btn_sound_on', set: 'btn_gear', minus1: 'btn_minus', plus1: 'btn_plus' }; G.btns.forEach(b => names[b.id] && put(names[b.id], b.el.querySelector('canvas')));
    const m = G.btns.find(b => b.id === 'mute'); m.el.click(); put('btn_sound_off', m.el.querySelector('canvas')); m.el.click();
    const t = G.btns.find(b => b.id === 'set'); t.el.click(); put('btn_ok', t.el.querySelector('canvas')); t.el.click();
    const D = G.doll; draw('tutu', D.lw, D.lh, (g, w, h) => { const im = g.createImageData(w, h), a = D.lay; for (let i = 0; i < w * h; i++) { const q = a[i * 4 + 3]; if (q > 0.002) { for (let j = 0; j < 3; j++) im.data[i * 4 + j] = Math.round(a[i * 4 + j] / q); im.data[i * 4 + 3] = Math.round(q * 255); } } g.putImageData(im, 0, 0); });
    draw('tutu_palette', 1024, 32, (g, w, h) => { const im = g.createImageData(w, h); for (let i = 0; i < 32768; i++) { const x = (i >> 10) * 32 + (i & 31), y = (i >> 5) & 31, k = (y * w + x) * 4; for (let j = 0; j < 3; j++) im.data[k + j] = D.lut[i * 3 + j]; im.data[k + 3] = 255; } g.putImageData(im, 0, 0); });
    return { o, info: { f: L.f, r: L.r, k: D.k, s: D.s, w: D.w, h: D.h, ox: D.ox, oy: D.oy, lw: D.lw, lh: D.lh, wall: [G.wall.w, G.wall.h] } };
  });
  for (const n in files.o) fs.writeFileSync(path.join(out, n + '.png'), Buffer.from(files.o[n].split(',')[1], 'base64'));
  console.log(Object.keys(files.o).length, 'files', JSON.stringify(files.info)); await b.close(); srv.close();
})();
