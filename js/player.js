/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 主角模块：精巧巨物比例的瑞士奶酪轮 + Q 版超萌小老鼠
 * 升级亮点：
 * - 奶酪轮半径缩小至 0.38，孔洞改用内凹阴影贴图彻底消除凸起疙瘩
 * - 受伤缺角仅从外圈边缘崩缺局部小块，保留轮顶连续圆弧支撑，小鼠四爪精准贴合绝不悬空
 * - Q 版萌系小老鼠：大头小身、圆脸小圆吻、粉嫩腮红、双高光大眼睛、小眉毛、柔润弹性大圆耳、
 *   TubeGeometry 渐细光滑 S 形长尾、带双飘带的红围巾 + 歪戴迷你快递帽
 * - 相机相对 360° 流畅移动 + 完整机身防穿墙碰撞 + 动态 surface.fallBelowY 坠落判定
 */
window.CheeseCourier.Player = class Player {
  constructor(scene, levelData) {
    this.scene = scene;
    this.level = levelData;

    // 重构后的微小比例尺寸（总站高：轮径 0.76 + Q版小鼠 0.72 = 1.48，远小于 2.25 高老鼠洞）
    this.wheelRadius = 0.38;
    this.wheelWidth = 0.36;
    this.collisionRadius = 0.48; // 完整包住奶酪轮、小鼠身体与耳朵/尾根，杜绝贴墙穿模
    this.totalHeight = 1.48;
    this.maxIntegrity = 3;
    this.fragileMode = false;

    // 物理状态
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; // 朝向角（0 = -Z）
    this.grounded = true;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.currentSurface = null;

    // 加速与受伤状态
    this.boostEnergy = 100;
    this.isBoosting = false;
    this.boostCooldown = 0;
    this.integrity = this.maxIntegrity;
    this.invulnTimer = 0;
    this.trapBoingTimer = 0;
    this.launchAirTimer = 0;

    // 动画状态
    this.wheelSpinX = 0;
    this.stepPhase = 0;
    this.squashScale = new THREE.Vector3(1, 1, 1);
    this.targetSquash = new THREE.Vector3(1, 1, 1);
    this.jumpAnticipation = 0;
    this.steerLean = 0;
    this.earSpring = 0;
    this.earSpringVel = 0;
    this.blinkClock = 0;
    this.nextBlinkAt = 2.6;
    this.blinkElapsed = -1;
    this.doubleBlinkPending = false;
    this.lastAnimTime = 0;

    this.root = new THREE.Group();
    this.wheelPivot = new THREE.Group();
    this.mousePivot = new THREE.Group();
    this.edgeChips = [];
    this.chipCavityDecals = [];
    this.mouseParts = {};
    this.mouseMats = {};
    this.headwearGroups = {};
    this.cheeseMats = {};
    this.cheeseTextureCache = new Map();
    this.cheeseNormalMaps = null;
    this.furBumpTex = null;
    this.activeMouseSkinId = 'classic';
    this.activeCheeseSkinId = 'swiss';

    // 统一定义端面与滚面孔洞几何位置（贴图绘制、法线贴图与 3D 物理顶点凹陷三者 100% 精确对齐！）
    this.sideHoleDefs = [
      { nx: -0.34, nz: -0.30, nr: 0.165, depth: 0.044 },
      { nx: 0.34, nz: -0.24, nr: 0.135, depth: 0.038 },
      { nx: -0.10, nz: 0.35, nr: 0.175, depth: 0.046 },
      { nx: 0.36, nz: 0.28, nr: 0.118, depth: 0.034 },
      { nx: -0.46, nz: 0.15, nr: 0.112, depth: 0.032 },
      { nx: 0.05, nz: -0.46, nr: 0.108, depth: 0.032 },
      { nx: 0.04, nz: -0.03, nr: 0.105, depth: 0.030 }
    ];
    this.rimHoleDefs = [
      { u: 0.09, v: 0.42, ru: 0.046, rv: 0.16, depth: 0.032 },
      { u: 0.24, v: 0.62, ru: 0.040, rv: 0.14, depth: 0.028 },
      { u: 0.39, v: 0.36, ru: 0.050, rv: 0.17, depth: 0.034 },
      { u: 0.54, v: 0.58, ru: 0.042, rv: 0.15, depth: 0.030 },
      { u: 0.69, v: 0.39, ru: 0.048, rv: 0.16, depth: 0.033 },
      { u: 0.84, v: 0.61, ru: 0.042, rv: 0.14, depth: 0.029 },
      { u: 0.95, v: 0.40, ru: 0.038, rv: 0.13, depth: 0.026 }
    ];

    this._buildCheeseWheel();
    this._buildCuteMouse();

    this.root.add(this.wheelPivot);
    this.root.add(this.mousePivot);
    this.scene.add(this.root);
  }

  _heightCanvasToNormalTexture(heightCanvas, strength = 2.6, wrapRepeatS = false) {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals._heightCanvasToNormalTexture.apply(this, arguments);
  }

  _getCheeseNormalMaps() {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals._getCheeseNormalMaps.apply(this, arguments);
  }

  _makeCheeseTextures(palette) {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals._makeCheeseTextures.apply(this, arguments);
  }

  _buildSculptedCheeseCap(radius, fullRadius, yPlane, sideSign) {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals._buildSculptedCheeseCap.apply(this, arguments);
  }

  _buildSculptedRimArc(R, halfW, bevel, yMin, yMax, thetaStart, thetaLen, radialSegs, axialSegs, carveDimples = true) {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals._buildSculptedRimArc.apply(this, arguments);
  }

  _buildCheeseWheel() {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals._buildCheeseWheel.apply(this, arguments);
  }

  _buildTaperedTail(pinkMat) {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildTaperedTail.apply(this, arguments);
  }

  _getFurBumpTexture() {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._getFurBumpTexture.apply(this, arguments);
  }

  _makeSoftBlushTexture() {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._makeSoftBlushTexture.apply(this, arguments);
  }

  _buildSculptedTorsoGeometry() {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildSculptedTorsoGeometry.apply(this, arguments);
  }

  _buildSculptedHeadGeometry() {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildSculptedHeadGeometry.apply(this, arguments);
  }

  _buildCuppedEarGeometry(radius, depthScale, cupDepth) {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildCuppedEarGeometry.apply(this, arguments);
  }

  _buildCurvedRibbonGeometry(width, length) {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildCurvedRibbonGeometry.apply(this, arguments);
  }

  _buildSmoothLeg(x, z, isFront, furMat, pinkMat) {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildSmoothLeg.apply(this, arguments);
  }

  _buildCurvedWhisker(side, yOff, len, droop, mat) {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildCurvedWhisker.apply(this, arguments);
  }

  _buildCuteMouse() {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals._buildCuteMouse.apply(this, arguments);
  }

  applyMouseSkin(skin) {
    // 视觉实现见 MouseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.MouseVisuals.applyMouseSkin.apply(this, arguments);
  }

  applyCheeseSkin(skin) {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals.applyCheeseSkin.apply(this, arguments);
  }

  syncCheeseVisuals() {
    // 视觉实现见 CheeseVisuals 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.CheeseVisuals.syncCheeseVisuals.apply(this, arguments);
  }

  resetTo(spawnPoint, keepIntegrity = false) {
    this.pos.set(spawnPoint.x, spawnPoint.y + this.wheelRadius, spawnPoint.z);
    this.vel.set(0, 0, 0);
    this.yaw = spawnPoint.yaw || 0;
    this.grounded = true;
    this.coyoteTimer = 0.14;
    this.jumpBufferTimer = 0;
    this.currentSurface = null;
    this.boostEnergy = 100;
    this.isBoosting = false;
    this.boostCooldown = 0;
    this.invulnTimer = 0.6;
    this.trapBoingTimer = 0;
    this.launchAirTimer = 0;
    this.wheelSpinX = 0;
    this.stepPhase = 0;
    this.steerLean = 0;
    this.earSpring = 0;
    this.earSpringVel = 0;
    this.squashScale.set(1, 1, 1);
    this.targetSquash.set(1, 1, 1);
    this.jumpAnticipation = 0;
    if (!keepIntegrity) {
      this.integrity = this.maxIntegrity;
    }
    this.syncCheeseVisuals();
    this._syncTransforms(0, 0);
  }

  setFragileMode(enabled) {
    this.fragileMode = !!enabled;
    this.maxIntegrity = this.fragileMode ? 1 : 3;
    if (this.integrity > this.maxIntegrity || this.integrity <= 0) {
      this.integrity = this.maxIntegrity;
    }
    this.syncCheeseVisuals();
  }

  requestJump() {
    this.jumpBufferTimer = 0.14;
  }

  /**
   * 计算给定 (x, z) 下方最高的可行走表面高度与坡度
   */
  sampleSurface(x, z, wheelBottomY) {
    let best = null;
    const stepTolerance = 0.36;

    for (let i = 0; i < this.level.surfaces.length; i++) {
      const s = this.level.surfaces[i];
      if (x < s.xMin - 0.14 || x > s.xMax + 0.14) continue;

      let sy = null;
      let slopeZ = 0;
      if (s.kind === 'flat' || s.kind === 'movingFlat') {
        if (z >= s.zMin - 0.14 && z <= s.zMax + 0.14) {
          sy = s.y;
          slopeZ = 0;
        }
      } else if (s.kind === 'rampZ') {
        const zHigh = Math.max(s.zStart, s.zEnd);
        const zLow = Math.min(s.zStart, s.zEnd);
        if (z >= zLow - 0.14 && z <= zHigh + 0.14) {
          const t = Math.max(0, Math.min(1, (s.zStart - z) / (s.zStart - s.zEnd)));
          sy = s.yStart + (s.yEnd - s.yStart) * t;
          slopeZ = (s.yStart - s.yEnd) / (s.zStart - s.zEnd);
        }
      }

      if (sy !== null && sy <= wheelBottomY + stepTolerance) {
        if (!best || sy > best.y) {
          best = { y: sy, slopeZ, surface: s };
        }
      }
    }
    return best;
  }

  /**
   * 动态计算当前位置对应的安全坠落阈值（完全由 level.surfaces 的 fallBelowY 驱动，彻底告别硬编码！）
   */
  resolveFallLimit(x, z) {
    let matchedSafeFallY = null;
    let matchedMsg = '掉下台面啦！';

    // 1. 优先查找玩家水平投影所覆盖的所有地形（重叠区如桌布底端+地板取更低的安全阈值，绝不误杀！）
    for (let i = 0; i < this.level.surfaces.length; i++) {
      const s = this.level.surfaces[i];
      const isFlat = s.kind === 'flat' || s.kind === 'movingFlat';
      const zLo = isFlat ? s.zMin : Math.min(s.zStart, s.zEnd);
      const zHi = isFlat ? s.zMax : Math.max(s.zStart, s.zEnd);
      if (x >= s.xMin - 0.25 && x <= s.xMax + 0.25 && z >= zLo - 0.25 && z <= zHi + 0.25) {
        if (matchedSafeFallY === null || s.fallBelowY < matchedSafeFallY) {
          matchedSafeFallY = s.fallBelowY;
          matchedMsg = s.failMessage || matchedMsg;
        }
      }
    }
    if (matchedSafeFallY !== null) {
      return { fallBelowY: matchedSafeFallY, failMessage: matchedMsg };
    }

    // 2. 若玩家已飞出所有台面水平范围，则以水平距离最近的地形的 fallBelowY 判定
    let nearest = null;
    let nearestDistSq = Infinity;
    for (let i = 0; i < this.level.surfaces.length; i++) {
      const s = this.level.surfaces[i];
      const isFlat = s.kind === 'flat' || s.kind === 'movingFlat';
      const zLo = isFlat ? s.zMin : Math.min(s.zStart, s.zEnd);
      const zHi = isFlat ? s.zMax : Math.max(s.zStart, s.zEnd);
      const cx = Math.max(s.xMin, Math.min(s.xMax, x));
      const cz = Math.max(zLo, Math.min(zHi, z));
      const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearest = s;
      }
    }
    return {
      fallBelowY: nearest ? nearest.fallBelowY : -1.5,
      failMessage: nearest && nearest.failMessage ? nearest.failMessage : '掉下台面啦！'
    };
  }

  /**
   * 实体墙体硬碰撞分离（完整覆盖奶酪轮外缘 + 小鼠身高与尾巴，绝不穿墙）
   */
  resolveSolidWalls() {
    const rPad = this.collisionRadius;
    const pBottom = this.pos.y - this.wheelRadius;
    const pTop = pBottom + this.totalHeight;

    for (let i = 0; i < this.level.solidWalls.length; i++) {
      const w = this.level.solidWalls[i];
      if (pTop < w.yMin || pBottom > w.yMax) continue;
      if (
        this.pos.x + rPad > w.xMin &&
        this.pos.x - rPad < w.xMax &&
        this.pos.z + rPad > w.zMin &&
        this.pos.z - rPad < w.zMax
      ) {
        const penLeft = Math.abs(this.pos.x + rPad - w.xMin);
        const penRight = Math.abs(w.xMax - (this.pos.x - rPad));
        const penBack = Math.abs(this.pos.z + rPad - w.zMin);
        const penFront = Math.abs(w.zMax - (this.pos.z - rPad));
        const minPen = Math.min(penLeft, penRight, penBack, penFront);
        if (minPen === penLeft) {
          this.pos.x = w.xMin - rPad;
          if (this.vel.x > 0) this.vel.x = 0;
        } else if (minPen === penRight) {
          this.pos.x = w.xMax + rPad;
          if (this.vel.x < 0) this.vel.x = 0;
        } else if (minPen === penBack) {
          this.pos.z = w.zMin - rPad;
          if (this.vel.z > 0) this.vel.z = 0;
        } else {
          this.pos.z = w.zMax + rPad;
          if (this.vel.z < 0) this.vel.z = 0;
        }
      }
    }
  }

  /**
   * 受到障碍撞击：扣血并崩缺边缘奶酪角（注意：硬碰撞推开已在 obstacles.js 独立执行，无敌期也绝不穿模！）
   */
  applyHit(knockX, knockY, knockZ, isMousetrap, effects, audio) {
    if (this.invulnTimer > 0) return 'ignored';

    this.integrity = Math.max(0, this.integrity - 1);
    this.syncCheeseVisuals();
    this.invulnTimer = 1.25;

    this.vel.x = knockX;
    this.vel.y = Math.max(this.vel.y, knockY);
    this.vel.z = knockZ;
    this.grounded = false;
    this.coyoteTimer = 0;
    this.earSpringVel = -7.5;

    if (isMousetrap) {
      this.trapBoingTimer = 0.85;
      audio.playMousetrapBoing();
      effects.addShake(0.28, 0.3);
    } else {
      audio.playHit();
      effects.addShake(0.2, 0.24);
    }

    effects.spawnCheeseChip(this.pos.x, this.pos.y, this.pos.z, knockX, knockZ);
    this.squashScale.set(1.24, 0.72, 1.24);

    return this.integrity <= 0 ? 'destroyed' : 'damaged';
  }

  /**
   * 踩上魔法弹跳银盘：按预设精确抛物线弹射并开启滞空速度保护（松键也不会被空中低速上限砍掉水平速度）
   */
  applyBounceLaunch(vx, vy, vz, airLockTime, effects, audio) {
    this.vel.x = vx;
    this.vel.y = vy;
    this.vel.z = vz;
    this.grounded = false;
    this.currentSurface = null;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.launchAirTimer = Math.max(0.4, airLockTime || 1.0);
    this.squashScale.set(0.8, 1.32, 0.8);
    this.earSpringVel = 9.0;
    if (audio && typeof audio.playBounce === 'function') audio.playBounce();
    else if (audio) audio.playJump();
    if (effects) {
      effects.spawnLandingDust(this.pos.x, this.pos.y - this.wheelRadius, this.pos.z, 10);
      effects.spawnBreadcrumbBurst(this.pos.x, this.pos.y, this.pos.z);
    }
  }

  /**
   * 相机相对 360° 移动与物理更新
   * @param {number} camYaw 当前摄像机水平旋转角
   */
  update(dt, input, camYaw, audio, effects, time) {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.trapBoingTimer > 0) this.trapBoingTimer = Math.max(0, this.trapBoingTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.boostCooldown > 0) this.boostCooldown = Math.max(0, this.boostCooldown - dt);
    if (this.launchAirTimer > 0) this.launchAirTimer = Math.max(0, this.launchAirTimer - dt);

    // 0. 站在悬空移动石桥上时平稳跟随平台位移（先校验仍处于该桥面边界内，杜绝复活/离开后被瞬移）
    if (this.grounded && this.currentSurface && this.currentSurface.kind === 'movingFlat') {
      const ms = this.currentSurface;
      const inBounds =
        this.pos.x >= ms.xMin - 0.35 &&
        this.pos.x <= ms.xMax + 0.35 &&
        this.pos.z >= ms.zMin - 0.35 &&
        this.pos.z <= ms.zMax + 0.35;
      if (inBounds && ms.frameDx) {
        this.pos.x += ms.frameDx;
      }
    }

    // 1. 计算相对当前摄像机水平朝向的目标移动方向（兼容键盘与虚拟摇杆模拟量）
    const keyFwd = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const keyRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const stickFwd = input.moveY || 0;
    const stickRight = input.moveX || 0;

    let fwdIn = keyFwd !== 0 ? keyFwd : stickFwd;
    let rightIn = keyRight !== 0 ? keyRight : stickRight;
    const rawMag = Math.hypot(fwdIn, rightIn);
    const inputMag = Math.min(1, rawMag);
    if (rawMag > 1) {
      fwdIn /= rawMag;
      rightIn /= rawMag;
    }

    const camFwdX = -Math.sin(camYaw);
    const camFwdZ = -Math.cos(camYaw);
    const camRightX = Math.cos(camYaw);
    const camRightZ = -Math.sin(camYaw);

    let moveX = camFwdX * fwdIn + camRightX * rightIn;
    let moveZ = camFwdZ * fwdIn + camRightZ * rightIn;
    const moveLen = Math.hypot(moveX, moveZ);
    const hasMoveInput = moveLen > 0.01;
    if (hasMoveInput) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    // 2. Shift / 触控加速键 短暂加速逻辑（脆皮极限模式：回能 +80%、耗能 -25%、冷却大幅缩短！）
    const boostDrain = this.fragileMode ? 33 : 44;
    const boostRegen = this.fragileMode ? 43 : 24;
    const boostCd = this.fragileMode ? 0.42 : 0.72;
    const wantsBoost = (input.boost || input.touchBoost) && hasMoveInput && this.boostCooldown <= 0 && this.boostEnergy > 8;
    if (wantsBoost) {
      if (!this.isBoosting) audio.playBoost();
      this.isBoosting = true;
      this.boostEnergy = Math.max(0, this.boostEnergy - boostDrain * dt);
      if (this.boostEnergy <= 1) {
        this.isBoosting = false;
        this.boostCooldown = boostCd;
      }
    } else {
      this.isBoosting = false;
      this.boostEnergy = Math.min(100, this.boostEnergy + boostRegen * dt);
    }

    // 3. 自然惯性滚动加速度与转向朝向平滑插值（脆皮极限模式赋予更迅猛的极限极速与提速！）
    const speedScale = this.isBoosting ? 1 : (0.35 + 0.65 * inputMag);
    const accelScale = this.isBoosting ? 1 : (0.55 + 0.45 * inputMag);
    const topBoostSpd = this.fragileMode ? 11.4 : 10.2;
    const topBaseSpd = this.fragileMode ? 7.6 : 6.9;
    const maxSpeed = (this.isBoosting ? topBoostSpd : topBaseSpd) * speedScale;
    const groundAccel = this.fragileMode
      ? (this.isBoosting ? 27.5 : 19.8)
      : (this.isBoosting ? 24.5 : 17.5);
    const airAccel = this.fragileMode ? 10.2 : 9.2;
    const accel = (this.grounded ? groundAccel : airAccel) * accelScale;
    const slopeBonus = (this.currentSurface && this.currentSurface.kind === 'rampZ') ? 2.5 : 0;

    let steerDelta = 0;
    if (hasMoveInput) {
      const targetYaw = Math.atan2(-moveX, -moveZ);
      let dYaw = targetYaw - this.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      steerDelta = Math.max(-1, Math.min(1, dYaw * 1.4));
      this.yaw += dYaw * Math.min(1, dt * (this.grounded ? 11.5 : 7.5));

      this.vel.x += moveX * accel * dt;
      this.vel.z += moveZ * accel * dt;

      // 柔和弯道抓地力（向目标运动方向收敛，保留顺滑滚动惯性而不漂移失控）
      const hSpd = Math.hypot(this.vel.x, this.vel.z);
      if (this.grounded && hSpd > 0.2) {
        const align = Math.min(1, dt * 6.2);
        this.vel.x = this.vel.x * (1 - align) + moveX * hSpd * align;
        this.vel.z = this.vel.z * (1 - align) + moveZ * hSpd * align;
      }
    } else if (this.grounded) {
      // 松手自然滑行惯性阻尼
      const drag = Math.exp(-2.6 * dt);
      this.vel.x *= drag;
      this.vel.z *= drag;
      if (Math.hypot(this.vel.x, this.vel.z) < 0.04) {
        this.vel.x = 0;
        this.vel.z = 0;
      }
    }

    // 限速（弹跳盘滞空保护期内不砍水平弹射速度，允许玩家松键稳稳飞越断桥并微调落点）
    const curSpd = Math.hypot(this.vel.x, this.vel.z);
    const baseCap = maxSpeed + slopeBonus;
    const cap = (!this.grounded && this.launchAirTimer > 0) ? Math.max(baseCap, 11.5) : baseCap;
    if (curSpd > cap) {
      this.vel.x = (this.vel.x / curSpd) * cap;
      this.vel.z = (this.vel.z / curSpd) * cap;
    }

    // 转向微倾动画
    this.steerLean += (steerDelta * 0.24 - this.steerLean) * Math.min(1, dt * 10);

    // 4. 斜坡顺势重力下滑（砧板与桌布滑道自然提速）
    if (this.grounded && this.currentSurface && this.currentSurface.kind === 'rampZ') {
      this.vel.z -= 6.8 * dt;
    }

    // 5. 土狼时间 & 跳跃（按缩小后的轮径校准：起跳高度 ~1.58u，轻松越过 0.84 擀面杖、1.15 方糖、1.75 缝隙）
    if (this.grounded) {
      this.coyoteTimer = 0.15;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vel.y = 8.25;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.squashScale.set(1.22, 0.72, 1.22);
      this.jumpAnticipation = 0.075;
      this.earSpringVel = 7.0;
      audio.playJump();
      effects.spawnLandingDust(this.pos.x, this.pos.y - this.wheelRadius, this.pos.z, 6);
    }

    // 6. 重力与位移积分
    const gravity = 21.0;
    this.vel.y -= gravity * dt;

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.z += this.vel.z * dt;

    // 7. 实心墙体硬碰撞分离
    this.resolveSolidWalls();

    // 8. 地面/斜坡贴合检测
    const wheelBottom = this.pos.y - this.wheelRadius;
    const hit = this.sampleSurface(this.pos.x, this.pos.z, wheelBottom);
    const wasGrounded = this.grounded;

    if (hit && wheelBottom <= hit.y + 0.08 && this.vel.y <= 0.6) {
      const impactVy = Math.abs(this.vel.y);
      this.pos.y = hit.y + this.wheelRadius;
      this.vel.y = 0;
      this.grounded = true;
      this.launchAirTimer = 0;
      this.currentSurface = hit.surface;

      if (!wasGrounded && impactVy > 2.2) {
        this.squashScale.set(1.24, 0.74, 1.24);
        this.earSpringVel = -6.5;
        audio.playLand(impactVy / 8);
        effects.spawnLandingDust(this.pos.x, hit.y, this.pos.z, 8);
      }
    } else {
      this.grounded = false;
      this.currentSurface = null;
    }

    // 9. 奶酪轮朝实际运动方向自转 + 小鼠四爪交替倒腾 + 弹性圆耳
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const signedFwd = this.vel.x * fwdX + this.vel.z * fwdZ;
    const spinDelta = (signedFwd * dt) / this.wheelRadius;
    this.wheelSpinX -= spinDelta;
    this.stepPhase += spinDelta * 2.05;

    // 跳跃挤压拉长
    if (this.jumpAnticipation > 0) {
      this.jumpAnticipation -= dt;
      if (this.jumpAnticipation <= 0 && !this.grounded && this.vel.y > 2.0) {
        this.squashScale.set(0.84, 1.28, 0.84);
      }
    }
    this.squashScale.lerp(this.targetSquash, Math.min(1, dt * 11));

    // 圆耳朵弹性弹簧物理
    const earK = 140;
    const earDamp = 10;
    this.earSpringVel += (-earK * this.earSpring - earDamp * this.earSpringVel) * dt;
    this.earSpring += this.earSpringVel * dt;

    audio.updateRoll(horizSpeed, this.grounded, this.isBoosting);
    this._syncTransforms(time, horizSpeed);

    // 10. 基于当前/最近可行走 surface.fallBelowY 的动态坠落判定（彻底告别硬编码！）
    const fallInfo = this.resolveFallLimit(this.pos.x, this.pos.z);
    const fellOff = (this.pos.y - this.wheelRadius) < fallInfo.fallBelowY;

    return {
      fellOff,
      fallReason: fallInfo.failMessage,
      speed: horizSpeed,
      hasMoveInput
    };
  }

  _syncTransforms(time, horizSpeed = 0) {
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;

    // 奶酪轮绕局部横轴真实滚动
    this.wheelPivot.rotation.x = this.wheelSpinX;

    // 无敌闪烁提示
    const blinkVisible = this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 16) % 2 === 0;
    this.root.visible = blinkVisible;

    const mp = this.mouseParts;
    mp.bodyRoot.scale.copy(this.squashScale);

    const moveFactor = Math.min(1, horizSpeed / 3.0);
    const swing = Math.sin(this.stepPhase) * 0.72 * moveFactor;
    const tinyStepBob = Math.abs(Math.cos(this.stepPhase)) * 0.018 * moveFactor;

    if (this.trapBoingTimer > 0) {
      this.mousePivot.position.y = this.wheelRadius + 0.09 + Math.sin(this.trapBoingTimer * 15) * 0.12;
      mp.bodyRoot.rotation.x = Math.sin(this.trapBoingTimer * 18) * 0.5;
      mp.bodyRoot.rotation.z = Math.cos(this.trapBoingTimer * 15) * 0.42;
      mp.dizzyGroup.visible = true;
      mp.dizzyGroup.rotation.y = time * 8.5;
    } else {
      mp.dizzyGroup.visible = false;
      this.mousePivot.position.y = this.wheelRadius + tinyStepBob;
      mp.bodyRoot.rotation.z = this.steerLean;
      mp.bodyRoot.rotation.x = this.grounded
        ? -moveFactor * 0.12
        : Math.max(-0.24, Math.min(0.28, -this.vel.y * 0.032));
    }

    // 1. 柔和呼吸起伏（胸腹微涨微落，瞬间充满生命感！）
    const breath = Math.sin(time * 2.6);
    if (mp.torsoGroup) {
      mp.torsoGroup.scale.set(1 + breath * 0.022, 1 + breath * 0.015, 1 + breath * 0.022);
    }

    // 2. 四只粉嫩三趾小爪子椭圆步态交替倒腾踩球（带柔和抬爪弧线！）
    const liftA = Math.max(0, Math.cos(this.stepPhase)) * 0.016 * moveFactor;
    const liftB = Math.max(0, -Math.cos(this.stepPhase)) * 0.016 * moveFactor;
    mp.legFL.pivot.rotation.x = swing;
    mp.legFL.pivot.position.y = mp.legFL.baseY + liftA;
    mp.legBR.pivot.rotation.x = swing * 1.05;
    mp.legBR.pivot.position.y = mp.legBR.baseY + liftA;
    mp.legFR.pivot.rotation.x = -swing;
    mp.legFR.pivot.position.y = mp.legFR.baseY + liftB;
    mp.legBL.pivot.rotation.x = -swing * 1.05;
    mp.legBL.pivot.position.y = mp.legBL.baseY + liftB;

    // 3. 头部自然歪头/点头 + 粉红小鼻头嗅闻抽动 + 灵动小眉毛
    const idleTilt = (1 - moveFactor) * Math.sin(time * 1.45) * 0.065;
    mp.head.position.y = 0.43 + breath * 0.004;
    mp.head.rotation.y = this.steerLean * 0.65 + (1 - moveFactor) * Math.sin(time * 0.95) * 0.08;
    mp.head.rotation.z = idleTilt - this.steerLean * 0.22;
    mp.head.rotation.x = Math.sin(time * 2.8) * 0.032 + moveFactor * 0.04;

    if (mp.nosePivot) {
      // 每隔 ~2.2 秒快速嗅闻 2~3 下，超生动！
      const sniffCycle = time % 2.4;
      const sniffEnv = sniffCycle < 0.48 ? Math.sin((sniffCycle / 0.48) * Math.PI) : 0;
      const sniffWiggle = Math.sin(time * 36) * sniffEnv;
      mp.nosePivot.position.y = -0.025 + sniffWiggle * 0.0045;
      mp.nosePivot.rotation.x = sniffWiggle * 0.16;
    }

    // 4. 自然定时眨眼（含偶发可爱连眨两次，撞晕时微眯眼）
    const animDt = Math.max(0, Math.min(0.05, time - this.lastAnimTime));
    this.lastAnimTime = time;
    let blinkClose = 0;
    if (this.trapBoingTimer > 0) {
      blinkClose = 0.65;
    } else if (animDt > 0) {
      this.blinkClock += animDt;
      if (this.blinkElapsed >= 0) {
        this.blinkElapsed += animDt;
        const blinkDur = 0.14;
        if (this.blinkElapsed >= blinkDur) {
          this.blinkElapsed = -1;
          if (this.doubleBlinkPending) {
            this.doubleBlinkPending = false;
            this.nextBlinkAt = this.blinkClock + 0.11;
          } else {
            this.nextBlinkAt = this.blinkClock + 2.5 + Math.abs(Math.sin(time * 1.7)) * 2.2;
          }
        } else {
          blinkClose = Math.sin((this.blinkElapsed / blinkDur) * Math.PI);
        }
      } else if (this.blinkClock >= this.nextBlinkAt) {
        this.blinkElapsed = 0;
        this.doubleBlinkPending = Math.sin(time * 3.1) > 0.55;
      }
    }
    if (mp.eyelids) {
      const lidRot = 1.22 - blinkClose * 1.80;
      for (let i = 0; i < mp.eyelids.length; i++) {
        mp.eyelids[i].rotation.x = lidRot;
      }
    }

    const browLift = !this.grounded ? 0.015 : moveFactor * 0.006 + Math.max(0, breath) * 0.003;
    mp.brows.forEach((b) => {
      b.mesh.position.y = 0.098 + browLift;
    });

    // 柔润圆耳朵弹性轻抖（奔跑节奏 + 跳跃落地弹簧）
    const earRunJiggle = Math.sin(this.stepPhase * 2) * 0.07 * moveFactor;
    mp.ears.forEach((e) => {
      e.pivot.rotation.z = e.baseRotZ + e.side * (this.earSpring * 0.18 + earRunJiggle);
      e.pivot.rotation.x = -moveFactor * 0.14 - Math.max(-0.2, Math.min(0.2, this.vel.y * 0.025));
    });

    // 红围巾两条飘带随速度向后飘动翻飞
    const flutterA = Math.sin(time * (6 + moveFactor * 11)) * (0.08 + moveFactor * 0.22);
    const flutterB = Math.cos(time * (7.5 + moveFactor * 12)) * (0.08 + moveFactor * 0.2);
    mp.ribbonA.rotation.x = 0.22 + moveFactor * 0.35 + flutterA * 0.5;
    mp.ribbonA.rotation.y = flutterA - this.steerLean * 0.8;
    mp.ribbonB.rotation.x = 0.16 + moveFactor * 0.3 + flutterB * 0.5;
    mp.ribbonB.rotation.y = flutterB - this.steerLean * 0.7;

    // 光滑渐细 S 形尾巴轻盈摆动
    const tailWag = Math.sin(time * (3.8 + moveFactor * 7.5)) * (0.18 + moveFactor * 0.24);
    mp.tailPivot.rotation.y = tailWag - this.steerLean * 1.0;
    mp.tailPivot.rotation.x = Math.sin(this.stepPhase) * 0.06 * moveFactor;
  }

  /**
   * 皮肤衣橱实时动作预览：支持待机 / 奔跑 / 加速冲刺 / 原地跳跃 / 撞缺晕星演示，不污染正式局内物理
   */
  updateWardrobePreview(dt, time, preview, audio, effects) {
    const baseY = this.level.spawn.y + this.wheelRadius;
    const mode = (preview && preview.mode) || 'idle';
    const isBoost = mode === 'boost';
    const isRun = mode === 'run' || isBoost;

    this.invulnTimer = 0; // 预览时不闪烁，完整展示皮肤细节
    this.isBoosting = isBoost;
    if (this.trapBoingTimer > 0) {
      this.trapBoingTimer = Math.max(0, this.trapBoingTimer - dt);
    }

    // 1. 滚轮速度与小爪奔跑节奏
    const simSpeed = isBoost ? 9.6 : (isRun ? 6.2 : 1.05);
    const spinRate = simSpeed / this.wheelRadius;
    this.wheelSpinX -= spinRate * dt;
    this.stepPhase += spinRate * 2.05 * dt;

    // 2. 轻微律动侧倾（奔跑/冲刺更有活力）
    const targetLean = isRun ? Math.sin(time * (isBoost ? 5.2 : 3.2)) * (isBoost ? 0.16 : 0.1) : 0;
    this.steerLean += (targetLean - this.steerLean) * Math.min(1, dt * 9);

    // 3. 原地跳跃抛物线模拟
    if (!this.grounded || this.vel.y > 0) {
      this.vel.y -= 21.0 * dt;
      this.pos.y += this.vel.y * dt;
      if (this.pos.y <= baseY) {
        const impactVy = Math.abs(this.vel.y);
        this.pos.y = baseY;
        this.vel.y = 0;
        this.grounded = true;
        if (impactVy > 2.2) {
          this.squashScale.set(1.24, 0.74, 1.24);
          this.earSpringVel = -6.5;
          if (audio) audio.playLand(impactVy / 8);
          if (effects) effects.spawnLandingDust(this.pos.x, this.level.spawn.y, this.pos.z, 7);
        }
      }
    } else {
      this.pos.y = baseY;
      this.vel.y = 0;
    }

    // 4. 挤压拉长与圆耳弹性弹簧
    if (this.jumpAnticipation > 0) {
      this.jumpAnticipation -= dt;
      if (this.jumpAnticipation <= 0 && !this.grounded && this.vel.y > 2.0) {
        this.squashScale.set(0.84, 1.28, 0.84);
      }
    }
    this.squashScale.lerp(this.targetSquash, Math.min(1, dt * 11));

    const earK = 140;
    const earDamp = 10;
    this.earSpringVel += (-earK * this.earSpring - earDamp * this.earSpringVel) * dt;
    this.earSpring += this.earSpringVel * dt;

    // 5. 冲刺预览周期扬尘与星光粒子
    if (isBoost && this.grounded && effects && preview) {
      preview.vfxTimer = (preview.vfxTimer || 0) + dt;
      if (preview.vfxTimer >= 0.24) {
        preview.vfxTimer = 0;
        effects.spawnLandingDust(this.pos.x, this.level.spawn.y, this.pos.z + 0.28, 4);
      }
    }

    this._syncTransforms(time, simSpeed);
  }

  /**
   * 衣橱一键试看跳跃动作
   */
  triggerPreviewJump(audio, effects) {
    this.vel.y = 7.6;
    this.grounded = false;
    this.squashScale.set(1.22, 0.72, 1.22);
    this.jumpAnticipation = 0.07;
    this.earSpringVel = 7.2;
    if (audio) audio.playJump();
    if (effects) effects.spawnLandingDust(this.pos.x, this.level.spawn.y, this.pos.z, 6);
  }

  /**
   * 衣橱一键试看奶酪崩缺碎块与晕星反应（3 -> 2 -> 1 -> 满血循环）
   */
  triggerPreviewChip(audio, effects) {
    if (this.integrity > 1) {
      this.integrity -= 1;
      this.syncCheeseVisuals();
      this.trapBoingTimer = 0.72;
      this.earSpringVel = -7.5;
      this.squashScale.set(1.24, 0.72, 1.24);
      if (audio) audio.playMousetrapBoing();
      if (effects) {
        effects.spawnCheeseChip(this.pos.x, this.pos.y, this.pos.z, 2.2, 1.4);
      }
      return this.integrity;
    }
    // 缺到 1 格后再点一次：闪光修复回满血完整奶酪！
    this.integrity = this.maxIntegrity;
    this.trapBoingTimer = 0;
    this.syncCheeseVisuals();
    this.squashScale.set(0.88, 1.18, 0.88);
    if (audio) audio.playCheckpoint();
    if (effects) {
      effects.spawnBreadcrumbBurst(this.pos.x, this.pos.y + 0.45, this.pos.z);
    }
    return this.integrity;
  }
};
