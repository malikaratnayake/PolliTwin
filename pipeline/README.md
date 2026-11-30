# Data pipeline

Turns the published AGRICAM dataset into the derived tables in `../data/` and the JSON the app loads
(`../app/data/`). Everything is derived from the dataset and does not modify it. The raw dataset is only
needed to re-run these steps; the derived files are committed. It is looked up at `../AGRICAM_Dataset/`
(inside the repository, git-ignored); override with `--dataset PATH` or the `AGRICAM_DATASET` environment variable.
Requires Python >= 3.10 (`pip install -r ../requirements.txt`).

```bash
python3 build_observations.py             # data/pollination_observations.csv, visit_events.csv, env_readings_linked.csv, traversals.csv, build_checks.txt
python3 observation_age.py                # data/observation_age_*  (secondary: age of the latest observation per station)
python3 export_prototype_data.py          # app/data/observations_<tunnel>_<date>.json (+ datasets.json); published hive distances only
python3 export_relative_coordinates.py    # data/station_coordinates_relative.csv; reads only app/data, no dataset needed
```

| Script | Role |
|---|---|
| `agricam_io.py` | Loaders and constants. Reproduces the dataset's visit rule and reading-to-clip rule. |
| `build_observations.py` | Integrated pollination-observation table and consistency checks (the numbers quoted in the paper) |
| `observation_age.py` | Observation-age summary (median 24-33 min per tunnel-day) |
| `export_prototype_data.py` | Per-tunnel-day JSON for the app: observations, native image-plane flowers/tracks/visits |
| `export_relative_coordinates.py` | Station positions in tunnel-local, relative coordinates |

## Processing decisions

- **No filtering.** All 1,285 station visits are kept; the 09:00-17:00 window is a flag.
- **Visit events.** The dataset's own rule, reproduced exactly (`data/build_checks.txt`).
- **Microclimate.** Readings are linked with the dataset's own rule (within 60 s after clip start)
  and averaged per observation; nothing is imputed.
- **Traversals.** A new traversal starts at a direction reversal, a repeated station, or a gap of
  more than 10 min.
- **Schematic geometry.** Tunnel width, row spacing, plant geometry and camera view extent are
  schematic in both the figures and the app, because the dataset does not record them.
  Bee and flower coordinates are never placed in 3D.
- **No geographic coordinates.** Positions are along-row distances from the row's reference end. Hive distance is
  the published per-row value (55 m Row A, 120 m Row B).
