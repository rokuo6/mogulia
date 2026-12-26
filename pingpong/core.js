// 乒乓球：物理 + 规则 + 图图的 AI。不碰画面，可以单独在 node 里跑。
// 单位是米和秒，尺寸按真实球台：x 向右，y 向上，z 朝玩家。球台中心在 x=0、z=0，玩家在 z>0 一侧。
const PP = {
  L: 2.74, W: 1.525, H: 0.76, NET: 0.1525, R: 0.02, G: 9.81, DT: 1 / 480,
  KD: 0.126,          // 空气阻力  0.5·ρ·Cd·A / m（2.7 克的球）
  KM: 0.28,           // 马格努斯力 0.5·ρ·A / m
  E_TABLE: 0.93, MU_TABLE: 0.25, E_FLOOR: 0.74, MU_FLOOR: 0.4,
  WALL_Z: -3.5, WALL_X: 3.4, BODY_Z: -1.78,
  FRONT: 0.6, BACK: 2.7,   // 玩家球拍能到的最前、最后
};

// ---------- 物理 ----------
// 球落在水平面上：法向按恢复系数弹起，切向靠摩擦，把旋转和速度互相转换（空心球 I = 2/3·m·r²）
function ppBounce(b, e, mu) {
  const vn = -b.vy; b.vy = vn * e;
  const ux = b.vx + b.wz * PP.R, uz = b.vz - b.wx * PP.R, u = Math.hypot(ux, uz);
  if (u > 1e-4) {
    const j = Math.min(mu * (1 + e) * vn, 0.4 * u), dx = -j * ux / u, dz = -j * uz / u;
    b.vx += dx; b.vz += dz; b.wx -= 1.5 * dz / PP.R; b.wz += 1.5 * dx / PP.R;
  }
}
// 走一小步。ev(name, impact) 可不传（预测轨迹时）
function ppStep(b, dt, ev) {
  const sp = Math.hypot(b.vx, b.vy, b.vz), w = Math.hypot(b.wx, b.wy, b.wz);
  let ax = -PP.KD * sp * b.vx, ay = -PP.G - PP.KD * sp * b.vy, az = -PP.KD * sp * b.vz;
  if (w > 1 && sp > 0.1) {
    const k = PP.KM * sp / (w * (2.02 + 0.981 * sp / (w * PP.R)));
    ax += k * (b.wy * b.vz - b.wz * b.vy); ay += k * (b.wz * b.vx - b.wx * b.vz); az += k * (b.wx * b.vy - b.wy * b.vx);
  }
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  const py = b.y, pz = b.z;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  const top = PP.H + PP.R;
  if (b.vy < 0 && py >= top - 0.004 && b.y < top && Math.abs(b.x) < PP.W / 2 + 0.008 && Math.abs(b.z) < PP.L / 2 + 0.008) {
    const hit = -b.vy; b.y = top; ppBounce(b, PP.E_TABLE, PP.MU_TABLE); if (ev) ev('table', hit);
  }
  if (pz * b.z <= 0 && pz !== b.z && b.y > PP.H - 0.05 && Math.abs(b.x) < PP.W / 2 + 0.15) {
    const over = b.y - (PP.H + PP.NET), hit = Math.abs(b.vz);
    if (over < -PP.R * 0.5) {                      // 撞进网里
      b.z = (pz > 0 ? 1 : -1) * PP.R; b.vz *= -0.1; b.vx *= 0.35; b.vy *= 0.4; b.wx *= 0.2; b.wy *= 0.2; b.wz *= 0.2;
      if (ev) ev('net', hit);
    } else if (over < PP.R * 0.75) {               // 擦网：减速、蹦一下，继续过去
      b.vz *= 0.6; b.vx *= 0.85; b.vy = Math.abs(b.vy) * 0.35 + 0.55; b.wx *= 0.4; b.y = PP.H + PP.NET + PP.R * 0.8;
      if (ev) ev('cord', hit);
    }
  }
  if (b.y < PP.R && b.vy < 0) {
    const hit = -b.vy; b.y = PP.R; ppBounce(b, hit < 0.35 ? 0 : PP.E_FLOOR, PP.MU_FLOOR); b.vx *= 0.985; b.vz *= 0.985; if (ev) ev('floor', hit);
  }
  if (b.z < PP.WALL_Z && b.vz < 0) { const hit = -b.vz; b.z = PP.WALL_Z; b.vz *= -0.55; if (ev) ev('wall', hit); }
  if (Math.abs(b.x) > PP.WALL_X && b.x * b.vx > 0) { b.vx *= -0.55; if (ev) ev('wall', Math.abs(b.vx)); }
}
const ppBall = (o) => Object.assign({ x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, o);

// 求出手速度：带着 (wx,wy,wz) 的旋转，从 p 飞到台面 (tx,tz)，大约用 T 秒。用同一套物理反复试射修正，所以一定打得准。
function ppSolve(p, tx, tz, T, w) {
  let vx = (tx - p.x) / T, vz = (tz - p.z) / T, vy = (PP.H + PP.R - p.y + 0.5 * PP.G * T * T) / T, clear = 9;
  const dt = 1 / 240, top = PP.H + PP.R;
  for (let i = 0; i < 9; i++) {
    const b = ppBall({ x: p.x, y: p.y, z: p.z, vx, vy, vz, wx: w[0], wy: w[1], wz: w[2] });
    let t = 0; clear = 9;
    while (t < 2) {
      const pz = b.z, sp = Math.hypot(b.vx, b.vy, b.vz), ww = Math.hypot(w[0], w[1], w[2]);
      let ax = -PP.KD * sp * b.vx, ay = -PP.G - PP.KD * sp * b.vy, az = -PP.KD * sp * b.vz;
      if (ww > 1) {
        const k = PP.KM * sp / (ww * (2.02 + 0.981 * sp / (ww * PP.R)));
        ax += k * (w[1] * b.vz - w[2] * b.vy); ay += k * (w[2] * b.vx - w[0] * b.vz); az += k * (w[0] * b.vy - w[1] * b.vx);
      }
      b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; t += dt;
      if (pz * b.z <= 0) clear = b.y - (PP.H + PP.NET);
      if (b.y <= top && b.vy < 0) break;
    }
    if (i === 8) break;
    vx += (tx - b.x) / t; vz += (tz - b.z) / t; vy += (T - t) * PP.G * 0.5;
  }
  return { vx, vy, vz, clear };
}
// 打不过网就把弧线抬高一点再试
function ppPlan(p, tx, tz, T, w, margin) {
  let s;
  for (let k = 0; k < 16; k++) { s = ppSolve(p, tx, tz, T, w); if (s.clear >= margin) break; T *= 1.07; }
  return s;
}
// 发球：先落自己半台、再过网。side = +1 玩家，-1 图图
function ppServe(p, side, tx, tz, spin) {
  let best = null; const far = Math.max(1, p.z * side / 1.6);                                 // 站得远，球就飞久一点
  for (const T0 of [0.3, 0.27, 0.24, 0.21, 0.18]) for (const z1 of [0.4, 0.55, 0.7, 0.85]) {
    const T = T0 * far, f = (p.z * side - z1) / (p.z * side - tz * side), w = [-side * spin, 0, 0];
    const s = ppSolve(p, p.x + (tx - p.x) * f, z1 * side, T, w);
    const b = ppBall({ x: p.x, y: p.y, z: p.z, vx: s.vx, vy: s.vy, vz: s.vz, wx: w[0] });
    let n = 0, clear = -1, bad = false;
    for (let i = 0; i < 900 && n < 2 && !bad; i++) {
      const pz = b.z; ppStep(b, PP.DT, (e) => { if (e === 'table') n++; else bad = true; });
      if (pz * b.z <= 0) clear = b.y - PP.H - PP.NET;
    }
    if (bad || n < 2 || clear < 0.03 || b.z * side > -0.25) continue;
    const cost = Math.abs(b.z - tz) + Math.abs(b.x - tx) * 0.5 + Math.max(0, clear - 0.12);
    if (!best || cost < best.cost) best = { cost, vx: s.vx, vy: s.vy, vz: s.vz, w };
  }
  return best;
}

// ---------- 难度 ----------
// speed 全局快慢；move 图图跑动速度；react 反应时间；miss 失误率；err 落点误差；T 回球用时；smash 扣杀欲望；place 往空档打的倾向；side 侧旋
const PP_LEVELS = [
  { speed: 0.72, move: 0.95, react: 0.3, miss: 0.15, err: 0.1, T: 0.62, smash: 0.04, place: 0.1, side: 0, assist: 0.07 },
  { speed: 0.8, move: 1.25, react: 0.23, miss: 0.07, err: 0.08, T: 0.57, smash: 0.2, place: 0.3, side: 30, assist: 0.05 },
  { speed: 0.88, move: 1.7, react: 0.15, miss: 0.028, err: 0.06, T: 0.52, smash: 0.4, place: 0.5, side: 70, assist: 0.035 },
];
const PP_HELP = [0, 0.15, 0.32, 9];            // 自动对准 0～3 档，最多帮玩家把球拍往球那边挪多远；3 是全自动，玩家只管挥
const ppClamp = (v, a, b) => (v < a ? a : v > b ? b : v), ppLerp = (a, b, t) => a + (b - a) * t;

// ---------- 一局比赛 ----------
class PPGame {
  constructor({ level = 1, target = 7, rnd = Math.random, on = () => {} } = {}) {
    this.lv = PP_LEVELS[ppClamp(level, 0, 2)]; this.target = target; this.rnd = rnd; this.on = on;
    this.ball = ppBall({ y: 1.06, z: 1.5 }); this.score = [0, 0]; this.phase = 'idle'; this.t = 0; this.acc = 0;
    this.pad = { x: 0.15, y: 0.95, z: 1.8, vx: 0, vz: 0, tx: 0.15, tz: 1.8, ty: 0.95, peak: 0, hx: 0.15, hz: 1.8, hvx: 0, hvz: 0 }; this.help = 0; this.grip = 0; this.shift = [0, 0];
    this.ai = { x: -0.2, vx: 0, plan: null, wait: 0, swing: -9, swingC: null, hop: 0, bonk: -9 };
    this.rally = 0; this.best = 0; this.last = 0; this.bounced = false; this.needOwn = false; this.path = null; this.slow = 1;
  }
  server() {
    const n = this.score[0] + this.score[1], d = this.target - 1;
    return this.score[0] >= d && this.score[1] >= d ? n % 2 : (n >> 1) % 2;      // 每人发两个；打平以后轮流
  }
  start() { this.next(); }
  next() {
    this.rally = 0; this.path = null; this.ai.plan = null; this.bounced = false; this.toss = false; this.slow = 1;
    this.who = this.server(); this.phase = 'serve'; this.wait = this.who ? 0.85 : 0; this.pad.peak = 0; this.armed = false;
    Object.assign(this.ball, ppBall()); this.holdBall(); this.on('ready', { who: this.who });
  }
  holdBall() {
    const b = this.ball, p = this.pad;
    b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
    if (this.who === 0) { b.x = p.x; b.y = PP.H + 0.3; b.z = p.z - 0.03; } else { b.x = this.ai.x + 0.24; b.y = PP.H + 0.34; b.z = -1.55; }
  }
  aim(x, z) { this.pad.tx = ppClamp(x, -1.15, 1.15); this.pad.tz = ppClamp(z, PP.FRONT, PP.BACK); }
  serve() { if (this.phase === 'serve' && this.who === 0 && !this.toss) { this.toss = true; this.ball.vy = 1.35; this.on('toss', {}); } }

  // 预测：用同一套物理把球往后推
  predict(tmax = 2.2) {
    const b = Object.assign({}, this.ball), out = []; let n = 0, dead = false;
    for (let i = 0, t = 0; t < tmax && !dead; i++, t += PP.DT) {
      ppStep(b, PP.DT, (e) => { if (e === 'table') n++; else if (e === 'floor' || e === 'wall') dead = true; });
      if (i % 4 === 0) out.push({ t: this.t + t, x: b.x, y: b.y, z: b.z, vy: b.vy, n });
    }
    return out;
  }
  hitBy(who, v, w, info) {
    const b = this.ball; b.vx = v.vx; b.vy = v.vy; b.vz = v.vz; b.wx = w[0]; b.wy = w[1]; b.wz = w[2];
    this.last = who; this.bounced = false; this.needOwn = !!info.serve; this.phase = 'rally';
    if (!info.serve || who === 0) this.rally++; if (this.rally > this.best) this.best = this.rally;
    this.on('hit', Object.assign({ who, x: b.x, y: b.y, z: b.z, speed: Math.hypot(v.vx, v.vy, v.vz) }, info));
    this.path = this.predict();
    if (who === 0) { this.ai.plan = null; this.ai.wait = this.lv.react * (0.8 + this.rnd() * 0.4); }
  }

  // ---------- 玩家的球拍 ----------
  movePad(dt) {
    const p = this.pad, ox = p.x, oz = p.z, hx = p.hx, hz = p.hz, k = 1 - Math.exp(-dt * 26), mx = 11 * dt, go = (d) => ppClamp(d * k, -mx, mx);
    let x = p.tx, z = this.phase === 'serve' && this.who === 0 ? Math.max(1.42, p.tz) : p.tz;
    p.hx += go(x - p.hx); p.hz += go(z - p.hz);                                                  // 玩家自己的手，力度和方向只看它，不算自动对准挪的
    const land = this.landing(); p.ty = PP.H + 0.17; if (land >= 0) this.follow(x, z, land);
    this.grip = land >= 0 ? Math.min(1, this.grip + dt * 5) : Math.max(0, this.grip - dt * 5);       // 慢慢靠过去，打完再慢慢还给手
    const g = this.grip * this.grip * (3 - 2 * this.grip); x += this.shift[0] * g; z += this.shift[1] * g;
    p.x += go(x - p.x); p.z += go(z - p.z); p.y += (p.ty - p.y) * k;
    const f = Math.min(1, dt * 30); p.vx += ((p.x - ox) / dt - p.vx) * f; p.vz += ((p.z - oz) / dt - p.vz) * f; p.hvx += ((p.hx - hx) / dt - p.hvx) * f; p.hvz += ((p.hz - hz) / dt - p.hvz) * f;
    p.peak = Math.max(p.peak * Math.exp(-dt * (this.help ? 4 : 9)), -p.hvz); p.ox = ox; p.oz = oz;    // 有辅助时，推早了的那一下多留一会儿
  }
  // 球过来时，它落在玩家这半台是轨迹里的第几个点；不会落进来就是 -1
  landing() {
    if (this.last !== 1 || this.phase !== 'rally' || !this.path) return -1;
    const need = this.wasServe ? 2 : 1, i = this.path.findIndex(s => s.n >= need); return i >= 0 && this.path[i].z > 0 ? i : -1;
  }
  // 高度自动跟着球走；左右和前后按 help 的档位帮忙
  follow(x, z, land) {
    const P = this.path, p = this.pad, a = P[land]; let own = land, end = land;
    while (end + 1 < P.length && P[end + 1].n === a.n && P[end + 1].y > PP.H - 0.35) end++;       // 落台以后，到落第二次或者掉太低之前都能打
    while (own < end && P[own].z < p.z - 0.06) own++;
    p.ty = ppClamp(P[own].y, PP.H - (p.z < 1.45 ? 0.05 : 0.4), PP.H + 0.62);                      // 退到台子后面可以救低球
    const d = P[own].x - x, as = this.lv.assist, h = PP_HELP[this.help];
    if (!this.help) { this.shift = [Math.abs(d) < 0.3 ? ppClamp(d, -as, as) : 0, 0]; return; }
    const off = this.help === 3 ? 0 : ppClamp(d * 0.3, -0.06, 0.06), back = a.z + 0.2;             // 留一点偏差，还能靠拍子的左右控制方向
    this.shift = [ppClamp(d - off, -h, h), ppClamp(z, this.bounced && p.peak > 1 ? 0 : back, Math.max(back, P[end].z - 0.05)) - z];      // 别站在落点前面；落台以后玩家在挥拍，才放它冲出去
  }
  // 暂停回来：球已经飞起来的话这一分重打，免得一回来就漏球
  redo() { if (this.phase === 'rally' || (this.phase === 'serve' && this.toss)) { this.wasServe = false; this.next(); } }
  playerHit(px, d) {
    const b = this.ball, p = this.pad, off = b.x - px, r = this.rnd, pull = p.hvz > 1.1 && p.peak < 1;
    const q = 1 - Math.exp(-p.peak / 3.6), wild = ppClamp((p.peak - 8) / 5, 0, 0.5) * (1 - Math.min(this.help, 2) * 0.5), high = b.y > PP.H + 0.27, edge = Math.max(0, d / 0.16 - 0.75) * 4;
    let tx = (this.help === 3 ? p.hx * 0.5 : off * 2.4 + b.x * 0.2) + p.hvx * 0.2 + (r() - 0.5) * 0.25 * edge;
    const a = Math.abs(tx); if (a > 0.55) tx = Math.sign(tx) * Math.min(0.95, 0.55 + (a - 0.55) * 0.4);
    let tz, T, top;
    if (pull) { tz = -0.38; T = 0.6; top = -70; }                                            // 往回带：搓短球，下旋
    else { tz = -ppLerp(0.62, 1.12, q) - wild * r(); T = ppLerp(0.6, high ? 0.25 : 0.33, q); top = 35 + 190 * q; }
    const side = ppClamp(-p.hvx * 34, -130, 130), w = [-top, side, 0];
    T *= Math.max(1, b.z / 1.7);                                                                // 站得远，球就飞久一点
    const margin = 0.035 - 0.05 * edge * r(); let s = ppPlan(b, tx, tz, T, w, margin);
    for (let i = 0; i < 14; i++) {                                                               // 救低球：弧线要绕过台边，不能从台面底下穿上来
      const te = (b.z - PP.L / 2) / -s.vz; if (te <= 0 || b.y + s.vy * te - 0.5 * PP.G * te * te > PP.H + PP.R + 0.03) break;
      T *= 1.1; s = ppPlan(b, tx, tz, T, w, margin);
    }
    this.pow = q; this.hitBy(0, s, w, { power: q, smash: q > 0.62 && high, pull });
  }

  // ---------- 图图 ----------
  planAI() {
    const P = this.path.filter(s => s.n >= 1 + (this.wasServe ? 1 : 0)); let c = null;
    const n0 = P.length ? P[0].n : 0, ok = P.filter(s => s.n === n0 && s.z < 0);
    if (ok.length && ok[0].z < 0) {
      c = ok.find(s => s.z <= -1.55 && s.y > PP.H - 0.06 && s.y < PP.H + 0.75);
      if (!c) c = ok.filter(s => s.z < -0.5).sort((a, b) => b.y - a.y)[0] || null;           // 短球：伸手去够最高点
    }
    this.ai.plan = c ? { x: c.x, y: c.y, z: c.z, t: c.t, pow: this.pow } : null;
    if (c) this.ai.plan.smash = c.y > PP.H + 0.24 && this.rnd() < this.lv.smash;
    if (c && this.ai.plan.smash) this.on('windup', {});
  }
  moveAI(dt) {
    const a = this.ai, c = a.plan; let want = -0.2;
    if (this.phase === 'rally' && this.last === 0 && c) want = ppClamp(a.x, c.x - 0.4, c.x - 0.1);
    else if (this.phase === 'dead' || this.phase === 'over') want = a.x;
    want = ppClamp(want, -1.25, 0.95);
    const max = this.lv.move * (this.last === 0 ? 1 : 0.75), v = ppClamp((want - a.x) * 9, -max, max);
    a.vx += ppClamp(v - a.vx, -dt * 16, dt * 16); a.x += a.vx * dt;
  }
  aiHit(c) {
    const lv = this.lv, r = this.rnd, b = this.ball, a = this.ai;
    const stress = ppClamp((Math.abs(c.x - 0.28 - a.x) - 0.1) / 0.25, 0, 1) * 0.6 + ppClamp((c.pow - 0.35) / 0.65, 0, 1) * 0.6;   // 跑得远、球又重，就容易失误
    const ramp = Math.max(0.78, 1 - this.rally * 0.012), n = () => (r() + r() + r() - 1.5) / 0.87;     // 近似正态
    const open = this.pad.x > 0 ? -1 : 1, sg = lv.err * (1 + stress * 1.5);
    let tx = r() < lv.place ? open * (0.3 + 0.28 * r()) : (r() * 2 - 1) * 0.42, tz = 0.75 + r() * 0.42, T = lv.T * ramp * (0.92 + r() * 0.2), top = 40 + r() * 90;
    if (c.smash) { T = 0.3; tz = 1.05; top = 150; }
    if (c.z > -1.2) { T = Math.max(T, 0.55); top = 10; tz = 0.6 + r() * 0.4; }
    tx += n() * sg; tz += n() * sg * 1.3;
    let margin = 0.055;
    if (r() < lv.miss * (1 + stress * 2.6) + Math.max(0, this.rally - 16) * 0.006) {                         // 失误也是真的打歪：出底线、出边线、下网
      const k = r(); if (k < 0.45) tz = 1.5 + r() * 0.25; else if (k < 0.7) tx = Math.sign(tx) * (0.86 + r() * 0.15); else { margin = -9; T = 0.34; tz = 0.7; top = 160; }
    }
    const w = [top, lv.side * (r() * 2 - 1), 0], s = margin < 0 ? ppSolve(b, tx, tz, T, w) : ppPlan(b, tx, tz, T, w, margin);
    if (margin < 0) { s.vy -= 0.9; }
    a.swing = this.t; a.swingC = c; this.hitBy(1, s, w, { power: c.smash ? 1 : 0.4, smash: !!c.smash });
  }

  // ---------- 规则 ----------
  point(who, why) {
    if (this.phase !== 'rally') return;
    this.score[who]++; this.phase = 'dead'; this.wait = 1.5; this.ai.plan = null; this.wasServe = false;
    const [x, y] = this.score, over = Math.max(x, y) >= this.target && Math.abs(x - y) >= 2;
    this.over = over; this.on('point', { who, why, rally: this.rally, over });
  }
  event(e, hit) {
    const b = this.ball; this.on(e, { x: b.x, y: b.y, z: b.z, hit });
    if (this.phase !== 'rally') return;
    if (e === 'table') {
      const side = b.z > 0 ? 0 : 1;
      if (this.needOwn) { this.needOwn = false; if (side !== this.last) this.point(1 - this.last, 'fault'); }
      else if (side === this.last) this.point(1 - this.last, 'short');
      else if (!this.bounced) this.bounced = true;
      else this.point(this.last, 'double');
    } else if (e === 'floor' || e === 'wall' || e === 'bonk') this.point(this.bounced ? this.last : 1 - this.last, this.bounced ? 'ace' : 'out');
  }
  sub(dt, f) {
    const b = this.ball, p = this.pad, a = this.ai; this.t += dt;
    if (this.phase === 'serve') {
      if (!this.toss) return this.holdBall();
      b.vy -= PP.G * dt; b.y += b.vy * dt; if (this.who === 0) { b.x = p.x; b.z = p.z - 0.03; } else b.x = a.x + 0.24;
      if (b.vy < 0 && b.y <= PP.H + (this.who ? 0.34 : 0.3)) {
        let s;
        if (this.who === 0) { const q = 1 - Math.exp(-this.pad.peak / 3); s = ppServe(b, 1, ppClamp(b.x * -0.2 + p.hvx * 0.22, -0.55, 0.55), -ppLerp(0.7, 1.12, q), 20 + 60 * q); }
        else s = ppServe(b, -1, (this.rnd() * 2 - 1) * 0.5, 0.75 + this.rnd() * 0.35, 20 + this.rnd() * 50);
        this.wasServe = true; this.pow = 0; if (this.who) { a.swing = this.t; a.swingC = { x: b.x, y: b.y, z: b.z }; }
        this.hitBy(this.who, s, s.w, { serve: true, power: 0.3 });
      }
      return;
    }
    const oz = b.z; ppStep(b, dt, (e, h) => this.event(e, h));
    if (this.phase === 'rally') {
      if (this.last === 1 && this.bounced && !this.needOwn) {                                // 扫掠判定：球和球拍这一步里有没有交错
        const pz = ppLerp(p.oz, p.z, f), px = ppLerp(p.ox, p.x, f), r0 = oz - (this.prevPz ?? pz), r1 = b.z - pz;
        const d = Math.hypot(b.x - px, (b.y - p.y) * 0.8);
        if (d < 0.165 && ((r0 < 0 && r1 >= -0.01) || Math.abs(r1) < 0.03)) { this.wasServe = false; this.playerHit(px, d); }
        this.prevPz = pz;
      } else this.prevPz = undefined;
      if (this.last === 0 && this.bounced && a.plan && this.t >= a.plan.t - 1e-6) {
        const c = a.plan, dx = c.x - a.x; a.plan = null; this.wasServe = false;
        if (dx > -0.15 && dx < 0.5 && !(c.z > -0.9 && this.rnd() < 0.3)) this.aiHit(c); else { a.swing = this.t; a.swingC = c; this.on('whiff', {}); }
      }
    }
    if (b.vz < 0 && oz > PP.BODY_Z && b.z <= PP.BODY_Z && Math.abs(b.x - a.x) < 0.2 && b.y < 1.5 && this.phase !== 'serve') {   // 打到图图身上
      const h = -b.vz; b.vz *= -0.28; b.vx += (b.x - a.x) * 4; b.vy = Math.abs(b.vy) * 0.3 + 0.8; b.wx = b.wy = b.wz = 0; a.bonk = this.t; this.event('bonk', h);
    }
  }
  update(real) {
    real = Math.min(real, 0.05); if (this.phase === 'idle') { this.movePad(real); this.moveAI(real); this.t += real; return; }
    this.movePad(real);
    const p = this.pad, dt = real * this.lv.speed * this.slow;
    if (this.phase === 'serve' && !this.toss) {
      if (this.who === 1) { this.wait -= dt; if (this.wait <= 0) { this.toss = true; this.ball.vy = 1.5; } }
      else { if (p.hvz > -0.4) this.armed = true; if (this.armed && p.peak > 1.7) this.serve(); }                  // 往前一挥就发球
    }
    if (this.phase === 'rally' && this.last === 0 && !this.ai.plan && this.ai.wait > 0) { this.ai.wait -= dt; if (this.ai.wait <= 0) this.planAI(); }
    this.moveAI(dt);
    this.acc += dt; const n = Math.floor(this.acc / PP.DT); this.acc -= n * PP.DT;
    for (let i = 0; i < n; i++) this.sub(PP.DT, (i + 1) / n);
    if (this.phase === 'dead') { this.wait -= dt; if (this.wait <= 0) { if (this.over) { this.phase = 'over'; this.on('over', { win: this.score[0] > this.score[1], score: this.score.slice(), best: this.best }); } else this.next(); } }
  }
}
if (typeof module !== 'undefined') module.exports = { PP, ppStep, ppBall, ppSolve, ppPlan, ppServe, PPGame, PP_LEVELS };
