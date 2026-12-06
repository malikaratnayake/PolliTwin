// Scene construction: the protected-cropping environment (schematic geometry, measured station
// positions), station markers with their bee-track glyphs, the AGRICAM robot, and the schematic
// camera-view frame shown for a selected station.
import * as THREE from 'three';
import { GEOM, COLORS, UI, SITE, rampColor, rowZ, northX, southX, tunnelRows } from './config.js';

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

// The whole block: 25 polytunnels of three crop rows each, in the tunnel-aligned site frame (x along
// the rows from the north-end line, z across). Row positions use the derived row pitch, north ends lie
// on the derived north-end line, south ends on a schematic line (config.js / data/site_layout.json).
// Tunnel shape, hoops, plants and ground are schematic, and every tunnel is built the same way; only the
// two monitored tunnels add the AGRICAM track, stations and robot (see main.js). Instanced meshes keep
// the draw calls low.
export function buildSite(scene, monitoredTunnels) {
  const env = new THREE.Group();
  env.name = 'site';
  const K = SITE.nTunnels;
  const tunnels = [];
  for (let k = 1; k <= K; k++) {
    const rows = tunnelRows(k);
    const mid = rows[1];
    tunnels.push({ k, rows, z: rowZ(mid), xN: northX(mid), xS: southX(mid), monitored: monitoredTunnels.has(k) });
  }
  const zMin = tunnels[0].z - GEOM.halfWidth, zMax = tunnels[K - 1].z + GEOM.halfWidth;
  const xMin = Math.min(...tunnels.map((t) => t.xN)), xMax = Math.max(...tunnels.map((t) => t.xS));

  // ground: grass around the block, exposed soil under it and along a 7 m headland at both ends. The
  // grass reaches well past the fog's far distance (main.js) in every direction, so it fades into the sky
  // at the true horizon; a smaller plane shows its edge below the horizon and the flat ground reads as a slope.
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000),
    new THREE.MeshLambertMaterial({ color: COLORS.grass }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.set((xMin + xMax) / 2, -0.01, (zMin + zMax) / 2);
  env.add(grass);
  const first = tunnels[0], last = tunnels[K - 1], head = 7, side = 3;
  const soil = new THREE.Shape([[first.xN - head, zMin - side], [last.xN - head, zMax + side],
    [last.xS + head, zMax + side], [first.xS + head, zMin - side]].map(([x, z]) => new THREE.Vector2(x, z)));
  const soilGeo = new THREE.ShapeGeometry(soil);
  soilGeo.rotateX(Math.PI / 2);                     // shape (x, y) -> world (x, 0, y)
  const soilMesh = new THREE.Mesh(soilGeo, new THREE.MeshLambertMaterial({ color: COLORS.ground, side: THREE.DoubleSide }));
  env.add(soilMesh);

  // weed-mat strip under each row (one instanced unit plane, scaled per row)
  const nRows = K * 3;
  const mats = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#8f8a80' }), nRows);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const sc = new THREE.Vector3(); const v = new THREE.Vector3();
  let i = 0;
  for (let r = 1; r <= nRows; r++) {
    m.compose(v.set((northX(r) + southX(r)) / 2, 0.004, rowZ(r)), q.identity(), sc.set(southX(r) - northX(r), 1, 1.3));
    mats.setMatrixAt(i++, m);
  }
  env.add(mats);

  // covers: arch + side walls per tunnel (translucent, open ends). Half cylinder (theta 0..PI = the
  // local +x half); rotating 90 deg about z puts its axis along world x and local +x up, so the half
  // becomes the roof; scale gives the schematic profile and the tunnel length.
  const archGeo = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true, 0, Math.PI);
  const wallGeo = new THREE.PlaneGeometry(1, GEOM.wallHeight);
  const coverMat = new THREE.MeshLambertMaterial({ color: COLORS.cover, transparent: true, opacity: 0.28,
    side: THREE.DoubleSide, depthWrite: false });
  // Tunnels with monitoring data are highlighted from OUTSIDE only: a tinted shell just outside the
  // cover, drawn front-faces-only (outward), so it is culled when seen from inside and the inside of
  // every tunnel stays the same. Their entrances get a thicker coloured hoop (below).
  const shellMat = new THREE.MeshLambertMaterial({ color: COLORS.monitored, transparent: true, opacity: 0.32,
    side: THREE.FrontSide, depthWrite: false });
  const hoopSpots = [];
  for (const t of tunnels) {
    const L = t.xS - t.xN, xm = (t.xN + t.xS) / 2;
    const arch = new THREE.Mesh(archGeo, coverMat);
    arch.scale.set(GEOM.apexHeight - GEOM.wallHeight, L, GEOM.halfWidth);
    arch.rotation.set(0, 0, Math.PI / 2);
    arch.position.set(xm, GEOM.wallHeight, t.z);
    env.add(arch);
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(wallGeo, coverMat);
      wall.scale.x = L;
      wall.position.set(xm, GEOM.wallHeight / 2, t.z + s * GEOM.halfWidth);
      env.add(wall);
    }
    if (t.monitored) {
      const shell = new THREE.Mesh(archGeo, shellMat);
      shell.scale.set(GEOM.apexHeight - GEOM.wallHeight + 0.03, L, GEOM.halfWidth + 0.03);
      shell.rotation.set(0, 0, Math.PI / 2);
      shell.position.set(xm, GEOM.wallHeight, t.z);
      env.add(shell);
      for (const s of [-1, 1]) {
        const wall = new THREE.Mesh(wallGeo, shellMat);           // plane faces +z; turn it to face outward
        wall.scale.x = L;
        wall.rotation.y = s > 0 ? 0 : Math.PI;
        wall.position.set(xm, GEOM.wallHeight / 2, t.z + s * (GEOM.halfWidth + 0.03));
        env.add(wall);
      }
    }
    const n = Math.max(1, Math.round(L / GEOM.hoopSpacing));
    for (let j = 0; j <= n; j++) hoopSpots.push([t.xN + (L * j) / n, t.z]);
  }

  // hoops (one instanced tube)
  const pts = [];
  for (let j = 0; j <= 24; j++) {
    const z = -GEOM.halfWidth + (2 * GEOM.halfWidth * j) / 24;
    pts.push(new THREE.Vector3(0, archY(z), z));
  }
  const hoopCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, -GEOM.halfWidth), ...pts,
    new THREE.Vector3(0, 0, GEOM.halfWidth)]);
  const hoops = new THREE.InstancedMesh(new THREE.TubeGeometry(hoopCurve, 24, 0.025, 3, false),
    new THREE.MeshLambertMaterial({ color: COLORS.hoop }), hoopSpots.length);
  hoopSpots.forEach(([x, z], j) => { m.compose(v.set(x, 0, z), q.identity(), sc.set(1, 1, 1)); hoops.setMatrixAt(j, m); });
  env.add(hoops);
  const entranceGeo = new THREE.TubeGeometry(hoopCurve, 48, 0.07, 8, false);
  const entranceMat = new THREE.MeshLambertMaterial({ color: COLORS.monitored });
  for (const t of tunnels) {
    if (!t.monitored) continue;
    for (const x of [t.xN, t.xS]) {
      const h = new THREE.Mesh(entranceGeo, entranceMat);
      h.position.set(x, 0, t.z);
      env.add(h);
    }
  }

  // crop rows: pots and canopy, the same in every tunnel (schematic spacing and size). Each tunnel has
  // the same plants at three levels of detail; updateSiteDetail() shows full detail (with pots) in the
  // tunnel the viewer is in and its neighbours, and lighter versions further away, where they are only
  // seen through several covers. Plant positions and sizes are identical at every level.
  const rnd = mulberry32(7);
  const c = new THREE.Color();
  const canopyGeo = [2, 1, 0].map((d) => new THREE.IcosahedronGeometry(1, d));
  const canopyMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const potGeo = new THREE.CylinderGeometry(0.2, 0.16, 0.34, 10);
  const potMat = new THREE.MeshLambertMaterial({ color: COLORS.pot });
  for (const t of tunnels) {
    const spots = [];
    for (const r of t.rows) {
      const x0 = northX(r), L = southX(r) - x0, z = rowZ(r);
      const n = Math.floor(L / GEOM.plantSpacing);
      for (let j = 0; j < n; j++) spots.push([x0 + GEOM.plantSpacing * (j + 0.5), z]);
    }
    const levels = canopyGeo.map((g) => new THREE.InstancedMesh(g, canopyMat, spots.length));
    const pots = new THREE.InstancedMesh(potGeo, potMat, spots.length);
    spots.forEach(([x, z], j) => {
      m.compose(v.set(x, 0.17, z), q.identity(), sc.set(1, 1, 1));
      pots.setMatrixAt(j, m);
      const r = GEOM.canopyRadius * (0.85 + 0.25 * rnd());
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      m.compose(v.set(x + (rnd() - 0.5) * 0.15, 0.36 + r * 0.95, z + (rnd() - 0.5) * 0.1), q,
        sc.set(r * 0.9, r * (0.95 + 0.2 * rnd()), r));
      c.set(COLORS.canopy[Math.floor(rnd() * COLORS.canopy.length)]);
      for (const lv of levels) { lv.setMatrixAt(j, m); lv.setColorAt(j, c); }
    });
    t.detail = { levels, pots, shown: -1 };
    env.add(pots, ...levels);
  }
  updateSiteDetail({ tunnels }, tunnels[0].z);

  // tunnel number above each north entrance (monitored tunnels get their own sign, see buildTunnelBoard)
  for (const t of tunnels) {
    if (t.monitored) continue;
    const sign = makeSign([[`Tunnel ${t.k}`, 64, 700], [`rows ${t.rows[0]}–${t.rows[2]}`, 46, 400, COLORS.ink2]], 1.5, { px: 256 });
    sign.position.set(t.xN - 0.3, GEOM.wallHeight + 1.9, t.z);
    sign.rotation.y = -Math.PI / 2;
    env.add(sign);
  }
  scene.add(env);
  return { env, tunnels, bounds: { xMin, xMax, zMin, zMax } };
}

// Level of detail by distance across the rows from the viewer (site z): full detail with pots in the
// viewer's tunnel and its neighbours, medium up to four tunnels away, coarse beyond.
export function updateSiteDetail(site, viewerZ) {
  const pitch = SITE.pitch * SITE.rowsPerTunnel;
  for (const t of site.tunnels) {
    const d = Math.abs(viewerZ - t.z) / pitch;
    const lv = d < 1.6 ? 0 : d < 4.5 ? 1 : 2;
    if (lv === t.detail.shown) continue;
    t.detail.levels.forEach((mesh, i) => { mesh.visible = i === lv; });
    t.detail.pots.visible = lv === 0;
    t.detail.shown = lv;
  }
}

// Per monitored tunnel (local frame): the suspended AGRICAM track with hangers, from north to south end.
export function buildTrack(parent, xFrom, xTo) {
  const L = xTo - xFrom;
  const trackMat = new THREE.MeshLambertMaterial({ color: COLORS.track });
  const track = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, L, 8), trackMat);
  track.rotation.z = Math.PI / 2;
  track.position.set((xFrom + xTo) / 2, GEOM.trackY, GEOM.trackZ);
  parent.add(track);
  const hangTop = archY(GEOM.trackZ);
  for (let x = xFrom; x <= xTo + 0.01; x += 6) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, hangTop - GEOM.trackY, 4), trackMat);
    h.position.set(x, (hangTop + GEOM.trackY) / 2, GEOM.trackZ);
    parent.add(h);
  }
}

// Managed hives at the position derived from the published station-to-hive distances (site frame).
export function buildHives(scene, hive) {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshLambertMaterial({ color: COLORS.hive });
  const lidMat = new THREE.MeshLambertMaterial({ color: '#8a6d1f' });
  [[-0.9, 0], [0, 0], [0.9, 0], [-0.45, 1.0], [0.45, 1.0]].forEach(([dz, dx]) => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.42), boxMat);
    box.position.set(dx, 0.4, dz);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.48), lidMat);
    lid.position.set(dx, 0.7, dz);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.38), lidMat);
    stand.position.set(dx, 0.06, dz);
    g.add(box, lid, stand);
  });
  const sign = makeSign([['Managed hives', 64, 700],
    ['position derived from published', 44, 400, COLORS.ink2], ['station-to-hive distances', 44, 400, COLORS.ink2]], 2.0);
  sign.position.set(0, 2.1, 0);                    // turned towards the viewer each frame (main.js)
  g.add(sign);
  g.position.set(hive.x, 0, hive.z);
  scene.add(g);
  return { group: g, sign };
}

// North arrow on the headland (approximate: README bearing 'about 322 degrees' for the rows).
export function buildNorthArrow(scene, x, z, north) {
  const shape = new THREE.Shape([[-0.9, -1.4], [0, 1.6], [0.9, -1.4], [0, -0.7]].map(([a, b]) => new THREE.Vector2(a, b)));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);                        // shape +y -> world -z
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: COLORS.ink }));
  mesh.position.set(x, 0.03, z);
  mesh.rotation.y = Math.atan2(-north.x, -north.z);  // arrow tip (local -z) towards north
  const label = makeSign([['N', 90, 700], ['approx.', 40, 400, COLORS.ink2]], 1.2, { px: 128 });
  label.position.set(x + north.x * 2.8, 1.0, z + north.z * 2.8);
  label.rotation.y = -Math.PI / 2;
  scene.add(mesh, label);
}

// A station is marked by a collar on the track at its recorded position (state-coloured). Its
// observation for the selected traversal is summarised above the track as a short row of beads:
// one blue bead per observed flower visit, or a single small grey bead when the station was
// observed but no visit was recorded. Beads are a data glyph, not insect or flower positions.
export function buildStations(parent, stations, tunnel) {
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
    hit.userData.tunnel = tunnel;
    g.add(collar, ring, hit);
    parent.add(g);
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

// Tunnel-end markers on the monitored-row side (local frame of a monitored tunnel): the north end is
// the surveyed north-end marker (published); the south end is not documented (schematic position).
export function buildEndMarkers(parent, xNorth, xSouth) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshLambertMaterial({ color: COLORS.ink2 });
  const ends = [
    { x: xNorth, face: Math.PI / 2, lines: [['North end (0 m)', 64, 600], ['surveyed marker', 46, 400, COLORS.ink2]] },
    { x: xSouth, face: -Math.PI / 2, lines: [['South end', 64, 600], ['position not documented', 46, 400, COLORS.ink2]] },
  ];
  for (const e of ends) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), postMat);
    post.position.set(e.x, 0.6, GEOM.trackZ - 0.55);
    for (const side of [0, Math.PI]) {               // two-sided: readable from inside and outside the tunnel
      const sign = makeSign(e.lines, 0.9);
      sign.position.set(e.x + (side ? -0.01 : 0.01) * Math.sign(Math.sin(e.face)), 1.4, GEOM.trackZ - 0.55);
      sign.rotation.y = e.face + side;
      g.add(sign);
    }
    g.add(post);
  }
  parent.add(g);
  return g;
}

// Status board above a monitored tunnel's north entrance (local frame): tunnel, crop row, and what
// the shared clock shows in this tunnel. Redrawn by drawTunnelBoard when the time changes.
export function buildTunnelBoard(parent, xNorth) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 300;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6 * 300 / 1024),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
  mesh.position.set(xNorth - 0.3, GEOM.apexHeight + 1.0, 0);   // above the roof, readable from the headland and from above
  mesh.rotation.y = -Math.PI / 2;                   // faces north, towards someone arriving at the entrance
  parent.add(mesh);
  return { mesh, canvas, tex };
}

export function drawTunnelBoard(board, title, sub, status, active) {
  const ctx = board.canvas.getContext('2d');
  const W = board.canvas.width, H = board.canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(252,252,251,0.95)';
  ctx.beginPath(); ctx.roundRect(6, 6, W - 12, H - 12, 26); ctx.fill();
  ctx.lineWidth = active ? 10 : 3;
  ctx.strokeStyle = active ? COLORS.selected : 'rgba(11,11,11,0.25)';
  ctx.stroke();
  const font = (w, px) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.ink; ctx.font = font(700, 76); ctx.fillText(title, W / 2, 96);
  ctx.fillStyle = COLORS.ink2; ctx.font = font(400, 46); ctx.fillText(sub, W / 2, 164);
  ctx.fillStyle = COLORS.ink; ctx.font = font(600, 46); ctx.fillText(status, W / 2, 238);
  board.tex.needsUpdate = true;
}

export function buildRobot(parent) {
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
  parent.add(g);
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
