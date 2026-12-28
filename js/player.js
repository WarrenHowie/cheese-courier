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

  /**
   * 高度图 Canvas -> 切线空间法线贴图（让每个奶酪孔在任意灯光角度下都呈现真实凹陷光影！）
   */
  _heightCanvasToNormalTexture(heightCanvas, strength = 2.6, wrapRepeatS = false) {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const hCtx = heightCanvas.getContext('2d');
    const src = hCtx.getImageData(0, 0, w, h).data;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const oCtx = outCanvas.getContext('2d');
    const outImg = oCtx.createImageData(w, h);
    const dst = outImg.data;

    const sample = (x, y) => {
      const sx = wrapRepeatS ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
      const sy = Math.max(0, Math.min(h - 1, y));
      return src[(sy * w + sx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = sample(x - 1, y - 1);
        const t = sample(x, y - 1);
        const tr = sample(x + 1, y - 1);
        const l = sample(x - 1, y);
        const r = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const b = sample(x, y + 1);
        const br = sample(x + 1, y + 1);

        const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
        let nx = -dX * strength;
        let ny = dY * strength;
        let nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        nx *= inv;
        ny *= inv;
        nz *= inv;

        const idx = (y * w + x) * 4;
        dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    oCtx.putImageData(outImg, 0, 0);

    const tex = new THREE.CanvasTexture(outCanvas);
    if (wrapRepeatS) tex.wrapS = THREE.RepeatWrapping;
    return tex;
  }

  /**
   * 一次性构建奶酪端面 + 滚面的切线空间法线贴图（全皮肤复用，零额外内存开销）
   */
  _getCheeseNormalMaps() {
    if (this.cheeseNormalMaps) return this.cheeseNormalMaps;

    const paintCraterHeight = (ctx, x, y, r) => {
      // 略微柔和卷起的洞口边缘 -> 丝滑内凹碗底
      const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r * 1.18);
      g.addColorStop(0.0, 'rgb(28, 28, 28)');
      g.addColorStop(0.55, 'rgb(64, 64, 64)');
      g.addColorStop(0.84, 'rgb(168, 168, 168)');
      g.addColorStop(0.95, 'rgb(232, 232, 232)');
      g.addColorStop(1.0, 'rgba(218, 218, 218, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.18, 0, Math.PI * 2);
      ctx.fill();
    };

    const addWaxGrain = (ctx, w, h, seed) => {
      let s = seed;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 220; i++) {
        const gx = rand() * w;
        const gy = rand() * h;
        const gr = 2.0 + rand() * 4.5;
        const shade = rand() > 0.5 ? 'rgba(230,230,230,0.038)' : 'rgba(202,202,202,0.038)';
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // 1. 端面高度图 -> 法线贴图
    const sideH = document.createElement('canvas');
    sideH.width = 256;
    sideH.height = 256;
    const shc = sideH.getContext('2d');
    shc.fillStyle = 'rgb(218, 218, 218)';
    shc.fillRect(0, 0, 256, 256);
    addWaxGrain(shc, 256, 256, 1337);
    this.sideHoleDefs.forEach((hd) => {
      const px = (0.5 + hd.nx * 0.5) * 256;
      const py = (0.5 + hd.nz * 0.5) * 256;
      const pr = hd.nr * 128;
      paintCraterHeight(shc, px, py, pr);
    });
    const sideNormal = this._heightCanvasToNormalTexture(sideH, 2.2, false);

    // 2. 滚面高度图 -> 法线贴图（支持水平无缝循环）
    const rimH = document.createElement('canvas');
    rimH.width = 512;
    rimH.height = 128;
    const rhc = rimH.getContext('2d');
    rhc.fillStyle = 'rgb(218, 218, 218)';
    rhc.fillRect(0, 0, 512, 128);
    addWaxGrain(rhc, 512, 128, 4242);
    this.rimHoleDefs.forEach((hd) => {
      const px = hd.u * 512;
      const py = (1 - hd.v) * 128;
      const pr = hd.rv * 128;
      paintCraterHeight(rhc, px, py, pr);
      if (px < pr * 1.4) paintCraterHeight(rhc, px + 512, py, pr);
      if (px > 512 - pr * 1.4) paintCraterHeight(rhc, px - 512, py, pr);
    });
    const rimNormal = this._heightCanvasToNormalTexture(rimH, 2.1, true);

    this.cheeseNormalMaps = { sideNormal, rimNormal };
    return this.cheeseNormalMaps;
  }

  /**
   * 程序化绘制带立体内凹阴影的奶酪色彩贴图（与 3D 顶点凹陷位置 1:1 严格对齐！）
   */
  _makeCheeseTextures(palette) {
    const p = palette || {
      pattern: 'holes',
      sideCenter: '#ffe066',
      sideMid: '#f5c22c',
      sideEdge: '#d99816',
      rimEdge: '#dca01a',
      rimBody: '#f8c938',
      holeHi: 'rgba(255, 245, 175, 0.55)',
      holeInner: '#c98412',
      holeMid: '#a86607',
      holeDark: '#7c4703',
      holeShade: 'rgba(204, 134, 20, 0.45)'
    };

    const drawRecessedHole = (ctx, x, y, r) => {
      // 柔和洞口受光圈
      ctx.beginPath();
      ctx.arc(x, y + r * 0.1, r * 1.08, 0, Math.PI * 2);
      ctx.fillStyle = p.holeHi;
      ctx.fill();

      // 深邃光滑碗底环境光遮蔽（AO）渐变
      const hg = ctx.createRadialGradient(x, y + r * 0.16, r * 0.12, x, y, r * 1.02);
      hg.addColorStop(0, p.holeDark);
      hg.addColorStop(0.55, p.holeMid);
      hg.addColorStop(0.88, p.holeInner);
      hg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.beginPath();
      ctx.arc(x, y, r * 1.02, 0, Math.PI * 2);
      ctx.fillStyle = hg;
      ctx.fill();

      // 内壁柔影层次
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r * 0.96, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(x, y + r * 0.28, r * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = p.holeShade;
      ctx.fill();
      ctx.restore();
    };

    const drawPatternDecor = (ctx, w, h, isSide) => {
      if (p.pattern === 'berry') {
        ctx.fillStyle = p.seedColor || '#fff0c2';
        const pts = isSide
          ? [[52, 64], [198, 66], [148, 36], [56, 192], [204, 186], [104, 128], [160, 134], [92, 210], [182, 132]]
          : [[24, 30], [82, 96], [156, 36], [234, 92], [312, 34], [388, 96], [462, 36], [90, 44], [260, 32], [412, 52]];
        pts.forEach(([sx, sy], idx) => {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate((idx % 5) * 0.55 - 1.0);
          ctx.beginPath();
          ctx.ellipse(0, 0, 4.2, 2.1, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      } else if (p.pattern === 'truffle') {
        ctx.save();
        ctx.strokeStyle = p.accentGold || 'rgba(255, 215, 90, 0.72)';
        ctx.lineWidth = isSide ? 2.4 : 2.0;
        ctx.lineCap = 'round';
        const curves = isSide
          ? [
              [22, 110, 96, 48, 168, 124, 232, 80],
              [36, 184, 118, 138, 162, 212, 224, 168]
            ]
          : [
              [0, 36, 120, 12, 240, 88, 360, 38],
              [140, 102, 270, 52, 390, 110, 512, 64]
            ];
        curves.forEach(([x0, y0, x1, y1, x2, y2, x3, y3]) => {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3);
          ctx.stroke();
        });
        ctx.restore();
      } else if (p.pattern === 'starlight') {
        ctx.fillStyle = p.starColor || 'rgba(255, 252, 220, 0.9)';
        const drawStar4 = (x, y, r) => {
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            const rad = i % 2 === 0 ? r : r * 0.34;
            const px = x + Math.cos(a) * rad;
            const py = y + Math.sin(a) * rad;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        };
        const stars = isSide
          ? [[56, 56, 9], [202, 70, 8], [150, 134, 7], [68, 198, 8], [198, 194, 9], [128, 34, 7]]
          : [[26, 28, 8], [94, 94, 7], [164, 30, 9], [240, 96, 8], [316, 32, 7], [394, 92, 9], [466, 30, 8]];
        stars.forEach(([sx, sy, sr]) => drawStar4(sx, sy, sr));
      }
    };

    // 1. 奶酪端面圆盘贴图（与 3D 端面孔洞 100% 重合）
    const sideCanvas = document.createElement('canvas');
    sideCanvas.width = 256;
    sideCanvas.height = 256;
    const sc = sideCanvas.getContext('2d');

    const bg = sc.createRadialGradient(128, 128, 18, 128, 128, 128);
    bg.addColorStop(0, p.sideCenter);
    bg.addColorStop(0.84, p.sideMid);
    bg.addColorStop(1, p.sideEdge);
    sc.fillStyle = bg;
    sc.fillRect(0, 0, 256, 256);

    drawPatternDecor(sc, 256, 256, true);

    this.sideHoleDefs.forEach((hd) => {
      const px = (0.5 + hd.nx * 0.5) * 256;
      const py = (0.5 + hd.nz * 0.5) * 256;
      const pr = hd.nr * 128;
      drawRecessedHole(sc, px, py, pr);
    });

    const sideTex = new THREE.CanvasTexture(sideCanvas);
    sideTex.colorSpace = THREE.SRGBColorSpace;

    // 2. 奶酪外圈滚面贴图（与 3D 滚面孔洞 100% 重合）
    const rimCanvas = document.createElement('canvas');
    rimCanvas.width = 512;
    rimCanvas.height = 128;
    const rc = rimCanvas.getContext('2d');
    const rbg = rc.createLinearGradient(0, 0, 0, 128);
    rbg.addColorStop(0, p.rimEdge);
    rbg.addColorStop(0.18, p.rimBody);
    rbg.addColorStop(0.82, p.rimBody);
    rbg.addColorStop(1, p.rimEdge);
    rc.fillStyle = rbg;
    rc.fillRect(0, 0, 512, 128);

    drawPatternDecor(rc, 512, 128, false);

    this.rimHoleDefs.forEach((hd) => {
      const px = hd.u * 512;
      const py = (1 - hd.v) * 128;
      const pr = hd.rv * 128;
      drawRecessedHole(rc, px, py, pr);
      if (px < pr * 1.4) drawRecessedHole(rc, px + 512, py, pr);
      if (px > 512 - pr * 1.4) drawRecessedHole(rc, px - 512, py, pr);
    });

    const rimTex = new THREE.CanvasTexture(rimCanvas);
    rimTex.colorSpace = THREE.SRGBColorSpace;
    rimTex.wrapS = THREE.RepeatWrapping;

    return { sideTex, rimTex };
  }

  /**
   * 构建高细分「真实 3D 物理凹坑」奶酪圆盘端面（每个奶酪孔在网格顶点上真实向内挖出光滑碗状凹陷！）
   */
  _buildSculptedCheeseCap(radius, fullRadius, yPlane, sideSign) {
    const radialSegs = 44;
    const ringSegs = 14;
    const positions = [];
    const uvs = [];
    const indices = [];

    const holeDepthAt = (x, z) => {
      const nx = x / fullRadius;
      const nz = z / fullRadius;
      let maxDip = 0;
      for (let i = 0; i < this.sideHoleDefs.length; i++) {
        const h = this.sideHoleDefs[i];
        const d = Math.hypot(nx - h.nx, nz - h.nz);
        const span = h.nr * 1.15;
        if (d < span) {
          const t = d / span;
          const bowl = Math.pow(1 - t * t, 1.7);
          const dip = h.depth * bowl;
          if (dip > maxDip) maxDip = dip;
        }
      }
      return maxDip;
    };

    // 中心顶点（索引 0）
    const cDip = holeDepthAt(0, 0);
    positions.push(0, yPlane - sideSign * cDip, 0);
    uvs.push(0.5, 0.5);

    // 同心圆环网格（逐点向下雕刻真实凹坑）
    for (let ir = 1; ir <= ringSegs; ir++) {
      const rFrac = ir / ringSegs;
      const r = rFrac * radius;
      // 最外两圈轻微自然柔化倒角，与滚面倒角无缝衔接
      const edgeDrop = rFrac > 0.9 ? Math.pow((rFrac - 0.9) / 0.1, 2) * 0.008 : 0;
      for (let ia = 0; ia <= radialSegs; ia++) {
        const a = (ia / radialSegs) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const dip = holeDepthAt(x, z);
        const y = yPlane - sideSign * (dip + edgeDrop);
        positions.push(x, y, z);
        uvs.push(0.5 + x / (2 * fullRadius), 0.5 - z / (2 * fullRadius));
      }
    }

    const stride = radialSegs + 1;
    // 中心扇形（法线严格朝向 sideSign * Y）
    for (let ia = 0; ia < radialSegs; ia++) {
      const a0 = 1 + ia;
      const a1 = 1 + ia + 1;
      if (sideSign > 0) indices.push(0, a1, a0);
      else indices.push(0, a0, a1);
    }
    // 同心环带四边形
    for (let ir = 1; ir < ringSegs; ir++) {
      const row0 = 1 + (ir - 1) * stride;
      const row1 = 1 + ir * stride;
      for (let ia = 0; ia < radialSegs; ia++) {
        const p00 = row0 + ia;
        const p01 = row0 + ia + 1;
        const p10 = row1 + ia;
        const p11 = row1 + ia + 1;
        if (sideSign > 0) {
          indices.push(p00, p01, p11, p00, p11, p10);
        } else {
          indices.push(p00, p11, p01, p00, p10, p11);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 构建带圆润蜡皮倒角 + 真实 3D 滚面凹陷孔洞的奶酪滚面弧段
   */
  _buildSculptedRimArc(R, halfW, bevel, yMin, yMax, thetaStart, thetaLen, radialSegs, axialSegs, carveDimples = true) {
    const positions = [];
    const uvs = [];
    const indices = [];

    const radiusAtY = (y) => {
      const distFromEnd = halfW - Math.abs(y);
      if (distFromEnd >= bevel) return R;
      const t = Math.max(0, Math.min(1, 1 - distFromEnd / bevel));
      // 1/4 圆弧倒角，边缘温润饱满无生硬棱角
      return (R - bevel) + Math.sqrt(Math.max(0, 1 - t * t)) * bevel;
    };

    const rimDipAt = (u, v) => {
      if (!carveDimples) return 0;
      let maxDip = 0;
      for (let i = 0; i < this.rimHoleDefs.length; i++) {
        const h = this.rimHoleDefs[i];
        let du = Math.abs(u - h.u);
        if (du > 0.5) du = 1 - du;
        const dv = Math.abs(v - h.v);
        const normD = Math.hypot(du / (h.ru * 1.15), dv / (h.rv * 1.15));
        if (normD < 1) {
          const bowl = Math.pow(1 - normD * normD, 1.7);
          const dip = h.depth * bowl;
          if (dip > maxDip) maxDip = dip;
        }
      }
      return maxDip;
    };

    for (let iy = 0; iy <= axialSegs; iy++) {
      const fy = iy / axialSegs;
      const y = yMin + (yMax - yMin) * fy;
      const v = (y + halfW) / (2 * halfW);
      const baseR = radiusAtY(y);
      // 靠近倒角端边平滑衰减凹陷，保证端面衔接严丝合缝
      const edgeFade = Math.min(1, Math.max(0, (halfW - bevel * 0.85 - Math.abs(y)) / 0.035));

      for (let ia = 0; ia <= radialSegs; ia++) {
        const a = thetaStart + (ia / radialSegs) * thetaLen;
        const u = ((a / (Math.PI * 2)) % 1 + 1) % 1;
        const dip = rimDipAt(u, v) * edgeFade;
        const r = baseR - dip;
        positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
        uvs.push(a / (Math.PI * 2), v);
      }
    }

    const stride = radialSegs + 1;
    for (let iy = 0; iy < axialSegs; iy++) {
      for (let ia = 0; ia < radialSegs; ia++) {
        const p00 = iy * stride + ia;
        const p01 = (iy + 1) * stride + ia;
        const p10 = iy * stride + ia + 1;
        const p11 = (iy + 1) * stride + ia + 1;
        indices.push(p00, p01, p11, p00, p11, p10);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 奶酪轮模型（真实 3D 顶点凹陷 + 切线法线贴图 + 圆润蜡皮倒角 + 3 阶段外缘崩缺）
   */
  _buildCheeseWheel() {
    const R = this.wheelRadius;
    const W = this.wheelWidth;
    const halfW = W / 2;
    const bevel = 0.032;
    const defaultTex = this._makeCheeseTextures(null);
    this.cheeseTextureCache.set('swiss', defaultTex);
    const { sideTex, rimTex } = defaultTex;
    const { sideNormal, rimNormal } = this._getCheeseNormalMaps();

    const rimMat = new THREE.MeshPhysicalMaterial({
      map: rimTex,
      normalMap: rimNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      emissive: 0x452b00,
      emissiveIntensity: 0.28,
      roughness: 0.42,
      metalness: 0.0,
      clearcoat: 0.16,
      clearcoatRoughness: 0.42
    });
    const sideMat = new THREE.MeshPhysicalMaterial({
      map: sideTex,
      normalMap: sideNormal,
      normalScale: new THREE.Vector2(1.35, 1.35),
      emissive: 0x452b00,
      emissiveIntensity: 0.25,
      roughness: 0.44,
      metalness: 0.0,
      clearcoat: 0.14,
      clearcoatRoughness: 0.46
    });
    const chipMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd247,
      normalMap: rimNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      emissive: 0x452b00,
      emissiveIntensity: 0.26,
      roughness: 0.44,
      metalness: 0.0,
      clearcoat: 0.14,
      clearcoatRoughness: 0.45
    });
    const cavityMat = new THREE.MeshStandardMaterial({
      color: 0x8f5507,
      roughness: 0.88
    });

    this.cheeseMats = { rimMat, sideMat, chipMat, cavityMat };

    const wheelHolder = new THREE.Group();
    wheelHolder.rotation.z = Math.PI / 2;
    this.wheelPivot.add(wheelHolder);

    // 1. 中心完整支撑奶酪滚面（宽 0.62*W，带真实 3D 滚面凹洞，小鼠四爪始终稳踩不悬空）
    const coreHalfW = W * 0.31;
    const coreRim = new THREE.Mesh(
      this._buildSculptedRimArc(R, halfW, bevel, -coreHalfW, coreHalfW, 0, Math.PI * 2, 52, 10, true),
      rimMat
    );
    coreRim.castShadow = true;
    coreRim.receiveShadow = true;
    wheelHolder.add(coreRim);

    // 2. 左右整片高细分 3D 物理凹陷端面圆盘（彻底消除旧版拼缝，每个奶酪孔都有真实立体深坑！）
    const capRadius = R - bevel + 0.004;
    [-1, 1].forEach((sideSign) => {
      const cap = new THREE.Mesh(
        this._buildSculptedCheeseCap(capRadius, R, sideSign * halfW, sideSign),
        sideMat
      );
      cap.castShadow = true;
      cap.receiveShadow = true;
      wheelHolder.add(cap);
    });

    // 3. 两侧圆润倒角护边（每侧 3 组「固定倒角弧 + 可崩缺外缘角」）
    const segStep = (Math.PI * 2) / 3;
    const chipArc = 0.68; // ~39° 显眼崩缺口
    const solidArc = segStep - chipArc;

    this.edgeChips = [];
    this.chipCavityDecals = [];

    for (let i = 0; i < 3; i++) {
      const startA = i * segStep;
      const chipStart = startA + solidArc;

      // 两侧固定圆润倒角肩部弧
      [-1, 1].forEach((side) => {
        const y0 = side > 0 ? coreHalfW : -halfW;
        const y1 = side > 0 ? halfW : -coreHalfW;
        const fixedShoulder = new THREE.Mesh(
          this._buildSculptedRimArc(R, halfW, bevel, y0, y1, startA, solidArc, 14, 6, true),
          rimMat
        );
        fixedShoulder.castShadow = true;
        fixedShoulder.receiveShadow = true;
        wheelHolder.add(fixedShoulder);
      });

      // 可崩缺外缘奶酪角（共用 rimMat 贴图与精确半径，完好态无缝一体，受伤时成对崩飞！）
      const chipGroup = new THREE.Group();
      [-1, 1].forEach((side) => {
        const y0 = side > 0 ? coreHalfW : -halfW;
        const y1 = side > 0 ? halfW : -coreHalfW;
        const piece = new THREE.Mesh(
          this._buildSculptedRimArc(R, halfW, bevel, y0, y1, chipStart, chipArc, 10, 6, true),
          rimMat
        );
        piece.castShadow = true;
        piece.receiveShadow = true;
        chipGroup.add(piece);
      });
      wheelHolder.add(chipGroup);
      this.edgeChips.push(chipGroup);

      // 崩缺后露出的深琥珀粗糙断面（仅嵌在缺口内壁，不突出圆弧！）
      const scarGroup = new THREE.Group();
      [-1, 1].forEach((side) => {
        const scarY = side * (coreHalfW + (halfW - coreHalfW) * 0.42);
        const scar = new THREE.Mesh(
          new THREE.CylinderGeometry(R * 0.90, R * 0.90, (halfW - coreHalfW) * 0.72, 10, 1, false, chipStart + 0.03, chipArc - 0.06),
          cavityMat
        );
        scar.position.y = scarY;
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
   * 程序化细腻丝绒短毛微观凹凸贴图（消除塑料硬反光，让小鼠皮肤近看呈现温柔毛绒质感）
   */
  _getFurBumpTexture() {
    if (this.furBumpTex) return this.furBumpTex;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);

    let s = 9001;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    ctx.lineCap = 'round';
    for (let i = 0; i < 650; i++) {
      const x = rand() * 128;
      const y = rand() * 128;
      const len = 4 + rand() * 7;
      const dx = (rand() - 0.5) * 2.2;
      const v = Math.round(108 + rand() * 42);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.lineWidth = 1.0 + rand() * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + len);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    this.furBumpTex = tex;
    return tex;
  }

  /**
   * 羽化径向腮红贴图（彻底取代突兀球体，呈现皮克斯动画般柔雾粉嫩腮红）
   */
  _makeSoftBlushTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.88)');
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0.42)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * 一体成型流线梨形躯干 + 柔顺脖颈（LatheGeometry + 有机胸臀轮廓塑造，消除球体拼接缝！）
   */
  _buildSculptedTorsoGeometry() {
    const profile = [
      new THREE.Vector2(0.001, 0.055),
      new THREE.Vector2(0.088, 0.070),
      new THREE.Vector2(0.140, 0.108),
      new THREE.Vector2(0.164, 0.162),
      new THREE.Vector2(0.162, 0.218),
      new THREE.Vector2(0.142, 0.268),
      new THREE.Vector2(0.116, 0.308),
      new THREE.Vector2(0.102, 0.348),
      new THREE.Vector2(0.088, 0.382),
      new THREE.Vector2(0.001, 0.398)
    ];
    const geo = new THREE.LatheGeometry(profile, 32);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i);
      // 柔和的胸腹前凸 + 圆润臀部后延 + 顶部自然向头部前倾过渡
      const hFrac = Math.max(0, Math.min(1, (y - 0.055) / 0.343));
      const rumpBoost = Math.exp(-Math.pow((hFrac - 0.32) / 0.28, 2)) * 0.028;
      z *= 1.11;
      if (z > 0) z += rumpBoost * (z / 0.17);
      // 上半身向头部位置 (-0.065 Z) 柔和弯曲衔接
      z -= Math.pow(hFrac, 1.8) * 0.058;
      x *= 1.0 + Math.sin(hFrac * Math.PI) * 0.04;
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 一体成型高细分 Q 版大圆头（单块曲面数学雕刻出饱满圆脸颊、软萌圆吻部与柔滑眉弓，零拼缝！）
   */
  _buildSculptedHeadGeometry() {
    const geo = new THREE.SphereGeometry(0.186, 32, 24);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * 1.06;
      let y = pos.getY(i) * 0.94;
      let z = pos.getZ(i) * 1.0;

      // 1. 两侧嘟嘟软脸颊自然隆起
      const cheekL = Math.exp(-(Math.pow((x + 0.118) / 0.088, 2) + Math.pow((y + 0.045) / 0.075, 2) + Math.pow((z + 0.105) / 0.095, 2)));
      const cheekR = Math.exp(-(Math.pow((x - 0.118) / 0.088, 2) + Math.pow((y + 0.045) / 0.075, 2) + Math.pow((z + 0.105) / 0.095, 2)));
      const cheekAmt = (cheekL + cheekR) * 0.032;
      x += Math.sign(x) * cheekAmt * 0.85;
      z -= cheekAmt * 0.45;
      y -= cheekAmt * 0.15;

      // 2. 软萌圆吻部自然向前柔和隆起（绝非尖嘴耗子，而是萌系奶油小圆吻）
      const snout = Math.exp(-(Math.pow(x / 0.092, 2) + Math.pow((y + 0.042) / 0.068, 2) + Math.pow((z + 0.175) / 0.088, 2)));
      z -= snout * 0.056;
      y -= snout * 0.008;

      // 3. 眼窝极浅柔化凹槽，让大眼睛自然嵌合不凸兀
      const eyeL = Math.exp(-(Math.pow((x + 0.078) / 0.044, 2) + Math.pow((y - 0.026) / 0.040, 2) + Math.pow((z + 0.162) / 0.055, 2)));
      const eyeR = Math.exp(-(Math.pow((x - 0.078) / 0.044, 2) + Math.pow((y - 0.026) / 0.040, 2) + Math.pow((z + 0.162) / 0.055, 2)));
      z += (eyeL + eyeR) * 0.012;

      // 4. 下巴柔滑内收过渡进脖颈
      if (y < -0.11) {
        const chinT = Math.min(1, (-y - 0.11) / 0.07);
        y += chinT * 0.012;
      }

      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 立体柔和杯状圆耳朵（外缘圆厚，前侧中央柔和内凹，远胜扁球体！）
   */
  _buildCuppedEarGeometry(radius, depthScale, cupDepth) {
    const geo = new THREE.SphereGeometry(radius, 22, 16);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i) * 1.05;
      let z = pos.getZ(i) * depthScale;
      // 前表面 (-z) 中央柔和内凹成真实耳廓
      const radial = Math.hypot(x, y) / radius;
      if (z < 0 && radial < 0.84) {
        const t = radial / 0.84;
        const hollow = Math.pow(1 - t * t, 1.5);
        z += hollow * cupDepth;
      }
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 丝滑 S 形飘逸围巾带（曲面薄绸取代方块盒子！）
   */
  _buildCurvedRibbonGeometry(width, length) {
    const segLen = 10;
    const segW = 2;
    const geo = new THREE.PlaneGeometry(width, length, segW, segLen);
    geo.rotateX(-Math.PI / 2);
    // 让起点对齐 z = 0，向 +z 延伸
    geo.translate(0, 0, length * 0.5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const t = Math.max(0, Math.min(1, z / length));
      // 末端轻微收圆 + 自然轻柔波浪弧度
      const taper = 1 - Math.pow(t, 3.2) * 0.22;
      const waveY = Math.sin(t * Math.PI * 1.35) * 0.014 - t * 0.018;
      const archY = -(x * x) * 2.2;
      pos.setXYZ(i, x * taper, waveY + archY, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 柔顺渐细弯曲小腿 + 肩臀球关节 + 三趾粉嫩小肉垫（无缝融合躯干，跑步抬爪超自然！）
   */
  _buildSmoothLeg(x, z, isFront, furMat, pinkMat) {
    const pivot = new THREE.Group();
    const baseY = isFront ? 0.138 : 0.132;
    pivot.position.set(x, baseY, z);

    // 1. 圆润肩/臀毛绒关节包覆，无缝融进身体轮廓，旋转摆腿永不露缝
    const hip = new THREE.Mesh(new THREE.SphereGeometry(isFront ? 0.039 : 0.046, 14, 12), furMat);
    hip.scale.set(0.92, 1.06, 1.04);
    hip.position.set(0, -0.004, 0.004);
    pivot.add(hip);

    // 2. 自然微曲的渐细毛绒小腿（CatmullRomCurve3 + TubeGeometry）
    const bendZ = isFront ? -0.015 : 0.016;
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.008, 0),
      new THREE.Vector3(0, -0.048, bendZ),
      new THREE.Vector3(0, -0.104, -0.012)
    ]);
    const tubSegs = 10;
    const radSegs = 10;
    const baseR = isFront ? 0.036 : 0.043;
    const legGeo = new THREE.TubeGeometry(legCurve, tubSegs, baseR, radSegs, false);
    const lPos = legGeo.attributes.position;
    const cPt = new THREE.Vector3();
    const vtx = new THREE.Vector3();
    for (let i = 0; i <= tubSegs; i++) {
      const t = i / tubSegs;
      legCurve.getPointAt(t, cPt);
      const scale = 1.0 - 0.38 * t;
      for (let j = 0; j <= radSegs; j++) {
        const idx = i * (radSegs + 1) + j;
        vtx.fromBufferAttribute(lPos, idx);
        vtx.sub(cPt).multiplyScalar(scale).add(cPt);
        lPos.setXYZ(idx, vtx.x, vtx.y, vtx.z);
      }
    }
    legGeo.computeVertexNormals();
    const legMesh = new THREE.Mesh(legGeo, furMat);
    legMesh.castShadow = true;
    pivot.add(legMesh);

    // 3. 粉嫩圆润小脚掌 + 3 颗萌系小脚趾（严密贴合奶酪顶面 y = 0！）
    const pawGroup = new THREE.Group();
    const pawY = -(baseY - 0.024);
    pawGroup.position.set(0, pawY, -0.018);

    const pawPad = new THREE.Mesh(new THREE.SphereGeometry(isFront ? 0.035 : 0.040, 14, 10), pinkMat);
    pawPad.scale.set(1.0, 0.64, 1.26);
    pawGroup.add(pawPad);

    const toeOffsets = isFront
      ? [[-0.018, -0.004, -0.036], [0, -0.004, -0.044], [0.018, -0.004, -0.036]]
      : [[-0.021, -0.005, -0.042], [0, -0.005, -0.050], [0.021, -0.005, -0.042]];
    toeOffsets.forEach(([tx, ty, tz]) => {
      const toe = new THREE.Mesh(new THREE.SphereGeometry(isFront ? 0.012 : 0.0135, 8, 6), pinkMat);
      toe.scale.set(0.95, 0.78, 1.2);
      toe.position.set(tx, ty, tz);
      pawGroup.add(toe);
    });

    pivot.add(pawGroup);
    return { pivot, baseY };
  }

  /**
   * 细腻自然弧形胡须（单侧 3 根柔和下垂曲线，告别生硬方棍！）
   */
  _buildCurvedWhisker(side, yOff, len, droop, mat) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.068, yOff, -0.188),
      new THREE.Vector3(side * (0.068 + len * 0.52), yOff + droop * 0.2, -0.185 + len * 0.08),
      new THREE.Vector3(side * (0.068 + len), yOff - droop, -0.165 + len * 0.22)
    ]);
    const geo = new THREE.TubeGeometry(curve, 8, 0.0032, 5, false);
    return new THREE.Mesh(geo, mat);
  }

  /**
   * 重塑皮克斯风丝绒光滑 Q 版小老鼠：
   * - 一体成型梨形躯干脖颈 + 一体成型高细分圆脸颊/圆吻部（彻底消除拼接割裂感）
   * - MeshPhysicalMaterial 丝绒 sheen 边缘柔光 + 微绒毛凹凸贴图
   * - 自然眨眼双眼皮、微笑嘴角 + 迷你小门牙、柔雾羽化腮红、抽动湿润小鼻头、立体杯状圆耳、三趾粉爪
   */
  _buildCuteMouse() {
    const furBump = this._getFurBumpTexture();
    const blushTex = this._makeSoftBlushTexture();

    const furMat = new THREE.MeshPhysicalMaterial({
      color: 0xb6a899,
      emissive: 0x261f19,
      emissiveIntensity: 0.2,
      roughness: 0.76,
      metalness: 0.0,
      sheen: 0.68,
      sheenRoughness: 0.66,
      sheenColor: new THREE.Color(0xf7eee3),
      bumpMap: furBump,
      bumpScale: 0.0032
    });
    const earOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xa99a8b,
      emissive: 0x241d17,
      emissiveIntensity: 0.18,
      roughness: 0.78,
      metalness: 0.0,
      sheen: 0.62,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(0xf0e5d8),
      bumpMap: furBump,
      bumpScale: 0.003
    });
    const bellyMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4ebe0,
      emissive: 0x261f18,
      emissiveIntensity: 0.14,
      roughness: 0.82,
      metalness: 0.0,
      sheen: 0.55,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xffffff),
      bumpMap: furBump,
      bumpScale: 0.0024
    });
    const pinkMat = new THREE.MeshPhysicalMaterial({
      color: 0xf9aec1,
      emissive: 0x3b1a25,
      emissiveIntensity: 0.16,
      roughness: 0.46,
      clearcoat: 0.18,
      clearcoatRoughness: 0.45
    });
    const blushMat = new THREE.MeshBasicMaterial({
      color: 0xff6e96,
      map: blushTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false
    });
    const noseMat = new THREE.MeshPhysicalMaterial({
      color: 0xf26d93,
      roughness: 0.22,
      clearcoat: 0.75,
      clearcoatRoughness: 0.18
    });
    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: 0x141114,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05
    });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.25 });
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x7a424d, roughness: 0.65 });
    const browMat = new THREE.MeshStandardMaterial({ color: 0x52443a, roughness: 0.78 });
    const scarfMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0463a,
      emissive: 0x300906,
      emissiveIntensity: 0.16,
      roughness: 0.72,
      sheen: 0.48,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color(0xffb4ab),
      bumpMap: furBump,
      bumpScale: 0.004,
      side: THREE.DoubleSide
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xd94436,
      emissive: 0x2b0805,
      emissiveIntensity: 0.16,
      roughness: 0.52,
      metalness: 0.0
    });
    const capBadgeMat = new THREE.MeshStandardMaterial({
      color: 0xffd54a,
      emissive: 0x4a3000,
      emissiveIntensity: 0.25,
      roughness: 0.34,
      metalness: 0.22
    });

    this.mouseMats = {
      furMat,
      earOuterMat,
      bellyMat,
      pinkMat,
      blushMat,
      noseMat,
      browMat,
      scarfMat,
      hatMainMat: capMat,
      hatAccentMat: capBadgeMat
    };

    // 精准对齐奶酪轮最顶点切面（y = 0 即轮顶表面！）
    this.mousePivot.position.y = this.wheelRadius;

    const bodyRoot = new THREE.Group();
    this.mousePivot.add(bodyRoot);

    // 1. 一体成型光滑梨形躯干 + 柔顺脖颈（带自然呼吸微起伏）
    const torsoGroup = new THREE.Group();
    bodyRoot.add(torsoGroup);

    const torso = new THREE.Mesh(this._buildSculptedTorsoGeometry(), furMat);
    torso.position.set(0, 0.0, 0.02);
    torso.castShadow = true;
    torso.receiveShadow = true;
    torsoGroup.add(torso);

    // 柔和嵌入前胸的奶油色毛绒小肚皮
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.132, 22, 16), bellyMat);
    belly.scale.set(0.92, 1.02, 0.76);
    belly.position.set(0, 0.185, -0.052);
    torsoGroup.add(belly);

    // 2. 一体成型高细分 Q 版大圆头（脸颊、圆吻、眉弓一次雕刻顺滑无缝）
    const head = new THREE.Group();
    head.position.set(0, 0.43, -0.068);
    bodyRoot.add(head);

    const cranium = new THREE.Mesh(this._buildSculptedHeadGeometry(), furMat);
    cranium.castShadow = true;
    cranium.receiveShadow = true;
    head.add(cranium);

    // 柔和嵌入圆吻部的奶油浅色毛绒嘴周
    const muzzlePatch = new THREE.Mesh(new THREE.SphereGeometry(0.082, 20, 14), bellyMat);
    muzzlePatch.scale.set(1.22, 0.78, 0.86);
    muzzlePatch.position.set(0, -0.050, -0.168);
    head.add(muzzlePatch);

    // 贴合鼓鼓脸颊弧面的柔雾羽化腮红（微弯曲面零浮空，自然融进丝绒毛里！）
    const blushGeo = new THREE.PlaneGeometry(0.084, 0.054, 4, 4);
    const bPos = blushGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const bx = bPos.getX(i);
      const by = bPos.getY(i);
      bPos.setZ(i, -(bx * bx + by * by) * 3.2);
    }
    blushGeo.computeVertexNormals();
    [-1, 1].forEach((side) => {
      const blush = new THREE.Mesh(blushGeo, blushMat);
      blush.position.set(side * 0.132, -0.032, -0.172);
      blush.rotation.y = Math.PI - side * 0.58;
      blush.rotation.x = 0.06;
      head.add(blush);
    });

    // 湿润透亮粉红小鼻头（精准贴合圆吻前端，带嗅闻轻抽动画！）
    const nosePivot = new THREE.Group();
    nosePivot.position.set(0, -0.026, -0.242);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), noseMat);
    nose.scale.set(1.22, 0.86, 0.94);
    nosePivot.add(nose);
    head.add(nosePivot);

    // 萌系微笑嘴角（柔和 W 曲线）+ 两颗可爱迷你小白门牙
    const smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.044, -0.058, -0.220),
      new THREE.Vector3(-0.020, -0.072, -0.233),
      new THREE.Vector3(0.0, -0.060, -0.238),
      new THREE.Vector3(0.020, -0.072, -0.233),
      new THREE.Vector3(0.044, -0.058, -0.220)
    ]);
    const smileMesh = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 14, 0.0052, 6, false), mouthMat);
    head.add(smileMesh);

    [-0.0095, 0.0095].forEach((tx) => {
      const tooth = new THREE.Mesh(new THREE.CapsuleGeometry(0.0068, 0.0085, 4, 6), toothMat);
      tooth.position.set(tx, -0.074, -0.233);
      tooth.rotation.x = 0.18;
      head.add(tooth);
    });

    // 柔和自然弧形小胡须（左右各 3 根优雅微垂）
    const whiskerMat = new THREE.MeshStandardMaterial({ color: 0x4f4137, roughness: 0.7 });
    [-1, 1].forEach((side) => {
      head.add(this._buildCurvedWhisker(side, -0.024, 0.118, 0.006, whiskerMat));
      head.add(this._buildCurvedWhisker(side, -0.040, 0.128, 0.016, whiskerMat));
      head.add(this._buildCurvedWhisker(side, -0.056, 0.108, 0.024, whiskerMat));
    });

    // 3. 水汪汪亮晶晶大眼睛 + 自然眨眼上眼皮 + 灵动小眉毛
    const brows = [];
    const eyelids = [];
    const eyelidGeo = new THREE.SphereGeometry(0.0538, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    [-1, 1].forEach((side) => {
      const ex = side * 0.079;
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(ex, 0.028, -0.152);
      head.add(eyeGroup);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.049, 20, 16), eyeMat);
      eyeGroup.add(eye);

      // 主大高光（左上）+ 次小高光（右下），紧贴角膜曲面，眨眼时被眼皮完美遮住！
      const glintBig = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 10, 8), glintMat);
      glintBig.scale.set(1.0, 1.0, 0.35);
      glintBig.position.set(-0.014, 0.015, -0.045);
      eyeGroup.add(glintBig);

      const glintSmall = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 8, 6), glintMat);
      glintSmall.scale.set(1.0, 1.0, 0.35);
      glintSmall.position.set(0.014, -0.013, -0.046);
      eyeGroup.add(glintSmall);

      // 丝绒上眼皮（正 X 旋转充分向后张开 +1.22，大眼圆亮精神；眨眼时顺滑合拢到 -0.58！）
      const lidPivot = new THREE.Group();
      lidPivot.rotation.x = 1.22;
      const lidMesh = new THREE.Mesh(eyelidGeo, furMat);
      lidPivot.add(lidMesh);
      eyeGroup.add(lidPivot);
      eyelids.push(lidPivot);

      // 灵动小弯眉毛
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.036, 5, 8), browMat);
      brow.rotation.z = Math.PI / 2 - side * 0.18;
      brow.position.set(ex, 0.098, -0.162);
      head.add(brow);
      brows.push({ mesh: brow, side });
    });

    // 4. 立体柔和内凹杯状大圆耳朵（厚实圆润毛绒边缘 + 浅凹粉嫩内耳廓）
    const ears = [];
    const outerEarGeo = this._buildCuppedEarGeometry(0.114, 0.42, 0.030);
    const innerEarGeo = this._buildCuppedEarGeometry(0.078, 0.28, 0.022);
    [-1, 1].forEach((side) => {
      const earPivot = new THREE.Group();
      earPivot.position.set(side * 0.146, 0.134, 0.015);
      earPivot.rotation.z = -side * 0.28;
      earPivot.rotation.y = side * 0.22;

      const outerEar = new THREE.Mesh(outerEarGeo, earOuterMat);
      outerEar.position.set(side * 0.018, 0.038, 0);
      outerEar.castShadow = true;
      earPivot.add(outerEar);

      const innerEar = new THREE.Mesh(innerEarGeo, pinkMat);
      innerEar.position.set(side * 0.018, 0.035, -0.019);
      earPivot.add(innerEar);

      head.add(earPivot);
      ears.push({ pivot: earPivot, side, baseRotZ: -side * 0.28 });
    });

    // 5. 多款 3D 专属头饰（高细分圆滑模型，一次构建切显隐零 GC！）
    // 5a. 经典歪戴迷你快递帽
    const capGroup = new THREE.Group();
    capGroup.position.set(-0.02, 0.172, -0.02);
    capGroup.rotation.z = 0.2;
    capGroup.rotation.x = -0.08;
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.096, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      capMat
    );
    crown.scale.set(1.05, 0.78, 1.1);
    crown.castShadow = true;
    capGroup.add(crown);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.106, 0.018, 16, 1, false, -Math.PI * 0.45, Math.PI * 0.9), capMat);
    visor.position.set(0, 0.008, -0.055);
    visor.rotation.y = Math.PI;
    capGroup.add(visor);
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.026, 14), capBadgeMat);
    badge.position.set(0, 0.04, -0.097);
    badge.rotation.y = Math.PI;
    capGroup.add(badge);
    head.add(capGroup);

    // 5b. 蓬松法式大厨帽（《料理鼠王》致敬！）
    const chefGroup = new THREE.Group();
    chefGroup.position.set(0.01, 0.166, -0.01);
    chefGroup.rotation.z = -0.1;
    chefGroup.rotation.x = -0.05;
    chefGroup.visible = false;
    const chefBand = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.079, 0.085, 18), capMat);
    chefBand.position.y = 0.032;
    chefBand.castShadow = true;
    chefGroup.add(chefBand);
    const chefTrim = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.011, 10, 20), capBadgeMat);
    chefTrim.rotation.x = Math.PI / 2;
    chefTrim.position.y = 0.012;
    chefGroup.add(chefTrim);
    const chefPuffs = [
      [0, 0.112, 0, 0.082],
      [-0.048, 0.098, 0.015, 0.058],
      [0.048, 0.098, 0.015, 0.058],
      [0, 0.102, -0.044, 0.058],
      [0, 0.102, 0.046, 0.056]
    ];
    chefPuffs.forEach(([px, py, pz, pr]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(pr, 16, 12), capMat);
      puff.position.set(px, py, pz);
      puff.castShadow = true;
      chefGroup.add(puff);
    });
    head.add(chefGroup);

    // 5c. 夜行忍者金属护额 + 脑后飘逸双带
    const ninjaGroup = new THREE.Group();
    ninjaGroup.visible = false;
    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 12, 28), capMat);
    headband.scale.set(1.06, 1.0, 1.0);
    headband.rotation.x = Math.PI / 2 - 0.12;
    headband.position.set(0, 0.082, 0);
    ninjaGroup.add(headband);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.044, 0.022), capBadgeMat);
    plate.position.set(0, 0.095, -0.176);
    plate.rotation.x = -0.18;
    ninjaGroup.add(plate);
    const plateSlit = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.008, 0.026), capMat);
    plateSlit.position.set(0, 0.095, -0.178);
    plateSlit.rotation.x = -0.18;
    ninjaGroup.add(plateSlit);
    const ninjaTieGeo = this._buildCurvedRibbonGeometry(0.032, 0.16);
    [-1, 1].forEach((side) => {
      const tie = new THREE.Mesh(ninjaTieGeo, capMat);
      tie.position.set(side * 0.028, 0.076, 0.175);
      tie.rotation.y = side * 0.3;
      tie.rotation.x = -0.22;
      ninjaGroup.add(tie);
    });
    head.add(ninjaGroup);

    // 5d. 法式甜心贝雷帽（配毛绒小球）
    const beretGroup = new THREE.Group();
    beretGroup.position.set(0.025, 0.182, -0.01);
    beretGroup.rotation.z = -0.26;
    beretGroup.rotation.x = -0.06;
    beretGroup.visible = false;
    const beretBody = new THREE.Mesh(new THREE.SphereGeometry(0.124, 22, 14), capMat);
    beretBody.scale.set(1.12, 0.44, 1.06);
    beretBody.castShadow = true;
    beretGroup.add(beretBody);
    const beretPom = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), capBadgeMat);
    beretPom.position.set(0, 0.062, 0);
    beretGroup.add(beretPom);
    head.add(beretGroup);

    // 5e. 宝石黄金皇冠（3 星传奇奶酪大王专属）
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.172, -0.01);
    crownGroup.rotation.z = 0.05;
    crownGroup.visible = false;
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.052, 16), capMat);
    crownBase.position.y = 0.022;
    crownBase.castShadow = true;
    crownGroup.add(crownBase);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.062, 8), capMat);
      prong.position.set(Math.cos(a) * 0.074, 0.068, Math.sin(a) * 0.074);
      crownGroup.add(prong);
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), capBadgeMat);
      pearl.position.set(Math.cos(a) * 0.074, 0.102, Math.sin(a) * 0.074);
      crownGroup.add(pearl);
    }
    const frontGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), capBadgeMat);
    frontGem.position.set(0, 0.025, -0.086);
    crownGroup.add(frontGem);
    head.add(crownGroup);

    this.headwearGroups = {
      cap: capGroup,
      chef: chefGroup,
      ninja: ninjaGroup,
      beret: beretGroup,
      crown: crownGroup
    };

    // 6. 高细分柔顺针织小围巾 + 丝滑曲线飘带（告别生硬方块！）
    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.036, 14, 28), scarfMat);
    scarfRing.rotation.x = Math.PI / 2 + 0.14;
    scarfRing.position.set(0, 0.296, -0.022);
    scarfRing.castShadow = true;
    bodyRoot.add(scarfRing);

    const ribbonA = new THREE.Group();
    ribbonA.position.set(-0.052, 0.288, 0.102);
    const tailMeshA = new THREE.Mesh(this._buildCurvedRibbonGeometry(0.052, 0.23), scarfMat);
    tailMeshA.castShadow = true;
    ribbonA.add(tailMeshA);
    bodyRoot.add(ribbonA);

    const ribbonB = new THREE.Group();
    ribbonB.position.set(0.044, 0.282, 0.102);
    const tailMeshB = new THREE.Mesh(this._buildCurvedRibbonGeometry(0.044, 0.18), scarfMat);
    ribbonB.add(tailMeshB);
    bodyRoot.add(ribbonB);

    // 7. 四只无缝肩臀衔接弯曲小腿 + 粉嫩三趾小肉爪（微内收融入身躯曲线，精准贴合奶酪顶面！）
    const legFL = this._buildSmoothLeg(-0.076, -0.080, true, furMat, pinkMat);
    const legFR = this._buildSmoothLeg(0.076, -0.080, true, furMat, pinkMat);
    const legBL = this._buildSmoothLeg(-0.082, 0.082, false, furMat, pinkMat);
    const legBR = this._buildSmoothLeg(0.082, 0.082, false, furMat, pinkMat);
    bodyRoot.add(legFL.pivot, legFR.pivot, legBL.pivot, legBR.pivot);

    // 8. 光滑渐变 S 形粉色长尾巴（无缝毛绒尾根包裹）
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.142, 0.148);
    const tailRootCap = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), furMat);
    tailRootCap.scale.set(1.0, 0.9, 1.1);
    tailPivot.add(tailRootCap);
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
      torsoGroup,
      head,
      nosePivot,
      eyelids,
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
   * 实时应用小鼠外观皮肤（同步丝绒 sheen 柔光配色 + 切换 3D 头饰模型，零几何重建）
   */
  applyMouseSkin(skin) {
    if (!skin || !skin.colors || !this.mouseMats.furMat) return;
    this.activeMouseSkinId = skin.id;
    const c = skin.colors;
    const m = this.mouseMats;

    m.furMat.color.setHex(c.fur);
    m.furMat.emissive.setHex(c.furEmissive || 0x261f19);
    if (m.furMat.sheenColor) {
      m.furMat.sheenColor.setHex(c.fur).lerp(new THREE.Color(0xffffff), 0.58);
    }
    m.earOuterMat.color.setHex(c.earOuter);
    m.earOuterMat.emissive.setHex(c.furEmissive || 0x241d17);
    if (m.earOuterMat.sheenColor) {
      m.earOuterMat.sheenColor.setHex(c.earOuter).lerp(new THREE.Color(0xffffff), 0.52);
    }
    m.bellyMat.color.setHex(c.belly);
    m.pinkMat.color.setHex(c.pink);
    m.blushMat.color.setHex(c.blush);
    m.noseMat.color.setHex(c.nose);
    m.browMat.color.setHex(c.brow);
    m.scarfMat.color.setHex(c.scarf);
    m.scarfMat.emissive.setHex(c.scarfEmissive || 0x200808);
    if (m.scarfMat.sheenColor) {
      m.scarfMat.sheenColor.setHex(c.scarf).lerp(new THREE.Color(0xffffff), 0.45);
    }
    m.hatMainMat.color.setHex(c.hatMain);
    m.hatAccentMat.color.setHex(c.hatAccent);

    const isCrown = skin.headwear === 'crown';
    const isNinja = skin.headwear === 'ninja';
    m.hatMainMat.metalness = isCrown ? 0.48 : 0.0;
    m.hatMainMat.roughness = isCrown ? 0.26 : 0.56;
    m.hatMainMat.emissive.setHex(isCrown ? 0x4a3100 : (c.scarfEmissive || 0x161210));
    m.hatMainMat.emissiveIntensity = isCrown ? 0.28 : 0.14;

    m.hatAccentMat.metalness = isNinja ? 0.65 : (isCrown ? 0.25 : 0.15);
    m.hatAccentMat.roughness = isNinja ? 0.24 : 0.36;
    m.hatAccentMat.emissive.setHex(isCrown ? 0x6b0b26 : (isNinja ? 0x1e293b : 0x3a2600));
    m.hatAccentMat.emissiveIntensity = isCrown ? 0.38 : 0.2;

    const targetHat = skin.headwear || 'cap';
    Object.keys(this.headwearGroups).forEach((key) => {
      this.headwearGroups[key].visible = key === targetHat;
    });
  }

  /**
   * 实时应用奶酪轮皮肤（缓存 CanvasTexture + 更新质感/崩缺块配色）
   */
  applyCheeseSkin(skin) {
    if (!skin || !skin.palette || !this.cheeseMats.rimMat) return;
    this.activeCheeseSkinId = skin.id;
    const p = skin.palette;

    let texPair = this.cheeseTextureCache.get(skin.id);
    if (!texPair) {
      texPair = this._makeCheeseTextures(p);
      this.cheeseTextureCache.set(skin.id, texPair);
    }

    const { rimMat, sideMat, chipMat, cavityMat } = this.cheeseMats;
    rimMat.map = texPair.rimTex;
    rimMat.emissive.setHex(p.emissive || 0x452b00);
    rimMat.emissiveIntensity = p.emissiveIntensity !== undefined ? p.emissiveIntensity : 0.28;
    rimMat.roughness = p.roughness !== undefined ? p.roughness : 0.48;
    rimMat.metalness = p.metalness !== undefined ? p.metalness : 0.0;
    rimMat.needsUpdate = true;

    sideMat.map = texPair.sideTex;
    sideMat.emissive.setHex(p.emissive || 0x452b00);
    sideMat.emissiveIntensity = Math.max(0.15, (p.emissiveIntensity || 0.28) - 0.03);
    sideMat.roughness = Math.min(0.9, (p.roughness || 0.48) + 0.02);
    sideMat.metalness = p.metalness !== undefined ? p.metalness : 0.0;
    sideMat.needsUpdate = true;

    chipMat.color.setHex(p.chipColor || 0xffd247);
    chipMat.emissive.setHex(p.emissive || 0x452b00);
    chipMat.emissiveIntensity = p.emissiveIntensity !== undefined ? p.emissiveIntensity : 0.26;
    chipMat.roughness = p.roughness !== undefined ? p.roughness : 0.48;
    chipMat.metalness = p.metalness !== undefined ? p.metalness : 0.0;

    cavityMat.color.setHex(p.cavityColor || 0x8f5507);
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
