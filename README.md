# PolliTwin

[![tests](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml/badge.svg)](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml)
![Paper: WIDgiT 2027 @ IEEE VR](https://img.shields.io/badge/paper-WIDgiT%202027%20%40%20IEEE%20VR-blue)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey)](DATA_LICENSE.md)
![WebXR](https://img.shields.io/badge/WebXR-desktop%20tested-orange)
![three.js](https://img.shields.io/badge/three.js-r170-black)
![Python](https://img.shields.io/badge/python-%E2%89%A53.10-3776AB)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)

**PolliTwin is a retrospective, immersive-capable digital twin for investigating insect pollinator
behaviour in its crop environment.**

Automated monitoring now records insect activity, movement and flower visitation at fine spatial and
temporal resolution, but interpreting these observations requires their physical, biological and
environmental context, which is hard to see in maps, statistical plots or individual camera recordings.
PolliTwin places automated observations in that context: a WebXR/three.js representation of a commercial
blueberry polytunnel block (25 polytunnels, including the two monitored ones) that brings together monitoring
locations, detected flowers, honeybee trajectories, flower-visitation events and microclimate measurements
from the published [AGRICAM Blueberry Pollinator Monitoring Dataset](https://doi.org/10.26180/35233936).
Researchers can move between crop-row overviews and individual monitoring locations, connect aggregate
activity patterns to the insect–flower interactions behind them, and compare monitoring periods while
seeing how recently each location was observed.

This repository accompanies the paper *Immersive Digital Twins for Understanding Insect Pollinator
Behaviour* (M. N. Ratnayake, M. A. K. Raiaan and A. Dorin; WIDgiT 2027 workshop, IEEE VR; link to be
added). The paper identifies three opportunities for immersive digital twins in pollinator ecology:
contextualising pollinator behaviour, exploring dynamic ecological interactions, and connecting ecological
processes across spatial and temporal scales. It illustrates them with PolliTwin as its case study
(Section 3), and sets out design considerations and research directions. This repository contains the
prototype, its derived data, the data-processing pipeline and tests. The prototype runs entirely from the
included files. The AGRICAM dataset is downloaded separately and is needed only to rebuild the derived
data ([Dataset](#dataset-download-separately)).

![Starting beside the managed hives, walking into the nearest monitored polytunnel, selecting a station, playing its camera view, stepping through traversals, replaying the robot, travelling by map to the other tunnel and viewing the whole site](app/screenshots/navigation_tour.gif)

<sub>Desktop view, recorded in headless Chrome: start on the ground beside the managed hives, walk to the nearest
monitored tunnel (Tunnel 16, Row A), select Station 36, play the 2D camera view with moving bee silhouettes,
step through traversals at the same station, replay the robot's traversal, use the map to travel to Tunnel 8
(Row B) on the same clock, and view the block of 25 polytunnels
([how to re-record](#re-recording-the-tour)).</sub>

---

## Contents

- [Quick start](#quick-start)
- [The investigation workflow](#the-investigation-workflow)
- [Scope and status](#scope-and-status)
- [The case study in numbers](#the-case-study-in-numbers)
- [Data](#data)
- [Dataset (download separately)](#dataset-download-separately)
- [Rebuilding the data and running the tests](#rebuilding-the-data-and-running-the-tests)
- [Repository layout](#repository-layout)
- [How to cite](#how-to-cite)
- [Acknowledgements](#acknowledgements)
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
same server. You start on the ground beside the managed hives, facing the north entrance of the nearest
monitored tunnel; walk there, or use the *Go to…* menu or the map.

**Headsets.** A standalone headset browser needs a WebXR session served over HTTPS, or `localhost` through
port forwarding. The included `pages` workflow publishes `app/` with GitHub Pages, which provides HTTPS.

**Fixed views.** URL parameters set the view state, so you can reproduce a particular scene, for example
`?trav=A_20250730_T08&station=36&view=inspect&ui=0`. See [`app/README.md`](app/README.md) for supported parameters.

## The investigation workflow

The prototype supports a four-step workflow for researchers investigating spatial and temporal differences
in observed pollinator activity. It moves from the crop row to a single monitoring location, then to the
insect–flower interactions recorded there, then across monitoring periods. A *traversal* is one monitoring
pass of the camera robot along the row.

| Step | Question | In the twin |
|---|---|---|
| **Where** | Where were visits observed? | Walk to a monitored tunnel (highlighted in blue). Above each monitoring station, one blue bead stands for each observed flower visit in the selected traversal. A small grey bead means the station was observed with no visit, and no bead means it was not observed. |
| **What** | What was observed here? | Select a station to open its observation panel: position along the row, observation time, flower visits, bee tracks, flowers detected, temperature and relative humidity. |
| **Evidence** | What supports the count? | Click the *Camera view (2D)* (or press `P`) to animate the flower detections, honeybee trajectories (with moving bee silhouettes) and visit events from a 30 s observation in 2D camera coordinates. |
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
| ▶ Replay | replays the traversal at the robot's measured speed (time-scaled); both tunnels follow one clock |
| day menu | 29 or 30 July 2025 (both tunnels) |
| *Go to…* menu | managed hives (start), site overview, or the north entrance of Tunnel 8 (B) or Tunnel 16 (A) |
| `Esc` | clear the selection |

</details>

## Scope and status

| | |
|---|---|
| **Tested** | Desktop browser (Chrome). Run in CI on every push: 1,570 station-state checks across all four tunnel-days, the replay motion model, 1,580 shared-clock checks and the site layout (`npm test`), and 41 Python tests of the pipeline rules and the released data, including a check that no geographic coordinate is published (`npm run test:py`). Run locally: 32 scripted interaction checks with real keyboard and mouse events in headless Chrome ([`app/tools/interaction_test_report.txt`](app/tools/interaction_test_report.txt)). Rebuilding from the published dataset (version 1) reproduces the committed data byte for byte. |
| **Implemented, not tested** | Headset use. The WebXR code (session start, controller selection, thumbstick locomotion, hand-held time panel) has not yet been run on a headset or in an XR emulator, and frame rates with all 25 tunnels on a standalone headset are unknown. The *VR NOT SUPPORTED* label in the GIF appears because headless Chrome has no XR runtime. |
| **Out of scope** | PolliTwin is a retrospective research prototype, not an evaluated or operational system. There is no user study, no live AGRICAM connection (no dynamic synchronisation), and no simulation or prediction. Headset-based interaction and comparative evaluation are future work. |
| **Research directions, not implemented** | The paper's Figure 1 illustrates opportunities beyond this prototype, which PolliTwin does **not** provide: 3D insect flight trajectories and insect-location viewpoints, landmark visibility and occlusion, measured shade and illumination, airflow or humidity fields, reduced-speed replay of 3D flower approaches, and scale transitions down to individual plants and flowers. In PolliTwin, bee and flower positions stay in 2D camera coordinates. |

Flower visits indicate **visitation only**, not pollen transfer or fruit set. The prototype does not label any
location as under-pollinated.

## The case study in numbers

The figures reported in Section 3 of the paper are reproduced by the pipeline from the published dataset
and can be checked in [`data/build_checks.txt`](data/build_checks.txt) and
[`data/observation_age_summary.txt`](data/observation_age_summary.txt).

| | Row A (tunnel 16) | Row B (tunnel 8) | Total |
|---|---|---|---|
| Monitoring locations (stations) | 40 | 35 | 75 |
| Monitored row length (AGRICAM paper) | ~90 m | ~81 m | |
| Traversals, 29 + 30 July 2025 | 8 + 17 | 11 + 15 | 51 |
| Observations (~30 s each), all / 09:00–17:00 | | | 1,285 / 1,255 |
| Honeybee trajectories (09:00–17:00) | | | 1,966 |
| Flower-visitation events (09:00–17:00) | | | 1,013 |
| Observations with no detected honeybee (09:00–17:00) | | | 569 |
| Microclimate measurements linked to observations | | | 3,803 |
| Median observation age, 29 / 30 July | 33 / 29 min | 24 / 24 min | 24–33 min |

*Observation age* is the time since the latest observation at the same station. It reflects the
asynchronous sampling of a single mobile camera, and the prototype shows it by fading older observations
and marking unobserved stations.

## Data

The prototype loads observations from `app/data/observations_<tunnel>_<date>.json`, with one file for each
of four tunnel–date combinations: Tunnels A and B on 29–30 July 2025. Both tunnels of the selected day are
shown in one scene of the whole block (25 tunnels), placed by `app/data/site_layout.json`; the day menu is
populated from `app/data/datasets.json`. The pipeline derives these files from the published AGRICAM Blueberry Pollinator Monitoring Dataset
(CC BY 4.0; [download separately](#dataset-download-separately)). Processing integrates station visits, links microclimate readings to clips, groups observations into
traversals and thins trajectories to 15 points/s. The app exports include observations from 09:00 to
before 17:00; the integrated observation table retains all station visits. See
[`docs/pollination_observation.md`](docs/pollination_observation.md) for the data dictionary and
[`DATA_LICENSE.md`](DATA_LICENSE.md) for attribution.

- **Relative coordinates only.** Positions are site-local: `x` is metres along the rows from the tunnels'
  north-end line, `y` is up and `z` is across the rows. Row B (crop row 24, tunnel 8) is placed relative to
  Row A (crop row 48, tunnel 16) using the published station-to-hive distances
  ([`pipeline/site_layout.py`](pipeline/site_layout.py)); the other 23 tunnels are interpolated or
  extrapolated from the two. Station positions are listed in
  [`data/station_coordinates_relative.csv`](data/station_coordinates_relative.csv). No latitude, longitude
  or other geographic coordinate is stored or used.
- **Hive distance** in the observation panel is the published value for each row (Row A 55 m, Row B 120 m;
  AGRICAM paper, arXiv:2608.29237, Sec. 2.2), one value per row. The hive marker in the scene is the point derived from
  the published per-station distances, labelled as derived.
- **Measured and schematic geometry.** Station order, along-row positions and the north ends of the
  monitored rows are measured. The row pitch and the placement of the tunnels are derived; the south ends,
  tunnel height, hoops, plants and the camera field of view are schematic. Bee and flower positions are
  shown only in the 2D camera view and are never projected into 3D. Observation values are not interpolated between stations
  or observation times.

## Dataset (download separately)

The raw AGRICAM Blueberry Pollinator Monitoring Dataset is **not** distributed here. It is needed only to rebuild
the derived files in `data/` and `app/data/`; running the prototype and the tests does not need it.

- Dataset: **AGRICAM Blueberry Pollinator Monitoring Dataset**, version 1, Monash University, CC BY 4.0.
  <https://doi.org/10.26180/35233936>
- Described in: M. N. Ratnayake *et al.*, "AGRICAM: A Track-Mounted Crop Pollination Monitoring Robot",
  arXiv:2608.29237, 2026. <https://doi.org/10.48550/arXiv.2608.29237>

Download `tables.zip`, `source.zip`, `README.txt` and `SHA256SUMS.txt` from the dataset page, and unpack the two archives into
[`AGRICAM_Dataset/`](AGRICAM_Dataset/DOWNLOAD.md) at the repository root. That folder is git-ignored
apart from its `DOWNLOAD.md` file, which gives the steps and the expected layout. To keep the dataset elsewhere, use
`--dataset PATH` or the `AGRICAM_DATASET` environment variable.

## Rebuilding the data and running the tests

You need Python ≥ 3.10 with the packages in `requirements.txt` and, for the tests and tools, Node.js ≥ 20
and Google Chrome. Re-recording the tour also needs ffmpeg.

```bash
python3 -m pip install -r requirements.txt pytest

npm run data                             # rebuild data/ and app/data/ from AGRICAM_Dataset/ (see pipeline/README.md)
git status                               # with dataset version 1 the rebuilt files match the committed ones

npm test                                 # app state logic, all four tunnel-days, shared clock, site layout
npm run test:py                          # pipeline rules and released-data checks
npm run serve &                          # start the server, then:
npm run test:interaction                 # scripted desktop interaction test (needs Chrome)
```

`npm run data` runs, in order, `build_observations.py` (integrated observation table and consistency
checks), `observation_age.py`, `export_prototype_data.py` (the four tunnel-day JSON files),
`site_layout.py` (both monitored tunnels and the 23 others in one scene) and
`export_relative_coordinates.py`. The browser tools use the default Google Chrome installation path on
macOS. On other systems, set `CHROME` to the browser executable path.

### Re-recording the tour

```bash
cd app                                   # with the server running
node --experimental-websocket tools/make_tour_frames.mjs /tmp/tour_frames
python3 tools/assemble_tour_gif.py /tmp/tour_frames screenshots/navigation_tour.gif 1000
```

## Repository layout

```text
app/              WebXR/three.js prototype: index.html, src/, data/, vendor/, tests/, tools/
pipeline/         AGRICAM dataset → observation tables, checks, prototype JSON, site layout, relative coordinates
data/             derived tables (observations, visit events, traversals); station_coordinates_relative.csv
AGRICAM_Dataset/  placeholder: download instructions for the raw dataset (contents git-ignored)
docs/             data dictionary for the pollination-observation table
tests/        Python tests: pipeline rules, released-data privacy and consistency
.github/      CI (JS and Python tests on every push) and GitHub Pages deployment of app/
```

## How to cite

If you use PolliTwin or its derived data, please cite the paper:

> M. N. Ratnayake, M. A. K. Raiaan and A. Dorin. Immersive Digital Twins for Understanding Insect
> Pollinator Behaviour. *WIDgiT 2027 workshop, IEEE Conference on Virtual Reality and 3D User Interfaces
> (IEEE VR)*, 2027.

```bibtex
@inproceedings{ratnayake2027immersive,
  title     = {Immersive Digital Twins for Understanding Insect Pollinator Behaviour},
  author    = {Ratnayake, Malika Nisal and Raiaan, Mohaimenul Azam Khan and Dorin, Alan},
  booktitle = {2027 IEEE Conference on Virtual Reality and 3D User Interfaces Abstracts and Workshops (VRW)},
  series    = {WIDgiT Workshop},
  year      = {2027},
  publisher = {IEEE},
  note      = {Code and data: \url{https://github.com/malikaratnayake/PolliTwin}}
}
```

Page numbers and the DOI will be added when the proceedings are published.

Please **also cite the AGRICAM Blueberry Pollinator Monitoring Dataset**, the source of all observations
shown in the prototype:

> M. N. Ratnayake, A. N. Toosi, J. Cook, R. Rader and A. Dorin (2026). AGRICAM Blueberry Pollinator Monitoring Dataset. Monash University. Dataset. https://doi.org/10.26180/35233936.v1

```bibtex
@misc{ratnayake2026agricamdata,
  title     = {{AGRICAM} Blueberry Pollinator Monitoring Dataset},
  author    = {Ratnayake, Malika Nisal and Toosi, Adel N. and Cook, James and Rader, Romina and Dorin, Alan},
  year      = {2026},
  publisher = {Monash University},
  version   = {1},
  doi       = {10.26180/35233936.v1},
  url       = {https://doi.org/10.26180/35233936}
}
```

## Acknowledgements

This work was supported by the Australian Research Council Linkage Projects funding scheme (project
LP210200213), the Australian Blueberry Growers' Association and Costa Group.

## Licence

- **Derived data** (`data/`, `app/data/`): CC BY 4.0, following the [AGRICAM dataset](https://doi.org/10.26180/35233936). See
  [`DATA_LICENSE.md`](DATA_LICENSE.md).
- **three.js** (`app/vendor/`): MIT, see [`app/vendor/LICENSE-three.txt`](app/vendor/LICENSE-three.txt).
- **Code**: licence to be announced. Until a licence is added, all rights are reserved.
