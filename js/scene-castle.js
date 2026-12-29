/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 第 2 关「雷雨古堡盛宴」阴森暗黑场景构建与真实风暴天气系统
 * 视觉与 60 FPS 平衡：
 * - 真正深邃昏暗的恐怖古堡基调（HemisphereLight 0.28 + 浓密深蓝寒雾 FogExp2 0.0175 + 潮湿暗石砖与干涸酒红地毯）
 * - 局部摇曳残烛火光 + 1 盏不投阴影的随身柔光（playerAuraLight）照亮脚下 4~5m 路况与机关，阴森可怖却绝不摸黑摔死
 * - 右墙真实挖洞砌出 4 扇深凹立体「哥特尖拱石雕三联花窗」：立体尖拱券 + 十字石雕窗棂 + 玫瑰窗框 + 窗外漆黑乌云枯树远景 + 双层细雨 + 地面窗格月光投影斑
 * - 偶发不规则双闪闪电瞬间照亮窗外枯树与整条石廊，0.6~1.0s 后触发 4.2s 电影级三段式闷雷
 * - 零粒子开销、桌面全静态阴影相机、移动端自动转 Lambert，双端稳 60 FPS
 */
window.CheeseCourier.CastleSceneBuilder = {
  build() {
    this.castleTorches = [];
    this.castleTorchLights = [];
    this.castleWindowSkies = [];
    this.castleWindowRainPanes = [];
    this.castleMoonProjections = [];
    this.castleMovingPlatforms = [];
    this.castleRainTex = null;
    this.castleHemiLight = null;
    this.castleMoonLight = null;
    this.playerAuraLight = null;
    this.castleBaseHemi = this.mobile ? 0.36 : 0.28;
    this.castleBaseMoon = this.mobile ? 0.56 : 0.46;
    this.castleTorchScale = 1.0;
    this.castleBgBase = new THREE.Color(0x05080f);
    this.castleBgFlash = new THREE.Color(0x4c6896);
    this.castleSkyBase = new THREE.Color(0x283852);
    this.castleSkyFlash = new THREE.Color(0xdcecff);
    this.castleLightning = {
      timer: 4.2,
      flashElapsed: -1,
      intensity: 0,
      thunderPending: false,
      thunderDelay: 0,
      thunderStrength: 1.0
    };

    this._buildCastleTextures();
    this._buildCastleLighting();
    this._buildCastleShell();
    this._buildCastleSurfaces();
    this._buildCastleProps();
    this._buildCastleGoalHearth();
  },

  _buildCastleTextures() {
    // 1. 潮湿暗黑青灰古堡石砖（压低明度、加入暗苔与潮湿水渍，彻底告别积木亮灰感）
    this.texCastleWall = this._makeCanvasTexture(256, (c, s) => {
      c.fillStyle = '#151922';
      c.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const bx = col * cw + off;
          const by = r * rh;
          const h = ((r * 17 + col * 31) & 15) - 7;
          const R = Math.min(255, Math.max(0, 36 + h * 2));
          const G = Math.min(255, Math.max(0, 41 + h * 2));
          const B = Math.min(255, Math.max(0, 52 + h * 2));
          c.fillStyle = `rgb(${R},${G},${B})`;
          c.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
          // 石块底部暗角 + 顶边极淡冷石高光
          c.fillStyle = 'rgba(120, 148, 190, 0.08)';
          c.fillRect(bx + 2, by + 2, cw - 4, 2);
          c.fillStyle = 'rgba(4, 6, 10, 0.32)';
          c.fillRect(bx + 2, by + rh - 5, cw - 4, 3);
        }
      }
      // 淡淡潮湿暗青苔渍
      for (let i = 0; i < 18; i++) {
        const mx = (i * 67) % s;
        const my = (i * 113) % s;
        const g = c.createRadialGradient(mx, my, 2, mx, my, 24);
        g.addColorStop(0, 'rgba(20, 34, 28, 0.34)');
        g.addColorStop(1, 'rgba(20, 34, 28, 0)');
        c.fillStyle = g;
        c.fillRect(mx - 24, my - 24, 48, 48);
      }
    }, 6, 3);

    // 2. 幽暗潮湿酒窖大石板地砖
    this.texCastleFloor = this._makeCanvasTexture(256, (c, s) => {
      c.fillStyle = '#141821';
      c.fillRect(0, 0, s, s);
      const n = 4;
      const cell = s / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const alt = (x + y) % 2 === 0;
          c.fillStyle = alt ? '#2c3342' : '#232936';
          c.fillRect(x * cell + 3, y * cell + 3, cell - 6, cell - 6);
          c.fillStyle = 'rgba(145, 175, 220, 0.08)';
          c.fillRect(x * cell + 3, y * cell + 3, cell - 6, 3);
        }
      }
    }, 5, 16);

    // 3. 陈旧暗酒红古堡丝绒长地毯（阴森华贵，暗金磨损滚边，不再刺眼大红！）
    this.texCastleCarpet = this._makeCanvasTexture(256, (c, s) => {
      // 外侧暗石边
      c.fillStyle = '#2d3342';
      c.fillRect(0, 0, s, s);
      // 黯淡古铜金边
      c.fillStyle = '#8f6c2e';
      c.fillRect(s * 0.11, 0, s * 0.78, s);
      // 暗干涸酒红天鹅绒主面
      c.fillStyle = '#4e1420';
      c.fillRect(s * 0.145, 0, s * 0.71, s);
      // 磨损暗影与复古菱纹暗花
      c.strokeStyle = 'rgba(186, 146, 74, 0.24)';
      c.lineWidth = 2.5;
      for (let y = 0; y <= s; y += 64) {
        c.beginPath();
        c.moveTo(s * 0.5, y);
        c.lineTo(s * 0.73, y + 32);
        c.lineTo(s * 0.5, y + 64);
        c.lineTo(s * 0.27, y + 32);
        c.closePath();
        c.stroke();
      }
      // 中央微弱踩踏做旧暗痕
      const worn = c.createLinearGradient(s * 0.15, 0, s * 0.85, 0);
      worn.addColorStop(0, 'rgba(0,0,0,0.22)');
      worn.addColorStop(0.5, 'rgba(0,0,0,0.03)');
      worn.addColorStop(1, 'rgba(0,0,0,0.22)');
      c.fillStyle = worn;
      c.fillRect(s * 0.15, 0, s * 0.7, s);
    }, 1, 5);

    // 4. 陈旧暗橡木古堡长桌木纹
    this.texCastleOak = this._makeCanvasTexture(256, (c, s) => {
      c.fillStyle = '#4b2f1c';
      c.fillRect(0, 0, s, s);
      for (let i = 0; i < 42; i++) {
        c.fillStyle = i % 2 === 0 ? 'rgba(20, 10, 5, 0.3)' : 'rgba(130, 88, 52, 0.15)';
        c.fillRect(0, (i / 42) * s, s, 4);
      }
      c.strokeStyle = 'rgba(15, 8, 4, 0.45)';
      c.lineWidth = 3;
      for (let x = 64; x < s; x += 64) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, s);
        c.stroke();
      }
    }, 2, 3);

    // 5. 窗外真实暴风雨暗夜远景（翻滚雷云 + 远处阴森尖塔 + 扭曲枯树枝剪影，闪电时骤然背光显现！）
    this.texStormBackdrop = this._makeCanvasTexture(256, (c, s) => {
      // 暴风雨铅灰深蓝夜空渐变
      const sky = c.createLinearGradient(0, 0, 0, s);
      sky.addColorStop(0, '#101829');
      sky.addColorStop(0.45, '#1d2d4a');
      sky.addColorStop(0.8, '#293e63');
      sky.addColorStop(1, '#121a2b');
      c.fillStyle = sky;
      c.fillRect(0, 0, s, s);

      // 厚重翻滚雷云层
      const clouds = [
        [45, 52, 68], [135, 38, 76], [215, 62, 64],
        [75, 118, 62], [185, 112, 72]
      ];
      clouds.forEach(([cx, cy, rad]) => {
        const cg = c.createRadialGradient(cx, cy, 8, cx, cy, rad);
        cg.addColorStop(0, 'rgba(6, 10, 18, 0.72)');
        cg.addColorStop(1, 'rgba(6, 10, 18, 0)');
        c.fillStyle = cg;
        c.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      });

      // 远处阴森古堡塔楼与山脊剪影
      c.fillStyle = '#070a12';
      c.beginPath();
      c.moveTo(0, s);
      c.lineTo(0, s * 0.78);
      c.lineTo(s * 0.25, s * 0.72);
      c.lineTo(s * 0.45, s * 0.79);
      c.lineTo(s * 0.72, s * 0.68);
      c.lineTo(s, s * 0.76);
      c.lineTo(s, s);
      c.closePath();
      c.fill();

      // 窗边扭曲阴森枯树枝剪影（闪电划过瞬间超级带感！）
      c.strokeStyle = '#05070d';
      c.lineCap = 'round';
      const drawBranch = (x1, y1, x2, y2, w) => {
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
      };
      drawBranch(24, s, 46, s * 0.56, 9);
      drawBranch(46, s * 0.56, 94, s * 0.34, 5);
      drawBranch(94, s * 0.34, 132, s * 0.22, 2.8);
      drawBranch(76, s * 0.42, 118, s * 0.46, 2.6);
      drawBranch(46, s * 0.56, 22, s * 0.32, 4.5);
      drawBranch(22, s * 0.32, 54, s * 0.18, 2.4);
      drawBranch(236, s, 212, s * 0.6, 8);
      drawBranch(212, s * 0.6, 174, s * 0.42, 4.2);
      drawBranch(174, s * 0.42, 146, s * 0.34, 2.2);
    }, 1, 1);

    // 6. 潮湿旧玻璃雾气与铅框水痕贴图（极暗半透明，不再是蓝格子灯箱！）
    this.texWindowGlass = this._makeCanvasTexture(256, (c, s) => {
      c.clearRect(0, 0, s, s);
      // 四周玻璃暗旧霉污与冷凝水雾暗角
      const vig = c.createRadialGradient(s * 0.5, s * 0.5, s * 0.15, s * 0.5, s * 0.5, s * 0.68);
      vig.addColorStop(0, 'rgba(130, 165, 215, 0.04)');
      vig.addColorStop(0.7, 'rgba(22, 32, 48, 0.22)');
      vig.addColorStop(1, 'rgba(8, 12, 20, 0.58)');
      c.fillStyle = vig;
      c.fillRect(0, 0, s, s);
      // 细微铅条菱形旧窗丝（极低存在感，衬托古旧玻璃质感）
      c.strokeStyle = 'rgba(12, 16, 24, 0.36)';
      c.lineWidth = 1.5;
      for (let i = -s; i < s * 2; i += 32) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i + s * 0.5, s);
        c.stroke();
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i - s * 0.5, s);
        c.stroke();
      }
      // 玻璃面上几道细微垂落雨痕
      c.strokeStyle = 'rgba(180, 210, 245, 0.16)';
      c.lineWidth = 1.2;
      for (let i = 0; i < 16; i++) {
        const rx = (i * 39 + 15) % s;
        const ry = (i * 53) % (s * 0.7);
        c.beginPath();
        c.moveTo(rx, ry);
        c.lineTo(rx - 2, ry + 26 + (i % 3) * 14);
        c.stroke();
      }
    }, 1, 1);

    // 7. 纤细真实暴雨雨丝贴图（窗外斜落，平时微弱冷灰，闪电时清晰可见！）
    this.castleRainTex = this._makeCanvasTexture(256, (c, s) => {
      c.clearRect(0, 0, s, s);
      for (let i = 0; i < 64; i++) {
        const x = (i * 47 + 13) % s;
        const y = (i * 89 + 7) % s;
        const len = 18 + (i % 4) * 10;
        const alpha = 0.22 + (i % 3) * 0.16;
        c.strokeStyle = `rgba(198, 222, 250, ${alpha})`;
        c.lineWidth = i % 3 === 0 ? 1.6 : 1.0;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x - 6, y + len);
        c.stroke();
      }
    }, 2, 2);

    // 8. 投射在地面/地毯上的哥特尖拱窗格冷月光影斑（零实时阴影开销！）
    this.texMoonWindowPatch = this._makeCanvasTexture(256, (c, s) => {
      c.clearRect(0, 0, s, s);
      // 柔和的尖拱窗外缘发光
      const g = c.createRadialGradient(s * 0.5, s * 0.5, s * 0.08, s * 0.5, s * 0.5, s * 0.5);
      g.addColorStop(0, 'rgba(150, 195, 255, 0.92)');
      g.addColorStop(0.65, 'rgba(120, 168, 240, 0.5)');
      g.addColorStop(1, 'rgba(120, 168, 240, 0)');
      c.fillStyle = g;
      // 画出 3 条修长尖拱窗影
      const cols = [0.22, 0.5, 0.78];
      cols.forEach((cx) => {
        const x0 = s * (cx - 0.1);
        const w = s * 0.2;
        c.fillRect(x0, s * 0.22, w, s * 0.64);
      });
      // 用横梁切出窗格阴影
      c.clearRect(0, s * 0.48, s, s * 0.05);
      c.clearRect(0, s * 0.7, s, s * 0.045);
    }, 1, 1);
  },

  _buildCastleLighting() {
    this.scene.background = this.castleBgBase.clone();
    // 真正阴森深邃的古堡迷雾（0.0175，远方石廊隐没在漆黑幽雾中！）
    this.scene.fog = new THREE.FogExp2(0x060911, 0.0175);

    // 1. 极暗阴森环境光（压低整体亮度，让光影明暗形成戏剧性反差！）
    const hemi = new THREE.HemisphereLight(0x283e66, 0x140f12, this.castleBaseHemi);
    this.scene.add(hemi);
    this.castleHemiLight = hemi;

    // 2. 主角随身极柔和微弱提灯光晕（不投阴影，保证漆黑阴森中依然看清脚下边界、机关和美食！）
    const aura = new THREE.PointLight(0xffcb8c, 6.2, 8.8, 1.75);
    aura.position.set(0, 5.4, 5.0);
    this.scene.add(aura);
    this.playerAuraLight = aura;

    if (this.mobile) {
      const g = this.level.goal;
      this.mobileWarmAnchors = [
        { z: 2.5, x: -3.2, y: 7.4, intensity: 19, distance: 19 },
        { z: -11.0, x: -3.2, y: 7.4, intensity: 20, distance: 20 },
        { z: -29.0, x: -3.0, y: 7.6, intensity: 20, distance: 20 },
        { z: -47.5, x: 0.0, y: 5.8, intensity: 24, distance: 21 },
        { z: -63.0, x: -3.0, y: 4.8, intensity: 20, distance: 20 },
        { z: g.z, x: g.x, y: 2.2, intensity: 26, distance: 20 }
      ];
      const warm = new THREE.PointLight(0xd97324, 19, 19, 1.45);
      warm.position.set(-3.2, 7.4, 2.5);
      this.scene.add(warm);
      this.mobileWarmLight = warm;

      const moonLight = new THREE.DirectionalLight(0x527cc4, this.castleBaseMoon);
      moonLight.position.set(14, 15, 6);
      moonLight.target.position.set(0, 4.2, 5.5);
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
      this.castleMoonLight = moonLight;
      return;
    }

    // 桌面端：5 盏短半径摇曳残烛/火把孤岛光（阴森阴影围绕每处微弱暖光，绝不照成大堂！）
    const warmPoints = [
      { x: -3.4, y: 7.4, z: 2.0, intensity: 17, dist: 18 },
      { x: -3.4, y: 7.4, z: -13.5, intensity: 18, dist: 18 },
      { x: -3.0, y: 7.6, z: -31.5, intensity: 18, dist: 19 },
      { x: 0.0, y: 5.8, z: -47.8, intensity: 22, dist: 20 },
      { x: -3.2, y: 4.8, z: -63.0, intensity: 18, dist: 19 }
    ];
    for (let i = 0; i < warmPoints.length; i++) {
      const wp = warmPoints[i];
      const pl = new THREE.PointLight(0xd97324, wp.intensity, wp.dist, 1.5);
      pl.position.set(wp.x, wp.y, wp.z);
      this.scene.add(pl);
      this.castleTorchLights.push({ light: pl, base: wp.intensity, phase: i * 1.9 });
    }

    // 幽冷清微的窗外月光平行光（静态阴影相机，桌面 60 FPS 无压力）
    const moonLight = new THREE.DirectionalLight(0x4d77bf, this.castleBaseMoon);
    moonLight.position.set(22, 18, -28);
    moonLight.target.position.set(0.0, 2.2, -32.0);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(1024, 1024);
    moonLight.shadow.camera.left = -44;
    moonLight.shadow.camera.right = 44;
    moonLight.shadow.camera.top = 34;
    moonLight.shadow.camera.bottom = -34;
    moonLight.shadow.camera.near = 2;
    moonLight.shadow.camera.far = 78;
    moonLight.shadow.bias = -0.0008;
    this.scene.add(moonLight);
    this.scene.add(moonLight.target);
    this.moonLight = moonLight;
    this.castleMoonLight = moonLight;
  },

  _buildCastleShell() {
    const r = this.level.room;
    const roomW = r.xMax - r.xMin;
    const roomD = r.zMax - r.zMin;
    const centerX = (r.xMin + r.xMax) / 2;
    const centerZ = (r.zMin + r.zMax) / 2;

    // 底层酒窖潮湿石板地面
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW + 1, roomD + 2),
      new THREE.MeshStandardMaterial({ map: this.texCastleFloor, roughness: 0.72 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(centerX, 0, centerZ);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ map: this.texCastleWall, roughness: 0.92 });
    const trimStoneMat = new THREE.MeshStandardMaterial({ color: 0x2c3342, roughness: 0.86 });
    const archBeamMat = new THREE.MeshStandardMaterial({ color: 0x1d222e, roughness: 0.9 });

    // 左石墙
    const leftWall = this._addCameraCollider(
      new THREE.Mesh(new THREE.BoxGeometry(0.7, r.yCeil, roomD + 2), wallMat)
    );
    leftWall.position.set(r.xMin - 0.35, r.yCeil / 2, centerZ);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    // 右石墙：真正为 4 扇高耸哥特尖拱花窗挖出深凹实体洞口（绝不再是墙面贴图盒子！）
    const windowZs = [-3.5, -19.5, -39.0, -57.5];
    const winW = 3.6;
    const winBottom = 3.6;
    const winTop = 10.2;
    const wallThick = 0.85;
    const rightX = r.xMax + wallThick / 2;

    // 按 Z 降序分段砌出右墙实体（从 r.zMax 到 r.zMin）
    let curZ = r.zMax + 1.0;
    for (let i = 0; i < windowZs.length; i++) {
      const wz = windowZs[i];
      const wMax = wz + winW / 2;
      const wMin = wz - winW / 2;

      // 窗前的实心墙段
      const segLen = curZ - wMax;
      if (segLen > 0.05) {
        const seg = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(wallThick, r.yCeil, segLen), wallMat)
        );
        seg.position.set(rightX, r.yCeil / 2, (curZ + wMax) / 2);
        seg.receiveShadow = true;
        this.scene.add(seg);
      }

      // 窗下实体墙
      const under = this._addCameraCollider(
        new THREE.Mesh(new THREE.BoxGeometry(wallThick, winBottom, winW), wallMat)
      );
      under.position.set(rightX, winBottom / 2, wz);
      under.receiveShadow = true;
      this.scene.add(under);

      // 窗上实体墙
      const overH = r.yCeil - winTop;
      const over = this._addCameraCollider(
        new THREE.Mesh(new THREE.BoxGeometry(wallThick, overH, winW), wallMat)
      );
      over.position.set(rightX, winTop + overH / 2, wz);
      this.scene.add(over);

      // 构造真正的立体哥特尖拱深凹石窗 + 窗外暴雨枯树远景 + 地面冷月光投影！
      window.CheeseCourier.CastleSceneBuilder._buildGothicArchedWindow.call(
        this, r.xMax, wz, winW, winBottom, winTop, wallThick, trimStoneMat
      );

      curZ = wMin;
    }

    // 最后一扇窗后方的实心墙段
    const tailLen = curZ - (r.zMin - 1.0);
    if (tailLen > 0.05) {
      const tail = this._addCameraCollider(
        new THREE.Mesh(new THREE.BoxGeometry(wallThick, r.yCeil, tailLen), wallMat)
      );
      tail.position.set(rightX, r.yCeil / 2, (curZ + (r.zMin - 1.0)) / 2);
      tail.receiveShadow = true;
      this.scene.add(tail);
    }

    // 起点后方石墙
    const backWall = this._addCameraCollider(
      new THREE.Mesh(new THREE.BoxGeometry(roomW + 1, r.yCeil, 0.7), wallMat)
    );
    backWall.position.set(centerX, r.yCeil / 2, r.zMax + 0.35);
    this.scene.add(backWall);

    // 远端终点石墙（中间为壁炉秘门留洞口）
    const goal = this.level.goal;
    const holeHalfW = (goal.archWidth || 2.0) / 2;
    const holeTopY = goal.archHeight || 2.35;
    const leftSpan = (goal.x - holeHalfW) - r.xMin;
    const rightSpan = r.xMax - (goal.x + holeHalfW);

    const farLeft = this._addCameraCollider(
      new THREE.Mesh(new THREE.BoxGeometry(leftSpan + 0.5, r.yCeil, 0.7), wallMat)
    );
    farLeft.position.set(r.xMin + leftSpan / 2 - 0.25, r.yCeil / 2, r.zMin - 0.35);
    farLeft.receiveShadow = true;
    this.scene.add(farLeft);

    const farRight = this._addCameraCollider(
      new THREE.Mesh(new THREE.BoxGeometry(rightSpan + 0.5, r.yCeil, 0.7), wallMat)
    );
    farRight.position.set(goal.x + holeHalfW + rightSpan / 2 + 0.25, r.yCeil / 2, r.zMin - 0.35);
    farRight.receiveShadow = true;
    this.scene.add(farRight);

    const overH = r.yCeil - holeTopY;
    const farOver = this._addCameraCollider(
      new THREE.Mesh(new THREE.BoxGeometry(holeHalfW * 2 + 0.1, overH, 0.7), wallMat)
    );
    farOver.position.set(goal.x, holeTopY + overH / 2, r.zMin - 0.35);
    this.scene.add(farOver);

    // 幽暗高耸穹顶与哥特拱肋石梁（穿过吊灯钟摆 z = -10.8）
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW + 1, roomD + 2),
      new THREE.MeshStandardMaterial({ color: 0x11151f, roughness: 0.96 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(centerX, r.yCeil, centerZ);
    this.scene.add(ceil);

    const pillarZs = [4.0, -10.8, -23.5, -36.5, -49.5, -63.0];
    const pillarGeo = new THREE.BoxGeometry(0.95, r.yCeil, 0.95);
    const beamGeo = new THREE.BoxGeometry(roomW, 0.72, 0.88);
    for (let i = 0; i < pillarZs.length; i++) {
      const bz = pillarZs[i];
      const beam = new THREE.Mesh(beamGeo, archBeamMat);
      beam.position.set(centerX, r.yCeil - 0.36, bz);
      this.scene.add(beam);

      [-1, 1].forEach((side) => {
        const p = new THREE.Mesh(pillarGeo, trimStoneMat);
        p.position.set(side * (r.xMax - 0.44), r.yCeil / 2, bz);
        this.scene.add(p);
      });
    }
  },

  /**
   * 立体哥特尖拱深凹石窗（真实挖洞 + 双弧尖拱石券 + 三联石雕窗棂 + 玫瑰圆环 + 窗外雷云枯树远景 + 斜雨层 + 地面冷月光投影）
   */
  _buildGothicArchedWindow(wallX, wz, winW, winBottom, winTop, wallThick, stoneMat) {
    const winH = winTop - winBottom;
    const midY = (winBottom + winTop) / 2;
    const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x1b202b, roughness: 0.72, metalness: 0.35 });

    const wg = new THREE.Group();
    wg.position.set(wallX, midY, wz);
    wg.rotation.y = -Math.PI / 2; // 局部 +Z 朝室内(-X)，局部 -Z 朝窗外(+X)

    const hw = winW / 2;
    const hh = winH / 2;
    const springY = hh - 1.55; // 尖拱起拱高度

    // 1. 真正用 Shape + Hole 刻出「外方内哥特尖拱」的厚石雕拱券门眉（无穿帮、轮廓锐利逼真！）
    const archMaskShape = new THREE.Shape();
    archMaskShape.moveTo(-hw - 0.16, -hh);
    archMaskShape.lineTo(hw + 0.16, -hh);
    archMaskShape.lineTo(hw + 0.16, hh + 0.16);
    archMaskShape.lineTo(-hw - 0.16, hh + 0.16);
    archMaskShape.closePath();

    const archHole = new THREE.Path();
    archHole.moveTo(-hw + 0.14, -hh + 0.12);
    archHole.lineTo(hw - 0.14, -hh + 0.12);
    archHole.lineTo(hw - 0.14, springY);
    archHole.quadraticCurveTo(hw - 0.18, hh - 0.28, 0, hh - 0.1);
    archHole.quadraticCurveTo(-hw + 0.18, hh - 0.28, -hw + 0.14, springY);
    archHole.closePath();
    archMaskShape.holes.push(archHole);

    const archGeo = new THREE.ExtrudeGeometry(archMaskShape, {
      depth: wallThick + 0.08,
      bevelEnabled: false,
      curveSegments: 14
    });
    const archFrame = new THREE.Mesh(archGeo, stoneMat);
    archFrame.position.z = -wallThick - 0.04;
    wg.add(archFrame);

    // 厚重突出的斜切石窗台
    const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.56, 0.26, wallThick + 0.36), stoneMat);
    sill.position.set(0, -hh - 0.04, -wallThick * 0.42);
    wg.add(sill);

    // 2. 精细立体石雕窗棂（2 根主竖石柱分为三联尖拱窗 + 2 道横棂 + 顶部哥特玫瑰石环）
    [-winW * 0.17, winW * 0.17].forEach((mx) => {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.13, winH - 0.55, 0.22), stoneMat);
      mullion.position.set(mx, -0.18, -wallThick * 0.52);
      wg.add(mullion);
    });
    [-hh * 0.34, springY - 0.06].forEach((my) => {
      const transom = new THREE.Mesh(new THREE.BoxGeometry(winW - 0.28, 0.12, 0.2), stoneMat);
      transom.position.set(0, my, -wallThick * 0.52);
      wg.add(transom);
    });
    // 顶部玫瑰石环 + 十字铁骨
    const roseRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.065, 6, 16), stoneMat);
    roseRing.position.set(0, springY + 0.62, -wallThick * 0.52);
    wg.add(roseRing);
    for (let k = 0; k < 2; k++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.05, 0.1), darkIronMat);
      bar.position.set(0, springY + 0.62, -wallThick * 0.52);
      bar.rotation.z = k * (Math.PI / 2);
      wg.add(bar);
    }

    // 3. 窗外 1.15m 深处的暗夜暴风雨乌云与枯树枝远景（有真实纵深视差，闪电瞬间骤亮！）
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.texStormBackdrop,
      color: this.castleSkyBase.clone(),
      fog: false
    });
    const skyBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(winW + 1.4, winH + 1.2), skyMat);
    skyBackdrop.position.z = -wallThick - 0.95;
    wg.add(skyBackdrop);
    this.castleWindowSkies.push(skyMat);

    // 4. 窗外斜落暴雨层（位于玻璃与乌云之间，闪电瞬间清晰映出漫天雨丝！）
    const rainMat = new THREE.MeshBasicMaterial({
      map: this.castleRainTex,
      color: 0x8fb4e8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      fog: false
    });
    const rainPane = new THREE.Mesh(new THREE.PlaneGeometry(winW + 0.2, winH + 0.1), rainMat);
    rainPane.position.z = -wallThick - 0.22;
    wg.add(rainPane);
    this.castleWindowRainPanes.push(rainMat);

    // 5. 暗旧潮湿铅条玻璃层（紧贴窗棂外侧，有阴森湿气感而非亮蓝塑料）
    const glassMat = new THREE.MeshBasicMaterial({
      map: this.texWindowGlass,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(winW - 0.24, winH - 0.2), glassMat);
    glassPane.position.z = -wallThick * 0.62;
    wg.add(glassPane);

    this.scene.add(wg);

    // 6. 投射在对应赛道地面上的哥特窗格冷月光/闪电投影斑（零阴影开销，电影感瞬间拉满！）
    let projY = 0.03;
    if (wz > -16) projY = 4.23;
    else if (wz > -26.5) projY = 4.63;
    else if (wz > -43.5) projY = 4.23;
    else if (wz > -53.2) projY = 1.83;

    // 仅在实体台面存在的窗位投射地面月光斑
    if (wz !== -39.0) {
      const projMat = new THREE.MeshBasicMaterial({
        map: this.texMoonWindowPatch,
        color: 0x6f9fe8,
        transparent: true,
        opacity: 0.14,
        depthWrite: false
      });
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.6), projMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(1.2, projY, wz);
      this.scene.add(patch);
      this.castleMoonProjections.push(projMat);
    }
  },

  _buildCastleSurfaces() {
    const carpetMat = new THREE.MeshStandardMaterial({ map: this.texCastleCarpet, roughness: 0.84 });
    const stoneSideMat = new THREE.MeshStandardMaterial({ map: this.texCastleWall, roughness: 0.9 });
    const antiqueGoldMat = new THREE.MeshStandardMaterial({
      color: 0x8f7136,
      emissive: 0x332208,
      emissiveIntensity: 0.32,
      roughness: 0.52,
      metalness: 0.42
    });
    const oakMat = new THREE.MeshStandardMaterial({ map: this.texCastleOak, roughness: 0.68 });
    const bridgeTopMat = new THREE.MeshStandardMaterial({ color: 0x3b4457, roughness: 0.78 });
    const bridgeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xc99c42,
      emissive: 0x6b450b,
      emissiveIntensity: 0.52,
      roughness: 0.45
    });

    this.level.surfaces.forEach((s) => {
      if (s.style === 'castleStoneCarpet') {
        const w = s.xMax - s.xMin;
        const d = s.zMax - s.zMin;
        const cx = (s.xMin + s.xMax) / 2;
        const cz = (s.zMin + s.zMax) / 2;

        const top = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w, 0.36, d), carpetMat)
        );
        top.position.set(cx, s.y - 0.18, cz);
        top.receiveShadow = true;
        top.castShadow = true;
        this.scene.add(top);

        const baseH = s.y - 0.36;
        const body = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, baseH, d - 0.12), stoneSideMat)
        );
        body.position.set(cx, baseH / 2, cz);
        body.receiveShadow = true;
        this.scene.add(body);

        // 暗古铜微光边界导条（昏暗中优雅标明悬崖边界，又不发亮黄塑料感）
        [-w / 2 + 0.09, w / 2 - 0.09].forEach((ex) => {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, d), antiqueGoldMat);
          trim.position.set(cx + ex, s.y + 0.025, cz);
          this.scene.add(trim);
        });
      } else if (s.style === 'castleBridge') {
        const w = s.halfW * 2;
        const d = s.zMax - s.zMin;
        const cz = (s.zMin + s.zMax) / 2;

        const g = new THREE.Group();
        g.position.set(s.baseX, s.y, cz);

        const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.38, d), bridgeTopMat);
        slab.position.y = -0.19;
        slab.receiveShadow = true;
        slab.castShadow = true;
        g.add(slab);

        const runner = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.04, d - 0.25), carpetMat);
        runner.position.y = 0.01;
        runner.receiveShadow = true;
        g.add(runner);

        [-w / 2 + 0.08, w / 2 - 0.08].forEach((ex) => {
          const edge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, d), bridgeGlowMat);
          edge.position.set(ex, 0.02, 0);
          g.add(edge);
        });
        [-d / 2 + 0.08, d / 2 - 0.08].forEach((ez) => {
          const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.11), bridgeGlowMat);
          edge.position.set(0, 0.02, ez);
          g.add(edge);
        });

        this.scene.add(g);
        this.castleMovingPlatforms.push({
          surface: s,
          group: g,
          prevX: s.baseX
        });
      } else if (s.style === 'castleRamp' || s.style === 'castleDrape') {
        const w = s.xMax - s.xMin;
        const dz = s.zStart - s.zEnd;
        const dy = s.yStart - s.yEnd;
        const len = Math.hypot(dz, dy);
        const angle = Math.atan2(dy, dz);
        const cx = (s.xMin + s.xMax) / 2;
        const cz = (s.zStart + s.zEnd) / 2;
        const cy = (s.yStart + s.yEnd) / 2;

        const grp = new THREE.Group();
        grp.position.set(cx, cy - 0.12, cz);
        grp.rotation.x = -angle;

        const ramp = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, len + 0.18), carpetMat)
        );
        ramp.receiveShadow = true;
        ramp.castShadow = true;
        grp.add(ramp);

        [-w / 2 + 0.09, w / 2 - 0.09].forEach((ex) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.26, len + 0.18), antiqueGoldMat);
          rail.position.x = ex;
          grp.add(rail);
        });

        this.scene.add(grp);
      } else if (s.style === 'banquetTable') {
        const w = s.xMax - s.xMin;
        const d = s.zMax - s.zMin;
        const cx = (s.xMin + s.xMax) / 2;
        const cz = (s.zMin + s.zMax) / 2;

        const top = this._addCameraCollider(
          new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), oakMat)
        );
        top.position.set(cx, s.y - 0.15, cz);
        top.receiveShadow = true;
        top.castShadow = true;
        this.scene.add(top);

        const runner = new THREE.Mesh(new THREE.BoxGeometry(w * 0.44, 0.03, d - 0.2), carpetMat);
        runner.position.set(cx, s.y + 0.01, cz);
        runner.receiveShadow = true;
        this.scene.add(runner);

        const legMat = new THREE.MeshStandardMaterial({ color: 0x331f12, roughness: 0.8 });
        [
          [s.xMin + 0.6, s.zMin + 0.8],
          [s.xMax - 0.6, s.zMin + 0.8],
          [s.xMin + 0.6, s.zMax - 0.8],
          [s.xMax - 0.6, s.zMax - 0.8]
        ].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, s.y - 0.28, 8), legMat);
          leg.position.set(lx, (s.y - 0.28) / 2, lz);
          this.scene.add(leg);
        });
      }
    });

    // 酒窖 3 条暗金引导车辙（幽暗地窖中一眼辨认酒桶滚道）
    const trackMat = new THREE.MeshBasicMaterial({
      color: 0xa68344,
      transparent: true,
      opacity: 0.18
    });
    [-2.85, 0.0, 2.85].forEach((lx) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 12.8), trackMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(lx, 0.015, -63.6);
      this.scene.add(strip);
    });

    const curbMat = new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.88 });
    [-1, 1].forEach((side) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 16.5), curbMat);
      curb.position.set(side * 4.92, 0.58, -64.4);
      curb.receiveShadow = true;
      this.scene.add(curb);
    });
  },

  _buildCastleProps() {
    const r = this.level.room;
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x232730, metalness: 0.65, roughness: 0.48 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });
    const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe8a3 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0x4b121c, roughness: 0.88 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0x997630, metalness: 0.55, roughness: 0.4 });

    // 1. 铁艺壁挂火把（在幽暗墙面透出孤冷暖火苗）
    const torchPositions = [
      { x: r.xMin + 0.36, y: 7.0, z: 2.0, side: 1 },
      { x: r.xMin + 0.36, y: 7.0, z: -13.5, side: 1 },
      { x: r.xMin + 0.36, y: 7.0, z: -31.5, side: 1 },
      { x: r.xMin + 0.36, y: 5.5, z: -47.5, side: 1 },
      { x: r.xMin + 0.36, y: 4.5, z: -63.0, side: 1 }
    ];
    for (let i = 0; i < torchPositions.length; i++) {
      const tp = torchPositions[i];
      const tg = new THREE.Group();
      tg.position.set(tp.x, tp.y, tp.z);

      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.14), ironMat);
      bracket.position.x = tp.side * 0.16;
      tg.add(bracket);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.12, 0.36, 8), ironMat);
      bowl.position.set(tp.side * 0.32, 0.16, 0);
      tg.add(bowl);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.56, 7), flameMat);
      flame.position.set(tp.side * 0.32, 0.58, 0);
      tg.add(flame);

      const core = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 6), flameCoreMat);
      core.position.set(tp.side * 0.32, 0.5, 0);
      tg.add(core);

      this.scene.add(tg);
      this.castleTorches.push({ flame, core, phase: i * 1.37 });
    }

    // 2. 左墙陈旧暗红皇家挂毯
    const bannerZs = [0.5, -18.5, -38.5, -56.5];
    for (let i = 0; i < bannerZs.length; i++) {
      const bg = new THREE.Group();
      bg.position.set(r.xMin + 0.14, 7.2, bannerZs[i]);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6), goldMat);
      rod.rotation.x = Math.PI / 2;
      rod.position.y = 1.9;
      bg.add(rod);

      const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.7, 1.95), bannerMat);
      bg.add(cloth);

      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), goldMat);
      crest.scale.set(0.2, 1.1, 0.85);
      crest.position.set(0.08, 0.25, 0);
      bg.add(crest);

      this.scene.add(bg);
    }

    // 3. 酒窖两侧暗橡木酒桶陈列
    const barrelWood = new THREE.MeshStandardMaterial({ color: 0x4a2c16, roughness: 0.84 });
    [-6.3, 6.3].forEach((bx) => {
      [-59.5, -64.0, -68.5].forEach((bz) => {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.5, 10), barrelWood);
        b.rotation.z = Math.PI / 2;
        b.position.set(bx, 0.76, bz);
        this.scene.add(b);
      });
    });
  },

  _buildCastleGoalHearth() {
    const g = this.level.goal;
    const archW = g.archWidth || 2.0;
    const archH = g.archHeight || 2.35;
    const r = this.level.room;

    const grp = new THREE.Group();
    grp.position.set(g.x, g.y, r.zMin + 0.06);

    const hearthStone = new THREE.MeshStandardMaterial({ color: 0x353c4d, roughness: 0.84 });
    const goldTrim = new THREE.MeshStandardMaterial({ color: 0xc2953a, metalness: 0.55, roughness: 0.36 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc864 });
    const tunnelMat = new THREE.MeshStandardMaterial({
      color: 0x6b3212,
      emissive: 0xc75c18,
      emissiveIntensity: 0.72,
      roughness: 0.7,
      side: THREE.DoubleSide
    });

    [-archW / 2 - 0.28, archW / 2 + 0.28].forEach((px) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.56, archH + 0.4, 0.68), hearthStone);
      col.position.set(px, (archH + 0.4) / 2, 0.05);
      grp.add(col);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(archW + 1.5, 0.52, 0.78), hearthStone);
    lintel.position.set(0, archH + 0.42, 0.08);
    grp.add(lintel);

    const crest = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.09, 6, 14, Math.PI), goldTrim);
    crest.position.set(0, archH + 0.68, 0.35);
    grp.add(crest);

    const depth = 2.6;
    const floorStrip = new THREE.Mesh(new THREE.PlaneGeometry(archW + 0.1, depth), tunnelMat);
    floorStrip.rotation.x = -Math.PI / 2;
    floorStrip.position.set(0, 0.02, -depth / 2);
    grp.add(floorStrip);

    [-archW / 2, archW / 2].forEach((sx) => {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(depth, archH), tunnelMat);
      side.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      side.position.set(sx, archH / 2, -depth / 2);
      grp.add(side);
    });

    const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(archW + 0.2, archH + 0.1), glowMat);
    backGlow.position.set(0, archH / 2, -depth + 0.05);
    grp.add(backGlow);

    const welcome = new THREE.Mesh(
      new THREE.CircleGeometry(1.65, 18),
      new THREE.MeshBasicMaterial({ color: 0xffc660, transparent: true, opacity: 0.24 })
    );
    welcome.rotation.x = -Math.PI / 2;
    welcome.position.set(0, 0.025, 1.15);
    grp.add(welcome);

    this.scene.add(grp);

    if (!this.mobile) {
      this.goalLight = new THREE.PointLight(0xffa642, 26, 15, 1.4);
      this.goalLight.position.set(g.x, g.y + 1.45, g.z + 0.4);
      this.scene.add(this.goalLight);
    }
  },

  /**
   * 古堡专属「迷雾极暗模式」：大幅收紧孤灯光圈与压黑环境光，仅留浓密黑雾与闪电瞬间破雾！
   */
  setDarkFogMode(enabled) {
    const dark = !!enabled;
    this.castleBaseHemi = dark ? (this.mobile ? 0.11 : 0.075) : (this.mobile ? 0.36 : 0.28);
    this.castleBaseMoon = dark ? (this.mobile ? 0.16 : 0.12) : (this.mobile ? 0.56 : 0.46);
    this.castleTorchScale = dark ? 0.26 : 1.0;
    this.castleBgBase.setHex(dark ? 0x020408 : 0x05080f);

    if (this.scene && this.scene.background && this.scene.background.isColor) {
      this.scene.background.copy(this.castleBgBase);
    }
    if (this.scene && this.scene.fog) {
      this.scene.fog.color.setHex(dark ? 0x020408 : 0x060911);
      this.scene.fog.density = dark ? 0.064 : 0.0175;
    }
    if (this.castleHemiLight) this.castleHemiLight.intensity = this.castleBaseHemi;
    if (this.castleMoonLight) this.castleMoonLight.intensity = this.castleBaseMoon;
    if (this.playerAuraLight) {
      this.playerAuraLight.intensity = dark ? 7.4 : 6.2;
      this.playerAuraLight.distance = dark ? 5.6 : 8.8;
      this.playerAuraLight.decay = dark ? 1.9 : 1.75;
    }
  },

  /**
   * 每帧轻量更新：滚动窗外暴雨 UV、摇曳残烛火光、跟随主角柔光、移动石桥、高反差双闪闪电 + 延迟闷雷
   */
  update(dt, time, playerPos, opts = {}) {
    const reducedMotion = !!opts.reducedMotion;
    const onThunder = opts.onThunder;

    // 1. 窗外暴雨 UV 斜向倾泻滚动
    if (this.castleRainTex) {
      this.castleRainTex.offset.y = (this.castleRainTex.offset.y + dt * 2.55) % 1;
      this.castleRainTex.offset.x = (this.castleRainTex.offset.x - dt * 0.48 + 1) % 1;
    }

    // 2. 壁挂火把火焰与点光轻度摇曳（制造阴森残烛呼吸感）
    if (this.castleTorches) {
      for (let i = 0; i < this.castleTorches.length; i++) {
        const t = this.castleTorches[i];
        const flicker = 0.84 + 0.22 * Math.sin(time * 8.6 + t.phase) + 0.1 * Math.cos(time * 15.4 + t.phase);
        t.flame.scale.set(1.0, flicker, 1.0);
        t.core.scale.set(1.0, 0.88 + flicker * 0.18, 1.0);
      }
    }
    if (this.castleTorchLights) {
      const tScale = this.castleTorchScale !== undefined ? this.castleTorchScale : 1.0;
      for (let i = 0; i < this.castleTorchLights.length; i++) {
        const tl = this.castleTorchLights[i];
        const wob = 1 + Math.sin(time * 7.2 + tl.phase) * 0.08 + Math.cos(time * 13.7 + tl.phase) * 0.04;
        tl.light.intensity = tl.base * tScale * wob;
      }
    }

    // 3. 主角随身微弱柔光（阴森古堡中清晰照亮脚下 4~5 米路况与障碍）
    if (this.playerAuraLight && playerPos) {
      this.playerAuraLight.position.set(playerPos.x, playerPos.y + 1.35, playerPos.z - 0.55);
    }

    // 4. 悬空移动石桥同步推进
    if (this.castleMovingPlatforms) {
      for (let i = 0; i < this.castleMovingPlatforms.length; i++) {
        const mp = this.castleMovingPlatforms[i];
        const s = mp.surface;
        const newX = s.baseX + Math.sin(time * s.speed + (s.phase || 0)) * s.rangeX;
        const dx = newX - mp.prevX;
        mp.prevX = newX;
        mp.group.position.x = newX;
        s.xMin = newX - s.halfW;
        s.xMax = newX + s.halfW;
        s.frameDx = dx;
      }
    }

    // 5. 高反差暴风雨闪电（瞬间照亮窗外枯树、暴雨、地面窗影斑与整条石廊，随后跌回漆黑并滚来闷雷！）
    const ln = this.castleLightning;
    if (ln) {
      if (ln.thunderPending) {
        ln.thunderDelay -= dt;
        if (ln.thunderDelay <= 0) {
          ln.thunderPending = false;
          if (typeof onThunder === 'function') {
            onThunder(ln.thunderStrength);
          }
        }
      }

      if (ln.flashElapsed < 0) {
        ln.timer -= dt;
        if (ln.timer <= 0) {
          ln.flashElapsed = 0;
          ln.timer = 8.5 + Math.random() * 6.5;
          ln.thunderPending = true;
          ln.thunderDelay = 0.55 + Math.random() * 0.45;
          ln.thunderStrength = 0.8 + Math.random() * 0.35;
        }
        ln.intensity = 0;
      } else {
        ln.flashElapsed += dt;
        const e = ln.flashElapsed;
        if (e < 0.065) {
          ln.intensity = 1.0;
        } else if (e < 0.14) {
          ln.intensity = 0.12;
        } else if (e < 0.24) {
          ln.intensity = 0.92;
        } else if (e < 0.58) {
          ln.intensity = 0.92 * Math.pow(1 - (e - 0.24) / 0.34, 1.5);
        } else {
          ln.flashElapsed = -1;
          ln.intensity = 0;
        }
      }

      const effFlash = reducedMotion ? ln.intensity * 0.2 : ln.intensity;
      // 窗外雷云与枯树剪影在闪电瞬间骤然惨白显现！
      for (let i = 0; i < this.castleWindowSkies.length; i++) {
        this.castleWindowSkies[i].color.copy(this.castleSkyBase).lerp(this.castleSkyFlash, effFlash);
      }
      // 窗外暴雨丝在闪电时亮起
      for (let i = 0; i < this.castleWindowRainPanes.length; i++) {
        this.castleWindowRainPanes[i].opacity = 0.28 + effFlash * 0.65;
      }
      // 地面尖拱窗影光斑同步闪亮
      for (let i = 0; i < this.castleMoonProjections.length; i++) {
        this.castleMoonProjections[i].opacity = 0.12 + effFlash * 0.52;
      }
      // 全局暗调瞬间闪白再跌回深黑！
      if (this.castleHemiLight) {
        this.castleHemiLight.intensity = this.castleBaseHemi + effFlash * 1.15;
      }
      if (this.castleMoonLight) {
        this.castleMoonLight.intensity = this.castleBaseMoon + effFlash * 0.95;
      }
      if (this.scene && this.scene.background && this.scene.background.isColor) {
        this.scene.background.copy(this.castleBgBase).lerp(this.castleBgFlash, effFlash * 0.55);
      }
    }

    if (this.goalLight) {
      const baseGoal = this.darkFogMode ? 14 : 26;
      this.goalLight.intensity = baseGoal + Math.sin(time * 3.8) * (this.darkFogMode ? 2.8 : 4.5);
    }
  }
};
