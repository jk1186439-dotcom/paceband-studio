'use strict';
const C = require('./core.js');
let n = 0;
function ok(cond, msg) { n++; if (!cond) { console.error('FAIL:', msg); process.exit(1); } }
function near(a, b, eps, msg) { ok(Math.abs(a - b) <= (eps || 0.01), `${msg}: ${a} vs ${b}`); }

// parse / format
ok(C.parseTime('3:59:59') === 14399, 'parse h:mm:ss');
ok(C.parseTime('59:59') === 3599, 'parse mm:ss');
ok(C.parseTime('3：59：59') === 14399, 'fullwidth colon');
ok(C.parseTime('abc') === null && C.parseTime('') === null && C.parseTime('1:99') === null, 'invalid rejected');
ok(C.parseTime('1:2:3:4') === null, 'too many parts');
ok(C.fmtTime(14399, true) === '3:59:59', 'fmt h');
ok(C.fmtTime(3599) === '59:59', 'fmt m');
ok(C.fmtPace(341.29) === '5\'41"', 'pace fmt 4h marathon');
ok(C.fmtSigned(-90) === '-1:30' && C.fmtSigned(90) === '+1:30', 'signed');

// even plan: 4h marathon
let p = C.buildPlan({ distanceKm: 42.195, goalSec: 14400, strategy: 'even' });
near(p.avgPace, 14400 / 42.195, 0.001, 'avg pace');
near(p.splits[p.splits.length - 1].cumSec, 14400, 0.01, 'final cum = goal');
ok(p.splits.length === 43, '42 whole + partial');
ok(p.splits[42].partial && Math.abs(p.splits[42].km - 42.195) < 1e-9, 'partial last');
for (let i = 1; i < p.splits.length; i++) ok(p.splits[i].cumSec > p.splits[i - 1].cumSec, 'monotonic cum');
near(p.cumAt(21.0975), 7200, 1, 'half at half time even');

// negative split: second half faster, total preserved
p = C.buildPlan({ distanceKm: 42.195, goalSec: 14400, strategy: 'negative', splitPct: 2 });
ok(p.p2 < p.p1, 'negative p2<p1');
near(p.p2, p.p1 * 0.98, 0.001, 'negative ratio');
near(p.cumAt(42.195), 14400, 0.01, 'negative total');
ok(p.cumAt(21.0975) > 7200, 'negative first half slower than half time');
p = C.buildPlan({ distanceKm: 42.195, goalSec: 14400, strategy: 'positive', splitPct: 3 });
ok(p.p2 > p.p1 && p.cumAt(21.0975) < 7200, 'positive split');

// crowd + stops counted inside goal, moving pace faster
p = C.buildPlan({ distanceKm: 42.195, goalSec: 14400, strategy: 'even', crowdSec: 45, aidEveryKm: 5, stopSec: 20, startDelaySec: 120 });
ok(p.stops.length === 8, 'aid stops at 5..40');
ok(p.stopTotal === 160, 'stop total');
near(p.moving, 14400 - 160 - 45, 0.01, 'moving time');
ok(p.movingPace < p.avgPace, 'moving pace faster than avg');
ok(p.gunSec === 14520, 'gun time');
ok(p.splits[0].splitSec > p.splits[1].splitSec + 40, 'crowd in first km');
near(p.splits[p.splits.length - 1].cumSec, 14400, 0.01, 'total preserved with stops');

// checkpoints sorted, include half + finish
ok(p.checkpoints[p.checkpoints.length - 1].finish, 'finish checkpoint');
ok(p.checkpoints.some(c => c.half), 'half checkpoint');
for (let i = 1; i < p.checkpoints.length; i++) ok(p.checkpoints[i].km > p.checkpoints[i - 1].km, 'cp sorted');

// fuel: 4h, 60g/h, 25g gel, first at 40min -> interval 25min, gels at 40,65,...,215? <230
p = C.buildPlan({ distanceKm: 42.195, goalSec: 14400, strategy: 'even' });
let f = C.fuelPlan(p, { carbPerHour: 60, gelCarb: 25, firstGelMin: 40, caffeine: true });
const gels = f.items.filter(i => i.type === 'gel');
ok(gels.length === 8, 'gel count 40..215 step25 = 8, got ' + gels.length);
ok(gels[0].atSec === 2400 && gels[1].atSec === 3900, 'gel spacing 25min');
ok(f.carry === 9 && f.totalCarb === 200, 'carry + carb');
ok(f.items.some(i => i.type === 'caffeine' && i.atSec === 10800), 'caffeine at goal-60min');
for (const g of gels) { ok(g.atKm > 0 && g.atKm < 42.195, 'gel km in range'); }
ok(C.fuelPlan(p, { carbPerHour: 0 }).gels === 0, 'no carb no gels');
const p5k = C.buildPlan({ distanceKm: 5, goalSec: 1500, strategy: 'even' });
ok(C.fuelPlan(p5k, { carbPerHour: 60 }).gels === 0, 'short race no gels');
near(C.kmAtTime(p, 7200), 21.1, 0.15, 'kmAtTime half');

// live check
p = C.buildPlan({ distanceKm: 42.195, goalSec: 14400, strategy: 'even' });
let r = C.liveCheck(p, 21.0975, 7000);
ok(r.verdict === 'ahead' && r.diff < 0, 'ahead verdict');
near(r.requiredPace, (14400 - 7000) / 21.0975, 0.01, 'required pace');
r = C.liveCheck(p, 30, 2 * 3600 + 52 * 60);
ok(r.diff > 0, 'behind at 30k sample');
ok(['ontrack', 'push', 'hard', 'revise'].includes(r.verdict), 'behind verdict class');
r = C.liveCheck(p, 40, 14300);
ok(r.verdict === 'revise' || r.verdict === 'hard', 'hopeless verdict');
ok(r.projected > 14400, 'projection behind');
r = C.liveCheck(p, 42, 14500);
ok(r.verdict === 'over', 'over verdict');

// cutoffs
const cuts = C.cutoffCheck(p, [{ km: 21.1, clockSec: 10800 }, { km: 42.195, clockSec: 21600 }, { km: 99, clockSec: 1 }, null]);
ok(cuts.length === 2, 'invalid cutoffs filtered');
ok(cuts[0].margin > 3000 && cuts[1].margin === 7200, 'cutoff margins');

// heat
ok(C.heatAdjust(10).hi === 0, 'cool no adjust');
ok(C.heatAdjust(25).lo === 3 && C.heatAdjust(25).hi === 5, '25C range');
ok(C.heatAdjust(30).hi > C.heatAdjust(20).hi, 'hotter slower');
ok(C.heatAdjust(99).hi === 15, 'clamped');

// plan B + csv + summary
ok(C.planBGoal(14400, 3) === 14832, 'plan B +3%');
const csv = C.splitsCsv(p, f);
ok(csv.split('\n').length === 44, 'csv rows header+43');
ok(csv.startsWith('km,split,cumulative'), 'csv header');
const sum = C.summaryText(p, f, '测试赛');
ok(sum.includes('42.195km') && sum.includes('能量胶 8 支'), 'summary content');

// fuzz: random plans preserve total + monotonic
let seed = 42;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = 0; i < 400; i++) {
  const dist = 3 + rnd() * 80;
  const goal = 900 + rnd() * 30000;
  const plan = C.buildPlan({
    distanceKm: dist, goalSec: goal,
    strategy: ['even', 'negative', 'positive'][i % 3],
    splitPct: rnd() * 10, crowdSec: rnd() * 300,
    aidEveryKm: rnd() < 0.5 ? 0 : 2 + rnd() * 8, stopSec: rnd() * 60,
    startDelaySec: rnd() * 600
  });
  near(plan.splits[plan.splits.length - 1].cumSec, plan.goal, 0.5, 'fuzz total');
  for (let j = 1; j < plan.splits.length; j++) {
    ok(plan.splits[j].cumSec > plan.splits[j - 1].cumSec, 'fuzz monotonic');
    ok(plan.splits[j].splitSec > 0, 'fuzz positive split');
  }
  const fu = C.fuelPlan(plan, { carbPerHour: rnd() * 90, gelCarb: 20 + rnd() * 15, firstGelMin: rnd() * 60, caffeine: rnd() < 0.5 });
  for (let j = 1; j < fu.items.length; j++) ok(fu.items[j].atSec >= fu.items[j - 1].atSec, 'fuzz fuel sorted');
  for (const it of fu.items) ok(it.atKm >= 0 && it.atKm <= plan.distance + 0.1, 'fuzz fuel km');
}
// extremes clamped, no NaN
const ex = C.buildPlan({ distanceKm: -5, goalSec: 10, strategy: 'bogus', splitPct: 999 });
ok(Number.isFinite(ex.avgPace) && ex.distance >= 1, 'clamps');

console.log(`ALL ${n} ASSERTIONS PASSED`);
