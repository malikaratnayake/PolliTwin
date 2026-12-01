# PolliTwin

[![tests](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml/badge.svg)](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml)
[![Paper: WIDgiT 2027 @ IEEE VR](https://img.shields.io/badge/paper-WIDgiT%202027%20%40%20IEEE%20VR-blue)](paper/WIDgiT_2027.pdf)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey)](DATA_LICENSE.md)
![WebXR](https://img.shields.io/badge/WebXR-desktop%20tested-orange)
![three.js](https://img.shields.io/badge/three.js-r170-black)
![Python](https://img.shields.io/badge/python-%E2%89%A53.10-3776AB)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)

**PolliTwin is an immersive digital twin prototype for exploring observed flower visitation in its
crop environment.**

Automated camera systems record honeybee movements and flower visits at high resolution, but the results are
usually presented as plots or individual video clips. PolliTwin brings these observations into a shared
spatial context: a WebXR/three.js representation of two commercial blueberry polytunnels. It combines
honeybee trajectories, flower-visitation events, flower detections and local microclimate readings from
the published **AGRICAM** dataset. Users can locate observed activity, inspect the insect–flower
interactions behind each count, and compare monitoring passes within the same crop environment.

This repository accompanies the paper
[*Towards Immersive Digital Twins for Pollination Monitoring in Agriculture*](paper/WIDgiT_2027.pdf)
(WIDgiT 2027 workshop, IEEE VR). The repository contains the prototype, its derived data, the data-processing
pipeline, paper figures and tests. The prototype runs entirely from the included files.

![Walking through the virtual polytunnel, selecting a station, playing its camera view and stepping through traversals](app/screenshots/navigation_tour.gif)

<sub>Desktop view, recorded in headless Chrome: walk the aisle, select Station 30, animate the detections behind
its counts, step through later traversals, switch layers and navigate using the map
([how to re-record](#re-recording-the-tour)).</sub>

---

## Contents

- [Quick start](#quick-start)
- [The investigation workflow](#the-investigation-workflow)
- [Scope and status](#scope-and-status)
- [Data](#data)
- [Reproducing the paper](#reproducing-the-paper)
- [Repository layout](#repository-layout)
- [How to cite](#how-to-cite)
- [Licence](#licence)

## Quick start

You need Python 3 to run a local web server and a WebGL-capable browser. No package installation, build
step or dataset download is required. All runtime files are included in `app/`, including a local copy of
three.js r170 in `app/vendor/` (MIT licence).

```bash
git clone https://github.com/malikaratnayake/PolliTwin.git
cd PolliTwin
python3 -m http.server 8765 --directory app --bind 127.0.0.1
```

Then open <http://127.0.0.1:8765/index.html>. If Node.js and npm are installed, `npm run serve` starts the
same server.

**Headsets.** A standalone headset browser needs a WebXR session served over HTTPS, or `localhost` through
port forwarding. The included `pages` workflow publishes `app/` with GitHub Pages, which provides HTTPS.

**Fixed views.** URL parameters set the view state, so you can reproduce a particular scene, for example
`?trav=B_20250730_T05&station=30&view=inspect&ui=0`. See [`app/README.md`](app/README.md) for supported parameters.

## The investigation workflow

The prototype supports a four-step workflow for growers, agronomists and researchers investigating
spatial differences in observed flower visitation. A *traversal* is a monitoring pass along the row.

| Step | Question | In the twin |
|---|---|---|
| **Where** | Where were visits observed? | Walk the polytunnel. Above each monitoring station, one blue bead stands for each observed flower visit in the selected traversal. A small grey bead means the station was observed with no visit, and no bead means it was not observed. |
| **What** | What was observed here? | Select a station to open its observation panel: position along the row, observation time, flower visits, bee tracks, flowers detected, temperature and relative humidity. |
| **Evidence** | What supports the count? | Open the *Camera view (2D)* (or press `P`) to animate the flower detections, honeybee trajectories and visit events from a 30 s observation in 2D camera coordinates. |
| **Persistence** | Does it persist over time? | Keep the station selected and step through traversals. Older observations are faded and labelled with their age, and unobserved stations look different from observed zeros. |

<details>
<summary><b>Controls</b></summary>

| Input | Action |
|---|---|
| drag · `W` `A` `S` `D` / arrow keys (`Shift` = faster) | look · walk |
| click a station collar | select the station |
| `‹` `›` or `[` `]` | previous / next traversal |
| `P` or click the camera view | start / stop the observation animation |
| `L` or the layer menu | flower visits · bee tracks · flowers detected · temperature |
| `M` or the Map button, then click a tile | world-in-miniature map; travel to that station |
| ▶ Replay | replays the traversal at the robot's measured speed (time-scaled) |
| tunnel/day menu | Tunnel A or B, 29 or 30 July 2025 |
| `Esc` | clear the selection |

</details>

## Scope and status

| | |
|---|---|
| **Tested** | Desktop browser (Chrome). Run in CI on every push: 1,570 station-state checks across all four tunnel-days plus the replay motion model (`npm test`), and 37 Python tests of the pipeline rules and the released data, including a check that no geographic coordinate is published (`npm run test:py`). Run locally: 26 scripted interaction checks with real keyboard and mouse events in headless Chrome ([`app/tools/interaction_test_report.txt`](app/tools/interaction_test_report.txt)). |
| **Implemented, not tested** | Headset use. The WebXR code (session start, controller selection, thumbstick locomotion, hand-held time panel) has not yet been run on a headset or in an XR emulator. The *VR NOT SUPPORTED* label in the GIF appears because headless Chrome has no XR runtime. |
| **Out of scope** | PolliTwin is a research prototype, not an evaluated or operational system. There is no user study, no live AGRICAM connection, and no simulation or prediction. |

Flower visits indicate **visitation only**, not pollen transfer or fruit set. The prototype does not label any
location as under-pollinated.

## Data

The prototype loads observations from `app/data/observations_<tunnel>_<date>.json`, with one file for each
of four tunnel–date combinations: Tunnels A and B on 29–30 July 2025. The tunnel/day menu is populated
from `app/data/datasets.json`. The pipeline derives these files from the published AGRICAM Blueberry Pollination Dataset
(CC BY 4.0). Processing integrates station visits, links microclimate readings to clips, groups observations into
traversals and thins trajectories to 15 points/s. The app exports include observations from 09:00 to
before 17:00; the integrated observation table retains all station visits. See
[`docs/pollination_observation.md`](docs/pollination_observation.md) for the data dictionary and
[`DATA_LICENSE.md`](DATA_LICENSE.md) for attribution.

- **Relative coordinates only.** Positions are tunnel-local: `x` is metres along the monitored row from its
  reference end, `y` is up and `z` is across the tunnel. They are listed in
  [`data/station_coordinates_relative.csv`](data/station_coordinates_relative.csv). No latitude, longitude
  or other geographic coordinate is stored or used.
- **Hive distance** is the published value for each row (Row A 55 m, Row B 120 m; AGRICAM dataset paper,
  Sec. 2.2). It is one value per row, not per station, and the hives are not drawn.
- **Measured and schematic geometry.** Station order and along-row positions are measured. Tunnel width and
  height, hoops, row spacing, plants and the camera field of view are schematic. Bee and flower positions are
  shown only in the 2D camera view and are never projected into 3D. Observation values are not interpolated between stations
  or observation times.

## Reproducing the paper

The derived files in `data/` and `app/data/` are committed. Running the prototype, the tests and
`export_relative_coordinates.py` needs no dataset download.

To rebuild the data, figures and tour, you need Python ≥ 3.10 with the packages in `requirements.txt`,
Node.js ≥ 20, Google Chrome, ffmpeg and the raw AGRICAM dataset. The dataset is **not** distributed here. Download it separately
and unpack it to `AGRICAM_Dataset/` in the repository root (git-ignored), or point to it with
`--dataset PATH` or the `AGRICAM_DATASET` environment variable.

```bash
python3 -m pip install -r requirements.txt pytest

cd pipeline
python3 build_observations.py            # integrated observation table and consistency checks (numbers quoted in the paper)
python3 observation_age.py               # age of the latest observation per station
python3 export_prototype_data.py         # app/data/*.json for the four tunnel-days
python3 export_relative_coordinates.py   # data/station_coordinates_relative.csv (no dataset needed)
cd ..

npm test                                 # app state logic, all four tunnel-days
npm run test:py                          # pipeline rules and released-data checks
npm run serve &                          # start the server, then:
npm run test:interaction                 # scripted desktop interaction test (needs Chrome)
```

The browser tools use the default Google Chrome installation path on macOS. On other systems, set
`CHROME` to the browser executable path.

**Figures.** Figures 1 and 2 of the paper and the scripts that rebuild Fig. 2 are in [`figures/`](figures/).
Provenance is documented in [`figures/README.md`](figures/README.md).

### Re-recording the tour

```bash
cd app                                   # with the server running
node --experimental-websocket tools/make_tour_frames.mjs /tmp/tour_frames
python3 tools/assemble_tour_gif.py /tmp/tour_frames screenshots/navigation_tour.gif 1000
```

## Repository layout

```text
app/          WebXR/three.js prototype: index.html, src/, data/, vendor/, tests/, tools/
pipeline/     AGRICAM dataset → observation tables, checks, prototype JSON, relative coordinates
data/         derived tables behind the numbers in the paper; station_coordinates_relative.csv
figures/      paper Figures 1 and 2; rebuild scripts for Fig. 2
paper/        the workshop paper (WIDgiT_2027.pdf)
docs/         data dictionary for the pollination-observation table
tests/        Python tests: pipeline rules, released-data privacy and consistency
.github/      CI (JS and Python tests on every push) and GitHub Pages deployment of app/
```

## How to cite

If you use PolliTwin or its derived data, please cite the paper:

> M. Ratnayake *et al.* Towards Immersive Digital Twins for Pollination Monitoring in Agriculture.
> *WIDgiT 2027 workshop, IEEE Conference on Virtual Reality and 3D User Interfaces (IEEE VR)*, 2027.

```bibtex
@inproceedings{ratnayake2027pollitwin,
  title     = {Towards Immersive Digital Twins for Pollination Monitoring in Agriculture},
  author    = {Ratnayake, Malika and others},
  booktitle = {2027 IEEE Conference on Virtual Reality and 3D User Interfaces Abstracts and Workshops (VRW)},
  series    = {WIDgiT Workshop},
  year      = {2027},
  publisher = {IEEE},
  note      = {Code and data: \url{https://github.com/malikaratnayake/PolliTwin}}
}
```

Page numbers and the DOI will be added when the proceedings are published.

Please **also cite the AGRICAM Blueberry Pollination Dataset** (Ratnayake *et al.*), the source of all
observations shown in the prototype. Use its repository URL and release, and its DOI once one is assigned.

## Licence

- **Derived data** (`data/`, `app/data/`): CC BY 4.0, following the AGRICAM dataset. See
  [`DATA_LICENSE.md`](DATA_LICENSE.md).
- **three.js** (`app/vendor/`): MIT, see [`app/vendor/LICENSE-three.txt`](app/vendor/LICENSE-three.txt).
- **Code**: licence to be announced. Until a licence is added, all rights are reserved.
