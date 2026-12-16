// PROTOTYPE - NOT FOR PRODUCTION
// 角色数值表：以后调平衡只改这个文件。
//   hp = 血量   atk = 普攻伤害   heal = 普攻治疗量（只有兔白）   shape = 普攻范围（名字见 data.js → SHAPE_NAMES）
//   每个大招一行，键名就是大招的 key。大招说明（data.js）里写的 {dmg}、{reach} 之类会自动换成这里的数字，
//   所以改了数字，游戏里的说明也会跟着变。
//   reach = 周围几格（2 = 5×5）  dmg = 伤害  dmgs = 由近到远的伤害  range = 直线几格  dist = 冲 / 推几格
//   heal = 治疗量  healPct = 按最大血量的百分比治疗  block = 减伤  bonus = 加攻  count = 数量  len = 长度

const STATS = {
  rocio: {
    hp: 15, atk: 3, shape: 'cross12',
    firewall: { len: 3, reach: 2 },
    blast: { dmg: 2 },
  },
  xiaoxue: {
    hp: 18, atk: 3, shape: 'diag12',
    freeze: {},
    ice: { reach: 2, count: 3, dmg: 2, hp: 3 },   // 一共 3 块冰，每块放下当障碍或砸人 2 点（3 块全砸 = 6）；reach 2 = 放和砸都在周围两圈 5×5（v4.0：她是远程，原来 1 = 3×3 太近；模拟胜率 50% → 53%）；hp = 冰块耐久：一下打出 ≥ 3 点就碎
  },
  tutu: {
    hp: 16, atk: 3, shape: 'ring1',
    throw: { reach: 2, dmg: 2, iceDmg: 3 },   // iceDmg = 扔冰块砸到人：(小雪冰块 2 + 投掷 2) × 2/3 ≈ 3，正好等于冰块耐久，所以砸中就碎
    charge: { dist: 2, dmg: 3 },
  },
  yuyou: {   // v4.0 木克土和风，变强了：血 16 → 14
    hp: 14, atk: 3, shape: 'ring1',
    rescue: { reach: 2, heal: 4 },
    swap: { reach: 2 },
  },
  tuotuo: {
    hp: 17, atk: 3, shape: 'cross1',
    shield: {},
    bash: { dist: 2, dmg: 3 },
  },
  tubai: {
    hp: 12, atk: 0, heal: 3, shape: 'sq2',
    medic: { healPct: 0.4 },
    tranq: {},
  },
  tuhuang: {   // v4.0 金被火和风克：血 12 → 14
    hp: 14, atk: 3, shape: 'star12',
    chain: { dmg: 2 },
    magnet: { range: 3, pull: 2, dmg: 1 },
  },
  doula: {
    hp: 15, atk: 2, shape: 'cross23',
    wave: { dmg: 3, falloffEvery: 2 },
    drum: { bonus: 2 },
  },
  ghost: {   // v4.0 风克水和金，变强了：血 18 → 16
    hp: 16, atk: 3, shape: 'ring1',
    phase: {},
    ward: { reach: 2, block: 3 },
  },
  yolanda: {   // v4.0 水被土和风克：血 15 → 17
    hp: 17, atk: 3, shape: 'ring1',
    jet: { range: 3, dmgs: [4, 3, 2] },
    puddle: { range: 3 },
  },
};
