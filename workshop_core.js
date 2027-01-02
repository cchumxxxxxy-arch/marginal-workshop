// 《边际车间 2.2》极简零例外核心规则
// 每台机器效果固定且所见即所得：加法台 +2 · 倍增晶 ×1.4 · 量子塔 ×1.6 · 加速轮 +25% · 融合炉同数×1.25/互质×1.5

(function (root) {
  'use strict';

  const DIRS = [
    { dx: 1, dy: 0, sym: '→' },
    { dx: 0, dy: 1, sym: '↓' },
    { dx: -1, dy: 0, sym: '←' },
    { dx: 0, dy: -1, sym: '↑' },
  ];

  const MACHINES = {
    gen:   { id: 'gen',   code: 'T1', name: '黄铜原料台', short: '原料台', baseCost: 25,    scale: 2.50,  color: '#E8B23A', desc: '每 2 秒产 1 个初始货箱沿箭头送出' },
    add:   { id: 'add',   code: 'T2', name: '蓝钢加法台', short: '加法台', baseCost: 50,    scale: 2.70,  color: '#3B82F6', desc: '经过数字固定 +2（放倍增晶前更赚！）' },
    mul:   { id: 'mul',   code: 'T3', name: '翡翠倍增晶', short: '倍增晶', baseCost: 200,   scale: 6.50,  color: '#10B981', desc: '每次经过固定 ×1.4（向上取整）' },
    fuse:  { id: 'fuse',  code: 'T4', name: '等离子融合炉', short: '融合炉', baseCost: 2500, scale: 8.00,  color: '#38BDF8', desc: '两箱合体：相加，同数再 ×1.25，互质再 ×1.5' },
    turbo: { id: 'turbo', code: 'T5', name: '蒸汽加速轮', short: '加速轮', baseCost: 8000,  scale: 5.50,  color: '#F97316', desc: '上下左右 4 格紧邻机器提速 +25%' },
    amp:   { id: 'amp',   code: 'T6', name: '紫晶量子塔', short: '量子塔', baseCost: 50000, scale: 11.00, color: '#A78BFA', desc: '每次经过固定 ×1.6（向上取整）' },
  };

  const MACHINE_ORDER = ['gen', 'add', 'mul', 'fuse', 'turbo', 'amp'];
  const IPO_THRESHOLD = 1000000; // 首轮上市门槛 ¥100万，之后每轮 ×5

  function gcd(a, b) {
    a = Math.abs(Math.round(a));
    b = Math.abs(Math.round(b));
    while (b !== 0) { const t = a % b; a = b; b = t; }
    return a;
  }

  function fmtNum(val) {
    if (!isFinite(val)) return '∞';
    const x = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (x < 1000) return sign + (x < 10 && Math.abs(x - Math.round(x)) > 0.05 ? x.toFixed(1) : Math.floor(x).toString());
    if (x >= 1e16) {
      const e = Math.floor(Math.log10(x));
      return sign + (x / Math.pow(10, e)).toFixed(2) + 'e' + e;
    }
    const units = [[1e12, '兆'], [1e8, '亿'], [1e4, '万']];
    for (const [th, u] of units) {
      if (x >= th) return sign + (x / th).toFixed(2) + u;
    }
    return sign + Math.floor(x).toLocaleString('en-US');
  }

  function machineCost(type, ownedCount) {
    const m = MACHINES[type];
    return Math.floor(m.baseCost * Math.pow(m.scale, ownedCount));
  }

  // 极简合体规则：两数相加；相同再 ×1.25；互质(≥2)再 ×1.5
  function fuseValues(a, b) {
    a = Math.max(1, Math.round(a));
    b = Math.max(1, Math.round(b));
    const sum = a + b;
    if (a === b) {
      const nv = Math.min(1e15, Math.ceil(sum * 1.25));
      return { val: nv, law: 'resonance', formula: `共振 (${a}+${b})×1.25=${fmtNum(nv)}` };
    }
    if (a >= 2 && b >= 2 && gcd(a, b) === 1) {
      const nv = Math.min(1e15, Math.ceil(sum * 1.5));
      return { val: nv, law: 'coprime', formula: `互质 (${a}+${b})×1.5=${fmtNum(nv)}` };
    }
    const nv = Math.min(1e15, sum);
    return { val: nv, law: 'add', formula: `${a}+${b}=${fmtNum(nv)}` };
  }

  // 十字邻域提速（每台紧邻加速轮固定 +25%）
  function neighborTurboMult(cells, size, x, y) {
    let mult = 1.0;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size) {
        const c = cells[ny][nx];
        if (c && c.type === 'turbo') mult += 0.25;
      }
    }
    return mult;
  }

  function createStarterGrid(size) {
    const cells = Array.from({ length: size }, () => Array(size).fill(null));
    const midY = Math.floor(size / 2);
    cells[midY][size - 1] = { type: 'furnace', dir: 0 };
    cells[midY][1] = { type: 'gen', dir: 0 };
    cells[midY][2] = { type: 'add', dir: 0 };
    cells[midY][3] = { type: 'mul', dir: 0 };
    return cells;
  }

  function countType(cells, type) {
    let n = 0;
    for (const row of cells) {
      for (const c of row) {
        if (c && c.type === type) n++;
      }
    }
    return n;
  }

  function findSmartPlacement(cells, size, type) {
    const midY = Math.floor(size / 2);
    const fx = size - 1, fy = midY;
    let best = null;
    let bestScore = -1e9;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (cells[y][x] !== null) continue;
        let adj = 0;
        let toDir = 0;
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d].dx;
          const ny = y + DIRS[d].dy;
          if (nx >= 0 && ny >= 0 && nx < size && ny < size && cells[ny][nx]) {
            adj++;
            if (cells[ny][nx].type !== 'turbo' && cells[ny][nx].type !== 'gen') toDir = d;
          }
        }
        const distF = Math.abs(fx - x) + Math.abs(fy - y);
        const score = (type === 'turbo' ? adj * 5 : adj * 2) - distF * 0.6;
        if (score > bestScore) {
          bestScore = score;
          let dir = toDir;
          if (adj === 0) {
            dir = Math.abs(fx - x) >= Math.abs(fy - y) ? (fx > x ? 0 : 2) : (fy > y ? 1 : 3);
          }
          best = { x, y, dir };
        }
      }
    }
    return best;
  }

  // 极简金星星倍率：每颗金星星永久 +10% 收益！
  function starMult(stars) {
    return 1.0 + 0.10 * Math.max(0, stars || 0);
  }

  function globalMult(meta) {
    const mktMult = Math.pow(1.15, meta.marketLevel || 0);
    return starMult(meta.stars || 0) * mktMult;
  }

  function ipoThreshold(ipoCount) {
    return IPO_THRESHOLD * Math.pow(5, Math.max(0, ipoCount || 0));
  }

  function ipoGain(lifetimeCash, ipoCount) {
    const th = ipoThreshold(ipoCount);
    if (lifetimeCash < th) return 0;
    return Math.floor(10 * Math.pow(lifetimeCash / th, 0.25));
  }

  function nextStarThreshold(lifetimeCash, ipoCount) {
    const th = ipoThreshold(ipoCount);
    const cur = ipoGain(lifetimeCash, ipoCount);
    if (cur < 10) return th;
    return Math.ceil(th * Math.pow((cur + 1) / 10, 4));
  }

  // 极简单箱加工：零例外、无衰减，徽章写多少就乘多少！
  function processMachine(type, val, meta) {
    const addAmt = 2 + (meta.addUpgrade || 0);
    if (type === 'add') {
      const nv = Math.min(1e15, val + addAmt);
      return { val: nv, formula: `${fmtNum(val)}+${addAmt}=${fmtNum(nv)}`, color: '#60A5FA' };
    }
    if (type === 'mul') {
      const nv = Math.min(1e15, Math.ceil(val * 1.4));
      return { val: nv, formula: `${fmtNum(val)}×1.4=${fmtNum(nv)}`, color: '#34D399' };
    }
    if (type === 'amp') {
      const nv = Math.min(1e15, Math.ceil(val * 1.6));
      return { val: nv, formula: `${fmtNum(val)}×1.6=${fmtNum(nv)}`, color: '#C4B5FD' };
    }
    return { val, formula: '', color: '#FDE08D' };
  }

  const api = {
    DIRS,
    MACHINES,
    MACHINE_ORDER,
    IPO_THRESHOLD,
    gcd,
    fmtNum,
    machineCost,
    fuseValues,
    neighborTurboMult,
    createStarterGrid,
    countType,
    findSmartPlacement,
    starMult,
    globalMult,
    ipoThreshold,
    ipoGain,
    nextStarThreshold,
    processMachine,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.WorkshopCore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
