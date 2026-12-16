// PROTOTYPE - NOT FOR PRODUCTION
// 3D 场景：书桌上的纸板棋盘 + 立绘纸片人。固定视角，Three.js r128（全局 THREE）。
// 坐标：格子 (x, y) → 世界 X = x - c，Z = c - y（红方底线 y=0 靠近红方镜头）。

const Board3D = {
  ready: false, N: 6, side: 0,
  units: {}, overlays: [], walls: {}, tweens: [], parts: [], sprites: [],
  time: 0, last: 0, stopUntil: 0, shakeAmp: 0,
  texCache: {}, alphaCache: {},

  init(container) {
    if (!window.THREE) return false;
    this.N = N;
    this.container = container;
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputEncoding = THREE.sRGBEncoding;
    container.appendChild(r.domElement);
    this.renderer = r;
    const s = new THREE.Scene(); this.scene = s;
    s.background = new THREE.Color('#2a2622');
    s.fog = new THREE.Fog('#2a2622', 16, 34);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    s.add(new THREE.HemisphereLight('#fff6e6', '#5a4a3a', 0.75));
    const sun = new THREE.DirectionalLight('#fff3dc', 0.85);
    sun.position.set(-4, 9, 5); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
    sun.shadow.bias = -0.0008;
    s.add(sun);
    this.buildDesk(); this.buildBoard();
    this.ray = new THREE.Raycaster();
    window.addEventListener('resize', () => this.resize());
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.ready = true;
    requestAnimationFrame((t) => this.loop(t));
    return true;
  },

  // ---------- 纹理 ----------
  canvasTex(key, w, h, drawFn, repeat) {
    if (this.texCache[key]) return this.texCache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    drawFn(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    t.userData = { canvas: c };
    return this.texCache[key] = t;
  },
  buildDesk() {
    // 写满草稿的作业本桌面
    const tex = this.canvasTex('desk', 512, 512, (g, w, h) => {
      g.fillStyle = '#efe4cc'; g.fillRect(0, 0, w, h);
      const R = rng(77);
      for (let y = 24; y < h; y += 24) { g.strokeStyle = 'rgba(110,150,200,.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, y + (R() - .5)); g.lineTo(w, y + (R() - .5)); g.stroke(); }
      g.strokeStyle = 'rgba(210,90,90,.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(60, 0); g.lineTo(60, h); g.stroke();
      for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(120,100,70,${R() * .08})`; g.fillRect(R() * w, R() * h, 2, 2); }
    }, 6);
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    desk.rotation.x = -Math.PI / 2; desk.position.y = -0.26; desk.receiveShadow = true;
    this.scene.add(desk);
    // 散落的彩铅
    const cols = ['#e2582c', '#3b6fb6', '#e7c64a', '#5aa04a', '#b48ad6'];
    cols.forEach((c, i) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 6), new THREE.MeshStandardMaterial({ color: c, roughness: .6 }));
      p.rotation.z = Math.PI / 2; p.rotation.y = 0.3 + i * 0.25; p.position.set(5.6 + i * 0.25, -0.17, -2.8 + i * 0.5);
      p.castShadow = true; this.scene.add(p);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 6), new THREE.MeshStandardMaterial({ color: '#e8cfa0' }));
      tip.rotation.z = -Math.PI / 2; tip.position.set(1.775, 0, 0); p.add(tip);
    });
  },
  buildBoard() {
    const N = this.N, c = (N - 1) / 2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(N + 0.6, 0.26, N + 0.6), new THREE.MeshStandardMaterial({ color: '#b08a5a', roughness: 1 }));
    base.position.y = -0.13; base.receiveShadow = true; base.castShadow = true; this.scene.add(base); this.boardBase = base;
    const tile = (kind) => this.canvasTex('tile-' + kind, 256, 256, (g, w, h) => {
      const R = rng(kind.length * 31 + 5);
      g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h);
      if (kind === 'dark') hatch(g, (p) => p.rect(4, 4, w - 8, h - 8), '#a8946f', R, 9, -0.85, .45, 2.2);
      if (kind.startsWith('base')) {
        const col = kind === 'base0' ? '#c8463d' : '#3b6fb6';
        hatch(g, (p) => p.rect(6, 6, w - 12, h - 12), col, R, 11, .8, .3, 2.6);
        pline(g, [[w * .25, h * .52], [w * .5, h * .26], [w * .75, h * .52]], col, 6, R);
        prect(g, w * .32, h * .52, w * .36, h * .3, col, 5, R);
      }
      prect(g, 3, 3, w - 6, h - 6, '#6b5f4c', 2.4, R, 2, 1.5);
    });
    this.tiles = [];
    const geo = new THREE.BoxGeometry(0.97, 0.08, 0.97);
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
      const isBase = BASE[0][0] === x && BASE[0][1] === y ? 'base0' : BASE[1][0] === x && BASE[1][1] === y ? 'base1' : (x + y) % 2 === 0 ? 'dark' : 'light';
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tile(isBase), roughness: 1 }));
      m.position.set(x - c, 0.04, c - y); m.receiveShadow = true; m.userData.cell = [x, y];
      this.scene.add(m); this.tiles.push(m);
    }
  },
  // 换棋盘尺寸（6×6 ↔ 8×8）：拆掉旧格子重新铺，相机重新取景
  setSize(n) {
    if (n === this.N) return;
    this.scene.remove(this.boardBase); (this.tiles || []).forEach(m => this.scene.remove(m));
    for (const k in this.walls) this.scene.remove(this.walls[k]); this.walls = {};
    for (const k in (this.puddles || {})) this.scene.remove(this.puddles[k]); this.puddles = {};
    this.setHighlights({});
    this.N = n; this.buildBoard(); this.resize();
  },
  // 立绘纸片纹理：白色纸边 + 原图
  standeeTex(char) {
    const key = 'st-' + char;
    if (this.texCache[key]) return this.texCache[key];
    const img = IMG.full[char], pad = 18, w = img.naturalWidth + pad * 2, h = img.naturalHeight + pad * 2;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    // 白边：把剪影往 16 个方向偏移涂白
    const sil = document.createElement('canvas'); sil.width = w; sil.height = h;
    const sg = sil.getContext('2d'); sg.drawImage(img, pad, pad); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#fffdf6'; sg.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; g.drawImage(sil, Math.cos(a) * 12, Math.sin(a) * 12); }
    g.drawImage(img, pad, pad);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    this.alphaCache[char] = { data: g.getImageData(0, 0, w, h).data, w, h };
    return this.texCache[key] = t;
  },

  // ---------- 视角 ----------
  setSide(side) { this.side = side; this.resize(); for (const id in this.units) this.units[id].group.rotation.y = side === 1 ? Math.PI : 0; },
  resize() {
    if (!this.renderer) return;
    const w = this.container.clientWidth || innerWidth, h = this.container.clientHeight || innerHeight;
    this.renderer.setSize(w, h); this.camera.aspect = w / h;
    // 可用区域：顶部留给 HUD，底部留给角色卡和按钮
    // 底部按角色卡栏的实际高度留空（竖屏还要算上按钮行）
    const tb = document.getElementById('teamBar'), ab = document.getElementById('actionBar');
    const cardH = tb && tb.offsetHeight ? tb.offsetHeight + 16 : 190;
    const jt = document.getElementById('jobTray'), jobH = jt && jt.classList.contains('on') && h > w ? jt.offsetHeight + 12 : 0;   // 竖屏布阵：职业卡条也要让出来
    let top = Math.min(80, h * .12);
    let bottom = Math.min(h * (jobH ? .5 : .42), h > w ? cardH + (ab ? ab.offsetHeight + 16 : 70) + jobH : w > h * 1.6 ? cardH * 0.3 : cardH * 0.8);   // 宽屏：卡片在左下角，不挡棋盘
    if (h > w) {
      // 竖屏：直接量屏幕上 UI 实际占到哪——上面到 HUD / 提示条的下沿，下面到卡片 / 按钮 / 职业卡的上沿
      const vis = (id) => { const el = document.getElementById(id); if (!el || el.style.display === 'none' || !el.offsetHeight) return null; const r = el.getBoundingClientRect(); return r.height ? r : null; };
      const tops = ['teamBar', 'actionBar', 'jobTray'].map(vis).filter(Boolean).map(r => r.top);
      const bots = ['hudTL', 'hudTR'].map(vis).filter(Boolean).map(r => r.bottom);
      const hintEl = document.getElementById('hint'); if (hintEl) bots.push((parseFloat(getComputedStyle(hintEl).top) || 0) + 46);   // 提示条固定预留两行，不然换句话棋盘就跳
      if (tops.length) bottom = Math.max(60, h - Math.min(...tops) + 6);
      if (bots.length) top = Math.min(h * 0.3, Math.max(...bots) + 4);
      if (h - top - bottom < h * 0.34) top = Math.max(60, h - bottom - h * 0.34);   // 实在挤：让提示条压一点棋盘，也不把棋盘缩没了
    }
    this.camera.setViewOffset(w, h, 0, (bottom - top) / 2, w, h);   // 把画面中心往上挪到可用区域中间
    const dir = new THREE.Vector3(0, 0.84, 0.54).normalize(), flip = this.side === 1 ? -1 : 1;   // 偏俯视：前排不会把后排整个挡住
    this.camLook = new THREE.Vector3(0, 0, 0);
    const half = this.N / 2 + 0.35;
    const pts = [[-half, 0, -half], [half, 0, -half], [-half, 0, half], [half, 0, half], [-half, 1.8, -half * flip], [half, 1.8, -half * flip]].map(p => new THREE.Vector3(...p));
    let dist = 30;
    for (let d = 6; d <= 30; d += 0.2) {
      this.camera.position.set(0, dir.y * d, dir.z * d * flip); this.camera.lookAt(this.camLook); this.camera.updateMatrixWorld(); this.camera.updateProjectionMatrix();
      const ok = pts.every(p => { const s = p.clone().project(this.camera), sx = (s.x + 1) / 2 * w, sy = (1 - s.y) / 2 * h; return sx > 8 && sx < w - 8 && sy > top && sy < h - bottom; });
      if (ok) { dist = d; break; }
    }
    this.camBase = new THREE.Vector3(0, dir.y * dist, dir.z * dist * flip);
    this.camera.position.copy(this.camBase); this.camera.lookAt(this.camLook);
    this.camera.updateProjectionMatrix();
  },
  cellPos(x, y) { const c = (this.N - 1) / 2; return new THREE.Vector3(x - c, 0.08, c - y); },

  // ---------- 单位 ----------
  makeUnit(u) {
    const tex = this.standeeTex(u.char), img = tex.image, H = 1.6, W = H * img.width / img.height;
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: .9, emissive: new THREE.Color(0) });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
    plane.position.y = H / 2 + 0.06; plane.castShadow = true;
    plane.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.45 });
    plane.userData.unitId = u.id;
    const pivot = new THREE.Group(); pivot.add(plane);     // 绕底边旋转（击退后仰、倒下）
    group.add(pivot);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.3), new THREE.MeshStandardMaterial({ color: SIDE_COLOR[u.side], roughness: .8 }));
    stand.position.y = 0.035; stand.castShadow = true; group.add(stand);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.36), new THREE.MeshStandardMaterial({ color: '#b08a5a' }));
    back.position.set(0, 0.25, -0.12); back.rotation.x = -0.45; back.castShadow = true; group.add(back);
    group.rotation.y = this.side === 1 ? Math.PI : 0;
    this.scene.add(group);
    const p = this.cellPos(u.x, u.y); group.position.copy(p);
    return { id: u.id, char: u.char, side: u.side, group, pivot, plane, mat, H, cell: [u.x, u.y], off: new THREE.Vector3(), lift: 0, tilt: 0, flash: 0, dead: false, dragging: null };
  },
  // 用视图同步所有单位（list = [{id, char, side, x, y, ghost, frozen, selected}]）
  syncUnits(list) {
    const seen = new Set();
    for (const u of list) {
      seen.add(String(u.id));
      let U = this.units[u.id];
      if (!U || U.char !== u.char) { if (U) this.removeUnit(u.id); U = this.units[u.id] = this.makeUnit(u); }
      U.cell = [u.x, u.y]; U.ghost = u.ghost; U.frozen = u.frozen; U.selected = u.selected;
    }
    for (const id in this.units) if (!seen.has(String(id)) && !this.units[id].dead && !this.units[id].dying) this.removeUnit(id);
  },
  removeUnit(id) { const U = this.units[id]; if (!U) return; this.scene.remove(U.group); delete this.units[id]; },
  syncWalls(walls) {
    const keep = new Set();
    for (const w of walls) {
      const ice = w.kind === 'ice', k = w.x + ',' + w.y + (ice ? 'i' : ''); keep.add(k);
      if (!this.walls[k]) {
        const tex = this.stickerTex(ice ? 'snow' : 'fire', 1 + w.x * 7 + w.y);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: .4, side: THREE.DoubleSide, emissive: new THREE.Color(ice ? '#7cc8ff' : '#ff7a2a'), emissiveIntensity: .25 }));
        const p = this.cellPos(w.x, w.y); m.position.set(p.x, 0.55, p.z); m.castShadow = true;
        m.rotation.y = this.side === 1 ? Math.PI : 0;
        this.scene.add(m); this.walls[k] = m;
        this.popScale(m, 1);
      }
    }
    for (const k in this.walls) if (!keep.has(k)) { this.scene.remove(this.walls[k]); delete this.walls[k]; }
  },
  // 水洼：贴在格子上的蓝色水渍
  syncPuddles(list) {
    this.puddles = this.puddles || {};
    const keep = new Set();
    for (const p of list) {
      const k = p.x + ',' + p.y; keep.add(k);
      if (!this.puddles[k]) {
        const tex = this.canvasTex('puddle', 128, 128, (g, w, h) => {
          const R = rng(91), pts = tornBlob(64, 64, 54, R, .18);
          g.fillStyle = 'rgba(90,170,230,.55)'; g.beginPath(); polyPath(pts)(g); g.fill();
          hatch(g, polyPath(pts), '#2f86c8', R, 7, .6, .45, 2);
          pline(g, pts, '#1d5f99', 2.4, R, 1, 1, true);
          pcircle(g, 46, 50, 9, 'rgba(255,255,255,.8)', 2, R, 1);
        });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        const c = this.cellPos(p.x, p.y); m.position.set(c.x, 0.086, c.z); m.rotation.x = -Math.PI / 2; m.rotation.z = (p.x * 7 + p.y) % 6;
        this.scene.add(m); this.puddles[k] = m; this.popScale(m, 1);
      }
    }
    for (const k in this.puddles) if (!keep.has(k)) { this.scene.remove(this.puddles[k]); delete this.puddles[k]; }
  },
  imgTex: {}, imgSrc: {},
  // 注册一张图片当贴纸用（自制角色的大招标记）；之后 projectile / sticker 用 kind = 'img:' + key
  setImgTex(key, src) {
    if (this.imgTex[key] && this.imgSrc[key] === src) return;
    const im = new Image(), t = new THREE.Texture(im); t.encoding = THREE.sRGBEncoding; this.imgSrc[key] = src;
    im.onload = () => { t.needsUpdate = true; }; im.src = src; this.imgTex[key] = t;
  },
  stickerTex(kind, seed = 1) {
    if (kind.startsWith('img:')) return this.imgTex[kind.slice(4)] || this.stickerTex('sound', seed);
    const key = 'sk-' + kind + seed;
    if (this.texCache[key]) return this.texCache[key];
    const t = new THREE.CanvasTexture(elemSticker(kind, 120, seed)); t.encoding = THREE.sRGBEncoding;
    return this.texCache[key] = t;
  },

  // ---------- 高亮 ----------
  overlayTex(kind) {
    return this.canvasTex('ov-' + kind, 128, 128, (g, w, h) => {
      const R = rng(kind.length * 13);
      if (kind === 'move') { pcircle(g, 64, 64, 26, '#2f8a2a', 7, R, 2); }
      if (kind === 'attack') { pcircle(g, 64, 64, 54, '#d0302a', 7, R, 2); pcircle(g, 64, 64, 46, '#d0302a', 4, R, 1); }
      if (kind === 'heal') { pcircle(g, 64, 64, 54, '#e0608a', 7, R, 2); }
      if (kind === 'ult') { const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * 2, rr = i % 2 ? 22 : 50; pts.push([64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr]); } pline(g, pts, '#ff7a1a', 7, R, 2, 1.5, true); }
      if (kind === 'range') hatch(g, (p) => p.rect(6, 6, w - 12, h - 12), '#d0302a', R, 10, .7, .35, 3);
      if (kind === 'rangeAlly') hatch(g, (p) => p.rect(6, 6, w - 12, h - 12), '#e2a62c', R, 10, .7, .35, 3);
      if (kind === 'setup') prect(g, 10, 10, w - 20, h - 20, '#f2c230', 6, R, 2, 2);
      if (kind === 'select') { pcircle(g, 64, 64, 50, '#f2c230', 9, R, 2); }
      if (kind === 'hover') { pcircle(g, 64, 64, 56, '#ffffff', 6, R, 2); }
      if (kind === 'drop') { g.fillStyle = 'rgba(242,194,48,.35)'; g.fillRect(8, 8, w - 16, h - 16); prect(g, 8, 8, w - 16, h - 16, '#f2c230', 6, R, 1, 1); }
    });
  },
  // hl: { move:[[x,y]], attack:[], heal:[], ult:[], range:[], rangeAlly:[], setup:[], select:[], drop:[] }
  setHighlights(hl) {
    for (const m of this.overlays) this.scene.remove(m);
    this.overlays = [];
    const order = ['range', 'rangeAlly', 'setup', 'drop', 'select', 'hover', 'move', 'heal', 'attack', 'ult'];
    for (const kind of order) for (const [x, y] of (hl[kind] || [])) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.overlayTex(kind), transparent: true, depthWrite: false }));
      const p = this.cellPos(x, y); m.position.set(p.x, 0.09 + order.indexOf(kind) * 0.002, p.z); m.rotation.x = -Math.PI / 2;
      m.userData.cell = [x, y]; m.userData.kind = kind;
      this.scene.add(m); this.overlays.push(m);
    }
  },

  // ---------- 拾取 ----------
  ndc(cx, cy) { const r = this.renderer.domElement.getBoundingClientRect(); return new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1); },
  pick(cx, cy) {
    this.ray.setFromCamera(this.ndc(cx, cy), this.camera);
    const planes = Object.values(this.units).filter(U => !U.dead).map(U => U.plane);
    for (const hit of this.ray.intersectObjects(planes)) {
      const U = this.units[hit.object.userData.unitId], a = this.alphaCache[U.char];
      if (!a || !hit.uv) continue;
      const px = Math.floor(hit.uv.x * a.w), py = Math.floor((1 - hit.uv.y) * a.h);
      if (a.data[(py * a.w + px) * 4 + 3] > 60) return { unitId: U.id, cell: U.cell };
    }
    const t = this.ray.intersectObjects(this.tiles)[0];
    return t ? { cell: t.object.userData.cell } : null;
  },
  // 射线穿过的所有角色（按远近，透明部分不算）+ 指针正下方的格子
  pickAll(cx, cy) {
    this.ray.setFromCamera(this.ndc(cx, cy), this.camera);
    const planes = Object.values(this.units).filter(U => !U.dead).map(U => U.plane), units = [];
    for (const hit of this.ray.intersectObjects(planes)) {
      const U = this.units[hit.object.userData.unitId], a = this.alphaCache[U.char];
      if (!a || !hit.uv || units.includes(U.id)) continue;
      const px = Math.floor(hit.uv.x * a.w), py = Math.floor((1 - hit.uv.y) * a.h);
      if (a.data[(py * a.w + px) * 4 + 3] > 60) units.push(U.id);
    }
    const p = this.boardPoint(cx, cy);
    return { units, floor: p ? this.cellAtPoint(p) : null };
  },
  // 挡在前面的纸片变半透明
  setFade(ids) { for (const id in this.units) this.units[id].fade = ids.includes(this.units[id].id); },
  boardPoint(cx, cy) {
    this.ray.setFromCamera(this.ndc(cx, cy), this.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08), p) ? p : null;
  },
  cellAtPoint(p) { const c = (this.N - 1) / 2, x = Math.round(p.x + c), y = Math.round(c - p.z); return x >= 0 && y >= 0 && x < this.N && y < this.N ? [x, y] : null; },
  dragUnit(id, p) { const U = this.units[id]; if (U) U.dragging = p ? p.clone() : null; },
  // 屏幕坐标（给 DOM 血条用）
  toScreen(v) {
    const p = v.clone().project(this.camera), r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, vis: p.z < 1 };
  },
  unitScreen(id, top = true) {
    const U = this.units[id]; if (!U) return null;
    const v = new THREE.Vector3(); U.group.getWorldPosition(v); v.y += top ? U.H + 0.25 + U.lift : 0;
    return this.toScreen(v);
  },
  cellScreen(x, y, h = 0) { const p = this.cellPos(x, y); p.y += h; return this.toScreen(p); },

  // ---------- 动画工具 ----------
  tween(dur, fn, done, delay = 0) { this.tweens.push({ t0: this.time + delay, dur, fn, done }); },
  hitStop(ms) { this.stopUntil = performance.now() + ms; },
  shake(a) { this.shakeAmp = Math.max(this.shakeAmp, a); },
  popScale(obj, to = 1, delay = 0) { obj.scale.setScalar(0.01); this.tween(260, (t) => obj.scale.setScalar(to * (t < .7 ? t / .7 * 1.15 : 1.15 - (t - .7) / .3 * .15)), null, delay); },

  hop(id, from, to, height = 0.5, dur = 330, spin = 0, delay = 0) {
    const U = this.units[id]; if (!U) return;
    const a = this.cellPos(from[0], from[1]), b = this.cellPos(to[0], to[1]);
    U.animPos = a.clone();
    this.tween(dur, (t) => {
      const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      U.animPos = a.clone().lerp(b, e); U.animPos.y += Math.sin(t * Math.PI) * height;
      U.pivot.rotation.y = spin * t * Math.PI * 2;
    }, () => { U.animPos = null; U.pivot.rotation.y = 0; Sfx.play('move'); this.dust(to); }, delay);
  },
  lunge(attId, tgtCell, delay = 0) {
    const U = this.units[attId]; if (!U) return;
    const a = this.cellPos(U.cell[0], U.cell[1]), b = this.cellPos(tgtCell[0], tgtCell[1]);
    const d = b.clone().sub(a); const len = Math.min(0.55, d.length() * 0.4); d.normalize().multiplyScalar(len);
    this.tween(260, (t) => { const k = t < .4 ? t / .4 : 1 - (t - .4) / .6; U.off.copy(d).multiplyScalar(k * k); U.lift = Math.sin(t * Math.PI) * 0.15; }, () => { U.off.set(0, 0, 0); U.lift = 0; }, delay);
    setTimeout(() => Sfx.play('swing'), delay);
  },
  hit(tgtId, fromCell, power = 1, delay = 0) {
    setTimeout(() => {
      const U = this.units[tgtId]; if (!U) return;
      this.hitStop(70 + power * 40); this.shake(0.12 * power);
      Sfx.play(power > 1 ? 'crit' : 'hit');
      const a = fromCell ? this.cellPos(fromCell[0], fromCell[1]) : this.cellPos(U.cell[0], U.cell[1] - 1);
      const d = this.cellPos(U.cell[0], U.cell[1]).sub(a); d.y = 0; d.normalize().multiplyScalar(0.4 * power);
      U.flash = 1.2;
      this.tween(460, (t) => { const k = Math.sin(Math.min(1, t * 2.2) * Math.PI) * (1 - t * .3); U.off.copy(d).multiplyScalar(k); U.tilt = -0.3 * power * k; U.jolt = Math.sin(t * 38) * 0.22 * (1 - t) * power; }, () => { U.off.set(0, 0, 0); U.tilt = 0; U.jolt = 0; });
      this.confetti(U.cell, 22 + power * 12);
      this.sticker('impact', U.cell, 0, 420, 0.75 + power * 0.25, 7 + Math.floor(Math.random() * 3), 0.95);
    }, delay);
  },
  ko(id, delay = 0) {
    if (this.units[id]) this.units[id].dying = true;      // 先标记，免得同步时被直接删掉
    setTimeout(() => {
      const U = this.units[id]; if (!U) return;
      U.dead = true; Sfx.play('ko');
      this.tween(420, (t) => { U.tilt = -1.45 * t * t; }, () => {
        U.mat.transparent = true; U.mat.alphaTest = 0.01;
        this.tween(700, (t) => { U.mat.opacity = 1 - t; U.group.position.y = t * 0.8; U.group.rotation.z = t * 0.6; }, () => this.removeUnit(id));
      });
      this.confetti(U.cell, 30);
    }, delay);
  },
  projectile(kind, fromCell, toCell, delay = 0, dur = 300) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.stickerTex(kind, 2), transparent: true }));
    sp.scale.setScalar(0.55);
    const a = this.cellPos(fromCell[0], fromCell[1]), b = this.cellPos(toCell[0], toCell[1]); a.y = b.y = 0.9;
    this.tween(dur, (t) => { sp.position.copy(a).lerp(b, t); sp.position.y += Math.sin(t * Math.PI) * 0.6; sp.material.rotation = t * 8; }, () => this.scene.remove(sp), delay);
    setTimeout(() => this.scene.add(sp), delay);
  },
  sticker(kind, cell, delay = 0, life = 900, size = 0.9, seed = 5, height = 1.0) {
    setTimeout(() => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.stickerTex(kind, seed), transparent: true }));
      const p = this.cellPos(cell[0], cell[1]); sp.position.set(p.x, height, p.z); this.scene.add(sp);
      sp.material.rotation = (Math.random() - .5) * .5;
      this.tween(life, (t) => {
        const s = t < .2 ? t / .2 * 1.2 : 1.2 - Math.min(.2, (t - .2)); sp.scale.setScalar(size * s);
        sp.material.opacity = t > .7 ? 1 - (t - .7) / .3 : 1; sp.position.y = height + t * 0.35;
        sp.material.rotation += Math.sin(t * 40) * 0.01;
      }, () => this.scene.remove(sp));
    }, delay);
  },
  confetti(cell, n = 18) {
    const p = this.cellPos(cell[0], cell[1]), cols = ['#e2582c', '#3b6fb6', '#f2c230', '#5aa04a', '#ef8fa6', '#fffaf0', '#b48ad6'];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.11 + Math.random() * .1, 0.07 + Math.random() * .07), new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide, transparent: true }));
      m.position.set(p.x, 0.8 + Math.random() * .5, p.z);
      const v = new THREE.Vector3((Math.random() - .5) * 3.2, 1.5 + Math.random() * 2.2, (Math.random() - .5) * 3.2);
      this.scene.add(m); this.parts.push({ m, v, life: 0.9 + Math.random() * .5, age: 0, spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, 0) });
    }
  },
  dust(cell) {
    const p = this.cellPos(cell[0], cell[1]);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.06, 6), new THREE.MeshBasicMaterial({ color: '#d8ccb0', transparent: true, opacity: .8 }));
      m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.1, p.z); this.scene.add(m);
      const a = i / 6 * Math.PI * 2;
      this.parts.push({ m, v: new THREE.Vector3(Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2), life: .35, age: 0, flat: true });
    }
  },

  // ---------- 主循环 ----------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    if (!this.ready) return;
    const dt = Math.min(50, now - (this.last || now)); this.last = now;
    const stopped = now < this.stopUntil;
    if (!stopped) this.time += dt;
    // 补间
    if (!stopped) for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i]; if (this.time < tw.t0) continue;
      const t = Math.min(1, (this.time - tw.t0) / tw.dur); tw.fn(t);
      if (t >= 1) { this.tweens.splice(i, 1); tw.done && tw.done(); }
    }
    // 单位姿态
    for (const id in this.units) {
      const U = this.units[id];
      let pos = U.animPos ? U.animPos.clone() : this.cellPos(U.cell[0], U.cell[1]);
      if (U.dragging) pos = U.dragging.clone().setY(0.35);
      if (!U.dead) U.group.position.set(pos.x + U.off.x, pos.y + U.lift + (U.selected ? 0.12 : 0) + (U.dragging ? .25 : 0), pos.z + U.off.z);
      else U.group.position.x = pos.x;
      const sway = Math.sin(this.time / 700 + U.id * 1.7) * 0.035;
      U.pivot.rotation.z = U.dead ? 0 : sway + (U.jolt || 0);
      U.pivot.rotation.x = U.tilt;
      if (U.flash > 0) { U.flash = Math.max(0, U.flash - dt / 180); }
      U.mat.emissive.setRGB(U.flash, U.flash * .95, U.flash * .9);
      if (!U.dead) {
        U.mat.opacity = U.ghost ? 0.42 : U.fade ? 0.28 : 1; U.mat.transparent = true;
        U.mat.color.set(U.frozen ? '#9fd0ff' : '#ffffff');
      }
    }
    // 火墙闪烁
    for (const k in this.walls) this.walls[k].material.emissiveIntensity = 0.2 + Math.sin(this.time / 90 + k.length) * 0.08;
    // 粒子
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const P = this.parts[i]; if (!stopped) P.age += dt / 1000;
      if (P.age > P.life) { this.scene.remove(P.m); this.parts.splice(i, 1); continue; }
      if (!stopped) {
        const s = dt / 1000;
        if (!P.flat) P.v.y -= 7 * s;
        P.m.position.addScaledVector(P.v, s);
        if (P.m.position.y < 0.1) { P.m.position.y = 0.1; P.v.multiplyScalar(0.4); }
        if (P.spin) { P.m.rotation.x += P.spin.x * s; P.m.rotation.y += P.spin.y * s; }
        P.m.material.opacity = 1 - P.age / P.life;
      }
    }
    // 震屏
    this.camera.position.copy(this.camBase);
    if (this.shakeAmp > 0.001) {
      this.camera.position.x += (Math.random() - .5) * this.shakeAmp; this.camera.position.y += (Math.random() - .5) * this.shakeAmp;
      this.shakeAmp *= Math.pow(0.0015, dt / 1000);
    }
    this.camera.lookAt(this.camLook);
    this.renderer.render(this.scene, this.camera);
    if (this.onFrame) this.onFrame();
  },
};
