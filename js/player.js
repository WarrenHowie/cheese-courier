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

    // 动画状态
    this.wheelSpinX = 0;
    this.stepPhase = 0;
    this.squashScale = new THREE.Vector3(1, 1, 1);
    this.targetSquash = new THREE.Vector3(1, 1, 1);
    this.jumpAnticipation = 0;
    this.steerLean = 0;
    this.earSpring = 0;
    this.earSpringVel = 0;

    this.root = new THREE.Group();
    this.wheelPivot = new THREE.Group();
    this.mousePivot = new THREE.Group();
    this.edgeChips = [];
    this.chipCavityDecals = [];
    this.mouseParts = {};

    this._buildCheeseWheel();
    this._buildCuteMouse();

    this.root.add(this.wheelPivot);
    this.root.add(this.mousePivot);
    this.scene.add(this.root);
  }

  /**
   * 程序化绘制带立体内凹阴影的瑞士奶酪贴图（彻底取代凸起球体疙瘩）
   */
  _makeCheeseTextures() {
    // 1. 奶酪端面圆盘贴图（内凹深洞 + 上缘深影 + 下缘微亮反光）
    const sideCanvas = document.createElement('canvas');
    sideCanvas.width = 256;
    sideCanvas.height = 256;
    const sc = sideCanvas.getContext('2d');

    const bg = sc.createRadialGradient(128, 128, 18, 128, 128, 128);
    bg.addColorStop(0, '#ffe066');
    bg.addColorStop(0.84, '#f5c22c');
    bg.addColorStop(1, '#d99816');
    sc.fillStyle = bg;
    sc.fillRect(0, 0, 256, 256);

    const drawRecessedHole = (ctx, x, y, r) => {
      // 下缘高光描边（光线打在内凹洞口下壁）
      ctx.beginPath();
      ctx.arc(x, y + r * 0.14, r * 1.04, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 245, 175, 0.55)';
      ctx.fill();

      // 内凹坑底（径向深琥珀渐变）
      const hg = ctx.createRadialGradient(x, y + r * 0.25, r * 0.15, x, y - r * 0.15, r);
      hg.addColorStop(0, '#c98412');
      hg.addColorStop(0.65, '#a86607');
      hg.addColorStop(1, '#7c4703');
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = hg;
      ctx.fill();

      // 顶部内壁新月深阴影（强化凹陷立体感）
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(x, y + r * 0.32, r * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(204, 134, 20, 0.45)';
      ctx.fill();
      ctx.restore();
    };

    const sideHoles = [
      [82, 86, 20], [174, 96, 16], [116, 174, 22],
      [176, 168, 13], [66, 146, 12], [134, 62, 11], [132, 122, 10]
    ];
    sideHoles.forEach(([hx, hy, hr]) => drawRecessedHole(sc, hx, hy, hr));

    const sideTex = new THREE.CanvasTexture(sideCanvas);
    sideTex.colorSpace = THREE.SRGBColorSpace;

    // 2. 奶酪外圈滚面贴图（温润奶酪蜡皮 + 清晰可见的内凹椭圆孔洞，滚动感极强）
    const rimCanvas = document.createElement('canvas');
    rimCanvas.width = 512;
    rimCanvas.height = 128;
    const rc = rimCanvas.getContext('2d');
    const rbg = rc.createLinearGradient(0, 0, 0, 128);
    rbg.addColorStop(0, '#dca01a');
    rbg.addColorStop(0.2, '#f8c938');
    rbg.addColorStop(0.8, '#f8c938');
    rbg.addColorStop(1, '#dca01a');
    rc.fillStyle = rbg;
    rc.fillRect(0, 0, 512, 128);

    const rimHoles = [
      [48, 52, 16], [122, 80, 14], [198, 44, 18], [276, 74, 15],
      [352, 48, 17], [434, 78, 14], [488, 44, 12]
    ];
    rimHoles.forEach(([hx, hy, hr]) => drawRecessedHole(rc, hx, hy, hr));

    const rimTex = new THREE.CanvasTexture(rimCanvas);
    rimTex.colorSpace = THREE.SRGBColorSpace;
    rimTex.wrapS = THREE.RepeatWrapping;

    return { sideTex, rimTex };
  }

  /**
   * 奶酪轮模型：保留完整连续中心滚圈支撑（绝不悬空），外侧边缘布置 3 块可崩缺奶酪角
   */
  _buildCheeseWheel() {
    const R = this.wheelRadius;
    const W = this.wheelWidth;
    const { sideTex, rimTex } = this._makeCheeseTextures();

    const rimMat = new THREE.MeshStandardMaterial({
      map: rimTex,
      emissive: 0x452b00,
      emissiveIntensity: 0.28,
      roughness: 0.48
    });
    const sideMat = new THREE.MeshStandardMaterial({
      map: sideTex,
      emissive: 0x452b00,
      emissiveIntensity: 0.25,
      roughness: 0.5
    });
    const chipMat = new THREE.MeshStandardMaterial({
      color: 0xffd247,
      emissive: 0x452b00,
      emissiveIntensity: 0.26,
      roughness: 0.48
    });
    const cavityMat = new THREE.MeshStandardMaterial({
      color: 0x8f5507,
      roughness: 0.88
    });

    const wheelHolder = new THREE.Group();
    wheelHolder.rotation.z = Math.PI / 2;
    this.wheelPivot.add(wheelHolder);

    // 1. 中心完整支撑奶酪主体（宽 0.62*W，保证小鼠四只小爪子永远踩在完整实心奶酪顶面上！）
    const coreW = W * 0.64;
    const coreCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(R, R, coreW, 24, 1, false),
      [rimMat, sideMat, sideMat]
    );
    coreCyl.castShadow = true;
    coreCyl.receiveShadow = true;
    wheelHolder.add(coreCyl);

    // 2. 两侧外圈护边：每侧沿圆周分为 3 组「固定边 + 可崩缺外角」
    // 这样每次撞击都会在外圈边缘崩出一块超明显的立体缺口，但顶部中心支撑圆弧始终连贯不悬空！
    const edgeW = (W - coreW) / 2;
    const segStep = (Math.PI * 2) / 3;
    const chipArc = 0.68; // ~39° 显眼崩缺口
    const solidArc = segStep - chipArc;

    this.edgeChips = [];
    this.chipCavityDecals = [];

    for (let i = 0; i < 3; i++) {
      const startA = i * segStep;
      const chipStart = startA + solidArc;

      // 两侧固定边弧
      [-1, 1].forEach((side) => {
        const yOff = side * (coreW / 2 + edgeW / 2);
        const fixedEdge = new THREE.Mesh(
          new THREE.CylinderGeometry(R, R, edgeW, 12, 1, false, startA, solidArc),
          [rimMat, sideMat, sideMat]
        );
        fixedEdge.position.y = yOff;
        fixedEdge.castShadow = true;
        wheelHolder.add(fixedEdge);
      });

      // 对应的可崩缺外缘双侧奶酪块（受伤一次崩飞一组！）
      const chipGroup = new THREE.Group();
      [-1, 1].forEach((side) => {
        const yOff = side * (coreW / 2 + edgeW / 2);
        const piece = new THREE.Mesh(
          new THREE.CylinderGeometry(R + 0.004, R + 0.004, edgeW, 8, 1, false, chipStart, chipArc),
          chipMat
        );
        piece.position.y = yOff;
        piece.castShadow = true;
        chipGroup.add(piece);
      });
      wheelHolder.add(chipGroup);
      this.edgeChips.push(chipGroup);

      // 崩缺后露出的深琥珀粗糙缺口痕迹（仅贴合两侧内凹边壁，保持顶部圆弧平滑无凸起！）
      const scarGroup = new THREE.Group();
      [-1, 1].forEach((side) => {
        const scar = new THREE.Mesh(
          new THREE.CylinderGeometry(R * 0.94, R * 0.94, edgeW * 0.32, 8, 1, false, chipStart + 0.04, chipArc - 0.08),
          cavityMat
        );
        scar.position.y = side * (coreW / 2 + 0.004);
        scarGroup.add(scar);
      });
      scarGroup.visible = false;
      wheelHolder.add(scarGroup);
      this.chipCavityDecals.push(scarGroup);
    }
  }

  /**
   * 用 CatmullRomCurve3 + 渐细 TubeGeometry 构建柔顺 S 形粉色长尾巴
   */
  _buildTaperedTail(pinkMat) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0, 0.0),
      new THREE.Vector3(0, 0.03, 0.12),
      new THREE.Vector3(0.025, 0.11, 0.23),
      new THREE.Vector3(-0.02, 0.17, 0.34),
      new THREE.Vector3(0.01, 0.14, 0.44),
      new THREE.Vector3(0.0, 0.21, 0.52)
    ]);

    const tubularSegs = 22;
    const radialSegs = 8;
    const baseRadius = 0.032;
    const geo = new THREE.TubeGeometry(curve, tubularSegs, baseRadius, radialSegs, false);

    // 沿中心曲线参数 t 从粗到细丝滑缩放每个横截面环（根部 1.0 -> 尾尖 0.26）
    const pos = geo.attributes.position;
    const centerPt = new THREE.Vector3();
    const vtx = new THREE.Vector3();
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      curve.getPointAt(t, centerPt);
      const scale = 1.0 - 0.74 * Math.pow(t, 0.85);
      for (let j = 0; j <= radialSegs; j++) {
        const idx = i * (radialSegs + 1) + j;
        vtx.fromBufferAttribute(pos, idx);
        vtx.sub(centerPt).multiplyScalar(scale).add(centerPt);
        pos.setXYZ(idx, vtx.x, vtx.y, vtx.z);
      }
    }
    geo.computeVertexNormals();

    const tailGroup = new THREE.Group();
    const tube = new THREE.Mesh(geo, pinkMat);
    tube.castShadow = true;
    tailGroup.add(tube);

    // 圆润尾尖收口小球
    const endPt = curve.getPointAt(1);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(baseRadius * 0.28, 6, 6), pinkMat);
    tip.position.copy(endPt);
    tailGroup.add(tip);

    return tailGroup;
  }

  /**
   * 重塑超萌 Q 版精致小老鼠（大头小身、双高光大眼睛、小眉毛、粉嫩腮红、柔润弹性圆耳、
   * 渐细光滑 S 尾巴、双飘带红围巾 + 迷你歪戴快递帽、四只圆润粉爪精准贴合奶酪顶面）
   */
  _buildCuteMouse() {
    const furMat = new THREE.MeshStandardMaterial({
      color: 0xb6a899,
      emissive: 0x261f19,
      emissiveIntensity: 0.22,
      roughness: 0.72
    });
    const earOuterMat = new THREE.MeshStandardMaterial({
      color: 0xa99a8b,
      emissive: 0x241d17,
      emissiveIntensity: 0.2,
      roughness: 0.74
    });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: 0xf4ebe0,
      emissive: 0x261f18,
      emissiveIntensity: 0.16,
      roughness: 0.8
    });
    const pinkMat = new THREE.MeshStandardMaterial({
      color: 0xf9aec1,
      emissive: 0x3b1a25,
      emissiveIntensity: 0.18,
      roughness: 0.56
    });
    const blushMat = new THREE.MeshStandardMaterial({
      color: 0xfb8da8,
      emissive: 0x451220,
      emissiveIntensity: 0.2,
      roughness: 0.65
    });
    const noseMat = new THREE.MeshStandardMaterial({
      color: 0xf26d93,
      roughness: 0.35
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x171414,
      roughness: 0.1,
      metalness: 0.15
    });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const browMat = new THREE.MeshStandardMaterial({ color: 0x52443a, roughness: 0.8 });
    const scarfMat = new THREE.MeshStandardMaterial({
      color: 0xe0463a,
      emissive: 0x300906,
      emissiveIntensity: 0.18,
      roughness: 0.68
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xd94436,
      emissive: 0x2b0805,
      emissiveIntensity: 0.16,
      roughness: 0.6
    });
    const capBadgeMat = new THREE.MeshStandardMaterial({
      color: 0xffd54a,
      emissive: 0x4a3000,
      emissiveIntensity: 0.25,
      roughness: 0.4
    });

    // 精准对齐奶酪轮最顶点切面（y = 0 即轮顶表面！）
    this.mousePivot.position.y = this.wheelRadius;

    const bodyRoot = new THREE.Group();
    this.mousePivot.add(bodyRoot);

    // 1. Q 版软萌圆滚滚小身体（略小于大头，突出萌系比例）
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), furMat);
    torso.scale.set(1.02, 0.96, 1.12);
    torso.position.set(0, 0.21, 0.03);
    torso.castShadow = true;
    bodyRoot.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), bellyMat);
    belly.scale.set(0.92, 0.88, 0.78);
    belly.position.set(0, 0.19, -0.055);
    bodyRoot.add(belly);

    // 2. Q 版大圆头（软萌圆脸 + 微隆圆吻部 + 腮红 + 圆鼻头，绝无尖锐耗子嘴！）
    const head = new THREE.Group();
    head.position.set(0, 0.43, -0.07);
    bodyRoot.add(head);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), furMat);
    cranium.scale.set(1.05, 0.95, 1.0);
    cranium.castShadow = true;
    head.add(cranium);

    // 饱满软萌的圆吻部与两侧小圆脸颊
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.084, 12, 10), bellyMat);
    muzzle.scale.set(1.24, 0.84, 0.92);
    muzzle.position.set(0, -0.042, -0.155);
    head.add(muzzle);

    [-0.088, 0.088].forEach((cx) => {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), furMat);
      cheek.scale.set(1.05, 0.86, 0.88);
      cheek.position.set(cx, -0.042, -0.125);
      head.add(cheek);

      // 粉嫩椭圆小腮红
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), blushMat);
      blush.scale.set(1.25, 0.72, 0.42);
      blush.position.set(cx * 1.18, -0.032, -0.165);
      head.add(blush);
    });

    // 小巧精致粉红圆鼻头
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 8), noseMat);
    nose.scale.set(1.18, 0.88, 0.95);
    nose.position.set(0, -0.022, -0.228);
    head.add(nose);

    // 细腻小胡须（左右各两根微微上扬）
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x4b3f36 });
    [-1, 1].forEach((side) => {
      [-0.015, 0.018].forEach((wy) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.007, 0.007), whiskerMat);
        w.position.set(side * 0.13, -0.035 + wy, -0.185);
        w.rotation.z = side * (wy * 5.0);
        w.rotation.y = side * 0.25;
        head.add(w);
      });
    });

    // 3. 水汪汪大眼睛（黑亮圆眼 + 一大一小双白色高光点 + 灵动小眉毛）
    const brows = [];
    [-1, 1].forEach((side) => {
      const ex = side * 0.078;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), eyeMat);
      eye.position.set(ex, 0.028, -0.152);
      head.add(eye);

      // 大白色高光点（左上）
      const glintBig = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), glintMat);
      glintBig.position.set(ex - 0.014, 0.044, -0.194);
      head.add(glintBig);

      // 小白色高光点（右下）
      const glintSmall = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 6, 6), glintMat);
      glintSmall.position.set(ex + 0.016, 0.014, -0.196);
      head.add(glintSmall);

      // 灵动小弯眉毛
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.036, 4, 6), browMat);
      brow.rotation.z = Math.PI / 2 - side * 0.18;
      brow.position.set(ex, 0.098, -0.16);
      head.add(brow);
      brows.push({ mesh: brow, side });
    });

    // 4. 柔润厚实的立体大圆耳朵（非扁平圆盘，奔跑跳跃时弹性轻抖！）
    const ears = [];
    [-1, 1].forEach((side) => {
      const earPivot = new THREE.Group();
      earPivot.position.set(side * 0.145, 0.135, 0.015);
      earPivot.rotation.z = -side * 0.28;
      earPivot.rotation.y = side * 0.22;

      const outerEar = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 12), earOuterMat);
      outerEar.scale.set(1.0, 1.05, 0.42);
      outerEar.position.set(side * 0.02, 0.04, 0);
      outerEar.castShadow = true;
      earPivot.add(outerEar);

      const innerEar = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), pinkMat);
      innerEar.scale.set(0.98, 1.0, 0.32);
      innerEar.position.set(side * 0.02, 0.036, -0.026);
      earPivot.add(innerEar);

      head.add(earPivot);
      ears.push({ pivot: earPivot, side, baseRotZ: -side * 0.28 });
    });

    // 5. 歪戴迷你小快递帽（配金色小奶酪徽章，与两只圆耳巧妙错位不穿模！）
    const capGroup = new THREE.Group();
    capGroup.position.set(-0.02, 0.175, -0.02);
    capGroup.rotation.z = 0.2;
    capGroup.rotation.x = -0.08;
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      capMat
    );
    crown.scale.set(1.05, 0.78, 1.1);
    crown.castShadow = true;
    capGroup.add(crown);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.018, 10, 1, false, -Math.PI * 0.45, Math.PI * 0.9), capMat);
    visor.position.set(0, 0.008, -0.055);
    visor.rotation.y = Math.PI;
    capGroup.add(visor);
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.026, 8), capBadgeMat);
    badge.position.set(0, 0.04, -0.096);
    badge.rotation.y = Math.PI;
    capGroup.add(badge);
    head.add(capGroup);

    // 6. 标志性红色快递小围巾 + 两条随奔跑向后飘动的围巾飘带
    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.036, 8, 14), scarfMat);
    scarfRing.rotation.x = Math.PI / 2 + 0.14;
    scarfRing.position.set(0, 0.295, -0.02);
    scarfRing.castShadow = true;
    bodyRoot.add(scarfRing);

    const ribbonA = new THREE.Group();
    ribbonA.position.set(-0.055, 0.285, 0.11);
    const tailMeshA = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.016, 0.22), scarfMat);
    tailMeshA.position.set(0, -0.01, 0.11);
    tailMeshA.castShadow = true;
    ribbonA.add(tailMeshA);
    bodyRoot.add(ribbonA);

    const ribbonB = new THREE.Group();
    ribbonB.position.set(0.045, 0.28, 0.11);
    const tailMeshB = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.014, 0.17), scarfMat);
    tailMeshB.position.set(0, -0.02, 0.085);
    ribbonB.add(tailMeshB);
    bodyRoot.add(ribbonB);

    // 7. 四只圆润粉色小爪子（精准计算高度，站立与奔跑时牢牢贴合奶酪轮顶面 y=0！）
    const makeCuteLeg = (x, z, isFront) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.125, z);
      const thigh = new THREE.Mesh(
        new THREE.CapsuleGeometry(isFront ? 0.03 : 0.036, 0.055, 4, 6),
        furMat
      );
      thigh.position.y = -0.052;
      pivot.add(thigh);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(isFront ? 0.038 : 0.044, 8, 6), pinkMat);
      paw.scale.set(1.0, 0.65, 1.32);
      // 爪底精确落到 y = 0.125 - 0.10 - 0.026 = -0.001（严密贴合轮顶！）
      paw.position.set(0, -0.10, -0.02);
      pivot.add(paw);
      bodyRoot.add(pivot);
      return pivot;
    };

    const legFL = makeCuteLeg(-0.088, -0.09, true);
    const legFR = makeCuteLeg(0.088, -0.09, true);
    const legBL = makeCuteLeg(-0.095, 0.09, false);
    const legBR = makeCuteLeg(0.095, 0.09, false);

    // 8. 光滑渐变 S 形粉色长尾巴（TubeGeometry + CatmullRomCurve3）
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.15, 0.145);
    tailPivot.add(this._buildTaperedTail(pinkMat));
    bodyRoot.add(tailPivot);

    // 9. 被捕鼠夹弹飞时头顶搞笑转圈小星星（纯喜剧无血腥）
    const dizzyGroup = new THREE.Group();
    dizzyGroup.position.set(0, 0.72, -0.05);
    dizzyGroup.visible = false;
    const dizzyMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), dizzyMat);
      st.position.set(Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19);
      dizzyGroup.add(st);
    }
    bodyRoot.add(dizzyGroup);

    this.mouseParts = {
      bodyRoot,
      head,
      ears,
      brows,
      ribbonA,
      ribbonB,
      legFL,
      legFR,
      legBL,
      legBR,
      tailPivot,
      dizzyGroup
    };
  }

  /**
   * 按剩余完整度（3/2/1/0）更新奶酪轮边缘崩缺外观（顶面中心支撑始终完整！）
   */
  syncCheeseVisuals() {
    const missing = this.maxIntegrity - this.integrity;
    for (let i = 0; i < this.edgeChips.length; i++) {
      const chipped = i < missing;
      this.edgeChips[i].visible = !chipped;
      this.chipCavityDecals[i].visible = chipped;
    }
  }

  resetTo(spawnPoint, keepIntegrity = false) {
    this.pos.set(spawnPoint.x, spawnPoint.y + this.wheelRadius, spawnPoint.z);
    this.vel.set(0, 0, 0);
    this.yaw = spawnPoint.yaw || 0;
    this.grounded = true;
    this.coyoteTimer = 0.14;
    this.jumpBufferTimer = 0;
    this.boostEnergy = 100;
    this.isBoosting = false;
    this.boostCooldown = 0;
    this.invulnTimer = 0.6;
    this.trapBoingTimer = 0;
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
      if (s.kind === 'flat') {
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
      const zLo = s.kind === 'flat' ? s.zMin : Math.min(s.zStart, s.zEnd);
      const zHi = s.kind === 'flat' ? s.zMax : Math.max(s.zStart, s.zEnd);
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
      const zLo = s.kind === 'flat' ? s.zMin : Math.min(s.zStart, s.zEnd);
      const zHi = s.kind === 'flat' ? s.zMax : Math.max(s.zStart, s.zEnd);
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
   * 相机相对 360° 移动与物理更新
   * @param {number} camYaw 当前摄像机水平旋转角
   */
  update(dt, input, camYaw, audio, effects, time) {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.trapBoingTimer > 0) this.trapBoingTimer = Math.max(0, this.trapBoingTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.boostCooldown > 0) this.boostCooldown = Math.max(0, this.boostCooldown - dt);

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

    // 2. Shift / 触控加速键 短暂加速逻辑
    const wantsBoost = (input.boost || input.touchBoost) && hasMoveInput && this.boostCooldown <= 0 && this.boostEnergy > 8;
    if (wantsBoost) {
      if (!this.isBoosting) audio.playBoost();
      this.isBoosting = true;
      this.boostEnergy = Math.max(0, this.boostEnergy - 44 * dt);
      if (this.boostEnergy <= 1) {
        this.isBoosting = false;
        this.boostCooldown = 0.72;
      }
    } else {
      this.isBoosting = false;
      this.boostEnergy = Math.min(100, this.boostEnergy + 24 * dt);
    }

    // 3. 自然惯性滚动加速度与转向朝向平滑插值（支持摇杆轻推慢滚微调，键盘始终满速 1.0）
    const speedScale = this.isBoosting ? 1 : (0.35 + 0.65 * inputMag);
    const accelScale = this.isBoosting ? 1 : (0.55 + 0.45 * inputMag);
    const maxSpeed = (this.isBoosting ? 10.2 : 6.9) * speedScale;
    const accel = (this.grounded ? (this.isBoosting ? 24.5 : 17.5) : 9.2) * accelScale;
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

    // 限速
    const curSpd = Math.hypot(this.vel.x, this.vel.z);
    const cap = maxSpeed + slopeBonus;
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

    // 四只圆润粉色小爪子快速交替倒腾踩球
    mp.legFL.rotation.x = swing;
    mp.legBR.rotation.x = swing * 1.05;
    mp.legFR.rotation.x = -swing;
    mp.legBL.rotation.x = -swing * 1.05;

    // 头部与灵动小眉毛表情
    mp.head.rotation.y = this.steerLean * 0.65;
    mp.head.rotation.x = Math.sin(time * 2.8) * 0.035;
    const browLift = !this.grounded ? 0.014 : moveFactor * 0.006;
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
};
