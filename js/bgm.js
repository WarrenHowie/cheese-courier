/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 《奶酪快递 · Cheese Courier》动态程序化配乐引擎（零外部音频文件）
 * 风格：法式深夜温馨厨房圆舞曲（大厅）+ 轻快摇摆奶酪小跑（关卡冲刺）
 * 特性：
 * - 高精度 Lookahead 音频调度，不随渲染帧率抖动，且切后台恢复绝不积压炸音
 * - 极轻音频节点开销（预生成单份刷子噪波缓冲，短生命周期振荡器自动回收，手机稳 60fps）
 * - 支持状态平滑过渡：title（华尔兹）/ playing（轻爵士小跑）/ paused（橱柜闷响低通滤波）/ silent（淡出给结算让路）
 * - 实时动态情绪：剩余时间 ≤ 25s 轻微提速增张力；加速冲刺时滤波提亮增爽感
 */
window.CheeseCourier.BgmPlayer = class BgmPlayer {
  constructor() {
    this.ac = null;
    this.outputNode = null;

    // 音频总线：bgmBus -> filter(低通质感/暂停闷响) -> stateGain(淡入淡出) -> toggleGain(开关) -> output
    this.bgmBus = null;
    this.filter = null;
    this.stateGain = null;
    this.toggleGain = null;
    this.brushBuffer = null;

    this.enabled = true;
    this.mode = 'silent'; // 'silent' | 'title' | 'playing' | 'paused'
    this.theme = 'kitchen'; // 'kitchen' | 'castle'
    this.activeTrack = 'title'; // 当前播放曲目：'title' | 'playing' | 'castle_title' | 'castle_playing'
    this.suspended = false;

    this.isUrgent = false;
    this.isBoosting = false;

    this.timerId = null;
    this.stepIndex = 0;
    this.nextStepTime = 0;
    this.lookaheadSec = 0.18;
    this.tickMs = 60;

    this._initTracks();
  }

  _midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  _initTracks() {
    // 曲目 1：大厅「深夜奶酪圆舞曲」（F 大调 3/4 拍，每小节 6 个八分音符，16 小节温暖法式华尔兹）
    this.tracks = {
      title: {
        bpm: 114,
        stepsPerBar: 6,
        swing: 0,
        bars: [
          // A 段（温柔温暖）
          { bass: 53, chord: [60, 64, 69], mel: [72, null, 74, 72, 69, null] }, // Fmaj7
          { bass: 50, chord: [60, 66, 69], mel: [74, null, 72, 69, 66, null] }, // D7
          { bass: 55, chord: [62, 65, 70], mel: [67, null, 70, 74, 72, 70] },   // Gm7
          { bass: 48, chord: [64, 67, 70], mel: [69, null, 67, 64, 67, null] }, // C7
          { bass: 57, chord: [60, 64, 67], mel: [72, null, 76, 74, 72, 69] },   // Am7
          { bass: 50, chord: [60, 65, 69], mel: [74, null, 72, 69, 65, null] }, // Dm7
          { bass: 55, chord: [62, 65, 70], mel: [67, 69, 70, null, 74, null] }, // Gm7
          { bass: 48, chord: [64, 67, 70], mel: [72, null, 70, 67, null, null] }, // C9
          // B 段（法式浪漫小下属上扬）
          { bass: 46, chord: [62, 65, 69], mel: [74, null, 77, 74, 72, 70] },   // Bbmaj7
          { bass: 46, chord: [61, 65, 67], mel: [73, null, 72, 70, 67, null] }, // Bbm6
          { bass: 45, chord: [60, 64, 67], mel: [72, null, 76, 72, 69, null] }, // Am7
          { bass: 50, chord: [60, 66, 69], mel: [74, null, 72, 69, 66, 69] },   // D7
          { bass: 43, chord: [62, 65, 70], mel: [70, null, 74, 72, 70, 67] },   // Gm7
          { bass: 48, chord: [64, 67, 70], mel: [72, null, 70, 67, 64, 67] },   // C7
          { bass: 41, chord: [60, 64, 69], mel: [69, null, 72, null, 69, null] }, // Fmaj7
          { bass: 48, chord: [64, 67, 70], mel: [67, null, 69, 70, null, null] }  // C7 turnaround
        ]
      },

      // 曲目 2：游玩「奶酪快车小跑」（F 大调 4/4 拍带轻微 Swing，每小节 8 个八分音符，16 小节漫步低音+弹跳马林巴）
      playing: {
        bpm: 130,
        urgentBpm: 146,
        stepsPerBar: 8,
        swing: 0.13,
        bars: [
          // A 段（俏皮弹跳）
          { bass: [53, 57, 55, 52], chord: [60, 65, 69], mel: [72, null, 69, 72, 74, null, 72, 69] }, // F6
          { bass: [50, 53, 57, 56], chord: [60, 65, 69], mel: [65, null, 69, 72, 74, 72, 69, null] }, // Dm7
          { bass: [55, 53, 50, 49], chord: [62, 65, 70], mel: [70, null, 67, 70, 74, null, 72, 70] }, // Gm7
          { bass: [48, 52, 55, 52], chord: [64, 67, 70], mel: [69, 67, 64, 67, 70, null, 67, null] }, // C7
          { bass: [53, 50, 48, 46], chord: [60, 64, 69], mel: [72, null, 74, 76, 77, null, 74, 72] }, // Fmaj7
          { bass: [45, 49, 52, 49], chord: [61, 64, 67], mel: [76, null, 73, 76, 79, null, 76, 73] }, // A7
          { bass: [50, 53, 57, 56], chord: [60, 65, 69], mel: [74, null, 72, 69, 65, 69, 72, null] }, // Dm7
          { bass: [55, 53, 48, 47], chord: [64, 67, 70], mel: [70, 69, 67, null, 72, null, 70, 67] }, // Gm7-C7
          // B 段（副歌起飞冲刺）
          { bass: [46, 50, 53, 50], chord: [62, 65, 69], mel: [77, null, 74, 77, 79, null, 77, 74] }, // Bbmaj7
          { bass: [48, 52, 55, 56], chord: [64, 67, 70], mel: [76, null, 72, 76, 74, null, 72, 70] }, // C7
          { bass: [57, 55, 52, 51], chord: [60, 64, 67], mel: [72, null, 76, 72, 69, null, 72, null] }, // Am7
          { bass: [50, 53, 57, 56], chord: [60, 65, 69], mel: [74, null, 77, 74, 72, null, 69, null] }, // Dm7
          { bass: [55, 58, 53, 50], chord: [62, 65, 70], mel: [70, 72, 74, null, 77, null, 74, 70] }, // Gm7
          { bass: [48, 52, 55, 52], chord: [64, 67, 70], mel: [76, null, 74, 72, 70, null, 67, null] }, // C7
          { bass: [53, 57, 60, 57], chord: [60, 65, 69], mel: [69, null, 72, 74, 77, null, 72, null] }, // F6
          { bass: [55, 52, 48, 52], chord: [64, 67, 70], mel: [74, 72, 70, 67, 69, null, 70, null] }  // C7 turnaround
        ]
      },

      // 曲目 3：第 2 关大厅「幽暗古堡孤寂八音盒」（D 和声小调 64 BPM 极简留白，安静带点诡谲寒意）
      castle_title: {
        bpm: 64,
        stepsPerBar: 6,
        swing: 0,
        style: 'castle_eerie',
        bars: [
          { drone: [38, 45], mel: [74, null, null, 77, null, 76] },       // Dm 空灵孤音
          { drone: [38, 45], mel: [73, null, null, null, 69, null] },     // 导音 C# 诡谲留白
          { drone: [34, 41], mel: [70, null, null, 74, null, 73] },       // Bb - C# 增二度悬疑
          { drone: [33, 40], mel: [69, null, null, null, null, null] },   // A 深沉静默呼吸
          { drone: [38, 45], mel: [81, null, null, 77, null, 76] },       // 高音八音盒幽响
          { drone: [39, 46], mel: [75, null, null, 74, null, null] },     // Eb 弗里吉亚寒意
          { drone: [33, 40], mel: [73, null, 70, 69, null, null] },       // 下行叹息
          { drone: [38, 45], mel: [74, null, null, null, null, null] }    // 归于空旷幽暗
        ]
      },

      // 曲目 4：第 2 关游玩「雨夜古堡潜行回廊」（D 小调 74 BPM，安静诡谲、无吵闹鼓点、带幽冷回声）
      castle_playing: {
        bpm: 74,
        urgentBpm: 86,
        stepsPerBar: 8,
        swing: 0,
        style: 'castle_eerie_run',
        bars: [
          { drone: [38, 45], bass: 50, mel: [74, null, null, 77, null, 76, null, null], tick: true },
          { drone: [38, 45], bass: 49, mel: [73, null, 74, null, 69, null, null, null], tick: false },
          { drone: [34, 41], bass: 46, mel: [70, null, null, 74, null, 73, null, 70], tick: true },
          { drone: [33, 40], bass: 45, mel: [69, null, null, null, 64, null, null, null], tick: false },
          { drone: [38, 45], bass: 50, mel: [81, null, null, 77, null, 76, null, 74], tick: true },
          { drone: [39, 46], bass: 51, mel: [75, null, null, 74, null, 70, null, null], tick: false },
          { drone: [31, 38], bass: 43, mel: [67, null, 70, null, 73, null, 74, null], tick: true },
          { drone: [33, 40], bass: 45, mel: [73, null, null, 69, null, null, null, null], tick: false }
        ]
      }
    };
  }

  attach(ac, outputNode) {
    if (!ac || this.ac === ac) return;
    this.ac = ac;
    this.outputNode = outputNode || ac.destination;

    this.bgmBus = ac.createGain();
    this.bgmBus.gain.value = 1.0;

    // 温暖总低通滤波：平时去除数字刺耳高频，暂停时收窄到 440Hz 模拟“橱柜内闷响”
    this.filter = ac.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 2600;
    this.filter.Q.value = 0.7;

    this.stateGain = ac.createGain();
    this.stateGain.gain.value = 0.0001;

    this.toggleGain = ac.createGain();
    this.toggleGain.gain.value = this.enabled ? 1.0 : 0.0001;

    this.bgmBus.connect(this.filter);
    this.filter.connect(this.stateGain);
    this.stateGain.connect(this.toggleGain);
    this.toggleGain.connect(this.outputNode);

    // 预生成 0.12s 爵士刷子短噪波缓冲（整局复用，播放时零内存分配）
    const len = Math.max(1, Math.floor(ac.sampleRate * 0.12));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    this.brushBuffer = buf;

    this._applyMix(true);
    this._syncScheduler();
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (this.ac && this.toggleGain) {
      const now = this.ac.currentTime;
      this.toggleGain.gain.setTargetAtTime(this.enabled ? 1.0 : 0.0001, now, 0.06);
    }
    this._syncScheduler();
  }

  _resolveTrackKey(mode) {
    if (this.theme === 'castle') {
      return mode === 'playing' ? 'castle_playing' : 'castle_title';
    }
    return mode === 'playing' ? 'playing' : 'title';
  }

  setTheme(theme) {
    const nextTheme = theme === 'castle' ? 'castle' : 'kitchen';
    if (nextTheme === this.theme) return;
    this.theme = nextTheme;
    if (this.mode === 'title' || this.mode === 'playing') {
      this.activeTrack = this._resolveTrackKey(this.mode);
      this.stepIndex = 0;
      if (this.ac) {
        this.nextStepTime = this.ac.currentTime + 0.07;
      }
    }
  }

  setMode(mode) {
    const valid = mode === 'title' || mode === 'playing' || mode === 'paused' ? mode : 'silent';
    const prevMode = this.mode;
    this.mode = valid;

    if (valid === 'title' || valid === 'playing') {
      const targetTrack = this._resolveTrackKey(valid);
      const switchingTrack = this.activeTrack !== targetTrack || prevMode === 'silent';
      this.activeTrack = targetTrack;
      if (switchingTrack) {
        this.stepIndex = 0;
        if (this.ac) {
          this.nextStepTime = this.ac.currentTime + 0.07;
        }
      }
      if (valid === 'title') {
        this.isUrgent = false;
        this.isBoosting = false;
      }
    }

    this._applyMix(false);
    this._syncScheduler();
  }

  setDynamics({ urgent = false, boosting = false } = {}) {
    const nextUrgent = !!urgent;
    const nextBoost = !!boosting;
    if (nextUrgent === this.isUrgent && nextBoost === this.isBoosting) return;
    this.isUrgent = nextUrgent;
    this.isBoosting = nextBoost;
    this._applyMix(false);
  }

  setSuspended(suspended) {
    this.suspended = !!suspended;
    if (this.suspended) {
      this._stopScheduler();
      if (this.ac && this.stateGain) {
        this.stateGain.gain.setTargetAtTime(0.0001, this.ac.currentTime, 0.04);
      }
    } else {
      if (this.ac) {
        this.nextStepTime = this.ac.currentTime + 0.07;
      }
      this._applyMix(false);
      this._syncScheduler();
    }
  }

  onAudioResumed() {
    if (!this.ac) return;
    if (this.nextStepTime < this.ac.currentTime + 0.02) {
      this.nextStepTime = this.ac.currentTime + 0.06;
    }
    this._applyMix(false);
    this._syncScheduler();
  }

  _applyMix(immediate) {
    if (!this.ac || !this.stateGain || !this.filter) return;
    const now = this.ac.currentTime;

    let targetGain = 0.0001;
    let targetCutoff = 2600;

    if (!this.suspended) {
      const isCastle = this.theme === 'castle';
      if (this.mode === 'title') {
        targetGain = isCastle ? 0.25 : 0.34;
        targetCutoff = isCastle ? 1850 : 2250;
      } else if (this.mode === 'playing') {
        targetGain = isCastle ? (this.isBoosting ? 0.3 : 0.27) : (this.isBoosting ? 0.41 : 0.36);
        targetCutoff = isCastle
          ? (this.isBoosting ? 2450 : 1950)
          : (this.isBoosting ? 3400 : (this.isUrgent ? 3050 : 2750));
      } else if (this.mode === 'paused') {
        targetGain = 0.12;
        targetCutoff = 420;
      }
    }

    if (immediate) {
      this.stateGain.gain.setValueAtTime(targetGain, now);
      this.filter.frequency.setValueAtTime(targetCutoff, now);
    } else {
      const gainTau = this.mode === 'silent' ? 0.05 : 0.11;
      this.stateGain.gain.setTargetAtTime(targetGain, now, gainTau);
      this.filter.frequency.setTargetAtTime(targetCutoff, now, 0.09);
    }
  }

  _shouldRunScheduler() {
    return !!(
      this.ac &&
      this.enabled &&
      !this.suspended &&
      this.mode !== 'silent'
    );
  }

  _syncScheduler() {
    if (this._shouldRunScheduler()) {
      this._startScheduler();
    } else {
      this._stopScheduler();
    }
  }

  _startScheduler() {
    if (this.timerId !== null || !this.ac) return;
    if (this.nextStepTime < this.ac.currentTime + 0.02) {
      this.nextStepTime = this.ac.currentTime + 0.06;
    }
    this.timerId = window.setInterval(() => this._tick(), this.tickMs);
  }

  _stopScheduler() {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  _getCurrentStepDuration(track) {
    const isPlayingTrack = this.activeTrack === 'playing' || this.activeTrack === 'castle_playing';
    const bpm = (isPlayingTrack && this.isUrgent && track.urgentBpm)
      ? track.urgentBpm
      : track.bpm;
    // 每步为一个八分音符（0.5 拍）
    return 60 / bpm / 2;
  }

  _tick() {
    if (!this.ac || !this._shouldRunScheduler()) {
      this._stopScheduler();
      return;
    }
    if (this.ac.state !== 'running') {
      // AudioContext 尚未解锁或处于挂起态，延后时间锚点避免恢复后积压补播
      this.nextStepTime = this.ac.currentTime + 0.06;
      return;
    }

    const now = this.ac.currentTime;
    // 防止切后台或卡顿回来后一次性补发大量音符
    if (this.nextStepTime < now - 0.25) {
      this.nextStepTime = now + 0.06;
    }

    const track = this.tracks[this.activeTrack];
    if (!track) return;

    const totalSteps = track.bars.length * track.stepsPerBar;
    while (this.nextStepTime < now + this.lookaheadSec) {
      const step = this.stepIndex % totalSteps;
      const stepDur = this._getCurrentStepDuration(track);
      const isOffbeat = (step % 2) === 1;
      const swingOffset = isOffbeat && track.swing ? stepDur * track.swing : 0;

      this._scheduleStep(track, step, this.nextStepTime + swingOffset, stepDur);

      this.nextStepTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % totalSteps;
    }
  }

  _scheduleStep(track, step, time, stepDur) {
    const barIndex = Math.floor(step / track.stepsPerBar);
    const inBar = step % track.stepsPerBar;
    const bar = track.bars[barIndex];
    if (!bar) return;

    // ===== 第 2 关：安静阴森的幽灵古堡配乐（零吵闹鼓点，大量留白 + 失谐八音盒回声 + 幽冷长音弦乐） =====
    if (this.activeTrack === 'castle_title' || this.activeTrack === 'castle_playing') {
      const isRun = this.activeTrack === 'castle_playing';
      const barDur = stepDur * track.stepsPerBar;

      // 每小节起拍铺一层极低沉缓慢呼吸的幽冷弦乐暗涌（Dark Drone）
      if (inBar === 0 && bar.drone) {
        this._playEerieDrone(bar.drone, time, barDur * 0.98, isRun ? 0.055 : 0.048);
      }

      // 游玩时每小节第 1/5 拍极轻拨一声深沉低音大提琴，维持缓慢诡谲步频
      if (isRun && (inBar === 0 || inBar === 4) && bar.bass) {
        const bMidi = inBar === 0 ? bar.bass : bar.bass - 5;
        this._playEerieSubPluck(bMidi, time, stepDur * 2.6, inBar === 0 ? 0.11 : 0.065);
      }

      // 远处古堡老摆钟极轻的滴答回声（安静悬疑感）
      if (isRun && bar.tick && (inBar === 2 || inBar === 6)) {
        this._playClockTick(time, inBar === 2 ? 0.026 : 0.018);
      }

      // 幽冷孤寂的微失谐八音盒单音主旋律 + 空旷石厅延迟回声
      const melMidi = bar.mel[inBar];
      if (melMidi !== null && melMidi !== undefined) {
        const dur = stepDur * (isRun ? 2.4 : 2.9);
        const peak = isRun ? 0.115 : 0.105;
        this._playEerieMusicBox(melMidi, time, dur, peak);
        // 0.34s 后轻柔石厅回声，拉满空旷阴森感！
        this._playEerieMusicBox(melMidi, time + 0.34, dur * 0.72, peak * 0.32);
      }
      return;
    }

    if (this.activeTrack === 'title') {
      // ===== 第 1 关大厅法式圆舞曲（3/4 拍） =====
      if (inBar === 0) {
        this._playPizzBass(bar.bass, time, stepDur * 1.9, 0.24);
      } else if (inBar === 2 || inBar === 4) {
        this._playWarmChord(bar.chord, time, stepDur * 1.35, 0.072);
      }

      const melMidi = bar.mel[inBar];
      if (melMidi !== null && melMidi !== undefined) {
        const nextRest = bar.mel[(inBar + 1) % track.stepsPerBar] === null;
        const dur = nextRest ? stepDur * 1.85 : stepDur * 0.92;
        this._playAccordionLead(melMidi, time, dur, 0.145);
      }
      return;
    }

    // ===== 第 1 关游玩轻爵士小跑（4/4 拍） =====
    if (inBar % 2 === 0) {
      const beatIdx = inBar >> 1;
      const bassMidi = bar.bass[beatIdx];
      if (bassMidi) {
        this._playPizzBass(bassMidi, time, stepDur * 1.65, 0.25);
      }
    }

    if (inBar === 2 || inBar === 5 || inBar === 6) {
      const vol = inBar === 5 ? 0.055 : 0.078;
      this._playWarmChord(bar.chord, time, stepDur * 0.95, vol);
    }

    const melMidi = bar.mel[inBar];
    if (melMidi !== null && melMidi !== undefined) {
      const nextRest = inBar < 7 && bar.mel[inBar + 1] === null;
      const dur = nextRest ? stepDur * 1.55 : stepDur * 0.85;
      this._playMarimbaLead(melMidi, time, dur, 0.175);
    }

    if (inBar === 0 || inBar === 4) {
      this._playSoftKick(time, inBar === 0 ? 0.19 : 0.14);
    }
    if (inBar === 2 || inBar === 6) {
      this._playBrush(time, 0.075, 2900);
    } else if (inBar === 3 || inBar === 7) {
      this._playBrush(time, 0.042, 4200);
    }
  }

  /**
   * 幽暗古堡微失谐八音盒 / 钢片琴（清冷、孤寂、带一丝诡谲寒意）
   */
  _playEerieMusicBox(midi, time, dur, peak) {
    const ac = this.ac;
    const freq = this._midiToFreq(midi);

    const osc1 = ac.createOscillator();
    const osc2 = ac.createOscillator();
    const shimmer = ac.createOscillator();
    const g = ac.createGain();
    const sg = ac.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    shimmer.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    // +7 cents 轻微旧八音盒失谐拍频，瞬间产生毛骨悚然的古旧感
    osc2.frequency.setValueAtTime(freq * 1.0041, time);
    // 2.75 倍非整数玻璃金属泛音（极短），呈现冰冷金属八音盒敲击质感
    shimmer.frequency.setValueAtTime(freq * 2.76, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.45, dur));

    sg.gain.setValueAtTime(0.0001, time);
    sg.gain.linearRampToValueAtTime(peak * 0.16, time + 0.005);
    sg.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    osc1.connect(g);
    osc2.connect(g);
    shimmer.connect(sg);
    sg.connect(g);
    g.connect(this.bgmBus);

    osc1.start(time);
    osc2.start(time);
    shimmer.start(time);
    osc1.stop(time + Math.max(0.5, dur + 0.06));
    osc2.stop(time + Math.max(0.5, dur + 0.06));
    shimmer.stop(time + 0.16);
  }

  /**
   * 极安静深沉的幽冷低音弦乐暗涌（缓慢起落，烘托恐怖古堡静谧压迫感）
   */
  _playEerieDrone(midis, time, dur, peak) {
    const ac = this.ac;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, time);
    lp.Q.value = 0.8;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + dur * 0.35);
    g.gain.linearRampToValueAtTime(peak * 0.72, time + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.18);

    lp.connect(g);
    g.connect(this.bgmBus);

    for (let i = 0; i < midis.length; i++) {
      const osc = ac.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      const f = this._midiToFreq(midis[i]);
      osc.frequency.setValueAtTime(f * (i === 0 ? 1 : 1.003), time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.22);
    }
  }

  /**
   * 缓慢深沉的低音大提琴幽暗拨弦
   */
  _playEerieSubPluck(midi, time, dur, peak) {
    const ac = this.ac;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this._midiToFreq(midi), time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(1.1, dur));
    osc.connect(g);
    g.connect(this.bgmBus);
    osc.start(time);
    osc.stop(time + Math.min(1.15, dur + 0.05));
  }

  /**
   * 远处空旷古堡老座钟极轻滴答声
   */
  _playClockTick(time, peak) {
    const ac = this.ac;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, time);
    osc.frequency.exponentialRampToValueAtTime(420, time + 0.028);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.036);
    osc.connect(g);
    g.connect(this.bgmBus);
    osc.start(time);
    osc.stop(time + 0.042);
  }

  /**
   * 温暖手风琴/柔和木笛领奏（大厅圆舞曲）
   */
  _playAccordionLead(midi, time, dur, peak) {
    const ac = this.ac;
    const freq = this._midiToFreq(midi);

    const osc1 = ac.createOscillator();
    const osc2 = ac.createOscillator();
    const g = ac.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    // 轻微巴黎手风琴双簧拍频（+4 cents），音色立即温暖立体
    osc2.frequency.setValueAtTime(freq * 1.0023, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.022);
    g.gain.setTargetAtTime(peak * 0.62, time + 0.04, dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.05);

    osc1.connect(g);
    osc2.connect(g);
    g.connect(this.bgmBus);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.07);
    osc2.stop(time + dur + 0.07);
  }

  /**
   * 弹跳木质马林巴领奏（游玩关卡）
   */
  _playMarimbaLead(midi, time, dur, peak) {
    const ac = this.ac;
    const freq = this._midiToFreq(midi);

    const osc = ac.createOscillator();
    const overtone = ac.createOscillator();
    const g = ac.createGain();
    const og = ac.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    // 极短的木槌敲击泛音（2 倍频瞬态，35ms 衰减，呈现脆而不刺耳的木质颗感）
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.14, dur));

    og.gain.setValueAtTime(0.0001, time);
    og.gain.linearRampToValueAtTime(peak * 0.38, time + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    osc.connect(g);
    overtone.connect(og);
    og.connect(g);
    g.connect(this.bgmBus);

    osc.start(time);
    overtone.start(time);
    osc.stop(time + Math.max(0.16, dur + 0.03));
    overtone.stop(time + 0.06);
  }

  /**
   * 圆润拨弦大提琴/原声木贝斯（Walking Pizzicato Bass）
   */
  _playPizzBass(midi, time, dur, peak) {
    const ac = this.ac;
    const freq = this._midiToFreq(midi);

    const osc = ac.createOscillator();
    const g = ac.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.008, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.028);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.42, dur));

    osc.connect(g);
    g.connect(this.bgmBus);

    osc.start(time);
    osc.stop(time + Math.min(0.45, dur + 0.03));
  }

  /**
   * 柔和伴奏柱式和弦（吉他/手风琴铺底）
   */
  _playWarmChord(midis, time, dur, peak) {
    const ac = this.ac;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    g.connect(this.bgmBus);

    for (let i = 0; i < midis.length; i++) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this._midiToFreq(midis[i]), time);
      osc.connect(g);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }
  }

  /**
   * 极柔低音鼓（增加步伐稳重感，不轰头）
   */
  _playSoftKick(time, peak) {
    const ac = this.ac;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.085);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(g);
    g.connect(this.bgmBus);
    osc.start(time);
    osc.stop(time + 0.13);
  }

  /**
   * 爵士轻刷子 Hi-Hat / Brush（复用预生成噪波缓冲，零 GC）
   */
  _playBrush(time, peak, freq) {
    if (!this.brushBuffer) return;
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = this.brushBuffer;

    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, time);
    f.Q.value = 1.6;

    const g = ac.createGain();
    g.gain.setValueAtTime(peak, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

    src.connect(f);
    f.connect(g);
    g.connect(this.bgmBus);
    src.start(time);
    src.stop(time + 0.1);
  }
};
