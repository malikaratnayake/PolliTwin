"""Shared loaders and constants for the data pipeline.

All inputs come from the published AGRICAM Blueberry Pollinator Monitoring Dataset
(https://doi.org/10.26180/35233936; tables/ and source/). Nothing here
modifies the dataset. The raw dataset is only needed to rebuild the derived files in data/ and
app/data/. It is looked up at AGRICAM_Dataset/ inside this repository (git-ignored) unless the
AGRICAM_DATASET environment variable or --dataset says otherwise.
"""
from __future__ import annotations

import bisect
import os
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(__file__).resolve().parents[1]
DATA_OUT = REPO / "data"             # derived tables (committed)
APP_DATA = REPO / "app" / "data"     # JSON loaded by the prototype (committed)
DEFAULT_DATASET = Path(os.environ.get("AGRICAM_DATASET", REPO / "AGRICAM_Dataset"))

FPS = 30                      # video frame rate (dataset README)
CLIP_SECONDS = 30             # nominal clip length (AGRICAM paper: 29.76 s measured median)
ENV_ASSIGN_SECONDS = 60       # dataset rule: a reading belongs to the clip started <= 60 s earlier
                              # (code/build_source_microclimate.py, MONITORING_SECONDS_PER_VIDEO)
VISIT_MIN_FRAMES = 20         # dataset visit rule (code/build_dataset.py, count_flower_visits)
VISIT_MAX_MERGE_GAP = 4       # absences of < 5 frames are merged
TRAVERSAL_BREAK_MINUTES = 10  # a gap longer than this between clips starts a new traversal
WINDOW = ("09:00:00", "17:00:00")  # monitoring window used by the dataset (inclusive, exclusive)

TUNNEL_LENGTH_M = {"A": 90.0, "B": 81.0}   # AGRICAM paper Sec. 2.2: monitored rows ~90 m and ~81 m


# files of the published dataset (version 1) that the pipeline reads
REQUIRED_FILES = [
    "tables/monitoring_points.csv", "tables/video_locations.csv", "tables/station_positions.csv",
    "tables/station_timing.csv", "tables/insect_tracks.csv", "tables/flower_visits.csv",
    "tables/flower_detections.csv", "tables/flower_coverage.csv",
    "source/microclimate/Row_A_microclimate.csv", "source/microclimate/Row_B_microclimate.csv",
]


def require_dataset(dataset: Path) -> Path:
    """Return the dataset path, or stop with download instructions if any required file is missing."""
    missing = [f for f in REQUIRED_FILES if not (Path(dataset) / f).is_file()]
    if missing:
        raise SystemExit(
            f"AGRICAM dataset not found or incomplete at {dataset}; missing: {', '.join(missing)}.\n"
            "Download the published dataset (https://doi.org/10.26180/35233936) and unpack tables.zip and\n"
            "source.zip as described in "
            "AGRICAM_Dataset/DOWNLOAD.md, or pass --dataset PATH or set AGRICAM_DATASET.\n"
            "It is only needed to rebuild data/ and app/data/; the app runs from the committed files.")
    return Path(dataset)


def load_monitoring_points(dataset: Path) -> pd.DataFrame:
    mp = pd.read_csv(dataset / "tables" / "monitoring_points.csv", dtype={"time_str": str})
    mp["t_start"] = pd.to_datetime(mp["date"] + " " + mp["time_str"].str.zfill(6), format="%Y-%m-%d %H%M%S")
    vl = pd.read_csv(dataset / "tables" / "video_locations.csv")
    if "distance_from_north_end_m" in vl.columns:
        # distance_from_north_end_m: metres from the north end of the polytunnel row. Positions here are
        # measured from the northernmost station, so subtract that station's distance.
        d = vl["distance_from_north_end_m"]
        vl["distance_from_end_m"] = (d - d.groupby(vl["row"]).transform("min")).round(1)
    vl = vl[["video_id", "distance_from_end_m"]]
    mp = mp.merge(vl, on="video_id", how="left", validate="one_to_one")
    return mp


def load_microclimate(dataset: Path) -> pd.DataFrame:
    frames = []
    for row in "AB":
        m = pd.read_csv(dataset / "source" / "microclimate" / f"Row_{row}_microclimate.csv")
        m["row"] = row
        frames.append(m)
    mc = pd.concat(frames, ignore_index=True)
    mc["t"] = pd.to_datetime(mc["Date"] + " " + mc["Time"], format="%Y-%m-%d %H:%M:%S", errors="coerce")
    return mc


def assign_readings_to_clips(mc: pd.DataFrame, mp: pd.DataFrame) -> pd.Series:
    """Reproduce the dataset's own reading->clip assignment (station_at in
    code/build_source_microclimate.py): a reading belongs to the most recent clip of the same
    row that started at or before it, provided it falls within ENV_ASSIGN_SECONDS of that start.
    Returns a Series of video_id (or NaN) aligned with mc.index."""
    out = pd.Series(np.nan, index=mc.index, dtype=object)
    for row, clips in mp.groupby("row"):
        clips = clips.sort_values("t_start")
        starts = clips["t_start"].tolist()
        ids = clips["video_id"].tolist()
        sub = mc[(mc["row"] == row) & mc["t"].notna()]
        for idx, t in zip(sub.index, sub["t"]):
            k = bisect.bisect_right(starts, t) - 1
            if k >= 0 and (t - starts[k]).total_seconds() <= ENV_ASSIGN_SECONDS:
                out.at[idx] = ids[k]
    return out


def visit_events_for_track(flower_s: list, min_frames: int = VISIT_MIN_FRAMES,
                           max_gap: int = VISIT_MAX_MERGE_GAP) -> list[tuple[int, int, int]]:
    """Same rule as the dataset's count_flower_visits, but returning the events themselves:
    [(flower_num, first_position, last_position)], positions being indices into the track's
    frame sequence. Runs at the same flower separated by <= max_gap missing frames are merged
    before the length threshold is applied."""
    by_flower: dict[int, list[int]] = {}
    for pos, f in enumerate(flower_s):
        if f is None or (isinstance(f, float) and np.isnan(f)) or f == "":
            continue
        by_flower.setdefault(int(float(f)), []).append(pos)
    events = []
    for flower, positions in by_flower.items():
        positions.sort()
        runs = []
        start = end = positions[0]
        for p in positions[1:]:
            if p - end - 1 <= max_gap:
                end = p
                continue
            runs.append((start, end))
            start = end = p
        runs.append((start, end))
        events += [(flower, s, e) for s, e in runs if e - s + 1 >= min_frames]
    return sorted(events, key=lambda ev: ev[1])
