// Prototype immersive pollination twin: one polytunnel, its monitoring stations, station selection,
// pollination-observation inspection and traversal (time) selection. Desktop + WebXR.
import * as THREE from 'three';
import { VRButton } from '../vendor/VRButton.js';
import { GEOM, COLORS, UI, LAYERS, rampColor } from './config.js';
import { indexData, stationStates, stationStatesAt, stationHistory, stationDistances, describeTraversal, fmtClock } from './state.js';
import { buildEnvironment, buildStations, styleStation, buildRobot, buildEndMarkers } from './scene.js';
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
scene.fog = new THREE.Fog(COLORS.background, 30, 95);
scene.add(new THREE.HemisphereLight('#ffffff', '#b8b09f', 2.4));
const sun = new THREE.DirectionalLight('#ffffff', 1.3);
sun.position.set(-20, 30, 12);
scene.add(sun);

const rig = new THREE.Group();
const camera = new THREE.PerspectiveCamera(Number(params.get('fov') || 62), window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.y = GEOM.eyeHeight;
rig.add(camera);
scene.add(rig);

// ---------------------------------------------------------------- data + scene content
const dataUrl = params.get('data') || 'data/observations_B_2025-07-30.json';
const data = await (await fetch(dataUrl)).json();
const index = indexData(data);
// Row extent from the data: recorded stations plus the (approximate) unrecorded margin at each end.
const xMin = Math.min(...data.stations.map((s) => s.x));
const xMax = Math.max(...data.stations.map((s) => s.x));
GEOM.rowStart = xMin - data.meta.endOffsetM;
GEOM.rowEnd = xMax + data.meta.endOffsetM;
buildEnvironment(scene);
buildEndMarkers(scene, data.meta);
const stationObjs = buildStations(scene, data.stations);
const robot = buildRobot(scene);
const guide = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineDashedMaterial({ color: COLORS.ink2, dashSize: 0.25, gapSize: 0.18 }));
guide.visible = false;
scene.add(guide);

// tunnel / day selector (reloads with the chosen dataset; no state is carried over)
try {
  const list = await (await fetch('data/datasets.json')).json();
  const sel = document.getElementById('dataset');
  for (const d of list) {
    const o = document.createElement('option');
    o.value = d.file; o.textContent = d.label;
    if (dataUrl.endsWith(d.file)) o.selected = true;
    sel.appendChild(o);
  }
  sel.onchange = () => { location.search = `?data=${sel.value}`; };
} catch { document.getElementById('dataset').style.display = 'none'; }
const leader = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: COLORS.ink2 }));
leader.visible = false;
scene.add(leader);
const panel = createObservationPanel();
scene.add(panel.mesh);
const timePanel = createTimePanel();
timePanel.mesh.visible = false;
scene.add(timePanel.mesh);

// world-in-miniature of the row (overview + travel); in front of the viewer on desktop, in hand in VR
const wim = createWIM(data.stations);
wim.group.position.set(0, -0.255, -1.0);
wim.group.rotation.x = 1.2;
camera.add(wim.group);
wim.group.visible = showUI ? params.get('map') !== '0' : params.get('map') === '1';

let layerIdx = Math.max(0, LAYERS.findIndex((l) => l.id === params.get('layer')));
let playback = null;        // { station, obsId, frame } while the camera-view clip is playing

let travIdx = 0;
let selected = null;
let states = new Map();
let refT = null;            // reference time (ms): end of the selected traversal, or the replay time
let replay = null;          // { obs: [...], k, timer }

function clockOf(t) { return fmtClock(new Date(t).toISOString()); }

function restyleAll() {
  for (const [st, obj] of stationObjs) styleStation(obj, states.get(st), LAYERS[layerIdx]);
  updateWIM(wim, states, LAYERS[layerIdx], selected, null);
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
  const t = index.traversals[travIdx];
  if (t) { const d = describeTraversal(t, travIdx, index.traversals.length); drawTimePanel(timePanel, d.label, d.detail, L.label); }
  restyleAll();
}

function stopReplay() {
  replay = null;
  document.getElementById('replay').textContent = '▶ Replay';
}

// Replay the selected traversal in (scaled) real time. The robot holds at each station for the clip
// plus sensor lead (meta.robotHoldS) and moves between stations at the measured speed for that
// direction (meta.robotSpeedMs, from the dataset's station_timing.csv); each station's observation
// appears when its clip starts. Stations not yet reached keep their earlier observation.
// Rate = replay seconds per real second (default 30; ?rate=N).
function robotXAt(obs, t, speed, hold) {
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

function startReplay() {
  stopReplay();
  const trav = index.traversals[travIdx];
  const obs = data.observations.filter((o) => o.trav === trav.id).sort((a, b) => a._t - b._t);
  if (obs.length < 2) return;
  const speed = data.meta.robotSpeedMs[trav.direction] || 0.115;
  replay = { obs, t: obs[0]._t, k: -1, speed, hold: data.meta.robotHoldS || 35 };
  document.getElementById('replay').textContent = '■ Stop';
  tickReplay(0);
}

function tickReplay(dtReal) {
  const r = replay;
  if (!r) return;
  r.t += dtReal * 1000 * Number(params.get('rate') || 30);
  const end = r.obs[r.obs.length - 1]._t + r.hold * 1000;
  if (r.t >= end) { stopReplay(); setTraversal(travIdx); return; }
  robot.position.x = robotXAt(r.obs, r.t, r.speed, r.hold);
  let k = r.k;
  while (k + 1 < r.obs.length && r.obs[k + 1]._t <= r.t) k++;
  if (k !== r.k) {                                   // a new clip has started: update station states
    r.k = k;
    refT = r.obs[k]._t;
    states = stationStatesAt(index, travIdx, refT);
    restyleAll();
    if (selected !== null) selectStation(selected);
  }
  document.getElementById('tdetail').textContent =
    `replay ${new Date(r.t).toISOString().slice(11, 19)} · robot ${r.speed.toFixed(3)} m/s between stops`;
}
document.getElementById('replay').onclick = () => (replay ? (stopReplay(), setTraversal(travIdx)) : startReplay());

function setTraversal(i) {
  stopReplay();
  travIdx = (i + index.traversals.length) % index.traversals.length;
  refT = index.traversals[travIdx]._end;
  const trav = index.traversals[travIdx];
  states = stationStates(index, travIdx);
  restyleAll();
  const last = data.observations.filter((o) => o.trav === trav.id).sort((a, b) => a._t - b._t).at(-1);
  if (last) robot.position.x = last.x;              // AGRICAM's position at the end of the traversal
  const d = describeTraversal(trav, travIdx, index.traversals.length);
  document.getElementById('tlabel').textContent = d.label;
  document.getElementById('tdetail').textContent = d.detail;
  drawTimePanel(timePanel, d.label, d.detail, LAYERS[layerIdx].label);
  if (selected !== null) selectStation(selected);
}

function redrawPanel() {
  if (selected === null) return;
  const st = data.stations.find((s) => s.station === selected);
  drawObservationPanel(panel, st, states.get(selected), {
    trav: index.traversals[travIdx], tunnel: data.meta.tunnel, history: stationHistory(index, selected), travIdx,
    refClock: clockOf(refT), dist: stationDistances(st, data.meta, xMin, xMax),
    frame: playback ? playback.frame : null, fps: data.meta.fps || 30,
  });
}

// Evidence playback: replays the selected observation's 30 s clip in the 2D camera view.
function togglePlay() {
  const info = selected !== null ? states.get(selected) : null;
  if (playback || !info || !info.obs) { playback = null; redrawPanel(); return; }
  const o = info.obs;
  const end = Math.max(900, ...o.tracks.map((t) => (t.f && t.f.length ? t.f[t.f.length - 1] : 0)));
  playback = { station: selected, obsId: o.id, frame: 0, end };
  redrawPanel();
}
function tickPlayback(dt) {
  if (!playback || playback.frozen) return;
  playback.frame += dt * (data.meta.fps || 30) * Number(params.get('playrate') || 1.5);
  if (playback.frame > playback.end) playback = null;
  redrawPanel();
}

function travelTo(n) {
  selectStation(n);
  if (!renderer.xr.isPresenting) setView('station', n);
  else { rig.position.x = stationObjs.get(n).x - 2.5; rig.position.z = 1.0; }
}

function selectStation(n) {
  if (selected !== null && stationObjs.has(selected)) stationObjs.get(selected).ring.visible = false;
  selected = n;
  if (n === null || !stationObjs.has(n)) {
    selected = null;
    panel.mesh.visible = false;
    leader.visible = false;
    guide.visible = false;
    return;
  }
  const obj = stationObjs.get(n);
  obj.ring.visible = true;
  const st = data.stations.find((s) => s.station === n);
  const dist = stationDistances(st, data.meta, xMin, xMax);
  const info = states.get(n);
  if (playback && (playback.station !== n || !info || !info.obs || info.obs.id !== playback.obsId)) playback = null;
  redrawPanel();
  updateWIM(wim, states, LAYERS[layerIdx], selected, null);
  // guide along the floor, beside the track, from the station to its nearest tunnel end
  const xEnd = dist.nearestEnd === 'start' ? GEOM.rowStart : GEOM.rowEnd;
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
function setView(name, station) {
  const x = station !== null && stationObjs.has(station) ? stationObjs.get(station).x : 10;
  const views = {
    overview: [[46, 2.45, 1.9], [27, 1.55, 3.45]],
    entrance: [[-5.5, 1.7, 0.6], [20, 1.2, 0.6]],
    station: [[x - 3.2, 1.75, 0.85], [x + 2.6, 1.95, 2.55]],
    corridor: [[x - 5.5, 1.8, 1.0], [x + 6, 1.8, 2.4]],
    figure: [[x - 1.55, 1.8, 1.05], [x + 1.7, 2.1, 2.35]],
    figurewide: [[x - 2.7, 1.8, 0.75], [x + 2.6, 2.0, 2.45]],
    inspect: [[x + 1.5, 1.85, 1.15], [x, UI.panelY, UI.panelZ]],
  };
  if (params.get('cam') && params.get('look')) {
    lookFrom(params.get('cam').split(',').map(Number), params.get('look').split(',').map(Number));
    return;
  }
  const v = views[name] || views.overview;
  lookFrom(v[0], v[1]);
}

// ---------------------------------------------------------------- desktop interaction
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'BracketRight' || e.code === 'Period') setTraversal(travIdx + 1);
  if (e.code === 'BracketLeft' || e.code === 'Comma') setTraversal(travIdx - 1);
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
document.getElementById('prev').onclick = () => setTraversal(travIdx - 1);
document.getElementById('next').onclick = () => setTraversal(travIdx + 1);

const raycaster = new THREE.Raycaster();
const hitTargets = [...stationObjs.values()].map((o) => o.hit);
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
if (showUI) {
  const b = VRButton.createButton(renderer);
  b.id = 'vrbutton';
  document.body.appendChild(b);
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
    if (w) { travelTo(w.object.userData.station); return true; }
  }
  if (panel.mesh.visible) {
    const p = raycaster.intersectObject(panel.mesh, false)[0];
    if (p) { if (panelViewHit(p)) togglePlay(); return true; }
  }
  const hit = raycaster.intersectObjects(hitTargets, false)[0];
  if (hit) { selectStation(hit.object.userData.station); return true; }
  return false;
}

function onXRSelect(c) {
  const m = new THREE.Matrix4().extractRotation(c.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(m);
  const tp = raycaster.intersectObject(timePanel.mesh, false)[0];
  if (tp && tp.uv) {
    if (tp.uv.y < 0.43) setLayer(layerIdx + 1);              // bottom row: cycle layer
    else if (tp.uv.x < 0.2) setTraversal(travIdx - 1);
    else if (tp.uv.x > 0.8) setTraversal(travIdx + 1);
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
  wim.group.position.set(0, -0.255, -1.0);
  wim.group.rotation.set(1.2, 0, 0);
  wim.group.scale.setScalar(1);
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
  if (panel.mesh.visible) {                        // keep the panel facing the viewer (yaw only)
    (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldPosition(camWorld);
    panel.mesh.lookAt(camWorld.x, panel.mesh.position.y, camWorld.z);
  }
  renderer.render(scene, camera);
});

// ---------------------------------------------------------------- initial state from URL
const tParam = params.get('trav');
const tFound = index.traversals.findIndex((t) => t.id === tParam);
setTraversal(tFound >= 0 ? tFound : Number(tParam || 5));
setLayer(layerIdx);
const sParam = params.get('station');
if (sParam) selectStation(Number(sParam));
if (params.get('playat') && selected !== null) {      // fixed playback frame (screenshots)
  togglePlay();
  if (playback) { playback.frame = Number(params.get('playat')); playback.end = Infinity; redrawPanel(); playback.frozen = true; }
}
// 'at' positions a view near a station without selecting it (used by the interaction test)
setView(params.get('view') || 'overview', sParam ? Number(sParam) : (params.get('at') ? Number(params.get('at')) : null));

// Read-only hooks for automated interaction tests (tools/interaction_test.mjs).
window.proto = {
  selectStation, setTraversal, setView, index, data, startReplay, stopReplay, setLayer, togglePlay,
  get state() { return { travIdx, selected, panelVisible: panel.mesh.visible, replaying: !!replay, robotX: robot.position.x,
    guide: guide.visible, layer: LAYERS[layerIdx].id, mapVisible: wim.group.visible,
    playing: !!playback, frame: playback ? playback.frame : null, rigX: rig.position.x }; },
  wimTile: (n) => ({ visible: wim.tiles.get(n).tile.visible, color: '#' + wim.tiles.get(n).tile.material.color.getHexString(),
    opacity: wim.tiles.get(n).tile.material.opacity }),
  wimScreenOf: (n) => {              // pixel position of a station's tile on the map
    const v = new THREE.Vector3();
    wim.tiles.get(n).tile.getWorldPosition(v).project(camera);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  },
  panelViewScreen: () => {           // pixel position of the centre of the panel's camera view
    const u = (VIEW_RECT.x + VIEW_RECT.w / 2) / VIEW_RECT.canvasW, v = 1 - (VIEW_RECT.y + VIEW_RECT.h / 2) / VIEW_RECT.canvasH;
    const p = panel.mesh.localToWorld(new THREE.Vector3((u - 0.5) * UI.panelWidth, (v - 0.5) * panel.height, 0)).project(camera);
    return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight];
  },
  distances: (n) => stationDistances(data.stations.find((s) => s.station === n), data.meta, xMin, xMax),
  pose: () => ({ x: rig.position.x, z: rig.position.z, yaw, pitch }),
  selectedInfo: () => {
    const s = selected !== null ? states.get(selected) : null;
    return s ? { state: s.state, obs: s.obs && s.obs.id, nVisits: s.obs && s.obs.nVisits, ageMin: s.ageMin } : null;
  },
  glyph: (n) => stationObjs.get(n).glyph,   // overview encoding currently shown at a station
  screenOf: (n) => {                 // pixel position of a station's collar in the current view
    const v = new THREE.Vector3(stationObjs.get(n).x, GEOM.trackY, GEOM.trackZ).project(camera);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  },
};
requestAnimationFrame(() => requestAnimationFrame(() => { document.body.dataset.ready = '1'; }));
