"""Checks on the files this repository publishes (data/ and app/data/).

Privacy: only relative, tunnel-local coordinates may be released. No field may name a geographic
coordinate system, and hive context must be the published per-row distance (55 m Row A, 120 m Row B),
never a per-station value. Consistency: the prototype JSON matches the derived tables it was exported
from, and data/station_coordinates_relative.csv is reproducible from the committed files.
"""
import csv
import json
import re
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
APP_DATA = REPO / "app" / "data"
DATA = REPO / "data"
OBS_FILES = sorted(APP_DATA.glob("observations_*.json"))
CSV_FILES = sorted(DATA.glob("*.csv"))

GEO_TOKENS = {"lat", "latitude", "lon", "lng", "longitude", "gps", "gnss", "easting", "northing",
              "utm", "wgs84", "epsg", "geo", "geom", "geojson"}
PUBLISHED_HIVE_M = {"A": 55, "B": 120}


def tokens(name: str) -> set[str]:
    """'rowDistanceM' -> {'row', 'distance', 'm'}; 'dist_to_0m_end_m' -> {'dist', 'to', '0m', 'end', 'm'}."""
    spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", name)
    return {t.lower() for t in re.split(r"[^A-Za-z0-9]+", spaced) if t}


def all_keys(node):
    if isinstance(node, dict):
        for k, v in node.items():
            yield k
            yield from all_keys(v)
    elif isinstance(node, list):
        for v in node:
            yield from all_keys(v)


@pytest.fixture(scope="module", params=OBS_FILES, ids=lambda p: p.stem)
def obs_json(request):
    return json.loads(request.param.read_text())


def test_four_tunnel_days_published():
    assert [p.name for p in OBS_FILES] == [f"observations_{t}_{d}.json" for t in "AB"
                                           for d in ("2025-07-29", "2025-07-30")]
    listed = json.loads((APP_DATA / "datasets.json").read_text())
    assert sorted(d["file"] for d in listed) == sorted(f"data/{p.name}" for p in OBS_FILES)


def test_tokeniser():
    assert "lat" in tokens("stationLat") and "gps" in tokens("gps_x")
    assert not tokens("along_row_m") & GEO_TOKENS and not tokens("hiveSource") & GEO_TOKENS


# ---------------------------------------------------------------- privacy
def test_json_has_no_geographic_fields(obs_json):
    bad = {k for k in all_keys(obs_json) if tokens(k) & GEO_TOKENS}
    assert not bad, f"geographic field names in released JSON: {bad}"


@pytest.mark.parametrize("path", CSV_FILES, ids=lambda p: p.name)
def test_csv_has_no_geographic_columns(path):
    header = next(csv.reader(path.open()))
    bad = [c for c in header if tokens(c) & GEO_TOKENS]
    assert not bad, f"geographic columns in {path.name}: {bad}"


def test_hive_distance_is_published_per_row_value(obs_json):
    meta = obs_json["meta"]
    assert meta["hive"] == {"rowDistanceM": PUBLISHED_HIVE_M[meta["tunnel"]]}
    assert not any("hive" in k.lower() for s in obs_json["stations"] for k in s), "no per-station hive data"
    assert not any("hive" in k.lower() for o in obs_json["observations"] for k in o)


def test_relative_coordinates_csv_hive_values():
    rows = list(csv.DictReader((DATA / "station_coordinates_relative.csv").open()))
    assert {(r["tunnel"], int(r["row_hive_distance_m"])) for r in rows} == set(PUBLISHED_HIVE_M.items())


# ---------------------------------------------------------------- schema and consistency
META_KEYS = {"tunnel", "date", "rowLengthM", "endOffsetM", "robotSpeedMs", "robotHoldS", "hive", "fps", "imagePlane"}
OBS_KEYS = {"id", "station", "x", "t", "trav", "hasFlowers", "hasEnv", "nFlowers", "nBees", "nVisits",
            "nFlowersVisited", "nBeesVisiting", "T", "RH", "nEnv", "flowers", "tracks"}


def test_json_schema(obs_json):
    assert META_KEYS <= set(obs_json["meta"])
    stations = {s["station"]: s["x"] for s in obs_json["stations"]}
    travs = {t["id"] for t in obs_json["traversals"]}
    w, h = obs_json["meta"]["imagePlane"]["width"], obs_json["meta"]["imagePlane"]["height"]
    for o in obs_json["observations"]:
        assert set(o) == OBS_KEYS, o["id"]
        assert o["x"] == stations[o["station"]], "observation sits at its station's position"
        assert (o["T"] is None) == (not o["hasEnv"]) and (o["nFlowers"] is None) == (not o["hasFlowers"])
        assert o["nVisits"] == sum(len(tr["visits"]) for tr in o["tracks"])
        assert o["nBees"] == len(o["tracks"])
        for tr in o["tracks"]:
            assert len(tr["p"]) == 2 * len(tr["f"]), "one frame number per thinned point"
            assert all(-w <= v <= 2 * w for v in tr["p"][0::2]) and all(-h <= v <= 2 * h for v in tr["p"][1::2])
    selectable = {o["trav"] for o in obs_json["observations"]}
    assert travs <= selectable


def test_json_matches_observation_table(obs_json):
    meta = obs_json["meta"]
    table = {r["obs_id"]: r for r in csv.DictReader((DATA / "pollination_observations.csv").open())}
    for o in obs_json["observations"]:
        r = table[o["id"]]
        assert (r["tunnel"], r["date"], int(r["station"])) == (meta["tunnel"], meta["date"], o["station"])
        assert (int(r["n_visits"]), int(r["n_bee_tracks"]), r["traversal_id"]) == (o["nVisits"], o["nBees"], o["trav"])
        assert abs(float(r["position_m"]) - o["x"]) < 0.051


def test_relative_coordinates_reproducible(tmp_path, monkeypatch):
    import export_relative_coordinates as erc
    monkeypatch.setattr(erc, "OUT", tmp_path / "out.csv")
    erc.main()
    assert (tmp_path / "out.csv").read_bytes() == (DATA / "station_coordinates_relative.csv").read_bytes()


# ---------------------------------------------------------------- site layout (both tunnels in one scene)
SITE_LAYOUT = APP_DATA / "site_layout.json"


def test_site_layout_has_no_geographic_fields():
    layout = json.loads(SITE_LAYOUT.read_text())
    bad = {k for k in all_keys(layout) if tokens(k) & GEO_TOKENS}
    assert not bad, f"geographic field names in site_layout.json: {bad}"
    assert not any("station" in k.lower() and "hive" in k.lower() for k in all_keys(layout)), "no per-station hive data"


def test_site_layout_monitored_rows():
    layout = json.loads(SITE_LAYOUT.read_text())
    a, b = layout["monitored"]["A"], layout["monitored"]["B"]
    assert (layout["site"]["nTunnels"], layout["site"]["rowsPerTunnel"]) == (25, 3)
    assert (a["cropRow"], a["tunnel"], b["cropRow"], b["tunnel"]) == (48, 16, 24, 8)
    assert a["northEnd"] == {"x": 0.0, "z": 0.0}, "Row A's north-end marker is the origin"
    # 24 crop rows apart; the north-end line runs through both north-end markers
    assert abs((a["northEnd"]["z"] - b["northEnd"]["z"]) / 24 - layout["rowPitchM"]) < 1e-3
    line = layout["northEndLine"]
    assert abs(line["x0"] + line["slopeXPerRow"] * (b["cropRow"] - line["refRow"]) - b["northEnd"]["x"]) < 1e-3
    # published north-end distances of the northernmost and southernmost stations (dataset README)
    assert (a["northEndToNorthmostStationM"], a["northEndToSouthmostStationM"]) == (8.1, 93.5)
    assert (b["northEndToNorthmostStationM"], b["northEndToSouthmostStationM"]) == (10.6, 85.6)
    # derived hive point: west of both rows (+z side) and near the north ends
    assert layout["hive"]["z"] > 0 and layout["hive"]["x"] < 0
    assert all(f["rmseM"] < 0.5 for f in layout["hive"]["fit"].values())


def test_relative_coordinates_match_site_layout():
    layout = json.loads(SITE_LAYOUT.read_text())
    for r in csv.DictReader((DATA / "station_coordinates_relative.csv").open()):
        mon = layout["monitored"][r["tunnel"]]
        assert (int(r["tunnel_number"]), int(r["crop_row"])) == (mon["tunnel"], mon["cropRow"])
        assert abs(float(r["dist_from_north_end_m"]) - float(r["along_row_m"]) - mon["northEndToNorthmostStationM"]) < 0.051
        assert mon["northEndToNorthmostStationM"] - 0.05 <= float(r["dist_from_north_end_m"]) <= mon["northEndToSouthmostStationM"] + 0.05
