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
    this.theme = 'kitchen';
    this.rainGain = null;
    this.rainFilter = null;
    this.rainLfo = null;
    this.rainDropTimer = null;
    this.rainStarted = false;
    this.rainPaused = false;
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
    if (!this.rainStarted && this.ctx) {
      this._initRainLoop();
    }
    if (this.bgm && this.ctx && this.bgm.ac !== this.ctx) {
      this.bgm.attach(this.ctx, this.masterOut || this.ctx.destination);
    }
    this._syncRainMix();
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

  /**
   * 真实感「隔窗暴雨」环境音：
   * 1) 8 秒无缝柔和低通闷润雨幕（彻底去除刺耳高频白噪嘶嘶声，配合极慢 LFO 模拟窗外风雨阵阵起伏）
   * 2) 独立随机稀疏「雨滴轻叩古堡玻璃」微粒水滴声（低开销定时器，仅在古堡未静音/未暂停时轻响）
   */
  _initRainLoop() {
    const ac = this.ctx;
    if (!ac || this.rainStarted) return;
    this.rainStarted = true;

    const out = this.masterOut || ac.destination;
    // 生成 8 秒无缝温润布朗-粉红混合雨幕（双阶平滑滤波，绝无收音机电流感！）
    const durSec = 8;
    const len = ac.sampleRate * durSec;
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    let lp1 = 0;
    let lp2 = 0;
    let pink0 = 0;
    let pink1 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      pink0 = 0.996 * pink0 + w * 0.025;
      pink1 = 0.965 * pink1 + w * 0.045;
      const raw = pink0 * 0.72 + pink1 * 0.28;
      // 柔和双级平滑滤掉数字高频毛刺
      lp1 += (raw - lp1) * 0.14;
      lp2 += (lp1 - lp2) * 0.16;
      data[i] = lp2 * 2.2;
    }
    // 首尾 0.35s 交叉融合，彻底消除任何循环接缝咔嗒声
    const fadeSamples = Math.floor(ac.sampleRate * 0.35);
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = len - fadeSamples + i;
      data[i] = data[i] * t + data[tailIdx] * (1 - t);
    }

    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    // 隔着古堡厚石墙与玻璃窗的声学滤波：切掉 130Hz 以下脏低频 & 640Hz 以上刺耳高频
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 145;
    hp.Q.value = 0.5;

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.55;

    // 极缓慢的阵风/阵雨呼吸调制（每 ~7.5 秒轻微起伏一次，打破静态底噪感）
    const swellGain = ac.createGain();
    swellGain.gain.value = 0.85;
    const lfo = ac.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.135;
    const lfoDepth = ac.createGain();
    lfoDepth.gain.value = 0.22;
    lfo.connect(lfoDepth);
    lfoDepth.connect(swellGain.gain);
    lfo.start();

    const gain = ac.createGain();
    gain.gain.value = 0.0001;

    src.connect(hp);
    hp.connect(filter);
    filter.connect(swellGain);
    swellGain.connect(gain);
    gain.connect(out);
    src.start();

    this.rainFilter = filter;
    this.rainGain = gain;
    this.rainLfo = lfo;
    this._syncRainMix();
  }

  _playWindowRaindrop() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.theme !== 'castle' || this.muted || this.rainPaused) return;

    const ac = this.ctx;
    const out = this.masterOut || ac.destination;
    const t = ac.currentTime + Math.random() * 0.04;

    // 随机模拟一滴细雨轻叩在冰冷石窗玻璃上的极短柔润水滴声
    const baseFreq = 900 + Math.random() * 1450;
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * (0.58 + Math.random() * 0.22), t + 0.024);

    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = baseFreq * 0.9;
    bp.Q.value = 2.6;

    const peak = 0.008 + Math.random() * 0.015;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.0025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

    osc.connect(bp);
    bp.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.036);
  }

  _scheduleNextRaindrop() {
    if (this.rainDropTimer !== null) {
      window.clearTimeout(this.rainDropTimer);
      this.rainDropTimer = null;
    }
    const active = this.theme === 'castle' && !this.muted && !this.rainPaused && !!this.ctx;
    if (!active) return;
    const delayMs = 95 + Math.random() * 220;
    this.rainDropTimer = window.setTimeout(() => {
      this.rainDropTimer = null;
      this._playWindowRaindrop();
      // 偶尔成双滴落，更像自然雨点打窗
      if (Math.random() < 0.35) {
        window.setTimeout(() => this._playWindowRaindrop(), 35 + Math.random() * 55);
      }
      this._scheduleNextRaindrop();
    }, delayMs);
  }

  _syncRainMix() {
    if (!this.ctx || !this.rainGain || !this.rainFilter) return;
    const now = this.ctx.currentTime;
    const active = this.theme === 'castle' && !this.muted && !this.rainPaused;
    // 非常克制、温润、不抢戏的隔窗雨幕音量
    const targetVol = active ? 0.068 : 0.0001;
    const targetFreq = active ? 620 : 280;
    this.rainGain.gain.setTargetAtTime(targetVol, now, 0.25);
    this.rainFilter.frequency.setTargetAtTime(targetFreq, now, 0.25);

    if (active) {
      if (this.rainDropTimer === null) this._scheduleNextRaindrop();
    } else if (this.rainDropTimer !== null) {
      window.clearTimeout(this.rainDropTimer);
      this.rainDropTimer = null;
    }
  }

  setTheme(theme) {
    this.theme = theme === 'castle' ? 'castle' : 'kitchen';
    if (this.bgm && typeof this.bgm.setTheme === 'function') {
      this.bgm.setTheme(this.theme);
    }
    this._syncRainMix();
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._savePrefs();
    if (this.muted) {
      this.updateRoll(0, false);
    } else {
      this.unlock();
    }
    this._syncRainMix();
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
    this.rainPaused = (mode === 'paused');
    this._syncRainMix();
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
    this.rainPaused = true;
    this._syncRainMix();
    if (this.bgm) {
      this.bgm.setSuspended(true);
    }
  }

  resumeAll() {
    this.rainPaused = false;
    this._syncRainMix();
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

  playBounce() {
    // 魔法弹跳银盘清脆弹簧飞跃音效
    this._tone('sine', 240, 760, 0.22, 0.15);
    this._tone('triangle', 480, 1120, 0.18, 0.1, 0.04);
  }

  playRoyalFood() {
    // 拾取稀有皇冠布丁闪亮充能和弦
    this._tone('sine', 880, 900, 0.16, 0.12);
    this._tone('triangle', 1108.73, 1120, 0.16, 0.1, 0.045);
    this._tone('sine', 1318.51, 1340, 0.22, 0.11, 0.09);
  }

  playThunder(strength = 1.0) {
    // 电影级三段式真实滚雷（4.2 秒：裂空初击 -> 多峰云层深沉翻滚 -> 远山低频余震）
    const ac = this._getSfxContext();
    if (!ac) return;
    const out = this.masterOut || ac.destination;
    const s = Math.max(0.6, Math.min(1.25, strength));
    const now = ac.currentTime;
    const dur = 4.2;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));

    // 生成两路独立自然滚雷缓冲：A 路裂空脆响（较短），B 路深沉布朗噪声多层回荡（长尾）
    const bufRoll = ac.createBuffer(1, len, ac.sampleRate);
    const dataRoll = bufRoll.getChannelData(0);
    let brown = 0;
    let smooth = 0;
    // 随机生成 4 个不规则云层回声波峰，彻底告别机械正弦周期感
    const peaks = [
      { t: 0.14, w: 0.16, a: 1.0 },
      { t: 0.62 + Math.random() * 0.18, w: 0.28, a: 0.88 },
      { t: 1.45 + Math.random() * 0.25, w: 0.42, a: 0.62 },
      { t: 2.45 + Math.random() * 0.35, w: 0.65, a: 0.34 }
    ];
    for (let i = 0; i < len; i++) {
      const sec = i / ac.sampleRate;
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.032 * white) / 1.032;
      smooth += (brown - smooth) * 0.09;

      let env = 0;
      for (let k = 0; k < peaks.length; k++) {
        const d = (sec - peaks[k].t) / peaks[k].w;
        env += peaks[k].a * Math.exp(-d * d * 0.85);
      }
      const tailFade = Math.max(0, 1 - sec / dur);
      dataRoll[i] = Math.max(-1, Math.min(1, smooth * 9.5 * env * Math.pow(tailFade, 0.55)));
    }

    const rollSrc = ac.createBufferSource();
    rollSrc.buffer = bufRoll;

    const rollLp = ac.createBiquadFilter();
    rollLp.type = 'lowpass';
    rollLp.frequency.setValueAtTime(175, now);
    rollLp.frequency.exponentialRampToValueAtTime(62, now + dur);
    rollLp.Q.value = 0.7;

    const rollGain = ac.createGain();
    rollGain.gain.setValueAtTime(0.0001, now);
    rollGain.gain.linearRampToValueAtTime(0.42 * s, now + 0.11);
    rollGain.gain.setTargetAtTime(0.0001, now + 1.6, 0.95);

    rollSrc.connect(rollLp);
    rollLp.connect(rollGain);
    rollGain.connect(out);
    rollSrc.start(now);

    // 层次 2：撕裂空气的沉闷初击中低频（0~0.55s，模拟雷电击中远处的闷裂声）
    const crackLen = Math.max(1, Math.floor(ac.sampleRate * 0.58));
    const bufCrack = ac.createBuffer(1, crackLen, ac.sampleRate);
    const dataCrack = bufCrack.getChannelData(0);
    let cPrev = 0;
    for (let i = 0; i < crackLen; i++) {
      const p = i / crackLen;
      cPrev = cPrev * 0.78 + (Math.random() * 2 - 1) * 0.22;
      const burst = Math.pow(1 - p, 2.3) * (0.6 + 0.4 * Math.abs(Math.sin(p * 19)));
      dataCrack[i] = cPrev * 2.4 * burst;
    }
    const crackSrc = ac.createBufferSource();
    crackSrc.buffer = bufCrack;

    const crackBp = ac.createBiquadFilter();
    crackBp.type = 'bandpass';
    crackBp.frequency.setValueAtTime(340, now);
    crackBp.frequency.exponentialRampToValueAtTime(110, now + 0.55);
    crackBp.Q.value = 0.9;

    const crackGain = ac.createGain();
    crackGain.gain.setValueAtTime(0.0001, now);
    crackGain.gain.linearRampToValueAtTime(0.22 * s, now + 0.025);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);

    crackSrc.connect(crackBp);
    crackBp.connect(crackGain);
    crackGain.connect(out);
    crackSrc.start(now);

    // 层次 3：极低沉的古堡地基震颤共鸣（46Hz -> 28Hz，制造真实压迫感）
    const subOsc = ac.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(48, now + 0.05);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 1.9);

    const subGain = ac.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.11 * s, now + 0.16);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);

    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + 2.2);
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
