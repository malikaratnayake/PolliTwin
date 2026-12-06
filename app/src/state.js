// Pure data logic (no three.js, no DOM) so it can be tested with node: see tests/state.test.mjs.
//
// For a selected traversal, each station is in one of three states:
//   'current' - observed during the selected traversal
//   'older'   - not observed during it, but observed earlier that day (age reported)
//   'none'    - not yet observed that day
// The reference time is the last clip of the selected traversal. Nothing is interpolated:
// a station's displayed observation is always a real station visit.

export function parseTime(s) { return new Date(s + 'Z').getTime(); }   // timestamps are local clock; treat uniformly

export function indexData(data) {
  const byStation = new Map();
  for (const s of data.stations) byStation.set(s.station, []);
  for (const o of data.observations) {
    o._t = parseTime(o.t);
    if (!byStation.has(o.station)) byStation.set(o.station, []);
    byStation.get(o.station).push(o);
  }
  for (const list of byStation.values()) list.sort((a, b) => a._t - b._t);
  const traversals = data.traversals.map((t) => ({ ...t, _start: parseTime(t.start), _end: parseTime(t.end) }));
  return { byStation, traversals };
}

export function stationStates(index, travIdx) {
  return stationStatesAt(index, travIdx, index.traversals[travIdx]._end);
}

// State at an arbitrary reference time tRef within (or at the end of) the selected traversal; used
// by the traversal replay, where stations become 'current' as the robot reaches them, and by the
// shared clock, where a second tunnel is shown at the time selected in the first.
// travIdx = -1 means no selectable traversal has started yet: nothing is 'current'.
export function stationStatesAt(index, travIdx, tRef) {
  const trav = travIdx >= 0 ? index.traversals[travIdx] : null;
  const out = new Map();
  for (const [station, list] of index.byStation) {
    const inTrav = trav ? list.filter((o) => o.trav === trav.id && o._t <= tRef) : [];
    if (inTrav.length) {
      const o = inTrav[inTrav.length - 1];
      out.set(station, { state: 'current', obs: o, ageMin: (tRef - o._t) / 60000 });
      continue;
    }
    let latest = null;
    for (const o of list) if (o._t <= tRef) latest = o;
    out.set(station, latest
      ? { state: 'older', obs: latest, ageMin: (tRef - latest._t) / 60000 }
      : { state: 'none', obs: null, ageMin: null });
  }
  return out;
}

// Shared clock (both tunnels in one scene): the traversal a tunnel is in at time t, i.e. the last
// selectable traversal that started at or before t (-1 if none has started yet). It is 'in progress'
// if t is before its end.
export function traversalAt(index, t) {
  let k = -1;
  index.traversals.forEach((tr, i) => { if (tr._start <= t) k = i; });
  return k;
}

// Traversal stepping on the shared clock: from the current reference time, 'next' goes to the end of
// the traversal in progress (or of the following one), 'prev' to the end of the previous one. Wraps.
export function stepTraversal(index, travIdx, tRef, dir) {
  const n = index.traversals.length;
  let k;
  if (dir > 0) k = travIdx >= 0 && tRef < index.traversals[travIdx]._end ? travIdx : travIdx + 1;
  else k = travIdx - 1;
  return ((k % n) + n) % n;
}

// Physical-frame distances for a station (x = m from the northernmost station of the row).
//  - north end: published (surveyed north-end marker; the dataset gives each station's distance from
//    it, so fromNorthM = x + the northernmost station's distance from the north end);
//  - south end: NOT documented; ends.southM is the schematic south end of the drawn tunnel, so a
//    distance to it is approximate;
//  - hives: the published distance from this row to the nearest managed hives (meta.hive.rowDistanceM;
//    AGRICAM manuscript: 55 m for Row A, 120 m for Row B). One value per row, shown as context only.
// ends = { northM, southM }: metres from the northernmost station to the north end (published) and
// from the north end to the drawn south end (schematic).
export function stationDistances(station, meta, ends) {
  const fromNorthM = station.x + ends.northM;
  const toSouthM = ends.southM - fromNorthM;
  return {
    fromNorthM,
    toSouthM,
    nearestEndM: Math.min(fromNorthM, toSouthM),
    nearestEnd: fromNorthM <= toSouthM ? 'north' : 'south',
    rowHiveM: (meta.hive && meta.hive.rowDistanceM) ?? null,
  };
}

// Same location, different times: the observation (if any) at a station in each selectable traversal.
export function stationHistory(index, station) {
  const list = index.byStation.get(station) || [];
  return index.traversals.map((t) => {
    const inTrav = list.filter((o) => o.trav === t.id);
    return { trav: t, obs: inTrav.length ? inTrav[inTrav.length - 1] : null };
  });
}

export function fmtClock(t) {        // 'HH:MM' from an ISO-like string
  return t.slice(11, 16);
}

export function describeTraversal(t, i, n) {
  const dir = t.direction === 'out' ? 'outbound' : t.direction === 'back' ? 'return' : '';
  return { label: `${fmtClock(t.start)}–${fmtClock(t.end)}`, detail: `traversal ${i + 1}/${n}${dir ? ' · ' + dir : ''}` };
}

// Robot position along the row (x, metres) at time t (ms) during a traversal replay. obs = the
// traversal's observations sorted by time (each with x and _t). The robot holds at each station for
// `hold` seconds (clip plus sensor lead, meta.robotHoldS), then moves to the next station at `speed`
// m/s (measured per direction, meta.robotSpeedMs), arriving when that station's clip starts. If the
// measured speed cannot cover the gap in time, it leaves right after the hold and arrives on time.
export function robotXAt(obs, t, speed, hold) {
  if (t <= obs[0]._t) return obs[0].x;
  for (let k = 0; k < obs.length - 1; k++) {
    const a = obs[k], b = obs[k + 1];
    if (t >= a._t && t < b._t) {
      const dist = Math.abs(b.x - a.x);
      const depart = Math.max(a._t + hold * 1000, b._t - (dist / speed) * 1000);
      if (t < depart) return a.x;
      return a.x + (b.x - a.x) * Math.min(1, (t - depart) / Math.max(b._t - depart, 1));
    }
  }
  return obs[obs.length - 1].x;
}
