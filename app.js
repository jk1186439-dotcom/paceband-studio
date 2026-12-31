'use strict';
const C = window.PaceCore;
const $ = id => document.getElementById(id);
const KEY = 'paceband-v1';
const FIELDS = ['raceName','distInput','goalInput','delayInput','strategySel','splitInput','crowdInput',
  'aidInput','stopInput','tempInput','carbInput','gelInput','firstGelInput','liveKm','liveTime','planBPct'];
let plan = null, fuel = null;

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}
function esc(s) { return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

function readInputs() {
  return {
    name: $('raceName').value.trim(),
    distanceKm: parseFloat($('distInput').value) || 42.195,
    goalSec: C.parseTime($('goalInput').value) || 14400,
    startDelaySec: parseFloat($('delayInput').value) || 0,
    strategy: $('strategySel').value,
    splitPct: parseFloat($('splitInput').value) || 0,
    crowdSec: parseFloat($('crowdInput').value) || 0,
    aidEveryKm: parseFloat($('aidInput').value) || 0,
    stopSec: parseFloat($('stopInput').value) || 0,
    tempC: parseFloat($('tempInput').value),
    carbPerHour: parseFloat($('carbInput').value) || 0,
    gelCarb: parseFloat($('gelInput').value) || 25,
    firstGelMin: parseFloat($('firstGelInput').value) || 0,
    caffeine: $('caffeineInput').checked,
    planBPct: parseFloat($('planBPct').value) || 0
  };
}

function bandHtml(label, p, f) {
  const gelKm = new Map(f.items.filter(i => i.type === 'gel').map(i => [Math.round(i.atKm), i.n]));
  const rows = p.checkpoints.map(c =>
    `<tr><td>${c.km}km${c.half ? ' 半程' : ''}${c.finish ? ' 终点' : ''}</td><td>${C.fmtTime(c.cumSec, true)}</td></tr>`).join('');
  const gels = f.items.map(i => i.type === 'gel'
    ? `胶${i.n} @${i.atKm}km` : `咖啡因 @${i.atKm}km`).join(' · ');
  return `<div class="band"><h4>${esc(label)} · ${p.distance}km 目标 ${C.fmtTime(p.goal, true)} · 均速 ${C.fmtPace(p.avgPace)}/km</h4>
    <table><tbody>${rows}</tbody></table>
    ${gels ? `<div style="margin-top:6px;font-size:12px">${esc(gels)}</div>` : ''}</div>`;
}

function render() {
  const inp = readInputs();
  plan = C.buildPlan(inp);
  fuel = C.fuelPlan(plan, inp);
  const heat = C.heatAdjust(inp.tempC);

  $('heroStats').innerHTML = [
    [C.fmtTime(plan.goal, true), '目标（芯片）'],
    [C.fmtPace(plan.avgPace) + '/km', '平均配速'],
    [C.fmtPace(plan.p1) + ' → ' + C.fmtPace(plan.p2), '前半 → 后半移动配速'],
    [fuel.gels ? `带 ${fuel.carry} 支胶` : '不带胶', fuel.gels ? `吃 ${fuel.gels} 支 + 备用1` : '碳水目标为0或距离短'],
    [C.fmtTime(plan.gunSec, true), '大会计时（含出发延迟）']
  ].map(([b, i]) => `<div class="stat"><b>${b}</b><i>${i}</i></div>`).join('');

  $('heatHint').textContent = heat.hi > 0
    ? `气温 ${heat.tempC}°C：经验估算可能慢 ${heat.lo}%–${heat.hi}%，即目标放宽到约 ${C.fmtTime(plan.goal * (1 + heat.lo / 100), true)}–${C.fmtTime(plan.goal * (1 + heat.hi / 100), true)} 更稳妥（估算，非医疗建议）。`
    : `气温 ${heat.tempC}°C：对成绩影响较小，按计划跑。`;

  $('fuelOut').innerHTML = fuel.items.length
    ? `<div class="fuel-list">${fuel.items.map(i => `<div class="fuel-item">
        <span>${i.type === 'gel' ? `<span class="tag">胶 ${i.n}</span>` : '<span class="tag caf">咖啡因</span>'}
        约 ${i.atKm} km 处</span><span>比赛 ${C.fmtTime(i.atSec, true)}${i.carb ? ` · 碳水 ${i.carb}g` : ''}</span></div>`).join('')}</div>
       <p class="hint">共吃 ${fuel.gels} 支，带 ${fuel.carry} 支（含1支备用）；总碳水约 ${fuel.totalCarb}g，实际约 ${fuel.actualCarbPerHour.toFixed(0)}g/小时。先在长距离训练里试过再上赛道。</p>`
    : '<p class="hint">当前设置不需要能量胶（碳水目标为0，或总时长不足30分钟）。</p>';

  $('checkpoints').innerHTML = plan.checkpoints.map(c =>
    `<span class="cp${c.finish ? ' finish' : ''}">${c.km}km${c.half ? ' 半程' : ''} <b>${C.fmtTime(c.cumSec, true)}</b></span>`).join('');

  const paces = plan.splits.map(s => s.paceSec);
  const lo = Math.min(...paces), hi = Math.max(...paces);
  $('paceChart').innerHTML = plan.splits.map(s => {
    const h = hi === lo ? 60 : 22 + (hi - s.paceSec) / (hi - lo) * 72;
    return `<i style="height:${h.toFixed(0)}%" title="${s.km}km ${C.fmtPace(s.paceSec)}"></i>`;
  }).join('');

  const gelAt = new Map(fuel.items.filter(i => i.type === 'gel').map(i => [Math.round(i.atKm), i.n]));
  const cpSet = new Set(plan.checkpoints.map(c => Math.round(c.km)));
  document.querySelector('#splitTable tbody').innerHTML = plan.splits.map(s =>
    `<tr class="${cpSet.has(Math.round(s.km)) ? 'cp-row' : ''}"><td>${s.km} km</td>
     <td>${C.fmtTime(s.splitSec)}</td><td>${C.fmtTime(s.cumSec, true)}</td><td>${C.fmtPace(s.paceSec)}</td>
     <td>${gelAt.has(Math.round(s.km)) ? `<span class="tag">胶${gelAt.get(Math.round(s.km))}</span>` : ''}</td></tr>`).join('');

  renderCutoffs();
  const planB = C.buildPlan({ ...inp, goalSec: C.planBGoal(plan.goal, inp.planBPct) });
  const fuelB = C.fuelPlan(planB, inp);
  $('wristbands').innerHTML =
    bandHtml(`A计划 ${inp.name || ''}`, plan, fuel) +
    bandHtml(`B保底（慢${inp.planBPct}%）`, planB, fuelB);
  save();
}

function renderCutoffs() {
  const kms = [...document.querySelectorAll('.cut-km')];
  const times = [...document.querySelectorAll('.cut-time')];
  const cuts = kms.map((el, i) => ({ km: parseFloat(el.value), clockSec: C.parseTime(times[i].value) }));
  const rows = C.cutoffCheck(plan, cuts);
  $('cutoffOut').innerHTML = rows.length ? rows.map(r =>
    `<div class="verdict ${r.margin >= 1800 ? 'good' : r.margin >= 0 ? 'warn' : 'bad'}">
      ${r.km}km 关门 ${C.fmtTime(r.clockSec, true)}，计划到达 ${C.fmtTime(r.planned, true)}，
      余量 <b>${C.fmtSigned(r.margin)}</b>${r.margin < 0 ? ' —— 按此计划会被关门，必须提速或改目标' : r.margin < 1800 ? ' —— 余量不大，途中别久停' : ' —— 很宽裕'}
    </div>`).join('') : '';
}

function renderLive() {
  const km = parseFloat($('liveKm').value);
  const t = C.parseTime($('liveTime').value);
  if (!km || !t) { toast('公里和已用时填对再测算'); return; }
  const r = C.liveCheck(plan, km, t);
  const msg = {
    ahead: ['good', `领先计划 ${C.fmtTime(-r.diff)}，稳住别上头。剩余 ${r.remainKm.toFixed(1)}km 按 ${C.fmtPace(r.requiredPace)}/km 就能达标。`],
    ontrack: ['good', `落后 ${C.fmtTime(r.diff)}，在可控范围。剩余配速需 ${C.fmtPace(r.requiredPace)}/km，接近计划移动配速 ${C.fmtPace(plan.movingPace)}/km，正常跑即可。`],
    push: ['warn', `落后 ${C.fmtTime(r.diff)}。剩余需 ${C.fmtPace(r.requiredPace)}/km，比计划快一截——现在开始渐进提速，别突然冲刺。`],
    hard: ['warn', `落后 ${C.fmtTime(r.diff)}。剩余需 ${C.fmtPace(r.requiredPace)}/km，难度很高；先保住B计划，状态好再追。`],
    revise: ['bad', `落后 ${C.fmtTime(r.diff)}，剩余需 ${C.fmtPace(r.requiredPace)}/km 已不现实。建议切换B保底目标，安全完赛优先。`],
    over: ['bad', '已超过目标总时间。调整为完赛目标，注意补给与身体信号。']
  }[r.verdict];
  $('liveOut').innerHTML = `<div class="verdict ${msg[0]}">${msg[1]}
    <br>按当前平均配速 ${C.fmtPace(r.currentAvgPace)}/km 推算完赛约 ${C.fmtTime(r.projected, true)}。</div>`;
}

function save() {
  const data = {};
  FIELDS.forEach(id => data[id] = $(id).value);
  data.caffeineInput = $('caffeineInput').checked;
  data.cutKm = [...document.querySelectorAll('.cut-km')].map(e => e.value);
  data.cutTime = [...document.querySelectorAll('.cut-time')].map(e => e.value);
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* private mode */ }
}
function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!data) return;
    FIELDS.forEach(id => { if (data[id] !== undefined) $(id).value = data[id]; });
    if (data.caffeineInput !== undefined) $('caffeineInput').checked = !!data.caffeineInput;
    if (Array.isArray(data.cutKm)) document.querySelectorAll('.cut-km').forEach((e, i) => { if (data.cutKm[i] !== undefined) e.value = data.cutKm[i]; });
    if (Array.isArray(data.cutTime)) document.querySelectorAll('.cut-time').forEach((e, i) => { if (data.cutTime[i] !== undefined) e.value = data.cutTime[i]; });
  } catch (e) { /* ignore corrupt backup */ }
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain;charset=utf-8' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

const SAMPLE = { raceName: '虚构示例·春季全马', distInput: '42.195', goalInput: '3:59:59', delayInput: '120',
  strategySel: 'negative', splitInput: '2', crowdInput: '45', aidInput: '5', stopInput: '20',
  tempInput: '18', carbInput: '60', gelInput: '25', firstGelInput: '40', liveKm: '30', liveTime: '2:52:00', planBPct: '3' };

function syncChips() {
  const v = parseFloat($('distInput').value);
  document.querySelectorAll('#distChips button').forEach(b =>
    b.classList.toggle('on', Math.abs(parseFloat(b.dataset.dist) - v) < 0.001));
}

document.querySelectorAll('#distChips button').forEach(b => b.addEventListener('click', () => {
  $('distInput').value = b.dataset.dist; syncChips(); render();
}));
FIELDS.forEach(id => $(id).addEventListener('input', () => { syncChips(); render(); }));
$('caffeineInput').addEventListener('change', render);
document.querySelectorAll('.cut-km,.cut-time').forEach(e => e.addEventListener('input', () => { renderCutoffs(); save(); }));
$('btnLive').addEventListener('click', renderLive);
$('btnSample').addEventListener('click', () => {
  Object.entries(SAMPLE).forEach(([id, v]) => $(id).value = v);
  $('caffeineInput').checked = true; syncChips(); render(); renderLive();
  toast('已载入虚构示例');
});
$('btnReset').addEventListener('click', () => {
  try { localStorage.removeItem(KEY); } catch (e) {}
  Object.entries(SAMPLE).forEach(([id, v]) => $(id).value = v);
  $('raceName').value = ''; syncChips(); render(); $('liveOut').innerHTML = '';
  toast('已重置');
});
$('btnCopy').addEventListener('click', async () => {
  const text = C.summaryText(plan, fuel, $('raceName').value.trim());
  try { await navigator.clipboard.writeText(text); toast('计划已复制'); }
  catch (e) { download('paceband-plan.txt', text); toast('剪贴板不可用，已下载文本'); }
});
$('btnCsv').addEventListener('click', () => { download('paceband-splits.csv', C.splitsCsv(plan, fuel), 'text/csv;charset=utf-8'); toast('CSV已下载'); });
$('btnPrint').addEventListener('click', () => window.print());
$('btnExport').addEventListener('click', () => {
  save();
  download('paceband-backup.json', localStorage.getItem(KEY) || '{}', 'application/json');
});
$('btnImport').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (typeof data !== 'object' || !data) throw new Error('bad');
    localStorage.setItem(KEY, JSON.stringify(data));
    restore(); syncChips(); render(); toast('导入成功');
  } catch (err) { toast('导入失败：不是有效的备份文件'); }
  e.target.value = '';
});
$('btnTheme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  $('btnTheme').textContent = dark ? '深色' : '浅色';
});
if (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) {
  document.documentElement.dataset.theme = 'dark'; $('btnTheme').textContent = '浅色';
}
restore(); syncChips(); render(); renderLive();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
