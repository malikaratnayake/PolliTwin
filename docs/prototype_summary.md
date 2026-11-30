# Prototype: implementation summary and claim assessment

Research framing, contribution statement and the capability table are in `framing.md`.

## Implementation summary

| Aspect | What was done |
|---|---|
| **Framework** | three.js r170 with WebXR (`VRButton`), plain ES modules, no build step. Any static server works (`python3 -m http.server`). three.js is vendored. |
| **Scene** | One polytunnel (Tunnel B): hoops and translucent cover, three potted crop rows, the suspended AGRICAM track, 35 station collars, and the robot. |
| **Workflow** | (1) **Where:** walk the tunnel; beads above the track show observed flower visits per station for the selected traversal. (2) **What:** click or ray-select a station; the panel shows location, observed time and provenance, visits, bee tracks, flowers, temperature and RH. (3) **Evidence:** the panel's **Camera view (2D)** shows the flower detections, trajectories and visit frames behind the counts. (4) **Time:** with the station still selected, step traversals (‹ ›, `[` `]`, or the hand-held panel in XR); the panel's bottom row shows visits at this station in every traversal. |
| **Overview encoding** | One blue bead per observed visit (≤ 10); one small grey bead when observed with no visit; no bead when not observed. Faded beads and a grey collar mean an older observation. Bee-track counts appear only in the panel. |
| **Provenance** | "Observed 13:10:48 · in the selected traversal" or "Observed 13:15:14 · 31 min before the selected time (13:45)". |
| **Geometry: measured** | Station order (RFID) and positions along the row (published `distance_from_end_m`, relative to the row's reference end; see `data/station_coordinates_relative.csv`). Row length ~81 m, three rows, robot beside the outer row (from the manuscript). |
| **Geometry: schematic** | Tunnel width and height, hoops, row spacing, plants, track height. The camera-view extent is not represented, and insect and flower positions exist only in the 2D camera view. |
| **Data loading** | `code/export_prototype_data.py` writes `prototype/data/observations_B_2025-07-30.json` (341 observations, 11 traversals, 35 stations) from the integrated representation. Nothing is hard-coded. |
| **Desktop tests** | 385 data-logic checks plus station-history checks (node). 14/14 interaction checks in headless Chrome 157 with dispatched mouse and keyboard input (see `prototype/README.md`). |
| **Headset** | **Not tested.** No WebXR runtime or headset was available (`immersive-vr` unsupported here). The XR selection, locomotion and hand-held time control are implemented but have not been run. |

## Claim assessment

- **Safe to claim:** "a prototype immersive pollination twin", "an immersive-capable WebXR
  digital-twin prototype, demonstrated on desktop". It is populated with real AGRICAM observations
  and supports the overview → location → evidence → time workflow.
- **Not yet safe to claim:** that it was used or shown in VR. Improved understanding, decisions, speed
  or diagnosis cannot be claimed either.
- **Digital twin:** observations populate the biological state of monitored locations, but there is
  no live synchronisation, simulation or actuation. Keep "Towards" and "prototype".

**Minimal headset check, if a device becomes available.** For example, Meta Quest Browser with
`adb reverse tcp:8765 tcp:8765` serves the page as `localhost`. Verify:
1. the session starts;
2. the user can move;
3. a station can be selected;
4. the observation panel is readable;
5. the traversal can be changed;
6. the selected station stays understandable across traversals.

Record the device, browser, interaction method and what was verified.

## Second figure

Not needed at present. Fig. 1C shows the overview beads, a selected location, its evidence, and the
station's visits by traversal (the panel's bottom row), which covers the temporal step. If space
remains after drafting, `screenshots/2_location_what.png` and `4_same_location_later.png` could form
a small "same location, different traversal" figure.
