// PROTOTYPE - NOT FOR PRODUCTION
// 莫谷利亚学园：学园主页 / 申请入学 / 登录 / 录取通知书（PDF）/ 学籍页 / 成就。
// 账号只存在玩家自己的浏览器里（localStorage），密码只存加盐的 SHA-256，不上传到任何地方。
// 换设备用"导出学籍卡 / 导入学籍卡"（一个 .json 文件）。

// 学部和学科按原作设定（《莫谷利亚：最后的时光》）：初等部 / 中等部 / 高等部；综合部 / 艺术部 / 军事部。
// 作者要求：网站上只写名字，不写教室、各学部在哪里；未定案的世界设定一律不写。
const DIVISIONS = { primary: tr('初等部'), middle: tr('中等部'), high: tr('高等部') };
const COURSES = {
  general: { name: tr('综合部') },
  art: { name: tr('艺术部') },
  military: { name: tr('军事部') },
};
const deptName = (a) => (DIVISIONS[a.division] || '') + (COURSES[a.course] ? ' ' + COURSES[a.course].name : '');
const ACHIEVEMENTS = {
  adm: { name: tr('入学'), desc: tr('成为莫谷利亚学园的学生') },
  maker: { name: tr('造物主'), desc: tr('在角色工坊做出第一个自制角色') },
  easy: { name: tr('初级试炼'), desc: tr('在简单难度赢过幽灵学姐') },
  normal: { name: tr('中级试炼'), desc: tr('在普通难度赢过幽灵学姐') },
  hard: { name: tr('高级试炼'), desc: tr('在困难难度赢过幽灵学姐') },
  oldhall: { name: tr('旧校舍的约定'), desc: tr('在普通（或困难）难度赢过幽灵学姐——解锁番外剧情') },
};
const SCHOOL_NEWS = [
  ['11-12', tr('下学期初等部将迁至莫谷利亚号')],
  ['11-12', tr('莫谷祭筹备会议本周召开，各社团请尽快提交出展申请')],
  ['11-11', tr('艺术部开放时间调整')],
  ['11-09', tr('军事部本学期体能训练开始报名')],
  ['11-08', tr('总务处：新生校服请凭入学通知书领取')],
  ['11-07', tr('通知：旧校舍请勿擅自进入')],
];

const School = {
  KEY: 'moguriya-school-v1', SESS: 'moguriya-session',
  db() { try { return JSON.parse(localStorage.getItem(this.KEY)) || {}; } catch (e) { return {}; } },
  saveDb(db) { try { localStorage.setItem(this.KEY, JSON.stringify(db)); return true; } catch (e) { toast(tr('浏览器的存储空间满了：删掉一些自制角色的立绘再试')); return false; } },
  sessionId() { try { return localStorage.getItem(this.SESS); } catch (e) { return null; } },
  me() { const id = this.sessionId(); return id ? this.db()[id] || null : null; },
  update(fn) { const db = this.db(), id = this.sessionId(); if (!db[id]) return null; fn(db[id]); return this.saveDb(db) ? db[id] : null; },
  async hash(pw, salt) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + pw));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  },
  async register({ name, pw, division, course, dorm, motto }) {
    const db = this.db();
    if (Object.values(db).some(a => a.name === name)) return tr('这个名字已经有人用了，换一个吧');
    let id; do { id = 'MG' + String(Math.floor(Math.random() * 1000000)).padStart(6, '0'); } while (db[id]);
    const salt = Math.random().toString(36).slice(2);
    db[id] = { id, name, division, course, dorm: !!dorm, motto: motto || '', salt, hash: await this.hash(pw, salt), joined: Date.now(), wins: {}, ach: ['adm'], customs: [] };
    if (!this.saveDb(db)) return tr('保存失败');
    localStorage.setItem(this.SESS, id);
    return db[id];
  },
  async login(nameOrId, pw) {
    const db = this.db(), a = db[nameOrId.toUpperCase()] || Object.values(db).find(x => x.name === nameOrId);
    if (!a || a.hash !== await this.hash(pw, a.salt)) return tr('名字 / 学号或密码不对');
    localStorage.setItem(this.SESS, a.id); return a;
  },
  logout() { try { localStorage.removeItem(this.SESS); } catch (e) { /* ignore */ } },
  // 人机胜利：返回新解锁的成就
  recordWin(level) {
    const before = (this.me() || {}).ach || [], got = [];
    const a = this.update(acc => {
      acc.wins[level] = (acc.wins[level] || 0) + 1;
      const add = (k) => { if (!acc.ach.includes(k)) { acc.ach.push(k); got.push(k); } };
      if (ACHIEVEMENTS[level]) add(level);
      if (acc.wins.normal || acc.wins.hard) add('oldhall');          // 作者改的：赢过普通难度就解锁番外
    });
    return a ? got.filter(k => !before.includes(k)) : [];
  },
  addAch(k) { const got = []; this.update(acc => { if (!acc.ach.includes(k)) { acc.ach.push(k); got.push(k); } }); return got; },
  exportCard() {
    const a = this.me(); if (!a) return;
    const blob = new Blob([JSON.stringify({ moguriya: 1, account: a })], { type: 'application/json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = tr(`学籍卡-{0}.moguriya.json`, [a.name]); link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  },
  importCard(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result), a = d.account;
        if (!d.moguriya || !a || !a.id || !a.hash) throw new Error('bad');
        const db = this.db();
        if (db[a.id] && !confirm(tr(`这台设备上已经有 {0} 的学籍了，用导入的覆盖吗？`, [db[a.id].name]))) return;
        db[a.id] = a; if (this.saveDb(db)) { localStorage.setItem(this.SESS, a.id); toast(tr(`欢迎回来，{0}！`, [a.name])); SchoolUI.page('profile'); }
      } catch (e) { toast(tr('这不是莫谷利亚的学籍卡文件')); }
    };
    r.readAsText(file);
  },
};

// ---------- 录取通知书：画在画布上，再打包成一页 PDF（不用任何外部库）----------
function drawLetter(a) {
  const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), SEA = '#0b4f7c', SEA2 = '#1b7fb5', GOLD = '#c99a3b';
  g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, W, H);
  // 海浪底纹
  g.strokeStyle = 'rgba(27,127,181,.07)'; g.lineWidth = 3;
  for (let y = 300; y < H; y += 46) { g.beginPath(); for (let x = 0; x <= W; x += 20) g.lineTo(x, y + Math.sin(x / 60 + y) * 9); g.stroke(); }
  // 抬头
  const hg = g.createLinearGradient(0, 0, W, 0); hg.addColorStop(0, SEA); hg.addColorStop(1, SEA2);
  g.fillStyle = hg; g.fillRect(0, 0, W, 250); g.fillStyle = GOLD; g.fillRect(0, 250, W, 10);
  crestOn(g, 150, 125, 92, '#fff');
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.font = '900 62px "Microsoft YaHei", sans-serif'; g.fillText(tr('莫谷利亚学园'), 270, 100);
  g.font = '700 30px Georgia, serif'; g.fillText('MOGURIYA SCHOOL  ·  ABOARD THE MOGURIYA', 272, 168);
  // 标题
  g.fillStyle = SEA; g.textAlign = 'center'; g.font = '900 96px "Microsoft YaHei", sans-serif'; g.fillText(tr('入 学 通 知 书'), W / 2, 400);
  g.font = 'italic 34px Georgia, serif'; g.fillStyle = '#5a6b78'; g.fillText('Notice of Admission', W / 2, 470);
  g.strokeStyle = GOLD; g.lineWidth = 3; g.beginPath(); g.moveTo(330, 510); g.lineTo(910, 510); g.stroke();
  // 正文
  g.textAlign = 'left'; g.fillStyle = '#1d2a33';
  g.font = '700 44px "Microsoft YaHei", sans-serif'; g.fillText(tr(`{0} 同学：`, [a.name]), 130, 610);
  const dept = deptName(a) || tr('中等部 综合部');
  const body = [
    tr(`你好！经莫谷利亚学园审核，`),
    tr(`你已被录取为本学园【{0}】学生。`, [dept]),
    tr(`请于开学当日携本通知书登上莫谷利亚号报到。`),
    tr(`报到后请到总务处领取校服{0}。`, [a.dorm ? tr('，并办理宿舍入住手续') : '']),
    tr(`学园生活包括课程学习、社团活动与莫谷祭等。`),
    tr(`如在生活上遇到困难，请随时联系老师或高年级同学。`),
    ``,
    tr(`欢迎你来到莫谷利亚。`),
  ];
  g.font = '400 38px "Microsoft YaHei", sans-serif';
  body.forEach((ln, i) => g.fillText(ln, 130, 700 + i * 70));
  if (a.motto) { g.fillStyle = '#5a6b78'; g.font = 'italic 34px "Microsoft YaHei", serif'; g.fillText(tr(`入学寄语：「{0}」`, [a.motto.slice(0, 22)]), 130, 700 + body.length * 70 + 20); }
  // 学号框
  g.fillStyle = 'rgba(11,79,124,.08)'; g.fillRect(130, 1330, 560, 230); g.strokeStyle = SEA; g.lineWidth = 3; g.strokeRect(130, 1330, 560, 230);
  g.fillStyle = SEA; g.font = '700 34px "Microsoft YaHei", sans-serif';
  const d = new Date(a.joined);
  [tr(`学号：{0}`, [a.id]), tr(`学部：{0}　学科：{1}`, [DIVISIONS[a.division] || tr('中等部'), (COURSES[a.course] || COURSES.general).name]), tr(`住宿：{0}`, [a.dorm ? tr('申请住宿') : tr('走读')]), tr(`日期：{0} 年 {1} 月 {2} 日`, [d.getFullYear(), d.getMonth() + 1, d.getDate()])]
    .forEach((ln, i) => g.fillText(ln, 160, 1380 + i * 52));
  // 落款 + 红色公章
  g.textAlign = 'right'; g.fillStyle = '#1d2a33'; g.font = '700 40px "Microsoft YaHei", sans-serif'; g.fillText(tr('莫谷利亚学园 招生办公室'), 1110, 1400);
  g.save(); g.translate(1010, 1500); g.rotate(-.18); g.strokeStyle = 'rgba(200,40,40,.85)'; g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 110, 0, 7); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 92, 0, 7); g.stroke(); g.fillStyle = 'rgba(200,40,40,.85)'; g.textAlign = 'center';
  g.font = '900 28px "Microsoft YaHei", sans-serif'; tr('莫谷利亚学园招生专用章').split('').forEach((ch, i, arr) => { const ang = -1.3 + i / (arr.length - 1) * 2.6; g.save(); g.rotate(ang); g.fillText(ch, 0, -70); g.restore(); });
  g.font = '900 56px serif'; g.fillText('★', 0, 22); g.restore();
  g.fillStyle = SEA; g.fillRect(0, H - 60, W, 60); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '400 24px "Microsoft YaHei", sans-serif';
  g.fillText(tr('莫谷利亚学园 · 莫谷利亚号'), W / 2, H - 30);
  return c;
}
// 学园徽章：圆环 + 锚 + 灯塔光
function crestOn(g, x, y, r, col) {
  g.save(); g.translate(x, y); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = r * .07;
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.lineWidth = r * .03; g.beginPath(); g.arc(0, 0, r * .86, 0, 7); g.stroke();
  g.lineWidth = r * .09; g.lineCap = 'round';
  g.beginPath(); g.arc(0, -r * .5, r * .11, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(0, -r * .38); g.lineTo(0, r * .5); g.moveTo(-r * .3, -r * .22); g.lineTo(r * .3, -r * .22); g.stroke();
  g.beginPath(); g.arc(0, r * .1, r * .42, .15 * Math.PI, .85 * Math.PI); g.stroke();
  g.restore();
}
// 一页 PDF：A4（595×842pt），整页放一张 JPEG
function canvasToPdf(cv) {
  const jpg = atob(cv.toDataURL('image/jpeg', .92).split(',')[1]);
  const parts = [], offs = []; let len = 0;
  const push = (str) => { parts.push(str); len += str.length; };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n${jpg}\nendstream`);
  const content = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = len;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const all = parts.join(''), bytes = new Uint8Array(all.length);
  for (let i = 0; i < all.length; i++) bytes[i] = all.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: 'application/pdf' });
}
function downloadLetter(a) {
  const link = document.createElement('a'); link.href = URL.createObjectURL(canvasToPdf(drawLetter(a)));
  link.download = tr(`莫谷利亚学园入学通知书-{0}.pdf`, [a.name]); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

// ---------- 学园网站界面 ----------
const CREST_SVG = (s = 44, col = '#fff') => `<svg viewBox="-50 -50 100 100" width="${s}" height="${s}"><g fill="none" stroke="${col}" stroke-linecap="round"><circle r="46" stroke-width="5"/><circle r="39" stroke-width="2"/><circle cy="-23" r="5" stroke-width="5"/><path d="M0-17V24M-14-10H14" stroke-width="5"/><path d="M-19 8a20 20 0 0 0 38 0" stroke-width="5"/></g></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SchoolUI = {
  mount() {
    if ($('school')) return;
    const sec = document.createElement('section'); sec.id = 'school'; sec.className = 'screen';
    sec.innerHTML = tr(`<header class="sc-top"><div class="sc-brand" data-go="home">{0}<div><b>莫谷利亚学园</b><small>MOGURIYA SCHOOL</small></div></div>
      <nav class="sc-nav"><a data-go="home">首页</a><a data-go="about">学园概况</a><a data-go="colleges">学部学科</a><a data-go="apply">招生入学</a><a data-go="life">校园生活</a></nav>
      <div class="sc-right"><button class="sc-btn ghost" id="scWho" data-go="login">在校生登录</button><button class="sc-btn ghost" id="scBack">← 返回游戏</button></div></header>
      <main class="sc-body" id="scBody"></main>`, [CREST_SVG(46)]);
    document.body.appendChild(sec);
    sec.addEventListener('click', (e) => { const go = e.target.closest('[data-go]'); if (go) { e.preventDefault(); this.page(go.dataset.go); } });
    $('scBack').onclick = () => { show('menu'); refreshSchoolBtn(); };
  },
  open(p) { this.mount(); show('school'); this.page(p || (School.me() ? 'profile' : 'home')); },
  page(p) {
    const a = School.me(), body = $('scBody');
    $('scWho').textContent = a ? tr(`学籍：{0}`, [a.name]) : tr('在校生登录'); $('scWho').dataset.go = a ? 'profile' : 'login';
    document.querySelectorAll('.sc-nav a').forEach(x => x.classList.toggle('on', x.dataset.go === p));
    body.scrollTop = 0; $('school').scrollTop = 0;
    if (p === 'apply' && a) p = 'profile';
    body.innerHTML = (this[p] || this.home).call(this, a);
    if (this['after_' + p]) this['after_' + p](a);
  },
  home() {
    return tr(`<section class="sc-hero"><div class="sc-waves"></div><div class="sc-hero-in">
        <div class="sc-kick">MOGURIYA SCHOOL · 莫谷利亚号</div>
        <h1>莫谷利亚学园</h1><p>本年度新生入学申请受理中<br>初等部 · 中等部 · 高等部　｜　综合部 · 艺术部 · 军事部</p>
        <div class="sc-cta"><button class="sc-btn big" data-go="apply">申请入学 APPLY NOW →</button><button class="sc-btn ghost big" data-go="login">在校生登录</button></div></div>
        <div class="sc-light"></div></section>
      <section class="sc-grid">
        <div class="sc-card"><h3>学园新闻 NEWS</h3><ul class="sc-news">{0}</ul></div>
        <div class="sc-card sc-apply"><h3>招生简章 ADMISSIONS</h3><p>填写入学申请后即可收到<b>入学通知书（PDF）</b>。</p>
          <ol><li>在线填写入学申请</li><li>领取入学通知书</li><li>开学当日登上莫谷利亚号报到</li><li>到总务处领取校服、办理宿舍入住</li></ol>
          <button class="sc-btn" data-go="apply">立即申请 →</button></div>
      </section>
      {1}
      <footer class="sc-foot">{2} 莫谷利亚学园 · 莫谷利亚号　|　本站账号只保存在你自己的浏览器里</footer>`, [SCHOOL_NEWS.map(([d, t]) => `<li><time>${d}</time>${t}</li>`).join(''), this.collegesHtml(), CREST_SVG(30, '#9cc8e4')]);
  },
  collegesHtml() {
    return tr(`<section class="sc-colleges"><h2>学部与学科 DIVISIONS</h2>
      <div class="sc-cgrid">{0}</div>
      <div class="sc-cgrid" style="margin-top:10px">{1}</div></section>`, [Object.values(DIVISIONS).map(n => `<div class="sc-col" style="--c:#1b7fb5"><i></i><b>${n}</b></div>`).join(''), Object.values(COURSES).map(c => `<div class="sc-col" style="--c:#c99a3b"><i></i><b>${c.name}</b></div>`).join('')]);
  },
  about() { return tr(`<section class="sc-page"><h2>学园概况</h2><p>莫谷利亚学园设初等部、中等部、高等部，学科有综合部、艺术部与军事部。</p>{0}</section>`, [this.collegesHtml()]); },
  colleges() { return `<section class="sc-page">${this.collegesHtml()}</section>`; },
  life() { return tr(`<section class="sc-page"><h2>校园生活</h2><ul class="sc-news"><li><time>莫谷祭</time>每年一次的校园祭，各社团都会出展</li><li><time>社团</time>乐队、日常脱退委员会……欢迎新生加入</li><li><time>提醒</time>旧校舍请勿擅自进入</li></ul></section>`); },
  apply() {
    return tr(`<section class="sc-page sc-form"><h2>入学申请表 <small>APPLICATION FORM</small></h2>
      <label>姓名 / 昵称<input id="apName" maxlength="8" placeholder="最多 8 个字"></label>
      <label>密码<input id="apPw" type="password" maxlength="32" placeholder="至少 4 位"></label>
      <label>确认密码<input id="apPw2" type="password" maxlength="32"></label>
      <label>申请学部<select id="apDiv">{0}</select></label>
      <label>志望学科<select id="apCourse">{1}</select></label>
      <label class="sc-check"><input type="checkbox" id="apDorm" checked> 申请住宿</label>
      <label>入学寄语（选填）<input id="apMotto" maxlength="22" placeholder="想对新学期的自己说的话"></label>
      <label class="sc-check"><input type="checkbox" id="apOk"> 我已阅读并遵守莫谷利亚学园学生守则</label>
      <p class="sc-note">记不清自己是怎么来到这里的？没关系，很多新生都是这样。<br>账号只保存在这台设备的这个浏览器里，不会上传；换设备时可以在学籍页导出学籍卡。</p>
      <button class="sc-btn big" id="apGo">提交申请 →</button><div class="sc-err" id="apErr"></div></section>`, [Object.entries(DIVISIONS).map(([k, n]) => `<option value="${k}" ${k === 'middle' ? 'selected' : ''}>${n}</option>`).join(''), Object.entries(COURSES).map(([k, c]) => `<option value="${k}">${c.name}</option>`).join('')]);
  },
  after_apply() {
    // TapTap 版：审核要求不要姓名 → 只写「昵称」；没同意隐私政策先弹窗
    if (TAPTAP) { const lb = $('apName').closest('label'); if (lb && lb.firstChild) lb.firstChild.nodeValue = tr('昵称'); }
    $('apGo').onclick = async () => {
      if (TAPTAP && !TapTap.consented()) return TapTap.show(true, (a) => { if (a === 'yes') $('apGo').click(); else $('apErr').textContent = tr('需要同意隐私政策才能入学'); });
      const name = $('apName').value.trim(), pw = $('apPw').value, err = (m) => { $('apErr').textContent = m; };
      if (!name) return err(tr('请填写姓名 / 昵称')); if (pw.length < 4) return err(tr('密码至少 4 位')); if (pw !== $('apPw2').value) return err(tr('两次密码不一样'));
      if (!$('apOk').checked) return err(tr('请先勾选遵守学生守则'));
      const r = await School.register({ name, pw, division: $('apDiv').value, course: $('apCourse').value, dorm: $('apDorm').checked, motto: $('apMotto').value.trim() });
      if (typeof r === 'string') return err(r);
      Sfx.play('win'); this.page('letter');
    };
  },
  letter(a) {
    if (!a) return this.login();
    return tr(`<section class="sc-page sc-letter"><div class="sc-conf">{0}</div><h2>恭喜你被录取了！</h2><p>这是你的入学通知书，可以下载成 PDF 保存或打印。</p>
      <div class="sc-letterImg"><img id="ltImg" alt="入学通知书"></div>
      <div class="sc-cta"><button class="sc-btn big" id="ltPdf">下载入学通知书 PDF</button><button class="sc-btn ghost big" data-go="profile">进入学籍页 →</button></div></section>`, [CREST_SVG(72, '#0b4f7c')]);
  },
  after_letter(a) { if (!a) return; $('ltImg').src = drawLetter(a).toDataURL('image/jpeg', .85); $('ltPdf').onclick = () => downloadLetter(a); },
  login() {
    return tr(`<section class="sc-page sc-form"><h2>在校生登录 <small>STUDENT LOGIN</small></h2>
      <label>姓名 / 学号<input id="lgName" maxlength="12"></label><label>密码<input id="lgPw" type="password" maxlength="32"></label>
      <button class="sc-btn big" id="lgGo">登录</button><div class="sc-err" id="lgErr"></div>
      <p class="sc-note">在别的设备注册过？<label class="sc-link">导入学籍卡<input type="file" id="lgImp" accept=".json,application/json" hidden></label>　还没有学籍？<a data-go="apply">申请入学</a></p></section>`);
  },
  after_login() {
    if (TAPTAP) { const lb = $('lgName') && $('lgName').closest('label'); if (lb && lb.firstChild) lb.firstChild.nodeValue = tr('昵称 / 学号'); }
    const go = async () => { const r = await School.login($('lgName').value.trim(), $('lgPw').value); if (typeof r === 'string') { $('lgErr').textContent = r; Sfx.play('deny'); return; } toast(tr(`欢迎回来，{0}！`, [r.name])); this.page('profile'); };
    $('lgGo').onclick = go; $('lgPw').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    $('lgImp').onchange = (e) => { if (e.target.files[0]) School.importCard(e.target.files[0]); };
  },
  profile(a) {
    if (!a) return this.login();
    const w = a.wins || {}, d = new Date(a.joined);
    return tr(`<section class="sc-page sc-profile">
      <div class="sc-idcard">{0}<div><div class="sc-kick">MOGURIYA SCHOOL · STUDENT ID</div><h2>{1}</h2>
        <p>学号 <b>{2}</b>　<b>{3}</b>　{4}　入学 {5}.{6}.{7}</p>{8}</div></div>
      <div class="sc-grid">
        <div class="sc-card"><h3>三项试炼 <small>（游戏：登录后和幽灵学姐玩）</small></h3><ul class="sc-trial">{9}</ul>
          {10}</div>
        <div class="sc-card"><h3>成就</h3><ul class="sc-ach">{11}</ul></div>
      </div>
      <div class="sc-card"><h3>角色工坊 <small>（自制角色只在「和幽灵学姐玩」和同屏对战出现）</small></h3><div id="pfCustoms"></div><button class="sc-btn" id="pfWork">进入角色工坊 →</button></div>
      <div class="sc-cta"><button class="sc-btn ghost" id="pfLetter">再下载一次入学通知书</button><button class="sc-btn ghost" id="pfExp">导出学籍卡</button>
        <label class="sc-btn ghost">导入学籍卡<input type="file" id="pfImp" accept=".json,application/json" hidden></label><button class="sc-btn ghost" id="pfOut">退出登录</button></div></section>`, [CREST_SVG(64, '#0b4f7c'), esc(a.name), a.id, deptName(a), a.dorm ? tr('住宿生') : tr('走读生'), d.getFullYear(), d.getMonth() + 1, d.getDate(), a.motto ? tr(`<p class="sc-motto">「{0}」</p>`, [esc(a.motto)]) : '', ['easy', 'normal', 'hard'].map(l => `<li class="${w[l] ? 'ok' : ''}"><b>${{ easy: tr('简单'), normal: tr('普通'), hard: tr('困难') }[l]}</b><span>${w[l] ? tr(`已通过 · 胜 {0} 场`, [w[l]]) : tr('未通过')}</span></li>`).join(''), a.ach.includes('oldhall') ? tr('<button class="sc-btn" id="pfStory">番外剧情：旧校舍的约定 →</button>') : tr('<p class="sc-note">在普通（或困难）难度赢过幽灵学姐，会解锁一段番外剧情。</p>'), Object.entries(ACHIEVEMENTS).map(([k, x]) => `<li class="${a.ach.includes(k) ? 'ok' : ''}"><b>${x.name}</b><small>${x.desc}</small></li>`).join('')]);
  },
  after_profile(a) {
    if (!a) return this.after_login();
    $('pfCustoms').innerHTML = (a.customs || []).length ? `<div class="sc-mini">${a.customs.map(c => `<div class="sc-minic"><img src="${c.img || ''}" alt=""><b>${esc(c.name)}</b></div>`).join('')}</div>` : tr('<p class="sc-note">还没有自制角色。</p>');
    $('pfWork').onclick = () => Workshop.openList();
    $('pfLetter').onclick = () => downloadLetter(a); $('pfExp').onclick = () => School.exportCard();
    $('pfImp').onchange = (e) => { if (e.target.files[0]) School.importCard(e.target.files[0]); };
    $('pfOut').onclick = () => { School.logout(); toast(tr('已退出登录')); this.page('home'); };
    if ($('pfStory')) $('pfStory').onclick = () => startStory(STORY_OLDHALL, tr('旧校舍'), 'school');
  },
};
// 主菜单上的入口按钮：登录了显示名字
function refreshSchoolBtn() {
  const b = $('mSchool'), a = School.me(); if (b) b.innerHTML = a ? tr(`莫谷利亚学园<small>学籍：{0} · 角色工坊 / 成就</small>`, [esc(a.name)]) : tr(`加入莫谷利亚<small>申请入学 · 领取入学通知书</small>`);
  const h = $('mAiHell'); if (h) h.hidden = !(a && a.ach.includes('oldhall'));   // 超困难：旧校舍番外之后解锁
}
// 成就弹窗
function showAchievements(keys) {
  if (!keys.length) return;
  let box = $('achPop'); if (!box) { box = document.createElement('div'); box.id = 'achPop'; document.body.appendChild(box); }
  const story = keys.includes('oldhall');
  box.innerHTML = tr(`<div class="ach-in">{0}<div class="ach-k">成就解锁 ACHIEVEMENT</div>{1}{2}
    <div class="ach-b">{3}<button class="sc-btn ghost" id="achOk">好的</button></div></div>`, [CREST_SVG(54, '#0b4f7c'), keys.map(k => `<div class="ach-n">${ACHIEVEMENTS[k].name}</div><div class="ach-d">${ACHIEVEMENTS[k].desc}</div>`).join(''), story ? tr('<div class="ach-d ach-hell">主菜单解锁了【超困难】</div>') : '', story ? tr('<button class="sc-btn" id="achStory">去旧校舍看看 →</button>') : '']);
  box.classList.add('on'); Sfx.play('win');
  $('achOk').onclick = () => box.classList.remove('on');
  refreshSchoolBtn();
  if (story) $('achStory').onclick = () => { box.classList.remove('on'); startStory(STORY_OLDHALL, tr('旧校舍'), 'menu'); };
}
