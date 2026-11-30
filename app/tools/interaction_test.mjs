// Desktop interaction test: drives headless Chrome over the DevTools protocol and dispatches real
// mouse/keyboard input events to the prototype, then checks the resulting application state.
// Usage (prototype served on 127.0.0.1:8765):
//   node --experimental-websocket tools/interaction_test.mjs [report.txt]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL = 'http://127.0.0.1:8765/index.html?view=station&at=30&trav=B_20250730_T05';
const PORT = 9333;
const profile = mkdtempSync(join(tmpdir(), 'proto-test-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1600,1000',
  'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`); };

let ws, msgId = 0;
const pending = new Map();
const errors = [];
function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res) => pending.set(id, res));
}
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result.value;
const mouse = (type, x, y, button = 'left') => send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
const key = (type, code, keyName) => send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: keyName.length === 1 ? keyName.toUpperCase().charCodeAt(0) : 0 });

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value || a.description).join(' '));
  };
  await send('Runtime.enable');
  await send('Page.enable');
  // headless start-up occasionally misses the first load; navigate again once if the page is not ready
  for (let attempt = 0; attempt < 2; attempt++) {
    await send('Page.navigate', { url: URL });
    let ok = false;
    for (let i = 0; i < 75; i++) { if ((await evaluate("document.body.dataset.ready || ''").catch(() => '')) === '1') { ok = true; break; } await sleep(200); }
    if (ok) break;
  }
  check('page loaded, data rendered', (await evaluate("document.body.dataset.ready")) === '1',
    `${await evaluate('proto.data.observations.length')} observations, ${await evaluate('proto.index.traversals.length')} traversals`);

  // A. navigate: hold W for 0.6 s, drag to look
  const p0 = await evaluate('proto.pose()');
  // headless software rendering runs at a few frames/s and each frame's step is capped (dt <= 0.1 s),
  // so the distance walked here is smaller than on a normal display; the test checks that W moves the viewer.
  await key('keyDown', 'KeyW', 'w'); await sleep(1200); await key('keyUp', 'KeyW', 'w');
  const p1 = await evaluate('proto.pose()');
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  check('A navigate: W key walks forward', moved > 0.1, `moved ${moved.toFixed(2)} m in 1.2 s (headless, low frame rate)`);
  await mouse('mousePressed', 800, 500); await mouse('mouseMoved', 900, 520); await mouse('mouseReleased', 900, 520);
  const p2 = await evaluate('proto.pose()');
  check('A navigate: drag rotates the view', Math.abs(p2.yaw - p1.yaw) > 0.1, `yaw ${p1.yaw.toFixed(2)} -> ${p2.yaw.toFixed(2)} rad`);
  await key('keyDown', 'KeyS', 's'); await sleep(600); await key('keyUp', 'KeyS', 's');   // step back
  await evaluate("proto.setView('station', 30)");                                         // restore the view

  // Overview (WHERE): beads = observed flower visits for the selected traversal
  const g30 = await evaluate('proto.glyph(30)');
  check('overview: station 30 shows one bead per observed visit', g30.beads === 3 && g30.visits === 3 && !g30.neutral,
    JSON.stringify(g30));
  const zeroSt = await evaluate("proto.data.observations.find((o) => o.trav === 'B_20250730_T05' && o.nVisits === 0).station");
  const gz = await evaluate(`proto.glyph(${zeroSt})`);
  check('overview: observed station with no visit shows one neutral bead', gz.beads === 1 && gz.neutral,
    `station ${zeroSt}: ${JSON.stringify(gz)}`);
  const nVisitSt = await evaluate("proto.data.stations.filter((s) => proto.glyph(s.station).visits > 0).length");
  results.push(`INFO  traversal 12:44-13:15: ${nVisitSt} of 35 stations show observed visits in the overview`);

  // B. select a station by clicking its collar on the track
  check('B no station selected before click', (await evaluate('proto.state')).selected === null);
  const [sx, sy] = await evaluate('proto.screenOf(30)');
  await mouse('mousePressed', sx, sy); await mouse('mouseReleased', sx, sy);
  await sleep(100);
  const st = await evaluate('proto.state');
  check('B click selects station 30', st.selected === 30 && st.panelVisible, `clicked at (${sx.toFixed(0)}, ${sy.toFixed(0)})`);

  // C. the panel shows the station's observation for the selected traversal
  const info = await evaluate('proto.selectedInfo()');
  check('C panel shows the validated observation', info && info.obs === 'Row_B_20250730_S_30_C0_131048' && info.nVisits === 3,
    JSON.stringify(info));

  // D. time: next-traversal button, then the ] key
  const [bx, by] = await evaluate("(() => { const r = document.getElementById('next').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()");
  await mouse('mousePressed', bx, by); await mouse('mouseReleased', bx, by);
  await sleep(100);
  const i1 = await evaluate('proto.selectedInfo()');
  check('D next button changes traversal, same station keeps selection', (await evaluate('proto.state')).travIdx === 6 && i1.obs !== info.obs,
    `${await evaluate("document.getElementById('tlabel').textContent")}: ${JSON.stringify(i1)}`);
  await key('keyDown', 'BracketRight', ']'); await key('keyUp', 'BracketRight', ']');
  const i2 = await evaluate('proto.selectedInfo()');
  check('D ] key advances traversal', (await evaluate('proto.state')).travIdx === 7,
    `${await evaluate("document.getElementById('tlabel').textContent")}: ${JSON.stringify(i2)}`);

  // coverage: on the return pass the terminal station shows an older observation with its age
  await evaluate('proto.setTraversal(6); proto.selectStation(35)');
  const i3 = await evaluate('proto.selectedInfo()');
  check('coverage: station skipped by the return pass shows an older observation', i3.state === 'older' && i3.ageMin > 0,
    `${JSON.stringify(i3)}`);
  await evaluate('proto.setTraversal(0); proto.selectStation(20)');
  const i4 = await evaluate('proto.selectedInfo()');
  const g4 = await evaluate('proto.glyph(20)');
  check('coverage: station not yet observed that day shows no observation and no bead', i4.state === 'none' && g4.beads === 0,
    JSON.stringify(i4));
  await key('keyDown', 'Escape', 'Escape'); await key('keyUp', 'Escape', 'Escape');
  check('Escape clears the selection', (await evaluate('proto.state')).selected === null);

  // distances (approximate) and the guide to the nearest tunnel end
  await evaluate('proto.selectStation(30)');
  const d30 = await evaluate('proto.distances(30)');
  check('distances: station 30 (10.9 m) is nearest the 0 m end; published row hive distance 120 m',
    d30.nearestEnd === 'start' && Math.abs(d30.nearestEndM - 13.9) < 0.2 && d30.rowHiveM === 120 && (await evaluate('proto.state')).guide,
    JSON.stringify(d30));
  const d5 = await evaluate('proto.distances(5)');
  check('distances: station 5 is nearest the far end', d5.nearestEnd === 'end', JSON.stringify(d5));

  // replay: AGRICAM moves station by station, observations appear as it arrives, then the traversal is restored
  await evaluate('proto.setTraversal(5)');
  await evaluate('proto.startReplay()');
  await sleep(700);
  const r0 = await evaluate('proto.state');
  await sleep(4000);
  const r1 = await evaluate('proto.state');
  const speedTxt = await evaluate("document.getElementById('tdetail').textContent");
  check('replay: running, robot moves along the row at the measured speed', r1.replaying && Math.abs(r1.robotX - r0.robotX) > 0.5 && /0\.1\d\d m\/s/.test(speedTxt),
    `robot ${r0.robotX.toFixed(1)} -> ${r1.robotX.toFixed(1)} m; "${speedTxt}"`);
  const farGlyph = await evaluate('proto.glyph(' + (await evaluate('proto.data.observations.filter((o) => o.trav === "B_20250730_T05").sort((a,b)=>a._t-b._t).at(-1).station')) + ')');
  check('replay: station not yet reached shows its earlier (faded) observation, not the current one', farGlyph.state === 'older', JSON.stringify(farGlyph));
  await evaluate('proto.stopReplay(); proto.setTraversal(5)');
  check('replay: stopping restores the full traversal', !(await evaluate('proto.state')).replaying);

  // Layer selector: switching to bee tracks re-encodes the station markers and the map tiles
  await evaluate('proto.setTraversal(5)');
  const tileVisits = await evaluate('proto.wimTile(30)');
  await evaluate("(() => { const s = document.getElementById('layer'); s.value = 'bees'; s.dispatchEvent(new Event('change')); })()");
  const gB = await evaluate('proto.glyph(30)');
  const tileBees = await evaluate('proto.wimTile(30)');
  const nBees30 = await evaluate("proto.data.observations.find((o) => o.id === 'Row_B_20250730_S_30_C0_131048').nBees");
  check('layers: bee-track layer shows one bead per track and recolours the map', (await evaluate('proto.state')).layer === 'bees'
    && gB.layer === 'bees' && gB.beads === nBees30 && tileBees.color !== tileVisits.color, `${JSON.stringify(gB)}; tile ${tileVisits.color} -> ${tileBees.color}`);
  await key('keyDown', 'KeyL', 'l'); await key('keyUp', 'KeyL', 'l');
  const gF = await evaluate('proto.glyph(30)');
  check('layers: L key cycles to flowers detected (one shaded bead)', gF.layer === 'flowers' && gF.beads === 1 && gF.value === 44, JSON.stringify(gF));
  await evaluate("proto.setLayer(0)");

  // Map (world-in-miniature): clicking a station tile travels there and selects it
  await evaluate('proto.selectStation(null); proto.setView("overview", null)');
  await sleep(300);
  const mapOn = (await evaluate('proto.state')).mapVisible;
  const [mx, my] = await evaluate('proto.wimScreenOf(12)');
  await mouse('mousePressed', mx, my); await mouse('mouseReleased', mx, my);
  await sleep(200);
  const sm = await evaluate('proto.state');
  const x12 = await evaluate('proto.data.stations.find((s) => s.station === 12).x');
  check('map: visible on desktop; clicking a tile travels to and selects that station', mapOn && sm.selected === 12 && Math.abs(sm.rigX - x12) < 6,
    `clicked (${mx.toFixed(0)}, ${my.toFixed(0)}); selected ${sm.selected}; viewer x ${sm.rigX.toFixed(1)} m, station at ${x12} m`);
  const tSel = await evaluate('proto.wimTile(12)');
  check('map: unobserved stations have no tile (first, partial traversal)', await evaluate('(proto.setTraversal(0), !proto.wimTile(20).visible && proto.wimTile(2).visible)'),
    JSON.stringify(tSel));
  await evaluate('proto.setTraversal(5)');

  // Evidence playback: clicking the camera view in the panel plays the clip in 2D; P stops it
  await evaluate('proto.selectStation(30); proto.setView("inspect", 30)');
  await sleep(300);
  const [px, py] = await evaluate('proto.panelViewScreen()');
  await mouse('mousePressed', px, py); await mouse('mouseReleased', px, py);
  await sleep(1500);
  const pb = await evaluate('proto.state');
  check('evidence: clicking the camera view plays the clip (frame advancing)', pb.playing && pb.frame > 0 && pb.frame < 900,
    `clicked (${px.toFixed(0)}, ${py.toFixed(0)}); frame ${pb.frame && pb.frame.toFixed(0)}`);
  await key('keyDown', 'KeyP', 'p'); await key('keyUp', 'KeyP', 'p');
  check('evidence: P stops playback (full clip shown again)', !(await evaluate('proto.state')).playing);

  // tunnel/day switch: Tunnel A loads with its own geometry
  const aUrl = URL.replace('index.html?', 'index.html?data=data/observations_A_2025-07-30.json&').replace('B_20250730_T05', 'A_20250730_T06');
  await send('Page.navigate', { url: aUrl });
  for (let i = 0; i < 100; i++) { await sleep(200); if ((await evaluate("document.body.dataset.ready || ''").catch(() => '')) === '1') break; }
  const aMeta = await evaluate('JSON.stringify({t: proto.data.meta.tunnel, n: proto.data.stations.length, hive: proto.data.meta.hive.rowDistanceM, perStation: proto.data.stations.some((s) => "hiveM" in s)})');
  check('Tunnel A loads (40 stations; published hive distance 55 m; no per-station hive data)', aMeta === '{"t":"A","n":40,"hive":55,"perStation":false}', aMeta);

  // WebXR availability in this browser (no headset attached)
  const xr = await evaluate("navigator.xr ? navigator.xr.isSessionSupported('immersive-vr').then(String) : Promise.resolve('navigator.xr undefined')");
  const btn = await evaluate("document.getElementById('vrbutton') ? document.getElementById('vrbutton').textContent : 'none'");
  results.push(`INFO  WebXR immersive-vr supported here: ${xr}; VR button reads "${btn}"`);
  check('no page errors or console errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  results.push('FAIL  test harness error: ' + e.message);
} finally {
  const version = await evaluate('navigator.userAgent').catch(() => '?');
  const report = [`Interaction test, ${new Date().toISOString()}`, `Browser: ${version}`, `URL: ${URL}`, '', ...results].join('\n');
  console.log(report);
  if (process.argv[2]) writeFileSync(process.argv[2], report + '\n');
  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
