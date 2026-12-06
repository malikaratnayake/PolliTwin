// Records a short guided tour of the prototype as PNG frames, by driving headless Chrome over the
// DevTools protocol. The tour starts on the ground beside the managed hives and walks to the north
// entrance of the nearest monitored tunnel (Tunnel 16, A) along a scripted camera path (proto.lookFrom);
// everything after that uses real keyboard and mouse events (the prototype is not modified).
// The frames and manifest.json are turned into a captioned GIF by tools/assemble_tour_gif.py.
//
// Usage (prototype served on 127.0.0.1:8765, from app):
//   node --experimental-websocket tools/make_tour_frames.mjs <out_dir>
//   python3 tools/assemble_tour_gif.py <out_dir> screenshots/navigation_tour.gif
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const OUT = resolve(process.argv[2] || 'tour_frames');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/index.html';
// Tunnel A (the monitored tunnel nearest the hives), 30 Jul, traversal 11:50-12:24; start beside the hives.
// playrate=0.6 slows the 2D clip so the GIF shows the bee silhouettes moving.
const URL = `${BASE}?view=hives&trav=A_20250730_T05&playrate=0.6`;
const PORT = 9334, W = 1280, H = 800;
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'proto-tour-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars',
  `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, msgId = 0;
const pending = new Map();
const send = (method, params = {}) => { const id = ++msgId; ws.send(JSON.stringify({ id, method, params })); return new Promise((r) => pending.set(id, r)); };
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result.value;
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
const key = (type, code, k) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0 });
const click = async (x, y) => { await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); };
const tap = async (code, k) => { await key('keyDown', code, k); await key('keyUp', code, k); };

const manifest = [];
async function snap(caption, ms = 100) {
  const { data } = (await send('Page.captureScreenshot', { format: 'png' })).result;
  const file = `f${String(manifest.length).padStart(4, '0')}.png`;
  writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
  manifest.push({ file, ms, caption });
}

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  for (let attempt = 0; attempt < 2; attempt++) {
    await send('Page.navigate', { url: URL });
    let ok = false;
    for (let i = 0; i < 75; i++) { if ((await evaluate("document.body.dataset.ready || ''").catch(() => '')) === '1') { ok = true; break; } await sleep(200); }
    if (ok) break;
  }

  const STATION = 36;                           // Tunnel A, 8.8 m past the northmost station
  const C0 = 'Start on the ground beside the managed hives (derived position)';
  const C1 = '1  WHERE: walk to the nearest monitored tunnel; blue beads are observed visits';
  const C2 = '2  WHAT: select a monitoring station';
  const C3 = '3  EVIDENCE: play the 2D camera view behind the counts (bee silhouettes)';
  const C4 = '4  PERSISTENCE: step through traversals at the same location';
  const C5 = '+  Replay the robot traversal (time-scaled)';
  const C6 = '+  Layers and the world-in-miniature map: travel to Tunnel 8 (B), same clock';
  const C7 = '+  Site overview: 25 polytunnels, monitored tunnels highlighted';

  // 0. start beside the hives, looking past them towards Tunnel A's north entrance
  await snap(C0, 2200);

  // 1. WHERE: walk from the hives to the entrance of the nearest monitored tunnel, turning into its aisle
  const geo = await evaluate(`(() => {
    const t = proto.tunnels().find((u) => u.id === 'A');
    const n = proto.site().northEnds.find((e) => e.k === t.tunnel);
    const p = proto.pose();
    return { x0: p.x, z0: p.z, eye: p.eyeY, yaw: p.yaw, pitch: p.pitch, xN: n.xN, zA: t.origin.z + 0.9, ox: t.origin.x };
  })()`);
  const ease = (u) => u * u * (3 - 2 * u);
  const lerp = (a, b, u) => a + (b - a) * u;
  // initial look target: 30 m ahead along the start view
  const L0 = [geo.x0 - 30 * Math.sin(geo.yaw), geo.eye + 30 * Math.tan(geo.pitch), geo.z0 - 30 * Math.cos(geo.yaw)];
  const P1 = [geo.xN - 6, geo.zA];               // in the headland, in line with the aisle
  const L1 = [geo.xN + 30, 1.5, geo.zA];          // looking down the aisle
  const N = 44;
  for (let i = 1; i <= N; i++) {
    const u = ease(i / N), v = ease(Math.min(1, (i / N) * 1.25));   // the view turns a little ahead of the walk
    const cam = [lerp(geo.x0, P1[0], u), geo.eye, lerp(geo.z0, P1[1], u)];
    const look = [lerp(L0[0], L1[0], v), lerp(L0[1], L1[1], v), lerp(L0[2], L1[2], v)];
    await evaluate(`proto.lookFrom(${JSON.stringify(cam)}, ${JSON.stringify(look)})`);
    await snap(C1, 110);
  }
  await snap(C1, 700);
  // into the tunnel with the W key (real key events), up to a few metres short of the station
  const xStop = (await evaluate(`proto.data.stations.find((s) => s.station === ${STATION}).x`)) - 4.2;
  await key('keyDown', 'KeyW', 'w');
  for (let i = 0; i < 120; i++) {
    await snap(C1, 100);
    if ((await evaluate(`proto.pose().x - ${geo.ox}`)) >= xStop) break;   // local x
  }
  await key('keyUp', 'KeyW', 'w');
  // look right towards the track by dragging the view
  await mouse('mousePressed', 640, 420);
  for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', 640 + i * 24, 420 - i * 2); await snap(C1, 100); }
  await mouse('mouseReleased', 832, 404);
  await snap(C1, 900);

  // 2. WHAT: click the station's collar on the track; the observation panel opens
  const [sx, sy] = await evaluate(`proto.screenOf(${STATION}, 'A')`);
  if (sx > 0 && sx < W && sy > 0 && sy < H) await click(sx, sy); else await evaluate(`proto.selectStation(${STATION}, 'A')`);
  await sleep(150);
  await snap(C2, 2000);

  // 3. EVIDENCE: inspect the panel and play the clip by clicking the camera view (closer than the
  // 'inspect' view, so the 2D camera view is legible in the GIF)
  await evaluate(`(async () => {
    const { UI } = await import('./src/config.js');
    const t = proto.tunnels().find((u) => u.id === 'A');
    const x = t.origin.x + proto.data.stations.find((s) => s.station === ${STATION}).x;
    const P = [x, UI.panelY, t.origin.z + UI.panelZ];
    proto.lookFrom([x + 0.75, UI.panelY + 0.05, P[2] - 1.05], P);
  })()`);
  await tap('KeyM', 'm');                       // hide the map so it does not cover the panel
  await sleep(300);
  await snap(C3, 1200);
  const [px, py] = await evaluate('proto.panelViewScreen()');
  await click(px, py);
  for (let i = 0; i < 70; i++) {
    await snap(C3, 100);
    const st = await evaluate('proto.state');
    if (!st.playing || st.frame >= 560) break;
  }
  await tap('KeyP', 'p');                       // stop playback
  await sleep(150);
  await snap(C3, 900);

  // 4. PERSISTENCE: same station, next traversals (button, then ] key): 3 visits, 0, 0 with tracks, 5
  const [bx, by] = await evaluate("(() => { const r = document.getElementById('next').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()");
  await click(bx, by); await sleep(150); await snap(C4, 1700);
  await tap('BracketRight', ']'); await sleep(150); await snap(C4, 1700);
  await tap('BracketRight', ']'); await sleep(150); await snap(C4, 2200);

  // extras: robot replay of this traversal (a return pass, so the robot starts at the north end), seen
  // from just inside the north entrance
  await evaluate(`(() => {
    proto.selectStation(null);
    const t = proto.tunnels().find((u) => u.id === 'A');
    const o = [t.origin.x, 0, t.origin.z];
    proto.lookFrom([o[0] - 4, 2.7, o[2] + 1.0], [o[0] + 18, 1.0, o[2] + 2.9]);
  })()`);
  await sleep(200);
  const replayBtn = "(() => { const r = document.getElementById('replay').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()";
  await click(...await evaluate(replayBtn));
  for (let i = 0; i < 24; i++) { await snap(C5, 130); }
  // stop (the button moves when its label and the time bar change, so locate it again)
  if ((await evaluate('proto.state')).replaying) await click(...await evaluate(replayBtn));
  await sleep(150);
  await evaluate('proto.setView("overview", null)');
  await sleep(200);

  await tap('KeyM', 'm');                       // show the map again
  // layer selector (L), then the map: click a Tunnel B tile to travel there on the same clock
  await tap('KeyL', 'l'); await sleep(150); await snap(C6, 1400);
  await tap('KeyL', 'l'); await tap('KeyL', 'l'); await tap('KeyL', 'l');   // back to flower visits
  await sleep(150); await snap(C6, 1000);
  const [mx, my] = await evaluate('proto.wimScreenOf(30, "B")');
  await click(mx, my); await sleep(250); await snap(C6, 2200);

  // site overview of the whole block
  await evaluate('proto.selectStation(null); proto.setView("site", null)');
  await sleep(400); await snap(C7, 2600);

  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ width: W, height: H, frames: manifest }, null, 1));
  console.log(`${manifest.length} frames -> ${OUT}`);
} catch (e) {
  console.error('tour failed:', e.message);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(300);
  // Chrome may still be writing to its temporary profile while it exits: retry, and never fail the run on it
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
