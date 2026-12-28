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
    this.level = window.CheeseCourier.LEVELS.level1;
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
      name: '起点 · 橱柜台面',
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

    // 自由 360° 贴近低机位相机参数
    this.camYaw = 0;
    this.camPitch = 0.21;        // ~12° 低机位微仰视巨物厨房
    this.minPitch = -0.21;       // -12°
    this.maxPitch = 0.733;       // +42°
    this.camDist = 3.05;         // 贴近小鼠肩后，巨物感拉满
    this.minDist = 2.05;
    this.maxDist = 4.95;
    this.effectiveDist = this.camDist;

    this.isDraggingCam = false;
    this.dragLastX = 0;
    this.dragLastY = 0;
    this.autoFollowIdle = 0;     // 连续前进且无手动转视角计时（> 1.5s 柔和缓回）

    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.victoryTimer = 0;

    // 键盘输入状态
    this.input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      boost: false,
      camLeft: false,
      camRight: false
    };

    this._initRenderer();
    this._initWorld();
    this._initUI();
    this._bindInputs();

    this.player.resetTo(this.level.spawn, false);
    this._snapCameraToPlayer();
    this.ui.showScreen('start');
    this._syncHud();

    window.__CHEESE_GAME__ = this;

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    // M1 Mac 8GB 优化：限制像素比上限 1.5，兼顾清晰度与稳定 60fps
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    // 基础 FOV 提升至 60°，强化贴地小鼠仰望巨人厨房的纵深与巨物压迫感
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 120);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _initWorld() {
    this.audio = new window.CheeseCourier.AudioEngine();
    this.kitchen = new window.CheeseCourier.KitchenScene(this.scene, this.level);
    this.effects = new window.CheeseCourier.EffectsManager(this.scene);
    this.effects.initGoalStars(this.level.goal);
    this.player = new window.CheeseCourier.Player(this.scene, this.level);
    this.obstacles = new window.CheeseCourier.ObstacleManager(this.scene, this.level);
  }

  _initUI() {
    this.ui = new window.CheeseCourier.UIManager({
      onStart: () => this.startNewRun(),
      onTogglePause: () => this.togglePause(),
      onRespawnCheckpoint: () => this.respawnFromCheckpoint(),
      onRestartFull: () => this.startNewRun(),
      onToggleMute: () => this.audio.toggleMute()
    });
  }

  _bindInputs() {
    // 1. 键盘操控（含 Q / E 自由旋转视角）
    window.addEventListener('keydown', (e) => {
      const code = e.code;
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
      if (this.state !== 'playing') return;
      if (e.button !== 0 && e.button !== 2) return;
      this.audio.unlock();
      this.isDraggingCam = true;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;
      this.autoFollowIdle = 0;
      this.canvas.classList.add('dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isDraggingCam || this.state !== 'playing') return;
      const dx = e.clientX - this.dragLastX;
      const dy = e.clientY - this.dragLastY;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;

      // 自由 360° 水平旋转 + -12°~+42° 仰俯调节
      this.camYaw -= dx * 0.0065;
      this.camPitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.camPitch + dy * 0.0052));
      this.autoFollowIdle = 0;
    });

    const endDrag = () => {
      if (!this.isDraggingCam) return;
      this.isDraggingCam = false;
      this.canvas.classList.remove('dragging');
    };
    window.addEventListener('mouseup', endDrag);

    // 3. 滚轮微调镜头远近（贴近低机位区间）
    this.canvas.addEventListener('wheel', (e) => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.camDist = Math.max(this.minDist, Math.min(this.maxDist, this.camDist + e.deltaY * 0.0022));
    }, { passive: false });

    // 4. 失焦安全自动暂停
    window.addEventListener('blur', () => {
      Object.keys(this.input).forEach((k) => { this.input[k] = false; });
      endDrag();
      if (this.state === 'playing') {
        this.togglePause();
      }
    });
  }

  startNewRun() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this.audio.unlock();
    this.audio.crumbCombo = 0;
    this.audio.lastCrumbTime = 0;
    this.elapsed = 0;
    this.crumbsCollected = 0;
    this.totalHitsTaken = 0;
    this.minIntegrityReached = this.player.maxIntegrity;
    this.shownTutorials.clear();
    this.currentCheckpoint = {
      id: 0,
      name: '起点 · 橱柜台面',
      x: this.level.spawn.x,
      y: this.level.spawn.y,
      z: this.level.spawn.z,
      yaw: this.level.spawn.yaw
    };

    // 彻底清空上一局残留的所有粒子与彩纸！
    this.effects.clearTransient();
    this.obstacles.resetAll();
    this.player.resetTo(this.level.spawn, false);

    this.camYaw = this.player.yaw;
    this.camPitch = 0.21;
    this.camDist = 3.05;
    this.effectiveDist = this.camDist;
    this.autoFollowIdle = 0;
    this._snapCameraToPlayer();

    this.state = 'playing';
    this.ui.showScreen('playing');
    this.ui.showToast('tut_start', '🧀 开始配送！', 'WASD/方向键 随视角移动 · 鼠标拖拽或 Q/E 360°转视角 · 空格跳跃', 4.6);
    this._syncHud();
  }

  respawnFromCheckpoint() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this.audio.unlock();
    // 复活恢复满 3 格保底防卡关，但不重置 totalHitsTaken / minIntegrityReached（杜绝自杀洗血刷 3 星！）
    this.player.resetTo(this.currentCheckpoint, false);
    this.camYaw = this.currentCheckpoint.yaw || 0;
    this.camPitch = 0.21;
    this.effectiveDist = this.camDist;
    this.autoFollowIdle = 0;
    this._snapCameraToPlayer();

    this.state = 'playing';
    this.ui.showScreen('playing');
    this.ui.showToast(`respawn_${Date.now()}`, '已回到检查点', this.currentCheckpoint.name, 2.5);
    this._syncHud();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.isDraggingCam = false;
      this.canvas.classList.remove('dragging');
      this.audio.updateRoll(0, false);
      this.ui.showScreen('pause'); // showScreen 会同步隐藏底部 toast 横幅
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.ui.showScreen('playing');
      this.lastTime = performance.now();
    }
  }

  _triggerFail(reason, isTimeout = false) {
    if (this.state !== 'playing') return;
    this.state = 'fail';
    this.isDraggingCam = false;
    this.canvas.classList.remove('dragging');
    this.player.invulnTimer = 0;
    this.player.root.visible = true;
    this.audio.playFail();
    this.ui.setBoostEffect(false);
    this.ui.showFail(reason, this.currentCheckpoint.name, isTimeout);
  }

  _triggerVictory() {
    if (this.state !== 'playing') return;
    this.state = 'victory_cinematic';
    this.isDraggingCam = false;
    this.canvas.classList.remove('dragging');
    this.player.invulnTimer = 0;
    this.player.trapBoingTimer = 0;
    this.player.root.visible = true;
    this.victoryTimer = 0;
    this.ui.setBoostEffect(false);
    this.audio.playVictory();
    this.effects.spawnVictoryConfetti(this.level.goal.x, this.level.goal.y + 0.9, this.level.goal.z + 0.8);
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
    const intactOk = effectiveIntegrity >= rules.minIntegrityThreeStar;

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
    const dir = new THREE.Vector3().subVectors(idealPos, origin);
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

    const out = origin.clone().addScaledVector(dir, safeDist);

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
    const origin = new THREE.Vector3(p.x, p.y + 0.48, p.z);
    const cosP = Math.cos(this.camPitch);
    const ideal = new THREE.Vector3(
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
      // 开始画面：温暖近景轻柔环绕展示超萌 Q 版小鼠、瑞士奶酪轮与后方巨人厨房！
      const t = this.worldTime * 0.35;
      const p = this.player.pos;
      const angle = 0.55 + Math.sin(t) * 0.48;
      this.camPos.set(
        p.x + Math.sin(angle) * 2.55,
        p.y + 1.05 + Math.cos(t * 0.8) * 0.12,
        p.z + Math.cos(angle) * 2.55
      );
      this.camLook.set(p.x - 0.15, p.y + 0.45, p.z - 1.2);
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

    // 2. 松开鼠标拖拽且连续前进超过 1.5s 后，非常柔和地自动缓回跟随（绝不抢手感）
    if (!this.isDraggingCam && camKeyTurn === 0 && this.input.forward && !this.input.backward) {
      this.autoFollowIdle += dt;
      if (this.autoFollowIdle > 1.5) {
        let diff = this.player.yaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, dt * 1.15);
      }
    } else if (!this.input.forward) {
      this.autoFollowIdle = 0;
    }

    // 3. 贴近小鼠低机位 + 射线防穿墙与防遮挡
    const p = this.player.pos;
    const origin = new THREE.Vector3(p.x, p.y + 0.48, p.z);
    const dynamicDist = this.camDist + (this.player.isBoosting ? 0.55 : 0);
    const cosP = Math.cos(this.camPitch);
    const idealPos = new THREE.Vector3(
      origin.x + Math.sin(this.camYaw) * cosP * dynamicDist,
      origin.y + Math.sin(this.camPitch) * dynamicDist + 0.16,
      origin.z + Math.cos(this.camYaw) * cosP * dynamicDist
    );

    const safePos = this._computeSafeCameraPosition(origin, idealPos, dt, false);
    this.camPos.lerp(safePos, Math.min(1, dt * 14));

    // 注视点略高于小鼠头顶并偏向前方，自然微仰视巨人厨房中的高大厨具！
    const lookTarget = new THREE.Vector3(
      p.x - Math.sin(this.camYaw) * 1.15,
      p.y + 0.56 - Math.sin(this.camPitch) * 0.28,
      p.z - Math.cos(this.camYaw) * 1.15
    );
    this.camLook.lerp(lookTarget, Math.min(1, dt * 12));

    // Shift 加速动态拉宽 FOV
    const targetFov = this.player.isBoosting ? 67 : 60;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    const shake = this.effects.getShakeOffset();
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
        this.ui.showToast(`tut_${t.id}`, t.title, t.text, 4.4);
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
      this.kitchen.update(dt, this.worldTime);
      this.effects.update(dt, this.worldTime);
      this.ui.updateToast(dt);
    }

    if (this.state === 'playing') {
      this.elapsed += dt;
      if (this.elapsed >= this.level.timeLimit) {
        this.elapsed = this.level.timeLimit;
        this._syncHud();
        this._triggerFail('送货超时啦！厨房天亮前得把奶酪送进洞里～', true);
      } else {
        const pRes = this.player.update(dt, this.input, this.camYaw, this.audio, this.effects, this.worldTime);
        this.ui.setBoostEffect(this.player.isBoosting);

        const oRes = this.obstacles.update(dt, this.worldTime, this.player, this.effects, this.audio, false);
        if (oRes.crumbCollected) {
          this.crumbsCollected++;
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
        this.ui.showVictory({
          stars,
          elapsed: this.elapsed,
          crumbs: this.crumbsCollected,
          totalCrumbs: this.level.breadcrumbs.length,
          integrity: effectiveIntegrity,
          currentIntegrity: this.player.integrity,
          totalHits: this.totalHitsTaken,
          maxIntegrity: this.player.maxIntegrity,
          rules: this.level.starThresholds
        });
      }
    } else if (this.state === 'start') {
      this.player.wheelSpinX -= 0.55 * dt;
      this.player.stepPhase += 1.9 * dt;
      this.player._syncTransforms(this.worldTime, 1.0);
      this.obstacles.update(dt, this.worldTime, this.player, this.effects, this.audio, true);
    }

    this._updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  new window.CheeseCourier.GameApp();
});
