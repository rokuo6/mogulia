// PROTOTYPE - NOT FOR PRODUCTION
// 房间大厅：不需要服务器。谁先抢到固定的 PeerJS ID，谁的浏览器就充当"大厅"，
// 记录所有人公开的房间并广播给大家；大厅那个人关掉网页后，其他人随机等一小会儿再去抢，
// 抢到的人接替大厅，其余人重新连上并各自重新登记自己的房间。

// 本地测试用单独的大厅，免得测试房间出现在线上大厅里
const LOBBY_ID = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'mogulia-chess-lobby-dev' : 'mogulia-chess-lobby-v1';
const Lobby = {
  peer: null, isHolder: false, dirConn: null, members: new Set(),
  rooms: {},            // 仅大厅持有者使用：code -> { code, locked, status, owner }
  list: [], online: 0, connected: false,
  myRoom: null,         // 我自己开的房间 { code, locked, status }
  onChange: () => {}, started: false, retryT: null, beatT: null, lastHeard: 0,

  start() {
    if (this.started || !window.Peer) return;
    this.started = true;
    this.claim();
    // 心跳：大厅每 2 秒广播一次；成员 7 秒没收到就认为大厅没了
    this.beatT = setInterval(() => {
      if (this.isHolder) this.publish();
      else if (this.connected && Date.now() - this.lastHeard > 7000) this.retry();
    }, 2000);
  },

  claim() {
    this.cleanup();
    const p = new Peer(LOBBY_ID); this.peer = p;
    p.on('open', () => {
      if (this.peer !== p) return;
      this.isHolder = true; this.connected = true; this.rooms = {};
      if (this.myRoom) this.rooms[this.myRoom.code] = { ...this.myRoom, owner: 'self' };
      this.publish();
    });
    p.on('connection', (c) => {
      c.on('open', () => { this.members.add(c); this.publish(); });
      c.on('data', (m) => this.onMemberMsg(c, m));
      c.on('close', () => {
        this.members.delete(c);
        for (const k in this.rooms) if (this.rooms[k].owner === c) delete this.rooms[k];
        this.publish();
      });
    });
    p.on('disconnected', () => { if (this.peer === p && !p.destroyed) p.reconnect(); });
    p.on('error', (e) => {
      if (this.peer !== p) return;
      if (e.type === 'unavailable-id') this.join();   // 已经有人当大厅了 → 去连它
      else if (!this.isHolder) this.retry();
    });
  },

  join() {
    this.cleanup();
    const p = new Peer(); this.peer = p;
    p.on('open', () => {
      if (this.peer !== p) return;
      const c = p.connect(LOBBY_ID, { reliable: true }); this.dirConn = c;
      c.on('open', () => {
        this.connected = true; this.lastHeard = Date.now();
        if (this.myRoom) c.send({ t: 'announce', room: this.myRoom });
        c.send({ t: 'hello' });
      });
      c.on('data', (m) => {
        if (m.t === 'rooms') { this.lastHeard = Date.now(); this.list = m.rooms; this.online = m.online; this.onChange(); }
      });
      c.on('close', () => { if (this.dirConn === c) this.retry(); });
    });
    p.on('error', () => { if (this.peer === p) this.retry(); });   // 大厅刚好走了（peer-unavailable）等 → 重抢
  },

  retry() {
    clearTimeout(this.retryT);
    this.connected = false; this.list = []; this.onChange();
    this.retryT = setTimeout(() => this.claim(), 300 + Math.random() * 1500);
  },

  cleanup() {
    clearTimeout(this.retryT);
    const old = this.peer; this.peer = null;
    if (old) try { old.destroy(); } catch (e) { /* ignore */ }
    this.dirConn = null; this.members = new Set(); this.isHolder = false; this.connected = false;
  },

  onMemberMsg(c, m) {
    if (m.t === 'announce' && m.room && /^[A-Z0-9]{4}$/.test(m.room.code)) {
      this.rooms[m.room.code] = { code: m.room.code, locked: !!m.room.locked, status: m.room.status === 'playing' ? 'playing' : 'waiting', size: m.room.size === 8 ? 8 : 6, owner: c };
      this.publish();
    }
    if (m.t === 'remove' && this.rooms[m.code] && this.rooms[m.code].owner === c) { delete this.rooms[m.code]; this.publish(); }
    if (m.t === 'hello' && c.open) c.send(this.snapshot());
  },

  snapshot() {
    return { t: 'rooms', rooms: Object.values(this.rooms).map(({ code, locked, status, size }) => ({ code, locked, status, size })), online: this.members.size + 1 };
  },

  publish() {
    if (!this.isHolder) return;
    const snap = this.snapshot();
    for (const c of this.members) if (c.open) c.send(snap);
    this.list = snap.rooms; this.online = snap.online; this.onChange();
  },

  // 登记 / 更新 / 撤下我自己的房间（room = null 表示撤下）
  setRoom(room) {
    const prev = this.myRoom; this.myRoom = room;
    if (this.isHolder) {
      if (prev && (!room || prev.code !== room.code)) delete this.rooms[prev.code];
      if (room) this.rooms[room.code] = { ...room, owner: 'self' };
      this.publish();
    } else if (this.dirConn && this.dirConn.open) {
      if (prev && (!room || prev.code !== room.code)) this.dirConn.send({ t: 'remove', code: prev.code });
      if (room) this.dirConn.send({ t: 'announce', room });
    }
  },
};
