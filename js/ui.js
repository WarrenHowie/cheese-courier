/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 界面管理模块：开始画面、左上角 HUD、奶酪完整度显示、教学/检查点浮条、暂停菜单、失败与通关星级结算
 * 修复：
 * - 按 Esc 暂停或弹出任何结算窗时自动隐藏底部 toast 横幅
 * - 2 星称号改为「银牌配送员！」
 * - 通关结算清晰展示整局实际受伤次数与有效完整度（防检查点洗血刷 3 星）
 */
window.CheeseCourier.UIManager = class UIManager {
  constructor(callbacks) {
    this.cb = callbacks;

    this.elHud = document.getElementById('hud');
    this.elTimer = document.getElementById('hud-timer');
    this.elCrumbs = document.getElementById('hud-crumbs');
    this.elIntegrity = document.getElementById('hud-integrity');
    this.elBoostFill = document.getElementById('hud-boost-fill');
    this.elFps = document.getElementById('hud-fps');
    this.elSpeedLines = document.getElementById('speed-lines');

    this.elToast = document.getElementById('toast-banner');
    this.elToastTitle = document.getElementById('toast-title');
    this.elToastText = document.getElementById('toast-text');

    this.screenStart = document.getElementById('screen-start');
    this.screenPause = document.getElementById('screen-pause');
    this.screenFail = document.getElementById('screen-fail');
    this.screenVictory = document.getElementById('screen-victory');

    this.btnMuteHud = document.getElementById('btn-mute-hud');
    this.btnMutePause = document.getElementById('btn-mute-pause');

    this.elTouchControls = document.getElementById('touch-controls');
    this.btnTouchBoost = document.getElementById('btn-touch-boost');
    this.elTouchBoostRing = document.getElementById('touch-boost-ring');
    this.btnTouchJump = document.getElementById('btn-touch-jump');

    this.isTouchMode = false;
    this.currentScreen = 'start';
    this.toastTimer = 0;
    this.lastToastKey = '';
    this.integrityNodes = [];
    this.lastIntegrity = -1;
    this.lastMaxIntegrity = -1;
    this.lastTimerText = '';
    this.lastWarnTime = null;
    this.lastCrumbsText = '';
    this.lastBoostWidth = '';
    this.lastFpsText = '';
    this.lastBoostRingPct = -1;
    this.lastBoostLow = null;

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-start').addEventListener('click', () => this.cb.onStart());
    document.getElementById('btn-pause-hud').addEventListener('click', () => this.cb.onTogglePause());
    document.getElementById('btn-resume').addEventListener('click', () => this.cb.onTogglePause());
    document.getElementById('btn-pause-checkpoint').addEventListener('click', () => this.cb.onRespawnCheckpoint());
    document.getElementById('btn-pause-restart').addEventListener('click', () => this.cb.onRestartFull());

    document.getElementById('btn-fail-checkpoint').addEventListener('click', () => this.cb.onRespawnCheckpoint());
    document.getElementById('btn-fail-restart').addEventListener('click', () => this.cb.onRestartFull());
    document.getElementById('btn-victory-retry').addEventListener('click', () => this.cb.onRestartFull());

    const handleMute = () => {
      const muted = this.cb.onToggleMute();
      this.syncMute(muted);
    };
    this.btnMuteHud.addEventListener('click', handleMute);
    this.btnMutePause.addEventListener('click', handleMute);
  }

  syncMute(muted) {
    this.btnMuteHud.textContent = muted ? '🔇' : '🔊';
    this.btnMutePause.textContent = muted ? '开启音效' : '静音';
  }

  setTouchMode(enabled) {
    this.isTouchMode = !!enabled;
    document.body.classList.toggle('touch-mode', this.isTouchMode);
    this._syncTouchControlsVisibility();
  }

  _syncTouchControlsVisibility() {
    if (!this.elTouchControls) return;
    const show = this.isTouchMode && this.currentScreen === 'playing';
    this.elTouchControls.classList.toggle('hidden', !show);
    this.elTouchControls.setAttribute('aria-hidden', String(!show));
  }

  hideToast() {
    this.toastTimer = 0;
    this.elToast.classList.remove('visible');
  }

  showScreen(name) {
    this.currentScreen = name;
    this.screenStart.classList.toggle('hidden', name !== 'start');
    this.screenPause.classList.toggle('hidden', name !== 'pause');
    this.screenFail.classList.toggle('hidden', name !== 'fail');
    this.screenVictory.classList.toggle('hidden', name !== 'victory');
    this.elHud.classList.toggle('hidden', name === 'start');
    this._syncTouchControlsVisibility();

    // 暂停、失败、通关或开始界面弹出时一律立即隐藏底部 toast 横幅，绝不重叠遮挡弹窗
    if (name !== 'playing') {
      this.setBoostEffect(false);
      this.hideToast();
    }
  }

  formatTime(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  updateHud({ elapsed, timeLimit, crumbs, totalCrumbs, integrity, maxIntegrity, boostEnergy, boostCooldown, fps }) {
    const remain = Math.max(0, timeLimit - elapsed);
    const timerText = `${this.formatTime(elapsed)} / 剩 ${Math.ceil(remain)}s`;
    if (timerText !== this.lastTimerText) {
      this.elTimer.textContent = timerText;
      this.lastTimerText = timerText;
    }
    const warnTime = remain <= 20;
    if (warnTime !== this.lastWarnTime) {
      this.elTimer.classList.toggle('warn-time', warnTime);
      this.lastWarnTime = warnTime;
    }

    const crumbsText = `${crumbs} / ${totalCrumbs}`;
    if (crumbsText !== this.lastCrumbsText) {
      this.elCrumbs.textContent = crumbsText;
      this.lastCrumbsText = crumbsText;
    }

    const clampedBoost = Math.max(0, Math.min(100, boostEnergy));
    const boostPctInt = Math.round(clampedBoost);
    const boostWidth = `${boostPctInt}%`;
    if (boostWidth !== this.lastBoostWidth) {
      this.elBoostFill.style.width = boostWidth;
      this.lastBoostWidth = boostWidth;
    }

    if (this.elTouchBoostRing && this.btnTouchBoost) {
      if (boostPctInt !== this.lastBoostRingPct) {
        this.elTouchBoostRing.style.setProperty('--boost-pct', boostWidth);
        this.lastBoostRingPct = boostPctInt;
      }
      const isLow = clampedBoost <= 8 || (boostCooldown && boostCooldown > 0);
      if (isLow !== this.lastBoostLow) {
        this.btnTouchBoost.classList.toggle('low-energy', !!isLow);
        this.lastBoostLow = isLow;
      }
    }

    if (typeof fps === 'number') {
      const fpsText = `${fps} FPS`;
      if (fpsText !== this.lastFpsText) {
        this.elFps.textContent = fpsText;
        this.lastFpsText = fpsText;
      }
    }

    if (maxIntegrity !== this.lastMaxIntegrity) {
      this.elIntegrity.innerHTML = '';
      this.integrityNodes = [];
      for (let i = 0; i < maxIntegrity; i++) {
        const sp = document.createElement('span');
        sp.className = 'cheese-wedge-icon intact';
        this.elIntegrity.appendChild(sp);
        this.integrityNodes.push(sp);
      }
      this.lastMaxIntegrity = maxIntegrity;
      this.lastIntegrity = -1;
    }

    if (integrity !== this.lastIntegrity) {
      for (let i = 0; i < this.integrityNodes.length; i++) {
        const intact = i < integrity;
        const node = this.integrityNodes[i];
        node.classList.toggle('intact', intact);
        node.classList.toggle('missing', !intact);
        node.title = intact ? '完好奶酪角' : '已撞缺';
      }
      this.lastIntegrity = integrity;
    }
  }

  setBoostEffect(active) {
    this.elSpeedLines.classList.toggle('active', !!active);
  }

  showToast(key, title, text, duration = 3.8) {
    if (key && key === this.lastToastKey && this.toastTimer > 0.3) return;
    this.lastToastKey = key || '';
    this.elToastTitle.textContent = title;
    this.elToastText.textContent = text;
    this.elToast.classList.add('visible');
    this.toastTimer = duration;
  }

  updateToast(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.elToast.classList.remove('visible');
      }
    }
  }

  showFail(reason, checkpointName, isTimeout) {
    document.getElementById('fail-reason').textContent = reason;
    document.getElementById('fail-checkpoint-note').textContent = isTimeout
      ? '本关时间已用尽，再试一次挑战更快送达吧！'
      : `复活位置：${checkpointName}（整局受伤记录保留用于星级评定）`;
    const btnCp = document.getElementById('btn-fail-checkpoint');
    btnCp.classList.toggle('hidden', !!isTimeout);
    this.showScreen('fail');
  }

  showVictory({ stars, elapsed, crumbs, totalCrumbs, integrity, totalHits, maxIntegrity, rules }) {
    const starsEl = document.getElementById('victory-stars');
    starsEl.innerHTML = '';
    for (let i = 1; i <= 3; i++) {
      const sp = document.createElement('span');
      sp.className = `star-item ${i <= stars ? 'lit' : 'dim'}`;
      sp.style.animationDelay = `${(i - 1) * 0.16}s`;
      sp.textContent = '★';
      starsEl.appendChild(sp);
    }

    // 2 星称号改为更贴切的「银牌配送员！」
    const titles = ['', '顺利送达！', '银牌配送员！', '传奇奶酪杂技大师！'];
    document.getElementById('victory-rank').textContent = titles[stars] || '顺利送达！';
    document.getElementById('vic-time').textContent = `${elapsed.toFixed(1)} 秒`;
    document.getElementById('vic-crumbs').textContent = `${crumbs} / ${totalCrumbs}`;
    document.getElementById('vic-integrity').textContent = `${integrity} / ${maxIntegrity}（失误 ${totalHits} 次）`;

    const checkTime = elapsed <= rules.fastTime;
    const checkCrumbs = crumbs >= rules.minCrumbsThreeStar;
    const checkIntact = integrity >= rules.minIntegrityThreeStar;

    document.getElementById('vic-checklist').innerHTML = `
      <li class="${checkTime ? 'ok' : ''}">${checkTime ? '✓' : '○'} 快速送达（≤ ${rules.fastTime} 秒）</li>
      <li class="${checkCrumbs ? 'ok' : ''}">${checkCrumbs ? '✓' : '○'} 沿途觅食（面包屑 ≥ ${rules.minCrumbsThreeStar} 颗）</li>
      <li class="${checkIntact ? 'ok' : ''}">${checkIntact ? '✓' : '○'} 完好奶酪（整局真实完整度 ≥ ${rules.minIntegrityThreeStar} 格）</li>
    `;

    this.showScreen('victory');
  }
};
