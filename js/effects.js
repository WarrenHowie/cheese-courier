/* global THREE, CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 特效与克制粒子系统（复用几何体与对象池，确保 M1 Mac 稳跑 60fps）
 * 包含：空中浮尘、跳跃/落地尘粒、奶酪碎块与缺角飞出、面包屑闪光、洞口闪烁小星星、通关彩纸、镜头震动
 */
window.CheeseCourier.EffectsManager = class EffectsManager {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.mobile = !!options.mobile;
    this.maxParticles = this.mobile ? 52 : 110;
    this.particles = [];
    this.goalStars = [];
    this.dustPoints = null;
    this.dustPositions = null;
    this.dustSpeeds = [];

    this.shakeTime = 0;
    this.shakeDuration = 0;
    this.shakeIntensity = 0;

    // 共享低多边形几何体（匹配精巧 0.38 奶酪轮比例，减少 DrawCall 与内存分配）
    this.geoDust = new THREE.DodecahedronGeometry(0.085, 0);
    this.geoCrumb = new THREE.BoxGeometry(0.1, 0.08, 0.1);
    this.geoWedge = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 6, 1, false, 0, Math.PI * 0.34);
    this.geoConfetti = new THREE.PlaneGeometry(0.18, 0.11);
    this.geoStar = new THREE.OctahedronGeometry(0.085, 0);

    this.matDust = new THREE.MeshBasicMaterial({ color: 0xf7ebd2, transparent: true, opacity: 0.78 });
    this.matCheese = new THREE.MeshStandardMaterial({ color: 0xffcf3d, roughness: 0.5 });
    this.matSpark = new THREE.MeshBasicMaterial({ color: 0xffe985, transparent: true, opacity: 0.95 });
    this.matStar = new THREE.MeshBasicMaterial({ color: 0xfff1a6, transparent: true, opacity: 0.9 });

    this.confettiColors = [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xff9f45, 0xf7a8d8];
    this.confettiMats = this.confettiColors.map(
      (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })
    );

    this._createAmbientDust();
  }

  /**
   * 重开游戏时清空所有残留粒子、彩纸与震屏状态
   */
  clearTransient() {
    for (let i = 0; i < this.particles.length; i++) {
      this.scene.remove(this.particles[i].mesh);
    }
    this.particles = [];
    this.shakeTime = 0;
    this.shakeDuration = 0;
    this.shakeIntensity = 0;
  }

  _createAmbientDust() {
    // 生成柔和圆点光晕贴图，避免默认方形粒子像素感
    const cvs = document.createElement('canvas');
    cvs.width = 32;
    cvs.height = 32;
    const c = cvs.getContext('2d');
    const grad = c.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255, 244, 200, 1)');
    grad.addColorStop(0.45, 'rgba(255, 232, 165, 0.55)');
    grad.addColorStop(1, 'rgba(255, 232, 165, 0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 32, 32);
    const dotTex = new THREE.CanvasTexture(cvs);

    // 空气浮尘（移动端减半以降低透明片元过绘）
    const count = this.mobile ? 22 : 48;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = -6.4 + Math.random() * 14.0;
      positions[i * 3 + 1] = 0.8 + Math.random() * 7.2;
      positions[i * 3 + 2] = -60.0 + Math.random() * 68.0;
      this.dustSpeeds.push({
        vx: (Math.random() - 0.5) * 0.16,
        vy: 0.05 + Math.random() * 0.12,
        vz: (Math.random() - 0.5) * 0.14,
        phase: Math.random() * Math.PI * 2
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffebb8,
      map: dotTex,
      size: 0.22,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.dustPositions = positions;
    this.scene.add(this.dustPoints);
  }

  /**
   * 在墙角高挑老鼠洞口布置暖光小星星闪烁
   */
  initGoalStars(goalPos) {
    this.goalStars.forEach((s) => this.scene.remove(s.mesh));
    this.goalStars = [];
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(this.geoStar, this.matStar);
      const angle = (i / 10) * Math.PI * 2;
      const radius = 0.95 + (i % 3) * 0.34;
      mesh.position.set(
        goalPos.x + Math.cos(angle) * radius,
        goalPos.y + 0.55 + (i % 4) * 0.48,
        goalPos.z + 0.45 + Math.sin(angle) * 0.25
      );
      this.scene.add(mesh);
      this.goalStars.push({
        mesh,
        baseX: goalPos.x,
        baseY: goalPos.y + 0.55 + (i % 4) * 0.48,
        baseZ: goalPos.z + 0.42,
        angle,
        radius,
        speed: 1.1 + (i % 3) * 0.45,
        phase: i * 0.85
      });
    }
  }

  _spawnMeshParticle(mesh, vx, vy, vz, life, gravity = 9.5, spin = 6, shrink = true) {
    // 严格控制最大同时存在粒子数，保证 60fps
    if (this.particles.length >= this.maxParticles) {
      const old = this.particles.shift();
      this.scene.remove(old.mesh);
    }
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vx,
      vy,
      vz,
      life,
      maxLife: life,
      gravity,
      spinX: (Math.random() - 0.5) * spin,
      spinY: (Math.random() - 0.5) * spin,
      spinZ: (Math.random() - 0.5) * spin,
      shrink
    });
  }

  spawnLandingDust(x, y, z, count = 8) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.1 + Math.random() * 1.4;
      const m = new THREE.Mesh(this.geoDust, this.matDust);
      m.position.set(x + Math.cos(angle) * 0.25, y + 0.08, z + Math.sin(angle) * 0.25);
      const s = 0.75 + Math.random() * 0.65;
      m.scale.setScalar(s);
      this._spawnMeshParticle(
        m,
        Math.cos(angle) * spd,
        0.7 + Math.random() * 1.0,
        Math.sin(angle) * spd,
        0.48 + Math.random() * 0.22,
        2.2,
        4,
        true
      );
    }
  }

  spawnBreadcrumbBurst(x, y, z) {
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 1.6;
      const m = new THREE.Mesh(this.geoStar, this.matSpark);
      m.position.set(x, y, z);
      m.scale.setScalar(0.85);
      this._spawnMeshParticle(
        m,
        Math.cos(a) * spd,
        1.5 + Math.random() * 1.6,
        Math.sin(a) * spd,
        0.42 + Math.random() * 0.2,
        4.5,
        8,
        true
      );
    }
  }

  /**
   * 同步奶酪轮皮肤配色到撞击飞出的碎块材质
   */
  setCheeseColor(hexColor) {
    if (this.matCheese && typeof hexColor === 'number') {
      this.matCheese.color.setHex(hexColor);
    }
  }

  /**
   * 撞击掉一角奶酪时：飞出一块扇形奶酪缺角 + 若干奶酪碎屑
   */
  spawnCheeseChip(x, y, z, knockVx = 0, knockVz = 0) {
    const wedge = new THREE.Mesh(this.geoWedge, this.matCheese);
    wedge.position.set(x, y + 0.55, z);
    wedge.rotation.z = Math.PI / 2;
    this._spawnMeshParticle(
      wedge,
      knockVx * 0.35 + (Math.random() - 0.5) * 4.5,
      4.4 + Math.random() * 1.5,
      knockVz * 0.35 + (Math.random() - 0.5) * 4.5,
      1.15,
      13.5,
      12,
      true
    );

    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(this.geoCrumb, this.matCheese);
      m.position.set(x + (Math.random() - 0.5) * 0.4, y + 0.5, z + (Math.random() - 0.5) * 0.4);
      this._spawnMeshParticle(
        m,
        (Math.random() - 0.5) * 5.2,
        2.6 + Math.random() * 2.8,
        (Math.random() - 0.5) * 5.2,
        0.75 + Math.random() * 0.35,
        12.0,
        10,
        true
      );
    }
  }

  spawnCheckpointBurst(x, y, z) {
    for (let i = 0; i < 14; i++) {
      const mat = this.confettiMats[i % this.confettiMats.length];
      const m = new THREE.Mesh(this.geoStar, mat);
      m.position.set(x, y + 1.2, z);
      const a = (i / 14) * Math.PI * 2;
      this._spawnMeshParticle(
        m,
        Math.cos(a) * (1.8 + Math.random() * 1.4),
        2.8 + Math.random() * 1.8,
        Math.sin(a) * (1.8 + Math.random() * 1.4),
        0.85,
        5.5,
        9,
        true
      );
    }
  }

  spawnVictoryConfetti(x, y, z) {
    const count = this.mobile ? 28 : 55;
    for (let i = 0; i < count; i++) {
      const mat = this.confettiMats[i % this.confettiMats.length];
      const m = new THREE.Mesh(this.geoConfetti, mat);
      m.position.set(
        x + (Math.random() - 0.5) * 2.2,
        y + 1.2 + Math.random() * 1.4,
        z + (Math.random() - 0.5) * 1.4
      );
      this._spawnMeshParticle(
        m,
        (Math.random() - 0.5) * 5.6,
        3.6 + Math.random() * 4.4,
        (Math.random() - 0.5) * 4.8,
        2.4 + Math.random() * 1.2,
        3.4,
        11,
        false
      );
    }
  }

  addShake(intensity = 0.24, duration = 0.28) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(this.shakeDuration, duration);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const ratio = this.shakeTime / Math.max(0.01, this.shakeDuration);
    const amp = this.shakeIntensity * ratio;
    return {
      x: (Math.random() - 0.5) * 2 * amp,
      y: (Math.random() - 0.5) * 2 * amp
    };
  }

  update(dt, time) {
    // 震屏衰减
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) {
        this.shakeIntensity = 0;
        this.shakeDuration = 0;
      }
    }

    // 空气浮尘缓慢漂移
    if (this.dustPoints && this.dustPositions) {
      const arr = this.dustPositions;
      for (let i = 0; i < this.dustSpeeds.length; i++) {
        const s = this.dustSpeeds[i];
        arr[i * 3] += (s.vx + Math.sin(time * 0.7 + s.phase) * 0.08) * dt;
        arr[i * 3 + 1] += s.vy * dt;
        arr[i * 3 + 2] += s.vz * dt;
        if (arr[i * 3 + 1] > 7.8) arr[i * 3 + 1] = 0.7;
      }
      this.dustPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 洞口微光小星星旋转闪烁
    for (let i = 0; i < this.goalStars.length; i++) {
      const gs = this.goalStars[i];
      const a = gs.angle + time * gs.speed * 0.45;
      gs.mesh.position.x = gs.baseX + Math.cos(a) * gs.radius;
      gs.mesh.position.y = gs.baseY + Math.sin(time * 2.2 + gs.phase) * 0.18;
      gs.mesh.rotation.y = time * 2.2 + gs.phase;
      gs.mesh.rotation.x = time * 1.4;
      const sc = 0.65 + 0.55 * Math.abs(Math.sin(time * 3.1 + gs.phase));
      gs.mesh.scale.setScalar(sc);
    }

    // 活跃瞬时粒子更新
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.y += p.spinY * dt;
      p.mesh.rotation.z += p.spinZ * dt;
      if (p.shrink) {
        const ratio = Math.max(0.05, p.life / p.maxLife);
        p.mesh.scale.setScalar(ratio);
      }
    }
  }
};
