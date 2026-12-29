/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 第 2 关「雷雨古堡盛宴」专属机关与 6 种多样化美食收集品构建/更新模块
 * 60 FPS 设计要点：
 * - 全部低多边形基础几何体 + 共享材质/几何体，无重度透明多层叠加
 * - 滚桶阵采用严格同速相位锁死公式，数学保证永远存在畅通车道，同时封锁中路逃课
 * - 动态视觉件保存 Mesh 引用（且发光预警用 MeshBasicMaterial），100% 兼容移动端 Lambert 优化
 */
window.CheeseCourier.CastleObstacles = {
  /**
   * 机关 1：节奏火焰地砖喷口（铸铁格栅 + 预警红光环 + 亮橙低面火焰柱）
   */
  createFlameVent(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);

    const R = cfg.radius || 0.78;
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, metalness: 0.65, roughness: 0.42 });
    const coalMat = new THREE.MeshBasicMaterial({ color: 0x6b2814 });

    // 铸铁圆形井口与十字铁栅
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.1, 6, 14), ironMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.06;
    g.add(rim);

    const pit = new THREE.Mesh(new THREE.CircleGeometry(R * 0.92, 14), coalMat);
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.03;
    g.add(pit);

    for (let i = -1; i <= 1; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(R * 1.72, 0.06, 0.07), ironMat);
      bar.position.set(0, 0.07, i * R * 0.42);
      g.add(bar);
    }

    // 醒目地面预警光环（MeshBasicMaterial 绝不被移动端替换）
    const warnRingMat = new THREE.MeshBasicMaterial({
      color: 0xff6b35,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide
    });
    const warnRing = new THREE.Mesh(new THREE.RingGeometry(R * 0.98, R * 1.24, 16), warnRingMat);
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.y = 0.04;
    g.add(warnRing);

    // 喷发火焰柱（单层亮橙外锥 + 亮黄内芯，无半透明过绘负担！）
    const flameGroup = new THREE.Group();
    const h = cfg.flameHeight || 2.2;
    const outerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(R * 0.72, h, 8),
      new THREE.MeshBasicMaterial({ color: 0xff7b24 })
    );
    outerFlame.position.y = h * 0.5;
    flameGroup.add(outerFlame);

    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(R * 0.4, h * 0.72, 7),
      new THREE.MeshBasicMaterial({ color: 0xffe478 })
    );
    innerFlame.position.y = h * 0.36;
    flameGroup.add(innerFlame);

    flameGroup.scale.set(0.01, 0.01, 0.01);
    flameGroup.visible = false;
    g.add(flameGroup);

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'flameVent',
      group: g,
      warnRing,
      pit,
      flameGroup,
      radius: R,
      flameHeight: h
    });
  },

  /**
   * 机关 2：拱顶铸铁烛台大钟摆（单铁链直连穹顶横梁 + 6 枝亮烛圆环 + 地面高亮扫描带）
   */
  createCastlePendulum(cfg) {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.pivotX, cfg.pivotY, cfg.z);

    const armLen = cfg.pivotY - cfg.baseY;
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b4150, metalness: 0.7, roughness: 0.38 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe8bc52, metalness: 0.65, roughness: 0.32 });
    const waxMat = new THREE.MeshStandardMaterial({ color: 0xfff3d4, roughness: 0.7 });
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });

    // 穹顶挂环与主吊链杆
    const topHook = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 6, 10), goldMat);
    pivot.add(topHook);

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, armLen, 7), ironMat);
    chain.position.y = -armLen / 2;
    pivot.add(chain);

    // 底部圆形铸铁大吊灯体
    const body = new THREE.Group();
    body.position.set(0, -armLen, 0);
    const R = cfg.radius || 0.92;

    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.11, 7, 16), ironMat);
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = true;
    body.add(ring);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.36, 8), goldMat);
    body.add(hub);

    // 4 根铁艺支撑辐条 + 6 支蜡烛火苗
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(R * 1.92, 0.08, 0.08), ironMat);
      spoke.rotation.y = (i / 4) * Math.PI;
      body.add(spoke);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cx = Math.cos(a) * R;
      const cz = Math.sin(a) * R;
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.34, 6), waxMat);
      candle.position.set(cx, 0.22, cz);
      body.add(candle);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 6), fireMat);
      flame.position.set(cx, 0.48, cz);
      body.add(flame);
    }

    pivot.add(body);
    this.scene.add(pivot);

    // 地面同步投影警示圈
    const warnDisc = new THREE.Mesh(
      new THREE.CircleGeometry(R * 1.05, 16),
      new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.28 })
    );
    warnDisc.rotation.x = -Math.PI / 2;
    warnDisc.position.set(cfg.pivotX, 4.23, cfg.z);
    this.scene.add(warnDisc);

    this.obstacles.push({
      cfg,
      type: 'castlePendulum',
      pivot,
      warnDisc,
      armLen,
      radius: R,
      bodyHeight: cfg.bodyHeight || 0.95
    });
  },

  /**
   * 机关 3：魔法弹跳银盘（踩上即按精确抛物线弹射飞跃断桥，不扣血！）
   */
  createBouncePad(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);

    const R = cfg.radius || 1.22;
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xdbe4f0, metalness: 0.72, roughness: 0.24 });
    const coilMat = new THREE.MeshStandardMaterial({ color: 0xe6b64c, metalness: 0.65, roughness: 0.32 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x4df2c9, transparent: true, opacity: 0.85 });
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfff3a8 });

    // 底座弹簧圈
    const spring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.62, 0.08, 6, 14), coilMat);
    spring.rotation.x = Math.PI / 2;
    spring.position.y = 0.08;
    g.add(spring);

    // 雕花银盘主面
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.86, 0.14, 18), silverMat);
    disc.position.y = 0.16;
    disc.receiveShadow = true;
    g.add(disc);

    // 翡翠魔法光环（脉动引导）
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.78, 0.06, 6, 18), glowMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.25;
    g.add(ring);

    // 朝前上方指路双箭头
    for (let i = 0; i < 2; i++) {
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.36, 3), arrowMat);
      chevron.rotation.x = -Math.PI / 2;
      chevron.position.set(0, 0.26, 0.22 - i * 0.44);
      g.add(chevron);
    }

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'bouncePad',
      group: g,
      disc,
      ring,
      radius: R,
      cooldown: 0,
      springAnim: 0
    });
  },

  /**
   * 盛宴障碍 A：巨型银质红酒高脚杯
   */
  createWineGoblet(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);
    const R = cfg.radius || 0.72;
    const H = cfg.height || 1.75;

    const silverMat = new THREE.MeshStandardMaterial({ color: 0xd5dee8, metalness: 0.78, roughness: 0.25 });
    const wineMat = new THREE.MeshStandardMaterial({ color: 0x8c1932, roughness: 0.22 });

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.36, R * 0.82, 0.18, 14), silverMat);
    foot.position.y = 0.09;
    foot.castShadow = true;
    g.add(foot);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, H * 0.42, 10), silverMat);
    stem.position.y = 0.18 + H * 0.21;
    stem.castShadow = true;
    g.add(stem);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.94, R * 0.56, H * 0.48, 14), silverMat);
    bowl.position.y = H * 0.74;
    bowl.castShadow = true;
    g.add(bowl);

    const wine = new THREE.Mesh(new THREE.CircleGeometry(R * 0.84, 14), wineMat);
    wine.rotation.x = -Math.PI / 2;
    wine.position.y = H * 0.97;
    g.add(wine);

    this.scene.add(g);
    this.obstacles.push({ cfg, type: 'wineGoblet', group: g, radius: R, height: H });
  },

  /**
   * 盛宴障碍 B：巨型三叉金烛台
   */
  createCandelabra(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);
    const R = cfg.radius || 0.68;
    const H = cfg.height || 2.05;

    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b94c, metalness: 0.7, roughness: 0.3 });
    const waxMat = new THREE.MeshStandardMaterial({ color: 0xfff3d4, roughness: 0.7 });
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, R * 0.85, 0.24, 12), goldMat);
    base.position.y = 0.12;
    base.castShadow = true;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, H * 0.66, 10), goldMat);
    pole.position.y = 0.24 + H * 0.33;
    pole.castShadow = true;
    g.add(pole);

    const cross = new THREE.Mesh(new THREE.BoxGeometry(R * 1.9, 0.1, 0.1), goldMat);
    cross.position.y = H * 0.72;
    g.add(cross);

    [-R * 0.82, 0, R * 0.82].forEach((cx, idx) => {
      const cy = idx === 1 ? H * 0.84 : H * 0.78;
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.36, 7), waxMat);
      candle.position.set(cx, cy, 0);
      g.add(candle);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 6), fireMat);
      flame.position.set(cx, cy + 0.28, 0);
      g.add(flame);
    });

    this.scene.add(g);
    this.obstacles.push({ cfg, type: 'candelabra', group: g, radius: R, height: H });
  },

  /**
   * 盛宴障碍 C：巨型三层黑森林浆果蛋糕塔
   */
  createCakeTower(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.x, cfg.y, cfg.z);
    const R = cfg.radius || 0.95;
    const H = cfg.height || 1.65;

    const chocoMat = new THREE.MeshStandardMaterial({ color: 0x5c3424, roughness: 0.72 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff5e4, roughness: 0.6 });
    const berryMat = new THREE.MeshStandardMaterial({ color: 0xd9384a, roughness: 0.38 });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xe6b94c, metalness: 0.6, roughness: 0.3 });

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.08, R * 0.95, 0.12, 16), plateMat);
    plate.position.y = 0.06;
    plate.castShadow = true;
    g.add(plate);

    const tiers = [
      { r: R * 0.94, h: H * 0.36, y: 0.12 },
      { r: R * 0.68, h: H * 0.32, y: 0.12 + H * 0.36 },
      { r: R * 0.44, h: H * 0.26, y: 0.12 + H * 0.68 }
    ];
    tiers.forEach((t) => {
      const cake = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r, t.h, 14), chocoMat);
      cake.position.y = t.y + t.h / 2;
      cake.castShadow = true;
      g.add(cake);
      const icing = new THREE.Mesh(new THREE.CylinderGeometry(t.r + 0.03, t.r + 0.03, 0.09, 14), creamMat);
      icing.position.y = t.y + t.h - 0.03;
      g.add(icing);
    });

    // 顶层 4 颗饱满红草莓
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), berryMat);
      b.position.set(Math.cos(a) * 0.2, H + 0.08, Math.sin(a) * 0.2);
      g.add(b);
    }

    this.scene.add(g);
    this.obstacles.push({ cfg, type: 'cakeTower', group: g, radius: R, height: H });
  },

  /**
   * 机关 4：盛宴长桌横向巡逻发条骑士头盔（可蛇形绕行或空格跨跳！）
   */
  createPatrolKnight(cfg) {
    const g = new THREE.Group();
    g.position.set(cfg.xCenter, cfg.y, cfg.z);
    const R = cfg.radius || 0.72;
    const H = cfg.height || 1.15;

    const steelMat = new THREE.MeshStandardMaterial({ color: 0xbecad8, metalness: 0.78, roughness: 0.28 });
    const darkVisor = new THREE.MeshBasicMaterial({ color: 0x1a1d28 });
    const plumeMat = new THREE.MeshStandardMaterial({ color: 0xd9384a, roughness: 0.65 });
    const keyMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, metalness: 0.7, roughness: 0.28 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.88, R * 0.96, 0.22, 14), steelMat);
    base.position.y = 0.11;
    base.castShadow = true;
    g.add(base);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.64, R * 0.72, H * 0.56, 12), steelMat);
    helm.position.y = 0.22 + H * 0.28;
    helm.castShadow = true;
    g.add(helm);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(R * 0.64, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), steelMat);
    dome.position.y = 0.22 + H * 0.56;
    g.add(dome);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(R * 0.88, 0.12, 0.14), darkVisor);
    visor.position.set(0, H * 0.58, R * 0.64);
    g.add(visor);

    // 鲜红骑士羽冠（极佳移动辨识度）
    const plume = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, R * 1.2), plumeMat);
    plume.position.set(0, H + 0.06, -0.05);
    g.add(plume);

    // 背后旋转金色发条钥匙
    const keyPivot = new THREE.Group();
    keyPivot.position.set(0, H * 0.45, -R * 0.78);
    const keyBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.08), keyMat);
    keyPivot.add(keyBar);
    g.add(keyPivot);

    this.scene.add(g);
    this.obstacles.push({
      cfg,
      type: 'patrolKnight',
      group: g,
      keyPivot,
      prevX: cfg.xCenter,
      radius: R,
      height: H
    });
  },

  /**
   * 机关 5：酒窖 3 车道锁相滚动橡木酒桶（严格同速交错波浪，可左右变道或直接跳跃跨桶！）
   */
  createRollingBarrel(cfg) {
    const g = new THREE.Group();
    const R = cfg.radius || 0.56;
    const L = cfg.length || 1.56;

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8f5629, emissive: 0x211106, emissiveIntensity: 0.25, roughness: 0.74 });
    const hoopMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, metalness: 0.75, roughness: 0.35 });
    const endMat = new THREE.MeshStandardMaterial({ color: 0xad7038, emissive: 0x241407, emissiveIntensity: 0.22, roughness: 0.72 });

    const rollPivot = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 14), woodMat);
    body.rotation.z = Math.PI / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    rollPivot.add(body);

    // 两道铸铁桶箍 + 凸起滚纹（清晰看见酒桶在向前翻滚）
    [-L * 0.32, L * 0.32].forEach((ox) => {
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.025, R + 0.025, 0.12, 14), hoopMat);
      hoop.rotation.z = Math.PI / 2;
      hoop.position.x = ox;
      rollPivot.add(hoop);
    });
    [-L * 0.5, L * 0.5].forEach((ox) => {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.88, R * 0.88, 0.04, 12), endMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = ox;
      rollPivot.add(cap);
    });
    // 两根深木棱条增强旋转动感
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(L * 0.94, 0.06, 0.06), hoopMat);
      rib.position.set(0, Math.cos(a) * (R - 0.01), Math.sin(a) * (R - 0.01));
      rollPivot.add(rib);
    }

    g.add(rollPivot);
    g.position.set(cfg.laneX, cfg.y + R, cfg.zStart);
    this.scene.add(g);

    this.obstacles.push({
      cfg,
      type: 'rollingBarrel',
      group: g,
      rollPivot,
      radius: R,
      length: L
    });
  },

  /**
   * 构造 6 种丰富多样的古堡珍馐 3D 收集品（共享几何体与材质，零帧率负担！）
   */
  initFoodAssets() {
    if (this._foodAssets) return this._foodAssets;
    this._foodAssets = {
      // 共享材质（暗黑古堡中带克制柔光轮廓，清晰诱人又不显廉价荧光）
      matMeat: new THREE.MeshStandardMaterial({ color: 0xc96b2b, emissive: 0x522208, emissiveIntensity: 0.42, roughness: 0.45 }),
      matBone: new THREE.MeshStandardMaterial({ color: 0xf7ecd6, emissive: 0x2a241b, emissiveIntensity: 0.28, roughness: 0.6 }),
      matGrape: new THREE.MeshStandardMaterial({ color: 0x9b52eb, emissive: 0x3b156e, emissiveIntensity: 0.48, roughness: 0.32 }),
      matLeaf: new THREE.MeshStandardMaterial({ color: 0x4db85c, emissive: 0x143819, emissiveIntensity: 0.32, roughness: 0.6 }),
      matPastry: new THREE.MeshStandardMaterial({ color: 0xf2b544, emissive: 0x6b3e06, emissiveIntensity: 0.45, roughness: 0.48 }),
      matCream: new THREE.MeshStandardMaterial({ color: 0xfff5e6, emissive: 0x383024, emissiveIntensity: 0.32, roughness: 0.52 }),
      matBerry: new THREE.MeshStandardMaterial({ color: 0xe63956, emissive: 0x5c0e1d, emissiveIntensity: 0.45, roughness: 0.35 }),
      matBlueberry: new THREE.MeshStandardMaterial({ color: 0x5954d6, emissive: 0x242070, emissiveIntensity: 0.45, roughness: 0.4 }),
      matGold: new THREE.MeshStandardMaterial({ color: 0xffd84d, emissive: 0x9e6200, emissiveIntensity: 0.65, roughness: 0.25, metalness: 0.3 }),
      matCaramel: new THREE.MeshStandardMaterial({ color: 0x8f3f12, emissive: 0x301204, emissiveIntensity: 0.3, roughness: 0.35 }),
      // 共享基础几何体
      geoSphere: new THREE.SphereGeometry(1, 8, 6),
      geoCyl: new THREE.CylinderGeometry(1, 1, 1, 9),
      geoCone: new THREE.ConeGeometry(1, 1, 7),
      geoTorus: new THREE.TorusGeometry(0.18, 0.085, 6, 10, Math.PI * 1.15),
      haloNormal: new THREE.MeshBasicMaterial({ color: 0xffe896, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
      haloRoyal: new THREE.MeshBasicMaterial({ color: 0x5cf2d6, transparent: true, opacity: 0.68, side: THREE.DoubleSide }),
      geoHalo: new THREE.RingGeometry(0.24, 0.32, 12)
    };
    return this._foodAssets;
  },

  buildFoodCollectible(b) {
    const A = window.CheeseCourier.CastleObstacles.initFoodAssets();
    const g = new THREE.Group();
    g.position.set(b.x, b.y, b.z);

    const mesh = new THREE.Group();
    const type = b.food || 'croissant';

    if (type === 'roastLeg') {
      // 🍗 黄金烤鸡腿
      const drum = new THREE.Mesh(A.geoSphere, A.matMeat);
      drum.scale.set(0.17, 0.14, 0.22);
      drum.position.set(0, 0.04, -0.05);
      mesh.add(drum);
      const bone = new THREE.Mesh(A.geoCyl, A.matBone);
      bone.scale.set(0.04, 0.24, 0.04);
      bone.rotation.x = Math.PI / 2;
      bone.position.set(0, 0.04, 0.15);
      mesh.add(bone);
      const knob = new THREE.Mesh(A.geoSphere, A.matBone);
      knob.scale.set(0.075, 0.055, 0.055);
      knob.position.set(0, 0.04, 0.27);
      mesh.add(knob);
    } else if (type === 'grape') {
      // 🍇 紫晶葡萄串
      const pts = [
        [0, 0.12, 0], [-0.09, 0.04, 0.04], [0.09, 0.04, 0.04],
        [0, 0.03, -0.08], [-0.06, -0.05, 0], [0.06, -0.05, 0], [0, -0.13, 0]
      ];
      pts.forEach(([x, y, z]) => {
        const orb = new THREE.Mesh(A.geoSphere, A.matGrape);
        orb.scale.setScalar(0.085);
        orb.position.set(x, y, z);
        mesh.add(orb);
      });
      const leaf = new THREE.Mesh(A.geoCone, A.matLeaf);
      leaf.scale.set(0.09, 0.14, 0.04);
      leaf.position.set(0.04, 0.23, 0);
      leaf.rotation.z = -0.5;
      mesh.add(leaf);
    } else if (type === 'berryCake') {
      // 🧁 浆果奶油蛋糕
      const base = new THREE.Mesh(A.geoCyl, A.matPastry);
      base.scale.set(0.18, 0.15, 0.18);
      mesh.add(base);
      const top = new THREE.Mesh(A.geoCyl, A.matCream);
      top.scale.set(0.19, 0.07, 0.19);
      top.position.y = 0.1;
      mesh.add(top);
      const berry = new THREE.Mesh(A.geoSphere, A.matBerry);
      berry.scale.setScalar(0.085);
      berry.position.y = 0.19;
      mesh.add(berry);
    } else if (type === 'pieSlice') {
      // 🥧 酥皮蓝莓派
      const crust = new THREE.Mesh(A.geoCyl, A.matPastry);
      crust.scale.set(0.21, 0.09, 0.21);
      mesh.add(crust);
      const fill = new THREE.Mesh(A.geoCyl, A.matBlueberry);
      fill.scale.set(0.17, 0.06, 0.17);
      fill.position.y = 0.05;
      mesh.add(fill);
      const dot = new THREE.Mesh(A.geoSphere, A.matCream);
      dot.scale.setScalar(0.06);
      dot.position.y = 0.11;
      mesh.add(dot);
    } else if (type === 'royalPudding') {
      // 👑 稀有黄金皇冠布丁（拾取额外回复 +25% 冲刺能量！）
      const pud = new THREE.Mesh(A.geoCyl, A.matGold);
      pud.scale.set(0.17, 0.2, 0.17);
      mesh.add(pud);
      const glaze = new THREE.Mesh(A.geoCyl, A.matCaramel);
      glaze.scale.set(0.155, 0.07, 0.155);
      glaze.position.y = 0.11;
      mesh.add(glaze);
      const gem = new THREE.Mesh(A.geoCone, A.matGold);
      gem.scale.set(0.09, 0.15, 0.09);
      gem.position.y = 0.21;
      mesh.add(gem);
    } else {
      // 🥐 黄金牛角包（默认 croissant）
      const arc = new THREE.Mesh(A.geoTorus, A.matPastry);
      arc.rotation.x = Math.PI * 0.35;
      mesh.add(arc);
    }

    g.add(mesh);

    const halo = new THREE.Mesh(A.geoHalo, type === 'royalPudding' ? A.haloRoyal : A.haloNormal);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.18;
    g.add(halo);

    this.scene.add(g);
    return { group: g, mesh };
  },

  /**
   * 更新单条古堡机关（返回 { pushed, hitResult, bounced }）
   */
  updateObstacle(o, dt, time, player, effects, audio, isDummy) {
    const c = o.cfg;
    let pushed = false;
    let hitResult = null;

    if (o.type === 'flameVent') {
      const cyc = c.cycle || 3.4;
      const warnDur = c.warnDur || 0.75;
      const activeDur = c.activeDur || 1.0;
      const t = (time + (c.phase || 0)) % cyc;
      const activeStart = cyc - activeDur;
      const warnStart = activeStart - warnDur;

      if (t >= activeStart) {
        // 喷发期：清晰明亮火焰柱
        const p = (t - activeStart) / activeDur;
        const env = Math.sin(p * Math.PI);
        const sY = 0.25 + env * 0.85;
        const sXZ = 0.75 + 0.18 * Math.sin(time * 28);
        o.flameGroup.visible = true;
        o.flameGroup.scale.set(sXZ, sY, sXZ);
        o.warnRing.material.color.setHex(0xff5a1f);
        o.warnRing.material.opacity = 0.72;
        o.pit.material.color.setHex(0xff9838);

        if (!isDummy && env > 0.15) {
          const push = this._pushOutCylinder(player, c.x, c.z, o.radius * 0.92, c.y, c.y + o.flameHeight * sY);
          if (push) {
            pushed = true;
            const res = player.applyHit(push.nx * 4.8, 6.2, Math.max(2.2, push.nz * 4.2), false, effects, audio);
            if (res !== 'ignored') hitResult = res;
          }
        }
      } else if (t >= warnStart) {
        // 预警期：明确红橙脉冲警告（即将喷火，但此时踩过还不扣血！）
        const pulse = 0.5 + 0.5 * Math.sin(time * 26);
        o.flameGroup.visible = false;
        o.warnRing.material.color.setHex(0xff9e3d);
        o.warnRing.material.opacity = 0.35 + pulse * 0.45;
        o.pit.material.color.setHex(pulse > 0.5 ? 0xd95426 : 0x8f2d14);
      } else {
        // 安全期
        o.flameGroup.visible = false;
        o.warnRing.material.color.setHex(0x8c5638);
        o.warnRing.material.opacity = 0.16;
        o.pit.material.color.setHex(0x4a241a);
      }
    } else if (o.type === 'castlePendulum') {
      const ang = Math.sin(time * c.speed) * c.swingAngle;
      o.pivot.rotation.z = ang;
      const wx = c.pivotX + Math.sin(ang) * o.armLen;
      const wy = c.pivotY - Math.cos(ang) * o.armLen;
      o.warnDisc.position.x = wx;

      if (!isDummy) {
        const push = this._pushOutCylinder(player, wx, c.z, o.radius, wy - 0.18, wy + o.bodyHeight);
        if (push) {
          pushed = true;
          const pushX = (player.pos.x >= wx ? 1 : -1) * 3.8;
          const res = player.applyHit(pushX, 7.2, 4.0, true, effects, audio);
          if (res !== 'ignored') hitResult = res;
        }
      }
    } else if (o.type === 'bouncePad') {
      if (o.cooldown > 0) o.cooldown = Math.max(0, o.cooldown - dt);
      if (o.springAnim > 0) o.springAnim = Math.max(0, o.springAnim - dt * 3.2);
      const pulse = 1 + Math.sin(time * 4.5) * 0.06 + o.springAnim * 0.22;
      o.ring.scale.set(pulse, pulse, 1);
      o.disc.position.y = 0.16 + o.springAnim * 0.22;

      if (!isDummy && o.cooldown <= 0) {
        const distXZ = Math.hypot(player.pos.x - c.x, player.pos.z - c.z);
        const pBottom = player.pos.y - player.wheelRadius;
        if (distXZ <= o.radius + 0.18 && pBottom >= c.y - 0.25 && pBottom <= c.y + 0.72) {
          o.cooldown = 0.42;
          o.springAnim = 1.0;
          // 轻微把 X 拉向中心通道，确保即使偏着踩也能稳稳落上对岸高台！
          const centerAssistVx = (c.x - player.pos.x) * 0.65;
          player.applyBounceLaunch(
            (c.launchVx || 0) + centerAssistVx,
            c.launchVy || 10.6,
            c.launchVz || -7.8,
            c.airLockTime || 1.05,
            effects,
            audio
          );
        }
      }
    } else if (o.type === 'wineGoblet' || o.type === 'candelabra' || o.type === 'cakeTower') {
      if (!isDummy) {
        const push = this._pushOutCylinder(player, c.x, c.z, o.radius, c.y, c.y + o.height);
        if (push) {
          pushed = true;
          const res = player.applyHit(push.nx * 4.6, 3.8, push.nz * 4.6, false, effects, audio);
          if (res !== 'ignored') hitResult = res;
        }
      }
    } else if (o.type === 'patrolKnight') {
      const newX = c.xCenter + Math.sin(time * c.speed) * c.rangeX;
      const vx = newX - o.prevX;
      o.prevX = newX;
      o.group.position.x = newX;
      o.group.rotation.y = vx >= 0 ? Math.PI / 2 : -Math.PI / 2;
      if (o.keyPivot) o.keyPivot.rotation.z += dt * 7.5;

      if (!isDummy) {
        const push = this._pushOutCylinder(player, newX, c.z, o.radius, c.y, c.y + o.height);
        if (push) {
          pushed = true;
          const res = player.applyHit(push.nx * 5.0, 5.0, Math.max(2.4, push.nz * 4.6), false, effects, audio);
          if (res !== 'ignored') hitResult = res;
        }
      }
    } else if (o.type === 'rollingBarrel') {
      // 严格同速锁相：3 车道统一速度/行程，相邻桶间距恒定，永不成墙！
      const span = c.zEnd - c.zStart; // 正数（从 -70 滚向 -57.2）
      const period = span / Math.max(0.5, c.speed);
      const u = ((time / period) + (c.phaseOffset || 0)) % 1;
      const curZ = c.zStart + u * span;
      o.group.position.z = curZ;
      o.rollPivot.rotation.x = (curZ - c.zStart) / o.radius;

      // 首尾 6% 行程平滑淡入淡出缩放，视觉自然如从酒架滚出/滚入地窖口
      let sc = 1;
      if (u < 0.06) sc = Math.max(0.05, u / 0.06);
      else if (u > 0.94) sc = Math.max(0.05, (1 - u) / 0.06);
      o.group.scale.setScalar(sc);

      if (!isDummy && u >= 0.05 && u <= 0.95) {
        const push = this._pushOutBox(player, c.laneX, curZ, o.length * 0.48, o.radius * 0.96, c.y, c.y + o.radius * 2);
        if (push) {
          pushed = true;
          const res = player.applyHit(push.nx * 4.8, 5.2, Math.max(3.6, push.nz * 5.2), false, effects, audio);
          if (res !== 'ignored') hitResult = res;
        }
      }
    }

    return { pushed, hitResult };
  }
};
