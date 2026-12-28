/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * Web Audio API 现场合成音效 + 动态 BGM 音频引擎（零外部音频文件）
 * 包含：
 * - 动态程序化 BGM（由 BgmPlayer 驱动：大厅圆舞曲 / 游玩轻爵士 / 暂停闷响 / 冲刺与倒计时动态变化）
 * - 连续滚动木质/奶酪声、跳跃声、落地声、面包屑叮声、加速呼啸、撞击/捕鼠夹弹飞声、检查点提示、通关旋律
 * - BGM 与音效独立开关，自动持久化到 localStorage，总输出经 DynamicsCompressor 防叠加爆音
 */
window.CheeseCourier.AudioEngine = class AudioEngine {
  constructor() {
    this.storageKey = 'cheese_courier_audio_v1';
    this.ctx = null;
    this.masterOut = null;
    this.muted = false;       // 音效静音开关
    this.bgmEnabled = true;   // BGM 开关
    this.rollGain = null;
    this.rollFilter = null;
    this.rollOsc = null;
    this.rollOscGain = null;
    this.rollStarted = false;
    this.crumbCombo = 0;
    this.lastCrumbTime = 0;

    this._loadPrefs();

    this.bgm = window.CheeseCourier.BgmPlayer
      ? new window.CheeseCourier.BgmPlayer()
      : null;
    if (this.bgm) {
      this.bgm.setEnabled(this.bgmEnabled);
    }
  }

  _loadPrefs() {
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.muted === 'boolean') this.muted = parsed.muted;
      if (typeof parsed.bgmEnabled === 'boolean') this.bgmEnabled = parsed.bgmEnabled;
    } catch (_) {
      // ignore storage errors
    }
  }

  _savePrefs() {
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify({
        muted: this.muted,
        bgmEnabled: this.bgmEnabled
      }));
    } catch (_) {
      // ignore storage errors
    }
  }

  unlock() {
    if (this.muted && !this.bgmEnabled) return null;
    if (
      this.ctx &&
      this.ctx.state === 'running' &&
      this.rollStarted &&
      (!this.bgm || this.bgm.ac === this.ctx)
    ) {
      return this.ctx;
    }
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this._initMasterBus();
    }
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      this.ctx.resume().then(() => {
        if (this.bgm) this.bgm.onAudioResumed();
      }).catch(() => {});
    }
    if (!this.rollStarted && this.ctx) {
      this._initRollLoop();
    }
    if (this.bgm && this.ctx && this.bgm.ac !== this.ctx) {
      this.bgm.attach(this.ctx, this.masterOut || this.ctx.destination);
    }
    return this.ctx;
  }

  _initMasterBus() {
    const ac = this.ctx;
    if (!ac) return;
    if (typeof ac.createDynamicsCompressor === 'function') {
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;
      comp.connect(ac.destination);
      this.masterOut = comp;
    } else {
      this.masterOut = ac.destination;
    }
  }

  _getSfxContext() {
    if (this.muted) return null;
    return this.unlock();
  }

  _initRollLoop() {
    const ac = this.ctx;
    if (!ac || this.rollStarted) return;
    this.rollStarted = true;

    const out = this.masterOut || ac.destination;

    // 1. 柔和循环滚动摩擦噪声（带通滤波模拟木台面/地板滚轮声）
    const len = ac.sampleRate * 2;
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.045 * white) / 1.045;
      data[i] = last * 2.8;
    }

    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 180;
    filter.Q.value = 1.4;

    const gain = ac.createGain();
    gain.gain.value = 0.0001;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start();

    // 2. 低沉柔和的轮体滚动共鸣
    const osc = ac.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 65;
    const oscGain = ac.createGain();
    oscGain.gain.value = 0.0001;
    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start();

    this.rollFilter = filter;
    this.rollGain = gain;
    this.rollOsc = osc;
    this.rollOscGain = oscGain;
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._savePrefs();
    if (this.muted) {
      this.updateRoll(0, false);
    } else {
      this.unlock();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = !!enabled;
    this._savePrefs();
    if (this.bgm) {
      this.bgm.setEnabled(this.bgmEnabled);
    }
    if (this.bgmEnabled) {
      this.unlock();
    }
  }

  toggleBgm() {
    this.setBgmEnabled(!this.bgmEnabled);
    return this.bgmEnabled;
  }

  setBgmMode(mode) {
    if (this.bgm) {
      this.bgm.setMode(mode);
    }
  }

  setBgmDynamics(opts) {
    if (this.bgm) {
      this.bgm.setDynamics(opts);
    }
  }

  suspendAll() {
    this.updateRoll(0, false);
    if (this.bgm) {
      this.bgm.setSuspended(true);
    }
  }

  resumeAll() {
    if (this.bgm) {
      this.bgm.setSuspended(false);
    }
    if (!this.muted || this.bgmEnabled) {
      if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
        this.ctx.resume().then(() => {
          if (this.bgm) this.bgm.onAudioResumed();
        }).catch(() => {});
      }
    }
  }

  /**
   * 每帧更新奶酪滚动声（根据贴地速度实时调制音量与频率）
   */
  updateRoll(speed, grounded, isBoosting = false) {
    if (!this.ctx || !this.rollGain || !this.rollFilter) return;
    const now = this.ctx.currentTime;
    if (this.muted || !grounded || speed < 0.25) {
      this.rollGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.rollOscGain.gain.setTargetAtTime(0.0001, now, 0.05);
      return;
    }
    const norm = Math.min(1, speed / 10.5);
    const targetVol = (0.03 + norm * 0.085) * (isBoosting ? 1.25 : 1.0);
    this.rollGain.gain.setTargetAtTime(targetVol, now, 0.04);
    this.rollFilter.frequency.setTargetAtTime(140 + norm * 310 + (isBoosting ? 90 : 0), now, 0.04);
    this.rollOsc.frequency.setTargetAtTime(52 + norm * 52, now, 0.05);
    this.rollOscGain.gain.setTargetAtTime(0.008 + norm * 0.018, now, 0.05);
  }

  _tone(type, f1, f2, dur, peak = 0.14, delay = 0) {
    const ac = this._getSfxContext();
    if (!ac) return;
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, f2), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.masterOut || ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _noiseBurst(dur, peak = 0.1, freq = 900) {
    const ac = this._getSfxContext();
    if (!ac) return;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ac.createGain();
    const t = ac.currentTime;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterOut || ac.destination);
    src.start(t);
  }

  playJump() {
    this._tone('triangle', 220, 520, 0.14, 0.13);
    this._tone('sine', 330, 680, 0.12, 0.08, 0.02);
  }

  playLand(strength = 1) {
    const s = Math.min(1.4, Math.max(0.4, strength));
    this._tone('sine', 135, 52, 0.1, 0.11 * s);
    this._noiseBurst(0.06, 0.04 * s, 450);
  }

  playBreadcrumb() {
    const now = performance.now();
    if (now - this.lastCrumbTime < 1800) {
      this.crumbCombo = Math.min(7, this.crumbCombo + 1);
    } else {
      this.crumbCombo = 0;
    }
    this.lastCrumbTime = now;
    const scale = [659.25, 739.99, 880, 987.77, 1108.73, 1318.51, 1479.98, 1760];
    const f = scale[this.crumbCombo];
    this._tone('sine', f, f * 1.01, 0.16, 0.12);
    this._tone('triangle', f * 2, f * 2.02, 0.11, 0.045, 0.02);
  }

  playBoost() {
    this._noiseBurst(0.22, 0.08, 1500);
    this._tone('triangle', 320, 620, 0.18, 0.09);
  }

  playHit() {
    this._tone('sawtooth', 175, 65, 0.18, 0.14);
    this._noiseBurst(0.14, 0.14, 1150);
    this._tone('triangle', 260, 120, 0.16, 0.1, 0.03);
  }

  playMousetrapBoing() {
    // 搞笑卡通弹簧弹飞音效（无惊悚感）
    this._noiseBurst(0.06, 0.15, 2200);
    this._tone('sine', 190, 620, 0.12, 0.15, 0.02);
    this._tone('triangle', 580, 290, 0.14, 0.12, 0.13);
    this._tone('sine', 290, 520, 0.16, 0.1, 0.25);
  }

  playCheckpoint() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this._tone('triangle', n, n * 1.005, 0.18, 0.11, idx * 0.07);
    });
  }

  playFail() {
    this.updateRoll(0, false);
    const notes = [392, 349.23, 329.63, 261.63];
    notes.forEach((n, idx) => {
      this._tone('triangle', n, n * 0.96, 0.2, 0.11, idx * 0.1);
    });
  }

  playVictory() {
    this.updateRoll(0, false);
    // 温馨轻快的法式小旋律
    const melody = [
      { f: 523.25, d: 0.16, t: 0.00 },
      { f: 659.25, d: 0.16, t: 0.13 },
      { f: 783.99, d: 0.18, t: 0.26 },
      { f: 880.00, d: 0.16, t: 0.42 },
      { f: 783.99, d: 0.15, t: 0.56 },
      { f: 987.77, d: 0.18, t: 0.70 },
      { f: 1046.50, d: 0.48, t: 0.86 }
    ];
    melody.forEach((m) => {
      this._tone('triangle', m.f, m.f, m.d, 0.13, m.t);
      this._tone('sine', m.f * 0.5, m.f * 0.5, m.d, 0.06, m.t);
    });
  }
};
