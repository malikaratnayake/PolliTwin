# Data pipeline

This pipeline converts the published [AGRICAM Blueberry Pollinator Monitoring Dataset](https://doi.org/10.26180/35233936) into the derived tables in `data/` and the JSON
files in `app/data/`. It reads the source dataset without modifying it. The derived files are committed
to the repository, so the raw dataset is needed only to rebuild outputs that depend on it.

## Get the dataset

Download the published dataset (version 1, <https://doi.org/10.26180/35233936>) and unpack `tables.zip` and `source.zip` into
`AGRICAM_Dataset/` at the repository root, as described in
[`AGRICAM_Dataset/DOWNLOAD.md`](../AGRICAM_Dataset/DOWNLOAD.md). The folder is git-ignored apart from that
file. To keep the dataset elsewhere, pass `--dataset PATH` to the scripts that read it, or set
`AGRICAM_DATASET`. The scripts stop with a list of missing files if the dataset is not found.

## Run the pipeline

Use Python ≥ 3.10. From the repository root, install the dependencies and run all steps with
`npm run data`, or run the scripts in order:

```bash
python3 -m pip install -r requirements.txt
cd pipeline
python3 build_observations.py
python3 observation_age.py
python3 export_prototype_data.py
python3 site_layout.py
python3 export_relative_coordinates.py
```

With dataset version 1, the rebuilt files are byte-identical to the committed ones, so `git status`
stays clean. `build_observations.py`,
`export_prototype_data.py` and `site_layout.py` read the dataset. The observation-age script reads the
derived tables. The relative-coordinate export reads only `app/data/` and runs with the committed files.

| Script | Role and outputs |
|---|---|
| `agricam_io.py` | Shared loaders and constants, including the dataset's visit-detection and microclimate-assignment rules |
| `build_observations.py` | Writes `pollination_observations.csv`, `visit_events.csv`, `env_readings_linked.csv`, `traversals.csv` and `build_checks.txt` to `data/`; the checks reproduce the case-study numbers reported in Section 3 of the paper |
| `observation_age.py` | Writes `data/observation_age_*`: summaries of the time since each station's latest observation |
| `export_prototype_data.py` | Writes `app/data/observations_<tunnel>_<date>.json` and `datasets.json`, including flower detections, tracks and visits in 2D camera coordinates |
| `site_layout.py` | Writes `app/data/site_layout.json`: places Row B relative to Row A from the published station-to-hive distances, and all 25 tunnels from the derived row pitch and north-end line |
| `export_relative_coordinates.py` | Writes `data/station_coordinates_relative.csv` with station positions along the row and in the site frame |

All output paths above are relative to the repository root. See the
[data dictionary](../docs/pollination_observation.md) for field definitions.

## Processing decisions

- **Observation coverage.** The integrated table retains all 1,285 station visits and flags those within
  the monitoring window, from 09:00 to before 17:00. The app export includes only observations within
  this window and offers traversals with at least five observations in its time selector.
- **Visit events.** Events follow the dataset's visit-detection rule. Consistency checks are recorded in
  `data/build_checks.txt`.
- **Microclimate.** Each reading is assigned to the most recent clip from the same row that started no
  more than 60 s earlier. Readings are averaged per observation; missing values are not imputed.
- **Traversals.** A new traversal starts when the direction reverses, a station repeats, or the gap
  between clips exceeds 10 min.
- **Geometry.** Station order and along-row positions come from the dataset. Tunnel width, row spacing,
  plant geometry and any illustrated camera-view extent are schematic. Bee and flower coordinates
  remain in the 2D camera view and are never projected into 3D.
- **Relative coordinates.** Positions are along-row distances from the northernmost station and from the
  row's north-end marker, plus a tunnel-aligned site frame derived by `site_layout.py`. No geographic
  coordinates are exported. Hive distances are the published values for each row: 55 m for Row A and
  120 m for Row B.
