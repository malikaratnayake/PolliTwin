// Prototype immersive pollination twin: the whole polytunnel block (25 tunnels) with both monitored
// rows in one scene, their monitoring stations, station selection, pollination-observation inspection
// and traversal (time) selection on a clock shared by both tunnels. Desktop + WebXR.
import * as THREE from 'three';
import { VRButton } from '../vendor/VRButton.js';
import { GEOM, COLORS, UI, LAYERS, rampColor, applySite, rowZ, northX, tunnelRows, tunnelLabel, northVector } from './config.js';
import { indexData, stationStatesAt, stationHistory, stationDistances, describeTraversal, fmtClock, robotXAt,
  traversalAt, stepTraversal } from './state.js';
import { buildSite, buildTrack, buildStations, styleStation, buildRobot, buildEndMarkers, buildTunnelBoard, drawTunnelBoard,
  buildHives, buildNorthArrow, updateSiteDetail } from './scene.js';
import { createObservationPanel, drawObservationPanel, createTimePanel, drawTimePanel, VIEW_RECT } from './panel.js';
import { createWIM, updateWIM, updateYou } from './wim.js';

const params = new URLSearchParams(location.search);
const showUI = params.get('ui') !== '0';
const showTimebar = showUI || params.get('timebar') === '1';
document.body.classList.toggle('noui', !showUI);
document.getElementById('timebar').style.display = showTimebar ? '' : 'none';

// ---------------------------------------------------------------- renderer, scene, camera rig
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.background);
scene.fog = new THREE.Fog(COLORS.background, 70, 320);
scene.add(new THREE.HemisphereLight('#ffffff', '#b8b09f', 2.4));
const sun = new THREE.DirectionalLight('#ffffff', 1.3);
sun.position.set(-20, 30, 12);
scene.add(sun);

const rig = new THREE.Group();
const camera = new THREE.PerspectiveCamera(Number(params.get('fov') || 62), window.innerWidth / window.innerHeight, 0.05, 700);
camera.position.y = GEOM.eyeHeight;
rig.add(camera);
scene.add(rig);

// ---------------------------------------------------------------- data + scene content
// Both monitored tunnels of the selected day are loaded into one scene of the whole block (25 tunnels).
// URL: day=YYYY-MM-DD, tunnel=A|B (the tunnel the time control starts on). data=<file> (one tunnel-day
// file) sets both. trav=<id> also selects its tunnel (ids start with A_ or B_).
const fetchJSON = async (url) => (await fetch(url)).json();
const layout = await fetchJSON('data/site_layout.json');
applySite(layout);
const datasets = await fetchJSON('data/datasets.json');
const dayOf = (file) => file.match(/_(\d{4}-\d{2}-\d{2})\.json$/)[1];
const tunnelOf = (file) => file.match(/observations_([A-Z])_/)[1];
let day = params.get('day');
let activeId = params.get('tunnel');
const legacy = (params.get('data') || '').match(/observations_([A-Z])_(\d{4}-\d{2}-\d{2})\.json/);
if (legacy) { activeId = activeId || legacy[1]; day = day || legacy[2]; }
const tParam = params.get('trav');
if (tParam && /^[A-Z]_/.test(tParam)) activeId = tParam[0];
const days = [...new Set(datasets.map((d) => dayOf(d.file)))].sort();
if (!days.includes(day)) day = days.includes('2025-07-30') ? '2025-07-30' : days.at(-1);

const T = {};                 // monitored tunnels by id ('A', 'B')
for (const d of datasets.filter((x) => dayOf(x.file) === day)) {
  const id = tunnelOf(d.file);
  const data = await fetchJSON(d.file);
  const mon = layout.monitored[id];
  const rows = tunnelRows(mon.tunnel);
  // local frame: x = 0 at the northernmost station, z = 0 on the tunnel centre line (middle row)
  const group = new THREE.Group();
  group.name = `tunnel-${id}`;
  group.position.set(mon.northEnd.x + mon.northEndToNorthmostStationM, 0, rowZ(rows[1]));
  const ends = { northM: mon.northEndToNorthmostStationM, southM: mon.southEndX - mon.northEnd.x };
  const local = { xN: -ends.northM, xS: ends.southM - ends.northM };
  buildTrack(group, local.xN, local.xS);
  buildEndMarkers(group, local.xN, local.xS);
  const index = indexData(data);
  T[id] = {
    id, k: mon.tunnel, row: mon.cropRow, data, index, group, ends, local,
    label: `${tunnelLabel(id)} · row ${mon.cropRow}`,
    stationObjs: buildStations(group, data.stations, id),
    robot: buildRobot(group),
    board: buildTunnelBoard(group, local.xN),
    travObs: index.traversals.map((tr) => data.observations.filter((o) => o.trav === tr.id).sort((a, b) => a._t - b._t)),
    obsTimes: data.observations.map((o) => o._t).sort((a, b) => a - b),
    travIdx: -1, states: new Map(),
  };
  scene.add(group);
}
const tunnels = Object.values(T).sort((a, b) => a.k - b.k);
// default: the monitored tunnel nearest the hives (where the observer starts)
if (!T[activeId]) activeId = tunnels.reduce((a, b) => (Math.abs(b.group.position.z - layout.hive.z) < Math.abs(a.group.position.z - layout.hive.z) ? b : a)).id;
const site = buildSite(scene, new Set(tunnels.map((t) => t.k)));
const hives = buildHives(scene, layout.hive);
{
  const midRow = Math.round((layout.monitored.A.cropRow + layout.monitored.B.cropRow) / 2);
  buildNorthArrow(scene, northX(midRow) - 4, rowZ(midRow), northVector());
}
const active = () => T[activeId];

const guide = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineDashedMaterial({ color: COLORS.ink2, dashSize: 0.25, gapSize: 0.18 }));
guide.visible = false;
scene.add(guide);

// day selector (reloads with the chosen day; the tunnel the time control is on is kept)
{
  const sel = document.getElementById('day');
  for (const d of days) {
    const o = document.createElement('option');
    o.value = d;
    o.textContent = new Date(d + 'T00:00:00Z').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    if (d === day) o.selected = true;
    sel.appendChild(o);
  }
  sel.onchange = () => { location.search = `?day=${sel.value}&tunnel=${activeId}`; };
  const go = document.getElementById('goto');
  for (const [v, label] of [['', 'Go to…'], ['hives', 'Managed hives'], ['site', 'Site overview'],
    ...tunnels.map((t) => [t.id, `${tunnelLabel(t.id)} entrance`])]) {
    const o = document.createElement('option');
    o.value = v; o.textContent = label;
    go.appendChild(o);
  }
  go.onchange = () => {
    if (go.value === 'site' || go.value === 'hives') setView(go.value, null);
    else if (T[go.value]) { selectStation(null); setActive(go.value); setView('entrance', null); }
    go.value = '';
  };
}
const leader = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: COLORS.ink2 }));
leader.visible = false;
scene.add(leader);
const panel = createObservationPanel();
scene.add(panel.mesh);
const timePanel = createTimePanel();
timePanel.mesh.visible = false;
scene.add(timePanel.mesh);

// world-in-miniature of the block (overview + travel); in front of the viewer on desktop, in hand in VR
const wim = createWIM(tunnels.map((t) => ({ id: t.id, k: t.k, group: t.group, stations: t.data.stations })), layout.hive);
const WIM_DESK = { pos: [0.04, -0.3, -1.0], rotX: 1.05, scale: 0.85 };
wim.group.position.set(...WIM_DESK.pos);
wim.group.rotation.x = WIM_DESK.rotX;
wim.group.scale.setScalar(WIM_DESK.scale);
camera.add(wim.group);
wim.group.visible = showUI ? params.get('map') !== '0' : params.get('map') === '1';

let layerIdx = Math.max(0, LAYERS.findIndex((l) => l.id === params.get('layer')));
let playback = null;        // { tunnel, station, obsId, frame } while the camera-view clip is playing

let selected = null;        // { tunnel, station }
let refT = null;            // shared reference time (ms) for both tunnels: end of the selected traversal, or the replay time
let replay = null;          // { tunnel, travIdx, obs, t, end, speed, hold, sig }

function clockOf(t) { return fmtClock(new Date(t).toISOString()); }
const statesByTunnel = () => new Map(tunnels.map((t) => [t.id, t.states]));

function restyleAll() {
  for (const t of tunnels) for (const [st, obj] of t.stationObjs) styleStation(obj, t.states.get(st), LAYERS[layerIdx]);
  updateWIM(wim, statesByTunnel(), LAYERS[layerIdx], selected);
}

// What the shared clock shows in a tunnel, for the time bar and the board above its entrance.
function tunnelStatus(t) {
  const n = t.index.traversals.length;
  if (t.travIdx < 0) return { label: '–', detail: `no traversal yet at ${clockOf(refT)}`, short: `no traversal yet at ${clockOf(refT)}` };
  const tr = t.index.traversals[t.travIdx];
  const d = describeTraversal(tr, t.travIdx, n);
  const running = refT < tr._end;
  return { label: d.label, detail: d.detail + (running ? ` · in progress at ${clockOf(refT)}` : ''),
    short: `traversal ${t.travIdx + 1}/${n} · ${d.label}${running ? ` · in progress at ${clockOf(refT)}` : ''}` };
}
function updateTimeLabel() {
  const t = active();
  const st = tunnelStatus(t);
  document.getElementById('tlabel').textContent = st.label;
  document.getElementById('tdetail').textContent = `${tunnelLabel(t.id)} · ${st.detail}`;
  drawTimePanel(timePanel, st.label, `${tunnelLabel(t.id)} · ${st.detail}`, LAYERS[layerIdx].label);
}
function drawBoards() {
  for (const t of tunnels) {
    drawTunnelBoard(t.board, tunnelLabel(t.id), `crop row ${t.row} · AGRICAM Row ${t.id}`, tunnelStatus(t).short, t.id === activeId);
  }
}
function setActive(id) {
  if (!T[id] || id === activeId) return;
  activeId = id;
  if (refT !== null) { updateTimeLabel(); drawBoards(); }
}

function setLayer(i) {
  layerIdx = (i + LAYERS.length) % LAYERS.length;
  const L = LAYERS[layerIdx];
  document.getElementById('layer').value = L.id;
  document.getElementById('legend').innerHTML = L.kind === 'count'
    ? `<span class="dot" style="background:${L.color}"></span> one bead per ${L.label.toLowerCase().replace(/s$/, '')} &nbsp;
       <span class="dot" style="background:${UI.neutral}"></span> observed, none &nbsp; no bead = not observed &nbsp; faded = earlier traversal`
    : `<span class="dot" style="background:${rampColor(L, L.lo)}"></span>–<span class="dot" style="background:${rampColor(L, L.hi)}"></span>
       ${L.label} (${L.lo}–${L.hi}${L.id === 'temp' ? ' °C' : ''}) &nbsp; no bead = not observed &nbsp; faded = earlier traversal`;
  if (refT !== null) updateTimeLabel();
  restyleAll();
}

// Robot position (local x) in tunnel t at time tm: replay motion model within the traversal it is in.
function robotPosAt(t, k, tm) {
  if (k < 0) return t.travObs.find((o) => o.length)?.[0].x ?? 0;
  const obs = t.travObs[k];
  if (!obs.length) return t.robot.position.x;
  const speed = t.data.meta.robotSpeedMs[t.index.traversals[k].direction] || 0.115;
  return robotXAt(obs, tm, speed, t.data.meta.robotHoldS || 35);
}

// Shared clock: show every tunnel at time tm. fixed = { id: travIdx } pins a tunnel to a traversal
// (the one being stepped or replayed); the others are in whichever traversal they were in at tm.
function applyTime(tm, fixed = {}) {
  refT = tm;
  for (const t of tunnels) {
    t.travIdx = fixed[t.id] ?? traversalAt(t.index, tm);
    t.states = stationStatesAt(t.index, t.travIdx, tm);
    if (!replay) t.robot.position.x = robotPosAt(t, t.travIdx, tm);
  }
  restyleAll();
  updateTimeLabel();
  drawBoards();
  if (selected !== null) selectStation(selected.station, selected.tunnel);
}

function stopReplay() {
  replay = null;
  document.getElementById('replay').textContent = '▶ Replay';
}

// Replay the active tunnel's selected traversal in (scaled) real time on the shared clock; the other
// tunnel's robot and stations follow the same clock. Robot positions come from robotXAt (state.js).
// Rate = replay seconds per real second (default 30; ?rate=N).
function startReplay() {
  stopReplay();
  const t = active();
  if (t.travIdx < 0) return;
  const obs = t.travObs[t.travIdx];
  if (obs.length < 2) return;
  const trav = t.index.traversals[t.travIdx];
  const hold = t.data.meta.robotHoldS || 35;
  replay = { tunnel: t.id, travIdx: t.travIdx, obs, t: obs[0]._t, end: obs.at(-1)._t + hold * 1000,
    speed: t.data.meta.robotSpeedMs[trav.direction] || 0.115, hold, sig: '' };
  document.getElementById('replay').textContent = '■ Stop';
  tickReplay(0);
}

function countUpTo(times, tm) {                       // number of sorted times <= tm
  let lo = 0, hi = times.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] <= tm) lo = mid + 1; else hi = mid; }
  return lo;
}

function tickReplay(dtReal) {
  const r = replay;
  if (!r) return;
  r.t += dtReal * 1000 * Number(params.get('rate') || 30);
  if (r.t >= r.end) { const { tunnel, travIdx } = r; stopReplay(); setTraversal(travIdx, tunnel); return; }
  const ks = {};
  let sig = '';
  for (const t of tunnels) {
    ks[t.id] = t.id === r.tunnel ? r.travIdx : traversalAt(t.index, r.t);
    t.robot.position.x = robotPosAt(t, ks[t.id], r.t);
    sig += `${ks[t.id]}:${countUpTo(t.obsTimes, r.t)};`;
  }
  if (sig !== r.sig) {                                // a clip has started somewhere: update station states
    r.sig = sig;
    applyTime(r.t, ks);
  }
  document.getElementById('tdetail').textContent =
    `${tunnelLabel(r.tunnel)} · replay ${new Date(r.t).toISOString().slice(11, 19)} · robot ${r.speed.toFixed(3)} m/s between stops`;
}
document.getElementById('replay').onclick = () => {
  if (replay) { const { tunnel, travIdx } = replay; stopReplay(); setTraversal(travIdx, tunnel); } else startReplay();
};

// Select traversal i of a tunnel (default: the active one); the clock moves to its end.
function setTraversal(i, id = activeId) {
  stopReplay();
  const t = T[id];
  const n = t.index.traversals.length;
  const k = ((i % n) + n) % n;
  applyTime(t.index.traversals[k]._end, { [id]: k });
}
function stepTime(dir) {
  const t = active();
  setTraversal(stepTraversal(t.index, t.travIdx, refT, dir), t.id);
}

function redrawPanel() {
  if (selected === null) return;
  const t = T[selected.tunnel];
  const st = t.data.stations.find((s) => s.station === selected.station);
  drawObservationPanel(panel, st, t.states.get(selected.station), {
    trav: t.travIdx >= 0 ? t.index.traversals[t.travIdx] : null, tunnel: t.label,
    history: stationHistory(t.index, selected.station), travIdx: t.travIdx,
    refClock: clockOf(refT), dist: stationDistances(st, t.data.meta, t.ends),
    frame: playback ? playback.frame : null, fps: t.data.meta.fps || 30,
  });
}

// Evidence playback: replays the selected observation's 30 s clip in the 2D camera view.
function togglePlay() {
  const info = selected !== null ? T[selected.tunnel].states.get(selected.station) : null;
  if (playback || !info || !info.obs) { playback = null; redrawPanel(); return; }
  const o = info.obs;
  const end = Math.max(900, ...o.tracks.map((t) => (t.f && t.f.length ? t.f[t.f.length - 1] : 0)));
  playback = { tunnel: selected.tunnel, station: selected.station, obsId: o.id, frame: 0, end };
  redrawPanel();
}
function tickPlayback(dt) {
  if (!playback || playback.frozen) return;
  playback.frame += dt * 30 * Number(params.get('playrate') || 1.5);
  if (playback.frame > playback.end) playback = null;
  redrawPanel();
}

function stationSite(n, id = activeId) {             // site-frame position of a station collar
  const t = T[id];
  const o = t.stationObjs.get(n);
  return { x: t.group.position.x + o.x, z: t.group.position.z + GEOM.trackZ };
}

function travelTo(n, id = activeId) {
  selectStation(n, id);
  if (!renderer.xr.isPresenting) setView('station', n);
  else { const p = stationSite(n, id); rig.position.set(p.x - 2.5, 0, T[id].group.position.z + 1.0); }
}

function selectStation(n, id = activeId) {
  if (selected !== null) T[selected.tunnel].stationObjs.get(selected.station).ring.visible = false;
  const t = T[id];
  if (n === null || !t || !t.stationObjs.has(n)) {
    selected = null;
    panel.mesh.visible = false;
    leader.visible = false;
    guide.visible = false;
    playback = null;
    updateWIM(wim, statesByTunnel(), LAYERS[layerIdx], selected);
    return;
  }
  selected = { tunnel: id, station: n };
  setActive(id);
  const obj = t.stationObjs.get(n);
  obj.ring.visible = true;
  t.group.add(panel.mesh, leader, guide);           // the panel lives in the selected station's tunnel
  const st = t.data.stations.find((s) => s.station === n);
  const dist = stationDistances(st, t.data.meta, t.ends);
  const info = t.states.get(n);
  if (playback && (playback.tunnel !== id || playback.station !== n || !info || !info.obs || info.obs.id !== playback.obsId)) playback = null;
  redrawPanel();
  updateWIM(wim, statesByTunnel(), LAYERS[layerIdx], selected);
  // guide along the floor, beside the track, from the station to its nearest tunnel end
  const xEnd = dist.nearestEnd === 'north' ? t.local.xN : t.local.xS;
  guide.geometry.setFromPoints([new THREE.Vector3(st.x, 0.05, GEOM.trackZ - 0.5),
    new THREE.Vector3(xEnd, 0.05, GEOM.trackZ - 0.5)]);
  guide.computeLineDistances();
  guide.visible = true;
  panel.mesh.position.set(obj.x, UI.panelY, UI.panelZ);
  panel.mesh.visible = true;
  leader.geometry.setFromPoints([new THREE.Vector3(obj.x, UI.panelY - panel.height / 2, UI.panelZ),
    new THREE.Vector3(obj.x, GEOM.trackY + 0.06, GEOM.trackZ)]);
  leader.visible = true;
}

// ---------------------------------------------------------------- views (also used for screenshots)
let yaw = 0, pitch = 0;
function applyLook() {
  rig.rotation.y = yaw;
  camera.rotation.set(pitch, 0, 0);
}
function lookFrom(pos, target) {
  rig.position.set(pos[0], 0, pos[2]);
  camera.position.y = pos[1];
  const d = new THREE.Vector3(target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]);
  yaw = Math.atan2(-d.x, -d.z);
  pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  applyLook();
}
// Tunnel views are defined in the active tunnel's local frame; 'site' views in the site frame. cam/look URL parameters are local to the active tunnel unless
// frame=site.
function setView(name, station) {
  const t = active();
  const off = t.group.position;
  const toSite = (p) => [p[0] + off.x, p[1], p[2] + off.z];
  const x = station !== null && t.stationObjs.has(station) ? t.stationObjs.get(station).x : 10;
  const xN = t.local.xN;
  const views = {
    overview: [[46, 2.45, 1.9], [27, 1.55, 3.45]],
    entrance: [[xN - 14, GEOM.eyeHeight, 0.9], [xN + 12, GEOM.eyeHeight, 0.9]],
    station: [[x - 3.2, 1.75, 0.85], [x + 2.6, 1.95, 2.55]],
    corridor: [[x - 5.5, 1.8, 1.0], [x + 6, 1.8, 2.4]],
    figure: [[x - 1.55, 1.8, 1.05], [x + 1.7, 2.1, 2.35]],
    figurewide: [[x - 2.7, 1.8, 0.75], [x + 2.6, 2.0, 2.45]],
    inspect: [[x + 1.5, 1.85, 1.15], [x, UI.panelY, UI.panelZ]],
  };
  const zMid = (T.A && T.B) ? (T.A.group.position.z + T.B.group.position.z) / 2 : off.z;
  // beside the hives: on the ground, a few metres behind the hive group, looking past it towards the
  // north entrance of the nearest monitored tunnel
  const hv = layout.hive;
  const near = tunnels.reduce((a, b) => (Math.abs(b.group.position.z - hv.z) < Math.abs(a.group.position.z - hv.z) ? b : a));
  const tgt = [near.group.position.x + near.local.xN, near.group.position.z];
  const away = Math.hypot(hv.x - tgt[0], hv.z - tgt[1]);
  const back = [(hv.x - tgt[0]) / away, (hv.z - tgt[1]) / away];
  const siteViews = {
    // (3 m to the side, towards the tunnel ends, so the hives sit left of the desktop map)
    hives: [[hv.x + 7 * back[0] + 3 * back[1], GEOM.eyeHeight, hv.z + 7 * back[1] - 3 * back[0]], [tgt[0], 1.4, tgt[1]]],
    site: [[-30, 40, zMid], [40, 0, zMid]],
    headland: [[-6, 1.7, zMid], [-6, 1.6, zMid + 30]],
  };
  if (params.get('cam') && params.get('look')) {
    const cam = params.get('cam').split(',').map(Number), look = params.get('look').split(',').map(Number);
    if (params.get('frame') === 'site') lookFrom(cam, look); else lookFrom(toSite(cam), toSite(look));
    return;
  }
  if (siteViews[name]) { lookFrom(...siteViews[name]); return; }
  const v = views[name] || views.overview;
  lookFrom(toSite(v[0]), toSite(v[1]));
}

// ---------------------------------------------------------------- desktop interaction
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.target && e.target.tagName === 'SELECT') return;
  if (e.code === 'BracketRight' || e.code === 'Period') stepTime(1);
  if (e.code === 'BracketLeft' || e.code === 'Comma') stepTime(-1);
  if (e.code === 'Escape') selectStation(null);
  if (e.code === 'KeyL') setLayer(layerIdx + 1);
  if (e.code === 'KeyM') wim.group.visible = !wim.group.visible;
  if (e.code === 'KeyP') togglePlay();
});
document.getElementById('layer').onchange = (e) => setLayer(LAYERS.findIndex((l) => l.id === e.target.value));
document.getElementById('maptoggle').onclick = () => { wim.group.visible = !wim.group.visible; };
for (const L of LAYERS) {
  const o = document.createElement('option');
  o.value = L.id; o.textContent = L.label;
  document.getElementById('layer').appendChild(o);
}
addEventListener('keyup', (e) => keys.delete(e.code));
document.getElementById('prev').onclick = () => stepTime(-1);
document.getElementById('next').onclick = () => stepTime(1);

const raycaster = new THREE.Raycaster();
const hitTargets = tunnels.flatMap((t) => [...t.stationObjs.values()].map((o) => o.hit));
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, yaw, pitch }; });
addEventListener('pointermove', (e) => {
  if (!down || renderer.xr.isPresenting) return;
  yaw = down.yaw - (e.clientX - down.x) * 0.004;
  pitch = THREE.MathUtils.clamp(down.pitch - (e.clientY - down.y) * 0.004, -1.2, 1.2);
  applyLook();
});
addEventListener('pointerup', (e) => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
    const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    handleRay();
  }
  down = null;
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- WebXR interaction
// The Enter VR button is shown only where an immersive-vr session is available (no "not supported" tag on desktop).
if (showUI && navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
    if (!supported) return;
    const b = VRButton.createButton(renderer);
    b.id = 'vrbutton';
    document.body.appendChild(b);
  }).catch(() => {});
}
const controllers = [0, 1].map((i) => {
  const c = renderer.xr.getController(i);
  const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: COLORS.ink }));
  ray.scale.z = 6;
  c.add(ray);
  c.addEventListener('select', () => onXRSelect(c));
  rig.add(c);
  return c;
});
// One ray handler for mouse and controllers: map tile -> travel; panel camera view -> play/stop clip;
// station -> select.
function panelViewHit(hit) {
  if (!hit || !hit.uv) return false;
  const px = hit.uv.x * VIEW_RECT.canvasW, py = (1 - hit.uv.y) * VIEW_RECT.canvasH;
  return px >= VIEW_RECT.x && px <= VIEW_RECT.x + VIEW_RECT.w && py >= VIEW_RECT.y && py <= VIEW_RECT.y + VIEW_RECT.h + 50;
}
function handleRay() {
  if (wim.group.visible) {
    const w = raycaster.intersectObjects(wim.hits, false)[0];
    if (w) { travelTo(w.object.userData.station, w.object.userData.tunnel); return true; }
  }
  if (panel.mesh.visible) {
    const p = raycaster.intersectObject(panel.mesh, false)[0];
    if (p) { if (panelViewHit(p)) togglePlay(); return true; }
  }
  const hit = raycaster.intersectObjects(hitTargets, false)[0];
  if (hit) { selectStation(hit.object.userData.station, hit.object.userData.tunnel); return true; }
  return false;
}

function onXRSelect(c) {
  const m = new THREE.Matrix4().extractRotation(c.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(m);
  const tp = raycaster.intersectObject(timePanel.mesh, false)[0];
  if (tp && tp.uv) {
    if (tp.uv.y < 0.43) setLayer(layerIdx + 1);              // bottom row: cycle layer
    else if (tp.uv.x < 0.2) stepTime(-1);
    else if (tp.uv.x > 0.8) stepTime(1);
    return;
  }
  handleRay();
}
renderer.xr.addEventListener('sessionstart', () => {
  camera.position.y = 0;                          // headset pose is tracked relative to the floor
  rig.rotation.y = yaw;
  controllers[0].add(timePanel.mesh);             // time control and map held in one hand
  timePanel.mesh.position.set(0, 0.13, -0.14);
  timePanel.mesh.rotation.set(-0.6, 0, 0);
  timePanel.mesh.visible = true;
  controllers[0].add(wim.group);
  wim.group.position.set(0, 0.02, -0.16);
  wim.group.rotation.set(-0.35, 0, 0);
  wim.group.scale.setScalar(0.6);
  wim.group.visible = true;
});
renderer.xr.addEventListener('sessionend', () => {
  camera.position.y = GEOM.eyeHeight;
  timePanel.mesh.visible = false;
  camera.add(wim.group);
  wim.group.position.set(...WIM_DESK.pos);
  wim.group.rotation.set(WIM_DESK.rotX, 0, 0);
  wim.group.scale.setScalar(WIM_DESK.scale);
});
let snapReady = true;
function xrLocomotion(dt) {
  const session = renderer.xr.getSession();
  if (!session) return;
  const xrCam = renderer.xr.getCamera();
  const fwd = new THREE.Vector3();
  xrCam.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
  for (const src of session.inputSources) {
    const ax = src.gamepad && src.gamepad.axes;
    if (!ax || ax.length < 4) continue;
    if (src.handedness === 'left') {
      rig.position.addScaledVector(fwd, -ax[3] * 1.5 * dt).addScaledVector(right, ax[2] * 1.5 * dt);
    } else if (src.handedness === 'right') {
      if (Math.abs(ax[2]) > 0.7 && snapReady) { rig.rotation.y -= Math.sign(ax[2]) * Math.PI / 6; snapReady = false; }
      if (Math.abs(ax[2]) < 0.3) snapReady = true;
    }
  }
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
const camWorld = new THREE.Vector3();
const camDir = new THREE.Vector3();
let nearCheck = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (!renderer.xr.isPresenting && keys.size) {
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 6 : 2.5) * dt;
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    rig.translateZ(-f * speed);
    rig.translateX(s * speed);
  }
  xrLocomotion(dt);
  tickReplay(dt);
  tickPlayback(dt);
  const viewCam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  viewCam.getWorldPosition(camWorld);
  viewCam.getWorldDirection(camDir);
  updateYou(wim, { x: camWorld.x, z: camWorld.z, dx: camDir.x, dz: camDir.z });
  updateSiteDetail(site, camWorld.z);
  // with nothing selected, the time control follows the monitored tunnel the viewer is nearest to
  if (selected === null && !replay && (nearCheck = (nearCheck + 1) % 15) === 0) {
    const near = tunnels.reduce((a, b) => (Math.abs(camWorld.z - a.group.position.z) <= Math.abs(camWorld.z - b.group.position.z) ? a : b));
    setActive(near.id);
  }
  {                                                // hive sign faces the viewer (yaw only)
    const p = hives.sign.getWorldPosition(new THREE.Vector3());
    hives.sign.lookAt(camWorld.x, p.y, camWorld.z);
  }
  if (panel.mesh.visible) {                        // keep the panel facing the viewer (yaw only)
    (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldPosition(camWorld);
    panel.mesh.lookAt(camWorld.x, panel.mesh.position.y, camWorld.z);
  }
  renderer.render(scene, camera);
});

// ---------------------------------------------------------------- initial state from URL
{
  const t = active();
  const tFound = t.index.traversals.findIndex((tr) => tr.id === tParam);
  setTraversal(tFound >= 0 ? tFound : Number(tParam || 5), t.id);
}
setLayer(layerIdx);
const sParam = params.get('station');
if (sParam) selectStation(Number(sParam));
if (params.get('playat') && selected !== null) {      // fixed playback frame (screenshots)
  togglePlay();
  if (playback) { playback.frame = Number(params.get('playat')); playback.end = Infinity; redrawPanel(); playback.frozen = true; }
}
// 'at' positions a view near a station without selecting it (used by the interaction test). Without a
// station, the viewer starts on the ground at eye height beside the managed hives, facing the tunnels.
const atStation = sParam ? Number(sParam) : (params.get('at') ? Number(params.get('at')) : null);
setView(params.get('view') || (atStation !== null || legacy || tParam ? 'overview' : 'hives'), atStation);

// Hooks for the automated interaction test and the tour recording (tools/interaction_test.mjs,
// tools/make_tour_frames.mjs). Station arguments refer to the active tunnel unless a tunnel id is
// given; data/index are the active tunnel's.
const worldOf = (obj) => { scene.updateMatrixWorld(); camera.updateMatrixWorld(); return obj.getWorldPosition(new THREE.Vector3()); };
const toScreen = (v) => { v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
window.proto = {
  selectStation, setTraversal, setView, startReplay, stopReplay, setLayer, togglePlay, setActive, stepTime,
  get data() { return active().data; },
  get index() { return active().index; },
  tunnels: () => tunnels.map((t) => ({ id: t.id, tunnel: t.k, row: t.row, travIdx: t.travIdx, nStations: t.data.stations.length,
    origin: { x: t.group.position.x, z: t.group.position.z }, robotX: t.robot.position.x })),
  site: () => ({ day, nTunnels: site.tunnels.length, bounds: site.bounds, hive: layout.hive, rowPitchM: layout.rowPitchM,
    northEnds: site.tunnels.map((t) => ({ k: t.k, xN: t.xN, z: t.z })) }),
  get state() {
    return { travIdx: active().travIdx, active: activeId, refClock: refT !== null ? new Date(refT).toISOString().slice(11, 19) : null,
      selected: selected && selected.station, selectedTunnel: selected && selected.tunnel, panelVisible: panel.mesh.visible,
      replaying: !!replay, robotX: active().robot.position.x, guide: guide.visible, layer: LAYERS[layerIdx].id,
      mapVisible: wim.group.visible, playing: !!playback, frame: playback ? playback.frame : null, rigX: rig.position.x, rigZ: rig.position.z };
  },
  wimTile: (n, id = activeId) => {
    const { tile } = wim.tiles.get(`${id}:${n}`);
    return { visible: tile.visible, color: '#' + tile.material.color.getHexString(), opacity: tile.material.opacity };
  },
  wimScreenOf: (n, id = activeId) => toScreen(worldOf(wim.tiles.get(`${id}:${n}`).tile)),
  panelViewScreen: () => {           // pixel position of the centre of the panel's camera view
    const u = (VIEW_RECT.x + VIEW_RECT.w / 2) / VIEW_RECT.canvasW, v = 1 - (VIEW_RECT.y + VIEW_RECT.h / 2) / VIEW_RECT.canvasH;
    worldOf(panel.mesh);
    return toScreen(panel.mesh.localToWorld(new THREE.Vector3((u - 0.5) * UI.panelWidth, (v - 0.5) * panel.height, 0)));
  },
  distances: (n, id = activeId) => stationDistances(T[id].data.stations.find((s) => s.station === n), T[id].data.meta, T[id].ends),
  stationSite,
  pose: () => ({ x: rig.position.x, z: rig.position.z, eyeY: camera.position.y, yaw, pitch }),
  lookFrom: (cam, look) => lookFrom(cam, look),   // site frame; moves the desktop viewer (tour recording)
  selectedInfo: () => {
    const s = selected !== null ? T[selected.tunnel].states.get(selected.station) : null;
    return s ? { tunnel: selected.tunnel, state: s.state, obs: s.obs && s.obs.id, nVisits: s.obs && s.obs.nVisits, ageMin: s.ageMin } : null;
  },
  glyph: (n, id = activeId) => T[id].stationObjs.get(n).glyph,   // overview encoding currently shown at a station
  screenOf: (n, id = activeId) => toScreen(worldOf(T[id].stationObjs.get(n).group)),  // station collar in the current view
};
requestAnimationFrame(() => requestAnimationFrame(() => { document.body.dataset.ready = '1'; }));
