/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 奶酪轮视觉模块（CheeseVisuals）
 * 由 js/player.js 的 Player 原型方法转发调用，`this` 恒为 Player 实例。
 * 本文件只搬运建模/贴图/换肤实现，几何参数、材质与数值与拆分前逐字一致。
 */
window.CheeseCourier.CheeseVisuals = {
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
  },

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
  },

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
      } else if (p.pattern === 'bluevein') {
        // 古堡暗夜蓝纹芝士：青蓝大理石静脉菌丝 + 细斑点
        ctx.save();
        ctx.lineCap = 'round';
        const veins = isSide
          ? [
              [18, 96, 78, 52, 138, 118, 224, 62],
              [42, 204, 108, 146, 174, 194, 236, 142],
              [92, 22, 116, 82, 152, 128, 138, 228],
              [28, 152, 82, 166, 132, 108, 198, 118]
            ]
          : [
              [0, 34, 110, 84, 220, 22, 340, 92],
              [150, 108, 270, 38, 390, 98, 512, 34],
              [40, 14, 155, 62, 280, 108, 430, 56]
            ];
        veins.forEach(([x0, y0, x1, y1, x2, y2, x3, y3]) => {
          ctx.strokeStyle = p.veinSoft || 'rgba(92, 138, 174, 0.42)';
          ctx.lineWidth = isSide ? 6.5 : 5.2;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3);
          ctx.stroke();
          ctx.strokeStyle = p.veinColor || 'rgba(43, 86, 126, 0.72)';
          ctx.lineWidth = isSide ? 2.4 : 2.0;
          ctx.stroke();
        });
        ctx.fillStyle = p.veinColor || 'rgba(43, 86, 126, 0.72)';
        const specks = isSide
          ? [[72, 114, 3.2], [172, 92, 2.8], [116, 174, 3.6], [194, 166, 2.6], [62, 62, 2.4]]
          : [[64, 52, 2.6], [192, 76, 3.0], [312, 44, 2.6], [448, 78, 3.0]];
        specks.forEach(([sx, sy, sr]) => {
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
      } else if (p.pattern === 'winewax') {
        // 古堡窖藏红酒蜡酪：复古酒标金环 + 菱形皇室格纹暗纹
        ctx.save();
        ctx.strokeStyle = p.waxGold || 'rgba(248, 206, 102, 0.78)';
        if (isSide) {
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(128, 128, 110, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1.4;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(128, 128, 98, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(0, 16);
          ctx.lineTo(w, 16);
          ctx.moveTo(0, h - 16);
          ctx.lineTo(w, h - 16);
          ctx.stroke();
          ctx.lineWidth = 1.4;
          ctx.globalAlpha = 0.45;
          for (let x = 0; x < w; x += 48) {
            ctx.beginPath();
            ctx.moveTo(x, 22);
            ctx.lineTo(x + 24, h * 0.5);
            ctx.lineTo(x, h - 22);
            ctx.stroke();
          }
        }
        ctx.restore();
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
  },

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
  },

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
  },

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
  },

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
  },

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
  },
};
