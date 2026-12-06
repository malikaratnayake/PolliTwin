"""Export the pollination observations of one tunnel-day for the immersive prototype.

Reads the integrated representation (data/, from build_observations.py) and the
image-plane content from the dataset, and writes one JSON file that the prototype loads:
app/data/observations_<tunnel>_<date>.json

Per observation it keeps the representation's fields (station, position, time, traversal,
counts, microclimate, status) and the native image-plane content: flower detections
(centre, radius, px), smoothed honeybee trajectories (px) and the trajectory frames that the
dataset's visit rule assigns to a flower. Nothing is converted to physical coordinates and
nothing is interpolated. Trajectories are thinned to every second frame (15 points/s) for
size; visit segments keep their first and last frame.

Usage: python3 pipeline/export_prototype_data.py [--tunnel B] [--date 2025-07-30] [--dataset PATH]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from agricam_io import APP_DATA, DATA_OUT, DEFAULT_DATASET, TUNNEL_LENGTH_M, require_dataset

PROTO_DATA = APP_DATA
MIN_TRAVERSAL_OBS = 5      # traversals offered in the time selector (single home-station clips are kept as data)
# Nearest managed hives, as published in the AGRICAM paper (arXiv:2608.29237, Sec. 2.2): 55 m from Row A and
# 120 m from Row B. Context only (one value per row); no station-level hive distances are exported.
PUBLISHED_HIVE_M = {"A": 55, "B": 120}
TUNNEL_DAYS = [("A", "2025-07-29"), ("A", "2025-07-30"), ("B", "2025-07-29"), ("B", "2025-07-30")]


def thin_idx(n: int, step: int = 2) -> list[int]:
    """Indices kept when thinning a sequence of length n: every step-th item plus the last one."""
    idx = list(range(0, n, step))
    if n and idx[-1] != n - 1:
        idx.append(n - 1)
    return idx


def thin_frames(frames: np.ndarray, step: int = 2) -> list[int]:
    return [int(frames[i]) for i in thin_idx(len(frames), step)]


def thin(points: np.ndarray, step: int = 2) -> list[int]:
    return [int(round(v)) for i in thin_idx(len(points), step) for v in points[i]]


def main(dataset: Path, tunnel: str, date: str) -> None:
    dataset = require_dataset(dataset)
    obs = pd.read_csv(DATA_OUT / "pollination_observations.csv", parse_dates=["t_start"])
    obs = obs[(obs["tunnel"] == tunnel) & (obs["date"] == date) & obs["in_monitoring_window"]].sort_values("t_start")
    ids = set(obs["obs_id"])
    trv = pd.read_csv(DATA_OUT / "traversals.csv", parse_dates=["t_first", "t_last"])
    ev = pd.read_csv(DATA_OUT / "visit_events.csv")
    ev = ev[ev["obs_id"].isin(ids)]
    fd = pd.read_csv(dataset / "tables" / "flower_detections.csv")
    fd = fd[fd["video_id"].isin(ids)]
    it = pd.read_csv(dataset / "tables" / "insect_tracks.csv", usecols=["video_id", "track_id", "nframe", "sx", "sy"])
    it = it[it["video_id"].isin(ids)].sort_values(["video_id", "track_id", "nframe"])

    fd_by = {k: g for k, g in fd.groupby("video_id")}
    it_by = {k: g for k, g in it.groupby("video_id")}
    ev_by = {k: g for k, g in ev.groupby("obs_id")}

    records = []
    for _, o in obs.iterrows():
        f = fd_by.get(o["obs_id"], pd.DataFrame(columns=fd.columns)).sort_values("flower_num")
        flower_index = {int(n): i for i, n in enumerate(f["flower_num"])}
        e = ev_by.get(o["obs_id"], pd.DataFrame(columns=ev.columns))
        tracks = []
        for tid, g in it_by.get(o["obs_id"], pd.DataFrame(columns=it.columns)).groupby("track_id"):
            g = g.dropna(subset=["sx", "sy"])
            pts = g[["sx", "sy"]].to_numpy(float)
            visits = []
            for _, v in e[e["track_id"] == tid].sort_values("frame_start").iterrows():
                seg = g[(g["nframe"] >= v["frame_start"]) & (g["nframe"] <= v["frame_end"])][["sx", "sy"]].to_numpy(float)
                visits.append({"flower": flower_index.get(int(v["flower_num"])), "p": thin(seg),
                               "f0": int(v["frame_start"]), "f1": int(v["frame_end"])})
            tracks.append({"p": thin(pts), "f": thin_frames(g["nframe"].to_numpy()), "visits": visits})
        records.append({
            "id": o["obs_id"], "station": int(o["station"]), "x": round(float(o["position_m"]), 1),
            "t": o["t_start"].strftime("%Y-%m-%dT%H:%M:%S"), "trav": o["traversal_id"],
            "hasFlowers": bool(o["has_flower_data"]), "hasEnv": bool(o["has_env_data"]),
            "nFlowers": None if pd.isna(o["n_flowers"]) else int(o["n_flowers"]),
            "nBees": int(o["n_bee_tracks"]), "nVisits": int(o["n_visits"]),
            "nFlowersVisited": int(o["n_flowers_visited"]), "nBeesVisiting": int(o["n_bees_visiting"]),
            "T": None if pd.isna(o["temp_c_mean"]) else round(float(o["temp_c_mean"]), 1),
            "RH": None if pd.isna(o["rh_pct_mean"]) else round(float(o["rh_pct_mean"]), 0),
            "nEnv": int(o["n_env_readings"]),
            "flowers": [[int(r.cx), int(r.cy), int(r.radius)] for r in f.itertuples()],
            "tracks": tracks,
        })

    counts = obs.groupby("traversal_id").size()
    t_sel = trv[trv["traversal_id"].isin(counts[counts >= MIN_TRAVERSAL_OBS].index)].sort_values("t_first")
    traversals = []
    for _, t in t_sel.iterrows():
        sub = obs[obs["traversal_id"] == t["traversal_id"]]
        traversals.append({"id": t["traversal_id"], "start": sub["t_start"].min().strftime("%Y-%m-%dT%H:%M:%S"),
                           "end": sub["t_start"].max().strftime("%Y-%m-%dT%H:%M:%S"),
                           "direction": t["direction"], "nObs": int(len(sub))})

    stations = (pd.read_csv(DATA_OUT / "pollination_observations.csv")
                .query("tunnel == @tunnel").groupby("station")["position_m"].first())
    # measured robot motion for this tunnel-day (dataset tables/station_timing.csv): median moving speed
    # per direction (dist / movement-only seconds) and the per-stop hold (30 s clip + sensor lead time)
    st = pd.read_csv(dataset / "tables" / "station_timing.csv")
    st = st[st["deploy"] == f"Row_{tunnel}_{date.replace('-', '')}"]
    speed = {d: round(float(g["v"].median()), 3) for d, g in st.groupby("direction")}
    hold_s = float(30 + st["lead"].median())
    xs = [float(x) for x in stations.values]
    span = max(xs) - min(xs)
    out = {
        "meta": {
            "tunnel": tunnel, "date": date, "rowLengthM": TUNNEL_LENGTH_M[tunnel],
            # The recorded stations span less than the documented row length (terminal stations were not
            # recorded); the remainder is split equally between the two ends. Approximate.
            "endOffsetM": round((TUNNEL_LENGTH_M[tunnel] - span) / 2, 2),
            "robotSpeedMs": speed, "robotHoldS": hold_s,
            "robotMotionSource": "tables/station_timing.csv (median moving speed per direction; hold = 30 s clip + sensor lead)",
            # nearest managed hives: the published per-row value (context only, not per station)
            "hive": {"rowDistanceM": PUBLISHED_HIVE_M[tunnel]},
            "hiveSource": "AGRICAM paper (arXiv:2608.29237) Sec. 2.2 (nearest managed hives 55 m from Row A, 120 m from Row B)",
            "source": "AGRICAM Blueberry Pollinator Monitoring Dataset, version 1 (https://doi.org/10.26180/35233936); "
                      "pipeline/build_observations.py",
            "imagePlane": {"width": 1920, "height": 1080, "units": "px",
                           "note": "flowers, trajectories and visits are 2D camera image-plane coordinates"},
            "window": "09:00-17:00 (in-window observations only)",
            "trajectoryThinning": "every second frame (15 points/s; tracks[].f gives each point's frame); "
                                  "visit segments keep first and last frame (f0, f1)",
            "fps": 30,
        },
        "stations": [{"station": int(s), "x": round(float(x), 1)} for s, x in stations.items()],
        "traversals": traversals,
        "observations": records,
    }
    PROTO_DATA.mkdir(parents=True, exist_ok=True)
    path = PROTO_DATA / f"observations_{tunnel}_{date}.json"
    path.write_text(json.dumps(out, separators=(",", ":")))
    print(f"wrote {path} ({path.stat().st_size / 1e3:.0f} kB): {len(records)} observations, "
          f"{len(traversals)} traversals in selector, {len(out['stations'])} stations, "
          f"{sum(r['nVisits'] for r in records)} visits, "
          f"{sum(len(v['p']) > 0 for r in records for tr in r['tracks'] for v in tr['visits'])} visit segments")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    ap.add_argument("--tunnel", default=None, help="export one tunnel (A/B); default: all four tunnel-days")
    ap.add_argument("--date", default=None)
    a = ap.parse_args()
    days = [(a.tunnel, a.date)] if a.tunnel and a.date else TUNNEL_DAYS
    for tunnel, date in days:
        main(a.dataset, tunnel, date)
    # index of the tunnel-day files, used by the prototype's day menu
    index = [{"file": f"data/observations_{t}_{d}.json", "label": f"Tunnel {t} · {int(d[8:])} Jul {d[:4]}"}
             for t, d in TUNNEL_DAYS if (PROTO_DATA / f"observations_{t}_{d}.json").exists()]
    (PROTO_DATA / "datasets.json").write_text(json.dumps(index, indent=1))
