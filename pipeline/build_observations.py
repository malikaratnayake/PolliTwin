"""Build the integrated pollination-observation table from the published AGRICAM dataset.

One pollination observation = one AGRICAM station visit (one ~30 s clip at one monitoring
station). Each observation links its physical location, its observation time and traversal,
the flowers detected in the clip, the honeybee tracks, the flower-visit events, and the
microclimate readings assigned to that clip. Native resolutions are kept: flowers, tracks and
visits stay in image-plane pixels (linked tables), and microclimate stays a robot-sensor
reading. Nothing is interpolated or imputed; missing streams are flagged, not dropped.

Inputs (read-only, from the dataset):
  tables/monitoring_points.csv, tables/video_locations.csv, tables/flower_visits.csv,
  tables/insect_tracks.csv, tables/flower_detections.csv, tables/flower_coverage.csv,
  source/microclimate/Row_{A,B}_microclimate.csv
Outputs (data/):
  pollination_observations.csv   one row per station visit (1,285 rows)
  visit_events.csv               one row per derived flower-visit event (track x flower)
  env_readings_linked.csv        every microclimate reading with the clip it belongs to
  traversals.csv                 one row per robot traversal (monotonic pass along the row)
  build_checks.txt               consistency checks against the dataset's published counts

Usage: python3 pipeline/build_observations.py [--dataset PATH]
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

from agricam_io import (require_dataset, CLIP_SECONDS, DATA_OUT, DEFAULT_DATASET, ENV_ASSIGN_SECONDS,
                        TRAVERSAL_BREAK_MINUTES, assign_readings_to_clips, load_microclimate,
                        load_monitoring_points, visit_events_for_track)


def segment_traversals(mp: pd.DataFrame) -> pd.DataFrame:
    """Split each tunnel-day's clip sequence into traversals: maximal runs in which the station
    number moves monotonically in one direction. A new traversal starts when the direction of
    travel reverses, when the same station is recorded twice in a row (turnaround), or after a
    gap of more than TRAVERSAL_BREAK_MINUTES. 'out' = increasing station number (the dataset's
    station_timing.csv convention)."""
    parts = []
    for (row, date), g in mp.sort_values("t_start").groupby(["row", "date"], sort=False):
        g = g.sort_values("t_start").copy()
        st = g["station"].to_numpy()
        t = g["t_start"].to_numpy()
        trav = np.zeros(len(g), dtype=int)
        cur_dir = 0   # 0 = direction not yet established for the current traversal
        for i in range(1, len(g)):
            step = int(np.sign(st[i] - st[i - 1]))
            gap_min = (t[i] - t[i - 1]) / np.timedelta64(1, "m")
            if gap_min > TRAVERSAL_BREAK_MINUTES or step == 0:
                new, cur_dir = True, 0            # pause or repeated station: next step sets direction
            elif cur_dir != 0 and step != cur_dir:
                new, cur_dir = True, step         # reversal at the end of the row
            else:
                new, cur_dir = False, step
            trav[i] = trav[i - 1] + (1 if new else 0)
        g["traversal_seq"] = trav
        # direction of each traversal from its net station change (single-clip traversals: unknown)
        net = g.groupby("traversal_seq")["station"].agg(lambda s: s.iloc[-1] - s.iloc[0])
        g["traversal_direction"] = g["traversal_seq"].map(
            lambda k: "out" if net[k] > 0 else ("back" if net[k] < 0 else "single"))
        g["traversal_id"] = [f"{row}_{date.replace('-', '')}_T{k:02d}" for k in g["traversal_seq"]]
        parts.append(g)
    return pd.concat(parts)


def main(dataset: Path) -> None:
    dataset = require_dataset(dataset)
    DATA_OUT.mkdir(parents=True, exist_ok=True)
    checks: list[str] = []

    # ---- spatial + temporal frame -------------------------------------------------------
    mp = load_monitoring_points(dataset)
    mp = segment_traversals(mp)
    mp["t_end_nominal"] = mp["t_start"] + pd.to_timedelta(CLIP_SECONDS, unit="s")

    # ---- pollinator layer: honeybee tracks ------------------------------------------------
    fv = pd.read_csv(dataset / "tables" / "flower_visits.csv")
    it = pd.read_csv(dataset / "tables" / "insect_tracks.csv",
                     usecols=["video_id", "track_id", "nframe", "interpolated", "flower_s"])
    it = it.sort_values(["video_id", "track_id", "nframe"])
    per_track_frames = it.groupby(["video_id", "track_id"]).agg(
        n_frames=("nframe", "size"), n_interp=("interpolated", "sum"))

    # ---- interaction layer: flower-visit events (same rule as the dataset) ----------------
    events = []
    for (vid, tid), g in it.groupby(["video_id", "track_id"], sort=False):
        frames = g["nframe"].to_numpy()
        for flower, p0, p1 in visit_events_for_track(g["flower_s"].tolist()):
            events.append((vid, tid, flower, int(frames[p0]), int(frames[p1]), p1 - p0 + 1))
    ev = pd.DataFrame(events, columns=["obs_id", "track_id", "flower_num",
                                       "frame_start", "frame_end", "n_frames"])
    # check: per-track event counts reproduce the published visit_count exactly
    ev_per_track = ev.groupby(["obs_id", "track_id"]).size()
    cmp = fv.set_index(["video_id", "track_id"])["visit_count"]
    mine = ev_per_track.reindex(cmp.index).fillna(0).astype(int)
    n_mismatch = int((mine != cmp).sum())
    checks.append(f"visit events reproduce flower_visits.visit_count for every track: "
                  f"{n_mismatch == 0} (mismatching tracks: {n_mismatch}; total events {len(ev)}, "
                  f"published total {int(cmp.sum())})")

    # attach the visited flower's image-plane position and radius to each event
    fd = pd.read_csv(dataset / "tables" / "flower_detections.csv")
    ev = ev.merge(fd[["video_id", "flower_num", "cx", "cy", "radius"]].rename(columns={"video_id": "obs_id"}),
                  on=["obs_id", "flower_num"], how="left", validate="many_to_one")
    checks.append(f"visit events whose flower is missing from flower_detections: {int(ev['cx'].isna().sum())}")

    # ---- floral layer ------------------------------------------------------------------
    fc = pd.read_csv(dataset / "tables" / "flower_coverage.csv")[["video_id", "flower_number"]]
    n_det = fd.groupby("video_id").size().rename("n_det")
    fcc = fc.set_index("video_id").join(n_det)
    checks.append(f"flower_coverage.flower_number equals flower_detections count per clip: "
                  f"{bool((fcc['flower_number'] == fcc['n_det']).all())} ({len(fcc)} clips with flower data)")

    # ---- environmental layer -----------------------------------------------------------
    mc = load_microclimate(dataset)
    mc["obs_id"] = assign_readings_to_clips(mc, mp)
    st_of = mp.set_index("video_id")["station"]
    linked = mc[mc["obs_id"].notna()].copy()
    linked["dt_s"] = (linked["t"] - linked["obs_id"].map(mp.set_index("video_id")["t_start"])).dt.total_seconds()
    agree = (linked["station"].astype(float) == linked["obs_id"].map(st_of).astype(float))
    checks.append(f"reading->clip assignment agrees with the dataset's station column: "
                  f"{int(agree.sum())}/{len(linked)} linked readings; "
                  f"{int(mc['obs_id'].isna().sum())} readings belong to no clip (between stops)")
    checks.append("seconds after clip start of linked readings: "
                  + ", ".join(f"{q}: {linked['dt_s'].quantile(q):.0f}" for q in (0, 0.25, 0.5, 0.75, 1)))
    env = linked.groupby("obs_id").agg(n_env_readings=("Temperature", "size"),
                                       temp_c_mean=("Temperature", "mean"),
                                       rh_pct_mean=("Humidity", "mean"),
                                       env_dt_first_s=("dt_s", "min"),
                                       env_dt_last_s=("dt_s", "max"))
    linked_out = linked[["obs_id", "row", "Date", "Time", "dt_s", "station", "Temperature", "Humidity"]]
    linked_out.to_csv(DATA_OUT / "env_readings_linked.csv", index=False)

    # ---- assemble one row per pollination observation ------------------------------------
    tr = fv.groupby("video_id").agg(n_bee_tracks=("track_id", "size"))
    tr = tr.join(per_track_frames.groupby("video_id").agg(bee_track_frames=("n_frames", "sum"),
                                                         bee_frames_interpolated=("n_interp", "sum")))
    inter = ev.groupby("obs_id").agg(n_visits=("flower_num", "size"),
                                     n_flowers_visited=("flower_num", "nunique"),
                                     n_bees_visiting=("track_id", "nunique"))

    obs = mp.rename(columns={"video_id": "obs_id", "row": "tunnel", "distance_from_end_m": "position_m"})
    obs = obs.set_index("obs_id")
    obs = obs.join(fc.set_index("video_id")["flower_number"].rename("n_flowers"))
    obs = obs.join(tr).join(inter).join(env)
    obs["has_flower_data"] = obs["n_flowers"].notna()
    for c in ["n_bee_tracks", "bee_track_frames", "bee_frames_interpolated",
              "n_visits", "n_flowers_visited", "n_bees_visiting", "n_env_readings"]:
        obs[c] = obs[c].fillna(0).astype(int)          # zero = observed absence (clip exists)
    obs["has_env_data"] = obs["n_env_readings"] > 0
    obs["bee_status"] = np.where(obs["n_bee_tracks"] > 0, "observed_present", "observed_zero")

    cols = ["tunnel", "date", "station", "position_m", "t_start", "t_end_nominal",
            "in_monitoring_window", "time_block", "traversal_id", "traversal_direction",
            "has_flower_data", "n_flowers",
            "n_bee_tracks", "bee_status", "bee_track_frames", "bee_frames_interpolated",
            "n_visits", "n_flowers_visited", "n_bees_visiting",
            "has_env_data", "n_env_readings", "temp_c_mean", "rh_pct_mean", "env_dt_first_s", "env_dt_last_s"]
    obs = obs[cols].sort_values(["tunnel", "t_start"])
    obs.to_csv(DATA_OUT / "pollination_observations.csv", float_format="%.3f")
    ev.to_csv(DATA_OUT / "visit_events.csv", index=False)

    trv = (obs.reset_index().groupby("traversal_id")
           .agg(tunnel=("tunnel", "first"), date=("date", "first"), direction=("traversal_direction", "first"),
                t_first=("t_start", "min"), t_last=("t_start", "max"), n_obs=("station", "size"),
                station_first=("station", "first"), station_last=("station", "last"),
                position_first_m=("position_m", "first"), position_last_m=("position_m", "last")))
    trv["duration_min"] = (trv["t_last"] - trv["t_first"]).dt.total_seconds() / 60
    trv.to_csv(DATA_OUT / "traversals.csv", float_format="%.2f")

    # ---- summary checks ---------------------------------------------------------------
    w = obs[obs["in_monitoring_window"]]
    checks.append(f"observations: {len(obs)} total, {len(w)} inside 09:00-17:00")
    checks.append(f"in-window bee tracks {int(w['n_bee_tracks'].sum())} (published 1,966); "
                  f"in-window visits {int(w['n_visits'].sum())} (published 1,013)")
    checks.append(f"in-window observations with zero bee tracks (observed absence): {int((w['n_bee_tracks'] == 0).sum())}")
    checks.append(f"in-window observations without flower data: {int((~w['has_flower_data']).sum())}; "
                  f"without linked microclimate: {int((~w['has_env_data']).sum())}")
    checks.append("linked microclimate readings per in-window observation: "
                  + str(w["n_env_readings"].value_counts().sort_index().to_dict()))
    frac_interp = w["bee_frames_interpolated"].sum() / max(w["bee_track_frames"].sum(), 1)
    checks.append(f"share of in-window track frames that are interpolated (no detection): {frac_interp:.3f}")
    checks.append("traversals per tunnel-day (all clips): "
                  + str(trv.groupby(["tunnel", "date"]).size().to_dict()))
    full = trv[trv["n_obs"] >= 30]
    checks.append(f"traversals with >= 30 stations: {len(full)}; median duration "
                  f"{full['duration_min'].median():.1f} min (range {full['duration_min'].min():.1f}-"
                  f"{full['duration_min'].max():.1f})")
    (DATA_OUT / "build_checks.txt").write_text("\n".join(checks) + "\n")
    print("\n".join(checks))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    main(ap.parse_args().dataset)
