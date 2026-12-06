#!/usr/bin/env python3
"""Export the station coordinates used by the prototype, in relative (site-local) form.

Reads only committed files: the prototype data (app/data/observations_*.json), the site layout
(app/data/site_layout.json, derived from published distances by pipeline/site_layout.py) and
src/config.js. It does not read the AGRICAM dataset, and no geographic (latitude/longitude)
coordinate exists in its inputs or outputs.

Output: data/station_coordinates_relative.csv, one row per monitoring station per tunnel-day.

Coordinate frames (the prototype's own; nothing is anchored to a position on Earth):
  along_row_m             metres along the monitored row from its northernmost station (the app's x)
  site_x_m, site_y_m,     the shared scene of all 25 tunnels: x along the rows from the north-end line
  site_z_m                (Row A's north-end marker = 0), y up, z across the rows towards increasing
                          crop-row numbers

Measured, derived and schematic:
  along_row_m, dist_from_north_end_m   measured (published distance_from_north_end_m, 0.1 m)
  dist_to_south_end_m                  approximate: the south end is not documented; the drawn tunnel
                                       ends 2 m past the southernmost station
  row_hive_distance_m                  published, one value per row (AGRICAM manuscript Sec. 2.2: 55 m Row
                                       A, 120 m Row B); it is not a per-station distance
  tunnel_number, crop_row              site facts (grower/authors): Row A = crop row 48 in tunnel 16,
                                       Row B = crop row 24 in tunnel 8
  site_x_m, site_z_m                   derived: the rows' relative placement comes from the published
                                       station-to-hive distances (pipeline/site_layout.py)
  site_y_m                             schematic track height (src/config.js); site_z_m includes the
                                       schematic track offset beside the row
"""
import csv
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROTO = HERE.parent / "app"
OUT = HERE.parent / "data" / "station_coordinates_relative.csv"

COLUMNS = ["tunnel", "date", "station", "tunnel_number", "crop_row", "along_row_m", "dist_from_north_end_m",
           "dist_to_south_end_m", "nearest_end", "nearest_end_m", "row_hive_distance_m",
           "site_x_m", "site_y_m", "site_z_m"]


def config_value(name: str) -> float:
    text = (PROTO / "src" / "config.js").read_text()
    m = re.search(rf"\b{name}:\s*(-?[0-9.]+)", text)
    if not m:
        raise SystemExit(f"{name} not found in config.js")
    return float(m.group(1))


def main() -> None:
    track_y, track_off = config_value("trackY"), config_value("trackOffset")
    site = json.loads((PROTO / "data" / "site_layout.json").read_text())
    pitch = site["rowPitchM"]
    rows = []
    for f in sorted((PROTO / "data").glob("observations_*.json")):
        d = json.loads(f.read_text())
        meta, stations = d["meta"], d["stations"]
        mon = site["monitored"][meta["tunnel"]]
        north, south = mon["northEndToNorthmostStationM"], mon["southEndX"] - mon["northEnd"]["x"]
        row_z = mon["northEnd"]["z"]          # = rowZ(crop row) in src/config.js
        assert abs(row_z - (site["monitored"]["A"]["northEnd"]["z"]
                            + (mon["cropRow"] - site["monitored"]["A"]["cropRow"]) * pitch)) < 0.01
        for s in sorted(stations, key=lambda s: s["x"]):
            from_north = s["x"] + north            # same rule as stationDistances() in src/state.js
            to_south = south - from_north
            rows.append({
                "tunnel": meta["tunnel"], "date": meta["date"], "station": s["station"],
                "tunnel_number": mon["tunnel"], "crop_row": mon["cropRow"],
                "along_row_m": round(s["x"], 1),
                "dist_from_north_end_m": round(from_north, 1), "dist_to_south_end_m": round(to_south, 1),
                "nearest_end": "north" if from_north <= to_south else "south",
                "nearest_end_m": round(min(from_north, to_south), 1),
                "row_hive_distance_m": meta["hive"]["rowDistanceM"],
                "site_x_m": round(mon["northEnd"]["x"] + from_north, 2), "site_y_m": track_y,
                "site_z_m": round(row_z + track_off, 2),
            })
    with OUT.open("w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {OUT} ({len(rows)} rows)")


if __name__ == "__main__":
    main()
