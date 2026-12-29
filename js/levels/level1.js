/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};
window.CheeseCourier.LEVELS = window.CheeseCourier.LEVELS || {};

/**
 * 第 1 关：深夜巨人老厨房（纯数据定义，便于后续扩展 level2.js / level3.js）
 * 世界比例重构：奶酪轮半径 0.38（小鼠+奶酪总高约 1.48），家具与厨具按真实人类厨房比例显著放大，
 * 突出「微小老鼠闯入巨人厨房」的宏大反差；同时保证全部 24 颗面包屑均可无伤顺畅拾取。
 */
window.CheeseCourier.LEVELS.level1 = {
  id: 'level1',
  theme: 'kitchen',
  shortName: '第一关 · 深夜厨房',
  name: '第一关 · 深夜巨人厨房',
  subtitle: '橱柜台面 → 斜放砧板 → 巨人餐桌 → 褶皱桌布 → 墙角老鼠洞',
  collectibleLabel: '面包屑',
  collectibleIcon: '🍞',
  spawnCheckpointName: '起点 · 橱柜台面',
  minValidTimeMs: 12000,
  timeLimit: 120,
  starThresholds: {
    fastTime: 65,
    goodTime: 85,
    minCrumbsThreeStar: 18,
    minCrumbsTwoStar: 12,
    minIntegrityThreeStar: 2
  },

  // 厨房房间尺寸（左墙贴死台面边缘，天花板高度 10.6 供捕鼠夹长吊绳直连木梁）
  room: {
    xMin: -7.2,
    xMax: 8.6,
    zMin: -61.5,
    zMax: 10.0,
    yFloor: 0.0,
    yCeil: 10.6
  },

  // 起点（橱柜台面宽敞教学区）
  spawn: {
    x: -3.2,
    y: 3.6,
    z: 4.8,
    yaw: 0
  },

  // 所有可行走平面与斜坡（fallBelowY 由动态地形判定直接使用，无硬编码死区）
  surfaces: [
    // 1. 橱柜台面 A（与左墙 x=-7.2 严密贴合，宽 5.8，足够绕行放大后的厨具）
    {
      id: 'counter_a',
      kind: 'flat',
      style: 'countertop',
      xMin: -7.2,
      xMax: -1.4,
      zMin: -13.8,
      zMax: 6.4,
      y: 3.6,
      fallBelowY: 2.35,
      failMessage: '掉下橱柜台面啦！'
    },
    // 2. 橱柜台面 B（刀叉缝隙后 + 检查点 1，严密贴合左墙）
    {
      id: 'counter_b',
      kind: 'flat',
      style: 'countertop',
      xMin: -7.2,
      xMax: -1.4,
      zMin: -21.2,
      zMax: -15.55,
      y: 3.6,
      fallBelowY: 2.35,
      failMessage: '掉下橱柜台面啦！'
    },
    // 3. 斜放木质砧板（平滑从台面 y=3.6 滑降到餐桌 y=1.8）
    {
      id: 'cutting_board_ramp',
      kind: 'rampZ',
      style: 'cuttingBoard',
      xMin: -5.0,
      xMax: -1.6,
      zStart: -20.9,
      zEnd: -27.2,
      yStart: 3.6,
      yEnd: 1.8,
      fallBelowY: 0.65,
      failMessage: '从木质砧板边滑落啦！'
    },
    // 4. 巨人木质餐桌（宽 7.4，茶杯/方糖堆/摆动捕鼠夹 + 检查点 2）
    {
      id: 'dining_table',
      kind: 'flat',
      style: 'table',
      xMin: -5.4,
      xMax: 2.0,
      zMin: -43.0,
      zMax: -26.8,
      y: 1.8,
      fallBelowY: 0.55,
      failMessage: '掉下木质餐桌啦！'
    },
    // 5. 褶皱桌布滑道（平滑从餐桌 y=1.8 滑降到地板 y=0.0，底端与地板大范围重叠绝不误判死亡）
    {
      id: 'tablecloth_ramp',
      kind: 'rampZ',
      style: 'tablecloth',
      xMin: -3.8,
      xMax: -0.1,
      zStart: -42.6,
      zEnd: -48.6,
      yStart: 1.8,
      yEnd: 0.0,
      fallBelowY: -1.5,
      failMessage: '从桌布边滑落啦！'
    },
    // 6. 格纹地砖地板安全跑道（覆盖至 z=-46.8 与桌布底端充分衔接）
    {
      id: 'kitchen_floor_goal',
      kind: 'flat',
      style: 'floor',
      xMin: -6.8,
      xMax: 6.4,
      zMin: -61.0,
      zMax: -46.8,
      y: 0.0,
      fallBelowY: -2.0,
      failMessage: '掉出厨房边界啦！'
    }
  ],

  // 垂直实心挡墙（完整阻挡奶酪轮 + 小鼠身体与尾巴，绝不穿墙）
  solidWalls: [
    // 左侧防溅瓷砖墙与护墙板（全程贴墙阻挡）
    { xMin: -7.8, xMax: -7.12, zMin: -61.5, zMax: 10.0, yMin: 0.0, yMax: 10.6 },
    // 右侧地面/房间外墙
    { xMin: 6.45, xMax: 9.2, zMin: -61.5, zMax: -45.0, yMin: 0.0, yMax: 10.6 },
    // 终点远墙（老鼠洞口区域留出进洞通道，左右两侧为实墙）
    { xMin: -7.8, xMax: -2.85, zMin: -62.2, zMax: -61.0, yMin: 0.0, yMax: 10.6 },
    { xMin: -0.95, xMax: 9.2, zMin: -62.2, zMax: -61.0, yMin: 0.0, yMax: 10.6 },
    // 老鼠洞最深处封底（防止冲出世界外）
    { xMin: -3.2, xMax: -0.6, zMin: -63.4, zMax: -62.6, yMin: 0.0, yMax: 4.0 },
    // 起点后方橱柜挡墙
    { xMin: -7.4, xMax: -1.2, zMin: 6.35, zMax: 8.0, yMin: 3.4, yMax: 8.0 },
    // 左侧墙角小壁柜实心碰撞
    { xMin: -6.9, xMax: -4.4, zMin: -61.2, zMax: -59.2, yMin: 0.0, yMax: 4.8 }
  ],

  // 检查点（序号 1、2）
  checkpoints: [
    {
      id: 1,
      name: '检查点 1 · 砧板滑道口',
      x: -3.3,
      y: 3.6,
      z: -18.2,
      yaw: 0,
      triggerRadius: 2.4
    },
    {
      id: 2,
      name: '检查点 2 · 桌布滑梯口',
      x: -1.9,
      y: 1.8,
      z: -40.8,
      yaw: 0,
      triggerRadius: 2.5
    }
  ],

  // 教学提示（捕鼠夹提示已提前到刚滑上餐桌时，避免快撞上才弹！）
  tutorials: [
    {
      id: 'move',
      zMin: 0.8,
      zMax: 6.4,
      title: '欢迎来到深夜巨人厨房！',
      text: 'WASD/方向键 随视角移动 · 鼠标拖拽或 Q/E 自由360°转视角 · 滚轮调远近',
      touchText: '左手摇杆随视角移动 · 单指滑屏 360° 转视角 · 双指捏合调远近'
    },
    {
      id: 'obstacles',
      zMin: -8.2,
      zMax: -0.8,
      title: '小心巨型厨具！',
      text: '按 空格 跳过滚来的大擀面杖，绕开冒泡的烤面包机与高塔调料瓶',
      touchText: '点右下「跳跃」跳过滚来的大擀面杖，绕开烤面包机与高塔调料瓶'
    },
    {
      id: 'gap',
      zMin: -14.8,
      zMax: -11.4,
      title: '前方刀叉缝隙',
      text: '按住 Shift 短暂加速，再按 空格 一跃跳过刀叉缝隙！',
      touchText: '按住右下「加速」冲刺，再点「跳跃」一跃跳过刀叉缝隙！'
    },
    {
      id: 'ramp1',
      zMin: -22.2,
      zMax: -18.5,
      title: '顺着斜放砧板滑下去！',
      text: '对准宽阔木砧板中央，滑降到下方巨人木质餐桌'
    },
    {
      id: 'mousetrap',
      zMin: -30.6,
      zMax: -26.8,
      title: '已登上餐桌 · 留意前方摆动捕鼠夹',
      text: '先绕过巨型热茶杯与方糖堆，远处有左右摆动的捕鼠夹，看准节奏再冲！'
    },
    {
      id: 'vacuum',
      zMin: -51.4,
      zMax: -47.2,
      title: '最后一段：巡逻扫地机器人',
      text: '绕开或跳过巡逻的扫地机器人，把奶酪滚进墙角发着暖光的老鼠洞！'
    }
  ],

  // 全部障碍物与台面实心家具碰撞（均支持无敌期硬碰撞推开，绝不穿模！）
  obstacles: [
    // 0A. 灶台上的巨型铜锅（左侧实心碰撞障碍，贴左走绝不穿锅）
    {
      type: 'staticCylinder',
      id: 'stove_pot',
      x: -5.95,
      y: 3.6,
      z: -0.5,
      radius: 0.72,
      height: 1.55,
      damages: false, // 纯实体推开不扣血，自然挡路
      visualHandledByScene: true
    },
    // 0B. 水槽高拱水龙头底座（靠刀叉缝隙左缘，实心碰撞防穿模）
    {
      type: 'staticCylinder',
      id: 'sink_faucet',
      x: -6.35,
      y: 3.6,
      z: -14.6,
      radius: 0.55,
      height: 2.2,
      damages: false,
      visualHandledByScene: true
    },
    // 1. 巨型滚动擀面杖（台面 A）
    {
      type: 'rollingPin',
      id: 'pin_1',
      xCenter: -3.6,
      y: 3.6,
      z: -3.7,
      rangeX: 1.85,
      speed: 2.0,
      radius: 0.42,
      length: 2.15,
      phase: 0
    },
    // 2. 巨型弹起烤面包机（台面右侧，留足左侧绕行大通道）
    {
      type: 'toaster',
      id: 'toaster_1',
      x: -2.45,
      y: 3.6,
      z: -7.0,
      halfX: 0.96,
      halfZ: 0.66,
      bodyHeight: 1.48,
      cycle: 3.0,
      popDuration: 0.72,
      popHeight: 1.65
    },
    // 3. 排成一列的巨型调料瓶高塔（S 形绕行阵，瓶身高 1.85 如小高塔！）
    {
      type: 'spiceBottle',
      id: 'spice_1',
      x: -5.65,
      y: 3.6,
      z: -9.1,
      radius: 0.46,
      height: 1.85,
      color: 0xd9483b,
      label: '辣椒粉'
    },
    {
      type: 'spiceBottle',
      id: 'spice_2',
      x: -2.55,
      y: 3.6,
      z: -10.1,
      radius: 0.46,
      height: 1.85,
      color: 0x4e8c52,
      label: '罗勒'
    },
    {
      type: 'spiceBottle',
      id: 'spice_3',
      x: -5.55,
      y: 3.6,
      z: -11.1,
      radius: 0.46,
      height: 1.85,
      color: 0xe6a629,
      label: '咖喱'
    },
    {
      type: 'spiceBottle',
      id: 'spice_4',
      x: -2.6,
      y: 3.6,
      z: -12.0,
      radius: 0.46,
      height: 1.85,
      color: 0x6b4c3b,
      label: '胡椒'
    },
    // 4. 巨型刀叉缝隙装饰（位于 counter_a 与 counter_b 之间的缺口处）
    {
      type: 'knifeForkGap',
      id: 'gap_cutlery',
      xCenter: -3.5,
      y: 3.45,
      zStart: -13.8,
      zEnd: -15.55
    },
    // 5. 巨人餐桌上的巨型陶瓷茶杯与方糖高堆
    {
      type: 'teacup',
      id: 'cup_1',
      x: -3.7,
      y: 1.8,
      z: -30.2,
      radius: 0.88,
      height: 1.32,
      color: 0x8ec5d6
    },
    {
      type: 'sugarStack',
      id: 'sugar_1',
      x: -0.35,
      y: 1.8,
      z: -31.8,
      radius: 0.78,
      height: 1.15,
      rows: 2
    },
    {
      type: 'teacup',
      id: 'cup_2',
      x: 0.2,
      y: 1.8,
      z: -34.2,
      radius: 0.88,
      height: 1.32,
      color: 0xf2b5b5
    },
    {
      type: 'sugarStack',
      id: 'sugar_2',
      x: -3.65,
      y: 1.8,
      z: -33.9,
      radius: 0.78,
      height: 1.15,
      rows: 2
    },
    // 6. 难点：两根吊绳直连天花板木梁（y=10.2）的巨型左右摆动捕鼠夹
    {
      type: 'mousetrap',
      id: 'trap_1',
      pivotX: -1.85,
      pivotY: 10.2,    // 严格连接到天花板横梁，不再半空截断！
      z: -37.5,
      baseY: 2.02,
      halfX: 1.02,
      halfZ: 0.62,
      swingAngle: 0.30, // 长绳摆角 0.30 rad -> 桌面左右扫动 ±2.45 宽！
      speed: 1.6
    },
    // 7. 地板巡逻巨型扫地机器人
    {
      type: 'robotVacuum',
      id: 'vacuum_1',
      xCenter: -1.6,
      y: 0.0,
      z: -54.0,
      rangeX: 3.9,
      speed: 2.25,
      radius: 1.32,
      height: 0.52
    }
  ],

  // 24 颗可收集面包屑（全部经安全校验：绝不落在热茶杯/障碍箱体内部，每一颗都可无伤顺畅捡到！）
  breadcrumbs: [
    // 起点教学区（3颗）
    { x: -3.2, y: 3.9, z: 2.6 },
    { x: -3.2, y: 3.9, z: 0.6 },
    { x: -3.2, y: 3.9, z: -1.4 },
    // 擀面杖跳跃弧线 + 烤面包机左侧安全绕行道（3颗）
    { x: -3.6, y: 4.85, z: -3.7 },
    { x: -4.9, y: 3.9, z: -6.3 },
    { x: -4.9, y: 3.9, z: -7.7 },
    // 调料瓶 S 弯流畅穿行线（3颗）
    { x: -4.1, y: 3.9, z: -9.5 },
    { x: -4.1, y: 3.9, z: -10.55 },
    { x: -4.1, y: 3.9, z: -11.65 },
    // 刀叉缝隙跳跃弧线（3颗）
    { x: -3.5, y: 4.45, z: -14.15 },
    { x: -3.5, y: 4.82, z: -14.68 },
    { x: -3.5, y: 4.45, z: -15.2 },
    // 砧板滑道（3颗）
    { x: -3.3, y: 3.65, z: -22.0 },
    { x: -3.3, y: 3.08, z: -24.0 },
    { x: -3.3, y: 2.52, z: -26.0 },
    // 餐桌：绕开蓝茶杯 cup_1 (-3.7, -30.2) 的顺畅安全 S 路线（4颗，全部无伤可拾！）
    { x: -2.0, y: 2.15, z: -29.0 },
    { x: -1.75, y: 2.15, z: -30.4 }, // 原 cup_1 上方难以拾取的面包屑已移至右侧流畅安全通道！
    { x: -2.05, y: 2.15, z: -32.4 },
    { x: -1.85, y: 2.15, z: -34.8 },
    // 摆动捕鼠夹后奖励（1颗）
    { x: -1.9, y: 2.15, z: -39.3 },
    // 桌布滑道（2颗）
    { x: -1.9, y: 1.62, z: -44.2 },
    { x: -1.9, y: 0.92, z: -46.5 },
    // 地板扫地机器人段（2颗）
    { x: -1.9, y: 0.35, z: -50.8 },
    { x: -1.9, y: 0.35, z: -57.4 }
  ],

  // 终点：墙角高挑暖光老鼠洞（拱门净高 2.25，比小鼠+奶酪总高 1.48 高出 52%，绝不穿头！）
  goal: {
    x: -1.9,
    y: 0.0,
    z: -60.6,
    radius: 1.75,
    archWidth: 1.85,
    archHeight: 2.25
  }
};
