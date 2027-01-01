// 《边际车间 2.0》(Marginal Workshop) 核心逻辑模块
// 原则（ponytail + gamedev-puzzle）：极简操作（点转方向 + 拖换位置 + 一键购买），背后藏着非交换律、数论互质合体、十字加速邻域与无死锁防环流

(function (root) {
  'use strict';

  const DIRS = [
    { dx: 1, dy: 0, sym: '→' }, // 0: right
    { dx: 0, dy: 1, sym: '↓' }, // 1: down
    { dx: -1, dy: 0, sym: '←' }, // 2: left
    { dx: 0, dy: -1, sym: '↑' }, // 3: up
  ];

  const MACHINES = {
    gen:   { id: 'gen',   code: 'T1', name: '原料台', short: '产料', baseCost: 20,   scale: 1.55, color: '#E8B23A', desc: '定时生产原料块送往箭头方向' },
    add:   { id: 'add',   code: 'T2', name: '加法线', short: '+2',   baseCost: 35,   scale: 1.65, color: '#3B82F6', desc: '货箱经过数值 +2（先加后乘更赚！）' },
    mul:   { id: 'mul',   code: 'T3', name: '倍增臂', short: '×2',   baseCost: 95,   scale: 1.85, color: '#10B981', desc: '货箱经过数值翻倍 ×2' },
    fuse:  { id: 'fuse',  code: 'T4', name: '融合炉', short: '合体', baseCost: 260,  scale: 2.05, color: '#38BDF8', desc: '两箱汇入合体：同数×3共振 · 互质直接相乘！' },
    turbo: { id: 'turbo', code: 'T5', name: '加速环', short: '加速', baseCost: 420,  scale: 2.10, color: '#F97316', desc: '给上下左右 4 格紧邻机器提速 +55%' },
    amp:   { id: 'amp',   code: 'T6', name: '量子塔', short: '升幂', baseCost: 1800, scale: 2.40, color: '#A78BFA', desc: '货箱经过直接按幂次暴涨 val^1.32！' },
  };

  const MACHINE_ORDER = ['gen', 'add', 'mul', 'fuse', 'turbo', 'amp'];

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
    if (x < 1000) return sign + (x < 10 && x % 1 !== 0 ? x.toFixed(1) : Math.floor(x).toString());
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

  // 数论合体法则（T4 融合炉）
  function fuseValues(a, b) {
    a = Math.max(1, Math.round(a));
    b = Math.max(1, Math.round(b));
    if (a === b) {
      return { val: Math.min(1e15, a * 3), law: 'resonance', formula: `共振 ${a}≡${b}→${fmtNum(a * 3)}` };
    }
    if (a >= 2 && b >= 2 && gcd(a, b) === 1) {
      const prod = Math.min(1e15, a * b);
      return { val: prod, law: 'coprime', formula: `互质 ${a}×${b}=${fmtNum(prod)}` };
    }
    const sum = Math.min(1e15, a + b);
    return { val: sum, law: 'add', formula: `${a}+${b}=${fmtNum(sum)}` };
  }

  // 计算某格受到上下左右紧邻 T5 加速环的倍率（十字邻域空间优化！）
  function neighborTurboMult(cells, size, x, y) {
    let mult = 1.0;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size) {
        const c = cells[ny][nx];
        if (c && c.type === 'turbo') mult += 0.55;
      }
    }
    return mult;
  }

  // 开局预设一条正在运转的微型示范线：玩家打开第一秒就能看见 [1] → +2 → ×2 → 炉 (+¥6)！
  // 玩家只要把 T2(+2) 和 T3(×2) 拖着互换位置，立刻亲眼看见收入从 ¥6 变成 ¥4（非交换律直观秒懂！）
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

  // 找一个最顺手的空位自动放置新买的机器（尽量靠近现有产线，且默认朝向最近邻机或出货炉）
  function findSmartPlacement(cells, size, type) {
    const midY = Math.floor(size / 2);
    const fx = size - 1, fy = midY;
    let best = null;
    let bestScore = -1e9;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (cells[y][x] !== null) continue;
        // 统计邻接已有机器数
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
          // 默认朝向炉子所在方向或邻接加工台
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

  function globalMult(meta) {
    const stars = meta.stars || 0;
    const starMult = stars > 0 ? Math.pow(1 + stars, 1.35) : 1.0;
    const mktMult = Math.pow(1.45, meta.marketLevel || 0);
    return starMult * mktMult;
  }

  function ipoGain(lifetimeCash) {
    if (lifetimeCash < 25000) return 0;
    return Math.floor(5 * Math.pow(lifetimeCash / 25000, 0.35));
  }

  // 加工单个货箱经过某台机器后的数值变化（纯函数，便于自测）
  function processMachine(type, val, meta) {
    const addAmt = 2 + (meta.addUpgrade || 0);
    if (type === 'add') {
      const nv = Math.min(1e15, val + addAmt);
      return { val: nv, formula: `${fmtNum(val)}+${addAmt}=${fmtNum(nv)}`, color: '#60A5FA' };
    }
    if (type === 'mul') {
      const nv = Math.min(1e15, val * 2);
      return { val: nv, formula: `${fmtNum(val)}×2=${fmtNum(nv)}`, color: '#34D399' };
    }
    if (type === 'amp') {
      const nv = Math.min(1e15, Math.ceil(Math.pow(val, 1.32)));
      return { val: nv, formula: `${fmtNum(val)}^1.32=${fmtNum(nv)}`, color: '#C4B5FD' };
    }
    return { val, formula: '', color: '#FDE08D' };
  }

  const api = {
    DIRS,
    MACHINES,
    MACHINE_ORDER,
    gcd,
    fmtNum,
    machineCost,
    fuseValues,
    neighborTurboMult,
    createStarterGrid,
    countType,
    findSmartPlacement,
    globalMult,
    ipoGain,
    processMachine,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.WorkshopCore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
