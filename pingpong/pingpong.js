// 乒乓球小游戏的画面、声音和操作。规则和物理在 core.js。
// 用法：PingPong.open({ level, target, onEnd({win, score, best}), onClose() })，PingPong.close()
//   level 0/1/2 可不填：不填就先出现选难度的三个胡萝卜按钮。target 默认 7 分一局。
//   右上角的齿轮是操作设置（自动对准、鼠标灵敏度），会存在这台设备上；打球时打开就是暂停，Esc 也能开关。
//   parent 可填一个元素（比如 gal 的画面容器），不填就铺满整页。画面固定横屏 16:9。
// 也可以用 iframe：index.html?embed=1&level=1&target=7，打完会 postMessage 给外层 { type:'pingpong-end', win, score, best, level }，点 × 是 { type:'pingpong-close' }。
// 依赖全局 THREE（r128）、PP_ASSETS（assets.js）、core.js。画面先画在很小的画布上，再整数倍放大，所以每个像素都一样大。
const PingPong = (() => {
  const WIDE_MIN = 16 / 9, WIDE_MAX = 2.2, COARSE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const CAM_Z = 6.2, PLANE = PP.BODY_Z, PAD_Z = -1.56, SRC_M = 1.68 / 900;                 // 立绘 900 像素高 = 1.68 米
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let G = null;                                                              // 当前打开的一局（画布、场景、状态都在里面）

  // ---------- 操作设置：存在这台设备上 ----------
  // help 鼠标 / 键盘的自动对准 0～3；touch 手指的（手指能直接按到球，默认不帮）；speed 灵敏度 0～4，中间那档是默认
  const SPEED = [0.7, 1, 1.35, 1.8, 2.4], ROWS = [['magnet', 3], ['mouse', 4]], PREF = { help: 2, touch: 0, speed: 2 };
  try { const s = JSON.parse(localStorage.getItem('pp-prefs')); for (const [k, m] of [['help', 3], ['touch', 3], ['speed', 4]]) if (s && Number.isInteger(s[k])) PREF[k] = ppClamp(s[k], 0, m); } catch (e) { /* 不让存就用默认 */ }
  const prefKey = (row) => (row ? 'speed' : G.touch ? 'touch' : 'help');
  function setPref(row, d) { const k = prefKey(row); PREF[k] = ppClamp(PREF[k] + d, 0, ROWS[row][1]); try { localStorage.setItem('pp-prefs', JSON.stringify(PREF)); } catch (e) { /* 同上 */ } G.btns.forEach(b => b.paint()); }
  function setting(on) { if (G.set === on) return; G.set = on; G.keys.clear(); if (!on && G.view === 'play') G.game.redo(); refresh(); G.btns.forEach(b => b.paint()); }      // 打球时打开就是暂停

  // ---------- 小图标（一个字符一个像素） ----------
  const COL = { k: '#2a1c33', w: '#fff8ec', o: '#ff8a34', O: '#d9602a', g: '#5fbf4a', G: '#3b8a3c', r: '#e2483f', R: '#a92c3a', b: '#3f86e8', B: '#2a56a8', y: '#ffd75a', t: '#c98d55', s: '#ffe3d0', S: '#f0b79c', c: '#8fd6f0', p: '#ff9bb5' };
  const ICON = {
    carrot: ['....gG.g.', '..g.GgGg.', '...GgGg..', '...oOkG..', '..owoo...', '..oooO...', '.ooOo....', '.oooO....', '.oOo.....', 'ooo......', 'oO.......'],
    again: ['...wwww..w', '..w....w.w', '.w......ww', 'w.....wwww', 'w.........', 'w........w', 'w........w', '.w......w.', '..w....w..', '...wwww...'],
    close: ['ww....ww', 'www..www', '.wwwwww.', '..wwww..', '..wwww..', '.wwwwww.', 'www..www', 'ww....ww'],
    menu: ['ww.wwwwww', 'ww.wwwwww', '.........', 'ww.wwwwww', 'ww.wwwwww', '.........', 'ww.wwwwww', 'ww.wwwwww'],
    sndOn: ['...w..w..', '..ww...w.', 'wwww.w..w', 'wwww..w.w', 'wwww..w.w', 'wwww.w..w', '..ww...w.', '...w..w..'],
    sndOff: ['...w.....', '..ww.....', 'wwww.w.w.', 'wwww..w..', 'wwww..w..', 'wwww.w.w.', '..ww.....', '...w.....'],
    paddle: ['..rrrr...', '.rrrrrr..', 'rrwrrrrr.', 'rwrrrrrr.', 'rrrrrrrr.', 'rrrrrrRr.', '.rrrrRt..', '..rrRttt.', '......ttt', '.......tt'],
    hand: ['...kk......', '..kwwk.....', '..kwwk.....', '..kwwkkk...', '..kwwkwwkk.', 'kkkwwkwwkwk', 'kwwwwwwwwwk', 'kwwwwwwwwwk', '.kwwwwwwwwk', '..kwwwwwwk.', '..kwwwwwwk.', '...kkkkkk..'],
    note: ['..kkkkk', '..kOOOk', '..k..kk', '..k..k.', 'kkk.kk.', 'kOkkOk.', 'kkkkkk.'],
    bang: ['.rr.', '.rr.', '.rr.', '.rr.', '....', '.rr.', '.rr.'],
    anger: ['..r.r..', '..r.r..', 'rr...rr', '.......', 'rr...rr', '..r.r..', '..r.r..'],
    sweat: ['...b...', '..bcb..', '..bcb..', '.bcccb.', '.bcwcb.', '.bcccb.', '..bbb..'],
    dots: ['.......', '.......', 'kk.kk.kk', 'kk.kk.kk', '.......'],
    gear: ['...ww...', '.w.ww.w.', '..wwww..', 'wwwkkwww', 'wwwkkwww', '..wwww..', '.w.ww.w.', '...ww...'],
    ok: ['.......w', '......ww', '.....ww.', 'w...ww..', 'ww.ww...', '.www....', '..w.....'],
    plus: ['..kk..', '..kk..', 'kkkkkk', 'kkkkkk', '..kk..', '..kk..'],
    minus: ['kkkkkk', 'kkkkkk'],
    magnet: ['..rrrrww......', '.rrrrrww......', 'rrrRRRss......', 'rrr.......oo..', 'rr.......owoo.', 'rr.......oooO.', 'rrr.......oO..', 'rrrrrrww......', '.rrrrrww......', '..RRRRss......'],
    mouse: ['.....kkkkk.....', '....kwwkwwk....', '....kwwowwk....', '..y.kwwowwk.y..', '.yy.kwwkwwk.yy.', 'yyy.kkkkkkk.yyy', '.yy.kwwwwwk.yy.', '..y.kwwwwwk.y..', '....kwwwwwk....', '....kwwwwwk....', '.....kkkkk.....'],
    heart: ['.rr.rr.', 'rprrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  };
  const DIG = ['01110100011001110101110011000101110', '00100011000010000100001000010001110', '01110100010000100110010001000011111', '01110100010000100110000011000101110', '00010001100101010010111110001000010', '11111100001111000001000011000101110', '01110100001000011110100011000101110', '11111000010001000100010000100001000', '01110100011000101110100011000101110', '01110100011000101111000010000101110'];
  const LET = { W: '10001100011000110101101011101110001', I: '11111001000010000100001000010011111', N: '10001110011100110101100111001110001', L: '10000100001000010000100001000011111', O: '01110100011000110001100011000101110', S: '01111100001000001110000010000111110', E: '11111100001000011110100001000011111' };
  function glyph(g, bits, x, y, s, col) { g.fillStyle = col; for (let i = 0; i < 35; i++) if (bits[i] === '1') g.fillRect(x + (i % 5) * s, y + ((i / 5) | 0) * s, s, s); }
  function icon(g, name, x, y, s = 1) { ICON[name].forEach((row, j) => { for (let i = 0; i < row.length; i++) { const c = COL[row[i]]; if (c) { g.fillStyle = c; g.fillRect(x + i * s, y + j * s, s, s); } } }); }
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

  // ---------- 声音（Kenney CC0 素材） ----------
  const Snd = {
    ctx: null, buf: {}, muted: false, loaded: false,
    init() { try { this.muted = localStorage.getItem('mogulia-mute') === '1'; } catch (e) { /* 读不到就当没静音 */ } },
    wake() {
      try {
        if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C(); }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        if (!this.loaded) {
          this.loaded = true;
          for (const k in PP_ASSETS.snd) {
            const s = atob(PP_ASSETS.snd[k]), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
            this.ctx.decodeAudioData(a.buffer, (b) => { this.buf[k] = b; }, () => {});
          }
        }
      } catch (e) { /* 没有声音也能玩 */ }
    },
    play(name, vol = 1, rate = 1, pan = 0) {
      if (this.muted || !this.ctx || vol < 0.02) return; const b = this.buf[name]; if (!b) return;
      const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = Math.min(1, vol);
      let out = g; if (this.ctx.createStereoPanner) { out = this.ctx.createStereoPanner(); out.pan.value = ppClamp(pan, -0.8, 0.8); g.connect(out); }
      s.connect(g); out.connect(this.ctx.destination); s.start();
    },
    any(name, vol, rate, pan) { this.play(name + ((Math.random() * 3) | 0), vol, rate * (0.96 + Math.random() * 0.08), pan); },
    toggle() { this.muted = !this.muted; try { localStorage.setItem('mogulia-mute', this.muted ? '1' : '0'); } catch (e) { /* 忽略 */ } if (typeof Sfx !== 'undefined') Sfx.muted = this.muted; return this.muted; },
  };

  // ---------- 图图：整张立绘实时像素化，整体移动；球拍是另外一个物体 ----------
  const FOOT_X = 185;                                                        // 立绘里两脚中间的 x
  const EXTRA = ['#ffe6d6', '#ffd2bd', '#f3b096', '#57486b', '#6d6396', '#2f86c0', '#25507e', '#48b545', '#c8405a', '#fff9ef', '#e9f3f8', '#bfe0ea'];
  class Doll {
    constructor(sheet) {
      const A = PP_ASSETS, c = mk(sheet.width, sheet.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(sheet, 0, 0);
      this.full = g.getImageData(0, 0, A.w, A.h).data;
      // 5 位色查表 → 调色板；先把饱和度和对比度提一点，缩小后才不会发灰
      const pal = A.pal.concat(EXTRA).map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))); this.lut = new Uint8Array(32768 * 3);
      for (let i = 0; i < 32768; i++) {
        let r = (i >> 10) * 8 + 4, gr = ((i >> 5) & 31) * 8 + 4, b = (i & 31) * 8 + 4; const l = 0.3 * r + 0.59 * gr + 0.11 * b, f = (v) => ppClamp((l + (v - l) * 1.3 - 128) * 1.14 + 122, 0, 255);
        r = f(r); gr = f(gr); b = f(b); let best = 1e9, q = pal[0];
        for (const p of pal) { const d = (p[0] - r) ** 2 * 0.9 + (p[1] - gr) ** 2 * 1.3 + (p[2] - b) ** 2 * 0.8; if (d < best) { best = d; q = p; } }
        this.lut.set(q, i * 3);
      }
    }
    // ppm：立绘所在深度上一米有多少像素
    resize(ppm) {
      const A = PP_ASSETS, k = this.k = ppm * SRC_M, s = this.s = 2 * k, w = this.lw = Math.ceil(A.w / A.q * s), h = this.lh = Math.ceil(900 * s), r = A.q / s;     // 缩到"输出的 2 倍"，再 2×2 取平均
      const src = this.full, out = new Float32Array(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const x0 = x * r, x1 = Math.min(A.w, (x + 1) * r), y0 = y * r, y1 = Math.min(A.h, (y + 1) * r); let R = 0, Gn = 0, B = 0, Al = 0, n = 0;
          for (let j = y0 | 0; j < y1; j++) for (let i = x0 | 0; i < x1; i++) {
            const o = (j * A.w + i) * 4, wt = (Math.min(x1, i + 1) - Math.max(x0, i)) * (Math.min(y1, j + 1) - Math.max(y0, j)); if (wt <= 0) continue;
            const a = src[o + 3] / 255 * wt; R += src[o] * a; Gn += src[o + 1] * a; B += src[o + 2] * a; Al += a; n += wt;
          }
          const o = (y * w + x) * 4; if (n) { out[o] = R / n; out[o + 1] = Gn / n; out[o + 2] = B / n; out[o + 3] = Al / n; }
      }
      this.lay = out;
      this.w = Math.ceil(ppm * 1.1); this.h = Math.ceil(ppm * 2.1); this.ox = Math.round(this.w * 0.5); this.oy = this.h - 2;
      this.cv = mk(this.w, this.h); this.g = this.cv.getContext('2d'); this.img = this.g.createImageData(this.w, this.h); this.hit = new Uint8Array(this.w * this.h);
    }
    // 姿势 → 画布。p: { lean 倾斜, sq 压扁, hair 双马尾上下甩, face 表情 }
    draw(p) {
      const { w, h, lw, lh, s, k, ox, oy, lut, hit, lay } = this, d = this.img.data, inv = 1 / k, sx = 1 / Math.sqrt(p.sq); hit.fill(0);
      this.head = [ox + k * (195 - FOOT_X + p.lean * 780), oy - 900 * k * p.sq];
      for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
        let r = 0, g = 0, b = 0, al = 0;
        for (let q = 0; q < 4; q++) {                                              // 一个像素取 2×2 个点平均
          const v = (oy - (Y + 0.25 + (q >> 1) * 0.5)) * inv / p.sq, x = FOOT_X + (X + 0.25 + (q & 1) * 0.5 - ox) * inv / sx - p.lean * v; let y = 900 - v;
          if (y < 184) { const e = Math.abs(x - 196) - 62; if (e > 0) y -= p.hair * Math.min(1.3, e / 60); }            // 只有双马尾会甩
          if (x < 0 || y < 0) continue; const i = (x * s) | 0, j = (y * s) | 0; if (i >= lw || j >= lh) continue;
          const o = (j * lw + i) * 4; r += lay[o]; g += lay[o + 1]; b += lay[o + 2]; al += lay[o + 3];
        }
        if (al < 2) { d[(Y * w + X) * 4 + 3] = 0; continue; }
        const o = (Y * w + X) * 4, i = (((r / al) >> 3) << 10 | ((g / al) >> 3) << 5 | ((b / al) >> 3)) * 3; hit[Y * w + X] = 1; d[o] = lut[i]; d[o + 1] = lut[i + 1]; d[o + 2] = lut[i + 2]; d[o + 3] = 255;
      }
      const set = (x, y, c) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const o = (y * w + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; };
      this.drawFace(p, sx, set);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!hit[y * w + x] && ((x && hit[y * w + x - 1]) || (x < w - 1 && hit[y * w + x + 1]) || (y && hit[(y - 1) * w + x]) || (y < h - 1 && hit[(y + 1) * w + x]))) set(x, y, OUT);
      this.g.putImageData(this.img, 0, 0);
    }
    // 五官缩小后会糊，直接按像素点上去。位置跟着头走
    drawFace(p, sx, set) {
      const { k, ox, oy } = this, at = (x, y) => { const v = 900 - y; return [Math.round(ox + k * sx * (x - FOOT_X + p.lean * v) - 0.5), Math.round(oy - v * k * p.sq - 0.5)]; };
      const n = k > 0.175 ? 1 : 0, L = at(163, 126), E = at(215, 125), M = at(186, 158), f = p.face, ew = 3 + n, eh = 4 + n;
      for (const [e, side] of [[L, -1], [E, 1]]) {
        const x0 = e[0] - 1 - (side > 0 ? n : 0), y0 = e[1] - 2 - n;
        for (let j = -1; j <= eh; j++) for (let i = 0; i < ew; i++) set(x0 + i, y0 + j, SKIN);
        if (f === 'happy') { for (let i = 0; i < ew; i++) set(x0 + i, y0 + (i === 0 || i === ew - 1 ? 2 : 1), LASH); }
        else if (f === 'blink') { for (let i = 0; i < ew; i++) set(x0 + i, y0 + eh - 2, LASH); }
        else if (f === 'ouch') { const o = side < 0 ? [0, 1, 2, 1, 0] : [2, 1, 0, 1, 2]; for (let j = 0; j < 4; j++) set(x0 + o[j] + (ew > 3 && side < 0 ? 1 : 0), y0 + j, LASH); }
        else {
          for (let i = 0; i < ew; i++) set(x0 + i, y0, LASH); set(side < 0 ? x0 - 1 : x0 + ew, y0 + (f === 'fire' ? -1 : 1), LASH);
          for (let j = 1; j < eh; j++) for (let i = 0; i < ew; i++) { const wht = side < 0 ? i === 0 : i === ew - 1; set(x0 + i, y0 + j, wht ? EYEW : j === 1 ? EYE2 : j === eh - 1 ? EYE3 : EYE1); }
          set(side < 0 ? x0 + 1 : x0 + ew - 2, y0 + 1, EYEW); if (f === 'fire') { set(side < 0 ? x0 + ew - 1 : x0, y0 - 1 + 1, LASH); set(side < 0 ? x0 + ew : x0 - 1, y0, LASH); }
        }
        set(x0 + (side < 0 ? 0 : ew - 1), y0 + eh + (n ? 0 : 0), BLUSH); set(x0 + (side < 0 ? 1 : ew - 2), y0 + eh, BLUSH);
      }
      const c = at(222, 98); for (const [i, j, q] of [[-2, 2, 0], [-1, 1, 0], [-1, 2, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, -1, 2]]) set(c[0] + i, c[1] + j, CLIP[q]);         // 胡萝卜发卡
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 2; i++) set(M[0] + i, M[1] + j, SKIN);
      if (f === 'happy') { set(M[0], M[1] - 1, MOUTH); set(M[0] + 1, M[1] - 1, MOUTH); set(M[0], M[1], MOUTH2); set(M[0] + 1, M[1], MOUTH2); }
      else if (f === 'fire' || f === 'ouch') { set(M[0], M[1], MOUTH); set(M[0] + 1, M[1], MOUTH); if (f === 'ouch') set(M[0] + 2, M[1] - 1, MOUTH); }
      else { set(M[0], M[1] - 1, MOUTH); set(M[0] + 1, M[1] - 1, MOUTH); }
    }
  }
  const OUT = [52, 32, 62], SKIN = [255, 230, 214], LASH = [62, 44, 72], EYEW = [255, 252, 246], EYE1 = [58, 146, 204], EYE2 = [37, 80, 126], EYE3 = [126, 206, 232], BLUSH = [255, 186, 166], MOUTH = [176, 92, 96], MOUTH2 = [232, 104, 104], CLIP = [[232, 78, 28], [255, 150, 48], [70, 170, 70]];

  // ---------- 背景：晚上的美术室（在对应深度上 1:1 画像素，不缩放） ----------
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  function drawWall(m, wide, tall) {
    const W = Math.ceil(wide * m), H = Math.ceil(tall * m), c = mk(W, H), g = c.getContext('2d'), cx = W >> 1, r = rng(41);
    const R = (x, y, w, h, col) => { const x0 = Math.round(cx + x * m), x1 = Math.round(cx + (x + w) * m), y0 = Math.round(H - (y + h) * m), y1 = Math.round(H - y * m); g.fillStyle = col; g.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)); return [x0, y0, x1, y1]; };
    R(-wide / 2, 0, wide, tall, '#6a5580');
    for (let x = -Math.ceil(wide / 0.6) * 0.3; x < wide / 2; x += 0.3) R(x, 0, 0.15, tall, '#645079');
    // 灯光：越靠中间越亮，用网点过渡
    const id = g.getImageData(0, 0, W, H), D = id.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (x - cx) / m / 3.1, v = (H - y) / m / 3.4 - 0.55, q = 1 - Math.hypot(u, v), t = (BAY[(y & 3) * 4 + (x & 3)] + 0.5) / 16; const n = Math.floor(q * 2.6 + t), o = (y * W + x) * 4; if (n > 0) { D[o] += 13 * n; D[o + 1] += 8 * n; D[o + 2] += 3 * n; } else if (n < 0) { D[o] -= 12; D[o + 1] -= 10; D[o + 2] -= 8; } }
    g.putImageData(id, 0, 0);
    // 大窗：夜空、月亮、树影
    const wt = Math.max(2.5, tall - 0.35), ww = 3.3, wb = 0.98, [x0, y0, x1, y1] = R(-ww / 2, wb, ww, wt - wb, '#151b46');
    const sky = [[21, 27, 70], [33, 38, 94], [56, 52, 122], [96, 72, 142], [150, 96, 150]], sw = x1 - x0, sh = y1 - y0, im = g.getImageData(x0, y0, sw, sh), S = im.data;
    const mx = sw * 0.23, my = Math.max(sh - 0.6 * m, sh * 0.3), mr = 0.15 * m;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const t = (BAY[(y & 3) * 4 + (x & 3)] + 0.5) / 16, dm = Math.hypot(x - mx, y - my), glow = Math.max(0, 1 - dm / (mr * 3.4)) * 1.4, f = Math.pow(y / sh, 1.5) * 4.2 + glow;
      const p = sky[ppClamp(Math.floor(f + t), 0, 4)], o = (y * sw + x) * 4; let q = p; if (dm < mr) q = dm > mr - 1.2 && x > mx ? [240, 206, 140] : [255, 238, 184]; S[o] = q[0]; S[o + 1] = q[1]; S[o + 2] = q[2];
    }
    g.putImageData(im, x0, y0);
    g.fillStyle = '#f0ce8c'; for (const [a, b, s] of [[-0.35, -0.2, 0.22], [0.2, 0.25, 0.3], [-0.1, 0.45, 0.16]]) g.fillRect(Math.round(x0 + mx + a * mr), Math.round(y0 + my + b * mr), Math.max(1, Math.round(s * mr)), Math.max(1, Math.round(s * mr)));
    for (let i = 0; i < sw * sh / 330; i++) { const x = r() * sw | 0, y = Math.pow(r(), 1.4) * sh * 0.75 | 0; if (Math.hypot(x - mx, y - my) < mr * 2) continue; g.fillStyle = r() < 0.3 ? '#fff6d8' : '#a9a6e0'; g.fillRect(x0 + x, y0 + y, 1, 1); if (r() < 0.1) { g.fillStyle = '#8d8ad0'; g.fillRect(x0 + x - 1, y0 + y, 3, 1); g.fillRect(x0 + x, y0 + y - 1, 1, 3); g.fillStyle = '#ffffff'; g.fillRect(x0 + x, y0 + y, 1, 1); } }
    const cloud = (x, y, n, col) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const w = (0.5 - Math.abs(i / n - 0.45)) * n * 5 | 0; g.fillRect(x0 + Math.round(x * sw) - w + i, y0 + Math.round(sh - y * m) + i, w * 2, 1); } };
    cloud(0.74, 0.98, 5, '#6b5496'); cloud(0.7, 0.92, 4, '#8a659f'); cloud(0.16, 0.66, 4, '#7d5d9a');
    for (const [col, hh, fq, off] of [['#3a2f68', 0.36, 0.21, 3], ['#241d49', 0.24, 0.33, 9]]) { g.fillStyle = col; for (let x = 0; x < sw; x++) { const t = hh * m * (0.75 + 0.18 * Math.sin((x + off) * fq) + 0.14 * Math.sin((x + off) * fq * 0.37) + 0.1 * Math.sin(x * 1.7)); g.fillRect(x0 + x, y1 - Math.round(t), 1, Math.round(t)); } }
    // 窗框
    const fr = '#ead2ab', fd = '#b98e74', px = Math.max(2, Math.round(0.05 * m)); g.save(); g.beginPath(); g.rect(x0, y0, sw, sh); g.clip();
    for (let i = 0; i <= 4; i++) { const x = Math.round(x0 + sw * i / 4 - px / 2); g.fillStyle = fd; g.fillRect(x + 1, y0, px, sh); g.fillStyle = fr; g.fillRect(x, y0, px, sh); }
    for (let y = y1 - Math.round(0.82 * m); y > y0; y -= Math.round(0.82 * m)) { g.fillStyle = fd; g.fillRect(x0, y + 1, sw, px - 1); g.fillStyle = fr; g.fillRect(x0, y, sw, px - 1); } g.restore();
    g.fillStyle = fr; g.fillRect(x0 - px, y0 - px, sw + px * 2, px); g.fillRect(x0 - px, y0, px, sh); g.fillRect(x1, y0, px, sh);
    R(-ww / 2 - 0.12, wb - 0.07, ww + 0.24, 0.07, fr); R(-ww / 2 - 0.12, wb - 0.1, ww + 0.24, 0.03, fd);
    // 窗帘
    for (const sgn of [-1, 1]) {
      const cu = sgn * (ww / 2 + 0.17), a = Math.round(cx + cu * m), n = Math.round(0.46 * m), bot = Math.round(H - 0.7 * m), ty = Math.max(0, y0 - px * 2), tie = Math.round(H - 1.35 * m);
      for (let y = ty; y < bot; y++) { const wd = Math.round(n * (1 - 0.42 * Math.exp(-(((y - tie) / (0.22 * m)) ** 2)))), l = a - (wd >> 1); for (let i = 0; i < wd; i++) { const f = i / wd * 5 % 1; g.fillStyle = y > bot - 3 ? '#e8b95c' : f < 0.22 ? '#2c6470' : f < 0.7 ? '#3d8790' : '#5aa9a6'; g.fillRect(l + i, y, 1, 1); } }
      R(cu - 0.14, 1.33, 0.28, 0.045, '#e8b95c'); R(cu - 0.14, 1.325, 0.28, 0.015, '#b5813f'); if (tall > wt + 0.1) R(cu - 0.3, wt + 0.03, 0.6, 0.06, '#d9b27a');
    }
    // 护墙板
    R(-wide / 2, 0, wide, 0.66, '#4d3d66'); for (let x = -Math.ceil(wide) / 2 - 0.5; x < wide / 2; x += 0.5) { R(x + 0.06, 0.12, 0.38, 0.42, '#463760'); R(x + 0.06, 0.12, 0.38, 0.02, '#5d4b78'); } R(-wide / 2, 0.66, wide, 0.045, '#9a7f92'); R(-wide / 2, 0, wide, 0.07, '#38294f');
    // 左边软木板：贴着大家的画
    const bd = [-3.35, 1.18]; R(bd[0], bd[1], 1.02, 0.86, '#a8784f'); R(bd[0] + 0.04, bd[1] + 0.04, 0.94, 0.78, '#cfa06b'); for (let i = 0; i < 46; i++) R(bd[0] + 0.06 + r() * 0.88, bd[1] + 0.06 + r() * 0.72, 0.012, 0.012, r() < 0.5 ? '#b98a58' : '#dcb27e');
    const note = (x, y, w, h, bg, fn) => { R(bd[0] + x + 0.015, bd[1] + y - 0.015, w, h, '#9a6f49'); R(bd[0] + x, bd[1] + y, w, h, bg); fn(bd[0] + x, bd[1] + y); R(bd[0] + x + w / 2 - 0.01, bd[1] + y + h - 0.03, 0.02, 0.02, '#e2483f'); };
    note(0.1, 0.44, 0.3, 0.3, '#fff6e2', (x, y) => { R(x + 0.09, y + 0.06, 0.12, 0.11, '#ffffff'); R(x + 0.09, y + 0.16, 0.03, 0.09, '#f2f2ff'); R(x + 0.18, y + 0.16, 0.03, 0.09, '#f2f2ff'); R(x + 0.11, y + 0.11, 0.02, 0.02, '#c8405a'); R(x + 0.17, y + 0.11, 0.02, 0.02, '#c8405a'); });
    note(0.52, 0.5, 0.36, 0.24, '#bfe0f2', (x, y) => { R(x, y, 0.36, 0.08, '#6fae62'); R(x + 0.24, y + 0.15, 0.06, 0.06, '#ffd75a'); R(x + 0.05, y + 0.06, 0.12, 0.08, '#e8e2f2'); });
    note(0.14, 0.1, 0.24, 0.26, '#2c2f63', (x, y) => { R(x + 0.12, y + 0.13, 0.06, 0.06, '#ffe9a8'); R(x + 0.05, y + 0.08, 0.02, 0.02, '#ffffff'); R(x + 0.08, y + 0.19, 0.02, 0.02, '#ffffff'); });
    note(0.5, 0.12, 0.32, 0.3, '#fdf3da', (x, y) => { R(x + 0.12, y + 0.05, 0.05, 0.14, '#ff8a34'); R(x + 0.15, y + 0.08, 0.03, 0.12, '#d9602a'); R(x + 0.12, y + 0.19, 0.08, 0.04, '#5fbf4a'); });
    // 右边架子：颜料罐、画笔、书
    for (const sy of [1.2, 1.62, 2.04]) { R(2.3, sy, 1.15, 0.045, '#c99768'); R(2.3, sy - 0.02, 1.15, 0.02, '#8a5d4a'); }
    [['#e2483f', 0], ['#ffd75a', 0.13], ['#3f86e8', 0.26], ['#5fbf4a', 0.39], ['#b48ad6', 0.52]].forEach(([col, dx]) => { R(2.36 + dx, 1.665, 0.09, 0.13, '#efe6da'); R(2.36 + dx, 1.69, 0.09, 0.06, col); R(2.365 + dx, 1.795, 0.08, 0.02, '#8d8398'); });
    R(3.12, 1.665, 0.13, 0.14, '#6d8fb8'); [['#e8c48a', 0, 0.2], ['#d98a6a', 0.035, 0.26], ['#c9b0e0', 0.07, 0.17], ['#8a5d4a', 0.1, 0.23]].forEach(([col, dx, l]) => { R(3.125 + dx, 1.8, 0.016, l, col); R(3.125 + dx, 1.8 + l, 0.02, 0.03, '#fff3dc'); });
    let bx = 2.36; for (const [col, w, hh] of [['#c8405a', 0.07, 0.27], ['#3d8790', 0.06, 0.3], ['#e8b95c', 0.08, 0.25], ['#5d6fc0', 0.05, 0.29], ['#eee0d0', 0.06, 0.26], ['#8a4f8a', 0.08, 0.3]]) { R(bx, 1.245, w, hh, col); R(bx, 1.245 + hh * 0.7, w, 0.02, '#fff3dc'); bx += w + 0.004; }
    R(2.95, 1.245, 0.3, 0.06, '#7d9ad0'); R(2.98, 1.305, 0.26, 0.05, '#e8a06a'); R(2.42, 2.085, 0.2, 0.2, '#f2e2c8'); R(2.45, 2.115, 0.14, 0.14, '#fffaf0'); R(2.515, 2.18, 0.012, 0.06, '#3a2a48'); R(2.515, 2.175, 0.05, 0.012, '#3a2a48');
    R(2.85, 2.085, 0.12, 0.1, '#c9764f'); for (const [x, y] of [[-0.04, 0.12], [0.02, 0.2], [0.07, 0.15], [0.11, 0.1]]) R(2.85 + x, 2.085 + y, 0.06, 0.07, '#4f9a58'); R(2.89, 2.19, 0.03, 0.08, '#6fbf6a');
    // 更宽的屏幕：两边再各来一块画框
    for (let x = 3.75; x < wide / 2; x += 1.1) for (const sgn of [-1, 1]) { const o = sgn > 0 ? x : -x - 0.75; R(o, 1.25, 0.75, 0.62, '#8a5d4a'); R(o + 0.05, 1.3, 0.65, 0.52, '#c9e2ec'); R(o + 0.05, 1.3, 0.65, 0.2, '#7fae8a'); R(o + 0.4, 1.62, 0.12, 0.12, '#fff0b8'); }
    return c;
  }
  function drawEasel(m) {                                        // 画架：画到一半的胡萝卜
    const c = mk(0.95 * m, 1.62 * m), g = c.getContext('2d'), H = c.height, R = (x, y, w, h, col) => { g.fillStyle = col; const x0 = Math.round(x * m), y0 = Math.round(H - (y + h) * m); g.fillRect(x0, y0, Math.max(1, Math.round((x + w) * m) - x0), Math.max(1, Math.round(H - y * m) - y0)); };
    for (let i = 0; i < 1.55 * m; i++) { const t = i / (1.55 * m), y = H - i - 1; g.fillStyle = '#7d5142'; g.fillRect(Math.round((0.08 + 0.33 * t) * m), y, 3, 1); g.fillRect(Math.round((0.85 - 0.33 * t) * m), y, 3, 1); g.fillStyle = '#b57e58'; g.fillRect(Math.round((0.08 + 0.33 * t) * m), y, 2, 1); g.fillRect(Math.round((0.85 - 0.33 * t) * m), y, 1, 1); }
    R(0.1, 0.62, 0.76, 0.05, '#c99768'); R(0.13, 0.67, 0.7, 0.72, '#4a3558'); R(0.145, 0.685, 0.67, 0.69, '#fdf3e0'); R(0.145, 0.685, 0.67, 0.16, '#d9c3e6'); R(0.145, 0.845, 0.67, 0.02, '#b79fd0');
    for (let i = 0; i < 0.4 * m; i++) { const t = i / (0.4 * m), w = Math.round((0.03 + 0.16 * Math.sqrt(t)) * m); g.fillStyle = '#ff8a34'; g.fillRect(Math.round(0.47 * m - w / 2), Math.round(H - (0.76 + 0.4 * t) * m), w, 1); g.fillStyle = '#d9602a'; g.fillRect(Math.round(0.47 * m + w / 2) - Math.max(1, w >> 2), Math.round(H - (0.76 + 0.4 * t) * m), Math.max(1, w >> 2), 1); }
    R(0.4, 1.16, 0.04, 0.13, '#5fbf4a'); R(0.46, 1.16, 0.04, 0.17, '#4aa045'); R(0.52, 1.16, 0.04, 0.12, '#6fcf5a'); R(0.42, 1.0, 0.03, 0.02, '#ffc48a'); R(0.44, 0.92, 0.03, 0.02, '#ffc48a'); R(0.42, 1.39, 0.12, 0.07, '#b57e58');
    return c;
  }
  function drawBust(m) {                                         // 石膏圆锥、圆球放在台子上
    const c = mk(0.8 * m, 1.4 * m), g = c.getContext('2d'), H = c.height, R = (x, y, w, h, col) => { g.fillStyle = col; const x0 = Math.round(x * m), y0 = Math.round(H - (y + h) * m); g.fillRect(x0, y0, Math.max(1, Math.round((x + w) * m) - x0), Math.max(1, Math.round(H - y * m) - y0)); };
    R(0.08, 0, 0.07, 0.8, '#7d5142'); R(0.65, 0, 0.07, 0.8, '#7d5142'); R(0.1, 0.3, 0.6, 0.05, '#8f6250'); R(0.02, 0.78, 0.76, 0.06, '#c99768'); R(0.02, 0.755, 0.76, 0.03, '#8a5d4a');
    const hh = 0.42 * m; for (let i = 0; i < hh; i++) { const w = Math.round(0.34 * m * i / hh), y = Math.round(H - 0.84 * m - hh + i), x = Math.round(0.24 * m - w / 2); g.fillStyle = '#f4eef6'; g.fillRect(x, y, w, 1); g.fillStyle = '#c3b6d6'; g.fillRect(x + Math.round(w * 0.62), y, Math.ceil(w * 0.38), 1); }
    const q = 0.13 * m, X = 0.56 * m, Y = H - 0.84 * m - q; for (let y = -Math.ceil(q); y <= q; y++) for (let x = -Math.ceil(q); x <= q; x++) if (x * x + y * y < q * q) { const l = (x + y * 1.1) / q + (BAY[((y + 32) & 3) * 4 + ((x + 32) & 3)] / 16 - 0.5) * 0.5; g.fillStyle = l > 0.55 ? '#b3a4ca' : l > -0.35 ? '#ddd3e8' : '#fbf6fc'; g.fillRect(Math.round(X + x), Math.round(Y + y), 1, 1); }
    return c;
  }

  // ---------- 场景 ----------
  const DITHER = 'float bay(vec2 p){p=mod(floor(p),4.0);float v=0.0;vec2 a=mod(p,2.0),b=floor(p/2.0);v=(a.x==a.y?(a.x<0.5?0.0:1.0):(a.x>0.5?2.0:3.0))*4.0+(b.x==b.y?(b.x<0.5?0.0:1.0):(b.x>0.5?2.0:3.0));return (v+0.5)/16.0;}';
  const VERT = 'varying vec3 P;void main(){P=(modelMatrix*vec4(position,1.0)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
  const shader = (frag) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DITHER + 'varying vec3 P;' + frag, extensions: { derivatives: true } });
  function tex(c) { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; }
  // 和屏幕像素对齐的贴片
  class Sprite {
    constructor(scene, order = 0) { this.m = new THREE.Mesh(QUAD(), new THREE.MeshBasicMaterial({ transparent: false, alphaTest: 0.5 })); this.m.renderOrder = order; scene.add(this.m); this.w = this.h = 1; }
    set(c) { if (this.m.material.map) this.m.material.map.dispose(); this.m.material.map = tex(c); this.m.material.needsUpdate = true; this.w = c.width; this.h = c.height; }
    put(x, y, z, ax = 0.5, ay = 1, dx = 0, dy = 0) {
      const L = G.L, ppm = L.f / (CAM_Z - z), sx = Math.round(L.cx + (x - L.camX) * ppm - ax * this.w) + dx, sy = Math.round(L.r - (y - L.camY) * ppm - ay * this.h) + dy;
      this.m.position.set(L.camX + (sx + this.w / 2 - L.cx) / ppm, L.camY - (sy + this.h / 2 - L.r) / ppm, z); this.m.scale.set(this.w / ppm, this.h / ppm, 1);
    }
  }
  let quad = null; const QUAD = () => quad || (quad = new THREE.PlaneGeometry(1, 1));
  const flat = (col) => new THREE.MeshBasicMaterial({ color: col });
  function box(p, x, y, z, w, h, d, top, front, sideC) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [sideC, sideC, top, front, front, front].map(flat)); m.position.set(x, y, z); p.add(m); return m; }

  function makePaddle(s, [face, side, shine]) {
    const p = new THREE.Group(), disc = (r, h, a, b, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 22), [flat(b), flat(a), flat(a)]); m.rotation.x = Math.PI / 2; m.position.z = z; p.add(m); };
    disc(0.099, 0.006, '#2f1c36', '#2f1c36', -0.012); disc(0.09, 0.02, '#d8a062', '#a86f48', 0); disc(0.082, 0.012, face, side, 0.009);
    const hi = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10), flat(shine)); hi.position.set(-0.03, 0.03, 0.0165); hi.scale.set(1.2, 0.7, 1); hi.rotation.z = 0.7; p.add(hi);
    const hd = (w, h, d, y, z, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [flat('#8a5640'), flat('#8a5640'), flat(col), flat(col), flat(col), flat(col)]); m.position.set(0, y, z); p.add(m); }; hd(0.05, 0.13, 0.012, -0.13, -0.014, '#2f1c36'); hd(0.032, 0.12, 0.026, -0.125, 0.004, '#c98d55'); hd(0.033, 0.02, 0.028, -0.175, 0.004, '#8a5640');
    p.scale.setScalar(1.12); s.add(p); return p;
  }
  function buildScene() {
    const s = G.scene = new THREE.Scene(); s.background = new THREE.Color('#38294f');
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 10), shader(`void main(){
      float w=.22,i=floor(P.x/w),off=fract(sin(i*12.98)*437.5),j=floor(P.z/1.5+off*3.),h=fract(sin(i*7.1+j*31.7)*913.3);
      vec3 c=mix(vec3(.60,.38,.33),vec3(.68,.45,.36),step(.5,h));if(h>.82)c=vec3(.55,.34,.32);
      float e=abs(fract(P.x/w+.5)-.5)*w,fx=fwidth(P.x)*.55;float zz=abs(fract(P.z/1.5+off*3.+.5)-.5)*1.5,fz=fwidth(P.z)*.55;
      if(e<max(.006,fx)||zz<max(.006,fz))c=vec3(.43,.26,.30);
      float l=1.-length(P.xz*vec2(.34,.36)-vec2(0.,.1)),t=bay(gl_FragCoord.xy);c*=.72+.14*clamp(floor(l*3.2+t),0.,3.);
      vec2 q=abs(P.xz-vec2(.05,.05))-vec2(.72,1.3);float sh=1.-max(q.x,q.y)/.3;if(sh>t)c*=vec3(.62,.58,.72);
      gl_FragColor=vec4(c,1.);}`));
    floor.rotation.x = -Math.PI / 2; s.add(floor);
    G.wall = new Sprite(s); G.easel = new Sprite(s); G.bust = new Sprite(s); G.wall.m.material.alphaTest = 0;
    // 球台：台面的线至少 1 像素宽
    const top = new THREE.Mesh(new THREE.PlaneGeometry(PP.W, PP.L), shader(`void main(){
      vec2 h=vec2(${PP.W / 2},${PP.L / 2}),d=h-abs(P.xz),f=fwidth(P.xz);float t=bay(gl_FragCoord.xy);
      vec3 c=mix(vec3(.15,.42,.60),vec3(.20,.52,.68),step(t,clamp(.5-P.z*.42+P.x*.12,0.,1.)));
      float g=P.x*.7-P.z*.35;if(abs(g+.32)<.055||abs(g+.18)<.02)c=mix(c,vec3(.36,.66,.78),step(t,.55));
      if(d.x<max(.02,f.x*1.1)||d.y<max(.02,f.y*1.05)||abs(P.x)<max(.004,f.x*.5))c=vec3(.96,.96,.92);
      gl_FragColor=vec4(c,1.);}`)); top.rotation.x = -Math.PI / 2; top.position.y = PP.H; s.add(top);
    box(s, 0, PP.H - 0.022, 0, PP.W, 0.04, PP.L, '#2a6f98', '#1d4a72', '#173c60'); box(s, 0, PP.H - 0.075, 0, PP.W - 0.12, 0.07, PP.L - 0.14, '#1b2c50', '#22345c', '#16243f');
    for (const x of [-0.6, 0.6]) for (const z of [-1.05, 1.05]) { box(s, x, 0.35, z, 0.06, 0.7, 0.06, '#4b5a80', '#46547a', '#2e3a5c'); box(s, x, 0.03, z, 0.1, 0.06, 0.12, '#2b2440', '#2b2440', '#1f1a30'); }
    for (const z of [-1.05, 1.05]) box(s, 0, 0.2, z, 1.2, 0.04, 0.04, '#4b5a80', '#3b486c', '#2e3a5c');
    // 球网：顶边会被球撞得晃
    G.net = new THREE.Mesh(new THREE.PlaneGeometry(PP.W + 0.3, PP.NET, 36, 1), new THREE.MeshBasicMaterial({ alphaTest: 0.5, side: THREE.DoubleSide })); G.net.position.set(0, PP.H + PP.NET / 2, 0); s.add(G.net); G.netV = 0; G.netA = 0; G.netX = 0;
    for (const x of [-1, 1]) { box(s, x * (PP.W / 2 + 0.15), PP.H + 0.075, 0, 0.022, 0.17, 0.03, '#d8dcec', '#8f98b8', '#5a648a'); box(s, x * (PP.W / 2 + 0.08), PP.H - 0.03, 0, 0.16, 0.04, 0.05, '#8f98b8', '#5a648a', '#464f72'); }
    // 影子、球、拖尾
    const sh = () => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 14), new THREE.MeshBasicMaterial({ color: '#12233f', transparent: true, opacity: 0.55, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; s.add(m); return m; };
    G.shBall = sh(); G.shTutu = sh(); G.shTutu.material.color.set('#2c1c3c'); G.shTutu.position.set(0, 0.006, PLANE); G.shTutu.scale.set(0.36, 0.16, 1);
    G.tutu = new Sprite(s); G.ballS = new Sprite(s, 4); G.trail = []; for (let i = 0; i < 9; i++) { const t = new Sprite(s, 3); t.m.material.alphaTest = 0; t.set(G.dot || (G.dot = (() => { const c = mk(1, 1), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); return c; })())); G.trail.push(t); }
    G.padM = makePaddle(s, ['#df463e', '#9c2a38', '#f47a68']); G.padT = makePaddle(s, ['#3a78dc', '#234f9e', '#7db4f6']);
    G.cam = new THREE.PerspectiveCamera(); G.cam.matrixAutoUpdate = true;
  }

  // ---------- 布局：算出低分辨率画布大小、镜头 ----------
  function layout() {
    const box = G.root.getBoundingClientRect(), dpr = Math.min(4, window.devicePixelRatio || 1), bw = Math.max(160, box.width), bh = Math.max(90, box.height), rot = bh > bw * 1.15 && COARSE;
    const aw = rot ? bh : bw, ah = rot ? bw : bh, sh = Math.min(ah, aw / WIDE_MIN), sw = Math.min(aw, sh * WIDE_MAX), W0 = sw * dpr, H0 = sh * dpr;                // 画面永远是横的：16:9，手机横屏可以再宽一点；手机竖着拿就整个转过来
    const S = Math.max(1, Math.round(Math.min(W0, H0) / 250)), W = Math.ceil(W0 / S - 0.01), H = Math.ceil(H0 / S - 0.01), css = S / dpr, key = [W, H, css, rot, sw, sh].join(); if (G.L && G.L.key === key) return;
    const dN = CAM_Z - PP.L / 2, near = H * 0.912, f = near / PP.W * dN, camY = 2.1;
    const r = -H * 0.1;                                                          // 地平线在画面上面：球台靠上，下面留一大块给球拍
    G.L = { key, W, H, S, css, rot, sw, sh, f, camY, r, cx: W / 2, camX: G.L ? G.L.camX : 0, near };
    for (const c of [G.gl, G.ui]) { c.style.width = W * css + 'px'; c.style.height = H * css + 'px'; }
    Object.assign(G.stage.style, { width: sw + 'px', height: sh + 'px', transform: 'translate(-50%,-50%)' + (rot ? ' rotate(90deg)' : '') }); G.ui.width = W; G.ui.height = H; G.rd.setPixelRatio(1); G.rd.setSize(W, H, false);
    G.stage.style.setProperty('--px', css + 'px');
    const n = 0.5, fr = 16, k = n / f; G.cam.projectionMatrix.makePerspective(-W / 2 * k, W / 2 * k, r * k, -(H - r) * k, n, fr); G.cam.projectionMatrixInverse.copy(G.cam.projectionMatrix).invert();
    const wz = PP.WALL_Z - 0.1, mw = f / (CAM_Z - wz), tall = camY + r / mw + 0.05; G.wallZ = wz; G.wall.set(drawWall(mw, W / mw + 0.7, Math.max(2.6, tall)));
    const mp = f / (CAM_Z + 2.95); G.easel.set(drawEasel(mp)); G.bust.set(drawBust(mp));
    const nm = f / CAM_Z, nc = mk(Math.round((PP.W + 0.3) * nm), Math.max(6, Math.round(PP.NET * nm))), g = nc.getContext('2d');
    for (let y = 0; y < nc.height; y++) for (let x = 0; x < nc.width; x++) { const t = y < 3 ? (y === 2 ? '#c9cfe2' : '#ffffff') : (x + y) % 4 === 0 || (x - y + 400) % 4 === 0 ? (y > nc.height - 2 ? '#1a2646' : '#23325a') : null; if (t) { g.fillStyle = t; g.fillRect(x, y, 1, 1); } }
    if (G.net.material.map) G.net.material.map.dispose(); G.net.material.map = tex(nc); G.net.material.needsUpdate = true;
    G.doll.resize(f / (CAM_Z - PLANE)); G.tutu.set(G.doll.cv); G.dollT = 0; G.balls = {};
    G.btns.forEach(b => b.paint());
  }
  const project = (x, y, z) => { const L = G.L, k = L.f / (CAM_Z - z); return [L.cx + (x - L.camX) * k, L.r - (y - L.camY) * k, k]; };
  function ballTex(n) {
    if (G.balls[n]) return G.balls[n]; const c = mk(n + 2, n + 2), g = c.getContext('2d'), r = n / 2, o = r + 1;
    const ins = (x, y, q) => (x + 0.5 - o) ** 2 + (y + 0.5 - o) ** 2 <= q * q;
    for (let y = 0; y < n + 2; y++) for (let x = 0; x < n + 2; x++) { if (ins(x, y, r + 0.08)) { const l = (x + y + 1 - 2 * o) / n; g.fillStyle = l > 0.42 ? '#d8622c' : l < -0.32 ? '#ffd9a0' : '#ff9a3f'; } else if (ins(x, y, r + 1.02)) g.fillStyle = '#4a2338'; else continue; g.fillRect(x, y, 1, 1); }
    if (n > 3) { g.fillStyle = '#fffaf0'; const q = Math.max(1, n >> 2); g.fillRect(Math.floor(1 + n * 0.25), Math.floor(1 + n * 0.22), q, q); }
    return G.balls[n] = c;
  }

  // ---------- 图图的动作 ----------
  function poseTutu(now) {
    const g = G.game, a = g.ai, T = G.T, dt = T.dt, since = g.t - a.swing; let hx = a.x + 0.47, hy = 1.04 + Math.sin(now * 2.6) * 0.012, hz = PAD_Z, sp = 9, face = 'calm';      // (hx,hy,hz) = 她的球拍要去的地方
    if (g.phase === 'serve' && g.who === 1) { const b = g.ball; hx = b.x + (g.toss ? 0.03 : 0.1); hy = b.y - (g.toss ? 0.05 : 0.16); sp = 12; }
    else if (a.plan) { const c = a.plan, left = c.t - g.t, sm = c.smash ? 1 : 0; hz = c.z - 0.02; if (left > 0.13) { hx = c.x + 0.1; hy = c.y - 0.03 + sm * 0.26; hz -= 0.12; sp = 11; } else { hx = c.x; hy = c.y; sp = 34; } face = sm ? 'fire' : 'calm'; }
    if (since < 0.3 && a.swingC) { const c = a.swingC, k = ppClamp(since / 0.13, 0, 1); hx = c.x - 0.2 * k; hy = c.y + (T.smash ? -0.24 : 0.14) * k; hz = c.z + 0.16 * k; sp = 40; if (T.smash) face = 'fire'; }
    if (g.phase === 'serve') T.joy = T.sad = 0;
    let hop = 0; if (T.joy > 0) { T.joy -= dt; face = 'happy'; hop = Math.abs(Math.sin(T.joy * 9)) * 0.09; hx = a.x + 0.47; hy = 1.3 + Math.abs(Math.sin(T.joy * 9 - 0.5)) * 0.14; hz = PAD_Z; }
    if (T.sad > 0) { T.sad -= dt; hx = a.x + 0.46; hy = 0.9; hz = PAD_Z; face = T.sad > 0.9 ? 'blink' : 'calm'; }
    if (g.t - a.bonk < 0.7) face = 'ouch';
    if (face === 'calm' && now % 3.7 < 0.13) face = 'blink';
    const k = 1 - Math.exp(-dt * sp); const ox = T.hx, oz = T.hz; T.hx += (hx - T.hx) * k; T.hy += (hy - T.hy) * k; T.hz += (hz - T.hz) * k;
    { const q = 1 - Math.exp(-dt * 16), vx = (T.hx - ox) / dt, vz = (T.hz - oz) / dt; T.rz += (ppClamp(-vx * 0.16, -0.8, 0.8) - T.rz) * q; T.rx += (ppClamp(vz * 0.18, -0.3, 0.7) - T.rx) * q; G.padT.position.set(T.hx, T.hy, T.hz); G.padT.rotation.set(0.12 + T.rx, T.rz * 0.5, T.rz - 0.28); }
    const run = Math.min(1, Math.abs(a.vx) / 0.9); T.ph += dt * (6 + run * 14) * (run > 0.12 ? 1 : 0); const bob = run > 0.12 ? Math.abs(Math.sin(T.ph)) * 0.028 : 0;
    const spring = (o, v, want, st, dm) => { T[v] += ((want - T[o]) * st - T[v] * dm) * dt; T[o] += T[v] * dt; };
    spring('lean', 'leanV', ppClamp(a.vx * 0.05, -0.1, 0.1) + (since < 0.25 ? -0.04 : 0), 160, 17); spring('hair', 'hairV', (hop + bob) * -260 - Math.abs(a.vx) * 9, 130, 8);
    const bk = ppClamp(1 - (g.t - a.bonk) / 0.25, 0, 1); spring('sq', 'sqV', 1 - bk * 0.08, 300, 16);
    T.y = hop + bob; T.steps = run > 0.12 ? Math.floor(T.ph / Math.PI) : T.steps; if (T.steps !== T.lastStep) { T.lastStep = T.steps; Snd.any('floor', 0.07, 0.8, a.x * 0.4); }
    G.dollT -= dt; if (G.dollT > 0) return; G.dollT = 1 / 26;
    G.doll.draw({ lean: T.lean, sq: ppClamp(T.sq, 0.88, 1.06), hair: ppClamp(T.hair, -34, 26), face });
    G.tutu.m.material.map.needsUpdate = true;
  }
  function emote(name, sec = 1.2) { G.T.emo = name; G.T.emoT = G.T.emoN = sec; Snd.play('pop', 0.35, name === 'anger' ? 0.7 : 1); }

  // ---------- 粒子 ----------
  function burst(x, y, z, n, cols, sp, up = 0.6, life = 0.35) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = sp * (0.4 + Math.random() * 0.6); G.parts.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 + up, vz: 0, t: life * (0.6 + Math.random() * 0.5), g: 5, s: Math.random() < 0.35 ? 2 : 1, c: cols[(Math.random() * cols.length) | 0] }); } }

  // ---------- 比赛事件 → 声音和特效 ----------
  function onGame(e, d) {
    const T = G.T, pan = (d.x || 0) * 0.5, v = Math.min(1, 0.25 + (d.hit || 0) / 5);
    if (e === 'table') { Snd.any('table', v, d.z > 0 ? 1 : 0.94, pan); burst(d.x, PP.H + 0.02, d.z, 4, ['#ffffff', '#b8e2f2'], 0.5, 0.5, 0.2); }
    else if (e === 'floor') Snd.any('floor', v * 0.6, 1, pan);
    else if (e === 'wall') Snd.any('floor', v * 0.5, 0.8, pan);
    else if (e === 'net') { Snd.play('net', 0.9, 1, pan); G.netX = d.x; G.netV = Math.min(9, 2 + d.hit); }
    else if (e === 'cord') { Snd.play('cord', 0.7, 1, pan); G.netX = d.x; G.netV = 4; if (T.emoT <= 0) emote('bang', 0.6); }
    else if (e === 'bonk') { Snd.play('bonk', 0.9); burst(d.x, d.y, PLANE + 0.1, 12, ['#ffd75a', '#ffffff', '#ff8a34'], 1.4); shake(2); emote('anger', 1.5); }
    else if (e === 'hit') {
      Snd.any('pad', 0.55 + 0.4 * d.power, 0.92 + 0.25 * d.power, pan); T.smash = d.who === 1 && d.smash;
      if (d.smash) { Snd.play('smash', 0.75, 1, pan); shake(3); G.game.slow = 0.25; G.slowT = 0.07; burst(d.x, d.y, d.z, 14, ['#ffd75a', '#ffffff', '#ff8a34', '#e2483f'], 1.9); G.hot = 0.6; }
      else burst(d.x, d.y, d.z, 3 + d.power * 5 | 0, ['#ffffff', '#ffd75a'], 0.9);
      if (d.who === 0) G.taught = true; if (d.who === 0 && d.smash && G.game.lv.move > 1) emote('sweat', 0.8); if (d.who === 1 && G.game.rally === 10) emote('note', 1);
    } else if (e === 'windup') { emote('bang', 0.7); G.T.smash = true; }
    else if (e === 'point') {
      G.flip = [d.who, 0.32]; Snd.play('flip', 0.8);
      if (d.who === 0) { Snd.play('win1', 0.5); if (d.why !== 'ace' || G.game.ai.bonk < G.game.t - 0.3) emote(d.rally > 7 ? 'anger' : d.why === 'ace' ? 'bang' : 'sweat', 1.3); T.sad = 1.3; }
      else { Snd.play('lose1', 0.45); T.joy = 1.25; emote(d.rally > 7 ? 'heart' : 'note', 1.3); }
    } else if (e === 'whiff') { if (T.emoT <= 0) emote('sweat', 0.9); }
    else if (e === 'toss') Snd.play('tap', 0.25, 0.8);
    else if (e === 'over') finish(d);
  }
  function shake(n) { if (!reduce) G.shk = n; }

  // ---------- 流程：选难度 → 打球 → 结果 ----------
  function show(name) { G.view = name; G.set = false; refresh(); G.btns.forEach(b => b.paint()); }
  function refresh() { G.root.dataset.view = G.set ? 'set' : G.view; G.btns.forEach(b => { b.el.hidden = !b.on.includes(G.view) || (b.id === 'leave' && !G.opts.onClose) || (b.row != null && (!G.set || (b.row === 1 && G.touch))); }); }
  function begin(level) {
    G.level = level; G.game = new PPGame({ level, target: G.opts.target || 7, on: onGame }); Object.assign(G.game.pad, { tx: G.aim[0], tz: G.aim[1] }); G.confetti = []; G.T.joy = G.T.sad = 0; G.end = null; show('play'); emote('bang', 0.9); G.game.start();
  }
  function finish(d) {
    G.end = Object.assign({ t: 0 }, d); show('end'); Snd.play(d.win ? 'victory' : 'defeat', 0.6); G.T.joy = d.win ? 0 : 6; G.T.sad = d.win ? 6 : 0; emote(d.win ? 'dots' : 'heart', 2.4);
    if (d.win) for (let i = 0; i < 90; i++) G.confetti.push({ x: Math.random() * G.L.W, y: -Math.random() * G.L.H * 0.9, v: 26 + Math.random() * 34, p: Math.random() * 6, c: ['#ffd75a', '#e2483f', '#3f86e8', '#5fbf4a', '#fff8ec', '#ff9bb5'][i % 6] });
    if (G.opts.onEnd) G.opts.onEnd({ win: d.win, score: d.score, best: d.best, level: G.level });
  }

  // ---------- 界面：都画在同一张小画布上 ----------
  function panel(g, x, y, w, h, bg, hi, lo) { g.fillStyle = '#2a1c33'; g.fillRect(x + 1, y, w - 2, h); g.fillRect(x, y + 1, w, h - 2); g.fillStyle = bg; g.fillRect(x + 1, y + 1, w - 2, h - 2); g.fillStyle = hi; g.fillRect(x + 1, y + 1, w - 2, 1); g.fillStyle = lo; g.fillRect(x + 1, y + h - 3, w - 2, 2); }
  function drawScore(g) {
    const L = G.L, y = 4, game = G.game;                                       // 比分在两个角上，中间留给图图
    for (const s of [0, 1]) {
      const w = 28, x = s ? L.W - 82 : 44, sc = game.score[s], fl = G.flip && G.flip[0] === s ? G.flip[1] / 0.32 : 0; panel(g, x, y, w, 21, s ? '#2f62b8' : '#c93b3b', s ? '#5a94ea' : '#ef6d5c', s ? '#234a8f' : '#982c38');
      const n = sc - (fl > 0.5 ? 1 : 0), st = String(n), tw = st.length * 11 - 1, x0 = x + ((w - tw) >> 1); for (let i = 0; i < st.length; i++) glyph(g, DIG[+st[i]], x0 + i * 11, y + 3, 2, '#fff8ec');
      g.fillStyle = 'rgba(42,28,51,.45)'; g.fillRect(x + 1, y + 10, w - 2, 1); if (fl > 0) { const h = Math.round(Math.abs(fl - 0.5) * 2 * 10); g.fillStyle = s ? '#5a94ea' : '#ef6d5c'; if (fl > 0.5) g.fillRect(x + 1, y + 10 - (10 - h), w - 2, 10 - h); else g.fillRect(x + 1, y + 11 + h, w - 2, Math.max(0, 9 - h)); }
      if (s) g.drawImage(G.face, x + w + 2, y - 2); else icon(g, 'paddle', x - 13, y + 5);
      if (game.phase !== 'over' && game.server() === s && game.phase !== 'dead') { const bx = s ? x + w - 7 : x + 1, by = y + 18; g.fillStyle = '#4a2338'; g.fillRect(bx, by + 1, 6, 4); g.fillRect(bx + 1, by, 4, 6); g.fillStyle = '#ff9a3f'; g.fillRect(bx + 1, by + 1, 4, 4); g.fillStyle = '#fff3d8'; g.fillRect(bx + 1, by + 1, 2, 1); }
    }
  }
  function drawUI(dt, now) {
    const g = G.ui.getContext('2d'), L = G.L, T = G.T; g.clearRect(0, 0, L.W, L.H);
    for (let i = G.parts.length - 1; i >= 0; i--) { const p = G.parts[i]; p.t -= dt; if (p.t <= 0) { G.parts.splice(i, 1); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; const [x, y] = project(p.x, p.y, p.z); g.fillStyle = p.c; g.fillRect(x | 0, y | 0, p.s, p.s); }
    if (T.emoT > 0) {                                                       // 头上的气泡
      T.emoT -= dt; const ic = ICON[T.emo], w = Math.max(...ic.map(r => r.length)), h = ic.length, [hx, hy] = [G.headX, G.headY], pop = Math.min(1, (T.emoN - T.emoT) / 0.09), bw = w + 8, bh = h + 7, x = Math.round(hx + 13), y = Math.max(2, Math.round(hy - 2 - (1 - pop) * -4));
      g.fillStyle = '#2a1c33'; g.fillRect(x + 1, y, bw - 2, bh); g.fillRect(x, y + 1, bw, bh - 2); g.fillStyle = '#fff8ec'; g.fillRect(x + 1, y + 1, bw - 2, bh - 2); g.fillStyle = '#2a1c33'; g.fillRect(x - 1, y + bh - 3, 3, 3); g.fillRect(x - 2, y + bh - 1, 2, 2); g.fillStyle = '#fff8ec'; g.fillRect(x, y + bh - 4, 3, 2); if (pop >= 1) icon(g, T.emo, x + ((bw - w) >> 1), y + 3 + (T.emo === 'note' || T.emo === 'heart' ? Math.round(Math.sin(now * 9) * 0.6) : 0));
    }
    if (G.view !== 'menu') drawScore(g);
    const game = G.game;
    if (G.view === 'play' && game.phase === 'serve' && game.who === 0 && !game.toss && !G.taught) {            // 第一次发球：小手示范往前一挥
      G.idle += dt; if (G.idle > 0.9) { const t = (now % 1.5) / 1.5, k = t < 0.3 ? 0 : t < 0.55 ? (t - 0.3) / 0.25 : 1, [x, y] = project(game.pad.x, game.pad.y, game.pad.z), up = Math.round(k * k * 34); if (t < 0.9) { if (k > 0) { g.fillStyle = 'rgba(255,248,236,.55)'; for (let i = 0; i < up; i += 4) g.fillRect(Math.round(x + 22), Math.round(y + 26 - i), 2, 2); } icon(g, 'hand', Math.round(x + 18), Math.round(y + 24 - up)); } }
    } else G.idle = 0;
    if (G.end) {
      const e = G.end; e.t += dt; for (const c of G.confetti) { c.y += c.v * dt; if (c.y > L.H) c.y -= L.H * 1.1; g.fillStyle = c.c; const w = Math.abs(Math.sin(now * 5 + c.p)) > 0.5 ? 3 : 1; g.fillRect(Math.round(c.x + Math.sin(now * 2 + c.p) * 4), Math.round(c.y), w, 2); }
      const word = e.win ? 'WIN' : 'LOSE', s = Math.max(3, Math.min(6, Math.floor(L.W / 48))), st = 6 * s + 2, tw = word.length * st - s - 2, x0 = Math.round(L.cx - tw / 2), y0 = Math.round(L.H * 0.56);
      for (let i = 0; i < word.length; i++) { const k = ppClamp((e.t - i * 0.09) / 0.22, 0, 1); if (k <= 0) continue; const y = y0 - Math.round((1 - k) * 30 + (k >= 1 ? Math.max(0, Math.sin(now * 5 - i * 0.7)) * 2 : 0)), x = x0 + i * st; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1], [0, 2], [1, 2], [-1, 2], [0, 3]]) glyph(g, LET[word[i]], x + a, y + b, s, '#2a1c33'); glyph(g, LET[word[i]], x, y, s, e.win ? '#ffd75a' : '#a9b8e8'); g.save(); g.beginPath(); g.rect(x, y, 5 * s, 3 * s); g.clip(); glyph(g, LET[word[i]], x, y, s, e.win ? '#fff0b0' : '#dbe4ff'); g.restore(); }
    }
    if (G.set) drawSet(g);
    if (G.flip) { G.flip[1] -= dt; if (G.flip[1] <= 0) G.flip = null; }
  }
  const SET = { w: 142, row: 28 }, setAt = () => [Math.round(G.L.cx - SET.w / 2), Math.round(G.L.H * 0.385)];      // 操作设置面板，画布多大都在中间
  function drawSet(g) {
    const rows = G.touch ? 1 : 2, [x0, y0] = setAt(); panel(g, x0, y0, SET.w, 8 + rows * SET.row, '#57446f', '#7d679a', '#3d2f54');
    for (let i = 0; i < rows; i++) {
      const [ic, max] = ROWS[i], n = i ? max + 1 : max, v = PREF[prefKey(i)] + (i ? 1 : 0), y = y0 + 8 + i * SET.row, w = Math.max(...ICON[ic].map(r => r.length)); icon(g, ic, x0 + 9 + ((15 - w) >> 1), y + 10 - (ICON[ic].length >> 1));
      for (let k = 0; k < n; k++) { const x = x0 + 86 - ((n * 11 - 2) >> 1) + k * 11; g.fillStyle = '#2a1c33'; g.fillRect(x, y + 5, 9, 10); g.fillStyle = k < v ? '#ff9a3f' : '#3d2f54'; g.fillRect(x + 1, y + 6, 7, 8); if (k < v) { g.fillStyle = '#ffd9a0'; g.fillRect(x + 1, y + 6, 7, 1); } }
    }
  }
  function button(id, on, label, w, h, paint, fn, cls) {
    const el = document.createElement('button'), c = mk(w, h); el.type = 'button'; el.className = 'pp-b ' + (cls || ''); el.setAttribute('aria-label', label); el.appendChild(c); (cls === 'top' ? G.topbar : cls === 'left' ? G.leftbar : cls ? G.stage : G.bar).appendChild(el);
    const at = Array.isArray(cls) && cls; if (at) el.className = 'pp-b pp-at';
    const b = { id, on, el, paint() { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); paint(g, w, h); c.style.width = `calc(var(--px) * ${w})`; c.style.height = `calc(var(--px) * ${h})`; if (at && G.L) { const [x, y] = setAt(); el.style.left = `calc(var(--px) * ${x + at[0] + w / 2})`; el.style.top = `calc(var(--px) * ${y + at[1] + h / 2})`; } } };
    el.addEventListener('click', (e) => { e.stopPropagation(); Snd.wake(); Snd.play('tap', 0.5); fn(b); }); el.addEventListener('pointerdown', (e) => { e.stopPropagation(); Snd.wake(); device(e); }); G.btns.push(b); return b;
  }
  function buildUI() {
    const cream = (g, w, h) => panel(g, 0, 0, w, h, '#fff0d2', '#ffffff', '#e0bd92'), dark = (g, w, h) => panel(g, 0, 0, w, h, '#57446f', '#7d679a', '#3d2f54');
    [0, 1, 2].forEach(i => button('lv' + i, ['menu'], ['简单', '普通', '困难'][i], 48, 27, (g, w, h) => { cream(g, w, h); const n = i + 1, tw = n * 11 - 2, x = (w - tw) >> 1; for (let k = 0; k < n; k++) icon(g, 'carrot', x + k * 11, 7); }, () => begin(i)));
    button('again', ['end'], '再来一局', 48, 27, (g, w, h) => { panel(g, 0, 0, w, h, '#e8653f', '#ff9a6a', '#b0442f'); icon(g, 'again', 19, 8); }, () => begin(G.level));
    button('menu', ['end'], '选难度', 34, 27, (g, w, h) => { cream(g, w, h); icon(g, 'carrot', 12, 7); }, () => { G.end = null; G.confetti = []; G.T.joy = G.T.sad = 0; G.game = new PPGame({ on: onGame }); show('menu'); });
    button('mute', ['menu', 'play', 'end'], '声音', 20, 20, (g, w, h) => { dark(g, w, h); icon(g, Snd.muted ? 'sndOff' : 'sndOn', 6, 5); }, (b) => { Snd.toggle(); b.paint(); }, 'top');
    button('set', ['menu', 'play', 'end'], '操作设置', 20, 20, (g, w, h) => { dark(g, w, h); icon(g, G.set ? 'ok' : 'gear', 6, G.set ? 6 : 5); }, () => setting(!G.set), 'top');
    ROWS.forEach(([, max], row) => [-1, 1].forEach(d => { button((d < 0 ? 'minus' : 'plus') + row, ['menu', 'play', 'end'], (row ? '灵敏度' : '自动对准') + (d < 0 ? '减' : '加'), 20, 20, (g, w, h) => { g.globalAlpha = PREF[prefKey(row)] === (d < 0 ? 0 : max) ? 0.4 : 1; cream(g, w, h); icon(g, d < 0 ? 'minus' : 'plus', 7, d < 0 ? 8 : 6); g.globalAlpha = 1; }, () => setPref(row, d), [d < 0 ? 32 : 119, 8 + row * SET.row]).row = row; }));
    button('leave', ['menu', 'play', 'end'], '离开', 20, 20, (g, w, h) => { dark(g, w, h); icon(g, 'close', 6, 5); }, () => { const f = G.opts.onClose; close(); f && f(); }, 'left');
  }
  // 图图的小头像（给比分牌用）
  function makeFace(sheet) { const A = PP_ASSETS, n = 24, big = mk(A.w, A.h), g = big.getContext('2d'); g.drawImage(sheet, 0, 0, A.w, A.h, 0, 0, A.w, A.h); const s = mk(n, n), h = s.getContext('2d'); h.imageSmoothingQuality = 'high'; h.drawImage(big, 100 * A.q, 14 * A.q, 176 * A.q, 176 * A.q, 1, 1, n - 2, n - 2); const im = h.getImageData(0, 0, n, n), d = im.data, lut = G.doll.lut, on = []; for (let i = 0; i < n * n; i++) { const o = i * 4, y = (i / n) | 0; on[i] = d[o + 3] > 120 && y < n - 3; if (on[i]) { const q = ((d[o] >> 3) << 10 | (d[o + 1] >> 3) << 5 | (d[o + 2] >> 3)) * 3; d[o] = lut[q]; d[o + 1] = lut[q + 1]; d[o + 2] = lut[q + 2]; } d[o + 3] = on[i] ? 255 : 0; } for (let i = 0; i < n * n; i++) if (!on[i] && ((i % n && on[i - 1]) || (i % n < n - 1 && on[i + 1]) || on[i - n] || on[i + n])) { d[i * 4] = OUT[0]; d[i * 4 + 1] = OUT[1]; d[i * 4 + 2] = OUT[2]; d[i * 4 + 3] = 255; } h.putImageData(im, 0, 0); return s; }

  // ---------- 每帧 ----------
  function frame(ms) {
    if (!G) return; G.raf = requestAnimationFrame(frame); const now = ms / 1000, dt = Math.min(0.05, Math.max(0.001, now - (G.last || now))); G.last = now; tick(dt, now);
  }
  function tick(dt, now) {
    layout(); const g = G.game, L = G.L, T = G.T; T.dt = dt;
    if (G.slowT > 0) { G.slowT -= dt; if (G.slowT <= 0) g.slow = 1; }
    g.help = PREF[prefKey(0)];
    if (G.keys.size && !G.set) { const v = SPEED[PREF.speed] / SPEED[2], k = (a, b) => (G.keys.has(a) || G.keys.has(b) ? 1 : 0); G.aim[0] = ppClamp(G.aim[0] + (k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA')) * dt * 2.4 * v, -1.15, 1.15); G.aim[1] = ppClamp(G.aim[1] + (k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW')) * dt * 2.6 * v, PP.FRONT, PP.BACK); }
    if (G.view === 'play') g.aim(G.aim[0], G.swing > 0 ? Math.max(1, G.aim[1] - 0.8) : G.aim[1]); else g.aim(0.42, 1.8); if (G.swing > 0) G.swing -= dt;
    if (!(G.set && G.view === 'play') && (G.view !== 'end' || g.phase !== 'over')) g.update(dt);
    L.camX += (ppClamp(g.pad.x * 0.17, -0.2, 0.2) - L.camX) * (1 - Math.exp(-dt * 5));
    let sx = 0, sy = 0; if (G.shk > 0) { sx = Math.round((Math.random() - 0.5) * G.shk * 2); sy = Math.round((Math.random() - 0.5) * G.shk * 2); G.shk -= dt * 14; }
    G.gl.style.transform = sx || sy ? `translate(calc(var(--px) * ${sx}), calc(var(--px) * ${sy}))` : '';
    G.cam.position.set(L.camX, L.camY, CAM_Z);
    G.wall.put(0, 0, G.wallZ); G.easel.put(-1.72, 0, -2.95); G.bust.put(1.78, 0, -2.95);
    poseTutu(now); G.tutu.put(g.ai.x, T.y, PLANE, G.doll.ox / G.doll.w, G.doll.oy / G.doll.h); G.shTutu.position.x = g.ai.x; G.shTutu.scale.x = 0.36 - T.y * 0.8;
    { const p = project(g.ai.x, T.y, PLANE); G.headX = p[0] + G.doll.head[0] - G.doll.ox; G.headY = p[1] + G.doll.head[1] - G.doll.oy; }
    // 球
    const b = g.ball, vis = G.view === 'play' && b.z < CAM_Z - 0.8 && !(g.phase === 'over'), ppm = L.f / (CAM_Z - b.z), n = ppClamp(Math.round(0.056 * ppm), 3, 26); G.ballS.m.visible = vis; G.shBall.visible = vis && !(g.phase === 'serve' && !g.toss);
    if (vis) {
      if (G.ballN !== n) { G.ballN = n; G.ballS.set(ballTex(n)); } const rest = g.phase === 'serve' && !g.toss ? Math.sin(now * 4) * 0.012 : 0; G.ballS.put(b.x, b.y + rest, b.z, 0.5, 0.5);
      const on = Math.abs(b.x) < PP.W / 2 && Math.abs(b.z) < PP.L / 2 && b.y > PP.H, h = b.y - (on ? PP.H : 0), q = 0.03 * (1 + Math.min(1.2, h) * 0.5); G.shBall.position.set(b.x, (on ? PP.H : 0) + 0.004, b.z); G.shBall.scale.set(q, q * 1.25, 1); G.shBall.material.opacity = ppClamp(0.7 - h * 0.35, 0.25, 0.7);
    }
    G.hot = Math.max(0, (G.hot || 0) - dt); G.tr.unshift([b.x, b.y, b.z]); G.tr.length = Math.min(G.tr.length, 19); const fast = Math.hypot(b.vx, b.vy, b.vz) > 2.2 && g.phase !== 'serve';
    G.trail.forEach((t, i) => { const q = G.tr[(i + 1) * 2]; t.m.visible = !!q && vis && fast && i < (G.hot ? 9 : 6); if (t.m.visible) { const z = Math.max(1, Math.round(n * (0.62 - i * 0.075))); t.w = t.h = z; t.m.material.color.set(G.hot ? ['#fff0b0', '#ffd75a', '#ff9a3f', '#ff7a34', '#e2483f'][Math.min(4, i >> 1)] : i < 2 ? '#fff0d8' : i < 4 ? '#ffd0a0' : '#d9a08c'); t.put(q[0], q[1], q[2] - 0.004, 0.5, 0.5); } });
    if (!vis || g.phase === 'serve') G.tr.length = 0;
    // 网
    G.netV += (-G.netA * 420 - G.netV * 7) * dt; G.netA += G.netV * dt; const pos = G.net.geometry.attributes.position; for (let i = 0; i <= 36; i++) { const x = pos.getX(i), w = Math.exp(-(((x - G.netX) / 0.35) ** 2)) * (1 - (Math.abs(x) / (PP.W / 2 + 0.15)) ** 6); pos.setZ(i, -G.netA * w * 0.25); pos.setY(i, PP.NET / 2 - Math.abs(G.netA) * w * 0.12); } pos.needsUpdate = true;
    // 玩家球拍：往前挥就前倾，左右带就侧转
    const p = g.pad, P = G.padM; G.tilt[0] += (ppClamp(p.vz * 0.16, -0.75, 0.5) - G.tilt[0]) * (1 - Math.exp(-dt * 18)); G.tilt[1] += (ppClamp(-p.vx * 0.14, -0.7, 0.7) - p.x * 0.18 - G.tilt[1]) * (1 - Math.exp(-dt * 18)); P.position.set(p.x, p.y, p.z); P.rotation.set(-0.25 + G.tilt[0], G.tilt[1] * 0.6, G.tilt[1] + 0.32); P.visible = G.view === 'play';
    G.rd.render(G.scene, G.cam); drawUI(dt, now);
  }

  // ---------- 操作：球拍跟着手指 / 鼠标，往上推就是往前挥 ----------
  function device(e) { const t = e.pointerType === 'touch'; if (G.touch !== t) { G.touch = t; refresh(); } }
  const hit = () => { if (G.game.phase === 'serve') G.game.serve(); else G.swing = 0.14; };
  function point(e) {
    const r = G.root.getBoundingClientRect(), L = G.L; if (!L) return; const dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    let x = ((L.rot ? dy : dx) + L.sw / 2) / L.css, y = ((L.rot ? -dx : dy) + L.sh / 2) / L.css; const h = L.camY - (PP.H + 0.17);
    if (G.touch) { y -= 22; G.swing = 0; } else { const y0 = L.r + L.f * h / (CAM_Z - 1.8), s = SPEED[PREF.speed]; x = L.cx + (x - L.cx) * s; y = y0 + (y - y0) * s; }      // 鼠标：以平时站的位置为中心放大
    const d = y > L.r + 4 ? L.f * h / (y - L.r) : 99, z = ppClamp(CAM_Z - d, PP.FRONT, PP.BACK); G.aim = [ppClamp((x - L.cx) * (CAM_Z - z) / L.f, -1.15, 1.15), z];
  }
  function bind() {
    const el = G.root, on = (t, ev, f, o) => { t.addEventListener(ev, f, o); G.off.push(() => t.removeEventListener(ev, f, o)); };
    on(el, 'pointerdown', (e) => { Snd.wake(); if (e.pointerType === 'mouse' && e.button) return; try { el.setPointerCapture(e.pointerId); } catch (x) { /* 合成事件没有指针 */ } device(e); if (G.set) return setting(false); G.down = [e.clientX, e.clientY, e.timeStamp]; if (G.pid == null || e.pointerType === 'mouse') G.pid = e.pointerId; point(e); if (e.pointerType === 'mouse' && G.view === 'play') hit(); });
    on(el, 'pointermove', (e) => { device(e); if (G.set || (e.pointerType === 'touch' && e.pointerId !== G.pid)) return; point(e); });
    const up = (e) => { if (e.pointerId === G.pid) G.pid = null; const d = G.down; if (d && e.type === 'pointerup' && e.pointerType !== 'mouse' && e.timeStamp - d[2] < 280 && Math.hypot(e.clientX - d[0], e.clientY - d[1]) < 14 && G.view === 'play') G.game.serve(); G.down = null; };
    on(el, 'pointerup', up); on(el, 'pointercancel', up); on(el, 'contextmenu', (e) => e.preventDefault()); on(el, 'touchmove', (e) => e.preventDefault(), { passive: false });
    const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'];
    on(window, 'keydown', (e) => { if (e.code === 'Escape' && !e.repeat && (G.set || G.view === 'play')) { G.touch = false; return setting(!G.set); } if (G.view !== 'play' || G.set) return; if (KEYS.includes(e.code)) { G.touch = false; G.keys.add(e.code); e.preventDefault(); } else if (e.code === 'Space') { e.preventDefault(); Snd.wake(); if (!e.repeat) hit(); } });
    on(window, 'keyup', (e) => G.keys.delete(e.code)); on(window, 'blur', () => G && G.keys.clear());
  }

  const CSS = `.pp-root{position:fixed;inset:0;z-index:900;overflow:hidden;background:#1c1226;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;cursor:none}
.pp-stage{position:absolute;left:50%;top:50%;overflow:hidden}
.pp-root canvas{image-rendering:pixelated;image-rendering:crisp-edges;image-rendering:pixelated;display:block}.pp-gl,.pp-ui{position:absolute;left:0;top:0}.pp-ui{pointer-events:none}
.pp-root[data-view=menu],.pp-root[data-view=end],.pp-root[data-view=set]{cursor:default}
.pp-bar{position:absolute;left:0;right:0;bottom:calc(var(--px)*12);display:flex;justify-content:center;gap:calc(var(--px)*6);pointer-events:none}
.pp-top{position:absolute;right:calc(var(--px)*4);top:calc(var(--px)*4);display:flex;flex-direction:column;gap:calc(var(--px)*3);pointer-events:none}
.pp-at{position:absolute;transform:translate(-50%,-50%)}
.pp-left{right:auto;left:calc(var(--px)*4)}
.pp-b{pointer-events:auto;border:0;padding:0;margin:0;background:none;cursor:pointer;min-width:44px;min-height:44px;display:grid;place-items:center;border-radius:0}.pp-b[hidden]{display:none}
.pp-b canvas{transition:none}.pp-b:hover canvas{transform:translateY(calc(var(--px)*-1))}.pp-b:active canvas{transform:translateY(var(--px))}.pp-b:focus-visible{outline:calc(var(--px)*1) solid #ffd75a;outline-offset:0}`;

  function open(opts = {}) {
    if (G) close(); if (!window.THREE) return false;
    if (!document.getElementById('pp-css')) { const s = document.createElement('style'); s.id = 'pp-css'; s.textContent = CSS; document.head.appendChild(s); }
    const root = document.createElement('div'); root.className = 'pp-root'; (opts.parent || document.body).appendChild(root); if (opts.parent) root.style.position = 'absolute';
    const gl = document.createElement('canvas'), ui = document.createElement('canvas'), bar = document.createElement('div'), top = document.createElement('div'), left = document.createElement('div'); gl.className = 'pp-gl'; ui.className = 'pp-ui'; bar.className = 'pp-bar'; top.className = 'pp-top'; left.className = 'pp-top pp-left'; const stage = document.createElement('div'); stage.className = 'pp-stage'; stage.append(gl, ui, bar, left, top); root.append(stage);
    let rd; try { rd = new THREE.WebGLRenderer({ canvas: gl, antialias: false, alpha: false, preserveDrawingBuffer: !!opts.capture }); } catch (e) { root.remove(); return false; }
    G = { opts, root, stage, gl, ui, bar, topbar: top, leftbar: left, rd, btns: [], parts: [], tr: [], tilt: [0, 0], keys: new Set(), off: [], aim: [0.15, 1.8], idle: 0, confetti: [], shk: 0, slowT: 0, swing: 0, view: '', set: false, touch: COARSE, T: { dt: 0, hx: 0.27, hy: 1, hz: PAD_Z, rx: 0, rz: 0, ph: 0, y: 0, steps: 0, lastStep: 0, lean: 0, leanV: 0, hair: 0, hairV: 0, sq: 1, sqV: 0, joy: 0, sad: 0, emoT: 0, emoN: 1 } };
    Snd.init(); const me = G, img = new Image();
    img.onload = () => { if (G !== me) return; G.doll = new Doll(img); G.face = makeFace(img); buildScene(); buildUI(); bind(); G.game = new PPGame({ on: onGame }); show('menu'); if (opts.level != null) begin(opts.level); if (!opts.manual) G.raf = requestAnimationFrame(frame); if (opts.onReady) opts.onReady(); };
    img.src = PP_ASSETS.sheet; return true;
  }
  function close() {
    if (!G) return; const g = G; G = null; cancelAnimationFrame(g.raf); g.off.forEach(f => f()); if (g.scene) g.scene.traverse(o => { if (o.geometry && o.geometry !== quad) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }); g.rd.dispose(); if (g.rd.forceContextLoss) g.rd.forceContextLoss(); g.root.remove();
  }
  return { open, close, _g: () => G, _tick: tick, _begin: begin };
})();
