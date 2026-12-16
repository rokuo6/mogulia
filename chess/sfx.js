// PROTOTYPE - NOT FOR PRODUCTION
// 音效：全部用 WebAudio 现场合成，不需要音频文件。
const Sfx = {
  ctx: null, muted: false,
  init() {
    try { this.muted = localStorage.getItem('mogulia-mute') === '1'; } catch (e) { /* ignore */ }
  },
  ac() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; this.ctx = new C(); }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  toggle() { this.muted = !this.muted; try { localStorage.setItem('mogulia-mute', this.muted ? '1' : '0'); } catch (e) { /* ignore */ } return this.muted; },
  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    const a = this.ac(); if (!a || this.muted) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol = 0.3, filterFreq = 1200, delay = 0, sweepTo = null) {
    const a = this.ac(); if (!a || this.muted) return;
    const t = a.currentTime + delay, n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.setValueAtTime(filterFreq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(a.destination); src.start(t);
  },
  play(name) {
    switch (name) {
      case 'select': this.tone(880, 0.06, 'square', 0.06); this.tone(1320, 0.05, 'square', 0.05, null, 0.05); break;
      case 'move': this.noise(0.12, 0.18, 2500, 0, 900); break;                                     // 纸片沙沙
      case 'swing': this.noise(0.16, 0.25, 600, 0, 3000); break;                                    // 挥击
      case 'hit': this.tone(160, 0.18, 'sine', 0.5, 50); this.noise(0.09, 0.45, 1800); break;       // 命中
      case 'crit': this.tone(120, 0.25, 'sine', 0.6, 40); this.noise(0.14, 0.55, 1400); this.tone(1800, 0.08, 'square', 0.08, 900, 0.02); break;
      case 'heal': [660, 880, 1320].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.12, null, i * 0.06)); break;
      case 'ult': [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.35, 'sawtooth', 0.07, null, i * 0.07)); this.noise(0.5, 0.2, 400, 0, 4000); break;
      case 'ko': this.tone(300, 0.5, 'triangle', 0.25, 60); this.noise(0.4, 0.2, 800, 0.05, 200); break;
      case 'laugh': [700, 900, 760, 980, 820].forEach((f, i) => this.tone(f, 0.07, 'square', 0.07, f * 0.8, i * 0.08)); break;
      case 'turn': this.tone(523, 0.1, 'square', 0.08); this.tone(784, 0.16, 'square', 0.08, null, 0.1); break;
      case 'tick': this.tone(1200, 0.03, 'square', 0.05); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.18, null, i * 0.12)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.15, null, i * 0.15)); break;
      case 'deny': this.tone(200, 0.12, 'square', 0.08, 150); break;
    }
  },
};
// ---------- 语音：每个角色一种电子"嘟嘟"音色，说话时一个字一声 ----------
const VOICES = {
  rocio:   { f: 330, w: 'square',   d: 0.05 },
  xiaoxue: { f: 640, w: 'triangle', d: 0.05 },
  tutu:    { f: 790, w: 'square',   d: 0.04 },
  yuyou:   { f: 560, w: 'sine',     d: 0.06 },
  tuotuo:  { f: 720, w: 'triangle', d: 0.045 },
  tubai:   { f: 600, w: 'sine',     d: 0.05 },
  tuhuang: { f: 430, w: 'square',   d: 0.05 },
  doula:   { f: 260, w: 'sawtooth', d: 0.06 },
  ghost:   { f: 470, w: 'square',   d: 0.06, wob: true },   // 幽灵学姐：音高会飘
  yolanda: { f: 520, w: 'sine',     d: 0.055, wob: true },  // 尤兰达：咕噜咕噜的水声感
  narr:    { f: 220, w: 'sine',     d: 0.05 },
};
Sfx.voice = function (who, ch) {
  if (!ch || /[\s，。、！？…—「」（）,.!?~～：:;；"“”'‘’《》]/.test(ch)) return;
  const v = VOICES[who] || VOICES.narr;
  const k = (ch.charCodeAt(0) % 7 - 3) * 0.045 + (Math.random() - 0.5) * 0.04;    // 同一个字音高差不多，听起来像在"说话"
  const f = v.f * (1 + k);
  this.tone(f, v.d, v.w, v.w === 'sawtooth' || v.w === 'square' ? 0.035 : 0.06, v.wob ? f * (Math.random() < 0.5 ? 0.8 : 1.25) : null);
};
Sfx.init();
