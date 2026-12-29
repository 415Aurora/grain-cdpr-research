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
console.log('Verified snapshot', d.version, d.audit, 'cases and', d.path.length, 'frames');
