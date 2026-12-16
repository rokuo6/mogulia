// PROTOTYPE - NOT FOR PRODUCTION
// 互动教程（v4.1 重做）：少读字、多看手。
//   · 要点的东西会被荧光笔圈出来（人、格子画圈；按钮、卡片画框；拖的路线是虚线箭头）
//   · 像素鼠标一直示范：点一下 / 从哪里拖到哪里；玩家跟着做就行（圈和箭头像荧光笔画的，台词在 galgame 对话框里）
//   · 只有一局特训：选人、布阵、走法、普攻、大招、马跳冰块、占家、被推开、互相掩护全在这一局里，每个要点配一次击破
// 对外接口（app.js 在用）：active / makeState(lesson) / start() / stop() / render() / cur() / allow(a) / notify(a, ui, s) / place() / onResult()

// ---------- 课程 ----------
// 每一步：say 一句话；at 圈哪里（{unit:id} | {cell:[x,y]} | {units:[id..]} | 'CSS 选择器' | () => 上面任意一种）
//   hand：'tap' 点一下 | { from, to } 从哪拖到哪（写法同 at）；allow(a) 允许的动作；done(a, ui, s) 完成条件
//   check(ui, s) 每帧检查的完成条件（界面上的变化，比如打开了大招模式）；auto 秒数 = 看几秒自动下一步（点屏幕也行）
//   drop [x,y] 棋盘上要落的格子（高亮）；wallOpt 火墙方向
const mkU = (id, side, char, job, x, y, hp) => ({ id, side, char, job, x, y, hp: hp ?? CHARS[char].hp, maxHp: CHARS[char].hp, readyAt: 0, occ: 0, effects: [] });
function tutBattle(units, picks) {
  const s = newGame(6);
  Object.assign(s, { phase: 'battle', first: 0, turn: 0, t: 0, ap: TUNING.AP_PER_TURN, dice: [6, 1], walls: [], puddles: [], picks,
    setup: [{ ready: true }, { ready: true }], units, log: [tr('教程开始')] });
  return s;
}
const isAtk = (a, uid) => a && a.type === 'attack' && a.uid === uid;
const popAtk = () => document.querySelector('#popup[style*="block"] .btn.opt:not(.ult)');

// 一局特训：选人 → 布阵 → 打完一整局，每个要点都配一次击破（爽了再学下一样）
// 我方：图图（后）、ROCIO（车）、幽灵学姐（马，玩家自己选、自己发卡、自己摆进家）
// 敌方：哆啦、兔黄、小雪、驼驼（剧本：小雪放冰挡路，驼驼用盾击把占家的图图推开）
const ID = { tutu: 0, rocio: 1, ghost: 2, doula: 3, tuhuang: 4, xiaoxue: 5, tuotuo: 6 };
const ultBtn = (name) => () => [...document.querySelectorAll('#actionBar .btn')].find(b => b.textContent.includes(name));
const endBtn = '#actionBar > .btn:last-child';
// 布阵确认、开打之后：按教学需要摆好双方
function tutBattleStart(s) {
  s.units = [mkU(ID.tutu, 0, 'tutu', 'queen', 4, 0), mkU(ID.rocio, 0, 'rocio', 'rook', 2, 0), mkU(ID.ghost, 0, 'ghost', 'knight', 3, 0),
    mkU(ID.doula, 1, 'doula', 'queen', 4, 3, 3), mkU(ID.tuhuang, 1, 'tuhuang', 'queen', 1, 2, 2), mkU(ID.xiaoxue, 1, 'xiaoxue', 'bishop', 3, 2, 3), mkU(ID.tuotuo, 1, 'tuotuo', 'rook', 2, 5, 4)];
  s.picks[1] = ['doula', 'tuhuang', 'xiaoxue', 'tuotuo'];
  Object.assign(s, { phase: 'battle', first: 0, turn: 0, t: 0, ap: TUNING.AP_PER_TURN, walls: [], puddles: [] });
  ui.sel = null; ui.mode = null;
}
const LESSONS = [
  {
    id: 'main', name: tr('幽灵学姐的特训局'),
    make: () => {
      const s = newGame(6);
      Object.assign(s, { phase: 'draft', dice: [6, 1], first: 1, draftOrder: [0, 1, 0, 1, 1, 0], draftIdx: 5,
        picks: [['tutu', 'rocio'], ['doula', 'tuhuang', 'xiaoxue']], log: [tr('教程开始')],
        setup: [{ ready: false }, { ready: true, jobs: { doula: 'queen', tuhuang: 'rook', xiaoxue: 'bishop' }, place: { doula: 2, tuhuang: 3, xiaoxue: 4 } }] });
      return s;
    },
    steps: [
      // ---- 开场（点屏幕可以跳过）----
      { say: tr('啊，你来了。我等你好久了。'), auto: 2.2 },
      { say: tr('日常脱退委员会那几个孩子给我带来了一个新游戏。'), auto: 2.2 },
      { say: tr('是照着国际象棋改编的，不过棋子换成了魔法少女，每个人都有自己的大招。我们一起玩吧！'), auto: 3.2 },
      { say: tr('一局分三步：先选人，再布阵，最后开打。先来选人！'), auto: 2.6 },
      // ---- 选人（2 下）----
      { say: tr('卡上写着定位：我是「重装」，血厚、帮队友挡着'), at: '.dcard[data-c="ghost"] .role', auto: 2.2 },
      { say: tr('就选我吧！点一下'), at: '.dcard[data-c="ghost"]', hand: 'tap', done: (a) => a.type === 'draftSel' && a.c === 'ghost' },
      { say: tr('确定！'), at: '#draftPick', hand: 'tap', allow: (a) => a.type === 'pick' && a.char === 'ghost', done: (a) => a.type === 'pick' },
      // ---- 布阵（3 下）----
      { say: tr('第二步，布阵。职业卡决定怎么走：把「马」拖给我'), at: '#jobTray .jobCard[data-job="knight"]', hand: { from: '#jobTray .jobCard[data-job="knight"]', to: '#teamBar .tcard[data-c="ghost"]' },
        allow: (a) => a.type === 'job' && a.c === 'ghost' && a.j === 'knight', done: (a) => a.type === 'job' },
      { say: tr('这是你的家：把我拖进去守着'), at: { cell: [3, 0] }, hand: { from: '#teamBar .tcard[data-c="ghost"]', to: { cell: [3, 0] } }, drop: [3, 0],
        allow: (a) => a.type === 'place' && a.c === 'ghost' && a.x === 3, done: (a) => a.type === 'place' },
      { say: tr('剩下的学姐帮你摆好啦'), at: '#teamBar', auto: 1.4,
        enter: () => { Object.assign(ui.setup.jobs, { tutu: 'queen', rocio: 'rook' }); Object.assign(ui.setup.place, { tutu: 4, rocio: 2 }); sync3D(); renderAll(); } },
      { say: tr('确认，开打！'), at: '#actionBar .btn.accent', hand: 'tap', allow: (a) => a.type === 'setup', done: (a) => a.type === 'setup' },
      // ---- 第 1 回合：第一个击破 ----
      { say: tr('第三步，开打！把她们全打倒，或者占领对方的家撑 3 回合，就赢了'), at: { cell: [3, 5] }, auto: 2.6, trophy: true, enter: tutBattleStart },
      { say: tr('先打哆啦！偷偷告诉你哦：图图超讨厌她——每次下课去找姐姐，哆啦都还在拖堂呢～'), at: { unit: ID.doula }, auto: 3.4, trophy: true },
      { say: tr('点图图'), at: { unit: ID.tutu }, hand: 'tap', check: (ui) => ui.sel === ID.tutu },
      { say: tr('图图拿的是「后」：8 个方向最多走 2 格。走到这里'), at: { cell: [4, 2] }, hand: { from: { unit: ID.tutu }, to: { cell: [4, 2] } }, drop: [4, 2],
        allow: (a) => a.type === 'move' && a.uid === ID.tutu && a.x === 4 && a.y === 2, done: (a) => a.type === 'move' },
      { say: tr('点哆啦，再点「普攻」'), at: () => popAtk() || { unit: ID.doula }, hand: 'tap', allow: (a) => isAtk(a, ID.tutu), done: (a) => isAtk(a, ID.tutu) },
      { say: tr('击破！左上角是行动点：每回合 3 点，走、打各花 1 点'), at: '#apRow', auto: 2.2 },
      { say: tr('结束回合'), at: endBtn, hand: 'tap', allow: (a) => a.type === 'endTurn', done: (a) => a.type === 'endTurn' },
      { wait: true, check: (ui, s) => s.turn === 0 && s.t === 2 },
      // ---- 第 2 回合：大招一下打两个 ----
      { say: tr('兔黄和小雪挤在一起……用大招！点 ROCIO'), at: { unit: ID.rocio }, hand: 'tap', check: (ui) => ui.sel === ID.rocio },
      { say: tr('点大招「爆炎」（花 2 点）'), at: ultBtn(tr('爆炎')), hand: 'tap', check: (ui) => ui.sel === ID.rocio && ui.mode === 'ult' && ui.ultWhich === 1 },
      { say: tr('点这一格（手机上点两下）'), at: { cell: [2, 2] }, hand: 'tap', allow: (a) => a.type === 'ult' && a.uid === ID.rocio, done: (a) => a.type === 'ult' },
      { say: tr('图图，往对手的家走！'), at: { cell: [4, 4] }, hand: { from: { unit: ID.tutu }, to: { cell: [4, 4] } }, drop: [4, 4], enter: () => { ui.sel = ID.tutu; ui.mode = null; },
        allow: (a) => a.type === 'move' && a.uid === ID.tutu && a.x === 4 && a.y === 4, done: (a) => a.type === 'move' },
      { say: tr('结束回合'), at: endBtn, hand: 'tap', allow: (a) => a.type === 'endTurn', done: (a) => a.type === 'endTurn' },
      { say: tr('对手的回合……'), at: { unit: ID.xiaoxue }, foe: [{ type: 'ult', uid: ID.xiaoxue, which: 1, x: 3, y: 1, cells: [[3, 1], [4, 1]], hits: [[4, 4]] }], check: (ui, s) => s.turn === 0 },
      // ---- 第 3 回合：马跳过冰块，再占家 ----
      { say: tr('小雪用冰块把我前面堵住了……'), at: { unit: ID.ghost }, auto: 2 },
      { say: tr('我拿的是「马」：走「日」字，能跳过人、火墙和冰块！点我'), at: { unit: ID.ghost }, hand: 'tap', check: (ui) => ui.sel === ID.ghost },
      { say: tr('跳过去！'), at: { cell: [4, 2] }, hand: { from: { unit: ID.ghost }, to: { cell: [4, 2] } }, drop: [4, 2],
        allow: (a) => a.type === 'move' && a.uid === ID.ghost && a.x === 4 && a.y === 2, done: (a) => a.type === 'move' },
      { say: tr('打小雪！（风克水）'), at: () => popAtk() || { unit: ID.xiaoxue }, hand: 'tap', allow: (a) => isAtk(a, ID.ghost), done: (a) => isAtk(a, ID.ghost) },
      { say: tr('最后 1 点：图图站上对手的家！撑 3 回合也能赢'), at: { cell: [3, 5] }, hand: { from: { unit: ID.tutu }, to: { cell: [3, 5] } }, drop: [3, 5], enter: () => { ui.sel = ID.tutu; ui.mode = null; },
        allow: (a) => a.type === 'move' && a.uid === ID.tutu && a.x === 3 && a.y === 5, done: (a) => a.type === 'move' },
      { say: tr('不过站在对手家里会掉血：每撑过一回合，依次掉 3、4、5 点'), at: { unit: ID.tutu }, auto: 3 },
      { say: tr('结束回合'), at: endBtn, hand: 'tap', allow: (a) => a.type === 'endTurn', done: (a) => a.type === 'endTurn' },
      { say: tr('对手的回合……'), at: { unit: ID.tuotuo }, foe: [{ type: 'ult', uid: ID.tuotuo, which: 1, x: 3, y: 5 }], check: (ui, s) => s.turn === 0 },
      // ---- 第 4 回合：被推开 → 互相掩护 → 报仇 ----
      { say: tr('糟糕！驼驼用「盾击」把图图推开了，占领要重新数'), at: { unit: ID.tutu }, auto: 2.4 },
      { say: tr('对手有人会推、有人会扔，所以队友要互相掩护'), at: { unit: ID.tuotuo }, auto: 2.2 },
      { say: tr('报仇！ROCIO 拿的是「车」：直着走多远都行'), at: { cell: [2, 3] }, hand: { from: { unit: ID.rocio }, to: { cell: [2, 3] } }, drop: [2, 3], enter: () => { ui.sel = ID.rocio; ui.mode = null; },
        allow: (a) => a.type === 'move' && a.uid === ID.rocio && a.x === 2 && a.y === 3, done: (a) => a.type === 'move' },
      { say: tr('打驼驼！火克金'), at: () => popAtk() || { unit: ID.tuotuo }, hand: 'tap', allow: (a) => isAtk(a, ID.rocio), done: (a) => isAtk(a, ID.rocio) },
    ],
  },
];

// ---------- 荧光笔 + 像素鼠标 ----------
const INK_YELLOW = 'rgba(255,224,20,.55)', INK_PINK = 'rgba(255,92,170,.5)', INK_ARROW = 'rgba(255,120,190,.55)';
// 圈（人、格子）或方框（按钮、卡片）：两遍笔画、边缘抖一点、首尾叠一截；p = 画到几成（0–1）
function inkMark(g, r, col, p, sd) {
  let seed = sd * 9301 + 49297; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = col;
  for (let pass = 0; pass < 2; pass++) {
    g.lineWidth = pass ? 7 : 13; g.beginPath();
    if (r.round) {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rx = r.w / 2 + 10, ry = r.h / 2 + 10, a0 = -2.2 + rnd() * .3, span = (Math.PI * 2 + .55) * p, n = 48;
      for (let i = 0; i <= n; i++) { const a = a0 + span * i / n, w = 1 + (rnd() - .5) * .05 + (i / n) * .06; const x = cx + Math.cos(a) * rx * w, y = cy + Math.sin(a) * ry * w; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    } else {
      const x0 = r.x - 8, y0 = r.y - 7, x1 = r.x + r.w + 8, y1 = r.y + r.h + 7, j = () => (rnd() - .5) * 5;
      const pts = [[x0 + 6, y0 + j()], [x1 + j(), y0 + j()], [x1 + j(), y1 + j()], [x0 + j(), y1 + j()], [x0 + j(), y0 - 2], [x0 + 26, y0 + j()]];
      const segs = pts.length - 1, upto = p * segs;
      pts.forEach(([x, y], i) => { if (i > upto + 1) return; const f = Math.min(1, upto - i + 1); if (!i) g.moveTo(x, y); else { const [px, py] = pts[i - 1]; g.lineTo(px + (x - px) * f, py + (y - py) * f); } });
    }
    g.stroke();
  }
  g.restore();
}
// 拖的路线：荧光笔虚线弧线 + 箭头
function inkArrow(g, ax, ay, bx, by, lift, p) {
  const mx = (ax + bx) / 2, my = (ay + by) / 2 - lift * 1.6, q = (t) => [(1 - t) * (1 - t) * ax + 2 * (1 - t) * t * mx + t * t * bx, (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * my + t * t * by];
  g.save(); g.strokeStyle = INK_ARROW; g.lineWidth = 9; g.lineCap = 'round'; g.setLineDash([16, 14]); g.beginPath();
  for (let i = 0; i <= 40 * p; i++) { const [x, y] = q(i / 40); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke(); g.setLineDash([]);
  if (p >= 1) { const [x1, y1] = q(.93), ang = Math.atan2(by - y1, bx - x1); g.lineWidth = 10; g.beginPath(); g.moveTo(bx - Math.cos(ang - .5) * 26, by - Math.sin(ang - .5) * 26); g.lineTo(bx, by); g.lineTo(bx - Math.cos(ang + .5) * 26, by - Math.sin(ang + .5) * 26); g.stroke(); }
  g.restore();
}
// 鼠标按下时冒出的一圈像素小方块
function pixelBurst(g, x, y, T) {
  const k = (T * 3) % 1; g.save(); g.fillStyle = 'rgba(255,170,30,.85)';
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, d = 10 + k * 18; g.fillRect(Math.round(x + Math.cos(a) * d) - 3, Math.round(y + Math.sin(a) * d) - 3, 6, 6); }
  g.restore();
}
// 电脑的像素箭头（白底黑边）：一格 = s 像素
function pixelArrow(s) {
  const M = ['O', 'OO', 'OWO', 'OWWO', 'OWWWO', 'OWWWWO', 'OWWWWWO', 'OWWWWWWO', 'OWWWWWWWO', 'OWWWWWWWWO', 'OWWWWWWWWWO', 'OWWWWWWOOOOO', 'OWWWOWWO', 'OWWOOWWO', 'OWO  OWWO', 'OO   OWWO', 'O     OWWO', '      OWWO', '       OO'];
  let r = ''; M.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'O' || ch === 'W') r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${ch === 'O' ? '#111' : '#fff'}"/>`; }));
  return `<svg width="${12 * s}" height="${19 * s}" viewBox="0 0 12 19" shape-rendering="crispEdges">${r}</svg>`;
}

const Tutorial = {
  active: false, step: 0, lesson: 0, LESSONS,
  // 学过的课（只是本机的小便利，读不到也没关系）
  doneSet() { try { return new Set(JSON.parse(localStorage.getItem('mogulia-tut') || '[]')); } catch (e) { return new Set(); } },
  markDone(id) { try { const d = this.doneSet(); d.add(id); localStorage.setItem('mogulia-tut', JSON.stringify([...d])); } catch (e) { /* 无痕模式等 */ } },

  makeState(lesson) { this.lesson = Math.max(0, Math.min(LESSONS.length - 1, +lesson || 0)); return LESSONS[this.lesson].make(); },
  L() { return LESSONS[this.lesson]; },
  cur() { return this.active ? this.L().steps[this.step] : null; },

  start() {
    this.active = true; this.step = 0; this.t0 = performance.now(); this.build(); this.foeRun = false;
    const st0 = this.cur(); if (st0 && st0.enter) setTimeout(() => { if (this.cur() === st0) { st0.enter(S); broadcast(); } }, 0);
    ['tutDlg', 'tutBlock', 'tutHelp'].forEach(id => this.el(id) && this.el(id).classList.remove('on'));
    if (this.el('tutArrow')) this.el('tutArrow').style.display = 'none';
  },
  stop() { this.active = false; this.hideAll(); },
  el(id) { return document.getElementById(id); },

  // 玩家能不能做这个动作：只允许这一步要求的
  allow(a) { const st = this.cur(); if (!st) return true; return st.allow ? st.allow(a) : false; },
  notify(a, ui, s) { const st = this.cur(); if (st && st.done && st.done(a, ui, s)) this.advance(); },
  advance() {
    const st = this.cur();
    this.step++; this.t0 = performance.now();
    if (this.step >= this.L().steps.length) { this.hideAll(); return; }
    const nx = this.cur(); if (nx.wallOpt) ui.wallOpt = nx.wallOpt;
    this.foeRun = false;
    if (nx.enter) { nx.enter(S); if (typeof broadcast === 'function') broadcast(); }
    if (typeof updateHighlights === 'function') updateHighlights();
  },
  render() {},

  // ---------- 画面上的引导层 ----------
  // · 台词：第一版那种 galgame 对话框（学姐立绘 + 名字 + 逐字打出），不挡点击；要点的东西在下半屏时，对话框自动挪到上面
  // · 圈 / 框 / 虚线箭头：像荧光笔画上去的（半透明、两头叠一点、边缘有点抖，开头会"画"出来）
  // · 鼠标：电脑的像素箭头，点一下 / 按住拖过去
  build() {
    if (this.el('gdInk')) return;
    const cv = document.createElement('canvas'); cv.id = 'gdInk'; document.body.appendChild(cv);
    const cur = document.createElement('div'); cur.id = 'gdCur'; cur.innerHTML = pixelArrow(3); document.body.appendChild(cur);
    // 只看几秒的步骤：点屏幕任何地方都能跳过
    document.addEventListener('pointerdown', () => { const st = this.cur(); if (st && st.auto && performance.now() - this.t0 > 600) this.advance(); }, true);
  },
  hideAll() {
    const cv = this.el('gdInk'); if (cv) cv.style.display = 'none';
    const cur = this.el('gdCur'); if (cur) cur.style.display = 'none';
    const d = this.el('tutDlg'); if (d) d.classList.remove('on', 'gd', 'top');
    clearInterval(this.typing); this.said = null;
  },
  // 对话框：换了一句就重新逐字打（一个字一声"嘟"）
  say(text) {
    const d = this.el('tutDlg'); if (!d) return;
    if (!d.classList.contains('gd')) { d.classList.add('on', 'gd'); this.el('tutWho').style.backgroundImage = `url(${IMG.full.ghost.src})`; }
    if (this.said === text) return;
    this.said = text; clearInterval(this.typing);
    const t = this.el('tutT'), chars = [...text]; let n = 0;
    t.textContent = '';
    this.typing = setInterval(() => { n++; t.textContent = chars.slice(0, n).join(''); Sfx.voice('ghost', chars[n - 1]); if (n >= chars.length) clearInterval(this.typing); }, 26);
  },
  // 把 at / from / to 换成屏幕上的一个框 {x, y, w, h}；round = 画圈（棋盘上的人 / 格子），否则画方框
  rect(at) {
    if (typeof at === 'function') at = at();
    if (!at) return null;
    if (at instanceof Element) { const r = at.getBoundingClientRect(); return r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; }
    if (typeof at === 'string') { const e = document.querySelector(at); return e ? this.rect(e) : null; }
    const box = (pts, pad) => { if (!pts.length) return null; const xs = pts.map(p => p.x), ys = pts.map(p => p.y); return { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2, round: true }; };
    const unitPts = (id) => { const top = Board3D.unitScreen(id), foot = Board3D.unitScreen(id, false); return top && foot ? [top, foot] : []; };
    if (at.unit != null) { const p = unitPts(at.unit); if (!p.length) return null; const r = box(p, 0), w = Math.max(70, r.h * .62); return { x: r.x + r.w / 2 - w / 2, y: r.y - 8, w, h: r.h + 22, round: true }; }
    if (at.units) return box(at.units.flatMap(unitPts), 34);
    if (at.cell) { const c = Board3D.cellScreen(at.cell[0], at.cell[1]), e = Board3D.cellScreen(at.cell[0] + .5, at.cell[1]); const s = Math.max(44, Math.abs(e.x - c.x) * 2.1); return { x: c.x - s / 2, y: c.y - s / 2, w: s, h: s, round: true }; }
    return null;
  },
  // 每帧调用：对话框、荧光笔、鼠标
  place() {
    const st = this.cur(); if (!this.el('gdInk')) return;
    if (!st || st.wait || (typeof cutinUntil !== 'undefined' && Date.now() < cutinUntil)) { this.hideAll(); if (st && st.check && st.check(ui, S)) this.advance(); return; }
    if (st.check && st.check(ui, S)) { this.advance(); return; }
    if (st.auto && performance.now() - this.t0 > st.auto * 1000) { this.advance(); return; }
    // 有剧本的敌方回合：轮到对手时，按剧本一个一个做，最后结束回合
    if (st.foe && S.turn === 1 && !this.foeRun) {
      this.foeRun = true;
      st.foe.forEach((a, i) => setTimeout(() => { if (this.cur() === st) { applyAction(S, 1, a); broadcast(); } }, 900 + i * 1600));
      setTimeout(() => { if (this.cur() === st) { applyAction(S, 1, { type: 'endTurn' }); broadcast(); } }, 900 + st.foe.length * 1600 + 1400);
    }
    this.say(st.say);
    // 要点的卡片 / 按钮在屏幕外（比如选人列表要往下翻）：每一步自动滚过去一次
    if (this.scrolled !== st) {
      this.scrolled = st;
      let el = typeof st.at === 'function' ? st.at() : st.at; if (typeof el === 'string') el = document.querySelector(el);
      if (el instanceof Element) { const b = el.getBoundingClientRect(); if (b.top < 70 || b.bottom > innerHeight - 70) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }
    const r = this.rect(st.at);
    // 要点的东西在下半屏 → 对话框放到上面，免得挡住
    this.el('tutDlg').classList.toggle('top', !!r && r.y + r.h / 2 > innerHeight * .5);
    const cv = this.el('gdInk'), dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(innerWidth * dpr) || cv.height !== Math.round(innerHeight * dpr)) { cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); }
    cv.style.display = 'block';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    const T = (performance.now() - this.t0) / 1000, draw = Math.min(1, T / .45);   // 前 0.45 秒：荧光笔"画"出来
    if (r) inkMark(g, r, st.trophy ? INK_PINK : INK_YELLOW, draw, this.step * 7 + this.lesson * 31 + Math.floor(T * 4));
    this.moveCursor(st, r, g, T);
  },
  // 像素鼠标：点一下 = 移过去按一下（冒出一圈像素小方块）；拖 = 从 from 按住拖到 to（沿途是荧光笔虚线箭头）
  moveCursor(st, r, g, T) {
    const cur = this.el('gdCur');
    if (!st.hand || !r) { cur.style.display = 'none'; return; }
    const put = (x, y, press) => { cur.style.display = 'block'; cur.style.transform = `translate(${x - 2}px, ${y - 2}px)`; cur.classList.toggle('press', !!press); if (press) pixelBurst(g, x, y, T); };
    if (st.hand === 'tap') {
      const k = T % 1.5, cx = r.x + r.w / 2, cy = r.y + r.h / 2, e = Math.min(1, k / .5);
      put(cx + 46 * (1 - e), cy + 38 * (1 - e), k > .55 && k < .8);
      return;
    }
    const a = this.rect(st.hand.from), b = this.rect(st.hand.to); if (!a || !b) { cur.style.display = 'none'; return; }
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const len = Math.hypot(bx - ax, by - ay), lift = Math.min(90, len * .3);
    inkArrow(g, ax, ay, bx, by, lift, Math.min(1, T / .7));
    const k = T % 2.6;
    if (k < .4) put(ax, ay, k > .22);
    else if (k < 1.75) { const e = (k - .4) / 1.35, s = e * e * (3 - 2 * e); put(ax + (bx - ax) * s, ay + (by - ay) * s - Math.sin(s * Math.PI) * lift, true); }
    else if (k < 2.1) put(bx, by, false);
    else cur.style.display = 'none';
  },

  // ---------- 一课结束 ----------
  // 对局里赢了（app.js 的结算画面会调用）：返回给结算画面用的文字和按钮
  onResult(won) {
    this.markDone('main'); this.stop();
    return { text: won ? tr('特训完成！你已经会玩啦') : tr('再来一次吧'), next: won ? tr('和幽灵学姐玩（简单）') : tr('再来一次'), go: () => won ? startMode('ai', 'easy') : startMode('tutorial', 0) };
  },
  // 主菜单【互动教程】：就一局
  openMenu() { startMode('tutorial', 0); },

};
