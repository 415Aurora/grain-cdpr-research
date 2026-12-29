'use strict';
const D = window.RESEARCH,
  $ = (s) => document.querySelector(s),
  main = $('#main');
const repo = 'https://github.com/415Aurora/grain-cdpr-research';
const fmt = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (v) => fmt(v * 100, 2) + '%';
const stat = (title, n, unit, detail) =>
  `<div class="stat"><span>${title}</span><strong>${n} <em>${unit}</em></strong><small>${detail}</small></div>`;
const intro = (id, title, desc) =>
  `<div class="intro"><div class="kicker">${id}</div><h1>${title}</h1><p>${desc}</p></div>`;
const link = (url, t) => `<a class="link" href="${url}">${t} →</a>`;
const dl = (name, t) => `<a class="btn light" href="${name}.csv" download>${t} ↓</a>`;
const tabs = (names, selected, group, cls = '') =>
  `<div class="tabs ${cls}">${names.map((name, i) => `<button data-group="${group}" data-id="${i}" class="${i === selected ? 'active' : ''}" aria-pressed="${i === selected}">${name}</button>`).join('')}</div>`;
const baseline = D.scenarios[0],
  tests = D.tests;
let animation,
  scenario = 0,
  load = 0,
  z = '2',
  group = '9',
  limits = 'per_line';
const escapeText = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const updates = (window.UPDATES || []).map((item) => [
  escapeText(item.version),
  escapeText(item.title),
  escapeText(item.date.slice(0, 16).replace('T', ' ')) + '　' + escapeText(item.note),
  '',
]);
const historyList = [
  ...updates,
  [
    '0.5.0.dev5',
    '自动作业规划',
    '按往返阻力和转场工况生成往复路径，统计去重扫掠、漏扫和重复面积。',
    '#experiments',
  ],
  [
    '0.5.0.dev4',
    '三维交互工作台',
    '拖动平台查看张力、净空和限位。四套布置可在同一时刻对照绳长、绳速和张力。',
    '#replay',
  ],
  [
    '0.5.0.dev3',
    '多绳布置对照',
    '引入 C4、C6X、C6Y、C8，比较两种张力下限设置下的共同可行区。',
    '#workspace',
  ],
  ['0.5.0.dev2', '几何约束检查', '复核平台包络、墙面净空、绳间距与绳索相交。', '#workspace'],
  ['0.5.0.dev1', '轨迹自动重定时', '保持起终点和路径，按绳速及驱动约束延长运动时间。', '#timing'],
  ['0.4.1', '静力仿真基线', '建立固定姿态下的 XYZ 模型，求解张力并复核残差及上下限。', '#workspace'],
];
const events = (list, full = false) =>
  `<div class="time">${list.map(([v, t, d, url]) => `<div class="event"><b>v${v}</b><strong>${t}</strong>${full ? `<p>${d}</p>${url ? link(url, '关联实验') : ''}` : ''}</div>`).join('')}</div>`;
function bars() {
  const rows = D.layouts.filter((x) => x.resistance_N === [500, 1000][load]);
  const ceiling = Math.max(40, ...rows.map((r) => Math.ceil(r.floor_fraction * 10) * 10));
  const valid = rows.filter((r) => r.status === 'ok');
  const best = valid.sort((a, b) => b.floor_fraction - a.floor_fraction)[0];
  $('#barbox').innerHTML =
    `<div class="row"><h3>各布置的全仓覆盖率</h3>${tabs(['500 N', '1000 N'], load, 'load', 'tight')}</div>
 <div>${rows.map((r) => `<div class="barrow"><span>${r.layout}</span><div class="track"><div style="width:${(r.floor_fraction * 10000) / ceiling}%"></div></div>${r.status === 'ok' ? `<b>${pct(r.floor_fraction)}</b><span class="muted">${r.swept_area_m2} m²</span>` : '<b>无路径</b><span class="muted">—</span>'}</div>`).join('')}</div>
 <p class="note">Z = 2 m，刮板宽 3 m，全仓面积 1,296 m²。横条刻度为 0–${ceiling}%。${best ? '本组最高覆盖率为 ' + pct(best.floor_fraction) + '（' + best.layout + '）。' : '本组没有可规划路径。'}</p>`;
}
function home() {
  const passed = tests.tests - tests.errors - tests.skipped - tests.failures;
  main.innerHTML = `<section class="hero"><div class="copy"><div class="kicker">GRAIN-CDPR　/　研究档案</div>
 <h1>粮仓绳驱平粮机器人</h1><p>在 36 × 36 × 12 m 的模拟粮仓中，对比不同绳索布置的张力可行区，验证自动平粮路径能覆盖多少仓底。</p>
 <div class="btns"><a class="btn primary" href="#experiments">查看实验数据 <span>→</span></a><a class="btn ghost" href="#replay">▷　四屏回放</a></div></div>
 <div id="stage"><svg viewBox="0 0 590 330" role="img" aria-label="四绳平台在仓内按仿真路径运行" id="model"></svg>
 <div class="controls"><button aria-label="播放仿真" id="play">▶</button><span>C4 · 32×</span><input aria-label="回放时间" id="seek" type="range" min="0" max="${D.path.length - 1}"><span id="now"></span></div></div></section>
 <section class="metricbar">${stat('开发版本', 'v' + D.dev, '', '作业规划 v' + D.version)}${stat('最近测试通过数', passed, '/ ' + tests.tests, (D.testTime || D.checked).slice(0, 16).replace('T', ' '))}${stat('静力交叉复核', fmt(D.audit), '次', D.differences + ' 次判定分歧')}${stat('基线目标区覆盖率', pct(baseline.target_fraction), '', baseline.covered_target_m2 + ' / ' + baseline.target_area_m2 + ' m² · 四绳')}</section>
 <div class="row"><h2>实验与进展</h2><small>研究记录　${escapeText((window.UPDATES?.[0]?.date || D.date).slice(0, 16).replace('T', ' '))}</small></div>
 <div class="grid"><section id="barbox" class="panel"></section>
 <section class="panel"><div class="row"><h3>功能更新</h3>${link('#progress', '所有版本')}</div>${events(historyList.slice(0, 4))}</section></div>
 <div class="row"><h2>研究模块</h2>${link('#manage', '管理研究任务')}</div>
 <section class="grid">${[
   ['01', '作业规划', '切换中央禁区与隔离带，查看路径、漏扫和覆盖率。', '#experiments'],
   ['02', '工作空间', '调整高度、载荷组合和预张力，比较可行网格。', '#workspace'],
   ['03', '轨迹验证', '复核 6 m 直线运动调整时长前后的超速点。', '#timing'],
   ['04', '三维工作台', '回看 C4、C6X、C6Y 与 C8 同步运动时的张力。', '#replay'],
   ...(D.design
     ? [['05', '布置优化', '比较锚点与作业参数变化后的全仓覆盖率、用时和张力余量。', '#design']]
     : []),
   ...(D.dynamics ? [['06', '动力学复核', '改变倾覆力矩上限，查看整条路径能否通过动态检查。', '#dynamics']] : []),
   ...(D.attitude ? [['07', '姿态稳定', '筛选四、六、八绳布置，比较静力余量和停刮仿真结果。', '#attitude']] : []),
   ...(D.cable ? [['08', '纯绳作业', '在相同的往复路径上比较六绳和八绳平台的张力与回稳时间。', '#cable']] : []),
   ...(D.flotation ? [['09', '粮面承载', '比较四绳静力平衡范围、起步路径和载荷转移时间，查看支承带错位的影响。', '#flotation']] : []),
 ]
   .map(
     ([id, t, p, url]) =>
       `<a href="${url}" class="panel"><h3><span class="tag">${id}</span>　${t} ↗</h3><p>${p}</p></a>`,
   )
   .join('')}</section>`;
  bars();
  model();
}
function model() {
  const P = ([x, y, z]) => [46 + 8.56 * x + 5.1 * y, 222 + 2.2 * x - 2.7 * y - 8.05 * z];
  const line = (a, b, c, w = 1, extra = '') =>
    `<path d="M${P(a)}L${P(b)}" fill="none" stroke="${c}" stroke-width="${w}" ${extra}/>`;
  const poly = (pts, c, stroke = 'none') =>
    `<polygon points="${pts.map((q) => P(q).join(',')).join(' ')}" fill="${c}" stroke="${stroke}"/>`;
  const dot = (v, r, c) => `<circle cx="${P(v)[0]}" cy="${P(v)[1]}" r="${r}" fill="${c}"/>`;
  const label = ([x, y], t, c = '#ade6d7', size = 12) =>
    `<text x="${x}" y="${y}" fill="${c}" font-family="Consolas, monospace" font-size="${size}" text-anchor="middle">${t}</text>`;
  const anchors = D.anchors,
    floor = anchors.map(([x, y]) => [x, y, 0]);
  let frame =
    poly(floor, '#143f3e', '#66988e') +
    poly([floor[2], floor[3], anchors[3], anchors[2]], '#579c8b20', '#5c9b91') +
    poly([floor[0], floor[3], anchors[3], anchors[0]], '#6ebfac1c', '#5c9b91');
  for (let i = 0; i <= 36; i++) {
    const color = i % 6 ? '#35635f' : '#52847d';
    frame += line([0, i, 0], [36, i, 0], color, 0.6) + line([i, 0, 0], [i, 36, 0], color, 0.6);
  }
  for (let i = 0; i < 4; i++) {
    const a = anchors[i],
      q = P(a);
    frame += line(floor[i], a, '#83bfb3', 2) + line(a, anchors[(i + 1) % 4], '#93b8af', 1.1);
    frame += dot(a, 8, '#74e8cb35') + dot(a, 4, '#a8ffdb') + dot(a, 1.9, '#275852');
    frame += label([q[0] + [-19, 19, 21, -22][i], q[1] + [-6, 4, 4, 4][i]], 'C' + (i + 1));
  }
  frame += label([467, 279], '36 m') + label([193, 285], '36 m') + label([19, 185], '12 m');
  frame += `<path d="M${baseline.segments.map((s) => P([s[1], s[2], 0]) + 'L' + P([s[3], s[4], 0])).join('M')}" fill="none" stroke="#76dac0" stroke-width="1.4" stroke-dasharray="4 4" opacity=".75"/>`;
  $('#model').innerHTML = frame + '<g id="arm"></g>';
  const slider = $('#seek'),
    btn = $('#play');
  let time = baseline.duration_s * 0.46,
    index = D.path.findIndex((a) => a[0] >= time),
    stamp = 0,
    running = false;
  function paint() {
    const [t, x, y, z, ...forces] = D.path[index];
    const corner = (a, b, h) => [x + a, y + b, z + h],
      box = (h) => [corner(-2, -1.3, h), corner(2, -1.3, h), corner(2, 1.3, h), corner(-2, 1.3, h)];
    let s = poly(box(-2), '#031918aa'),
      top = box(0),
      low = box(-0.85);
    s += `<path d="M${D.path
      .slice(0, index + 1)
      .map((a) => P([a[1], a[2], 0]))
      .join('L')}" stroke="#ffc052" stroke-width="2.3" fill="none"/>`;
    s +=
      poly([top[0], top[1], low[1], low[0]], '#b07124') +
      poly([top[1], top[2], low[2], low[1]], '#f4a938') +
      poly(top, '#ffd069', '#ffe9ad') +
      poly(box(0.5), '#febb3c', '#ffdf7a');
    anchors.forEach((a, i) => {
      const v = corner(...D.exits[i]);
      s += line(a, v, '#fbe6a3', 1.6) + dot(v, 2.2, '#ffedaa');
      const [cx, cy] = P(a),
        dx = [-18, 30, 18, -44][i];
      s += label([cx + dx, cy + [15, 20, 22, -10][i]], Math.round(forces[i]) + ' N', '#ffe3a4', 12);
    });
    $('#arm').innerHTML = s;
    $('#now').textContent = t.toFixed(1) + ' s';
    slider.value = index;
  }
  function tick(ts) {
    if (!running) return;
    time = (time + Math.min(80, ts - (stamp || ts)) * 0.032) % baseline.duration_s;
    stamp = ts;
    const old = index;
    if (time < D.path[index][0]) index = 0;
    while (index < D.path.length - 1 && D.path[index + 1][0] <= time) index++;
    if (index !== old) paint();
    animation = requestAnimationFrame(tick);
  }
  function play(v) {
    running = v;
    stamp = 0;
    cancelAnimationFrame(animation);
    btn.textContent = v ? 'Ⅱ' : '▶';
    btn.setAttribute('aria-label', v ? '暂停仿真' : '播放仿真');
    if (v) animation = requestAnimationFrame(tick);
  }
  slider.oninput = () => {
    play(false);
    index = +slider.value;
    time = D.path[index][0];
    paint();
  };
  btn.onclick = () => play(!running);
  paint();
  play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
}
const routes = ['experiments', 'workspace', 'timing', 'replay'];
if (D.design) routes.push('design');
if (D.dynamics) routes.push('dynamics');
if (D.attitude) routes.push('attitude');
if (D.cable) routes.push('cable');
if (D.flotation) routes.push('flotation');
function experiments(id) {
  const stamp = D.sources?.[id];
  main.innerHTML =
    intro(
      '02　/　Experiments',
      '实验数据',
      stamp
        ? `v${stamp.version}　·　${stamp.utc.replace('T', ' ')} UTC　·　${id === 'flotation' ? '静力网格生成时间' : '仿真结果'}`
        : id === 'cable' ? 'cable-only-1　·　无外部支承　·　MuJoCo 仿真' : '历史回放 · 录制版本见下方',
    ) +
    tabs(
      ['作业规划', '工作空间', '轨迹验证', '四屏回放', '布置优化', '动力学复核', '姿态稳定', '纯绳作业', '粮面承载'].slice(0, routes.length),
      routes.indexOf(id),
      'route',
    ) +
    '<div id="result" class="section"></div>';
  [planning, workspace, timing, replay, design, dynamics, attitude, cable, flotation][routes.indexOf(id)]();
}
function routeTimingPanel() {
  const metric = (n, failed) => failed ? `<strong style="color:#a64020">${n} *</strong>` : n;
  return `<section class="panel">
    <div class="row"><h2>同样行走 12 m，路径与着床节奏如何影响结果？</h2>
      <span class="tag warm">C4W · 64 组配对仿真</span></div>
    <p>两条路径均从 X = 18 m、Y = 16 m 起步。单侧往返沿 X 从 18 到 24 m 再返回。中点起步先到 21 m，折返至 15 m，最后回到 18 m。两者的作业区间不同。</p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;min-width:700px;text-align:center;border-spacing:5px 10px">
      <caption>每行使用相同的 64 组粮床和刮阻参数，各列极值可能来自不同样本</caption>
      <thead><tr><th scope="col">路径</th><th scope="col">载荷转移</th><th scope="col">通过次数</th>
      <th scope="col">最低承重</th><th scope="col">最低绳张力</th><th scope="col">最大误差</th>
      <th scope="col">峰值加加速度</th></tr></thead>
      <tbody>${D.routeTiming.map(([center, seconds, count, share, tension, error, jerk]) =>
        `<tr><th scope="row">${center ? '中点起步' : '单侧往返'}</th><td>${seconds} s</td>
        <td><b>${count} / 64</b></td><td>${metric(share.toFixed(2)+'%', share < 70)}</td>
        <td>${metric(tension.toFixed(2)+' N', tension < 150)}</td>
        <td>${metric(error.toFixed(2)+' mm', error > 10)}</td>
        <td>${metric(jerk.toFixed(3)+' m/s³', jerk > 1)}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="note">星号标出未达标的数值。承重至少 70%，绳张力至少 150 N，跟踪误差不超过 10 mm，加加速度不超过 1 m/s³。转移时间从 9 秒改为 14 秒时，单侧接触时间占比上限也从 36% 改为 28%。</p>
    <p class="note">目标承重 75%，刮板下伸 30 mm，每侧留 500 mm 支承带，假定留沟 45%。样本通过数不能代表实机可靠性。</p>
  </section>`;
}

function recoveryPanel() {
  const pulses = ['无扰动基准', ...[75,200,300,450,600].map(n => '横滚力矩 ' + n + ' N·m'),
    '单侧刮阻增至 2 倍', '单侧刮阻增至 5 倍', '刮阻暂时卸载'];
  return `<section class="panel">
    <div class="row"><h2>扰动撤除后，哪些指标能在换向前恢复？</h2>
      <span class="tag warm">中点起步 · 跨沟减速</span></div>
    <p>在第一段作业中施加扰动。每行与相同粮床、靴距和反馈设置下的无扰动轨迹比较。关闭承重反馈后，卷扬伺服仍工作。</p>
    <div class="row"><label>粮床与刮阻参数 <select id="recoveryBed">
      <option value="0">标称参数</option><option value="1">极值 110</option><option value="2">极值 175</option>
    </select></label>
    <label>首程扰动 <select id="recoveryPulse">${pulses.map((p,i) =>
      `<option value="${i}" ${i === 4 ? 'selected' : ''}>${p}</option>`).join('')}</select></label></div>
    <p id="recoverySummary" aria-live="polite"></p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;min-width:830px;text-align:center;border-spacing:5px 9px">
      <caption>整程判据和各指标恢复时间（秒）</caption>
      <thead><tr><th scope="col">靴距</th><th scope="col">承重反馈</th><th scope="col">整程</th>
        <th scope="col">最低承重</th><th scope="col">最低绳张力</th><th scope="col">峰值加加速度</th>
        <th scope="col">承重恢复</th><th scope="col">横滚恢复</th><th scope="col">位置恢复</th>
        <th scope="col">四绳恢复</th></tr></thead><tbody id="recoveryRows"></tbody>
    </table></div>
    <p class="note">从 30.558 秒撤除扰动算起，偏差需持续达标至 36.900 秒首次换向，且至少保持 0.5 秒。各项允许偏差为承重 0.5 个百分点、横滚 0.10°、位置 1 mm、每根绳张力 10 N。0 秒表示撤除时已达标且保持。恢复判定与整程验收分开计算。</p>
  </section>`;
}

function drawRecovery() {
  const material = Number($('#recoveryBed').value);
  const pulse = Number($('#recoveryPulse').value || '4');
  const rows = D.recovery[material][pulse];
  const recovered = rows.filter(r => r.slice(4).every(t => t !== null)).length;
  $('#recoverySummary').textContent = pulse
    ? `四种设置中，${recovered} 种在首次换向前四项均恢复，${rows.filter(r => r[0]).length} 种通过整程验收。`
    : '无扰动基准与自身比较，恢复时间不适用。';
  $('#recoveryRows').innerHTML = rows.map(([pass,share,tension,jerk,...times],i) =>
    `<tr><th scope="row">${i % 2 ? '2.2' : '1.8'} m</th><td>${i < 2 ? '开' : '关'}</td>
      <td>${pass ? '通过' : '未通过'}</td><td>${share.toFixed(3)}%</td><td>${tension.toFixed(2)} N</td>
      <td>${jerk.toFixed(3)} m/s³</td>${times.map(t =>
        `<td>${!pulse ? '—' : t === null ? '未恢复' : t.toFixed(3)}</td>`).join('')}</tr>`).join('');
}

function swathPanel() {
  return `<section class="panel">
    <div class="row"><h2>作业后，滑靴压痕和刮板残沟各有多深？</h2>
      <span class="tag warm">中点起步 · 作业后表面仿真</span></div>
    <p>在同一块 6 m × 3 m 的水平粮面上比较九种刃口设置。往返经过的区域只算一次。色条表示残沟深度达到 10 mm 的面积占 18 m² 作业区的比例。</p>
    <label>粮床与载荷样本 <select id="swathBed">
      <option value="0">标称参数</option><option value="1">松软样本</option>
      <option value="2">高摩擦样本</option><option value="3">入粮冲击样本</option>
    </select></label>
    <p id="swathSummary" aria-live="polite"></p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;min-width:790px;text-align:right;border-spacing:8px">
      <caption>作业结束时的表面统计，深度单位为毫米</caption>
      <thead><tr><th scope="col">刃口设置</th><th scope="col">动态判据</th>
        <th scope="col">最低承重</th><th scope="col">残沟 ≥ 10 mm<br>面积（m²）</th>
        <th scope="col">平均入粮</th><th scope="col">平均压痕</th>
        <th scope="col">平均残沟</th><th scope="col">总凹陷<br>标准差</th></tr></thead>
      <tbody id="swathRows"></tbody>
    </table></div>
    <p class="note">留带宽度按单侧计，两种留带方案均下伸 30 mm。其余为全幅刃口，高度相对靴底。采用 50 mm 网格，原点无偏移，假设沟深保留 45%。动态判据只评价运行过程。10 mm 是观察值，模型未模拟粮粒横向回填，不能据此判断整平质量。</p>
  </section>`;
}

function drawSwaths() {
  const group = D.swaths[Number($('#swathBed').value)];
  const labels = ['留带 500 mm', '留带 400 mm', '下伸 30 mm', '与靴底齐平',
    ...[5,10,15,20,25].map(n => '抬高 ' + n + ' mm')];
  $('#swathSummary').textContent = `所选样本中，九种设置有 ${group.filter(r => r[0]).length} 种通过动态判据。`;
  $('#swathRows').innerHTML = group.map(([pass,share,area,...depths],i) =>
    `<tr><th scope="row">${labels[i]}</th><td>${pass ? '通过' : '未通过'}</td>
      <td>${share.toFixed(2)}%</td><td>${area.toFixed(2)}
      <div style="height:5px;background:var(--line)"><div style="background:var(--pine);height:100%;width:${100*area/18}%"></div></div></td>
      ${depths.map(v => `<td>${v.toFixed(2)}</td>`).join('')}</tr>`).join('');
}

function landingPanel() {
  const options = values => '<option value="">全部</option>' +
    values.map(n => `<option value="${n}">${n} m</option>`).join('');
  return `<section class="panel">
    <div class="row"><h2>偏离仓中线时，怎样着床更稳？</h2>
      <span class="tag warm">C4W · MuJoCo 往返仿真</span></div>
    <p>从 X = 18 m 起步，沿正 X 方向作业后原路返回。水平释放从水平姿态静止起步，自然悬挂先求四绳平衡姿态，再从低侧接触粮面并逐步调平。本表以最低滑靴离面 6 mm 为初始条件，未计刮板竖向入粮阻力。</p>
    <div class="row">
      <label>路径 Y 坐标 <select id="landingY">${options([15,16,17,18,19,20,21])}</select></label>
      <label>单程距离 <select id="landingD">${options([1.8,3,4,5,6])}</select></label>
    </div>
    <p id="landingSummary" aria-live="polite"></p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;min-width:620px;text-align:center;border-spacing:5px">
      <caption>每格显示通过次数与试验次数</caption>
      <thead><tr><th scope="col">起步与载荷转移时间</th>
        <th scope="col">常规下伸<br>60 mm</th><th scope="col">浅刮不留沟<br>30 mm</th>
        <th scope="col">全幅留沟<br>30 mm</th><th scope="col">保留支承带<br>30 mm</th>
      </tr></thead><tbody id="landingRows"></tbody>
    </table></div>
    <p class="note">锚高 6.5 m，目标承重 75%，速度 0.2 米每秒。后三列均采用 1100 Pa 前馈、5 mm 修正限幅。两种留沟工况均按 45% 留沟比例计算，最后一列为左右滑靴各留 500 mm 支承带。通过判据覆盖着床、往返和停车，结果只代表所测直线路径。</p>
  </section>`;
}

function drawLandings() {
  const y = Number($('#landingY').value), distance = Number($('#landingD').value);
  const labels = ['水平释放 · 4.5 s', '水平释放 · 9 s', '自然悬挂 · 9 s'];
  const summary = [];
  $('#landingRows').innerHTML = D.landings.map((group, i) => {
    const rows = group.filter(r => (!y || r[0] === y) && (!distance || r[1] === distance));
    const counts = [2,3,4,5].map(col => rows.reduce((sum,r) => sum + r[col], 0));
    const passed = counts.reduce((sum,n) => sum + n, 0);
    summary.push(`${labels[i]} 通过 ${passed} 次`);
    return `<tr><th scope="row">${labels[i]}</th>${counts.map(n =>
      `<td style="padding:8px 3px;background:rgba(32,145,104,${0.2 * n / rows.length})">${n} / ${rows.length}</td>`).join('')}</tr>`;
  }).join('');
  $('#landingSummary').textContent = summary.join('，') + '。';
}

function entryPanel() {
  const options = values => '<option value="">全部</option>' +
    values.map(n => `<option value="${n}">${n}</option>`).join('');
  return `<section class="panel">
    <div class="row"><h2>刮板入粮时，延长载荷转移时间有何影响？</h2>
      <span class="tag warm">C4W · 整机离面起步</span></div>
    <p>这个试验从整机最低点高于粮面 6 mm 的悬挂姿态开始，增加 2 秒接近过程。刮板向下入粮产生的阻力单独计算，只有滑靴的竖向支承力计入承重比例。</p>
    <div class="row">
      <label>路径 Y 坐标（米） <select id="entryY">${options([15,16,17,18])}</select></label>
      <label>载荷转移时间（秒） <select id="entryTime">${options([7.5,9,10])}</select></label>
    </div>
    <p id="entrySummary" aria-live="polite"></p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;min-width:510px;text-align:center;border-spacing:4px">
      <caption>不同参考入粮阻力下的通过次数与试验次数</caption>
      <thead><tr><th scope="col">单侧接触时间<br>占比上限</th>
      ${[0,50,100,200,300].map(n => `<th scope="col">${n} N</th>`).join('')}</tr></thead>
      <tbody id="entryRows"></tbody>
    </table></div>
    <p class="note">列标题为全幅刮板入粮 100 mm 时的参考阻力，实际反力受速度与接触范围影响。本组刮板下伸 30 mm，每侧留 500 mm 支承带，单程 1.8 m，目标承重 75%。阻力参数尚未实测标定。</p>
  </section>`;
}

function drawEntry() {
  const y = Number($('#entryY').value), time = Number($('#entryTime').value);
  const rows = D.bladeEntry.filter(r => (!y || r[0] === y) && (!time || r[1] === time));
  let passed = 0;
  $('#entryRows').innerHTML = [24,28,32,36,40,44,48,52].map(cap => {
    const subset = rows.filter(r => r[2] === cap);
    return `<tr><th scope="row">${cap}%</th>${[3,4,5,6,7].map(j => {
      const n = subset.reduce((sum,r) => sum + r[j], 0);
      passed += n;
      return `<td style="padding:6px;background:rgba(32,145,104,${0.2*n/subset.length})">${n} / ${subset.length}</td>`;
    }).join('')}</tr>`;
  }).join('');
  $('#entrySummary').textContent = `所选工况共 ${rows.length * 5} 次仿真，${passed} 次通过全部判据。`;
}

function supportBands() {
  const shifts = [0, 25, 50, 75, 100, 125, 150];
  return `<section class="panel">
    <div class="row"><h2>支承带宽度和错位如何影响往返作业？</h2>
      <span class="tag warm">C4W · MuJoCo 往返仿真</span></div>
    <p>3 m 刮板为左右滑靴各留一条不刮的支承带。单带越宽，有效刮宽越小。表头表示两条带相对滑靴同时横向偏移的距离。此组采用水平释放，接触网格为 50 mm，未计刮板竖向入粮阻力。</p>
    <label>粮床与刮阻参数 <select id="bedChoice">
      <option value="all">三组汇总</option><option value="0">标称组 · 1200 Pa</option>
      <option value="1">松软极值组 · 850 Pa</option><option value="2">密实极值组 · 1550 Pa</option>
    </select></label>
    <p id="bandSummary" aria-live="polite"></p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;min-width:640px;text-align:center;border-spacing:4px">
      <caption>按单带宽度和横向错位对照仿真结果</caption>
      <thead><tr><th scope="col">单带宽</th><th scope="col">有效刮宽</th>
        ${shifts.map(s => `<th scope="col">${s} mm</th>`).join('')}</tr></thead>
      <tbody id="bandRows"></tbody>
    </table></div>
    <p class="note">锚高 6.5 m，滑靴宽 400 mm，目标承重 75%，刮板下伸 30 mm，速度 0.2 米每秒。控制器按 1100 Pa 生成高度指令，卷扬修正限幅 5 mm。选项中的压强对应 50 mm 沉陷。三组同时改变多项参数，不能据此确定实机容许偏差。</p>
    ${link('#progress','查看着床、留沟与参数复核记录')}</section>`;
}

function drawBands() {
  const choice = $('#bedChoice').value || 'all';
  const all = choice === 'all', perCell = all ? 3 : 1;
  let passed = 0, total = 0;
  $('#bandRows').innerHTML = D.supportBands.map(([width, cells]) =>
    `<tr><th scope="row">${width} mm</th><td>${(3 - width / 500).toFixed(2)} m</td>${cells.map(flags => {
      const n = all ? flags.reduce((a, b) => a + b, 0) : flags[Number(choice)];
      passed += n;
      total += perCell;
      const label = all ? n + ' / 3' : n ? '通过' : '未通过';
      return `<td style="padding:8px 3px;background:rgba(32,145,104,${0.2 * n / perCell})">${label}</td>`;
    }).join('')}</tr>`).join('');
  $('#bandSummary').textContent = `共 ${total} 次往返仿真，${passed} 次通过全部判据。` +
    (all ? '每格显示通过组数与测试组数。' : '');
}

function flotation() {
  const shares = [70, 75, 80, 85, 90];
  $('#result').innerHTML = `<section class="panel">
    <div class="row"><h2>粮面承担多少重量时，四绳平台能维持平衡？</h2>
    <span class="tag warm">静力计算 · 假设载荷</span></div>
    <p>四个滑靴承受部分平台重量，其余由绳索承担。按 1 m 间距在 36 m 方仓中检查 1,369 个位置，平台参考高度为 2 m。只有沿 X 轴正反两个方向分别计算都能平衡的位置才计入表内。</p>
    <p>C4F 与 C4W 的四角锚点均高 6 m。对比这两行，可以看到改变平台出绳点位置对平衡范围的影响。</p>
    <div class="row"><label>滑靴摩擦系数 <select id="shoeMu">
      <option>0</option><option selected>0.2</option><option>0.4</option></select></label>
      <label>刮板阻力 <select id="bladeDrag">${[0,100,150,250,500,550].map(n =>
        `<option value="${n}" ${n === 250 ? 'selected' : ''}>${n} N</option>`).join('')}</select></label></div>
    <p id="shoeReadout" aria-live="polite"></p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;min-width:480px;text-align:right;border-spacing:10px 6px">
      <caption>不同粮面承重比例下的双向平衡点数</caption>
      <thead><tr><th scope="col">布置</th>${shares.map(n => `<th scope="col">${n}%</th>`).join('')}</tr></thead>
      <tbody id="shoeRows"></tbody>
    </table></div>
    <p class="note">色条按当前表中最大点数缩放。承重比例取表头指定值，模型允许四个滑靴独立分配非负支撑力。实际沉陷、接触压力和动态跟踪仍需验证，离散点数不能换算成连续作业面积。</p>
    ${link('#progress','查看承载模型与合成数据拟合记录')}</section>
    ${D.routeTiming ? routeTimingPanel() : ''}
    ${D.recovery ? recoveryPanel() : ''}
    ${D.swaths ? swathPanel() : ''}
    ${D.landings ? landingPanel() : ''}
    ${D.bladeEntry ? entryPanel() : ''}
    ${D.supportBands ? supportBands() : ''}`;
  if (D.recovery) {
    $('#recoveryBed').onchange = $('#recoveryPulse').onchange = drawRecovery;
    drawRecovery();
  }
  if (D.swaths) {
    $('#swathBed').onchange = drawSwaths;
    drawSwaths();
  }
  if (D.bladeEntry) {
    $('#entryY').onchange = $('#entryTime').onchange = drawEntry;
    drawEntry();
  }
  if (D.landings) {
    $('#landingY').onchange = $('#landingD').onchange = drawLandings;
    drawLandings();
  }
  if (D.supportBands) {
    $('#bedChoice').onchange = drawBands;
    drawBands();
  }
  const mu = $('#shoeMu'), drag = $('#bladeDrag');
  const draw = () => {
    const rows = D.flotation.filter(r => r[1] === Number(mu.value) && r[2] === Number(drag.value));
    const maximum = Math.max(1, ...rows.flatMap(r => r.slice(4)));
    $('#shoeReadout').textContent = '粮面承重 75% 时，' + rows.map(r => r[0] + ' 有 ' + r[5] + ' 个双向平衡点').join('，') + '。';
    $('#shoeRows').innerHTML = rows.map(([layout,,,geometry,...counts]) =>
      `<tr><th scope="row" title="通过几何检查的点数为 ${geometry}">${layout}</th>${counts.map(n =>
        `<td style="width:16%">${n}<div style="height:5px;background:var(--line)"><div style="height:100%;width:${100*n/maximum}%;background:var(--pine)"></div></div></td>`).join('')}</tr>`).join('');
  };
  mu.onchange = drag.onchange = draw;
  draw();
}
function cable() {
  const { areas, comparison } = D.cable;
  const scenarios = {
    match: '周期波动 · 4 秒', drop: '突然失载 · 原反馈', servo: '突然失载 · 调节反馈',
    fast: '突然失载 · 快速反馈', soft25: '渐变 · 0.25 秒', soft50: '渐变 · 0.50 秒',
    soft75: '渐变 · 0.75 秒', soft: '渐变 · 1.00 秒',
  };
  const violations = { low: '张力过低', platform_accel: '加速度', platform_jerk: '加加速度', slew: '张力变化率' };
  const table = (heads, id) => `<div style="overflow:auto" tabindex="0">
    <table style="width:100%;white-space:nowrap;text-align:right;border-spacing:12px 0;line-height:2.4">
    <thead><tr>${heads.map(h => '<th scope="col">' + h + '</th>').join('')}</tr></thead>
    <tbody id="${id}"></tbody></table></div>`;
  $('#result').innerHTML = `<section class="panel">
    <div class="row"><h2>同一路径下的六绳与八绳对照</h2><span class="tag warm">仅靠绳索牵引</span></div>
    <p>平台在仓心沿两条各长 1.5 m 的作业带往返，中间横移 1.5 m。五种布置沿用相同的位置和时刻，整程约 37.07 秒。每种布置单独计算绳长和张力指令。</p>
    <div class="row"><label>载荷与反馈 <select id="cableCase">${Object.entries(scenarios).map(([key, label]) =>
      `<option value="${key}">${label}</option>`).join('')}</select></label>
    <label>积分步长上限 <select id="cableStep"><option value="1">1 ms</option><option value="0.5">0.5 ms</option></select></label></div>
    <p id="cableResult" aria-live="polite"></p>
    ${table(['布置','单绳张力范围 N','最大倾角 °','回稳时间 s','张力变化率峰值 N/s','加加速度峰值 m/s³','判定或越限项'], 'cableRows')}
    <p class="note">回稳时间从恢复阻力算起。过程中发生的越限仍计入判定。原反馈、调节反馈和快速反馈的位置增益依次为 1,400、700、350 N·m/m，速度增益依次为 48、96、72 N·m·s/m。</p>
    </section><section class="panel section"><h2>各布局单独规划的仓心作业范围</h2>
    <p>按 3 m 刮幅在仓心规划连续作业带。每种布置分别检查 7 组恒定载荷和 2 组周期载荷，各用两档积分步长。表中汇总每种布置的 18 次仿真，不随上方短路径设置变化。</p>
    ${table(['布置','作业道数','用时 s','投影范围 m²','占全仓下界','最小绳间净距 mm','最小张力余量 N'], 'localRows')}
    <p class="note">仓底面积为 1,296 m²。各布局的局部路线不同，投影面积不能直接用于判断抗扰能力。模型未验证绳垂、安装件占用空间或真实平粮效果。</p>
    ${link('#attitude', '对照带外部支承的四绳仿真')}</section>`;
  $('#localRows').innerHTML = [...areas].sort((a,b) => b.lower - a.lower).map(r =>
    `<tr><th scope="row">${r.layout}</th><td>${r.passes}</td><td>${fmt(r.seconds,2)}</td>
    <td>${fmt(Math.floor(r.lower*1000)/1000,3)} – ${fmt(Math.ceil(r.upper*1000)/1000,3)}</td>
    <td>${pct(r.lower/1296)}</td><td>${fmt(r.gapMm,1)}</td><td>${fmt(r.margin,2)}</td></tr>`).join('');
  const test = $('#cableCase'), step = $('#cableStep');
  const redraw = () => {
    const rows = comparison.filter(r => r.test === test.value && r.stepMs === Number(step.value));
    const description = test.value === 'match' ? '阻力在 500 N 上下波动 50 N，方向偏差幅度为 2°。'
      : test.value.startsWith('soft') ? '500 N 阻力逐渐降至零，保持 0.4 秒再恢复。所选时长为单侧变化时间。'
      : '第 4 秒突然撤去 500 N 阻力，0.4 秒后恢复。控制器未提前获知失载。';
    $('#cableResult').textContent = description + `本组 ${rows.length} 种布置中，${rows.filter(r => !r.flags.length).length} 种通过。`;
    $('#cableRows').innerHTML = rows.map(r => `<tr><th scope="row">${r.layout}</th>
      <td>${fmt(r.min_tension_N,2)} – ${fmt(r.max_tension_N,2)}</td><td>${fmt(r.tilt_deg,4)}</td>
      <td>${r.recovery === null ? '—' : fmt(r.recovery,3)}</td><td>${fmt(r.slew_N_s,1)}</td>
      <td>${fmt(r.platform_jerk_m_s3,3)}</td><td>${r.flags.length ? r.flags.map(k => violations[k]).join('、') : '<b>通过</b>'}</td></tr>`).join('');
  };
  test.onchange = step.onchange = redraw;
  redraw();
}
function attitude() {
  const { layouts, groups } = D.attitude;
  const names = {
    mechanisms: '支撑与控制方式', topology: '绳索布置', mass: '质心偏移', compliance: '支撑刚度与阻尼',
    disturbances: '载荷扰动', capacity: '支撑力矩上限', latency: '控制延迟', slew: '调节速率',
    convergence: '积分步长', sensors: '传感噪声', fallback: '控制回退', cable_delay: '绳索控制延迟',
    amplitude: '扰动幅值', route_stops: '端点扰动', planned: '计划停刮示例',
    planned_stops: '计划停刮', matched_mpc: '同条件模型预测控制',
  };
  const table = (heads, body) => `<div style="overflow:auto" tabindex="0">
    <table style="width:100%;text-align:right;white-space:nowrap;line-height:2.2;border-spacing:12px 0">
    <thead><tr>${heads.map(h => '<th scope="col">' + h + '</th>').join('')}</tr></thead>
    <tbody id="${body}"></tbody></table></div>`;
  const motionPanel = D.motion ? `<section class="panel">
    <div class="row"><h2>四绳平台整程仿真</h2><span class="tag warm">自由姿态 · 外部支承</span></div>
    <p>沿同一条路线连续模拟 51 道作业、50 段转场和 102 次换载。名义阻力为 500 N，指令周期上限为 12.5 ms。比较实际阻力和支承方式对张力、倾角与刮板投影的影响。</p>
    <div class="row"><label>支承方式 <select id="motionModel">
      <option value="paired">六点推拉力</option><option value="feedback">反馈力矩</option>
      <option value="passive">预载与弹簧阻尼</option><option value="">全部对照</option>
    </select></label><label>有效刮幅 <select id="bladeWidth">
      <option value="0">3.00 m</option><option value="2">2.67 m</option><option value="4">2.66 m</option>
    </select></label></div>
    <p id="motionStats" aria-live="polite"></p>
    ${table(['支承','阻力 N','偏角 °','步长上限 ms','倾角峰值 °','单绳张力范围 N','支承峰值 N·m','投影占全仓','判定'], 'motionRows')}
    <p class="note">六点模型以三对反向力作用于平台，单点限力 600 N，表中标注力响应滞后。各组均假设外部支承合力矩上限为 700 N·m。改变刮幅仅重算投影口径。通过表示本次仿真满足检查条件，尚未验证粮面接触、平整效果或实机性能。</p>
    </section>` : '';
  const forwardPanel = D.forward ? `<section class="panel section">
    <div class="row"><h2>静止端点的卷扬机闭环试验</h2>
    <label>卸载方式 <select id="stopKind"><option value="all">全部</option>
      <option value="soft">渐卸载</option><option value="sudden">突卸载</option></select></label></div>
    <p>四绳平台从静止开始，卸除并恢复 550 N 阻力。每组在 102 个端点分别冷启动，按 0.5 ms 步长模拟电机和卷筒响应。下表列出各项通过的端点数，最后一列要求同一端点同时通过三项。</p>
    ${table(['控制方式','卸载时长','支撑上限 N·m','观测延迟 ms','载荷迟到 ms','噪声倍率','姿态试验','驱动检查','张力变化率','联合通过'], 'driveRows')}
    <p class="note">MPC 为模型预测控制。趋势 MPC 根据观测估计载荷变化，计划换载则预先知道载荷时序。控制方式后的数值是调力目标的斜率上限，单位为 N/s。实际张力变化率单独按 1,000 N/s 检查。端点结果不代表行进中的整程表现。</p>
    </section>` : '';
  const compensationPanel = D.compensation ? `<section class="panel section">
    <div class="row"><h2>同一阻力波形下的卷筒补偿</h2>
      <label>波形 <select id="waveChoice">${D.compensation.map((w, i) =>
        `<option value="${i}" ${i === 14 ? 'selected' : ''}>${String(i).padStart(2, '0')} · ${w.baseline ? '配对对照' : '独立复核'}</option>`
      ).join('')}</select></label></div>
    <p>四绳平台采用六点支承。阻力在 500 N 上下波动 50 N，方向偏差幅度为 2°。各次整程仿真沿用同一套运动指令，积分步长上限为 1 ms。</p>
    <p id="wavePeriods" aria-live="polite"></p>
    ${table(['策略','加加速度峰值 m/s³','张力变化率峰值 N/s','绳长变化率峰值 m/s','整程判定'], 'waveRows')}
    <p class="note">前 16 组对比补偿前后，后 8 组未参与选参，只验证补偿后的表现。补偿使用卷筒编码器反馈和预定转矩。仿真假设每个积分步都能读取准确的卷筒速度。</p>
    </section>` : '';
  $('#result').innerHTML = motionPanel + compensationPanel + forwardPanel + `<section class="panel section">
    <div class="row"><h2>绳索能否独立保持姿态？</h2>
    <label>绳数 <select id="cableCount"><option value="">全部</option>${[4,6,8].map(n =>
      '<option value="' + n + '">' + n + ' 绳</option>').join('')}</select></label></div>
    <p>平台在 2 m 高处保持水平。按 1 m 间距检查 1,369 个位置，对每个位置分别施加零载荷和沿两条水平轴正负方向的 500 N 载荷。五种工况都可由绳索独立平衡才计入平衡点。</p>
    ${table(['布置','平衡点','其中余量 ≥ 50 N·m','局部投影占全仓','完整作业道数','完整转场数'], 'poseRows')}
    <p class="note">原路线包含 51 道作业和 50 段转场，采样间距不超过 5 cm。完整作业道需在 450、500、550 N 下均静平衡，转场按空载检查。局部投影另要求可完全卸载且有 50 N·m 全方向余量。零散区间不代表可连续作业的覆盖率。</p>
    </section><section class="panel section">
    <div class="row"><h2>停刮与扰动试验</h2><span class="tag warm">MuJoCo 仿真</span></div>
    <p>各组包含不同控制方式和扰动条件，部分使用理想力矩支撑。按各自试验条件统计，恢复后仍保留过程中的越限记录。下表涵盖全部布置，不随上方绳数选择变化。</p>
    ${table(['试验组','通过','未通过','总数','组内通过率'], 'poseTests')}
    <p class="note">单组通过率受试验取样影响，不能用于推算设备可靠性。静力扫描和短时仿真均未验证实机安全性。</p>
    ${link('#progress','查看仓角卸载、双引擎复核和预张力筛选')}</section>`;
  const filter = $('#cableCount');
  const draw = () => {
    $('#poseRows').innerHTML = layouts.filter(([id]) => id.startsWith('C' + filter.value))
      .map(([id, n, reserve, area, work, travel]) => `<tr><th scope="row">${escapeText(id)}</th><td>${n}</td>
        <td><b>${reserve}</b></td><td>${pct(area)}</td><td>${work}</td><td>${travel}</td></tr>`).join('');
  };
  filter.onchange = draw;
  draw();
  if (D.compensation) {
    const select = $('#waveChoice');
    const renderWave = () => {
      const w = D.compensation[Number(select.value)];
      $('#wavePeriods').textContent = `阻力周期 ${fmt(w.force, 3)} 秒，方向周期 ${fmt(w.heading, 3)} 秒。`;
      const row = (label, [jerk, slew, speed, passed]) => `<tr><th scope="row">${label}</th>
        <td>${fmt(jerk, 3)}</td><td>${fmt(slew, 2)}</td><td>${fmt(speed, 6)}</td>
        <td><b>${passed ? '通过' : '未通过'}</b></td></tr>`;
      $('#waveRows').innerHTML = (w.baseline ? row('仅重定时', w.baseline) : '') +
        row('重定时与卷筒补偿', w.corrected);
    };
    select.onchange = renderWave;
    renderWave();
  }
  if (D.forward) {
    const methods = { scheduled: '计划换载', mpc: '原始 MPC', reactive: '速率 MPC', driven: '卷筒 MPC', slope: '趋势 MPC' };
    const kind = $('#stopKind');
    const renderStops = () => {
      $('#driveRows').innerHTML = D.forward
        .filter(r => kind.value === 'all' || kind.value === (r.rampMs ? 'soft' : 'sudden'))
        .map(r => `<tr><th scope="row">${methods[r.mode]} · ${fmt(r.trim)}</th>
          <td>${r.rampMs ? r.rampMs / 1000 + ' s' : '突卸'}</td><td>${r.cap}</td>
          <td>${r.delayMs}</td><td>${r.shiftMs}</td><td>${r.noise}</td>
          <td>${r.pose_passed}</td><td>${r.drive_clear}</td><td>${r.slew_ok}</td>
          <td><b>${r.passed} / 102</b></td></tr>`).join('');
    };
    kind.onchange = renderStops;
    renderStops();
  }
  if (D.motion) {
    const model = $('#motionModel'), width = $('#bladeWidth');
    const renderMotion = () => {
      const list = D.motion.filter(r => !model.value || r.model === model.value);
      const start = Number(width.value);
      const ok = list.filter(r => r.passed);
      const above = ok.filter(r => r.bounds[start] >= 0.8);
      $('#motionStats').textContent = `共 ${list.length} 次整程仿真，${ok.length} 次通过，其中 ${above.length} 次投影下界达到全仓的 80%。`;
      $('#motionRows').innerHTML = list.map(r => {
        const name = { paired: '六点 · ' + r.lagMs + ' ms', feedback: '反馈力矩', passive: '预载与弹簧阻尼' }[r.model];
        const lo = Math.floor(r.bounds[start] * 1e6) / 1e4;
        const hi = Math.ceil(r.bounds[start + 1] * 1e6) / 1e4;
        return `<tr><th scope="row">${name}</th><td>${r.load_N}</td><td>${r.angle_deg}</td>
          <td>${r.step_s * 1000}</td><td>${fmt(r.tilt_deg, 4)}</td>
          <td>${fmt(r.min_tension_N, 2)} – ${fmt(r.max_tension_N, 2)}</td><td>${fmt(r.support_Nm, 2)}</td>
          <td>${fmt(lo, 4)}% – ${fmt(hi, 4)}%</td><td>${r.passed ? '通过' : '未通过'}</td></tr>`;
      }).join('');
    };
    model.onchange = width.onchange = renderMotion;
    renderMotion();
  }
  $('#poseTests').innerHTML = Object.entries(names).map(([key, label]) => {
    const [ok, n] = groups[key];
    return `<tr><th scope="row">${label}</th><td>${ok}</td><td>${n - ok}</td><td>${n}</td>
      <td><meter min="0" max="${n}" value="${ok}" aria-label="${label}通过数"></meter> ${pct(ok/n)}</td></tr>`;
  }).join('');
}
function dynamics() {
  const { levels, trials } = D.dynamics;
  const modes = {
    guarded: '统一预留 · 名义阻力',
    lighter: '统一预留 · 阻力减小',
    heavier: '统一预留 · 阻力增大',
    adaptive: '分绳预留 · 名义阻力',
    adaptive_low: '分绳预留 · 阻力减小',
    adaptive_high: '分绳预留 · 阻力增大',
    stress: '按增大后的阻力重算指令',
    standard_jerk: '未预留加加速度裕量',
    tracked: '原路径闭环跟踪',
    rapid: '快速换载',
    retimed: '重定时逆动力学',
    half_step: '统一预留 · 步长减半',
    adaptive_half: '分绳预留 · 增阻后步长减半',
  };
  $('#result').innerHTML = `<section class="panel">
    <div class="row"><h2>整仓动力学复核</h2><span class="tag warm">固定姿态 · 离线仿真</span></div>
    <p>比较同一套指令在不同阻力下的表现。统一预留给每根绳相同的张力余量，分绳预留再按等效刚度逐绳增加余量。分绳试验只包含通过端点筛选的方案。倾覆力矩上限用于筛选已有结果，平台仍由理想外部约束保持水平。</p>
    <div class="row">
      <label>试验<select id="trialMode">${Object.entries(modes).filter(([key]) => trials.some(r => r.profile === key)).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
      <label>倾覆力矩上限<select id="tiltLimit"><option value="-1">不限</option>${levels.map((n, i) => `<option value="${i}">${n} N·m</option>`).join('')}</select></label>
    </div>
    <p id="trialStats" aria-live="polite"></p>
    <div style="overflow:auto" tabindex="0"><table style="width:100%;text-align:right;white-space:nowrap;line-height:2.4;border-spacing:12px 0">
      <thead><tr><th style="text-align:left">方案</th><th>合格段</th><th>整程覆盖率</th><th>连续前缀覆盖率</th><th>方法</th><th>指令阻力 N</th><th>仿真阻力 N</th><th>用时 min</th><th>倾覆峰值 N·m</th><th>加加速度峰值 m/s³</th><th>参考限值比例</th><th>内缩 mm</th><th>基础预留 N</th><th>最大追加预留 N</th><th>换载设定 s</th></tr></thead>
      <tbody id="trialRows"></tbody></table></div>
    <p class="note">整程覆盖率按合格全程的规划扫掠并集面积除以 1,296 m² 计算。连续前缀只统计从起点到首次失败前的完整合格作业带。作业段与相邻换载均合格才计入合格段数，转场失败也会导致整程未通过。</p>
    <p class="note">指令阻力用于生成轨迹，仿真阻力是模型实际施加的假设载荷。逆动力学只检查参考运动，正向仿真还模拟卷扬机跟踪。参考运动无解时仅列逆动力学结果，峰值仅统计可解样本。参考限值比例用于重定时，正向加加速度仍按 1 m/s³ 检查。倾覆峰值不含偏航力矩。</p>
    ${link('#progress', '查看换载与姿态释放试验记录')}</section>`;
  function drawTrials() {
    const limit = Number($('#tiltLimit').value);
    const results = trials.filter(r => r.profile === $('#trialMode').value).map(r => {
      const [count, fraction, prefix] = limit < 0 ? [r.passed, r.route, r.prefix] : r.scan[limit];
      return { ...r, count, fraction, prefix };
    }).sort((a, b) => (b.fraction ?? -1) - (a.fraction ?? -1));
    const ok = results.filter(r => r.fraction !== null);
    $('#trialStats').textContent = `${results.length} 套方案中，${ok.length} 套通过整程检查。` +
      (ok.length ? `最高整程覆盖率为 ${pct(ok[0].fraction)}。` : '请查看各方案的合格段数。');
    $('#trialRows').innerHTML = results.map(r => `<tr><td style="text-align:left">${escapeText(r.name)}</td>
      <td>${r.count} / ${r.total}</td><td>${r.fraction === null ? '<span class="tag warm">未通过</span>' : '<b>' + pct(r.fraction) + '</b>'}</td>
      <td>${r.prefix == null ? '—' : pct(r.prefix)}</td><td>${r.method === 'forward' ? '正向' : '逆动力学'}</td>
      <td>${r.command ?? '—'}</td><td>${fmt(r.load)}</td><td>${fmt(r.seconds / 60, 2)}</td><td>${fmt(r.tilt, 2)}</td>
      <td>${r.jerk == null ? '—' : fmt(r.jerk, 3)}</td><td>${r.jerkFraction == null ? '—' : pct(r.jerkFraction)}</td>
      <td>${fmt(r.inset, 1)}</td><td>${r.guard}</td><td>${r.extraGuard == null ? '—' : fmt(r.extraGuard, 2)}</td><td>${r.ramp}</td></tr>`).join('');
  }
  $('#trialMode').onchange = $('#tiltLimit').onchange = drawTrials;
  drawTrials();
}
function design() {
  const modes = {
    baseline: '共同可行区基线',
    directional: '分向作业',
    reserve: '裕量 25 N · 重优化',
    fine: '细网格 · 重优化',
    fine25: '细网格 · 裕量 25 N',
    fine50: '细网格 · 裕量 50 N',
    angle: '方向细搜',
    angle25: '方向细搜 · 裕量 25 N',
    angle50: '方向细搜 · 裕量 50 N',
    stress: '裕量 50 N · 重优化',
    held: '沿墙原布置 · 裕量 25 N',
    refined: '沿墙原布置 · 细网格',
    fixed: '固定锚点',
    ceiling: '顶面锚点',
    perimeter: '周边锚点',
  };
  const ordered = [...D.design].sort((a, b) => b[6] - a[6]);
  const winner = ordered[0];
  const spatial = D.referenceCount !== undefined;
  const robust = ordered.find((r) => r[16] === 0);
  const geometry = winner.length === 25
    ? `<p class="note"><b>最高覆盖方案的几何限制</b>　作业方向为 ${winner[3]}，刮板角度为 ${winner[4]}°。在当前平台姿态和墙距下，几何可扫范围为 ${fmt(winner[21], 2)} m²。范围内仍有 ${fmt(winner[23], 2)} m² 未扫，范围外有 ${fmt(winner[22], 2)} m²。计划覆盖了几何范围的 ${pct(winner[5] / winner[21])}。几何范围未考虑张力和路径连通性。</p>`
    : '';
  const comparison =
    spatial && robust && winner[16] > 0
      ? `<p class="note"><b>覆盖率与阻力扰动</b>　最高覆盖方案的 ${winner[13]} 个作业段中有 ${winner[16]} 段出现静力不可行点。所有加密状态都通过的方案中，${robust[0]}（${modes[robust[1]]}）的名义覆盖率最高，为 ${pct(robust[6])}。该方案共检查 ${fmt(robust[14])} 个状态，名义最大单绳张力为 ${fmt(robust[8], 1)} N。</p>`
      : '';
  $('#result').innerHTML =
    `<section class="panel"><div class="row"><h2>布置与作业参数联合优化</h2><div class="btns">${dl('design', '方案数据 CSV')}${dl('sensitivity', '张力敏感性 CSV')}</div></div>
 <p>本轮包含 ${ordered.length} 个通过逐点复核的方案和 ${D.sensitivityCount} 组张力边界敏感性试验。表格按全仓覆盖率排序，各行的锚点约束和作业参数可能不同。</p>
 <div class="pair section">${stat('本轮最高全仓覆盖率', pct(winner[6]), '', winner[0] + ' · ' + modes[winner[1]])}${stat('该方案去重扫掠面积', fmt(winner[5], 2), 'm²', '规划用时 ' + fmt(winner[7] / 60, 2) + ' 分钟')}</div>
 ${spatial ? '<p>刮板宽 3 m。覆盖率、用时、张力和合力裕量均按假设阻力 500 N 计算。保持原路径，将作业阻力增至 550 N，以不超过 5 cm 的间距复核。受影响段包含至少一个静力不可行点，段数不能直接换算为漏扫面积。</p>' : ''}
 ${comparison}
 ${geometry}
 <div style="overflow:auto;margin-top:14px"><table style="min-width:760px;width:100%;text-align:right;white-space:nowrap;line-height:2.3">
 <thead><tr><th>布置</th><th>策略</th><th>全仓覆盖率</th>${spatial ? '<th>受影响段 / 作业段</th><th>网格 / m</th>' : ''}<th>用时 / min</th><th>最大张力 / N</th><th>最小合力裕量 / N</th></tr></thead>
 <tbody>${ordered.map((r) => `<tr><td>${r[0]}</td><td>${modes[r[1]]}</td><td><b>${pct(r[6])}</b></td>${spatial ? `<td><span class="tag ${r[16] ? 'warm' : ''}">${r[16]} / ${r[13]}</span></td><td>${r[11]}</td>` : ''}<td>${fmt(r[7] / 60, 2)}</td><td>${fmt(r[8], 1)}</td><td>${fmt(spatial ? r[17] : r[9], 3)}</td></tr>`).join('')}</tbody></table></div>
 ${spatial ? `<div class="row note"><p>参考张力对照共 ${D.referenceCount} 组。保持路径和张力边界不变，仅调整分配目标，比较平均张力和触限次数。</p>${dl('references', '参考张力 CSV')}</div>` : ''}
 <p class="note">仅比较本轮已复核候选方案。不同的覆盖率、作业时长、张力和合力余量需要综合权衡。离散仿真不证明全局最优或现场可实施性。</p></section>`;
}
function map(points, alt, s) {
  const rect = (x, y, w, h, c) =>
    `<rect x="${x}" y="${36 - y - h}" width="${w}" height="${h}" fill="${c}"/>`;
  const grid = Array.from({ length: 37 }, (_, i) => `M${i} 0v36M0 ${i}h36`).join('');
  const route = s
    ? s.segments
        .map(
          ([kind, x, y, u, v]) =>
            `<path d="M${x} ${36 - y}L${u} ${36 - v}" fill="none" stroke="${kind === 'work' ? '#00624c' : '#ad6310'}" stroke-width=".21"/>`,
        )
        .join('')
    : '';
  return `<svg class="map" role="img" aria-label="${alt}" viewBox="-1 -1 38 38">${rect(0, 0, 36, 36, '#eef3ef')}${points.map(([x, y]) => rect(x, y, 1, 1, s ? '#aae2c9' : '#078161')).join('')}<path d="${grid}" stroke="white" stroke-width=".065"/>${s ? s.blocks.map(([a, b, c, d]) => rect(a, b, c - a, d - b, '#e5967a')).join('') : ''}${route}<rect width="36" height="36" stroke="#b6c8be" stroke-width=".1" fill="none"/></svg>`;
}
function planning() {
  const s = D.scenarios[scenario],
    names = ['无禁区', '中央禁区', '横向隔离带'];
  $('#result').innerHTML =
    `<section class="panel"><div class="row"><h2>四绳往复平粮路径</h2>${tabs(names, scenario, 'scenario', 'tight')}</div>
 <div class="slide"><div>${map(s.cells, names[scenario] + '作业规划图', s)}<p style="text-align:center">浅绿为目标区，深绿为作业路径，橙色为转场，红色为禁区。</p></div>
 <div><h3>${names[scenario]} · ${s.work_passes} 趟作业</h3>
 <p>四绳平台定高 2 m，刮板宽 3 m，假设往返阻力为 500 N。转场卸载，作业时沿 X 轴往返。</p>
 <div class="pair section">${stat('目标区覆盖率', pct(s.target_fraction), '', s.covered_target_m2 + ' / ' + s.target_area_m2 + ' m²')}${stat('全仓覆盖率', pct(s.floor_fraction), '', s.swept_area_m2 + ' / 1,296 m²')}${stat('作业与转场总用时', fmt(s.duration_s, 2), 's', '含转场与折点停稳')}${stat('目标区漏扫', s.missed_target_m2, 'm²', '重复扫掠 ' + s.overlap_m2 + ' m²')}</div>
 <p>本方案共完成 ${fmt(s.checks)} 次采样及换载检查，绳速峰值 ${fmt(s.peak_line_speed_m_s, 6)} m/s。</p></div></div>
 <p class="note">每格 1 m × 1 m，右方为 +X，上方为 +Y。目标区包含满足往返及转场条件的网格，漏扫按目标区计算。全仓覆盖率按去重扫掠面积计算。</p></section>
 <div class="grid"><section id="barbox" class="panel"></section><section class="panel"><h3>跨布置实验</h3><p>下方数据表包含四种布置、两档阻力共 8 组无禁区工况。目标区随布置变化，请使用全仓比例比较实际扫掠范围。</p><div class="btns section">${dl('sweep_layouts', '布置对照 CSV')}<button class="btn light" id="download">当前场景 JSON ↓</button></div></section></div>`;
  bars();
  $('#download').onclick = () =>
    save('sweep-' + s.name, {
      version: D.version,
      grid_m: 1,
      origin: 'SW',
      layout: 'C4',
      resistance_N: 500,
      z_m: 2,
      swath_m: 3,
      ...s,
    });
}
function workspace() {
  const rows = D.topo.filter((r) => r.mode === limits || r.layout === 'C4');
  const opts = (k, title, values, v) =>
    `<label>${title}<select id="${k}">${values.map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${b}</option>`).join('')}</select></label>`;
  $('#result').innerHTML =
    `<section class="panel"><div class="row"><h2>共同可行区</h2>${dl('topology_cases', '分工况 CSV')}</div><div class="choices">
 ${opts(
   'z',
   '高度',
   ['1.5', '2', '2.5'].map((a) => [a, a + ' m']),
   z,
 )}${opts(
   'group',
   '工况',
   [
     ['5', '5 组 · 至 500 N'],
     ['9', '9 组 · 至 1000 N'],
   ],
   group,
 )}${opts(
   'limits',
   '张力下限',
   [
     ['per_line', '每绳 150 N'],
     ['fixed_sum', '合计 600 N'],
   ],
   limits,
 )}</div>
 <div class="maps">${rows
   .map((r, i) => {
     const points = r.grids[z + '-' + group];
     return `<div class="tile"><h3>${r.layout}</h3><small>${['四角', '四角与东西侧', '四角与南北侧', '四角与四边中点'][i]}</small>${map(points, r.layout + ' 共同通过 ' + points.length + ' 点')}<strong>${points.length}</strong><small> / 1296 点</small><div class="muted">每绳下限 ${r.min_per_line_N} N</div></div>`;
   })
   .join('')}</div>
 <p>绿色网格表示该位置在所选全部工况下都通过静力和几何检查。五组包括仅重力以及沿 ±X、±Y 方向施加 500 N 假设外力，九组再增加四向 1000 N。每张图从仓顶俯视，向右为 +X，向上为 +Y。</p>
 <p class="note">点数不能直接换算成作业面积。各绳张力下限合计 600 N 的选项仅用于敏感性分析。C4 在两种设置下相同。</p></section>
 <section class="panel section"><h3>静力复核范围</h3><p>合力凸包独立复核 ${fmt(D.audit)} 次，和静力判定有 ${D.differences} 次分歧。${D.borderline} 次结果的绝对余量不超过 0.001 N。复核范围不含平台姿态变化、绳索垂度及冲击载荷。</p></section>`;
  for (const k of ['z', 'group', 'limits'])
    $('#' + k).onchange = (e) => {
      if (k === 'z') z = e.target.value;
      else if (k === 'group') group = e.target.value;
      else limits = e.target.value;
      workspace();
      $('#' + k).focus({ preventScroll: true });
    };
}
function timing() {
  const X = (t) => 55 + t * 24,
    Y = (v) => 228 - v * 480;
  const lines = D.moves
    .map(
      (r, i) =>
        `<path fill="none" d="M${r.curve.map(([t, v]) => X(t) + ',' + Y(v)).join('L')}" stroke="${i ? '#086a56' : '#d58532'}" stroke-width="3"/>`,
    )
    .join('');
  const h = [0, 0.1, 0.2, 0.3, 0.4]
    .map(
      (v) =>
        `<text x="15" y="${Y(v) + 5}">${v.toFixed(1)}</text><path d="M55 ${Y(v)}H700" stroke="${v === 0.3 ? '#a64332' : '#d8e6de'}" stroke-dasharray="${v === 0.3 ? '5 3' : 'none'}"/>`,
    )
    .join('');
  const labels = [0, 5, 10, 15, 20, 25].map((t) => `<text x="${X(t)}" y="250">${t}s</text>`).join('');
  $('#result').innerHTML =
    `<section class="panel"><h2>直线移动 6 m 的绳速复核</h2><p>四绳平台从 (18, 18, 2) m 沿 +X 移动至 (24, 18, 2) m，假设外力为 +X 500 N。保持路径和外力不变，仅延长运动时间。</p>
 <div class="grid"><div><svg class="chart" viewBox="0 0 720 266" role="img" aria-label="绳速对比曲线"><g fill="#53685d" font-size="15">${h}${labels}${lines}</g></svg>
 <p>各时刻四根绳中最大的绝对绳速，单位 m/s。橙色为原始轨迹，绿色为重定时轨迹，虚线为 0.3 m/s 上限。</p></div><div class="list">${D.moves.map((r, i) => `<div class="panel"><h3>${i ? '重定时后' : '原始轨迹'} · ${fmt(r.duration_s, 2)} s</h3><p>最大采样绳速 ${fmt(r.peak_line_speed_m_s, 6)} m/s<br>超速采样点 ${r.speed_violations} / ${r.samples}</p>${dl(i ? 'trajectory_demo' : 'trajectory_baseline', '逐点 CSV')}</div>`).join('')}</div></div>
 <p class="note">采样间隔 0.05 s。这里单独对四绳重定时，四种布置同步播放时则共用最长时长。此图显示离散采样值。</p></section>`;
}
function replay() {
  $('#result').innerHTML =
    `<section class="panel"><div class="row"><h2>四种布置 · 同轨迹回放</h2><span class="tag">历史影像 v0.5.0.dev4</span></div>
 <p>从 (14, 15, 2) m 斜向升至 (23, 20, 2.5) m，假设 +X 500 N。四屏共用 57.60 s 时间轴，录像以 8 倍速播放。</p>
 <video src="comparison.mp4" controls playsinline preload="metadata" aria-label="四绳、两种六绳和八绳同步演示"></video>
 <p class="note">C8 前 240 个采样点张力无解，15.36 s 出现首个可行采样点。无解区间保留几何轨迹，张力曲线留空。录像用于展示仿真工作台的操作结果。</p></section>`;
}
function progress() {
  main.innerHTML =
    intro('03　/　Milestones', '版本进展', '开发版本 v' + D.dev + '　·　实验按各自的生成时间和版本记录。') +
    `<div class="grid"><section class="panel"><h2>已记录功能</h2>${events(historyList, true)}</section>
 <div><section class="panel"><div class="row"><h3>最新实验记录</h3><span class="tag warm">独立更新</span></div>
 ${Object.entries(D.sources || {})
   .map(
     ([name, s]) =>
       `<p>${link('#' + name, { experiments: '作业规划', workspace: '工作空间', timing: '轨迹验证', design: '布置优化', dynamics: '动力学复核', attitude: '姿态稳定', flotation: '粮面承载' }[name])}　v${s.version}<br><small>${s.utc.replace('T', ' ')} UTC</small></p>`,
   )
   .join('')}
 <p class="note">测试记录 ${(D.testTime || D.checked).replace('T', ' ')}（本机时间）<br>共 ${tests.tests} 项，失败 ${tests.failures} 项，错误 ${tests.errors} 项，跳过 ${tests.skipped} 项。测试独立统计，不代表各组实验都在这轮测试中运行。</p><div class="section">${link('#manage', '管理验证任务')}</div></section>
 <section class="panel section"><h3>当前与后续研究计划</h3>${events([
   ['0.7', '离线动力学与控制算法（开发中）'],
   ['0.8', 'ROS 2 与硬件在环准备'],
   ['0.9', '粮食 DEM 联合仿真'],
   ['1.0', '可复现数字样机'],
 ])}</section>
 <section class="panel"><h3>记录范围</h3><p>工作空间和覆盖率计算假定平台姿态固定，绳索为直线，平台仅沿 XYZ 三轴平移。姿态释放试验单独考察平台自由转动后的短时响应。刮板载荷均为假设值，仿真结果不代表实测性能或实机安全范围。</p><p class="note">测试统计按报告日期单独更新，不能据此认定当前开发版本已通过全部测试。工作空间、规划与轨迹数据分别取自对应的仿真汇总。公开下载仅保留实验字段。</p></section></div></div>`;
}
const key = 'grain-cdpr:tasks:v1';
const states = ['待处理', '进行中', '已完成'];
const defaults = [
  '复核静态极限与准静态解的一致性',
  '记录不同积分步长下的收敛性',
  '对照执行器转速、转矩和功率边界',
].map((title) => ({ title, status: 0 }));
let tasks = defaults,
  storageOK = true;
function valid(a) {
  return (
    Array.isArray(a) &&
    a.length <= 500 &&
    a.every(
      (t) =>
        t &&
        typeof t.title === 'string' &&
        t.title.trim() &&
        t.title.length <= 180 &&
        [0, 1, 2].includes(t.status),
    )
  );
}
try {
  const a = JSON.parse(localStorage.getItem(key));
  if (valid(a)) tasks = a;
} catch {
  storageOK = false;
}
function save(name, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function manage() {
  main.innerHTML =
    intro('04　/　Tasks', '任务管理', '个人清单只保存在当前浏览器。默认三项为建议验证任务，可自行修改。') +
    `<div class="grid"><section class="panel"><div class="row"><h2>个人清单</h2><span class="tag" id="count"></span></div>
 <form id="form"><input id="title" required maxlength="180" aria-label="任务内容" placeholder="输入下一项研究任务"><button class="btn">＋ 添加</button></form>
 <div id="tasks"></div><p id="error" role="status" class="danger"></p>
 <div class="btns section"><button class="btn light" id="export">导出清单 ↓</button><button class="btn light" id="import">导入清单 ↑</button><input id="file" type="file" accept=".json" hidden></div>
 <p class="note">导入时按标题合并，保留本地同名任务。换设备前可导出 JSON 备份。</p></section>
 <section class="panel" style="align-self:start"><h3>GitHub 协作</h3><p>需要跨设备跟踪或讨论的事项，可在公开仓库新建 Issue。公开内容由你在 GitHub 提交，个人清单不会自动上传。</p>
 <div class="btns section"><a class="btn" href="${repo}/issues" target="_blank" rel="noopener">查看 Issues ↗</a><a class="btn light" href="${repo}/issues/new" target="_blank" rel="noopener">新建 Issue ↗</a></div>
 <p class="note">公开仓库仅含研究网页与筛选后的仿真结果。请勿提交访问凭据或私有实验资料。</p></section></div>`;
  function update(persist = true) {
    if (persist) {
      try {
        localStorage.setItem(key, JSON.stringify(tasks));
        storageOK = true;
      } catch {
        storageOK = false;
      }
    }
    $('#error').textContent = storageOK ? '' : '当前浏览器无法保存，请在离开前导出。';
    $('#count').textContent = `已完成 ${tasks.filter((t) => t.status === 2).length} / ${tasks.length}`;
    $('#tasks').replaceChildren();
    tasks.forEach((t, i) => {
      const row = document.createElement('div');
      row.className = 'task' + (t.status === 2 ? ' done' : '');
      row.innerHTML = `<span class="text"></span><select aria-label="任务 ${i + 1} 状态">${states.map((s, j) => `<option value="${j}">${s}</option>`).join('')}</select><button class="link">编辑</button><button class="danger">删除</button>`;
      row.firstChild.textContent = t.title;
      const sel = row.querySelector('select');
      sel.value = t.status;
      sel.onchange = () => {
        t.status = +sel.value;
        update();
      };
      row.querySelector('.link').onclick = () => {
        const v = prompt('编辑研究任务', t.title)?.trim();
        if (v && v.length <= 180) {
          t.title = v;
          update();
        } else if (v) $('#error').textContent = '标题最多 180 字。';
      };
      row.lastChild.onclick = () => {
        if (confirm('删除这项任务？')) {
          tasks.splice(i, 1);
          update();
        }
      };
      $('#tasks').append(row);
    });
  }
  $('#form').onsubmit = (e) => {
    e.preventDefault();
    const title = $('#title').value.trim();
    if (!title) return;
    if (tasks.length >= 500) {
      $('#error').textContent = '清单已满。';
      return;
    }
    tasks.push({ title, status: 0 });
    $('#title').value = '';
    update();
  };
  $('#export').onclick = () => save('grain-cdpr-tasks', tasks);
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (f.size > 1000000) throw Error();
      const list = JSON.parse(await f.text());
      if (!valid(list)) throw Error();
      const titles = new Set(tasks.map((t) => t.title)),
        next = [...tasks];
      for (const { title, status } of list)
        if (!titles.has(title)) {
          next.push({ title, status });
          titles.add(title);
        }
      if (!valid(next)) throw Error();
      tasks = next;
      update();
    } catch {
      $('#error').textContent = '导入失败，请检查 JSON 格式与清单数量。';
    }
    e.target.value = '';
  };
  update(false);
}
function render() {
  cancelAnimationFrame(animation);
  const id = location.hash.slice(1),
    exp = routes.includes(id);
  const route = exp ? 'experiments' : ['progress', 'manage'].includes(id) ? id : 'home';
  document.querySelectorAll('nav a').forEach((a) => {
    const active = a.hash === '#' + route;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (exp) experiments(id);
  else if (id === 'progress') progress();
  else if (id === 'manage') manage();
  else home();
  window.scrollTo(0, 0);
}
main.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-group]');
  if (!b) return;
  const i = +b.dataset.id;
  switch (b.dataset.group) {
    case 'route':
      location.hash = routes[i];
      break;
    case 'load':
      load = i;
      bars();
      break;
    case 'scenario':
      scenario = i;
      planning();
      break;
  }
});
window.addEventListener('hashchange', render);
render();
