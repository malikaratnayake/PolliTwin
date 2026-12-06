// Geometry and style of the prototype polytunnel.
//
// MEASURED (from the AGRICAM dataset and the AGRICAM paper, arXiv:2608.29237):
//   - station order (RFID) and station positions along the row: data/observations_*.json -> stations[].x
//     (metres from the row's northernmost station; published dataset)
//   - monitored-row length ~81 m (Tunnel B, AGRICAM paper Sec. 2.2)
//   - three crop rows per tunnel; AGRICAM on a suspended track beside the outer row, filming its
//     camera-facing side (AGRICAM paper Fig. 4)
// SCHEMATIC (not recorded in the dataset; chosen only to make the scene legible):
//   - everything else below marked "schematic".
//
// Coordinates. The site (all 25 tunnels, data/site_layout.json) uses a tunnel-aligned frame: x = along
// the rows from the north-end line towards the south end, z = across the rows (+z towards increasing
// crop-row numbers), y = up. Each monitored tunnel has a local frame with the same axes: x = metres
// from the row's northernmost station (same axis as the data), z = across the tunnel from its centre
// (+z towards the monitored outer row and the AGRICAM track). applySite() fills in the across-row
// geometry from the derived row pitch.

export const GEOM = {
  halfWidth: 4.12,         // set by applySite: 1.5 row pitches less a schematic 0.25 m gap between tunnels
  wallHeight: 1.1,         // schematic
  apexHeight: 4.0,         // schematic
  hoopSpacing: 3.0,        // schematic
  rowZ: [-2.83, 0.0, 2.83], // set by applySite from the derived row pitch; index 2 is the monitored (outer) row
  monitoredRow: 2,
  plantSpacing: 0.9,       // schematic
  canopyRadius: 0.45,      // schematic
  trackOffset: 0.85,       // schematic: track this far beyond the monitored row's axis (outer side)
  trackZ: 3.68,            // = rowZ[2] + trackOffset; set by applySite
  trackY: 1.75,            // schematic: track height
  cameraY: 1.4,            // schematic: camera height on the robot
  viewWidth: 1.0,          // schematic: extent of the camera view on the canopy (NOT measured)
  viewHeight: 0.6,         // schematic
  eyeHeight: 1.6,          // desktop viewer eye height
};

export const COLORS = {
  bee: '#eb6834',          // honeybee track (validated categorical slot 2)
  visit: '#2a78d6',        // flower visit (slot 1)
  flower: '#1baf7a',       // flower detection (slot 3)
  flowerLight: '#9fdfc5',
  ink: '#0b0b0b', ink2: '#52514e', muted: '#898781',
  background: '#e8ecef',
  ground: '#d9d3c6', aisle: '#cfc8b8', grass: '#9fb38a', hive: '#e9b949',
  cover: '#ffffff', monitored: '#3f86d8', hoop: '#a3a19b', track: '#57554f', robot: '#1f1e1c',
  pot: '#4d4b47', canopy: ['#6f9a5b', '#7aa364', '#668f53'],
  stationCurrent: '#2f2e2b', stationOlder: '#b9b7ae', stationNone: '#d6d4cc', selected: '#2a78d6',
};

export const UI = {
  // Overview encoding: one blue bead per observed flower visit at the station (<= 10 per observation on
  // 30 Jul), or one small grey bead when the station was observed with no visit. No bead = not observed.
  maxGlyph: 12,
  beadLift: 0.17,          // beads sit in a row just above the track, centred on the station
  beadStep: 0.13, beadRadius: 0.055,
  neutral: '#c9c7bf',
  panelWidth: 1.15,        // metres
  panelY: 2.32, panelZ: 2.43,   // panel floats above the monitored row, below the roof (z set by applySite)
};

// Site layout (data/site_layout.json, pipeline/site_layout.py). Crop rows are numbered from 1; tunnel k
// holds rows 3k-2..3k. Row A = crop row 48 (tunnel 16), Row B = crop row 24 (tunnel 8).
export const SITE = { layout: null, pitch: 2.83, nTunnels: 25, rowsPerTunnel: 3 };

export function applySite(layout) {
  const p = layout.rowPitchM;
  Object.assign(SITE, { layout, pitch: p, nTunnels: layout.site.nTunnels, rowsPerTunnel: layout.site.rowsPerTunnel });
  GEOM.rowZ = [-p, 0, p];
  GEOM.halfWidth = 1.5 * p - 0.125;
  GEOM.trackZ = p + GEOM.trackOffset;
  UI.panelZ = p - 0.4;
}
const lineX = (line, r) => line.x0 + line.slopeXPerRow * (r - line.refRow);
export const rowZ = (r) => SITE.layout.monitored.A.northEnd.z + (r - SITE.layout.monitored.A.cropRow) * SITE.pitch;
export const northX = (r) => lineX(SITE.layout.northEndLine, r);     // derived (interpolated/extrapolated)
export const southX = (r) => lineX(SITE.layout.southEndLine, r);     // schematic (south end not documented)
export const tunnelRows = (k) => [3 * k - 2, 3 * k - 1, 3 * k];
export const tunnelOfRow = (r) => Math.ceil(r / 3);
export function tunnelLabel(id) {                     // 'Tunnel 8 (B)'
  return `Tunnel ${SITE.layout.monitored[id].tunnel} (${id})`;
}
// North in the site frame (x, z), from the README bearing of the rows (approximate; north arrow only).
export function northVector() {
  const b = (Math.PI / 180) * SITE.layout.orientation.alongBearingDeg;     // bearing of +x; +z is 90 degrees clockwise
  return { x: Math.cos(b), z: Math.cos(b + Math.PI / 2) };
}


// Observation layers (one shown at a time). 'count' layers use one bead per unit at full scale;
// 'shade' layers use one bead whose shade encodes the value. The map tiles use the shade ramp for all.
// value(o) returns null when that stream has no data for the observation.
export const LAYERS = [
  { id: 'visits', label: 'Flower visits', kind: 'count', color: COLORS.visit, ramp: ['#d6e6fa', '#1c5cab'],
    lo: 0, hi: 6, value: (o) => o.nVisits, unit: (v) => `${v} visit${v === 1 ? '' : 's'}` },
  { id: 'bees', label: 'Bee tracks', kind: 'count', color: COLORS.bee, ramp: ['#fbe0d4', '#b8441a'],
    lo: 0, hi: 8, value: (o) => o.nBees, unit: (v) => `${v} bee track${v === 1 ? '' : 's'}` },
  { id: 'flowers', label: 'Flowers detected', kind: 'shade', color: COLORS.flower, ramp: ['#dff4ea', '#0b5e40'],
    lo: 0, hi: 80, value: (o) => (o.hasFlowers ? o.nFlowers : null), unit: (v) => `${v} flowers` },
  { id: 'temp', label: 'Temperature', kind: 'shade', color: '#6250d6', ramp: ['#ece9fb', '#2f2475'],
    lo: 18, hi: 29, value: (o) => (o.hasEnv ? o.T : null), unit: (v) => `${v.toFixed(1)} °C` },
];

export function rampColor(layer, v) {          // hex string for value v on the layer's single-hue ramp
  const t = Math.max(0, Math.min(1, (v - layer.lo) / (layer.hi - layer.lo)));
  const a = parseInt(layer.ramp[0].slice(1), 16), b = parseInt(layer.ramp[1].slice(1), 16);
  const ch = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
}
