"""Derive the site layout (all 25 polytunnels, both monitored rows) from published data only.

Writes app/data/site_layout.json, which the app uses to place Tunnel A and Tunnel B, and the 23
unmonitored tunnels, in one shared scene.

Inputs
------
AGRICAM Blueberry Pollinator Monitoring Dataset (version 1, https://doi.org/10.26180/35233936),
tables/station_positions.csv:
  - distance_from_north_end_m: station position along its row, metres from the surveyed north-end
    marker of that row (dataset README, Locations; coordinates withheld by the dataset authors);
  - distance_to_hives_m: straight-line distance from the hive group to each station.
Dataset README: the hives are one group outside the polytunnels, WEST of the rows and nearer their
north ends.

Site facts (from the grower; not in the published dataset):
  - the block has 25 polytunnels with 3 crop rows each; rows are numbered from 1, so tunnel k holds
    rows 3k-2, 3k-1 and 3k;
  - Row B is crop row 24 (tunnel 8) and Row A is crop row 48 (tunnel 16);
  - the north ends of the tunnels lie on one straight line.

Method
------
1. Hive fit. With stations on a straight row axis, d_i^2 = (s_i - a)^2 + p^2, where s_i is the
   along-row distance from the north end, a the hive's along-row offset and p its perpendicular
   offset. This is linear in (a, a^2 + p^2) and is solved by least squares for each row separately.
   The README puts the hives west of both rows, which fixes the side.
2. Relative placement. One hive point shared by both rows gives Row B's north-end marker relative to
   Row A's: across the rows (perpendicular) and along them (the north-end line is not exactly square
   to the rows).
3. All other rows. Row pitch = perpendicular offset / (48 - 24). Each row's north end is found by
   linear interpolation/extrapolation along the line through the A and B north ends (the north-end
   line). The south end is not documented: it is drawn 2 m past each monitored row's southernmost
   station and interpolated/extrapolated along a second straight line for the other rows (schematic).

Frame: tunnel-aligned site metres, independent of the compass bearing. x = along the rows, from the
north-end line towards the south end (Row A's north-end marker is x = 0); z = across the rows,
positive towards increasing row numbers (the side of the hives). The README's "bearing about 322
degrees" only orients the north arrow. No geographic coordinates are read or written.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

from agricam_io import APP_DATA, DEFAULT_DATASET, TUNNEL_LENGTH_M, require_dataset

N_TUNNELS = 25                       # site facts (grower)
ROWS_PER_TUNNEL = 3
CROP_ROW = {"A": 48, "B": 24}        # monitored rows: Row A = crop row 48 (tunnel 16), Row B = row 24 (tunnel 8)
ROW_BEARING_DEG = 322.0              # dataset README: rows run at a bearing of about 322 degrees (NW-SE)
SOUTH_MARGIN_M = 2.0                 # schematic: tunnel drawn this far past the southernmost station


def fit_hive(s: np.ndarray, d: np.ndarray) -> dict:
    A = np.c_[-2 * s, np.ones_like(s)]
    (a, c), *_ = np.linalg.lstsq(A, d ** 2 - s ** 2, rcond=None)
    p = math.sqrt(max(c - a * a, 0.0))
    resid = d - np.sqrt((s - a) ** 2 + p * p)
    return {"alongM": float(a), "acrossM": float(p), "rmseM": float(np.sqrt((resid ** 2).mean())),
            "maxAbsResidM": float(np.abs(resid).max()), "n": int(len(s))}


def build(dataset: Path) -> dict:
    path = dataset / "tables" / "station_positions.csv"
    sp = pd.read_csv(path)
    fits, rows = {}, {}
    for tunnel, g in sp.groupby("row"):
        s = g.distance_from_north_end_m.to_numpy(float)
        fits[tunnel] = fit_hive(s, g.distance_to_hives_m.to_numpy(float))
        rows[tunnel] = {"northmostStationM": float(s.min()), "southmostStationM": float(s.max())}

    # Row A's north end is the origin; the hive lies at (+aA along, +pA across, towards the hive side).
    # Row B's north end = hive - (aB along, pB across). Increasing z = increasing row number = hive side.
    fa, fb = fits["A"], fits["B"]
    hive = {"x": fa["alongM"], "z": fa["acrossM"]}
    north = {"A": {"x": 0.0, "z": 0.0},
             "B": {"x": hive["x"] - fb["alongM"], "z": hive["z"] - fb["acrossM"]}}
    rows_apart = CROP_ROW["A"] - CROP_ROW["B"]
    pitch = (north["A"]["z"] - north["B"]["z"]) / rows_apart
    north_slope = (north["A"]["x"] - north["B"]["x"]) / rows_apart          # x change per crop row
    south = {t: north[t]["x"] + rows[t]["southmostStationM"] + SOUTH_MARGIN_M for t in "AB"}
    south_slope = (south["A"] - south["B"]) / rows_apart

    monitored = {}
    for t in "AB":
        r = CROP_ROW[t]
        monitored[t] = {
            "cropRow": r, "tunnel": math.ceil(r / ROWS_PER_TUNNEL),
            "positionInTunnel": (r - 1) % ROWS_PER_TUNNEL + 1,
            "northEnd": {"x": round(north[t]["x"], 3), "z": round(north[t]["z"], 3)},
            "northEndToNorthmostStationM": rows[t]["northmostStationM"],
            "northEndToSouthmostStationM": rows[t]["southmostStationM"],
            "southEndX": round(south[t], 3),
            "documentedRowLengthM": TUNNEL_LENGTH_M[t],
        }

    return {
        "version": 1,
        "generatedBy": "pipeline/site_layout.py",
        "inputs": {"tables/station_positions.csv": hashlib.sha256(path.read_bytes()).hexdigest()},
        "frame": ("tunnel-aligned site metres: x along the rows from the north-end line (Row A north-end "
                  "marker = 0) towards the south end; z across the rows, positive towards increasing crop-row "
                  "numbers (the hive side); y up, flat ground (schematic)"),
        "site": {
            "nTunnels": N_TUNNELS, "rowsPerTunnel": ROWS_PER_TUNNEL,
            "rowNumbering": "rows numbered from 1; tunnel k holds rows 3k-2, 3k-1, 3k; numbers increase along +z",
            "source": "site facts from the grower; not part of the published dataset",
        },
        "rowPitchM": round(pitch, 4),
        "tunnelPitchM": round(pitch * ROWS_PER_TUNNEL, 4),
        "northEndLine": {"x0": 0.0, "slopeXPerRow": round(north_slope, 5), "refRow": CROP_ROW["A"],
                         "provenance": "derived",
                         "method": "straight line through the Row A and Row B north-end markers, interpolated/"
                                   "extrapolated by crop-row number"},
        "southEndLine": {"x0": round(south["A"], 3), "slopeXPerRow": round(south_slope, 5), "refRow": CROP_ROW["A"],
                         "provenance": "schematic",
                         "method": f"south end not documented: {SOUTH_MARGIN_M:.0f} m past each monitored row's "
                                   "southernmost station, then the same straight-line interpolation/extrapolation",
                         "note": "the AGRICAM paper's row lengths (~90 m A, ~81 m B) are shorter than the southernmost "
                                 "stations' published distances from the north end (93.5 m, 85.6 m)"},
        "monitored": monitored,
        "hive": {"x": round(hive["x"], 2), "z": round(hive["z"], 2), "provenance": "derived",
                 "method": "least-squares trilateration of the published station-to-hive distances, per row; "
                           "side from the dataset README (hives west of the rows)",
                 "fit": {t: {k: round(v, 3) if isinstance(v, float) else v for k, v in f.items()}
                         for t, f in fits.items()},
                 "note": "one point for the hive group; context only, not where observed bees came from"},
        "orientation": {"rowBearingDeg": ROW_BEARING_DEG, "alongBearingDeg": ROW_BEARING_DEG - 180.0,
                        "status": "approximate (dataset README: 'about 322 degrees')",
                        "note": "used only for the north arrow; the layout does not depend on it"},
        "assumptions": ["rows are straight and parallel", "uniform row pitch across all 25 tunnels",
                        "north ends of all tunnels on one straight line (site fact)",
                        "the hive group is one point", "flat ground"],
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    args = ap.parse_args(argv)
    m = build(require_dataset(args.dataset))
    out = APP_DATA / "site_layout.json"
    out.write_text(json.dumps(m, indent=1, ensure_ascii=False) + "\n")
    b = m["monitored"]["B"]["northEnd"]
    print(f"row pitch {m['rowPitchM']} m, tunnel pitch {m['tunnelPitchM']} m; Row B north end x={b['x']} z={b['z']}; "
          f"hive x={m['hive']['x']} z={m['hive']['z']} (RMSE A {m['hive']['fit']['A']['rmseM']} m, "
          f"B {m['hive']['fit']['B']['rmseM']} m)")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
