// PROTOTYPE - NOT FOR PRODUCTION
// 多语言（中 / 日 / EN）：中文是原文，代码里玩家看得到的中文都包成 tr('中文')。
// 日文、英文在 i18n-ja.js / i18n-en.js 里按"中文原句 → 译文"查；没翻的句子直接显示中文，不会坏。
// 模板句子：tr(`造成 {0} 点伤害`, [n]) —— 译文里同样写 {0}。数据说明里的 {dmg} 之类原样保留，之后再换成数字。
// 换语言 = 存起来、刷新页面（所有数据在加载时就按当前语言翻好）。
// 默认：存过的语言 → 浏览器是日文就日文 → 否则中文。
const LANGS = { zh: '中', ja: '日', en: 'EN' };
const LANG = (() => {
  try { const s = localStorage.getItem('mogulia-lang'); if (s && LANGS[s]) return s; } catch (e) { /* 无痕模式等 */ }
  const n = ((typeof navigator !== 'undefined' && navigator.language) || '').toLowerCase();
  return n.startsWith('ja') ? 'ja' : 'zh';
})();
const I18N = { ja: {}, en: {} };
const I18N_MISS = new Set();   // 开发用：这次运行里还没翻译的句子（控制台看 [...I18N_MISS]）
function tr(zh, vars) {
  let s = zh;
  if (LANG !== 'zh' && typeof zh === 'string') { const t = I18N[LANG][zh]; if (t != null) s = t; else I18N_MISS.add(zh); }
  if (vars) s = String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  return s;
}
function setLang(l) { try { localStorage.setItem('mogulia-lang', l); } catch (e) { /* 存不了就只换这一次 */ } location.reload(); }
// 写在 HTML 里的中文（按钮、标题……）：页面加载后按文字节点翻一遍，还有 title / placeholder
function trDom(root) {
  if (LANG === 'zh' || !root || typeof document === 'undefined') return;
  const cjk = /[一-鿿]/, w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const raw = n.nodeValue, t = raw.trim();
    if (!t || !cjk.test(t) || n.parentNode.closest('script,style')) continue;
    const x = I18N[LANG][t]; if (x != null) n.nodeValue = raw.replace(t, x); else I18N_MISS.add(t);
  }
  root.querySelectorAll('[title],[placeholder]').forEach(el => ['title', 'placeholder'].forEach(a => {
    const v = el.getAttribute(a); if (v && cjk.test(v)) { const x = I18N[LANG][v]; if (x != null) el.setAttribute(a, x); else I18N_MISS.add(v); }
  }));
}
if (typeof document !== 'undefined') {
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : LANG;
  document.addEventListener('DOMContentLoaded', () => {
    trDom(document.body); if (LANG !== 'zh') document.title = tr(document.title);
    // 主页右上角：语言按钮（和音量键并排）
    const menu = document.getElementById('menu'); if (!menu) return;
    const b = document.createElement('div'); b.id = 'langBox';
    b.innerHTML = `<button class="iconBtn" id="langBtn" title="Language">${LANGS[LANG]}</button><div id="langPop">${Object.keys(LANGS).map(k => `<button data-l="${k}" class="${k === LANG ? 'on' : ''}">${{ zh: '中文', ja: '日本語', en: 'English' }[k]}</button>`).join('')}</div>`;
    menu.appendChild(b);
    b.querySelector('#langBtn').onclick = (e) => { e.stopPropagation(); b.classList.toggle('open'); };
    b.querySelectorAll('[data-l]').forEach(x => x.onclick = () => { if (x.dataset.l !== LANG) setLang(x.dataset.l); else b.classList.remove('open'); });
    document.addEventListener('click', () => b.classList.remove('open'));
  });
}
