// PROTOTYPE - NOT FOR PRODUCTION
// 角色工坊：登录的学生可以做自己的角色——上传立绘、起名字、选属性；血量 / 伤害只能从系统档位里选；
// 攻击范围在 7×7 画板上点格子画（或用预设）；两个大招用拖拽拼（界面上不叫"积木编程"，只放一段教程）：
//   金色帽子积木「当我放【大招名】时」→ 一块大积木（红色「对敌方」/ 绿色「对友方」，自带目标人数）
//   → 大积木里最多 3 个空槽，把词条（伤害 / 降低攻击力 / 回血 / 提高防御力……）嵌进去，再用 ＋ / − 调数字。
// 效果的底层只有几种：伤害、回血、攻击力 ± N、受到的伤害 ± N、推开 / 拉近、定身、冻住；"中毒""臭晕""护盾"只是玩家起的状态名。
// 每个大招还能在画板上画一个标记，放大招时会扔出去、落在目标头上。总共 WK_BUDGET 点；自制角色只在人机和同屏出现。

const WK_BUDGET = 12, WK_MAX = 4, WK_LINES = 3;
const WK_HP = { 12: 0, 14: 1, 16: 2, 18: 3 };          // 血量档位 → 点数
const WK_ATK = { 2: 0, 3: 2, 4: 4 };                     // 普攻伤害档位 → 点数
const wkShapeCost = (n) => Math.max(0, Math.ceil(n / 4) - 1);   // 攻击格子：每 4 格 1 点（前 4 格免费）
const WK_COUNT_COST = [0, 0, 1, 2, 3];                   // 对敌方：范围内 1 / 2 / 3 / 全部 人
// 词条：side = 嵌进哪种大积木；n / r = [最小, 最大, 默认]（数值 / 持续回合）；tag = 默认状态名；cost(e) = 点数
const WK_WORDS = {
  dmg:     { side: 'enemy', col: '#c8362a', name: tr('造成伤害'),   unit: tr('点'), n: [1, 4, 2], cost: e => Math.max(1, e.n - 1) },
  atkDown: { side: 'enemy', col: '#e0612e', name: tr('降低攻击力'), unit: tr('点'), n: [1, 3, 1], r: [1, 3, 1], tag: tr('虚弱'), cost: e => e.n * e.r },
  defDown: { side: 'enemy', col: '#a8261a', name: tr('降低防御力'), unit: tr('点'), n: [1, 3, 1], r: [1, 3, 1], tag: tr('破防'), cost: e => e.n * e.r + 1 },
  push:    { side: 'enemy', col: '#d98a3a', name: tr('推开'),       unit: tr('格'), n: [1, 3, 1], cost: e => e.n },
  pull:    { side: 'enemy', col: '#c9762a', name: tr('拉近'),       unit: tr('格'), n: [1, 3, 1], cost: e => e.n },
  root:    { side: 'enemy', col: '#b5502a', name: tr('定身（下回合不能移动）'), cost: () => 2 },
  freeze:  { side: 'enemy', col: '#8e2a1c', name: tr('冻住（下回合不能行动）'), cost: () => 3 },
  heal:    { side: 'ally',  col: '#23845a', name: tr('回血'),       unit: tr('点'), n: [2, 6, 3], cost: e => Math.ceil((e.n - 1) / 2) },
  atkUp:   { side: 'ally',  col: '#2f9a6a', name: tr('提高攻击力'), unit: tr('点'), n: [1, 3, 1], r: [1, 3, 1], tag: tr('鼓舞'), cost: e => e.n * e.r },
  defUp:   { side: 'ally',  col: '#1f8f8a', name: tr('提高防御力'), unit: tr('点'), n: [1, 3, 1], r: [1, 3, 1], tag: tr('护盾'), cost: e => e.n * e.r },
};
const O4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], D4 = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ray = (dirs, a, b) => dirs.flatMap(([x, y]) => Array.from({ length: b - a + 1 }, (_, i) => [x * (a + i), y * (a + i)]));
const WK_PRESETS = {
  '十字 1 格': ray(O4, 1, 1), '十字 1–2 格': ray(O4, 1, 2), '斜线 1–2 格': ray(D4, 1, 2),
  '周围一圈': [...ray(O4, 1, 1), ...ray(D4, 1, 1)], '米字 1–2 格': [...ray(O4, 1, 2), ...ray(D4, 1, 2)], '十字 2–3 格': ray(O4, 2, 3),
};

// 新建一个词条（带默认数值）
function wkWord(b) { const w = WK_WORDS[b], e = { b }; if (w.n) e.n = w.n[2]; if (w.r) e.r = w.r[2]; if (w.tag) e.tag = w.tag; return e; }
// 旧版本存下来的大招（{target, effects:['dmg3',...]}）→ 新格式
function wkMigrate(u) {
  if ('lines' in u) return u;
  const LEG = { dmg2: ['dmg', 2], dmg3: ['dmg', 3], dmg4: ['dmg', 4], heal3: ['heal', 3], heal5: ['heal', 5], push: ['push', 1], pull: ['pull', 1], root: ['root'], freeze: ['freeze'],
    poison: ['atkDown', 1, 2, tr('中毒')], shield: ['defUp', 1, 2, tr('护盾')], weaken: ['atkDown'], vuln: ['defDown'] };
  const lines = (u.effects || []).map(x => { const k = typeof x === 'string' ? x : x.b, L = LEG[k] || ['dmg', 2], e = wkWord(L[0]); if (L[1]) e.n = L[1]; if (L[2]) e.r = L[2]; if (L[3]) e.tag = L[3]; if (typeof x === 'object') Object.assign(e, { n: x.n ?? e.n, tag: x.tag ?? e.tag }); return e; });
  const t = u.target || 'enemy';
  return { name: u.name || '', icon: u.icon || null, side: t === 'ally' || t === 'self' ? 'ally' : 'enemy', count: { enemy: 1, near2: 2, near3: 3, allEnemies: 4 }[t] || 1, who: t === 'self' ? 'self' : 'ally', lines };
}
function wkUltCost(u) { return (u.side === 'enemy' ? WK_COUNT_COST[u.count] : 0) + u.lines.reduce((a, e) => a + WK_WORDS[e.b].cost(e), 0); }
const wkEmptyUlt = () => ({ name: '', icon: null, side: null, count: 1, who: 'ally', lines: [] });   // 新大招：还没放大积木，敌我由玩家自己拖
function wkCost(c) { return (WK_HP[c.hp] ?? 9) + (WK_ATK[c.atk] ?? 9) + wkShapeCost(c.cells.length) + c.ults.reduce((a, u) => a + wkUltCost(u), 0); }
function wkTargetText(u) { return u.side === 'enemy' ? tr(`对敌方 · 范围内{0}人`, [u.count >= 4 ? tr('所有') : ` ${u.count} `]) : u.who === 'self' ? tr('对自己') : tr('对友方 · 身边一个队友（可以是自己）'); }
function wkLineText(e) {
  const w = WK_WORDS[e.b]; let s = w.name;
  if (w.n) s += ` ${e.n} ${w.unit}`; if (w.r) s += tr(`，持续 {0} 回合`, [e.r]); if (w.tag) s += tr(`（{0}）`, [e.tag || w.tag]);
  return s;
}
function wkDescribe(u) { return tr(`{0}：{1}。`, [wkTargetText(u), u.lines.map(wkLineText).join(tr('；'))]); }
// 词条 → 规则里的效果
function wkToRule(e) {
  const t = (e.tag || WK_WORDS[e.b].tag || '').slice(0, 4);
  switch (e.b) {
    case 'atkDown': return { k: 'stat', stat: 'atkAll', v: -e.n, r: e.r, tag: t };
    case 'defDown': return { k: 'stat', stat: 'dmgTakenAdd', v: e.n, r: e.r, tag: t };
    case 'atkUp': return { k: 'stat', stat: 'atkAll', v: e.n, r: e.r, tag: t };
    case 'defUp': return { k: 'stat', stat: 'dmgTakenAdd', v: -e.n, r: e.r, tag: t };
    default: return { k: e.b, n: e.n };
  }
}
function wkPlaceholder(c) {
  const cv = document.createElement('canvas'); cv.width = 300; cv.height = 600; const g = cv.getContext('2d'), col = ELEMENTS[wkEl(c.el)].color;
  g.fillStyle = col; g.beginPath(); g.arc(150, 130, 90, 0, 7); g.fill(); g.beginPath(); g.moveTo(40, 600); g.quadraticCurveTo(150, 170, 260, 600); g.fill();
  g.fillStyle = '#fff'; g.font = '900 110px "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((c.name || '?').slice(0, 1), 150, 135);
  return cv.toDataURL('image/png');
}
// 画板色环用的颜色换算（h、s、v 都是 0–1）
const WD_WHEEL = 160;
function wdHsvToRgb(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}
const wdRgbToHex = ([r, g, b]) => '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
function wdHexToHsv(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, mx ? d / mx : 0, mx];
}
function wkImg(src) { const im = new Image(); im.src = src; return im; }
// 属性：旧存档里的（雪 / 飞行 / 大力……）换成五行 + 风
const wkEl = (e) => ELEMENTS[e] ? e : OLD_EL[e] || 'water';
// 职业：系统按攻击范围和大招自动判断（玩家不用选）
function wkRole(c) {
  const words = c.ults.flatMap(u => u.lines.map(e => e.b)), enemy = c.ults.filter(u => u.side === 'enemy');
  const reach = Math.max(1, ...c.cells.map(([a, b]) => Math.max(Math.abs(a), Math.abs(b))));
  if (words.includes('heal')) return 'medic';
  if (!enemy.length || !words.includes('dmg') && !words.includes('atkDown') && !words.includes('defDown')) return 'support';
  if (reach >= 2) return enemy.some(u => u.count >= 2) ? 'caster' : 'sniper';
  return c.hp >= 16 ? 'defender' : 'guard';
}
// 名字 / 大招名 / 状态名会被很多界面直接拼进 HTML：注册前去掉 < > & " ' `，图片只认 data:image/（导入的学籍卡也可能是别人做的）
const wkTxt = (s, n) => String(s ?? '').replace(/[<>&"'`]/g, '').slice(0, n);
const wkPic = (s) => typeof s === 'string' && /^data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null;
function wkSafe(c) {
  const cells = (Array.isArray(c.cells) ? c.cells : []).filter(p => Array.isArray(p) && p.every(v => Number.isInteger(v) && Math.abs(v) <= 3) && (p[0] || p[1])).slice(0, 48);
  return { ...c, id: String(c.id).replace(/[^\w-]/g, '').slice(0, 24) || 'x', name: wkTxt(c.name, 8) || tr('无名'), img: wkPic(c.img), head: wkPic(c.head),
    el: wkEl(c.el), hp: WK_HP[c.hp] != null ? +c.hp : 14, atk: WK_ATK[c.atk] != null ? +c.atk : 3, cells: cells.length ? cells : [[0, 1], [1, 0], [0, -1], [-1, 0]],
    ults: [0, 1].map(i => wkMigrate((c.ults || [])[i] || { side: 'enemy', lines: [wkWord('dmg')] })).map(u => {
      const side = u.side === 'ally' ? 'ally' : 'enemy', clamp = (v, r) => Math.min(r[1], Math.max(r[0], Number.isInteger(v) ? v : r[2]));
      const lines = (u.lines || []).filter(e => WK_WORDS[e.b] && WK_WORDS[e.b].side === side).slice(0, WK_LINES).map(e => { const w = WK_WORDS[e.b], o = { b: e.b }; if (w.n) o.n = clamp(e.n, w.n); if (w.r) o.r = clamp(e.r, w.r); if (w.tag) o.tag = wkTxt(e.tag ?? w.tag, 4); return o; });
      return { name: wkTxt(u.name, 10), icon: wkPic(u.icon), side, count: [1, 2, 3, 4].includes(u.count) ? u.count : 1, who: u.who === 'self' ? 'self' : 'ally', lines: lines.length ? lines : [wkWord(side === 'enemy' ? 'dmg' : 'heal')] };
    }) };
}

const Workshop = {
  // 把登录学生的自制角色注册进游戏（人机 / 同屏开局时调用），返回角色 id 列表
  registerAll() { const a = School.me(); return a ? (a.customs || []).map(c => this.register(c)) : []; },
  register(c) {
    c = wkSafe(c);
    const id = 'cu_' + c.id, sk = 'cs_' + c.id;
    SHAPES[sk] = { cells: c.cells };
    const ults = c.ults.map(wkMigrate).map(u => ({
      key: 'prog', name: u.name || tr('自创大招'), icon: u.icon || null, effects: u.lines.map(wkToRule), desc: wkDescribe(u),
      target: u.side === 'enemy' ? ['enemy', 'enemy', 'near2', 'near3', 'allEnemies'][u.count] : u.who,
    }));
    CHARS[id] = { name: c.name, full: c.name, el: c.el, role: wkRole(c), hp: c.hp, atk: c.atk, shape: sk, custom: true, ults, ult: 'prog', ultName: ults[0].name, ultDesc: ults[0].desc };
    PERSONALITY[id] = { tags: [], laugh: { modern: 0.5, ancient: 0.1 } };
    CHAR_TALENTS[id] = ['meme'];
    const full = c.img || wkPlaceholder(c);
    IMG.full[id] = wkImg(full); IMG.head[id] = wkImg(c.head || full);
    return id;
  },

  // ---------- 列表页 ----------
  openList() { SchoolUI.mount(); show('school'); this.list(); },
  list() {
    const a = School.me(); if (!a) return SchoolUI.page('login');
    const cs = a.customs || [];
    $('scBody').innerHTML = tr(`<section class="sc-page"><h2>角色工坊 <small>WORKSHOP</small></h2>
      <p class="sc-note">每个自制角色有 {0} 点可以分配。做好的角色会出现在「和幽灵学姐玩」和同屏对战的选人列表里（联网对战不会出现）。最多 {1} 个。</p>
      <div class="wk-list">{2}
      {3}</div>
      <div class="sc-cta"><button class="sc-btn ghost" data-go="profile">← 返回学籍页</button></div></section>`, [WK_BUDGET, WK_MAX, cs.map((c, i) => tr(`<div class="wk-item" data-i="{0}"><img src="{1}" alt=""><b>{2}</b><small>{3} · 血 {4} · 攻 {5}</small><button class="sc-btn" data-edit="{6}">编辑</button></div>`, [i, c.img || wkPlaceholder(c), esc(c.name), ELEMENTS[wkEl(c.el)].name, c.hp, c.atk, i])).join(''), cs.length < WK_MAX ? tr('<button class="wk-new" id="wkNew">＋ 新建角色</button>') : '']);
    if ($('wkNew')) $('wkNew').onclick = () => this.edit(null);
    $('scBody').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => this.edit(+b.dataset.edit));
  },

  // ---------- 编辑器 ----------
  edit(idx) {
    const a = School.me(), src = idx == null ? null : a.customs[idx];
    this.idx = idx; this.active = 0;
    this.d = src ? JSON.parse(JSON.stringify(src)) : {
      id: Date.now().toString(36), name: '', el: 'water', hp: 14, atk: 3, cells: WK_PRESETS['周围一圈'].map(c => [...c]), img: null, head: null,
      ults: [wkEmptyUlt(), wkEmptyUlt()],
    };
    this.d.ults = this.d.ults.map(wkMigrate); this.d.el = wkEl(this.d.el);
    this.render();
  },
  stepper(path, v, lo, hi, fmt = (x) => x) { return tr(`<span class="stp"><button data-step="{0}" data-d="-1" {1}>−</button><b>{2}</b><button data-step="{3}" data-d="1" {4}>＋</button></span>`, [path, v <= lo ? 'disabled' : '', fmt(v), path, v >= hi ? 'disabled' : '']); },
  // 嵌在大积木里的一行：词条 + 数值 / 回合 / 状态名
  lineHtml(i, j, e) {
    const w = WK_WORDS[e.b];
    return tr(`<div class="wk-line"><span class="pill" style="--pc:{0}" data-rm="{1}:{2}" title="点一下拿掉">{3}</span>
      {4}
      {5}
      {6}
      <small class="wk-c">{7} 点</small></div>`, [w.col, i, j, w.name, w.n ? this.stepper(`${i}:${j}:n`, e.n, w.n[0], w.n[1]) + w.unit : '', w.r ? tr('· 持续 ') + this.stepper(`${i}:${j}:r`, e.r, w.r[0], w.r[1]) + tr('回合') : '', w.tag ? tr(`· 叫作 <input class="wk-tag" data-tag="{0}:{1}" maxlength="4" value="{2}">`, [i, j, esc(e.tag || w.tag)]) : '', w.cost(e)]);
  },
  render() {
    const d = this.d, pts = wkCost(d), over = pts > WK_BUDGET;
    const seg = (opts, cur, key) => Object.keys(opts).map(v => tr(`<button class="wk-seg {0}" data-{1}="{2}">{3}<small>{4} 点</small></button>`, [+v === cur ? 'on' : '', key, v, v, opts[v]])).join('');
    const grid = []; for (let y = 3; y >= -3; y--) for (let x = -3; x <= 3; x++) { const me = !x && !y, on = d.cells.some(([a, b]) => a === x && b === y); grid.push(`<i class="${me ? 'me' : on ? 'on' : ''}" data-x="${x}" data-y="${y}"></i>`); }
    const pal = (side) => Object.keys(WK_WORDS).filter(b => WK_WORDS[b].side === side).map(b => `<span class="pill" draggable="true" data-w="${b}" style="--pc:${WK_WORDS[b].col}">${WK_WORDS[b].name}</span>`).join('');
    $('scBody').innerHTML = tr(`<section class="sc-page wk">
      <div class="wk-head"><h2>角色工坊 <small>{0}</small></h2>
        <div class="wk-points {1}">点数 <b>{2}</b> / {3}<div class="wk-bar"><i style="width:{4}%"></i></div></div></div>
      <div class="wk-cols">
        <div class="wk-col">
          <h4>① 立绘和名字</h4>
          <label class="wk-portrait" id="wkPortrait">{5}<input type="file" id="wkFile" accept="image/*" hidden></label>
          <label class="sc-check"><input type="checkbox" id="wkWhite" {6}> 上传时自动去掉白色背景（只去掉外面的背景，角色身上的白色会保留）</label>
          <label>名字<input id="wkName" maxlength="6" value="{7}" placeholder="最多 6 个字"></label>
          <h4>属性（五行 + 风，只管相克）</h4><div class="wk-els">{8}</div>
          {9}
        </div>
        <div class="wk-col">
          <h4>② 血量</h4><div class="wk-segs">{10}</div>
          <h4>普攻伤害（只能选系统档位）</h4><div class="wk-segs">{11}</div>
          <h4>攻击范围 <small>{12} 格 · {13} 点（点格子画，中间是自己）</small></h4>
          <div class="wk-grid" id="wkGrid">{14}</div>
          <div class="wk-presets">{15}<button class="sc-btn ghost" data-pre="clear">清空</button></div>
        </div>
      </div>
      <div class="wk-col wk-prog">
        <h4>③ 两个大招</h4>
        <details class="wk-tut" {16}><summary>怎么拼大招？（教程）</summary><ol>
          <li>在金色那一条里给大招起名字，比如「臭气弹」。</li>
          <li>从下面把红色「对敌方」或绿色「对友方」拖到大招上（手机上：先点一下大招选中它，再点大积木）。两个大招可以都对敌方，也可以都对友方。</li>
          <li>把同颜色的词条拖进去（或者直接点词条），一个大招最多 3 个。点一下已经放进去的词条可以拿掉。</li>
          <li>用 ＋ / − 调数字。降低 / 提高攻击力、防御力可以在「叫作」里起状态名，比如「臭晕」，游戏里会显示出来。</li>
          <li>点右上角「画标记」，画一个放大招时扔出去的图。</li>
          <li>所有东西都要花点数，上面的点数条不能超过 {17}。</li></ol></details>
        <div class="wk-ults">{18}</div>
        <div class="wk-palette2">
          <div class="pgroup enemy"><div class="cblk-chip enemy" draggable="true" data-bigside="enemy">对敌方</div>{19}</div>
          <div class="pgroup ally"><div class="cblk-chip ally" draggable="true" data-bigside="ally">对友方</div>{20}</div>
        </div>
      </div>
      <div class="sc-err" id="wkErr">{21}</div>
      <div class="sc-cta"><button class="sc-btn big" id="wkSave" {22}>保存角色</button><button class="sc-btn ghost" id="wkCancel">取消</button>{23}</div></section>`, [this.idx == null ? tr('新建角色') : tr('编辑角色'), over ? 'over' : '', pts, WK_BUDGET, Math.min(100, pts / WK_BUDGET * 100), d.img ? `<img src="${d.img}" alt="">` : tr('<span>点这里上传立绘<br><small>PNG / JPG，透明背景最好</small></span>'), this.white !== false ? 'checked' : '', esc(d.name), Object.keys(ELEMENTS).map(e => `<button class="wk-el ${d.el === e ? 'on' : ''}" data-el="${e}" style="--c:${ELEMENTS[e].color}">${ELEMENTS[e].name}</button>`).join(''), (() => { const sd = wkSafe(d), r = ROLES[wkRole(sd)], far = Math.max(1, ...sd.cells.map(([a, b]) => Math.max(Math.abs(a), Math.abs(b)))) >= 2; return tr(`<p class="sc-note wk-role">定位（系统按攻击范围和大招自动判断）：<b style="color:{0}">{1} · {2}</b>　{3}</p>`, [r.color, r.name, far ? tr('远程') : tr('近战'), r.desc]); })(), seg(WK_HP, d.hp, 'hp'), seg(WK_ATK, d.atk, 'atk'), d.cells.length, wkShapeCost(d.cells.length), grid.join(''), Object.keys(WK_PRESETS).map(k => `<button class="sc-btn ghost" data-pre="${k}">${tr(k)}</button>`).join(''), this.d.ults.every(u => !u.side) ? 'open' : '', WK_BUDGET, d.ults.map((u, i) => tr(`<div class="wk-skill {0}" data-i="{1}">
          <div class="blk hat">当我放【<input class="wk-sname" data-i="{2}" maxlength="6" value="{3}" placeholder="大招{4}名字">】时
            <span class="wk-icon" data-draw="{5}" title="画这个大招的标记">{6}</span></div>
          {7}
        </div>`, [this.active === i ? 'act' : '', i, i, esc(u.name), i ? '②' : '①', i, u.icon ? `<img src="${u.icon}" alt="">` : tr('画标记'), !u.side ? tr(`<div class="wk-bigslot">把红色「对敌方」或绿色「对友方」拖到这里</div>`) : tr(`<div class="cblk {0}" data-side-drop="{1}">
            <span class="cblk-x" data-clear="{2}" title="拿掉这块大积木">×</span>
            <div class="cblk-top">{3}</div>
            <div class="cblk-in">{4}
              {5}</div>
            <div class="cblk-bot"></div>
          </div>`, [u.side, i, i, u.side === 'enemy' ? tr(`对敌方 · 范围内 {0} 人 <small class="wk-c">{1} 点</small>`, [this.stepper(`${i}:count`, u.count, 1, 4, (v) => v >= 4 ? tr('所有') : v), WK_COUNT_COST[u.count]])
              : tr(`对友方 · <select data-who="{0}"><option value="ally" {1}>身边一个队友（可以是自己）</option><option value="self" {2}>自己</option></select>`, [i, u.who === 'ally' ? 'selected' : '', u.who === 'self' ? 'selected' : '']), u.lines.map((e, j) => this.lineHtml(i, j, e)).join(''), u.lines.length < WK_LINES ? tr(`<div class="wk-slot" data-slot="{0}">把{1}词条拖进来（还能放 {2} 个）</div>`, [i, u.side === 'enemy' ? tr('红色') : tr('绿色'), WK_LINES - u.lines.length]) : ''])])).join(''), pal('enemy'), pal('ally'), over ? tr(`超出 {0} 点：降低血量 / 伤害、少画几格范围、减少人数，或者把数字调小`, [pts - WK_BUDGET]) : '', over ? 'disabled' : '', this.idx != null ? tr('<button class="sc-btn ghost" id="wkDel">删除这个角色</button>') : '']);
    this.bind();
  },
  // 换大积木（敌方 ↔ 友方）：不匹配的词条拿掉
  setSide(i, side) { const u = this.d.ults[i]; if (u.side === side) return; if (u.side && u.lines.length && !confirm(tr('换成另一种大积木，里面的词条会被拿掉，继续吗？'))) return; u.side = side; u.lines = u.lines.filter(e => WK_WORDS[e.b].side === side); this.active = i; this.render(); },
  addWord(i, b) {
    const u = this.d.ults[i], w = WK_WORDS[b]; this.active = i;
    if (!u.side) { toast(tr('先把红色「对敌方」或绿色「对友方」拖到这个大招上')); return this.render(); }
    if (w.side !== u.side) { toast(u.side === 'enemy' ? tr('这是红色的「对敌方」积木，只能嵌红色词条（先把绿色的「对友方」大积木拖上来）') : tr('这是绿色的「对友方」积木，只能嵌绿色词条')); return this.render(); }
    if (u.lines.length >= WK_LINES) { toast(tr(`一个大积木最多嵌 {0} 个词条`, [WK_LINES])); return; }
    u.lines.push(wkWord(b)); Sfx.play('select'); this.render();
  },
  bind() {
    const d = this.d, body = $('scBody');
    body.querySelectorAll('[data-hp]').forEach(b => b.onclick = () => { d.hp = +b.dataset.hp; this.render(); });
    body.querySelectorAll('[data-atk]').forEach(b => b.onclick = () => { d.atk = +b.dataset.atk; this.render(); });
    body.querySelectorAll('[data-el]').forEach(b => b.onclick = () => { d.el = b.dataset.el; this.render(); });
    body.querySelectorAll('#wkGrid i').forEach(c => c.onclick = () => {
      const x = +c.dataset.x, y = +c.dataset.y; if (!x && !y) return;
      const k = d.cells.findIndex(([a, b]) => a === x && b === y); if (k >= 0) d.cells.splice(k, 1); else d.cells.push([x, y]); this.render();
    });
    body.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { d.cells = b.dataset.pre === 'clear' ? [] : WK_PRESETS[b.dataset.pre].map(c => [...c]); this.render(); });
    $('wkName').oninput = (e) => { d.name = e.target.value.trim(); };
    body.querySelectorAll('.wk-sname').forEach(inp => inp.oninput = () => { d.ults[+inp.dataset.i].name = inp.value.trim(); });
    body.querySelectorAll('.wk-tag').forEach(inp => inp.oninput = () => { const [i, j] = inp.dataset.tag.split(':').map(Number); d.ults[i].lines[j].tag = inp.value.trim(); });
    body.querySelectorAll('[data-who]').forEach(sel => sel.onchange = () => { d.ults[+sel.dataset.who].who = sel.value; });
    // ＋ / −
    body.querySelectorAll('[data-step]').forEach(b => b.onclick = (ev) => {
      ev.stopPropagation(); const p = b.dataset.step.split(':'), i = +p[0], dir = +b.dataset.d, u = d.ults[i];
      if (p[1] === 'count') u.count = Math.max(1, Math.min(4, u.count + dir));
      else { const e = u.lines[+p[1]], w = WK_WORDS[e.b], key = p[2]; e[key] = Math.max(w[key][0], Math.min(w[key][1], e[key] + dir)); }
      this.active = i; this.render();
    });
    // 选中大招
    body.querySelectorAll('.wk-skill').forEach(sk => sk.addEventListener('click', (e) => { if (e.target.closest('input,select,button,[data-rm],[data-draw]')) return; if (this.active !== +sk.dataset.i) { this.active = +sk.dataset.i; this.render(); } }));
    // 点词条拿掉
    body.querySelectorAll('[data-rm]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const [i, j] = b.dataset.rm.split(':').map(Number); d.ults[i].lines.splice(j, 1); this.active = i; this.render(); });
    // 积木盒：点 = 加到选中的大招；拖 = 放到哪个大招就加到哪个
    body.querySelectorAll('.wk-palette2 [data-w]').forEach(p => { p.onclick = () => this.addWord(this.active, p.dataset.w); p.ondragstart = (e) => e.dataTransfer.setData('text/plain', 'w:' + p.dataset.w); });
    body.querySelectorAll('.wk-palette2 [data-bigside]').forEach(p => { p.onclick = () => this.setSide(this.active, p.dataset.bigside); p.ondragstart = (e) => e.dataTransfer.setData('text/plain', 's:' + p.dataset.bigside); });
    body.querySelectorAll('.wk-skill').forEach(sk => {
      sk.ondragover = (e) => { e.preventDefault(); sk.classList.add('over'); }; sk.ondragleave = () => sk.classList.remove('over');
      sk.ondrop = (e) => { e.preventDefault(); const [t, v] = e.dataTransfer.getData('text/plain').split(':'), i = +sk.dataset.i; if (t === 'w') this.addWord(i, v); else if (t === 's') this.setSide(i, v); };
    });
    body.querySelectorAll('[data-draw]').forEach(b => b.onclick = (e) => { e.stopPropagation(); this.draw(+b.dataset.draw); });
    body.querySelectorAll('[data-clear]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const u = d.ults[+b.dataset.clear]; u.side = null; u.lines = []; this.active = +b.dataset.clear; this.render(); });
    $('wkFile').onchange = (e) => { const f = e.target.files[0]; if (f) this.loadPortrait(f); };
    $('wkWhite').onchange = (e) => { this.white = e.target.checked; };
    $('wkCancel').onclick = () => this.list();
    if ($('wkDel')) $('wkDel').onclick = () => { if (!confirm(tr(`删除「{0}」？删除后找不回来。`, [d.name]))) return; School.update(a => a.customs.splice(this.idx, 1)); this.list(); };
    $('wkSave').onclick = () => this.save();
  },
  // ---------- 大招标记画板 ----------
  draw(i) {
    const u = this.d.ults[i], S = 200;
    let box = $('wkDraw'); if (!box) { box = document.createElement('div'); box.id = 'wkDraw'; document.body.appendChild(box); }
    const cols = ['#5a3416', '#15120f', '#c8362a', '#2f86c8', '#2f9a6a', '#f2c230', '#ffffff'];
    box.innerHTML = tr(`<div class="wd-in"><h3>画「{0}」的标记 <small>放大招时会扔出去、落在目标头上</small></h3>
      <canvas id="wdCv" width="{1}" height="{2}"></canvas>
      <div class="wd-tools">{3}
        <button class="wd-col wd-wheel" id="wdWheelBtn" title="更多颜色"><i></i></button>
        <span class="wd-sep"></span>{4}
        <button class="wd-btn" data-er="1">橡皮</button><button class="wd-btn" id="wdClr">清空</button></div>
      <div class="wd-pick" id="wdPick" hidden><canvas id="wdWheel" width="{5}" height="{6}"></canvas>
        <div class="wd-pk-side"><span class="wd-cur" id="wdCur"></span><label>亮度<input type="range" id="wdV" min="0" max="100" value="100"></label></div></div>
      <div class="sc-cta"><button class="sc-btn" id="wdOk">完成</button><button class="sc-btn ghost" id="wdNo">取消</button>{7}</div></div>`, [esc(u.name || tr(`大招{0}`, [i ? '②' : '①'])), S, S, cols.map((c, k) => `<button class="wd-col ${k ? '' : 'on'}" data-c="${c}" style="background:${c}"></button>`).join(''), [4, 9, 16].map((w, k) => `<button class="wd-size ${k === 1 ? 'on' : ''}" data-s="${w}"><i style="width:${w}px;height:${w}px"></i></button>`).join(''), WD_WHEEL, WD_WHEEL, u.icon ? tr('<button class="sc-btn ghost" id="wdDel">不要标记</button>') : '']);
    box.classList.add('on');
    const cv = $('wdCv'), g = cv.getContext('2d'); let col = cols[0], size = 9, eraser = false, last = null;
    if (u.icon) { const im = new Image(); im.onload = () => g.drawImage(im, 0, 0, S, S); im.src = u.icon; }
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * S, (e.clientY - r.top) / r.height * S]; };
    const dot = (a, b) => { g.globalCompositeOperation = eraser ? 'destination-out' : 'source-over'; g.strokeStyle = g.fillStyle = col; g.lineWidth = size; g.lineCap = g.lineJoin = 'round'; g.beginPath(); if (a) { g.moveTo(...a); g.lineTo(...b); g.stroke(); } else { g.arc(b[0], b[1], size / 2, 0, 7); g.fill(); } };
    cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); last = pos(e); dot(null, last); };
    cv.onpointermove = (e) => { if (!last) return; const p = pos(e); dot(last, p); last = p; };
    cv.onpointerup = cv.onpointercancel = () => { last = null; };
    // 色环：角度 = 色相，离圆心越远越鲜艳；下面的滑条调亮度。点预设颜色时色环也跟着跳到那个颜色
    const hsv = wdHexToHsv(col), wheel = $('wdWheel'), wg = wheel.getContext('2d'), R = WD_WHEEL / 2;
    const paintWheel = () => {
      const img = wg.createImageData(WD_WHEEL, WD_WHEEL), v = hsv[2];
      for (let y = 0; y < WD_WHEEL; y++) for (let x = 0; x < WD_WHEEL; x++) {
        const dx = x + .5 - R, dy = y + .5 - R, d = Math.hypot(dx, dy) / R; if (d > 1) continue;
        const [r, gg, b] = wdHsvToRgb((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1, d, v), k = (y * WD_WHEEL + x) * 4;
        img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = d > .985 ? 255 * (1 - d) / .015 : 255;
      }
      wg.putImageData(img, 0, 0);
      const a = hsv[0] * 2 * Math.PI, mx = R + Math.cos(a) * hsv[1] * (R - 2), my = R + Math.sin(a) * hsv[1] * (R - 2);
      wg.lineWidth = 3; wg.strokeStyle = '#fff'; wg.beginPath(); wg.arc(mx, my, 7, 0, 7); wg.stroke(); wg.lineWidth = 1.5; wg.strokeStyle = '#222'; wg.beginPath(); wg.arc(mx, my, 8.5, 0, 7); wg.stroke();
      $('wdCur').style.background = col; $('wdV').value = Math.round(hsv[2] * 100);
      $('wdWheelBtn').querySelector('i').style.background = col;
    };
    const fromHsv = () => { col = wdRgbToHex(wdHsvToRgb(...hsv)); eraser = false; box.querySelectorAll('[data-c],[data-er]').forEach(x => x.classList.remove('on')); $('wdWheelBtn').classList.add('on'); paintWheel(); };
    const pickAt = (e) => { const r = wheel.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width * WD_WHEEL - R, dy = (e.clientY - r.top) / r.height * WD_WHEEL - R;
      hsv[0] = (Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1; hsv[1] = Math.min(1, Math.hypot(dx, dy) / R); if (hsv[2] < .15) hsv[2] = 1; fromHsv(); };
    let picking = false;
    wheel.onpointerdown = (e) => { wheel.setPointerCapture(e.pointerId); picking = true; pickAt(e); };
    wheel.onpointermove = (e) => { if (picking) pickAt(e); };
    wheel.onpointerup = wheel.onpointercancel = () => { picking = false; };
    $('wdV').oninput = (e) => { hsv[2] = e.target.value / 100; fromHsv(); };
    $('wdWheelBtn').onclick = () => { const p = $('wdPick'); p.hidden = !p.hidden; if (!p.hidden) { Object.assign(hsv, wdHexToHsv(col)); if (hsv[2] < .5) hsv[2] = 1; fromHsv(); } };   // 打开时太暗的颜色先调亮，色环才看得清
    box.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { col = b.dataset.c; eraser = false; Object.assign(hsv, wdHexToHsv(col)); if (!$('wdPick').hidden) paintWheel(); box.querySelectorAll('[data-c],[data-er],#wdWheelBtn').forEach(x => x.classList.remove('on')); b.classList.add('on'); });
    box.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { size = +b.dataset.s; box.querySelectorAll('[data-s]').forEach(x => x.classList.remove('on')); b.classList.add('on'); });
    box.querySelector('[data-er]').onclick = (e) => { eraser = true; box.querySelectorAll('[data-c],#wdWheelBtn').forEach(x => x.classList.remove('on')); e.target.classList.add('on'); };
    $('wdClr').onclick = () => { g.clearRect(0, 0, S, S); };
    $('wdNo').onclick = () => box.classList.remove('on');
    if ($('wdDel')) $('wdDel').onclick = () => { u.icon = null; box.classList.remove('on'); this.render(); };
    $('wdOk').onclick = () => {
      const px = g.getImageData(0, 0, S, S).data; let any = false; for (let k = 3; k < px.length; k += 4) if (px[k]) { any = true; break; }
      u.icon = any ? cv.toDataURL('image/png') : null; box.classList.remove('on'); this.active = i; this.render();
    };
  },
  // 上传立绘：缩到 640 高，可选去白底，再生成一张头像（上半身裁成正方形）
  loadPortrait(file) {
    const im = new Image(), url = URL.createObjectURL(file);
    im.onload = () => {
      const s = Math.min(1, 640 / im.height, 480 / im.width), w = Math.round(im.width * s), h = Math.round(im.height * s);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.drawImage(im, 0, 0, w, h);
      if (this.white !== false) {
        // 只去掉"和图片边缘连在一起"的白色背景：从四条边往里找，碰到角色轮廓就停；角色身上的白色（衣服、眼白）不动
        const id = g.getImageData(0, 0, w, h), p = id.data, bg = new Uint8Array(w * h), q = [];
        const whiteish = (k) => p[k * 4 + 3] < 20 || Math.min(p[k * 4], p[k * 4 + 1], p[k * 4 + 2]) > 232;
        const seed = (k) => { if (!bg[k] && whiteish(k)) { bg[k] = 1; q.push(k); } };
        for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
        for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
        while (q.length) {
          const k = q.pop(), x = k % w, y = (k - x) / w;
          if (x > 0) seed(k - 1); if (x < w - 1) seed(k + 1); if (y > 0) seed(k - w); if (y < h - 1) seed(k + w);
        }
        for (let k = 0; k < w * h; k++) if (bg[k]) p[k * 4 + 3] = 0;
        // 轮廓边上一圈淡淡的白边变半透明，看起来不那么锯齿
        for (let k = 0; k < w * h; k++) {
          if (bg[k]) continue; const x = k % w, y = (k - x) / w;
          const nearBg = (x > 0 && bg[k - 1]) || (x < w - 1 && bg[k + 1]) || (y > 0 && bg[k - w]) || (y < h - 1 && bg[k + w]);
          const m = Math.min(p[k * 4], p[k * 4 + 1], p[k * 4 + 2]);
          if (nearBg && m > 215) p[k * 4 + 3] = Math.min(p[k * 4 + 3], (240 - m) * 10);
        }
        g.putImageData(id, 0, 0);
      }
      const hs = Math.min(w, Math.round(h * .42)), hc = document.createElement('canvas'); hc.width = hc.height = 192;
      hc.getContext('2d').drawImage(cv, (w - hs) / 2, 0, hs, hs, 0, 0, 192, 192);
      this.d.img = cv.toDataURL('image/png'); this.d.head = hc.toDataURL('image/png');
      if (this.d.img.length > 900000) this.d.img = cv.toDataURL('image/webp', .85);
      URL.revokeObjectURL(url); this.render();
    };
    im.onerror = () => toast(tr('这张图片读不出来，换一张试试'));
    im.src = url;
  },
  save() {
    const d = this.d, err = (m) => { $('wkErr').textContent = m; Sfx.play('deny'); };
    if (!d.name) return err(tr('给角色起个名字吧'));
    if (Object.values(CHARS).some(c => !c.custom && c.name === d.name)) return err(tr('不能和官方角色同名'));
    if (!d.cells.length) return err(tr('攻击范围至少画一格'));
    if (d.ults.some(u => !u.side)) return err(tr('每个大招都要先拖一块「对敌方」或「对友方」上去'));
    if (d.ults.some(u => !u.lines.length)) return err(tr('每个大招里至少要放 1 个词条'));
    if (wkCost(d) > WK_BUDGET) return err(tr('点数超了'));
    d.ults.forEach((u, i) => { if (!u.name) u.name = i ? tr('自创大招②') : tr('自创大招①'); u.lines.forEach(e => { if (WK_WORDS[e.b].tag && !e.tag) e.tag = WK_WORDS[e.b].tag; }); });
    const first = !(School.me().customs || []).length;
    const ok = School.update(a => { a.customs = a.customs || []; if (this.idx == null) a.customs.push(d); else a.customs[this.idx] = d; });
    if (!ok) return;
    toast(tr(`「{0}」保存好了！去「和幽灵学姐玩」或同屏对战里选 TA 吧`, [d.name]));
    if (first) showAchievements(School.addAch('maker'));
    this.list();
  },
};
