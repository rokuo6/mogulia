// PROTOTYPE - NOT FOR PRODUCTION
// TapTap 版专用的改动。网页版（Netlify）不受影响：只有打包脚本 dev/build-taptap.py 在页面里写了
// window.MOGULIA_TAPTAP = true 时才生效。
// TapTap 小游戏审核规范要点（2026-11 查）：
//  · 收集数据前先弹隐私说明，有「同意 / 不同意」，不能默认勾选；不能要姓名、手机号、地址
//  · 主要功能不能依赖跳转网页或第三方应用；联网游戏要 ICP 备案 → 先不放联网对战
const TAPTAP = typeof window !== 'undefined' && !!window.MOGULIA_TAPTAP;
const TapTap = {
  KEY: 'mogulia-privacy',
  consented() { try { return localStorage.getItem(this.KEY) === 'yes'; } catch (e) { return false; } },
  asked() { try { return !!localStorage.getItem(this.KEY); } catch (e) { return false; } },
  set(v) { try { localStorage.setItem(this.KEY, v); } catch (e) { /* 存不了就下次再问 */ } },

  // 隐私政策全文（中文；TapTap 大陆上架以简体中文为准）
  POLICY: `<h3>莫谷利亚魔法少女战棋 · 隐私政策</h3>
<p class="tt-dim">生效日期：2026 年 11 月 15 日</p>
<p>本游戏是个人开发的免费小游戏：没有内购，没有广告，不联网，也没有接入任何第三方 SDK。</p>
<p><b>我们不收集、不上传你的任何个人信息。</b>游戏里的数据只保存在你自己的设备上（浏览器本地存储），不会发送给开发者或任何第三方：</p>
<ul>
<li>设置：语言、是否静音</li>
<li>教程进度、成就</li>
<li>如果你在「莫谷利亚学园」入学：你自己起的昵称、密码（只保存加密后的结果，无法还原）、选的学部 / 学科 / 寄语，以及你做的自制角色和立绘</li>
</ul>
<p>请不要用真实姓名当昵称。「导出 / 导入学籍卡」只在你的设备上生成和读取文件。</p>
<p>清除游戏数据或卸载后，这些数据就会删除。你也可以随时在这里撤回同意，撤回后不能再入学，已经保存的学籍不受影响。</p>
<p>有问题可以在 TapTap 的游戏页面留言。</p>`,

  // 弹窗：first = 第一次打开时的询问（同意 / 不同意）；否则只是查看（关闭 / 撤回同意）
  show(first, after) {
    const old = document.getElementById('ttPrivacy'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ttPrivacy';
    const summary = first ? `<p>${tr('欢迎来到莫谷利亚！开始之前，请看一下隐私政策：本游戏不联网，不收集也不上传你的个人信息，存档只保存在你自己的设备上。')}</p>` : '';
    d.innerHTML = `<div class="tt-box">${summary}<div class="tt-policy">${this.POLICY}</div><div class="tt-btns">${first
      ? `<button class="btn" data-a="no">${tr('不同意')}</button><button class="btn accent" data-a="yes">${tr('同意')}</button>`
      : `${this.consented() ? `<button class="btn" data-a="revoke">${tr('撤回同意')}</button>` : `<button class="btn" data-a="yes">${tr('同意')}</button>`}<button class="btn accent" data-a="close">${tr('关闭')}</button>`}</div></div>`;
    document.body.appendChild(d);
    d.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'yes') this.set('yes'); else if (a === 'no' || a === 'revoke') this.set('no');
      d.remove(); if (after) after(a);
    });
  },
};

if (TAPTAP) {
  const css = document.createElement('style');
  css.textContent = `
#ttPrivacy { position: fixed; inset: 0; z-index: 200; background: rgba(10,8,6,.72); display: grid; place-items: center; padding: 16px; }
#ttPrivacy .tt-box { width: min(560px, 100%); max-height: 86vh; display: flex; flex-direction: column; gap: 10px; background: #fbf6ea; color: #1f1b16; padding: 18px 18px 14px; box-shadow: 0 10px 30px rgba(0,0,0,.4); }
#ttPrivacy .tt-policy { overflow: auto; font-size: 13px; line-height: 1.65; padding-right: 4px; }
#ttPrivacy h3 { margin: 0 0 4px; font-size: 16px; } #ttPrivacy ul { padding-left: 18px; margin: 6px 0; } #ttPrivacy p { margin: 6px 0; }
#ttPrivacy .tt-dim { color: #8a8170; font-size: 12px; }
#ttPrivacy .tt-btns { display: flex; gap: 10px; justify-content: flex-end; }
#ttPrivacyLink { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); font-size: 12px; color: var(--dim, #9a9283); background: none; border: 0; text-decoration: underline; cursor: pointer; z-index: 5; }
#mLobby { display: none !important; }`;
  document.head.appendChild(css);
  document.addEventListener('DOMContentLoaded', () => {
    const menu = document.getElementById('menu');
    if (menu) {
      const l = document.createElement('button'); l.id = 'ttPrivacyLink'; l.textContent = tr('隐私政策');
      l.onclick = () => TapTap.show(false); menu.appendChild(l);
    }
    if (!TapTap.asked()) setTimeout(() => TapTap.show(true), 400);
  });
}
