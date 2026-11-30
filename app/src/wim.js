// World-in-miniature of the monitored row: a small 3D model of the same polytunnel used as an
// overview and for travel. One tile per station (at its measured position) coloured by the active
// layer for the selected traversal; tiles are shorter than the station spacing, so the gaps show the
// canopy between camera views that is never observed. Older observations are faded, unobserved
// stations have no tile. A cone marks where the user is; clicking a tile travels to that station.
// Held in the left hand in VR; floats in front of the viewer on desktop.
import * as THREE from 'three';
import { GEOM, COLORS, rampColor } from './config.js';

const LEN = 0.6;              // model length (m) for the whole row
const WIDTH_EXAG = 1.8;       // across-row exaggeration so rows and tiles stay legible (schematic)

function onTop(mat, order) {  // drawn over the scene, in a fixed order, so it never clips into geometry
  mat.depthTest = false;
  mat.depthWrite = false;
  mat.transparent = true;
  return order;
}

export function createWIM(stations) {
  const s = LEN / (GEOM.rowEnd - GEOM.rowStart);
  const X = (x) => (x - (GEOM.rowStart + GEOM.rowEnd) / 2) * s;
  const Z = (z) => z * s * WIDTH_EXAG;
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
  const W = Z(GEOM.halfWidth) * 2;
  add(new THREE.BoxGeometry(LEN + 0.02, 0.002, W + 0.02), '#fcfcfb', 0, 0, 0, 30, 0.92);           // base
  add(new THREE.BoxGeometry(LEN, 0.002, 0.003), COLORS.hoop, 0, 0.001, -W / 2, 31);                  // walls
  add(new THREE.BoxGeometry(LEN, 0.002, 0.003), COLORS.hoop, 0, 0.001, W / 2, 31);
  GEOM.rowZ.forEach((z, i) => {
    add(new THREE.BoxGeometry(LEN, 0.002, Z(GEOM.canopyRadius) * 2),
      i === GEOM.monitoredRow ? '#7e9c6c' : '#c9d6c0', 0, 0.002, Z(z), 32);
  });
  add(new THREE.BoxGeometry(LEN, 0.002, 0.0025), COLORS.track, 0, 0.003, Z(GEOM.trackZ), 33);        // track
  const tiles = new Map();
  const hits = [];
  const tileLen = GEOM.viewWidth * s * 1.4;   // schematic view extent, slightly enlarged for legibility
  for (const st of stations) {
    const zt = (Z(GEOM.rowZ[GEOM.monitoredRow] + GEOM.canopyRadius) + Z(GEOM.trackZ)) / 2;
    const tile = add(new THREE.BoxGeometry(tileLen, 0.004, 0.016), '#ffffff', X(st.x), 0.004, zt, 34);
    const sel = add(new THREE.BoxGeometry(tileLen + 0.005, 0.003, 0.022), COLORS.ink, X(st.x), 0.003, zt, 33);
    sel.visible = false;
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(2.2 * s, 0.02, 0.05), hitMat);
    hit.position.set(X(st.x), 0.01, zt);
    hit.userData.station = st.station;
    group.add(hit);
    hits.push(hit);
    tiles.set(st.station, { tile, sel });
  }
  // "you are here": a flat arrow in the map plane pointing where the viewer is looking
  const arrowShape = new THREE.Shape([[-0.009, -0.007], [0.013, 0], [-0.009, 0.007], [-0.004, 0]]
    .map(([x, y]) => new THREE.Vector2(x, y)));
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);              // lie in the map plane; shape +x stays along map +x
  const you = add(arrowGeo, COLORS.ink, 0, 0.006, 0, 36);
  return { group, tiles, hits, you, X, Z };
}

// Colour tiles for the current station states and layer; mark the selection and the viewer position.
export function updateWIM(wim, states, layer, selected, viewer) {
  for (const [station, { tile, sel }] of wim.tiles) {
    const info = states.get(station);
    const o = info && info.obs;
    const v = o ? layer.value(o) : null;
    tile.visible = !!o;
    if (o) {
      tile.material.color.set(v === null ? '#d6d4cc' : (layer.kind === 'count' && v === 0) ? '#eeede8' : rampColor(layer, v));
      tile.material.opacity = info.state === 'current' ? 1 : 0.35;
    }
    sel.visible = station === selected;
  }
  if (viewer) updateYou(wim, viewer);
}

export function updateYou(wim, viewer) {     // viewer = world position {x, z} and view direction {dx, dz}
  wim.you.position.x = Math.max(wim.X(GEOM.rowStart), Math.min(wim.X(GEOM.rowEnd), wim.X(viewer.x)));
  wim.you.position.z = Math.max(-0.03, Math.min(0.03, wim.Z(viewer.z)));
  if (viewer.dx !== undefined) wim.you.rotation.y = Math.atan2(-viewer.dz, viewer.dx);
}
