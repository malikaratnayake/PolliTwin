# The pollination observation: an environment-centred data unit

This note defines the representation used by PolliTwin, the case study (Section 3) of the paper
*Immersive Digital Twins for Understanding Insect Pollinator Behaviour*. It describes how directly
observed pollination activity from AGRICAM is attached to the physical structure of a
protected-cropping environment, keeping each data stream at its native resolution. Everything
here is built from the published AGRICAM dataset (<https://doi.org/10.26180/35233936>) by `pipeline/build_observations.py`.

## 1. The organising frame: the protected-cropping environment

The representation is organised around the physical environment rather than around variables.

```
polytunnel (Tunnel A, Tunnel B)
 └─ crop rows (3 per tunnel; 1 monitored = the outer row beside the AGRICAM track)
     └─ camera-facing side of the monitored row
         └─ monitoring station k (A: 40, B: 35; RFID-tagged; recorded distance x_k from the row end)
             └─ pollination observations at station k (one per station visit)
```

| Element | Source | Status |
|---|---|---|
| Tunnels, three rows per tunnel, robot beside the outer row | AGRICAM paper (arXiv:2608.29237) Sec. 2.2, Fig. 4 | documented; drawn schematically |
| Monitored-row length (~90 m, ~81 m) | AGRICAM paper Sec. 2.2 | documented, approximate |
| Station order | station number (RFID tags) | exact |
| Station position x_k | `tables/video_locations.csv` `distance_from_end_m` | measured; published along-row distance from the row's reference end, a relative coordinate (0.1 m reported, accuracy not stated); 1.7–2.5 m apart, mean 2.2 m |
| Tunnel width/height, row spacing, relative tunnel placement | not in dataset | schematic only |
| Extent of the camera view on the canopy | not in dataset | schematic only (no coverage area computed) |

## 2. Definition

A **pollination observation** *o* is the record of one AGRICAM station visit:

*o* = ⟨ *s*, *τ*, *F*, *B*, *V*, *E*, *q* ⟩

| Symbol | Meaning | Native resolution | Kind |
|---|---|---|---|
| *s* | physical reference: tunnel, monitored row, camera-facing side, station *k*, position *x_k* | station (point on the row axis); view extent unknown | measured (position), schematic (extent) |
| *τ* | temporal reference: clip interval [*t*, *t* + 30 s], traversal (monotonic pass along the row) and its direction, day | 1 s timestamp; 30 s interval | measured (clip start), derived (traversal) |
| *F* | flowers: detections {(*f*, *u*, *v*, *r*)} | image-plane pixels (2D, no depth); one detection set per clip; flower identity valid within the clip only | measured (detector output) |
| *B* | pollinator activity: honeybee tracks {*b*: [(*n*, *u*, *v*)]} | image-plane pixels per frame, 30 fps; each frame detected or interpolated | measured, with 32.8% of in-window frames interpolated (derived) |
| *V* | crop–pollinator interactions: visit events {(*b*, *f*, *n*₀, *n*₁)} | one flower detection and a frame interval | derived with AGRICAM's published rule (≥ 20 frames within 3× the flower radius; absences < 5 frames merged) |
| *E* | local environment: readings {(*t_j*, *T_j*, *RH_j*)} from the robot-mounted sensor | point at the robot; readings 4–56 s after clip start (dataset's 60 s assignment rule) | measured; summarised as means |
| *q* | status: inside 09:00–17:00, flower data present, environment present | per observation | flags |

**Interpretation rules that keep the representation faithful:**

- *F*, *B* and *V* stay in image coordinates. No pixel is mapped to metric or 3D space, because
  camera geometry is not recorded.
- *E* describes the conditions at the robot during and just after the station visit. It is
  context for the observation and is not a flower-level measurement.
- |*B*| = 0 is an **observed absence** (the station was filmed and no bee was tracked). It is
  distinct from **not observed** (no clip at that place and time).
- Visit counts are a proxy for pollination activity (AGRICAM's definition), not pollen transfer.
- Only honeybees are detected (single-class detector).

## 3. What the representation does not contain

These parts of the environment are **unobserved**, and the representation keeps them empty
rather than filling them:

- the two rows that are not monitored, and the far side of the monitored row;
- the canopy between camera views;
- the time between visits to a station;
- anything outside 09:00–17:00, and Tunnel A before 11:00 on 29 July (installation);
- 3D positions, non-honeybee visitors, and flower identity across clips.

Nothing is interpolated across space or time.

## 4. Integrated tables (`data/`)

`pollination_observations.csv`: one row per observation (1,285; 1,255 in the monitoring window).

| Column | Meaning |
|---|---|
| `obs_id` | AGRICAM `video_id` (`Row_<A/B>_<date>_S_<station>_C0_<HHMMSS>`) |
| `tunnel`, `date`, `station`, `position_m` | physical frame (`position_m` = `distance_from_end_m`) |
| `t_start`, `t_end_nominal` | clip start and nominal end (+30 s) |
| `in_monitoring_window`, `time_block` | dataset window flag and 2-h block |
| `traversal_id`, `traversal_direction` | derived pass along the row; `out` = increasing station number |
| `has_flower_data`, `n_flowers` | floral layer (count of detections in the clip) |
| `n_bee_tracks`, `bee_status` | pollinator layer; `observed_zero` = observed absence |
| `bee_track_frames`, `bee_frames_interpolated` | provenance of the track positions |
| `n_visits`, `n_flowers_visited`, `n_bees_visiting` | interaction layer |
| `has_env_data`, `n_env_readings`, `temp_c_mean`, `rh_pct_mean`, `env_dt_first_s`, `env_dt_last_s` | environmental layer and the timing of its readings relative to clip start |

Linked tables (native resolution):

- `visit_events.csv`: one row per visit event (track, flower, first and last frame), plus the
  flower's image-plane position.
- `env_readings_linked.csv`: every sensor reading with its observation and its offset from clip start.
- Flower detections and per-frame track positions remain in the dataset (`tables/flower_detections.csv`,
  `tables/insect_tracks.csv`), keyed by `obs_id` (= `video_id`).
- `traversals.csv`: one row per traversal (first and last clip, stations, duration).

## 5. Consistency with the published data (`build_checks.txt`)

- Visit events reproduce the dataset's per-track `visit_count` for every track (1,016 events in
  total; 1,013 in the window).
- Every visit event resolves to a flower detection in the same clip.
- All 3,803 assigned readings fall on the same station as the dataset's own `station` column;
  96 readings were taken between stops and belong to no observation.
- In-window totals match the published totals: 1,966 bee tracks and 1,013 visits (also reported in
  Section 3 of the PolliTwin paper, with 1,255 in-window observations and 569 without a detected honeybee).
- In-window observations missing a stream: 9 without flower data and 6 without linked microclimate.
  1,245 of 1,255 carry all layers.
- Traversals: 31 passes cover at least 30 stations, each lasting about 30 min (median 29.8 min,
  range 27.8–39.5).

## 6. Two levels of detail

- **Observation level (detailed):** the image-plane content of one observation (flowers, tracks,
  visit frames) together with its physical, temporal and environmental frame. In the prototype this is
  the station's observation panel and its 2D camera view.
- **Summary level:** each observation reduced to counts placed at its station. In the prototype these
  are the beads above each station and the map tiles, coloured by the active layer (flower visits, bee
  tracks, flowers detected or temperature).

Moving between the two levels connects aggregate activity patterns along the row with the individual
insect–flower interactions behind them.
