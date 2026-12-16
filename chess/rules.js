// PROTOTYPE - NOT FOR PRODUCTION
// 纯规则：state 是可 JSON 序列化的对象；applyAction 在权威端（建房方 / 同屏）上运行。
// 时间：state.t 是"半回合"计数（每方行动一次 +1）。持续 N 回合 = 2N 个半回合。

// 棋盘尺寸相关的全局量：随 setBoard(6 | 8) 一起变（每局开始、收到联网状态时调用）
let N, HOME_Y, BASE, SETUP_X, JOB_DECK, TEAM_N, CURFEW_T, HARD_CAP_T;
function setBoard(n) {
  const B = BOARDS[n] || BOARDS[TUNING.BOARD];
  N = BOARDS[n] ? n : TUNING.BOARD;
  HOME_Y = [0, N - 1];
  BASE = [[B.base, 0], [B.base, N - 1]];          // 6×6：d1 / d6 · 8×8：e1 / e8
  SETUP_X = B.setupX;                             // 6×6：c–e · 8×8：c–g
  JOB_DECK = B.jobs; TEAM_N = B.team;
  CURFEW_T = B.curfewT || TUNING.CURFEW_T; HARD_CAP_T = B.hardCapT || TUNING.HARD_CAP_T;   // 大棋盘走得远，宵禁晚一点
}
setBoard(TUNING.BOARD);
const FILES = 'abcdefgh';
const sq = (x, y) => FILES[x] + (y + 1);
const inB = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function newGame(size = N) {
  setBoard(size);
  return {
    size: N, phase: 'dice', dice: [null, null], first: null,
    draftOrder: [], draftIdx: 0, picks: [[], []],
    setup: [{ ready: false }, { ready: false }],
    units: [], walls: [], puddles: [], t: 0, turn: 0, ap: 0, winner: null, winReason: '',
    log: [], fx: [], fxSeq: 0,
  };
}

function log(s, msg) { s.log.push(msg); if (s.log.length > 40) s.log.shift(); }
function fx(s, e) { s.fx.push(e); }

// ---------- 查询 ----------
const alive = (s) => s.units.filter(u => u.hp > 0);
const unitAt = (s, x, y) => s.units.find(u => u.hp > 0 && u.x === x && u.y === y);
const wallAt = (s, x, y) => s.walls.some(w => w.x === x && w.y === y && s.t < w.until);
const fireAt = (s, x, y) => s.walls.some(w => w.x === x && w.y === y && s.t < w.until && w.kind !== 'ice');
const canFly = (u) => !!CHARS[u.char].fly;   // 雨忧（会飞）：移动时能越过火墙 / 冰块（不能停在上面）
// 普攻、大招的贴纸样子：角色自己的 fx，没有就按属性
const fxOf = (c) => c.fx || (ELEMENTS[c.el] || {}).fx || 'fire';
const puddleAt = (s, x, y) => (s.puddles || []).find(p => p.x === x && p.y === y && s.t < p.until);
const isFree = (s, x, y) => inB(x, y) && !unitAt(s, x, y) && !wallAt(s, x, y);
const onEnemyBase = (u) => u.x === BASE[1 - u.side][0] && u.y === BASE[1 - u.side][1];

const DIR8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTH = DIR8.slice(0, 4), DIAG = DIR8.slice(4);
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

const isRooted = (s, u) => u.rootedOn === s.t;      // 麻醉针：本回合不能移动
const isStuck = (s, u) => u.stuckOn === s.t;        // 走进敌方水洼：本回合不能再移动

function moveCells(s, u) {
  const out = [];
  if (isRooted(s, u) || isStuck(s, u)) return out;
  const fly = canFly(u);
  const slide = (dirs, max) => {
    for (const [dx, dy] of dirs) for (let i = 1; i <= max; i++) {
      const x = u.x + dx * i, y = u.y + dy * i;
      if (!inB(x, y) || unitAt(s, x, y)) break;
      if (wallAt(s, x, y)) { if (fly) continue; break; }
      out.push([x, y]);
    }
  };
  if (u.job === 'queen') slide(DIR8, TUNING.QUEEN_RANGE);
  else if (u.job === 'king') slide(DIR8, 1);
  else if (u.job === 'rook') slide(ORTH, N);
  else if (u.job === 'bishop') slide(DIAG, N);
  else if (u.job === 'knight') for (const [dx, dy] of KNIGHT) if (isFree(s, u.x + dx, u.y + dy)) out.push([u.x + dx, u.y + dy]);
  return out;
}

// 形状：line = 方向 + 距离范围（会被火墙挡住）；area = 方形区域（不被挡）
const SHAPES = {
  cross12: { dirs: ORTH, min: 1, max: 2 },
  diag12: { dirs: DIAG, min: 1, max: 2 },
  cross1: { dirs: ORTH, min: 1, max: 1 },
  star12: { dirs: DIR8, min: 1, max: 2 },
  cross23: { dirs: ORTH, min: 2, max: 3 },
  ring1: { area: 1 },
  sq2: { area: 2 },
};
// 普攻最远够到几格（周围一圈 = 1）：1 格 = 近战，2 格以上 = 远程
function shapeReach(k) { const sh = SHAPES[k]; if (!sh) return 1; if (sh.cells) return Math.max(1, ...sh.cells.map(([a, b]) => Math.max(Math.abs(a), Math.abs(b)))); return sh.area || sh.max; }
const isRanged = (c) => shapeReach(CHARS[c].shape) >= 2;
// 返回形状覆盖的格子（相对于 (x,y)），可选地按火墙截断
function shapeCells(s, shapeKey, x, y, respectWalls = true) {
  const sh = SHAPES[shapeKey], out = [];
  if (sh.cells) return sh.cells.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => inB(a, b));   // 自制角色：画出来的格子
  if (sh.area) {
    for (let dx = -sh.area; dx <= sh.area; dx++) for (let dy = -sh.area; dy <= sh.area; dy++)
      if ((dx || dy) && inB(x + dx, y + dy)) out.push([x + dx, y + dy]);
    return out;
  }
  for (const [dx, dy] of sh.dirs) for (let i = 1; i <= sh.max; i++) {
    const cx = x + dx * i, cy = y + dy * i;
    if (!inB(cx, cy)) break;
    if (respectWalls && s && wallAt(s, cx, cy)) break;
    if (i >= sh.min) out.push([cx, cy]);
  }
  return out;
}

function elemMult(atkEl, defEl) {
  if (ELEMENTS[atkEl].beats.includes(defEl)) return TUNING.ADV_MULT;
  if (ELEMENTS[defEl].beats.includes(atkEl)) return TUNING.DIS_MULT;
  return 1;
}
// ---------- 效果系统：四种来源 → 同一套效果语言 ----------
let rand = () => Math.random();   // 测试时可替换
// 带时限的状态效果。group 相同的效果互相替换（护盾类不叠加）
function addEffect(u, eff) {
  u.effects = (u.effects || []).filter(e => e.id !== eff.id && !(eff.group && e.group === eff.group)).concat(eff);
}
const activeEffects = (s, u) => (u.effects || []).filter(e => s.t < e.until);
const hasEffect = (s, u, id) => activeEffects(s, u).some(e => e.id === id);
function condOk(s, u, cond, ctx) {
  if (!cond) return true;
  if (cond.adjacentTo && !alive(s).some(v => v.char === cond.adjacentTo && v.id !== u.id && cheb(u, v) === 1)) return false;
  if (cond.target && !(ctx.target && ctx.target.char === cond.target)) return false;
  return true;
}
// 当前生效的羁绊（对整场而言）
function activeBonds(s, u) {
  return BONDS.filter(b => b.chars.includes(u.char) && b.chars.every(c => c === u.char || alive(s).some(v => v.char === c &&
    (b.relation === 'same' ? v.side === u.side : v.side !== u.side))));
}
// 收集某个角色此刻身上所有修正：{ stat, value, label }
function collectMods(s, u, ctx = {}) {
  const out = [];
  for (const e of activeEffects(s, u)) if (e.stat) out.push({ stat: e.stat, value: e.value, label: e.name, effId: e.id, once: e.once });
  for (const b of activeBonds(s, u)) for (const e of b.effects)
    if (e.who === u.char && condOk(s, u, e.cond, ctx)) out.push({ stat: e.stat, value: e.value, label: tr(`羁绊·{0}`, [b.name]) });
  for (const t of (CHAR_TALENTS[u.char] || [])) for (const e of (TALENTS[t].effects || []))
    if (condOk(s, u, e.cond, ctx)) out.push({ stat: e.stat, value: e.value, label: TALENTS[t].name });
  for (const id of (u.cards || [])) for (const e of ((TALENT_CARDS[id] || {}).effects || []))
    if (condOk(s, u, e.cond, ctx)) out.push({ stat: e.stat, value: e.value, label: TALENT_CARDS[id].name });
  // 风助火：火属性角色身边一圈有风属性的队友，普攻和大招伤害都 +WIND_FIRE
  if (CHARS[u.char].el === 'fire' && s.units.some(v => v !== u && v.hp > 0 && v.side === u.side && CHARS[v.char].el === 'wind' && cheb(u, v) <= 1))
    out.push({ stat: 'atkAll', value: TUNING.WIND_FIRE, label: tr('风助火') });
  return out;
}
const isForbidden = (s, u, target, action) => collectMods(s, u, { target }).some(m => m.stat === 'forbid' && m.value === action);
const hasFlag = (s, u, target, flag) => collectMods(s, u, { target }).some(m => m.stat === 'flag' && m.value === flag);
const isShielded = (s, u) => hasEffect(s, u, 'shield');
const isPoisoned = (s, u) => hasEffect(s, u, 'poison');
const isLaughing = (s, u) => hasEffect(s, u, 'laugh');
const isGhost = (s, u) => u.ghostUntil != null && s.t < u.ghostUntil;
const isFrozen = (s, u) => u.frozenOn === s.t;
// 冷却按角色单独计算，两个大招共用。cdLeft = 这个角色还要等几个己方回合（不算放大招的那一回合）
const ultReady = (s, u) => s.t >= (u.readyAt || 0);
function cdLeft(s, u) {
  let n = 0;
  for (let T = s.t; T < (u.readyAt || 0); T++) if ((s.first + T) % 2 === u.side && T !== u.ultAt) n++;
  return n;
}
const ultUsedThisTurn = (s, u) => u.ultAt === s.t;
const ultOf = (char, which = 0) => CHARS[char].ults[which] || CHARS[char].ults[0];

// kind: 'normal'（普攻，吃 atkAdd）| 'skill'
function calcDamage(s, src, dst, base, kind = 'skill') {
  const sm = collectMods(s, src, { target: dst }), dm = collectMods(s, dst, { attacker: src });
  const sum = (ms, st) => ms.filter(m => m.stat === st).reduce((a, m) => a + m.value, 0);
  const prod = (ms, st) => ms.filter(m => m.stat === st).reduce((a, m) => a * m.value, 1);
  let d = base + (kind === 'normal' ? sum(sm, 'atkAdd') : 0) + sum(sm, 'atkAll');
  const takenMult = prod(dm, 'dmgTakenMult');
  d *= prod(sm, 'atkMult') * elemMult(CHARS[src.char].el, CHARS[dst.char].el) * takenMult;
  d = takenMult === 0 ? 0 : Math.max(1, Math.round(d));          // 冰盾：整次挡住
  d = Math.max(0, d + sum(dm, 'dmgTakenAdd'));                     // 笑场 +1 / 鬼的护佑 −3
  // 只列出真正影响这次伤害的：攻击方的输出修正 + 受击方的受伤修正
  const notes = [...sm.filter(m => m.stat === 'atkMult' || m.stat === 'atkAll' || (m.stat === 'atkAdd' && kind === 'normal')),
    ...dm.filter(m => m.stat === 'dmgTakenAdd' || m.stat === 'dmgTakenMult')].filter(m => m.label).map(m => m.label);
  return {
    d, notes: [...new Set(notes)],
    consume: dm.filter(m => m.once).map(m => m.effId),
    consumeSrc: kind === 'normal' ? sm.filter(m => m.once && m.stat === 'atkAdd').map(m => m.effId) : [],
  };
}

function dealDamage(s, src, dst, base, label, kind = 'skill') {
  const { d, notes, consume, consumeSrc } = calcDamage(s, src, dst, base, kind);
  dst.hp = Math.max(0, dst.hp - d);
  if (consume.length) dst.effects = dst.effects.filter(e => !consume.includes(e.id));
  if (consumeSrc.length) src.effects = src.effects.filter(e => !consumeSrc.includes(e.id));
  const m = elemMult(CHARS[src.char].el, CHARS[dst.char].el);
  fx(s, { k: 'dmg', x: dst.x, y: dst.y, n: d, adv: m > 1 ? 1 : m < 1 ? -1 : 0, notes });
  log(s, `${CHARS[src.char].name}${label}→${CHARS[dst.char].name} −${d}${m > 1 ? tr('（克制！）') : m < 1 ? tr('（被克）') : ''}${notes.length ? tr('［') + notes.join(tr('、')) + tr('］') : ''}`);
  if (dst.hp <= 0) { log(s, tr(`{0} 退场了`, [CHARS[dst.char].name])); fx(s, { k: 'ko', x: dst.x, y: dst.y }); dst.occ = 0; }
}
// 治疗：站在敌方据点上的角色只吃一半
function heal(s, u, n) {
  if (onEnemyBase(u)) n = Math.floor(n * TUNING.OCCUPY_HEAL_MULT);
  const before = u.hp; u.hp = Math.min(u.maxHp, u.hp + n);
  fx(s, { k: 'heal', x: u.x, y: u.y, n: u.hp - before });
  return u.hp - before;
}

// 普攻目标
function attackTargets(s, u) {
  const c = CHARS[u.char];
  const cells = shapeCells(s, c.shape, u.x, u.y);
  return cells.map(([x, y]) => unitAt(s, x, y)).filter(t => t &&
    (t.side !== u.side ? !isGhost(s, t) && (c.atk > 0) : (c.heal && t.hp < t.maxHp)));
}

// ---------- 大招 ----------
const within = (u, r) => { const out = []; for (let x = u.x - r; x <= u.x + r; x++) for (let y = u.y - r; y <= u.y + r; y++) if (inB(x, y) && (x !== u.x || y !== u.y)) out.push([x, y]); return out; };
function wallCells(cx, cy, horiz) {
  return horiz ? [[cx - 1, cy], [cx, cy], [cx + 1, cy]] : [[cx, cy - 1], [cx, cy], [cx, cy + 1]];
}
// 沿方向往前推 / 拉，最多 n 格，碰到棋子 / 火墙 / 边缘停下；返回实际落点
function slideUnit(s, t, dx, dy, n) {
  let x = t.x, y = t.y, moved = 0;
  for (let i = 0; i < n; i++) { if (!isFree(s, x + dx, y + dy)) break; x += dx; y += dy; moved++; }
  return { x, y, moved, blocked: moved < n };
}
// 图图冲撞：沿方向冲最多 dist 格，返回落点和撞到的敌人
function chargePlan(s, u, dir, dist) {
  const [dx, dy] = DIR8[dir];
  let x = u.x, y = u.y;
  for (let i = 0; i < dist; i++) { if (!isFree(s, x + dx, y + dy)) break; x += dx; y += dy; }
  const h = unitAt(s, x + dx, y + dy);
  return { x, y, hit: h && h.side !== u.side && !isGhost(s, h) ? h : null };
}
// 投掷落点：图图周围 5×5 的空格；敌对的雨忧只能轻放在图图身边
function throwDests(s, u, t) {
  // 扔冰块：可以落在空格，也可以砸在有人的格子上（无形态的学姐砸不到）
  if (t && t.ice) return within(u, ultOf(u.char, 0).reach).filter(([x, y]) => { if ((x === t.x && y === t.y) || wallAt(s, x, y)) return false; const v = unitAt(s, x, y); return !v || !isGhost(s, v); });
  const gentle = hasFlag(s, u, t, 'gentleThrow');
  return within(u, gentle ? 1 : ultOf(u.char, 0).reach).filter(([x, y]) => isFree(s, x, y));
}
// 兔黄吸引：米字方向上 2~3 格处的第一个敌人
function magnetTarget(s, u, dir, range) {
  const [dx, dy] = DIR8[dir];
  for (let i = 1; i <= range; i++) {
    const x = u.x + dx * i, y = u.y + dy * i;
    if (!inB(x, y) || wallAt(s, x, y)) return null;
    const t = unitAt(s, x, y);
    if (t) return t.side !== u.side && i >= 2 ? t : null;
  }
  return null;
}
const lineCells = (u, dir, n) => { const [dx, dy] = DIR8[dir], out = []; for (let i = 1; i <= n; i++) { const x = u.x + dx * i, y = u.y + dy * i; if (!inB(x, y)) break; out.push([x, y]); } return out; };

// 小雪的冰块：一共 count 块，每块二选一——放在空格当障碍（a.cells），或者砸普攻范围内的敌人（a.hits，同一个人可以砸好几块）
// 没给 cells / hits（人机、弹窗快捷）：点敌人 = 全部砸 TA；点空格 = 从那格往外自动摆满
const iceAt = (s, x, y) => s.walls.some(w => w.x === x && w.y === y && s.t < w.until && w.kind === 'ice');
function icePlan(s, u, U, a, target) {
  const freeOk = (x, y) => cheb(u, { x, y }) <= U.reach && isFree(s, x, y);
  const enemyOk = (x, y) => { const t = unitAt(s, x, y); return t && t.side !== u.side && !isGhost(s, t) && cheb(u, { x, y }) <= U.reach; };
  if (!Array.isArray(a.cells) && !Array.isArray(a.hits)) {
    if (target) return { place: [], hits: Array.from({ length: U.count }, () => [a.x, a.y]) };
    const place = [[a.x, a.y]];
    for (const [dx, dy] of [...ORTH, ...DIAG]) { if (place.length >= U.count) break; const x = a.x + dx, y = a.y + dy; if (freeOk(x, y)) place.push([x, y]); }
    return { place, hits: [] };
  }
  const place = (a.cells || []).map(c => [c[0] | 0, c[1] | 0]), hits = (a.hits || []).map(c => [c[0] | 0, c[1] | 0]);
  if (!place.length && !hits.length) return tr('至少用一块冰');
  if (place.length + hits.length > U.count) return tr(`冰块一共只有 {0} 块`, [U.count]);
  if (new Set(place.map(String)).size !== place.length) return tr('同一格只能放一块冰');
  if (!place.every(([x, y]) => freeOk(x, y))) return tr('冰块只能放在小雪周围的空格');
  if (!hits.every(([x, y]) => enemyOk(x, y))) return tr('只能砸小雪周围的敌人');
  if (![...place, ...hits].some(([x, y]) => x === a.x && y === a.y)) return tr('大招目标不合法');
  return { place, hits };
}
// 冰块耐久：一次打出 ≥ ICE_HP 点就碎（普攻、爆炎、水柱都算；不看属性相克）
const ICE_HP = () => (STATS.xiaoxue.ice && STATS.xiaoxue.ice.hp) || 3;
// cells 里每格各自的伤害 dmgOf(i)；返回碎了几块
function shatterIce(s, cells, dmgOf) {
  let n = 0;
  cells.forEach(([x, y], i) => {
    if (!iceAt(s, x, y) || dmgOf(i) < ICE_HP()) return;
    s.walls = s.walls.filter(w => !(w.kind === 'ice' && w.x === x && w.y === y));
    fx(s, { k: 'iceBreak', x, y }); n++;
  });
  return n;
}
// 普攻这一下能打多少（给打冰块用：算鼓点 / 中毒，不算相克）
function atkPower(s, u) {
  const sm = collectMods(s, u, {});
  const add = sm.filter(m => m.stat === 'atkAdd').reduce((a, m) => a + m.value, 0), mult = sm.filter(m => m.stat === 'atkMult').reduce((a, m) => a * m.value, 1);
  return Math.round((CHARS[u.char].atk + add) * mult);
}
// 普攻能打到的冰块：直线形状打到第一块墙为止（是冰块就能打），方形范围里的冰块都能打；伤害不够打不碎的不算
function iceTargets(s, u) {
  const c = CHARS[u.char], sh = SHAPES[c.shape], out = [];
  if (!c.atk || atkPower(s, u) < ICE_HP()) return out;
  if (sh.area || sh.cells) return shapeCells(s, c.shape, u.x, u.y, false).filter(([x, y]) => iceAt(s, x, y));   // 方形范围和自制角色画的格子：范围里的冰块都能打
  for (const [dx, dy] of sh.dirs) for (let i = 1; i <= sh.max; i++) {
    const x = u.x + dx * i, y = u.y + dy * i;
    if (!inB(x, y)) break;
    if (wallAt(s, x, y)) { if (i >= sh.min && iceAt(s, x, y)) out.push([x, y]); break; }
  }
  return out;
}
// 大招目标：返回 [{x,y,opt?,auto?}]；空数组表示当前不能放。opt：火墙 'h'/'v'，方向类大招为方向编号
function ultTargets(s, u, opt, which = 0) {
  const U = ultOf(u.char, which), c = CHARS[u.char], out = [];
  const enemiesIn = (cells) => cells.map(([x, y]) => unitAt(s, x, y)).filter(t => t && t.side !== u.side);
  const allies = () => alive(s).filter(t => t.side === u.side);
  switch (U.key) {
    case 'firewall': {
      const horiz = opt !== 'v';
      for (let x = u.x - U.reach; x <= u.x + U.reach; x++) for (let y = u.y - U.reach; y <= u.y + U.reach; y++)
        if (wallCells(x, y, horiz).every(([a, b]) => isFree(s, a, b))) out.push({ x, y });
      return out;
    }
    case 'blast':
      return shapeCells(s, c.shape, u.x, u.y).filter(([x, y]) => { const area = [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]; return enemiesIn(area).length || (U.dmg >= ICE_HP() && area.some(([a, b]) => iceAt(s, a, b))); }).map(([x, y]) => ({ x, y }));
    case 'freeze':
      return enemiesIn(shapeCells(s, c.shape, u.x, u.y)).length ? [{ x: u.x, y: u.y, auto: true }] : [];
    case 'ice':   // 空格 = 放冰块；普攻范围内的敌人 = 砸
      return [...within(u, U.reach).filter(([x, y]) => isFree(s, x, y)).map(([x, y]) => ({ x, y })),
        ...enemiesIn(within(u, U.reach)).filter(t => !isGhost(s, t)).map(t => ({ x: t.x, y: t.y, opt: 'smash' }))];   // 放和砸同一个范围
    case 'throw':
      return [...DIR8.map(([dx, dy]) => unitAt(s, u.x + dx, u.y + dy)).filter(t => t && !isGhost(s, t) && throwDests(s, u, t).length).map(t => ({ x: t.x, y: t.y })),
        ...DIR8.map(([dx, dy]) => [u.x + dx, u.y + dy]).filter(([x, y]) => iceAt(s, x, y)).map(([x, y]) => ({ x, y, opt: 'ice' }))];
    case 'charge':
      for (let d = 0; d < 8; d++) { const p = chargePlan(s, u, d, U.dist); if (p.hit) out.push({ x: p.hit.x, y: p.hit.y, opt: d }); else if (p.x !== u.x || p.y !== u.y) out.push({ x: p.x, y: p.y, opt: d }); }
      return out;
    case 'rescue':
      return within(u, U.reach).filter(([x, y]) => isFree(s, x, y) && allies().some(t => t.id !== u.id && Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) === 1)).map(([x, y]) => ({ x, y }));
    case 'swap':
      return [...allies().filter(t => t.id !== u.id && cheb(u, t) <= U.reach).map(t => ({ x: t.x, y: t.y })),
        ...within(u, U.reach).filter(([x, y]) => iceAt(s, x, y)).map(([x, y]) => ({ x, y, opt: 'ice' }))];
    case 'shield':
      return allies().map(t => ({ x: t.x, y: t.y }));
    case 'bash':
      return ORTH.map(([dx, dy]) => unitAt(s, u.x + dx, u.y + dy)).filter(t => t && t.side !== u.side && !isGhost(s, t)).map(t => ({ x: t.x, y: t.y }));
    case 'medic': {
      const res = enemiesIn(shapeCells(s, c.shape, u.x, u.y)).map(t => ({ x: t.x, y: t.y }));
      res.push({ x: u.x, y: u.y });
      return res;
    }
    case 'tranq':
      return enemiesIn(shapeCells(s, c.shape, u.x, u.y)).map(t => ({ x: t.x, y: t.y }));
    case 'chain':
      return enemiesIn(shapeCells(s, c.shape, u.x, u.y)).map(t => ({ x: t.x, y: t.y }));
    case 'magnet':
      for (let d = 0; d < 8; d++) { const t = magnetTarget(s, u, d, U.range); if (t) out.push({ x: t.x, y: t.y, opt: d }); }
      return out;
    case 'wave':
      return alive(s).some(t => t.side !== u.side) ? [{ x: u.x, y: u.y, auto: true }] : [];
    case 'drum':
      return allies().filter(t => !CHARS[t.char].heal).map(t => ({ x: t.x, y: t.y }));
    case 'phase':
      return [{ x: u.x, y: u.y, auto: true }];
    case 'ward':
      return allies().filter(t => cheb(u, t) <= U.reach && !onEnemyBase(t)).map(t => ({ x: t.x, y: t.y }));
    case 'jet':
      for (let d = 0; d < 4; d++) {
        const cells = lineCells(u, d, U.range);
        if (cells.length && (enemiesIn(cells).length || cells.some(([x, y]) => wallAt(s, x, y)))) out.push({ x: cells[0][0], y: cells[0][1], opt: d });
      }
      return out;
    case 'prog': {
      // 自制角色的积木大招：enemy = 范围内一个敌人；allEnemies = 范围内所有敌人；ally = 周围 5×5 一个队友（含自己）；self = 自己
      const inShape = shapeCells(s, c.shape, u.x, u.y).map(([x, y]) => unitAt(s, x, y)).filter(t => t && t.side !== u.side && !isGhost(s, t));
      if (U.target === 'enemy') return inShape.map(t => ({ x: t.x, y: t.y }));
      if (U.target === 'allEnemies' || U.target === 'near2' || U.target === 'near3') return inShape.length ? [{ x: u.x, y: u.y, auto: true }] : [];
      if (U.target === 'ally') return allies().filter(t => cheb(u, t) <= 2).map(t => ({ x: t.x, y: t.y }));
      return [{ x: u.x, y: u.y, auto: true }];
    }
    case 'puddle':
      for (let d = 0; d < 4; d++) { const cells = lineCells(u, d, U.range).filter(([x, y]) => !wallAt(s, x, y)); if (cells.length) out.push({ x: cells[0][0], y: cells[0][1], opt: d }); }
      return out;
  }
  return out;
}
// 某个大招在某格的完整效果范围（给界面画预览用）
function ultArea(s, u, which, x, y, opt) {
  const U = ultOf(u.char, which);
  if (U.key === 'firewall') return wallCells(x, y, opt !== 'v');
  if (U.key === 'blast') return [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => inB(a, b));
  if (U.key === 'jet' || U.key === 'puddle') return lineCells(u, opt, U.range);
  return [[x, y]];
}

function canAct(s, side, u) {
  if (s.phase !== 'battle') return tr('还没开战');
  if (s.turn !== side) return tr('不是你的回合');
  if (!u || u.hp <= 0 || u.side !== side) return tr('选择你自己的角色');
  if (isFrozen(s, u)) return tr(`{0} 被冻住了，这回合不能行动`, [CHARS[u.char].name]);
  return null;
}
// 离开原来的格子：占领计数清零
function leaveSquare(u) { u.occ = 0; }
function moveUnit(ev, t, x, y, kind = 'hop') {
  ev.moves = ev.moves || [];
  ev.moves.push({ id: t.id, fx: t.x, fy: t.y, x, y, kind });
  if (t.x !== x || t.y !== y) { t.x = x; t.y = y; leaveSquare(t); }
}

// ---------- 动作 ----------
function applyAction(s, side, a) {
  s.fx = [];
  const err = doAction(s, side, a);
  if (!err) s.fxSeq++;
  return err;
}

function doAction(s, side, a) {
  // ---------- 暂停（a.now 由权威端填入当前时间）----------
  if (a.type && a.type.startsWith('pause') || a.type === 'resume') return doPause(s, side, a);
  if (s.paused) return tr('游戏暂停中');
  if (s.pending) {
    if (a.type !== 'meme') return s.pending.side === side ? tr('先选一个梗！') : tr('对方正在想梗……');
    return resolveMeme(s, side, a);
  }
  switch (a.type) {
    case 'roll': {
      if (s.phase !== 'dice') return tr('不在掷骰阶段');
      if (s.dice[side] != null) return tr('你已经掷过了');
      s.dice[side] = 1 + Math.floor(rand() * 6);
      fx(s, { k: 'dice', side, n: s.dice[side] });
      log(s, tr(`{0} 掷出 {1}`, [side === 0 ? tr('红方') : tr('蓝方'), s.dice[side]]));
      if (s.dice[0] != null && s.dice[1] != null) {
        if (s.dice[0] === s.dice[1]) { log(s, tr('平局，重新掷！')); s.dice = [null, null]; fx(s, { k: 'tie' }); }
        else {
          const f = s.dice[0] > s.dice[1] ? 0 : 1, o = 1 - f;
          s.first = f;
          s.draftOrder = Array.from({ length: TEAM_N * 2 }, (_, i) => i % 2 === 0 ? f : o);   // A B A B A B
          s.phase = 'draft'; s.draftIdx = 0;
          log(s, tr(`{0} 先选人（对战时后手）`, [f === 0 ? tr('红方') : tr('蓝方')]));
        }
      }
      return null;
    }
    case 'pick': {
      if (s.phase !== 'draft') return tr('不在选人阶段');
      if (s.draftOrder[s.draftIdx] !== side) return tr('还没轮到你选');
      if (!CHARS[a.char]) return tr('没有这个角色');
      if (s.pool && !s.pool.includes(a.char)) return tr('这局不能选这个角色');
      if (s.picks[0].includes(a.char) || s.picks[1].includes(a.char)) return tr('这个角色已经被选走了');
      s.picks[side].push(a.char);
      log(s, tr(`{0} 选了 {1}`, [side === 0 ? tr('红方') : tr('蓝方'), CHARS[a.char].name]));
      s.draftIdx++;
      if (s.draftIdx >= s.draftOrder.length) { s.phase = 'setup'; log(s, tr('选人结束，开始秘密布阵')); }
      return null;
    }
    case 'setup': {
      if (s.phase !== 'setup') return tr('不在布阵阶段');
      if (s.setup[side].ready) return tr('你已经确认过了');
      const picks = s.picks[side];
      const jobs = a.jobs || {}, place = a.place || {};
      const jv = picks.map(c => jobs[c]), pv = picks.map(c => place[c]);
      if (jv.some(j => !JOB_DECK.includes(j)) || new Set(jv).size !== picks.length) return tr('每名角色要放一张不同的职业卡');
      if (pv.some(x => !SETUP_X.includes(x)) || new Set(pv).size !== picks.length) return tr(`每名角色要站在底线 {0}–{1} 的不同格子`, [FILES[SETUP_X[0]], FILES[SETUP_X[SETUP_X.length - 1]]]);
      s.setup[side] = { ready: true, jobs, place };
      log(s, tr(`{0} 布阵完毕`, [side === 0 ? tr('红方') : tr('蓝方')]));
      if (s.setup[0].ready && s.setup[1].ready) startBattle(s);
      return null;
    }
    case 'move': {
      const u = s.units.find(v => v.id === a.uid);
      const e = canAct(s, side, u); if (e) return e;
      if (s.ap < TUNING.COST_MOVE) return tr('AP 不够了');
      if (isRooted(s, u)) return tr(`{0} 被麻醉了，这回合不能移动`, [CHARS[u.char].name]);
      if (isStuck(s, u)) return tr(`{0} 踩进水洼，这回合不能再移动`, [CHARS[u.char].name]);
      if (!moveCells(s, u).some(([x, y]) => x === a.x && y === a.y)) return tr('不能走到那里');
      fx(s, { k: 'move', id: u.id, fx: u.x, fy: u.y, x: a.x, y: a.y });
      u.x = a.x; u.y = a.y; leaveSquare(u);
      s.ap -= TUNING.COST_MOVE;
      log(s, tr(`{0} 移动到 {1}`, [CHARS[u.char].name, sq(a.x, a.y)]));
      const pd = puddleAt(s, a.x, a.y);
      if (pd && pd.side !== u.side) { u.stuckOn = s.t; log(s, tr(`{0} 踩进了水洼，这回合走不动了`, [CHARS[u.char].name])); fx(s, { k: 'stuck', x: a.x, y: a.y }); }
      maybeMeme(s, u);
      return null;
    }
    case 'attack': {
      const u = s.units.find(v => v.id === a.uid);
      const e = canAct(s, side, u); if (e) return e;
      if (s.ap < TUNING.COST_ATTACK) return tr('AP 不够了');
      const t = attackTargets(s, u).find(v => v.x === a.x && v.y === a.y);
      const c = CHARS[u.char];
      if (!t && iceAt(s, a.x, a.y) && c.atk) {
        // 打冰块
        if (!iceTargets(s, u).some(([x, y]) => x === a.x && y === a.y)) return atkPower(s, u) < ICE_HP() ? tr(`一下要打出 {0} 点才能打碎冰块`, [ICE_HP()]) : tr('打不到那块冰');
        s.ap -= TUNING.COST_ATTACK;
        fx(s, { k: 'atk', el: fxOf(c), fx: u.x, fy: u.y, x: a.x, y: a.y });
        u.effects = (u.effects || []).filter(e => !(e.once && e.stat === 'atkAdd'));   // 鼓点用掉
        shatterIce(s, [[a.x, a.y]], () => Infinity);   // 上面已经确认打得碎
        log(s, tr(`{0} 打碎了 {1} 的冰块`, [c.name, sq(a.x, a.y)]));
        return null;
      }
      if (!t) return tr('那里没有可以攻击的目标');
      s.ap -= TUNING.COST_ATTACK;
      fx(s, { k: 'atk', el: c.heal && t.side !== u.side ? 'poison' : fxOf(c), fx: u.x, fy: u.y, x: t.x, y: t.y });
      if (c.heal && t.side === u.side) { const n = heal(s, t, c.heal); log(s, tr(`{0} 治疗 {1} +{2}`, [c.name, CHARS[t.char].name, n])); }
      else dealDamage(s, u, t, c.atk, c.heal ? tr(' 药瓶砸') : tr(' 普攻'), 'normal');
      checkWipe(s);
      return null;
    }
    case 'ult': return doUlt(s, side, a);
    case 'endTurn': {
      if (s.phase !== 'battle') return tr('还没开战');
      if (s.turn !== side) return tr('不是你的回合');
      endTurn(s);
      return null;
    }
  }
  return tr('未知动作');
}

function doUlt(s, side, a) {
  const u = s.units.find(v => v.id === a.uid);
  const e = canAct(s, side, u); if (e) return e;
  const c = CHARS[u.char], which = a.which === 1 ? 1 : 0, U = ultOf(u.char, which);
  if (s.ap < TUNING.COST_ULT) return tr('AP 不够（大招要 2 AP）');
  if (!ultReady(s, u)) return ultUsedThisTurn(s, u) ? tr('这个角色本回合已经放过大招了') : tr(`{0} 的大招还在冷却（还剩 {1} 回合）`, [c.name, cdLeft(s, u)]);
  const tg = ultTargets(s, u, a.opt, which).find(p => p.x === a.x && p.y === a.y && (p.opt == null || typeof p.opt === 'string' || p.opt === a.opt));
  if (!tg) return tr('大招目标不合法');
  const until = s.t + 2 * TUNING.STATUS_ROUNDS;
  const ev = { k: 'ult', char: u.char, ult: U.key, which, name: U.name, x: a.x, y: a.y, fx: u.x, fy: u.y, cells: [] };
  const say = (msg) => log(s, tr(`{0}【{1}】{2}`, [c.name, U.name, msg]));
  const target = unitAt(s, a.x, a.y);
  switch (U.key) {
    case 'firewall': {
      const cells = wallCells(a.x, a.y, a.opt !== 'v');
      cells.forEach(([x, y]) => s.walls.push({ x, y, until }));
      ev.cells = cells; say(tr(`在 {0} 拉起火墙！`, [sq(a.x, a.y)]));
      break;
    }
    case 'blast': {
      const cells = ultArea(s, u, which, a.x, a.y);
      const hits = cells.map(([x, y]) => unitAt(s, x, y)).filter(t => t && t.side !== u.side);
      const broke = shatterIce(s, cells, () => U.dmg);
      ev.cells = cells; say(tr(`在 {0} 炸开！{1}`, [sq(a.x, a.y), broke ? tr(`炸碎了 {0} 块冰`, [broke]) : '']));
      hits.forEach(t => dealDamage(s, u, t, U.dmg, tr(' 爆炎')));
      break;
    }
    case 'freeze': {
      const hits = shapeCells(s, c.shape, u.x, u.y).map(([x, y]) => unitAt(s, x, y)).filter(t => t && t.side !== u.side);
      hits.forEach(t => { t.frozenOn = s.t + 1; });
      ev.cells = hits.map(t => [t.x, t.y]); say(tr(`冻住了 {0}`, [hits.map(t => CHARS[t.char].name).join(tr('、'))]));
      break;
    }
    case 'ice': {
      const plan = icePlan(s, u, U, a, target);
      if (typeof plan === 'string') return plan;
      ev.place = plan.place; ev.hits = plan.hits; ev.cells = [...plan.place, ...plan.hits];
      const names = [...new Set(plan.hits.map(([x, y]) => CHARS[unitAt(s, x, y).char].name))];
      say([plan.place.length ? tr(`放下了 {0} 块冰`, [plan.place.length]) : '', plan.hits.length ? tr(`扔出 {0} 块冰砸向 {1}`, [plan.hits.length, names.join(tr('、'))]) : ''].filter(Boolean).join(tr('，')));
      for (const [x, y] of plan.hits) { const t = unitAt(s, x, y); if (t && t.hp > 0) dealDamage(s, u, t, U.dmg, tr(' 冰块')); }
      plan.place.forEach(([x, y]) => { if (isFree(s, x, y)) s.walls.push({ x, y, until, kind: 'ice' }); });
      break;
    }
    case 'throw': {
      if (!target && iceAt(s, a.x, a.y)) {
        // 扔冰块
        if (!throwDests(s, u, { ice: true, x: a.x, y: a.y }).some(([x, y]) => x === a.tx && y === a.ty)) return tr('扔不到那里');
        const w = s.walls.find(v => v.kind === 'ice' && v.x === a.x && v.y === a.y && s.t < v.until);
        s.walls = s.walls.filter(v => v !== w);
        const hit = unitAt(s, a.tx, a.ty);
        ev.iceThrow = { fx: a.x, fy: a.y, x: a.tx, y: a.ty, hit: !!hit }; ev.cells = [[a.tx, a.ty]];
        if (hit) {
          say(tr(`抓起冰块砸向 {0}！冰块碎了`, [CHARS[hit.char].name]));
          dealDamage(s, u, hit, U.iceDmg, tr(' 冰块投掷'));
          fx(s, { k: 'iceBreak', x: a.tx, y: a.ty });
        } else { s.walls.push({ x: a.tx, y: a.ty, until: w.until, kind: 'ice' }); say(tr(`把冰块扔到了 {0}`, [sq(a.tx, a.ty)])); }
        break;
      }
      if (!throwDests(s, u, target).some(([x, y]) => x === a.tx && y === a.ty)) return tr('扔不到那里');
      const gentle = hasFlag(s, u, target, 'gentleThrow');
      moveUnit(ev, target, a.tx, a.ty, gentle ? 'hop' : 'throw'); ev.id = target.id; ev.cells = [[a.x, a.y], [a.tx, a.ty]];
      say(gentle ? tr(`轻轻地把 {0} 放到了身边`, [CHARS[target.char].name]) : tr(`把 {0} 扔到了 {1}！`, [CHARS[target.char].name, sq(a.tx, a.ty)]));
      if (target.side !== u.side && !gentle) dealDamage(s, u, target, U.dmg, tr(' 落地冲击'));
      break;
    }
    case 'charge': {
      const p = chargePlan(s, u, a.opt, U.dist), [dx, dy] = DIR8[a.opt];
      moveUnit(ev, u, p.x, p.y, 'dash'); ev.cells = [[p.x, p.y]];
      if (p.hit) {
        const r = slideUnit(s, p.hit, dx, dy, 1);
        say(tr(`撞飞了 {0}！`, [CHARS[p.hit.char].name]));
        dealDamage(s, u, p.hit, U.dmg + (r.moved ? 0 : 1), r.moved ? tr(' 冲撞') : tr(' 冲撞（撞墙）'));
        if (p.hit.hp > 0 && r.moved) moveUnit(ev, p.hit, r.x, r.y, 'slide');
        ev.cells.push([p.hit.x, p.hit.y]);
      } else say(tr('冲了出去'));
      break;
    }
    case 'rescue': {
      moveUnit(ev, u, a.x, a.y, 'fly');
      const near = alive(s).filter(t => t.side === u.side && t.id !== u.id && cheb(t, u) === 1).sort((p, q) => p.hp / p.maxHp - q.hp / q.maxHp)[0];
      ev.cells = [[a.x, a.y]];
      if (near) { const n = heal(s, near, U.heal); ev.cells.push([near.x, near.y]); say(tr(`飞到 {0} 身边，治疗 +{1}`, [CHARS[near.char].name, n])); }
      break;
    }
    case 'swap': {
      if (!target && iceAt(s, a.x, a.y)) {
        // 和冰块换位置：雨忧飞过去，冰块搬到她原来的格子
        const w = s.walls.find(v => v.kind === 'ice' && v.x === a.x && v.y === a.y && s.t < v.until), ox = u.x, oy = u.y;
        moveUnit(ev, u, a.x, a.y, 'fly'); w.x = ox; w.y = oy; ev.iceMove = true;
        ev.cells = [[a.x, a.y], [ox, oy]]; say(tr(`把冰块搬到了 {0}，自己飞到了 {1}`, [sq(ox, oy), sq(a.x, a.y)]));
        break;
      }
      const ux = u.x, uy = u.y, tx = target.x, ty = target.y;
      ev.moves = [{ id: u.id, fx: ux, fy: uy, x: tx, y: ty, kind: 'fly' }, { id: target.id, fx: tx, fy: ty, x: ux, y: uy, kind: 'fly' }];
      u.x = tx; u.y = ty; target.x = ux; target.y = uy; leaveSquare(u); leaveSquare(target);
      const hu = u.hp, ht = target.hp;
      u.hp = Math.min(u.maxHp, ht); target.hp = Math.min(target.maxHp, hu);
      ev.cells = [[tx, ty], [ux, uy]]; ev.hpSwap = [{ id: u.id, from: hu, to: u.hp }, { id: target.id, from: ht, to: target.hp }];
      say(tr(`和 {0} 换了位置，血量互换（{1}⇄{2}）`, [CHARS[target.char].name, hu, ht]));
      break;
    }
    case 'shield': {
      addEffect(target, { id: 'shield', group: 'guard', name: tr('护盾'), stat: 'dmgTakenMult', value: TUNING.SHIELD_MULT, until, source: 'skill' });
      ev.cells = [[target.x, target.y]]; say(tr(`为 {0} 加上了护盾`, [CHARS[target.char].name]));
      break;
    }
    case 'bash': {
      const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y), r = slideUnit(s, target, dx, dy, U.dist);
      say(tr(`把 {0} 推了出去`, [CHARS[target.char].name]));
      dealDamage(s, u, target, U.dmg, tr(' 盾击'));
      if (target.hp > 0) moveUnit(ev, target, r.x, r.y, 'slide');
      ev.cells = [[target.x, target.y]];
      break;
    }
    case 'medic': {
      const allies = [u, ...shapeCells(s, c.shape, u.x, u.y).map(([x, y]) => unitAt(s, x, y)).filter(t => t && t.side === u.side)]
        .filter(t => t.hp < t.maxHp).sort((p, q) => p.hp / p.maxHp - q.hp / q.maxHp).slice(0, 2);
      allies.forEach(t => { heal(s, t, Math.ceil(t.maxHp * U.healPct)); ev.cells.push([t.x, t.y]); });
      let msg = tr(`治疗了 {0}`, [allies.map(t => CHARS[t.char].name).join(tr('、')) || tr('（没人需要）')]);
      if (target && target.side !== u.side) { addEffect(target, { id: 'poison', name: tr('中毒'), stat: 'atkMult', value: TUNING.POISON_ATK_MULT, until, source: 'skill' }); ev.poison = [target.x, target.y]; msg += tr(`，毒药水砸中了 {0}！`, [CHARS[target.char].name]); }
      say(msg);
      break;
    }
    case 'tranq': {
      target.rootedOn = s.t + 1; ev.cells = [[target.x, target.y]];
      say(tr(`麻醉针扎中了 {0}，她下回合走不动了`, [CHARS[target.char].name]));
      break;
    }
    case 'chain': {
      const first = target, seen = new Set([first.id]), q = [first];
      while (q.length) {
        const v = q.shift();
        for (const [dx, dy] of DIR8) { const w = unitAt(s, v.x + dx, v.y + dy); if (w && w.side !== u.side && !seen.has(w.id)) { seen.add(w.id); q.push(w); } }
      }
      const hits = s.units.filter(v => seen.has(v.id));
      ev.cells = hits.map(t => [t.x, t.y]); say(tr(`！电流连到了 {0} 人`, [hits.length]));
      hits.forEach(t => dealDamage(s, u, t, U.dmg, tr(' 闪电链')));
      break;
    }
    case 'magnet': {
      const [dx, dy] = DIR8[a.opt], r = slideUnit(s, target, -dx, -dy, U.pull);
      say(tr(`把 {0} 吸了过来！`, [CHARS[target.char].name]));
      dealDamage(s, u, target, U.dmg, tr(' 电磁吸引'));
      if (target.hp > 0) moveUnit(ev, target, r.x, r.y, 'slide');
      ev.cells = [[target.x, target.y]];
      break;
    }
    case 'wave': {
      const hits = alive(s).filter(t => t.side !== u.side);
      ev.cells = hits.map(t => [t.x, t.y]); say(tr('响彻全场！'));
      hits.forEach(t => dealDamage(s, u, t, Math.max(1, U.dmg - Math.floor(cheb(u, t) / U.falloffEvery)), tr(' 音波')));
      break;
    }
    case 'drum': {
      addEffect(target, { id: 'drum', name: tr('鼓点'), stat: 'atkAdd', value: U.bonus, once: true, until: s.t + 1, source: 'skill' });
      ev.cells = [[target.x, target.y]]; say(tr(`给 {0} 打起了鼓点，下一次普攻 +{1}`, [CHARS[target.char].name, U.bonus]));
      break;
    }
    case 'phase': {
      u.ghostUntil = s.t + 2; ev.cells = [[u.x, u.y]]; say(tr('变得透明了……'));
      break;
    }
    case 'ward': {
      addEffect(target, { id: 'ward', group: 'guard', name: tr('鬼的护佑'), stat: 'dmgTakenAdd', value: -U.block, once: true, until, source: 'skill' });
      ev.cells = [[target.x, target.y]]; say(tr(`守护着 {0}`, [CHARS[target.char].name]));
      break;
    }
    case 'jet': {
      const cells = lineCells(u, a.opt, U.range), [dx, dy] = DIR8[a.opt];
      const elec = cells.some(([x, y]) => { const t = unitAt(s, x, y); return t && t.char === 'tuhuang'; });
      const broke = shatterIce(s, cells, (i) => U.dmgs[i] + (elec ? 1 : 0)), put = s.walls.length;
      s.walls = s.walls.filter(w => !cells.some(([x, y]) => x === w.x && y === w.y));
      const doused = put - s.walls.length;
      const hits = [];
      cells.forEach(([x, y], i) => { const t = unitAt(s, x, y); if (t && t.side !== u.side) hits.push({ t, dmg: U.dmgs[i] + (elec ? 1 : 0) }); });
      ev.cells = cells; ev.elec = elec;
      say(tr(`冲了出去{0}{1}{2}`, [elec ? tr('——还带着电！') : '', doused ? tr(`，浇灭了 {0} 格火墙`, [doused]) : '', broke ? tr(`，冲碎了 {0} 块冰`, [broke]) : '']));
      for (const h of hits) dealDamage(s, u, h.t, h.dmg, elec ? tr(' 带电水柱') : tr(' 水柱'));
      for (const h of hits.slice().reverse()) if (h.t.hp > 0) { const r = slideUnit(s, h.t, dx, dy, 1); moveUnit(ev, h.t, r.x, r.y, 'slide'); }
      break;
    }
    case 'prog': {
      const inShape = shapeCells(s, c.shape, u.x, u.y).map(([x, y]) => unitAt(s, x, y)).filter(t => t && t.side !== u.side && !isGhost(s, t));
      const nearN = { near2: 2, near3: 3 }[U.target];
      const targets = U.target === 'allEnemies' ? inShape : nearN ? inShape.sort((p, q) => cheb(u, p) - cheb(u, q) || p.id - q.id).slice(0, nearN) : U.target === 'self' ? [u] : [target];
      ev.cells = targets.map(t => [t.x, t.y]);
      say(U.target === 'self' ? '' : U.target === 'ally' ? `→ ${targets.map(t => CHARS[t.char].name).join(tr('、'))}` : targets.map(t => CHARS[t.char].name).join(tr('、')) + tr(' 中招了！'));
      for (const t of targets) for (const e of U.effects) {
        if (t.hp <= 0) break;
        const dx = Math.sign(t.x - u.x), dy = Math.sign(t.y - u.y);
        if (e.k === 'dmg') dealDamage(s, u, t, e.n, ' ' + U.name);
        else if (e.k === 'heal') { const n = heal(s, t, e.n); log(s, `${CHARS[t.char].name} +${n}`); }
        else if (e.k === 'push' && (dx || dy)) { const r = slideUnit(s, t, dx, dy, e.n || 1); moveUnit(ev, t, r.x, r.y, 'slide'); }
        else if (e.k === 'pull' && (dx || dy) && cheb(u, t) > 1) { const r = slideUnit(s, t, -dx, -dy, Math.min(e.n || 1, cheb(u, t) - 1)); moveUnit(ev, t, r.x, r.y, 'slide'); }
        else if (e.k === 'freeze') t.frozenOn = s.t + 1;
        else if (e.k === 'root') t.rootedOn = s.t + 1;
        else if (e.k === 'shield') addEffect(t, { id: 'shield', group: 'guard', name: tr('护盾'), stat: 'dmgTakenMult', value: TUNING.SHIELD_MULT, until: e.n ? s.t + 2 * e.n : until, source: 'skill' });
        else if (e.k === 'poison') addEffect(t, { id: 'poison', name: tr('中毒'), stat: 'atkMult', value: TUNING.POISON_ATK_MULT, until: e.n ? s.t + 2 * e.n : until, source: 'skill' });
        else if (e.k === 'stat') {
          // 自制角色的数值状态：底层只有"攻击力 ± N"和"受到的伤害 ± N"两种，名字（臭晕 / 中毒 / 护盾……）由玩家起
          const tag = (e.tag || tr('状态')).slice(0, 4), r = e.r || 1;
          const what = e.stat === 'atkAll' ? tr(`攻击 {0}{1}`, [e.v > 0 ? '+' : '−', Math.abs(e.v)]) : tr(`受伤 {0}{1}`, [e.v > 0 ? '+' : '−', Math.abs(e.v)]);
          addEffect(t, { id: 'cs_' + e.stat + '_' + tag, name: tag, chip: tag, good: (e.stat === 'atkAll') === (e.v > 0), stat: e.stat, value: e.v, until: s.t + 2 * r + 1, source: 'custom' });
          fx(s, { k: 'status', x: t.x, y: t.y, text: tr(`{0}！{1}`, [tag, what]), good: (e.stat === 'atkAll') === (e.v > 0) });
          log(s, tr(`{0} {1}（{2} 回合{3}）`, [CHARS[t.char].name, tag, r, what]));
        }
      }
      break;
    }
    case 'puddle': {
      const cells = lineCells(u, a.opt, U.range).filter(([x, y]) => !wallAt(s, x, y));
      s.puddles = (s.puddles || []).filter(p => !cells.some(([x, y]) => x === p.x && y === p.y));
      cells.forEach(([x, y]) => s.puddles.push({ x, y, until, side: u.side }));
      ev.cells = cells; say(tr('在地上留下了一片水洼'));
      break;
    }
  }
  s.ap -= TUNING.COST_ULT;
  u.ultAt = s.t;
  u.readyAt = s.t + 2 * (TUNING.ULT_COOLDOWN + 1);   // 跳过之后 ULT_COOLDOWN 个己方回合（两个大招共用）
  s.fx.unshift(ev);
  checkWipe(s);
  return null;
}

// ---------- 暂停 ----------
// pauseNow：离线模式直接暂停 | pauseReq：联网申请 | pauseAnswer {yes}：对方回应 | pauseCancel：撤回申请
// resume：任何一方继续 | pauseQuit：暂停超过 PAUSE_MAX_MS 后，没申请暂停的一方可以结束对局（判他胜）
function doPause(s, side, a) {
  if (s.phase === 'over') return tr('对局已经结束了');
  const now = a.now || 0, who = side === 0 ? tr('红方') : tr('蓝方');
  switch (a.type) {
    case 'pauseNow':
      if (s.paused) return tr('已经暂停了');
      s.paused = { by: side, at: now }; s.pauseReq = null; log(s, tr(`{0} 暂停了游戏`, [who])); fx(s, { k: 'paused' }); return null;
    case 'pauseReq':
      if (s.paused) return tr('已经暂停了');
      if (s.pauseReq) return tr('已经有人申请暂停了');
      s.pauseReq = { by: side }; log(s, tr(`{0} 申请暂停`, [who])); fx(s, { k: 'pauseReq', side }); return null;
    case 'pauseCancel':
      if (!s.pauseReq || s.pauseReq.by !== side) return tr('没有可以撤回的申请');
      s.pauseReq = null; return null;
    case 'pauseAnswer':
      if (!s.pauseReq) return tr('没有暂停申请');
      if (s.pauseReq.by === side) return tr('要等对方同意');
      if (a.yes) { s.paused = { by: s.pauseReq.by, at: now }; log(s, tr('双方同意，游戏暂停')); fx(s, { k: 'paused' }); }
      else { log(s, tr(`{0} 拒绝了暂停`, [who])); fx(s, { k: 'pauseDenied', side: s.pauseReq.by }); }
      s.pauseReq = null; return null;
    case 'resume':
      if (!s.paused) return tr('没有暂停');
      s.paused = null; log(s, tr(`{0} 继续了游戏`, [who])); fx(s, { k: 'resumed' }); return null;
    case 'pauseQuit':
      if (!s.paused) return tr('没有暂停');
      if (s.paused.by === side) return tr('是你申请的暂停，可以点"继续"');
      if (now - s.paused.at < TUNING.PAUSE_MAX_MS) return tr(`暂停满 {0} 秒后才能离开`, [Math.round(TUNING.PAUSE_MAX_MS / 1000)]);
      s.paused = null; win(s, side, tr('对方暂停太久，对局结束')); return null;
  }
  return tr('未知动作');
}

// ---------- 固有天赋：玩烂梗 ----------
function memeChance(u) {
  if (!(CHAR_TALENTS[u.char] || []).includes('meme')) return 0;
  const T = TALENTS.meme, tags = PERSONALITY[u.char].tags;
  return Math.max(T.chance, ...tags.map(t => T.chanceByTag[t] || 0));
}
const laughChance = (char, cat) => PERSONALITY[char].laugh[cat];
const adjEnemies = (s, u) => alive(s).filter(v => v.side !== u.side && cheb(u, v) === 1);
function maybeMeme(s, u) {
  const targets = adjEnemies(s, u);
  if (!targets.length || rand() >= memeChance(u)) return;
  // 一个远古梗 + 一个现代梗 + 一个随机
  const shuffle = (arr) => arr.map(m => [rand(), m]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
  const pool = memePool(), anc = shuffle(pool.filter(m => m.cat === 'ancient')), mod = shuffle(pool.filter(m => m.cat === 'modern'));
  const opts = [anc[0], mod[0]], rest = shuffle(pool.filter(m => !opts.includes(m)));
  while (opts.length < TALENTS.meme.options) opts.push(rest.shift());
  s.pending = { type: 'meme', side: u.side, uid: u.id, options: shuffle(opts).map(m => m.id), targets: targets.map(t => t.id) };
  fx(s, { k: 'memeStart', uid: u.id, x: u.x, y: u.y });
  log(s, tr(`{0} 走到敌人身边……触发了【玩烂梗】！`, [CHARS[u.char].name]));
}
function resolveMeme(s, side, a) {
  const p = s.pending;
  if (p.side !== side) return tr('对方正在想梗……');
  if (!p.options.includes(a.pick)) return tr('选一个给出的梗');
  const meme = MEMES.find(m => m.id === a.pick), u = s.units.find(v => v.id === p.uid);
  const T = TALENTS.meme.laughEffect, results = [];
  for (const id of p.targets) {
    const t = s.units.find(v => v.id === id);
    if (!t || t.hp <= 0) continue;
    const laughed = rand() < laughChance(t.char, meme.cat);
    if (laughed) addEffect(t, { id: T.id, name: T.name, stat: T.stat, value: T.value, once: T.once, until: s.t + 2 * T.rounds, source: 'talent:meme' });
    results.push({ id, x: t.x, y: t.y, laughed });
  }
  s.pending = null;
  fx(s, { k: 'meme', uid: u.id, x: u.x, y: u.y, text: meme.text, cat: meme.cat, results });
  const who = (r) => CHARS[s.units.find(v => v.id === r.id).char].name;
  const ok = results.filter(r => r.laughed).map(who), no = results.filter(r => !r.laughed).map(who);
  log(s, tr(`{0}：「{1}」{2}{3}`, [CHARS[u.char].name, meme.text, ok.length ? ' ' + ok.join(tr('、')) + tr(' 笑场了！') : '', no.length ? ' ' + no.join(tr('、')) + tr(' 没笑……') : '']));
  return null;
}

function startBattle(s) {
  let id = 0;
  for (const side of [0, 1]) for (const c of s.picks[side]) {
    const st = s.setup[side];
    s.units.push({
      id: id++, side, char: c, job: st.jobs[c], x: st.place[c], y: HOME_Y[side],
      hp: CHARS[c].hp, maxHp: CHARS[c].hp, readyAt: 0, occ: 0,
    });
  }
  // 选人先手的一方，对战后手
  s.first = 1 - s.first;
  s.phase = 'battle'; s.t = 0; s.turn = s.first; s.ap = TUNING.AP_PER_TURN;
  log(s, tr(`双方翻开布阵！{0} 先手（选人后手的一方先动）`, [s.first === 0 ? tr('红方') : tr('蓝方')]));
  fx(s, { k: 'reveal' });
}

// 回合结束：站在敌方据点上的己方角色占领 +1，并扣真实伤害（3 / 4 / 5）；连续占领满 OCCUPY_TURNS 次获胜
function endTurn(s) {
  const side = s.turn;
  // 中毒：每到中毒者自己的回合结束掉血
  for (const u of alive(s)) if (u.side === side && isPoisoned(s, u)) {
    u.hp = Math.max(0, u.hp - TUNING.POISON_DOT);
    fx(s, { k: 'poisonTick', x: u.x, y: u.y, dmg: TUNING.POISON_DOT });
    log(s, tr(`{0} 毒发 −{1}`, [CHARS[u.char].name, TUNING.POISON_DOT]));
    if (u.hp <= 0) { log(s, tr(`{0} 退场了`, [CHARS[u.char].name])); fx(s, { k: 'ko', x: u.x, y: u.y }); u.occ = 0; }
  }
  for (const u of alive(s)) {
    if (u.side !== side) continue;
    if (u.hp <= 0) continue;
    if (!onEnemyBase(u)) { u.occ = 0; continue; }
    u.occ = (u.occ || 0) + 1;
    const dmg = TUNING.OCCUPY_DMG[Math.min(u.occ, TUNING.OCCUPY_DMG.length) - 1];
    u.hp = Math.max(0, u.hp - dmg);
    fx(s, { k: 'occupy', x: u.x, y: u.y, n: u.occ, dmg, need: TUNING.OCCUPY_TURNS });
    log(s, tr(`{0} 占领 {1}/{2}，付出 {3} 点血的代价`, [CHARS[u.char].name, u.occ, TUNING.OCCUPY_TURNS, dmg]));
    if (u.hp <= 0) { log(s, tr(`{0} 撑不住，退场了`, [CHARS[u.char].name])); fx(s, { k: 'ko', x: u.x, y: u.y }); u.occ = 0; continue; }
    if (u.occ >= TUNING.OCCUPY_TURNS) { win(s, side, tr(`{0} 连续占领对方据点 {1} 回合！`, [CHARS[u.char].name, TUNING.OCCUPY_TURNS])); return; }
  }
  // 宵禁：夜深了，美术室要锁门了——己方全员扣真实伤害，越拖越多，保证一定会分出胜负
  if (s.t >= CURFEW_T) {
    const dmg = 1 + Math.floor((s.t - CURFEW_T) / TUNING.CURFEW_STEP);
    for (const u of alive(s)) if (u.side === side) {
      u.hp = Math.max(0, u.hp - dmg);
      fx(s, { k: 'curfew', x: u.x, y: u.y, dmg });
      if (u.hp <= 0) { log(s, tr(`{0} 熬不住，回宿舍了`, [CHARS[u.char].name])); fx(s, { k: 'ko', x: u.x, y: u.y }); u.occ = 0; }
    }
    log(s, tr(`宵禁：{0}全员 −{1}`, [side === 0 ? tr('红方') : tr('蓝方'), dmg]));
  }
  checkWipe(s);
  if (s.phase === 'over') return;
  if (s.t + 1 >= HARD_CAP_T) {
    const ratio = (sd) => alive(s).filter(u => u.side === sd).reduce((a, u) => a + u.hp / u.maxHp, 0);
    const r0 = ratio(0), r1 = ratio(1);
    win(s, r0 === r1 ? 1 - s.first : (r0 > r1 ? 0 : 1), tr('时间到！按剩余血量判定'));
    return;
  }
  s.t++; s.turn = 1 - side; s.ap = TUNING.AP_PER_TURN;
  if (s.t === CURFEW_T) { log(s, tr('—— 夜深了，宵禁开始：每回合结束时全员扣血 ——')); fx(s, { k: 'curfewStart' }); }
  s.walls = s.walls.filter(w => s.t < w.until);
  s.puddles = (s.puddles || []).filter(p => s.t < p.until);
  log(s, tr(`—— {0} 的回合 ——`, [s.turn === 0 ? tr('红方') : tr('蓝方')]));
  fx(s, { k: 'turn', side: s.turn });
}

function checkWipe(s) {
  for (const side of [0, 1]) if (s.phase === 'battle' && !alive(s).some(u => u.side === side)) win(s, 1 - side, tr('对方全员退场！'));
}
function win(s, side, reason) {
  if (s.winner != null) return;
  s.winner = side; s.winReason = reason; s.phase = 'over';
  log(s, tr(`{0} 胜利！{1}`, [side === 0 ? tr('红方') : tr('蓝方'), reason]));
}

// 某一方能看到的状态：遮住对方职业和未公开的布阵
function viewFor(s, side) {
  const v = JSON.parse(JSON.stringify(s));
  const o = 1 - side;
  if (v.phase === 'setup' || v.phase === 'draft' || v.phase === 'dice') v.setup[o] = { ready: !!s.setup[o].ready };
  else v.setup[o] = { ready: true };
  v.units.forEach(u => { if (u.side === o) u.job = '?'; });
  if (v.pending && v.pending.side === o) v.pending.options = null;   // 对方想梗时看不到选项
  return v;
}

// ---------- v2：超时自动行动（由权威端调用）----------
// 返回当前阶段"时间到了"时应该替玩家做的动作列表 [[side, action], ...]
function timeoutActions(s) {
  const pickRand = (arr) => arr[Math.floor(rand() * arr.length)];
  if (s.phase === 'dice') return [0, 1].filter(sd => s.dice[sd] == null).map(sd => [sd, { type: 'roll' }]);
  if (s.phase === 'draft') {
    const free = (s.pool || CHAR_ORDER).filter(c => !s.picks[0].includes(c) && !s.picks[1].includes(c));
    return [[s.draftOrder[s.draftIdx], { type: 'pick', char: pickRand(free) }]];
  }
  if (s.phase === 'setup') return [0, 1].filter(sd => !s.setup[sd].ready).map(sd => [sd, randomSetup(s, sd)]);
  if (s.phase === 'battle') {
    if (s.pending && s.pending.type === 'meme') return [[s.pending.side, { type: 'meme', pick: pickRand(s.pending.options) }], [s.turn, { type: 'endTurn' }]];
    return [[s.turn, { type: 'endTurn' }]];
  }
  return [];
}
function randomSetup(s, side) {
  const shuffle = (arr) => arr.map(v => [rand(), v]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
  const js = shuffle(JOB_DECK), xs = shuffle(SETUP_X), jobs = {}, place = {};
  s.picks[side].forEach((c, i) => { jobs[c] = js[i]; place[c] = xs[i]; });
  return { type: 'setup', jobs, place };
}
// 阶段"计时键"：变化时重新开始计时
function timerKey(s) {
  if (s.phase === 'dice') return 'dice' + s.dice.join();
  if (s.phase === 'draft') return 'draft' + s.draftIdx;
  if (s.phase === 'setup') return 'setup';
  if (s.phase === 'battle') return 'battle' + s.t;
  return null;
}
function timerLimit(s) {
  return s.phase === 'draft' ? TUNING.PICK_MS : s.phase === 'setup' ? TUNING.SETUP_MS : s.phase === 'battle' ? TUNING.TURN_MS : s.phase === 'dice' ? 10000 : 0;
}
