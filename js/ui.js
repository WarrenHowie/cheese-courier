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
    this.btnMuteTitle = document.getElementById('btn-mute-title');
    this.btnBgmHud = document.getElementById('btn-bgm-hud');
    this.btnBgmPause = document.getElementById('btn-bgm-pause');
    this.btnBgmTitle = document.getElementById('btn-bgm-title');

    this.elTitlePlayerName = document.getElementById('title-player-name');
    this.elTitleBestBar = document.getElementById('title-best-bar');

    this.modalLeaderboard = document.getElementById('modal-leaderboard');
    this.elLbModeBadge = document.getElementById('lb-mode-badge');
    this.elLbPlayerName = document.getElementById('lb-player-name');
    this.elLbMySummary = document.getElementById('lb-my-summary');
    this.elLbNameForm = document.getElementById('lb-name-form');
    this.elLbNameInput = document.getElementById('lb-name-input');
    this.elLbList = document.getElementById('lb-list');
    this.elLbFooterNote = document.getElementById('lb-footer-note');
    this.elVicRankStatus = document.getElementById('vic-rank-status');

    this.modalControls = document.getElementById('modal-controls');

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
    document.getElementById('btn-pause-home').addEventListener('click', () => this.cb.onReturnHome());

    document.getElementById('btn-fail-checkpoint').addEventListener('click', () => this.cb.onRespawnCheckpoint());
    document.getElementById('btn-fail-restart').addEventListener('click', () => this.cb.onRestartFull());
    document.getElementById('btn-fail-home').addEventListener('click', () => this.cb.onReturnHome());

    document.getElementById('btn-victory-retry').addEventListener('click', () => this.cb.onRestartFull());
    document.getElementById('btn-victory-leaderboard').addEventListener('click', () => this.cb.onOpenLeaderboard(false));
    document.getElementById('btn-victory-home').addEventListener('click', () => this.cb.onReturnHome());

    // 待开始大厅：排行榜、操作指南、快捷改昵称
    document.getElementById('btn-open-leaderboard').addEventListener('click', () => this.cb.onOpenLeaderboard(false));
    document.getElementById('btn-title-profile').addEventListener('click', () => this.cb.onOpenLeaderboard(true));
    document.getElementById('btn-open-controls').addEventListener('click', () => this.openControlsModal());

    // 排行榜子弹窗按钮
    document.getElementById('btn-lb-close').addEventListener('click', () => this.closeSubModals());
    document.getElementById('btn-lb-refresh').addEventListener('click', () => this.cb.onRefreshLeaderboard());
    document.getElementById('btn-lb-edit-name').addEventListener('click', () => this.toggleNameEditor(true));
    document.getElementById('btn-lb-cancel-name').addEventListener('click', () => this.toggleNameEditor(false));
    this.elLbNameForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.cb.onSavePlayerName(this.elLbNameInput.value);
      this.toggleNameEditor(false);
    });

    // 操作指南子弹窗按钮
    document.getElementById('btn-controls-close').addEventListener('click', () => this.closeSubModals());
    document.getElementById('btn-controls-ok').addEventListener('click', () => this.closeSubModals());

    // 点击遮罩空白处关闭子弹窗
    [this.modalLeaderboard, this.modalControls].forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.closeSubModals();
      });
    });

    const handleMute = () => {
      const muted = this.cb.onToggleMute();
      this.syncMute(muted);
    };
    this.btnMuteHud.addEventListener('click', handleMute);
    this.btnMutePause.addEventListener('click', handleMute);
    if (this.btnMuteTitle) this.btnMuteTitle.addEventListener('click', handleMute);

    const handleBgm = () => {
      const enabled = this.cb.onToggleBgm();
      this.syncBgm(enabled);
    };
    if (this.btnBgmHud) this.btnBgmHud.addEventListener('click', handleBgm);
    if (this.btnBgmPause) this.btnBgmPause.addEventListener('click', handleBgm);
    if (this.btnBgmTitle) this.btnBgmTitle.addEventListener('click', handleBgm);
  }

  syncMute(muted) {
    this.btnMuteHud.textContent = muted ? '🔇' : '🔊';
    this.btnMuteHud.classList.toggle('audio-off', !!muted);
    this.btnMuteHud.title = muted ? '音效已关（点击开启）' : '开关音效';
    this.btnMutePause.textContent = muted ? '🔇 音效关' : '🔊 音效开';
    this.btnMutePause.classList.toggle('audio-off', !!muted);
    if (this.btnMuteTitle) {
      this.btnMuteTitle.textContent = muted ? '🔇' : '🔊';
      this.btnMuteTitle.classList.toggle('audio-off', !!muted);
      this.btnMuteTitle.title = muted ? '音效已关（点击开启）' : '开关音效';
    }
  }

  syncBgm(enabled) {
    const off = !enabled;
    const tip = off ? '背景音乐已关（点击开启）' : '开关背景音乐';
    if (this.btnBgmHud) {
      this.btnBgmHud.textContent = '🎵';
      this.btnBgmHud.classList.toggle('audio-off', off);
      this.btnBgmHud.title = tip;
    }
    if (this.btnBgmTitle) {
      this.btnBgmTitle.textContent = '🎵';
      this.btnBgmTitle.classList.toggle('audio-off', off);
      this.btnBgmTitle.title = tip;
    }
    if (this.btnBgmPause) {
      this.btnBgmPause.textContent = off ? '🎵 音乐关' : '🎵 音乐开';
      this.btnBgmPause.classList.toggle('audio-off', off);
    }
  }

  hasOpenSubModal() {
    return !this.modalLeaderboard.classList.contains('hidden') || !this.modalControls.classList.contains('hidden');
  }

  openControlsModal() {
    this.modalLeaderboard.classList.add('hidden');
    this.modalControls.classList.remove('hidden');
  }

  openLeaderboardModal(focusNameEditor = false) {
    this.modalControls.classList.add('hidden');
    this.modalLeaderboard.classList.remove('hidden');
    this.toggleNameEditor(!!focusNameEditor);
  }

  closeSubModals() {
    this.toggleNameEditor(false);
    this.modalLeaderboard.classList.add('hidden');
    this.modalControls.classList.add('hidden');
  }

  toggleNameEditor(show) {
    this.elLbNameForm.classList.toggle('hidden', !show);
    if (show) {
      this.elLbNameInput.value = this.elLbPlayerName.textContent || '';
      setTimeout(() => {
        this.elLbNameInput.focus();
        this.elLbNameInput.select();
      }, 40);
    } else if (document.activeElement === this.elLbNameInput) {
      this.elLbNameInput.blur();
    }
  }

  syncPlayerProfile(name, personalBest) {
    if (this.elTitlePlayerName) this.elTitlePlayerName.textContent = name;
    if (this.elLbPlayerName) this.elLbPlayerName.textContent = name;

    if (personalBest) {
      const starsStr = '★'.repeat(personalBest.stars) + '☆'.repeat(3 - personalBest.stars);
      const secStr = (personalBest.elapsed_ms / 1000).toFixed(1);
      const summary = `${starsStr} · ${secStr}s · 🍞${personalBest.crumbs}`;
      if (this.elTitleBestBar) this.elTitleBestBar.textContent = `个人最佳：${summary}`;
      if (this.elLbMySummary) this.elLbMySummary.textContent = `最佳 ${summary}`;
    } else {
      if (this.elTitleBestBar) {
        this.elTitleBestBar.textContent = '踩着大奶酪轮闯入巨人厨房，安全滚进暖光老鼠洞！';
      }
      if (this.elLbMySummary) this.elLbMySummary.textContent = '暂无通关记录';
    }
  }

  setLeaderboardLoading() {
    this.elLbModeBadge.className = 'lb-mode-badge';
    this.elLbModeBadge.textContent = '同步中…';
    this.elLbList.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'lb-empty';
    empty.textContent = '正在拉取最新排行榜数据…';
    this.elLbList.appendChild(empty);
  }

  renderLeaderboard({ mode, entries, myClientId, error }) {
    this.elLbModeBadge.className = 'lb-mode-badge';
    if (mode === 'online') {
      this.elLbModeBadge.classList.add('online');
      this.elLbModeBadge.textContent = '☁️ 全服实时榜';
      this.elLbFooterNote.textContent = '按 星级 → 用时 → 面包屑 排行 · 全服实时同步，每人保留个人最佳';
    } else if (mode === 'local_fallback') {
      this.elLbModeBadge.classList.add('local');
      this.elLbModeBadge.textContent = '⚠ 离线本地榜';
      this.elLbFooterNote.textContent = `暂无法连接云端（${error || '网络异常'}），当前展示本机记录`;
    } else {
      this.elLbModeBadge.classList.add('local');
      this.elLbModeBadge.textContent = '📱 本地预览榜';
      this.elLbFooterNote.textContent = '填入 Supabase 配置后即可自动切换全服好友实时排行榜';
    }

    this.elLbList.innerHTML = '';
    if (!entries || entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lb-empty';
      empty.textContent = mode === 'online'
        ? '全服榜单虚位以待！完成首趟配送即可成为第 1 名 🧀'
        : '还没有通关记录哦！快去把第一块奶酪送进老鼠洞吧 🧀';
      this.elLbList.appendChild(empty);
      return;
    }

    const medals = ['🥇', '🥈', '🥉'];
    entries.forEach((item, index) => {
      const rankNum = index + 1;
      const isMe = item.client_id && item.client_id === myClientId;

      const row = document.createElement('div');
      row.className = `lb-row${isMe ? ' is-me' : ''}`;

      const rankEl = document.createElement('div');
      rankEl.className = `lb-rank${rankNum <= 3 ? ` top-${rankNum}` : ''}`;
      rankEl.textContent = rankNum <= 3 ? medals[rankNum - 1] : String(rankNum);

      const nameCol = document.createElement('div');
      nameCol.className = 'lb-name-col';

      const nameText = document.createElement('span');
      nameText.className = 'lb-name-text';
      nameText.textContent = item.player_name || '神秘快递鼠';
      nameCol.appendChild(nameText);

      if (isMe) {
        const meTag = document.createElement('span');
        meTag.className = 'lb-me-tag';
        meTag.textContent = '我';
        nameCol.appendChild(meTag);
      }

      const devTag = document.createElement('span');
      devTag.className = 'lb-dev-tag';
      devTag.textContent = item.device_type === 'desktop' ? '💻' : '📱';
      devTag.title = item.device_type === 'desktop' ? '电脑端' : '手机端';
      nameCol.appendChild(devTag);

      const starsEl = document.createElement('div');
      starsEl.className = 'lb-stars';
      const litStars = Math.max(1, Math.min(3, item.stars || 1));
      starsEl.appendChild(document.createTextNode('★'.repeat(litStars)));
      if (litStars < 3) {
        const dimSpan = document.createElement('span');
        dimSpan.className = 'dim';
        dimSpan.textContent = '★'.repeat(3 - litStars);
        starsEl.appendChild(dimSpan);
      }

      const metricsEl = document.createElement('div');
      metricsEl.className = 'lb-metrics';
      const timeSpan = document.createElement('span');
      timeSpan.textContent = `${((item.elapsed_ms || 0) / 1000).toFixed(1)}s`;
      const crumbSpan = document.createElement('span');
      crumbSpan.className = 'lb-metric-sub';
      crumbSpan.textContent = `🍞${item.crumbs || 0}`;
      metricsEl.appendChild(timeSpan);
      metricsEl.appendChild(crumbSpan);

      row.appendChild(rankEl);
      row.appendChild(nameCol);
      row.appendChild(starsEl);
      row.appendChild(metricsEl);
      this.elLbList.appendChild(row);
    });
  }

  setVictoryRankStatus(text) {
    if (this.elVicRankStatus) {
      this.elVicRankStatus.textContent = text;
    }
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
    this.closeSubModals();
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
