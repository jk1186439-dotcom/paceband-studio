'use strict';
/* 逐公里 PaceBand core — pure functions, no DOM. Works in browser + Node. */
(function (root) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

  function parseTime(str) {
    if (typeof str === 'number') return Math.max(0, Math.round(str));
    const s = String(str || '').trim();
    if (!s) return null;
    const parts = s.split(/[:：]/).map(p => p.trim());
    if (parts.length < 2 || parts.length > 3) return null;
    if (parts.some(p => !/^\d{1,3}$/.test(p))) return null;
    const nums = parts.map(Number);
    if (nums.some(n => n > 599)) return null;
    if (nums.length === 3) {
      if (nums[1] > 59 || nums[2] > 59) return null;
      return nums[0] * 3600 + nums[1] * 60 + nums[2];
    }
    if (nums[1] > 59) return null;
    return nums[0] * 60 + nums[1];
  }

  function fmtTime(sec, forceHours) {
    sec = Math.max(0, Math.round(num(sec, 0)));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return (h > 0 || forceHours) ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
  }
  function fmtPace(secPerKm) {
    if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '—';
    const t = Math.round(secPerKm);
    return `${Math.floor(t / 60)}'${String(t % 60).padStart(2, '0')}"`;
  }
  function fmtSigned(sec) {
    const a = Math.abs(Math.round(sec));
    return (sec < 0 ? '-' : '+') + fmtTime(a);
  }

  /* Build a split plan.
     opts: distanceKm, goalSec (chip time incl. stops+crowd), strategy
     'even'|'negative'|'positive', splitPct (2nd-half pace delta %, signed
     magnitude), crowdSec (extra seconds lost in first km), aidEveryKm
     (0=none), stopSec per aid station, startDelaySec (gun-chip). */
  function buildPlan(opts) {
    const o = opts || {};
    const distance = clamp(num(o.distanceKm, 42.195), 1, 200);
    const goal = clamp(num(o.goalSec, 14400), 300, 86400);
    const strategy = ['even', 'negative', 'positive'].includes(o.strategy) ? o.strategy : 'even';
    const splitPct = strategy === 'even' ? 0 : clamp(Math.abs(num(o.splitPct, 2)), 0, 15);
    const crowd = clamp(num(o.crowdSec, 0), 0, 600);
    const aidEvery = clamp(num(o.aidEveryKm, 0), 0, 50);
    const stopSec = clamp(num(o.stopSec, 0), 0, 600);
    const startDelay = clamp(num(o.startDelaySec, 0), 0, 3600);

    const stops = [];
    if (aidEvery > 0 && stopSec > 0) {
      for (let km = aidEvery; km < distance - 0.001; km += aidEvery) {
        stops.push({ atKm: Math.round(km * 1000) / 1000, sec: stopSec });
      }
    }
    const stopTotal = stops.reduce((a, s) => a + s.sec, 0);
    const moving = Math.max(60, goal - stopTotal - crowd);
    const half = distance / 2;
    // p2 = p1 * (1 + d); moving = p1*half + p2*half
    const d = strategy === 'negative' ? -splitPct / 100
      : strategy === 'positive' ? splitPct / 100 : 0;
    const p1 = moving / (half * (2 + d));
    const p2 = p1 * (1 + d);

    const paceAt = km => (km <= half ? p1 : p2);
    // cumulative moving seconds at distance x (excluding crowd/stops)
    function movingAt(x) {
      x = clamp(x, 0, distance);
      return x <= half ? p1 * x : p1 * half + p2 * (x - half);
    }
    function cumAt(x) {
      let t = movingAt(x) + (x > 0 ? crowd : 0);
      for (const s of stops) if (s.atKm <= x + 1e-9) t += s.sec;
      return t;
    }

    const splits = [];
    const wholeKm = Math.floor(distance);
    let prevCum = 0;
    for (let km = 1; km <= wholeKm; km++) {
      const cum = cumAt(km);
      splits.push({ km, splitSec: cum - prevCum, cumSec: cum, paceSec: paceAt(km - 0.5) });
      prevCum = cum;
    }
    if (distance - wholeKm > 0.001) {
      const cum = cumAt(distance);
      splits.push({ km: distance, splitSec: cum - prevCum, cumSec: cum, paceSec: paceAt(distance - 0.01), partial: true });
    }
    // fix rounding drift so final cumulative equals goal exactly
    const drift = goal - splits[splits.length - 1].cumSec;
    if (Math.abs(drift) > 0.001) {
      splits[splits.length - 1].cumSec += drift;
      splits[splits.length - 1].splitSec += drift;
    }

    const checkpoints = [];
    for (let km = 5; km < distance - 0.001; km += 5) checkpoints.push({ km, cumSec: cumAt(km) });
    checkpoints.push({ km: Math.round(half * 100) / 100, cumSec: cumAt(half), half: true });
    checkpoints.push({ km: distance, cumSec: goal, finish: true });
    checkpoints.sort((a, b) => a.km - b.km);

    return {
      distance, goal, strategy, splitPct, crowd, aidEvery, stopSec, startDelay,
      stops, stopTotal, moving, p1, p2, avgPace: goal / distance,
      movingPace: moving / distance, gunSec: goal + startDelay,
      splits, checkpoints, cumAt, movingAt
    };
  }

  /* Fuel schedule. Gel times from firstGelMin, spacing derived from
     carb target: interval = gelCarb / carbPerHour hours. km estimated
     from plan cumulative (inverse approx via avg pace incl stops). */
  function fuelPlan(plan, opts) {
    const o = opts || {};
    const carbPerHour = clamp(num(o.carbPerHour, 60), 0, 120);
    const gelCarb = clamp(num(o.gelCarb, 25), 5, 60);
    const firstGelMin = clamp(num(o.firstGelMin, 40), 0, 240);
    const caffeineMin = o.caffeine ? clamp(num(o.caffeineMin, Math.max(0, plan.goal / 60 - 60)), 0, 600) : null;
    const items = [];
    if (carbPerHour > 0 && plan.goal > 1800) {
      const intervalSec = gelCarb / carbPerHour * 3600;
      let t = firstGelMin * 60, n = 0;
      while (t < plan.goal - 600 && n < 40) {
        n++;
        items.push({ type: 'gel', n, atSec: Math.round(t), atKm: kmAtTime(plan, t), carb: gelCarb });
        t += intervalSec;
      }
    }
    if (caffeineMin !== null && caffeineMin * 60 < plan.goal - 300) {
      items.push({ type: 'caffeine', atSec: Math.round(caffeineMin * 60), atKm: kmAtTime(plan, caffeineMin * 60) });
    }
    items.sort((a, b) => a.atSec - b.atSec);
    const gels = items.filter(i => i.type === 'gel').length;
    return {
      items, gels, carry: gels + (gels > 0 ? 1 : 0),
      totalCarb: gels * gelCarb,
      actualCarbPerHour: plan.goal > 0 ? gels * gelCarb / (plan.goal / 3600) : 0,
      carbPerHour, gelCarb, firstGelMin
    };
  }
  function kmAtTime(plan, sec) {
    // binary search on cumAt
    let lo = 0, hi = plan.distance;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (plan.cumAt(mid) < sec) lo = mid; else hi = mid;
    }
    return Math.round(((lo + hi) / 2) * 10) / 10;
  }

  /* Mid-race check: at atKm with elapsed chip seconds. */
  function liveCheck(plan, atKm, elapsedSec) {
    const km = clamp(num(atKm, 0), 0.1, plan.distance - 0.01);
    const elapsed = clamp(num(elapsedSec, 0), 1, 86400);
    const planned = plan.cumAt(km);
    const diff = elapsed - planned; // + behind
    const remainKm = plan.distance - km;
    const remainSec = plan.goal - elapsed;
    const requiredPace = remainSec / remainKm;
    const currentAvgPace = elapsed / km;
    const projected = elapsed + currentAvgPace * remainKm;
    const ratio = requiredPace / plan.movingPace;
    let verdict;
    if (remainSec <= 0) verdict = 'over';
    else if (diff <= 0) verdict = 'ahead';
    else if (ratio >= 0.97) verdict = 'ontrack';
    else if (ratio >= 0.93) verdict = 'push';
    else if (ratio >= 0.88) verdict = 'hard';
    else verdict = 'revise';
    return { km, elapsed, planned, diff, remainKm, remainSec, requiredPace, currentAvgPace, projected, verdict };
  }

  function cutoffCheck(plan, cutoffs) {
    return (cutoffs || [])
      .filter(c => c && num(c.km, 0) > 0 && num(c.km, 0) <= plan.distance && num(c.clockSec, 0) > 0)
      .map(c => {
        const planned = plan.cumAt(num(c.km, 0));
        return { km: num(c.km, 0), clockSec: num(c.clockSec, 0), planned, margin: num(c.clockSec, 0) - planned };
      })
      .sort((a, b) => a.km - b.km);
  }

  /* Heat slowdown estimate range (%). Experience-based, labelled estimate. */
  function heatAdjust(tempC) {
    const t = clamp(num(tempC, 15), -10, 45);
    const table = [[10, 0, 0], [15, 0, 1], [20, 1, 2], [25, 3, 5], [30, 6, 9], [35, 10, 15]];
    if (t <= table[0][0]) return { lo: 0, hi: 0, tempC: t };
    for (let i = 1; i < table.length; i++) {
      if (t <= table[i][0]) {
        const [t0, l0, h0] = table[i - 1], [t1, l1, h1] = table[i];
        const f = (t - t0) / (t1 - t0);
        return { lo: Math.round((l0 + (l1 - l0) * f) * 10) / 10, hi: Math.round((h0 + (h1 - h0) * f) * 10) / 10, tempC: t };
      }
    }
    return { lo: 10, hi: 15, tempC: t };
  }

  function planBGoal(goalSec, pct) {
    return Math.round(goalSec * (1 + clamp(num(pct, 3), 0, 30) / 100));
  }

  function splitsCsv(plan, fuel) {
    const gelKm = new Set((fuel ? fuel.items : []).filter(i => i.type === 'gel').map(i => Math.round(i.atKm)));
    const rows = [['km', 'split', 'cumulative', 'pace_per_km', 'note']];
    for (const s of plan.splits) {
      rows.push([s.km, fmtTime(s.splitSec), fmtTime(s.cumSec, true), fmtPace(s.paceSec),
        gelKm.has(Math.round(s.km)) ? 'gel' : '']);
    }
    return rows.map(r => r.join(',')).join('\n');
  }

  function summaryText(plan, fuel, name) {
    const lines = [
      `【逐公里 PaceBand】${name || '比赛计划'}`,
      `距离 ${plan.distance}km · 目标(芯片) ${fmtTime(plan.goal, true)} · 平均配速 ${fmtPace(plan.avgPace)}/km`,
      `策略 ${plan.strategy === 'negative' ? '负分段' : plan.strategy === 'positive' ? '正分段' : '匀速'}`
        + (plan.splitPct ? ` ${plan.splitPct}%` : '')
        + ` · 前半 ${fmtPace(plan.p1)}/km 后半 ${fmtPace(plan.p2)}/km`,
    ];
    if (plan.crowd) lines.push(`起跑拥堵预留 ${plan.crowd} 秒（计入第1公里）`);
    if (plan.stopTotal) lines.push(`补给站停顿 ${plan.stops.length} 次共 ${plan.stopTotal} 秒（已计入总时间）`);
    if (plan.startDelay) lines.push(`大会计时约 ${fmtTime(plan.gunSec, true)}（含出发延迟 ${plan.startDelay} 秒）`);
    lines.push('检查点：' + plan.checkpoints.map(c => `${c.km}km ${fmtTime(c.cumSec, true)}`).join(' · '));
    if (fuel && fuel.gels) lines.push(`能量胶 ${fuel.gels} 支（带 ${fuel.carry} 支含备用）· 碳水约 ${fuel.totalCarb}g`);
    return lines.join('\n');
  }

  const api = { clamp, parseTime, fmtTime, fmtPace, fmtSigned, buildPlan, fuelPlan, kmAtTime, liveCheck, cutoffCheck, heatAdjust, planBGoal, splitsCsv, summaryText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PaceCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
