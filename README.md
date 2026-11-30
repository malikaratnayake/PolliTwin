# PolliTwin

[![tests](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml/badge.svg)](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey)](DATA_LICENSE.md)
[![WIDgiT 2027 @ IEEE VR](https://img.shields.io/badge/WIDgiT%202027-IEEE%20VR-blue)](paper/WIDgiT_2027.pdf)
![WebXR](https://img.shields.io/badge/WebXR-desktop%20tested-orange)
![three.js](https://img.shields.io/badge/three.js-r170-black)
![Python](https://img.shields.io/badge/python-%E2%89%A53.10-3776AB)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)

**An immersive digital twin prototype for pollination monitoring in agriculture.**

PolliTwin is the code and immersive prototype for the WIDgiT 2027 (IEEE VR) workshop paper
*Towards Immersive Digital Twins for Pollination Monitoring in Agriculture*
([`paper/WIDgiT_2027.pdf`](paper/WIDgiT_2027.pdf)). This repository is self-contained: it holds the
prototype, the derived data it draws, the data pipeline, the paper figures and the tests, and needs nothing
outside it to run. The prototype is a WebXR/three.js digital twin of two commercial
blueberry polytunnels, populated with *directly observed* honeybee trajectories, flower visits, detected
flowers and microclimate from the published AGRICAM dataset. It runs in a desktop browser with no build
step; the same scene is implemented for a WebXR headset (see [Status](#status)).

![Walking through the virtual polytunnel, selecting a station, playing its camera view and stepping through traversals](app/screenshots/navigation_tour.gif)

*Guided tour, recorded in the desktop view (headless Chrome): walk the aisle, select Station 30, play the
2D camera view behind its counts, step to later traversals, switch layer and travel by the map.
Regenerate it with the commands under [Re-recording the tour](#re-recording-the-tour).*

## Run it

Needs only Python 3 (for a local web server) and a WebGL-capable browser. No install, no build, no
dataset download: everything the prototype loads is in `app/` (data in `app/data/`, three.js in `app/vendor/`).

```bash
git clone <this repository>
cd <this repository>
```

```bash
npm run serve        # = python3 -m http.server 8765 --directory app --bind 127.0.0.1
# open http://127.0.0.1:8765/index.html
```

Once published with GitHub Pages (the `pages` workflow serves `app/`), the same page runs at the repository's
Pages URL; HTTPS is what a standalone headset browser needs.

three.js r170 is vendored in `app/vendor/` (MIT). A WebXR session on a standalone
headset needs the page served over HTTPS (or `localhost` through port forwarding).

## What you can do: Where, What, Evidence, Persistence

| Step | In the twin |
|---|---|
| **Where** | Walk the polytunnel. Above each monitoring station on the track, one blue bead per observed flower visit in the selected traversal; a small grey bead = observed, no visit; no bead = not observed. |
| **What** | Click a station: its observation panel shows position along the row, observation time, flower visits, bee tracks, flowers detected, temperature and relative humidity. |
| **Evidence** | Click the *Camera view (2D)* in the panel (or press `P`) to replay the 30 s clip: flower detections, the honeybee trajectory and the visit events, in image-plane coordinates. |
| **Persistence** | Keep the station selected and step through traversals (`‹ ›`, or `[` `]`). Older observations are faded and labelled with their age; unobserved stations stay distinct from observed zeros. |

| Input | Action |
|---|---|
| drag / `W` `A` `S` `D` (Shift = faster) | look / walk |
| click a station collar | select it |
| `‹ ›` or `[` `]` | previous / next traversal |
| `P` | play / stop the camera-view clip |
| `L` or the layer menu | flower visits, bee tracks, flowers detected, temperature |
| `M` or the Map button; click a map tile | world-in-miniature map; travel to that station |
| ▶ Replay | AGRICAM drives the traversal at its measured speed |
| tunnel/day menu | Tunnel A or B, 29 or 30 July 2025 |
| `Esc` | clear the selection |

URL parameters fix a state (for example `?trav=B_20250730_T05&station=30&view=inspect&ui=0`); see
[`app/README.md`](app/README.md).

## Status

- **Tested:** desktop browser. 385 data-logic checks (`npm test`) and 26 scripted
  interaction checks with real key and mouse events in headless Chrome
  (`app/tools/interaction_test_report.txt`).
- **Not tested:** headset use. The WebXR code (session start, controller selection, thumbstick
  movement, hand-held time panel) is implemented but has not been run on a headset or in an XR emulator.
  The *VR* button in the GIF reads "VR NOT SUPPORTED" because headless Chrome has no XR runtime.
- **Not an evaluated system.** There is no user study, live AGRICAM connection, simulation or prediction.
  Flower visits indicate visitation only, not pollen transfer, and no location is labelled under-pollinated.

## Data and coordinates

The prototype draws only from `app/data/observations_<tunnel>_<date>.json` (all four
tunnel-days). These are derived from the published AGRICAM dataset (CC BY 4.0; changes: integration,
station-visit grouping, thinning of trajectories to 15 points/s).

- **Relative coordinates only.** Positions are tunnel-local: `x` is metres along the monitored row from the
  row's reference end, `y` is up, `z` is across the tunnel. They are listed in
  [`data/station_coordinates_relative.csv`](data/station_coordinates_relative.csv)
  (tunnel, date, station, along-row position, distance to each tunnel end, row length, published hive
  distance, scene coordinates). No latitude, longitude or other geographic coordinate is stored or used.
- **Hive distance** is the published value for each row (55 m for Row A, 120 m for Row B; AGRICAM
  manuscript Sec. 2.2). It is one value per row, not per station, and the hives are not drawn.
- **Measured vs schematic.** Station order and along-row positions are measured. Tunnel width and height,
  hoops, row spacing, plants and the camera view extent are schematic. Bee and flower positions exist only
  in the 2D camera view and are never placed in 3D. Nothing is interpolated between stations or times.
- **Dataset:** the AGRICAM Blueberry Pollination Dataset (Ratnayake et al.), a separate publication that is
  not bundled here beyond the derived files above; cite its repository URL and release, and the DOI once
  assigned.

## Reproduce

Requires Python >= 3.10 (pandas, numpy, matplotlib), Node >= 20, Google Chrome and ffmpeg. The raw dataset
is **not** part of this repository and is only needed to rebuild the data from scratch. Download the
published AGRICAM dataset separately and unpack it to `AGRICAM_Dataset/` in the repository root (git-ignored),
or point to it with `--dataset PATH` or `AGRICAM_DATASET`. The derived files in `data/` and `app/data/` are
already included, so running the prototype, the tests and `export_relative_coordinates.py` needs no download.

```bash
pip install -r requirements.txt
cd pipeline
python3 build_observations.py              # integrated observation table, checks (numbers quoted in the paper)
python3 observation_age.py                 # age of the latest observation per station
python3 export_prototype_data.py           # app/data/*.json, four tunnel-days
python3 export_relative_coordinates.py     # data/station_coordinates_relative.csv (needs no dataset)
cd ..

npm test                                   # data-logic checks
npm run serve &                            # then, with the server running:
npm run test:interaction                   # scripted desktop interaction test (needs Chrome)
```

### Re-recording the tour

```bash
cd app            # with the server running
node --experimental-websocket tools/make_tour_frames.mjs /tmp/tour_frames
python3 tools/assemble_tour_gif.py /tmp/tour_frames screenshots/navigation_tour.gif 1000
```

Figures 1 and 2 of the paper: `figures/` (see its README for provenance and regeneration).

## Repository layout

| Path | Contents |
|---|---|
| `app/` | WebXR/three.js twin (`index.html`, `src/`, `data/`, `vendor/`), tests and tools |
| `pipeline/` | Data pipeline: dataset tables to observations, checks, prototype JSON, relative coordinates |
| `data/` | Derived tables behind the numbers in the paper, and `station_coordinates_relative.csv` |
| `figures/` | Paper Figures 1 and 2 and the scripts that rebuild Fig. 2 |
| `paper/` | The workshop paper (`WIDgiT_2027.pdf`) |
| `docs/` | Data dictionary (`pollination_observation.md`), framing, prototype summary |
| `.github/workflows/` | State tests on every push; GitHub Pages deployment of `app/` |

## Licence and citation

Licence for the code: to be decided. Derived data follow the AGRICAM dataset's CC BY 4.0 licence (see [`DATA_LICENSE.md`](DATA_LICENSE.md)).
Citation details will be added with the paper's publication.
