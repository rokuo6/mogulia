// PROTOTYPE - NOT FOR PRODUCTION
// 所有可调数值、相克表、剧情台词都在这里。

const TUNING = {
  AP_PER_TURN: 3,
  COST_MOVE: 1,
  COST_ATTACK: 1,
  COST_ULT: 2,
  ULT_COOLDOWN: 1,          // 两个大招共用冷却：用了任意一个，下一个己方回合不能放，再下一个恢复
  WIND_FIRE: 1,             // 风助火：火属性角色身边有风属性队友时，伤害加几点
  ADV_MULT: 1.3,            // 属性优势
  DIS_MULT: 0.7,            // 属性劣势
  SHIELD_MULT: 0.5,
  POISON_ATK_MULT: 0.5,
  POISON_DOT: 1,            // 中毒：每到中毒者自己的回合结束扣几点血
  STATUS_ROUNDS: 2,         // 护盾 / 中毒 / 火墙 / 水洼持续的"回合"（双方各一次算一回合）
  BOARD: 6,                 // 默认棋盘边长（6 或 8，见下面的 BOARDS）；每方人数跟着棋盘走
  TURN_MS: 40000,           // 每回合限时
  PICK_MS: 25000,           // 每次选人限时
  SETUP_MS: 60000,          // 布阵限时
  PAUSE_MAX_MS: 60000,      // 联网暂停超过这么久，另一方可以结束对局离开
  QUEEN_RANGE: 2,           // 后：八个方向最多走几格（改成 6 就是完整的后）
  OCCUPY_TURNS: 3,          // 连续占领几次获胜
  OCCUPY_DMG: [3, 4, 5],    // 每次占领扣的真实伤害（护盾挡不住）
  OCCUPY_HEAL_MULT: 0.5,    // 站在敌方据点上受到的治疗打折
  CURFEW_T: 20,             // 宵禁：第几个半回合起（20 = 第 11 回合），每方回合结束时己方全员扣血
  CURFEW_STEP: 4,           // 宵禁每过几个半回合多扣 1 点
  HARD_CAP_T: 60,           // 第 31 回合仍未结束：按剩余血量比例判胜负
};

// 属性 = 五行 + 风（作者定的）：只管相克。key 克制 beats 里的属性（伤害 ×ADV_MULT），反过来被克 ×DIS_MULT
//   金克木　木克土　土克水　水克火　火克金　风克水、金　木和土克风　（冰、雪都算水）
//   风助火：火属性角色身边一圈有风属性的队友，伤害 +WIND_FIRE（见 rules.js collectMods）
// fx = 普攻 / 大招贴纸的样子（自制角色没有自己的 fx 时用这个）
const ELEMENTS = {
  metal: { name: tr('金'), color: '#d4a72c', beats: ['wood'], fx: 'shield' },
  wood:  { name: tr('木'), color: '#4fa04a', beats: ['earth', 'wind'], fx: 'flight' },
  water: { name: tr('水'), color: '#3d93d8', beats: ['fire'], fx: 'water' },
  fire:  { name: tr('火'), color: '#e2582c', beats: ['metal'], fx: 'fire' },
  earth: { name: tr('土'), color: '#b07a3e', beats: ['water', 'wind'], fx: 'strength' },
  wind:  { name: tr('风'), color: '#7cc7bd', beats: ['water', 'metal'], fx: 'sound' },
};
// 旧存档 / 旧自制角色里的属性 → 新属性
const OLD_EL = { snow: 'water', flight: 'wood', strength: 'earth', shield: 'metal', heal: 'wood', electric: 'metal', sound: 'wind', ghost: 'wind' };
// 定位（照搬明日方舟的大职业；游戏里的「职业」已经是后 / 车 / 象 / 马的走法卡，所以这里叫「定位」）
// 近战 / 远程 由普攻最远够到几格决定（1 格 = 近战，2 格以上 = 远程）
const ROLES = {
  defender: { name: tr('重装'), color: '#5b6b84', desc: tr('血厚，保护队友') },
  guard:    { name: tr('近卫'), color: '#b8452f', desc: tr('贴身的主力输出') },
  caster:   { name: tr('法师'), color: '#7b4fc0', desc: tr('一次打一片') },
  sniper:   { name: tr('射手'), color: '#2f7a5a', desc: tr('隔得很远也能打') },
  medic:    { name: tr('医疗'), color: '#d0607e', desc: tr('给队友回血') },
  support:  { name: tr('辅助'), color: '#c4892a', desc: tr('救人、换位、控场') },
};

// 普攻范围形状：见 rules.js → SHAPES
const SHAPE_NAMES = {
  cross12: tr('十字直线 1–2 格'),
  diag12: tr('斜线 1–2 格'),
  ring1: tr('周围 8 格'),
  cross1: tr('十字 1 格'),
  sq2: tr('周围 5×5'),
  star12: tr('米字直线 1–2 格'),
  cross23: tr('十字直线 2–3 格'),
};

// 每个角色两个大招（ults[0] / ults[1]），共用冷却，各 2 AP
// 这里只写名字、属性和说明；血量、攻击、大招数字都在 stats.js。说明里的 {dmg} 等会换成 stats.js 里的数字
const CHARS = {
  rocio: {
    name: 'ROCIO', full: 'ROCIO', el: 'fire', fx: 'fire', role: 'caster',
    ults: [
      { key: 'firewall', name: tr('火墙'), desc: tr('在自己周围 {reach} 格内拉一道 {len} 格火墙（横 / 竖），持续 2 回合，挡住移动和直线攻击；会被尤兰达的水柱浇灭。马和飞行角色可以越过。') },
      { key: 'blast', name: tr('爆炎'), desc: tr('在普攻范围内选一格，这一格和它上下左右的敌人各受 {dmg} 点伤害。') },
    ],
  },
  xiaoxue: {
    name: tr('小雪'), full: tr('小雪'), el: 'water', fx: 'snow', role: 'caster',
    ults: [
      { key: 'freeze', name: tr('冻结'), desc: tr('普攻范围（斜线 1–2 格）内的所有敌人，下一回合不能行动。') },
      { key: 'ice', name: tr('冰块'), desc: tr('变出 {count} 块冰，每块自己选（范围都是小雪周围 {reachSq}）：放在空格当障碍（2 回合后融化，挡住移动和直线攻击；马和飞行角色可以越过；耐久 {hp}：任何人一次打出 {hp} 点以上就能打碎，普攻也行），或者砸范围内的敌人，每块 {dmg} 点（可以几块砸同一个人）。可以只用一两块。') },
    ],
  },
  tutu: {
    name: tr('图图'), full: tr('图图'), el: 'earth', fx: 'strength', role: 'guard',
    ults: [
      { key: 'throw', name: tr('投掷'), desc: tr('抓起相邻的一名角色（敌我都行），扔到图图周围 {reachSq} 内任意空格；敌人落地受 {dmg} 点伤害。敌对的雨忧只会被轻轻放到图图身边，不受伤。也能抓起相邻的冰块扔出去：落在空格就变成那里的冰块；砸到人（敌我都算）扣 {iceDmg} 点，冰块碎掉。') },
      { key: 'charge', name: tr('冲撞'), desc: tr('朝 8 个方向之一冲最多 {dist} 格，撞上的第一个敌人受 {dmg} 点伤害并被推开 1 格；推不动就多受 1 点。') },
    ],
  },
  yuyou: {
    name: tr('雨忧'), full: tr('雨忧'), el: 'wood', fx: 'flight', role: 'support', fly: true,
    ults: [
      { key: 'rescue', name: tr('飞行救援'), desc: tr('飞到周围 {reachSq} 内、紧挨着队友的空格，给身边血最少的一名队友治疗 {heal} 点。') },
      { key: 'swap', name: tr('托举换位'), desc: tr('和周围 {reachSq} 内的一名队友交换位置，同时交换当前血量（各自不超过上限）——可以用自己的血换队友一命。也可以和 {reachSq} 内的冰块换位置，把冰块搬到自己原来站的格子。') },
    ],
  },
  tuotuo: {
    name: tr('驼驼'), full: tr('驼驼'), el: 'metal', fx: 'shield', role: 'defender',
    ults: [
      { key: 'shield', name: tr('守护'), desc: tr('为任意一名队友（可以是自己）加上护盾，受到的伤害减少 50%，持续 2 回合。护盾类效果不叠加。') },
      { key: 'bash', name: tr('盾击'), desc: tr('把上下左右相邻的一名敌人推开 {dist} 格，并造成 {dmg} 点伤害。') },
    ],
  },
  tubai: {
    name: tr('兔白'), full: tr('兔白'), el: 'wood', fx: 'heal', role: 'medic',
    ults: [
      { key: 'medic', name: tr('药水'), desc: tr('范围内最多 2 名队友（含自己，优先血少的）回复 {healPct} 血量，并用毒药水砸 1 名敌人：中毒 2 回合，每回合掉 1 点血、攻击力减半。点自己 = 只治疗。') },
      { key: 'tranq', name: tr('麻醉针'), desc: tr('范围内的一名敌人下一回合不能移动（还能攻击、放大招）。') },
    ],
  },
  tuhuang: {
    name: tr('兔黄'), full: tr('兔黄'), el: 'metal', fx: 'electric', role: 'caster',
    ults: [
      { key: 'chain', name: tr('闪电链'), desc: tr('击中普攻范围内一名敌人，电流沿米字方向传给所有相连的敌人，每人 {dmg} 点伤害。') },
      { key: 'magnet', name: tr('电磁吸引'), desc: tr('把米字方向直线 {range} 格内的一名敌人拉向自己 {pull} 格，造成 {dmg} 点伤害。') },
    ],
  },
  doula: {
    name: tr('哆啦'), full: tr('哆啦'), el: 'wind', fx: 'sound', role: 'sniper',
    ults: [
      { key: 'wave', name: tr('全图音波'), desc: tr('攻击全场所有敌人：基础 {dmg} 点，每远 {falloffEvery} 格少 1 点（最少 1 点）。') },
      { key: 'drum', name: tr('鼓点'), desc: tr('全场任意一名队友，本回合下一次普攻 +{bonus}。') },
    ],
  },
  ghost: {
    name: tr('幽灵学姐'), full: tr('幽灵学姐'), el: 'wind', fx: 'ghost', role: 'defender',
    ults: [
      { key: 'phase', name: tr('无形态'), desc: tr('变成没有物理形态的样子，直到她的下一回合开始：免疫普攻和投掷（魔法大招仍会命中）。') },
      { key: 'ward', name: tr('鬼的护佑'), desc: tr('周围 {reachSq} 内的一名队友，下一次受到的伤害 −{block}；没被打的话持续 2 回合。不能给站在敌方据点上的队友用。护盾类效果不叠加。') },
    ],
  },
  yolanda: {
    name: tr('尤兰达'), full: tr('尤兰达'), el: 'water', fx: 'water', role: 'guard',
    ults: [
      { key: 'jet', name: tr('水柱'), desc: tr('朝上下左右之一冲出 {range} 格水柱：穿过队友，对路线上的敌人按 {dmgs}（由近到远）造成伤害并往后推 1 格；浇灭路过的火墙；打到冰块的那一格伤害够 3 点就能冲碎。兔黄（敌我都算）站在水柱前方 {range} 格内时水柱带电，伤害 +1。') },
      { key: 'puddle', name: tr('水洼'), desc: tr('沿上下左右之一在 {range} 格里留下水洼，持续 2 回合：敌人走进水洼后，本回合就不能再移动。') },
    ],
  },
};
// 把 stats.js 的数字合进来，并把说明里的 {键名} 换成数字
(function mergeStats() {
  const fmt = (k, v, U) => k === 'reachSq' ? `${2 * U.reach + 1}×${2 * U.reach + 1}` : k === 'healPct' ? Math.round(v * 100) + '%' : Array.isArray(v) ? v.join(' / ') : v;
  for (const c in CHARS) {
    const st = STATS[c];
    if (!st) throw new Error(tr('stats.js 里缺少角色 ') + c);
    Object.assign(CHARS[c], { hp: st.hp, atk: st.atk, shape: st.shape }, st.heal ? { heal: st.heal } : {});
    CHARS[c].ults = CHARS[c].ults.map(u => {
      const U = Object.assign({}, u, st[u.key] || {});
      U.desc = u.desc.replace(/\{(\w+)\}/g, (m, k) => (k === 'reachSq' ? U.reach != null : U[k] != null) ? fmt(k, U[k], U) : m);
      return U;
    });
  }
})();
// 兼容旧字段：ult / ultName / ultDesc 指向第一个大招
for (const c in CHARS) { const u = CHARS[c].ults[0]; Object.assign(CHARS[c], { ult: u.key, ultName: u.name, ultDesc: u.desc }); }
const CODENAME = { rocio: 'CAPTAIN', xiaoxue: 'YUKIE', tutu: 'TUTU', yuyou: 'YUYOU', tuotuo: 'SATO', tubai: 'BAI', tuhuang: 'HUANG', doula: 'DOULA', ghost: 'SENPAI', yolanda: 'YOLANDA' };
const CHAR_ORDER = ['rocio', 'xiaoxue', 'tutu', 'yuyou', 'tuotuo', 'tubai', 'tuhuang', 'doula', 'ghost', 'yolanda'];

// ====================================================================
// 扩展系统：四种效果来源彼此独立，只共用同一套"效果语言"（见 rules.js → collectMods）
//   1. 角色技能  CHARS（上面）
//   2. 固有天赋  TALENTS + CHAR_TALENTS
//   3. 角色羁绊  BONDS
//   4. 天赋卡    TALENT_CARDS（预留，尚未实现装备流程）
// 效果语言：{ stat, value, cond }
//   stat:  atkAdd（普攻 +N）| atkMult（造成伤害 ×N）| dmgTakenAdd（受伤 +N）| dmgTakenMult（受伤 ×N）| forbid（禁止某动作，value=动作名）
//   cond:  { adjacentTo: 角色 } 与该角色相邻 | { target: 角色 } 目标是该角色
// ====================================================================

// 性格数据（来自原作设定，不为平衡改动）
const PERSONALITY = {
  rocio:   { tags: ['prankster'], laugh: { modern: 0.7, ancient: 0.1 } },   // 爱胡闹
  tutu:    { tags: ['prankster'], laugh: { modern: 0.7, ancient: 0.1 } },   // 常捉弄小雪
  ghost:   { tags: [], laugh: { modern: 0.7, ancient: 0.1 } },
  tubai:   { tags: [], laugh: { modern: 0.5, ancient: 0.1 } },
  xiaoxue: { tags: [], laugh: { modern: 0.5, ancient: 0.1 } },
  yuyou:   { tags: [], laugh: { modern: 0.5, ancient: 0.1 } },
  doula:   { tags: [], laugh: { modern: 0.3, ancient: 0.1 } },
  tuhuang: { tags: [], laugh: { modern: 0.3, ancient: 0.1 } },
  tuotuo:  { tags: ['old_era'], laugh: { modern: 0.1, ancient: 0.9 } },  // 来自电话手机未普及的年代：只懂远古梗
  yolanda: { tags: [], laugh: { modern: 0.5, ancient: 0.1 } },
};

const TALENTS = {
  meme: {
    name: tr('玩烂梗'),
    desc: tr('移动到敌人身边（周围 8 格）时，有几率开始玩烂梗：从 3 个梗里选一个，相邻的敌人各自按笑点判定，笑了就"笑场"——下一次受到的伤害 +1（持续到她自己的回合结束）。'),
    chance: 0.3,
    chanceByTag: { prankster: 0.45 },
    options: 3,
    laughEffect: { id: 'laugh', name: tr('笑场'), stat: 'dmgTakenAdd', value: 1, once: true, rounds: 1 },
  },
};
const CHAR_TALENTS = Object.fromEntries(CHAR_ORDER.map(c => [c, ['meme']]));   // 人人都会玩烂梗

const MEMES = [
  { id: 'jntm', text: tr('鸡你太美'), cat: 'modern' },
  { id: '114514', text: '114514', cat: 'modern' },
  { id: 'tabemasen', text: tr('日本語食べません'), cat: 'modern' },
  { id: 'fly', text: tr('中国人能飞'), cat: 'modern' },
  { id: 'feidudu', text: tr('你的胆子真是肥嘟嘟的'), cat: 'modern' },
  { id: 'shaoxin', text: tr('是贵了点，但吃了不烧心'), cat: 'modern' },
  { id: 'xinxian', text: tr('非常新鲜，非常美味'), cat: 'modern' },
  { id: 'laowu', text: tr('老吴！'), cat: 'modern' },
  { id: 'jinkela', text: tr('金坷垃'), cat: 'ancient' },
  { id: 'fuyun', text: tr('神马都是浮云'), cat: 'ancient' },
  { id: 'yuanfang', text: tr('元芳，你怎么看？'), cat: 'ancient' },
  { id: 'jiangyou', text: tr('我是来打酱油的'), cat: 'ancient' },
  { id: 'jjp', text: tr('贾君鹏，你妈妈喊你回家吃饭'), cat: 'ancient' },
  { id: 'duang', text: tr('duang~'), cat: 'ancient' },
  // 只在某个语言里出现的梗（only）：日文版多几个淫夢梗、今年的梗和老段子，英文版多一个 Skibidi
  // 选梗标准（作者定）：突然喊一句就能把人逗笑的包袱，不要只是流行语
  { id: 'yarimasu', text: 'やりますねぇ！', cat: 'modern', only: 'ja' },
  { id: 'iizo', text: 'いいゾ〜これ', cat: 'modern', only: 'ja' },
  { id: 'honmayade', text: 'ほんまやでなんでやねん知らんけど', cat: 'modern', only: 'ja' },
  { id: 'omaeha', text: 'お前はもう死んでいる', cat: 'ancient', only: 'ja' },
  { id: '5000cho', text: '5000兆円欲しい！', cat: 'ancient', only: 'ja' },
  { id: 'damedame', text: 'ダメよ〜ダメダメ', cat: 'ancient', only: 'ja' },
  { id: 'skibidi', text: 'Skibidi!', cat: 'modern', only: 'en' },
];
// 这一局能抽到的梗：通用的 + 当前语言专属的（联网时由房主抽，对方用 id 查，所以 MEMES 里的条目每种语言都保留）
const memePool = () => MEMES.filter(m => !m.only || m.only === LANG);
const MEME_CAT = { modern: tr('现代梗'), ancient: tr('远古梗') };

// 羁绊：relation = same（同队）| opposed（敌对）。lore 记录出处，数值可调，关系不可改。
const BONDS = [
  {
    id: 'tutu_yuyou_same', name: tr('黏姐姐'), chars: ['tutu', 'yuyou'], relation: 'same',
    lore: tr('图图是活泼黏姐姐的妹妹；正篇开始时两人已经自然相处。'),
    desc: tr('同队时：图图站在雨忧身边（周围 8 格），普攻 +1。'),
    effects: [{ who: 'tutu', stat: 'atkAdd', value: 1, cond: { adjacentTo: 'yuyou' } }],
  },
  {
    id: 'tutu_yuyou_opposed', name: tr('听姐姐的话'), chars: ['tutu', 'yuyou'], relation: 'opposed',
    lore: tr('图图会听雨忧的话，面对姐姐会变得乖乖的。'),
    desc: tr('敌对时：图图打雨忧伤害减半；投掷雨忧时只会轻轻放到图图身边，不受伤。'),
    effects: [
      { who: 'tutu', stat: 'atkMult', value: 0.5, cond: { target: 'yuyou' } },
      { who: 'tutu', stat: 'flag', value: 'gentleThrow', cond: { target: 'yuyou' } },
    ],
  },
];

// 天赋卡（预留）：结构同上，{ id, name, desc, effects:[...] }，将来在布阵阶段装备，对方不可见
const TALENT_CARDS = {};

const JOBS = {
  queen:  { glyph: '♛', name: tr('后'), desc: tr('八个方向都能走，最多 2 格，不能穿过棋子') },
  rook:   { glyph: '♜', name: tr('车'), desc: tr('横竖直线滑行，不能穿过棋子') },
  bishop: { glyph: '♝', name: tr('象'), desc: tr('斜线滑行，不能穿过棋子') },
  knight: { glyph: '♞', name: tr('马'), desc: tr('走"日"字，可以跳过棋子、火墙和冰块') },
  king:   { glyph: '♚', name: tr('王'), desc: tr('周围 8 格都能走，每次 1 格（只在 8×8 棋盘出现）') },
};
// 卡片、棋盘标签上那一个字：中文用「后车象马王」，日文、英文的名字放不下，换成国际象棋棋子符号
const jobMark = (j) => (JOBS[j] ? (LANG === 'zh' ? JOBS[j].name : JOBS[j].glyph) : '?');
const JOB_ORDER = ['queen', 'rook', 'bishop', 'knight'];
// 棋盘尺寸：team = 每方几人；setupX = 底线能站的列；base = 据点所在列；jobs = 职业卡组；curfewT / hardCapT = 覆盖 TUNING 里的宵禁 / 判定时间（半回合）
const BOARDS = {
  6: { team: 3, setupX: [2, 3, 4], base: 3, jobs: ['queen', 'rook', 'bishop', 'knight'], label: tr('6×6 · 3 对 3') },
  8: { team: 5, setupX: [2, 3, 4, 5, 6], base: 4, jobs: ['queen', 'rook', 'bishop', 'knight', 'king'], label: tr('8×8 · 5 对 5'),
       curfewT: 30, hardCapT: 80 },   // 宵禁从第 16 回合开始（6×6 是第 11 回合），第 41 回合按血量判
};

// 开场剧情（全身立绘）。who = CHARS 的 key；'narr' = 旁白；'all' = 大家
const STORY = [
  { who: 'ghost', text: tr('咳咳。大家好，我是幽灵学姐。今天来讲讲，这个游戏是怎么来的～') },
  { who: 'narr', text: tr('莫谷利亚的晚上。') },
  { who: 'narr', text: tr('日常脱退委员会的五个人聚在美术室。今天的活动……大家都很无聊，不知道玩什么。') },
  { who: 'rocio', text: tr('……好——无——聊——') },
  { who: 'rocio', text: tr('啊！我有个鬼点子。我们来扮演魔法少女吧！我要当火系！') },
  { who: 'tutu', text: tr('我也要我也要！我要当超级大力！') },
  { who: 'tuotuo', text: tr('（好好玩……我该当什么属性呢……）'), think: true },
  { who: 'xiaoxue', text: tr('这东西我们初等部的时候不是就玩过了吗？') },
  { who: 'tutu', text: tr('可是我还想玩！想玩好久了！！！') },
  { who: 'yuyou', text: tr('我之前是飞行魔法哦。') },
  { who: 'xiaoxue', text: tr('……服了你们。') },
  { who: 'xiaoxue', text: tr('那我是雪系。') },
  { who: 'all', text: tr('驼驼呢？驼驼想当什么？') },
  { who: 'tuotuo', text: tr('诶？！我、我……那、那就……可以守护别人的魔法！') },
  { who: 'narr', text: tr('这时，美术部的助教哆啦推门进来了。') },
  { who: 'doula', text: tr('嘿嘿……魔法少女……我也要当魔法少女……嘿嘿嘿……') },
  { who: 'tutu', text: tr('……为什么那个死宅也在这里。') },
  { who: 'doula', text: tr('这里是美术室啊！我是助教！我还教过小雪画画呢！') },
  { who: 'xiaoxue', text: tr('……不要说出来。') },
  { who: 'yuyou', text: tr('可是哆啦是男生吧？标题写的是「魔法少女」哦。') },
  { who: 'rocio', text: tr('规则是我定的。进了这个游戏，就都是魔法少女。哆啦也是。') },
  { who: 'doula', text: tr('太好了！！') },
  { who: 'tutu', text: tr('那我第一个打哆啦。') },
  { who: 'all', group: ['tutu', 'rocio', 'xiaoxue', 'yuyou'], text: tr('同意！') },
  { who: 'doula', text: tr('为什么啊——！') },
  { who: 'ghost', text: tr('好的！剧情到此结束。') },
  { who: 'ghost', text: tr('六个人凑不齐两队，所以兔白、兔黄、尤兰达是我从别的地方借来的～我自己也会上场哦。') },
  { who: 'ghost', text: tr('顺便一提，「魔法少女」是职业，不是性别哦～') },
  { who: 'ghost', text: tr('看，这就是那天晚上的过家家，被我们一点一点完善成战棋游戏的经过！') },
];

// 番外：旧校舍的约定（登录后在普通或困难难度赢过幽灵学姐就解锁）。只有幽灵学姐一个人。不解释世界真相（原作规定不能让学姐一次说清楚）
const STORY_OLDHALL = [
  { who: 'narr', text: tr('深夜。旧校舍的落地窗前，只剩下一盏灯还亮着。') },
  { who: 'ghost', text: tr('……啊，你来啦。我还以为今晚不会有人来了呢。') },
  { who: 'ghost', text: tr('你赢过我了啊。好厉害。') },
  { who: 'ghost', text: tr('其实呢，大家回宿舍以后，这里就只剩我一个了。') },
  { who: 'ghost', text: tr('新校区很亮、很热闹。可我还是比较喜欢这里——从这扇窗能看到海。') },
  { who: 'ghost', text: tr('所以……谢谢你。谢谢你一直陪我玩。') },
  { who: 'ghost', text: tr('每次有人打开这个游戏，旧校舍的这盏灯就会亮一下哦。') },
  { who: 'ghost', text: tr('下次也要来。我会把棋盘摆好，等你的～') },
  { who: 'narr', text: tr('【成就】旧校舍的约定') },
];
