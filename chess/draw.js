// PROTOTYPE - NOT FOR PRODUCTION
// 彩铅 / 撕纸 风格的绘制工具

function rng(seed) {
  let a = seed | 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const SIDE_COLOR = ['#c8463d', '#3b6fb6'];
const SIDE_NAME = [tr('红方'), tr('蓝方')];

// 铅笔折线：分段抖动、多遍叠加
function pline(ctx, pts, color, w = 1.6, R = Math.random, passes = 2, jit = 1.3, closed = false) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const P = closed ? [...pts, pts[0]] : pts;
  for (let p = 0; p < passes; p++) {
    ctx.globalAlpha = p ? 0.45 : 0.85; ctx.lineWidth = w * (p ? 0.8 : 1);
    ctx.beginPath();
    for (let i = 0; i < P.length - 1; i++) {
      const [x0, y0] = P[i], [x1, y1] = P[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / 14));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = x0 + (x1 - x0) * t + (R() - .5) * jit * 2, y = y0 + (y1 - y0) * t + (R() - .5) * jit * 2;
        if (i === 0 && k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}
function prect(ctx, x, y, w, h, color, lw, R, passes, jit) {
  pline(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], color, lw, R, passes, jit, true);
}
function circlePts(cx, cy, r, R, turns = 1.08, wob = .08) {
  const pts = [], n = Math.max(14, Math.round(r * 0.9)), a0 = R() * Math.PI * 2;
  for (let i = 0; i <= n * turns; i++) { const a = a0 + i / n * Math.PI * 2, rr = r * (1 + (R() - .5) * wob); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  return pts;
}
function pcircle(ctx, cx, cy, r, color, lw, R, passes = 2) { pline(ctx, circlePts(cx, cy, r, R), color, lw, R, passes, .8); }

// 彩铅涂色：在 clip 区域内画斜线
function hatch(ctx, pathFn, color, R, spacing = 4, angle = -0.9, alpha = 0.5, lw = 1.4, bbox) {
  ctx.save(); ctx.beginPath(); pathFn(ctx); ctx.clip();
  const [bx, by, bw, bh] = bbox || [0, 0, ctx.canvas.width, ctx.canvas.height];
  ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = lw; ctx.lineCap = 'round';
  const L = Math.hypot(bw, bh), cx = bx + bw / 2, cy = by + bh / 2, ca = Math.cos(angle), sa = Math.sin(angle);
  ctx.beginPath();
  for (let d = -L / 2; d < L / 2; d += spacing * (0.7 + R() * 0.6)) {
    const ox = cx - sa * d, oy = cy + ca * d;
    ctx.moveTo(ox - ca * L / 2 + (R() - .5) * 6, oy - sa * L / 2 + (R() - .5) * 6);
    ctx.lineTo(ox + ca * L / 2 + (R() - .5) * 6, oy + sa * L / 2 + (R() - .5) * 6);
  }
  ctx.stroke(); ctx.restore();
}
function polyPath(pts) { return (c) => { c.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) c.lineTo(p[0], p[1]); c.closePath(); }; }

// 撕纸边缘的多边形
function tornPoly(x, y, w, h, R, amp = 4, step = 5) {
  const pts = [], push = (px, py, nx, ny) => { const d = R() * amp; pts.push([px + nx * d, py + ny * d]); };
  for (let i = 0; i < w; i += step) push(x + i, y, 0, 1);
  for (let i = 0; i < h; i += step) push(x + w, y + i, -1, 0);
  for (let i = w; i > 0; i -= step) push(x + i, y + h, 0, -1);
  for (let i = h; i > 0; i -= step) push(x, y + i, 1, 0);
  return pts;
}
function tornBlob(cx, cy, r, R, amp = .12) {
  const pts = [], n = 36;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, rr = r * (1 - R() * amp - (i % 3 === 0 ? R() * amp : 0)); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  return pts;
}
function paperFill(ctx, pts, R, color = '#fffaf0', shadow = true) {
  ctx.save();
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3; ctx.shadowBlur = 2; }
  ctx.fillStyle = color; ctx.beginPath(); polyPath(pts)(ctx); ctx.fill(); ctx.restore();
  // 撕口的白色纤维
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.beginPath(); polyPath(pts)(ctx); ctx.stroke(); ctx.restore();
}
function tape(ctx, x, y, w, h, rot, R) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const pts = tornPoly(-w / 2, -h / 2, w, h, R, 2, 3);
  ctx.fillStyle = 'rgba(238, 218, 140, .62)'; ctx.beginPath(); polyPath(pts)(ctx); ctx.fill();
  ctx.restore();
}

// 纸张噪点纹理（body 背景用）
function makeNoise() {
  const c = document.createElement('canvas'); c.width = c.height = 160;
  const g = c.getContext('2d'), d = g.createImageData(160, 160), R = rng(7);
  for (let i = 0; i < d.data.length; i += 4) { const v = R() * 40; d.data[i] = 120; d.data[i + 1] = 100; d.data[i + 2] = 70; d.data[i + 3] = v < 30 ? 0 : v - 25; }
  g.putImageData(d, 0, 0);
  return c.toDataURL();
}

// ---------- 元素贴纸（纸上画好撕下来的样子） ----------
const ICONS = {
  fire(g, s, R) {
    const p = (k) => [s * k[0], s * k[1]];
    const pts = [[.5, .1], [.62, .32], [.74, .25], [.8, .5], [.72, .78], [.5, .9], [.28, .78], [.2, .52], [.3, .32], [.38, .42]].map(p);
    hatch(g, polyPath(pts), '#f2a02c', R, 3, -.7, .8, 2);
    hatch(g, polyPath(pts), '#e2582c', R, 6, .6, .6, 1.6);
    pline(g, pts, '#b8341c', 2, R, 2, 1.2, true);
    const inner = [[.5, .45], [.6, .62], [.56, .8], [.44, .8], [.4, .62]].map(p);
    hatch(g, polyPath(inner), '#ffd94a', R, 2.5, -.7, .9, 2);
  },
  snow(g, s, R) {
    const c = s / 2;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, ex = c + Math.cos(a) * s * .38, ey = c + Math.sin(a) * s * .38;
      pline(g, [[c, c], [ex, ey]], '#3d8fd0', 2.4, R);
      const mx = c + Math.cos(a) * s * .24, my = c + Math.sin(a) * s * .24;
      for (const da of [-.6, .6]) pline(g, [[mx, my], [mx + Math.cos(a + da) * s * .1, my + Math.sin(a + da) * s * .1]], '#3d8fd0', 2, R);
    }
    pcircle(g, c, c, s * .06, '#6fb6e6', 2, R);
  },
  strength(g, s, R) {
    const c = s / 2, pts = [];
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = s * (i % 2 ? .22 : .42); pts.push([c + Math.cos(a) * r, c + Math.sin(a) * r]); }
    hatch(g, polyPath(pts), '#f2a65a', R, 3, -.8, .8, 2);
    pline(g, pts, '#b0601c', 2, R, 2, 1, true);
    g.save(); g.font = `${s * .34}px ${getComputedStyle(document.body).fontFamily}`; g.fillStyle = '#5a2c0a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tr('力'), c, c + 2); g.restore();
  },
  flight(g, s, R) {
    for (let i = 0; i < 4; i++) {
      const y = s * (.3 + i * .12), x0 = s * (.25 + i * .05);
      const pts = [[s * .5, s * .55], [x0, y], [s * (.8 - i * .06), y - s * .08]];
      pline(g, pts, '#5aa04a', 2.2, R);
    }
    const wing = [[s * .5, s * .58], [s * .2, s * .28], [s * .5, s * .22], [s * .85, s * .2], [s * .7, s * .45]];
    hatch(g, polyPath(wing), '#9fd18b', R, 3.5, -.6, .7, 1.8);
    pline(g, wing, '#3f7a35', 1.8, R, 2, 1, true);
  },
  shield(g, s, R) {
    const p = (k) => [s * k[0], s * k[1]];
    const pts = [[.5, .12], [.82, .24], [.78, .58], [.5, .88], [.22, .58], [.18, .24]].map(p);
    hatch(g, polyPath(pts), '#f0cf4a', R, 3, -.8, .8, 2);
    pline(g, pts, '#9a7a12', 2.2, R, 2, 1, true);
    pline(g, [p([.5, .2]), p([.5, .8])], '#c79c1a', 1.6, R);
  },
  heal(g, s, R) {
    const a = s * .2, b = s * .4, c = s / 2;
    const pts = [[c - a / 2, c - b], [c + a / 2, c - b], [c + a / 2, c - a / 2], [c + b, c - a / 2], [c + b, c + a / 2], [c + a / 2, c + a / 2], [c + a / 2, c + b], [c - a / 2, c + b], [c - a / 2, c + a / 2], [c - b, c + a / 2], [c - b, c - a / 2], [c - a / 2, c - a / 2]];
    hatch(g, polyPath(pts), '#ef8fa6', R, 3, -.8, .9, 2);
    pline(g, pts, '#c0405c', 2, R, 2, 1, true);
  },
  electric(g, s, R) {
    const p = (k) => [s * k[0], s * k[1]];
    const pts = [[.56, .08], [.28, .52], [.48, .52], [.38, .92], [.74, .42], [.52, .42], [.66, .08]].map(p);
    hatch(g, polyPath(pts), '#f5d32e', R, 2.5, -.8, .95, 2);
    pline(g, pts, '#9a7c00', 2, R, 2, 1, true);
  },
  sound(g, s, R) {
    const note = (x, y, k) => {
      const pts = circlePts(x, y, s * .08 * k, R, 1);
      hatch(g, polyPath(pts), '#8a5cc0', R, 2, -.8, .9, 2);
      pline(g, [[x + s * .07 * k, y], [x + s * .07 * k, y - s * .36 * k]], '#6a3ca0', 2.2, R);
      pline(g, [[x + s * .07 * k, y - s * .36 * k], [x + s * .2 * k, y - s * .26 * k]], '#6a3ca0', 2.2, R);
    };
    note(s * .32, s * .7, 1); note(s * .66, s * .58, .8);
    for (let i = 0; i < 3; i++) pline(g, circlePts(s * .5, s * .5, s * (.36 + i * .05), R, .18), '#b48ad6', 1.4, R, 1);
  },
  ghost(g, s, R) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI; pts.push([s * .5 + Math.cos(a) * s * .28, s * .45 + Math.sin(a) * s * .3]); }
    pts.push([s * .78, s * .82], [s * .68, s * .74], [s * .58, s * .84], [s * .48, s * .74], [s * .38, s * .84], [s * .28, s * .74], [s * .22, s * .82]);
    hatch(g, polyPath(pts), '#c9d0ec', R, 3, -.8, .8, 2);
    pline(g, pts, '#4a568a', 2, R, 2, 1, true);
    pcircle(g, s * .42, s * .45, s * .04, '#2a2f4a', 3, R, 1); pcircle(g, s * .58, s * .45, s * .04, '#2a2f4a', 3, R, 1);
  },
  water(g, s, R) {
    const p = (k) => [s * k[0], s * k[1]];
    const drop = [[.5, .1], [.68, .4], [.74, .58], [.68, .76], [.5, .86], [.32, .76], [.26, .58], [.32, .4]].map(p);
    hatch(g, polyPath(drop), '#7cc6f0', R, 3, -.8, .85, 2);
    hatch(g, polyPath(drop), '#2f86c8', R, 6, .7, .45, 1.6);
    pline(g, drop, '#1d5f99', 2.2, R, 2, 1, true);
    pline(g, [p([.38, .62]), p([.42, .72]), p([.5, .75])], '#ffffff', 2.4, R, 1, .6);
    for (const y of [.9, .96]) pline(g, [p([.1, y]), p([.3, y - .04]), p([.5, y]), p([.7, y - .04]), p([.9, y])], '#4aa8e0', 2, R, 1, .8);
  },
  impact(g, s, R) {
    const c = s / 2, pts = [];
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2, r = s * (i % 2 ? .2 + R() * .06 : .44 + R() * .06); pts.push([c + Math.cos(a) * r, c + Math.sin(a) * r]); }
    hatch(g, polyPath(pts), '#ffd84a', R, 2.5, -.8, .95, 2.2);
    hatch(g, polyPath(pts), '#ff8a2a', R, 6, .7, .5, 1.6);
    pline(g, pts, '#b8341c', 2.4, R, 2, 1, true);
    g.save(); g.font = `900 ${s * .3}px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 5; g.strokeStyle = '#fffaf0'; g.strokeText(tr('啪!'), c, c + 2); g.fillStyle = '#7a1a0a'; g.fillText(tr('啪!'), c, c + 2); g.restore();
  },
  laugh(g, s, R) {
    const c = s / 2, face = circlePts(c, c, s * .34, R, 1);
    hatch(g, polyPath(face), '#ffd45a', R, 3, -.8, .85, 2);
    pline(g, face, '#b07a10', 2, R, 2, 1, true);
    // 眯眼 ^ ^ + 大嘴 + 眼泪
    pline(g, [[c - s * .2, c - s * .06], [c - s * .13, c - s * .14], [c - s * .06, c - s * .06]], '#5a3a10', 2.2, R);
    pline(g, [[c + s * .06, c - s * .06], [c + s * .13, c - s * .14], [c + s * .2, c - s * .06]], '#5a3a10', 2.2, R);
    const mouth = [[c - s * .18, c + s * .04], [c + s * .18, c + s * .04], [c + s * .1, c + s * .2], [c - s * .1, c + s * .2]];
    hatch(g, polyPath(mouth), '#d0402a', R, 2, -.8, .9, 2); pline(g, mouth, '#5a3a10', 1.8, R, 1, .8, true);
    for (const sx of [-1, 1]) { const d = circlePts(c + sx * s * .3, c + s * .02, s * .05, R, 1); hatch(g, polyPath(d), '#6fb6e6', R, 1.5, -.8, .9, 1.6); }
  },
  poison(g, s, R) {
    const p = (k) => [s * k[0], s * k[1]];
    const pts = [[.42, .12], [.58, .12], [.58, .34], [.78, .56], [.72, .86], [.28, .86], [.22, .56], [.42, .34]].map(p);
    hatch(g, polyPath(pts), '#e6f0d8', R, 4, -.8, .5, 1.5);
    const liquid = [[.24, .6], [.76, .6], [.72, .86], [.28, .86]].map(p);
    hatch(g, polyPath(liquid), '#5cb04a', R, 2.5, -.8, .9, 2);
    pline(g, pts, '#2f6a22', 2, R, 2, 1, true);
    pcircle(g, s * .45, s * .5, s * .03, '#5cb04a', 2, R, 1);
  },
};
const stickerCache = {};
// 一张元素贴纸（每个 seed 一个样子）
function elemSticker(kind, size = 72, seed = 1) {
  const key = kind + size + ':' + seed;
  if (stickerCache[key]) return stickerCache[key];
  const c = document.createElement('canvas'); c.width = c.height = size + 12;
  const g = c.getContext('2d'), R = rng(seed * 97 + kind.length * 13);
  g.translate(6, 6);
  paperFill(g, tornBlob(size / 2, size / 2, size / 2, R, .14), R);
  ICONS[kind](g, size, R);
  if (R() < .6) tape(g, size * (.2 + R() * .6), 4, size * .45, 12, (R() - .5) * .8, R);
  return stickerCache[key] = c;
}

// 棋子贴纸：撕纸 + 头像 + 阵营色描边 + 胶带
function unitSticker(char, side, img, size = 84) {
  const key = 'u' + char + side + size;
  if (stickerCache[key]) return stickerCache[key];
  const c = document.createElement('canvas'); c.width = c.height = size + 10;
  const g = c.getContext('2d'), R = rng(CHAR_ORDER.indexOf(char) * 31 + side * 7 + 3);
  g.translate(5, 5);
  const outer = tornPoly(2, 2, size - 4, size - 4, R, 4, 5);
  paperFill(g, outer, R, side === 0 ? '#fde6df' : '#e1ebfb');
  const inner = tornPoly(9, 9, size - 18, size - 18, R, 2.5, 6);
  g.save(); g.beginPath(); polyPath(inner)(g); g.clip();
  if (img && img.complete && img.naturalWidth) g.drawImage(img, 9, 9, size - 18, size - 18);
  g.restore();
  pline(g, inner, SIDE_COLOR[side], 2.4, R, 2, 1, true);
  tape(g, size * .3, 6, size * .42, 13, -.35 + R() * .2, R);
  return stickerCache[key] = c;
}

function scribbleText(ctx, text, x, y, size, color, rot = 0, align = 'center') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.font = `${size}px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,250,240,.9)'; ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color; ctx.fillText(text, 0, 0);
  ctx.restore();
}

// 撕纸对话气泡
// below=true：气泡画在 (x,y) 下方，尾巴朝上
function bubble(ctx, text, x, y, R, size = 20, below = false) {
  ctx.save();
  ctx.font = `${size}px ${getComputedStyle(document.body).fontFamily}`;
  const w = Math.min(320, ctx.measureText(text).width + 26), h = size + 22;
  let bx = Math.max(6, Math.min(ctx.canvas.width - w - 6, x - w / 2));
  let by = below ? Math.min(ctx.canvas.height - h - 6, y + 18) : Math.max(6, y - h - 18);
  const pts = tornPoly(bx, by, w, h, R, 3, 6);
  const tx = Math.max(bx + 12, Math.min(bx + w - 12, x));
  let bi = 0, bd = 1e9;
  const onEdge = below ? (py) => py < by + 6 : (py) => py > by + h - 6;
  pts.forEach(([px, py], i) => { if (onEdge(py) && Math.abs(px - tx) < bd) { bd = Math.abs(px - tx); bi = i; } });
  if (below) pts.splice(bi, 0, [tx - 7, by], [tx, by - 14], [tx + 7, by]);    // 顶边从左往右
  else pts.splice(bi, 0, [tx + 7, by + h], [tx, by + h + 14], [tx - 7, by + h]);   // 底边从右往左
  ctx.restore();
  paperFill(ctx, pts, R, '#fffdf4');
  pline(ctx, pts, '#4a4030', 1.6, R, 1, .8, true);
  scribbleText(ctx, text, bx + w / 2, by + h / 2 + 1, size, '#3a3328');
}

// 歪歪扭扭的撕纸方块（CSS clip-path）：低频起伏 + 细碎锯齿 + 偶尔一个撕口
function tornWobble(R, amp = 2, step = 2.5) {
  const pts = [];
  const edge = (from, to, fixed, horiz, inward) => {
    const ph = R() * 6, freq = 1 + R() * 2;
    const n = Math.round(Math.abs(to - from) / step);
    for (let i = 0; i <= n; i++) {
      const t = from + (to - from) * i / n;
      let d = (Math.sin(t / 100 * Math.PI * freq + ph) * 0.5 + 0.5) * amp * 0.6 + R() * amp * 0.55;
      if (R() < 0.04) d += amp * 1.1;                     // 偶尔撕得深一点
      const v = fixed + inward * d;
      pts.push(horiz ? [t, v] : [v, t]);
    }
  };
  edge(0, 100, 0, true, 1);       // 上
  edge(0, 100, 100, false, -1);   // 右
  edge(100, 0, 100, true, -1);    // 下
  edge(100, 0, 0, false, 1);      // 左
  return `polygon(${pts.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',')})`;
}
// 深色纸张纹理（面板 / 按钮背景）
function paperTexture(base = '#181b21', seed = 3) {
  const c = document.createElement('canvas'); c.width = c.height = 220;
  const g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, 220, 220);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.015 + R() * 0.035})`; g.lineWidth = 0.6 + R();
    const x = R() * 220, y = R() * 220, a = R() * Math.PI, l = 3 + R() * 10;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 1) * l / 2, y + Math.sin(a + 1) * l / 2, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.12})`; g.fillRect(R() * 220, R() * 220, 1.5, 1.5); }
  return c.toDataURL();
}

// 撕纸背景 CSS clip-path（按钮 / 卡片）
function tornClip(R, amp = 3, n = 18) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push([i / n * 100, R() * amp]);
  for (let i = 0; i <= n / 3; i++) pts.push([100 - R() * amp / 2, i / (n / 3) * 100]);
  for (let i = n; i >= 0; i--) pts.push([i / n * 100, 100 - R() * amp]);
  for (let i = n / 3; i >= 0; i--) pts.push([R() * amp / 2, i / (n / 3) * 100]);
  return `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(',')})`;
}

// 小地图（7×7）：画出普攻范围或移动方式
function drawMini(cv, cells, color, centerImg) {
  const g = cv.getContext('2d'), n = 7, S = cv.width / n, R = rng(5);
  g.clearRect(0, 0, cv.width, cv.height);
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    if ((x + y) % 2) { g.fillStyle = 'rgba(160,140,110,.13)'; g.fillRect(x * S, y * S, S, S); }
  }
  for (const [dx, dy] of cells) {
    const x = 3 + dx, y = 3 - dy; if (x < 0 || y < 0 || x >= n || y >= n) continue;
    hatch(g, (c) => c.rect(x * S + 2, y * S + 2, S - 4, S - 4), color, R, 3, -.8, .75, 1.6);
  }
  prect(g, 0.5, 0.5, cv.width - 1, cv.height - 1, '#8a7c62', 1.2, R, 1, .6);
  if (centerImg) g.drawImage(centerImg, 3 * S + 1, 3 * S + 1, S - 2, S - 2);
  else { g.fillStyle = '#3a3328'; g.beginPath(); g.arc(3.5 * S, 3.5 * S, S * .3, 0, 7); g.fill(); }
}
