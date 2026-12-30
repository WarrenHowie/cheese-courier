/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 《奶酪快递 Cheese Courier》主控制器
 * 升级亮点：
 * - 自由 360° 轨道跟随视角（鼠标左/右键拖拽 + 滚轮缩放 + Q/E 旋转，仰俯限制 -12°~+42°）
 * - 贴近小鼠肩后低机位 + 60° FOV，强烈凸显“微小老鼠闯入巨人厨房”的巨物压迫感
 * - 真正的 THREE.Raycaster 射线防穿墙与防遮挡（墙壁/上下橱柜/砧板/餐桌/冰箱全部纳入检测）
 * - 连续前进 1.5s 后柔和缓回跟随（绝不抢手感）
 * - 封堵检查点洗血刷 3 星漏洞（追踪整局真实最低完整度与受伤次数）
 * - 重开自动清空残留粒子与彩纸
 */
window.CheeseCourier.GameApp = class GameApp {
  constructor() {
    this.level = this._resolveInitialLevel();
    this.leaderboardLevelId = this.level.id;
    this.stage = document.getElementById('game-stage');
    this.canvas = document.getElementById('game-canvas');

    this.state = 'start'; // 'start' | 'playing' | 'paused' | 'fail' | 'victory_cinematic' | 'victory'
    this.elapsed = 0;
    this.worldTime = 0;
    this.crumbsCollected = 0;

    // 整局真实受伤记录（防止通过检查点自杀洗血刷回 3 星）
    this.totalHitsTaken = 0;
    this.minIntegrityReached = 3;

    this.currentCheckpoint = {
      id: 0,
      name: this.level.spawnCheckpointName || '起点 · 橱柜台面',
      x: this.level.spawn.x,
      y: this.level.spawn.y,
      z: this.level.spawn.z,
      yaw: this.level.spawn.yaw
    };
    this.shownTutorials = new Set();

    // FPS 统计
    this.fpsFrames = 0;
    this.fpsAccum = 0;
    this.fpsCurrent = 60;

    // 移动端触控与自动横屏舞台状态
    this.isTouchMode = this._detectTouchDevice();
    this.isMobilePerf = this.isTouchMode;
    this.mobilePhoneDprCap = 1.15;
    this.reducedMotion = this._detectReducedMotion();
    this.contextLost = false;
    this.contextWasPlaying = false;
    this.renderErrorNotified = false;
    this.isRotatedLandscape = false;
    this.stageWidth = Math.max(1, window.innerWidth);
    this.stageHeight = Math.max(1, window.innerHeight);

    // 自由 360° 贴近低机位相机参数（手机端自动横屏，始终享有宽阔横屏视野）
    this.camYaw = 0;
    this.camPitch = 0.21;        // ~12° 低机位微仰视巨物厨房
    this.minPitch = -0.21;       // -12°
    this.maxPitch = 0.733;       // +42°
    this.camDist = 3.05;
    this.minDist = 2.05;
    this.maxDist = 5.15;
    this.effectiveDist = this.camDist;

    this.isDraggingCam = false;
    this.dragLastX = 0;
    this.dragLastY = 0;
    this.autoFollowIdle = 0;     // 连续前进且无手动转视角计时（> 1.5s 柔和缓回）

    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this._camOrigin = new THREE.Vector3();
    this._camIdeal = new THREE.Vector3();
    this._camLookTarget = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
    this._camSafeOut = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.victoryTimer = 0;

    // 键盘 + 触控摇杆统一输入状态
    this.input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      boost: false,
      touchBoost: false,
      camLeft: false,
      camRight: false,
      moveX: 0,
      moveY: 0
    };

    // 移动端触控状态（严格按 touch.identifier 隔离多指，杜绝串指与卡键）
    this.touchState = {
      lastTouchTime: 0,
      joyTouchId: null,
      joyOriginX: 0,
      joyOriginY: 0,
      joyMaxRadius: 46,
      boostTouchId: null,
      jumpTouchId: null,
      camTouches: new Map(),
      pinchLastDist: 0
    };

    // 实时 3D 衣橱试穿与动作特效预览状态（左半屏特写 + 360° 旋转/俯仰/缩放 + 动作试看）
    this.wardrobe = {
      tab: 'mouse',
      previewMouseId: 'classic',
      previewCheeseId: 'swiss',
      yawOffset: 0.68,
      pitchOffset: 0.16,
      dist: 2.18,
      minDist: 1.42,
      maxDist: 3.25,
      autoSpin: true,
      mode: 'idle', // 'idle' | 'run' | 'boost'
      vfxTimer: 0,
      dragging: false,
      lastX: 0,
      lastY: 0,
      touches: new Map(),
      pinchLastDist: 0
    };
    this.lastNewlyUnlockedSkins = [];

    // 影子竞速状态（支持全服榜首 / 我的最佳 / 排行榜指定好友追影 / 关闭）
    this.ghostMode = 'wr'; // 初始化后从 GhostManager 读取用户偏好
    this.cloudTopGhostCache = {}; // { level1: GhostRecord | null, level2: GhostRecord | null }
    this.pacerGhostCache = {}; // { level1: GhostRecord, level2: GhostRecord }
    this.cloudGhostLoading = {};
    this.rivalGhost = null; // 排行榜点击「追影」时锁定的好友幽灵
    this.runGhostSnapshot = null; // 当前局实际陪跑的幽灵快照（用于通关对比）
    this.lastRecordedGhost = null; // 本局通关瞬间定格的录制轨迹

    // 玩法挑战词条（脆皮极限 / 迷雾极暗，可单独或叠加开启）
    this.mutatorStorageKey = 'cheese_courier_mutators_v1';
    this.mutators = this._loadMutators();
    this.runMutators = { ...this.mutators };

    // 战绩分享与好友约战状态
    this.activeChallenge = null;
    this.challengeGhostLoaded = false;
    this.lastVictoryShareData = null;
    this.currentShareArtifact = null;

    this._initRenderer();
    this._initWorld();
    this._initUI();
    this.ghostMode = this.ghost ? this.ghost.getSavedMode() : 'wr';
    this.activeChallenge = this.share ? this.share.parseChallengeFromUrl(window.location.search) : null;
    if (this.activeChallenge && this.activeChallenge.levelId === this.level.id) {
      this.mutators = {
        fragile: !!(this.activeChallenge.mutators && this.activeChallenge.mutators.fragile),
        darkFog: !!(this.activeChallenge.mutators && this.activeChallenge.mutators.darkFog)
      };
    } else if (this.activeChallenge) {
      this.activeChallenge = null;
    }
    this.ui.setTouchMode(this.isTouchMode);
    this._resizeViewport();
    this._bindInputs();
    this._bindTouchInputs();

    this.player.resetTo(this.level.spawn, false);
    this.player.invulnTimer = 0;
    this.player.root.visible = true;
    this.kitchen.setDarkFogMode(this.mutators.darkFog);
    this._snapCameraToPlayer();
    this.ui.syncLevelMeta(this.level);
    this.ui.syncMutators(this.mutators);
    this.ui.syncChallengeBanner(this.activeChallenge, false);
    this.ui.showScreen('start');
    this.audio.setTheme(this.level.theme || 'kitchen');
    this.audio.setBgmMode('title');
    this._syncHud();
    this._refreshGhostForCurrentLevel(true);
    if (this.activeChallenge) {
      this._loadChallengeGhost(this.activeChallenge);
    }

    window.__CHEESE_GAME__ = this;

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _resolveInitialLevel() {
    const levels = window.CheeseCourier.LEVELS || {};
    try {
      const params = new URLSearchParams(window.location.search);
      const req = params.get('level');
      if (req && levels[req]) return levels[req];
    } catch (_) {
      // ignore URLSearchParams errors
    }
    return levels.level1;
  }

  _loadMutators() {
    const res = { fragile: false, darkFog: false };
    try {
      const raw = localStorage.getItem(this.mutatorStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          res.fragile = !!parsed.fragile;
          res.darkFog = !!parsed.darkFog;
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    return res;
  }

  _saveMutators() {
    try {
      localStorage.setItem(this.mutatorStorageKey, JSON.stringify(this.mutators));
    } catch (_) {
      // ignore storage errors
    }
  }

  toggleMutator(key) {
    if (key !== 'fragile' && key !== 'darkFog') return;
    this.audio.unlock();
    this.mutators[key] = !this.mutators[key];
    this._saveMutators();
    this.ui.syncMutators(this.mutators);
    if (key === 'darkFog' && this.kitchen && !(this.ui && this.ui.isSkinsOpen())) {
      this.kitchen.setDarkFogMode(this.mutators.darkFog);
    }
  }

  _detectTouchDevice() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('touch') === '1') return true;
    } catch (_) {
      // ignore URLSearchParams errors
    }
    return (
      ('ontouchstart' in window) ||
      (navigator.maxTouchPoints > 0) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    );
  }

  _detectReducedMotion() {
    try {
      const params = new URLSearchParams(window.location.search);
      const forced = params.get('motion');
      if (forced === 'reduce') return true;
      if (forced === 'full') return false;
    } catch (_) {
      // ignore URLSearchParams errors
    }
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /**
   * 触控设备目标 DPR：大屏平板（短边 >= 720px）放宽到 1.5；手机端继续保持 1.15 稳 60fps
   */
  _computeTargetPixelRatio() {
    const shortSide = Math.min(this.stageWidth, this.stageHeight);
    const cap = this.isMobilePerf ? (shortSide >= 720 ? 1.5 : this.mobilePhoneDprCap) : 1.5;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  _enableTouchMode() {
    if (this.isTouchMode) return;
    this.isTouchMode = true;
    if (this.ui) {
      this.ui.setTouchMode(true);
    }
    this._resizeViewport();
  }

  /**
   * 物理视口坐标 (clientX, clientY) -> 横屏舞台局部坐标 (x, y)
   * 当 body.force-landscape 启用顺时针 90° 旋转时：stageX = clientY, stageY = viewportW - clientX
   */
  _toStagePoint(clientX, clientY) {
    if (!this.isRotatedLandscape) {
      return { x: clientX, y: clientY };
    }
    const vw = Math.max(1, window.innerWidth);
    return { x: clientY, y: vw - clientX };
  }

  /**
   * 物理 DOMRect -> 横屏舞台局部矩形
   */
  _toStageRect(rect) {
    if (!this.isRotatedLandscape) {
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height
      };
    }
    const vw = Math.max(1, window.innerWidth);
    return {
      left: rect.top,
      right: rect.bottom,
      top: vw - rect.right,
      bottom: vw - rect.left,
      width: rect.height,
      height: rect.width
    };
  }

  _getBaseFov() {
    const aspect = this.camera ? this.camera.aspect : (this.stageWidth / Math.max(1, this.stageHeight));
    if (aspect < 1) {
      return Math.min(80, Math.max(60, 60 + (1 - aspect) * 34));
    }
    return 60;
  }

  _getDefaultCamDist() {
    const aspect = this.camera ? this.camera.aspect : (this.stageWidth / Math.max(1, this.stageHeight));
    return aspect < 1 ? 3.55 : 3.05;
  }

  _resizeViewport() {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);

    // 输入昵称弹出手机软键盘时冻结当前旋转态，避免软键盘压缩可视高度导致屏幕突然翻转
    const activeEl = document.activeElement;
    const isTyping = !!(activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA'));
    const shouldRotate = isTyping ? this.isRotatedLandscape : (this.isTouchMode && vw < vh);
    const prevRotated = this.isRotatedLandscape;
    this.isRotatedLandscape = shouldRotate;

    const stageW = shouldRotate ? vh : vw;
    const stageH = shouldRotate ? vw : vh;
    this.stageWidth = stageW;
    this.stageHeight = stageH;

    document.body.classList.toggle('force-landscape', shouldRotate);
    document.body.classList.toggle('compact-landscape', stageW >= stageH && stageH <= 500);

    if (this.stage) {
      if (shouldRotate) {
        this.stage.style.width = `${stageW}px`;
        this.stage.style.height = `${stageH}px`;
      } else {
        this.stage.style.width = '';
        this.stage.style.height = '';
      }
    }

    if (prevRotated !== shouldRotate) {
      this._resetAllInputs();
    }

    const prevPortrait = this.camera.aspect < 1;
    const nextPortrait = stageW < stageH;
    this.camera.aspect = stageW / stageH;
    if (prevPortrait !== nextPortrait) {
      this.camDist = this._getDefaultCamDist();
      this.effectiveDist = this.camDist;
    }
    const baseFov = this._getBaseFov();
    this.camera.fov = (this.player && this.player.isBoosting) ? baseFov + 7 : baseFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this._computeTargetPixelRatio());
    this.renderer.setSize(stageW, stageH);
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isMobilePerf,
      powerPreference: 'high-performance'
    });
    // 手机端限制 DPR 上限 1.15 并关闭 MSAA 稳 60fps；平板短边 >= 720px 与桌面端支持 1.5
    this.renderer.setPixelRatio(this._computeTargetPixelRatio());
    this.renderer.setSize(this.stageWidth, this.stageHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isMobilePerf ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    const initAspect = this.stageWidth / Math.max(1, this.stageHeight);
    this.camera = new THREE.PerspectiveCamera(60, initAspect, 0.1, 120);

    const onResize = () => this._resizeViewport();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => {
      onResize();
      setTimeout(onResize, 120);
      setTimeout(onResize, 320);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', onResize);
    }

    this._bindWebglContextHandlers();
  }

  _syncBgmForCurrentState() {
    if (this.state === 'playing') this.audio.setBgmMode('playing');
    else if (this.state === 'start') this.audio.setBgmMode('title');
    else if (this.state === 'paused') this.audio.setBgmMode('paused');
    else this.audio.setBgmMode('silent');
  }

  /**
   * WebGL 上下文丢失 / 自动恢复兜底（避免手机切后台内存回收导致永久白屏）
   */
  _bindWebglContextHandlers() {
    const canvas = this.canvas;
    if (!canvas || !canvas.addEventListener) return;

    canvas.addEventListener('webglcontextlost', (e) => {
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      canvas.classList.add('webgl-lost');
      if (this.contextLost) return;
      this.contextLost = true;
      this.audio.setBgmMode('paused');
      if (this.state === 'playing') {
        this.contextWasPlaying = true;
        this.togglePause();
      }
      if (this.ui) this.ui.showWebglNotice('lost');
    }, false);

    canvas.addEventListener('webglcontextrestored', () => {
      canvas.classList.remove('webgl-lost');
      this.contextLost = false;
      this.renderErrorNotified = false;
      if (this.ui) this.ui.showWebglNotice('restored');
      if (this.contextWasPlaying && this.state === 'paused') {
        this.contextWasPlaying = false;
        this.togglePause();
      }
      this._syncBgmForCurrentState();
      this._resizeViewport();
    }, false);

    canvas.addEventListener('webglcontextcreationerror', () => {
      this.contextLost = true;
      if (this.ui) this.ui.showWebglNotice('failed');
    }, false);
  }

  _retryWebglContext() {
    const gl = (() => {
      try { return this.renderer && this.renderer.getContext(); } catch (_) { return null; }
    })();
    if (gl && gl.isContextLost && !gl.isContextLost()) {
      this.contextLost = false;
      this.renderErrorNotified = false;
      this.canvas.classList.remove('webgl-lost');
      if (this.ui) this.ui.hideWebglNotice();
      return;
    }
    window.location.reload();
  }

  _initWorld() {
    this.audio = new window.CheeseCourier.AudioEngine();
    this.leaderboard = new window.CheeseCourier.LeaderboardService();
    this.share = window.CheeseCourier.ShareManager ? new window.CheeseCourier.ShareManager() : null;
    this.skins = new window.CheeseCourier.SkinManager();
    ['level1', 'level2'].forEach((lid) => {
      this.skins.syncFromPersonalBest(this.leaderboard.getPersonalBest(lid), lid);
    });
    this._buildLevelSceneObjects();
  }

  _disposeCurrentScene() {
    if (!this.scene) return;
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    this.scene.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') {
        geometries.add(obj.geometry);
      }
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      mats.forEach((m) => {
        if (!m) return;
        materials.add(m);
        ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'emissiveMap'].forEach((k) => {
          if (m[k] && typeof m[k].dispose === 'function') textures.add(m[k]);
        });
      });
    });
    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    this.scene.fog = null;
  }

  _buildLevelSceneObjects() {
    const perfOpts = { mobile: this.isMobilePerf };
    this.kitchen = new window.CheeseCourier.KitchenScene(this.scene, this.level, perfOpts);
    this.effects = new window.CheeseCourier.EffectsManager(this.scene, perfOpts);
    this.effects.initGoalStars(this.level.goal);
    this.player = new window.CheeseCourier.Player(this.scene, this.level);
    this.obstacles = new window.CheeseCourier.ObstacleManager(this.scene, this.level, perfOpts);
    this.ghost = new window.CheeseCourier.GhostManager(this.scene, this.level, perfOpts);

    const eq = this.skins.getEquipped();
    this.wardrobe.previewMouseId = eq.mouse.id;
    this.wardrobe.previewCheeseId = eq.cheese.id;
    this._applySkinLoadout(eq.mouse, eq.cheese);
  }

  /**
   * 实时切换关卡（支持大厅 3D 预览秒切厨房 ↔ 雷雨古堡，以及第 1 关通关直进第 2 关）
   */
  switchLevel(levelId, autoStart = false) {
    const target = window.CheeseCourier.LEVELS && window.CheeseCourier.LEVELS[levelId];
    if (!target) return;
    const isSame = this.level && this.level.id === target.id;
    if (isSame && !autoStart) return;

    this._resetAllInputs();
    this.audio.updateRoll(0, false);

    if (!isSame) {
      this._disposeCurrentScene();
      this.level = target;
      this.leaderboardLevelId = target.id;
      this._buildLevelSceneObjects();
    }

    this.currentCheckpoint = {
      id: 0,
      name: this.level.spawnCheckpointName || '起点',
      x: this.level.spawn.x,
      y: this.level.spawn.y,
      z: this.level.spawn.z,
      yaw: this.level.spawn.yaw
    };
    this.player.resetTo(this.level.spawn, false);
    this.player.invulnTimer = 0;
    this.player.root.visible = true;
    this.kitchen.setDarkFogMode(this.mutators.darkFog);
    this.camYaw = this.player.yaw || 0;
    this.camPitch = 0.21;
    this.camDist = this._getDefaultCamDist();
    this.effectiveDist = this.camDist;
    this._snapCameraToPlayer();

    this.audio.setTheme(this.level.theme || 'kitchen');
    this.ui.syncLevelMeta(this.level);
    this.ui.syncPlayerProfile(
      this.leaderboard.getPlayerName(),
      this.leaderboard.getPersonalBest(this.level.id),
      this.level
    );
    if (this.activeChallenge && this.activeChallenge.levelId !== this.level.id) {
      this.activeChallenge = null;
      this.challengeGhostLoaded = false;
      this.ui.syncChallengeBanner(null, false);
    }
    if (this.rivalGhost && this.rivalGhost.levelId !== this.level.id) {
      this.rivalGhost = null;
      if (this.ghostMode === 'rival') {
        this.ghostMode = this.ghost ? this.ghost.getSavedMode() : 'wr';
      }
    }
    this._refreshGhostForCurrentLevel(true);

    if (autoStart) {
      this.startNewRun();
    } else {
      this.state = 'start';
      this.audio.setBgmMode('title');
      this.ui.showScreen('start');
      this._syncHud();
    }
  }

  _applySkinLoadout(mouseSkin, cheeseSkin) {
    if (mouseSkin) this.player.applyMouseSkin(mouseSkin);
    if (cheeseSkin) {
      this.player.applyCheeseSkin(cheeseSkin);
      if (cheeseSkin.palette && typeof cheeseSkin.palette.chipColor === 'number') {
        this.effects.setCheeseColor(cheeseSkin.palette.chipColor);
      }
    }
  }

  _initUI() {
    this.ui = new window.CheeseCourier.UIManager({
      onStart: () => this.startNewRun(),
      onTogglePause: () => this.togglePause(),
      onRespawnCheckpoint: () => this.respawnFromCheckpoint(),
      onRestartFull: () => this.startNewRun(),
      onReturnHome: () => this.returnToTitle(),
      onToggleMute: () => this.audio.toggleMute(),
      onToggleBgm: () => this.audio.toggleBgm(),
      onOpenLeaderboard: (editName) => this.openLeaderboard(editName),
      onRefreshLeaderboard: () => this.refreshLeaderboard(),
      onSavePlayerName: (rawName) => this.savePlayerName(rawName),
      onOpenSkins: () => this.openSkins(),
      onCloseSkins: () => this.closeSkins(),
      onSelectSkinTab: (tab) => this.selectSkinTab(tab),
      onEquipSelectedSkin: () => this.equipSelectedSkin(),
      onOpenSkinsFromVictory: () => this.openSkinsFromVictory(),
      onPreviewAction: (action) => this.handlePreviewAction(action),
      onPreviewCamera: (cmd) => this.handlePreviewCamera(cmd),
      onSelectLevel: (levelId) => this.switchLevel(levelId, false),
      onNextLevel: () => this.switchLevel('level2', true),
      onSelectLeaderboardLevel: (levelId) => this.selectLeaderboardLevel(levelId),
      onToggleGhostMode: () => this.cycleGhostMode(),
      onRaceLeaderboardGhost: (levelId, entry, isMe) => this.raceLeaderboardGhost(levelId, entry, isMe),
      onToggleMutator: (key) => this.toggleMutator(key),
      onOpenVictoryShare: () => this.openShareModalFromVictory(),
      onShareLeaderboardPb: () => this.openShareModalFromLeaderboardPb(),
      onDismissChallenge: () => this.dismissChallenge(),
      onSaveSharePoster: () => this.saveSharePoster(),
      onCopyShareText: () => this.copyShareText(),
      onCopyShareUrl: () => this.copyShareUrl()
    });
    this.ui.syncMute(this.audio.muted);
    this.ui.setReducedMotion(this.reducedMotion);
    this.ui.setWebglRetryHandler(() => this._retryWebglContext());
    this.ui.syncBgm(this.audio.bgmEnabled);
    this.ui.syncSkinsBadge(this.skins.hasUnseen());
    this.ui.syncLevelMeta(this.level);
    this.ui.syncPlayerProfile(
      this.leaderboard.getPlayerName(),
      this.leaderboard.getPersonalBest(this.level.id),
      this.level
    );
  }

  async openLeaderboard(focusNameEditor = false) {
    this.leaderboardLevelId = this.level.id;
    this.ui.syncLeaderboardLevelTab(this.leaderboardLevelId);
    const lbLevel = window.CheeseCourier.LEVELS[this.leaderboardLevelId] || this.level;
    this.ui.syncPlayerProfile(
      this.leaderboard.getPlayerName(),
      this.leaderboard.getPersonalBest(this.leaderboardLevelId),
      lbLevel
    );
    this.ui.openLeaderboardModal(focusNameEditor);
    await this.refreshLeaderboard();
  }

  async selectLeaderboardLevel(levelId) {
    if (!window.CheeseCourier.LEVELS[levelId]) return;
    this.leaderboardLevelId = levelId;
    this.ui.syncLeaderboardLevelTab(levelId);
    const lbLevel = window.CheeseCourier.LEVELS[levelId];
    this.ui.syncPlayerProfile(
      this.leaderboard.getPlayerName(),
      this.leaderboard.getPersonalBest(levelId),
      lbLevel
    );
    await this.refreshLeaderboard();
  }

  async refreshLeaderboard() {
    const lid = this.leaderboardLevelId || this.level.id;
    this.ui.setLeaderboardLoading();
    const res = await this.leaderboard.fetchLeaderboard(lid, 30);
    const hasLocalPb = !!(this.ghost && this.ghost.getLocalGhost(lid));
    const entries = (res.entries || []).map((row) => ({
      ...row,
      has_local_ghost: hasLocalPb && row.client_id === this.leaderboard.clientId
    }));
    this.ui.renderLeaderboard({
      mode: res.mode,
      entries,
      myClientId: this.leaderboard.clientId,
      error: res.error,
      rejectionKind: res.rejectionKind || this.leaderboard.lastRejectionKind,
      httpStatus: res.httpStatus || this.leaderboard.lastHttpStatus,
      levelId: lid
    });
  }

  _getPacerGhost(levelId) {
    if (!this.ghost) return null;
    if (!this.pacerGhostCache[levelId]) {
      const lvl = (window.CheeseCourier.LEVELS && window.CheeseCourier.LEVELS[levelId]) || this.level;
      this.pacerGhostCache[levelId] = this.ghost.buildPacerGhost(lvl);
    }
    return this.pacerGhostCache[levelId] || null;
  }

  _resolveGhostForCurrentLevel() {
    if (!this.ghost) return null;
    const lid = this.level.id;
    const localPb = this.ghost.getLocalGhost(lid);
    if (this.ghostMode === 'off') return null;
    if (this.ghostMode === 'rival' && this.rivalGhost && this.rivalGhost.levelId === lid) {
      return this.rivalGhost;
    }
    if (this.ghostMode === 'pacer') {
      return this._getPacerGhost(lid);
    }
    if (this.ghostMode === 'pb') {
      return localPb;
    }
    // 默认 'wr'：优先全服榜首 -> 回退自己的本机最佳 -> 若都暂无则自动派发「3星领跑鼠」
    const cloudTop = this.cloudTopGhostCache[lid] || null;
    if (cloudTop) return cloudTop;
    if (localPb) return localPb;
    return this._getPacerGhost(lid);
  }

  _syncGhostPillUI() {
    if (!this.ui || !this.ghost) return;
    const lid = this.level.id;
    this.ui.syncGhostModePill({
      mode: this.ghostMode,
      activeGhost: this._resolveGhostForCurrentLevel(),
      hasLocalPb: !!this.ghost.getLocalGhost(lid),
      loadingCloud: !!this.cloudGhostLoading[lid]
    });
  }

  async _refreshGhostForCurrentLevel(allowFetch = true) {
    if (!this.ghost) return;
    const lid = this.level.id;
    this._syncGhostPillUI();

    if (!allowFetch || !this.leaderboard.isOnlineEnabled()) return;
    if (Object.prototype.hasOwnProperty.call(this.cloudTopGhostCache, lid)) return;
    if (this.cloudGhostLoading[lid]) return;

    this.cloudGhostLoading[lid] = true;
    this._syncGhostPillUI();
    try {
      const raw = await this.leaderboard.fetchTopGhost(lid);
      const norm = raw ? this.ghost.normalizeGhost(raw, lid, 'wr') : null;
      this.cloudTopGhostCache[lid] = norm;
    } catch (_) {
      this.cloudTopGhostCache[lid] = null;
    } finally {
      this.cloudGhostLoading[lid] = false;
      if (this.level && this.level.id === lid) {
        this._syncGhostPillUI();
      }
    }
  }

  cycleGhostMode() {
    if (!this.ghost) return;
    this.audio.unlock();
    if (this.ghostMode === 'rival') {
      this.rivalGhost = null;
      this.ghostMode = 'wr';
    } else if (this.ghostMode === 'wr') {
      this.ghostMode = 'pb';
    } else if (this.ghostMode === 'pb') {
      this.ghostMode = 'pacer';
    } else if (this.ghostMode === 'pacer') {
      this.ghostMode = 'off';
    } else {
      this.ghostMode = 'wr';
    }
    this.ghost.setSavedMode(this.ghostMode);
    this._refreshGhostForCurrentLevel(true);
  }

  async raceLeaderboardGhost(levelId, entry, isMe) {
    if (!entry) return;
    this.audio.unlock();
    let ghostData = null;

    if (isMe && this.ghost) {
      const local = this.ghost.getLocalGhost(levelId);
      if (local) {
        ghostData = { ...local, source: 'pb' };
      }
    }
    if (!ghostData && entry.client_id) {
      const raw = await this.leaderboard.fetchGhostByClient(levelId, entry.client_id);
      if (raw && this.ghost) {
        ghostData = this.ghost.normalizeGhost(raw, levelId, isMe ? 'pb' : 'rival');
      }
    }
    if (!ghostData) {
      this.ui.showToast(`ghost_miss_${Date.now()}`, '暂无幽灵轨迹', '该玩家暂未上传影子轨迹，可先挑战全服榜首或自己最佳！', 3.0);
      return;
    }

    if (isMe) {
      this.rivalGhost = null;
      this.ghostMode = 'pb';
      this.ghost.setSavedMode('pb');
    } else {
      this.rivalGhost = { ...ghostData, source: 'rival' };
      this.ghostMode = 'rival';
    }

    this.ui.closeSubModals();
    if (this.level.id !== levelId) {
      this.switchLevel(levelId, true);
    } else {
      this.startNewRun();
    }
  }

  async savePlayerName(rawName) {
    const cleanName = this.leaderboard.setPlayerName(rawName);
    if (this.ghost) this.ghost.updateLocalGhostPlayerName(cleanName);
    const lid = this.leaderboardLevelId || this.level.id;
    const lbLevel = window.CheeseCourier.LEVELS[lid] || this.level;
    this.ui.syncPlayerProfile(cleanName, this.leaderboard.getPersonalBest(lid), lbLevel);
    this._syncGhostPillUI();
    await this.leaderboard.syncRenamedPlayer(null);
    if (!this.ui.modalLeaderboard.classList.contains('hidden')) {
      await this.refreshLeaderboard();
    }
  }

  openSkins(focusSkin = null) {
    this.audio.unlock();
    this.skins.markAllSeen();
    this.ui.syncSkinsBadge(false);

    const eq = this.skins.getEquipped();
    this.wardrobe.previewMouseId = eq.mouse.id;
    this.wardrobe.previewCheeseId = eq.cheese.id;
    this.wardrobe.yawOffset = 0.62;
    this.wardrobe.pitchOffset = 0.16;
    this.wardrobe.dist = 2.18;
    this.wardrobe.autoSpin = true;
    this.wardrobe.mode = 'idle';
    this.wardrobe.vfxTimer = 0;
    this.wardrobe.dragging = false;
    this.wardrobe.touches.clear();
    this.wardrobe.pinchLastDist = 0;

    if (focusSkin && focusSkin.category) {
      this.wardrobe.tab = focusSkin.category;
      if (focusSkin.category === 'mouse') this.wardrobe.previewMouseId = focusSkin.id;
      else this.wardrobe.previewCheeseId = focusSkin.id;
    }

    this.player.setFragileMode(false);
    this.player.resetTo(this.level.spawn, false);
    this.player.invulnTimer = 0;
    if (this.kitchen) this.kitchen.setDarkFogMode(false);
    this._applyWardrobePreview();
    this.ui.openSkinsModal();
    this._renderWardrobe();
    this._syncPreviewUI();
  }

  closeSkins() {
    this.wardrobe.dragging = false;
    this.wardrobe.touches.clear();
    this.wardrobe.pinchLastDist = 0;
    this.wardrobe.mode = 'idle';
    this.ui.setBoostEffect(false);
    this.audio.setBgmDynamics({ urgent: false, boosting: false });
    this.effects.clearTransient();
    const eq = this.skins.getEquipped();
    this._applySkinLoadout(eq.mouse, eq.cheese);
    this.player.resetTo(this.level.spawn, false);
    this.player.invulnTimer = 0;
    if (this.kitchen) this.kitchen.setDarkFogMode(this.mutators.darkFog);
    this.ui.closeSkinsModal();
  }

  handlePreviewAction(action) {
    if (!this.ui.isSkinsOpen()) return;
    this.audio.unlock();
    if (action === 'run') {
      this.wardrobe.mode = this.wardrobe.mode === 'run' ? 'idle' : 'run';
      this.ui.setBoostEffect(false);
    } else if (action === 'boost') {
      const nextBoost = this.wardrobe.mode !== 'boost';
      this.wardrobe.mode = nextBoost ? 'boost' : 'idle';
      this.wardrobe.vfxTimer = 0;
      this.ui.setBoostEffect(nextBoost);
      if (nextBoost) this.audio.playBoost();
    } else if (action === 'jump') {
      this.player.triggerPreviewJump(this.audio, this.effects);
    } else if (action === 'chip') {
      this.player.triggerPreviewChip(this.audio, this.effects);
    }
    this._syncPreviewUI();
  }

  handlePreviewCamera(cmd) {
    if (!this.ui.isSkinsOpen()) return;
    if (cmd === 'zoomIn') {
      this.wardrobe.dist = Math.max(this.wardrobe.minDist, this.wardrobe.dist - 0.3);
    } else if (cmd === 'zoomOut') {
      this.wardrobe.dist = Math.min(this.wardrobe.maxDist, this.wardrobe.dist + 0.3);
    } else if (cmd === 'toggleSpin') {
      this.wardrobe.autoSpin = !this.wardrobe.autoSpin;
    } else if (cmd === 'reset') {
      this.wardrobe.yawOffset = 0.62;
      this.wardrobe.pitchOffset = 0.16;
      this.wardrobe.dist = 2.18;
      this.wardrobe.autoSpin = true;
      this.wardrobe.mode = 'idle';
      this.wardrobe.vfxTimer = 0;
      this.ui.setBoostEffect(false);
      this.effects.clearTransient();
      this.player.resetTo(this.level.spawn, false);
      this.player.invulnTimer = 0;
    }
    this._syncPreviewUI();
  }

  _syncPreviewUI() {
    this.ui.syncPreviewControls({
      mode: this.wardrobe.mode,
      autoSpin: this.wardrobe.autoSpin,
      integrity: this.player.integrity,
      maxIntegrity: this.player.maxIntegrity
    });
  }

  openSkinsFromVictory() {
    const firstNew = this.lastNewlyUnlockedSkins && this.lastNewlyUnlockedSkins[0]
      ? this.lastNewlyUnlockedSkins[0]
      : null;
    this.returnToTitle();
    this.openSkins(firstNew);
  }

  selectSkinTab(tab) {
    this.wardrobe.tab = tab === 'cheese' ? 'cheese' : 'mouse';
    this._renderWardrobe();
  }

  previewSkin(category, id) {
    this.audio.unlock();
    if (category === 'mouse') {
      this.wardrobe.previewMouseId = id;
    } else {
      this.wardrobe.previewCheeseId = id;
    }
    this._applyWardrobePreview();
    this._renderWardrobe();
  }

  equipSelectedSkin() {
    const category = this.wardrobe.tab;
    const id = category === 'mouse' ? this.wardrobe.previewMouseId : this.wardrobe.previewCheeseId;
    if (!this.skins.equip(category, id)) return;

    const eq = this.skins.getEquipped();
    this._applySkinLoadout(eq.mouse, eq.cheese);
    this.audio.playCheckpoint();
    const p = this.player.pos;
    this.effects.spawnBreadcrumbBurst(p.x, p.y + 0.52, p.z);
    this._renderWardrobe();
  }

  _applyWardrobePreview() {
    const m = this.skins.getMouseSkin(this.wardrobe.previewMouseId) || this.skins.getEquipped().mouse;
    const c = this.skins.getCheeseSkin(this.wardrobe.previewCheeseId) || this.skins.getEquipped().cheese;
    this._applySkinLoadout(m, c);
  }

  _renderWardrobe() {
    const eq = this.skins.getEquipped();
    const previewMouse = this.skins.getMouseSkin(this.wardrobe.previewMouseId) || eq.mouse;
    const previewCheese = this.skins.getCheeseSkin(this.wardrobe.previewCheeseId) || eq.cheese;
    const isMouseTab = this.wardrobe.tab === 'mouse';

    this.ui.renderSkinsWardrobe({
      activeTab: this.wardrobe.tab,
      items: isMouseTab ? this.skins.mouseSkins : this.skins.cheeseSkins,
      selectedId: isMouseTab ? previewMouse.id : previewCheese.id,
      equippedMouse: eq.mouse,
      equippedCheese: eq.cheese,
      previewMouse,
      previewCheese,
      unlockedCount: this.skins.getUnlockedCount(),
      totalCount: this.skins.getTotalCount(),
      isUnlockedFn: (cat, id) => this.skins.isUnlocked(cat, id),
      progressHintFn: (skin) => this.skins.getProgressHint(skin),
      onPreviewItem: (cat, id) => this.previewSkin(cat, id)
    });
  }

  returnToTitle() {
    this._resetAllInputs();
    this.audio.updateRoll(0, false);
    this.audio.setBgmMode('title');
    this.effects.clearTransient();
    this.obstacles.resetAll();
    const eq = this.skins.getEquipped();
    this._applySkinLoadout(eq.mouse, eq.cheese);
    this.player.setFragileMode(false);
    this.player.resetTo(this.level.spawn, false);
    this.player.invulnTimer = 0;
    this.player.root.visible = true;
    if (this.kitchen) this.kitchen.setDarkFogMode(this.mutators.darkFog);
    if (this.ghost) {
      this.ghost.stopRecording();
      this.ghost.setVisible(false);
    }
    this.ui.updateGhostHud(null);
    this.ui.updateChallengeHud(null, false);
    this.ui.syncMutators(this.mutators);
    this.ui.syncChallengeBanner(this.activeChallenge, this.challengeGhostLoaded);
    this.state = 'start';
    this.ui.syncSkinsBadge(this.skins.hasUnseen());
    this.ui.syncLevelMeta(this.level);
    this.ui.syncPlayerProfile(
      this.leaderboard.getPlayerName(),
      this.leaderboard.getPersonalBest(this.level.id),
      this.level
    );
    this._syncGhostPillUI();
    this.ui.showScreen('start');
  }

  _bindInputs() {
    // 0. 首次用户交互解锁浏览器音频策略，让大厅 BGM 自动平滑淡入
    const unlockOnGesture = (e) => {
      if (e && e.target && e.target.closest && e.target.closest('#btn-bgm-title, #btn-bgm-hud, #btn-bgm-pause')) {
        return;
      }
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });

    // 1. 键盘操控（含 Q / E 自由旋转视角）
    window.addEventListener('keydown', (e) => {
      // 正在输入框修改昵称时放行全部按键，避免误触开始/重开/跳跃快捷键
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        if (e.code === 'Escape') {
          this.ui.toggleNameEditor(false);
        }
        return;
      }

      const code = e.code;
      if (code === 'Escape' && this.ui.hasOpenSubModal()) {
        if (this.ui.isShareOpen()) this.ui.closeShareModal();
        else if (this.ui.isSkinsOpen()) this.closeSkins();
        else this.ui.closeSubModals();
        return;
      }
      if (this.ui.hasOpenSubModal()) {
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = true;
      if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = true;
      if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
      if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.boost = true;
      if (code === 'KeyQ') this.input.camLeft = true;
      if (code === 'KeyE') this.input.camRight = true;

      if (code === 'Space') {
        if (this.state === 'playing') {
          this.audio.unlock();
          this.player.requestJump();
        } else if (this.state === 'start') {
          this.startNewRun();
        } else if (this.state === 'fail') {
          if (this.elapsed >= this.level.timeLimit) this.startNewRun();
          else this.respawnFromCheckpoint();
        } else if (this.state === 'victory') {
          this.startNewRun();
        }
      }

      if (code === 'Enter') {
        if (this.state === 'start' || this.state === 'victory') this.startNewRun();
        else if (this.state === 'fail') {
          if (this.elapsed >= this.level.timeLimit) this.startNewRun();
          else this.respawnFromCheckpoint();
        }
      }

      if (code === 'Escape') {
        if (this.state === 'playing' || this.state === 'paused') {
          this.togglePause();
        }
      }

      if (code === 'KeyR') {
        if (this.state !== 'start') {
          this.startNewRun();
        }
      }
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = false;
      if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = false;
      if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
      if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.boost = false;
      if (code === 'KeyQ') this.input.camLeft = false;
      if (code === 'KeyE') this.input.camRight = false;
    });

    // 2. 鼠标左键/右键拖拽画布 360° 旋转视角（仅绑定在 canvas 上，绝不干扰 UI 按钮点击！）
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('mousedown', (e) => {
      if (performance.now() - this.touchState.lastTouchTime < 600) return;
      if (e.button !== 0 && e.button !== 2) return;
      if (this.state === 'start' && this.ui.isSkinsOpen()) {
        const pt = this._toStagePoint(e.clientX, e.clientY);
        this.wardrobe.dragging = true;
        this.wardrobe.lastX = pt.x;
        this.wardrobe.lastY = pt.y;
        this.canvas.classList.add('dragging');
        return;
      }
      if (this.state !== 'playing') return;
      this.audio.unlock();
      this.isDraggingCam = true;
      const pt = this._toStagePoint(e.clientX, e.clientY);
      this.dragLastX = pt.x;
      this.dragLastY = pt.y;
      this.autoFollowIdle = 0;
      this.canvas.classList.add('dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (this.wardrobe.dragging && this.state === 'start' && this.ui.isSkinsOpen()) {
        const pt = this._toStagePoint(e.clientX, e.clientY);
        const dx = pt.x - this.wardrobe.lastX;
        const dy = pt.y - this.wardrobe.lastY;
        this.wardrobe.lastX = pt.x;
        this.wardrobe.lastY = pt.y;
        this.wardrobe.yawOffset -= dx * 0.011;
        this.wardrobe.pitchOffset = Math.max(-0.14, Math.min(0.62, this.wardrobe.pitchOffset + dy * 0.006));
        return;
      }
      if (!this.isDraggingCam || this.state !== 'playing') return;
      if (this.touchState.camTouches.size > 0) return;
      const pt = this._toStagePoint(e.clientX, e.clientY);
      const dx = pt.x - this.dragLastX;
      const dy = pt.y - this.dragLastY;
      this.dragLastX = pt.x;
      this.dragLastY = pt.y;

      // 自由 360° 水平旋转 + -12°~+42° 仰俯调节
      this.camYaw -= dx * 0.0065;
      this.camPitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.camPitch + dy * 0.0052));
      this.autoFollowIdle = 0;
    });

    const endDrag = () => {
      if (this.wardrobe.dragging) {
        this.wardrobe.dragging = false;
        this.canvas.classList.remove('dragging');
      }
      if (!this.isDraggingCam) return;
      this.isDraggingCam = false;
      this.canvas.classList.remove('dragging');
    };
    window.addEventListener('mouseup', endDrag);

    // 3. 滚轮微调镜头远近（支持游戏中低机位区间 + 衣橱近景特写缩放）
    this.canvas.addEventListener('wheel', (e) => {
      if (this.state === 'start' && this.ui.isSkinsOpen()) {
        e.preventDefault();
        this.wardrobe.dist = Math.max(
          this.wardrobe.minDist,
          Math.min(this.wardrobe.maxDist, this.wardrobe.dist + e.deltaY * 0.002)
        );
        return;
      }
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.camDist = Math.max(this.minDist, Math.min(this.maxDist, this.camDist + e.deltaY * 0.0022));
    }, { passive: false });

    // 4. 失焦 / 切后台（手机回桌面、接电话、切微信窗口）安全自动暂停并挂起 BGM
    const handleBackground = () => {
      this._resetAllInputs();
      this.audio.suspendAll();
      if (this.state === 'playing') {
        this.togglePause();
      }
    };
    const handleForeground = () => {
      if (!document.hidden) {
        this.audio.resumeAll();
      }
    };
    window.addEventListener('blur', handleBackground);
    window.addEventListener('focus', handleForeground);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handleBackground();
      else handleForeground();
    });
  }

  _resetAllInputs() {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.boost = false;
    this.input.touchBoost = false;
    this.input.camLeft = false;
    this.input.camRight = false;
    this.input.moveX = 0;
    this.input.moveY = 0;

    this.isDraggingCam = false;
    if (this.wardrobe) {
      this.wardrobe.dragging = false;
      this.wardrobe.touches.clear();
      this.wardrobe.pinchLastDist = 0;
    }
    this.canvas.classList.remove('dragging');

    const ts = this.touchState;
    ts.joyTouchId = null;
    ts.boostTouchId = null;
    ts.jumpTouchId = null;
    ts.camTouches.clear();
    ts.pinchLastDist = 0;

    if (this._joyBaseEl) {
      this._joyBaseEl.style.transform = '';
      this._joyBaseEl.classList.remove('active');
    }
    if (this._joyKnobEl) {
      this._joyKnobEl.style.transform = '';
    }
    if (this._btnTouchBoostEl) {
      this._btnTouchBoostEl.classList.remove('pressed');
    }
    if (this._btnTouchJumpEl) {
      this._btnTouchJumpEl.classList.remove('pressed');
    }
  }

  _bindTouchInputs() {
    const joyZone = document.getElementById('joystick-zone');
    const joyBase = document.getElementById('joystick-base');
    const joyKnob = document.getElementById('joystick-knob');
    const btnBoost = document.getElementById('btn-touch-boost');
    const btnJump = document.getElementById('btn-touch-jump');

    this._joyBaseEl = joyBase;
    this._joyKnobEl = joyKnob;
    this._btnTouchBoostEl = btnBoost;
    this._btnTouchJumpEl = btnJump;

    // 首次触摸屏幕时自动解锁触控模式与 iOS/微信 AudioContext
    window.addEventListener('touchstart', () => {
      this.touchState.lastTouchTime = performance.now();
      this._enableTouchMode();
      this.audio.unlock();
    }, { capture: true, passive: true });

    const findTouchById = (touchList, id) => {
      for (let i = 0; i < touchList.length; i++) {
        if (touchList[i].identifier === id) return touchList[i];
      }
      return null;
    };

    // 1. 左下角浮动虚拟摇杆（360° 模拟量输出 + 死区过滤，支持旋转横屏坐标映射）
    if (joyZone && joyBase && joyKnob) {
      const updateStick = (stageX, stageY) => {
        const ts = this.touchState;
        const dx = stageX - ts.joyOriginX;
        const dy = stageY - ts.joyOriginY;
        const dist = Math.hypot(dx, dy);
        const maxR = ts.joyMaxRadius;
        const clamped = Math.min(dist, maxR);
        const nx = dist > 0.001 ? dx / dist : 0;
        const ny = dist > 0.001 ? dy / dist : 0;

        joyKnob.style.transform = `translate3d(${(nx * clamped).toFixed(1)}px, ${(ny * clamped).toFixed(1)}px, 0)`;

        const norm = clamped / maxR;
        const deadzone = 0.12;
        if (norm <= deadzone) {
          this.input.moveX = 0;
          this.input.moveY = 0;
        } else {
          const mag = (norm - deadzone) / (1 - deadzone);
          this.input.moveX = nx * mag;
          this.input.moveY = -ny * mag; // 向上推为前进 (+moveY)
        }
      };

      const releaseStick = () => {
        this.touchState.joyTouchId = null;
        this.input.moveX = 0;
        this.input.moveY = 0;
        joyBase.style.transform = '';
        joyBase.classList.remove('active');
        joyKnob.style.transform = '';
      };

      joyZone.addEventListener('touchstart', (e) => {
        if (this.state !== 'playing') return;
        this.touchState.lastTouchTime = performance.now();
        e.preventDefault();
        e.stopPropagation();
        this.audio.unlock();
        if (this.touchState.joyTouchId !== null) return;

        const t = e.changedTouches[0];
        if (!t) return;

        // 统一换算到横屏舞台坐标系，旋转 90° 时拇指推杆方向与视觉完全一致
        joyBase.style.transform = '';
        const baseRect = this._toStageRect(joyBase.getBoundingClientRect());
        const zoneRect = this._toStageRect(joyZone.getBoundingClientRect());
        const pt = this._toStagePoint(t.clientX, t.clientY);
        const restX = baseRect.left + baseRect.width * 0.5;
        const restY = baseRect.top + baseRect.height * 0.5;
        const baseHalf = baseRect.width * 0.5;
        const pad = baseHalf * 0.72;

        const originX = Math.max(zoneRect.left + pad, Math.min(zoneRect.right - pad, pt.x));
        const originY = Math.max(zoneRect.top + pad, Math.min(zoneRect.bottom - pad, pt.y));

        this.touchState.joyTouchId = t.identifier;
        this.touchState.joyOriginX = originX;
        this.touchState.joyOriginY = originY;
        this.touchState.joyMaxRadius = Math.max(38, Math.min(54, baseRect.width * 0.42));

        joyBase.style.transform = `translate3d(${(originX - restX).toFixed(1)}px, ${(originY - restY).toFixed(1)}px, 0)`;
        joyBase.classList.add('active');
        updateStick(pt.x, pt.y);
      }, { passive: false });

      joyZone.addEventListener('touchmove', (e) => {
        if (this.touchState.joyTouchId === null) return;
        const t = findTouchById(e.changedTouches, this.touchState.joyTouchId);
        if (!t) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.state !== 'playing') {
          releaseStick();
          return;
        }
        const pt = this._toStagePoint(t.clientX, t.clientY);
        updateStick(pt.x, pt.y);
      }, { passive: false });

      const onJoyEnd = (e) => {
        if (this.touchState.joyTouchId === null) return;
        if (!findTouchById(e.changedTouches, this.touchState.joyTouchId)) return;
        e.preventDefault();
        e.stopPropagation();
        releaseStick();
      };
      joyZone.addEventListener('touchend', onJoyEnd, { passive: false });
      joyZone.addEventListener('touchcancel', onJoyEnd, { passive: false });
    }

    // 2. 右下角「加速」按住按钮
    if (btnBoost) {
      btnBoost.addEventListener('touchstart', (e) => {
        if (this.state !== 'playing') return;
        this.touchState.lastTouchTime = performance.now();
        e.preventDefault();
        e.stopPropagation();
        this.audio.unlock();
        if (this.touchState.boostTouchId !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        this.touchState.boostTouchId = t.identifier;
        this.input.touchBoost = true;
        btnBoost.classList.add('pressed');
      }, { passive: false });

      const onBoostEnd = (e) => {
        if (this.touchState.boostTouchId === null) return;
        if (!findTouchById(e.changedTouches, this.touchState.boostTouchId)) return;
        e.preventDefault();
        e.stopPropagation();
        this.touchState.boostTouchId = null;
        this.input.touchBoost = false;
        btnBoost.classList.remove('pressed');
      };
      btnBoost.addEventListener('touchend', onBoostEnd, { passive: false });
      btnBoost.addEventListener('touchcancel', onBoostEnd, { passive: false });
    }

    // 3. 右下角「跳跃」按钮（支持空中预输入 jumpBuffer）
    if (btnJump) {
      btnJump.addEventListener('touchstart', (e) => {
        if (this.state !== 'playing') return;
        this.touchState.lastTouchTime = performance.now();
        e.preventDefault();
        e.stopPropagation();
        this.audio.unlock();
        const t = e.changedTouches[0];
        if (t && this.touchState.jumpTouchId === null) {
          this.touchState.jumpTouchId = t.identifier;
        }
        btnJump.classList.add('pressed');
        this.player.requestJump();
      }, { passive: false });

      const onJumpEnd = (e) => {
        if (this.touchState.jumpTouchId === null) return;
        if (!findTouchById(e.changedTouches, this.touchState.jumpTouchId)) return;
        e.preventDefault();
        e.stopPropagation();
        this.touchState.jumpTouchId = null;
        btnJump.classList.remove('pressed');
      };
      btnJump.addEventListener('touchend', onJumpEnd, { passive: false });
      btnJump.addEventListener('touchcancel', onJumpEnd, { passive: false });
    }

    // 4. 画布单指滑屏 360° 转视角 + 双指捏合缩放镜头
    const getPinchDist = () => {
      const pts = Array.from(this.touchState.camTouches.values());
      if (pts.length < 2) return 0;
      return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };

    const getWardrobePinchDist = () => {
      const pts = Array.from(this.wardrobe.touches.values());
      if (pts.length < 2) return 0;
      return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };

    this.canvas.addEventListener('touchstart', (e) => {
      this.touchState.lastTouchTime = performance.now();
      if (this.state === 'start' && this.ui.isSkinsOpen()) {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (this.wardrobe.touches.size < 2) {
            const pt = this._toStagePoint(t.clientX, t.clientY);
            this.wardrobe.touches.set(t.identifier, { x: pt.x, y: pt.y });
          }
        }
        if (this.wardrobe.touches.size >= 1) this.wardrobe.dragging = true;
        if (this.wardrobe.touches.size === 2) {
          this.wardrobe.pinchLastDist = getWardrobePinchDist();
        }
        return;
      }
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.audio.unlock();

      const ts = this.touchState;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === ts.joyTouchId || t.identifier === ts.boostTouchId || t.identifier === ts.jumpTouchId) {
          continue;
        }
        if (ts.camTouches.size < 2) {
          const pt = this._toStagePoint(t.clientX, t.clientY);
          ts.camTouches.set(t.identifier, { x: pt.x, y: pt.y });
        }
      }

      if (ts.camTouches.size >= 1) {
        this.isDraggingCam = true;
        this.autoFollowIdle = 0;
      }
      if (ts.camTouches.size === 2) {
        ts.pinchLastDist = getPinchDist();
      }
    }, { passive: false });

    this.canvas.addEventListener('touchmove', (e) => {
      if (this.state === 'start' && this.ui.isSkinsOpen() && this.wardrobe.touches.size > 0) {
        e.preventDefault();
        if (this.wardrobe.touches.size === 1) {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const prev = this.wardrobe.touches.get(t.identifier);
            if (!prev) continue;
            const pt = this._toStagePoint(t.clientX, t.clientY);
            const dx = pt.x - prev.x;
            const dy = pt.y - prev.y;
            prev.x = pt.x;
            prev.y = pt.y;
            this.wardrobe.yawOffset -= dx * 0.0125;
            this.wardrobe.pitchOffset = Math.max(-0.14, Math.min(0.62, this.wardrobe.pitchOffset + dy * 0.0068));
          }
        } else if (this.wardrobe.touches.size === 2) {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const prev = this.wardrobe.touches.get(t.identifier);
            if (prev) {
              const pt = this._toStagePoint(t.clientX, t.clientY);
              prev.x = pt.x;
              prev.y = pt.y;
            }
          }
          const curDist = getWardrobePinchDist();
          if (this.wardrobe.pinchLastDist > 0 && curDist > 0) {
            const delta = curDist - this.wardrobe.pinchLastDist;
            this.wardrobe.dist = Math.max(
              this.wardrobe.minDist,
              Math.min(this.wardrobe.maxDist, this.wardrobe.dist - delta * 0.0085)
            );
          }
          this.wardrobe.pinchLastDist = curDist;
        }
        return;
      }
      const ts = this.touchState;
      if (this.state !== 'playing' || ts.camTouches.size === 0) return;
      e.preventDefault();

      if (ts.camTouches.size === 1) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const prev = ts.camTouches.get(t.identifier);
          if (!prev) continue;
          const pt = this._toStagePoint(t.clientX, t.clientY);
          const dx = pt.x - prev.x;
          const dy = pt.y - prev.y;
          prev.x = pt.x;
          prev.y = pt.y;

          this.camYaw -= dx * 0.0074;
          this.camPitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.camPitch + dy * 0.0056));
          this.autoFollowIdle = 0;
        }
      } else if (ts.camTouches.size === 2) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const prev = ts.camTouches.get(t.identifier);
          if (prev) {
            const pt = this._toStagePoint(t.clientX, t.clientY);
            prev.x = pt.x;
            prev.y = pt.y;
          }
        }
        const curDist = getPinchDist();
        if (ts.pinchLastDist > 0 && curDist > 0) {
          const delta = curDist - ts.pinchLastDist;
          this.camDist = Math.max(this.minDist, Math.min(this.maxDist, this.camDist - delta * 0.011));
        }
        ts.pinchLastDist = curDist;
        this.autoFollowIdle = 0;
      }
    }, { passive: false });

    const onCanvasTouchEnd = (e) => {
      if (this.wardrobe.touches.size > 0) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          this.wardrobe.touches.delete(e.changedTouches[i].identifier);
        }
        if (this.wardrobe.touches.size < 2) this.wardrobe.pinchLastDist = 0;
        if (this.wardrobe.touches.size === 0) this.wardrobe.dragging = false;
      }
      const ts = this.touchState;
      for (let i = 0; i < e.changedTouches.length; i++) {
        ts.camTouches.delete(e.changedTouches[i].identifier);
      }
      if (ts.camTouches.size < 2) {
        ts.pinchLastDist = 0;
      }
      if (ts.camTouches.size === 0) {
        this.isDraggingCam = false;
      }
    };
    this.canvas.addEventListener('touchend', onCanvasTouchEnd, { passive: true });
    this.canvas.addEventListener('touchcancel', onCanvasTouchEnd, { passive: true });
  }

  startNewRun() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this._resetAllInputs();
    this.wardrobe.mode = 'idle';
    this.ui.setBoostEffect(false);
    this.audio.unlock();
    this.audio.crumbCombo = 0;
    this.audio.lastCrumbTime = 0;
    this.elapsed = 0;
    this.crumbsCollected = 0;
    this.totalHitsTaken = 0;
    this.runMutators = { ...this.mutators };
    this.player.setFragileMode(this.runMutators.fragile);
    this.minIntegrityReached = this.player.maxIntegrity;
    if (this.kitchen) this.kitchen.setDarkFogMode(this.runMutators.darkFog);
    this.ui.syncMutators(this.runMutators);
    this.shownTutorials.clear();
    this.currentCheckpoint = {
      id: 0,
      name: this.level.spawnCheckpointName || '起点 · 橱柜台面',
      x: this.level.spawn.x,
      y: this.level.spawn.y,
      z: this.level.spawn.z,
      yaw: this.level.spawn.yaw
    };

    // 彻底清空上一局残留的所有粒子与彩纸，并确保以已装备皮肤开局！
    const eq = this.skins.getEquipped();
    this._applySkinLoadout(eq.mouse, eq.cheese);
    this.effects.clearTransient();
    this.obstacles.resetAll();
    this.player.resetTo(this.level.spawn, false);

    // 启动影子竞速回放与本局后台轨迹录制
    this.lastRecordedGhost = null;
    const chosenGhost = this._resolveGhostForCurrentLevel();
    this.runGhostSnapshot = chosenGhost ? {
      source: chosenGhost.source,
      playerName: chosenGhost.playerName,
      elapsedMs: chosenGhost.elapsedMs,
      stars: chosenGhost.stars
    } : null;
    if (this.ghost) {
      this.ghost.setActiveGhost(chosenGhost);
      this.ghost.setVisible(!!chosenGhost);
      this.ghost.startRecording(this.player);
    }
    this.ui.updateGhostHud(chosenGhost ? {
      source: chosenGhost.source,
      playerName: chosenGhost.playerName,
      targetSec: chosenGhost.elapsedMs / 1000,
      deltaSec: 0,
      ghostFinished: false
    } : null);
    this.ui.updateChallengeHud(
      (this.activeChallenge && this.activeChallenge.levelId === this.level.id) ? this.activeChallenge : null,
      !!(chosenGhost && chosenGhost.source === 'rival')
    );

    this.camYaw = this.player.yaw;
    this.camPitch = 0.21;
    this.camDist = this._getDefaultCamDist();
    this.effectiveDist = this.camDist;
    this.autoFollowIdle = 0;
    this._snapCameraToPlayer();

    this.state = 'playing';
    this.audio.setTheme(this.level.theme || 'kitchen');
    this.audio.setBgmDynamics({ urgent: false, boosting: false });
    this.audio.setBgmMode('playing');
    this.ui.showScreen('playing');
        const isCastle = this.level.id === 'level2';
    let toastTitle = isCastle ? '⛈️ 闯入雷雨古堡！' : '🧀 开始配送！';
    let startHint = isCastle
      ? (this.isTouchMode
        ? '窗外暴雨雷鸣！躲开喷口与吊灯，踩上魔法银盘飞跃断桥！'
        : '窗外暴雨雷鸣！WASD 移动 · 收集 6 种古堡珍馐 · 踩上魔法银盘飞跃断桥！')
      : (this.isTouchMode
        ? '左手摇杆随视角移动 · 单指滑屏 360° 转视角 · 右下键跳跃与加速'
        : 'WASD/方向键 随视角移动 · 鼠标拖拽或 Q/E 360°转视角 · 空格跳跃');
    if (this.activeChallenge && this.activeChallenge.levelId === this.level.id) {
      const ch = this.activeChallenge;
      toastTitle = `⚔️ 应战「${ch.challengerName}」· 目标 ${ch.targetSec.toFixed(1)}s`;
      startHint = (chosenGhost && chosenGhost.source === 'rival')
        ? `对方的紫光 3D 影子已出发！跑赢它就能打破「${ch.challengerName}」的战书纪录！`
        : `按对方同条件开跑！只要跑进 ${ch.targetSec.toFixed(1)} 秒内即可破纪录反杀！`;
    } else if (this.runMutators.fragile || this.runMutators.darkFog) {
      const tagNames = [];
      if (this.runMutators.fragile) tagNames.push('💥 脆皮极限');
      if (this.runMutators.darkFog) tagNames.push('🌫 迷雾极暗');
      toastTitle = `🔥 试炼开跑 · ${tagNames.join(' + ')}`;
      if (this.runMutators.fragile && this.runMutators.darkFog) {
        startHint = '1 血一碰即碎 + 极暗孤灯浓雾！借助超快充能冲刺杀出重围！';
      } else if (this.runMutators.fragile) {
        startHint = '仅 1 格完整度一碰即碎！善用强化的极限加速与快速回能一气呵成！';
      } else {
        startHint = '浓雾锁路，紧盯脚下孤灯光圈与闪电破雾瞬间！';
      }
    } else if (chosenGhost) {
      const gSec = (chosenGhost.elapsedMs / 1000).toFixed(1);
      if (chosenGhost.source === 'rival') {
        toastTitle = `🎯 追影挑战 · ${chosenGhost.playerName}`;
        startHint = `紧跟紫光幽灵！目标用时 ${gSec} 秒，跑在它前面就能刷新差距！`;
      } else if (chosenGhost.source === 'wr') {
        toastTitle = `👑 挑战全服榜首 · ${chosenGhost.playerName}`;
        startHint = `金色皇冠幽灵已出发（${gSec} 秒）！看清它的路线全力冲刺！`;
      } else if (chosenGhost.source === 'pacer') {
        toastTitle = `⭐ 3星配速领跑已出发`;
        startHint = `翠绿幽灵按 ${gSec} 秒 3 星节奏领跑！紧跟或超越它就能轻松拿 3 星！`;
      } else {
        toastTitle = `👻 影子竞速 · 突破自我`;
        startHint = `冰蓝幽灵是你的本关最佳（${gSec} 秒），跑赢过去的自己！`;
      }
    }
    this.ui.showToast('tut_start', toastTitle, startHint, 4.4);
    this._syncHud();
  }

  respawnFromCheckpoint() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this._resetAllInputs();
    this.audio.unlock();
    // 复活恢复满 3 格保底防卡关，但不重置 totalHitsTaken / minIntegrityReached（杜绝自杀洗血刷 3 星！）
    this.player.resetTo(this.currentCheckpoint, false);
    this.camYaw = this.currentCheckpoint.yaw || 0;
    this.camPitch = 0.21;
    this.effectiveDist = this.camDist;
    this.autoFollowIdle = 0;
    this._snapCameraToPlayer();

    this.state = 'playing';
    this.audio.setBgmMode('playing');
    this.ui.showScreen('playing');
    this.ui.showToast(`respawn_${Date.now()}`, '已回到检查点', this.currentCheckpoint.name, 2.5);
    this._syncHud();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this._resetAllInputs();
      this.audio.updateRoll(0, false);
      this.audio.setBgmMode('paused');
      this.ui.showScreen('pause'); // showScreen 会同步隐藏底部 toast 横幅
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.audio.unlock();
      this.audio.setBgmMode('playing');
      this.ui.showScreen('playing');
      this.lastTime = performance.now();
    }
  }

  _triggerFail(reason, isTimeout = false) {
    if (this.state !== 'playing') return;
    this.state = 'fail';
    this._resetAllInputs();
    this.player.invulnTimer = 0;
    this.player.root.visible = true;
    this.audio.setBgmMode('silent');
    this.audio.playFail();
    this.ui.setBoostEffect(false);
    this.ui.showFail(reason, this.currentCheckpoint.name, isTimeout);
  }

  _triggerVictory() {
    if (this.state !== 'playing') return;
    // 在过线瞬间定格本局幽灵轨迹（确保不包含后续 1.55s 自动入洞演出）
    if (this.ghost) {
      const effectiveIntegrity = this._computeEffectiveIntegrity();
      const stars = this._computeStars(effectiveIntegrity);
      this.lastRecordedGhost = this.ghost.finalizeRecording({
        elapsedSec: this.elapsed,
        levelId: this.level.id,
        clientId: this.leaderboard.clientId,
        playerName: this.leaderboard.getPlayerName(),
        stars,
        crumbs: this.crumbsCollected,
        player: this.player
      });
    }
    this.state = 'victory_cinematic';
    this._resetAllInputs();
    this.player.invulnTimer = 0;
    this.player.trapBoingTimer = 0;
    this.player.root.visible = true;
    this.victoryTimer = 0;
    this.ui.setBoostEffect(false);
    this.audio.setBgmMode('silent');
    this.audio.playVictory();
    if (!this.reducedMotion) {
      this.effects.spawnVictoryConfetti(this.level.goal.x, this.level.goal.y + 0.9, this.level.goal.z + 0.8);
    }
    this.ui.showToast('victory_toast', '🎉 送达老鼠洞！', '奶酪成功入库，正在统计星级评价…', 1.8);
  }

  /**
   * 3 星结算：完好奶酪指标严格以整局真实表现（minIntegrityReached 与 totalHitsTaken）计算，
   * 彻底封堵通过检查点自杀洗血刷 3 星的漏洞！
   */
  _computeEffectiveIntegrity() {
    const byHits = Math.max(0, this.player.maxIntegrity - this.totalHitsTaken);
    return Math.min(this.player.integrity, this.minIntegrityReached, byHits);
  }

  _computeStars(effectiveIntegrity) {
    const rules = this.level.starThresholds;
    const fastOk = this.elapsed <= rules.fastTime;
    const crumbs3Ok = this.crumbsCollected >= rules.minCrumbsThreeStar;
    const intactOk = (this.runMutators && this.runMutators.fragile)
      ? (this.totalHitsTaken === 0 && effectiveIntegrity >= 1)
      : (effectiveIntegrity >= rules.minIntegrityThreeStar);

    const goodOk = this.elapsed <= rules.goodTime;
    const crumbs2Ok = this.crumbsCollected >= rules.minCrumbsTwoStar;

    if (fastOk && crumbs3Ok && intactOk) return 3;
    const bonusCount = (goodOk ? 1 : 0) + (crumbs2Ok ? 1 : 0) + (intactOk ? 1 : 0);
    if (bonusCount >= 2) return 2;
    return 1;
  }

  /**
   * 使用 THREE.Raycaster 检测玩家到理想相机间的墙体/橱柜/砧板/桌面/冰箱遮挡，自动前推相机不穿模
   */
  _computeSafeCameraPosition(origin, idealPos, dt = 0.016, snap = false) {
    const dir = this._camDir.subVectors(idealPos, origin);
    const idealLen = dir.length();
    if (idealLen < 0.01) return idealPos;
    dir.divideScalar(idealLen);

    this.raycaster.set(origin, dir);
    this.raycaster.near = 0.08;
    this.raycaster.far = idealLen;

    const hits = this.raycaster.intersectObjects(this.kitchen.cameraColliders, false);
    let targetDist = idealLen;
    if (hits.length > 0) {
      targetDist = Math.max(1.05, hits[0].distance - 0.3);
    }

    // 遇遮挡立刻快速前推防穿模；视野恢复时按真实 dt 帧率无关柔和回弹
    if (snap) {
      this.effectiveDist = targetDist;
    } else {
      const rate = targetDist < this.effectiveDist ? 20.0 : 7.0;
      const alpha = 1 - Math.exp(-rate * dt);
      this.effectiveDist += (targetDist - this.effectiveDist) * alpha;
    }
    const safeDist = Math.min(targetDist, this.effectiveDist);

    const out = this._camSafeOut.copy(origin).addScaledVector(dir, safeDist);

    // 额外保证低仰俯视角下相机绝不钻进房间外墙或当前脚下地板/台面内部
    const r = this.level.room;
    out.x = Math.max(r.xMin + 0.35, Math.min(r.xMax - 0.35, out.x));
    out.z = Math.max(r.zMin + 0.35, Math.min(r.zMax - 0.35, out.z));
    out.y = Math.max(0.32, Math.min(r.yCeil - 0.45, out.y));

    const groundUnderCam = this.player.sampleSurface(out.x, out.z, out.y + 0.5);
    if (groundUnderCam && out.y < groundUnderCam.y + 0.32) {
      out.y = groundUnderCam.y + 0.32;
    }
    return out;
  }

  _snapCameraToPlayer() {
    const p = this.player.pos;
    const origin = this._camOrigin.set(p.x, p.y + 0.48, p.z);
    const cosP = Math.cos(this.camPitch);
    const ideal = this._camIdeal.set(
      origin.x + Math.sin(this.camYaw) * cosP * this.camDist,
      origin.y + Math.sin(this.camPitch) * this.camDist + 0.18,
      origin.z + Math.cos(this.camYaw) * cosP * this.camDist
    );
    this.effectiveDist = this.camDist;
    this.camPos.copy(this._computeSafeCameraPosition(origin, ideal, 0.016, true));
    this.camLook.set(p.x - Math.sin(this.camYaw) * 1.1, p.y + 0.52, p.z - Math.cos(this.camYaw) * 1.1);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  _updateCamera(dt) {
    if (this.state === 'start') {
      const p = this.player.pos;
      if (this.ui && this.ui.isSkinsOpen()) {
        // 实时 3D 换装特写转盘：支持自动/手动 360° 旋转、俯仰调节与滚轮/捏合缩放！
        if (!this.wardrobe.dragging && this.wardrobe.autoSpin) {
          this.wardrobe.yawOffset += dt * 0.34;
        }
        const angle = this.wardrobe.yawOffset;
        const pitch = this.wardrobe.pitchOffset;
        const isPortraitDrawer = this.camera.aspect < 1;
        const baseDist = isPortraitDrawer ? this.wardrobe.dist + 0.35 : this.wardrobe.dist;
        const dist = baseDist + (this.wardrobe.mode === 'boost' ? 0.24 : 0);
        const halfW = dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * this.camera.aspect;
        const shiftRight = isPortraitDrawer ? 0 : halfW * 0.44;
        const shiftDown = isPortraitDrawer ? 0.36 : 0;

        // 相机右方向向量 R = (cos(angle), 0, -sin(angle))
        const rx = Math.cos(angle);
        const rz = -Math.sin(angle);
        const focusY = this.level.spawn.y + this.player.wheelRadius + 0.44;
        const targetLook = this._camLookTarget.set(
          p.x + rx * shiftRight,
          focusY - shiftDown,
          p.z + rz * shiftRight
        );
        const cosP = Math.cos(pitch);
        const targetPos = this._camIdeal.set(
          targetLook.x + Math.sin(angle) * cosP * dist,
          targetLook.y + Math.sin(pitch) * dist + 0.14,
          targetLook.z + Math.cos(angle) * cosP * dist
        );
        const alpha = 1 - Math.exp(-10.5 * dt);
        this.camPos.lerp(targetPos, alpha);
        this.camLook.lerp(targetLook, alpha);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLook);
        return;
      }

      // 待开始大厅构图：让踩着瑞士奶酪轮的 Q 版小鼠稳稳位于画面黄金 C 位（上下留足空间，绝不被顶部 Logo 或底部选关条遮挡！）
      const t = this.worldTime * 0.34;
      const angle = 0.76 + Math.sin(t) * 0.38;
      const startDist = this.camera.aspect < 1 ? 3.25 : 2.92;
      const targetPos = this._camIdeal.set(
        p.x + Math.sin(angle) * startDist,
        p.y + 0.92 + Math.cos(t * 0.75) * 0.08,
        p.z + Math.cos(angle) * startDist
      );
      const targetLook = this._camLookTarget.set(p.x - 0.06, p.y + 0.14, p.z - 0.35);
      const alpha = 1 - Math.exp(-7.5 * dt);
      this.camPos.lerp(targetPos, alpha);
      this.camLook.lerp(targetLook, alpha);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.state === 'victory_cinematic' || this.state === 'victory') {
      // 通关时镜头慢慢推近墙角发着暖光的高挑老鼠洞
      const g = this.level.goal;
      const progress = Math.min(1, this.victoryTimer / 1.85);
      const ease = 1 - Math.pow(1 - progress, 3);
      const targetPos = new THREE.Vector3(
        g.x + 0.55 * (1 - ease),
        g.y + 1.5 - ease * 0.32,
        g.z + 4.9 - ease * 2.25
      );
      const targetLook = new THREE.Vector3(g.x, g.y + 1.05, g.z - 0.5);
      this.camPos.lerp(targetPos, Math.min(1, dt * 4.0));
      this.camLook.lerp(targetLook, Math.min(1, dt * 4.8));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    // 1. Q / E 键盘自由旋转视角（无任何角度上限，完整 360°）
    const camKeyTurn = (this.input.camLeft ? 1 : 0) - (this.input.camRight ? 1 : 0);
    if (camKeyTurn !== 0) {
      this.camYaw += camKeyTurn * 1.95 * dt;
      this.autoFollowIdle = 0;
    }

    // 2. 松开鼠标/触屏拖拽且连续前进超过 1.5s 后，非常柔和地自动缓回跟随（绝不抢手感）
    const movingForward = (this.input.forward && !this.input.backward) || (this.input.moveY > 0.35);
    if (!this.isDraggingCam && camKeyTurn === 0 && movingForward) {
      this.autoFollowIdle += dt;
      if (this.autoFollowIdle > 1.5) {
        let diff = this.player.yaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, dt * 1.15);
      }
    } else if (!movingForward) {
      this.autoFollowIdle = 0;
    }

    // 3. 贴近小鼠低机位 + 射线防穿墙与防遮挡（复用预分配临时向量消除每帧 GC）
    const p = this.player.pos;
    const origin = this._camOrigin.set(p.x, p.y + 0.48, p.z);
    const dynamicDist = this.camDist + (this.player.isBoosting ? 0.55 : 0);
    const cosP = Math.cos(this.camPitch);
    const idealPos = this._camIdeal.set(
      origin.x + Math.sin(this.camYaw) * cosP * dynamicDist,
      origin.y + Math.sin(this.camPitch) * dynamicDist + 0.16,
      origin.z + Math.cos(this.camYaw) * cosP * dynamicDist
    );

    const safePos = this._computeSafeCameraPosition(origin, idealPos, dt, false);
    this.camPos.lerp(safePos, Math.min(1, dt * 14));

    // 注视点略高于小鼠头顶并偏向前方，自然微仰视巨人厨房中的高大厨具！
    const lookTarget = this._camLookTarget.set(
      p.x - Math.sin(this.camYaw) * 1.15,
      p.y + 0.56 - Math.sin(this.camPitch) * 0.28,
      p.z - Math.cos(this.camYaw) * 1.15
    );
    this.camLook.lerp(lookTarget, Math.min(1, dt * 12));

    // Shift / 加速键 动态拉宽 FOV（基于当前横竖屏自适应基础 FOV）
    const baseFov = this._getBaseFov();
    const targetFov = this.player.isBoosting ? baseFov + 7 : baseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    const shake = this.reducedMotion ? { x: 0, y: 0 } : this.effects.getShakeOffset();
    this.camera.position.set(this.camPos.x + shake.x, this.camPos.y + shake.y, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  _checkTutorials() {
    const pz = this.player.pos.z;
    for (let i = 0; i < this.level.tutorials.length; i++) {
      const t = this.level.tutorials[i];
      if (this.shownTutorials.has(t.id)) continue;
      if (pz >= t.zMin && pz <= t.zMax) {
        this.shownTutorials.add(t.id);
        const msg = (this.isTouchMode && t.touchText) ? t.touchText : t.text;
        this.ui.showToast(`tut_${t.id}`, t.title, msg, 4.4);
        break;
      }
    }
  }

  _syncHud() {
    this.ui.updateHud({
      elapsed: this.elapsed,
      timeLimit: this.level.timeLimit,
      crumbs: this.crumbsCollected,
      totalCrumbs: this.level.breadcrumbs.length,
      integrity: this.player.integrity,
      maxIntegrity: this.player.maxIntegrity,
      boostEnergy: this.player.boostEnergy,
      boostCooldown: this.player.boostCooldown,
      fps: this.fpsCurrent
    });
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.04, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.fpsCurrent = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    if (this.state !== 'paused') {
      this.worldTime += dt;
      this.kitchen.update(dt, this.worldTime, this.player.pos, {
        reducedMotion: this.reducedMotion,
        onThunder: (strength) => {
          if (this.audio && typeof this.audio.playThunder === 'function') {
            this.audio.playThunder(strength);
          }
        }
      });
      this.effects.update(dt, this.worldTime);
      this.ui.updateToast(dt);
    }

    if (this.state === 'playing') {
      this.elapsed += dt;
      if (this.elapsed >= this.level.timeLimit) {
        this.elapsed = this.level.timeLimit;
        this._syncHud();
        const timeoutMsg = this.level.id === 'level2'
          ? '送货超时啦！暴雨停歇前得把奶酪送进壁炉秘门～'
          : '送货超时啦！厨房天亮前得把奶酪送进洞里～';
        this._triggerFail(timeoutMsg, true);
      } else {
        const pRes = this.player.update(dt, this.input, this.camYaw, this.audio, this.effects, this.worldTime);
        if (this.ghost) {
          this.ghost.recordStep(this.elapsed, this.player);
          const ghostHud = this.ghost.updatePlayback(this.elapsed, dt, this.worldTime, this.player.pos);
          this.ui.updateGhostHud(ghostHud);
        }
        this.ui.setBoostEffect(this.player.isBoosting);
        this.audio.setBgmDynamics({
          urgent: (this.level.timeLimit - this.elapsed) <= 25,
          boosting: this.player.isBoosting
        });

        const oRes = this.obstacles.update(dt, this.worldTime, this.player, this.effects, this.audio, false);
        if (oRes.crumbCollected) {
          this.crumbsCollected++;
          if (oRes.royalFoodCollected) {
            this.ui.showToast(`royal_${this.crumbsCollected}`, '👑 拾取皇冠布丁！', '冲刺能量 +25%，继续疾驰！', 1.8);
          }
        }
        if (oRes.checkpointReached) {
          const cp = oRes.checkpointReached;
          if (cp.id > this.currentCheckpoint.id) {
            this.currentCheckpoint = { ...cp };
          }
          this.ui.showToast(`cp_${cp.id}`, '🚩 检查点已激活！', cp.name, 3.0);
        }

        if (oRes.hitResult === 'damaged' || oRes.hitResult === 'destroyed') {
          this.totalHitsTaken++;
          this.minIntegrityReached = Math.min(this.minIntegrityReached, this.player.integrity);
        }

        if (oRes.hitResult === 'destroyed') {
          this._triggerFail('奶酪轮被撞散架啦！从检查点重新出发吧', false);
        } else if (pRes.fellOff) {
          // 坠落也计入一次失误，彻底杜绝残血跳崖洗血刷 3 星！
          this.totalHitsTaken++;
          this.minIntegrityReached = Math.min(this.minIntegrityReached, Math.max(0, this.player.integrity - 1));
          this._triggerFail(pRes.fallReason, false);
        } else {
          // 终点老鼠洞判定
          const g = this.level.goal;
          const distGoal = Math.hypot(this.player.pos.x - g.x, this.player.pos.z - g.z);
          if (distGoal < g.radius && Math.abs(this.player.pos.y - (g.y + this.player.wheelRadius)) < 1.35) {
            this._triggerVictory();
          } else {
            this._checkTutorials();
          }
        }
        this._syncHud();
      }
    } else if (this.state === 'victory_cinematic') {
      this.victoryTimer += dt;
      // 小鼠和奶酪顺畅地从正中滚进高挑的暖光老鼠洞（绝不碰门框！）
      const g = this.level.goal;
      this.player.yaw += (0 - this.player.yaw) * Math.min(1, dt * 6);
      this.player.pos.x += (g.x - this.player.pos.x) * Math.min(1, dt * 5.0);
      this.player.pos.z += (g.z - 1.15 - this.player.pos.z) * Math.min(1, dt * 2.2);
      this.player.pos.y = g.y + this.player.wheelRadius;
      this.player.wheelSpinX -= 6.0 * dt;
      this.player.stepPhase += 11.0 * dt;
      this.player._syncTransforms(this.worldTime, 4.8);

      if (this.victoryTimer >= 1.55) {
        this.state = 'victory';
        const effectiveIntegrity = this._computeEffectiveIntegrity();
        const stars = this._computeStars(effectiveIntegrity);
        const newlyUnlocked = this.skins.recordVictory({
          levelId: this.level.id,
          stars,
          elapsed: this.elapsed,
          crumbs: this.crumbsCollected,
          mutators: this.runMutators
        });
        this.lastNewlyUnlockedSkins = newlyUnlocked;
        this.ui.syncSkinsBadge(this.skins.hasUnseen());
        this.ui.setVictoryNewSkins(newlyUnlocked);
        this.ui.setVictoryMutatorStatus(this.runMutators);
        this.ui.showVictory({
          stars,
          elapsed: this.elapsed,
          crumbs: this.crumbsCollected,
          totalCrumbs: this.level.breadcrumbs.length,
          integrity: effectiveIntegrity,
          currentIntegrity: this.player.integrity,
          totalHits: this.totalHitsTaken,
          maxIntegrity: this.player.maxIntegrity,
          rules: this.level.starThresholds,
          collectibleLabel: this.level.collectibleLabel || '面包屑',
          hasNextLevel: this.level.id === 'level1' && !!(window.CheeseCourier.LEVELS && window.CheeseCourier.LEVELS.level2),
          fragileMode: !!(this.runMutators && this.runMutators.fragile)
        });
        this._handleVictoryGhost(this.elapsed);
        const challengeOutcome = this._handleVictoryChallenge(this.elapsed);
        const rankTitles = ['', '顺利送达！', '银牌配送员！', '传奇奶酪杂技大师！'];
        const isFragile = !!(this.runMutators && this.runMutators.fragile);
        const eqSkins = this.skins.getEquipped();
        this.lastVictoryShareData = {
          levelId: this.level.id,
          stars,
          elapsed: this.elapsed,
          crumbs: this.crumbsCollected,
          totalCrumbs: this.level.breadcrumbs.length,
          integrity: effectiveIntegrity,
          maxIntegrity: this.player.maxIntegrity,
          totalHits: this.totalHitsTaken,
          mutators: { ...this.runMutators },
          playerName: this.leaderboard.getPlayerName(),
          collectibleLabel: this.level.collectibleLabel || '面包屑',
          rankTitle: rankTitles[stars] || '顺利送达！',
          rank: null,
          isPersonalBest: false,
          skinComboLabel: `${eqSkins.mouse.icon} ${eqSkins.mouse.name} × ${eqSkins.cheese.icon} ${eqSkins.cheese.name}`,
          highlightText: challengeOutcome || '',
          ghostClientId: (!isFragile && this.leaderboard.isOnlineEnabled()) ? this.leaderboard.clientId : ''
        };
        this._submitVictoryScore({
          stars,
          elapsed: this.elapsed,
          crumbs: this.crumbsCollected,
          integrity: effectiveIntegrity,
          totalHits: this.totalHitsTaken
        });
      }
    } else if (this.state === 'start') {
      this.player.invulnTimer = 0;
      if (this.ui && this.ui.isSkinsOpen()) {
        this.player.updateWardrobePreview(dt, this.worldTime, this.wardrobe, this.audio, this.effects);
        this.audio.setBgmDynamics({ urgent: false, boosting: this.wardrobe.mode === 'boost' });
      } else {
        this.player.wheelSpinX -= 0.55 * dt;
        this.player.stepPhase += 1.9 * dt;
        this.player._syncTransforms(this.worldTime, 1.0);
      }
      this.obstacles.update(dt, this.worldTime, this.player, this.effects, this.audio, true);
    }

    this._updateCamera(dt);
    if (!this.contextLost) {
      try {
        this.renderer.render(this.scene, this.camera);
        if (this.renderErrorNotified) {
          this.renderErrorNotified = false;
          this.ui.hideWebglNotice();
        }
      } catch (err) {
        const gl = (() => {
          try { return this.renderer.getContext(); } catch (_) { return null; }
        })();
        const reallyLost = !!(gl && gl.isContextLost && gl.isContextLost());
        if (reallyLost) {
          this.canvas.classList.add('webgl-lost');
          this.contextLost = true;
        }
        if (!this.renderErrorNotified) {
          this.renderErrorNotified = true;
          if (this.state === 'playing') {
            this.contextWasPlaying = true;
            this.togglePause();
          }
          this.ui.showWebglNotice(reallyLost ? 'failed' : 'restoring');
        }
      }
    }
  }

  _handleVictoryGhost(elapsedSec) {
    if (!this.ghost) return;
    const isFragile = !!(this.runMutators && this.runMutators.fragile);
    let savedLocal = false;
    let replacedLocal = false;
    const rec = this.lastRecordedGhost;
    if (rec && !isFragile) {
      const saveRes = this.ghost.saveLocalGhostIfBetter(
        rec,
        (a, b) => this.leaderboard.compareScores(a, b)
      );
      savedLocal = saveRes.saved;
      replacedLocal = saveRes.replaced;
    }

    const snap = this.runGhostSnapshot;
    if (snap) {
      const targetSec = snap.elapsedMs / 1000;
      const diff = elapsedSec - targetSec;
      const who = snap.source === 'pb' ? '自己之前的最佳影子' : `「${snap.playerName}」的影子`;
      const suffix = isFragile
        ? '（脆皮加速不覆盖常规影子）'
        : (savedLocal ? ' · 已更新本关最佳影子' : '');
      if (diff <= -0.05) {
        this.ui.setVictoryGhostStatus(`👻 跑赢${who} ${Math.abs(diff).toFixed(1)} 秒！${suffix}`, 'beat');
      } else if (diff >= 0.05) {
        this.ui.setVictoryGhostStatus(`👻 距${who}仅差 ${diff.toFixed(1)} 秒${suffix}`, 'behind');
      } else {
        this.ui.setVictoryGhostStatus(`👻 与${who}几乎同时撞线！${suffix}`, 'beat');
      }
    } else if (savedLocal) {
      this.ui.setVictoryGhostStatus(
        replacedLocal
          ? '👻 已刷新你的本关最佳影子！下局可同场竞速'
          : '👻 已录制本关专属影子！下局起可与自己赛跑',
        'beat'
      );
    } else {
      this.ui.setVictoryGhostStatus('', '');
    }

    // 异步上传最佳幽灵到云端并刷新本关榜首缓存（脆皮极限含速度加成，不覆盖常规全服幽灵）
    if (rec && !isFragile) {
      this.leaderboard.submitGhostReplay(rec).then((up) => {
        if (up && up.synced && up.saved) {
          delete this.cloudTopGhostCache[rec.levelId];
          this._refreshGhostForCurrentLevel(true);
        }
      }).catch(() => {
        // ignore background upload failure
      });
    }
    this._syncGhostPillUI();
  }

  async _submitVictoryScore({ stars, elapsed, crumbs, integrity, totalHits }) {
    if (this.runMutators && this.runMutators.fragile) {
      this.ui.setVictoryRankStatus('⚡ 脆皮极限挑战达成！（加速词条不计入常规全服榜，已记入皮肤成就）');
      return;
    }
    this.ui.setVictoryRankStatus(
      this.leaderboard.isOnlineEnabled() ? '☁️ 正在同步全服排行榜…' : '正在保存本局纪录…'
    );
    const res = await this.leaderboard.submitScore({
      levelId: this.level.id,
      stars,
      elapsed,
      crumbs,
      integrity,
      totalHits,
      isTouch: this.isTouchMode
    });
    this.ui.syncPlayerProfile(
      this.leaderboard.getPlayerName(),
      this.leaderboard.getPersonalBest(this.level.id),
      this.level
    );

    if (res.mode === 'online' && res.synced) {
      if (this.lastVictoryShareData && this.lastVictoryShareData.levelId === this.level.id) {
        this.lastVictoryShareData.rank = res.rank || null;
        this.lastVictoryShareData.isPersonalBest = !!res.isNewBest;
        if (!this.lastVictoryShareData.highlightText && res.rank) {
          this.lastVictoryShareData.highlightText = res.isNewBest
            ? `🏆 刷新个人最佳 · 当前高居全服第 ${res.rank} 名！`
            : `☁️ 已同步全服实时榜 · 当前全服第 ${res.rank} 名`;
        }
      }
      const rankPart = res.rank ? ` · 当前全服第 ${res.rank} 名` : '';
      this.ui.setVictoryRankStatus(
        res.isNewBest ? `🏆 刷新个人最佳并已上全服榜${rankPart}！` : `☁️ 成绩已同步${rankPart}`
      );
    } else if (res.mode === 'local_fallback') {
      const kind = res.rejectionKind || 'network';
      const detail = res.error || this.leaderboard.lastOnlineError || '云端未通过校验';
      if (kind === 'network') {
        this.ui.setVictoryRankStatus(
          this.leaderboard.isOffline()
            ? '📱 设备当前离线，成绩已保存在本机纪录'
            : '📡 云端暂时连不上，成绩已保存在本机纪录'
        );
      } else if (kind === 'validation') {
        this.ui.setVictoryRankStatus(`🚫 ${detail}，未计入全服榜`);
      } else if (kind === 'auth') {
        this.ui.setVictoryRankStatus(`🔑 ${detail}，成绩已保存在本机纪录`);
      } else if (kind === 'rate_limit') {
        this.ui.setVictoryRankStatus('⏳ 提交过于频繁，请稍后再试（成绩已存本机）');
      } else {
        this.ui.setVictoryRankStatus(`⚠️ ${detail}，成绩已保存在本机纪录`);
      }
    } else {
      this.ui.setVictoryRankStatus(
        res.isNewBest ? '🎉 刷新本机最佳纪录！（接入 Supabase 后开启全服同步）' : '✓ 已记录本机成绩'
      );
    }
  }

  async _loadChallengeGhost(challenge) {
    if (!challenge || !challenge.ghostClientId || !this.ghost || !this.leaderboard.isOnlineEnabled()) return;
    try {
      const raw = await this.leaderboard.fetchGhostByClient(challenge.levelId, challenge.ghostClientId);
      if (!raw || !this.activeChallenge || this.activeChallenge !== challenge) return;
      const norm = this.ghost.normalizeGhost(raw, challenge.levelId, 'rival');
      if (!norm) return;
      // 保留战书中的发起者昵称与轨迹
      norm.playerName = challenge.challengerName || norm.playerName;
      this.rivalGhost = norm;
      this.ghostMode = 'rival';
      this.challengeGhostLoaded = true;
      if (this.level && this.level.id === challenge.levelId) {
        this.ui.syncChallengeBanner(this.activeChallenge, true);
        this._syncGhostPillUI();
      }
    } catch (_) {
      // 云端影子不可达时优雅降级为纯时间目标约战
    }
  }

  dismissChallenge() {
    this.activeChallenge = null;
    this.challengeGhostLoaded = false;
    this.ui.syncChallengeBanner(null, false);
    this.ui.updateChallengeHud(null, false);
    // 恢复用户本机原本保存的词条与影子模式
    this.mutators = this._loadMutators();
    this.ui.syncMutators(this.mutators);
    if (this.kitchen && !(this.ui && this.ui.isSkinsOpen())) {
      this.kitchen.setDarkFogMode(this.mutators.darkFog);
    }
    if (this.ghostMode === 'rival') {
      this.rivalGhost = null;
      this.ghostMode = this.ghost ? this.ghost.getSavedMode() : 'wr';
      this._syncGhostPillUI();
    }
    try {
      if (window.history && typeof window.history.replaceState === 'function') {
        const cleanUrl = new URL(window.location.href);
        ['challenge', 'c', 's', 'by', 'mut', 'ghost'].forEach((k) => cleanUrl.searchParams.delete(k));
        window.history.replaceState({}, '', cleanUrl.toString());
      }
    } catch (_) {
      // ignore history errors
    }
  }

  _handleVictoryChallenge(elapsedSec) {
    const ch = this.activeChallenge;
    if (!ch || ch.levelId !== this.level.id) {
      this.ui.setVictoryChallengeStatus('', '');
      return '';
    }
    const reqF = !!(ch.mutators && ch.mutators.fragile);
    const reqD = !!(ch.mutators && ch.mutators.darkFog);
    const runF = !!(this.runMutators && this.runMutators.fragile);
    const runD = !!(this.runMutators && this.runMutators.darkFog);

    // 约战包含词条要求时，至少需开启对方同款词条才算有效应战
    if ((reqF && !runF) || (reqD && !runD)) {
      const msg = `⚠️ 未开启「${ch.challengerName}」同款词条，本次未计入应战结果`;
      this.ui.setVictoryChallengeStatus(msg, 'warn');
      return '';
    }

    const diff = elapsedSec - ch.targetSec;
    if (diff <= -0.05) {
      const msg = `🎉 破约战成功！比「${ch.challengerName}」快了 ${Math.abs(diff).toFixed(1)} 秒！`;
      this.ui.setVictoryChallengeStatus(msg, 'win');
      return msg;
    }
    if (Math.abs(diff) < 0.05) {
      const msg = `🤝 惊险打平！与「${ch.challengerName}」同为 ${ch.targetSec.toFixed(1)} 秒！`;
      this.ui.setVictoryChallengeStatus(msg, 'win');
      return msg;
    }
    const msg = `😤 惜败 ${diff.toFixed(1)} 秒（目标 ${ch.targetSec.toFixed(1)}s），再冲一把拿下「${ch.challengerName}」！`;
    this.ui.setVictoryChallengeStatus(msg, 'lose');
    return '';
  }

  /**
   * 同步截取一帧高颜值 3D 小鼠+奶酪定妆照（临时借用当前已装备皮肤与关卡出生点光影，截完立刻无痕还原，零运行期开销）
   */
  _capturePosterHeroSnapshot() {
    if (!this.renderer || !this.scene || !this.camera || !this.player || this.contextLost) return null;

    const savedCamPos = this.camera.position.clone();
    const savedCamQuat = this.camera.quaternion.clone();
    const savedCamFov = this.camera.fov;
    const savedPlayerPos = this.player.pos.clone();
    const savedPlayerYaw = this.player.yaw;
    const savedSpinX = this.player.wheelSpinX;
    const savedStep = this.player.stepPhase;
    const savedPlayerVis = this.player.root.visible;
    const savedGhostVis = this.ghost && this.ghost.root ? this.ghost.root.visible : false;
    const savedDarkFog = !!(this.kitchen && this.kitchen.darkFogMode);

    let snapCanvas = null;
    try {
      // 极暗模式下暂时补足照明 1 帧，确保海报里皮肤细节与关卡背景清晰出片
      if (savedDarkFog && this.kitchen) {
        this.kitchen.setDarkFogMode(false);
      }
      if (this.ghost && this.ghost.root) {
        this.ghost.root.visible = false;
      }

      const sp = this.level.spawn;
      this.player.pos.set(sp.x, sp.y + this.player.wheelRadius, sp.z);
      // 仅在 1 帧定妆照中把小鼠朝向镜头微偏 3/4 正面，既展现萌脸与头饰皮肤，又保留纵深关卡背景
      this.player.yaw = (sp.yaw || 0) + Math.PI + 0.42;
      this.player.root.visible = true;
      this.player._syncTransforms(this.worldTime, 1.2);

      const angle = 0.56;
      const dist = 2.48;
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        this.player.pos.x + Math.sin(angle) * dist,
        this.player.pos.y + 0.68,
        this.player.pos.z + Math.cos(angle) * dist
      );
      this.camera.lookAt(this.player.pos.x, this.player.pos.y + 0.42, this.player.pos.z);

      this.renderer.render(this.scene, this.camera);

      snapCanvas = document.createElement('canvas');
      snapCanvas.width = this.canvas.width;
      snapCanvas.height = this.canvas.height;
      const sctx = snapCanvas.getContext('2d');
      if (sctx) {
        sctx.drawImage(this.canvas, 0, 0);
      }
    } catch (_) {
      snapCanvas = null;
    } finally {
      if (savedDarkFog && this.kitchen) {
        this.kitchen.setDarkFogMode(true);
      }
      if (this.ghost && this.ghost.root) {
        this.ghost.root.visible = savedGhostVis;
      }
      this.player.pos.copy(savedPlayerPos);
      this.player.yaw = savedPlayerYaw;
      this.player.wheelSpinX = savedSpinX;
      this.player.stepPhase = savedStep;
      this.player.root.visible = savedPlayerVis;
      this.player._syncTransforms(this.worldTime, 0);

      this.camera.fov = savedCamFov;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(savedCamPos);
      this.camera.quaternion.copy(savedCamQuat);
      try {
        this.renderer.render(this.scene, this.camera);
      } catch (_) {
        // ignore restore render errors
      }
    }
    return snapCanvas;
  }

  _openShareWithPayload(payload) {
    if (!this.share || !payload) return;
    this.audio.unlock();
    const heroCanvas = this._capturePosterHeroSnapshot();
    const rendered = this.share.renderPoster({
      ...payload,
      heroCanvas
    });
    const secStr = Number(payload.elapsed || 0).toFixed(1).replace('.', '_');
    const filename = `cheese-courier-${payload.levelId}-${secStr}s.png`;
    this.currentShareArtifact = {
      canvas: rendered.canvas,
      dataUrl: rendered.dataUrl,
      challengeUrl: rendered.challengeUrl,
      shareText: rendered.shareText,
      filename
    };

    const isCastle = payload.levelId === 'level2';
    const starsStr = '★'.repeat(Math.max(1, Math.min(3, payload.stars || 1)));
    const mutTags = [];
    if (payload.mutators && payload.mutators.fragile) mutTags.push('💥脆皮');
    if (payload.mutators && payload.mutators.darkFog) mutTags.push('🌫极暗');
    const mutPart = mutTags.length > 0 ? ` · ${mutTags.join('+')}` : '';
    const summaryText = `${isCastle ? '⛈️ 第二关·古堡' : '🍳 第一关·厨房'} · ${Number(payload.elapsed || 0).toFixed(1)}s ${starsStr}${mutPart}`;
    const isWeChat = /MicroMessenger/i.test(navigator.userAgent || '');

    this.ui.openShareModal({
      dataUrl: rendered.dataUrl,
      shareText: rendered.shareText,
      summaryText,
      isWeChat
    });
  }

  openShareModalFromVictory() {
    if (!this.lastVictoryShareData) return;
    this._openShareWithPayload({
      ...this.lastVictoryShareData,
      playerName: this.leaderboard.getPlayerName()
    });
  }

  openShareModalFromLeaderboardPb() {
    const lid = this.leaderboardLevelId || this.level.id;
    const pb = this.leaderboard.getPersonalBest(lid);
    if (!pb) return;
    const lvl = (window.CheeseCourier.LEVELS && window.CheeseCourier.LEVELS[lid]) || this.level;
    const eqSkins = this.skins.getEquipped();
    const rankTitles = ['', '顺利送达！', '银牌配送员！', '传奇奶酪杂技大师！'];
    this._openShareWithPayload({
      levelId: lid,
      stars: pb.stars || 1,
      elapsed: (pb.elapsed_ms || 0) / 1000,
      crumbs: pb.crumbs || 0,
      totalCrumbs: (lvl && lvl.breadcrumbs && lvl.breadcrumbs.length) || 24,
      integrity: typeof pb.effective_integrity === 'number' ? pb.effective_integrity : 3,
      maxIntegrity: 3,
      totalHits: typeof pb.total_hits === 'number' ? pb.total_hits : 0,
      mutators: { fragile: false, darkFog: false },
      playerName: this.leaderboard.getPlayerName(),
      collectibleLabel: (lvl && lvl.collectibleLabel) || (lid === 'level2' ? '古堡珍馐' : '面包屑'),
      rankTitle: rankTitles[pb.stars || 1] || '顺利送达！',
      rank: null,
      isPersonalBest: true,
      skinComboLabel: `${eqSkins.mouse.icon} ${eqSkins.mouse.name} × ${eqSkins.cheese.icon} ${eqSkins.cheese.name}`,
      highlightText: '🏆 本关个人最佳纪录 · 扫码即可与我的 3D 影子赛跑！',
      ghostClientId: this.leaderboard.isOnlineEnabled() ? this.leaderboard.clientId : ''
    });
  }

  async saveSharePoster() {
    if (!this.share || !this.currentShareArtifact) return;
    const res = await this.share.saveOrSharePoster(
      this.currentShareArtifact.canvas,
      this.currentShareArtifact.filename,
      this.currentShareArtifact.shareText
    );
    if (res.method === 'wechat_longpress') {
      this.ui.setShareFeedback('👆 微信限制网页直存相册，请直接长按左侧海报图片保存或转发好友！', 'ok');
    } else if (res.ok && res.method === 'web_share') {
      this.ui.setShareFeedback('✓ 已调起系统分享面板，选微信好友或朋友圈即可发送！', 'ok');
    } else if (res.ok && res.method === 'download') {
      this.ui.setShareFeedback(`✓ 高清战绩海报已保存（${this.currentShareArtifact.filename}）！`, 'ok');
    } else if (res.method === 'cancelled') {
      this.ui.setShareFeedback('已取消系统分享，你也可以直接长按海报或复制约战链接', '');
    } else {
      this.ui.setShareFeedback('请右键或长按左侧海报图片手动保存', 'warn');
    }
  }

  async copyShareText() {
    if (!this.share || !this.currentShareArtifact) return;
    const ok = await this.share.copyText(this.currentShareArtifact.shareText);
    if (ok) {
      this.ui.setShareFeedback('✓ 已复制战书文案与约战链接，快去微信群粘贴拉人 PK！', 'ok');
    } else {
      this.ui.setShareFeedback('浏览器拦截了自动复制，请长按上方文本框全选复制', 'warn');
    }
  }

  async copyShareUrl() {
    if (!this.share || !this.currentShareArtifact) return;
    const ok = await this.share.copyText(this.currentShareArtifact.challengeUrl);
    if (ok) {
      this.ui.setShareFeedback('✓ 已复制纯约战链接！', 'ok');
    } else {
      this.ui.setShareFeedback('浏览器拦截了自动复制，请长按上方文本框复制', 'warn');
    }
  }
};

window.addEventListener('DOMContentLoaded', () => {
  new window.CheeseCourier.GameApp();
});
