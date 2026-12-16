// PROTOTYPE - NOT FOR PRODUCTION
// 人机：每一步把所有可行动作在状态副本上试一遍，按局面评分挑一个。
//   简单：一步贪心 + 很大噪声，经常走次优
//   普通：六成时间做整回合规划但评分带噪声，四成时间只看一步——会犯错，平常心玩家能赢
//   困难：残暴模式。整回合规划（更宽的束搜索）+ 四套战术随机混用，见 STRATS
//   超困难（level 'hell'，旧校舍番外之后解锁）：困难的全部本事 + 追杀——锁定一个最好杀的玩家角色盯着打，杀掉再锁下一个

// 评分权重。W0 = 简单 / 普通用的老权重；困难的每套战术在它上面改几项
const W0 = {
  kill: 16, death: 14, myHp: 1, enHp: 1.25, push: 0.45, keepAway: 0.35,
  occBase: 9, occStep: 10, invaded: 16, invadedStep: 14, chase: 2.2, chaseHit: 9, openHome: 6,
  threat: 0.6, focus: 0, healerKill: 0, reach: 0, lethal: 0, lurk: 0, prey: 0, preyDist: 0, preyHit: 0,
};
// 超困难在困难战术权重上额外加的追杀项（猎物每掉 1 点血 / 我方每靠近猎物 1 格 / 每多一个人下回合够得着猎物）
const HUNT = { prey: 1, preyDist: 0, preyHit: 2 };   // 调过：猎物权重太大会只顾追、被偷家（电脑对电脑打不过困难）；这一组盯人明显、强度和困难差不多
// 困难的四套战术。每局开打时随机抽一套，之后每个己方回合有 25% 会换；看到能秒人 / 家里没人时会临时切过去
const STRATS = {
  // 斩首：盯死一个——先秒奶妈和残血，伤害要集中，不要平摊
  assassin: { name: '斩首', W: { kill: 30, enHp: 1.6, focus: 7, healerKill: 12, lethal: 10, reach: 0.6, threat: 0.3, push: 0.3 },
    pref: ['tuhuang', 'tutu', 'rocio', 'doula', 'yolanda', 'xiaoxue', 'ghost', 'tuotuo', 'yuyou', 'tubai'] },
  // 闪电偷家：肉的冲据点连占三回合，其他人在旁边拦人、推开来救的
  rush: { name: '闪电偷家', W: { push: 0.75, occBase: 14, occStep: 16, kill: 24, enHp: 1.5, threat: 0.5, reach: 0.9, lethal: 5, focus: 3 },
    pref: ['tuotuo', 'ghost', 'xiaoxue', 'tutu', 'yolanda', 'tuhuang', 'rocio', 'yuyou', 'doula', 'tubai'] },
  // 围殴：全员压上，每回合尽量多打几下，人多欺负人少
  blitz: { name: '围殴', W: { kill: 26, enHp: 1.7, myHp: 0.8, reach: 1.4, lethal: 6, focus: 3, threat: 0.15, push: 0.7 },
    pref: ['rocio', 'yolanda', 'doula', 'tutu', 'tuhuang', 'xiaoxue', 'tuotuo', 'ghost', 'yuyou', 'tubai'] },
  // 钓鱼反打：站在你够不着的地方等你进来，进来就围死；先拿到人头就转成压上
  bait: { name: '钓鱼反打', W: { kill: 28, myHp: 1.5, enHp: 1.5, threat: 1.3, lurk: 1.2, push: 0.15, focus: 4, lethal: 8 },
    pref: ['xiaoxue', 'rocio', 'yuyou', 'tubai', 'doula', 'tuotuo', 'yolanda', 'tutu', 'tuhuang', 'ghost'] },
};
const STRAT_KEYS = Object.keys(STRATS);

const AI = {
  W0, STRATS,
  clone: (s) => JSON.parse(JSON.stringify(s)),

  // 这个单位下回合大概能打到哪些格：走一步 + 自己的攻击形状（粗略，不算火墙）
  reachSet(s, u) {
    const c = CHARS[u.char]; if (!(c.atk > 0)) return new Set();
    const out = new Set(), starts = [[u.x, u.y], ...moveCells(s, u)];
    for (const [x, y] of starts) for (const [cx, cy] of shapeCells(s, c.shape, x, y)) out.add(cx + ',' + cy);
    return out;
  },

  // 局面评分（站在 side 的角度）
  evaluate(s, side, W = W0) {
    if (s.winner != null) return s.winner === side ? 10000 : -10000;
    const o = 1 - side; let v = 0;
    const [mbx, mby] = BASE[side], [ebx, eby] = BASE[o];
    const mineAlive = s.units.filter(u => u.hp > 0 && u.side === side), enAlive = s.units.filter(u => u.hp > 0 && u.side === o);
    for (const u of s.units) {
      const mine = u.side === side;
      if (u.hp <= 0) { v += mine ? -W.death : W.kill + (CHARS[u.char].heal ? W.healerKill : 0); continue; }
      v += (mine ? W.myHp : -W.enHp) * u.hp;
      const dBase = Math.max(Math.abs(u.x - (mine ? ebx : mbx)), Math.abs(u.y - (mine ? eby : mby)));
      if (mine) {
        v -= dBase * W.push;                                           // 往敌方据点推进
        if (u.x === ebx && u.y === eby) {                              // 站上敌方据点：占得越久越值钱，但血不够扣就别去送
          const next = TUNING.OCCUPY_DMG[Math.min((u.occ || 0), TUNING.OCCUPY_DMG.length - 1)];
          v += u.hp > next ? W.occBase + (u.occ || 0) * W.occStep : -8;
        }
        if (isShielded(s, u)) v += 1.5;
        if (isPoisoned(s, u)) v -= 1;
      } else {
        v += dBase * W.keepAway;                                       // 敌人离我方据点越远越好
        if (u.x === mbx && u.y === mby) v -= W.invaded + (u.occ || 0) * W.invadedStep;
        if (isLaughing(s, u)) v += 1; if (isFrozen(s, u) || (u.frozenOn != null && u.frozenOn > s.t)) v += 2.5;
        // 集火：一个敌人掉血越多越值钱（平方），奶妈再加一点
        if (W.focus) { const lost = 1 - u.hp / u.maxHp; v += W.focus * lost * lost * (CHARS[u.char].heal ? 1.5 : 1); }
      }
    }
    // 守家：敌人站在我方据点上 → 我方单位越近越好，够得着它更好
    const invader = enAlive.find(e => e.x === mbx && e.y === mby);
    if (invader) for (const u of mineAlive) {
      v -= cheb(u, invader) * W.chase;
      if (attackTargets(s, u).some(t => t.id === invader.id)) v += W.chaseHit;
    }
    // 据点空着、敌人一两步就能到 → 有人守着更安心
    const guard = mineAlive.some(u => u.x === mbx && u.y === mby);
    const closest = Math.min(99, ...enAlive.map(e => cheb(e, { x: mbx, y: mby })));
    if (!guard && closest <= 2) v -= W.openHome;
    // 威胁：我方单位被多少敌人够得着（粗略）
    for (const u of mineAlive) {
      const threats = enAlive.filter(e => !CHARS[e.char].heal && cheb(e, u) <= 2).length;
      v -= threats * W.threat * (u.hp <= 3 ? 2 : 1);
    }
    // 超困难：盯死猎物。猎物死了给满分（否则"打残不打死"分更高，会故意不补刀）
    if (W.prey || W.preyHit || W.preyDist) {
      const id = s.aiStrat && s.aiStrat[side] && s.aiStrat[side].prey, prey = s.units.find(e => e.side === o && e.id === id);
      if (prey && prey.hp <= 0) v += W.prey * prey.maxHp + (W.preyHit + W.preyDist) * mineAlive.length;
      else if (prey) {
        v += W.prey * (prey.maxHp - prey.hp);
        for (const u of mineAlive) {
          if (W.preyDist) v -= W.preyDist * Math.max(0, cheb(u, prey) - 1);
          if (W.preyHit && this.reachSet(s, u).has(prey.x + ',' + prey.y)) v += W.preyHit;
        }
      }
    }
    // 下回合的杀伤力：我方能摸到几个敌人、能不能凑够斩杀线；钓鱼型更爱站在对方够不着、自己够得着的位置
    if (W.reach || W.lethal || W.lurk) {
      const myReach = mineAlive.map(u => ({ u, r: this.reachSet(s, u) }));
      for (const e of enAlive) {
        if (isGhost(s, e)) continue;
        const k = e.x + ',' + e.y, hitters = myReach.filter(m => m.r.has(k));
        v += W.reach * Math.min(hitters.length, 2);
        if (W.lethal && hitters.reduce((a, m) => a + CHARS[m.u.char].atk, 0) >= e.hp) v += W.lethal;
      }
      if (W.lurk) {
        const enReach = enAlive.map(e => this.reachSet(s, e));
        for (const u of mineAlive) {
          const k = u.x + ',' + u.y, exposed = enReach.filter(r => r.has(k)).length;
          v -= exposed * W.lurk;
        }
      }
    }
    return v;
  },

  candidates(s, side) {
    const out = [];
    for (const u of s.units) {
      if (u.hp <= 0 || u.side !== side || isFrozen(s, u)) continue;
      if (s.ap >= TUNING.COST_MOVE) for (const [x, y] of moveCells(s, u)) out.push({ type: 'move', uid: u.id, x, y });
      if (s.ap >= TUNING.COST_ATTACK) for (const t of attackTargets(s, u)) out.push({ type: 'attack', uid: u.id, x: t.x, y: t.y });
      if (s.ap >= TUNING.COST_ULT && ultReady(s, u)) for (const which of [0, 1]) {
        const key = ultOf(u.char, which).key;
        const opts = key === 'firewall' ? ['h', 'v'] : [undefined];
        for (const opt of opts) for (const p of ultTargets(s, u, opt, which)) {
          if (key === 'ice' && p.opt !== 'smash') continue;   // 人机只用冰块砸人，不摆冰块（摆位置的价值估不准，还会让搜索变慢）
          if (key === 'throw') { const t = unitAt(s, p.x, p.y) || { ice: true, x: p.x, y: p.y }; for (const [tx, ty] of throwDests(s, u, t)) if (!t.ice || unitAt(s, tx, ty)) out.push({ type: 'ult', uid: u.id, which, x: p.x, y: p.y, tx, ty }); }   // 冰块只考虑砸人
          else out.push({ type: 'ult', uid: u.id, which, x: p.x, y: p.y, opt: p.opt != null ? p.opt : opt });
        }
      }
    }
    return out;
  },

  // ---------- 困难：战术记忆（存在对局状态里，换局自动清空）----------
  strat(s, side) {
    s.aiStrat = s.aiStrat || {};
    if (!s.aiStrat[side]) s.aiStrat[side] = { key: STRAT_KEYS[Math.floor(Math.random() * STRAT_KEYS.length)], turn: -1 };
    return s.aiStrat[side];
  },
  // 每个己方回合开始时：25% 换一套；看到机会就临时切（家空了 → 偷家；有人残血够得着 → 斩首；先拿到人头的钓鱼 → 压上）
  retarget(s, side) {
    const st = this.strat(s, side);
    if (st.turn === s.t) return st;
    st.turn = s.t;
    const o = 1 - side, [ebx, eby] = BASE[o];
    const mine = s.units.filter(u => u.hp > 0 && u.side === side), en = s.units.filter(u => u.hp > 0 && u.side === o);
    const homeOpen = !en.some(e => e.x === ebx && e.y === eby) && mine.some(u => cheb(u, { x: ebx, y: eby }) <= 2 && u.hp > TUNING.OCCUPY_DMG[0] + 3)
      && Math.min(99, ...en.map(e => cheb(e, { x: ebx, y: eby }))) >= 2;
    const weak = en.some(e => e.hp <= 4 && mine.some(u => this.reachSet(s, u).has(e.x + ',' + e.y)));
    const enDead = s.units.some(u => u.side === o && u.hp <= 0);
    if (weak) st.key = 'assassin';
    else if (homeOpen && Math.random() < 0.7) st.key = 'rush';
    else if (st.key === 'bait' && (enDead || s.t >= 10)) st.key = 'blitz';
    else if (Math.random() < 0.25) st.key = STRAT_KEYS[Math.floor(Math.random() * STRAT_KEYS.length)];
    return st;
  },
  weights(key) { return { ...W0, ...STRATS[key].W }; },
  // 超困难：选猎物——几下能打死（血 ÷ 下回合够得着它的总攻击力）最少的，奶妈优先；锁定后不换，直到它死
  hunt(s, side) {
    const st = this.strat(s, side), o = 1 - side;
    const en = s.units.filter(u => u.hp > 0 && u.side === o && !isGhost(s, u));
    if (en.some(e => e.id === st.prey)) return st;
    const mine = s.units.filter(u => u.hp > 0 && u.side === side).map(u => ({ u, r: this.reachSet(s, u) }));
    const cost = (e) => {
      const dmg = mine.filter(m => m.r.has(e.x + ',' + e.y)).reduce((a, m) => a + CHARS[m.u.char].atk, 0);
      return e.hp / Math.max(1, dmg) + Math.min(9, ...mine.map(m => cheb(m.u, e))) * 0.6 - (CHARS[e.char].heal ? 1.5 : 0);
    };
    en.sort((p, q) => cost(p) - cost(q));
    st.prey = en.length ? en[0].id : null;
    return st;
  },

  // 决定下一步：返回动作，或 { type: 'endTurn' }
  turnStep(s, side, level) {
    if (s.pending && s.pending.type === 'meme' && s.pending.side === side) return { type: 'meme', pick: this.bestMeme(s, level) };
    if (level === 'hell') { const st = this.retarget(s, side); this.hunt(s, side); return this.planTurn(s, side, 12, 0, { ...this.weights(st.key), ...HUNT }); }
    if (level === 'hard') { const st = this.retarget(s, side); return this.planTurn(s, side, 10, 0, this.weights(st.key)); }
    if (level === 'hardOld') return this.planTurn(s, side);   // 旧困难，只给平衡测试用
    if (level === 'normal' && Math.random() < 0.6) return this.planTurn(s, side, 4, 4);
    const base = this.evaluate(s, side), saveRand = rand;
    rand = () => 0.99;                                    // 模拟时不触发烂梗等随机事件
    let best = { a: { type: 'endTurn' }, v: base + 0.2 }, scored = [];
    try {
      for (const a of this.candidates(s, side)) {
        const c = this.clone(s);
        if (applyAction(c, side, a)) continue;
        let v = this.evaluate(c, side);
        if (a.type === 'ult') v -= 0.8;                      // 大招有冷却成本
        if (a.type === 'move') v -= 0.15;
        scored.push({ a, v });
      }
    } finally { rand = saveRand; }
    scored.push(best);
    if (level === 'easy') {
      scored.forEach(e => { e.v += (Math.random() - 0.5) * 9; });
      if (Math.random() < 0.25) scored.forEach(e => { if (e.a.type === 'endTurn') e.v += 4; });
    }
    scored.sort((p, q) => q.v - p.v);
    return scored[0].a;
  },

  // 整回合规划（束搜索）：把本回合的 AP 用法当成一条路线来比较，返回路线的第一步
  planTurn(s, side, beam = 6, noise = 0, W = W0) {
    const saveRand = rand; rand = () => 0.99;
    const lite = (st) => { const c = JSON.parse(JSON.stringify({ ...st, log: [], fx: [] })); return c; };
    try {
      let frontier = [{ st: lite(s), first: null, v: this.evaluate(s, side, W) + 0.2 }];
      let best = frontier[0];
      for (let depth = 0; depth < TUNING.AP_PER_TURN; depth++) {
        const next = [];
        for (const node of frontier) {
          if (node.st.phase !== 'battle' || node.st.turn !== side) continue;
          for (const a of this.candidates(node.st, side)) {
            const c = lite(node.st);
            if (applyAction(c, side, a)) continue;
            let v = this.evaluate(c, side, W) - (a.type === 'ult' ? 0.8 : 0) - (a.type === 'move' ? 0.15 : 0) * (depth + 1) + (Math.random() - 0.5) * noise;
            next.push({ st: c, first: node.first || a, v });
          }
        }
        if (!next.length) break;
        next.sort((p, q) => q.v - p.v);
        frontier = next.slice(0, beam);
        if (frontier[0].v > best.v) best = frontier[0];
      }
      return best.first || { type: 'endTurn' };
    } finally { rand = saveRand; }
  },

  bestMeme(s, level) {
    const p = s.pending;
    if (level === 'easy') return p.options[Math.floor(Math.random() * p.options.length)];
    const targets = p.targets.map(id => s.units.find(u => u.id === id));
    let best = p.options[0], bv = -1;
    for (const id of p.options) {
      const m = MEMES.find(x => x.id === id);
      const v = targets.reduce((a, t) => a + laughChance(t.char, m.cat), 0);
      if (v > bv) { bv = v; best = id; }
    }
    return best;
  },

  pick(s, side, level) {
    const taken = (c) => s.picks[0].includes(c) || s.picks[1].includes(c);
    const free = CHAR_ORDER.filter(c => !taken(c));
    // 官方角色被拿光了（只剩玩家的自制角色）：从这局的角色池里随便挑一个，不会卡住
    if (!free.length) { const rest = (s.pool || []).filter(c => !taken(c)); return rest[Math.floor(Math.random() * rest.length)]; }
    if (level === 'easy' || (level === 'normal' && Math.random() < 0.5)) return free[Math.floor(Math.random() * free.length)];
    // 困难：按这局抽到的战术挑人，前三名里随机一个，每局阵容都不一样
    const pref = level === 'hard' || level === 'hell' ? STRATS[this.strat(s, side).key].pref
      : ['tutu', 'yolanda', 'rocio', 'tuhuang', 'doula', 'xiaoxue', 'tuotuo', 'ghost', 'yuyou', 'tubai'];
    const mine = s.picks[side];
    // 有图图就优先拿雨忧（黏姐姐）；对面有雨忧就别拿图图（听姐姐的话）
    if (mine.includes('tutu') && free.includes('yuyou') && Math.random() < 0.6) return 'yuyou';
    const enemy = s.picks[1 - side];
    const ranked = pref.filter(c => free.includes(c) && !(c === 'tutu' && enemy.includes('yuyou')));
    if ((level === 'hard' || level === 'hell') && ranked.length) return ranked[Math.floor(Math.random() * Math.min(3, ranked.length))];
    return ranked[0] || free[0];
  },

  setup(s, side, level) {
    const a = randomSetup(s, side);
    if (level !== 'hard' && level !== 'hardOld' && level !== 'hell') return a;
    const key = level === 'hard' || level === 'hell' ? this.strat(s, side).key : 'old';
    const picks = [...s.picks[side]].sort((p, q) => CHARS[q].hp - CHARS[p].hp);
    const jobs = {}, place = {};
    const xs = SETUP_X.filter(x => x !== BASE[side][0]);
    if (picks.length !== 3) {
      // 8×8（5 人）：最肉的拿后守据点；压上型把车给第二肉的，其余职业随机分
      const rest = JOB_DECK.filter(j => j !== 'queen').sort(() => Math.random() - .5);
      if (key === 'rush' || key === 'blitz') { rest.splice(rest.indexOf('rook'), 1); rest.unshift('rook'); }
      const spots = [...xs].sort(() => Math.random() - .5);
      jobs[picks[0]] = 'queen'; place[picks[0]] = BASE[side][0];
      picks.slice(1).forEach((c, i) => { jobs[c] = rest[i]; place[c] = spots[i]; });
      return { type: 'setup', jobs, place };
    }
    if (key === 'rush' || key === 'blitz') {
      // 压上型：最肉的拿车冲锋，次肉的守家拿后，最脆的拿马绕后
      jobs[picks[0]] = 'rook'; place[picks[0]] = xs[0];
      jobs[picks[1]] = 'queen'; place[picks[1]] = BASE[side][0];
      jobs[picks[2]] = 'knight'; place[picks[2]] = xs[1];
    } else {
      // 默认 / 斩首 / 钓鱼：血最厚的守据点（后），射程远的拿车
      jobs[picks[0]] = 'queen'; place[picks[0]] = BASE[side][0];
      picks.slice(1).forEach((c, i) => { jobs[c] = i === 0 ? (key === 'assassin' ? 'knight' : 'rook') : (key === 'assassin' ? 'rook' : 'knight'); place[c] = xs[i]; });
    }
    if (Math.random() < 0.5) { const [c1, c2] = picks.filter(c => place[c] !== BASE[side][0]); [place[c1], place[c2]] = [place[c2], place[c1]]; }
    return { type: 'setup', jobs, place };
  },
};
