/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 影子竞速（Ghost Run）核心模块：
 * - 10Hz 紧凑整数关键帧录制（[t_ms, x_cm, y_cm, z_cm, yaw_mrad, flags]，60秒仅约 12KB）
 * - 本地个人最佳幽灵（PB）持久化，每关独立存储
 * - 丝滑线性位置插值 + 最短角朝向插值 + 实时沿程 Z 轴进度时间差（领先/落后秒数）
 * - 极简零光照/零阴影 3D 半透明发光幽灵鼠（PB 冰蓝 / 榜首星耀金+皇冠 / 好友霓虹紫），
 *   靠近主角自动淡化防挡视野，桌面与手机端均零帧率负担。
 */
window.CheeseCourier.GhostManager = class GhostManager {
  constructor(scene, levelData, perfOpts = {}) {
    this.scene = scene;
    this.level = levelData;
    this.isMobilePerf = !!(perfOpts && perfOpts.mobile);

    this.storageKeys = {
      localPbGhosts: 'cheese_courier_ghost_pb_v1',
      modePref: 'cheese_courier_ghost_mode_v1'
    };

    // 录制参数
    this.sampleInterval = 0.10; // 10Hz，60s 仅 ~600 帧 ≈ 12KB
    this.maxFrames = 1600;
    this.recording = false;
    this.recFrames = [];
    this.nextSampleAt = 0;

    // 回放状态
    this.activeGhost = null;
    this.playIdx = 0;
    this.wheelSpinX = 0;
    this.stepPhase = 0;
    this.lastX = 0;
    this.lastZ = 0;
    this.hasLastPos = false;
    this.currentOpacityScale = 1;

    // 3D 半透明发光幽灵实体
    this.wheelRadius = 0.38;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.wheelPivot = new THREE.Group();
    this.mousePivot = new THREE.Group();
    this.parts = {};
    this.mats = {};

    this._buildGhostMesh();
    this.scene.add(this.root);
  }

  /**
   * 构造轻量 3D 半透明幽灵鼠与奶酪轮（约 14 个网格、0 阴影、0 额外光源，亮暗场景均清晰辨识）
   */
  _buildGhostMesh() {
    this.mats.shell = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.56,
      depthWrite: false
    });
    this.mats.accent = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    this.mats.eye = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      depthWrite: false
    });
    this.mats.aura = new THREE.MeshBasicMaterial({
      color: 0x0891b2,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.mats.crown = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
      depthWrite: false
    });

    // 1. 半透明幽灵奶酪轮 + 双发光轮缘 + 轮辐提示点（能直观看出滚动速度）
    const wheelGeo = new THREE.CylinderGeometry(this.wheelRadius, this.wheelRadius, 0.34, 18);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMesh = new THREE.Mesh(wheelGeo, this.mats.shell);
    this.wheelPivot.add(wheelMesh);

    const rimGeo = new THREE.TorusGeometry(this.wheelRadius * 0.98, 0.022, 6, 20);
    rimGeo.rotateY(Math.PI / 2);
    [-0.16, 0.16].forEach((xOff) => {
      const rim = new THREE.Mesh(rimGeo, this.mats.accent);
      rim.position.x = xOff;
      this.wheelPivot.add(rim);
    });

    // 3 颗发光滚转标记点，强化车轮旋转动感
    const dotGeo = new THREE.SphereGeometry(0.036, 6, 6);
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const py = Math.sin(ang) * (this.wheelRadius * 0.62);
      const pz = Math.cos(ang) * (this.wheelRadius * 0.62);
      [-0.175, 0.175].forEach((xSide) => {
        const dot = new THREE.Mesh(dotGeo, this.mats.accent);
        dot.position.set(xSide, py, pz);
        this.wheelPivot.add(dot);
      });
    }
    this.root.add(this.wheelPivot);

    // 2. 幽灵 Q 版小老鼠（圆润身躯 + 大头 + 大圆耳 + 亮眼 + 翘尾）
    this.mousePivot.position.y = this.wheelRadius;
    const bodyGroup = new THREE.Group();

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), this.mats.shell);
    torso.scale.set(1.0, 0.92, 1.18);
    torso.position.set(0, 0.20, 0.03);
    bodyGroup.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.172, 10, 8), this.mats.shell);
    head.position.set(0, 0.41, -0.10);
    bodyGroup.add(head);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 6), this.mats.accent);
    snout.position.set(0, 0.38, -0.255);
    bodyGroup.add(snout);

    // 两只标志性大圆耳
    const earGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.03, 12);
    earGeo.rotateX(Math.PI / 2);
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(earGeo, this.mats.accent);
      ear.position.set(side * 0.145, 0.545, -0.05);
      ear.rotation.z = -side * 0.36;
      ear.rotation.y = side * 0.25;
      bodyGroup.add(ear);
    });

    // 双亮眼
    const eyeGeo = new THREE.SphereGeometry(0.026, 6, 6);
    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(eyeGeo, this.mats.eye);
      eye.position.set(side * 0.068, 0.445, -0.242);
      bodyGroup.add(eye);
    });

    // 简化动感尾弧
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.16, 0.18),
      new THREE.Vector3(0.05, 0.18, 0.36),
      new THREE.Vector3(-0.04, 0.29, 0.50),
      new THREE.Vector3(0.02, 0.40, 0.56)
    ]);
    const tailMesh = new THREE.Mesh(
      new THREE.TubeGeometry(tailCurve, 8, 0.022, 5, false),
      this.mats.accent
    );
    this.parts.tail = tailMesh;
    bodyGroup.add(tailMesh);

    // 榜首专属悬浮金皇冠（仅竞速全服榜首时显示）
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.68, -0.09);
    const crownBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.064, 0.068, 6, 1, true),
      this.mats.crown
    );
    crownGroup.add(crownBase);
    const gemGeo = new THREE.OctahedronGeometry(0.024, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const gem = new THREE.Mesh(gemGeo, this.mats.crown);
      gem.position.set(Math.cos(a) * 0.065, 0.048, Math.sin(a) * 0.065);
      crownGroup.add(gem);
    }
    crownGroup.visible = false;
    this.parts.crown = crownGroup;
    bodyGroup.add(crownGroup);

    this.parts.body = bodyGroup;
    this.mousePivot.add(bodyGroup);
    this.root.add(this.mousePivot);

    // 3. 贴地光环（暗黑古堡场景下清晰标示幽灵所在平面与落点）
    const auraGeo = new THREE.RingGeometry(0.28, 0.43, 20);
    auraGeo.rotateX(-Math.PI / 2);
    const auraRing = new THREE.Mesh(auraGeo, this.mats.aura);
    auraRing.position.y = -this.wheelRadius + 0.035;
    this.parts.aura = auraRing;
    this.root.add(auraRing);

    // 4. 冲刺尾焰锥（幽灵开启加速冲刺时浮现）
    const boostGeo = new THREE.ConeGeometry(0.26, 1.05, 8, 1, true);
    boostGeo.rotateX(Math.PI / 2);
    const boostCone = new THREE.Mesh(boostGeo, this.mats.aura);
    boostCone.position.set(0, 0.06, 0.72);
    boostCone.visible = false;
    this.parts.boostCone = boostCone;
    this.root.add(boostCone);
  }

  /**
   * 按幽灵类型切换配色（pb 冰蓝 / wr 榜首星耀金+皇冠 / rival 好友霓虹紫 / pacer 3星翡翠绿）
   * 采用 NormalBlending 自发光半透明材质，在浅色厨房台面与暗黑古堡地面均保持清晰高辨识度。
   */
  _applyVisualStyle(source) {
    const palettes = {
      pb: { shell: 0x06b6d4, accent: 0x67e8f9, aura: 0x0891b2, crown: false },
      wr: { shell: 0xf59e0b, accent: 0xfde047, aura: 0xd97706, crown: true },
      rival: { shell: 0x9333ea, accent: 0xd8b4fe, aura: 0x7e22ce, crown: false },
      pacer: { shell: 0x059669, accent: 0x34d399, aura: 0x10b981, crown: false }
    };
    const pal = palettes[source] || palettes.pb;
    this.mats.shell.color.setHex(pal.shell);
    this.mats.accent.color.setHex(pal.accent);
    this.mats.aura.color.setHex(pal.aura);
    if (this.parts.crown) {
      this.parts.crown.visible = !!pal.crown;
    }
  }

  _setOpacityScale(scale) {
    const s = Math.max(0, Math.min(1, scale));
    if (Math.abs(s - this.currentOpacityScale) < 0.01) return;
    this.currentOpacityScale = s;
    this.mats.shell.opacity = 0.56 * s;
    this.mats.accent.opacity = 0.78 * s;
    this.mats.eye.opacity = 0.96 * s;
    this.mats.aura.opacity = 0.62 * s;
    this.mats.crown.opacity = 0.92 * s;
  }

  // ==================== 偏好与本地 PB 存取 ====================

  getSavedMode() {
    try {
      const m = localStorage.getItem(this.storageKeys.modePref);
      if (m === 'pb' || m === 'wr' || m === 'pacer' || m === 'off') return m;
    } catch (_) {
      // ignore storage error
    }
    return 'wr'; // 默认优先追全服榜首（若无云端幽灵则依次回退我的最佳 / 3星领跑鼠）
  }

  setSavedMode(mode) {
    const clean = (mode === 'pb' || mode === 'wr' || mode === 'pacer' || mode === 'off') ? mode : 'wr';
    try {
      localStorage.setItem(this.storageKeys.modePref, clean);
    } catch (_) {
      // ignore
    }
    return clean;
  }

  /**
   * 基于关卡真实地形与收集路线生成「官方 3 星配速领跑幽灵」：
   * 让首次体验或离线玩家开局即可与发光 3D 领跑鼠并肩竞速，直观感知 3 星速通节奏。
   */
  buildPacerGhost(levelData) {
    if (!levelData || !levelData.spawn || !levelData.goal) return null;
    const wheelR = this.wheelRadius;
    const targetSec = levelData.id === 'level2' ? 62.0 : 54.0;

    const sampleGroundY = (x, z) => {
      let best = null;
      const surfaces = levelData.surfaces || [];
      for (let i = 0; i < surfaces.length; i++) {
        const s = surfaces[i];
        if (x < s.xMin - 0.3 || x > s.xMax + 0.3) continue;
        let sy = null;
        if (s.kind === 'flat' || s.kind === 'movingFlat') {
          if (z >= s.zMin - 0.3 && z <= s.zMax + 0.3) sy = s.y;
        } else if (s.kind === 'rampZ') {
          const zHi = Math.max(s.zStart, s.zEnd);
          const zLo = Math.min(s.zStart, s.zEnd);
          if (z >= zLo - 0.3 && z <= zHi + 0.3) {
            const t = Math.max(0, Math.min(1, (s.zStart - z) / (s.zStart - s.zEnd)));
            sy = s.yStart + (s.yEnd - s.yStart) * t;
          }
        }
        if (sy !== null && (best === null || sy > best)) best = sy;
      }
      return best;
    };

    const waypoints = [];
    waypoints.push(new THREE.Vector3(levelData.spawn.x, levelData.spawn.y + wheelR, levelData.spawn.z));
    const crumbs = levelData.breadcrumbs || [];
    for (let i = 0; i < crumbs.length; i++) {
      const c = crumbs[i];
      const gy = sampleGroundY(c.x, c.z);
      const wy = (gy !== null && c.y <= gy + 0.62) ? (gy + wheelR) : (c.y + 0.08);
      waypoints.push(new THREE.Vector3(c.x, wy, c.z));
    }
    waypoints.push(new THREE.Vector3(levelData.goal.x, levelData.goal.y + wheelR, levelData.goal.z));

    // 按折线弧长均匀参数化并做温和滑行平滑，保证每个弯道/跳点准确落在路面
    const cumLen = [0];
    let totalLen = 0;
    for (let i = 1; i < waypoints.length; i++) {
      totalLen += waypoints[i].distanceTo(waypoints[i - 1]);
      cumLen.push(totalLen);
    }
    if (totalLen < 1) return null;

    const frames = [];
    const stepSec = this.sampleInterval;
    const steps = Math.max(20, Math.round(targetSec / stepSec));
    const tmpPos = new THREE.Vector3();
    const nextPos = new THREE.Vector3();

    const evalAtDist = (d, out) => {
      const clamped = Math.max(0, Math.min(totalLen, d));
      let seg = 0;
      while (seg < cumLen.length - 2 && cumLen[seg + 1] < clamped) seg++;
      const segLen = Math.max(0.0001, cumLen[seg + 1] - cumLen[seg]);
      const u = (clamped - cumLen[seg]) / segLen;
      out.lerpVectors(waypoints[seg], waypoints[seg + 1], u);
      // 若两个路点贴地，实时对齐斜坡/平台表面高度防止穿入或微悬空
      const g0 = sampleGroundY(waypoints[seg].x, waypoints[seg].z);
      const g1 = sampleGroundY(waypoints[seg + 1].x, waypoints[seg + 1].z);
      const groundedSeg = (g0 !== null && waypoints[seg].y <= g0 + wheelR + 0.16) &&
                          (g1 !== null && waypoints[seg + 1].y <= g1 + wheelR + 0.16);
      if (groundedSeg) {
        const gMid = sampleGroundY(out.x, out.z);
        if (gMid !== null) out.y = gMid + wheelR;
      }
      return groundedSeg;
    };

    for (let k = 0; k <= steps; k++) {
      const frac = k / steps;
      const tMs = Math.round(frac * targetSec * 1000);
      const dist = frac * totalLen;
      const grounded = evalAtDist(dist, tmpPos);
      evalAtDist(Math.min(totalLen, dist + 0.45), nextPos);
      const dx = nextPos.x - tmpPos.x;
      const dz = nextPos.z - tmpPos.z;
      const yaw = (Math.hypot(dx, dz) > 0.001) ? Math.atan2(-dx, -dz) : 0;
      const isBoostBurst = (frac > 0.04 && frac < 0.12) || (frac > 0.42 && frac < 0.50) || (frac > 0.82 && frac < 0.94);
      const flags = (isBoostBurst ? 1 : 0) | (grounded ? 2 : 0);
      frames.push(
        tMs,
        Math.round(tmpPos.x * 100),
        Math.round(tmpPos.y * 100),
        Math.round(tmpPos.z * 100),
        Math.round(this._normalizeYaw(yaw) * 1000),
        flags
      );
    }

    return this.normalizeGhost({
      v: 1,
      source: 'pacer',
      levelId: levelData.id,
      clientId: 'official_pacer',
      playerName: '3星领跑鼠',
      stars: 3,
      elapsedMs: Math.round(targetSec * 1000),
      crumbs: crumbs.length,
      frames
    }, levelData.id, 'pacer');
  }

  _loadAllLocalGhosts() {
    try {
      const raw = localStorage.getItem(this.storageKeys.localPbGhosts);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  _saveAllLocalGhosts(map) {
    try {
      localStorage.setItem(this.storageKeys.localPbGhosts, JSON.stringify(map));
    } catch (_) {
      // ignore quota error
    }
  }

  getLocalGhost(levelId) {
    const map = this._loadAllLocalGhosts();
    return this.normalizeGhost(map[levelId], levelId, 'pb');
  }

  saveLocalGhostIfBetter(record, compareScoresFn) {
    const normalized = this.normalizeGhost(record, record && record.levelId, 'pb');
    if (!normalized) return { saved: false, replaced: false };

    const map = this._loadAllLocalGhosts();
    const prev = this.normalizeGhost(map[normalized.levelId], normalized.levelId, 'pb');
    let shouldSave = !prev;
    if (prev) {
      const a = { stars: normalized.stars, elapsed_ms: normalized.elapsedMs, crumbs: normalized.crumbs, total_hits: 0 };
      const b = { stars: prev.stars, elapsed_ms: prev.elapsedMs, crumbs: prev.crumbs, total_hits: 0 };
      if (typeof compareScoresFn === 'function') {
        shouldSave = compareScoresFn(a, b) > 0;
      } else {
        shouldSave = normalized.elapsedMs < prev.elapsedMs;
      }
    }

    if (shouldSave) {
      map[normalized.levelId] = {
        v: 1,
        levelId: normalized.levelId,
        clientId: normalized.clientId,
        playerName: normalized.playerName,
        stars: normalized.stars,
        elapsedMs: normalized.elapsedMs,
        crumbs: normalized.crumbs,
        frames: normalized.frames
      };
      this._saveAllLocalGhosts(map);
      return { saved: true, replaced: !!prev };
    }
    return { saved: false, replaced: false };
  }

  updateLocalGhostPlayerName(playerName) {
    const map = this._loadAllLocalGhosts();
    let changed = false;
    Object.keys(map).forEach((lid) => {
      if (map[lid] && map[lid].playerName !== playerName) {
        map[lid].playerName = playerName;
        changed = true;
      }
    });
    if (changed) this._saveAllLocalGhosts(map);
  }

  /**
   * 规范化并校验本地或云端返回的幽灵数据
   */
  normalizeGhost(raw, expectedLevelId = null, fallbackSource = 'pb') {
    if (!raw || typeof raw !== 'object') return null;
    const levelId = raw.levelId || raw.level_id || expectedLevelId;
    if (expectedLevelId && levelId !== expectedLevelId) return null;

    let frames = raw.frames;
    if (!Array.isArray(frames) && typeof raw.frames_json === 'string') {
      try {
        frames = JSON.parse(raw.frames_json);
      } catch (_) {
        return null;
      }
    }
    if (!Array.isArray(frames) || frames.length < 12 || (frames.length % 6) !== 0) {
      return null;
    }

    // 校验数值均为有限数
    for (let i = 0; i < frames.length; i++) {
      if (!Number.isFinite(frames[i])) return null;
    }

    const frameCount = frames.length / 6;
    const lastFrameMs = frames[(frameCount - 1) * 6];
    const elapsedMs = Number(raw.elapsedMs || raw.elapsed_ms || lastFrameMs || 0);
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return null;

    return {
      v: 1,
      source: raw.source || fallbackSource,
      levelId,
      clientId: String(raw.clientId || raw.client_id || ''),
      playerName: String(raw.playerName || raw.player_name || '神秘快递鼠'),
      stars: Math.max(1, Math.min(3, Math.round(Number(raw.stars) || 1))),
      elapsedMs: Math.round(elapsedMs),
      totalSec: Math.max(elapsedMs, lastFrameMs) / 1000,
      crumbs: Math.max(0, Math.round(Number(raw.crumbs) || 0)),
      frames,
      frameCount
    };
  }

  // ==================== 轨迹录制 ====================

  _normalizeYaw(yaw) {
    let y = yaw % (Math.PI * 2);
    if (y > Math.PI) y -= Math.PI * 2;
    if (y < -Math.PI) y += Math.PI * 2;
    return y;
  }

  _pushFrame(elapsedSec, player) {
    if (!player || !player.pos) return;
    const tMs = Math.max(0, Math.round(elapsedSec * 1000));
    const xCm = Math.round(player.pos.x * 100);
    const yCm = Math.round(player.pos.y * 100);
    const zCm = Math.round(player.pos.z * 100);
    const yawMrad = Math.round(this._normalizeYaw(player.yaw || 0) * 1000);
    const flags = (player.isBoosting ? 1 : 0) | (player.grounded ? 2 : 0);
    this.recFrames.push(tMs, xCm, yCm, zCm, yawMrad, flags);
  }

  startRecording(player) {
    this.recording = true;
    this.recFrames = [];
    this.nextSampleAt = this.sampleInterval;
    this._pushFrame(0, player);
  }

  recordStep(elapsedSec, player) {
    if (!this.recording) return;
    if (this.recFrames.length >= this.maxFrames * 6) return;
    if (elapsedSec >= this.nextSampleAt) {
      this._pushFrame(elapsedSec, player);
      // 防止掉帧堆积造成连推多帧
      while (this.nextSampleAt <= elapsedSec) {
        this.nextSampleAt += this.sampleInterval;
      }
    }
  }

  stopRecording() {
    this.recording = false;
  }

  finalizeRecording({ elapsedSec, levelId, clientId, playerName, stars, crumbs, player }) {
    if (!this.recording) return null;
    this.recording = false;

    // 确保终点时刻有一帧准确收尾
    const endMs = Math.round(elapsedSec * 1000);
    const lastMs = this.recFrames.length >= 6 ? this.recFrames[this.recFrames.length - 6] : -1;
    if (endMs > lastMs && this.recFrames.length < this.maxFrames * 6) {
      this._pushFrame(elapsedSec, player);
    }

    if (this.recFrames.length < 60) {
      // 至少 10 帧才构成有效幽灵轨迹（与服务端 CHECK 约束对齐）
      return null;
    }

    return this.normalizeGhost({
      v: 1,
      levelId,
      clientId,
      playerName,
      stars,
      elapsedMs: endMs,
      crumbs,
      frames: this.recFrames.slice()
    }, levelId, 'pb');
  }

  // ==================== 轨迹回放与时间差计算 ====================

  setActiveGhost(ghostRecord) {
    if (!ghostRecord) {
      this.activeGhost = null;
      this.root.visible = false;
      return;
    }
    const norm = this.normalizeGhost(ghostRecord, this.level && this.level.id, ghostRecord.source || 'pb');
    this.activeGhost = norm;
    if (!norm) {
      this.root.visible = false;
      return;
    }
    this._applyVisualStyle(norm.source);
    this.resetPlayback();
  }

  resetPlayback() {
    this.playIdx = 0;
    this.wheelSpinX = 0;
    this.stepPhase = 0;
    this.hasLastPos = false;
    this.currentOpacityScale = -1;
    this._setOpacityScale(1);
    if (this.activeGhost && this.activeGhost.frames.length >= 6) {
      const f = this.activeGhost.frames;
      this.root.position.set(f[1] / 100, f[2] / 100, f[3] / 100);
      this.root.rotation.y = f[4] / 1000;
    }
  }

  setVisible(visible) {
    this.root.visible = !!(visible && this.activeGhost);
  }

  /**
   * 实时沿程时间差（负值表示你领先幽灵，正值表示落后）：
   * 基于两关单调 -Z 推进结构，查找幽灵最后一次经过玩家当前 Z 的时刻并线性插值。
   */
  computeSplitDelta(playerZ, elapsedSec) {
    const g = this.activeGhost;
    if (!g || g.frameCount < 2) return null;

    const startZ = (this.level && this.level.spawn) ? this.level.spawn.z : (g.frames[3] / 100);
    // 起点刚起步 0.6m 内保持 0.0s 同步状态，不抖动
    if (playerZ >= startZ - 0.6) {
      return 0;
    }

    const frames = g.frames;
    const count = g.frameCount;
    let matchedGhostSec = null;
    let minZ = Infinity;

    for (let i = 1; i < count; i++) {
      const idx0 = (i - 1) * 6;
      const idx1 = i * 6;
      const z0 = frames[idx0 + 3] / 100;
      const z1 = frames[idx1 + 3] / 100;
      if (z1 < minZ) minZ = z1;
      if (z0 >= playerZ && z1 <= playerZ) {
        const span = z0 - z1;
        const frac = span > 0.0001 ? (z0 - playerZ) / span : 0;
        const t0 = frames[idx0] / 1000;
        const t1 = frames[idx1] / 1000;
        matchedGhostSec = t0 + (t1 - t0) * frac;
      }
    }

    if (matchedGhostSec === null) {
      // 玩家已超越幽灵最远位置
      if (playerZ <= minZ) {
        matchedGhostSec = g.totalSec;
      } else {
        return 0;
      }
    }

    return elapsedSec - matchedGhostSec;
  }

  /**
   * 每帧更新幽灵 3D 位置、自转动画、贴近自动淡化，并返回 HUD 状态摘要
   */
  updatePlayback(elapsedSec, dt, worldTime, playerPos) {
    const g = this.activeGhost;
    if (!g || g.frameCount < 2) {
      this.root.visible = false;
      return null;
    }

    const frames = g.frames;
    const count = g.frameCount;
    const tMs = Math.max(0, elapsedSec * 1000);
    const endMs = frames[(count - 1) * 6];
    const ghostFinished = tMs >= endMs;

    // 1. O(1) 游标查找当前所在帧区间
    if (this.playIdx >= count - 1) this.playIdx = count - 2;
    if (frames[this.playIdx * 6] > tMs) this.playIdx = 0;
    while (this.playIdx < count - 2 && frames[(this.playIdx + 1) * 6] <= tMs) {
      this.playIdx++;
    }

    const i0 = this.playIdx * 6;
    const i1 = Math.min(count - 1, this.playIdx + 1) * 6;
    const t0 = frames[i0];
    const t1 = frames[i1];
    const alpha = t1 > t0 ? Math.max(0, Math.min(1, (tMs - t0) / (t1 - t0))) : 1;

    const x = (frames[i0 + 1] + (frames[i1 + 1] - frames[i0 + 1]) * alpha) / 100;
    const y = (frames[i0 + 2] + (frames[i1 + 2] - frames[i0 + 2]) * alpha) / 100;
    const z = (frames[i0 + 3] + (frames[i1 + 3] - frames[i0 + 3]) * alpha) / 100;

    // 最短角插值，避免 ±PI 边界打转
    const yaw0 = frames[i0 + 4] / 1000;
    const yaw1 = frames[i1 + 4] / 1000;
    let dYaw = yaw1 - yaw0;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const yaw = yaw0 + dYaw * alpha;

    const flags = frames[i0 + 5];
    const isBoosting = !!(flags & 1) && !ghostFinished;

    // 2. 更新 3D 变换与真实滚轮转动感
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;

    let horizSpeed = 0;
    if (this.hasLastPos && dt > 0.0001) {
      const dx = x - this.lastX;
      const dz = z - this.lastZ;
      const moved = Math.hypot(dx, dz);
      // 忽略检查点瞬移大跳变，防止车轮瞬转
      if (moved < 3.0) {
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const signed = dx * fwdX + dz * fwdZ;
        const spin = signed / this.wheelRadius;
        this.wheelSpinX -= spin;
        this.stepPhase += Math.abs(spin) * 2.0;
        horizSpeed = moved / dt;
      }
    }
    this.lastX = x;
    this.lastZ = z;
    this.hasLastPos = true;

    this.wheelPivot.rotation.x = this.wheelSpinX;
    const moveFactor = Math.min(1, horizSpeed / 3.2);
    this.mousePivot.position.y = this.wheelRadius + Math.abs(Math.sin(this.stepPhase)) * 0.022 * moveFactor;
    if (this.parts.body) {
      this.parts.body.rotation.x = -0.10 * moveFactor;
    }
    if (this.parts.tail) {
      this.parts.tail.rotation.y = Math.sin(worldTime * 6.5) * 0.24;
    }
    if (this.parts.crown && this.parts.crown.visible) {
      this.parts.crown.position.y = 0.68 + Math.sin(worldTime * 3.4) * 0.025;
      this.parts.crown.rotation.y = worldTime * 1.4;
    }
    if (this.parts.aura) {
      const pulse = 1 + Math.sin(worldTime * 4.5) * 0.06 + (isBoosting ? 0.16 : 0);
      this.parts.aura.scale.set(pulse, pulse, 1);
    }
    if (this.parts.boostCone) {
      this.parts.boostCone.visible = isBoosting;
      if (isBoosting) {
        const s = 0.88 + Math.sin(worldTime * 28) * 0.14;
        this.parts.boostCone.scale.set(s, s, 1 + Math.sin(worldTime * 24) * 0.18);
      }
    }

    // 3. 过线后平滑消散 + 贴近主角自动半透明防遮挡
    let opScale = 1.0;
    if (ghostFinished) {
      const overSec = (tMs - endMs) / 1000;
      opScale = Math.max(0, 1 - overSec / 0.85);
    }
    if (playerPos && opScale > 0) {
      const dist = Math.hypot(playerPos.x - x, playerPos.y - y, playerPos.z - z);
      if (dist < 1.25) {
        const nearFactor = 0.34 + 0.66 * Math.max(0, (dist - 0.35) / 0.90);
        opScale *= nearFactor;
      }
    }

    this.root.visible = opScale > 0.02;
    this._setOpacityScale(opScale);

    const deltaSec = playerPos ? this.computeSplitDelta(playerPos.z, elapsedSec) : 0;
    return {
      source: g.source,
      playerName: g.playerName,
      stars: g.stars,
      targetSec: g.elapsedMs / 1000,
      deltaSec,
      ghostFinished
    };
  }
};
