// PROTOTYPE - NOT FOR PRODUCTION
// v2 主程序：菜单 / 剧情 / 大厅 / 3D 对局界面 / 人机 / 教程 / 联网

const $ = (id) => document.getElementById(id);
const IMG = { head: {}, full: {} };
let role = null;          // 'ai' | 'local' | 'tutorial' | 'host' | 'guest'
let aiLevel = 'normal';
let peer = null, conn = null;
let S = null;             // 权威状态（非 guest）
let V = null;             // 当前显示的视图
let lastFx = -1, lastAction = null;
const ui = {
  sel: null, mode: null, wallOpt: 'h', hover: null, draftSel: null,
  setup: { jobs: {}, place: {} }, setupChar: null, pickJob: null,
  justDragged: null, wallHoldUntil: 0, popupFor: null, sheetFor: null, t: null,
};

// ---------- 选棋盘：点了人机 / 同屏 / 创建房间之后弹出"3 对 3 还是 5 对 5" ----------
let boardSize = 6;        // 这一局（或我开的房间）用的棋盘
function askSize(then) {
  const box = $('sizePick');
  box.classList.add('on');
  box.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { box.classList.remove('on'); Sfx.play('select'); boardSize = +b.dataset.n; then(boardSize); });
  $('sizeCancel').onclick = () => box.classList.remove('on');
}
// 跟着当前对局的棋盘尺寸走（联网时以房主为准）
function syncBoardSize(v) {
  const n = v && v.size === 8 ? 8 : 6;
  if (n !== N) setBoard(n);
  document.body.classList.toggle('team5', TEAM_N === 5);   // 5 对 5：竖屏卡片 / 职业卡缩小
  if (Board3D.ready && Board3D.N !== n) Board3D.setSize(n);
}

// ---------- 更新公告 ----------
function openUpdates() {
  show('updates');
  $('updList').innerHTML = UPDATES.map(u => `<article class="upd panel"><div class="tape"></div>
    <div class="when mono">${u.when} · ${u.ver}</div><h3>${u.title}</h3>
    <ul>${u.items.map(t => `<li>${t}</li>`).join('')}</ul></article>`).join('');
  $('updList').scrollTop = 0;
}

// ---------- 启动 ----------
let loadDone = 0;
function loadImages() {
  const ps = [];
  for (const c of CHAR_ORDER) for (const k of ['head', 'full']) {
    const im = new Image(); im.src = `portraits/${c}${k === 'head' ? '_head' : ''}.png`;
    IMG[k][c] = im; ps.push(new Promise(r => { im.onload = im.onerror = () => { loadDone++; const b = document.getElementById('loadBar'); if (b) b.style.width = (10 + loadDone / (CHAR_ORDER.length * 2) * 85) + '%'; r(); }; }));
  }
  return Promise.all(ps);
}
function show(id) {
  document.querySelectorAll('.screen').forEach(e => e.classList.toggle('on', e.id === id));
  if (id === 'lobby') { Lobby.onChange = renderRoomList; Lobby.start(); renderRoomList(); }
  if (id === 'game') Board3D.resize();
  if (id === 'menu' && typeof refreshSchoolBtn === 'function') refreshSchoolBtn();
}
function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 2000); }
const face = (c) => `background-image:url(${IMG.full[c].src})`;
// 居中大头 + 属性色光晕（选人卡 / 敌方小卡用）
const headFace = (c) => `background-image:url(${IMG.head[c].src}), radial-gradient(circle at 50% 38%, ${ELEMENTS[CHARS[c].el].color}88, transparent 62%)`;
const elBadge = (c) => `<span class="badge" style="background:${ELEMENTS[CHARS[c].el].color}">${ELEMENTS[CHARS[c].el].name}</span>`;
// 职业 + 近战 / 远程（卡片左上角、详情页标题旁）
const roleOf = (c) => ROLES[CHARS[c].role] || ROLES.guard;
const reachName = (c) => isRanged(c) ? tr('远程') : tr('近战');
const roleBadge = (c) => `<span class="badge rolebadge" style="background:${roleOf(c).color}">${roleOf(c).name}<small>${reachName(c)}</small></span>`;

// 撕纸外观：生成几种歪扭的撕痕形状 + 纸张纹理，挂到 CSS 变量上（所有面板 / 按钮 / 卡片共用）
function applyTornStyle() {
  const root = document.documentElement.style;
  root.setProperty('--cut', tornWobble(rng(11), 1.6, 2));
  root.setProperty('--cut-b', tornWobble(rng(23), 2.2, 2.5));
  root.setProperty('--cut-c', tornWobble(rng(37), 2.2, 2.5));
  root.setProperty('--cut-d', tornWobble(rng(41), 2.2, 2.5));
  root.setProperty('--cut-s', tornWobble(rng(5), 4.5, 4));
  root.setProperty('--cut-s2', tornWobble(rng(9), 4.5, 4));
  root.setProperty('--paper-dark', `url(${paperTexture('#181b21', 3)})`);
  root.setProperty('--paper-dark2', `url(${paperTexture('#272b34', 7)})`);
  root.setProperty('--paper-light', `url(${paperTexture('#ece3cd', 13)})`);
}
window.addEventListener('load', async () => {
  applyTornStyle();
  await loadImages();
  // 加载画面收尾：3D 引擎没加载出来就说明原因，而不是停在黑屏
  if (!window.THREE) {
    clearInterval(window.__loadTick);
    $('loadMsg').textContent = tr('3D 引擎没加载出来');
    $('loadErr').innerHTML = tr('可能是网络不稳定。<br><button class="btn accent" onclick="location.reload()">刷新重试</button>');
    return;
  }
  $('loadBar').style.width = '100%';
  setTimeout(() => { clearInterval(window.__loadTick); $('loading').classList.add('done'); }, 350);
  startMenuRotation();
  $('mTut').onclick = () => Tutorial.openMenu();   // 第一次直接开第 1 课，学过了出课程表
  $('mAiEasy').onclick = () => askSize(() => startMode('ai', 'easy'));
  $('mAiNormal').onclick = () => askSize(() => startMode('ai', 'normal'));
  $('mAiHard').onclick = () => askSize(() => startMode('ai', 'hard'));
  $('mAiHell').onclick = () => askSize(() => startMode('ai', 'hell'));   // 超困难：看过旧校舍番外（有 oldhall 成就）才显示
  $('mLocal').onclick = () => askSize(() => startMode('local'));
  $('mLobby').onclick = () => show('lobby');
  $('mStory').onclick = () => startStory();
  $('mSchool').onclick = () => SchoolUI.open();
  refreshSchoolBtn();
  $('mColl').onclick = openCollection;
  $('mNews').onclick = openUpdates;
  $('updBack').onclick = () => show('menu');
  $('collBack').onclick = () => show('menu');
  $('btnBack').onclick = () => show('menu');
  $('skipStory').onclick = (e) => { e.stopPropagation(); leaveStory(); };
  $('story').onclick = nextStory;
  $('btnHost').onclick = () => { if (role === 'host' && peer && !peer.destroyed) { toast(tr('你已经开了一个房间')); return; } askSize(hostRoom); };
  $('btnJoin').onclick = () => joinRoom();
  const SPK_ON = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8c1.5 1.2 1.5 6.8 0 8M18.5 5.5c3 2.5 3 10.5 0 13" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>', SPK_OFF = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  $('muteBtn').innerHTML = Sfx.muted ? SPK_OFF : SPK_ON;
  $('muteBtn').onclick = () => { $('muteBtn').innerHTML = Sfx.toggle() ? SPK_OFF : SPK_ON; };
  $('menuBtn').onclick = () => { if (confirm(tr('退出当前对局，回到主菜单？'))) location.href = location.pathname; };
  $('btnHome').onclick = () => { location.href = location.pathname; };
  $('btnAgain').onclick = playAgain;
  $('btnRoll').onclick = () => act({ type: 'roll' });
  $('pauseBtn').onclick = () => act({ type: online() ? 'pauseReq' : 'pauseNow' });
  $('btnResume').onclick = () => act({ type: 'resume' });
  $('btnPauseQuit').onclick = () => act({ type: 'pauseQuit' });
  $('btnPauseHome').onclick = () => { if (confirm(tr('回到主菜单？这局会结束。'))) location.href = location.pathname; };
  $('draftPick').onclick = () => { if (ui.draftSel) act({ type: 'pick', char: ui.draftSel }); };
  $('draftInfo').onclick = () => ui.draftSel && openSheet({ char: ui.draftSel });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#popup') && !e.target.closest('#stage') && !e.target.closest('#hudTR')) closePopup();
    if (!e.target.closest('#sheet') && !e.target.closest('.ibtn') && !e.target.closest('#draftInfo')) closeSheet();
  });
  setupBoardInput();
  setInterval(hostTick, 250);
  const q = new URLSearchParams(location.search), room = (q.get('room') || '').toUpperCase();
  if (!TAPTAP && /^[A-Z0-9]{4}$/.test(room)) { show('lobby'); $('joinCode').value = room; joinRoom(); }
  else if (q.get('mode')) startMode(q.get('mode'), q.get('level') || 'normal');
  // 预览番外（不用真的打赢人机）：网址后面加 ?preview=oldhall——先弹成就窗，点「去旧校舍看看」进番外；不会记成就
  else if (q.get('preview') === 'oldhall') { show('menu'); setTimeout(() => showAchievements(['hard', 'oldhall']), 300); }
  else show('menu');
});

function ensureBoard() {
  if (Board3D.ready) return true;
  if (!Board3D.init($('stage'))) { toast(tr('3D 引擎没加载出来（网络问题？）')); return false; }
  Board3D.onFrame = onFrame;
  return true;
}
function startMode(mode, level) {
  role = mode; aiLevel = level || 'normal';
  show('game');
  if (!ensureBoard()) return;
  resetUi();
  if (mode === 'tutorial') { S = Tutorial.makeState(level); rand = () => 0.99; Tutorial.start(); }
  else { Tutorial.stop(); rand = () => Math.random(); S = newGame(boardSize); addCustomPool(S); }
  broadcast();
}
// 登录学生的自制角色只在人机 / 同屏对战里出现
function addCustomPool(s) {
  if (role !== 'ai' && role !== 'local') return;
  const extra = Workshop.registerAll(); if (extra.length) s.pool = [...CHAR_ORDER, ...extra];
}
let tutNext = null;   // 教程：结算画面的按钮去哪（下一课 / 和幽灵学姐玩）
function playAgain() {
  if (role === 'guest') { conn && conn.send({ t: 'restart' }); return; }
  if (role === 'tutorial') { (tutNext || (() => startMode('ai', 'easy')))(); return; }
  resetUi(); S = newGame(S.size); addCustomPool(S); broadcast();
}
function resetUi() {
  Object.assign(ui, { icePicks: [], sel: null, mode: null, wallOpt: 'h', hover: null, draftSel: null, setup: { jobs: {}, place: {} }, setupChar: null, pickJob: null, justDragged: null, popupFor: null, t: null });
  lastFx = -1; lastPhase = null; lastTurnKey = null;
  $('resultPanel').classList.remove('on');
  $('tags').innerHTML = ''; tagEls = {};
  if (Board3D.ready) { for (const id in Board3D.units) Board3D.removeUnit(id); Board3D.syncWalls([]); }
}

// ---------- 分层角色卡：白色单词卡 / 彩纸 / 透明半身立绘 / 便条 / 回形针职业卡 ----------
const CLIP_SVG = '<svg class="clip" viewBox="0 0 12 30"><path d="M3.5 9 V24 a2.5 2.5 0 0 0 5 0 V5 a3.5 3.5 0 0 0 -7 0 V22" fill="none" stroke="#8d96a3" stroke-width="1.8" stroke-linecap="round"/></svg>';
function cardLayers(c, job, showEmptyJob) {
  const d = CHARS[c];
  const jobHtml = job && JOBS[job] ? `<div class="jobslot"><div class="jobpaper">${jobMark(job)}</div>${CLIP_SVG}</div>`
    : job === '?' ? tr(`<div class="jobslot"><div class="jobpaper">？</div>{0}</div>`, [CLIP_SVG])
    : showEmptyJob ? tr(`<div class="jobslot empty"><div class="jobpaper">职业</div></div>`) : '';
  return `<i class="hole"></i><div class="deco"></div><div class="deco2"></div><div class="face" style="${face(c)}"></div>${jobHtml}
    <div class="el" style="background:${ELEMENTS[d.el].color}">${ELEMENTS[d.el].name}</div>
    <div class="role" style="background:${roleOf(c).color}">${roleOf(c).name}<small>${reachName(c)}</small></div>`;
}
function noteHtml(c, hp, max) {
  const d = CHARS[c], f = hp / max;
  return tr(`<div class="note"><div class="nm">{0}</div>
    <div class="bar"><i style="width:{1}%;background:{2}"></i></div>
    <div class="ln">血 {3}/{4} · {5}</div><div class="ult">{6}</div></div>`, [d.name, Math.max(0, f * 100), f > .5 ? '#3f9a4a' : f > .25 ? '#d08a1a' : '#c8362a', hp, max, d.heal ? tr('疗') + d.heal : tr('攻') + d.atk, d.ults.map(x => x.name).join(' / ')]);
}

// ---------- 角色卡牌收藏 ----------
function openCollection() {
  show('collection');
  const grid = $('collGrid'); grid.innerHTML = '';
  for (const c of CHAR_ORDER) {
    const d = CHARS[c], el = document.createElement('div');
    el.className = 'dcard';
    el.style.setProperty('--elc', ELEMENTS[d.el].color);
    el.innerHTML = cardLayers(c) + noteHtml(c, d.hp, d.hp);
    el.onclick = () => { Sfx.play('select'); openSheet({ char: c }); };
    grid.appendChild(el);
  }
}
// 数值条：血量 / 攻击或治疗 / 攻击范围 / 属性相克
function statBars(c) {
  const d = CHARS[c], reach = Math.max(...shapeCells(null, d.shape, 3, 3, false).map(([x, y]) => Math.max(Math.abs(x - 3), Math.abs(y - 3))));
  const cells = shapeCells(null, d.shape, 3, 3, false).length;
  const row = (k, v, max, txt) => `<span>${k}</span><span class="bar"><i style="width:${Math.min(100, v / max * 100)}%"></i></span><span class="v">${txt ?? v}</span>`;
  return `<div class="statbars">${row(tr('血量'), d.hp, 20)}${d.heal ? row(tr('治疗'), d.heal, 5) : row(tr('攻击'), d.atk, 4)}${row(tr('射程'), reach, 3)}${row(tr('覆盖格'), cells, 24)}</div>`;
}

// ---------- 主菜单：全员的头从撕纸圆盘边缘探出来，围成一圈慢慢转 ----------
function buildMenuRing() {
  const ring = $('menuRing'), heads = CHAR_ORDER.map((c, i) => {
    const a = i / CHAR_ORDER.length * 360;
    return `<div class="rh" style="--a:${a}deg"><img src="${IMG.head[c].src}" alt="${CHARS[c].name}" style="animation-delay:${(i * 0.37) % 2.6}s"></div>`;
  }).join('');
  ring.innerHTML = tr(`<div class="heads">{0}</div><div class="disc"><span>MOGURIYA</span><b>全员到齐</b></div>`, [heads]);
  // 偶尔有人特别用力地探头
  setInterval(() => {
    const imgs = ring.querySelectorAll('.rh img'), el = imgs[Math.floor(Math.random() * imgs.length)];
    if (!el || !$('menu').classList.contains('on')) return;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }, 1300);
}
// （旧）主菜单：所有角色轮流登场（每次 3 位，手机竖屏 2 位）——保留备用
let menuOrder = [], menuPos = 0;
function startMenuRotation() {
  menuOrder = [...CHAR_ORDER].sort(() => Math.random() - .5);
  const showGroup = () => {
    const n = innerWidth < innerHeight && innerWidth < 760 ? 2 : 3, box = $('menuArt');
    const group = Array.from({ length: n }, (_, i) => menuOrder[(menuPos + i) % menuOrder.length]);
    menuPos = (menuPos + n) % menuOrder.length;
    const old = [...box.children];
    old.forEach(img => img.classList.add('out'));
    setTimeout(() => {
      box.innerHTML = group.map((c, i) => `<img class="in" style="animation-delay:${i * 120}ms" src="${IMG.full[c].src}" alt="${CHARS[c].name}">`).join('');
    }, old.length ? 380 : 0);
  };
  showGroup();
  setInterval(() => { if ($('menu').classList.contains('on')) showGroup(); }, 4200);
}

// ---------- 剧情（沿用第一版）----------
let storyIdx = 0, storyLines = STORY, storyLabel = tr('新校区 · 美术室'), storyBack = 'menu';
// lines：剧本（默认开场剧情）；label：背景上写的地点；back：看完回到哪（'menu' | 'school'）
function startStory(lines = STORY, label = tr('新校区 · 美术室'), back = 'menu') {
  storyLines = Array.isArray(lines) ? lines : STORY; storyLabel = typeof label === 'string' ? label : tr('新校区 · 美术室'); storyBack = back;
  storyIdx = 0; show('story'); drawStoryBg(); renderStory();
}
function leaveStory() { clearInterval(storyTyping); storyTyping = null; if (storyBack === 'school') SchoolUI.open('profile'); else show('menu'); }
function nextStory() {
  if (storyTyping) { finishStoryLine(); return; }      // 还在打字：先把这句显示完
  storyIdx++; if (storyIdx >= storyLines.length) { leaveStory(); return; } renderStory();
}
let storyTyping = null;
function finishStoryLine() { clearInterval(storyTyping); storyTyping = null; $('storyText').textContent = storyLines[storyIdx].text; $('storyHint').style.visibility = 'visible'; }
function renderStory() {
  const line = storyLines[storyIdx], box = $('storyChars');
  let who = [];
  box.classList.remove('group');
  if (line.who === 'all') { who = line.group || ['rocio', 'xiaoxue', 'tutu', 'yuyou']; box.classList.add('group'); }
  else if (line.who !== 'narr') who = [line.who];
  box.innerHTML = who.map(c => `<img src="${IMG.full[c].src}">`).join('');
  $('storyName').textContent = line.who === 'narr' ? '' : line.who === 'all' ? tr('大家') : CHARS[line.who].full;
  $('storyName').style.display = line.who === 'narr' ? 'none' : '';
  const tx = $('storyText'); tx.textContent = ''; tx.style.color = line.think ? '#9aa1ad' : ''; tx.style.fontStyle = line.think ? 'italic' : '';
  // 逐字打出 + 每个角色自己的电子"嘟嘟"语音
  const chars = [...line.text], voices = line.who === 'all' ? (line.group || ['rocio', 'xiaoxue', 'tutu', 'yuyou']) : [line.who];
  let i = 0; clearInterval(storyTyping); $('storyHint').style.visibility = 'hidden';
  storyTyping = setInterval(() => {
    tx.textContent += chars[i];
    Sfx.voice(voices[i % voices.length], chars[i]);
    if (++i >= chars.length) finishStoryLine();
  }, 42);
}
function drawStoryBg() {
  const c = $('storyBg'); c.width = innerWidth; c.height = innerHeight;
  const g = c.getContext('2d'), R = rng(42), W = c.width, H = c.height;
  g.fillStyle = '#f4ecd8'; g.fillRect(0, 0, W, H);
  const wx = W * .58, wy = H * .08, ww = W * .34, wh = H * .42;
  hatch(g, (p) => p.rect(wx, wy, ww, wh), '#3b4f7a', R, 4, -.9, .55, 1.6, [wx, wy, ww, wh]);
  hatch(g, (p) => p.rect(wx, wy, ww, wh), '#24324f', R, 7, .5, .35, 1.4, [wx, wy, ww, wh]);
  const mp = circlePts(wx + ww * .72, wy + wh * .3, Math.min(ww, wh) * .12, R, 1);
  hatch(g, polyPath(mp), '#fff3b0', R, 2.5, -.8, .95, 2); pline(g, mp, '#d8c36a', 2, R, 2, 1, true);
  prect(g, wx, wy, ww, wh, '#5b4a35', 3, R, 2, 1.5);
  pline(g, [[wx + ww / 2, wy], [wx + ww / 2, wy + wh]], '#5b4a35', 3, R); pline(g, [[wx, wy + wh / 2], [wx + ww, wy + wh / 2]], '#5b4a35', 3, R);
  const ex = W * .12, ey = H * .2;
  pline(g, [[ex, ey + H * .5], [ex + W * .08, ey]], '#7a5a3a', 3, R); pline(g, [[ex + W * .16, ey + H * .5], [ex + W * .08, ey]], '#7a5a3a', 3, R);
  prect(g, ex + W * .02, ey + H * .08, W * .12, H * .2, '#7a5a3a', 2, R);
  pcircle(g, ex + W * .07, ey + H * .17, H * .05, '#e2582c', 2, R); pcircle(g, ex + W * .1, ey + H * .2, H * .035, '#6fb6e6', 2, R);
  pline(g, [[0, H * .78], [W, H * .74]], '#8a7356', 2, R, 2, 2);
  scribbleText(g, storyLabel, W * .22, H * .1, 34, '#7a5a3a', -.06);
  if (storyLabel.startsWith(tr('旧校舍'))) {
    // 旧校舍：深夜，只剩一盏灯——整体压暗成蓝色，灯下一圈暖光
    g.fillStyle = 'rgba(18,26,48,.62)'; g.fillRect(0, 0, W, H);
    const lg = g.createRadialGradient(W * .5, H * .1, 10, W * .5, H * .35, H * .55); lg.addColorStop(0, 'rgba(255,226,150,.55)'); lg.addColorStop(1, 'rgba(255,226,150,0)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    pline(g, [[W * .5, 0], [W * .5, H * .08]], '#d8c36a', 2, R); pcircle(g, W * .5, H * .1, H * .025, '#ffe9a0', 3, R);
  }
}

// ---------- 联网（沿用并接入新界面）----------
const PREFIX = 'mogulia-chess-';
function code4() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 4 }, () => a[Math.floor(Math.random() * a.length)]).join(''); }
function needPeer() { if (!window.Peer) { $('netMsg').textContent = tr('PeerJS 没加载出来（可能是网络问题）。可以先和幽灵学姐玩。'); return false; } return true; }
function hostRoom() {
  if (!needPeer()) return;
  if (role === 'host' && peer && !peer.destroyed) { toast(tr('你已经开了一个房间')); return; }
  if (peer) try { peer.destroy(); } catch (e) { /* ignore */ }
  conn = null;
  const code = code4(), roomPw = $('roomPw').value.trim();
  const announce = (status) => Lobby.setRoom({ code, locked: !!roomPw, status, size: boardSize });
  role = 'host'; $('hostInfo').style.display = ''; $('roomCode').textContent = '…';
  peer = new Peer(PREFIX + code);
  peer.on('open', () => {
    $('roomCode').innerHTML = code + (roomPw ? tr(' <span class="chip lock">锁</span>') : '');
    announce('waiting');
    const url = location.origin + location.pathname + '?room=' + code;
    $('inviteUrl').value = url; $('inviteUrl').style.display = '';
    $('btnInvite').disabled = false;
    $('btnInvite').onclick = async () => {
      try { await navigator.clipboard.writeText(url); toast(tr('邀请链接已复制，发给朋友吧！')); }
      catch (e) { $('inviteUrl').select(); toast(tr('请手动复制下面的链接')); }
    };
  });
  peer.on('error', (e) => { if (e.type === 'unavailable-id') { peer.destroy(); role = null; hostRoom(); } else $('netMsg').textContent = tr('联网出错：') + e.type; });
  peer.on('connection', (c) => {
    const deny = (why) => { c.send({ t: 'deny', why }); setTimeout(() => c.close(), 400); };
    c.on('data', (m) => {
      if (m.t === 'join') {
        if (conn && conn.open && conn !== c) return deny(tr('房间已经满了'));
        if (roomPw && m.pw !== roomPw) return deny(m.pw ? tr('密码不对') : tr('这个房间需要密码'));
        conn = c; show('game'); if (!ensureBoard()) return;
        resetUi(); S = newGame(boardSize); broadcast(); toast(tr('对方加入了！'));
        announce('playing');
        c.on('close', () => { if (conn === c) { conn = null; announce('waiting'); toast(tr('对方断开了连接')); } });
        return;
      }
      if (c !== conn) return;
      if (m.t === 'act') { if (isPauseAct(m.a)) { m.a.now = Date.now(); if (m.a.type === 'pauseNow') m.a.type = 'pauseReq'; } const err = applyAction(S, 1, m.a); if (err) c.send({ t: 'err', err }); else broadcast(); }
      if (m.t === 'restart') { resetUi(); S = newGame(S.size); broadcast(); }
    });
  });
}
function joinRoom(codeArg, pw = '') {
  if (!needPeer()) return;
  const code = (typeof codeArg === 'string' ? codeArg : $('joinCode').value).trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) { toast(tr('请输入 4 位房间号')); return; }
  if (role === 'host') Lobby.setRoom(null);
  if (peer) try { peer.destroy(); } catch (e) { /* ignore */ }
  role = 'guest'; conn = null; $('netMsg').textContent = tr(`连接房间 {0}……`, [code]); $('hostInfo').style.display = 'none';
  const p = new Peer(); peer = p;
  p.on('error', (e) => { $('netMsg').textContent = e.type === 'peer-unavailable' ? tr(`找不到房间 {0}（可能已经关了）`, [code]) : tr('联网出错：') + e.type; });
  p.on('open', () => {
    const c = p.connect(PREFIX + code, { reliable: true }); conn = c;
    c.on('open', () => { $('netMsg').textContent = tr('已连接，等待房主……'); c.send({ t: 'join', pw }); });
    c.on('data', (m) => {
      if (m.t === 'state') {
        if (!$('game').classList.contains('on')) { show('game'); if (!ensureBoard()) return; resetUi(); }
        if (m.v.fxSeq < lastFx) { resetUi(); }
        V = m.v; V.deadline = m.v.timeLeft != null ? Date.now() + m.v.timeLeft : null; V.pausedSince = m.v.pauseElapsed != null ? Date.now() - m.v.pauseElapsed : null; afterView();
      }
      if (m.t === 'err') { toast(m.err); Sfx.play('deny'); }
      if (m.t === 'deny') {
        c.denied = true; $('netMsg').textContent = m.why; toast(m.why);
        if (m.why.includes(tr('密码'))) setTimeout(() => { const again = prompt(tr(`房间 {0} 的密码：`, [code])); if (again != null) joinRoom(code, again.trim()); }, 300);
      }
    });
    c.on('close', () => { if (!c.denied && conn === c) toast(tr('和房主的连接断开了')); });
  });
}
function renderRoomList() {
  const box = $('roomList'); if (!box) return;
  const head = $('lobbyHead');
  if (!Lobby.connected) { head.textContent = tr('大厅（连接中……）'); box.innerHTML = tr('<div class="dim">正在连接大厅……</div>'); return; }
  head.textContent = tr(`大厅 · 在线 {0} 人`, [Lobby.online]);
  const rooms = [...Lobby.list].sort((a, b) => (a.status === 'waiting' ? 0 : 1) - (b.status === 'waiting' ? 0 : 1));
  if (!rooms.length) { box.innerHTML = tr('<div class="dim">还没有房间。点"创建房间"开一个，别人就能在这里看到！</div>'); return; }
  box.innerHTML = '';
  for (const r of rooms) {
    const mine = Lobby.myRoom && Lobby.myRoom.code === r.code;
    const row = document.createElement('div'); row.className = 'roomRow';
    row.innerHTML = `<span class="rc">${r.code}</span>${r.size === 8 ? '<span class="chip">8×8</span>' : ''}${r.locked ? tr('<span class="chip lock" title="需要密码">锁</span>') : ''}<span class="st ${r.status}">${mine ? tr('你的房间') : r.status === 'waiting' ? tr('等人中') : tr('对战中')}</span>`;
    if (!mine) {
      const b = document.createElement('button'); b.className = 'btn ' + (r.status === 'waiting' ? 'accent' : ''); b.textContent = r.status === 'waiting' ? tr('加入') : tr('已满'); b.disabled = r.status !== 'waiting';
      b.onclick = () => { let pw = ''; if (r.locked) { pw = prompt(tr(`房间 {0} 需要密码：`, [r.code])); if (pw == null) return; pw = pw.trim(); } joinRoom(r.code, pw); };
      row.appendChild(b);
    }
    box.appendChild(row);
  }
}

// ---------- 状态流转 ----------
function actingSide() {
  if (!S) return 0;
  if (S.phase === 'dice') return S.dice[0] == null ? 0 : 1;
  if (S.phase === 'draft') return S.draftOrder[S.draftIdx];
  if (S.phase === 'setup') return S.setup[0].ready ? 1 : 0;
  if (S.pending) return S.pending.side;
  return S.turn;
}
function mySide() { return role === 'guest' ? 1 : role === 'local' ? actingSide() : 0; }
function viewSideForCamera() { return role === 'guest' ? 1 : 0; }
function act(a) {
  closePopup();
  if (Tutorial.active && !Tutorial.allow(a)) { toast(tr('先跟着学姐的手来～')); Sfx.play('deny'); return; }
  if (role === 'guest') { conn && conn.open ? conn.send({ t: 'act', a }) : toast(tr('没有连接')); return; }
  if (isPauseAct(a)) { a = { ...a, now: Date.now() }; if (online() && a.type === 'pauseNow') a.type = 'pauseReq'; }
  const side = role === 'local' ? (S.paused ? S.paused.by : actingSide()) : 0;
  const err = applyAction(S, side, a);
  if (err) { toast(err); Sfx.play('deny'); return; }
  lastAction = a;
  if (a.type === 'ult' || a.type === 'attack') { ui.mode = null; ui.throwTarget = null; ui.ultPreview = null; ui.icePicks = []; }
  broadcast();
  if (Tutorial.active) Tutorial.notify(a, ui, S);
}
const online = () => role === 'host' || role === 'guest';
const isPauseAct = (a) => a.type === 'resume' || (a.type || '').startsWith('pause');
function updateTimer() {
  if (!S) return;
  if (role === 'tutorial' || S.phase === 'over') { S.deadline = null; S.timerKey = null; return; }
  const key = timerKey(S);
  if (key !== S.timerKey) { S.timerKey = key; S.deadline = key ? Date.now() + timerLimit(S) : null; }
}
function broadcast() {
  updateTimer();
  if (role === 'host' && conn && conn.open) {
    const v = S.phase === 'over' ? JSON.parse(JSON.stringify(S)) : viewFor(S, 1);
    v.timeLeft = S.deadline ? S.deadline - Date.now() : null;
    v.pauseElapsed = S.paused ? Date.now() - S.paused.at : null;
    conn.send({ t: 'state', v });
  }
  refresh();
}
function refresh() {
  if (role === 'guest' || !S) return;
  V = S.phase === 'over' ? JSON.parse(JSON.stringify(S)) : viewFor(S, mySide());
  V.deadline = S.deadline;
  V.pausedSince = S.paused ? S.paused.at : null;
  afterView();
}
let lastPhase = null, lastTurnKey = null;
function afterView() {
  syncBoardSize(V);
  const turnKey = V.phase + ':' + V.t + ':' + V.turn + ':' + (V.pending ? 1 : 0);
  if (turnKey !== lastTurnKey) { ui.sel = null; ui.mode = null; lastTurnKey = turnKey; }
  if (V.phase !== lastPhase) {
    if (V.phase === 'setup') { ui.setup = { jobs: {}, place: {} }; ui.setupFor = mySide(); }
    lastPhase = V.phase;
  }
  if (role === 'local' && V.phase === 'setup' && ui.setupFor !== mySide()) { ui.setup = { jobs: {}, place: {} }; ui.setupFor = mySide(); }
  if (Board3D.side !== viewSideForCamera()) Board3D.setSide(viewSideForCamera());
  if (V.fxSeq !== lastFx) { if (lastFx >= 0) playFx(V.fx); lastFx = V.fxSeq; }
  sync3D();
  renderAll();
  if (Tutorial.active) Tutorial.notify('state', ui, S);
}

// ---------- 权威端定时：计时器 / 人机 / 教程木头人 ----------
let aiNextAt = 0;
function hostTick() {
  if (!S || role === 'guest' || !$('game').classList.contains('on')) return;
  const now = Date.now();
  // 暂停：倒计时冻结，人机也不动
  if (S.paused) { if (S.pauseRemain == null && S.deadline) S.pauseRemain = S.deadline - now; if (S.pauseRemain != null) S.deadline = now + S.pauseRemain; return; }
  if (S.pauseRemain != null) { S.deadline = now + S.pauseRemain; S.pauseRemain = null; broadcast(); }
  // 超时自动行动
  if (S.deadline && now > S.deadline && S.phase !== 'over') {
    let changed = false;
    for (const [side, a] of timeoutActions(S)) { if (!applyAction(S, side, a)) changed = true; }
    if (!changed) S.deadline = now + 3000;
    toast(tr('时间到！')); broadcast(); return;
  }
  // 人机（蓝方）
  if (role === 'ai' && now > aiNextAt && now > cutinUntil) {
    let a = null;
    if (S.phase === 'dice' && S.dice[1] == null) a = { type: 'roll' };
    else if (S.phase === 'draft' && S.draftOrder[S.draftIdx] === 1) a = { type: 'pick', char: AI.pick(S, 1, aiLevel) };
    else if (S.phase === 'setup' && !S.setup[1].ready) a = AI.setup(S, 1, aiLevel);
    else if (S.phase === 'battle' && ((S.pending && S.pending.side === 1) || (!S.pending && S.turn === 1))) a = AI.turnStep(S, 1, aiLevel);
    if (a) {
      const err = applyAction(S, 1, a);
      if (err) { applyAction(S, 1, { type: 'endTurn' }); }
      broadcast();
      aiNextAt = now + (a.type === 'ult' ? 1900 : S.phase === 'battle' ? 850 : 550);
    }
  }
  // 教程：木头人直接结束回合
  if (role === 'tutorial' && S.phase === 'battle' && S.turn === 1 && now > aiNextAt && !(Tutorial.cur() && Tutorial.cur().foe)) {   // 有剧本的敌方回合由教程自己演
    if (!tutWaitStart) tutWaitStart = now;
    if (now - tutWaitStart > 1100) { tutWaitStart = 0; applyAction(S, 1, { type: 'endTurn' }); broadcast(); }
  }
}
let tutWaitStart = 0;

// ---------- 3D 同步 ----------
function selUnit() { return ui.sel == null ? null : V.units.find(u => u.id === ui.sel && u.hp > 0); }
function canIAct() { return V && V.phase === 'battle' && V.turn === mySide() && !V.pending && role !== 'spectate'; }
function sync3D() {
  if (!Board3D.ready) return;
  const me = mySide();
  let list = [];
  if (V.phase === 'battle' || V.phase === 'over') {
    list = V.units.filter(u => u.hp > 0).map(u => ({ id: u.id, char: u.char, side: u.side, x: u.x, y: u.y, ghost: isGhost(V, u), frozen: isFrozen(V, u) || (u.frozenOn != null && u.frozenOn > V.t), selected: ui.sel === u.id }));
  } else if (V.phase === 'setup') {
    (V.picks[me] || []).forEach((c, i) => { const x = ui.setup.place[c]; if (x != null) list.push({ id: 100 + i, char: c, side: me, x, y: HOME_Y[me], selected: ui.setupChar === c }); });
  }
  Board3D.syncUnits(list);
  if (Date.now() > ui.wallHoldUntil) Board3D.syncWalls(V.walls.filter(w => V.t < w.until));
  if (!(ui.puddleHoldUntil > Date.now())) Board3D.syncPuddles((V.puddles || []).filter(p => V.t < p.until));
  updateHighlights();
}
function updateHighlights() {
  if (!Board3D.ready || !V) return;
  const hl = {}, me = mySide(), sel = selUnit();
  if (V.phase === 'setup' && !(V.setup[me] && V.setup[me].ready)) {
    hl.setup = SETUP_X.map(x => [x, HOME_Y[me]]);
    if (ui.dropCell) hl.drop = [ui.dropCell];
  }
  if (V.phase === 'battle') {
    const insp = ui.popupFor != null ? V.units.find(u => u.id === ui.popupFor) : null;
    if (insp && insp.hp > 0) hl.range = shapeCells(V, CHARS[insp.char].shape, insp.x, insp.y);
    if (sel) {
      hl.select = [[sel.x, sel.y]];
      if (canIAct() && !isFrozen(V, sel)) {
        if (ui.mode === 'ult') {
          const w = ui.ultWhich || 0, key = ultOf(sel.char, w).key;
          if (key === 'throw' && ui.throwTarget) {
            // 投掷第二步：选落点
            const t = throwThing();
            hl.select.push([t.x, t.y]);
            hl.ult = throwDests(V, sel, t).map(([x, y]) => [x, y]);
          } else {
            const tg = ultTargets(V, sel, ui.wallOpt, w);
            const st = Tutorial.cur();
            hl.ult = tg.filter(p => !st || !st.allow || st.allow({ type: 'ult', uid: sel.id, which: w, x: p.x, y: p.y })).map(p => [p.x, p.y]);
            const hc = ui.ultPreview || ui.hover, hv = hc && tg.find(p => p.x === hc[0] && p.y === hc[1]);
            if (hv && ['firewall', 'blast', 'jet', 'puddle'].includes(key)) hl.drop = ultArea(V, sel, w, hv.x, hv.y, hv.opt != null ? hv.opt : ui.wallOpt);
            if (key === 'ice') { const P = ui.icePicks || []; hl.drop = P.filter(p => !p.hit).map(p => [p.x, p.y]); hl.select.push(...P.filter(p => p.hit).map(p => [p.x, p.y])); }
          }
        } else {
          hl.rangeAlly = shapeCells(V, CHARS[sel.char].shape, sel.x, sel.y);
          if (V.ap >= TUNING.COST_MOVE && ui.mode !== 'atk') hl.move = moveCells(V, sel);
          if (V.ap >= TUNING.COST_ATTACK) hl[CHARS[sel.char].heal ? 'heal' : 'attack'] = [...attackTargets(V, sel).map(t => [t.x, t.y]), ...iceTargets(V, sel)];
          if (ui.dropCell) hl.drop = [ui.dropCell];
        }
      }
    }
    const st = Tutorial.cur(); if (st && st.drop) hl.drop = [...(hl.drop || []), st.drop];
    if (ui.hoverUnitCell) hl.hover = [ui.hoverUnitCell];
  }
  Board3D.setHighlights(hl);
}

// ---------- 每帧：血条标签 / 计时器 / 教程箭头 ----------
let tagEls = {}, lastTickSec = null;
function onFrame() {
  if (!V || !$('game').classList.contains('on')) return;
  const me = mySide();
  // 单位标签
  for (const id in tagEls) {
    const U = Board3D.units[id], el = tagEls[id];
    if (!U || U.dead || U.dying) { el.style.display = 'none'; continue; }
    const p = Board3D.unitScreen(id, false);    // 标签放在脚下，不挡后排
    if (!p || !p.vis) { el.style.display = 'none'; continue; }
    el.style.display = ''; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  }
  document.querySelectorAll('.bubble').forEach(b => { const p = Board3D.unitScreen(b.dataset.uid); if (p) { b.style.left = p.x + 'px'; b.style.top = (p.y - 26) + 'px'; } });
  // 计时器
  const tm = $('timer');
  if (V.paused) {
    tm.style.visibility = ''; $('timerNum').textContent = 'II';
    const el = Math.max(0, Date.now() - (V.pausedSince || Date.now())), max = TUNING.PAUSE_MAX_MS, me = mySide();
    $('pauseTime').textContent = tr(`已暂停 {0} 秒`, [Math.floor(el / 1000)]);
    const canQuit = online() && V.paused.by !== me;
    $('btnPauseQuit').style.display = canQuit ? '' : 'none';
    if (canQuit) { const left = Math.ceil((max - el) / 1000); $('btnPauseQuit').disabled = left > 0; $('btnPauseQuit').textContent = left > 0 ? tr(`结束对局并离开（{0}s）`, [left]) : tr('结束对局并离开'); }
  } else if (V.deadline && V.phase !== 'over') {
    const left = Math.max(0, V.deadline - Date.now()), lim = timerLimit(V) || 1, sec = Math.ceil(left / 1000);
    tm.style.visibility = ''; $('timerNum').textContent = sec;
    $('draftTimer').textContent = V.phase === 'draft' ? ` ${sec}s` : '';
    $('timerArc').setAttribute('stroke-dashoffset', String(100.5 * (1 - left / lim)));
    tm.classList.toggle('warn', sec <= 5);
    const mine = (V.phase === 'battle' && V.turn === me) || (V.phase === 'draft' && V.draftOrder[V.draftIdx] === me);
    if (mine && sec <= 5 && sec !== lastTickSec && sec > 0) { lastTickSec = sec; Sfx.play('tick'); }
  } else tm.style.visibility = 'hidden';
  if (Tutorial.active) Tutorial.place();
}

// ---------- 界面渲染 ----------
function renderAll() {
  document.body.dataset.phase = V ? V.phase : '';
  renderHUD(); renderTeam(); renderEnemyBar(); renderActions(); renderOverlays(); renderHint(); renderLog(); renderTags(); renderPause();
  if (ui.sheetFor) openSheet(ui.sheetFor, true);
}
function renderPause() {
  const me = mySide(), live = ['draft', 'setup', 'battle'].includes(V.phase) && role !== 'tutorial';
  $('pauseBtn').style.display = live && !V.paused ? '' : 'none';
  $('pausePanel').classList.toggle('on', !!V.paused);
  if (!online() || (V.paused && V.paused.by === me)) $('btnPauseQuit').style.display = 'none';
  else if (V.paused) { $('btnPauseQuit').style.display = ''; $('btnPauseQuit').disabled = Date.now() - (V.pausedSince || Date.now()) < TUNING.PAUSE_MAX_MS; }
  if (V.paused) $('pauseWho').textContent = role === 'local' || role === 'ai' ? tr('游戏已暂停，倒计时也停了') : V.paused.by === me ? tr('你申请的暂停（对方已同意）') : tr('对方申请的暂停');
  const ask = $('pauseAsk');
  if (V.pauseReq && !V.paused) {
    ask.classList.add('on');
    if (V.pauseReq.by === me) {
      ask.innerHTML = tr('<div>已申请暂停，等待对方同意……</div><div class="row"></div>');
      btn(ask.querySelector('.row'), tr('撤回'), () => act({ type: 'pauseCancel' }));
    } else {
      ask.innerHTML = tr('<div><b>对方申请暂停</b>，同意吗？</div><div class="row"></div>');
      btn(ask.querySelector('.row'), tr('同意'), () => act({ type: 'pauseAnswer', yes: true }), 'accent');
      btn(ask.querySelector('.row'), tr('拒绝'), () => act({ type: 'pauseAnswer', yes: false }));
    }
  } else ask.classList.remove('on');
}
function sideName(s) { return s === mySide() && role !== 'local' ? tr('我方') : SIDE_NAME[s]; }
function renderHUD() {
  const me = mySide(), box = $('turnBox');
  let r = '', w = '', col = '#f2c230';
  if (V.phase === 'dice') { r = 'INITIATIVE'; w = tr('掷骰'); }
  if (V.phase === 'draft') { const s = V.draftOrder[V.draftIdx]; r = `DRAFT ${V.draftIdx + 1}/${V.draftOrder.length}`; w = s === me ? tr('轮到你选人') : tr('对手选人中'); col = SIDE_COLOR[s]; }
  if (V.phase === 'setup') { r = 'DEPLOYMENT'; w = V.setup[me] && V.setup[me].ready ? tr('等待对手布阵') : tr('秘密布阵'); }
  if (V.phase === 'battle') {
    r = `ROUND ${String(Math.floor(V.t / 2) + 1).padStart(2, '0')} · ${V.turn === me ? 'YOUR PHASE' : 'ENEMY PHASE'}`;
    w = role === 'local' ? tr(`{0}的回合`, [SIDE_NAME[V.turn]]) : V.turn === me ? tr('你的回合') : role === 'ai' ? tr('幽灵学姐思考中…') : tr('对手回合');
    col = SIDE_COLOR[V.turn];
  }
  if (V.phase === 'over') { r = 'OPERATION END'; w = V.winner === me ? tr('胜利') : tr('败北'); }
  $('turnR').textContent = r; $('turnW').textContent = w; box.style.borderLeftColor = col;
  $('apRow').innerHTML = V.phase === 'battle' ? Array.from({ length: TUNING.AP_PER_TURN }, (_, i) => `<i class="${i < V.ap ? 'on' : ''}"></i>`).join('') : '';
}
let lastBarH = -1;
function myUnits() { const me = mySide(); return V.units.filter(u => u.side === me); }
function renderTeam() {
  const bar = $('teamBar'), me = mySide();
  bar.innerHTML = '';
  let chars = [];
  if (V.phase === 'battle' || V.phase === 'over') chars = myUnits().map(u => ({ c: u.char, u }));
  else if (V.phase === 'draft' || V.phase === 'setup') chars = (V.picks[me] || []).map(c => ({ c }));
  for (const { c, u } of chars) {
    const d = CHARS[c], card = document.createElement('div');
    const job = u ? u.job : ui.setup.jobs[c];
    const hp = u ? u.hp : d.hp, max = u ? u.maxHp : d.hp;
    const st = u ? statusIcons(u) : '';
    const cd = u && !ultReady(V, u) ? cdLeft(V, u) : 0;
    const placed = V.phase === 'setup' && ui.setup.place[c] != null;
    card.dataset.c = c; card.className = 'tcard' + ((u && ui.sel === u.id) || (V.phase === 'setup' && ui.setupChar === c) ? ' sel' : '') + (u && u.hp <= 0 ? ' dead' : '') + (placed ? ' done' : '');
    card.style.setProperty('--elc', ELEMENTS[d.el].color);
    card.innerHTML = cardLayers(c, job, V.phase === 'setup') +
      `${cd ? `<div class="cd">CD ${cd}</div>` : ''}<div class="stt">${st}</div><div class="ibtn">i</div>` + noteHtml(c, hp, max);
    card.querySelector('.ibtn').onclick = (e) => { e.stopPropagation(); openSheet(u ? { unit: u.id } : { char: c }); };
    card.addEventListener('pointerdown', (e) => onCardDown(e, c, u, card));
    bar.appendChild(card);
  }
  if (bar.offsetHeight !== lastBarH) { lastBarH = bar.offsetHeight; Board3D.resize(); }
  // 布阵：职业卡
  const tray = $('jobTray');
  const setupOn = V.phase === 'setup' && !(V.setup[me] && V.setup[me].ready);
  if (tray.classList.contains('on') !== setupOn) { tray.classList.toggle('on', setupOn); document.body.classList.toggle('jobsOn', setupOn); Board3D.resize(); }
  if (setupOn) {
    const used = Object.values(ui.setup.jobs);
    tray.innerHTML = '<span class="kicker" style="writing-mode:vertical-rl">JOB CARDS</span>' + JOB_DECK.map(j => `<div class="jobCard ${used.includes(j) ? 'used' : ''} ${ui.pickJob === j ? 'pick' : ''}" data-job="${j}" title="${JOBS[j].name} — ${JOBS[j].desc}">${jobMark(j)}<small>${j.toUpperCase()}</small></div>`).join('');
    tray.querySelectorAll('.jobCard').forEach(el => el.addEventListener('pointerdown', (e) => onJobDown(e, el.dataset.job)));
  }
}
function statusIcons(u) {
  let s = '';
  // 手绘小标签代替 emoji
  const chip = (t, cls) => { s += `<b class="chip ${cls}">${t}</b>`; };
  if (isFrozen(V, u) || (u.frozenOn != null && u.frozenOn > V.t)) chip(tr('冻'), 'frz');
  if (isShielded(V, u)) chip(tr('盾'), 'shd');
  if (isPoisoned(V, u)) chip(tr('毒'), 'psn');
  if (isLaughing(V, u)) chip(tr('笑'), 'lgh');
  if (isGhost(V, u)) chip(tr('灵'), 'gst');
  if (hasEffect(V, u, 'ice')) chip(tr('冰'), 'frz');
  if (hasEffect(V, u, 'ward')) chip(tr('护'), 'gst');
  if (hasEffect(V, u, 'drum')) chip(tr('鼓'), 'tal');
  if (u.rootedOn != null && u.rootedOn >= V.t) chip(tr('定'), 'psn');
  if (u.stuckOn === V.t) chip(tr('湿'), 'frz');
  for (const e of activeEffects(V, u)) if (e.chip) chip(esc(e.chip), e.good ? 'buf' : 'dbf');
  if (u.occ) chip(tr(`占{0}`, [u.occ]), 'lock');
  return s;
}
function renderEnemyBar() {
  const bar = $('hudTR'), o = 1 - mySide();
  bar.innerHTML = '';
  let list = [];
  if (V.phase === 'battle' || V.phase === 'over') list = V.units.filter(u => u.side === o).map(u => ({ c: u.char, u }));
  else list = (V.picks[o] || []).map(c => ({ c }));
  for (const { c, u } of list) {
    const d = document.createElement('div');
    d.className = 'ecard' + (u && u.hp <= 0 ? ' dead' : '');
    const f = u ? u.hp / u.maxHp : 1;
    d.innerHTML = `<div class="face" style="background-image:url(${IMG.head[c].src})"></div><div class="nm">${CHARS[c].name}</div><div class="bar"><i style="width:${f * 100}%;background:${SIDE_COLOR[o]}"></i></div>`;
    d.onclick = (e) => { e.stopPropagation(); if (u && u.hp > 0 && V.phase === 'battle') { const r = d.getBoundingClientRect(); openPopup(u, r.left + r.width / 2, r.bottom + 8, true); } else openSheet(u ? { unit: u.id } : { char: c }); };
    bar.appendChild(d);
  }
}
function btn(parent, html, fn, cls = '', disabled = false) { const b = document.createElement('button'); b.className = 'btn ' + cls; b.innerHTML = html; b.disabled = disabled; b.onclick = (e) => { e.stopPropagation(); Sfx.play('select'); fn(); }; parent.appendChild(b); return b; }
function renderActions() {
  const A = $('actionBar'), me = mySide(); A.innerHTML = '';
  if (V.phase === 'setup') {
    if (V.setup[me] && V.setup[me].ready) { A.innerHTML = tr('<div class="panel dim">已确认 · 等待对手布阵…</div>'); return; }
    const picks = V.picks[me], done = picks.every(c => ui.setup.jobs[c] && ui.setup.place[c] != null);
    btn(A, tr('随机'), () => { if (Tutorial.active) { toast(tr('教程里先跟着学姐一步步摆～')); Sfx.play('deny'); return; } const r = randomSetup(V, me); ui.setup = { jobs: r.jobs, place: r.place }; sync3D(); renderAll(); });
    btn(A, tr(`确认布阵<small>{0}</small>`, [done ? 'READY' : tr('还没放完')]), () => act({ type: 'setup', jobs: ui.setup.jobs, place: ui.setup.place }), 'accent big', !done);
    return;
  }
  if (V.phase !== 'battle') return;
  if (V.pending && V.pending.type === 'meme') {
    const teller = V.units.find(u => u.id === V.pending.uid);
    if (V.pending.side === me && V.pending.options) {
      A.innerHTML = tr(`<div class="panel" style="width:100%"><b>{0}</b> 忍不住想玩烂梗！选一个：</div>`, [CHARS[teller.char].name]);
      for (const id of V.pending.options) { const m = MEMES.find(x => x.id === id); btn(A, tr(`「{0}」<small>{1}</small>`, [m.text, m.cat === 'ancient' ? 'ANCIENT MEME' : 'MEME']), () => act({ type: 'meme', pick: id }), 'accent'); }
    } else A.innerHTML = tr(`<div class="panel dim">{0} 正在想梗……</div>`, [CHARS[teller.char].name]);
    return;
  }
  if (!canIAct()) { A.innerHTML = `<div class="panel dim">${role === 'ai' ? tr('幽灵学姐思考中…') : tr('对手行动中…')}</div>`; return; }
  const sel = selUnit();
  if (sel && !isFrozen(V, sel)) {
    const d = CHARS[sel.char];
    if (ui.mode === 'ult') {
      const w = ui.ultWhich || 0, U = ultOf(sel.char, w);
      if (U.key === 'firewall') btn(A, ui.wallOpt === 'v' ? tr('方向：竖 ↕') : tr('方向：横 ↔'), () => { ui.wallOpt = ui.wallOpt === 'v' ? 'h' : 'v'; updateHighlights(); renderActions(); });
      if (U.key === 'ice' && (ui.icePicks || []).length) {
        // 不是主按钮：正常流程是一直点到 3 块自动发动；这个只给"只想用一两块"的人
        btn(A, tr(`只用 {0} 块<small>剩下 {1} 块不要了</small>`, [ui.icePicks.length, U.count - ui.icePicks.length]), () => placeIce(sel, w));
        btn(A, tr('重选'), () => { ui.icePicks = []; updateHighlights(); renderActions(); renderHint(); });
      }
      const auto = ultTargets(V, sel, ui.wallOpt, w).find(p => p.auto);
      if (auto) btn(A, tr(`发动【{0}】`, [U.name]), () => act({ type: 'ult', uid: sel.id, which: w, x: auto.x, y: auto.y }), 'accent big');
      btn(A, tr('取消'), () => { ui.mode = null; ui.throwTarget = null; ui.icePicks = []; updateHighlights(); renderActions(); renderHint(); });
    } else if (ui.mode === 'atk') {
      btn(A, tr('取消'), () => { ui.mode = null; updateHighlights(); renderActions(); renderHint(); });
    } else {
      const tg = attackTargets(V, sel), ice = iceTargets(V, sel), why = atkBlockReason(sel, tg, ice);
      btn(A, `${d.heal ? tr('治疗') : tr('普攻')}<small>${why || (tg.length === 1 && !ice.length ? '→ ' + CHARS[tg[0].char].name : !tg.length ? tr('→ 冰块') : '1 AP')}</small>`, () => {
        if (tg.length === 1 && !ice.length) act({ type: 'attack', uid: sel.id, x: tg[0].x, y: tg[0].y }); else { ui.mode = 'atk'; updateHighlights(); renderActions(); renderHint(); }
      }, 'red', !!why);
      for (const w of [0, 1]) {
        const uw = ultWhy(sel, w), U = ultOf(sel.char, w);
        btn(A, `${U.name}<small>${uw || tr('大招') + (w ? '②' : '①') + ' · 2 AP'}</small>`, () => {
          ui.mode = 'ult'; ui.ultWhich = w; ui.throwTarget = null; ui.ultPreview = null; ui.icePicks = [];
          if (Tutorial.cur() && Tutorial.cur().wallOpt) ui.wallOpt = Tutorial.cur().wallOpt;
          updateHighlights(); renderActions(); renderHint();
        }, 'accent', !!uw);
      }
    }
  }
  btn(A, tr('结束回合<small>END TURN</small>'), () => act({ type: 'endTurn' }), 'big');
}
function atkBlockReason(u, tg, ice = []) {
  if (V.ap < TUNING.COST_ATTACK) return tr('AP 不够');
  if (tg.length || ice.length) return null;
  const inShape = shapeCells(V, CHARS[u.char].shape, u.x, u.y).map(([x, y]) => unitAt(V, x, y)).filter(Boolean);
  if (CHARS[u.char].heal) return inShape.some(t => t.side === u.side) ? tr('队友都满血') : tr('范围内没队友');
  if (inShape.some(t => t.side !== u.side)) return tr('目标无形态');
  return tr('范围内没敌人');
}
function ultWhy(u, which = 0) {
  if (ultUsedThisTurn(V, u)) return tr('本回合已放');
  if (!ultReady(V, u)) return tr(`冷却 {0} 回合`, [cdLeft(V, u)]);
  if (V.ap < TUNING.COST_ULT) return tr('AP 不够');
  if (!ultTargets(V, u, ui.wallOpt, which).length && !ultTargets(V, u, ui.wallOpt === 'h' ? 'v' : 'h', which).length) return tr('没有目标');
  return null;
}
function ultHint(u) {
  const key = ultOf(u.char, ui.ultWhich || 0).key;
  if (key === 'throw' && ui.throwTarget) return throwThing().ice ? tr(`再点一个格子：空格 = 冰块落在那里 · 点人 = 砸 TA（敌我都扣 {0} 点，冰块碎掉）`, [ultOf(u.char, 0).iceDmg]) : tr('再点一个发光的空格，把 TA 扔过去');
  if (key === 'ice') return iceHint(u);
  if (key === 'prog') { const U = ultOf(u.char, ui.ultWhich || 0); return U.target === 'enemy' ? tr('点一个范围内的敌人') : U.target === 'ally' ? tr('点身边的一个队友（可以是自己）') : tr('点"发动"'); }
  return { firewall: tr('先选方向，再点火墙中心（鼠标悬停可预览）'), blast: tr('点一个格子，炸它和它上下左右'), freeze: tr('点"发动"冻结斜线范围内所有敌人'), ice: iceHint(u),
    throw: tr('先点一个相邻的角色（敌我都行）或冰块'), charge: tr('点一个方向上的星星冲过去'), rescue: tr('点一个紧挨队友的空格飞过去'), swap: tr('点一名队友交换位置和血量，或点一块冰块把它搬到你现在的位置'),
    shield: tr('点一名队友（可以是自己）'), bash: tr('点上下左右相邻的敌人'), medic: tr('点一名敌人砸毒药水；点自己 = 只治疗'), tranq: tr('点一个范围内的敌人'),
    chain: tr('点一个范围内的敌人'), magnet: tr('点直线上 2~3 格外的敌人'), wave: tr('点"发动"攻击全场敌人'), drum: tr('点一名队友'),
    phase: tr('点"发动"变成无形态'), ward: tr('点一名队友'), jet: tr('点一个方向冲出水柱（悬停预览）'), puddle: tr('点一个方向铺水洼（悬停预览）') }[key];
}
function renderHint() {
  const h = $('hint'), me = mySide();
  let t = '';
  if (Tutorial.active) t = '';
  else if (V.phase === 'setup' && !(V.setup[me] && V.setup[me].ready)) t = tr('<b>角色卡拖到棋盘</b>（自动吸到发光格）<br><b>职业卡拖到角色卡上</b> · 也可以先点再点');
  else if (V.phase === 'battle' && canIAct()) {
    const sel = selUnit();
    if (!sel) t = tr('点自己的角色 → <b>拖动或点绿圈</b>移动 · <b>点敌人</b>选择普攻 / 大招');
    else if (ui.mode === 'ult') t = tr('大招：') + ultHint(sel);
    else if (ui.mode === 'atk') t = tr('点一个红圈里的目标');
    else if (isFrozen(V, sel)) t = tr(`{0} 被冻住了，这回合不能行动`, [CHARS[sel.char].name]);
  }
  h.style.display = t ? '' : 'none'; h.innerHTML = t;
}
function renderLog() { $('log').innerHTML = V.log.slice(-3).reverse().map(l => `<div>${l}</div>`).join(''); }
function renderTags() {
  const layer = $('tags'), me = mySide(), alive = new Set();
  if (V.phase === 'battle' || V.phase === 'over') for (const u of V.units) if (u.hp > 0) {
    alive.add(String(u.id));
    let el = tagEls[u.id];
    if (!el) { el = tagEls[u.id] = document.createElement('div'); layer.appendChild(el); }
    el.className = 'utag ' + (u.side === 0 ? 'red' : 'blue') + (u.side !== me ? ' enemy' : '');
    el.innerHTML = `<span class="job">${jobMark(u.job)}</span><span class="hp"><i style="width:${Math.max(0, u.hp / u.maxHp * 100)}%"></i></span><span class="hpn">${u.hp}</span><span class="st">${statusIcons(u)}</span>`;
  }
  for (const id in tagEls) if (!alive.has(id)) { tagEls[id].remove(); delete tagEls[id]; }
}
function renderOverlays() {
  const me = mySide();
  $('dicePanel').classList.toggle('on', V.phase === 'dice');
  if (V.phase === 'dice') {
    [0, 1].forEach(s => { const d = $('die' + s); if (!d.classList.contains('roll')) d.textContent = V.dice[s] ?? '?'; });
    $('btnRoll').disabled = V.dice[me] != null;
    $('diceMsg').textContent = V.dice[me] != null ? tr('等待对手掷骰…') : role === 'local' ? tr(`{0}掷骰`, [SIDE_NAME[me]]) : tr('点数大的先选人');
  }
  $('draftPanel').classList.toggle('on', V.phase === 'draft');
  if (V.phase === 'draft') renderDraft();
  if (V.phase !== 'over') $('resultPanel').classList.remove('on');
}
function renderDraft() {
  const me = mySide(), turn = V.draftOrder[V.draftIdx], mine = turn === me;
  $('draftTitle').textContent = role === 'local' ? tr(`{0}选人`, [SIDE_NAME[turn]]) : mine ? tr('轮到你选 · 选择角色') : role === 'ai' ? tr('幽灵学姐选择中…') : tr('对手选择中…');
  $('draftOrder').innerHTML = V.draftOrder.map((s, i) => `<span class="${i === V.draftIdx ? 'cur' : ''}" style="background:${SIDE_COLOR[s]};opacity:${i < V.draftIdx ? .35 : 1}">${i + 1}</span>`).join('');
  const grid = $('draftGrid'); grid.innerHTML = '';
  for (const c of (V.pool || CHAR_ORDER)) {
    const owner = V.picks[0].includes(c) ? 0 : V.picks[1].includes(c) ? 1 : null, d = CHARS[c];
    const el = document.createElement('div');
    el.className = 'dcard' + (owner != null ? ' taken' : '') + (ui.draftSel === c ? ' sel' : ''); el.dataset.c = c;
    el.style.setProperty('--elc', ELEMENTS[d.el].color);
    el.innerHTML = cardLayers(c) + noteHtml(c, d.hp, d.hp) +
      (owner != null ? `<div class="stamp" style="color:${SIDE_COLOR[owner]};border-color:${SIDE_COLOR[owner]}">${owner === 0 ? 'RED' : 'BLUE'}</div>` : '');
    el.onclick = () => { if (owner == null) { ui.draftSel = c; Sfx.play('select'); renderDraft(); if (Tutorial.active) Tutorial.notify({ type: 'draftSel', c }, ui, S); } else openSheet({ char: c }); };
    grid.appendChild(el);
  }
  const free = ui.draftSel && !V.picks[0].includes(ui.draftSel) && !V.picks[1].includes(ui.draftSel);
  $('draftPick').disabled = !(mine && free);
  $('draftPick').textContent = free ? tr(`确定选择 {0}`, [CHARS[ui.draftSel].name]) : tr('先点一张角色卡');
  $('draftInfo').disabled = !ui.draftSel;
  $('draftMsg').textContent = mine ? '' : role === 'ai' ? tr('幽灵学姐正在选…') : tr('对手正在选…');
}

// ---------- 点敌人弹出：谁能打它、普攻还是大招 ----------
function openPopup(t, sx, sy, below = false) {
  const me = mySide(), box = $('popup');
  ui.popupFor = t.id; updateHighlights();
  const opts = [];
  if (canIAct()) {
    const mine = V.units.filter(u => u.side === me && u.hp > 0 && !isFrozen(V, u)).sort((a, b) => (b.id === ui.sel) - (a.id === ui.sel));
    for (const u of mine) {
      const d = CHARS[u.char];
      if (!d.heal && attackTargets(V, u).some(v => v.id === t.id)) {
        const est = calcDamage(V, u, t, d.atk, 'normal').d;
        opts.push({ label: tr(`{0} · 普攻`, [d.name]), cost: `1AP · -${est}`, dis: V.ap < 1 ? tr('AP 不够') : null, a: { type: 'attack', uid: u.id, x: t.x, y: t.y } });
      }
      if (ultReady(V, u)) for (const w of [0, 1]) {
        const U = ultOf(u.char, w), tg = ultTargets(V, u, ui.wallOpt, w);
        let a = null, then = null;
        const hitsT = (p) => (p.x === t.x && p.y === t.y) || ultArea(V, u, w, p.x, p.y, p.opt != null ? p.opt : ui.wallOpt).some(([x, y]) => x === t.x && y === t.y);
        if (U.key === 'throw') { if (tg.some(p => p.x === t.x && p.y === t.y)) then = () => { ui.sel = u.id; ui.mode = 'ult'; ui.ultWhich = w; ui.throwTarget = t.id; sync3D(); renderAll(); }; }
        else if (U.key === 'ice') { if (tg.some(p => p.opt === 'smash' && p.x === t.x && p.y === t.y)) then = () => { ui.sel = u.id; ui.mode = 'ult'; ui.ultWhich = w; ui.icePicks = [{ x: t.x, y: t.y, hit: true }]; sync3D(); renderAll(); }; }
        else if (U.key === 'freeze') { if (shapeCells(V, CHARS[u.char].shape, u.x, u.y).some(([x, y]) => x === t.x && y === t.y)) a = { type: 'ult', uid: u.id, which: w, x: u.x, y: u.y }; }
        else if (U.key === 'wave') a = { type: 'ult', uid: u.id, which: w, x: u.x, y: u.y };
        else if (['blast', 'charge', 'bash', 'medic', 'tranq', 'chain', 'magnet', 'jet'].includes(U.key) || (U.key === 'prog' && U.target === 'enemy')) { const p = tg.find(hitsT); if (p) a = { type: 'ult', uid: u.id, which: w, x: p.x, y: p.y, opt: p.opt }; }
        if (a || then) opts.push({ label: `${d.name} · ${U.name}`, cost: then ? (U.key === 'ice' ? tr('2AP · 先砸 1 块') : tr('2AP · 选落点')) : '2AP', ult: true, dis: V.ap < 2 ? tr('AP 不够') : null, a, then });
      }
    }
  }
  box.innerHTML = `<div class="ttl"><i class="sidebar" style="background:${SIDE_COLOR[t.side]}"></i>${CHARS[t.char].name} ${elBadge(t.char)} <span class="dim mono">HP ${t.hp}/${t.maxHp}</span></div>`;
  if (!canIAct()) box.innerHTML += tr('<div class="dim" style="font-size:13px">不是你的回合</div>');
  else if (!opts.length) box.innerHTML += tr('<div class="dim" style="font-size:13px">现在没有角色够得着 TA<br>先移动靠近试试</div>');
  for (const o of opts) {
    const b = document.createElement('button'); b.className = 'btn opt' + (o.ult ? ' ult' : ''); b.disabled = !!o.dis;
    b.innerHTML = `<span>${o.label}</span><b>${o.dis || o.cost}</b>`;
    b.onclick = (e) => { e.stopPropagation(); if (o.then) { closePopup(); o.then(); } else act(o.a); };
    box.appendChild(b);
  }
  const info = document.createElement('button'); info.className = 'btn opt'; info.innerHTML = tr('<span>查看详情</span><b>INFO</b>');
  info.onclick = (e) => { e.stopPropagation(); closePopup(); openSheet({ unit: t.id }); };
  box.appendChild(info);
  box.style.display = 'block';
  const w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = Math.max(8, Math.min(innerWidth - w - 8, sx - w / 2)) + 'px';
  box.style.top = Math.max(8, Math.min(innerHeight - h - 8, below ? sy : sy - h - 20)) + 'px';
}
function closePopup() { if (ui.popupFor != null) { ui.popupFor = null; $('popup').style.display = 'none'; updateHighlights(); } }

// ---------- 详情面板 ----------
function openSheet(what, refreshOnly = false) {
  if (!refreshOnly && Tutorial.active) setTimeout(() => Tutorial.notify({ type: 'sheet', c: what.char || (what.unit != null && V.units.find(u => u.id === what.unit) || {}).char }, ui, S), 0);
  const box = $('sheet');
  if (refreshOnly && !box.classList.contains('open')) return;
  ui.sheetFor = what;
  let u = null, c = what.char, job = null;
  if (what.unit != null) { u = V.units.find(v => v.id === what.unit); if (!u) return; c = u.char; job = u.job; }
  else if (V && V.phase === 'setup') job = ui.setup.jobs[c];
  const d = CHARS[c], el = ELEMENTS[d.el], hidden = job === '?';
  const beats = el.beats.map(k => ELEMENTS[k].name).join(tr('、')) || tr('无');
  const weak = Object.keys(ELEMENTS).filter(k => ELEMENTS[k].beats.includes(d.el)).map(k => ELEMENTS[k].name).join(tr('、')) || tr('无');
  const st = u ? statusIcons(u) : '';
  box.innerHTML = tr(`<button class="btn close" onclick="closeSheet()">✕</button>
    <div class="top"><div class="art" style="{0}"></div><div>
      <div class="kicker">PROFILE</div><h3>{1} {2} {3}</h3>
      <div class="row">定位：<b>{4}</b>（{5}）— {6}{7}</div>
      <div class="row">职业：{8}</div>
      <div class="row">血量 <b>{9}</b>　{10}　{11}</div>
      <div class="row dim">{12}属性　克制：{13}　被克：{14}{15}</div>
    </div></div>
    {16}
    <div class="mini"><figure><canvas id="miniAtk" width="140" height="140"></canvas><figcaption>{17}范围：{18}</figcaption></figure>
    <figure><canvas id="miniMove" width="140" height="140"></canvas><figcaption>移动：{19}</figcaption></figure></div>
    <div class="desc">{20}
      <div class="dim" style="margin-top:6px">每个大招 2 AP；两个大招共用冷却，用了任意一个，下个己方回合就不能放{21}</div></div>
    {22}`, [face(c), d.name, roleBadge(c), elBadge(c), roleOf(c).name, reachName(c), roleOf(c).desc, d.fly ? tr(' · 会飞') : '', hidden ? tr('？（对方的秘密）') : job && JOBS[job] ? `<b>${JOBS[job].name}</b> — ${JOBS[job].desc}` : tr('布阵时分配'), u ? u.hp + ' / ' + u.maxHp : d.hp, d.heal ? tr('治疗 <b>') + d.heal + '</b>' : tr('攻击 <b>') + d.atk + '</b>', st, el.name, beats, weak, d.el === 'fire' ? tr('　身边有风属性队友时伤害 +') + TUNING.WIND_FIRE : d.el === 'wind' ? tr('　火属性队友站在她身边时，火属性队友伤害 +') + TUNING.WIND_FIRE : '', statBars(c), d.heal ? tr('治疗') : tr('攻击'), SHAPE_NAMES[d.shape] || tr(`自己画的 {0} 格`, [(SHAPES[d.shape].cells || []).length]), hidden ? tr('？') : job && JOBS[job] ? JOBS[job].name : '—', d.ults.map((x, i) => tr(`<div style="margin-top:6px"><b style="color:var(--accent)">大招{0}【{1}】</b><br>{2}</div>`, [i ? '②' : '①', x.name, x.desc])).join(''), u && !ultReady(V, u) ? tr(`（还剩 {0} 回合）`, [cdLeft(V, u)]) : '', talentHtml(c, u)]);
  const rel = shapeCells(null, d.shape, 3, 3, false).map(([x, y]) => [x - 3, y - 3]);
  drawMini($('miniAtk'), rel, d.heal ? '#ef8fa6' : '#d0302a', IMG.head[c]);
  drawMini($('miniMove'), hidden || !job || !JOBS[job] ? [] : jobOffsets(job), '#4a9a3a', IMG.head[c]);
  box.classList.add('open');
}
function closeSheet() { ui.sheetFor = null; $('sheet').classList.remove('open'); }
function talentHtml(c, u) {
  const pct = (x) => Math.round(x * 100) + '%', P = PERSONALITY[c];
  const active = u ? activeBonds(V, u).map(b => b.id) : [];
  const bonds = BONDS.filter(b => b.chars.includes(c)).map(b => {
    const other = b.chars.filter(x => x !== c).map(x => CHARS[x].name).join(tr('、')), on = active.includes(b.id);
    return tr(`<div style="{0}"><span class="chip bond">羁绊</span> <b>{1}</b>（与{2}·{3}）{4}<br><span class="dim">{5}</span></div>`, [on ? '' : 'opacity:.55', b.name, other, b.relation === 'same' ? tr('同队') : tr('敌对'), on ? tr(' <span class="badge" style="background:#e0608a">生效中</span>') : '', b.desc]);
  }).join('');
  return tr(`<div class="desc" style="border-top:1px solid var(--line);padding-top:8px;margin-top:10px">
    <div><span class="chip tal">天赋</span> 【玩烂梗】走到敌人身边时 {0} 触发{1}</div>
    <div class="dim">笑点：现代梗 {2} · 远古梗 {3}{4}</div>{5}</div>`, [pct(memeChance({ char: c })), P.tags.includes('prankster') ? tr('（爱胡闹）') : '', pct(P.laugh.modern), pct(P.laugh.ancient), P.tags.includes('old_era') ? tr('（来自更早的年代）') : '', bonds]);
}
function jobOffsets(job) {
  if (job === 'queen') { const out = []; for (const [dx, dy] of DIR8) for (let i = 1; i <= TUNING.QUEEN_RANGE; i++) out.push([dx * i, dy * i]); return out; }
  if (job === 'king') return DIR8;
  if (job === 'knight') return KNIGHT;
  const dirs = job === 'rook' ? ORTH : DIAG, out = [];
  for (const [dx, dy] of dirs) for (let i = 1; i <= 3; i++) out.push([dx * i, dy * i]);
  return out;
}

// ---------- 智能选目标：鼠标下面叠着好几个角色时，优先选此刻能打 / 能放技能的那个 ----------
function resolvePick(cx, cy) {
  if (!Board3D.ready || !V) return null;
  const pa = Board3D.pickAll(cx, cy), ids = [...pa.units];
  const fu = pa.floor ? unitAt(V, pa.floor[0], pa.floor[1]) : null;
  if (fu && !ids.includes(fu.id)) ids.push(fu.id);
  const sel = selUnit(), me = mySide(), active = sel && canIAct();
  // 大招模式：目标是格子（可能是空格），指针正下方的格子合法就直接用它
  let ultCells = null;
  if (active && ui.mode === 'ult') {
    const w = ui.ultWhich || 0, key = ultOf(sel.char, w).key;
    if (key === 'throw' && ui.throwTarget) ultCells = throwDests(V, sel, throwThing());
    else ultCells = ultTargets(V, sel, ui.wallOpt, w).map(p => [p.x, p.y]);
    const inUlt = (c) => c && ultCells.some(([x, y]) => x === c[0] && y === c[1]);
    if (inUlt(pa.floor) && !(fu && ids.indexOf(fu.id) > 0 && !inUlt([fu.x, fu.y]))) {
      return { cell: pa.floor, unitId: fu ? fu.id : null, occluders: fu ? ids.slice(0, ids.indexOf(fu.id)) : ids };
    }
  }
  const score = (id) => {
    const u = V.units.find(v => v.id === id); if (!u || u.hp <= 0) return 0;
    if (ultCells && ultCells.some(([x, y]) => x === u.x && y === u.y)) return 4;
    if (active && !ui.mode && attackTargets(V, sel).some(t => t.id === id)) return 3;
    if (active && ui.mode === 'atk') return attackTargets(V, sel).some(t => t.id === id) ? 4 : 0;
    return u.side !== me ? 2 : 1;
  };
  let best = null, bv = -1;
  ids.forEach((id, i) => { const v = score(id) * 10 - i; if (v > bv) { bv = v; best = id; } });
  if (best == null) return pa.floor ? { cell: pa.floor, occluders: [] } : null;
  const u = V.units.find(v => v.id === best);
  return { unitId: best, cell: [u.x, u.y], occluders: ids.slice(0, ids.indexOf(best)) };
}

// ---------- 输入：棋盘（点 / 拖）----------
let down = null;
function setupBoardInput() {
  const st = $('stage');
  st.addEventListener('pointerdown', (e) => {
    if (!V || !Board3D.ready) return;
    const res = V.phase === 'battle' ? resolvePick(e.clientX, e.clientY) : Board3D.pick(e.clientX, e.clientY);
    down = { x: e.clientX, y: e.clientY, res, drag: false, id: null };
    const sel = res && res.unitId != null ? V.units.find(u => u.id === res.unitId) : null;
    if (sel && sel.side === mySide() && canIAct() && !ui.mode && !isFrozen(V, sel)) { down.id = sel.id; st.setPointerCapture(e.pointerId); }
  });
  st.addEventListener('pointermove', (e) => {
    if (!V || !Board3D.ready) return;
    if (e.pointerType === 'mouse' && V.phase === 'battle' && !(down && down.drag)) {
      // 悬停：挡在前面的纸片变透明，脚下画白圈，点之前就知道会选到谁
      const r = resolvePick(e.clientX, e.clientY);
      Board3D.setFade(r && r.occluders ? r.occluders : []);
      const h = r ? r.cell : null, hu = r && r.unitId != null ? r.cell : null;
      if (String(h) !== String(ui.hover) || String(hu) !== String(ui.hoverUnitCell)) { ui.hover = h; ui.hoverUnitCell = hu; updateHighlights(); }
    }
    if (!down || down.id == null) return;
    if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) {
      down.drag = true; ui.sel = down.id; renderTeam(); renderActions(); renderHint();
    }
    if (down.drag) {
      const p = Board3D.boardPoint(e.clientX, e.clientY);
      if (p) { Board3D.dragUnit(down.id, p); const c = Board3D.cellAtPoint(p); const u = V.units.find(v => v.id === down.id); const ok = c && moveCells(V, u).some(([x, y]) => x === c[0] && y === c[1]); const nd = ok ? c : null; if (String(nd) !== String(ui.dropCell)) { ui.dropCell = nd; updateHighlights(); } }
    }
  });
  st.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; Board3D.setFade([]); if (ui.hover || ui.hoverUnitCell) { ui.hover = null; ui.hoverUnitCell = null; updateHighlights(); } });
  st.addEventListener('pointerup', (e) => {
    if (!down) return;
    const d = down; down = null;
    if (d.drag) {
      const target = ui.dropCell; ui.dropCell = null;
      if (target) { ui.justDragged = d.id; Board3D.dragUnit(d.id, null); act({ type: 'move', uid: d.id, x: target[0], y: target[1] }); }
      else { Board3D.dragUnit(d.id, null); updateHighlights(); }
      return;
    }
    handleBoardClick(d.res, e);
  });
}
function handleBoardClick(res, e) {
  const me = mySide();
  closePopup();
  if (V.phase === 'setup') {
    const dc = e ? setupDropCell(e.clientX, e.clientY) : null;
    if (res && res.unitId >= 100 && V.picks[me][res.unitId - 100] !== ui.setupChar) { ui.setupChar = V.picks[me][res.unitId - 100]; sync3D(); renderTeam(); }
    else if (ui.setupChar && dc) placeChar(ui.setupChar, dc[0]);
    return;
  }
  if (V.phase !== 'battle') return;
  const sel = selUnit(), cell = res ? res.cell : null;
  const u = res && res.unitId != null ? V.units.find(v => v.id === res.unitId) : (cell ? unitAt(V, cell[0], cell[1]) : null);
  if (sel && canIAct() && ui.mode === 'ult' && cell) {
    const w = ui.ultWhich || 0, key = ultOf(sel.char, w).key;
    if (key === 'throw' && ui.throwTarget) {
      const t = throwThing();
      if (throwDests(V, sel, t).some(([x, y]) => x === cell[0] && y === cell[1])) { act({ type: 'ult', uid: sel.id, which: w, x: t.x, y: t.y, tx: cell[0], ty: cell[1] }); ui.throwTarget = null; return; }
      ui.throwTarget = null; updateHighlights(); renderHint(); return;
    }
    const tg = ultTargets(V, sel, ui.wallOpt, w).find(p => p.x === cell[0] && p.y === cell[1]);
    if (tg && key === 'throw') { const tu = unitAt(V, cell[0], cell[1]); ui.throwTarget = tu ? tu.id : { ice: true, x: cell[0], y: cell[1] }; updateHighlights(); renderHint(); return; }
    if (key === 'ice' && tg) {
      // 冰块：点空格 = 放一块（再点一次收回）；点敌人 = 砸一块（可以连点同一个人）；用满自动发动
      const picks = ui.icePicks || (ui.icePicks = []), hit = tg.opt === 'smash';
      const i = hit ? -1 : picks.findIndex(p => !p.hit && p.x === cell[0] && p.y === cell[1]);
      if (i >= 0) { picks.splice(i, 1); toast(tr('收回了这块冰')); } else picks.push({ x: cell[0], y: cell[1], hit });
      Sfx.play('select');
      if (picks.length >= ultOf(sel.char, w).count) { placeIce(sel, w); return; }
      updateHighlights(); renderActions(); renderHint(); return;
    }
    const previewKeys = ['firewall', 'blast', 'jet', 'puddle'];
    if (tg && previewKeys.includes(key) && e.pointerType !== 'mouse' && String(ui.ultPreview) !== String(cell)) { ui.ultPreview = cell; ui.hover = cell; updateHighlights(); toast(tr('再点一次确认')); return; }
    if (key === 'ice' && (ui.icePicks || []).length) { toast(tr('冰块只能放在小雪周围 5×5 里的空格，或者砸这个范围里的敌人')); Sfx.play('deny'); return; }   // 点歪了不取消，已经选的冰块留着
    if (tg) { ui.ultPreview = null; act({ type: 'ult', uid: sel.id, which: w, x: cell[0], y: cell[1], opt: tg.opt != null ? tg.opt : ui.wallOpt }); return; }
    ui.mode = null; renderActions(); renderHint();
  }
  if (sel && canIAct() && (!ui.mode || ui.mode === 'atk') && cell && !u && iceTargets(V, sel).some(([x, y]) => x === cell[0] && y === cell[1])) { act({ type: 'attack', uid: sel.id, x: cell[0], y: cell[1] }); return; }
  if (sel && canIAct() && ui.mode === 'atk' && u) {
    if (attackTargets(V, sel).some(t => t.id === u.id)) { act({ type: 'attack', uid: sel.id, x: u.x, y: u.y }); return; }
    ui.mode = null;
  }
  if (sel && canIAct() && !ui.mode && cell && !u && moveCells(V, sel).some(([x, y]) => x === cell[0] && y === cell[1])) { act({ type: 'move', uid: sel.id, x: cell[0], y: cell[1] }); return; }
  if (u && u.side === me) {
    if (sel && canIAct() && CHARS[sel.char].heal && u.id !== sel.id && attackTargets(V, sel).some(t => t.id === u.id) && ui.mode === 'atk') { act({ type: 'attack', uid: sel.id, x: u.x, y: u.y }); return; }
    ui.sel = u.id; ui.mode = null; Sfx.play('select');
    if (Tutorial.active) Tutorial.notify('select', ui, S);
  } else if (u) {
    const p = Board3D.unitScreen(u.id); openPopup(u, p.x, p.y);
  } else { ui.sel = null; ui.mode = null; }
  sync3D(); renderAll();
}

// 投掷第二步要扔的东西：角色（存 id）或冰块（{ ice, x, y }）
function throwThing() { const t = ui.throwTarget; return t == null ? null : typeof t === 'object' ? t : V.units.find(v => v.id === t); }
function placeIce(sel, w) {
  const P = ui.icePicks || [];
  if (!P.length) return;
  act({ type: 'ult', uid: sel.id, which: w, x: P[0].x, y: P[0].y, cells: P.filter(p => !p.hit).map(p => [p.x, p.y]), hits: P.filter(p => p.hit).map(p => [p.x, p.y]) });
}
function iceHint(u) {
  const U = ultOf(u.char, ui.ultWhich || 0), P = ui.icePicks || [];
  if (!P.length) return tr(`{0} 块冰，每块自己选，范围是周围 {1}×{2}：<b>点空格</b> = 放下挡路 · <b>点敌人</b> = 砸 {3} 点（可以连点）`, [U.count, 2 * U.reach + 1, 2 * U.reach + 1, U.dmg]);
  const put = P.filter(p => !p.hit).length, hits = {};
  P.filter(p => p.hit).forEach(p => { const n = CHARS[unitAt(V, p.x, p.y).char].name; hits[n] = (hits[n] || 0) + 1; });
  const parts = [put ? tr(`放 {0} 块`, [put]) : '', ...Object.entries(hits).map(([n, k]) => tr(`砸 {0} ×{1}`, [n, k]))].filter(Boolean);
  return tr(`已选：{0} —— <b>继续点</b>范围里的空格或敌人，还剩 <b>{1}</b> 块，用满自动发动`, [parts.join(' · '), U.count - P.length]);
}

// ---------- 输入：卡片拖拽（布阵）/ 点卡片选人 ----------
let cardDrag = null;
function onCardDown(e, c, u, el) {
  if (e.target.closest('.ibtn')) return;
  if (V.phase === 'battle') {
    if (!u || u.hp <= 0) return;
    if (ui.pickJob) return;
    ui.sel = u.id; ui.mode = null; Sfx.play('select');
    if (Tutorial.active) Tutorial.notify('select', ui, S);
    sync3D(); renderAll(); return;
  }
  if (V.phase !== 'setup' || (V.setup[mySide()] && V.setup[mySide()].ready)) return;
  if (ui.pickJob) { assignJob(c, ui.pickJob); ui.pickJob = null; return; }
  ui.setupChar = c; Sfx.play('select');
  cardDrag = { kind: 'char', c, x: e.clientX, y: e.clientY, moved: false };
  startGhost(e, `${face(c)}`);
}
function onJobDown(e, j) {
  e.preventDefault();
  cardDrag = { kind: 'job', j, x: e.clientX, y: e.clientY, moved: false };
  startGhost(e, '', jobMark(j));
}
function startGhost(e, style, text = '') {
  const g = $('dragGhost'); g.setAttribute('style', style); g.textContent = text;
  if (text) { g.style.background = '#fbf6ea'; g.style.color = '#111'; g.style.fontSize = '44px'; g.style.fontWeight = '900'; g.style.display = 'none'; g.style.placeItems = 'center'; g.style.width = '60px'; g.style.height = '76px'; }
  g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
}
window.addEventListener('pointermove', (e) => {
  if (!cardDrag) return;
  if (!cardDrag.moved && Math.hypot(e.clientX - cardDrag.x, e.clientY - cardDrag.y) > 8) { cardDrag.moved = true; $('dragGhost').style.display = cardDrag.kind === 'job' ? 'grid' : 'block'; }
  if (!cardDrag.moved) return;
  const g = $('dragGhost'); g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
  if (cardDrag.kind === 'char') {
    const nd = setupDropCell(e.clientX, e.clientY - (e.pointerType === 'mouse' ? 0 : 30));
    if (String(nd) !== String(ui.dropCell)) { ui.dropCell = nd; updateHighlights(); }
  }
});
window.addEventListener('pointerup', (e) => {
  if (!cardDrag) return;
  const d = cardDrag; cardDrag = null; $('dragGhost').style.display = 'none';
  if (d.kind === 'char') {
    if (d.moved && ui.dropCell) placeChar(d.c, ui.dropCell[0]);
    ui.dropCell = null; sync3D(); renderAll();
  } else if (d.kind === 'job') {
    if (!d.moved) { ui.pickJob = ui.pickJob === d.j ? null : d.j; renderTeam(); return; }
    const card = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tcard');
    if (card) { const idx = [...$('teamBar').children].indexOf(card); const c = V.picks[mySide()][idx]; if (c) assignJob(c, d.j); }
  }
});
// 布阵：手指 / 鼠标落在棋盘任何地方，都吸到最近的一个出生格（不用对准那一小格）
function setupDropCell(cx, cy) {
  const p = Board3D.boardPoint(cx, cy), c = p && Board3D.cellAtPoint(p);
  if (!c) return null;
  const x = SETUP_X.reduce((b, sx) => Math.abs(sx - c[0]) < Math.abs(b - c[0]) ? sx : b, SETUP_X[0]);
  return [x, HOME_Y[mySide()]];
}
function placeChar(c, x) {
  if (Tutorial.active && !Tutorial.allow({ type: 'place', c, x })) { toast(tr('先跟着学姐的手来～')); Sfx.play('deny'); sync3D(); renderAll(); return; }
  for (const k in ui.setup.place) if (ui.setup.place[k] === x) delete ui.setup.place[k];
  ui.setup.place[c] = x; Sfx.play('move'); ui.setupChar = null;
  const next = V.picks[mySide()].find(k => ui.setup.place[k] == null); if (next) ui.setupChar = next;
  sync3D(); renderAll();
  if (Tutorial.active) Tutorial.notify({ type: 'place', c, x }, ui, S);
}
function assignJob(c, j) {
  if (Tutorial.active && !Tutorial.allow({ type: 'job', c, j })) { toast(tr('先跟着学姐的手来～')); Sfx.play('deny'); return; }
  for (const k in ui.setup.jobs) if (ui.setup.jobs[k] === j) delete ui.setup.jobs[k];
  ui.setup.jobs[c] = j; Sfx.play('select'); renderAll();
  if (Tutorial.active) Tutorial.notify({ type: 'job', c, j }, ui, S);
}

// ---------- 特效播放 ----------
let cutinUntil = 0;
function unitIdAt(x, y) { const u = V.units.find(v => v.x === x && v.y === y && v.hp > 0) || V.units.find(v => v.x === x && v.y === y); return u ? u.id : null; }
function floatText(id, text, cls, delay = 0, dy = 0) {
  setTimeout(() => {
    const p = id != null ? Board3D.unitScreen(id) : null; if (!p) return;
    const el = document.createElement('div'); el.className = 'ftxt ' + cls; el.textContent = text;
    el.style.left = p.x + 'px'; el.style.top = (p.y + dy) + 'px'; $('tags').appendChild(el);
    setTimeout(() => el.remove(), /tip|laugh|miss/.test(cls) ? 1700 : 1200);
  }, delay);
}
function bubbleAt(id, text, life = 2200, delay = 0) {
  setTimeout(() => {
    const p = Board3D.unitScreen(id); if (!p) return;
    const el = document.createElement('div'); el.className = 'bubble'; el.textContent = text;
    el.style.left = p.x + 'px'; el.style.top = (p.y - 26) + 'px'; $('tags').appendChild(el);
    el.dataset.uid = id;    // onFrame 里每帧跟着角色走
    setTimeout(() => el.remove(), life);
  }, delay);
}
function playFx(list) {
  const me = mySide();
  let delay = 0, from = null;
  const ult = list.find(e => e.k === 'ult');
  if (ult) { cutIn(ult); delay = 1150; from = [ult.fx, ult.fy]; }
  for (const e of list) {
    if (e.k === 'move') {
      if (ui.justDragged === e.id) { Board3D.dust([e.x, e.y]); Sfx.play('move'); ui.justDragged = null; }
      else Board3D.hop(e.id, [e.fx, e.fy], [e.x, e.y]);
    }
    if (e.k === 'atk') {
      from = [e.fx, e.fy];
      const att = unitIdAt(e.fx, e.fy), far = cheb({ x: e.fx, y: e.fy }, e) > 1;
      Board3D.lunge(att, [e.x, e.y]);
      if (far) Board3D.projectile(e.el, [e.fx, e.fy], [e.x, e.y], 120, 260);
      delay = Math.max(delay, far ? 360 : 200);
      if (e.el === 'heal') { Board3D.sticker('heal', [e.x, e.y], delay); setTimeout(() => Sfx.play('heal'), delay); }
      else Board3D.sticker(e.el, [e.x, e.y], delay, 700, 0.75, 3, 1.1);
    }
    if (e.k === 'dmg') {
      const id = unitIdAt(e.x, e.y);
      Board3D.hit(id, from, e.adv > 0 ? 1.5 : 1, delay);
      floatText(id, `-${e.n}`, 'dmg' + (e.adv > 0 ? ' adv' : ''), delay);
      const notes = [...(e.adv > 0 ? [tr('克制！')] : e.adv < 0 ? [tr('被克')] : []), ...(e.notes || [])];
      if (notes.length) floatText(id, notes.map(n => n.replace(/^羁绊·/, tr('羁绊 · '))).join('  ·  '), 'tip' + (e.adv > 0 ? ' adv' : ''), delay + 120, 40);   // 一行小长条
    }
    if (e.k === 'status') floatText(unitIdAt(e.x, e.y), e.text, 'tip ' + (e.good ? 'good' : 'bad'), delay + 500, 40);
    if (e.k === 'iceBreak') { ui.wallHoldUntil = Date.now() + delay + 150; setTimeout(() => { Board3D.syncWalls(V.walls.filter(w => V.t < w.until)); Board3D.confetti([e.x, e.y], 14); Board3D.shake(0.12); Sfx.play('hit'); }, delay + 150); }
    if (e.k === 'heal') { floatText(unitIdAt(e.x, e.y), `+${e.n}`, 'heal', delay); }
    if (e.k === 'ko') { const id = V.units.find(u => u.hp <= 0 && u.x === e.x && u.y === e.y)?.id; if (id != null) Board3D.ko(id, delay + 380); }
    if (e.k === 'ult') {
      const el = fxOf(CHARS[e.char]);
      if (e.iceThrow) {
        const it = e.iceThrow; ui.wallHoldUntil = Date.now() + delay + 500;
        Board3D.projectile('snow', [it.fx, it.fy], [it.x, it.y], delay, 420);
        setTimeout(() => { Board3D.syncWalls(V.walls.filter(w => V.t < w.until)); Board3D.shake(0.18); Board3D.confetti([it.x, it.y], 12); }, delay + 440);
      }
      if (e.iceMove) { ui.wallHoldUntil = Date.now() + delay + 700; setTimeout(() => Board3D.syncWalls(V.walls.filter(w => V.t < w.until)), delay + 700); }
      const UP = e.ult === 'prog' ? ultOf(e.char, e.which) : null;
      if (UP && UP.icon) {
        const key = e.char + '_' + e.which; Board3D.setImgTex(key, UP.icon);
        e.cells.forEach((c, i) => { if (c[0] !== e.fx || c[1] !== e.fy) Board3D.projectile('img:' + key, [e.fx, e.fy], c, delay + i * 90, 420); Board3D.sticker('img:' + key, c, delay + 380 + i * 90, 1200, 1.1, 1); });
      }
      else if (e.ult === 'ice') {
        if ((e.place || []).length) { ui.wallHoldUntil = Date.now() + delay; setTimeout(() => { Board3D.syncWalls(V.walls.filter(w => V.t < w.until)); e.place.forEach(c => Board3D.confetti(c, 6)); }, delay); }
        (e.hits || []).forEach((c, i) => Board3D.sticker('snow', c, delay + i * 160, 800, 1, 71 + i));
      }
      else if (e.ult === 'firewall') { ui.wallHoldUntil = Date.now() + delay; setTimeout(() => { Board3D.syncWalls(V.walls.filter(w => V.t < w.until)); Board3D.shake(0.15); e.cells.forEach(c => Board3D.confetti(c, 8)); Sfx.play('hit'); }, delay); }
      else if (e.ult === 'jet') { ui.wallHoldUntil = Date.now() + delay; e.cells.forEach((c, i) => Board3D.sticker('water', c, delay + i * 90, 800, 0.95, 21 + i, 0.6)); if (e.elec) e.cells.forEach((c, i) => Board3D.sticker('electric', c, delay + 120 + i * 90, 700, 0.7, 31 + i, 1.1)); setTimeout(() => Board3D.syncWalls(V.walls.filter(w => V.t < w.until)), delay + 200); }
      else if (e.ult === 'puddle') { ui.puddleHoldUntil = Date.now() + delay; e.cells.forEach((c, i) => Board3D.sticker('water', c, delay + i * 90, 700, 0.8, 41 + i, 0.4)); setTimeout(() => Board3D.syncPuddles((V.puddles || []).filter(p => V.t < p.until)), delay + 150); }
      else if (e.ult === 'blast') { ui.wallHoldUntil = Date.now() + delay; e.cells.forEach((c, i) => Board3D.sticker('fire', c, delay + i * 70, 900, 1, 51 + i)); setTimeout(() => Board3D.syncWalls(V.walls.filter(w => V.t < w.until)), delay + 200); }
      else if (!e.moves) e.cells.forEach((c, i) => Board3D.sticker(el, c, delay + i * 110, 1000, 1.05, 11 + i));
      // 通用位移：投掷 / 冲撞 / 飞行 / 换位 / 推开 / 吸过来
      if (e.moves) {
        const style = { throw: [1.7, 620, 1], fly: [2.2, 700, 0], dash: [0.25, 300, 0], slide: [0.15, 320, 0], hop: [0.6, 380, 0] };
        let extra = 0;
        e.moves.forEach((m, i) => {
          if (m.fx === m.x && m.fy === m.y) return;
          const [h, dur, spin] = style[m.kind] || style.hop, at = delay + (m.kind === 'slide' ? 260 : 0);
          Board3D.hop(m.id, [m.fx, m.fy], [m.x, m.y], h, dur, spin, at);
          if (m.kind === 'throw' || m.kind === 'slide') setTimeout(() => { Board3D.shake(0.18); Board3D.confetti([m.x, m.y], 12); }, at + dur);
          extra = Math.max(extra, (m.kind === 'slide' ? 260 : 0) + dur);
        });
        e.cells.forEach((c, i) => Board3D.sticker(el, c, delay + 200 + i * 110, 900, 0.9, 61 + i));
        delay += Math.min(extra, 650);
      }
      if (e.hpSwap) e.hpSwap.forEach((h, i) => floatText(h.id, tr(`血 {0} → {1}`, [h.from, h.to]), 'tip', delay + 300 + i * 120, 40));
      if (e.poison) Board3D.sticker('poison', e.poison, delay + 250, 1000);
      if (e.ult === 'chain' || e.ult === 'wave') delay += 150;
    }
    if (e.k === 'occupy') {
      const id = unitIdAt(e.x, e.y);
      Board3D.hit(id, null, 0.8, delay + 300);
      floatText(id, `-${e.dmg}`, 'dmg', delay + 300);
      floatText(id, tr(`占领 {0}/{1}`, [e.n, e.need]), 'tip adv', delay + 420, 40);
    }
    if (e.k === 'stuck') floatText(unitIdAt(e.x, e.y), tr('踩进水洼'), 'tip', delay + 300, 40);
    if (e.k === 'poisonTick') { const id = unitIdAt(e.x, e.y); Board3D.sticker('poison', [e.x, e.y], delay + 100, 800, 0.7, 77); floatText(id, `-${e.dmg}`, 'dmg', delay + 200); floatText(id, tr('毒发'), 'tip', delay + 320, 40); }
    if (e.k === 'curfew') { const id = unitIdAt(e.x, e.y); floatText(id, `-${e.dmg}`, 'dmg', delay + 400); }
    if (e.k === 'curfewStart') { banner(tr('宵禁开始'), tr('CURFEW · 每回合结束全员扣血'), '#6b7bb3', delay + 900); }
    if (e.k === 'memeStart') { const id = e.uid; bubbleAt(id, tr('……（想梗中）'), 20000); }
    if (e.k === 'meme') {
      document.querySelectorAll('.bubble').forEach(b => b.remove());
      bubbleAt(e.uid, tr(`「{0}」`, [e.text]), 2300);
      e.results.forEach((r, i) => {
        if (r.laughed) { Board3D.sticker('laugh', [r.x, r.y], 700 + i * 160, 1100); floatText(r.id, tr('噗哈哈！笑场'), 'laugh', 800 + i * 160); setTimeout(() => Sfx.play('laugh'), 750 + i * 160); }
        else floatText(r.id, tr('……没笑'), 'miss', 800 + i * 160);
      });
    }
    if (e.k === 'turn') { banner(e.side === me && role !== 'local' ? tr('你的回合') : role === 'local' ? tr(`{0}的回合`, [SIDE_NAME[e.side]]) : tr('对手回合'), e.side === me ? 'YOUR PHASE' : 'ENEMY PHASE', SIDE_COLOR[e.side], delay + 200); setTimeout(() => Sfx.play('turn'), delay + 200); }
    if (e.k === 'reveal') { banner(tr('翻开布阵'), 'DEPLOYMENT REVEALED', '#f2c230', 200); }
    if (e.k === 'dice') { const d = $('die' + e.side); d.classList.add('roll'); Sfx.play('select'); setTimeout(() => { d.classList.remove('roll'); d.textContent = e.n; }, 600); }
    if (e.k === 'tie') toast(tr('点数一样，重新掷！'));
    if (e.k === 'pauseReq' && e.side !== me) Sfx.play('turn');
    if (e.k === 'pauseDenied' && e.side === me) toast(tr('对方拒绝了暂停'));
    if (e.k === 'resumed') { toast(tr('游戏继续！')); Sfx.play('turn'); }
  }
  if (V.phase === 'over') setTimeout(showResult, delay + 1500);
}
// 教程最后一步关掉对话框后：显示"教程完成"
window.tutorialDone = function () {
  $('resK').textContent = 'TUTORIAL CLEAR'; $('resT').textContent = tr('教程完成'); $('resT').style.color = '#f2c230';
  $('resR').textContent = tr('你已经学会了选人、布阵、移动、普攻、大招和占领。联机在【联网大厅】，剧情在【开场剧情】。');
  $('btnAgain').textContent = tr('和幽灵学姐玩（简单）'); $('resultPanel').classList.add('on'); Sfx.play('win');
};
function showResult() {
  const me = mySide(), won = V.winner === me;
  $('resK').textContent = won ? 'OPERATION SUCCESS' : 'OPERATION FAILED';
  $('resT').textContent = role === 'local' ? tr(`{0}胜利`, [SIDE_NAME[V.winner]]) : won ? tr('胜利') : tr('败北');
  $('resT').style.color = SIDE_COLOR[V.winner];
  const tut = role === 'tutorial' && Tutorial.active ? Tutorial.onResult(won) : null; tutNext = tut ? tut.go : null;
  $('resR').textContent = tut ? tut.text : V.winReason;
  $('btnAgain').textContent = tut ? tut.next : role === 'guest' ? tr('请房主再来一局') : tr('再来一局');
  $('resultPanel').classList.add('on');
  Sfx.play(won || role === 'local' ? 'win' : 'lose');
  if (Tutorial.active) Tutorial.stop();
  if (role === 'ai' && won && School.me()) { const got = School.recordWin(aiLevel); if (got.length) setTimeout(() => showAchievements(got), 900); }
}
function banner(t, s, col, delay = 0) {
  setTimeout(() => {
    const b = $('banner'); $('bannerT').textContent = t; $('bannerS').textContent = s;
    b.style.background = `linear-gradient(90deg, transparent, ${col} 12%, ${col} 88%, transparent)`;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }, delay);
}
function cutIn(e) {
  const box = $('cutin'), d = CHARS[e.char], el = ELEMENTS[d.el];
  box.querySelector('img').src = IMG.full[e.char].src;
  box.querySelector('.band').style.background = `linear-gradient(100deg, ${el.color}, #f2c230 70%, #fff6d0)`;
  $('cutK').textContent = 'ULTIMATE'; $('cutN').textContent = e.name || d.ultName; $('cutC').textContent = `${d.name} · ${el.name}`;
  box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
  box.querySelectorAll('.band, .band2, img, .words').forEach(x => { x.style.animation = 'none'; void x.offsetWidth; x.style.animation = ''; });
  Sfx.play('ult'); cutinUntil = Date.now() + 1400;
  clearTimeout(box._h); box._h = setTimeout(() => box.classList.remove('show'), 1350);
}
