// Scene construction: the protected-cropping environment (schematic geometry, measured station
// positions), station markers with their bee-track glyphs, the AGRICAM robot, and the schematic
// camera-view frame shown for a selected station.
import * as THREE from 'three';
import { GEOM, COLORS, UI, rampColor } from './config.js';

function mulberry32(seed) {             // deterministic jitter for the schematic plants
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function archY(z) {                      // schematic tunnel profile
  const u = Math.min(1, Math.abs(z) / GEOM.halfWidth);
  return GEOM.wallHeight + (GEOM.apexHeight - GEOM.wallHeight) * Math.sqrt(Math.max(0, 1 - u * u));
}

export function buildEnvironment(scene) {
  const L = GEOM.rowEnd - GEOM.rowStart;
  const xMid = (GEOM.rowStart + GEOM.rowEnd) / 2;
  const env = new THREE.Group();
  env.name = 'environment';

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(L + 40, 30),
    new THREE.MeshLambertMaterial({ color: COLORS.ground }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(xMid, 0, 0);
  env.add(ground);
  for (const z of GEOM.rowZ) {            // weed-mat strip under each row
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.3), new THREE.MeshLambertMaterial({ color: '#8f8a80' }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(xMid, 0.004, z);
    env.add(mat);
  }

  // cover: walls + arch (translucent), open ends
  const coverMat = new THREE.MeshLambertMaterial({ color: COLORS.cover, transparent: true, opacity: 0.22,
    side: THREE.DoubleSide, depthWrite: false });
  // Half cylinder (theta 0..PI = the local +x half). Rotating 90 deg about z puts the cylinder axis
  // along world x and local +x onto world +y, so the half becomes the roof; scale gives the
  // schematic elliptical profile (local x -> height above the walls, local z -> half-width).
  const arch = new THREE.CylinderGeometry(1, 1, L, 48, 1, true, 0, Math.PI);
  const archMesh = new THREE.Mesh(arch, coverMat);
  archMesh.scale.set(GEOM.apexHeight - GEOM.wallHeight, 1, GEOM.halfWidth);
  archMesh.rotation.set(0, 0, Math.PI / 2);
  archMesh.position.set(xMid, GEOM.wallHeight, 0);
  env.add(archMesh);
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(L, GEOM.wallHeight), coverMat);
    wall.position.set(xMid, GEOM.wallHeight / 2, s * GEOM.halfWidth);
    env.add(wall);
  }

  // hoops
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const z = -GEOM.halfWidth + (2 * GEOM.halfWidth * i) / 40;
    pts.push(new THREE.Vector3(0, archY(z), z));
  }
  const hoopCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, -GEOM.halfWidth), ...pts,
    new THREE.Vector3(0, 0, GEOM.halfWidth)]);
  const hoopGeo = new THREE.TubeGeometry(hoopCurve, 80, 0.025, 6, false);
  const hoopMat = new THREE.MeshLambertMaterial({ color: COLORS.hoop });
  for (let x = GEOM.rowStart; x <= GEOM.rowEnd + 0.01; x += GEOM.hoopSpacing) {
    const h = new THREE.Mesh(hoopGeo, hoopMat);
    h.position.x = x;
    env.add(h);
  }

  // crop rows: pots + canopy (schematic spacing and size)
  const rnd = mulberry32(7);
  const n = Math.floor(L / GEOM.plantSpacing);
  const potGeo = new THREE.CylinderGeometry(0.2, 0.16, 0.34, 10);
  const canGeo = new THREE.IcosahedronGeometry(1, 2);
  const pots = new THREE.InstancedMesh(potGeo, new THREE.MeshLambertMaterial({ color: COLORS.pot }), n * 3);
  const canopy = new THREE.InstancedMesh(canGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), n * 3);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3();
  const c = new THREE.Color();
  let k = 0;
  for (const z of GEOM.rowZ) {
    for (let i = 0; i < n; i++) {
      const x = GEOM.rowStart + GEOM.plantSpacing * (i + 0.5);
      m.compose(new THREE.Vector3(x, 0.17, z), q.identity(), s.set(1, 1, 1));
      pots.setMatrixAt(k, m);
      const r = GEOM.canopyRadius * (0.85 + 0.25 * rnd());
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      m.compose(new THREE.Vector3(x + (rnd() - 0.5) * 0.15, 0.36 + r * 0.95, z + (rnd() - 0.5) * 0.1), q,
        s.set(r * 0.9, r * (0.95 + 0.2 * rnd()), r));
      canopy.setMatrixAt(k, m);
      canopy.setColorAt(k, c.set(COLORS.canopy[Math.floor(rnd() * COLORS.canopy.length)]));
      k++;
    }
  }
  env.add(pots, canopy);

  // AGRICAM track (suspended) with hangers
  const trackMat = new THREE.MeshLambertMaterial({ color: COLORS.track });
  const track = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, L, 8), trackMat);
  track.rotation.z = Math.PI / 2;
  track.position.set(xMid, GEOM.trackY, GEOM.trackZ);
  env.add(track);
  const hangTop = archY(GEOM.trackZ);
  for (let x = GEOM.rowStart; x <= GEOM.rowEnd + 0.01; x += 6) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, hangTop - GEOM.trackY, 4), trackMat);
    h.position.set(x, (hangTop + GEOM.trackY) / 2, GEOM.trackZ);
    env.add(h);
  }
  scene.add(env);
  return env;
}

// A station is marked by a collar on the track at its recorded position (state-coloured). Its
// observation for the selected traversal is summarised above the track as a short row of beads:
// one blue bead per observed flower visit, or a single small grey bead when the station was
// observed but no visit was recorded. Beads are a data glyph, not insect or flower positions.
export function buildStations(scene, stations) {
  const out = new Map();
  const collarGeo = new THREE.TorusGeometry(0.05, 0.018, 8, 20);
  const selGeo = new THREE.TorusGeometry(0.16, 0.014, 8, 32);
  const hitGeo = new THREE.BoxGeometry(1.6, 1.0, 1.0);
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const beadGeo = new THREE.SphereGeometry(UI.beadRadius, 14, 10);
  for (const st of stations) {
    const g = new THREE.Group();
    g.position.set(st.x, GEOM.trackY, GEOM.trackZ);
    const collar = new THREE.Mesh(collarGeo, new THREE.MeshLambertMaterial({ color: COLORS.stationNone }));
    collar.rotation.y = Math.PI / 2;                   // ring around the track (track runs along x)
    const ring = new THREE.Mesh(selGeo, new THREE.MeshBasicMaterial({ color: COLORS.selected }));
    ring.rotation.y = Math.PI / 2;
    ring.visible = false;
    const beads = [];
    for (let i = 0; i < UI.maxGlyph; i++) {
      const b = new THREE.Mesh(beadGeo, new THREE.MeshLambertMaterial({ color: COLORS.bee, transparent: true }));
      b.position.set(0, UI.beadLift, 0);
      b.visible = false;
      g.add(b);
      beads.push(b);
    }
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.set(0, -0.05, -0.25);
    hit.userData.station = st.station;
    g.add(collar, ring, hit);
    scene.add(g);
    out.set(st.station, { group: g, collar, ring, beads, hit, x: st.x });
  }
  return out;
}

// Apply a station's state: 'current' (observed this traversal), 'older', or 'none'.
export function styleStation(st, info, layer) {
  const state = info ? info.state : 'none';
  const o = info && info.obs;
  const raw = o ? layer.value(o) : null;
  let n = 0, color = UI.neutral, neutral = false, scale = 1;
  if (o && raw === null) { n = 1; neutral = true; scale = 0.7; }              // stream has no data here
  else if (o && layer.kind === 'count') {
    n = raw > 0 ? Math.min(raw, UI.maxGlyph) : 1;                             // 0 -> one neutral bead
    neutral = raw === 0; color = raw > 0 ? layer.color : UI.neutral; scale = raw > 0 ? 1 : 0.7;
  } else if (o) { n = 1; color = rampColor(layer, raw); scale = 1.5; }        // shade layers: one bead
  st.beads.forEach((b, i) => {
    b.visible = state !== 'none' && i < n;
    b.position.x = (i - (n - 1) / 2) * UI.beadStep;
    b.material.color.set(color);
    b.scale.setScalar(scale);
    b.material.opacity = state === 'current' ? 1 : 0.3;
  });
  st.glyph = { state, layer: layer.id, value: raw, beads: state === 'none' ? 0 : n, neutral,
    visits: o ? o.nVisits : 0 };
  st.collar.material.color.set(state === 'current' ? COLORS.stationCurrent
    : state === 'older' ? COLORS.stationOlder : COLORS.stationNone);
  st.collar.scale.setScalar(state === 'none' ? 0.7 : 1);
}

// A flat text sign (canvas texture). lines = [[text, px, weight, colour], ...]
export function makeSign(lines, widthM, { bg = 'rgba(252,252,251,0.92)', px = 512 } = {}) {
  const lineH = lines.map((l) => l[1] * 1.3);
  const canvas = document.createElement('canvas');
  canvas.width = px * 2;
  canvas.height = Math.ceil(lineH.reduce((a, b) => a + b, 0) + 40);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 22);
  ctx.fill();
  let y = 20;
  lines.forEach(([text, size, weight, color], i) => {
    y += lineH[i];
    ctx.font = `${weight || 400} ${size}px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif`;
    ctx.fillStyle = color || COLORS.ink;
    ctx.textAlign = 'center';
    ctx.fillText(text, canvas.width / 2, y - size * 0.3);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthM, widthM * canvas.height / canvas.width),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
  return mesh;
}

// Tunnel-end markers on the monitored-row side, and a sign beyond the 0 m end giving the published
// distance from this row to the nearest managed hives.
export function buildEndMarkers(scene, meta) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshLambertMaterial({ color: COLORS.ink2 });
  const ends = [
    { x: GEOM.rowStart, face: Math.PI / 2, label: 'Tunnel end (0 m end)' },
    { x: GEOM.rowEnd, face: -Math.PI / 2, label: `Tunnel end (≈${Math.round(GEOM.rowEnd - GEOM.rowStart)} m)` },
  ];
  for (const e of ends) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), postMat);
    post.position.set(e.x, 0.6, GEOM.trackZ - 0.55);
    const sign = makeSign([[e.label, 64, 600]], 0.9);
    sign.position.set(e.x, 1.35, GEOM.trackZ - 0.55);
    sign.rotation.y = e.face;
    g.add(post, sign);
  }
  // Nearest managed hives: a sign beyond the 0 m end with the published distance from this row
  // (meta.hive.rowDistanceM; AGRICAM manuscript Sec. 2.2). Context only; the hives are not drawn.
  if (meta.hive && meta.hive.rowDistanceM != null) {
    const hsign = makeSign([['Nearest managed hives', 64, 700],
      [`${meta.hive.rowDistanceM} m from this row (AGRICAM)`, 52, 400, COLORS.ink2]], 1.4);
    hsign.position.set(GEOM.rowStart - 1.6, 1.25, GEOM.trackZ - 0.4);
    hsign.rotation.y = Math.PI / 2;
    g.add(hsign);
  }
  scene.add(g);
  return g;
}

export function buildRobot(scene) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: COLORS.robot });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.26), mat);
  body.position.set(0, GEOM.trackY - 0.27, 0);
  const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.05), mat);
  hanger.position.set(0, GEOM.trackY - 0.06, 0);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 12), new THREE.MeshLambertMaterial({ color: '#555' }));
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, GEOM.cameraY, -0.15);
  g.add(body, hanger, lens);
  g.position.set(0, 0, GEOM.trackZ);
  scene.add(g);
  return g;
}

// Schematic camera-view frame on the canopy face of the monitored row (extent NOT measured).
export function buildViewFrame(scene) {
  const g = new THREE.Group();
  const zFace = GEOM.rowZ[GEOM.monitoredRow] + GEOM.canopyRadius + 0.06;
  const w = GEOM.viewWidth / 2, y0 = 1.0 - GEOM.viewHeight / 2, y1 = 1.0 + GEOM.viewHeight / 2;
  const corners = [[-w, y0], [w, y0], [w, y1], [-w, y1]].map(([x, y]) => new THREE.Vector3(x, y, zFace));
  const mat = new THREE.LineBasicMaterial({ color: COLORS.ink2, transparent: true, opacity: 0.8 });
  g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(corners), mat));
  const cam = new THREE.Vector3(0, GEOM.cameraY, GEOM.trackZ - 0.15);
  const rays = [];
  for (const c of corners) rays.push(cam.clone(), c);
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rays),
    new THREE.LineBasicMaterial({ color: COLORS.ink2, transparent: true, opacity: 0.35 })));
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(GEOM.viewWidth, GEOM.viewHeight),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false }));
  fill.position.set(0, 1.0, zFace);
  g.add(fill);
  g.visible = false;
  scene.add(g);
  return g;
}
