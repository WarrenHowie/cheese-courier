/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};
window.CheeseCourier.LEVELS = window.CheeseCourier.LEVELS || {};

/**
 * 第 2 关：雷雨古堡盛宴（Stormy Castle Banquet）
 * 风格：昏暗有层次的雨夜哥特古堡（冷月蓝光 + 暖橙壁炉/火把对比，绝不死黑）
 * 玩法亮点：
 * - 窗外细雨与偶发闪电/雷鸣
 * - 5 种新机关：节奏火焰喷口、拱顶大吊灯钟摆、魔法弹跳银盘、悬空移动石桥、3 车道同速锁相滚动橡木酒桶
 * - 6 种古堡珍馐美食收集品（烤鸡腿/紫葡萄/牛角包/浆果蛋糕/蓝莓派/皇冠布丁）
 */
window.CheeseCourier.LEVELS.level2 = {
  id: 'level2',
  theme: 'castle',
  shortName: '第二关 · 雷雨古堡',
  name: '第二关 · 雷雨古堡盛宴',
  subtitle: '迎宾长廊 → 魔法弹跳断桥 → 悬空移动石桥 → 盛宴长桌 → 滚桶酒窖 → 壁炉秘门',
  collectibleLabel: '古堡珍馐',
  collectibleIcon: '🍗',
  timeLimit: 135,
  minValidTimeMs: 15000,
  starThresholds: {
    fastTime: 72,
    goodTime: 96,
    minCrumbsThreeStar: 18,
    minCrumbsTwoStar: 12,
    minIntegrityThreeStar: 2
  },

  room: {
    xMin: -8.2,
    xMax: 8.2,
    zMin: -73.0,
    zMax: 10.5,
    yFloor: 0.0,
    yCeil: 12.0
  },

  spawn: {
    x: 0.0,
    y: 4.2,
    z: 5.5,
    yaw: 0
  },

  spawnCheckpointName: '起点 · 古堡迎宾长廊',

  surfaces: [
    // 1. 古堡二楼迎宾石砌长廊（火焰喷口 + 摇摆铁吊灯 + 魔法弹跳盘）
    {
      id: 'castle_hall_a',
      kind: 'flat',
      style: 'castleStoneCarpet',
      xMin: -3.8,
      xMax: 3.8,
      zMin: -15.5,
      zMax: 7.2,
      y: 4.2,
      fallBelowY: 2.5,
      failMessage: '掉出古堡二楼石廊啦！'
    },
    // 2. 断桥对岸石砌高台（弹跳盘落地台 + 检查点 1）
    {
      id: 'castle_balcony_b',
      kind: 'flat',
      style: 'castleStoneCarpet',
      xMin: -3.6,
      xMax: 3.6,
      zMin: -26.5,
      zMax: -19.8,
      y: 4.6,
      fallBelowY: 2.8,
      failMessage: '滑落古堡断桥高台啦！'
    },
    // 3. 悬空移动石桥 1（沿 X 轴左右平移，自动平稳携带玩家）
    {
      id: 'moving_bridge_1',
      kind: 'movingFlat',
      style: 'castleBridge',
      baseX: 0.0,
      halfW: 1.75,
      xMin: -1.75,
      xMax: 1.75,
      zMin: -31.8,
      zMax: -26.8,
      y: 4.5,
      rangeX: 1.95,
      speed: 1.12,
      phase: 0,
      fallBelowY: 2.3,
      failMessage: '从悬空石桥踩空啦！'
    },
    // 4. 悬空移动石桥 2（与桥 1 反相平移，中间宽裕交汇窗口）
    {
      id: 'moving_bridge_2',
      kind: 'movingFlat',
      style: 'castleBridge',
      baseX: 0.0,
      halfW: 1.75,
      xMin: -1.75,
      xMax: 1.75,
      zMin: -37.2,
      zMax: -32.2,
      y: 4.2,
      rangeX: 1.95,
      speed: 1.12,
      phase: Math.PI,
      fallBelowY: 2.1,
      failMessage: '从第二座悬空石桥滑落啦！'
    },
    // 5. 石桥接驳平台（落脚整备，正对红毯斜坡）
    {
      id: 'bridge_landing',
      kind: 'flat',
      style: 'castleStoneCarpet',
      xMin: -3.8,
      xMax: 3.8,
      zMin: -39.1,
      zMax: -37.3,
      y: 4.2,
      fallBelowY: 2.2,
      failMessage: '从石桥接驳台跌落啦！'
    },
    // 6. 红毯古堡石梯滑道（平滑从 y=4.2 冲向盛宴长桌 y=1.8）
    {
      id: 'castle_carpet_ramp',
      kind: 'rampZ',
      style: 'castleRamp',
      xMin: -3.0,
      xMax: 3.0,
      zStart: -38.8,
      zEnd: -44.2,
      yStart: 4.2,
      yEnd: 1.8,
      fallBelowY: 0.5,
      failMessage: '从丝绒红毯滑道边摔下啦！'
    },
    // 7. 巨人古堡盛宴长桌（酒杯、金烛台、浆果蛋糕塔、巡逻骑士 + 检查点 2）
    {
      id: 'banquet_table',
      kind: 'flat',
      style: 'banquetTable',
      xMin: -4.2,
      xMax: 4.2,
      zMin: -53.2,
      zMax: -43.8,
      y: 1.8,
      fallBelowY: 0.45,
      failMessage: '掉下古堡盛宴长桌啦！'
    },
    // 8. 宴会丝绒垂帘滑道（从长桌 y=1.8 滑降到石砖酒窖大厅 y=0.0）
    {
      id: 'banquet_drape_ramp',
      kind: 'rampZ',
      style: 'castleDrape',
      xMin: -2.8,
      xMax: 2.8,
      zStart: -52.8,
      zEnd: -57.6,
      yStart: 1.8,
      yEnd: 0.0,
      fallBelowY: -1.5,
      failMessage: '从丝绒桌帘滑道边跌落啦！'
    },
    // 9. 古堡石砖酒窖终段（3 车道锁相滚动橡木酒桶 + 壁炉暖光秘门）
    {
      id: 'castle_cellar_floor',
      kind: 'flat',
      style: 'castleFloor',
      xMin: -4.6,
      xMax: 4.6,
      zMin: -72.5,
      zMax: -56.4,
      y: 0.0,
      fallBelowY: -2.0,
      failMessage: '掉出古堡酒窖边界啦！'
    }
  ],

  solidWalls: [
    // 古堡左右主石墙
    { xMin: -8.9, xMax: -8.12, zMin: -73.5, zMax: 10.5, yMin: 0.0, yMax: 12.0 },
    { xMin: 8.12, xMax: 8.9, zMin: -73.5, zMax: 10.5, yMin: 0.0, yMax: 12.0 },
    // 起点后方石墙
    { xMin: -4.2, xMax: 4.2, zMin: 7.25, zMax: 8.8, yMin: 3.8, yMax: 12.0 },
    // 酒窖终段左右低矮石墩护栏（精准围住 [-4.6, 4.6] 跑道）
    { xMin: -8.4, xMax: -4.62, zMin: -73.0, zMax: -56.2, yMin: 0.0, yMax: 3.2 },
    { xMin: 4.62, xMax: 8.4, zMin: -73.0, zMax: -56.2, yMin: 0.0, yMax: 3.2 },
    // 终点远墙（中间 x ∈ [-1.05, 1.05] 为壁炉秘门鼠洞通道）
    { xMin: -8.6, xMax: -1.05, zMin: -73.8, zMax: -72.4, yMin: 0.0, yMax: 12.0 },
    { xMin: 1.05, xMax: 8.6, zMin: -73.8, zMax: -72.4, yMin: 0.0, yMax: 12.0 },
    // 洞深处封底
    { xMin: -2.2, xMax: 2.2, zMin: -75.0, zMax: -74.2, yMin: 0.0, yMax: 4.0 }
  ],

  checkpoints: [
    {
      id: 1,
      name: '检查点 1 · 断桥高台',
      x: 0.0,
      y: 4.6,
      z: -24.4,
      yaw: 0,
      triggerRadius: 2.6
    },
    {
      id: 2,
      name: '检查点 2 · 盛宴长桌末端',
      x: 0.0,
      y: 1.8,
      z: -52.2,
      yaw: 0,
      triggerRadius: 2.6
    }
  ],

  tutorials: [
    {
      id: 'c_intro',
      zMin: 1.5,
      zMax: 7.0,
      title: '⛈️ 欢迎来到雷雨古堡！',
      text: '窗外暴雨倾盆！收集 6 种古堡珍馐美食，注意前方发光的壁炉地砖喷口',
      touchText: '窗外暴雨倾盆！用摇杆穿越地砖喷口，沿途品尝 6 种古堡珍馐！'
    },
    {
      id: 'c_pendulum',
      zMin: -9.2,
      zMax: -6.2,
      title: '小心拱顶大铁吊灯！',
      text: '盯住地面光影，趁吊灯摆向一侧时加速冲过，前方有魔法弹跳银盘！',
      touchText: '盯住地面光影趁势冲过，前方有魔法弹跳银盘助你飞跃断桥！'
    },
    {
      id: 'c_bounce',
      zMin: -14.8,
      zMax: -11.6,
      title: '✨ 魔法弹跳银盘',
      text: '直接踩上发光银盘即可腾空飞跃深渊，在空中串吃黄金布丁！'
    },
    {
      id: 'c_bridge',
      zMin: -26.8,
      zMax: -22.5,
      title: '悬空移动石桥',
      text: '站上石桥会随桥平稳移动，等两座桥在中央交汇时大步跨过去！'
    },
    {
      id: 'c_banquet',
      zMin: -45.2,
      zMax: -41.0,
      title: '🍷 盛宴大长桌',
      text: '绕开高脚红酒杯、金烛台与三层蛋糕塔，并跳过横向巡逻的发条骑士！'
    },
    {
      id: 'c_barrels',
      zMin: -58.5,
      zMax: -54.0,
      title: '🛢️ 终段：酒窖滚桶波浪阵',
      text: '三道橡木酒桶错拍滚来！左右变道或直接空格越桶，冲进暖光壁炉秘门！',
      touchText: '三道橡木酒桶错拍滚来！灵巧变道或点跳跃越桶，冲进暖光壁炉！'
    }
  ],

  obstacles: [
    // 1. 节奏火焰地砖喷口（第一排封中/右，留左道；第二排封左/中，留右道，错拍交替）
    {
      type: 'flameVent',
      id: 'vent_1a',
      x: 0.0,
      y: 4.2,
      z: -1.2,
      radius: 0.78,
      flameHeight: 2.2,
      cycle: 3.4,
      warnDur: 0.75,
      activeDur: 1.0,
      phase: 0.0
    },
    {
      type: 'flameVent',
      id: 'vent_1b',
      x: 2.35,
      y: 4.2,
      z: -1.2,
      radius: 0.78,
      flameHeight: 2.2,
      cycle: 3.4,
      warnDur: 0.75,
      activeDur: 1.0,
      phase: 0.0
    },
    {
      type: 'flameVent',
      id: 'vent_2a',
      x: -2.25,
      y: 4.2,
      z: -5.6,
      radius: 0.78,
      flameHeight: 2.2,
      cycle: 3.4,
      warnDur: 0.75,
      activeDur: 1.0,
      phase: 1.7
    },
    {
      type: 'flameVent',
      id: 'vent_2b',
      x: 0.35,
      y: 4.2,
      z: -5.6,
      radius: 0.78,
      flameHeight: 2.2,
      cycle: 3.4,
      warnDur: 0.75,
      activeDur: 1.0,
      phase: 1.7
    },

    // 2. 拱顶铸铁烛台大钟摆（直连 y=11.4 石拱横梁）
    {
      type: 'castlePendulum',
      id: 'chandelier_1',
      pivotX: 0.0,
      pivotY: 11.4,
      z: -10.8,
      baseY: 4.55,
      radius: 0.92,
      bodyHeight: 0.95,
      swingAngle: 0.41,
      speed: 1.85
    },

    // 3. 魔法弹跳银盘（100% 精准飞跃 4.7m 断桥，无论踩在银盘前中后均稳落高台 B 正中央）
    {
      type: 'bouncePad',
      id: 'bounce_gap_1',
      x: 0.0,
      y: 4.2,
      z: -14.5,
      radius: 1.25,
      launchVx: 0.0,
      launchVy: 11.0,
      launchVz: -8.4,
      airLockTime: 1.15
    },

    // 4. 古堡盛宴大长桌上的丰盛巨型美食与器皿障碍
    {
      type: 'wineGoblet',
      id: 'goblet_1',
      x: -2.25,
      y: 1.8,
      z: -46.0,
      radius: 0.72,
      height: 1.75
    },
    {
      type: 'candelabra',
      id: 'candle_1',
      x: 2.35,
      y: 1.8,
      z: -46.0,
      radius: 0.68,
      height: 1.55
    },
    {
      type: 'cakeTower',
      id: 'cake_1',
      x: 0.0,
      y: 1.8,
      z: -47.9,
      radius: 0.95,
      height: 1.65
    },
    // 5. 盛宴桌面横向巡逻发条骑士头盔
    {
      type: 'patrolKnight',
      id: 'knight_1',
      xCenter: 0.0,
      y: 1.8,
      z: -50.2,
      rangeX: 2.85,
      speed: 2.15,
      radius: 0.72,
      height: 1.15
    },

    // 6. 酒窖 3 车道严格同速锁相滚动橡木酒桶（周期一致、间距恒为 4.27m，绝不成墙也不给中路逃课！）
    {
      type: 'rollingBarrel',
      id: 'barrel_center',
      laneX: 0.0,
      y: 0.0,
      zStart: -70.0,
      zEnd: -57.2,
      speed: 4.6,
      phaseOffset: 0.0,
      radius: 0.56,
      length: 1.56
    },
    {
      type: 'rollingBarrel',
      id: 'barrel_left',
      laneX: -2.85,
      y: 0.0,
      zStart: -70.0,
      zEnd: -57.2,
      speed: 4.6,
      phaseOffset: 0.3333,
      radius: 0.56,
      length: 1.56
    },
    {
      type: 'rollingBarrel',
      id: 'barrel_right',
      laneX: 2.85,
      y: 0.0,
      zStart: -70.0,
      zEnd: -57.2,
      speed: 4.6,
      phaseOffset: 0.6667,
      radius: 0.56,
      length: 1.56
    }
  ],

  // 24 份丰富多样的古堡珍馐美食（6 种造型，含 4 份附带 +25% 冲刺充能的皇冠布丁）
  breadcrumbs: [
    // 迎宾走廊 + 交错喷口 S 路线（5 份）
    { x: 0.0, y: 4.55, z: 3.0, food: 'croissant' },
    { x: -1.6, y: 4.55, z: 0.8, food: 'grape' },
    { x: -2.55, y: 4.55, z: -1.2, food: 'roastLeg' },
    { x: 0.0, y: 4.55, z: -3.4, food: 'berryCake' },
    { x: 2.55, y: 4.55, z: -5.6, food: 'pieSlice' },
    // 吊灯钟摆段（3 份）
    { x: 0.8, y: 4.55, z: -8.3, food: 'croissant' },
    { x: -1.85, y: 4.55, z: -10.8, food: 'royalPudding', boostRefill: 25 },
    { x: 0.0, y: 4.55, z: -13.0, food: 'grape' },
    // 魔法弹跳盘抛物线空中奖励（3 份，精准贴合 vy=11.0, vz=-8.4 抛物线）
    { x: 0.0, y: 6.45, z: -16.8, food: 'croissant' },
    { x: 0.0, y: 7.05, z: -18.8, food: 'royalPudding', boostRefill: 25 },
    { x: 0.0, y: 6.40, z: -20.8, food: 'berryCake' },
    // 高台 B（1 份）
    { x: 0.0, y: 4.95, z: -22.8, food: 'roastLeg' },
    // 移动石桥 1 & 2（4 份）
    { x: 0.0, y: 4.95, z: -28.6, food: 'pieSlice' },
    { x: 0.0, y: 4.95, z: -30.8, food: 'grape' },
    { x: 0.0, y: 4.65, z: -34.0, food: 'royalPudding', boostRefill: 25 },
    { x: 0.0, y: 4.65, z: -36.2, food: 'croissant' },
    // 红毯石梯滑道（2 份）
    { x: 0.0, y: 3.85, z: -40.2, food: 'berryCake' },
    { x: 0.0, y: 2.85, z: -42.5, food: 'roastLeg' },
    // 盛宴长桌 S 路线（3 份）
    { x: 0.0, y: 2.15, z: -45.4, food: 'grape' },
    { x: -2.15, y: 2.15, z: -47.9, food: 'pieSlice' },
    { x: 0.0, y: 2.15, z: -51.2, food: 'croissant' },
    // 垂帘滑道（1 份）
    { x: 0.0, y: 1.32, z: -54.8, food: 'roastLeg' },
    // 酒窖滚桶波浪阵（2 份）
    { x: -1.45, y: 0.42, z: -61.5, food: 'pieSlice' },
    { x: 1.45, y: 0.42, z: -66.2, food: 'royalPudding', boostRefill: 25 }
  ],

  goal: {
    x: 0.0,
    y: 0.0,
    z: -71.2,
    radius: 1.85,
    archWidth: 2.0,
    archHeight: 2.35
  }
};
