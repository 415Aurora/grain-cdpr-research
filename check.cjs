const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = {};
const dir = process.argv[2] || __dirname + '/docs';
require(dir + '/data.js');
const d = window.RESEARCH;
assert.equal(d.layouts.length, 8);
assert.equal(d.topo.length, 7);
assert.equal(d.anchors.length, 4);
assert.equal(d.exits.length, 4);
assert.equal(
  d.audit,
  d.topo.reduce((n, x) => n + x.trials, 0),
);
assert.equal(d.scenarios.length, 3);
for (const r of d.topo) {
  for (const a of Object.values(r.grids)) {
    assert.equal(new Set(a.map(String)).size, a.length);
    assert(a.flat().every((v) => Number.isInteger(v) && v >= 0 && v < 36));
  }
}
for (const s of d.scenarios) {
  assert.equal(s.cells.length, s.target_area_m2);
  assert(Math.abs(s.target_fraction - s.covered_target_m2 / s.target_area_m2) < 1e-9);
  assert(Math.abs(s.floor_fraction - s.swept_area_m2 / 1296) < 1e-9);
}
assert.equal(d.path[0][0], 0);
assert(Math.abs(d.path.at(-1)[0] - d.scenarios[0].duration_s) < 0.00001);
d.path.forEach((r, i) => {
  assert(r.length === 8 && r.every(Number.isFinite));
  if (i) assert(r[0] > d.path[i - 1][0]);
});
for (const [i, m] of d.moves.entries()) {
  assert.equal(m.samples, m.curve.length);
  const name = i ? 'trajectory_demo' : 'trajectory_baseline';
  const csv = fs.readFileSync(dir + '/' + name + '.csv', 'utf8');
  assert.equal(csv.trim().split('\n').length, m.samples + 1);
}
if (d.design) {
  assert.equal(
    fs
      .readFileSync(dir + '/sensitivity.csv', 'utf8')
      .trim()
      .split('\n').length,
    d.sensitivityCount + 1,
  );
  assert.equal(d.design.length, new Set(d.design.map((r) => r[0] + r[1])).size);
  assert.equal(
    fs
      .readFileSync(dir + '/design.csv', 'utf8')
      .trim()
      .split('\n').length,
    d.design.length + 1,
  );
  for (const r of d.design) assert(r[6] >= 0 && r[6] <= 1 && r[10] > 0);
  if (d.referenceCount !== undefined) {
    const references = fs.readFileSync(dir + '/references.csv', 'utf8').trim().split('\n');
    assert.equal(references.length, d.referenceCount + 1);
    assert(d.referenceCount > 0);
    for (const r of d.design) {
      const width = d.design[0].length;
      assert([21, 25].includes(width));
      assert.equal(r.length, width);
      assert.deepEqual(r.slice(18, 21), [0.05, 500, 550]);
      if (width === 25) {
        const [area, outside, missed, bound] = r.slice(21);
        assert(area > 0 && area <= bound + 1e-5);
        assert(Math.abs(area + outside - 1296) < 1e-5);
        assert(Math.abs(r[5] + missed - area) < 1e-5);
      }
      assert(r[11] > 0 && r[12] >= 0 && r[17] >= r[12] - 1e-3);
      assert(r.slice(13, 17).every(Number.isInteger));
      assert(r[13] > 0 && r[14] >= r[13]);
      assert(r[16] >= 0 && r[16] <= r[13] && r[16] <= r[15] && r[15] <= r[14]);
      assert.equal(r[16] === 0, r[15] === 0);
    }
  }
}
if (d.dynamics) {
  const { levels, trials } = d.dynamics;
  assert(d.sources.dynamics && levels.length && trials.length);
  assert.equal(trials.filter(r => r.profile === 'retimed').length, d.design.length);
  assert.equal(new Set(trials.map(r => r.name + ':' + r.profile)).size, trials.length);
  for (const r of trials) {
    assert(d.design.some(([layout, mode]) => r.name === layout + '-' + mode));
    assert(['guarded', 'tracked', 'rapid', 'stress', 'retimed', 'half_step', 'standard_jerk',
      'lighter', 'heavier', 'adaptive', 'adaptive_low', 'adaptive_high', 'adaptive_half'].includes(r.profile));
    if ('command' in r) {
      assert(r.command > 0 && r.jerk >= 0 && r.jerkFraction > 0 && r.jerkFraction <= 1);
      assert(Number.isFinite(r.extraGuard) && r.extraGuard >= 0);
      if (r.profile.startsWith('adaptive')) assert(r.extraGuard > 0 && r.method === 'forward');
      if (['heavier', 'adaptive_high', 'adaptive_half'].includes(r.profile)) assert(r.load > r.command);
      if (['lighter', 'adaptive_low'].includes(r.profile)) assert(r.load < r.command);
      if (r.profile === 'stress') assert(Math.abs(r.load - r.command) < 1e-6);
    }
    assert(r.prefix >= 0 && r.prefix <= 1 && (r.route === null || Math.abs(r.prefix - r.route) < 1e-9));
    assert(r.load > 0 && r.seconds > 0 && r.tilt >= 0 && r.guard >= 0 && r.inset >= 0 && r.ramp > 0);
    assert(r.route === null || (r.passed === r.total && r.route > 0 && r.route <= 1));
    assert.equal(r.scan.length, levels.length);
    r.scan.forEach(([n, area, prefix], i) => {
      assert(prefix >= 0 && prefix <= r.prefix + 1e-9 && (area === null || Math.abs(prefix - area) < 1e-9));
      assert(n <= r.passed && (area === null || (area === r.route && n === r.total)));
      if (i) {
        assert(n >= r.scan[i - 1][0]);
        if (r.scan[i - 1][1] !== null) assert.equal(area, r.route);
      }
    });
  }
}
if (d.attitude) {
  const { layouts, groups } = d.attitude;
  assert(d.sources.attitude && d.dynamics);
  assert.deepEqual(Object.keys(d.attitude).sort(), ['groups', 'layouts']);
  assert.deepEqual(layouts.map(r => r[0]), 'C4 C4R C6X C6Y C6S C8 C8P C8L C8S C8M'.split(' '));
  for (const r of layouts) {
    assert.equal(r.length, 6);
    const [, count, reserve, fraction, work, travel] = r;
    assert([count, reserve, work, travel].every(n => Number.isInteger(n) && n >= 0));
    assert(count <= 1369 && reserve <= count && work <= 51 && travel <= 50);
    assert(Number.isFinite(fraction) && fraction >= 0 && fraction <= 1);
  }
  assert.deepEqual(Object.keys(groups).sort(), ('mechanisms planned topology mass compliance disturbances ' +
    'capacity latency slew convergence sensors fallback cable_delay amplitude route_stops planned_stops matched_mpc').split(' ').sort());
  for (const pair of Object.values(groups)) {
    assert(pair.length === 2 && pair.every(Number.isInteger));
    assert(pair[1] > 0 && pair[0] >= 0 && pair[0] <= pair[1]);
  }
}
if (d.motion) {
  assert(d.attitude && d.motion.length === 21);
  const distinct = new Set();
  for (const r of d.motion) {
    assert.deepEqual(Object.keys(r).sort(), 'angle_deg bounds lagMs load_N max_tension_N min_tension_N model passed step_s support_Nm tilt_deg'.split(' '));
    assert(['paired', 'passive', 'feedback'].includes(r.model));
    assert([8, 25].includes(r.lagMs) && [450, 500, 550].includes(r.load_N));
    assert([-2, 0, 2].includes(r.angle_deg) && [0.001, 0.0005, 0.00025].includes(r.step_s));
    assert.equal(typeof r.passed, 'boolean');
    assert([r.support_Nm, r.tilt_deg, r.min_tension_N, r.max_tension_N].every(x => Number.isFinite(x) && x >= 0));
    assert(r.min_tension_N <= r.max_tension_N);
    assert(r.bounds.length === 6 && r.bounds.every(x => Number.isFinite(x) && x >= 0 && x <= 1));
    for (const i of [0, 2, 4]) {
      assert(r.bounds[i] <= r.bounds[i + 1]);
      if (i) assert(r.bounds[i] <= r.bounds[i - 2] && r.bounds[i + 1] <= r.bounds[i - 1]);
    }
    distinct.add([r.model, r.lagMs, r.load_N, r.angle_deg, r.step_s].join(':'));
  }
  assert.equal(distinct.size, d.motion.length);
  assert.equal(d.motion.filter(r => r.model === 'paired').length, 9);
  assert.equal(d.motion.filter(r => r.model === 'passive').length, 1);
}
if (d.compensation) {
  assert(d.motion && d.compensation.length === 24);
  d.compensation.forEach((wave, i) => {
    assert.deepEqual(Object.keys(wave).sort(), i < 16 ? ['baseline', 'corrected', 'force', 'heading'] :
      ['corrected', 'force', 'heading']);
    assert([wave.force, wave.heading].every(v => Number.isFinite(v) && v > 0));
    for (const metrics of i < 16 ? [wave.baseline, wave.corrected] : [wave.corrected]) {
      assert(Array.isArray(metrics) && metrics.length === 4 && typeof metrics[3] === 'boolean');
      assert(metrics.slice(0, 3).every(v => Number.isFinite(v) && v >= 0));
      if (metrics[3]) assert(metrics[0] <= 1.000001 && metrics[1] <= 1000.000001 && metrics[2] <= 0.300001);
    }
  });
}
if (d.forward) {
  assert(d.attitude && d.forward.length === 15);
  const settings = new Set();
  for (const r of d.forward) {
    assert.deepEqual(Object.keys(r).sort(), 'cap delayMs drive_clear mode noise passed pose_passed rampMs shiftMs slew_ok trim'.split(' '));
    assert(['scheduled', 'mpc', 'driven', 'reactive', 'slope'].includes(r.mode));
    assert([0, 600, 1000].includes(r.rampMs) && [700, 900].includes(r.cap));
    assert([1000, 4000, 8000].includes(r.trim) && [0, 1].includes(r.noise));
    assert([5, 10].includes(r.delayMs) && [0, 50].includes(r.shiftMs));
    settings.add([r.mode, r.rampMs, r.cap, r.trim, r.delayMs, r.shiftMs, r.noise].join(':'));
    const counts = [r.pose_passed, r.drive_clear, r.slew_ok];
    assert([...counts, r.passed].every(n => Number.isInteger(n) && n >= 0 && n <= 102));
    assert(r.passed <= Math.min(...counts) && r.passed >= counts.reduce((a, b) => a + b) - 204);
  }
  assert.equal(settings.size, d.forward.length);
  const trend = d.forward.filter(r => r.mode === 'slope');
  assert.deepEqual(trend.map(r => [r.rampMs, r.cap, r.noise, r.delayMs, r.shiftMs]).sort(),
    [[1000, 700, 0, 5, 0], [1000, 700, 1, 5, 50], [1000, 700, 1, 10, 50], [0, 900, 0, 5, 0]].sort());
}
if (d.cable) {
  const { areas, comparison } = d.cable;
  const ids = ['C6S', 'C8P', 'C8L', 'C8M', 'C8S'];
  assert(d.attitude && areas.length === 5 && comparison.length === 80);
  assert.deepEqual(areas.map(r => r.layout), ids);
  for (const r of areas) {
    assert.deepEqual(Object.keys(r).sort(), ['gapMm','layout','lower','margin','passes','seconds','upper']);
    assert([r.seconds,r.lower,r.upper,r.gapMm,r.margin].every(v => Number.isFinite(v) && v >= 0));
    assert(Number.isInteger(r.passes) && r.passes > 0 && r.seconds > 0);
    assert(r.lower > 0 && r.lower <= r.upper && r.upper <= 1296);
  }
  const seen = new Set();
  for (const r of comparison) {
    assert.deepEqual(Object.keys(r).sort(), 'flags layout max_tension_N min_tension_N platform_jerk_m_s3 recovery slew_N_s stepMs test tilt_deg'.split(' '));
    assert(ids.includes(r.layout) && [1, 0.5].includes(r.stepMs));
    assert(['match','drop','servo','fast','soft25','soft50','soft75','soft'].includes(r.test));
    seen.add([r.layout,r.test,r.stepMs].join(':'));
    assert(r.flags.every(v => ['low','platform_accel','platform_jerk','slew'].includes(v)));
    assert([r.min_tension_N,r.max_tension_N,r.tilt_deg,r.slew_N_s,r.platform_jerk_m_s3]
      .every(v => Number.isFinite(v) && v >= 0));
    assert(r.min_tension_N <= r.max_tension_N);
    assert(r.recovery === null || (Number.isFinite(r.recovery) && r.recovery >= 0));
    if (!r.flags.length) assert(r.slew_N_s <= 1000.000001 && r.platform_jerk_m_s3 <= 1.000001);
  }
  assert.equal(seen.size, comparison.length);
}
if (d.flotation) {
  assert(d.cable && d.sources.flotation && d.flotation.length === 72);
  const seen = new Set();
  for (const row of d.flotation) {
    const [layout, mu, blade, geometry, ...counts] = row;
    assert(['C4F', 'C4R', 'C4', 'C4W'].includes(layout) && [0, 0.2, 0.4].includes(mu));
    assert([0, 100, 150, 250, 500, 550].includes(blade));
    assert(Number.isInteger(geometry) && geometry > 0 && geometry <= 1369);
    assert(counts.length === 5 && counts.every(n => Number.isInteger(n) && n >= 0 && n <= geometry));
    seen.add([layout, mu, blade].join(':'));
  }
  assert.equal(seen.size, 72);
}
if (d.supportBands) {
  assert(d.flotation);
  assert.deepEqual(d.supportBands.map(r => r[0]), [350, 400, 450, 500, 550, 600]);
  for (const [, cells] of d.supportBands) {
    assert.equal(cells.length, 7);
    for (const flags of cells) {
      assert.equal(flags.length, 3);
      assert(flags.every(n => n === 0 || n === 1));
    }
  }
}
if (d.landings) {
  assert(d.flotation && d.landings.length === 3);
  for (const group of d.landings) {
    assert.equal(group.length, 35);
    group.forEach(([y, distance, ...flags], i) => {
      assert.equal(y, 15 + Math.floor(i / 5));
      assert.equal(distance, [1.8, 3, 4, 5, 6][i % 5]);
      assert(flags.length === 4 && flags.every(n => n === 0 || n === 1));
    });
  }
}
if (d.bladeEntry) {
  assert(d.landings && d.bladeEntry.length === 96);
  d.bladeEntry.forEach(([y, duration, cap, ...flags], i) => {
    assert.equal(y, 15 + Math.floor(i / 24));
    assert.equal(duration, [7.5, 9, 10][Math.floor(i / 8) % 3]);
    assert.equal(cap, 24 + 4 * (i % 8));
    assert(flags.length === 5 && flags.every(n => n === 0 || n === 1));
  });
}
if (d.routeTiming) {
  assert(d.flotation && d.routeTiming.length === 4);
  d.routeTiming.forEach((r,i) => {
    assert(r.length === 7 && r.every(Number.isFinite));
    const [center, duration, count, share, tension, error, jerk] = r;
    assert.equal(center, Math.floor(i / 2));
    assert.equal(duration, i % 2 ? 14 : 9);
    assert(Number.isInteger(count) && count >= 0 && count <= 64);
    assert(share >= 0 && share <= 100 && tension >= 0 && error >= 0 && jerk >= 0);
    if (count === 64) assert(share >= 70 && tension >= 150 && error <= 10 && jerk <= 1);
  });
}
if (d.swaths) {
  assert(d.routeTiming && d.swaths.length === 4);
  for (const group of d.swaths) {
    assert.equal(group.length, 9);
    for (const row of group) {
      assert(row.length === 7 && row.every(Number.isFinite));
      const [pass, share, area, ...depths] = row;
      assert((pass === 1 || pass === 0) && share >= (pass ? 70 : 0) && share <= 100);
      assert(area >= 0 && area <= 18 && depths.every(n => n >= 0 && n <= 400));
    }
  }
}
if (d.recovery) {
  assert(d.routeTiming && d.recovery.length === 3);
  for (const grid of d.recovery) {
    assert.equal(grid.length, 9);
    grid.forEach((rows, i) => {
      assert.equal(rows.length, 4);
      for (const [pass, share, tension, jerk, ...times] of rows) {
        assert(pass === 0 || pass === 1);
        assert([share, tension, jerk].every(x => Number.isFinite(x) && x >= 0));
        if (pass) assert(share >= 70 && tension >= 150 && jerk <= 1);
        assert(times.length === 4 && times.every(t => t === null ||
          (Number.isFinite(t) && t >= 0 && t <= 5.842)));
        if (!i) assert(times.every(t => t === 0));
      }
    });
  }
}
console.log('Verified snapshot', d.version, d.audit, 'cases and', d.path.length, 'frames');
