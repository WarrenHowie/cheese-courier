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

    this._buildTextures();
    this._buildLighting();
    this._buildRoomShell();
    this._buildPlayableSurfaces();
    this._buildKitchenProps();
    this._buildMouseHole();
    if (this.mobile) {
      this._optimizeForMobile();
    }
  }

  _addCameraCollider(mesh) {
    this.cameraColliders.push(mesh);
    return mesh;
  }

  _makeCanvasTexture(size, drawFn, repeatX = 1, repeatY = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = this.mobile ? 1 : 4;
    return tex;
  }

  _buildTextures() {
    // 1. 复古格纹厨房地砖纹理（放大地砖尺度匹配巨人厨房）
    this.texFloor = this._makeCanvasTexture(256, (ctx, s) => {
      const half = s / 2;
      ctx.fillStyle = '#ddd2bc';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#8b9987';
      ctx.fillRect(0, 0, half, half);
      ctx.fillRect(half, half, half, half);
      ctx.strokeStyle = 'rgba(72, 60, 48, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, half - 4, half - 4);
      ctx.strokeRect(half + 2, 2, half - 4, half - 4);
      ctx.strokeRect(2, half + 2, half - 4, half - 4);
      ctx.strokeRect(half + 2, half + 2, half - 4, half - 4);
    }, 9, 36);

    // 2. 温暖复古瓷砖防溅墙纹理
    this.texBacksplash = this._makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#efe2ca';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#c9b496';
      ctx.lineWidth = 3;
      const rows = 4;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s, y);
        ctx.stroke();
        const offset = (r % 2) * (s / 4);
        for (let c = 0; c < 2; c++) {
          const x = (c * s / 2 + offset) % s;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + rh);
          ctx.stroke();
        }
      }
    }, 12, 3);

    // 3. 温暖木纹纹理（巨型砧板 & 餐桌）
    this.texWood = this._makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#b97c46';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(90, 48, 18, 0.14)' : 'rgba(255, 224, 178, 0.12)';
        ctx.fillRect(0, i * (s / 16), s, s / 32);
      }
      ctx.strokeStyle = 'rgba(72, 38, 12, 0.25)';
      ctx.lineWidth = 2;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * (s / 4));
        ctx.lineTo(s, i * (s / 4));
        ctx.stroke();
      }
    }, 2, 4);

    // 4. 红白法式格纹桌布纹理
    this.texCloth = this._makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#faf3e6';
      ctx.fillRect(0, 0, s, s);
      const step = s / 4;
      ctx.fillStyle = 'rgba(209, 78, 72, 0.45)';
      for (let i = 0; i < 4; i += 2) {
        ctx.fillRect(i * step, 0, step, s);
        ctx.fillRect(0, i * step, s, step);
      }
      ctx.fillStyle = 'rgba(182, 52, 48, 0.5)';
      for (let x = 0; x < 4; x += 2) {
        for (let y = 0; y < 4; y += 2) {
          ctx.fillRect(x * step, y * step, step, step);
        }
      }
    }, 3, 5);
  }

  _buildLighting() {
    this.scene.background = new THREE.Color(0x161d2e);
    this.scene.fog = new THREE.FogExp2(0x171f31, 0.0085);

    if (this.mobile) {
      // 移动端 60fps 精简光照：1 半球光 + 1 盏随玩家区段平滑跟随的暖黄吊灯点光 + 1 盏紧跟玩家的 512 月光阴影
      const hemi = new THREE.HemisphereLight(0xaac3e8, 0x8f6946, 1.08);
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

      const moonLight = new THREE.DirectionalLight(0x8ec0ff, 1.28);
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
    const hemi = new THREE.HemisphereLight(0x9cb8e4, 0x735237, 0.84);
    this.scene.add(hemi);

    // 2. 起点吊灯暖光补光（照亮小鼠与奶酪轮各个角度）
    const startWarm = new THREE.PointLight(0xffcb80, 32, 26, 1.3);
    startWarm.position.set(-2.5, 7.6, 3.8);
    this.scene.add(startWarm);
    this._createPendantFixture(-2.5, 8.2, 3.8);

    // 3. 主暖黄吊灯（单次 SpotLight 柔影 1024×1024，稳跑 60fps）
    const mainSpot = new THREE.SpotLight(0xffbe63, 78, 36, Math.PI * 0.45, 0.72, 1.2);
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

    const mainBounce = new THREE.PointLight(0xffb85c, 24, 28, 1.35);
    mainBounce.position.set(-2.6, 7.7, -10.8);
    this.scene.add(mainBounce);
    this._createPendantFixture(-2.6, 8.2, -10.8);

    // 4. 巨人餐桌上方暖黄吊灯（无额外阴影开销，温暖照亮茶杯/方糖/捕鼠夹）
    const tableLamp = new THREE.PointLight(0xffbe68, 48, 34, 1.25);
    tableLamp.position.set(-1.6, 7.6, -33.5);
    this.scene.add(tableLamp);
    this._createPendantFixture(-1.6, 8.0, -33.5);

    // 地板后段暖光补光
    const floorWarm = new THREE.PointLight(0xffca80, 26, 26, 1.3);
    floorWarm.position.set(-1.6, 5.8, -53.5);
    this.scene.add(floorWarm);

    // 5. 窗外偏冷的蓝色月光（平行光，与暖黄吊灯形成迷人冷暖对比 + 全场景柔和阴影）
    const moonLight = new THREE.DirectionalLight(0x88bcff, 1.25);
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
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const cordH = Math.max(1.2, this.level.room.yCeil - y);
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, cordH, 6),
      new THREE.MeshStandardMaterial({ color: 0x3b2f2a, roughness: 0.8 })
    );
    cord.position.y = cordH / 2 + 0.35;
    g.add(cord);

    // 放大巨型暖色复古灯罩
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(1.05, 0.72, 14, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xc97b3e,
        roughness: 0.45,
        metalness: 0.25,
        side: THREE.DoubleSide
      })
    );
    shade.position.y = 0.36;
    g.add(shade);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff1ba })
    );
    bulb.position.y = 0.06;
    g.add(bulb);

    this.scene.add(g);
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
    // 1. 巨型上排吊柜（加入射线防穿墙，贴左墙不再悬空）
    const upperMat = new THREE.MeshStandardMaterial({ color: 0x865d3d, roughness: 0.75 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x67452b, roughness: 0.75 });
    const knobMat = new THREE.MeshStandardMaterial({ color: 0xe6b655, metalness: 0.6, roughness: 0.35 });

    [-1.4, -10.0].forEach((uz) => {
      const box = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.6, 5.6), upperMat));
      box.position.set(-6.35, 8.2, uz);
      box.castShadow = true;
      this.scene.add(box);

      [-1.3, 1.3].forEach((off) => {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 2.35), trimMat);
        door.position.set(-5.46, 8.2, uz + off);
        this.scene.add(door);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), knobMat);
        knob.position.set(-5.36, 7.6, uz + off * 0.3);
        this.scene.add(knob);
      });
    });

    // 2. 巨型煤气灶台 + 巨型铜汤锅（位置 (-5.95, 3.6, -0.5) 严格对齐硬碰撞体 stove_pot！）
    const stoveGroup = new THREE.Group();
    stoveGroup.position.set(-5.95, 3.62, -0.5);
    const stovePlate = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.12, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x383a40, roughness: 0.5, metalness: 0.45 })
    );
    stoveGroup.add(stovePlate);

    const grateMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.7 });
    [0, 1.05].forEach((bz) => {
      const burner = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.065, 6, 14), grateMat);
      burner.rotation.x = Math.PI / 2;
      burner.position.set(0, 0.09, bz);
      stoveGroup.add(burner);
    });
    const flame = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.04, 6, 14),
      new THREE.MeshBasicMaterial({ color: 0x55c4ff })
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(0, 0.09, 0);
    stoveGroup.add(flame);

    // 巨型铜锅（半径 0.68，总高 1.52，小鼠抬头看像一座铜塔！）
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.64, 1.08, 14),
      new THREE.MeshStandardMaterial({ color: 0xc97343, metalness: 0.6, roughness: 0.35 })
    );
    pot.position.set(0, 0.64, 0);
    pot.castShadow = true;
    pot.receiveShadow = true;
    stoveGroup.add(pot);

    // 铜锅双耳提手
    [-0.72, 0.72].forEach((hz) => {
      const ear = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.04, 6, 10, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x7c4120, metalness: 0.5, roughness: 0.4 })
      );
      ear.rotation.y = Math.PI / 2;
      ear.position.set(0, 0.92, hz);
      stoveGroup.add(ear);
    });

    const lid = new THREE.Mesh(
      new THREE.ConeGeometry(0.72, 0.28, 14),
      new THREE.MeshStandardMaterial({ color: 0xd98757, metalness: 0.6, roughness: 0.35 })
    );
    lid.position.set(0, 1.32, 0);
    stoveGroup.add(lid);
    const lidKnob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), knobMat);
    lidKnob.position.set(0, 1.48, 0);
    stoveGroup.add(lidKnob);
    this.scene.add(stoveGroup);

    // 3. 巨型不锈钢水槽与高拱水龙头（底座 (-6.35, 3.6, -14.6) 严格对齐硬碰撞体 sink_faucet！）
    const sinkGroup = new THREE.Group();
    sinkGroup.position.set(-6.35, 3.62, -14.6);
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xbec7cf, metalness: 0.75, roughness: 0.25 });
    const sinkBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.16, 10), metalMat);
    sinkBase.position.y = 0.08;
    sinkGroup.add(sinkBase);
    const faucetStem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.65, 10), metalMat);
    faucetStem.position.set(0, 0.9, 0);
    faucetStem.castShadow = true;
    sinkGroup.add(faucetStem);
    const faucetArch = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.1, 8, 12, Math.PI), metalMat);
    faucetArch.position.set(0.45, 1.68, 0);
    sinkGroup.add(faucetArch);
    this.sinkDrop = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x99e0ff })
    );
    this.sinkDrop.position.set(0.9, 1.4, 0);
    sinkGroup.add(this.sinkDrop);
    this.scene.add(sinkGroup);

    // 4. 巨型墙面挂钩与摇晃锅铲/汤勺/打蛋器
    const rackZ = -5.8;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.4, 8), knobMat);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(-7.05, 6.25, rackZ);
    this.scene.add(rod);

    const handleMat = new THREE.MeshStandardMaterial({ color: 0x9c5a2c, roughness: 0.7 });
    [
      { z: rackZ - 1.3, kind: 'spatula' },
      { z: rackZ, kind: 'ladle' },
      { z: rackZ + 1.3, kind: 'whisk' }
    ].forEach((u, idx) => {
      const pivot = new THREE.Group();
      pivot.position.set(-7.0, 6.2, u.z);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.95, 6), handleMat);
      stick.position.y = -0.5;
      pivot.add(stick);
      if (u.kind === 'spatula') {
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.42), metalMat);
        head.position.y = -1.2;
        pivot.add(head);
      } else if (u.kind === 'ladle') {
        const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), metalMat);
        bowl.rotation.z = Math.PI;
        bowl.position.y = -1.16;
        pivot.add(bowl);
      } else {
        const loop = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), metalMat);
        loop.scale.set(0.7, 1.45, 0.7);
        loop.position.y = -1.2;
        pivot.add(loop);
      }
      this.scene.add(pivot);
      this.hangingUtensils.push({ pivot, phase: idx * 1.4 });
    });

    // 5. 巨型复古走针挂钟（完全无遮挡！）
    this._buildWallClock(-7.08, 6.55, -18.5);

    // 6. 巨型复古薄荷绿冰箱 + 彩色冰箱贴（加入射线防穿墙）
    this._buildVintageFridge(6.3, 0, -9.2);

    // 7. 巨型月夜窗户 + 窗台大盆栽 + 明月与闪烁星星
    this._buildNightWindow(8.4, 5.2, -31.8);

    // 8. 餐桌旁的两把高大木质餐椅
    this._buildChair(3.35, 0, -30.5, -Math.PI / 2 + 0.14);
    this._buildChair(3.35, 0, -37.6, -Math.PI / 2 - 0.12);

    // 9. 左侧墙角大壁柜（紧邻老鼠洞左侧）
    const cornerShelf = this._addCameraCollider(
      new THREE.Mesh(
        new THREE.BoxGeometry(2.3, 4.6, 1.6),
        new THREE.MeshStandardMaterial({ color: 0x7b5234, roughness: 0.8 })
      )
    );
    cornerShelf.position.set(-5.7, 2.3, -60.3);
    cornerShelf.castShadow = true;
    this.scene.add(cornerShelf);
  }

  _buildWallClock(x, y, z) {
    const clock = new THREE.Group();
    clock.position.set(x, y, z);
    clock.rotation.y = Math.PI / 2;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 0.18, 18),
      new THREE.MeshStandardMaterial({ color: 0xb87634, metalness: 0.4, roughness: 0.45 })
    );
    rim.rotation.x = Math.PI / 2;
    clock.add(rim);

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(1.02, 18),
      new THREE.MeshStandardMaterial({ color: 0xfef4dc, roughness: 0.6 })
    );
    face.position.z = 0.1;
    clock.add(face);

    const tickMat = new THREE.MeshBasicMaterial({ color: 0x453020 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(i % 3 === 0 ? 0.08 : 0.04, 0.15, 0.02), tickMat);
      tick.position.set(Math.sin(a) * 0.82, Math.cos(a) * 0.82, 0.11);
      tick.rotation.z = -a;
      clock.add(tick);
    }

    const makeHand = (len, width, color, zOff) => {
      const pivot = new THREE.Group();
      pivot.position.z = zOff;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(width, len, 0.025),
        new THREE.MeshBasicMaterial({ color })
      );
      bar.position.y = len * 0.42;
      pivot.add(bar);
      clock.add(pivot);
      return pivot;
    };

    const hourHand = makeHand(0.5, 0.08, 0x2b1d14, 0.13);
    const minHand = makeHand(0.72, 0.055, 0x2b1d14, 0.145);
    const secHand = makeHand(0.82, 0.03, 0xd6453a, 0.16);

    const centerPin = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xd6453a })
    );
    centerPin.position.z = 0.17;
    clock.add(centerPin);

    this.scene.add(clock);
    this.clockHands = { hourHand, minHand, secHand };
  }

  _buildVintageFridge(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const mintMat = new THREE.MeshStandardMaterial({ color: 0xa6cdb9, roughness: 0.4, metalness: 0.1 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce4ea, metalness: 0.8, roughness: 0.2 });

    const body = this._addCameraCollider(new THREE.Mesh(new THREE.BoxGeometry(3.4, 6.8, 3.6), mintMat));
    body.position.y = 3.4;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const seam = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.06, 3.56),
      new THREE.MeshStandardMaterial({ color: 0x628070 })
    );
    seam.position.set(-1.71, 4.8, 0);
    g.add(seam);

    [5.55, 3.7].forEach((hy) => {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.96, 0.16), chromeMat);
      handle.position.set(-1.8, hy, 1.3);
      g.add(handle);
    });

    const note = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.72, 0.58),
      new THREE.MeshStandardMaterial({ color: 0xfff3b0, roughness: 0.85 })
    );
    note.position.set(-1.72, 4.05, -0.45);
    note.rotation.x = 0.1;
    g.add(note);

    const magnets = [
      { y: 4.42, z: -0.45, color: 0xe64b4b, geo: new THREE.SphereGeometry(0.13, 7, 6) },
      { y: 5.75, z: -0.75, color: 0xffd147, geo: new THREE.OctahedronGeometry(0.19, 0) },
      { y: 5.35, z: 0.22, color: 0x4da6ff, geo: new THREE.CylinderGeometry(0.15, 0.15, 0.06, 8) },
      { y: 3.15, z: -0.75, color: 0xff8fab, geo: new THREE.DodecahedronGeometry(0.16, 0) },
      { y: 3.55, z: 0.35, color: 0x70c76e, geo: new THREE.BoxGeometry(0.06, 0.26, 0.26) }
    ];
    magnets.forEach((m) => {
      const mesh = new THREE.Mesh(m.geo, new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.45 }));
      mesh.position.set(-1.74, m.y, m.z);
      if (m.geo instanceof THREE.CylinderGeometry) mesh.rotation.z = Math.PI / 2;
      g.add(mesh);
    });

    this.scene.add(g);
  }

  _buildNightWindow(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(11.0, 5.2),
      new THREE.MeshBasicMaterial({ color: 0x0b1633 })
    );
    sky.rotation.y = -Math.PI / 2;
    sky.position.x = 1.7;
    g.add(sky);

    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 18),
      new THREE.MeshBasicMaterial({ color: 0xe8f3ff })
    );
    moon.rotation.y = -Math.PI / 2;
    moon.position.set(1.62, 1.05, -1.8);
    g.add(moon);

    const moonHalo = new THREE.Mesh(
      new THREE.CircleGeometry(1.85, 18),
      new THREE.MeshBasicMaterial({ color: 0x7fb4ff, transparent: true, opacity: 0.22 })
    );
    moonHalo.rotation.y = -Math.PI / 2;
    moonHalo.position.set(1.64, 1.05, -1.8);
    g.add(moonHalo);

    const starGeo = new THREE.OctahedronGeometry(0.1, 0);
    const starCoords = [
      [1.4, 2.7], [0.5, 1.7], [1.7, 0.4], [-0.5, 3.1],
      [0.9, -3.7], [-0.3, -2.7], [1.7, -4.0], [0.2, 4.0], [-0.7, 0.5]
    ];
    starCoords.forEach(([sy, sz], i) => {
      const sm = new THREE.Mesh(
        starGeo,
        new THREE.MeshBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.85 })
      );
      sm.position.set(1.58, sy, sz);
      g.add(sm);
      this.windowStars.push({ mesh: sm, phase: i * 0.9 });
    });

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.78 });
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 10.6), frameMat);
    sill.position.set(0.05, -2.15, 0);
    sill.receiveShadow = true;
    g.add(sill);

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 10.6), frameMat);
    topBar.position.set(0.2, 2.4, 0);
    g.add(topBar);

    [-5.1, 0, 5.1].forEach((vz) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.7, 0.24), frameMat);
      post.position.set(0.2, 0.14, vz);
      g.add(post);
    });
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 10.2), frameMat);
    midBar.position.set(0.2, 0.28, 0);
    g.add(midBar);

    // 窗台放大盆栽
    const potGroup = new THREE.Group();
    potGroup.position.set(-0.08, -2.02, 2.3);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.34, 0.68, 8),
      new THREE.MeshStandardMaterial({ color: 0xc26943, roughness: 0.8 })
    );
    pot.position.y = 0.34;
    potGroup.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x5c9e59, roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.86, 5), leafMat);
      leaf.position.set(Math.cos(a) * 0.2, 0.88, Math.sin(a) * 0.2);
      leaf.rotation.z = -Math.cos(a) * 0.45;
      leaf.rotation.x = Math.sin(a) * 0.45;
      potGroup.add(leaf);
    }
    g.add(potGroup);

    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 13.0),
      new THREE.MeshBasicMaterial({
        color: 0x8cc0ff,
        transparent: true,
        opacity: 0.045,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    beam.position.set(-4.8, -1.8, 0);
    beam.rotation.y = Math.PI / 2;
    beam.rotation.x = -0.52;
    g.add(beam);

    this.scene.add(g);
  }

  _buildChair(x, y, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const mat = new THREE.MeshStandardMaterial({ color: 0x7c4f2b, roughness: 0.75 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 1.5), mat);
    seat.position.y = 1.25;
    seat.castShadow = true;
    g.add(seat);
    [[-0.58, -0.58], [0.58, -0.58], [-0.58, 0.58], [0.58, 0.58]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 1.25, 6), mat);
      leg.position.set(lx, 0.62, lz);
      g.add(leg);
    });
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.55, 0.15), mat);
    back.position.set(0, 2.1, -0.68);
    back.castShadow = true;
    g.add(back);
    this.scene.add(g);
  }

  /**
   * 高挑温馨墙角老鼠洞：净高 2.25（比 1.48 高的小鼠+奶酪轮多出 52% 余量！）+ 真实内凹暖光隧道
   */
  _buildMouseHole() {
    const goal = this.level.goal;
    const hw = (goal.archWidth || 1.85) / 2;      // 0.925
    const archR = hw;                             // 拱顶半圆半径 0.925
    const straightH = (goal.archHeight || 2.25) - archR; // 1.325 -> 拱顶净高精确 = 2.25！

    const g = new THREE.Group();
    g.position.set(goal.x, goal.y, this.level.room.zMin);

    // 立体拱形木质外框
    const frameThick = 0.24;
    const archShape = new THREE.Shape();
    archShape.moveTo(-(hw + frameThick), 0);
    archShape.lineTo(-(hw + frameThick), straightH);
    archShape.absarc(0, straightH, hw + frameThick, Math.PI, 0, true);
    archShape.lineTo(hw + frameThick, 0);
    archShape.closePath();

    const holePath = new THREE.Path();
    holePath.moveTo(-hw, 0);
    holePath.lineTo(-hw, straightH);
    holePath.absarc(0, straightH, archR, Math.PI, 0, true);
    holePath.lineTo(hw, 0);
    archShape.holes.push(holePath);

    const frame = new THREE.Mesh(
      new THREE.ExtrudeGeometry(archShape, { depth: 0.34, bevelEnabled: false }),
      new THREE.MeshStandardMaterial({ color: 0x6b4122, roughness: 0.72 })
    );
    frame.position.z = -0.14;
    frame.castShadow = true;
    g.add(frame);

    // 真实向里凹进的温馨暖光小窝隧道（小鼠可以完整滚进洞里绝不穿墙也不穿头！）
    const tunnelDepth = 1.9;
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xd69644,
      emissive: 0x7c4810,
      emissiveIntensity: 0.45,
      roughness: 0.85,
      side: THREE.DoubleSide
    });
    const floorIn = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, tunnelDepth), wallMat);
    floorIn.rotation.x = -Math.PI / 2;
    floorIn.position.set(0, 0.01, -tunnelDepth / 2);
    g.add(floorIn);

    const sideL = new THREE.Mesh(new THREE.PlaneGeometry(tunnelDepth, straightH + archR), wallMat);
    sideL.rotation.y = Math.PI / 2;
    sideL.position.set(-hw, (straightH + archR) / 2, -tunnelDepth / 2);
    g.add(sideL);

    const sideR = new THREE.Mesh(new THREE.PlaneGeometry(tunnelDepth, straightH + archR), wallMat);
    sideR.rotation.y = -Math.PI / 2;
    sideR.position.set(hw, (straightH + archR) / 2, -tunnelDepth / 2);
    g.add(sideR);

    // 填补远墙洞顶矩形缺口与圆拱外沿之间的两个墙角三角，消除拱顶缝隙
    const spandrelShape = new THREE.Shape();
    spandrelShape.moveTo(-hw - 0.08, straightH);
    spandrelShape.lineTo(-hw - 0.08, straightH + archR + 0.08);
    spandrelShape.lineTo(hw + 0.08, straightH + archR + 0.08);
    spandrelShape.lineTo(hw + 0.08, straightH);
    spandrelShape.absarc(0, straightH, archR + 0.01, 0, Math.PI, false);
    spandrelShape.closePath();
    const spandrel = new THREE.Mesh(
      new THREE.ShapeGeometry(spandrelShape),
      new THREE.MeshStandardMaterial({ color: 0x6f6052, roughness: 0.92, side: THREE.DoubleSide })
    );
    spandrel.position.z = -0.02;
    g.add(spandrel);

    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(archR, archR, tunnelDepth, 16, 1, true, Math.PI / 2, Math.PI),
      wallMat
    );
    dome.rotation.x = Math.PI / 2;
    dome.position.set(0, straightH, -tunnelDepth / 2);
    g.add(dome);

    // 最深处的柔和暖金背景光面
    const backGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(hw * 2.1, straightH + archR + 0.1),
      new THREE.MeshBasicMaterial({ color: 0xffd97d })
    );
    backGlow.position.set(0, (straightH + archR) / 2, -tunnelDepth + 0.05);
    g.add(backGlow);

    // 洞口前温馨小门垫
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.04, 1.3),
      new THREE.MeshStandardMaterial({ color: 0xc95544, roughness: 0.95 })
    );
    matMesh.position.set(0, 0.02, 0.95);
    matMesh.receiveShadow = true;
    g.add(matMesh);

    const matBorder = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 0.046, 0.98),
      new THREE.MeshStandardMaterial({ color: 0xf4dfb4, roughness: 0.95 })
    );
    matBorder.position.set(0, 0.024, 0.95);
    g.add(matBorder);

    // 老鼠洞口专属温暖灯光（移动端由动态暖灯无缝接管，不再增加额外动态光源开销）
    if (!this.mobile) {
      const light = new THREE.PointLight(0xffb94a, 28, 15, 1.5);
      light.position.set(0, 1.25, 1.3);
      g.add(light);
      this.goalLight = light;
    }

    this.scene.add(g);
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

  update(dt, time, playerPos = null) {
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
      this.goalLight.intensity = 26 + Math.sin(time * 3.4) * 5.0;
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
        const ti = a.intensity + (b.intensity - a.intensity) * t + (pz < -55 ? Math.sin(time * 3.4) * 4.0 : 0);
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
