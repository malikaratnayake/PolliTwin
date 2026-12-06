// Observation panel and time control, drawn on canvases and shown as textured planes in the 3D
// scene, so the same UI works on a desktop screen and inside a WebXR headset.
//
// The panel follows the investigative sequence: WHERE (station, position) -> WHEN (observation time
// and its provenance relative to the selected traversal) -> WHAT (visits, bee tracks, flowers,
// microclimate) -> EVIDENCE (the camera-view observation the counts were derived from) ->
// THROUGH TIME (visits observed at this same station in each traversal).
import * as THREE from 'three';
import { COLORS, UI } from './config.js';
import { fmtClock } from './state.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
const PW = 1200, PH = 850;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function polyline(ctx, flat, sx, ox, oy) {
  if (flat.length < 4) return;
  ctx.beginPath();
  ctx.moveTo(ox + flat[0] * sx, oy + flat[1] * sx);
  for (let i = 2; i < flat.length; i += 2) ctx.lineTo(ox + flat[i] * sx, oy + flat[i + 1] * sx);
  ctx.stroke();
}

// Image-plane content of one observation: flower detections, smoothed trajectories, visit frames.
// frame = null draws the whole clip; otherwise only what had happened by that video frame (playback):
// trajectories up to the frame, visit frames as they occur, and a visited flower's ring once its visit
// has started. All in 2D camera coordinates.
function polylineUpTo(ctx, flat, frames, frame, s, ox, oy) {
  let n = flat.length / 2;
  if (frame !== null) { n = 0; while (n < frames.length && frames[n] <= frame) n++; }
  if (n < 2) return;
  ctx.beginPath();
  ctx.moveTo(ox + flat[0] * s, oy + flat[1] * s);
  for (let i = 1; i < n; i++) ctx.lineTo(ox + flat[2 * i] * s, oy + flat[2 * i + 1] * s);
  ctx.stroke();
}

// Where a track's bee is at a video frame: interpolated between its thinned points (every 2nd frame),
// heading along its motion (looking back along the track if it is hovering). null outside the track.
function beeAt(tr, frame) {
  const f = tr.f, p = tr.p;
  if (!f || !f.length || frame < f[0] || frame > f[f.length - 1]) return null;
  let k = 0; while (k + 1 < f.length && f[k + 1] <= frame) k++;
  const k1 = Math.min(k + 1, f.length - 1);
  const t = k1 > k ? (frame - f[k]) / Math.max(f[k1] - f[k], 1) : 0;
  const bx = p[2 * k] + (p[2 * k1] - p[2 * k]) * t, by = p[2 * k + 1] + (p[2 * k1 + 1] - p[2 * k + 1]) * t;
  let heading = 0;
  for (let j = k1, i = k1 - 1; i >= 0 && i >= k1 - 15; i--) {          // last clear movement (> 6 px)
    const dx = p[2 * j] - p[2 * i], dy = p[2 * j + 1] - p[2 * i + 1];
    if (dx * dx + dy * dy > 36) { heading = Math.atan2(dy, dx); break; }
  }
  return { x: bx, y: by, heading };
}

// A small honeybee silhouette (top view, head towards +x before rotation), wings beating with the frame.
// Schematic marker of the tracked position; size is not to scale.
function drawBee(ctx, cx, cy, heading, frame) {
  const L = 21;                                       // half body length (px on the panel canvas)
  const flap = 0.35 + 0.3 * Math.sin((frame || 0) * 2.2);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(heading);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(11,11,11,0.75)';
  for (const side of [-1, 1]) {                       // wings: pale, behind the thorax, beating
    ctx.save();
    ctx.rotate(side * (Math.PI / 2 + flap));
    ctx.beginPath();
    ctx.ellipse(L * 0.75, 0, L * 0.8, L * 0.38, 0, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();                                    // abdomen (amber, with dark bands)
  ctx.ellipse(-L * 0.45, 0, L * 0.7, L * 0.45, 0, 0, 2 * Math.PI);
  ctx.fillStyle = COLORS.bee;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#1f1e1c';
  for (const bx of [-0.2, -0.55, -0.9]) ctx.fillRect(bx * L - 2.5, -L, 5, 2 * L);
  ctx.restore();
  ctx.stroke();
  ctx.fillStyle = '#1f1e1c';
  ctx.beginPath(); ctx.ellipse(L * 0.3, 0, L * 0.35, L * 0.33, 0, 0, 2 * Math.PI); ctx.fill();   // thorax
  ctx.beginPath(); ctx.arc(L * 0.78, 0, L * 0.24, 0, 2 * Math.PI); ctx.fill();                   // head
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#1f1e1c';
  for (const side of [-1, 1]) {                       // antennae
    ctx.beginPath(); ctx.moveTo(L * 0.95, side * L * 0.1); ctx.lineTo(L * 1.3, side * L * 0.38); ctx.stroke();
  }
  ctx.restore();
}

export function drawCameraView(ctx, obs, x, y, w, frame = null) {
  const h = w * 1080 / 1920, s = w / 1920;
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = '#f4f3ef';
  ctx.fill();
  ctx.clip();
  const visitStart = new Map();                     // flower index -> first visit start frame
  for (const tr of obs.tracks) for (const v of tr.visits) {
    if (v.flower !== null) visitStart.set(v.flower, Math.min(visitStart.get(v.flower) ?? Infinity, v.f0 ?? 0));
  }
  obs.flowers.forEach(([cx, cy, r], i) => {
    const hit = visitStart.has(i) && (frame === null || visitStart.get(i) <= frame);
    ctx.beginPath();
    ctx.arc(x + cx * s, y + cy * s, Math.max(r * s, 3.2), 0, 2 * Math.PI);
    ctx.fillStyle = hit ? COLORS.flower : COLORS.flowerLight;
    ctx.fill();
    if (hit) {
      ctx.beginPath();
      ctx.arc(x + cx * s, y + cy * s, 3 * r * s, 0, 2 * Math.PI);   // visit-attribution zone (3x radius)
      ctx.strokeStyle = COLORS.visit;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  });
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bees = [];
  for (const tr of obs.tracks) {
    ctx.strokeStyle = COLORS.bee;
    ctx.lineWidth = 3.2;
    polylineUpTo(ctx, tr.p, tr.f || [], frame, s, x, y);
    if (frame !== null) {                                                  // bee position at this frame
      const b = beeAt(tr, frame);
      if (b) bees.push(b);
    }
    for (const v of tr.visits) {
      ctx.strokeStyle = COLORS.visit;
      ctx.lineWidth = 7;
      const vf = v.p.map((_, i) => (i % 2 ? null : Math.min(v.f0 + i, v.f1))).filter((f) => f !== null);
      polylineUpTo(ctx, v.p, vf, frame, s, x, y);   // visit points are every 2nd frame from f0
    }
  }
  // bee silhouettes on top of tracks and visits, at their (interpolated) position, facing their motion
  for (const bee of bees) drawBee(ctx, x + bee.x * s, y + bee.y * s, bee.heading, frame);
  ctx.restore();
  ctx.strokeStyle = '#c3c2b7';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
  return h;
}

// Camera-view rectangle on the panel canvas (for hit-testing clicks that start playback).
export const VIEW_RECT = { x: 44, y: 262, w: 680, h: 680 * 1080 / 1920, canvasW: 1200, canvasH: 850 };

export function createObservationPanel() {
  const canvas = document.createElement('canvas');
  canvas.width = PW;
  canvas.height = PH;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const w = UI.panelWidth, h = w * PH / PW;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mesh.renderOrder = 10;
  mesh.visible = false;
  return { mesh, canvas, tex, height: h };
}

function text(ctx, s, x, y, size, weight = 400, color = COLORS.ink, align = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
  ctx.textAlign = 'left';
  return ctx.measureText(s).width;
}

// info = { state, obs, ageMin }; opts = { trav, tunnel, history, travIdx, refClock, dist }
//   tunnel: label, e.g. 'Tunnel 8 (B) · row 24'
//   trav: this tunnel's traversal at the selected time (null if none has started)
//   refClock: 'HH:MM' of the selected time (shared by both tunnels; traversal end or replay time)
//   dist: stationDistances(...) -> distance from the north end (published), to the south end
//     (approximate, shown only when nearer) and the row's published hive distance
export function drawObservationPanel(panel, station, info, opts) {
  const { trav, tunnel, history, travIdx, refClock, dist, frame = null, fps = 30 } = opts;
  const ctx = panel.canvas.getContext('2d');
  ctx.clearRect(0, 0, PW, PH);
  roundRect(ctx, 6, 6, PW - 12, PH - 12, 26);
  ctx.fillStyle = 'rgba(252,252,251,0.97)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(11,11,11,0.18)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // WHERE: station, and the physical frame a grower would use (approximate distances)
  const w = text(ctx, `Station ${station.station}`, 44, 88, 58, 700);
  text(ctx, tunnel, 44 + w + 26, 88, 36, 400, COLORS.ink2);
  text(ctx, `${dist.fromNorthM.toFixed(1)} m from the north end` +
    (dist.nearestEnd === 'south' ? ` · ≈${Math.round(dist.toSouthM)} m to the south end` : '') +
    (dist.rowHiveM != null ? ` · hives ${dist.rowHiveM} m from this row` : ''), 44, 140, 32, 400, COLORS.ink2);

  // WHEN (provenance)
  const o = info && info.obs;
  if (!o) {
    text(ctx, 'No observation at this station yet today', 44, 194, 36, 400, COLORS.ink2);
  } else {
    const when = `Observed ${o.t.slice(11, 19)}`;
    const ww = text(ctx, when, 44, 194, 36, 600);
    const prov = info.state === 'current'
      ? ` · in the selected traversal (${fmtClock(trav.start)}–${fmtClock(trav.end)})`
      : ` · ${Math.round(info.ageMin)} min before the selected time (${refClock})`;
    text(ctx, prov, 44 + ww, 194, 34, 400, COLORS.ink2);

    // EVIDENCE: the camera-view observation
    const vx = 44, vy = 262, vw = 680;
    text(ctx, 'Camera view (2D)', vx, vy - 14, 28, 600, COLORS.ink2);
    const vh = drawCameraView(ctx, o, vx, vy, vw, frame);
    // playback strip under the camera view
    const clipEnd = Math.max(900, ...o.tracks.map((t) => (t.f && t.f.length ? t.f[t.f.length - 1] : 0)));
    if (frame === null) {
      text(ctx, '▶  click the camera view to play the clip (2D)', vx, vy + vh + 30, 26, 400, COLORS.muted);
    } else {
      const pw = vw - 150, py = vy + vh + 14;
      roundRect(ctx, vx, py, pw, 10, 5); ctx.fillStyle = '#e6e5df'; ctx.fill();
      roundRect(ctx, vx, py, Math.max(10, pw * Math.min(frame / clipEnd, 1)), 10, 5); ctx.fillStyle = COLORS.ink2; ctx.fill();
      for (const t of o.tracks) for (const v of t.visits) {                 // visit intervals on the strip
        ctx.fillStyle = COLORS.visit;
        ctx.fillRect(vx + pw * (v.f0 / clipEnd), py - 6, Math.max(3, pw * ((v.f1 - v.f0) / clipEnd)), 4);
      }
      text(ctx, `${(frame / fps).toFixed(1)} s`, vx + pw + 16, py + 12, 28, 600, COLORS.ink);
    }

    // WHAT: summary derived from that observation
    const cx = vx + vw + 46;
    let cy = vy + 34;
    const item = (color, kind, label, big) => {
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      if (kind === 'dot') { ctx.beginPath(); ctx.arc(cx + 14, cy - 14, 12, 0, 2 * Math.PI); ctx.fill(); }
      else { ctx.lineWidth = kind === 'thick' ? 11 : 5; ctx.beginPath(); ctx.moveTo(cx, cy - 14); ctx.lineTo(cx + 30, cy - 14); ctx.stroke(); }
      text(ctx, label, cx + 46, cy, big ? 44 : 38, big ? 700 : 400);
      cy += big ? 66 : 56;
    };
    item(COLORS.visit, 'thick', `${o.nVisits} flower visit${o.nVisits === 1 ? '' : 's'}`, true);
    item(COLORS.bee, 'line', `${o.nBees} bee track${o.nBees === 1 ? '' : 's'}`);
    item(COLORS.flower, 'dot', o.hasFlowers ? `${o.nFlowers} flowers` : 'flowers: no data');
    cy += 18;
    if (o.hasEnv) {
      text(ctx, `${o.T.toFixed(1)} °C · ${Math.round(o.RH)} % RH`, cx, cy, 38, 600);
      text(ctx, 'robot sensor', cx, cy + 40, 26, 400, COLORS.muted);
    } else {
      text(ctx, 'microclimate: no data', cx, cy, 34, 400, COLORS.ink2);
    }
  }

  // THROUGH TIME: visits observed at this same station in each traversal
  const hy = 728, n = history.length, x0 = 44, cw = (PW - 88) / n;
  text(ctx, 'Flower visits at this station, by traversal', x0, hy - 18, 28, 600, COLORS.ink2);
  history.forEach((h, i) => {
    const x = x0 + i * cw + 4, y = hy, wcell = cw - 8, hcell = 62;
    roundRect(ctx, x, y, wcell, hcell, 10);
    if (h.obs) {
      const v = h.obs.nVisits;
      ctx.fillStyle = v > 0 ? `rgba(42,120,214,${0.15 + 0.55 * Math.min(v / 6, 1)})` : '#eeede8';
    } else {
      ctx.fillStyle = '#ffffff';
    }
    ctx.fill();
    ctx.lineWidth = i === travIdx ? 5 : 1.5;
    ctx.strokeStyle = i === travIdx ? COLORS.ink : '#d6d4cc';
    ctx.stroke();
    text(ctx, h.obs ? String(h.obs.nVisits) : '–', x + wcell / 2, y + 44, 34, i === travIdx ? 700 : 500,
      h.obs ? COLORS.ink : COLORS.muted, 'center');
    text(ctx, fmtClock(h.trav.start), x + wcell / 2, y + hcell + 30, 22, 400, i === travIdx ? COLORS.ink : COLORS.muted, 'center');
  });
  panel.tex.needsUpdate = true;
}

// Compact control for headset use (desktop uses the HTML bar): top row = traversal (‹ ›),
// bottom row = observation layer (tap to cycle).
export function createTimePanel() {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 300;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.12),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mesh.renderOrder = 11;
  return { mesh, canvas, tex };
}

export function drawTimePanel(tp, label, detail, layerLabel = '') {
  const ctx = tp.canvas.getContext('2d');
  const W = tp.canvas.width, H = tp.canvas.height;
  ctx.clearRect(0, 0, W, H);
  roundRect(ctx, 4, 4, W - 8, H - 8, 30);
  ctx.fillStyle = 'rgba(252,252,251,0.96)';
  ctx.fill();
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 70px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('‹', 80, 108);
  ctx.fillText('›', W - 80, 108);
  ctx.font = `600 54px ${FONT}`;
  ctx.fillText(label, W / 2, 80);
  ctx.font = `400 36px ${FONT}`;
  ctx.fillStyle = COLORS.ink2;
  ctx.fillText(detail, W / 2, 132);
  ctx.strokeStyle = '#d6d4cc';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(40, 170); ctx.lineTo(W - 40, 170); ctx.stroke();
  ctx.font = `600 44px ${FONT}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(`Layer: ${layerLabel}  ⟳`, W / 2, 248);
  ctx.textAlign = 'left';
  tp.tex.needsUpdate = true;
}
