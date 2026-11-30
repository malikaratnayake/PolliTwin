// node app/tests/state.test.mjs   (or: npm test)
// Data-logic checks for src/state.js on every tunnel-day listed in data/datasets.json, spot checks
// against known observations (Tunnel B, 30 July), and the traversal-replay motion model.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { indexData, stationStates, stationHistory, robotXAt } from '../src/state.js';

const load = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url)));
const datasets = load('data/datasets.json');
assert.equal(datasets.length, 4, 'four tunnel-days are listed');

// ---------------------------------------------------------------- generic checks, every tunnel-day
let total = 0;
for (const { file, label } of datasets) {
  const data = load(file);
  const index = indexData(data);
  const ids = new Set(data.observations.map((o) => o.id));
  let checks = 0;

  index.traversals.forEach((trav, i) => {
    const states = stationStates(index, i);
    assert.equal(states.size, data.stations.length);
    for (const [station, s] of states) {
      if (s.obs) {
        assert.ok(ids.has(s.obs.id), 'every displayed observation is a real station visit');
        assert.equal(s.obs.station, station, 'observation belongs to its station');
        assert.ok(s.obs._t <= trav._end, 'never shows an observation from after the selected traversal');
        assert.ok(s.ageMin >= 0);
      }
      if (s.state === 'current') assert.equal(s.obs.trav, trav.id);
      if (s.state === 'older') assert.notEqual(s.obs.trav, trav.id);
      if (s.state === 'none') {
        assert.ok(!data.observations.some((o) => o.station === station && o._t <= trav._end));
      }
      checks++;
    }
    const current = [...states.values()].filter((s) => s.state === 'current').length;
    assert.equal(current, new Set(data.observations.filter((o) => o.trav === trav.id).map((o) => o.station)).size);
  });

  // same location through time: a history row holds that station's own observation in each traversal
  for (const s of data.stations) {
    const h = stationHistory(index, s.station);
    assert.equal(h.length, index.traversals.length);
    h.forEach((cell, i) => {
      assert.equal(cell.trav.id, index.traversals[i].id);
      if (cell.obs) { assert.equal(cell.obs.station, s.station); assert.equal(cell.obs.trav, cell.trav.id); }
    });
  }

  // replay: the robot is at each station when its clip starts and never leaves the recorded span
  const xs = data.stations.map((s) => s.x);
  const [xMin, xMax] = [Math.min(...xs), Math.max(...xs)];
  for (const trav of index.traversals) {
    const obs = data.observations.filter((o) => o.trav === trav.id).sort((a, b) => a._t - b._t);
    const speed = data.meta.robotSpeedMs[trav.direction] || 0.115;
    for (const o of obs) assert.equal(robotXAt(obs, o._t, speed, data.meta.robotHoldS), o.x);
    for (let t = obs[0]._t; t <= obs.at(-1)._t; t += 5000) {
      const x = robotXAt(obs, t, speed, data.meta.robotHoldS);
      assert.ok(x >= xMin - 1e-9 && x <= xMax + 1e-9, `robot stays on the row (${trav.id})`);
    }
  }

  console.log(`ok: ${label}: ${checks} station-state checks over ${index.traversals.length} traversals`);
  total += checks;
}

// ---------------------------------------------------------------- spot checks, Tunnel B 30 July
{
  const data = load('data/observations_B_2025-07-30.json');
  const index = indexData(data);
  const t0 = stationStates(index, 0);                       // 09:14-09:22, partial first pass
  assert.equal([...t0.values()].filter((s) => s.state === 'none').length, data.stations.length - 9);
  const iC = index.traversals.findIndex((t) => t.id === 'B_20250730_T05');
  const sC = stationStates(index, iC).get(30);
  assert.equal(sC.state, 'current');
  assert.equal(sC.obs.id, 'Row_B_20250730_S_30_C0_131048');
  assert.equal(sC.obs.nVisits, 3);
  const sBack = stationStates(index, iC + 1);               // return pass skips the terminal stations
  assert.equal(sBack.get(1).state, 'older');
  assert.equal(sBack.get(35).state, 'older');
  const h30 = stationHistory(index, 30).map((c) => (c.obs ? c.obs.nVisits : '-'));
  console.log(`station 30 (B, 30 Jul) visits by traversal: ${h30.join(' ')}; on the return pass station 1 is ` +
    `${sBack.get(1).ageMin.toFixed(0)} min old, station 35 ${sBack.get(35).ageMin.toFixed(0)} min`);
}

// ---------------------------------------------------------------- replay motion model (synthetic)
{
  const obs = [{ x: 0, _t: 0 }, { x: 10, _t: 200_000 }];
  // 10 m at 0.1 m/s = 100 s of travel: holds until t = 100 s, then arrives as the next clip starts
  assert.equal(robotXAt(obs, -5, 0.1, 35), 0, 'before the first clip: at the first station');
  assert.equal(robotXAt(obs, 50_000, 0.1, 35), 0, 'holding');
  assert.equal(robotXAt(obs, 150_000, 0.1, 35), 5, 'half way');
  assert.equal(robotXAt(obs, 200_000, 0.1, 35), 10, 'arrived');
  assert.equal(robotXAt(obs, 999_000, 0.1, 35), 10, 'after the last clip: at the last station');
  // too slow to cover the gap: leaves right after the 35 s hold and still arrives on time
  assert.equal(robotXAt(obs, 117_500, 0.05, 35), 5);
  // return direction
  const back = [{ x: 10, _t: 0 }, { x: 0, _t: 200_000 }];
  assert.equal(robotXAt(back, 150_000, 0.1, 35), 5);
}

console.log(`ok: ${total} station-state checks over ${datasets.length} tunnel-days; replay model checks pass`);
