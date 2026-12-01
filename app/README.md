# PolliTwin app

PolliTwin is a WebXR/three.js research prototype for exploring AGRICAM flower-visitation observations
in a schematic polytunnel. It supports four steps:

1. **Where?** Walk the tunnel and see where flower visits were observed in the selected traversal.
2. **What?** Select a monitoring station to see what was observed there.
3. **What supports the count?** Inspect the detections and trajectories in the 2D camera view.
4. **Does it persist?** Keep the station selected and step to other traversals.

The prototype has **not been evaluated with users or deployed as an operational digital twin**. It uses
recorded observations, with no live AGRICAM connection, simulation or prediction. Flower visits indicate
visitation; they do not establish pollen transfer, fruit set or pollination adequacy.

## Run on desktop

From the repository root:

```bash
cd app
python3 -m http.server 8765 --bind 127.0.0.1
# open http://127.0.0.1:8765/index.html in a WebGL-capable browser (tested: Chrome 158)
```

No build step or package installation is required. A local copy of three.js r170 is included in
`vendor/` under the MIT licence.

| Input | Action |
|---|---|
| drag | look around |
| W A S D / arrow keys (Shift = faster) | walk |
| click a station (collar on the track) | select it and show its observation panel |
| `‹ ›` buttons, or `[` `]` | previous / next traversal |
| ▶ Replay | Animate the robot along the selected traversal at 30× recorded speed by default (`?rate=N` adjusts the rate); each observation appears at its recorded clip start time |
| tunnel/day menu | switch between Tunnel A / B and 29 / 30 July (reloads) |
| Esc | clear the selection |
| click a **map** tile | travel to that station and select it (map: `M` or the Map button) |
| click the **camera view** in the panel, or `P` | start / stop the 2D observation animation |
| layer menu, or `L` | flower visits (default), bee tracks, flowers detected, temperature |

Replay uses the measured travel speeds and stop durations in the exported data. For Tunnel B on
30 July, these are 0.117 m/s outbound, 0.105 m/s on return and 35 s per stop.

The camera view animates detections and trajectories from a 30 s observation; it does not play raw video.

URL parameters set the initial scene state for repeatable views:

- `trav=<traversal id>`
- `station=<n>` (selects the station)
- `at=<n>` (positions the view near a station without selecting it)
- `view=overview|station|inspect|corridor|figure|figurewide`
- `ui=0` hides the overlays; `timebar=1` keeps the traversal bar visible
- `cam=x,y,z&look=x,y,z` sets an arbitrary viewpoint

## Run on a headset

The scene, the observation panel and the time control are all 3D objects, so the same content is
used in WebXR. In a WebXR browser on a headset, the **VR** button starts an `immersive-vr` session:

- the controller ray plus trigger selects stations;
- the left stick moves; the right stick snap-turns 30°;
- the time control is held on the first controller (`‹ ›` by ray plus trigger).

WebXR on a standalone headset needs the page served over HTTPS (or `localhost` via port
forwarding); `http.server` alone is enough only on the local machine.

**Not tested on a headset.** See [Validation](#validation) below.

**Minimal headset check.** For example, on Meta Quest Browser, `adb reverse tcp:8765 tcp:8765` serves the
page as `localhost`. Verify that:

1. the session starts;
2. the user can move;
3. a station can be selected;
4. the observation panel is readable;
5. the traversal can be changed;
6. the selected station remains selected and its observation status is clear across traversals.

Record the device, browser, interaction method and what was verified.

## Distances

The panel gives the station's position along the row, the distance to the nearest tunnel end, and the
row's published distance to the nearest managed hives. Selecting a station draws a dashed guide on the
floor to its nearest end; a sign beyond the 0 m end gives the hive distance.

- **Hives (published, context only):** the AGRICAM manuscript (Sec. 2.2) gives the nearest managed hives
  as 55 m from Row A and 120 m from Row B. This is one value per row, not a per-station distance, and the
  hives are not drawn. No private GPS data is used or exported.
- **Tunnel ends (approximate):** the recorded stations span less than the documented row length (A ≈ 90 m,
  B ≈ 81 m); the remainder is split equally between the two ends (`meta.endOffsetM`, 2.3 m and 3.0 m).

## Data

Files named `app/data/observations_<tunnel>_<date>.json` cover each tunnel–date combination: Tunnels
A and B on 29–30 July 2025. Paths in this section are relative to the repository root.

`pipeline/export_prototype_data.py` generates these files from the integrated tables
(`data/pollination_observations.csv` and `data/visit_events.csv`) and the source dataset's flower and track
tables. Each file includes:

- station positions and selectable traversals;
- observation times, counts, microclimate readings and data-availability flags;
- flower detections, smoothed trajectories thinned to 15 points/s, and visit segments in 2D camera coordinates.

The default dataset, Tunnel B on 30 July 2025, contains 341 observations within the monitoring window,
35 stations and 11 selectable traversals. Only observations from 09:00 to before 17:00 are exported;
traversals need at least five observations to appear in the selector. The app loads the selected
observation file and uses `app/data/datasets.json` to populate the tunnel/day menu. No observations are
hard-coded.

## Levels of detail

| Level | What the user sees |
|---|---|
| Environment | Polytunnel, three crop rows, the AGRICAM track |
| Map (overview) | A 3D world-in-miniature of the row, in front of the viewer on desktop and held in the left hand in VR: one tile per station coloured by the active layer, gaps between tiles = canopy between camera views (not observed), faded = older, no tile = not observed; an arrow shows where the viewer is and which way they face; clicking a tile travels there |
| Monitoring (overview) | Stations on the track (collars). Above each, its observation for the selected traversal: **one blue bead per observed flower visit**, or **one small grey bead** if observed with no visit |
| Observation | One station at one time. The panel shows WHERE (station, position), WHEN (observed time and provenance) and WHAT (visits, bee tracks, flowers, temperature, RH) |
| Interaction (evidence) | Inside the panel, labelled **Camera view (2D)**: flower detections, trajectories, visit frames and the visited flowers' attribution zones. Clicking it animates the observation: trajectories appear over time, flowers light up as visits start, and a strip marks the visit intervals. All positions remain in 2D camera coordinates |
| Through time | Bottom row of the panel: visits observed at this same station in each traversal (selected one outlined; – = not observed) |

**Observation status and age**

| Collar and beads | Meaning |
|---|---|
| Dark collar, solid beads | observed in the selected traversal |
| Grey collar, faded beads | older observation; the panel shows "observed 13:15:14 · 31 min before the selected time" |
| Small pale collar, no bead | no observation yet that day |

When replay is stopped, the robot is placed at the station of the traversal's last clip.

## Measured versus schematic geometry

| Element | Status |
|---|---|
| Station order (RFID) and station positions along the row | **measured** (published dataset, `distance_from_end_m`) |
| Row lengths ≈ 90 m (A) and ≈ 81 m (B); three rows per tunnel; robot beside the outer row filming its camera-facing side | **documented** (AGRICAM manuscript) |
| Tunnel width and height, hoop spacing, row spacing, plant size and spacing, track height | **schematic** (`src/config.js`) |
| Extent of the camera view on the canopy | **not represented** (unknown) |
| Bee and flower positions | only in the 2D camera view; **never placed in 3D** |
| Beads | a data glyph (visit count per observation), not insect or flower positions |

Observation values are not interpolated between stations or between observation times.

## Validation

Run the commands below from `app/`. The interaction test requires a running local server and Chrome;
set `CHROME` if the executable is not at the default macOS installation path. The recorded interaction
results are from 30 November 2026.

| Test | Result |
|---|---|
| `node tests/state.test.mjs` | 1,570 station-state checks pass on all four tunnel-days (385 for Tunnel B, 30 July): every displayed observation is a real station visit at that station, never later than the selected traversal, and current/older/none states are correct. The per-station history holds only that station's own observation in each traversal. The replay motion model puts the robot at each station when its clip starts and keeps it on the row. |
| `node --experimental-websocket tools/interaction_test.mjs` | 26/26 pass in headless Chrome 158 (SwiftShader WebGL) using real dispatched mouse and keyboard events: walk and look; overview beads (visits, observed-zero, not observed); click-select; panel content; traversal button and key; coverage states; Esc; distances and guide; replay at measured speed; layer switch (menu and `L`) re-encodes beads and map; clicking a map tile travels to and selects that station; clicking the camera view plays the clip and `P` stops it; Tunnel A loads; no page or console errors. Report: `tools/interaction_test_report.txt` |
| `tools/capture.sh` | All screenshots are produced from URL states in headless Chrome |
| WebXR | `navigator.xr.isSessionSupported('immersive-vr')` returned **false** in this environment (no headset or runtime). The XR code (session start, controller selection, thumbstick locomotion, hand-held time panel) is implemented but **has not been run**. |

The following have not been tested:

- any headset;
- the prototype at interactive frame rates on a GPU, since headless software rendering was used;
- use by people (no user study).

## Files

| Path | Contents |
|---|---|
| `index.html` | page, import map, desktop overlay (hint, traversal bar) |
| `src/config.js` | geometry (measured vs schematic) and colours |
| `src/state.js` | pure data logic: station states for a traversal (tested with node) |
| `src/scene.js` | polytunnel, stations and beads, robot |
| `src/panel.js` | observation panel and time control drawn on canvases (used as 3D textures) |
| `src/main.js` | rendering, desktop and XR interaction, layers, replay, playback, URL states |
| `src/wim.js` | world-in-miniature map of the row |
| `tools/capture.sh` | reproducible screenshots |
| `tools/interaction_test.mjs` | desktop interaction test |
| `tools/make_tour_frames.mjs`, `tools/assemble_tour_gif.py` | record the guided tour (real key and mouse events in headless Chrome) and assemble `screenshots/navigation_tour.gif` |
| `tests/state.test.mjs` | data-logic test |
| `screenshots/` | `navigation_tour.gif` (shown in the root README). `tools/capture.sh <dir>` regenerates still views from URL states |
