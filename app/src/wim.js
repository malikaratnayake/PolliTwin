// World-in-miniature of the block: a small 3D map of all 25 polytunnels used as an overview and for
// travel. Along the rows it is to scale. Across the rows the two monitored tunnels are drawn wide
// (with the across-row exaggeration) and the other tunnels are compressed to thin strips, so both
// monitored rows stay legible on one map; the across-row axis is therefore NOT to scale between them.
// One tile per station (at its measured position) coloured by the active layer for the shared time;
// tiles are shorter than the station spacing, so the gaps show the canopy between camera views that is
// never observed. Older observations are faded, unobserved stations have no tile. A flat arrow marks
// where the user is; clicking a tile travels to that station. Held in the left hand in VR; floats in
// front of the viewer on desktop.
import * as THREE from 'three';
import { GEOM, COLORS, SITE, rampColor, rowZ, northX, southX, tunnelRows, tunnelLabel } from './config.js';
import { makeSign } from './scene.js';

const LEN = 0.6;              // model length (m) along the rows
const WIDTH_EXAG = 1.25;      // across-row exaggeration of the monitored tunnels (schematic)
const THIN = 0.003;           // map width of each unmonitored tunnel (m)
const LABEL_W = 0.15;         // margin for the tunnel labels, left of the north ends

function onTop(mat, order) {  // drawn over the scene, in a fixed order, so it never clips into geometry
  mat.depthTest = false;
  mat.depthWrite = false;
  mat.transparent = true;
  return order;
}

// tunnels = [{ id, k, group (local -> site offset), stations }], hive = { x, z } (site frame)
export function createWIM(tunnels, hive) {
  const K = SITE.nTunnels;
  const monitored = new Map(tunnels.map((t) => [t.k, t]));
  const xs = tunnels.flatMap((t) => [northX(tunnelRows(t.k)[2]), southX(tunnelRows(t.k)[2])]).concat(hive.x);
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1;
  const s = LEN / (x1 - x0);
  const X = (x) => (x - (x0 + x1) / 2) * s;

  // across-row mapping: piecewise linear over tunnel boundaries (site z -> map z)
  const half = SITE.pitch * 1.5;
  const knotsZ = [], knotsM = [];
  let acc = 0;
  for (let k = 1; k <= K; k++) {
    const zc = rowZ(tunnelRows(k)[1]);
    const w = monitored.has(k) ? 2 * half * s * WIDTH_EXAG : THIN;
    if (k === 1) { knotsZ.push(zc - half); knotsM.push(0); }
    acc += w;
    knotsZ.push(zc + half); knotsM.push(acc);
  }
  const mid = acc / 2;
  const Z = (z) => {
    if (z <= knotsZ[0]) return knotsM[0] - mid + (z - knotsZ[0]) * s;            // outside: to scale
    for (let i = 1; i < knotsZ.length; i++) {
      if (z <= knotsZ[i]) {
        const t = (z - knotsZ[i - 1]) / (knotsZ[i] - knotsZ[i - 1]);
        return knotsM[i - 1] + t * (knotsM[i] - knotsM[i - 1]) - mid;
      }
    }
    return knotsM.at(-1) - mid + (z - knotsZ.at(-1)) * s;
  };
  const group = new THREE.Group();
  group.name = 'wim';
  const add = (geo, color, x, y, z, order, opacity = 1) => {
    const mat = new THREE.MeshBasicMaterial({ color, opacity });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = onTop(mat, order);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const zA = Z(knotsZ[0]), zB = Z(knotsZ.at(-1));
  const zHive = Z(hive.z);
  const zLo = Math.min(zA, zHive) - 0.012, zHi = Math.max(zB, zHive) + 0.012;
  add(new THREE.BoxGeometry(LEN + 0.03 + LABEL_W, 0.002, zHi - zLo), '#fcfcfb', -LABEL_W / 2, 0, (zLo + zHi) / 2, 30, 0.92); // base

  // every tunnel as a strip from its north end to its south end; monitored tunnels with rows and track
  for (let k = 1; k <= K; k++) {
    const rows = tunnelRows(k);
    const xn = X(northX(rows[1])), xs_ = X(southX(rows[1]));
    const zc = rowZ(rows[1]);
    const za = Z(zc - half + 0.06), zb = Z(zc + half - 0.06);
    const t = monitored.get(k);
    add(new THREE.BoxGeometry(xs_ - xn, 0.002, zb - za), t ? '#eceae3' : '#d9dccf', (xn + xs_) / 2, 0.001, (za + zb) / 2, 31);
    if (!t) continue;
    rows.forEach((r, i) => {
      add(new THREE.BoxGeometry(X(southX(r)) - X(northX(r)), 0.002, GEOM.canopyRadius * 2 * s * WIDTH_EXAG),
        i === GEOM.monitoredRow ? '#7e9c6c' : '#c9d6c0', (X(northX(r)) + X(southX(r))) / 2, 0.002, Z(rowZ(r)), 32);
    });
    const label = makeSign([[tunnelLabel(t.id), 64, 700], [`crop row ${rows[2]}`, 52, 400, COLORS.ink2]], LABEL_W - 0.01,
      { px: 256, bg: 'rgba(252,252,251,0)' });
    label.material.depthTest = false;
    label.renderOrder = 37;
    label.rotation.x = -Math.PI / 2;
    label.position.set(-LEN / 2 - LABEL_W / 2, 0.004, (za + zb) / 2);
    group.add(label);
  }
  // hives (derived position)
  add(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 6), COLORS.hive, X(hive.x), 0.004, zHive, 35);

  const tiles = new Map();
  const hits = [];
  const tileLen = GEOM.viewWidth * s * 1.6;   // schematic view extent, enlarged for legibility
  for (const t of tunnels) {
    const off = t.group.position;
    const zt = Z(off.z + (GEOM.rowZ[GEOM.monitoredRow] + GEOM.canopyRadius + GEOM.trackZ) / 2);
    for (const st of t.stations) {
      const xt = X(off.x + st.x);
      const tile = add(new THREE.BoxGeometry(tileLen, 0.004, 0.012), '#ffffff', xt, 0.004, zt, 34);
      const sel = add(new THREE.BoxGeometry(tileLen + 0.004, 0.003, 0.018), COLORS.ink, xt, 0.003, zt, 33);
      sel.visible = false;
      const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const hit = new THREE.Mesh(new THREE.BoxGeometry(2.2 * s, 0.02, 0.04), hitMat);
      hit.position.set(xt, 0.01, zt);
      hit.userData = { tunnel: t.id, station: st.station };
      group.add(hit);
      hits.push(hit);
      tiles.set(`${t.id}:${st.station}`, { tile, sel });
    }
  }
  // "you are here": a flat arrow in the map plane pointing where the viewer is looking
  const arrowShape = new THREE.Shape([[-0.009, -0.007], [0.013, 0], [-0.009, 0.007], [-0.004, 0]]
    .map(([x, y]) => new THREE.Vector2(x, y)));
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);              // lie in the map plane; shape +x stays along map +x
  const you = add(arrowGeo, COLORS.ink, 0, 0.006, 0, 36);
  return { group, tiles, hits, you, X, Z, xRange: [x0, x1], zRange: [zLo, zHi] };
}

// Colour tiles for the current station states and layer; mark the selection.
// statesByTunnel: Map tunnel id -> Map station -> state; selected = { tunnel, station } or null
export function updateWIM(wim, statesByTunnel, layer, selected) {
  for (const [key, { tile, sel }] of wim.tiles) {
    const [tunnel, sNum] = key.split(':');
    const station = Number(sNum);
    const info = statesByTunnel.get(tunnel)?.get(station);
    const o = info && info.obs;
    const v = o ? layer.value(o) : null;
    tile.visible = !!o;
    if (o) {
      tile.material.color.set(v === null ? '#d6d4cc' : (layer.kind === 'count' && v === 0) ? '#eeede8' : rampColor(layer, v));
      tile.material.opacity = info.state === 'current' ? 1 : 0.35;
    }
    sel.visible = !!selected && selected.tunnel === tunnel && selected.station === station;
  }
}

export function updateYou(wim, viewer) {     // viewer = site position {x, z} and view direction {dx, dz}
  wim.you.position.x = Math.max(wim.X(wim.xRange[0]), Math.min(wim.X(wim.xRange[1]), wim.X(viewer.x)));
  wim.you.position.z = Math.max(wim.zRange[0], Math.min(wim.zRange[1], wim.Z(viewer.z)));
  if (viewer.dx !== undefined) wim.you.rotation.y = Math.atan2(-viewer.dz, viewer.dx);
}
