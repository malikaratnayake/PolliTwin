# PolliTwin

[![tests](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml/badge.svg)](https://github.com/malikaratnayake/PolliTwin/actions/workflows/ci.yml)
![Paper: WIDgiT 2027 @ IEEE VR](https://img.shields.io/badge/paper-WIDgiT%202027%20%40%20IEEE%20VR-blue)
[![Code: GPL-3.0](https://img.shields.io/badge/code-GPL--3.0-blue)](LICENSE)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey)](DATA_LICENSE.md)
![WebXR](https://img.shields.io/badge/WebXR-desktop%20tested-orange)
![three.js](https://img.shields.io/badge/three.js-r170-black)
![Python](https://img.shields.io/badge/python-%E2%89%A53.10-3776AB)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)

**PolliTwin is a WebXR/three.js digital twin of a commercial blueberry polytunnel block that places
automated honeybee observations in their crop environment.**

It shows the 25-tunnel block with its two monitored rows and their monitoring stations, and links each
station to what the [AGRICAM](https://doi.org/10.26180/35233936) camera robot recorded there: flower
detections, honeybee trajectories, flower visits, temperature and humidity. It is the case-study prototype
of the paper *Immersive Digital Twins for Understanding Insect Pollinator Behaviour* (WIDgiT 2027, IEEE VR).

![Walking from the hives into a monitored tunnel, inspecting a station, stepping through traversals, replaying the robot and travelling by map](app/screenshots/navigation_tour.gif)

## Features

- **Walk the site** on the ground, from the hives to any tunnel; monitored tunnels are highlighted.
- **See activity along the row**: beads above each station show flower visits (or bee tracks, flowers
  detected, temperature) for the selected traversal.
- **Inspect a station**: a panel with its position, time, counts and microclimate.
- **Play the evidence**: an animated 2D camera view of the 30 s observation, with flower detections,
  bee trajectories and visit events.
- **Compare over time**: step through traversals (monitoring passes) at the same station; older and
  unobserved stations are marked.
- **Replay the robot** along its traversal at the measured speed; both tunnels share one clock.
- **Map and navigation**: a world-in-miniature map to travel to any station, a *Go to…* menu, and a day
  selector (29–30 July 2025).
- **WebXR** session for headsets (controller selection, thumbstick locomotion, hand-held time panel).

## Quick start

Requires Python 3 and a WebGL browser. No build step; three.js r170 is vendored in `app/vendor/`.

```bash
git clone https://github.com/malikaratnayake/PolliTwin.git
cd PolliTwin
python3 -m http.server 8765 --directory app --bind 127.0.0.1   # or: npm run serve
```

Open <http://127.0.0.1:8765/index.html>. For a headset, serve over HTTPS (the included GitHub Pages
workflow publishes `app/`). URL parameters reproduce a view, e.g.
`?trav=A_20250730_T08&station=36&view=inspect&ui=0` (see [`app/README.md`](app/README.md)).

| Input | Action |
|---|---|
| drag · `W` `A` `S` `D` / arrows (`Shift` = faster) | look · walk |
| click a station | select it and open its panel |
| `‹` `›` or `[` `]` | previous / next traversal |
| `P` or click the camera view | play / stop the observation |
| `L` or layer menu | visits · bee tracks · flowers · temperature |
| `M` or Map, then click a tile | open the map; travel to that station |
| ▶ Replay | replay the robot's traversal |
| day / *Go to…* menus | change day; jump to hives, site overview or a tunnel entrance |
| `Esc` | clear the selection |

## Data

The prototype runs from the derived files committed in `app/data/` and `data/` (relative site
coordinates only). They are built from the
[AGRICAM Blueberry Pollinator Monitoring Dataset](https://doi.org/10.26180/35233936) (CC BY 4.0), which is
downloaded separately and needed only to rebuild them: follow
[`AGRICAM_Dataset/DOWNLOAD.md`](AGRICAM_Dataset/DOWNLOAD.md), then run `npm run data`. See
[`pipeline/README.md`](pipeline/README.md) and [`docs/pollination_observation.md`](docs/pollination_observation.md)
for details.

## Tests

Requires Python ≥ 3.10, Node.js ≥ 20 and, for the interaction test, Google Chrome (set `CHROME` if not at
the macOS default path).

```bash
python3 -m pip install -r requirements.txt pytest
npm test                    # app state, shared clock and site layout
npm run test:py             # pipeline and released-data checks
npm run serve &            # then:
npm run test:interaction    # scripted desktop interaction test in headless Chrome
```

## Repository layout

```text
app/              WebXR/three.js prototype (src/, data/, vendor/, tests/, tools/)
pipeline/         builds data/ and app/data/ from the AGRICAM dataset
data/             derived observation tables and relative station coordinates
AGRICAM_Dataset/  download instructions for the raw dataset (contents git-ignored)
docs/             data dictionary
tests/            Python tests
.github/          CI and GitHub Pages deployment
```

## How to cite

If you use PolliTwin, please cite the paper:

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

and the dataset:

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

- **Derived data** (`data/`, `app/data/`): CC BY 4.0, see [`DATA_LICENSE.md`](DATA_LICENSE.md).
- **three.js** (`app/vendor/`): MIT, see [`app/vendor/LICENSE-three.txt`](app/vendor/LICENSE-three.txt).
- **Code**: GNU General Public License v3.0, see [`LICENSE`](LICENSE).
