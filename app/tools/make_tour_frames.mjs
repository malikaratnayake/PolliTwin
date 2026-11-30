// Records a short guided tour of the prototype as PNG frames, by driving headless Chrome over the
// DevTools protocol with real keyboard and mouse events (the prototype is not modified).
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
const URL = `${BASE}?view=entrance&trav=B_20250730_T05`;   // Tunnel B, 30 Jul, traversal 12:44-13:15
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

  const C1 = '1  WHERE: walk the polytunnel, observed visits are the blue beads';
  const C2 = '2  WHAT: select a monitoring station';
  const C3 = '3  EVIDENCE: play the 2D camera view behind the counts';
  const C4 = '4  PERSISTENCE: step through traversals at the same location';
  const C5 = '+  Layers and the world-in-miniature map';

  // 1. WHERE: stand at the tunnel entrance, then walk the aisle (W key held), real key events
  await snap(C1, 1200);
  await key('keyDown', 'KeyW', 'w');
  for (let i = 0; i < 90; i++) {
    await snap(C1, 100);
    if ((await evaluate('proto.pose().x')) >= 7.0) break;
  }
  await key('keyUp', 'KeyW', 'w');
  // look right towards the track by dragging the view
  await mouse('mousePressed', 640, 420);
  for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', 640 + i * 24, 420 - i * 2); await snap(C1, 100); }
  await mouse('mouseReleased', 832, 404);
  await snap(C1, 900);

  // 2. WHAT: click the station's collar on the track; the observation panel opens
  const [sx, sy] = await evaluate('proto.screenOf(30)');
  if (sx > 0 && sx < W && sy > 0 && sy < H) await click(sx, sy); else await evaluate('proto.selectStation(30)');
  await sleep(150);
  await snap(C2, 1800);

  // 3. EVIDENCE: inspect the panel and play the clip by clicking the camera view
  await evaluate('proto.setView("inspect", 30)');
  await sleep(200);
  await snap(C3, 1000);
  const [px, py] = await evaluate('proto.panelViewScreen()');
  await click(px, py);
  for (let i = 0; i < 60; i++) {
    await snap(C3, 100);
    const st = await evaluate('proto.state');
    if (!st.playing || st.frame >= 340) break;
  }
  await snap(C3, 900);
  await tap('KeyP', 'p');                       // stop playback

  // 4. PERSISTENCE: same station, next traversals (button, then ] key)
  const [bx, by] = await evaluate("(() => { const r = document.getElementById('next').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()");
  await snap(C4, 900);
  await click(bx, by); await sleep(150); await snap(C4, 1800);
  await tap('BracketRight', ']'); await sleep(150); await snap(C4, 1800);

  // extras: layer selector (L) and the map: click a tile to travel there
  await tap('KeyL', 'l'); await sleep(150); await snap(C5, 1200);
  await evaluate('proto.setLayer(0); proto.setTraversal(5); proto.selectStation(null); proto.setView("overview", null)');
  await sleep(300); await snap(C5, 1200);
  const [mx, my] = await evaluate('proto.wimScreenOf(12)');
  await click(mx, my); await sleep(200); await snap(C5, 1800);

  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ width: W, height: H, frames: manifest }, null, 1));
  console.log(`${manifest.length} frames -> ${OUT}`);
} catch (e) {
  console.error('tour failed:', e.message);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
