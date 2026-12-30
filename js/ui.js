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
    this.elCrumbsLabel = document.getElementById('hud-crumbs-label');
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

    this.elTitleLevelBadge = document.getElementById('title-level-badge');
    this.btnLevel1 = document.getElementById('btn-level-1');
    this.btnLevel2 = document.getElementById('btn-level-2');
    this.elTitlePlayerName = document.getElementById('title-player-name');
    this.elTitleBestBar = document.getElementById('title-best-bar');
    this.btnGhostToggle = document.getElementById('btn-ghost-toggle');
    this.elHudGhostRow = document.getElementById('hud-ghost-row');
    this.elHudGhostName = document.getElementById('hud-ghost-name');
    this.elHudGhostDelta = document.getElementById('hud-ghost-delta');
    this.elHudChallengeRow = document.getElementById('hud-challenge-row');
    this.elHudChallengeName = document.getElementById('hud-challenge-name');
    this.elHudChallengeTarget = document.getElementById('hud-challenge-target');
    this.elChallengeBanner = document.getElementById('challenge-banner');
    this.elChallengeBannerText = document.getElementById('challenge-banner-text');
    this.btnChallengeDismiss = document.getElementById('btn-challenge-dismiss');
    this.elVicGhostStatus = document.getElementById('vic-ghost-status');
    this.elVicChallengeStatus = document.getElementById('vic-challenge-status');
    this.btnVictoryShare = document.getElementById('btn-victory-share');
    this.btnLbSharePb = document.getElementById('btn-lb-share-pb');

    // 合体分享弹窗（战绩海报 + 约战链接）
    this.modalShare = document.getElementById('modal-share');
    this.elSharePosterImg = document.getElementById('share-poster-img');
    this.elSharePosterTip = document.getElementById('share-poster-tip');
    this.elShareSummaryPill = document.getElementById('share-summary-pill');
    this.btnShareSave = document.getElementById('btn-share-save');
    this.btnShareCopy = document.getElementById('btn-share-copy');
    this.btnShareCopyUrl = document.getElementById('btn-share-copy-url');
    this.elShareTextPreview = document.getElementById('share-text-preview');
    this.elShareFeedback = document.getElementById('share-feedback');
    this.btnMutFragile = document.getElementById('btn-mut-fragile');
    this.btnMutDarkFog = document.getElementById('btn-mut-darkfog');
    this.elHudMutatorBadges = document.getElementById('hud-mutator-badges');
    this.elVicMutatorStatus = document.getElementById('vic-mutator-status');
    this.lastGhostDeltaText = '';
    this.lastGhostDeltaClass = '';
    this.lastGhostNameText = '';

    this.modalLeaderboard = document.getElementById('modal-leaderboard');
    this.tabLbLevel1 = document.getElementById('tab-lb-level1');
    this.tabLbLevel2 = document.getElementById('tab-lb-level2');
    this.elLbModeBadge = document.getElementById('lb-mode-badge');
    this.elLbPlayerName = document.getElementById('lb-player-name');
    this.elLbMySummary = document.getElementById('lb-my-summary');
    this.elLbNameForm = document.getElementById('lb-name-form');
    this.elLbNameInput = document.getElementById('lb-name-input');
    this.elLbList = document.getElementById('lb-list');
    this.elLbFooterNote = document.getElementById('lb-footer-note');
    this.elVicRankStatus = document.getElementById('vic-rank-status');
    this.elVicCrumbsLabel = document.getElementById('vic-crumbs-label');
    this.btnVictoryNext = document.getElementById('btn-victory-next');
    this.elCtrlStarTipText = document.getElementById('ctrl-star-tip-text');

    // WebGL 上下文提示与减弱动态偏好
    this.elWebglNotice = document.getElementById('webgl-notice');
    this.elWebglNoticeText = document.getElementById('webgl-notice-text');
    this.btnWebglRetry = document.getElementById('btn-webgl-retry');
    this.webglNoticeTimer = null;
    this.reducedMotion = false;

    this.modalControls = document.getElementById('modal-controls');

    // 实时 3D 皮肤衣橱与新解锁提示
    this.modalSkins = document.getElementById('modal-skins');
    this.elSkinsNewDot = document.getElementById('skins-new-dot');
    this.elSkinsCountBadge = document.getElementById('skins-count-badge');
    this.elSkinsComboLabel = document.getElementById('skins-combo-label');
    this.elTabSkinsMouse = document.getElementById('tab-skins-mouse');
    this.elTabSkinsCheese = document.getElementById('tab-skins-cheese');
    this.elSkinsGrid = document.getElementById('skins-grid');
    this.elSkinDetailName = document.getElementById('skin-detail-name');
    this.elSkinDetailState = document.getElementById('skin-detail-state');
    this.elSkinDetailDesc = document.getElementById('skin-detail-desc');
    this.elSkinDetailReq = document.getElementById('skin-detail-req');
    this.btnSkinEquip = document.getElementById('btn-skin-equip');
    this.elVicUnlockBanner = document.getElementById('vic-unlock-banner');

    // 衣橱动作与镜头预览控件
    this.btnPreviewRun = document.getElementById('btn-preview-run');
    this.btnPreviewBoost = document.getElementById('btn-preview-boost');
    this.btnPreviewJump = document.getElementById('btn-preview-jump');
    this.btnPreviewChip = document.getElementById('btn-preview-chip');
    this.btnPreviewZoomIn = document.getElementById('btn-preview-zoom-in');
    this.btnPreviewZoomOut = document.getElementById('btn-preview-zoom-out');
    this.btnPreviewSpin = document.getElementById('btn-preview-spin');
    this.btnPreviewReset = document.getElementById('btn-preview-reset');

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
    if (this.btnVictoryShare) {
      this.btnVictoryShare.addEventListener('click', () => {
        if (this.cb.onOpenVictoryShare) this.cb.onOpenVictoryShare();
      });
    }
    if (this.btnVictoryNext) {
      this.btnVictoryNext.addEventListener('click', () => {
        if (this.cb.onNextLevel) this.cb.onNextLevel();
      });
    }
    document.getElementById('btn-victory-leaderboard').addEventListener('click', () => this.cb.onOpenLeaderboard(false));
    document.getElementById('btn-victory-home').addEventListener('click', () => this.cb.onReturnHome());

    if (this.btnChallengeDismiss) {
      this.btnChallengeDismiss.addEventListener('click', () => {
        if (this.cb.onDismissChallenge) this.cb.onDismissChallenge();
      });
    }
    if (this.btnLbSharePb) {
      this.btnLbSharePb.addEventListener('click', () => {
        if (this.cb.onShareLeaderboardPb) this.cb.onShareLeaderboardPb();
      });
    }

    // 战绩分享弹窗按钮
    const btnShareClose = document.getElementById('btn-share-close');
    if (btnShareClose) {
      btnShareClose.addEventListener('click', () => this.closeShareModal());
    }
    if (this.modalShare) {
      this.modalShare.addEventListener('click', (e) => {
        if (e.target === this.modalShare) this.closeShareModal();
      });
    }
    if (this.btnShareSave) {
      this.btnShareSave.addEventListener('click', () => {
        if (this.cb.onSaveSharePoster) this.cb.onSaveSharePoster();
      });
    }
    if (this.btnShareCopy) {
      this.btnShareCopy.addEventListener('click', () => {
        if (this.cb.onCopyShareText) this.cb.onCopyShareText();
      });
    }
    if (this.btnShareCopyUrl) {
      this.btnShareCopyUrl.addEventListener('click', () => {
        if (this.cb.onCopyShareUrl) this.cb.onCopyShareUrl();
      });
    }

    // 大厅选关按钮
    if (this.btnLevel1) {
      this.btnLevel1.addEventListener('click', () => {
        if (this.cb.onSelectLevel) this.cb.onSelectLevel('level1');
      });
    }
    if (this.btnLevel2) {
      this.btnLevel2.addEventListener('click', () => {
        if (this.cb.onSelectLevel) this.cb.onSelectLevel('level2');
      });
    }
    if (this.btnGhostToggle) {
      this.btnGhostToggle.addEventListener('click', () => {
        if (this.cb.onToggleGhostMode) this.cb.onToggleGhostMode();
      });
    }
    if (this.btnMutFragile) {
      this.btnMutFragile.addEventListener('click', () => {
        if (this.cb.onToggleMutator) this.cb.onToggleMutator('fragile');
      });
    }
    if (this.btnMutDarkFog) {
      this.btnMutDarkFog.addEventListener('click', () => {
        if (this.cb.onToggleMutator) this.cb.onToggleMutator('darkFog');
      });
    }

    // 排行榜双关切换 Tab
    if (this.tabLbLevel1) {
      this.tabLbLevel1.addEventListener('click', () => {
        if (this.cb.onSelectLeaderboardLevel) this.cb.onSelectLeaderboardLevel('level1');
      });
    }
    if (this.tabLbLevel2) {
      this.tabLbLevel2.addEventListener('click', () => {
        if (this.cb.onSelectLeaderboardLevel) this.cb.onSelectLeaderboardLevel('level2');
      });
    }

    // 待开始大厅：排行榜、皮肤衣橱、操作指南、快捷改昵称
    document.getElementById('btn-open-leaderboard').addEventListener('click', () => this.cb.onOpenLeaderboard(false));
    document.getElementById('btn-title-profile').addEventListener('click', () => this.cb.onOpenLeaderboard(true));
    document.getElementById('btn-open-controls').addEventListener('click', () => this.openControlsModal());
    document.getElementById('btn-open-skins').addEventListener('click', () => this.cb.onOpenSkins());

    // 实时 3D 皮肤衣橱按钮
    document.getElementById('btn-skins-close').addEventListener('click', () => this.cb.onCloseSkins());
    this.elTabSkinsMouse.addEventListener('click', () => this.cb.onSelectSkinTab('mouse'));
    this.elTabSkinsCheese.addEventListener('click', () => this.cb.onSelectSkinTab('cheese'));
    this.btnSkinEquip.addEventListener('click', () => this.cb.onEquipSelectedSkin());
    if (this.elVicUnlockBanner) {
      this.elVicUnlockBanner.addEventListener('click', () => this.cb.onOpenSkinsFromVictory());
    }

    // 皮肤动作与镜头互动预览事件
    this.btnPreviewRun.addEventListener('click', () => this.cb.onPreviewAction('run'));
    this.btnPreviewBoost.addEventListener('click', () => this.cb.onPreviewAction('boost'));
    this.btnPreviewJump.addEventListener('click', () => this.cb.onPreviewAction('jump'));
    this.btnPreviewChip.addEventListener('click', () => this.cb.onPreviewAction('chip'));
    this.btnPreviewZoomIn.addEventListener('click', () => this.cb.onPreviewCamera('zoomIn'));
    this.btnPreviewZoomOut.addEventListener('click', () => this.cb.onPreviewCamera('zoomOut'));
    this.btnPreviewSpin.addEventListener('click', () => this.cb.onPreviewCamera('toggleSpin'));
    this.btnPreviewReset.addEventListener('click', () => this.cb.onPreviewCamera('reset'));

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
    return (
      !this.modalLeaderboard.classList.contains('hidden') ||
      !this.modalControls.classList.contains('hidden') ||
      (this.modalSkins && !this.modalSkins.classList.contains('hidden')) ||
      this.isShareOpen()
    );
  }

  isShareOpen() {
    return !!(this.modalShare && !this.modalShare.classList.contains('hidden'));
  }

  openShareModal({ dataUrl, shareText, summaryText, isWeChat = false }) {
    if (!this.modalShare) return;
    if (this.elSharePosterImg) this.elSharePosterImg.src = dataUrl || '';
    if (this.elShareSummaryPill) this.elShareSummaryPill.textContent = summaryText || '';
    if (this.elShareTextPreview) this.elShareTextPreview.value = shareText || '';
    if (this.elSharePosterTip) {
      this.elSharePosterTip.textContent = isWeChat
        ? '📱 微信内直接长按上方海报即可保存或转发给好友'
        : '📱 手机可长按海报存图 · 电脑点右侧一键下载高清 PNG';
    }
    if (this.btnShareSave) {
      this.btnShareSave.textContent = isWeChat ? '👆 长按左侧海报保存 / 转发' : '💾 保存高清战绩海报';
    }
    this.setShareFeedback('海报左下角自带专属约战二维码，扫码直达同关卡', '');
    this.modalShare.classList.remove('hidden');
  }

  closeShareModal() {
    if (this.modalShare) this.modalShare.classList.add('hidden');
  }

  setShareFeedback(text, tone = '') {
    if (!this.elShareFeedback) return;
    this.elShareFeedback.textContent = text || '';
    this.elShareFeedback.className = `share-feedback${tone ? ` ${tone}` : ''}`;
  }

  isSkinsOpen() {
    return !!(this.modalSkins && !this.modalSkins.classList.contains('hidden'));
  }

  openControlsModal() {
    this.modalLeaderboard.classList.add('hidden');
    if (this.modalSkins) this.modalSkins.classList.add('hidden');
    this.screenStart.classList.remove('wardrobe-active');
    this.modalControls.classList.remove('hidden');
  }

  openLeaderboardModal(focusNameEditor = false) {
    this.modalControls.classList.add('hidden');
    if (this.modalSkins) this.modalSkins.classList.add('hidden');
    this.screenStart.classList.remove('wardrobe-active');
    this.modalLeaderboard.classList.remove('hidden');
    this.toggleNameEditor(!!focusNameEditor);
  }

  openSkinsModal() {
    this.modalControls.classList.add('hidden');
    this.modalLeaderboard.classList.add('hidden');
    if (this.modalSkins) this.modalSkins.classList.remove('hidden');
    this.screenStart.classList.add('wardrobe-active');
  }

  closeSkinsModal() {
    if (this.modalSkins) this.modalSkins.classList.add('hidden');
    this.screenStart.classList.remove('wardrobe-active');
  }

  closeSubModals() {
    this.toggleNameEditor(false);
    this.modalLeaderboard.classList.add('hidden');
    this.modalControls.classList.add('hidden');
    this.closeShareModal();
    this.closeSkinsModal();
  }

  syncSkinsBadge(hasUnseen) {
    if (this.elSkinsNewDot) {
      this.elSkinsNewDot.classList.toggle('hidden', !hasUnseen);
    }
  }

  syncPreviewControls({ mode, autoSpin, integrity, maxIntegrity }) {
    if (!this.btnPreviewRun) return;
    this.btnPreviewRun.classList.toggle('active', mode === 'run');
    this.btnPreviewBoost.classList.toggle('active', mode === 'boost');
    this.btnPreviewSpin.textContent = autoSpin ? '⏸' : '▶';
    this.btnPreviewSpin.classList.toggle('active', !autoSpin);
    this.btnPreviewSpin.title = autoSpin ? '暂停自动旋转' : '恢复自动旋转';
    if (integrity <= 1) {
      this.btnPreviewChip.textContent = '✨ 修复';
    } else if (integrity < maxIntegrity) {
      this.btnPreviewChip.textContent = `💥 撞缺(${integrity})`;
    } else {
      this.btnPreviewChip.textContent = '💥 撞缺';
    }
  }

  setVictoryNewSkins(newlyUnlocked) {
    if (!this.elVicUnlockBanner) return;
    if (!newlyUnlocked || newlyUnlocked.length === 0) {
      this.elVicUnlockBanner.classList.add('hidden');
      this.elVicUnlockBanner.textContent = '';
      return;
    }
    const names = newlyUnlocked.map((s) => `${s.icon}${s.name}`).join('、');
    this.elVicUnlockBanner.textContent = `🎁 新解锁外观：${names} · 点此试穿 →`;
    this.elVicUnlockBanner.classList.remove('hidden');
  }

  renderSkinsWardrobe({
    activeTab,
    items,
    selectedId,
    equippedMouse,
    equippedCheese,
    previewMouse,
    previewCheese,
    unlockedCount,
    totalCount,
    isUnlockedFn,
    progressHintFn,
    onPreviewItem
  }) {
    this.elSkinsCountBadge.textContent = `${unlockedCount} / ${totalCount}`;
    this.elSkinsComboLabel.textContent = `${previewMouse.icon} ${previewMouse.name} × ${previewCheese.icon} ${previewCheese.name}`;

    const isMouseTab = activeTab === 'mouse';
    this.elTabSkinsMouse.classList.toggle('active', isMouseTab);
    this.elTabSkinsMouse.setAttribute('aria-selected', String(isMouseTab));
    this.elTabSkinsCheese.classList.toggle('active', !isMouseTab);
    this.elTabSkinsCheese.setAttribute('aria-selected', String(!isMouseTab));

    const equippedId = isMouseTab ? equippedMouse.id : equippedCheese.id;
    let selectedSkin = items.find((s) => s.id === selectedId) || items[0];

    this.elSkinsGrid.innerHTML = '';
    items.forEach((skin) => {
      const unlocked = isUnlockedFn(skin.category, skin.id);
      const isEquipped = skin.id === equippedId;
      const isSelected = skin.id === selectedSkin.id;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `skin-card${isSelected ? ' selected' : ''}${unlocked ? '' : ' locked'}`;

      const swatch = document.createElement('div');
      swatch.className = 'skin-swatch';
      const [c0, c1, c2] = skin.swatch || ['#ffe066', '#f5c22c', '#a86607'];
      swatch.style.background = `linear-gradient(135deg, ${c0} 0%, ${c1} 58%, ${c2} 100%)`;
      swatch.textContent = skin.icon;

      const nameEl = document.createElement('div');
      nameEl.className = 'skin-card-name';
      nameEl.textContent = skin.name;

      card.appendChild(swatch);
      card.appendChild(nameEl);

      if (isEquipped) {
        const b = document.createElement('span');
        b.className = 'skin-card-badge equipped';
        b.textContent = '使用中';
        card.appendChild(b);
      } else if (!unlocked) {
        const b = document.createElement('span');
        b.className = 'skin-card-badge locked';
        b.textContent = '🔒';
        card.appendChild(b);
      }

      card.addEventListener('click', () => onPreviewItem(skin.category, skin.id));
      this.elSkinsGrid.appendChild(card);
    });

    const selUnlocked = isUnlockedFn(selectedSkin.category, selectedSkin.id);
    const selEquipped = selectedSkin.id === equippedId;

    this.elSkinDetailName.textContent = `${selectedSkin.icon} ${selectedSkin.name}`;
    this.elSkinDetailDesc.textContent = selectedSkin.desc;
    this.elSkinDetailReq.textContent = progressHintFn(selectedSkin);

    this.elSkinDetailState.classList.toggle('locked', !selUnlocked);
    if (selEquipped) {
      this.elSkinDetailState.textContent = '已装备';
      this.btnSkinEquip.disabled = true;
      this.btnSkinEquip.textContent = '✓ 正在使用';
    } else if (selUnlocked) {
      this.elSkinDetailState.textContent = '已解锁';
      this.btnSkinEquip.disabled = false;
      this.btnSkinEquip.textContent = '✨ 装备此皮肤';
    } else {
      this.elSkinDetailState.textContent = '试穿中 · 未解锁';
      this.btnSkinEquip.disabled = true;
      this.btnSkinEquip.textContent = '🔒 完成条件后解锁';
    }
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

  syncLevelMeta(level) {
    if (!level) return;
    const isLevel2 = level.id === 'level2';
    if (this.elTitleLevelBadge) {
      this.elTitleLevelBadge.textContent = level.name || (isLevel2 ? '第二关 · 雷雨古堡盛宴' : '第一关 · 深夜巨人厨房');
    }
    if (this.btnLevel1) {
      this.btnLevel1.classList.toggle('active', !isLevel2);
      this.btnLevel1.setAttribute('aria-selected', String(!isLevel2));
    }
    if (this.btnLevel2) {
      this.btnLevel2.classList.toggle('active', isLevel2);
      this.btnLevel2.setAttribute('aria-selected', String(isLevel2));
    }
    const icon = level.collectibleIcon || '🍞';
    const label = level.collectibleLabel || '面包屑';
    if (this.elCrumbsLabel) {
      this.elCrumbsLabel.textContent = `${icon} ${label}`;
    }
    if (this.elVicCrumbsLabel) {
      this.elVicCrumbsLabel.textContent = `收集${label}`;
    }
    if (this.elCtrlStarTipText && level.starThresholds) {
      const r = level.starThresholds;
      this.elCtrlStarTipText.textContent = `≤ ${r.fastTime} 秒送达 · 收集 ≥ ${r.minCrumbsThreeStar} 份${label} · 奶酪完整度 ≥ ${r.minIntegrityThreeStar} 格`;
    }
  }

  syncLeaderboardLevelTab(levelId) {
    const isL2 = levelId === 'level2';
    if (this.tabLbLevel1) {
      this.tabLbLevel1.classList.toggle('active', !isL2);
      this.tabLbLevel1.setAttribute('aria-selected', String(!isL2));
    }
    if (this.tabLbLevel2) {
      this.tabLbLevel2.classList.toggle('active', isL2);
      this.tabLbLevel2.setAttribute('aria-selected', String(isL2));
    }
  }

  syncPlayerProfile(name, personalBest, level = null) {
    if (this.elTitlePlayerName) this.elTitlePlayerName.textContent = name;
    if (this.elLbPlayerName) this.elLbPlayerName.textContent = name;

    const icon = (level && level.collectibleIcon) || '🍞';
    if (personalBest) {
      const starsStr = '★'.repeat(personalBest.stars) + '☆'.repeat(3 - personalBest.stars);
      const secStr = (personalBest.elapsed_ms / 1000).toFixed(1);
      const summary = `${starsStr} · ${secStr}s · ${icon}${personalBest.crumbs}`;
      if (this.elTitleBestBar) this.elTitleBestBar.textContent = `本关最佳：${summary}`;
      if (this.elLbMySummary) this.elLbMySummary.textContent = `最佳 ${summary}`;
      if (this.btnLbSharePb) this.btnLbSharePb.classList.remove('hidden');
    } else {
      if (this.elTitleBestBar) {
        this.elTitleBestBar.textContent = (level && level.id === 'level2')
          ? '穿越暴雨古堡、跃过断桥与酒桶阵，尝遍盛宴珍馐冲进壁炉秘门！'
          : '踩着大奶酪轮闯入巨人厨房，安全滚进暖光老鼠洞！';
      }
      if (this.elLbMySummary) this.elLbMySummary.textContent = '本关暂无通关记录';
      if (this.btnLbSharePb) this.btnLbSharePb.classList.add('hidden');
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

  describeLeaderboardFailure({ rejectionKind, httpStatus, error }) {
    if (rejectionKind === 'validation') return `云端校验未通过${httpStatus ? `（HTTP ${httpStatus}）` : ''}：服务端拒绝了本次请求`;
    if (rejectionKind === 'auth') return '云端拒绝了本次读取：密钥或权限不足';
    if (rejectionKind === 'rate_limit') return '请求过于频繁，云端限流，请稍后再试';
    if (rejectionKind === 'server') return `云端服务暂时故障${httpStatus ? `（HTTP ${httpStatus}）` : ''}`;
    if (rejectionKind === 'network') return error || '网络请求失败或超时，无法连接云端';
    return error || '无法连接云端';
  }

  renderLeaderboard({ mode, entries, myClientId, error, rejectionKind, httpStatus, levelId = 'level1' }) {
    const isL2 = levelId === 'level2';
    const itemIcon = isL2 ? '🍗' : '🍞';
    const itemName = isL2 ? '古堡珍馐' : '面包屑';
    this.elLbModeBadge.className = 'lb-mode-badge';
    if (mode === 'online') {
      this.elLbModeBadge.classList.add('online');
      this.elLbModeBadge.textContent = '☁️ 全服实时榜';
      this.elLbFooterNote.textContent = `按 星级 → 用时 → ${itemName} 排行 · 全服实时同步，每人保留个人最佳`;
    } else if (mode === 'local_fallback') {
      const isNetwork = (rejectionKind || 'network') === 'network';
      this.elLbModeBadge.classList.add(isNetwork ? 'local' : 'error');
      this.elLbModeBadge.textContent = isNetwork ? '⚠ 离线本地榜' : '⚠ 云端未通过校验';
      const reason = this.describeLeaderboardFailure({ rejectionKind, httpStatus, error });
      this.elLbFooterNote.textContent = `${reason}，当前展示本机记录`;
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
        ? (isL2 ? '雷雨古堡全服榜虚位以待！率先通关成为第 1 名 ⛈️' : '全服榜单虚位以待！完成首趟配送即可成为第 1 名 🧀')
        : '本关还没有通关记录哦！快去把奶酪送进终点吧 🧀';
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
      crumbSpan.textContent = `${itemIcon}${item.crumbs || 0}`;
      metricsEl.appendChild(timeSpan);
      metricsEl.appendChild(crumbSpan);

      row.appendChild(rankEl);
      row.appendChild(nameCol);
      row.appendChild(starsEl);
      row.appendChild(metricsEl);

      const canRaceGhost = !!(item.has_ghost || (isMe && item.has_local_ghost));
      if (canRaceGhost && this.cb.onRaceLeaderboardGhost) {
        const ghostBtn = document.createElement('button');
        ghostBtn.type = 'button';
        ghostBtn.className = `lb-ghost-btn${isMe ? ' is-pb' : ''}`;
        ghostBtn.textContent = '👻 追影';
        ghostBtn.title = isMe ? '挑战我自己的最佳影子' : `挑战「${item.player_name || '玩家'}」的影子`;
        ghostBtn.addEventListener('click', () => {
          this.cb.onRaceLeaderboardGhost(levelId, item, isMe);
        });
        row.appendChild(ghostBtn);
      } else {
        const ph = document.createElement('span');
        ph.className = 'lb-ghost-placeholder';
        row.appendChild(ph);
      }

      this.elLbList.appendChild(row);
    });
  }

  setVictoryRankStatus(text) {
    if (this.elVicRankStatus) {
      this.elVicRankStatus.textContent = text;
    }
  }

  setVictoryGhostStatus(text, tone = '') {
    if (!this.elVicGhostStatus) return;
    if (!text) {
      this.elVicGhostStatus.className = 'vic-ghost-status hidden';
      this.elVicGhostStatus.textContent = '';
      return;
    }
    this.elVicGhostStatus.textContent = text;
    this.elVicGhostStatus.className = `vic-ghost-status${tone ? ` ${tone}` : ''}`;
  }

  setVictoryChallengeStatus(text, tone = '') {
    if (!this.elVicChallengeStatus) return;
    if (!text) {
      this.elVicChallengeStatus.className = 'vic-challenge-status hidden';
      this.elVicChallengeStatus.textContent = '';
      return;
    }
    this.elVicChallengeStatus.textContent = text;
    this.elVicChallengeStatus.className = `vic-challenge-status${tone ? ` ${tone}` : ''}`;
  }

  syncChallengeBanner(challenge, ghostLoaded = false) {
    if (!this.elChallengeBanner || !this.elChallengeBannerText) return;
    if (!challenge) {
      this.elChallengeBanner.classList.add('hidden');
      this.elChallengeBannerText.textContent = '';
      return;
    }
    const starsStr = '★'.repeat(challenge.stars || 3);
    const mutTags = [];
    if (challenge.mutators && challenge.mutators.fragile) mutTags.push('💥脆皮');
    if (challenge.mutators && challenge.mutators.darkFog) mutTags.push('🌫极暗');
    const mutPart = mutTags.length > 0 ? ` · ${mutTags.join('+')}` : '';
    const ghostPart = ghostLoaded ? ' · 🎯 3D影子已就位' : '';
    this.elChallengeBannerText.textContent = `⚔️ 「${challenge.challengerName}」发来战书：目标 ${challenge.targetSec.toFixed(1)}s ${starsStr}${mutPart}${ghostPart}`;
    this.elChallengeBanner.classList.remove('hidden');
  }

  updateChallengeHud(challenge, hasRivalGhost = false) {
    if (!this.elHudChallengeRow) return;
    if (!challenge || hasRivalGhost) {
      this.elHudChallengeRow.classList.add('hidden');
      return;
    }
    if (this.elHudChallengeName) {
      this.elHudChallengeName.textContent = `⚔️ ${challenge.challengerName}`;
    }
    if (this.elHudChallengeTarget) {
      this.elHudChallengeTarget.textContent = `目标 ${challenge.targetSec.toFixed(1)}s`;
    }
    this.elHudChallengeRow.classList.remove('hidden');
  }

  syncMutators(mutators) {
    const m = mutators || { fragile: false, darkFog: false };
    if (this.btnMutFragile) {
      this.btnMutFragile.classList.toggle('active', !!m.fragile);
      this.btnMutFragile.setAttribute('aria-pressed', String(!!m.fragile));
    }
    if (this.btnMutDarkFog) {
      this.btnMutDarkFog.classList.toggle('active', !!m.darkFog);
      this.btnMutDarkFog.setAttribute('aria-pressed', String(!!m.darkFog));
    }
    if (this.elHudMutatorBadges) {
      const tags = [];
      if (m.fragile) tags.push('<span class="hud-mut-tag fragile">💥 1血极限</span>');
      if (m.darkFog) tags.push('<span class="hud-mut-tag darkfog">🌫 极暗迷雾</span>');
      if (tags.length === 0) {
        this.elHudMutatorBadges.classList.add('hidden');
        this.elHudMutatorBadges.innerHTML = '';
      } else {
        this.elHudMutatorBadges.innerHTML = tags.join('');
        this.elHudMutatorBadges.classList.remove('hidden');
      }
    }
  }

  setVictoryMutatorStatus(mutators) {
    if (!this.elVicMutatorStatus) return;
    const m = mutators || {};
    const names = [];
    if (m.fragile) names.push('💥 脆皮极限');
    if (m.darkFog) names.push('🌫 迷雾极暗');
    if (names.length === 0) {
      this.elVicMutatorStatus.classList.add('hidden');
      this.elVicMutatorStatus.textContent = '';
      return;
    }
    const prefix = names.length === 2 ? '🔥 双词条地狱通关：' : '🔥 极限试炼通关：';
    this.elVicMutatorStatus.textContent = `${prefix}${names.join(' + ')}`;
    this.elVicMutatorStatus.classList.remove('hidden');
  }

  syncGhostModePill({ mode, activeGhost, hasLocalPb, loadingCloud }) {
    if (!this.btnGhostToggle) return;
    this.btnGhostToggle.className = 'ghost-mode-pill';

    if (mode === 'off') {
      this.btnGhostToggle.classList.add('mode-off');
      this.btnGhostToggle.textContent = '👻 影子：已关闭';
      return;
    }

    if (mode === 'rival' && activeGhost) {
      this.btnGhostToggle.classList.add('mode-rival');
      const sec = (activeGhost.elapsedMs / 1000).toFixed(1);
      this.btnGhostToggle.textContent = `🎯 追影·${activeGhost.playerName} ${sec}s`;
      return;
    }

    if (mode === 'wr') {
      if (activeGhost && activeGhost.source === 'wr') {
        this.btnGhostToggle.classList.add('mode-wr');
        const sec = (activeGhost.elapsedMs / 1000).toFixed(1);
        this.btnGhostToggle.textContent = `👑 榜首影子·${activeGhost.playerName} ${sec}s`;
      } else if (activeGhost && activeGhost.source === 'pb') {
        const sec = (activeGhost.elapsedMs / 1000).toFixed(1);
        this.btnGhostToggle.textContent = `👻 我的影子 ${sec}s`;
      } else if (loadingCloud) {
        this.btnGhostToggle.classList.add('mode-wr');
        this.btnGhostToggle.textContent = '👑 榜首影子·读取中…';
      } else if (activeGhost && activeGhost.source === 'pacer') {
        this.btnGhostToggle.classList.add('mode-pacer');
        const sec = (activeGhost.elapsedMs / 1000).toFixed(1);
        this.btnGhostToggle.textContent = `⭐ 3星领跑鼠 ${sec}s`;
      } else {
        this.btnGhostToggle.textContent = '👻 影子竞速·首通生成';
      }
      return;
    }

    if (mode === 'pacer') {
      this.btnGhostToggle.classList.add('mode-pacer');
      const sec = activeGhost ? (activeGhost.elapsedMs / 1000).toFixed(1) : '54.0';
      this.btnGhostToggle.textContent = `⭐ 3星领跑鼠 ${sec}s`;
      return;
    }

    // mode === 'pb'
    if (activeGhost && activeGhost.source === 'pb') {
      const sec = (activeGhost.elapsedMs / 1000).toFixed(1);
      this.btnGhostToggle.textContent = `👻 我的影子 ${sec}s`;
    } else if (hasLocalPb) {
      this.btnGhostToggle.textContent = '👻 我的影子·就绪';
    } else {
      this.btnGhostToggle.textContent = '👻 我的影子·待首通';
    }
  }

  updateGhostHud(info) {
    if (!this.elHudGhostRow) return;
    if (!info) {
      if (!this.elHudGhostRow.classList.contains('hidden')) {
        this.elHudGhostRow.classList.add('hidden');
      }
      this.lastGhostDeltaText = '';
      this.lastGhostNameText = '';
      return;
    }

    if (this.elHudGhostRow.classList.contains('hidden')) {
      this.elHudGhostRow.classList.remove('hidden');
    }
    this.elHudGhostRow.classList.toggle('source-wr', info.source === 'wr');
    this.elHudGhostRow.classList.toggle('source-rival', info.source === 'rival');
    this.elHudGhostRow.classList.toggle('source-pacer', info.source === 'pacer');

    const icon = info.source === 'wr' ? '👑' : (info.source === 'rival' ? '🎯' : (info.source === 'pacer' ? '⭐' : '👻'));
    const shortName = info.source === 'pb' ? '我的影子' : (info.playerName || '影子');
    const nameText = `${icon} ${shortName}`;
    if (nameText !== this.lastGhostNameText) {
      this.elHudGhostName.textContent = nameText;
      this.lastGhostNameText = nameText;
    }

    let deltaText = '±0.0s';
    let deltaClass = 'hud-val hud-ghost-delta';
    if (info.ghostFinished) {
      deltaText = `已过线 (${info.targetSec.toFixed(1)}s)`;
      deltaClass = 'hud-val hud-ghost-delta behind';
    } else if (typeof info.deltaSec === 'number') {
      if (info.deltaSec <= -0.05) {
        deltaText = `-${Math.abs(info.deltaSec).toFixed(1)}s 领先`;
        deltaClass = 'hud-val hud-ghost-delta ahead';
      } else if (info.deltaSec >= 0.05) {
        deltaText = `+${info.deltaSec.toFixed(1)}s 落后`;
        deltaClass = 'hud-val hud-ghost-delta behind';
      }
    }

    if (deltaText !== this.lastGhostDeltaText) {
      this.elHudGhostDelta.textContent = deltaText;
      this.lastGhostDeltaText = deltaText;
    }
    if (deltaClass !== this.lastGhostDeltaClass) {
      this.elHudGhostDelta.className = deltaClass;
      this.lastGhostDeltaClass = deltaClass;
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

  setReducedMotion(enabled) {
    this.reducedMotion = !!enabled;
    document.body.classList.toggle('reduced-motion', this.reducedMotion);
  }

  showWebglNotice(state) {
    if (!this.elWebglNotice) return;
    const text = this.elWebglNoticeText || this.elWebglNotice;
    const messages = {
      lost: '⚠ 显卡渲染上下文丢失，正在自动重连…',
      restoring: '🔄 正在重建渲染上下文，稍后自动继续…',
      restored: '✓ 渲染上下文已恢复',
      failed: '✕ 渲染画面中断，请点「刷新恢复」重新载入'
    };
    text.textContent = messages[state] || messages.lost;
    this.elWebglNotice.className = `webgl-notice ${state}`;
    clearTimeout(this.webglNoticeTimer);
    if (state === 'restored') {
      this.webglNoticeTimer = setTimeout(() => this.hideWebglNotice(), 2200);
    }
  }

  hideWebglNotice() {
    if (!this.elWebglNotice) return;
    clearTimeout(this.webglNoticeTimer);
    this.elWebglNotice.className = 'webgl-notice hidden';
  }

  setWebglRetryHandler(fn) {
    if (this.btnWebglRetry && typeof fn === 'function') {
      this.btnWebglRetry.addEventListener('click', fn);
    }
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

  showVictory({ stars, elapsed, crumbs, totalCrumbs, integrity, totalHits, maxIntegrity, rules, collectibleLabel = '面包屑', hasNextLevel = false, fragileMode = false }) {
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
    const checkIntact = fragileMode
      ? (totalHits === 0 && integrity >= 1)
      : (integrity >= rules.minIntegrityThreeStar);
    const intactDesc = fragileMode
      ? '完好奶酪（脆皮极限全程 0 失误无伤）'
      : `完好奶酪（整局真实完整度 ≥ ${rules.minIntegrityThreeStar} 格）`;

    document.getElementById('vic-checklist').innerHTML = `
      <li class="${checkTime ? 'ok' : ''}">${checkTime ? '✓' : '○'} 快速送达（≤ ${rules.fastTime} 秒）</li>
      <li class="${checkCrumbs ? 'ok' : ''}">${checkCrumbs ? '✓' : '○'} 沿途觅食（${collectibleLabel} ≥ ${rules.minCrumbsThreeStar} 份）</li>
      <li class="${checkIntact ? 'ok' : ''}">${checkIntact ? '✓' : '○'} ${intactDesc}</li>
    `;

    if (this.btnVictoryNext) {
      this.btnVictoryNext.classList.toggle('hidden', !hasNextLevel);
    }

    this.showScreen('victory');
  }
};
