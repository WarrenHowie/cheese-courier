/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 《奶酪快递 · Cheese Courier》皮肤与解锁成就管理模块
 * - 支持「小鼠外观 × 奶酪轮皮肤」双维度自由混搭
 * - 根据玩家真实通关记录与个人最佳成绩自动解锁并持久化至 localStorage
 * - 支持衣橱实时试穿预览（未解锁皮肤亦可 3D 旋转试穿查看效果）
 */
window.CheeseCourier.MOUSE_SKINS = [
  {
    id: 'classic',
    category: 'mouse',
    name: '经典快递鼠',
    icon: '🐭',
    desc: '暖灰绒毛配标志红围巾与歪戴快递帽，深夜厨房最可靠的配送员。',
    unlockHint: '默认拥有',
    swatch: ['#b6a899', '#e0463a', '#ffd54a'],
    colors: {
      fur: 0xb6a899,
      furEmissive: 0x261f19,
      earOuter: 0xa99a8b,
      belly: 0xf4ebe0,
      pink: 0xf9aec1,
      blush: 0xfb8da8,
      nose: 0xf26d93,
      brow: 0x52443a,
      scarf: 0xe0463a,
      scarfEmissive: 0x300906,
      hatMain: 0xd94436,
      hatAccent: 0xffd54a
    },
    headwear: 'cap',
    checkUnlock: () => true
  },
  {
    id: 'snow_chef',
    category: 'mouse',
    name: '雪球法式大厨',
    icon: '👨‍🍳',
    desc: '软糯雪白绒毛配高耸法式厨师帽，今晚后厨我说了算！',
    unlockHint: '通关 1 次（任意星级）解锁',
    swatch: ['#f5f2ec', '#3b82d6', '#ffffff'],
    colors: {
      fur: 0xf3efe8,
      furEmissive: 0x2a2622,
      earOuter: 0xe6dfd6,
      belly: 0xffffff,
      pink: 0xffb8ca,
      blush: 0xff94b2,
      nose: 0xf47296,
      brow: 0x7d7168,
      scarf: 0x3b82d6,
      scarfEmissive: 0x0b1f3b,
      hatMain: 0xfaf8f2,
      hatAccent: 0xe4dccb
    },
    headwear: 'chef',
    checkUnlock: (stats) => stats.clears >= 1 || stats.bestStars >= 1
  },
  {
    id: 'caramel_ninja',
    category: 'mouse',
    name: '焦糖夜行忍者',
    icon: '🥷',
    desc: '焦糖棕毛配靛青忍者护额与疾风飘带，翻越厨具如履平地。',
    unlockHint: '单局收集 ≥ 15 颗面包屑 或 达成 2 星',
    swatch: ['#b8743d', '#2b3a67', '#cbd5e1'],
    colors: {
      fur: 0xb8743d,
      furEmissive: 0x261508,
      earOuter: 0xa2602d,
      belly: 0xf4dcba,
      pink: 0xf4a29e,
      blush: 0xe97c74,
      nose: 0x5c2f1d,
      brow: 0x3b2112,
      scarf: 0x2b3a67,
      scarfEmissive: 0x0b1024,
      hatMain: 0x26345c,
      hatAccent: 0xd5deeb
    },
    headwear: 'ninja',
    checkUnlock: (stats) => stats.bestCrumbs >= 15 || stats.bestStars >= 2
  },
  {
    id: 'sakura_berry',
    category: 'mouse',
    name: '草莓棉花糖',
    icon: '🍓',
    desc: '奶呼呼的樱花粉绒毛搭甜心绒球贝雷帽，滚过之处都是甜香。',
    unlockHint: '单局 ≤ 75 秒送达 或 达成 2 星',
    swatch: ['#f7c5d4', '#d9467a', '#fff0f5'],
    colors: {
      fur: 0xf6c4d4,
      furEmissive: 0x321721,
      earOuter: 0xe9adc1,
      belly: 0xfff5f8,
      pink: 0xffa6c4,
      blush: 0xff6e9c,
      nose: 0xe84a7f,
      brow: 0x7c4459,
      scarf: 0xd9467a,
      scarfEmissive: 0x350919,
      hatMain: 0xe85686,
      hatAccent: 0xfff3b0
    },
    headwear: 'beret',
    checkUnlock: (stats) => (stats.bestTimeMs > 0 && stats.bestTimeMs <= 75000) || stats.bestStars >= 2
  },
  {
    id: 'golden_king',
    category: 'mouse',
    name: '黄金奶酪大王',
    icon: '👑',
    desc: '香槟金绒毛配宝石黄金皇冠与皇家紫丝绒围巾，厨房真正的主宰！',
    unlockHint: '达成 3 星「传奇奶酪杂技大师」解锁',
    swatch: ['#f3ca63', '#7c2d8a', '#ff5c7c'],
    colors: {
      fur: 0xf2ca68,
      furEmissive: 0x382807,
      earOuter: 0xe2b347,
      belly: 0xfff7dc,
      pink: 0xffc0cb,
      blush: 0xff92a5,
      nose: 0xd96b43,
      brow: 0x6b4710,
      scarf: 0x7c2d8a,
      scarfEmissive: 0x26082e,
      hatMain: 0xffd740,
      hatAccent: 0xff3b6b
    },
    headwear: 'crown',
    checkUnlock: (stats) => stats.bestStars >= 3
  },
  {
    id: 'vampire_count',
    category: 'mouse',
    name: '暗夜伯爵鼠',
    icon: '🦇',
    desc: '冷月银毛配哥特高礼帽、红宝石扣与猩红丝绒领巾，雷雨古堡的神秘领主。',
    unlockHint: '通关第 2 关「雷雨古堡」（任意星级）解锁',
    swatch: ['#c5ccd8', '#7f1229', '#1e1b29'],
    colors: {
      fur: 0xc5ccd8,
      furEmissive: 0x1a1e2c,
      earOuter: 0xa7b0c2,
      belly: 0xeef2f7,
      pink: 0xe08ea6,
      blush: 0xcf6382,
      nose: 0x9c2848,
      brow: 0x2a2438,
      scarf: 0x8f142e,
      scarfEmissive: 0x300510,
      hatMain: 0x1e1a2b,
      hatAccent: 0xe11d48
    },
    headwear: 'vampire',
    checkUnlock: (stats) => stats.castleClears >= 1 || stats.castleBestStars >= 1
  },
  {
    id: 'castle_knight',
    category: 'mouse',
    name: '古堡圣骑士',
    icon: '⚔️',
    desc: '铂银绒毛配中世纪金属骑盔与烈红羽冠，专为极限试炼而生的勇者！',
    unlockHint: '第 2 关达成 3 星 或 开启「脆皮极限 / 迷雾极暗」通关',
    swatch: ['#d8dee8', '#64748b', '#dc2626'],
    colors: {
      fur: 0xd8dee8,
      furEmissive: 0x1e2533,
      earOuter: 0xbcc5d4,
      belly: 0xf8fafc,
      pink: 0xf4a8bc,
      blush: 0xe87996,
      nose: 0x64748b,
      brow: 0x334155,
      scarf: 0x1d4ed8,
      scarfEmissive: 0x0a1c52,
      hatMain: 0x94a3b8,
      hatAccent: 0xdc2626
    },
    headwear: 'knight',
    checkUnlock: (stats) => stats.castleBestStars >= 3 || stats.mutatorClears >= 1
  }
];

window.CheeseCourier.CHEESE_SKINS = [
  {
    id: 'swiss',
    category: 'cheese',
    name: '经典瑞士奶酪',
    icon: '🧀',
    desc: '浓郁醇厚的经典金黄瑞士奶酪轮，满载童话厨房气息。',
    unlockHint: '默认拥有',
    swatch: ['#ffe066', '#f5c22c', '#a86607'],
    palette: {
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
      holeShade: 'rgba(204, 134, 20, 0.45)',
      emissive: 0x452b00,
      emissiveIntensity: 0.28,
      roughness: 0.48,
      metalness: 0.0,
      chipColor: 0xffd247,
      cavityColor: 0x8f5507
    },
    checkUnlock: () => true
  },
  {
    id: 'matcha',
    category: 'cheese',
    name: '宇治抹茶乳酪',
    icon: '🍵',
    desc: '清雅抹茶绿茶香融合丝滑生乳酪，夜跑视觉超级治愈！',
    unlockHint: '通关 1 次（任意星级）解锁',
    swatch: ['#a8e67e', '#65b546', '#2f6621'],
    palette: {
      pattern: 'holes',
      sideCenter: '#b4ec8c',
      sideMid: '#72bf52',
      sideEdge: '#4a8f32',
      rimEdge: '#4d9434',
      rimBody: '#7ec95e',
      holeHi: 'rgba(232, 255, 205, 0.55)',
      holeInner: '#5ca340',
      holeMid: '#3d7829',
      holeDark: '#264f19',
      holeShade: 'rgba(84, 148, 56, 0.45)',
      emissive: 0x16330b,
      emissiveIntensity: 0.26,
      roughness: 0.52,
      metalness: 0.0,
      chipColor: 0x87d167,
      cavityColor: 0x356922
    },
    checkUnlock: (stats) => stats.clears >= 1 || stats.bestStars >= 1
  },
  {
    id: 'strawberry',
    category: 'cheese',
    name: '草莓夹心乳酪',
    icon: '🍰',
    desc: '香甜草莓奶霜包裹点点果籽，少女心爆棚的午夜甜点轮。',
    unlockHint: '单局收集 ≥ 12 颗面包屑 或 达成 2 星',
    swatch: ['#ffc2d4', '#f487a8', '#b83c63'],
    palette: {
      pattern: 'berry',
      sideCenter: '#ffc8d8',
      sideMid: '#f58fae',
      sideEdge: '#d65e85',
      rimEdge: '#d66086',
      rimBody: '#f89cb8',
      holeHi: 'rgba(255, 244, 248, 0.65)',
      holeInner: '#e0678d',
      holeMid: '#bf466c',
      holeDark: '#8c2949',
      holeShade: 'rgba(218, 96, 134, 0.45)',
      seedColor: '#fff0c2',
      emissive: 0x3d1020,
      emissiveIntensity: 0.24,
      roughness: 0.46,
      metalness: 0.0,
      chipColor: 0xf79bb7,
      cavityColor: 0xa6385c
    },
    checkUnlock: (stats) => stats.bestCrumbs >= 12 || stats.bestStars >= 2
  },
  {
    id: 'midnight_gold',
    category: 'cheese',
    name: '黑松露黑金酪',
    icon: '🖤',
    desc: '奢华暗黑松露蜡皮点缀鎏金斑纹，散发微光金属质感。',
    unlockHint: '单局 ≤ 70 秒送达 或 达成 2 星',
    swatch: ['#3f3a45', '#1d1a24', '#f5c542'],
    palette: {
      pattern: 'truffle',
      sideCenter: '#45404d',
      sideMid: '#2a2631',
      sideEdge: '#17151c',
      rimEdge: '#191720',
      rimBody: '#302c38',
      holeHi: 'rgba(255, 224, 118, 0.72)',
      holeInner: '#e5b332',
      holeMid: '#b07f14',
      holeDark: '#5e4106',
      holeShade: 'rgba(220, 170, 42, 0.4)',
      accentGold: 'rgba(255, 215, 90, 0.75)',
      emissive: 0x261d09,
      emissiveIntensity: 0.3,
      roughness: 0.34,
      metalness: 0.32,
      chipColor: 0x453b2b,
      cavityColor: 0x996e15
    },
    checkUnlock: (stats) => (stats.bestTimeMs > 0 && stats.bestTimeMs <= 70000) || stats.bestStars >= 2
  },
  {
    id: 'starlight_gold',
    category: 'cheese',
    name: '传奇星耀金酪',
    icon: '🌟',
    desc: '闪耀星辉的传说级纯金奶酪轮，3 星传奇快递大师专属荣耀！',
    unlockHint: '达成 3 星「传奇奶酪杂技大师」解锁',
    swatch: ['#fff4a3', '#ffcf33', '#f59e0b'],
    palette: {
      pattern: 'starlight',
      sideCenter: '#fff7b8',
      sideMid: '#ffd644',
      sideEdge: '#e69b10',
      rimEdge: '#eb9f12',
      rimBody: '#ffda4d',
      holeHi: 'rgba(255, 255, 235, 0.85)',
      holeInner: '#f5b726',
      holeMid: '#cf850c',
      holeDark: '#965704',
      holeShade: 'rgba(255, 224, 102, 0.45)',
      starColor: 'rgba(255, 252, 220, 0.9)',
      emissive: 0x6b4500,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.28,
      chipColor: 0xffe066,
      cavityColor: 0xb86e09
    },
    checkUnlock: (stats) => stats.bestStars >= 3
  },
  {
    id: 'blue_vein',
    category: 'cheese',
    name: '暗夜蓝纹芝士',
    icon: '🫐',
    desc: '象牙乳酪交织深邃青蓝大理石菌脉，古堡盛宴珍藏的神秘风味轮。',
    unlockHint: '通关第 2 关「雷雨古堡」（任意星级）解锁',
    swatch: ['#eae8dc', '#4b7b9e', '#1e3a5f'],
    palette: {
      pattern: 'bluevein',
      sideCenter: '#efede2',
      sideMid: '#d9d6c7',
      sideEdge: '#b8b4a0',
      rimEdge: '#b6b29e',
      rimBody: '#e2dfd0',
      holeHi: 'rgba(220, 240, 255, 0.58)',
      holeInner: '#5d86a6',
      holeMid: '#375c7d',
      holeDark: '#1b344d',
      holeShade: 'rgba(42, 74, 108, 0.48)',
      veinColor: 'rgba(43, 86, 126, 0.72)',
      veinSoft: 'rgba(92, 138, 174, 0.42)',
      emissive: 0x11253a,
      emissiveIntensity: 0.28,
      roughness: 0.46,
      metalness: 0.06,
      chipColor: 0xd4d2c4,
      cavityColor: 0x2c4e6b
    },
    checkUnlock: (stats) => stats.castleClears >= 1 || stats.castleBestStars >= 1
  },
  {
    id: 'crimson_wine',
    category: 'cheese',
    name: '窖藏红酒蜡酪',
    icon: '🍷',
    desc: '酒窖陈酿波尔多红酒浸润的绯红蜡皮，点缀暗金古堡纹章，越夜越迷人。',
    unlockHint: '第 2 关收集 ≥ 20 份珍馐 或 开启「脆皮极限 / 迷雾极暗」通关',
    swatch: ['#b91c48', '#6b0f26', '#f5c542'],
    palette: {
      pattern: 'winewax',
      sideCenter: '#b8254a',
      sideMid: '#861634',
      sideEdge: '#540c1f',
      rimEdge: '#580d22',
      rimBody: '#941a3a',
      holeHi: 'rgba(255, 210, 170, 0.52)',
      holeInner: '#6e122b',
      holeMid: '#4c0a1d',
      holeDark: '#2b040f',
      holeShade: 'rgba(130, 22, 48, 0.48)',
      waxGold: 'rgba(248, 206, 102, 0.78)',
      emissive: 0x3b0816,
      emissiveIntensity: 0.34,
      roughness: 0.30,
      metalness: 0.18,
      chipColor: 0x9c1e3e,
      cavityColor: 0x4a0b1d
    },
    checkUnlock: (stats) => stats.castleBestCrumbs >= 20 || stats.mutatorClears >= 1
  }
];

window.CheeseCourier.SkinManager = class SkinManager {
  constructor() {
    this.storageKey = 'cheese_courier_skins_v1';
    this.mouseSkins = window.CheeseCourier.MOUSE_SKINS;
    this.cheeseSkins = window.CheeseCourier.CHEESE_SKINS;

    this.state = {
      equippedMouse: 'classic',
      equippedCheese: 'swiss',
      stats: {
        clears: 0,
        bestStars: 0,
        bestCrumbs: 0,
        bestTimeMs: 0,
        castleClears: 0,
        castleBestStars: 0,
        castleBestCrumbs: 0,
        mutatorClears: 0,
        fragileClears: 0,
        darkFogClears: 0
      },
      unlockedMouse: ['classic'],
      unlockedCheese: ['swiss'],
      unseenIds: []
    };

    this._load();
    this._recomputeUnlocks(false);
  }

  _load() {
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (parsed.stats && typeof parsed.stats === 'object') {
        this.state.stats = {
          clears: Math.max(0, Number(parsed.stats.clears) || 0),
          bestStars: Math.max(0, Number(parsed.stats.bestStars) || 0),
          bestCrumbs: Math.max(0, Number(parsed.stats.bestCrumbs) || 0),
          bestTimeMs: Math.max(0, Number(parsed.stats.bestTimeMs) || 0),
          castleClears: Math.max(0, Number(parsed.stats.castleClears) || 0),
          castleBestStars: Math.max(0, Number(parsed.stats.castleBestStars) || 0),
          castleBestCrumbs: Math.max(0, Number(parsed.stats.castleBestCrumbs) || 0),
          mutatorClears: Math.max(0, Number(parsed.stats.mutatorClears) || 0),
          fragileClears: Math.max(0, Number(parsed.stats.fragileClears) || 0),
          darkFogClears: Math.max(0, Number(parsed.stats.darkFogClears) || 0)
        };
      }
      if (Array.isArray(parsed.unlockedMouse)) {
        this.state.unlockedMouse = Array.from(new Set(['classic', ...parsed.unlockedMouse]));
      }
      if (Array.isArray(parsed.unlockedCheese)) {
        this.state.unlockedCheese = Array.from(new Set(['swiss', ...parsed.unlockedCheese]));
      }
      if (Array.isArray(parsed.unseenIds)) {
        this.state.unseenIds = parsed.unseenIds.slice(0, 20);
      }
      if (this.getMouseSkin(parsed.equippedMouse) && this.state.unlockedMouse.includes(parsed.equippedMouse)) {
        this.state.equippedMouse = parsed.equippedMouse;
      }
      if (this.getCheeseSkin(parsed.equippedCheese) && this.state.unlockedCheese.includes(parsed.equippedCheese)) {
        this.state.equippedCheese = parsed.equippedCheese;
      }
    } catch (_) {
      // ignore localStorage errors
    }
  }

  _save() {
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch (_) {
      // ignore localStorage errors
    }
  }

  getMouseSkin(id) {
    return this.mouseSkins.find((s) => s.id === id) || null;
  }

  getCheeseSkin(id) {
    return this.cheeseSkins.find((s) => s.id === id) || null;
  }

  getEquipped() {
    return {
      mouse: this.getMouseSkin(this.state.equippedMouse) || this.mouseSkins[0],
      cheese: this.getCheeseSkin(this.state.equippedCheese) || this.cheeseSkins[0]
    };
  }

  isUnlocked(category, id) {
    if (category === 'mouse') return this.state.unlockedMouse.includes(id);
    return this.state.unlockedCheese.includes(id);
  }

  getUnlockedCount() {
    return this.state.unlockedMouse.length + this.state.unlockedCheese.length;
  }

  getTotalCount() {
    return this.mouseSkins.length + this.cheeseSkins.length;
  }

  hasUnseen() {
    return this.state.unseenIds.length > 0;
  }

  markAllSeen() {
    if (this.state.unseenIds.length === 0) return;
    this.state.unseenIds = [];
    this._save();
  }

  equip(category, id) {
    if (!this.isUnlocked(category, id)) return false;
    if (category === 'mouse') {
      if (!this.getMouseSkin(id)) return false;
      this.state.equippedMouse = id;
    } else {
      if (!this.getCheeseSkin(id)) return false;
      this.state.equippedCheese = id;
    }
    this._save();
    return true;
  }

  /**
   * 兼容已有历史通关最佳成绩的老玩家：首次加载自动补发对应皮肤
   */
  syncFromPersonalBest(pb, levelId = null) {
    if (!pb) return [];
    const s = this.state.stats;
    s.clears = Math.max(s.clears, 1);
    s.bestStars = Math.max(s.bestStars, Number(pb.stars) || 0);
    s.bestCrumbs = Math.max(s.bestCrumbs, Number(pb.crumbs) || 0);
    const ms = Number(pb.elapsed_ms) || 0;
    if (ms > 0) {
      s.bestTimeMs = s.bestTimeMs > 0 ? Math.min(s.bestTimeMs, ms) : ms;
    }
    const lid = levelId || pb.level_id;
    if (lid === 'level2') {
      s.castleClears = Math.max(s.castleClears, 1);
      s.castleBestStars = Math.max(s.castleBestStars, Number(pb.stars) || 0);
      s.castleBestCrumbs = Math.max(s.castleBestCrumbs, Number(pb.crumbs) || 0);
    }
    const newly = this._recomputeUnlocks(false);
    this._save();
    return newly;
  }

  /**
   * 本局通关结算后调用：更新累计统计并返回本次新解锁的所有皮肤列表
   */
  recordVictory({ levelId = 'level1', stars, elapsed, crumbs, mutators = null }) {
    const s = this.state.stats;
    s.clears += 1;
    s.bestStars = Math.max(s.bestStars, Number(stars) || 0);
    s.bestCrumbs = Math.max(s.bestCrumbs, Number(crumbs) || 0);
    const ms = Math.round(Math.max(1000, (Number(elapsed) || 0) * 1000));
    s.bestTimeMs = s.bestTimeMs > 0 ? Math.min(s.bestTimeMs, ms) : ms;

    if (levelId === 'level2') {
      s.castleClears += 1;
      s.castleBestStars = Math.max(s.castleBestStars, Number(stars) || 0);
      s.castleBestCrumbs = Math.max(s.castleBestCrumbs, Number(crumbs) || 0);
    }
    if (mutators && (mutators.fragile || mutators.darkFog)) {
      s.mutatorClears += 1;
      if (mutators.fragile) s.fragileClears += 1;
      if (mutators.darkFog) s.darkFogClears += 1;
    }

    const newly = this._recomputeUnlocks(true);
    this._save();
    return newly;
  }

  _recomputeUnlocks(markUnseen) {
    const newly = [];
    const stats = this.state.stats;

    for (let i = 0; i < this.mouseSkins.length; i++) {
      const skin = this.mouseSkins[i];
      if (!this.state.unlockedMouse.includes(skin.id) && skin.checkUnlock(stats)) {
        this.state.unlockedMouse.push(skin.id);
        newly.push(skin);
        if (markUnseen && !this.state.unseenIds.includes(`mouse:${skin.id}`)) {
          this.state.unseenIds.push(`mouse:${skin.id}`);
        }
      }
    }

    for (let i = 0; i < this.cheeseSkins.length; i++) {
      const skin = this.cheeseSkins[i];
      if (!this.state.unlockedCheese.includes(skin.id) && skin.checkUnlock(stats)) {
        this.state.unlockedCheese.push(skin.id);
        newly.push(skin);
        if (markUnseen && !this.state.unseenIds.includes(`cheese:${skin.id}`)) {
          this.state.unseenIds.push(`cheese:${skin.id}`);
        }
      }
    }

    return newly;
  }

  getProgressHint(skin) {
    const stats = this.state.stats;
    if (this.isUnlocked(skin.category, skin.id)) {
      return '已解锁 · 可随时装备';
    }
    const parts = [skin.unlockHint];
    if (skin.id === 'vampire_count' || skin.id === 'blue_vein') {
      parts.push(`古堡通关：${stats.castleClears} 次`);
    } else if (skin.id === 'castle_knight' || skin.id === 'crimson_wine') {
      parts.push(`古堡最高：${stats.castleBestStars}★ / 🍗${stats.castleBestCrumbs} · 词条通关：${stats.mutatorClears} 次`);
    } else if (stats.clears > 0) {
      const bestSec = stats.bestTimeMs > 0 ? `${(stats.bestTimeMs / 1000).toFixed(1)}s` : '--';
      parts.push(`当前最高：${stats.bestStars}★ / ${bestSec} / 🍞${stats.bestCrumbs}`);
    }
    return parts.join(' · ');
  }
};
