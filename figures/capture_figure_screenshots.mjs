// Reproducible prototype screenshots for Figures 1 and 2 (WIDgiT 2027 paper).
//
// Drives headless Chrome over the DevTools protocol (same approach as prototype/tools/interaction_test.mjs),
// loads each prototype state from a URL, waits for the page's ready flag, and saves a PNG plus a JSON sidecar
// with the state and any screen positions queried through the prototype's read-only test hooks (window.proto).
// The prototype itself is not modified.
//
// Usage (prototype served on 127.0.0.1:8765 from app):
//   node --experimental-websocket capture_figure_screenshots.mjs [--scale 3] [--only fig2_] [--out screenshots]
//
// Every state is a URL of the prototype (parameters documented in prototype/README.md):
//   trav=<traversal id>   station=<n>   view=...  cam=x,y,z & look=x,y,z (free viewpoint)   fov=<deg>
//   ui=0 (hide desktop overlays)   map=1 (show the world-in-miniature when ui=0)   playat=<video frame>
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const SCALE = Number(arg('scale', 3));
const ONLY = arg('only', '');
const OUT = resolve(HERE, arg('out', 'screenshots'));
const BASE = process.env.BASE || 'http://127.0.0.1:8765/index.html';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9344;
const W = 1600, H = 1067;           // CSS pixels (3:2); the PNG is W*SCALE x H*SCALE

// Tunnel B, 30 July 2025. T05 = 12:44-13:15 (outbound) contains the validated observation at station 30
// (Row_B_20250730_S_30_C0_131048); T06 = 13:16-13:45 (return) contains the same station at 13:19:53.
const T05 = 'B_20250730_T05', T06 = 'B_20250730_T06';
const OBS_T05 = 'Row_B_20250730_S_30_C0_131048', OBS_T06 = 'Row_B_20250730_S_30_C0_131953';

// name -> [query, queries to evaluate after load (results go to the sidecar)]
const STATES = JSON.parse(readFileSync(arg('states', join(HERE, 'screenshot_states.json')), 'utf8'));
const subst = (s) => s.replaceAll('$T05', T05).replaceAll('$T06', T06);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'fig-shots-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars',
  `--force-device-scale-factor=${SCALE}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });

let ws, msgId = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res) => { const id = ++msgId; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await send('Page.enable'); await send('Runtime.enable');

  for (const [name, st] of Object.entries(STATES)) {
    if (ONLY && !name.startsWith(ONLY)) continue;
    const url = `${BASE}?${subst(st.query)}`;
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {            // headless start-up occasionally misses a load
      await send('Page.navigate', { url });
      for (let i = 0; i < 100; i++) { if ((await evaluate("document.body.dataset.ready || ''").catch(() => '')) === '1') { ok = true; break; } await sleep(200); }
    }
    if (!ok) throw new Error(`${name}: page did not become ready`);
    await sleep(1500);                                                  // let a few frames render (software GL)
    const side = { name, url, scale: SCALE, css_size: await evaluate('[innerWidth, innerHeight]') };   // positions below are in these CSS pixels
    for (const [k, expr] of Object.entries(st.eval || {})) side[k] = await evaluate(expr);
    side.state = await evaluate('JSON.parse(JSON.stringify(proto.state))');
    side.selected = await evaluate('proto.selectedInfo()');
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(shot.result.data, 'base64'));
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify(side, null, 2));
    console.log('wrote', join(OUT, `${name}.png`));
  }
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  chrome.kill();
  await new Promise((r) => chrome.once('exit', r));
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
