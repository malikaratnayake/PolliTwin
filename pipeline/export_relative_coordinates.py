#!/usr/bin/env python3
"""Export the station coordinates used by the prototype, in relative (tunnel-local) form.

Reads only the committed prototype data (app/data/observations_*.json) and src/config.js. It does
not read the AGRICAM dataset, and no geographic (latitude/longitude) coordinate exists in its inputs
or outputs.

Output: data/station_coordinates_relative.csv, one row per monitoring station per tunnel-day.

Coordinate frame (the prototype's own):
  x  metres along the monitored row, measured from the row's reference ("0 m") end station
     (published dataset column distance_from_end_m)
  y  up; z across the tunnel, +z towards the AGRICAM side
  The origin is the 0 m end station of each row. Nothing is anchored to a position on Earth.

Measured vs schematic:
  along_row_m           measured (published, 0.1 m resolution)
  dist_to_*_end_m       approximate: the unrecorded margin beyond the end stations is split equally
                        between the two ends (meta.endOffsetM)
  row_hive_distance_m   published, one value per row (AGRICAM manuscript Sec. 2.2: 55 m Row A, 120 m
                        Row B); it is not a per-station distance
  scene_y_m, scene_z_m  schematic track height and track offset (src/config.js)
"""
import csv
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROTO = HERE.parent / "app"
OUT = HERE.parent / "data" / "station_coordinates_relative.csv"

COLUMNS = ["tunnel", "date", "station", "along_row_m", "dist_to_0m_end_m", "dist_to_far_end_m",
           "nearest_end", "nearest_end_m", "row_length_m", "row_hive_distance_m",
           "scene_x_m", "scene_y_m", "scene_z_m"]


def config_value(name: str) -> float:
    text = (PROTO / "src" / "config.js").read_text()
    m = re.search(rf"\b{name}:\s*(-?[0-9.]+)", text)
    if not m:
        raise SystemExit(f"{name} not found in config.js")
    return float(m.group(1))


def main() -> None:
    track_y, track_z = config_value("trackY"), config_value("trackZ")
    rows = []
    for f in sorted((PROTO / "data").glob("observations_*.json")):
        d = json.loads(f.read_text())
        meta, stations = d["meta"], d["stations"]
        xs = [s["x"] for s in stations]
        x_min, x_max, off = min(xs), max(xs), meta["endOffsetM"]
        for s in sorted(stations, key=lambda s: s["x"]):
            to_start = s["x"] - x_min + off          # same rule as stationDistances() in src/state.js
            to_end = x_max - s["x"] + off
            rows.append({
                "tunnel": meta["tunnel"], "date": meta["date"], "station": s["station"],
                "along_row_m": round(s["x"], 1),
                "dist_to_0m_end_m": round(to_start, 1), "dist_to_far_end_m": round(to_end, 1),
                "nearest_end": "0m_end" if to_start <= to_end else "far_end",
                "nearest_end_m": round(min(to_start, to_end), 1),
                "row_length_m": meta["rowLengthM"],
                "row_hive_distance_m": meta["hive"]["rowDistanceM"],
                "scene_x_m": round(s["x"], 1), "scene_y_m": track_y, "scene_z_m": track_z,
            })
    with OUT.open("w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {OUT} ({len(rows)} rows)")


if __name__ == "__main__":
    main()
