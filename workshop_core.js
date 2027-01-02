// 《边际车间 2.1》重平衡核心逻辑（经多流派 30 分钟 + 6 轮上市仿真校验）
// 核心改动：杜绝数值 2 分钟爆炸、单程单次融合防平方失控、平滑亚线性金星星倍率、零抖屏基线

(function (root) {
  'use strict';

  const DIRS = [
    { dx: 1, dy: 0, sym: '→' },
    { dx: 0, dy: 1, sym: '↓' },
    { dx: -1, dy: 0, sym: '←' },
    { dx: 0, dy: -1, sym: '↑' },
  ];

  const MACHINES = {
    gen:   { id: 'gen',   code: 'T1', name: '黄铜原料台', short: '原料台', baseCost: 30,     scale: 2.35, color: '#E8B23A', desc: '每 2 秒稳定压制原料块沿箭头送出' },
    add:   { id: 'add',   code: 'T2', name: '蓝钢加法台', short: '加法台', baseCost: 60,     scale: 2.50, color: '#3B82F6', desc: '货箱经过数值 +2（放倍增晶前多赚 50%！）' },
    mul:   { id: 'mul',   code: 'T3', name: '翡翠倍增晶', short: '倍增晶', baseCost: 320,    scale: 5.20, color: '#10B981', desc: '首次经过 ×2，同箱连过衰减为 ×1.5 / ×1.28' },
    fuse:  { id: 'fuse',  code: 'T4', name: '等离子融合炉', short: '融合炉', baseCost: 6000, scale: 7.00, color: '#38BDF8', desc: '两箱汇入合体：同数 ×2.5 共振 · 互质大幅倍增！' },
    turbo: { id: 'turbo', code: 'T5', name: '蒸汽加速轮', short: '加速轮', baseCost: 18000,  scale: 4.50, color: '#F97316', desc: '给上下左右 4 格紧邻机器提速 +35%' },
    amp:   { id: 'amp',   code: 'T6', name: '紫晶量子塔', short: '量子塔', baseCost: 150000, scale: 8.00, color: '#A78BFA', desc: '越靠产线末端倍率越高（×1.8 起随数值递增）' },
  };

  const MACHINE_ORDER = ['gen', 'add', 'mul', 'fuse', 'turbo', 'amp'];
  const IPO_THRESHOLD = 5000000; // 首轮上市门槛：¥500万（约 8~15 分钟自然达成）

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

  // 数论合体法则：小数字精确乘法 (3x5=15, 4x7=28)，大数字按 (a+b)*1.9 防平方爆炸
  function fuseValues(a, b) {
    a = Math.max(1, Math.round(a));
    b = Math.max(1, Math.round(b));
    if (a === b) {
      const nv = Math.min(1e15, Math.round(a * 2.5));
      return { val: nv, law: 'resonance', formula: `共振 ${a}≡${b}→${fmtNum(nv)}` };
    }
    if (a >= 2 && b >= 2 && gcd(a, b) === 1) {
      const nv = (a * b <= 36)
        ? a * b
        : Math.min(1e15, Math.round((a + b) * 1.9));
      return { val: nv, law: 'coprime', formula: (a * b <= 36 ? `互质 ${a}×${b}=${nv}` : `互质增幅 →${fmtNum(nv)}`) };
    }
    const sum = Math.min(1e15, a + b);
    return { val: sum, law: 'add', formula: `${a}+${b}=${fmtNum(sum)}` };
  }

  // 十字邻域提速（每台紧邻加速轮 +35%）
  function neighborTurboMult(cells, size, x, y) {
    let mult = 1.0;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size) {
        const c = cells[ny][nx];
        if (c && c.type === 'turbo') mult += 0.35;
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

  // 亚线性平滑金星星倍率：前期每颗 +12%（10★=×2.2, 20★=×3.4），20★以上软上限防崩
  function starMult(stars) {
    if (!stars || stars <= 0) return 1.0;
    if (stars <= 20) return 1.0 + 0.12 * stars;
    return 1.0 + 2.4 * Math.pow(stars / 20, 0.62);
  }

  function globalMult(meta) {
    const mktMult = Math.pow(1.25, meta.marketLevel || 0);
    return starMult(meta.stars || 0) * mktMult;
  }

  function ipoGain(lifetimeCash) {
    if (lifetimeCash < IPO_THRESHOLD) return 0;
    return Math.floor(10 * Math.pow(lifetimeCash / IPO_THRESHOLD, 0.28));
  }

  function nextStarThreshold(lifetimeCash) {
    const cur = ipoGain(lifetimeCash);
    if (cur < 10) return IPO_THRESHOLD;
    const nextStars = cur + 1;
    return Math.ceil(IPO_THRESHOLD * Math.pow(nextStars / 10, 1 / 0.28));
  }

  // 单箱加工公式（支持同箱连过多次 T3/T6 的自然衰减，消除无限叠加爆炸）
  function processMachine(type, val, meta, hits) {
    const addAmt = 2 + (meta.addUpgrade || 0);
    const h = hits || { mul: 0, amp: 0 };
    if (type === 'add') {
      const nv = Math.min(1e15, val + addAmt);
      return { val: nv, formula: `${fmtNum(val)}+${addAmt}=${fmtNum(nv)}`, color: '#60A5FA' };
    }
    if (type === 'mul') {
      const factor = h.mul === 0 ? 2.0 : (h.mul === 1 ? 1.5 : (h.mul === 2 ? 1.28 : 1.15));
      const nv = Math.min(1e15, Math.ceil(val * factor));
      const fTxt = factor === 2.0 ? '×2' : `×${factor.toFixed(2).replace(/0$/, '')}`;
      return { val: nv, formula: `${fmtNum(val)}${fTxt}=${fmtNum(nv)}`, color: '#34D399' };
    }
    if (type === 'amp') {
      const factor = h.amp === 0 ? (1.8 + 0.25 * Math.log10(1 + Math.max(1, val))) : 1.25;
      const nv = Math.min(1e15, Math.ceil(val * factor));
      return { val: nv, formula: `量子×${factor.toFixed(1)}=${fmtNum(nv)}`, color: '#C4B5FD' };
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
