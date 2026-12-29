/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 夜间温馨巨人老式厨房场景构建器（纯 Three.js 基础几何体 + 程序化 CanvasTexture）
 * 升级亮点：
 * - 橱柜与台面严密贴合左侧瓷砖墙，彻底消除缝隙穿帮
 * - 桌布滑道去除捅穿褶皱的支撑盒，表面零灰白撕裂条纹
 * - 天花板横梁精准穿过捕鼠夹 z=-37.5，吊绳直连木梁不截断
 * - 所有厨具与家具放大为“巨人厨房”尺度（灶台铜锅、水龙头、冰箱、挂钟、锅铲、餐桌椅、吊灯）
 * - 老鼠洞净高 2.25（小鼠+奶酪总高约 1.48，余量 52%），自带真实洞深不穿头
 * - 维护 cameraColliders 供 THREE.Raycaster 实时防穿墙防遮挡
 */
window.CheeseCourier.KitchenScene = class KitchenScene {
  constructor(scene, levelData, options = {}) {
    this.scene = scene;
    this.level = levelData;
    this.mobile = !!options.mobile;
    this.clockHands = null;
    this.hangingUtensils = [];
    this.windowStars = [];
    this.goalLight = null;
    this.mobileWarmLight = null;
    this.mobileWarmAnchors = null;
    this.moonLight = null;
    this.sinkDrop = null;
    this.cameraColliders = [];
    this.darkFogMode = false;
    this.kitchenBaseLights = [];
    this.playerAuraLight = null;

    // 主体场景构建分发口：按 levelData.theme 选择主题流程（默认 kitchen，便于后续挂接第 2 关主题）
    this._buildTheme(this.level.theme || 'kitchen');
    if (this.mobile) {
      this._optimizeForMobile();
    }
  }

  /**
   * 主题分发口：目前仅实现 'kitchen'（第 1 关 · 深夜巨人厨房）。
   * 新增关卡主题时在此追加分支，保持各主题的构建顺序与调用集合完全独立。
   */
  _buildTheme(theme) {
    this.theme = theme || 'kitchen';
    switch (this.theme) {
      case 'castle':
        window.CheeseCourier.CastleSceneBuilder.build.call(this);
        break;
      case 'kitchen':
      default:
        this._buildTextures();
        this._buildLighting();
        this._buildRoomShell();
        this._buildPlayableSurfaces();
        this._buildKitchenProps();
        this._buildMouseHole();
        break;
    }
  }

  _addCameraCollider(mesh) {
    this.cameraColliders.push(mesh);
    return mesh;
  }
  _makeCanvasTexture(size, drawFn, repeatX = 1, repeatY = 1) {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._makeCanvasTexture.apply(this, arguments);
  }

  _buildTextures() {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._buildTextures.apply(this, arguments);
  }

  _buildLighting() {
    this.scene.background = new THREE.Color(0x161d2e);
    this.scene.fog = new THREE.FogExp2(0x171f31, 0.0085);
    this.kitchenBaseLights = [];

    // 零阴影随身孤灯（迷雾极暗模式专用，默认关闭零开销）
    const kitchenAura = new THREE.PointLight(0xffd28e, 0, 6.8, 1.85);
    kitchenAura.position.set(this.level.spawn.x, this.level.spawn.y + 1.5, this.level.spawn.z - 0.5);
    this.scene.add(kitchenAura);
    this.playerAuraLight = kitchenAura;

    const trackKitchenLight = (light) => {
      this.kitchenBaseLights.push({ light, baseIntensity: light.intensity });
      return light;
    };

    if (this.mobile) {
      // 移动端 60fps 精简光照：1 半球光 + 1 盏随玩家区段平滑跟随的暖黄吊灯点光 + 1 盏紧跟玩家的 512 月光阴影
      const hemi = trackKitchenLight(new THREE.HemisphereLight(0xaac3e8, 0x8f6946, 1.08));
      this.scene.add(hemi);

      // 保留全部 3 盏复古吊灯造型（视觉完整）
      this._createPendantFixture(-2.5, 8.2, 3.8);
      this._createPendantFixture(-2.6, 8.2, -10.8);
      this._createPendantFixture(-1.6, 8.0, -33.5);

      const g = this.level.goal;
      this.mobileWarmAnchors = [
        { z: 3.8, x: -2.5, y: 7.4, intensity: 46, distance: 32 },
        { z: -10.8, x: -2.6, y: 7.5, intensity: 58, distance: 34 },
        { z: -33.5, x: -1.6, y: 7.4, intensity: 56, distance: 36 },
        { z: -53.5, x: -1.6, y: 5.6, intensity: 44, distance: 32 },
        { z: g.z, x: g.x, y: 2.2, intensity: 38, distance: 26 }
      ];
      const warm = new THREE.PointLight(0xffc36e, 48, 34, 1.25);
      warm.position.set(-2.5, 7.4, 3.8);
      this.scene.add(warm);
      this.mobileWarmLight = warm;

      const moonLight = trackKitchenLight(new THREE.DirectionalLight(0x8ec0ff, 1.28));
      moonLight.position.set(13, 14, 7);
      moonLight.target.position.set(-3.2, 3.6, 4.8);
      moonLight.castShadow = true;
      moonLight.shadow.mapSize.set(512, 512);
      moonLight.shadow.camera.left = -11;
      moonLight.shadow.camera.right = 11;
      moonLight.shadow.camera.top = 11;
      moonLight.shadow.camera.bottom = -11;
      moonLight.shadow.camera.near = 2;
      moonLight.shadow.camera.far = 42;
      moonLight.shadow.bias = -0.0012;
      this.scene.add(moonLight);
      this.scene.add(moonLight.target);
      this.moonLight = moonLight;
      return;
    }

    // 桌面端高画质：完整多点暖黄吊灯 + 双 1024 柔影
    // 1. 弱环境光：暖木底部反光 + 冷夜空顶部柔光
    const hemi = trackKitchenLight(new THREE.HemisphereLight(0x9cb8e4, 0x735237, 0.84));
    this.scene.add(hemi);

    // 2. 起点吊灯暖光补光（照亮小鼠与奶酪轮各个角度）
    const startWarm = trackKitchenLight(new THREE.PointLight(0xffcb80, 32, 26, 1.3));
    startWarm.position.set(-2.5, 7.6, 3.8);
    this.scene.add(startWarm);
    this._createPendantFixture(-2.5, 8.2, 3.8);

    // 3. 主暖黄吊灯（单次 SpotLight 柔影 1024×1024，稳跑 60fps）
    const mainSpot = trackKitchenLight(new THREE.SpotLight(0xffbe63, 78, 36, Math.PI * 0.45, 0.72, 1.2));
    mainSpot.position.set(-2.6, 8.0, -10.8);
    mainSpot.target.position.set(-3.4, 2.8, -11.5);
    mainSpot.castShadow = true;
    mainSpot.shadow.mapSize.set(1024, 1024);
    mainSpot.shadow.camera.near = 1.0;
    mainSpot.shadow.camera.far = 30;
    mainSpot.shadow.bias = -0.001;
    mainSpot.shadow.radius = 3.0;
    this.scene.add(mainSpot);
    this.scene.add(mainSpot.target);

    const mainBounce = trackKitchenLight(new THREE.PointLight(0xffb85c, 24, 28, 1.35));
    mainBounce.position.set(-2.6, 7.7, -10.8);
    this.scene.add(mainBounce);
    this._createPendantFixture(-2.6, 8.2, -10.8);

    // 4. 巨人餐桌上方暖黄吊灯（无额外阴影开销，温暖照亮茶杯/方糖/捕鼠夹）
    const tableLamp = trackKitchenLight(new THREE.PointLight(0xffbe68, 48, 34, 1.25));
    tableLamp.position.set(-1.6, 7.6, -33.5);
    this.scene.add(tableLamp);
    this._createPendantFixture(-1.6, 8.0, -33.5);

    // 地板后段暖光补光
    const floorWarm = trackKitchenLight(new THREE.PointLight(0xffca80, 26, 26, 1.3));
    floorWarm.position.set(-1.6, 5.8, -53.5);
    this.scene.add(floorWarm);

    // 5. 窗外偏冷的蓝色月光（平行光，与暖黄吊灯形成迷人冷暖对比 + 全场景柔和阴影）
    const moonLight = trackKitchenLight(new THREE.DirectionalLight(0x88bcff, 1.25));
    moonLight.position.set(19, 15, -22);
    moonLight.target.position.set(-2.5, 1.4, -27);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(1024, 1024);
    moonLight.shadow.camera.left = -38;
    moonLight.shadow.camera.right = 38;
    moonLight.shadow.camera.top = 30;
    moonLight.shadow.camera.bottom = -30;
    moonLight.shadow.camera.near = 2;
    moonLight.shadow.camera.far = 65;
    moonLight.shadow.bias = -0.0008;
    this.scene.add(moonLight);
    this.scene.add(moonLight.target);
    this.moonLight = moonLight;
  }
  _createPendantFixture(x, y, z) {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._createPendantFixture.apply(this, arguments);
  }

  _buildRoomShell() {
    const r = this.level.room;
    const roomW = r.xMax - r.xMin;
    const roomD = r.zMax - r.zMin;
    const centerX = (r.xMin + r.xMax) / 2;
    const centerZ = (r.zMin + r.zMax) / 2;

    // 1. 完整厨房格纹地砖地板
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW + 1, roomD + 2),
      new THREE.MeshStandardMaterial({ map: this.texFloor, roughness: 0.82 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(centerX, 0, centerZ);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x6f6052, roughness: 0.92 });
    const wainscotMat = new THREE.MeshStandardMaterial({ color: 0x524236, roughness: 0.85 });

    // 左墙（加入射线防穿墙）
    const leftWall = this._addCameraCollider(
      new THREE.Mesh(new THREE.BoxGeometry(0.5, r.yCeil, roomD + 2), wallMat)
    );
    leftWall.position.set(r.xMin - 0.25, r.yCeil / 2, centerZ);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    // 左侧防溅瓷砖墙（紧贴台面上方，严丝合缝）
    const splash = new THREE.Mesh(
      new THREE.PlaneGeometry(31, 3.6),
      new THREE.MeshStandardMaterial({ map: this.texBacksplash, roughness: 0.55 })
    );
    splash.rotation.y = Math.PI / 2;
    splash.position.set(r.xMin + 0.02, 5.4, -7.8);
    splash.receiveShadow = true;
    this.scene.add(splash);

    // 左墙护墙板（餐桌与地板段）
    const leftWain = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 40), wainscotMat);
    leftWain.position.set(r.xMin + 0.09, 1.3, -42.0);
    leftWain.receiveShadow = true;
    this.scene.add(leftWain);

    // 右墙（为大夜窗留开口）
    const rightMat = new THREE.MeshStandardMaterial({ color: 0x655b56, roughness: 0.9 });
    const rightA = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(0.5, r.yCeil, 36.8), rightMat));
    rightA.position.set(r.xMax + 0.25, r.yCeil / 2, -8.2);
    rightA.receiveShadow = true;
    this.scene.add(rightA);

    const rightB = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(0.5, r.yCeil, 25.0), rightMat));
    rightB.position.set(r.xMax + 0.25, r.yCeil / 2, -49.5);
    rightB.receiveShadow = true;
    this.scene.add(rightB);

    const rightUnderWin = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.0, 10.6), rightMat));
    rightUnderWin.position.set(r.xMax + 0.25, 1.5, -31.8);
    this.scene.add(rightUnderWin);

    const rightOverWin = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.0, 10.6), rightMat));
    rightOverWin.position.set(r.xMax + 0.25, 9.1, -31.8);
    this.scene.add(rightOverWin);

    // 远端终点墙（为老鼠洞真实开口留出拱门通道，分左墙、右墙、洞顶墙）
    const goal = this.level.goal;
    const holeHalfW = (goal.archWidth || 1.85) / 2;
    const holeTopY = goal.archHeight || 2.25;
    const leftSpan = (goal.x - holeHalfW) - r.xMin;
    const rightSpan = r.xMax - (goal.x + holeHalfW);

    const farLeft = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(leftSpan + 0.5, r.yCeil, 0.5), wallMat));
    farLeft.position.set(r.xMin + leftSpan / 2 - 0.25, r.yCeil / 2, r.zMin - 0.25);
    farLeft.receiveShadow = true;
    this.scene.add(farLeft);

    const farRight = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(rightSpan + 0.5, r.yCeil, 0.5), wallMat));
    farRight.position.set(goal.x + holeHalfW + rightSpan / 2 + 0.25, r.yCeil / 2, r.zMin - 0.25);
    farRight.receiveShadow = true;
    this.scene.add(farRight);

    const overH = r.yCeil - holeTopY;
    const farOver = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(holeHalfW * 2 + 0.1, overH, 0.5), wallMat));
    farOver.position.set(goal.x, holeTopY + overH / 2, r.zMin - 0.25);
    farOver.receiveShadow = true;
    this.scene.add(farOver);

    // 起点背后墙
    const backWall = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(roomW + 1, r.yCeil, 0.5), wallMat));
    backWall.position.set(centerX, r.yCeil / 2, r.zMax + 0.25);
    this.scene.add(backWall);

    // 天花板与木梁（明确放置一根木梁穿过捕鼠夹 z = -37.5，双吊绳直连木梁！）
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW + 1, roomD + 2),
      new THREE.MeshStandardMaterial({ color: 0x3f342c, roughness: 0.95 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(centerX, r.yCeil, centerZ);
    this.scene.add(ceil);

    const beamMat = new THREE.MeshStandardMaterial({ color: 0x4b3322, roughness: 0.85 });
    const beamZs = [4, -8, -21, -37.5, -50];
    beamZs.forEach((bz) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.52, 0.65), beamMat);
      beam.position.set(centerX, r.yCeil - 0.26, bz);
      this.scene.add(beam);
    });

    // 远墙两侧踢脚线（避开老鼠洞门洞）
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x463225, roughness: 0.8 });
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(leftSpan, 0.42, 0.16), trimMat);
    trimL.position.set(r.xMin + leftSpan / 2, 0.21, r.zMin + 0.06);
    this.scene.add(trimL);
    const trimR = new THREE.Mesh(new THREE.BoxGeometry(rightSpan, 0.42, 0.16), trimMat);
    trimR.position.set(goal.x + holeHalfW + rightSpan / 2, 0.21, r.zMin + 0.06);
    this.scene.add(trimR);
  }

  _buildPlayableSurfaces() {
    const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xe9dbc2, roughness: 0.52 });
    const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x8d6342, roughness: 0.78 });
    const cabinetDoorMat = new THREE.MeshStandardMaterial({ color: 0x7a5335, roughness: 0.72 });
    const knobMat = new THREE.MeshStandardMaterial({ color: 0xe6b655, metalness: 0.65, roughness: 0.3 });
    const tableWoodMat = new THREE.MeshStandardMaterial({ map: this.texWood, roughness: 0.62 });

    this.level.surfaces.forEach((s) => {
      if (s.style === 'countertop') {
        const w = s.xMax - s.xMin;
        const d = s.zMax - s.zMin;
        const cx = (s.xMin + s.xMax) / 2;
        const cz = (s.zMin + s.zMax) / 2;

        // 台面板严密贴死左墙（左端多延 0.12 吃进墙内，彻底消除悬空缝隙！）
        const top = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.28, d), counterTopMat)
        );
        top.position.set(cx - 0.04, s.y - 0.14, cz);
        top.receiveShadow = true;
        top.castShadow = true;
        this.scene.add(top);

        // 下方橱柜体严密贴墙落地
        const bodyH = s.y - 0.28;
        const body = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, bodyH, d - 0.08), cabinetMat)
        );
        body.position.set(cx - 0.1, bodyH / 2, cz);
        body.receiveShadow = true;
        body.castShadow = true;
        this.scene.add(body);

        // 橱柜门板与黄铜拉手
        const doorCount = Math.max(2, Math.floor(d / 3.6));
        const doorLen = (d - 0.4) / doorCount;
        for (let i = 0; i < doorCount; i++) {
          const dz = s.zMin + 0.2 + (i + 0.5) * doorLen;
          const door = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, bodyH - 0.5, doorLen - 0.3),
            cabinetDoorMat
          );
          door.position.set(s.xMax - 0.08, bodyH / 2 + 0.05, dz);
          this.scene.add(door);

          const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), knobMat);
          knob.position.set(s.xMax + 0.02, bodyH * 0.72, dz + doorLen * 0.22);
          this.scene.add(knob);
        }
      } else if (s.style === 'cuttingBoard') {
        // 2. 巨型斜放木质砧板（加入射线防遮挡列表）
        const w = s.xMax - s.xMin;
        const dz = s.zStart - s.zEnd;
        const dy = s.yStart - s.yEnd;
        const len = Math.hypot(dz, dy);
        const angle = Math.atan2(dy, dz);
        const cx = (s.xMin + s.xMax) / 2;
        const cz = (s.zStart + s.zEnd) / 2;
        const cy = (s.yStart + s.yEnd) / 2;

        const boardGroup = new THREE.Group();
        boardGroup.position.set(cx, cy - 0.11, cz);
        boardGroup.rotation.x = -angle;

        const board = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, len + 0.18), tableWoodMat)
        );
        board.receiveShadow = true;
        board.castShadow = true;
        boardGroup.add(board);

        const edgeMat = new THREE.MeshStandardMaterial({ color: 0x8e5628, roughness: 0.7 });
        [-w / 2 + 0.09, w / 2 - 0.09].forEach((ex) => {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, len + 0.18), edgeMat);
          trim.position.x = ex;
          boardGroup.add(trim);
        });

        const handleSlot = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.24, 0.26),
          new THREE.MeshStandardMaterial({ color: 0x452711, roughness: 0.9 })
        );
        handleSlot.position.set(0, 0.01, len * 0.42);
        boardGroup.add(handleSlot);

        this.scene.add(boardGroup);
      } else if (s.style === 'table') {
        // 3. 巨人木质餐桌 + 厚实桌腿 + 红白格纹桌布
        const w = s.xMax - s.xMin;
        const d = s.zMax - s.zMin;
        const cx = (s.xMin + s.xMax) / 2;
        const cz = (s.zMin + s.zMax) / 2;

        const tabletop = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, d), tableWoodMat)
        );
        tabletop.position.set(cx, s.y - 0.13, cz);
        tabletop.receiveShadow = true;
        tabletop.castShadow = true;
        this.scene.add(tabletop);

        const clothTop = new THREE.Mesh(
          new THREE.BoxGeometry(w - 0.24, 0.035, d - 0.2),
          new THREE.MeshStandardMaterial({ map: this.texCloth, roughness: 0.85 })
        );
        clothTop.position.set(cx, s.y + 0.006, cz);
        clothTop.receiveShadow = true;
        this.scene.add(clothTop);

        // 桌面两侧自然垂落花边
        const drapeMat = new THREE.MeshStandardMaterial({
          map: this.texCloth,
          roughness: 0.85,
          side: THREE.DoubleSide
        });
        [s.xMin + 0.1, s.xMax - 0.1].forEach((sideX) => {
          const geo = new THREE.PlaneGeometry(d - 0.2, 0.68, 22, 2);
          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const px = pos.getX(i);
            const py = pos.getY(i);
            const wave = Math.sin(px * 2.4) * 0.07 * (0.5 - py / 0.68);
            pos.setZ(i, wave);
          }
          geo.computeVertexNormals();
          const skirt = new THREE.Mesh(geo, drapeMat);
          skirt.rotation.y = Math.PI / 2;
          skirt.position.set(sideX, s.y - 0.34, cz);
          this.scene.add(skirt);
        });

        const legMat = new THREE.MeshStandardMaterial({ color: 0x754925, roughness: 0.72 });
        const legOffsets = [
          [s.xMin + 0.5, s.zMin + 0.7],
          [s.xMax - 0.5, s.zMin + 0.7],
          [s.xMin + 0.5, s.zMax - 0.7],
          [s.xMax - 0.5, s.zMax - 0.7]
        ];
        legOffsets.forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, s.y - 0.24, 8), legMat);
          leg.position.set(lx, (s.y - 0.24) / 2, lz);
          leg.castShadow = true;
          this.scene.add(leg);
        });
      } else if (s.style === 'tablecloth') {
        // 4. 纯净无穿模的褶皱桌布滑道（彻底移除原捅穿布面的灰白支撑盒！）
        const w = s.xMax - s.xMin;
        const dz = s.zStart - s.zEnd;
        const dy = s.yStart - s.yEnd;
        const len = Math.hypot(dz, dy);
        const angle = Math.atan2(dy, dz);
        const cx = (s.xMin + s.xMax) / 2;
        const cz = (s.zStart + s.zEnd) / 2;
        const cy = (s.yStart + s.yEnd) / 2;

        const geo = new THREE.PlaneGeometry(w + 0.24, len + 0.3, 22, 14);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          const edgeFactor = Math.min(1, Math.abs(px) / (w * 0.45));
          // 柔和流畅的立体布料褶皱（完全单层完整布面，绝不出现撕裂灰条！）
          const fold = Math.sin(px * 4.2 + py * 0.45) * 0.055 * (0.3 + edgeFactor * 0.7);
          pos.setZ(i, fold);
        }
        geo.computeVertexNormals();

        const clothRamp = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({
            map: this.texCloth,
            roughness: 0.88,
            side: THREE.DoubleSide
          })
        );
        clothRamp.position.set(cx, cy + 0.015, cz);
        clothRamp.rotation.x = -Math.PI / 2 - angle;
        clothRamp.receiveShadow = true;
        clothRamp.castShadow = true;
        this.scene.add(clothRamp);
      }
    });

    // 刀叉缝隙下方底柜（与左墙严密贴合，仅在台面层留出真实缝隙）
    const gapCabinet = this._addCameraCollider(
      new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.85, 2.0), cabinetMat)
    );
    gapCabinet.position.set(-4.4, 0.925, -14.68);
    this.scene.add(gapCabinet);
  }
  _buildKitchenProps() {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._buildKitchenProps.apply(this, arguments);
  }

  _buildWallClock(x, y, z) {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._buildWallClock.apply(this, arguments);
  }

  _buildVintageFridge(x, y, z) {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._buildVintageFridge.apply(this, arguments);
  }

  _buildNightWindow(x, y, z) {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._buildNightWindow.apply(this, arguments);
  }

  _buildChair(x, y, z, rotY) {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._buildChair.apply(this, arguments);
  }

  _buildMouseHole() {
    // 视觉实现见 SceneProps 模块；此处仅转发，保证原型方法名与行为 100% 不变
    return window.CheeseCourier.SceneProps._buildMouseHole.apply(this, arguments);
  }

  /**
   * 移动端静态场景轻量化：
   * - 将大面积非金属背景 MeshStandardMaterial 转为超轻 MeshLambertMaterial（片元开销降 3~4 倍）
   * - 关闭静态背景大物件的 castShadow（保留 receiveShadow 正常承接主角与障碍物的阴影）
   */
  _optimizeForMobile() {
    const converted = new Map();
    const toLambert = (mat) => {
      if (!mat || !mat.isMeshStandardMaterial || mat.metalness >= 0.55) return mat;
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

    this.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = false;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(toLambert);
      } else {
        obj.material = toLambert(obj.material);
      }
    });
  }

  _buildCastleTextures() {
    return window.CheeseCourier.CastleSceneBuilder._buildCastleTextures.apply(this, arguments);
  }

  _buildCastleLighting() {
    return window.CheeseCourier.CastleSceneBuilder._buildCastleLighting.apply(this, arguments);
  }

  _buildCastleShell() {
    return window.CheeseCourier.CastleSceneBuilder._buildCastleShell.apply(this, arguments);
  }

  _buildCastleSurfaces() {
    return window.CheeseCourier.CastleSceneBuilder._buildCastleSurfaces.apply(this, arguments);
  }

  _buildCastleProps() {
    return window.CheeseCourier.CastleSceneBuilder._buildCastleProps.apply(this, arguments);
  }

  _buildCastleGoalHearth() {
    return window.CheeseCourier.CastleSceneBuilder._buildCastleGoalHearth.apply(this, arguments);
  }

  /**
   * 实时开关「迷雾极暗模式」：同时支持厨房与古堡两关，切换即时生效且零帧率损耗
   */
  setDarkFogMode(enabled) {
    this.darkFogMode = !!enabled;
    if (this.theme === 'castle') {
      window.CheeseCourier.CastleSceneBuilder.setDarkFogMode.call(this, this.darkFogMode);
      return;
    }

    const dark = this.darkFogMode;
    if (this.scene.background && this.scene.background.isColor) {
      this.scene.background.setHex(dark ? 0x04060b : 0x161d2e);
    }
    if (this.scene.fog) {
      this.scene.fog.color.setHex(dark ? 0x04060c : 0x171f31);
      this.scene.fog.density = dark ? 0.068 : 0.0085;
    }
    const scale = dark ? 0.14 : 1.0;
    for (let i = 0; i < this.kitchenBaseLights.length; i++) {
      const item = this.kitchenBaseLights[i];
      item.light.intensity = item.baseIntensity * scale;
    }
    if (this.playerAuraLight) {
      this.playerAuraLight.intensity = dark ? 8.8 : 0;
      this.playerAuraLight.distance = dark ? 6.6 : 6.8;
    }
  }

  update(dt, time, playerPos = null, opts = {}) {
    if (this.theme === 'castle') {
      window.CheeseCourier.CastleSceneBuilder.update.call(this, dt, time, playerPos, opts);
    } else {
      if (this.clockHands) {
        const now = new Date();
        const sec = now.getSeconds() + now.getMilliseconds() / 1000;
        const min = now.getMinutes() + sec / 60;
        const hr = (now.getHours() % 12) + min / 60;
        this.clockHands.secHand.rotation.z = -(sec / 60) * Math.PI * 2;
        this.clockHands.minHand.rotation.z = -(min / 60) * Math.PI * 2;
        this.clockHands.hourHand.rotation.z = -(hr / 12) * Math.PI * 2;
      }

      for (let i = 0; i < this.hangingUtensils.length; i++) {
        const u = this.hangingUtensils[i];
        u.pivot.rotation.z = Math.sin(time * 1.1 + u.phase) * 0.05;
      }

      for (let i = 0; i < this.windowStars.length; i++) {
        const s = this.windowStars[i];
        const sc = 0.6 + 0.55 * Math.abs(Math.sin(time * 2.2 + s.phase));
        s.mesh.scale.setScalar(sc);
      }

      if (this.sinkDrop) {
        const cycle = (time * 0.65) % 1;
        this.sinkDrop.position.y = 1.48 - cycle * cycle * 1.35;
        this.sinkDrop.scale.setScalar(cycle < 0.85 ? 1 : 0.2);
      }

      if (this.goalLight) {
        const baseGoal = this.darkFogMode ? 12 : 26;
        this.goalLight.intensity = baseGoal + Math.sin(time * 3.4) * (this.darkFogMode ? 2.5 : 5.0);
      }

      if (this.playerAuraLight && this.darkFogMode && playerPos) {
        this.playerAuraLight.position.set(playerPos.x, playerPos.y + 1.32, playerPos.z - 0.5);
      }
    }

    // 移动端动态跟随暖灯 + 紧跟玩家的 512 阴影相机（阴影更清晰且大幅裁剪远处 Draw Call）
    if (this.mobile && playerPos) {
      if (this.mobileWarmLight && this.mobileWarmAnchors) {
        const anchors = this.mobileWarmAnchors;
        const pz = playerPos.z;
        let a = anchors[0];
        let b = anchors[0];
        let t = 0;
        if (pz <= anchors[anchors.length - 1].z) {
          a = b = anchors[anchors.length - 1];
        } else {
          for (let i = 0; i < anchors.length - 1; i++) {
            if (pz <= anchors[i].z && pz >= anchors[i + 1].z) {
              a = anchors[i];
              b = anchors[i + 1];
              t = (anchors[i].z - pz) / Math.max(0.001, anchors[i].z - anchors[i + 1].z);
              break;
            }
          }
        }
        const tx = a.x + (b.x - a.x) * t;
        const ty = a.y + (b.y - a.y) * t;
        const tz = a.z + (b.z - a.z) * t;
        const warmScale = this.darkFogMode ? (this.theme === 'castle' ? 0.26 : 0.14) : 1.0;
        const ti = (a.intensity + (b.intensity - a.intensity) * t + (pz < -55 ? Math.sin(time * 3.4) * 4.0 : 0)) * warmScale;
        const td = a.distance + (b.distance - a.distance) * t;
        const k = Math.min(1, dt * 6);
        this.mobileWarmLight.position.x += (tx - this.mobileWarmLight.position.x) * k;
        this.mobileWarmLight.position.y += (ty - this.mobileWarmLight.position.y) * k;
        this.mobileWarmLight.position.z += (tz - this.mobileWarmLight.position.z) * k;
        this.mobileWarmLight.intensity += (ti - this.mobileWarmLight.intensity) * k;
        this.mobileWarmLight.distance += (td - this.mobileWarmLight.distance) * k;
      }

      if (this.moonLight) {
        // 按 0.25 单位量化步进防阴影边缘抖动
        const qx = Math.round(playerPos.x * 4) * 0.25;
        const qy = Math.round(playerPos.y * 4) * 0.25;
        const qz = Math.round(playerPos.z * 4) * 0.25;
        this.moonLight.target.position.set(qx, qy, qz);
        this.moonLight.position.set(qx + 16, qy + 13, qz + 4);
        this.moonLight.target.updateMatrixWorld();
      }
    }
  }
};
