"""Unit tests for the pipeline rules, on small synthetic inputs (no dataset needed)."""
import math

import pandas as pd

from agricam_io import ENV_ASSIGN_SECONDS, VISIT_MAX_MERGE_GAP, VISIT_MIN_FRAMES, assign_readings_to_clips, visit_events_for_track
from build_observations import segment_traversals
from export_prototype_data import thin, thin_frames, thin_idx


# ---------------------------------------------------------------- visit rule (dataset's count_flower_visits)
def test_visit_rule_constants_match_dataset():
    assert (VISIT_MIN_FRAMES, VISIT_MAX_MERGE_GAP, ENV_ASSIGN_SECONDS) == (20, 4, 60)


def test_visit_needs_min_frames():
    assert visit_events_for_track([3] * 20) == [(3, 0, 19)]
    assert visit_events_for_track([3] * 19) == []


def test_visit_merges_short_gaps_only():
    merged = [3] * 12 + [None] * 4 + [3] * 12          # gap of 4 frames: one 28-frame visit
    assert visit_events_for_track(merged) == [(3, 0, 27)]
    split = [3] * 12 + [None] * 5 + [3] * 12           # gap of 5: two 12-frame runs, both too short
    assert visit_events_for_track(split) == []


def test_visit_missing_values_and_float_ids():
    seq = ["3.0"] * 10 + [float("nan"), ""] + [3.0] * 10
    assert visit_events_for_track(seq) == [(3, 0, 21)]


def test_visits_to_several_flowers_sorted_by_start():
    seq = [None] * 5 + [7] * 20 + [2] * 25
    assert visit_events_for_track(seq) == [(7, 5, 24), (2, 25, 49)]


# ---------------------------------------------------------------- traversal segmentation
def _clips(stations, minutes, row="B", date="2025-07-30"):
    t0 = pd.Timestamp(f"{date} 09:00:00")
    return pd.DataFrame({"row": row, "date": date, "station": stations,
                         "t_start": [t0 + pd.Timedelta(minutes=m) for m in minutes]})


def test_traversals_split_at_turnaround():
    st = [1, 2, 3, 4, 5, 5, 4, 3, 2, 1]
    out = segment_traversals(_clips(st, range(len(st)))).sort_values("t_start")
    assert out["traversal_id"].tolist() == ["B_20250730_T00"] * 5 + ["B_20250730_T01"] * 5
    assert out["traversal_direction"].tolist() == ["out"] * 5 + ["back"] * 5


def test_traversals_split_at_long_gap():
    out = segment_traversals(_clips([1, 2, 3, 4], [0, 1, 12, 13])).sort_values("t_start")
    assert out["traversal_seq"].tolist() == [0, 0, 1, 1]


def test_single_clip_traversal_has_no_direction():
    out = segment_traversals(_clips([3], [0]))
    assert out["traversal_direction"].tolist() == ["single"]


# ---------------------------------------------------------------- reading -> clip assignment
def test_readings_assigned_to_latest_clip_within_window():
    t0 = pd.Timestamp("2025-07-30 09:00:00")
    mp = pd.DataFrame({"row": ["B", "B", "A"], "video_id": ["b1", "b2", "a1"],
                       "t_start": [t0, t0 + pd.Timedelta(seconds=120), t0 + pd.Timedelta(seconds=10)]})
    sec = lambda s: t0 + pd.Timedelta(seconds=s)
    mc = pd.DataFrame({"row": ["B", "B", "B", "B", "B", "A"],
                       "t": [sec(-1), sec(30), sec(61), sec(125), pd.NaT, sec(20)]})
    got = assign_readings_to_clips(mc, mp).tolist()
    assert math.isnan(got[0])            # before any clip
    assert got[1] == "b1"                # within 60 s of b1
    assert math.isnan(got[2])            # 61 s after b1: between stops
    assert got[3] == "b2"
    assert math.isnan(got[4])            # unparseable time
    assert got[5] == "a1"                # rows are kept apart


# ---------------------------------------------------------------- trajectory thinning (15 points/s)
def test_thinning_keeps_every_second_point_and_the_last():
    assert thin_idx(0) == []
    assert thin_idx(5) == [0, 2, 4]
    assert thin_idx(6) == [0, 2, 4, 5]
    assert thin_frames([10, 11, 12, 13]) == [10, 12, 13]
    assert thin([[0.4, 1.6], [2, 3], [4.5, 5.5]]) == [0, 2, 4, 6]


# ---------------------------------------------------------------- site layout (hive trilateration)
def test_fit_hive_recovers_a_synthetic_hive():
    import numpy as np
    from site_layout import fit_hive
    s = np.linspace(8.0, 90.0, 40)                     # along-row distances from the north end
    a, p = -9.8, 50.4                                  # hive: 9.8 m beyond the north end, 50.4 m to the side
    d = np.sqrt((s - a) ** 2 + p ** 2)
    f = fit_hive(s, d)
    assert abs(f["alongM"] - a) < 1e-6 and abs(f["acrossM"] - p) < 1e-6 and f["rmseM"] < 1e-6
    f = fit_hive(s, np.round(d, 1))                    # published distances are rounded to 0.1 m
    assert abs(f["alongM"] - a) < 0.5 and abs(f["acrossM"] - p) < 0.5 and f["rmseM"] < 0.05
