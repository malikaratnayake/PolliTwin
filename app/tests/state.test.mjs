// node app/tests/state.test.mjs   (or: npm test)
// Data-logic checks for src/state.js on every tunnel-day listed in data/datasets.json, spot checks
// against known observations (Tunnel B, 30 July), the traversal-replay motion model, the shared clock
// that shows both tunnels at one time, and the site layout (data/site_layout.json) that places them.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { indexData, stationStates, stationStatesAt, stationHistory, robotXAt, traversalAt, stepTraversal,
  stationDistances } from '../src/state.js';
import { applySite, SITE, GEOM, rowZ, northX, southX, tunnelOfRow, tunnelRows } from '../src/config.js';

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

// ---------------------------------------------------------------- shared clock (both tunnels, one time)
{
  let n = 0;
  for (const day of ['2025-07-29', '2025-07-30']) {
    const idx = Object.fromEntries(['A', 'B'].map((t) => [t, indexData(load(`data/observations_${t}_${day}.json`))]));
    for (const [id, index] of Object.entries(idx)) {
      const other = idx[id === 'A' ? 'B' : 'A'];
      index.traversals.forEach((trav, i) => {
        // stepping a tunnel to the end of traversal i: the other tunnel is in the traversal it was in then
        const k = traversalAt(other, trav._end);
        if (k >= 0) assert.ok(other.traversals[k]._start <= trav._end && (k + 1 === other.traversals.length || other.traversals[k + 1]._start > trav._end));
        else assert.ok(other.traversals[0]._start > trav._end);
        const st = stationStatesAt(other, k, trav._end);
        for (const s of st.values()) {
          if (s.obs) assert.ok(s.obs._t <= trav._end, 'the other tunnel never shows an observation from after the shared time');
          if (s.state === 'current') assert.equal(s.obs.trav, other.traversals[k].id);
          n++;
        }
        // the stepped tunnel itself, at its own traversal end, is unchanged from the single-tunnel logic
        assert.deepEqual([...stationStatesAt(index, i, trav._end)].map(([k2, v]) => [k2, v.state, v.obs && v.obs.id]),
          [...stationStates(index, i)].map(([k2, v]) => [k2, v.state, v.obs && v.obs.id]));
        // stepping: next from a traversal end goes to the following one; prev to the previous one (wrapping)
        const m = index.traversals.length;
        assert.equal(stepTraversal(index, i, trav._end, 1), (i + 1) % m);
        assert.equal(stepTraversal(index, i, trav._end, -1), (i - 1 + m) % m);
        // from inside a traversal (shared time set by the other tunnel), next goes to its own end
        assert.equal(stepTraversal(index, i, trav._start, 1), i);
      });
      const before = index.traversals[0]._start - 1;
      assert.equal(traversalAt(index, before), -1);
      for (const s of stationStatesAt(index, -1, before).values()) assert.notEqual(s.state, 'current');
    }
  }
  console.log(`ok: shared clock: ${n} station states in the other tunnel, at every traversal end, on both days`);
}

// ---------------------------------------------------------------- site layout (data/site_layout.json)
{
  const layout = load('data/site_layout.json');
  applySite(layout);
  const { A, B } = layout.monitored;
  assert.equal(SITE.nTunnels, 25);
  assert.deepEqual([A.cropRow, A.tunnel, B.cropRow, B.tunnel], [48, 16, 24, 8]);
  assert.equal(tunnelOfRow(24), 8); assert.equal(tunnelOfRow(48), 16);
  assert.deepEqual(tunnelRows(8), [22, 23, 24]); assert.deepEqual(tunnelRows(16), [46, 47, 48]);
  assert.deepEqual(tunnelRows(25), [73, 74, 75]);
  // the north-end line passes through both monitored rows' north-end markers
  for (const m of [A, B]) {
    assert.ok(Math.abs(northX(m.cropRow) - m.northEnd.x) < 0.01, 'north end on the north-end line');
    assert.ok(Math.abs(rowZ(m.cropRow) - m.northEnd.z) < 0.01, 'row on its derived across-row position');
    assert.ok(Math.abs(southX(m.cropRow) - m.southEndX) < 0.01);
    assert.ok(m.southEndX - m.northEnd.x > m.northEndToSouthmostStationM, 'all stations inside the drawn tunnel');
  }
  // 24 crop rows between B and A; tunnels do not overlap and the track fits inside the tunnel
  assert.ok(Math.abs((rowZ(48) - rowZ(24)) / 24 - layout.rowPitchM) < 1e-9);
  assert.ok(2 * GEOM.halfWidth < 3 * SITE.pitch && GEOM.trackZ < GEOM.halfWidth && GEOM.rowZ[2] < GEOM.trackZ);
  // distances: the north-end distance is the published distance_from_north_end_m
  for (const [id, m] of [['A', A], ['B', B]]) {
    const data = load(`data/observations_${id}_2025-07-30.json`);
    const ends = { northM: m.northEndToNorthmostStationM, southM: m.southEndX - m.northEnd.x };
    const xs = data.stations.map((s) => s.x);
    const far = data.stations.find((s) => s.x === Math.max(...xs));
    assert.ok(Math.abs(stationDistances(far, data.meta, ends).fromNorthM - m.northEndToSouthmostStationM) < 0.051);
    const near = data.stations.find((s) => s.x === 0);
    const d = stationDistances(near, data.meta, ends);
    assert.equal(d.nearestEnd, 'north');
    assert.equal(d.fromNorthM, m.northEndToNorthmostStationM);
    assert.equal(d.rowHiveM, { A: 55, B: 120 }[id]);
  }
  // hives: derived point west of both rows (the side of increasing crop-row numbers) and nearer the north ends
  assert.ok(layout.hive.z > rowZ(48) && layout.hive.x < 20);
  console.log(`ok: site layout: row pitch ${layout.rowPitchM} m, tunnel pitch ${layout.tunnelPitchM} m; Row B north end ` +
    `${B.northEnd.x.toFixed(2)} m along, ${(-B.northEnd.z).toFixed(1)} m across from Row A's`);
}

console.log(`ok: ${total} station-state checks over ${datasets.length} tunnel-days; replay model checks pass`);
