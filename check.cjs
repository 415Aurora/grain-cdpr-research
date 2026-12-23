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
}
console.log('Verified snapshot', d.version, d.audit, 'cases and', d.path.length, 'frames');
