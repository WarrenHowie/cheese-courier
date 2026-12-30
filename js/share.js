/* global CheeseCourier */
window.CheeseCourier = window.CheeseCourier || {};

/**
 * 战绩分享与约战模块（完全离线零外网依赖）
 * - 内置标准 ISO/IEC 18004 二维码编码器（Version 1~10, Byte Mode, ECC-L, 全 8 种掩码优选）
 * - 专属约战链接生成与解析（支持关卡、目标用时、星级、词条、挑战者云端 3D 影子自动拉取）
 * - 高清 750×1160 战绩海报 Canvas 渲染（融合玩家当前皮肤 3D 实时定妆照 + 战绩卡片 + 离线约战二维码）
 */
(function initShareModule() {
  const PUBLIC_GAME_URL = 'https://warrenhowie.github.io/cheese-courier/';

  // =========================================================
  // 1. 轻量标准 ISO/IEC 18004 二维码编码器（Version 1~10, ECC-L）
  // =========================================================
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGaloisField() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEC(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      for (let j = 0; j < ecCount - 1; j++) {
        res[j] = res[j + 1] ^ gfMul(gen[j + 1], factor);
      }
      res[ecCount - 1] = gfMul(gen[ecCount], factor);
    }
    return res;
  }

  // [ecPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW, alignmentCoords]
  const QR_SPEC_L = [
    null,
    [7, 1, 19, 0, 0, []],
    [10, 1, 34, 0, 0, [6, 18]],
    [15, 1, 55, 0, 0, [6, 22]],
    [20, 1, 80, 0, 0, [6, 26]],
    [26, 1, 108, 0, 0, [6, 30]],
    [18, 2, 68, 0, 0, [6, 34]],
    [20, 2, 78, 0, 0, [6, 22, 38]],
    [24, 2, 97, 0, 0, [6, 24, 42]],
    [30, 2, 116, 0, 0, [6, 26, 46]],
    [18, 2, 68, 2, 69, [6, 28, 50]]
  ];

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  function formatBitsForMask(mask) {
    // ECC Level L = 01 (binary) -> 1
    const data = (1 << 3) | (mask & 7);
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) {
      if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(ver) {
    let rem = ver << 12;
    for (let i = 17; i >= 12; i--) {
      if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (ver << 12) | rem;
  }

  function maskPredicate(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
      default: return false;
    }
  }

  function evaluatePenalty(mat, size) {
    let penalty = 0;
    // Rule 1: adjacent same-color modules in rows & cols
    for (let r = 0; r < size; r++) {
      let runColor = mat[r][0];
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        if (mat[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = mat[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c++) {
      let runColor = mat[0][c];
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (mat[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = mat[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    // Rule 2: 2x2 blocks of same color
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (mat[r][c]) dark++;
        if (r < size - 1 && c < size - 1) {
          const v = mat[r][c];
          if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
            penalty += 3;
          }
        }
      }
    }
    // Rule 3: finder-like 1:1:3:1:1 patterns with 4 light modules on either side
    const checkFinder = (line) => {
      for (let i = 0; i <= line.length - 11; i++) {
        if (
          line[i] === 1 && line[i + 1] === 0 && line[i + 2] === 1 && line[i + 3] === 1 &&
          line[i + 4] === 1 && line[i + 5] === 0 && line[i + 6] === 1 &&
          line[i + 7] === 0 && line[i + 8] === 0 && line[i + 9] === 0 && line[i + 10] === 0
        ) penalty += 40;
        if (
          line[i] === 0 && line[i + 1] === 0 && line[i + 2] === 0 && line[i + 3] === 0 &&
          line[i + 4] === 1 && line[i + 5] === 0 && line[i + 6] === 1 && line[i + 7] === 1 &&
          line[i + 8] === 1 && line[i + 9] === 0 && line[i + 10] === 1
        ) penalty += 40;
      }
    };
    for (let r = 0; r < size; r++) checkFinder(mat[r]);
    const colArr = new Uint8Array(size);
    for (let c = 0; c < size; c++) {
      for (let r = 0; r < size; r++) colArr[r] = mat[r][c];
      checkFinder(colArr);
    }
    // Rule 4: balance of dark modules
    const pct = (dark * 100) / (size * size);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    penalty += k * 10;
    return penalty;
  }

  function encodeQRMatrix(text) {
    let bytes = toUtf8Bytes(String(text || PUBLIC_GAME_URL));
    let ver = 0;
    for (let v = 1; v <= 10; v++) {
      const spec = QR_SPEC_L[v];
      const totalDataCW = spec[1] * spec[2] + spec[3] * spec[4];
      const countBits = v <= 9 ? 8 : 16;
      const capBytes = Math.floor((totalDataCW * 8 - 4 - countBits) / 8);
      if (bytes.length <= capBytes) {
        ver = v;
        break;
      }
    }
    if (ver === 0) {
      // 极长文本自动回落到精简公开链接，确保永不报错
      bytes = toUtf8Bytes(PUBLIC_GAME_URL);
      ver = 3;
    }

    const [ecPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW, alignCoords] = QR_SPEC_L[ver];
    const totalDataCW = g1Blocks * g1DataCW + g2Blocks * g2DataCW;
    const totalDataBits = totalDataCW * 8;
    const countBits = ver <= 9 ? 8 : 16;

    // 1. 构造位流
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, countBits);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    // Terminator (up to 4 zero bits)
    const term = Math.min(4, totalDataBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCW = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataCW.push(b);
    }
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (dataCW.length < totalDataCW) {
      dataCW.push(padBytes[padIdx++ & 1]);
    }

    // 2. 分块计算 Reed-Solomon 纠错码并交织
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < g1Blocks; i++) {
      const blk = dataCW.slice(offset, offset + g1DataCW);
      offset += g1DataCW;
      dataBlocks.push(blk);
      ecBlocks.push(rsComputeEC(blk, ecPerBlock));
    }
    for (let i = 0; i < g2Blocks; i++) {
      const blk = dataCW.slice(offset, offset + g2DataCW);
      offset += g2DataCW;
      dataBlocks.push(blk);
      ecBlocks.push(rsComputeEC(blk, ecPerBlock));
    }

    const interleaved = [];
    const maxDataLen = Math.max(g1DataCW, g2DataCW);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        interleaved.push(ecBlocks[b][i]);
      }
    }

    const streamBits = [];
    for (let i = 0; i < interleaved.length; i++) {
      for (let bit = 7; bit >= 0; bit--) {
        streamBits.push((interleaved[i] >> bit) & 1);
      }
    }

    // 3. 搭建矩阵与功能图案
    const size = 17 + 4 * ver;
    const base = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, val) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      base[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    };

    // Finder patterns + 1-module white separator
    const placeFinder = (top, left) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = top + dr;
          const c = left + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inOuter && (
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
          );
          setFunc(r, c, dark ? 1 : 0);
        }
      }
    };
    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    // Alignment patterns
    for (let i = 0; i < alignCoords.length; i++) {
      for (let j = 0; j < alignCoords.length; j++) {
        const cr = alignCoords[i];
        const cc = alignCoords[j];
        if (isFunc[cr][cc]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(cr + dr, cc + dc, dark ? 1 : 0);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0 ? 1 : 0);
      setFunc(i, 6, i % 2 === 0 ? 1 : 0);
    }

    // Dark module & reserve format info areas
    setFunc(size - 8, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        setFunc(8, i, 0);
        setFunc(i, 8, 0);
      }
    }
    for (let i = 0; i < 8; i++) {
      setFunc(8, size - 1 - i, 0);
      if (i < 7) setFunc(size - 1 - i, 8, 0);
    }

    // Version info (for V7+)
    if (ver >= 7) {
      const vBits = versionBits(ver);
      for (let i = 0; i < 18; i++) {
        const bit = (vBits >> i) & 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setFunc(r, c, bit);
        setFunc(c, r, bit);
      }
    }

    // 4. 蛇形填充数据位
    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col = 5;
      for (let step = 0; step < size; step++) {
        const row = upward ? (size - 1 - step) : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!isFunc[row][c]) {
            base[row][c] = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
          }
        }
      }
      upward = !upward;
    }

    // 5. 尝试 8 种掩码并写入格式信息，选出惩罚分最低的清晰方案
    let bestMatrix = null;
    let bestPenalty = Infinity;

    const writeFormat = (mat, mask) => {
      const fb = formatBitsForMask(mask);
      const getB = (idx) => (fb >> idx) & 1;
      // Top-left horizontal (row 8) & vertical (col 8)
      const tlCols = [0, 1, 2, 3, 4, 5, 7, 8];
      for (let i = 0; i < 8; i++) mat[8][tlCols[i]] = getB(14 - i);
      const tlRows = [7, 5, 4, 3, 2, 1, 0];
      for (let i = 0; i < 7; i++) mat[tlRows[i]][8] = getB(6 - i);
      // Split copy: bottom-left vertical & top-right horizontal
      for (let i = 0; i < 7; i++) mat[size - 1 - i][8] = getB(14 - i);
      for (let i = 0; i < 8; i++) mat[8][size - 8 + i] = getB(7 - i);
      mat[size - 8][8] = 1;
    };

    for (let mask = 0; mask < 8; mask++) {
      const cand = Array.from({ length: size }, (_, r) => {
        const row = new Uint8Array(size);
        for (let c = 0; c < size; c++) {
          row[c] = isFunc[r][c]
            ? base[r][c]
            : (base[r][c] ^ (maskPredicate(mask, r, c) ? 1 : 0));
        }
        return row;
      });
      writeFormat(cand, mask);
      const pen = evaluatePenalty(cand, size);
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestMatrix = cand;
      }
    }

    return { size, version: ver, matrix: bestMatrix };
  }

  // =========================================================
  // 2. 战绩海报绘制辅助函数
  // =========================================================
  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawPill(ctx, { x, y, text, font, bg, border, color, padX = 16, height = 34 }) {
    ctx.save();
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    const w = tw + padX * 2;
    roundRectPath(ctx, x, y, w, height, height / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + height / 2 + 1);
    ctx.restore();
    return w;
  }

  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
    const chars = Array.from(String(text || ''));
    let line = '';
    let drawn = 0;
    for (let i = 0; i < chars.length; i++) {
      const test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        drawn++;
        if (drawn >= maxLines) {
          ctx.fillText(`${line.slice(0, Math.max(1, line.length - 1))}…`, x, y + (drawn - 1) * lineHeight);
          return drawn;
        }
        ctx.fillText(line, x, y + (drawn - 1) * lineHeight);
        line = chars[i];
      } else {
        line = test;
      }
    }
    if (line) {
      drawn++;
      ctx.fillText(line, x, y + (drawn - 1) * lineHeight);
    }
    return drawn;
  }

  // =========================================================
  // 3. ShareManager 主类
  // =========================================================
  window.CheeseCourier.ShareManager = class ShareManager {
    constructor() {
      this.publicBaseUrl = PUBLIC_GAME_URL;
      this.encodeQRMatrix = encodeQRMatrix;
    }

    getShareBaseUrl() {
      try {
        const loc = window.location;
        if (
          loc &&
          (loc.protocol === 'https:' || loc.protocol === 'http:') &&
          loc.hostname &&
          loc.hostname !== 'localhost' &&
          loc.hostname !== '127.0.0.1' &&
          loc.hostname !== '::1'
        ) {
          const cleanPath = loc.pathname.replace(/index\.html$/i, '');
          return `${loc.origin}${cleanPath}`;
        }
      } catch (_) {
        // fallback to public GitHub Pages URL
      }
      return this.publicBaseUrl;
    }

    encodeMutatorParam(mutators) {
      if (!mutators) return '';
      let s = '';
      if (mutators.fragile) s += 'f';
      if (mutators.darkFog) s += 'd';
      return s;
    }

    decodeMutatorParam(str) {
      const raw = String(str || '').toLowerCase();
      return {
        fragile: raw.includes('f'),
        darkFog: raw.includes('d')
      };
    }

    /**
     * 构造带约战参数的精简链接（既给文本分享也给二维码扫码直达）
     */
    buildChallengeUrl(payload) {
      const base = this.getShareBaseUrl();
      const params = new URLSearchParams();
      const levelId = payload.levelId === 'level2' ? 'level2' : 'level1';
      params.set('level', levelId);

      const sec = Math.max(6.0, Math.min(135.0, Number(payload.elapsed) || 0));
      params.set('challenge', sec.toFixed(1));
      params.set('s', String(Math.max(1, Math.min(3, Math.round(payload.stars || 1)))));

      const cleanName = String(payload.playerName || '神秘快递鼠')
        .replace(/[\r\n\t<>]/g, '')
        .trim()
        .slice(0, 12);
      if (cleanName) params.set('by', cleanName);

      const mutCode = this.encodeMutatorParam(payload.mutators);
      if (mutCode) params.set('mut', mutCode);

      // 仅常规/非脆皮模式下附带云端幽灵 ID，朋友打开链接即可自动拉取你的 3D 幽灵影子同场追影
      const isFragile = !!(payload.mutators && payload.mutators.fragile);
      if (!isFragile && payload.ghostClientId && String(payload.ghostClientId).length >= 8) {
        params.set('ghost', String(payload.ghostClientId).slice(0, 32));
      }

      return `${base}?${params.toString()}`;
    }

    /**
     * 解析 URL 中的好友战书参数
     */
    parseChallengeFromUrl(searchStr = '') {
      try {
        const params = new URLSearchParams(searchStr || (typeof window !== 'undefined' ? window.location.search : ''));
        const rawSec = params.get('challenge') || params.get('c');
        if (!rawSec) return null;
        const targetSec = Number(rawSec);
        if (!Number.isFinite(targetSec) || targetSec < 6 || targetSec > 135) return null;

        const levelReq = params.get('level');
        const levelId = levelReq === 'level2' ? 'level2' : 'level1';
        const rawStars = Number(params.get('s'));
        const stars = (Number.isFinite(rawStars) && rawStars >= 1 && rawStars <= 3) ? Math.round(rawStars) : 3;
        const byRaw = String(params.get('by') || '神秘好友')
          .replace(/[\r\n\t<>]/g, '')
          .trim()
          .slice(0, 12);
        const challengerName = byRaw || '神秘好友';
        const mutators = this.decodeMutatorParam(params.get('mut') || '');
        const ghostRaw = String(params.get('ghost') || '').trim();
        const ghostClientId = (!mutators.fragile && /^[a-zA-Z0-9_-]{8,32}$/.test(ghostRaw)) ? ghostRaw : '';

        return {
          levelId,
          targetSec: Math.round(targetSec * 10) / 10,
          targetMs: Math.round(targetSec * 1000),
          stars,
          challengerName,
          mutators,
          ghostClientId
        };
      } catch (_) {
        return null;
      }
    }

    /**
     * 生成适合微信私聊 / 微信群直接粘贴的战书文案
     */
    buildShareText(payload, challengeUrl) {
      const isCastle = payload.levelId === 'level2';
      const levelShort = isCastle ? '第2关·雷雨古堡' : '第1关·深夜厨房';
      const starsStr = '★'.repeat(Math.max(1, Math.min(3, payload.stars || 1)));
      const secStr = Number(payload.elapsed || 0).toFixed(1);
      const mutTags = [];
      if (payload.mutators && payload.mutators.fragile) mutTags.push('💥脆皮极限');
      if (payload.mutators && payload.mutators.darkFog) mutTags.push('🌫迷雾极暗');
      const mutPart = mutTags.length > 0 ? `（${mutTags.join('+')}）` : '';
      const rankPart = payload.rank ? ` · 全服第${payload.rank}名` : '';
      const ghostHint = (!(payload.mutators && payload.mutators.fragile) && payload.ghostClientId)
        ? '点开还能直接跟我的 3D 影子赛跑 👇'
        : '敢来同条件破我的纪录吗？👇';

      return `🧀 我在《奶酪快递》${levelShort}跑出 ${secStr}s ${starsStr}${mutPart}${rankPart}！${ghostHint}\n${challengeUrl}`;
    }

    /**
     * 渲染 750×1160 高清战绩海报，返回 { canvas, dataUrl, challengeUrl, shareText }
     */
    renderPoster(payload) {
      const W = 750;
      const H = 1160;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      const isCastle = payload.levelId === 'level2';
      const mut = payload.mutators || { fragile: false, darkFog: false };
      const hasMut = !!(mut.fragile || mut.darkFog);
      const challengeUrl = payload.challengeUrl || this.buildChallengeUrl(payload);
      const shareText = payload.shareText || this.buildShareText(payload, challengeUrl);
      const fontFamily = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';

      // 1. 海报背景（厨房暖金暗棕 / 雷雨古堡神秘暗紫）
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      if (isCastle) {
        bgGrad.addColorStop(0, '#1c1534');
        bgGrad.addColorStop(0.5, '#121022');
        bgGrad.addColorStop(1, '#090913');
      } else {
        bgGrad.addColorStop(0, '#2c1f1a');
        bgGrad.addColorStop(0.52, '#1a151c');
        bgGrad.addColorStop(1, '#100e16');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // 顶部柔和氛围辉光
      const topGlow = ctx.createRadialGradient(W * 0.5, 190, 20, W * 0.5, 220, 420);
      if (isCastle) {
        topGlow.addColorStop(0, 'rgba(139, 92, 246, 0.28)');
        topGlow.addColorStop(0.55, 'rgba(245, 158, 11, 0.08)');
        topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        topGlow.addColorStop(0, 'rgba(251, 191, 36, 0.24)');
        topGlow.addColorStop(0.6, 'rgba(245, 158, 11, 0.06)');
        topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, W, 560);

      // 外框细金边（开启挑战词条时升级红紫霓虹辉光边）
      roundRectPath(ctx, 18, 18, W - 36, H - 36, 28);
      const borderGrad = ctx.createLinearGradient(0, 0, W, H);
      if (hasMut) {
        borderGrad.addColorStop(0, 'rgba(244, 63, 94, 0.72)');
        borderGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.75)');
        borderGrad.addColorStop(1, 'rgba(139, 92, 246, 0.72)');
      } else if (isCastle) {
        borderGrad.addColorStop(0, 'rgba(167, 139, 250, 0.62)');
        borderGrad.addColorStop(1, 'rgba(251, 191, 36, 0.52)');
      } else {
        borderGrad.addColorStop(0, 'rgba(255, 224, 120, 0.64)');
        borderGrad.addColorStop(1, 'rgba(245, 158, 11, 0.42)');
      }
      ctx.strokeStyle = borderGrad;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // 2. 顶部品牌栏
      const levelBadgeText = isCastle ? '⛈️ 第二关 · 雷雨古堡盛宴' : '🍳 第一关 · 深夜巨人厨房';
      drawPill(ctx, {
        x: 42,
        y: 38,
        text: levelBadgeText,
        font: `700 20px ${fontFamily}`,
        bg: isCastle ? 'rgba(139, 92, 246, 0.28)' : 'rgba(245, 179, 44, 0.22)',
        border: isCastle ? 'rgba(196, 181, 253, 0.55)' : 'rgba(255, 218, 128, 0.55)',
        color: '#fff6dc',
        padX: 16,
        height: 36
      });

      ctx.save();
      ctx.font = `800 21px ${fontFamily}`;
      ctx.fillStyle = '#ffe066';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('🧀 奶酪快递 · CHEESE COURIER', W - 44, 56);
      ctx.restore();

      // 3. 实时 3D 定妆照视窗（居中裁切填充 + 底部压暗便于叠字）
      const heroX = 42;
      const heroY = 92;
      const heroW = W - 84;
      const heroH = 336;
      ctx.save();
      roundRectPath(ctx, heroX, heroY, heroW, heroH, 22);
      ctx.clip();

      if (payload.heroCanvas && payload.heroCanvas.width > 0 && payload.heroCanvas.height > 0) {
        const src = payload.heroCanvas;
        const srcRatio = src.width / src.height;
        const dstRatio = heroW / heroH;
        let sx = 0;
        let sy = 0;
        let sw = src.width;
        let sh = src.height;
        if (srcRatio > dstRatio) {
          sw = src.height * dstRatio;
          sx = (src.width - sw) * 0.5;
        } else {
          sh = src.width / dstRatio;
          sy = (src.height - sh) * 0.5;
        }
        ctx.drawImage(src, sx, sy, sw, sh, heroX, heroY, heroW, heroH);
      } else {
        const fallbackGrad = ctx.createLinearGradient(heroX, heroY, heroX, heroY + heroH);
        fallbackGrad.addColorStop(0, isCastle ? '#2c2254' : '#4a3222');
        fallbackGrad.addColorStop(1, '#12101a');
        ctx.fillStyle = fallbackGrad;
        ctx.fillRect(heroX, heroY, heroW, heroH);
      }

      // 底部渐变遮罩，让皮肤与词条徽章更清晰
      const heroVignette = ctx.createLinearGradient(0, heroY + heroH * 0.56, 0, heroY + heroH);
      heroVignette.addColorStop(0, 'rgba(12, 10, 18, 0)');
      heroVignette.addColorStop(1, 'rgba(12, 10, 18, 0.86)');
      ctx.fillStyle = heroVignette;
      ctx.fillRect(heroX, heroY, heroW, heroH);

      // 左下角当前皮肤组合标签
      if (payload.skinComboLabel) {
        drawPill(ctx, {
          x: heroX + 14,
          y: heroY + heroH - 44,
          text: payload.skinComboLabel,
          font: `700 17px ${fontFamily}`,
          bg: 'rgba(16, 14, 24, 0.78)',
          border: 'rgba(255, 224, 140, 0.45)',
          color: '#ffe89c',
          padX: 14,
          height: 30
        });
      }

      // 右上角挑战词条标签
      let mutCursorY = heroY + 14;
      if (mut.fragile) {
        const txt = '💥 脆皮极限';
        ctx.font = `800 17px ${fontFamily}`;
        const pw = ctx.measureText(txt).width + 28;
        drawPill(ctx, {
          x: heroX + heroW - pw - 14,
          y: mutCursorY,
          text: txt,
          font: `800 17px ${fontFamily}`,
          bg: 'rgba(225, 29, 72, 0.88)',
          border: 'rgba(255, 214, 170, 0.7)',
          color: '#fff5f5',
          padX: 14,
          height: 30
        });
        mutCursorY += 38;
      }
      if (mut.darkFog) {
        const txt = '🌫 迷雾极暗';
        ctx.font = `800 17px ${fontFamily}`;
        const pw = ctx.measureText(txt).width + 28;
        drawPill(ctx, {
          x: heroX + heroW - pw - 14,
          y: mutCursorY,
          text: txt,
          font: `800 17px ${fontFamily}`,
          bg: 'rgba(109, 40, 217, 0.88)',
          border: 'rgba(196, 181, 253, 0.72)',
          color: '#eef2ff',
          padX: 14,
          height: 30
        });
      }
      ctx.restore();

      // 视窗金框
      roundRectPath(ctx, heroX, heroY, heroW, heroH, 22);
      ctx.strokeStyle = 'rgba(255, 222, 146, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 4. 星级 + 称号 + 玩家昵称
      const stars = Math.max(1, Math.min(3, Math.round(payload.stars || 1)));
      ctx.save();
      ctx.font = `900 56px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const starSpacing = 66;
      for (let i = 0; i < 3; i++) {
        const sx = W * 0.5 + (i - 1) * starSpacing;
        const lit = i < stars;
        if (lit) {
          ctx.shadowColor = 'rgba(255, 200, 46, 0.72)';
          ctx.shadowBlur = 18;
          ctx.fillStyle = '#ffe052';
        } else {
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(255, 240, 200, 0.18)';
        }
        ctx.fillText('★', sx, 474);
      }
      ctx.restore();

      const rankTitles = ['', '顺利送达！', '银牌配送员！', '传奇奶酪杂技大师！'];
      const rankTitle = payload.rankTitle || rankTitles[stars] || '顺利送达！';
      ctx.save();
      ctx.font = `900 40px ${fontFamily}`;
      ctx.fillStyle = '#fff9e6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rankTitle, W * 0.5, 534);

      const playerName = payload.playerName || '神秘快递鼠';
      ctx.font = `700 22px ${fontFamily}`;
      ctx.fillStyle = '#dfd0b8';
      ctx.fillText(`🐭 快递员：${playerName}`, W * 0.5, 578);
      ctx.restore();

      // 5. 核心三联数据卡
      const cardY = 612;
      const cardH = 136;
      const gap = 16;
      const cardW = (W - 84 - gap * 2) / 3;
      const foodIcon = isCastle ? '🍗' : '🍞';
      const foodLabel = payload.collectibleLabel || (isCastle ? '古堡珍馐' : '面包屑');
      const totalCrumbs = payload.totalCrumbs || 24;
      const maxInt = payload.maxIntegrity || (mut.fragile ? 1 : 3);
      const hitsText = typeof payload.totalHits === 'number'
        ? (payload.totalHits === 0 ? '全程 0 失误' : `失误 ${payload.totalHits} 次`)
        : '完美记录';

      const cards = [
        {
          label: '⏱ 通关用时',
          value: `${Number(payload.elapsed || 0).toFixed(1)}s`,
          sub: payload.rank ? `全服第 ${payload.rank} 名` : (payload.isPersonalBest ? '✨ 个人最佳' : '本局实测'),
          accent: '#ffe066'
        },
        {
          label: `${foodIcon} 收集${foodLabel}`,
          value: `${payload.crumbs || 0} / ${totalCrumbs}`,
          sub: (payload.crumbs || 0) >= totalCrumbs ? '全部吃光！' : '沿途补给',
          accent: '#93f5b8'
        },
        {
          label: '🧀 奶酪完整度',
          value: `${payload.integrity ?? maxInt} / ${maxInt}`,
          sub: mut.fragile ? `脆皮 · ${hitsText}` : hitsText,
          accent: '#ffb870'
        }
      ];

      cards.forEach((c, idx) => {
        const cx = 42 + idx * (cardW + gap);
        roundRectPath(ctx, cx, cardY, cardW, cardH, 18);
        ctx.fillStyle = 'rgba(255, 245, 224, 0.065)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 220, 148, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 18px ${fontFamily}`;
        ctx.fillStyle = '#cab99e';
        ctx.fillText(c.label, cx + cardW / 2, cardY + 31);

        ctx.font = `900 34px ${fontFamily}`;
        ctx.fillStyle = c.accent;
        ctx.fillText(c.value, cx + cardW / 2, cardY + 76);

        ctx.font = `600 16px ${fontFamily}`;
        ctx.fillStyle = '#dfd1bb';
        ctx.fillText(c.sub, cx + cardW / 2, cardY + 112);
        ctx.restore();
      });

      // 6. 战果高光条（约战/影子/排名/词条状态）
      const hiY = 768;
      const hiH = 74;
      roundRectPath(ctx, 42, hiY, W - 84, hiH, 16);
      ctx.fillStyle = hasMut ? 'rgba(190, 24, 93, 0.18)' : 'rgba(245, 179, 44, 0.12)';
      ctx.fill();
      ctx.strokeStyle = hasMut ? 'rgba(244, 114, 182, 0.42)' : 'rgba(255, 214, 125, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const highlightLine = payload.highlightText || (
        hasMut
          ? `🔥 ${mut.fragile && mut.darkFog ? '双词条地狱通关' : '极限试炼通关'}：${[mut.fragile ? '脆皮极限' : '', mut.darkFog ? '迷雾极暗' : ''].filter(Boolean).join(' + ')}`
          : (payload.rank
            ? `🏆 已同步全服实时榜 · 当前高居第 ${payload.rank} 名！`
            : '🧀 纯 3D 网页小游戏 · 手机电脑点开即玩 60 帧')
      );
      ctx.save();
      ctx.font = `700 21px ${fontFamily}`;
      ctx.fillStyle = '#fff1c9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(highlightLine.slice(0, 34), W * 0.5, hiY + hiH / 2 + 1);
      ctx.restore();

      // 7. 底部约战二维码名片区
      const footX = 42;
      const footY = 864;
      const footW = W - 84;
      const footH = 250;
      roundRectPath(ctx, footX, footY, footW, footH, 22);
      const footGrad = ctx.createLinearGradient(footX, footY, footX + footW, footY + footH);
      footGrad.addColorStop(0, 'rgba(255, 246, 224, 0.11)');
      footGrad.addColorStop(1, 'rgba(255, 222, 148, 0.06)');
      ctx.fillStyle = footGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 222, 148, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // 左侧白底二维码（白框 228px 保证 V1~V8 均有 4px+ 模块粒度与 ≥4 格安静区，微信压缩后仍秒识别）
      const qrBoxSize = 228;
      const qrBoxX = footX + 16;
      const qrBoxY = footY + (footH - qrBoxSize) / 2;
      roundRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 14);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      const qr = encodeQRMatrix(challengeUrl);
      const quiet = 3;
      const totalModules = qr.size + quiet * 2;
      const cell = Math.max(2, Math.floor(qrBoxSize / totalModules));
      const qrPixelW = cell * qr.size;
      const qrOriginX = qrBoxX + Math.floor((qrBoxSize - qrPixelW) / 2);
      const qrOriginY = qrBoxY + Math.floor((qrBoxSize - qrPixelW) / 2);
      ctx.fillStyle = '#111118';
      for (let r = 0; r < qr.size; r++) {
        for (let c = 0; c < qr.size; c++) {
          if (qr.matrix[r][c]) {
            ctx.fillRect(qrOriginX + c * cell, qrOriginY + r * cell, cell, cell);
          }
        }
      }

      // 右侧约战引导文案
      const textX = qrBoxX + qrBoxSize + 28;
      const textMaxW = footX + footW - textX - 24;
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      ctx.font = `900 28px ${fontFamily}`;
      ctx.fillStyle = '#ffe066';
      ctx.fillText('⚔️ 扫码接受我的约战', textX, footY + 34);

      const qrDesc = (!mut.fragile && payload.ghostClientId)
        ? '微信长按识别或相机扫码，自动进入同关卡并载入我的 3D 幽灵影子与你同场竞速！'
        : (hasMut
          ? '微信长按识别或相机扫码，自动开启同款极限词条，敢来打破我的通关用时吗？'
          : '微信长按识别或相机扫码，免费免下载直接开玩，来打破我的本关用时纪录！');
      ctx.font = `500 19px ${fontFamily}`;
      ctx.fillStyle = '#efe2ca';
      drawWrappedText(ctx, qrDesc, textX, footY + 82, textMaxW, 30, 3);

      // 短链接 + 日期
      const displayUrl = this.getShareBaseUrl().replace(/^https?:\/\//, '').replace(/\/$/, '');
      ctx.font = `600 16px ${fontFamily}`;
      ctx.fillStyle = '#b9a88e';
      ctx.fillText(displayUrl, textX, footY + 188);

      const now = new Date();
      const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
      ctx.font = `600 15px ${fontFamily}`;
      ctx.fillStyle = 'rgba(210, 195, 170, 0.72)';
      ctx.fillText(`战绩签发 · ${stamp}`, textX, footY + 214);
      ctx.restore();

      const dataUrl = canvas.toDataURL('image/png');
      return { canvas, dataUrl, challengeUrl, shareText };
    }

    /**
     * 复制文本到剪贴板（兼容现代 Clipboard API 与微信/iOS WebView textarea 回退）
     */
    async copyText(text) {
      const val = String(text || '');
      if (!val) return false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(val);
          return true;
        }
      } catch (_) {
        // fallback below
      }
      try {
        const ta = document.createElement('textarea');
        ta.value = val;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, val.length);
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return !!ok;
      } catch (_) {
        return false;
      }
    }

    /**
     * 保存/分享海报图片：移动端支持文件分享时唤起系统分享，否则自动触发 PNG 下载
     */
    async saveOrSharePoster(canvas, filename, shareText) {
      if (!canvas) return { ok: false, method: 'none' };
      const isWeChat = /MicroMessenger/i.test(navigator.userAgent || '');
      if (isWeChat) {
        return { ok: true, method: 'wechat_longpress' };
      }

      // 优先尝试移动端原生文件分享（iOS Safari / Android Chrome）
      try {
        if (navigator.share && navigator.canShare && typeof canvas.toBlob === 'function') {
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          if (blob) {
            const file = new File([blob], filename, { type: 'image/png' });
            if (navigator.canShare({ files: [file] })) {
              await navigator.share({
                title: '奶酪快递 · 战绩海报',
                text: shareText,
                files: [file]
              });
              return { ok: true, method: 'web_share' };
            }
          }
        }
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { ok: false, method: 'cancelled' };
        }
        // fall through to download
      }

      // 电脑端 / 通用浏览器：直接触发 PNG 下载
      try {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return { ok: true, method: 'download' };
      } catch (_) {
        return { ok: false, method: 'error' };
      }
    }
  };
})();
