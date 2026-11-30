// node tests/state.test.mjs  (run from app)
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { indexData, stationStates, stationHistory } from '../src/state.js';

const data = JSON.parse(readFileSync(new URL('../data/observations_B_2025-07-30.json', import.meta.url)));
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

// spot checks against the data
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
// same location through time: history row holds that station's own observation in each traversal
for (const s of data.stations) {
  const h = stationHistory(index, s.station);
  assert.equal(h.length, index.traversals.length);
  h.forEach((cell, i) => {
    assert.equal(cell.trav.id, index.traversals[i].id);
    if (cell.obs) { assert.equal(cell.obs.station, s.station); assert.equal(cell.obs.trav, cell.trav.id); }
  });
}
const h30 = stationHistory(index, 30).map((c) => (c.obs ? c.obs.nVisits : '-'));
console.log(`station 30 visits by traversal: ${h30.join(' ')}`);
console.log(`ok: ${checks} station-state checks over ${index.traversals.length} traversals; ` +
  `station 1 on the return pass is ${sBack.get(1).ageMin.toFixed(0)} min old, station 35 ${sBack.get(35).ageMin.toFixed(0)} min`);
