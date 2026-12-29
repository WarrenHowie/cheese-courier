/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 排行榜服务模块（支持 Supabase 在线全服实时排行榜 + 无缝本地兜底）
 *
 * 接入 Supabase 步骤：
 * 1. 在 Supabase 控制台 SQL Editor 运行仓库根目录的 supabase_setup.sql
 * 2. 将项目的 Project URL 与 Publishable/Anon Key 填入下方 SUPABASE_CONFIG
 */
window.CheeseCourier.SUPABASE_CONFIG = {
  url: 'https://cmtlhwjnnqqumnjbwowt.supabase.co',
  anonKey: 'sb_publishable_CsChk72EREdIo3dM8Y4ucw_ZSzv699I',
  table: 'leaderboard_scores',
  rpcSubmit: 'submit_score',
  ghostTable: 'ghost_replays',
  rpcSubmitGhost: 'submit_ghost_replay'
};

/**
 * 服务端 CHECK 约束镜像（权威定义见仓库根目录 supabase_setup.sql）。
 * 超出范围的异常成绩直接按校验未通过拦截，绝不伪造夹紧值上报云端！
 */
window.CheeseCourier.SCORE_BOUNDS = {
  elapsedMsMin: 12000,
  elapsedMsMax: 120000,
  crumbsMin: 0,
  crumbsMax: 24,
  integrityMin: 0,
  integrityMax: 3,
  hitsMin: 0,
  hitsMax: 99,
  starsMin: 1,
  starsMax: 3,
  nameMax: 12,
  allowedLevels: ['level1', 'level2'],
  perLevel: {
    level1: { elapsedMsMin: 12000, elapsedMsMax: 120000, crumbsMax: 24 },
    level2: { elapsedMsMin: 15000, elapsedMsMax: 135000, crumbsMax: 24 }
  }
};

window.CheeseCourier.LeaderboardService = class LeaderboardService {
  constructor() {
    this.storageKeys = {
      clientId: 'cheese_courier_client_id_v1',
      playerName: 'cheese_courier_player_name_v1',
      localScores: 'cheese_courier_local_scores_v1',
      personalBest: 'cheese_courier_personal_best_v1'
    };

    this.clientId = this._loadOrCreateClientId();
    this.playerName = this._loadOrCreatePlayerName();
    this.lastOnlineError = '';
    // 'validation' | 'network' | 'server' | 'auth' | 'rate_limit' | ''
    this.lastRejectionKind = '';
    this.lastHttpStatus = 0;
  }

  isOnlineEnabled() {
    const cfg = window.CheeseCourier.SUPABASE_CONFIG;
    return !!(cfg && cfg.url && cfg.anonKey);
  }

  isOffline() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  /**
   * 严格按服务端边界校验成绩：异常用时/非法数值绝不自动夹紧伪造，直接拦截为 validation 错误
   */
  _validateServerBounds(record) {
    const b = window.CheeseCourier.SCORE_BOUNDS;
    const issues = [];
    const allowed = b.allowedLevels || ['level1'];
    if (!allowed.includes(record.level_id)) {
      issues.push(`未知关卡 ${record.level_id}`);
    }
    const lb = (b.perLevel && b.perLevel[record.level_id]) || b;
    const minMs = lb.elapsedMsMin || b.elapsedMsMin;
    const maxMs = lb.elapsedMsMax || b.elapsedMsMax;
    const maxCrumbs = lb.crumbsMax || b.crumbsMax;

    if (!Number.isFinite(record.elapsed_ms) || record.elapsed_ms < minMs || record.elapsed_ms > maxMs) {
      const sec = (Number(record.elapsed_ms || 0) / 1000).toFixed(1);
      issues.push(`用时 ${sec}s 超出允许范围（${minMs / 1000}~${maxMs / 1000}s）`);
    }
    if (!Number.isFinite(record.stars) || record.stars < b.starsMin || record.stars > b.starsMax) {
      issues.push('星级超出范围');
    }
    if (!Number.isFinite(record.crumbs) || record.crumbs < b.crumbsMin || record.crumbs > maxCrumbs) {
      issues.push('收集数量超出范围');
    }
    if (!Number.isFinite(record.effective_integrity) || record.effective_integrity < b.integrityMin || record.effective_integrity > b.integrityMax) {
      issues.push('奶酪完整度超出范围');
    }
    if (!Number.isFinite(record.total_hits) || record.total_hits < b.hitsMin || record.total_hits > b.hitsMax) {
      issues.push('失误次数超出范围');
    }
    return { valid: issues.length === 0, issues };
  }

  _describeHttpStatus(status) {
    if (status === 400 || status === 422) return `云端校验未通过（HTTP ${status}）`;
    if (status === 401 || status === 403) return `云端拒绝了本次请求（HTTP ${status}：密钥或权限不足）`;
    if (status === 404) return `云端接口不存在（HTTP 404）`;
    if (status === 429) return `提交过于频繁，云端限流（HTTP 429）`;
    if (status >= 500) return `云端服务暂时故障（HTTP ${status}）`;
    return `云端返回异常状态（HTTP ${status}）`;
  }

  _rejectionKindFromStatus(status) {
    if (status === 400 || status === 422) return 'validation';
    if (status === 401 || status === 403) return 'auth';
    if (status === 429) return 'rate_limit';
    return 'server';
  }

  async _readErrorBody(res) {
    try {
      const text = await res.text();
      if (!text) return '';
      try {
        const parsed = JSON.parse(text);
        return String(parsed.message || parsed.error || parsed.details || parsed.hint || '').slice(0, 160);
      } catch (_) {
        return text.slice(0, 160);
      }
    } catch (_) {
      return '';
    }
  }

  _markFailure({ kind, status = 0, message }) {
    this.lastRejectionKind = kind;
    this.lastHttpStatus = status;
    this.lastOnlineError = message;
    return { kind, status, message };
  }

  _loadOrCreateClientId() {
    try {
      let id = localStorage.getItem(this.storageKeys.clientId);
      if (id && id.length >= 8) return id;
      const rand = () => Math.random().toString(36).slice(2, 10);
      id = `cc_${Date.now().toString(36)}_${rand()}${rand()}`.slice(0, 32);
      localStorage.setItem(this.storageKeys.clientId, id);
      return id;
    } catch (_) {
      return `cc_mem_${Math.random().toString(36).slice(2, 12)}`;
    }
  }

  _loadOrCreatePlayerName() {
    try {
      const saved = localStorage.getItem(this.storageKeys.playerName);
      if (saved && saved.trim()) return this.sanitizeName(saved);
    } catch (_) {
      // ignore storage errors
    }
    const adjectives = ['奶香', '焦糖', '黄油', '芝士', '酥脆', '月光', '闪电', '棉花糖'];
    const nouns = ['快递鼠', '小仓鼠', '滚轮侠', '大厨鼠', '干饭鼠', '夜行鼠'];
    const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    const num = Math.floor(10 + Math.random() * 89);
    const name = `${adj}${noun}${num}`;
    this.setPlayerName(name);
    return name;
  }

  sanitizeName(raw) {
    const maxLen = window.CheeseCourier.SCORE_BOUNDS.nameMax;
    const cleaned = String(raw || '')
      .replace(/[\r\n\t<>]/g, '')
      .trim()
      .slice(0, maxLen);
    return cleaned || '神秘快递鼠';
  }

  getPlayerName() {
    return this.playerName;
  }

  setPlayerName(raw) {
    const name = this.sanitizeName(raw);
    this.playerName = name;
    try {
      localStorage.setItem(this.storageKeys.playerName, name);
      // 同步更新所有关卡的本地榜单与个人最佳里的展示昵称
      const levels = window.CheeseCourier.SCORE_BOUNDS.allowedLevels || ['level1'];
      levels.forEach((lvlId) => {
        const pb = this.getPersonalBest(lvlId);
        if (pb) {
          pb.player_name = name;
          this._savePersonalBest(lvlId, pb);
        }
      });
      const locals = this._loadLocalScores();
      let changed = false;
      for (let i = 0; i < locals.length; i++) {
        if (locals[i].client_id === this.clientId) {
          locals[i].player_name = name;
          changed = true;
        }
      }
      if (changed) this._saveLocalScores(locals);
    } catch (_) {
      // ignore storage errors
    }
    return name;
  }

  /**
   * 比较两条成绩：返回值 > 0 表示 a 优于 b
   * 规则：星级高优先 -> 用时短优先 -> 面包屑多优先 -> 失误少优先
   */
  compareScores(a, b) {
    if (a.stars !== b.stars) return a.stars - b.stars;
    if (a.elapsed_ms !== b.elapsed_ms) return b.elapsed_ms - a.elapsed_ms;
    if (a.crumbs !== b.crumbs) return a.crumbs - b.crumbs;
    return (b.total_hits || 0) - (a.total_hits || 0);
  }

  _sortScores(list) {
    return list.slice().sort((a, b) => {
      const cmp = this.compareScores(b, a);
      if (cmp !== 0) return cmp;
      return String(a.created_at || '').localeCompare(String(b.created_at || ''));
    });
  }

  getPersonalBest(levelId = 'level1') {
    try {
      const raw = localStorage.getItem(this.storageKeys.personalBest);
      if (!raw) return null;
      const map = JSON.parse(raw);
      return (map && map[levelId]) || null;
    } catch (_) {
      return null;
    }
  }

  _savePersonalBest(levelId, record) {
    try {
      const raw = localStorage.getItem(this.storageKeys.personalBest);
      const map = raw ? JSON.parse(raw) : {};
      map[levelId] = record;
      localStorage.setItem(this.storageKeys.personalBest, JSON.stringify(map));
    } catch (_) {
      // ignore
    }
  }

  _loadLocalScores() {
    try {
      const raw = localStorage.getItem(this.storageKeys.localScores);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  _saveLocalScores(arr) {
    try {
      localStorage.setItem(this.storageKeys.localScores, JSON.stringify(arr.slice(0, 30)));
    } catch (_) {
      // ignore
    }
  }

  _upsertLocalScore(record) {
    const pb = this.getPersonalBest(record.level_id);
    const isNewBest = !pb || this.compareScores(record, pb) > 0;
    if (isNewBest) {
      this._savePersonalBest(record.level_id, record);
    }

    const list = this._loadLocalScores();
    const idx = list.findIndex((item) => item.level_id === record.level_id && item.client_id === record.client_id);
    if (idx === -1) {
      list.push(record);
    } else if (this.compareScores(record, list[idx]) > 0) {
      list[idx] = record;
    } else {
      list[idx].player_name = record.player_name;
    }
    this._saveLocalScores(this._sortScores(list));
    return { isNewBest };
  }

  async _fetchWithTimeout(url, options, timeoutMs = 8000) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, controller ? { ...options, signal: controller.signal } : options);
      return res;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * 拉取排行榜（已配置 Supabase 时读取全服实时榜单，失败或未配置自动降级本地榜）
   */
  async fetchLeaderboard(levelId = 'level1', limit = 30) {
    if (!this.isOnlineEnabled()) {
      const localList = this._sortScores(
        this._loadLocalScores().filter((r) => r.level_id === levelId)
      ).slice(0, limit);
      return {
        mode: 'local_unconfigured',
        entries: localList,
        error: ''
      };
    }

    const cfg = window.CheeseCourier.SUPABASE_CONFIG;
    const baseUrl = cfg.url.replace(/\/+$/, '');
    const query =
      `${baseUrl}/rest/v1/${encodeURIComponent(cfg.table)}` +
      `?select=client_id,player_name,stars,elapsed_ms,crumbs,effective_integrity,total_hits,device_type,updated_at` +
      `&level_id=eq.${encodeURIComponent(levelId)}` +
      `&order=stars.desc,elapsed_ms.asc,crumbs.desc,updated_at.asc` +
      `&limit=${limit}`;

    try {
      const ghostMetaUrl =
        `${baseUrl}/rest/v1/${encodeURIComponent(cfg.ghostTable || 'ghost_replays')}` +
        `?select=client_id&level_id=eq.${encodeURIComponent(levelId)}&limit=60`;
      const headers = {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        Accept: 'application/json'
      };
      const [res, ghostMetaRes] = await Promise.all([
        this._fetchWithTimeout(query, { method: 'GET', headers }),
        this._fetchWithTimeout(ghostMetaUrl, { method: 'GET', headers }, 5000).catch(() => null)
      ]);
      if (!res.ok) {
        const body = await this._readErrorBody(res);
        const err = new Error(this._describeHttpStatus(res.status));
        err.httpStatus = res.status;
        err.bodyMessage = body;
        throw err;
      }
      const data = await res.json();
      const ghostClientIds = new Set();
      if (ghostMetaRes && ghostMetaRes.ok) {
        try {
          const gRows = await ghostMetaRes.json();
          if (Array.isArray(gRows)) {
            for (let i = 0; i < gRows.length; i++) {
              if (gRows[i] && gRows[i].client_id) ghostClientIds.add(gRows[i].client_id);
            }
          }
        } catch (_) {
          // ignore ghost metadata parse issues
        }
      }
      const entries = Array.isArray(data)
        ? data.map((row) => ({ ...row, has_ghost: ghostClientIds.has(row.client_id) }))
        : [];
      this.lastRejectionKind = '';
      this.lastHttpStatus = 0;
      this.lastOnlineError = '';
      return {
        mode: 'online',
        entries,
        error: ''
      };
    } catch (err) {
      const status = typeof err.httpStatus === 'number' ? err.httpStatus : 0;
      const kind = status ? this._rejectionKindFromStatus(status) : 'network';
      const message = status
        ? this._describeHttpStatus(status)
        : (this.isOffline() ? '设备当前离线，无法连接云端' : '网络请求失败或超时，无法连接云端');
      this._markFailure({ kind, status, message });
      const localList = this._sortScores(
        this._loadLocalScores().filter((r) => r.level_id === levelId)
      ).slice(0, limit);
      return {
        mode: 'local_fallback',
        entries: localList,
        error: this.lastOnlineError,
        rejectionKind: kind,
        httpStatus: status
      };
    }
  }

  /**
   * 提交通关成绩（先按服务端边界校验，绝不夹紧伪造异常成绩；合法成绩本地立即存 PB 并同步云端）
   */
  async submitScore({ levelId = 'level1', stars, elapsed, crumbs, integrity, totalHits, isTouch }) {
    const record = {
      level_id: levelId,
      client_id: this.clientId,
      player_name: this.sanitizeName(this.playerName),
      stars: Math.round(Number(stars) || 0),
      elapsed_ms: Math.round((Number(elapsed) || 0) * 1000),
      crumbs: Math.round(Number(crumbs) || 0),
      effective_integrity: Math.round(Number(integrity) || 0),
      total_hits: Math.round(Number(totalHits) || 0),
      device_type: isTouch ? 'mobile' : 'desktop',
      updated_at: new Date().toISOString()
    };

    const check = this._validateServerBounds(record);
    if (!check.valid) {
      const msg = `成绩未通过校验（${check.issues.join('；')}）`;
      this._markFailure({ kind: 'validation', status: 0, message: msg });
      return {
        mode: 'local_fallback',
        synced: false,
        isNewBest: false,
        rejectionKind: 'validation',
        httpStatus: 0,
        error: msg,
        record
      };
    }

    const localRes = this._upsertLocalScore(record);

    if (!this.isOnlineEnabled()) {
      return {
        mode: 'local_unconfigured',
        synced: false,
        isNewBest: localRes.isNewBest,
        record
      };
    }

    const cfg = window.CheeseCourier.SUPABASE_CONFIG;
    const baseUrl = cfg.url.replace(/\/+$/, '');
    const rpcUrl = `${baseUrl}/rest/v1/rpc/${encodeURIComponent(cfg.rpcSubmit)}`;

    try {
      const res = await this._fetchWithTimeout(rpcUrl, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          p_client_id: record.client_id,
          p_player_name: record.player_name,
          p_level_id: record.level_id,
          p_stars: record.stars,
          p_elapsed_ms: record.elapsed_ms,
          p_crumbs: record.crumbs,
          p_integrity: record.effective_integrity,
          p_hits: record.total_hits,
          p_device: record.device_type
        })
      });
      if (!res.ok) {
        const body = await this._readErrorBody(res);
        const err = new Error(this._describeHttpStatus(res.status));
        err.httpStatus = res.status;
        err.bodyMessage = body;
        throw err;
      }
      const payload = await res.json();
      const row = Array.isArray(payload) ? payload[0] : payload;
      this.lastRejectionKind = '';
      this.lastHttpStatus = 0;
      this.lastOnlineError = '';
      return {
        mode: 'online',
        synced: true,
        isNewBest: row && typeof row.is_new_best === 'boolean' ? row.is_new_best : localRes.isNewBest,
        rank: row && typeof row.rank === 'number' ? row.rank : null,
        record
      };
    } catch (err) {
      const status = typeof err.httpStatus === 'number' ? err.httpStatus : 0;
      const kind = status ? this._rejectionKindFromStatus(status) : 'network';
      const message = status
        ? this._describeHttpStatus(status)
        : (this.isOffline() ? '设备当前离线，无法连接云端' : '网络请求失败或超时，无法连接云端');
      this._markFailure({ kind, status, message });
      return {
        mode: 'local_fallback',
        synced: false,
        isNewBest: localRes.isNewBest,
        error: this.lastOnlineError,
        rejectionKind: kind,
        httpStatus: status,
        serverMessage: err.bodyMessage || '',
        record
      };
    }
  }

  /**
   * 仅同步改名到云端（如果该玩家已有上榜成绩）
   */
  async syncRenamedPlayer(levelId = null) {
    if (!this.isOnlineEnabled()) return false;
    const targets = levelId
      ? [levelId]
      : (window.CheeseCourier.SCORE_BOUNDS.allowedLevels || ['level1']);
    let anySynced = false;
    for (let i = 0; i < targets.length; i++) {
      const lid = targets[i];
      const pb = this.getPersonalBest(lid);
      if (!pb) continue;
      const res = await this.submitScore({
        levelId: lid,
        stars: pb.stars,
        elapsed: pb.elapsed_ms / 1000,
        crumbs: pb.crumbs,
        integrity: pb.effective_integrity,
        totalHits: pb.total_hits || 0,
        isTouch: pb.device_type === 'mobile'
      });
      if (res.synced) anySynced = true;
    }
    return anySynced;
  }

  /**
   * 拉取指定关卡的全服最高排名幽灵轨迹（按星级→用时→收集量排序取第 1 条）
   */
  async fetchTopGhost(levelId = 'level1') {
    if (!this.isOnlineEnabled()) return null;
    const cfg = window.CheeseCourier.SUPABASE_CONFIG;
    const baseUrl = cfg.url.replace(/\/+$/, '');
    const url =
      `${baseUrl}/rest/v1/${encodeURIComponent(cfg.ghostTable || 'ghost_replays')}` +
      `?select=level_id,client_id,player_name,stars,elapsed_ms,crumbs,frames_json` +
      `&level_id=eq.${encodeURIComponent(levelId)}` +
      `&order=stars.desc,elapsed_ms.asc,crumbs.desc,updated_at.asc&limit=1`;
    try {
      const res = await this._fetchWithTimeout(url, {
        method: 'GET',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
          Accept: 'application/json'
        }
      }, 6500);
      if (!res.ok) return null;
      const rows = await res.json();
      return (Array.isArray(rows) && rows[0]) ? rows[0] : null;
    } catch (_) {
      return null;
    }
  }

  /**
   * 拉取排行榜指定玩家的幽灵轨迹（用于「追影」挑战好友）
   */
  async fetchGhostByClient(levelId = 'level1', clientId = '') {
    if (!this.isOnlineEnabled() || !clientId) return null;
    const cfg = window.CheeseCourier.SUPABASE_CONFIG;
    const baseUrl = cfg.url.replace(/\/+$/, '');
    const url =
      `${baseUrl}/rest/v1/${encodeURIComponent(cfg.ghostTable || 'ghost_replays')}` +
      `?select=level_id,client_id,player_name,stars,elapsed_ms,crumbs,frames_json` +
      `&level_id=eq.${encodeURIComponent(levelId)}` +
      `&client_id=eq.${encodeURIComponent(clientId)}` +
      `&limit=1`;
    try {
      const res = await this._fetchWithTimeout(url, {
        method: 'GET',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
          Accept: 'application/json'
        }
      }, 6500);
      if (!res.ok) return null;
      const rows = await res.json();
      return (Array.isArray(rows) && rows[0]) ? rows[0] : null;
    } catch (_) {
      return null;
    }
  }

  /**
   * 上传本局最佳幽灵轨迹到云端（与成绩边界同源校验，网络异常静默降级不影响本机 PB 幽灵）
   */
  async submitGhostReplay(ghostRecord) {
    if (!this.isOnlineEnabled() || !ghostRecord || !Array.isArray(ghostRecord.frames)) {
      return { synced: false, saved: false };
    }
    const framesJson = JSON.stringify(ghostRecord.frames);
    if (framesJson.length < 24 || framesJson.length > 85000) {
      return { synced: false, saved: false };
    }

    const check = this._validateServerBounds({
      level_id: ghostRecord.levelId,
      stars: ghostRecord.stars,
      elapsed_ms: ghostRecord.elapsedMs,
      crumbs: ghostRecord.crumbs,
      effective_integrity: 3,
      total_hits: 0
    });
    if (!check.valid) {
      return { synced: false, saved: false };
    }

    const cfg = window.CheeseCourier.SUPABASE_CONFIG;
    const baseUrl = cfg.url.replace(/\/+$/, '');
    const rpcUrl = `${baseUrl}/rest/v1/rpc/${encodeURIComponent(cfg.rpcSubmitGhost || 'submit_ghost_replay')}`;
    try {
      const res = await this._fetchWithTimeout(rpcUrl, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          p_client_id: this.clientId,
          p_player_name: this.sanitizeName(this.playerName),
          p_level_id: ghostRecord.levelId,
          p_stars: Math.round(ghostRecord.stars),
          p_elapsed_ms: Math.round(ghostRecord.elapsedMs),
          p_crumbs: Math.round(ghostRecord.crumbs),
          p_frames_json: framesJson
        })
      }, 8000);
      if (!res.ok) return { synced: false, saved: false };
      const payload = await res.json();
      const row = Array.isArray(payload) ? payload[0] : payload;
      return {
        synced: true,
        saved: !!(row && row.saved)
      };
    } catch (_) {
      return { synced: false, saved: false };
    }
  }
};
