# PolliTwin app

PolliTwin is a WebXR/three.js research prototype for exploring AGRICAM flower-visitation observations
in a schematic model of the polytunnel block: all 25 tunnels, with both monitored rows (Row A in tunnel 16,
Row B in tunnel 8) in one scene and on one clock. There is no tunnel to choose; walk or use the map to
go from one tunnel to the other. It supports four steps:

1. **Where?** Walk the tunnels and see where flower visits were observed at the selected time.
2. **What?** Select a monitoring station to see what was observed there.
3. **What supports the count?** Inspect the detections and trajectories in the 2D camera view.
4. **Does it persist?** Keep the station selected and step to other traversals.

PolliTwin is the case study (Section 3, Figure 2) of the paper *Immersive Digital Twins for Understanding
Insect Pollinator Behaviour* (WIDgiT 2027 workshop, IEEE VR); see the [repository README](../README.md#how-to-cite).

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
| `‹ ›` buttons, or `[` `]` | previous / next traversal of the active tunnel (see [One clock for both tunnels](#one-clock-for-both-tunnels)) |
| ▶ Replay | Animate the active tunnel's robot along the selected traversal at 30× recorded speed by default (`?rate=N` adjusts the rate); each observation appears at its recorded clip start time. The other tunnel's robot and stations follow the same clock |
| day menu | switch between 29 and 30 July (reloads; both tunnels) |
| Go to menu | managed hives (the start view), site overview, or the north entrance of Tunnel 8 (B) or Tunnel 16 (A) |
| Esc | clear the selection |
| click a **map** tile | travel to that station, in either tunnel, and select it (map: `M` or the Map button) |
| click the **camera view** in the panel, or `P` | start / stop the 2D observation animation |
| layer menu, or `L` | flower visits (default), bee tracks, flowers detected, temperature |

### One clock for both tunnels

Both rows were monitored on the same days by two robots, so the scene shows both tunnels at one
**shared time**. The time bar belongs to the **active tunnel**: the tunnel of the selected station, or, with
nothing selected, the monitored tunnel nearest the viewer. Its board above the north entrance is outlined
in blue.

- `‹ ›` step the active tunnel's traversals; the time moves to the end of that traversal.
- The other tunnel shows its stations at the same time, in whichever traversal it was in then. A
  traversal still running at that time is marked "in progress" on the time bar, the tunnel's entrance board
  and the panel. Nothing is interpolated: each station shows its latest real observation up to that time.
- Selecting a station in the other tunnel makes that tunnel active without changing the time.

Replay uses the measured travel speeds and stop durations in the exported data. For Tunnel B on
30 July, these are 0.117 m/s outbound, 0.105 m/s on return and 35 s per stop.

The camera view animates detections and trajectories from a 30 s observation; it does not play raw video.

URL parameters set the initial scene state for repeatable views:

- `day=YYYY-MM-DD` (default 2025-07-30) and `tunnel=A|B` (the tunnel the time bar starts on; default: the
  one nearest the hives, A)
- `trav=<traversal id>` (ids start with the tunnel, so this also sets the active tunnel)
- `station=<n>` (selects the station in the active tunnel)
- `at=<n>` (positions the view near a station without selecting it)
- `view=site|headland|entrance|overview|station|inspect|corridor|figure|figurewide`. Without `view`,
  `station` or `at`, the observer starts on the ground at eye height beside the managed hives, facing the
  tunnel ends (`hives`), and the time bar starts on the monitored tunnel nearest the hives (Tunnel 16, A);
  `site` is an aerial overview
- `ui=0` hides the overlays; `timebar=1` keeps the traversal bar visible
- `cam=x,y,z&look=x,y,z` sets an arbitrary viewpoint in the active tunnel's frame (`frame=site` for the
  site frame)
- `data=data/observations_<tunnel>_<date>.json` sets the day and the active tunnel from one tunnel-day file

## Run on a headset

The scene, the observation panel and the time control are all 3D objects, so the same content is
used in WebXR. In a WebXR browser on a headset, the **VR** button starts an `immersive-vr` session:

- the controller ray plus trigger selects stations;
- the left stick moves; the right stick snap-turns 30°;
- the time control is held on the first controller (`‹ ›` by ray plus trigger).
- the map is held in the same hand; ray plus trigger on a tile travels there, which is the quick way
  between the two monitored tunnels (68 m apart).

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

## Site layout

`app/data/site_layout.json` places all 25 tunnels. `pipeline/site_layout.py` derives it from the
published dataset only (<https://doi.org/10.26180/35233936>, `tables/station_positions.csv`); no GPS or other geographic coordinate is read or
written.

- **Site facts** (from the grower, not in the dataset): 25 polytunnels with 3 crop rows each, rows
  numbered from 1 (tunnel *k* holds rows 3*k*−2 … 3*k*); Row B is crop row 24 (tunnel 8), Row A is crop
  row 48 (tunnel 16); the tunnels' north ends lie on one straight line.
- **Relative placement of the two rows (derived).** The dataset gives each station's distance from the
  row's surveyed north-end marker and from the hive group. Fitting one hive point to each row's distances
  (least squares, RMSE 0.13 m for Row A and 0.07 m for Row B) places Row B's axis 67.9 m from Row A's,
  with its north end 1.1 m further north. The README puts the hives west of the rows, which fixes the side.
- **All other rows (derived).** 67.9 m over the 24 crop rows from row 24 to row 48 gives a row pitch of
  2.83 m (8.49 m per tunnel). Each row's north end is interpolated or extrapolated along the straight line
  through the Row A and Row B north ends.
- **South ends (schematic).** Not documented. The monitored tunnels are drawn 2 m past their southernmost
  station; the other tunnels' south ends are interpolated or extrapolated along a second straight line. The
  AGRICAM paper's row lengths (~90 m A, ~81 m B) are shorter than the stations' published distances from the
  north end (93.5 m, 85.6 m), so they are not used to draw the tunnels.
- **Hives (derived).** Drawn at the fitted hive point, just north of the tunnel ends, with a sign saying
  it is derived. It is context only, not where the observed bees came from.
- **North arrow (approximate).** It uses the README's row bearing of "about 322 degrees". The layout does
  not depend on it.

Site frame: `x` runs along the rows from the north-end line (Row A's north-end marker = 0), `z` runs
across the rows towards increasing crop-row numbers, and `y` is up. Each monitored tunnel keeps its own
local frame, with `x` measured from the row's northernmost station (the data's axis); station positions,
tunnel views and the panel are defined in that frame.

## Distances

The panel gives the station's distance from the tunnel's **north end**, the distance to the south end when
that is nearer, and the row's published distance to the nearest managed hives. Selecting a station draws a
dashed guide on the floor to its nearest end.

- **North end (published):** the dataset measures every station from the surveyed north-end marker
  (`distance_from_north_end_m`); the northernmost stations are 8.1 m (A) and 10.6 m (B) from it.
- **South end (approximate):** not documented; see [Site layout](#site-layout).
- **Hives (published, one value per row):** the AGRICAM paper (arXiv:2608.29237, Sec. 2.2) gives the nearest managed
  hives as 55 m from Row A and 120 m from Row B. The panel shows this value. The hive marker in the scene is
  the derived point described above.

## Data

Files named `app/data/observations_<tunnel>_<date>.json` cover each tunnel–date combination: Tunnels
A and B on 29–30 July 2025. The app loads both tunnels' files for the selected day, plus
`app/data/site_layout.json` (see [Site layout](#site-layout)). Paths in this section are relative to the
repository root.

`pipeline/export_prototype_data.py` generates these files from the integrated tables
(`data/pollination_observations.csv` and `data/visit_events.csv`) and the source dataset's flower and track
tables. Each file includes:

- station positions and selectable traversals;
- observation times, counts, microclimate readings and data-availability flags;
- flower detections, smoothed trajectories thinned to 15 points/s, and visit segments in 2D camera coordinates.

The default day is 30 July 2025: Tunnel A has 332 observations within the monitoring window, 40 stations
and 12 selectable traversals; Tunnel B has 341 observations, 35 stations and 11 selectable traversals. Only observations from 09:00 to before 17:00 are exported;
traversals need at least five observations to appear in the selector. `app/data/datasets.json` lists
the files and populates the day menu. No observations are hard-coded. The app does not use the `rowLengthM` and
`endOffsetM` fields in the observation files; tunnel ends come from the site layout.

## Levels of detail

| Level | What the user sees |
|---|---|
| Environment | The block of 25 polytunnels with three crop rows each, every tunnel built the same way (cover, hoops, potted plants); tunnel numbers above the north entrances; the AGRICAM track, stations and robot only in the two monitored tunnels, which also have a status board above the entrance; the derived hive position; a north arrow. The tunnels with monitoring data (A and B) are highlighted from outside: a blue-tinted shell over the cover (not visible from inside, so every tunnel looks the same inside) and blue hoops at both entrances |
| Map (overview) | A 3D world-in-miniature of the block, in front of the viewer on desktop and held in the left hand in VR. Along the rows it is to scale; across them the two monitored tunnels are drawn wide and the other 23 as thin strips, so the across-row axis is **not** to scale. One tile per station coloured by the active layer, gaps between tiles = canopy between camera views (not observed), faded = older, no tile = not observed; an arrow shows where the viewer is and which way they face; clicking a tile in either tunnel travels there |
| Monitoring (overview) | Stations on the track (collars). Above each, its observation for the selected traversal: **one blue bead per observed flower visit**, or **one small grey bead** if observed with no visit |
| Observation | One station at one time. The panel shows WHERE (station, position), WHEN (observed time and provenance) and WHAT (visits, bee tracks, flowers, temperature, RH) |
| Interaction (evidence) | Inside the panel, labelled **Camera view (2D)**: flower detections, trajectories, visit frames and the visited flowers' attribution zones. Clicking it animates the observation: a bee silhouette moves along each trajectory (interpolated between the tracked points, facing its direction of travel, wings beating), the trajectory is drawn behind it, flowers light up as visits start, and a strip marks the visit intervals. The silhouette marks the tracked position only; its size is not to scale. All positions remain in 2D camera coordinates |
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
| Station order (RFID) and station positions along the row; north end of each monitored row | **measured** (published dataset, `distance_from_north_end_m`) |
| Three rows per tunnel; robot beside the outer row filming its camera-facing side | **documented** (AGRICAM paper) |
| 25 tunnels; Row A = crop row 48 (tunnel 16), Row B = crop row 24 (tunnel 8); north ends on one line | **site facts** (grower) |
| Relative placement of the two monitored rows; row pitch (2.83 m); north ends of the other tunnels; hive position | **derived** from published distances (`pipeline/site_layout.py`) |
| South ends of all tunnels | **schematic** (not documented) |
| Tunnel height, cover, hoop spacing, plant size and spacing, track height, gap between tunnels, ground | **schematic** (`src/config.js`, `src/scene.js`) |
| Extent of the camera view on the canopy | **not represented** (unknown) |
| Bee and flower positions | only in the 2D camera view; **never placed in 3D** |
| Beads | a data glyph (visit count per observation), not insect or flower positions |

Observation values are not interpolated between stations or between observation times.

## Validation

Run the commands below from `app/`. The interaction test requires a running local server and Chrome;
set `CHROME` if the executable is not at the default macOS installation path.

| Test | Result |
|---|---|
| `node tests/state.test.mjs` | 1,570 station-state checks pass on all four tunnel-days (385 for Tunnel B, 30 July): every displayed observation is a real station visit at that station, never later than the selected traversal, and current/older/none states are correct. The per-station history holds only that station's own observation in each traversal. The replay motion model puts the robot at each station when its clip starts and keeps it on the row. **Shared clock:** at the end of every traversal of either tunnel, on both days, the other tunnel is in the traversal that had started by then and shows no later observation (1,580 states). **Site layout:** rows 24 and 48 are in tunnels 8 and 16, the north-end line passes through both north-end markers, all stations lie inside the drawn tunnels, and north-end distances equal the published ones. |
| `node --experimental-websocket tools/interaction_test.mjs` | 32/32 pass in headless Chrome 158 (SwiftShader WebGL) using real dispatched mouse and keyboard events: 25 tunnels with both monitored tunnels loaded and no tunnel menu; walk and look; overview beads (visits, observed-zero, not observed); click-select; panel content; traversal button and key; coverage states; Esc; distances (published north end) and guide; replay at measured speed; layer switch (menu and `L`) re-encodes beads and map; clicking a map tile travels to and selects that station; clicking the camera view plays the clip and `P` stops it; clicking a Tunnel A tile travels across the block, selects the station and moves the time bar to Tunnel A without changing the time; `]` then steps Tunnel A and Tunnel B follows; the Go to menu; the `data=` URL; the day menu; the ground-level start view beside the hives; no page or console errors. Report: `tools/interaction_test_report.txt` |
| `tools/capture.sh` | All screenshots are produced from URL states in headless Chrome |
| WebXR | `navigator.xr.isSessionSupported('immersive-vr')` returned **false** in this environment (no headset or runtime). The XR code (session start, controller selection, thumbstick locomotion, hand-held time panel) is implemented but **has not been run**. |

The following have not been tested:

- any headset;
- the prototype at interactive frame rates on a GPU, since headless software rendering was used. The full
  block renders at about 3 frames/s in headless software rendering, against about 13 frames/s for the
  single tunnel. Every tunnel has the same plants; to limit the triangle count, full detail (with pots) is
  drawn in the viewer's tunnel and its neighbours, medium detail up to four tunnels away and coarse detail
  beyond, where plants are seen only through several covers. Frame rate on a standalone headset is unknown;
- use by people (no user study).

## Files

| Path | Contents |
|---|---|
| `index.html` | page, import map, desktop overlay (hint, traversal bar) |
| `src/config.js` | geometry (measured vs schematic), site-layout helpers (row and tunnel positions) and colours |
| `src/state.js` | pure data logic: station states for a traversal, shared clock, distances (tested with node) |
| `src/scene.js` | the 25-tunnel block, track, stations and beads, robot, entrance boards, hives, north arrow |
| `src/panel.js` | observation panel and time control drawn on canvases (used as 3D textures) |
| `src/main.js` | rendering, desktop and XR interaction, layers, replay, playback, URL states |
| `src/wim.js` | world-in-miniature map of the block |
| `data/site_layout.json` | site layout derived by `pipeline/site_layout.py` (see [Site layout](#site-layout)) |
| `tools/capture.sh` | reproducible screenshots |
| `tools/interaction_test.mjs` | desktop interaction test |
| `tools/make_tour_frames.mjs`, `tools/assemble_tour_gif.py` | record the guided tour in headless Chrome and assemble `screenshots/navigation_tour.gif`: it starts beside the hives, walks to the nearest monitored tunnel along a scripted camera path (`proto.lookFrom`), and then uses real key and mouse events |
| `tests/state.test.mjs` | data-logic test |
| `screenshots/` | `navigation_tour.gif` (shown in the root README). `tools/capture.sh <dir>` regenerates still views from URL states |
