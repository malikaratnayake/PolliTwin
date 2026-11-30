// Geometry and style of the prototype polytunnel.
//
// MEASURED (from the AGRICAM data / manuscript):
//   - station order (RFID) and station positions along the row: data/observations_*.json -> stations[].x
//     (distance from the row's reference end, metres; published dataset)
//   - monitored-row length ~81 m (Tunnel B, manuscript Sec. 2.2)
//   - three crop rows per tunnel; AGRICAM on a suspended track beside the outer row, filming its
//     camera-facing side (manuscript Fig. 4)
// SCHEMATIC (not recorded in the dataset; chosen only to make the scene legible):
//   - everything else below marked "schematic".
//
// Coordinates: x = along the row (metres from the row's reference end, same axis as the data),
// z = across the tunnel (+z towards the AGRICAM side), y = up.

export const GEOM = {
  // Row ends are set at load time from the data (main.js): the recorded stations' span plus
  // meta.endOffsetM at each end, so that rowEnd - rowStart = the documented row length (A ~90 m,
  // B ~81 m). The split of the unrecorded margin between the two ends is approximate.
  rowStart: -3.0,
  rowEnd: 78.0,
  halfWidth: 4.0,          // schematic: tunnel half-width (8 m tunnel)
  wallHeight: 1.1,         // schematic
  apexHeight: 4.0,         // schematic
  hoopSpacing: 3.0,        // schematic
  rowZ: [-2.6, 0.0, 2.6],  // schematic row spacing; index 2 is the monitored (outer) row
  monitoredRow: 2,
  plantSpacing: 0.9,       // schematic
  canopyRadius: 0.45,      // schematic
  trackZ: 3.45,            // schematic: track beside the monitored row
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
  ground: '#d9d3c6', aisle: '#cfc8b8',
  cover: '#ffffff', hoop: '#a3a19b', track: '#57554f', robot: '#1f1e1c',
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
  panelY: 2.32, panelZ: 2.25,   // panel floats above the monitored row, below the roof
};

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
