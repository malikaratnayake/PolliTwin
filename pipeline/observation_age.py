"""Secondary analysis: how old is the latest pollination observation at each station?

For every tunnel-day, every monitored station and every minute of the 09:00-17:00 window, the
age is the time since the most recent in-window clip at that station started. Station-minutes
before a station's first clip of the day are counted as 'not yet observed' and excluded from
the age statistics. Nothing is interpolated; this only describes the timing of the existing
observations. AGRICAM reports per-station recording time and cycle durations, not this age.

Input:  data/pollination_observations.csv (from build_observations.py)
Output: data/observation_age_by_tunnel_day.csv
        data/observation_age_by_station.csv
        data/observation_age_summary.txt
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from agricam_io import DATA_OUT, WINDOW


def main() -> None:
    obs = pd.read_csv(DATA_OUT / "pollination_observations.csv", parse_dates=["t_start"])
    obs = obs[obs["in_monitoring_window"]]
    station_rows, day_rows = [], []
    for (tunnel, date), g in obs.groupby(["tunnel", "date"]):
        grid = pd.date_range(f"{date} {WINDOW[0]}", f"{date} {WINDOW[1]}", freq="1min", inclusive="left")
        all_age = []
        n_unobserved = 0
        for station, h in g.groupby("station"):
            starts = np.sort(h["t_start"].to_numpy())
            k = np.searchsorted(starts, grid.to_numpy(), side="right") - 1
            seen = k >= 0
            age = (grid.to_numpy()[seen] - starts[k[seen]]) / np.timedelta64(1, "m")
            gaps = np.diff(starts) / np.timedelta64(1, "m")
            n_unobserved += int((~seen).sum())
            all_age.append(age)
            station_rows.append(dict(tunnel=tunnel, date=date, station=station,
                                     position_m=h["position_m"].iloc[0], n_obs=len(starts),
                                     median_age_min=float(np.median(age)) if len(age) else np.nan,
                                     max_age_min=float(age.max()) if len(age) else np.nan,
                                     shortest_revisit_min=float(gaps.min()) if len(gaps) else np.nan,
                                     longest_revisit_min=float(gaps.max()) if len(gaps) else np.nan))
        a = np.concatenate(all_age)
        n_cells = len(grid) * g["station"].nunique()
        day_rows.append(dict(tunnel=tunnel, date=date, stations=g["station"].nunique(), clips=len(g),
                             median_age_min=float(np.median(a)), p90_age_min=float(np.percentile(a, 90)),
                             max_age_min=float(a.max()),
                             share_station_minutes_not_yet_observed=n_unobserved / n_cells))
    by_station = pd.DataFrame(station_rows)
    by_day = pd.DataFrame(day_rows)
    by_station.to_csv(DATA_OUT / "observation_age_by_station.csv", index=False, float_format="%.2f")
    by_day.to_csv(DATA_OUT / "observation_age_by_tunnel_day.csv", index=False, float_format="%.3f")

    lines = ["Observation age (minutes since the latest clip at the same station), 1-min grid, 09:00-17:00",
             by_day.to_string(index=False, float_format=lambda v: f"{v:.2f}"), ""]
    for (tunnel, date), g in by_station.groupby(["tunnel", "date"]):
        g = g.sort_values("position_m")
        lines.append(f"{tunnel} {date}: shortest revisit interval per station ranges "
                     f"{g['shortest_revisit_min'].min():.0f}-{g['shortest_revisit_min'].max():.0f} min across stations; "
                     f"per-station median age {g['median_age_min'].min():.0f}-{g['median_age_min'].max():.0f} min")
    text = "\n".join(lines)
    (DATA_OUT / "observation_age_summary.txt").write_text(text + "\n")
    print(text)


if __name__ == "__main__":
    main()
