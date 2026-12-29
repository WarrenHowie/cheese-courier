/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 障碍物、硬碰撞推开、面包屑与检查点模块
 * 升级亮点：
 * - 所有厨具障碍按“巨人厨房”尺度全面放大（调料瓶高 1.85、面包机高 1.48、茶杯高 1.32、巨型方糖堆、大擀面杖、大扫地机）
 * - 摆动捕鼠夹双吊绳直连天花板木梁（y=10.2）带黄铜挂环，不再半空截断
 * - 所有障碍（含灶台铜锅、水槽水龙头）均具备实体硬碰撞位置推开（Push-out），即使在 1.25s 无敌期内也绝不允许穿进物体内部！
 */
window.CheeseCourier.ObstacleManager = class ObstacleManager {
  constructor(scene, levelData, options = {}) {
    this.scene = scene;
    this.level = levelData;
    this.mobile = !!options.mobile;
    this.obstacles = [];
    this.breadcrumbs = [];
    this.checkpoints = [];
    this.steamPuffs = [];

    this._buildObstacles();
    this._buildBreadcrumbs();
    this._buildCheckpoints();
    if (this.mobile) {
      this._optimizeForMobile();
    }
  }

  _optimizeForMobile() {
    const converted = new Map();
    const toLambert = (mat) => {
      if (!mat || !mat.isMeshStandardMaterial || mat.metalness >= 0.5) return mat;
      if (converted.has(mat)) return converted.get(mat);
      const lambert = new THREE.MeshLambertMaterial({
        color: mat.color.clone(),
        map: mat.map || null,
        emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: mat.emissiveIntensity,
        transparent: mat.transparent,
        opacity: mat.opacity,
        side: mat.side,
        depthWrite: mat.depthWrite
      });
      converted.set(mat, lambert);
      mat.dispose();
      return lambert;
    };

    const convertTree = (root, disableShadow = false) => {
      if (!root) return;
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        if (disableShadow) obj.castShadow = false;
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(toLambert);
        } else {
          obj.material = toLambert(obj.material);
        }
      });
    };

    this.obstacles.forEach((o) => convertTree(o.group || o.pivot, false));
    this.breadcrumbs.forEach((b) => convertTree(b.group, true));
    this.checkpoints.forEach((cp) => convertTree(cp.group, true));
  }

  _buildObstacles() {
    const castleObs = window.CheeseCourier.CastleObstacles;
    this.level.obstacles.forEach((cfg) => {
      if (cfg.type === 'staticCylinder') this._createStaticCylinder(cfg);
      else if (cfg.type === 'rollingPin') this._createRollingPin(cfg);
      else if (cfg.type === 'toaster') this._createToaster(cfg);
      else if (cfg.type === 'spiceBottle') this._createSpiceBottle(cfg);
      else if (cfg.type === 'knifeForkGap') this._createKnifeForkGap(cfg);
      else if (cfg.type === 'teacup') this._createTeacup(cfg);
      else if (cfg.type === 'sugarStack') this._createSugarStack(cfg);
      else if (cfg.type === 'mousetrap') this._createMousetrap(cfg);
      else if (cfg.type === 'robotVacuum') this._createRobotVacuum(cfg);
      else if (castleObs && cfg.type === 'flameVent') castleObs.createFlameVent.call(this, cfg);
      else if (castleObs && cfg.type === 'castlePendulum') castleObs.createCastlePendulum.call(this, cfg);
      else if (castleObs && cfg.type === 'bouncePad') castleObs.createBouncePad.call(this, cfg);
      else if (castleObs && cfg.type === 'wineGoblet') castleObs.createWineGoblet.call(this, cfg);
      else if (castleObs && cfg.type === 'candelabra') castleObs.createCandelabra.call(this, cfg);
      else if (castleObs && cfg.type === 'cakeTower') castleObs.createCakeTower.call(this, cfg);
      else if (castleObs && cfg.type === 'patrolKnight') castleObs.createPatrolKnight.call(this, cfg);
      else if (castleObs && cfg.type === 'rollingBarrel') castleObs.createRollingBarrel.call(this, cfg);
    });
  }

  _createStaticCylinder(cfg) {
    // 灶台铜锅与水槽水龙头的视觉已由 scene.js 绘制，此处注册纯硬碰撞推开体
    this.obstacles.push({
      cfg,
      type: 'staticCylinder',
      radius: cfg.radius,
      height: cfg.height,
      damages: !!cfg.damages
    });
  }

  _createRollingPin(cfg) {
    const g = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: 0.65 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xc94f3d, roughness: 0.55 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xb88449, roughness: 0.7 });

    const rollPivot = new THREE.Group();
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.radius, cfg.radius, cfg.length, 14),
      woodMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    rollPivot.add(barrel);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, cfg.length * 0.96), stripeMat);
      rib.position.set(Math.cos(a) * (cfg.radius - 0.015), Math.sin(a) * (cfg.radius - 0.015), 0);
      rollPivot.add(rib);
    }

    [-1, 1].forEach((dir) => {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.56, 8), handleMat);
      h.rotation.x = Math.PI / 2;
      h.position.z = dir * (cfg.length / 2 + 0.27);
      h.castShadow = true;
      rollPivot.add(h);
    });

    g.add(rollPivot);
    g.position.set(cfg.xCenter, cfg.y + cfg.radius, cfg.z);
    this.scene.add(g);

    this.obstacles.push({
      cfg,
      type: 'rollingPin',
      group: g,
      rollPivot,
      prevX: cfg.xCenter
    });
  }

  _createToaster(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);

    const w = (cfg.halfX || 0.96) * 2;
    const d = (cfg.halfZ || 0.66) * 2;
    const h = cfg.bodyHeight || 1.48;

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xeadbc5, roughness: 0.32, metalness: 0.2 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 0.8, roughness: 0.2 });
    const slotMat = new THREE.MeshBasicMaterial({ color: 0x3b1a10 });
    const toastMat = new THREE.MeshStandardMaterial({ color: 0xd89242, roughness: 0.85 });
    const crustMat = new THREE.MeshStandardMaterial({ color: 0x8e5220, roughness: 0.9 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.14, d), bodyMat);
    body.position.y = (h - 0.14) / 2 + 0.12;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.16, d + 0.1), chromeMat);
    base.position.y = 0.08;
    g.add(base);

    [-w * 0.2, w * 0.2].forEach((sx) => {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, d * 0.74), slotMat);
      slot.position.set(sx, h - 0.01, 0);
      g.add(slot);
    });

    const lever = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.12, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xd6483b })
    );
    lever.position.set(-w / 2 - 0.08, h * 0.56, 0);
    g.add(lever);

    // 两片巨型弹起吐司
    const toastGroup = new THREE.Group();
    [-w * 0.2, w * 0.2].forEach((tx) => {
      const slice = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.98, d * 0.66), toastMat);
      slice.castShadow = true;
      const crust = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.04, d * 0.7), crustMat);
      crust.scale.set(0.92, 1, 1);
      const wrap = new THREE.Group();
      wrap.add(crust);
      wrap.add(slice);
      wrap.position.set(tx, h * 0.68, 0);
      toastGroup.add(wrap);
    });
    g.add(toastGroup);

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'toaster',
      group: g,
      body,
      toastGroup,
      lever,
      halfX: w / 2,
      halfZ: d / 2,
      bodyHeight: h,
      popY: 0
    });
  }

  _createSpiceBottle(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);

    const R = cfg.radius || 0.46;
    const H = cfg.height || 1.85;

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xeaf4f8,
      transparent: true,
      opacity: 0.44,
      roughness: 0.16
    });
    const spiceMat = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.8 });
    const corkMat = new THREE.MeshStandardMaterial({ color: 0xb6814c, roughness: 0.85 });
    const labelMat = new THREE.MeshStandardMaterial({ color: 0xfbf2dc, roughness: 0.9 });

    const spice = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.84, R * 0.84, H * 0.64, 12), spiceMat);
    spice.position.y = H * 0.34;
    spice.castShadow = true;
    g.add(spice);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H * 0.78, 12), glassMat);
    glass.position.y = H * 0.4;
    g.add(glass);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.68, R * 0.88, H * 0.12, 10), glassMat);
    neck.position.y = H * 0.84;
    g.add(neck);

    const label = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.012, R + 0.012, H * 0.25, 12), labelMat);
    label.position.y = H * 0.43;
    g.add(label);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.62, R * 0.66, H * 0.16, 10), corkMat);
    cap.position.y = H * 0.94;
    cap.castShadow = true;
    g.add(cap);

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'spiceBottle',
      group: g,
      radius: R,
      height: H,
      wobble: 0
    });
  }

  _createKnifeForkGap(cfg) {
    const g = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd5dde4, metalness: 0.85, roughness: 0.2 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.7 });
    const zMid = (cfg.zStart + cfg.zEnd) / 2;

    const knife = new THREE.Group();
    knife.position.set(cfg.xCenter - 0.95, cfg.y - 0.34, zMid);
    knife.rotation.y = 0.14;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 2.2), steelMat);
    blade.position.z = -0.35;
    knife.add(blade);
    const kHandle = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 1.15), woodMat);
    kHandle.position.z = 1.12;
    knife.add(kHandle);
    g.add(knife);

    const fork = new THREE.Group();
    fork.position.set(cfg.xCenter + 0.95, cfg.y - 0.34, zMid);
    fork.rotation.y = -0.14;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 2.2), steelMat);
    stem.position.z = 0.38;
    fork.add(stem);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.22), steelMat);
    neck.position.z = -0.72;
    fork.add(neck);
    [-0.22, -0.075, 0.075, 0.22].forEach((tx) => {
      const tine = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.05, 0.78), steelMat);
      tine.position.set(tx, 0, -1.12);
      fork.add(tine);
    });
    g.add(fork);

    // 起跳边缘醒目提示条
    const warnMat = new THREE.MeshStandardMaterial({ color: 0xe6a629, roughness: 0.5 });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.04, 0.16), warnMat);
    strip.position.set(cfg.xCenter, cfg.y + 0.16, cfg.zStart + 0.08);
    g.add(strip);

    this.scene.add(g);
  }

  _createTeacup(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);

    const R = cfg.radius || 0.88;
    const H = cfg.height || 1.32;

    const cupMat = new THREE.MeshStandardMaterial({ color: cfg.color || 0x8ec5d6, roughness: 0.26 });
    const teaMat = new THREE.MeshStandardMaterial({ color: 0x7b431c, roughness: 0.2 });

    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.18, R * 0.92, 0.14, 16), cupMat);
    saucer.position.y = 0.07;
    saucer.receiveShadow = true;
    saucer.castShadow = true;
    g.add(saucer);

    const cup = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.86, R * 0.62, H - 0.14, 14), cupMat);
    cup.position.y = (H - 0.14) / 2 + 0.1;
    cup.castShadow = true;
    cup.receiveShadow = true;
    g.add(cup);

    const tea = new THREE.Mesh(new THREE.CircleGeometry(R * 0.78, 14), teaMat);
    tea.rotation.x = -Math.PI / 2;
    tea.position.y = H - 0.02;
    g.add(tea);

    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.075, 6, 12, Math.PI * 1.4), cupMat);
    ear.position.set(R * 0.84, H * 0.56, 0);
    ear.rotation.z = -Math.PI * 0.7;
    g.add(ear);

    const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.24 });
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 5), steamMat);
      puff.position.set(cfg.x + (i - 1) * 0.18, cfg.y + H + 0.2 + i * 0.35, cfg.z);
      this.scene.add(puff);
      this.steamPuffs.push({ mesh: puff, baseX: cfg.x, baseY: cfg.y + H + 0.15, baseZ: cfg.z, phase: i * 2.1 });
    }

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'teacup',
      group: g,
      radius: R,
      height: H
    });
  }

  _createSugarStack(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);
    const sugarMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.88 });

    // 巨型方糖堆（每块边长 0.56，两层高 1.12！）
    const s = 0.56;
    const cubes = [
      [-0.32, s / 2, -0.3, 0.08],
      [0.32, s / 2, -0.28, -0.06],
      [-0.3, s / 2, 0.32, -0.05],
      [0.32, s / 2, 0.3, 0.1],
      [0.0, s * 1.48, 0.0, 0.22]
    ];
    cubes.forEach(([cx, cy, cz, ry]) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), sugarMat);
      c.position.set(cx, cy, cz);
      c.rotation.y = ry;
      c.castShadow = true;
      c.receiveShadow = true;
      g.add(c);
    });

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'sugarStack',
      group: g,
      radius: cfg.radius || 0.78,
      height: cfg.height || 1.15
    });
  }

  /**
   * 两根吊绳直连天花板横梁的巨型摆动弹簧捕鼠夹（绝不半空截断，无血腥，只把小鼠卡通弹飞！）
   */
  _createMousetrap(cfg) {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.pivotX, cfg.pivotY, cfg.z);

    const armLen = cfg.pivotY - cfg.baseY;
    const cordMat = new THREE.MeshStandardMaterial({ color: 0xd9c7a3, roughness: 0.8 });
    const hookMat = new THREE.MeshStandardMaterial({ color: 0xe6b655, metalness: 0.65, roughness: 0.3 });

    // 天花板横梁上的黄铜挂环 + 两根直达天花板横梁的完整长吊绳
    [-0.64, 0.64].forEach((ox) => {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 6, 10), hookMat);
      hook.position.set(ox, 0.02, 0);
      pivot.add(hook);

      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, armLen + 0.12, 6), cordMat);
      rope.position.set(ox, -armLen / 2 + 0.04, 0);
      pivot.add(rope);
    });

    const w = (cfg.halfX || 1.02) * 2;
    const d = (cfg.halfZ || 0.62) * 2;

    const trapBody = new THREE.Group();
    trapBody.position.set(0, -armLen, 0);

    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.24, d),
      new THREE.MeshStandardMaterial({ color: 0xc28a4e, roughness: 0.7 })
    );
    plank.castShadow = true;
    trapBody.add(plank);

    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd9483b, roughness: 0.5 });
    [-w * 0.4, w * 0.4].forEach((sx) => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.25, d + 0.01), stripeMat);
      st.position.x = sx;
      trapBody.add(st);
    });

    const wirePivot = new THREE.Group();
    wirePivot.position.set(0, 0.14, 0);
    const wire = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.06, 6, 14, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 })
    );
    wirePivot.add(wire);
    trapBody.add(wirePivot);

    const bait = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.24, 4),
      new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5 })
    );
    bait.position.set(0, 0.22, 0);
    trapBody.add(bait);

    pivot.add(trapBody);
    this.scene.add(pivot);

    // 桌面同步投影警示圈（紧贴新餐桌 y=1.8）
    const warnDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.02, 16),
      new THREE.MeshBasicMaterial({ color: 0xd9483b, transparent: true, opacity: 0.28 })
    );
    warnDisc.rotation.x = -Math.PI / 2;
    warnDisc.position.set(cfg.pivotX, 1.835, cfg.z);
    this.scene.add(warnDisc);

    this.obstacles.push({
      cfg,
      type: 'mousetrap',
      pivot,
      trapBody,
      wirePivot,
      warnDisc,
      armLen,
      halfX: w / 2,
      halfZ: d / 2,
      snapTimer: 0,
      worldPos: new THREE.Vector3(cfg.pivotX, cfg.baseY, cfg.z)
    });
  }

  _createRobotVacuum(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.xCenter, cfg.y, cfg.z);

    const shellMat = new THREE.MeshStandardMaterial({ color: 0x38424d, roughness: 0.32, metalness: 0.35 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x4de6d2 });
    const brushMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(cfg.radius, cfg.radius * 1.03, cfg.height, 18), shellMat);
    disc.position.y = cfg.height / 2 + 0.05;
    disc.castShadow = true;
    disc.receiveShadow = true;
    g.add(disc);

    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius * 0.48, 0.05, 6, 18), ringMat);
    ledRing.rotation.x = Math.PI / 2;
    ledRing.position.y = cfg.height + 0.055;
    g.add(ledRing);

    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.14, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xffb347 })
    );
    bumper.position.set(0, cfg.height * 0.58, cfg.radius * 0.92);
    g.add(bumper);

    const brushes = [];
    [-0.95, 0.95].forEach((bx) => {
      const bp = new THREE.Group();
      bp.position.set(bx, 0.1, 0.72);
      for (let i = 0; i < 3; i++) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.035, 0.045), brushMat);
        arm.rotation.y = (i / 3) * Math.PI;
        bp.add(arm);
      }
      g.add(bp);
      brushes.push(bp);
    });

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'robotVacuum',
      group: g,
      brushes,
      prevX: cfg.xCenter
    });
  }

  _buildBreadcrumbs() {
    const castleObs = window.CheeseCourier.CastleObstacles;
    const crumbGeo = new THREE.DodecahedronGeometry(0.19, 0);
    const crumbMat = new THREE.MeshStandardMaterial({
      color: 0xf6bf54,
      emissive: 0x6b3d05,
      emissiveIntensity: 0.38,
      roughness: 0.52
    });
    const haloGeo = new THREE.RingGeometry(0.22, 0.29, 12);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffe896,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });

    this.level.breadcrumbs.forEach((b, idx) => {
      if (b.food && castleObs) {
        const built = castleObs.buildFoodCollectible.call(this, b);
        this.breadcrumbs.push({
          base: b,
          group: built.group,
          mesh: built.mesh,
          collected: false,
          phase: idx * 0.55
        });
        return;
      }

      const g = new THREE.Group();
      g.position.set(b.x, b.y, b.z);
      const mesh = new THREE.Mesh(crumbGeo, crumbMat);
      mesh.scale.set(1.15, 0.82, 0.95);
      mesh.castShadow = true;
      g.add(mesh);

      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.15;
      g.add(halo);

      this.scene.add(g);
      this.breadcrumbs.push({
        base: b,
        group: g,
        mesh,
        collected: false,
        phase: idx * 0.55
      });
    });
  }

  _buildCheckpoints() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xdec191, roughness: 0.7 });
    this.level.checkpoints.forEach((cp) => {
      const g = new THREE.Group();
      g.position.set(cp.x + 1.65, cp.y, cp.z);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.85, 8), poleMat);
      pole.position.y = 0.92;
      pole.castShadow = true;
      g.add(pole);

      const flagMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        emissive: 0x1e293b,
        emissiveIntensity: 0.25,
        roughness: 0.5,
        side: THREE.DoubleSide
      });
      const flagShape = new THREE.Shape();
      flagShape.moveTo(0, 0);
      flagShape.lineTo(0.82, -0.22);
      flagShape.lineTo(0, -0.46);
      flagShape.closePath();
      const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), flagMat);
      flag.position.set(0.04, 1.8, 0);
      g.add(flag);

      const padMat = new THREE.MeshBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide
      });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.58), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(-1.65, 0.03, 0);
      g.add(pad);

      this.scene.add(g);
      this.checkpoints.push({
        cfg: cp,
        group: g,
        flag,
        flagMat,
        padMat,
        activated: false
      });
    });
  }

  resetAll() {
    this.breadcrumbs.forEach((b) => {
      b.collected = false;
      b.group.visible = true;
    });
    this.checkpoints.forEach((cp) => {
      cp.activated = false;
      cp.flagMat.color.setHex(0x94a3b8);
      cp.flagMat.emissive.setHex(0x1e293b);
      cp.padMat.color.setHex(0x93c5fd);
    });
    this.obstacles.forEach((o) => {
      if (o.wobble) o.wobble = 0;
      if (o.snapTimer) o.snapTimer = 0;
      if (o.cooldown) o.cooldown = 0;
      if (o.springAnim) o.springAnim = 0;
    });
  }

  /**
   * 实体圆柱体硬碰撞位置推开（不受无敌期影响，绝不穿进物体内部！）
   */
  _pushOutCylinder(player, cx, cz, obsRadius, baseY, topY) {
    const pBottom = player.pos.y - player.wheelRadius;
    const pTop = pBottom + player.totalHeight;
    if (pBottom >= topY - 0.05 || pTop <= baseY + 0.05) return null;

    const dx = player.pos.x - cx;
    const dz = player.pos.z - cz;
    const dist = Math.hypot(dx, dz);
    const minDist = obsRadius + player.collisionRadius;
    if (dist >= minDist) return null;

    const nx = dist > 0.0001 ? dx / dist : 0;
    const nz = dist > 0.0001 ? dz / dist : 1;
    const push = minDist - dist + 0.015;
    player.pos.x += nx * push;
    player.pos.z += nz * push;

    // 消除指向障碍物内部的法向速度分量（平滑切向滑开，绝不插进去）
    const vn = player.vel.x * nx + player.vel.z * nz;
    if (vn < 0) {
      player.vel.x -= nx * vn * 1.15;
      player.vel.z -= nz * vn * 1.15;
    }
    return { nx, nz };
  }

  /**
   * 实体长方体（AABB）硬碰撞位置推开（不受无敌期影响，绝不穿模！）
   */
  _pushOutBox(player, cx, cz, halfX, halfZ, baseY, topY) {
    const pBottom = player.pos.y - player.wheelRadius;
    const pTop = pBottom + player.totalHeight;
    if (pBottom >= topY - 0.05 || pTop <= baseY + 0.05) return null;

    const closestX = Math.max(cx - halfX, Math.min(cx + halfX, player.pos.x));
    const closestZ = Math.max(cz - halfZ, Math.min(cz + halfZ, player.pos.z));
    const dx = player.pos.x - closestX;
    const dz = player.pos.z - closestZ;
    const dist = Math.hypot(dx, dz);
    const pr = player.collisionRadius;

    if (dist >= pr) return null;

    let nx = 0;
    let nz = 1;
    let push = 0;
    if (dist > 0.0001) {
      nx = dx / dist;
      nz = dz / dist;
      push = pr - dist + 0.015;
    } else {
      // 玩家圆心落在盒内时，朝最近盒面瞬间推出
      const penX = halfX - Math.abs(player.pos.x - cx);
      const penZ = halfZ - Math.abs(player.pos.z - cz);
      if (penX < penZ) {
        nx = player.pos.x >= cx ? 1 : -1;
        nz = 0;
        push = penX + pr + 0.02;
      } else {
        nx = 0;
        nz = player.pos.z >= cz ? 1 : -1;
        push = penZ + pr + 0.02;
      }
    }

    player.pos.x += nx * push;
    player.pos.z += nz * push;

    const vn = player.vel.x * nx + player.vel.z * nz;
    if (vn < 0) {
      player.vel.x -= nx * vn * 1.15;
      player.vel.z -= nz * vn * 1.15;
    }
    return { nx, nz };
  }

  /**
   * 更新动态障碍物、硬碰撞推开、面包屑与检查点
   */
  update(dt, time, player, effects, audio, isDummy = false) {
    let hitResult = null;
    let crumbCollected = false;
    let royalFoodCollected = false;
    let checkpointReached = null;
    let anyPushOut = false;
    const castleObs = window.CheeseCourier.CastleObstacles;

    // 1. 热茶蒸汽动画
    for (let i = 0; i < this.steamPuffs.length; i++) {
      const sp = this.steamPuffs[i];
      const cyc = (time * 0.55 + sp.phase) % 1;
      sp.mesh.position.y = sp.baseY + cyc * 1.4;
      sp.mesh.position.x = sp.baseX + Math.sin(time * 2 + sp.phase) * 0.18;
      sp.mesh.scale.setScalar(0.6 + cyc * 1.15);
    }

    // 2. 更新障碍物并执行硬碰撞推开 + 伤害判定
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      const c = o.cfg;

      if (o.type === 'staticCylinder') {
        if (!isDummy) {
          const pushed = this._pushOutCylinder(player, c.x, c.z, o.radius, c.y, c.y + o.height);
          if (pushed) anyPushOut = true;
        }
      } else if (o.type === 'rollingPin') {
        const newX = c.xCenter + Math.sin(time * c.speed + (c.phase || 0)) * c.rangeX;
        const dx = newX - o.prevX;
        o.prevX = newX;
        o.group.position.x = newX;
        o.rollPivot.rotation.z -= dx / c.radius;

        if (!isDummy) {
          const pinTop = c.y + c.radius * 2;
          const pushed = this._pushOutBox(player, newX, c.z, c.radius, c.length * 0.52, c.y, pinTop);
          if (pushed) {
            anyPushOut = true;
            const res = player.applyHit(pushed.nx * 5.0, 4.4, Math.max(2.6, pushed.nz * 4.2), false, effects, audio);
            if (res !== 'ignored') hitResult = res;
          }
        }
      } else if (o.type === 'toaster') {
        const tCycle = time % c.cycle;
        const warnStart = c.cycle - c.popDuration - 0.55;
        const popStart = c.cycle - c.popDuration;
        if (tCycle >= popStart) {
          const p = (tCycle - popStart) / c.popDuration;
          o.popY = Math.sin(p * Math.PI) * c.popHeight;
          o.body.position.x = 0;
          o.lever.position.y = o.bodyHeight * 0.68;
        } else if (tCycle >= warnStart) {
          o.popY = 0;
          o.body.position.x = Math.sin(time * 48) * 0.05;
          o.lever.position.y = o.bodyHeight * 0.34;
        } else {
          o.popY = 0;
          o.body.position.x = 0;
          o.lever.position.y = o.bodyHeight * 0.34;
        }
        o.toastGroup.position.y = o.popY;

        if (!isDummy) {
          const topH = c.y + o.bodyHeight + o.popY * 0.92;
          const pushed = this._pushOutBox(player, c.x, c.z, o.halfX, o.halfZ, c.y, topH);
          if (pushed) {
            anyPushOut = true;
            const pushY = o.popY > 0.25 ? 6.8 : 4.0;
            const res = player.applyHit(pushed.nx * 4.8, pushY, pushed.nz * 3.8, false, effects, audio);
            if (res !== 'ignored') hitResult = res;
          }
        }
      } else if (o.type === 'spiceBottle') {
        if (o.wobble > 0) {
          o.wobble = Math.max(0, o.wobble - dt * 2.5);
          o.group.rotation.z = Math.sin(time * 24) * 0.16 * o.wobble;
        } else {
          o.group.rotation.z = 0;
        }
        if (!isDummy) {
          const pushed = this._pushOutCylinder(player, c.x, c.z, o.radius, c.y, c.y + o.height);
          if (pushed) {
            anyPushOut = true;
            o.wobble = 1;
            const res = player.applyHit(pushed.nx * 4.6, 3.6, pushed.nz * 4.6, false, effects, audio);
            if (res !== 'ignored') hitResult = res;
          }
        }
      } else if (o.type === 'teacup' || o.type === 'sugarStack') {
        if (!isDummy) {
          const pushed = this._pushOutCylinder(player, c.x, c.z, o.radius, c.y, c.y + o.height);
          if (pushed) {
            anyPushOut = true;
            const res = player.applyHit(pushed.nx * 4.5, 3.8, pushed.nz * 4.5, false, effects, audio);
            if (res !== 'ignored') hitResult = res;
          }
        }
      } else if (o.type === 'mousetrap') {
        const ang = Math.sin(time * c.speed) * c.swingAngle;
        o.pivot.rotation.z = ang;
        const wx = c.pivotX + Math.sin(ang) * o.armLen;
        const wy = c.pivotY - Math.cos(ang) * o.armLen;
        o.worldPos.set(wx, wy, c.z);
        o.warnDisc.position.x = wx;

        if (o.snapTimer > 0) {
          o.snapTimer = Math.max(0, o.snapTimer - dt);
          o.wirePivot.rotation.x = Math.PI * 0.85 * Math.min(1, o.snapTimer * 4);
        } else {
          o.wirePivot.rotation.x = 0;
        }

        if (!isDummy) {
          const pushed = this._pushOutBox(player, wx, c.z, o.halfX, o.halfZ, wy - 0.16, wy + 0.55);
          if (pushed) {
            anyPushOut = true;
            o.snapTimer = 0.65;
            const pushX = (player.pos.x >= wx ? 1 : -1) * 2.2;
            const res = player.applyHit(pushX, 8.2, 4.4, true, effects, audio);
            if (res !== 'ignored') hitResult = res;
          }
        }
      } else if (o.type === 'robotVacuum') {
        const newX = c.xCenter + Math.sin(time * c.speed) * c.rangeX;
        const vx = newX - o.prevX;
        o.prevX = newX;
        o.group.position.x = newX;
        o.group.rotation.y = vx >= 0 ? Math.PI / 2 : -Math.PI / 2;
        o.brushes.forEach((b, idx) => {
          b.rotation.y += (idx === 0 ? 1 : -1) * 14 * dt;
        });

        if (!isDummy) {
          const pushed = this._pushOutCylinder(player, newX, c.z, c.radius, c.y, c.y + c.height + 0.06);
          if (pushed) {
            anyPushOut = true;
            const res = player.applyHit(pushed.nx * 5.2, 4.8, Math.max(2.4, pushed.nz * 5.0), false, effects, audio);
            if (res !== 'ignored') hitResult = res;
          }
        }
      } else if (castleObs) {
        const cRes = castleObs.updateObstacle.call(this, o, dt, time, player, effects, audio, isDummy);
        if (cRes.pushed) anyPushOut = true;
        if (cRes.hitResult) hitResult = cRes.hitResult;
      }
    }

    // 推开后立即再次同步墙体边界和视觉坐标，防止被挤进墙体
    if (!isDummy && anyPushOut) {
      player.resolveSolidWalls();
      player.root.position.copy(player.pos);
    }

    // 3. 更新与拾取面包屑
    if (!isDummy) {
      const px = player.pos.x;
      const py = player.pos.y;
      const pz = player.pos.z;

      for (let i = 0; i < this.breadcrumbs.length; i++) {
        const b = this.breadcrumbs[i];
        if (b.collected) continue;
        b.mesh.rotation.y = time * 2.2 + b.phase;
        b.mesh.rotation.x = Math.sin(time * 1.8 + b.phase) * 0.35;
        b.group.position.y = b.base.y + Math.sin(time * 3.1 + b.phase) * 0.09;

        const dist = Math.hypot(px - b.base.x, py - b.group.position.y, pz - b.base.z);
        if (dist < 0.96) {
          b.collected = true;
          b.group.visible = false;
          crumbCollected = true;
          if (b.base.boostRefill) {
            royalFoodCollected = true;
            player.boostEnergy = Math.min(100, player.boostEnergy + b.base.boostRefill);
            player.boostCooldown = 0;
            if (audio && typeof audio.playRoyalFood === 'function') audio.playRoyalFood();
            else audio.playBreadcrumb();
          } else {
            audio.playBreadcrumb();
          }
          effects.spawnBreadcrumbBurst(b.base.x, b.group.position.y, b.base.z);
        }
      }

      // 4. 检测检查点激活
      for (let i = 0; i < this.checkpoints.length; i++) {
        const cp = this.checkpoints[i];
        if (cp.activated) {
          cp.flag.rotation.y = Math.sin(time * 5) * 0.25;
          continue;
        }
        const dist = Math.hypot(px - cp.cfg.x, pz - cp.cfg.z);
        if (dist < cp.cfg.triggerRadius && Math.abs(py - cp.cfg.y) < 1.8) {
          cp.activated = true;
          cp.flagMat.color.setHex(0xffd23f);
          cp.flagMat.emissive.setHex(0xb4690e);
          cp.flagMat.emissiveIntensity = 0.7;
          cp.padMat.color.setHex(0xffd23f);
          audio.playCheckpoint();
          effects.spawnCheckpointBurst(cp.cfg.x + 1.65, cp.cfg.y, cp.cfg.z);
          checkpointReached = cp.cfg;
        }
      }
    }

    return { hitResult, crumbCollected, royalFoodCollected, checkpointReached };
  }
};
