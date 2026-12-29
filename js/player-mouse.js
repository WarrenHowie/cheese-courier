/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 小鼠视觉模块（MouseVisuals）
 * 由 js/player.js 的 Player 原型方法转发调用，`this` 恒为 Player 实例。
 * 本文件只搬运毛绒/腮红贴图与躯干、头、耳、四肢、尾、胡须、围巾、5 套头饰建模实现，
 * 几何参数、材质与数值与拆分前逐字一致。
 */
window.CheeseCourier.MouseVisuals = {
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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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

    // 5f. 暗夜伯爵哥特高礼帽 + 红宝石蝙蝠徽章（第 2 关古堡专属）
    const vampireGroup = new THREE.Group();
    vampireGroup.position.set(0.015, 0.168, -0.015);
    vampireGroup.rotation.z = -0.14;
    vampireGroup.rotation.x = -0.05;
    vampireGroup.visible = false;
    const vampBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.136, 0.014, 20), capMat);
    vampBrim.position.y = 0.01;
    vampBrim.castShadow = true;
    vampireGroup.add(vampBrim);
    const vampTop = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.078, 0.128, 20), capMat);
    vampTop.position.y = 0.076;
    vampTop.castShadow = true;
    vampireGroup.add(vampTop);
    const vampBand = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.081, 0.026, 20), capBadgeMat);
    vampBand.position.y = 0.032;
    vampireGroup.add(vampBand);
    const vampGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.021, 0), capBadgeMat);
    vampGem.position.set(0, 0.036, -0.086);
    vampireGroup.add(vampGem);
    // 两侧小蝙蝠翼饰
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.068, 4), capMat);
      wing.position.set(side * 0.088, 0.065, -0.018);
      wing.rotation.z = -side * 1.12;
      wing.rotation.y = side * 0.28;
      wing.scale.set(0.45, 1.0, 1.0);
      vampireGroup.add(wing);
    });
    head.add(vampireGroup);

    // 5g. 古堡圣骑士金属头盔 + 绯红高羽冠（古堡 3 星 / 挑战词条专属）
    const knightGroup = new THREE.Group();
    knightGroup.position.set(0, 0.128, -0.006);
    knightGroup.visible = false;
    const helmDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.146, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      capMat
    );
    helmDome.scale.set(1.06, 0.92, 1.12);
    helmDome.position.y = 0.008;
    helmDome.castShadow = true;
    knightGroup.add(helmDome);
    const helmBrow = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.014, 8, 22), capMat);
    helmBrow.rotation.x = Math.PI / 2 - 0.06;
    helmBrow.position.set(0, 0.022, -0.006);
    knightGroup.add(helmBrow);
    const nasalGuard = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.072, 0.024), capMat);
    nasalGuard.position.set(0, 0.002, -0.158);
    knightGroup.add(nasalGuard);
    // 烈红骑士羽冠（沿头顶向后舒展 5 颗柔顺绒羽）
    const plumePts = [
      [0, 0.156, -0.03, 0.028],
      [0, 0.178, 0.015, 0.034],
      [0, 0.172, 0.068, 0.032],
      [0, 0.146, 0.118, 0.027],
      [0, 0.106, 0.156, 0.022]
    ];
    plumePts.forEach(([px, py, pz, pr]) => {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(pr, 12, 10), capBadgeMat);
      tuft.scale.set(0.68, 1.0, 1.25);
      tuft.position.set(px, py, pz);
      tuft.castShadow = true;
      knightGroup.add(tuft);
    });
    head.add(knightGroup);

    this.headwearGroups = {
      cap: capGroup,
      chef: chefGroup,
      ninja: ninjaGroup,
      beret: beretGroup,
      crown: crownGroup,
      vampire: vampireGroup,
      knight: knightGroup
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
  },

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
    const isKnight = skin.headwear === 'knight';
    const isVampire = skin.headwear === 'vampire';
    m.hatMainMat.metalness = isKnight ? 0.72 : (isCrown ? 0.48 : (isVampire ? 0.12 : 0.0));
    m.hatMainMat.roughness = isKnight ? 0.24 : (isCrown ? 0.26 : (isVampire ? 0.48 : 0.56));
    m.hatMainMat.emissive.setHex(isCrown ? 0x4a3100 : (isKnight ? 0x1c2738 : (c.scarfEmissive || 0x161210)));
    m.hatMainMat.emissiveIntensity = isCrown ? 0.28 : (isKnight ? 0.22 : 0.14);

    m.hatAccentMat.metalness = isNinja ? 0.65 : (isCrown || isVampire ? 0.30 : 0.15);
    m.hatAccentMat.roughness = isNinja ? 0.24 : (isVampire ? 0.26 : 0.36);
    m.hatAccentMat.emissive.setHex(isCrown || isVampire ? 0x6b0b26 : (isKnight ? 0x4f0a0a : (isNinja ? 0x1e293b : 0x3a2600)));
    m.hatAccentMat.emissiveIntensity = isCrown || isVampire ? 0.42 : (isKnight ? 0.26 : 0.2);

    const targetHat = skin.headwear || 'cap';
    Object.keys(this.headwearGroups).forEach((key) => {
      this.headwearGroups[key].visible = key === targetHat;
    });
  },
};
