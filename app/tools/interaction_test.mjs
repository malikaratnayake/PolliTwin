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
  // Load a page and wait until the app reports ready. A load can fail when the local test server drops a
  // connection under load (headless start-up, several files requested at once); such a load is retried
  // (up to 3 attempts), noted in the report, and its errors are not counted against the app.
  async function load(url) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const before = errors.length;
      await send('Page.navigate', { url });
      for (let i = 0; i < 100; i++) {
        if ((await evaluate("document.body.dataset.ready || ''").catch(() => '')) === '1') return;
        await sleep(200);
      }
      const lost = errors.splice(before);
      if (attempt < 3) results.push(`INFO  page load retried (attempt ${attempt} not ready${lost.length ? ': ' + lost.join(' | ') : ''}): ${url}`);
    }
  }
  await load(URL);
  check('page loaded, data rendered', (await evaluate("document.body.dataset.ready")) === '1',
    `${await evaluate('proto.data.observations.length')} observations, ${await evaluate('proto.index.traversals.length')} traversals`);
  const tun = await evaluate('proto.tunnels()');
  const siteInfo = await evaluate('proto.site()');
  check('one scene: 25 tunnels; Tunnel 8 (B, row 24) and Tunnel 16 (A, row 48) both loaded, no tunnel menu',
    siteInfo.nTunnels === 25 && tun.length === 2 && tun.some((t) => t.id === 'B' && t.tunnel === 8 && t.row === 24 && t.nStations === 35)
      && tun.some((t) => t.id === 'A' && t.tunnel === 16 && t.row === 48 && t.nStations === 40)
      && (await evaluate("!document.getElementById('dataset')")),
    tun.map((t) => `${t.id}: tunnel ${t.tunnel}, row ${t.row}, origin z ${t.origin.z.toFixed(1)} m`).join('; '));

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
  check('distances: station 30 is 21.5 m from the north end (published 10.9 + 10.6 m) and nearest it; row hive distance 120 m',
    d30.nearestEnd === 'north' && Math.abs(d30.fromNorthM - 21.5) < 0.05 && d30.rowHiveM === 120 && (await evaluate('proto.state')).guide,
    JSON.stringify(d30));
  const d5 = await evaluate('proto.distances(5)');
  check('distances: station 5 is nearest the (approximate) south end', d5.nearestEnd === 'south', JSON.stringify(d5));

  // replay: AGRICAM moves station by station, observations appear as it arrives, then the traversal is restored
  await evaluate('proto.setTraversal(5)');
  await evaluate('proto.startReplay()');
  await sleep(700);
  const r0 = await evaluate('proto.state');
  // headless software rendering is slow and each frame's step is capped, so wait (up to 20 s) for the
  // robot to leave its first stop (35 s hold in replay time)
  let r1 = r0;
  for (let i = 0; i < 40 && Math.abs(r1.robotX - r0.robotX) <= 0.5; i++) { await sleep(500); r1 = await evaluate('proto.state'); }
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
  const p12 = await evaluate('proto.stationSite(12)');
  check('map: visible on desktop; clicking a tile travels to and selects that station', mapOn && sm.selected === 12 && Math.abs(sm.rigX - p12.x) < 6
    && Math.abs(sm.rigZ - p12.z) < 6,
    `clicked (${mx.toFixed(0)}, ${my.toFixed(0)}); selected ${sm.selected}; viewer (${sm.rigX.toFixed(1)}, ${sm.rigZ.toFixed(1)}) m, station at (${p12.x.toFixed(1)}, ${p12.z.toFixed(1)}) m`);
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

  // both tunnels in one scene: a Tunnel A map tile travels across the block; the time control follows
  await evaluate('proto.selectStation(null); proto.setTraversal(5, "B"); proto.setView("overview", null)');
  await sleep(300);
  const clockB = (await evaluate('proto.state')).refClock;
  const [ax, ay] = await evaluate('proto.wimScreenOf(12, "A")');
  await mouse('mousePressed', ax, ay); await mouse('mouseReleased', ax, ay);
  await sleep(200);
  const sa = await evaluate('proto.state');
  const pA12 = await evaluate('proto.stationSite(12, "A")');
  const iA = await evaluate('proto.selectedInfo()');
  check('both tunnels: clicking a Tunnel A tile travels to Tunnel A and selects its station; time control follows, clock unchanged',
    sa.selected === 12 && sa.selectedTunnel === 'A' && sa.active === 'A' && sa.refClock === clockB && Math.abs(sa.rigZ - pA12.z) < 6
      && iA.tunnel === 'A' && (!iA.obs || iA.obs.startsWith('Row_A_')),
    `clock ${clockB} -> ${sa.refClock}; viewer z ${sa.rigZ.toFixed(1)} m, A station 12 at z ${pA12.z.toFixed(1)} m; ${JSON.stringify(iA)}`);
  const beforeB = await evaluate('proto.tunnels().find((t) => t.id === "B").travIdx');
  await key('keyDown', 'BracketRight', ']'); await key('keyUp', 'BracketRight', ']');
  const sc = await evaluate('proto.state');
  const tB = await evaluate('proto.tunnels().find((t) => t.id === "B").travIdx');
  // B must be in the traversal that had started by the new time, and the next one must not have
  const okB = await evaluate(`(() => { const ts = proto.tunnels(); const b = ts.find((t) => t.id === 'B');
    proto.setActive('B'); const tr = proto.index.traversals; proto.setActive('A');
    const ref = Date.parse(proto.data.meta.date + 'T' + proto.state.refClock + 'Z');
    return tr[b.travIdx]._start <= ref && (b.travIdx + 1 === tr.length || tr[b.travIdx + 1]._start > ref); })()`);
  check('shared clock: ] steps Tunnel A; Tunnel B follows to the traversal it was in at the new time',
    sc.active === 'A' && sc.refClock !== clockB && okB && tB >= beforeB,
    `A traversal ${sc.travIdx + 1}, clock ${clockB} -> ${sc.refClock}; B traversal ${beforeB + 1} -> ${tB + 1}`);
  await evaluate('proto.selectStation(null)');
  await evaluate("(() => { const s = document.getElementById('goto'); s.value = 'B'; s.dispatchEvent(new Event('change')); })()");
  const sg = await evaluate('proto.state');
  const zB = (await evaluate('proto.tunnels()')).find((t) => t.id === 'B').origin.z;
  check('Go to menu: Tunnel 8 (B) entrance puts the viewer at that tunnel and the time control on it',
    sg.active === 'B' && Math.abs(sg.rigZ - zB) < 3, `viewer z ${sg.rigZ.toFixed(1)}, tunnel centre z ${zB.toFixed(1)}`);

  // data=<file> URL: starts on that file's tunnel (A), both tunnels loaded
  const aUrl = URL.replace('index.html?', 'index.html?data=data/observations_A_2025-07-30.json&').replace('B_20250730_T05', 'A_20250730_T06');
  await load(aUrl);
  const aMeta = await evaluate('JSON.stringify({t: proto.data.meta.tunnel, n: proto.data.stations.length, hive: proto.data.meta.hive.rowDistanceM, perStation: proto.data.stations.some((s) => "hiveM" in s), loaded: proto.tunnels().length})');
  check('data=<file> URL starts on Tunnel A (40 stations; published hive distance 55 m; no per-station hive data); both tunnels loaded',
    aMeta === '{"t":"A","n":40,"hive":55,"perStation":false,"loaded":2}', aMeta);

  // day selector: 29 July loads both tunnels for that day
  await load('http://127.0.0.1:8765/index.html?day=2025-07-29');
  const d29 = await evaluate('JSON.stringify({day: proto.site().day, dates: proto.tunnels().map((t) => t.id), a: proto.data.meta.date, sel: document.getElementById("day").value})');
  check('day=2025-07-29 loads both tunnels for 29 July', d29 === '{"day":"2025-07-29","dates":["B","A"],"a":"2025-07-29","sel":"2025-07-29"}', d29);
  const start = await evaluate('(() => { const p = proto.pose(), h = proto.site().hive; return { eyeY: p.eyeY, toHivesM: Math.hypot(p.x - h.x, p.z - h.z), active: proto.state.active }; })()');
  check('start view: observer on the ground at eye height beside the managed hives; time bar on the nearest tunnel (A)',
    Math.abs(start.eyeY - 1.6) < 1e-6 && start.toHivesM < 10 && start.active === 'A', JSON.stringify(start));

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
  // Chrome may still be writing to its temporary profile while it exits: retry, and never fail the run on it
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
