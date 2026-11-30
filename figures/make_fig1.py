"""Figure 1: from automated pollination monitoring to an immersive digital twin.

ARCHIVAL: kept to document how panels A and B were drawn. It does not run from this repository:
it needs the panel C screenshot figures/screenshots/fig1_c_twin.png (not committed) and writes
figures/fig1.*, whereas the paper uses figures/fig_teaser.{pdf,png} as exported.

A  AGRICAM monitoring (schematic). Polytunnel B with its three crop rows, the suspended track, the AGRICAM robot
   and the 35 monitoring stations at their recorded positions along the row (data/pollination_observations.csv,
   `position_m` = dataset `distance_from_end_m`). Tunnel width/height, row spacing, plant shape and the camera footprint
   are schematic, and the along-row axis is foreshortened (oblique projection).
B  One pollination observation (Row_B_20250730_S_30_C0_131048): the dataset's flower detections, smoothed honeybee track and
   visit events in the camera's 2D image plane, with station, time and robot-sensor microclimate. Detail window of the
   1920x1080 plane; the inset shows the whole plane. No video frame is used (the dataset does not include frames).
C  Screenshot of the WebXR prototype (figures/screenshots/fig1_c_twin.png) with station 30 selected.

Inputs : data/*.csv, the dataset's tables/flower_detections.csv + insect_tracks.csv, figures/screenshots/fig1_c_twin.png
Outputs: figures/fig1.{pdf,svg,png}, figures/figure_selection.json
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib as mpl
mpl.use("Agg")
import matplotlib.patheffects as pe
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.patches import Circle, Ellipse, FancyArrowPatch, FancyBboxPatch, Polygon, Rectangle

import figstyle as S

# ---------------------------------------------------------------------------------------------- layout (inches)
W, H = 7.1, 2.16
HEAD, PH = 0.19, 1.93                   # header band and panel height
WA, WB, WC, GAP = 1.98, 2.46, 2.30, 0.18
XA, XB, XC = 0.0, WA + GAP, WA + GAP + WB + GAP
assert abs(XC + WC - W) < 0.02, XC + WC
WIN = (192, 106, 800, 450)              # Panel B detail window of the image plane: x0, y0, w, h (px)
CROP_C = (700, 330, 3560, 2733)         # Panel C crop of the 4800x2940 screenshot: x0, y0, x1, y1 (px)


# ---------------------------------------------------------------------------------------------- data + verification
def load_observation(dataset: Path, obs_id: str):
    o = pd.read_csv(S.DATA_OUT / "pollination_observations.csv", parse_dates=["t_start"]).set_index("obs_id")
    ev = pd.read_csv(S.DATA_OUT / "visit_events.csv")
    fd = pd.read_csv(dataset / "tables" / "flower_detections.csv")
    it = pd.read_csv(dataset / "tables" / "insect_tracks.csv", usecols=["video_id", "track_id", "nframe", "sx", "sy"])
    return (o.loc[obs_id], ev[ev["obs_id"] == obs_id].sort_values("frame_start"), fd[fd["video_id"] == obs_id],
            it[it["video_id"] == obs_id].sort_values(["track_id", "nframe"]))


def selection_check(dataset: Path) -> dict:
    """Verify the selected observations against the source data and write figures/figure_selection.json."""
    o = pd.read_csv(S.DATA_OUT / "pollination_observations.csv", parse_dates=["t_start"])
    mp = pd.read_csv(dataset / "tables" / "monitoring_points.csv")
    val = pd.read_csv(dataset / "tables" / "table_S1_per_video_validation.csv").set_index("video_id")
    out = {}
    for label, oid, trav in (("main", S.OBS_MAIN, S.TRAV_MAIN), ("later", S.OBS_LATER, S.TRAV_LATER)):
        r, ev, fd, it = load_observation(dataset, oid)
        assert (r["tunnel"], str(r["date"]), int(r["station"]), r["traversal_id"]) == (S.TUNNEL, S.DATE, S.STATION, trav)
        assert oid in set(mp["video_id"]) and bool(r["in_monitoring_window"])
        assert len(fd) == int(r["n_flowers"]) and it["track_id"].nunique() == int(r["n_bee_tracks"])
        assert ev["track_id"].nunique() <= it["track_id"].nunique() and len(ev) == int(r["n_visits"])
        out[label] = {
            "obs_id": oid, "tunnel": r["tunnel"], "date": str(r["date"]), "station": int(r["station"]),
            "position_m": float(r["position_m"]), "clip_start": str(r["t_start"]), "traversal_id": trav,
            "n_flowers_detected": len(fd), "n_bee_tracks": int(r["n_bee_tracks"]), "n_visit_events": len(ev),
            "temp_c_mean": round(float(r["temp_c_mean"]), 3), "rh_pct_mean": round(float(r["rh_pct_mean"]), 3),
            "n_env_readings": int(r["n_env_readings"]),
            "visit_events": ev[["track_id", "flower_num", "frame_start", "frame_end", "cx", "cy", "radius"]].to_dict("records"),
            "in_published_manual_validation": oid in val.index,
        }
    m, later = out["main"], out["later"]
    assert round(m["temp_c_mean"], 1) == 22.6 and round(m["rh_pct_mean"]) == 37 and m["n_visit_events"] == 3
    assert m["clip_start"].endswith("13:10:48") and later["clip_start"].endswith("13:19:53")
    if m["in_published_manual_validation"]:
        v = val.loc[S.OBS_MAIN]
        out["main"]["manual_validation"] = {"manual_bee_segments": int(v.manual_bee_segments),
                                            "manual_flower_visits": int(v.manual_flower_visits),
                                            "automated_flower_visits": int(v.automated_flower_visits)}
    # the other observation of the persistence panel must be a different clip at the same physical station
    assert m["obs_id"] != later["obs_id"] and m["station"] == later["station"] and m["traversal_id"] != later["traversal_id"]
    # station inventory of tunnel B
    stn = o[o["tunnel"] == S.TUNNEL].groupby("station")["position_m"].first()
    out["stations_tunnel_B"] = {"n": int(len(stn)), "position_m_min": float(stn.min()), "position_m_max": float(stn.max())}
    (S.HERE / "figure_selection.json").write_text(json.dumps(out, indent=2))
    return out


# ---------------------------------------------------------------------------------------------- panel A (schematic)
TH, KX = np.deg2rad(50), 0.40           # oblique projection: along-row axis recedes up-right, foreshortened to 0.4
SZ = SY = 2.0                           # cross-section exaggeration (schematic)
ROW_Z = (-2.6, 0.0, 2.6)                # schematic row spacing (prototype config.js); index 2 = monitored, camera-facing side +z
TRACK_Z, TRACK_Y = 3.45, 1.9            # schematic track position (prototype)
X0, X1 = -3.0, 78.0                     # row ends (81 m monitored row, prototype config)


def P(x, y, z):
    return SZ * np.asarray(z) + KX * np.asarray(x) * np.cos(TH), SY * np.asarray(y) + KX * np.asarray(x) * np.sin(TH)


def hoop(ax, x, lw, zorder, color="#a3a19b"):
    zz = np.linspace(-4.0, 4.0, 60)
    yy = 1.1 + 2.9 * np.sqrt(np.clip(1 - (zz / 4.0) ** 2, 0, 1))
    u, v = P(np.r_[x, x * np.ones_like(zz), x], np.r_[0, yy, 0], np.r_[-4.0, zz, 4.0])
    ax.plot(u, v, color=color, lw=lw, zorder=zorder, solid_capstyle="round")


def draw_row(ax, z, color, zbase, rng, pots=True):
    for x in np.arange(X1 - 0.9, X0 + 0.5, -1.8):
        pu, pv = P(x, 0.0, z)
        if pots:
            ax.add_patch(Polygon([(pu - 0.55, pv), (pu + 0.55, pv), (pu + 0.65, pv + 0.75), (pu - 0.65, pv + 0.75)],
                                 fc="#6c6a66", ec="none", zorder=zbase - x * 1e-3))
        cu, cv = P(x, 1.15, z)
        ax.add_patch(Ellipse((cu, cv), 2.0, 2.3, fc=color, ec="none", zorder=zbase - x * 1e-3 + 5e-4))


def draw_panel_a(ax, station_x: np.ndarray):
    rng = np.random.default_rng(3)
    corners = [P(X0, 0, -4), P(X0, 0, 4), P(X1, 0, 4), P(X1, 0, -4)]
    ax.add_patch(Polygon(corners, fc="#efece5", ec="none", zorder=0))
    hoop(ax, X1, 0.5, 1)
    for x in (51.0, 24.0):
        hoop(ax, x, 0.45, 1.5)
    for z, col in zip(ROW_Z, (S.C_ROW_OTHER, S.C_ROW_OTHER, S.C_CANOPY)):
        draw_row(ax, z, col, 2 + (z + 3) * 0.01, rng)
    # track, hangers, stations
    tu, tv = P(np.array([X0, X1]), TRACK_Y, TRACK_Z)
    ax.plot(tu, tv, color="#d8d5cc", lw=2.2, zorder=6, solid_capstyle="round")
    ax.plot(tu, tv, color=S.INK2, lw=0.45, zorder=6, solid_capstyle="round")
    for x in (24.0, 51.0, X1):
        (u0, v0), (u1, v1) = P(x, TRACK_Y, TRACK_Z), P(x, 3.9, TRACK_Z - 0.6)
        ax.plot([u0, u1], [v0, v1], color=S.INK2, lw=0.35, zorder=5)
    su, sv = P(station_x, TRACK_Y, TRACK_Z)
    ax.scatter(su, sv, s=3.2, fc="white", ec=S.INK, lw=0.35, zorder=7)
    return su, sv


def robot(ax, xr, k=1.0):
    """AGRICAM unit hanging from the track at xr on its outer side, camera facing the row (schematic, enlarged)."""
    ru, rv = P(xr, TRACK_Y, TRACK_Z)
    bw, bh = 3.0 * k, 3.2 * k
    bx, by = ru + 0.9 * k, rv - 1.2 * k - bh                       # box below-right of the track, clear of the stations
    ax.add_patch(Rectangle((ru - 0.7 * k, rv - 0.28 * k), 1.4 * k, 0.56 * k, fc=S.INK2, ec="none", zorder=9))     # trolley
    for du in (-0.38, 0.38):
        ax.add_patch(Circle((ru + du * k, rv), 0.2 * k, fc="#2b2a28", ec="#d9d6cc", lw=0.3, zorder=10))
    for fx in (bx + 0.45 * k, bx + bw - 0.45 * k):                                                               # hangers
        ax.plot([ru + (fx - bx) * 0.0 + (0.3 if fx < bx + bw / 2 else 0.9) * k * 0.0 + 0.0, fx], [rv - 0.28 * k, by + bh],
                color="#8e8c85", lw=0.5, zorder=9)
    ax.add_patch(FancyBboxPatch((bx, by), bw, bh, boxstyle=f"round,pad=0,rounding_size={0.25 * k}", fc="#e9e5d8",
                                ec=S.INK2, lw=0.5, zorder=10))
    ax.add_patch(Rectangle((bx + 0.45 * k, by + 1.6 * k), bw - 0.9 * k, 0.8 * k, fc="#5b5a55", ec="none", zorder=11))
    ax.add_patch(Rectangle((bx + 0.55 * k, by + 0.4 * k), bw - 1.1 * k, 0.5 * k, fc="#3f7f4f", ec="none", zorder=11))
    cam = (bx - 0.15 * k, by + bh - 0.75 * k)                                                                    # camera, facing the row
    ax.add_patch(Circle(cam, 0.42 * k, fc="#2b2a28", ec="#7b8fa6", lw=0.5, zorder=12))
    return (ru, rv), (bx, by, bw, bh), cam


def panel_a(ax, station_x: np.ndarray, x_sel: float):
    su, sv = draw_panel_a(ax, station_x)
    # camera footprint (schematic): a patch on the camera-facing side of the monitored row at the selected station
    (ru, rv), box, cam = robot(ax, x_sel, k=1.5)
    zf = ROW_Z[2] + 0.45                      # camera-facing side of the monitored row; footprint size is schematic
    patch = [P(x_sel - 3.0, 2.2, zf), P(x_sel + 3.0, 2.2, zf), P(x_sel + 3.0, 0.4, zf), P(x_sel - 3.0, 0.4, zf)]
    ax.add_patch(Polygon([cam, patch[1], patch[2]], closed=True, fc="#ffffff", ec="none", alpha=0.45, zorder=7.5))
    ax.add_patch(Polygon(patch, closed=True, fc="#ffffff", ec=S.INK2, lw=0.5, alpha=0.7, ls=(0, (2, 1.2)), zorder=8))
    # selected station: same ring as the prototype's selection
    eu, ev_ = P(x_sel, TRACK_Y, TRACK_Z)
    ax.add_patch(Ellipse((eu, ev_), 1.7, 2.5, fc="none", ec=S.C_SELECTED, lw=1.1, zorder=13))
    hoop(ax, X0, 0.7, 12)                                 # front hoop drawn last
    return (su, sv), (ru, rv), box


# ---------------------------------------------------------------------------------------------- panel B (data)
def panel_b(ax, ev, fd, it):
    x0, y0, w, h = WIN
    ax.set_facecolor(S.C_CAMERA_BG)
    order = ev.reset_index(drop=True)
    visited = set(order["flower_num"].astype(int))
    for r in fd.itertuples():
        hit = int(r.flower_num) in visited
        ax.add_patch(Circle((r.cx, r.cy), max(r.radius, 7.0), fc=S.C_FLOWER if hit else S.C_FLOWER_LIGHT, ec="none",
                            zorder=3 if hit else 2))
    halo = [pe.withStroke(linewidth=2.2, foreground=S.C_CAMERA_BG)]
    centre = order[["cx", "cy"]].mean().to_numpy()
    for k, v in order.iterrows():
        ax.add_patch(Circle((v.cx, v.cy), 3 * v.radius, fc="none", ec=S.C_VISIT, lw=0.9, zorder=4))
        d = np.array([v.cx, v.cy]) - centre
        d = d / (np.linalg.norm(d) or 1.0)
        lx, ly = np.array([v.cx, v.cy]) + d * (3 * v.radius + 24)
        ax.text(lx, ly, str(k + 1), color=S.C_VISIT, fontsize=7, fontweight="bold", ha="center", va="center", zorder=10,
                path_effects=halo)
    for tid, g in it.groupby("track_id"):
        g = g.dropna(subset=["sx", "sy"])
        ax.plot(g["sx"], g["sy"], color=S.C_BEE, lw=1.0, solid_capstyle="round", zorder=5)
        for v in ev[ev["track_id"] == tid].itertuples():
            seg = g[(g["nframe"] >= v.frame_start) & (g["nframe"] <= v.frame_end)]
            ax.plot(seg["sx"], seg["sy"], color=S.C_VISIT, lw=2.2, solid_capstyle="round", zorder=6)
        ax.scatter(g["sx"].iloc[:1], g["sy"].iloc[:1], s=11, fc=S.C_CAMERA_BG, ec=S.C_BEE, lw=0.9, zorder=7)   # clip start
        ax.scatter(g["sx"].iloc[-1:], g["sy"].iloc[-1:], s=11, fc=S.C_BEE, ec=S.C_CAMERA_BG, lw=0.5, zorder=7)  # clip end
    ax.set_xlim(x0, x0 + w)
    ax.set_ylim(y0 + h, y0)
    ax.set_aspect("equal")
    ax.set_xticks([]), ax.set_yticks([])
    for sp in ax.spines.values():
        sp.set_color(S.FRAME), sp.set_linewidth(0.6)


def locator_inset(ax, fd, it):
    """Whole 1920x1080 image plane with every detected flower and the detail window outlined."""
    ax.set_facecolor(S.C_CAMERA_BG)
    ax.scatter(fd["cx"], fd["cy"], s=1.2, fc=S.C_FLOWER, ec="none", lw=0, zorder=2)
    for _, g in it.groupby("track_id"):
        g = g.dropna(subset=["sx", "sy"])
        ax.plot(g["sx"], g["sy"], color=S.C_BEE, lw=0.5, zorder=3)
    x0, y0, w, h = WIN
    ax.add_patch(Rectangle((x0, y0), w, h, fc="none", ec=S.INK, lw=0.5, zorder=4))
    ax.set_xlim(0, 1920), ax.set_ylim(1080, 0)
    ax.set_aspect("equal")
    ax.set_xticks([]), ax.set_yticks([])
    for sp in ax.spines.values():
        sp.set_color(S.MUTED), sp.set_linewidth(0.5)


# ---------------------------------------------------------------------------------------------- figure
def main(dataset: Path):
    selection_check(dataset)
    row, ev, fd, it = load_observation(dataset, S.OBS_MAIN)
    obs = pd.read_csv(S.DATA_OUT / "pollination_observations.csv")
    pos = obs[obs["tunnel"] == S.TUNNEL].groupby("station")["position_m"].first().sort_index()
    assert len(pos) == 35 and pos.index.tolist() == list(range(1, 36))
    x_sel = float(pos.loc[S.STATION])

    fig = plt.figure(figsize=(W, H))
    box = lambda x, w, y=0.0, h=PH: [x / W, (H - HEAD - y - h) / H, w / W, h / H]        # noqa: E731  (inches -> fig frac)

    def header(x, letter, text):
        y = (H - 0.13) / H
        fig.text(x / W, y, letter, fontsize=9, fontweight="bold", color=S.INK, va="baseline")
        fig.text((x + 0.16) / W, y, text, fontsize=7, color=S.INK, va="baseline")

    # ---- A: monitoring (schematic)
    header(XA + 0.01, "A", "AGRICAM monitoring")
    a = fig.add_axes(box(XA, WA))
    (su, sv), (ru, rv), (bx, by, bw, bh) = panel_a(a, pos.to_numpy(), x_sel)
    a.set_xlim(-9.5, 28.6)
    a.set_ylim(-1.6, 35.5)
    a.set_aspect("equal")
    a.axis("off")
    lab = dict(fontsize=7, color=S.INK, va="center", linespacing=0.95)
    leader = dict(arrowstyle="-", lw=0.45, color=S.INK2, shrinkA=0, shrinkB=0)
    k = 14                                                  # a station near the middle of the row, for the leader
    a.annotate("Monitoring\nstations", xy=(su[k] + 0.4, sv[k] - 0.2), xytext=(24.0, 8.6), ha="center", arrowprops=leader,
               annotation_clip=False, **lab)
    cu, cv = P(58.0, 2.0, ROW_Z[0])
    a.annotate("Crop rows", xy=(cu, cv), xytext=(-9.0, 27.6), ha="left", arrowprops=leader, annotation_clip=False, **lab)
    a.annotate("AGRICAM", xy=(bx + bw, by + 0.4 * bh), xytext=(bx + bw + 2.0, by - 1.6), ha="left", arrowprops=leader,
               annotation_clip=False, **lab)

    # ---- B: one observation (data)
    header(XB, "B", "One pollination observation")
    hb = WB * WIN[3] / WIN[2]
    b = fig.add_axes(box(XB, WB, 0, hb))
    panel_b(b, ev, fd, it)
    chip = dict(boxstyle="round,pad=0.22", fc="white", ec="none", alpha=0.9)
    b.text(WIN[0] + 14, WIN[1] + 14, "Camera view (2D)", fontsize=6.5, color=S.INK2, va="top", ha="left", bbox=chip, zorder=12)
    card = fig.add_axes(box(XB, WB, hb, PH - hb))           # footer: station, time, microclimate, key
    card.set_xlim(0, WB), card.set_ylim(PH - hb, 0)
    card.set_xticks([]), card.set_yticks([])
    card.set_facecolor("#fbfaf7")
    for sp in card.spines.values():
        sp.set_color(S.FRAME), sp.set_linewidth(0.6)
    t, rh = float(row["temp_c_mean"]), float(row["rh_pct_mean"])
    card.text(0.07, 0.15, f"Station {S.STATION} \u00b7 {row['t_start']:%H:%M}", fontsize=7.5, fontweight="bold", color=S.INK, va="center")
    card.text(0.07, 0.34, f"{t:.1f} \u00b0C \u00b7 {rh:.0f}% RH", fontsize=7, color=S.INK, va="center")
    # key (one line): flower, honeybee track, flower visit
    ky = 0.50
    card.add_patch(Circle((0.10, ky), 0.035, fc=S.C_FLOWER, ec="none"))
    card.text(0.17, ky, "flower", fontsize=6, color=S.INK2, va="center")
    card.plot([0.60, 0.78], [ky, ky], color=S.C_BEE, lw=1.0, solid_capstyle="round")
    card.text(0.84, ky, "honeybee track", fontsize=6, color=S.INK2, va="center")
    card.add_patch(Circle((1.62, ky), 0.045, fc="none", ec=S.C_VISIT, lw=0.9))
    card.text(1.71, ky, "visit", fontsize=6, color=S.INK2, va="center")
    iw = 0.62
    ins = fig.add_axes([(XB + WB - iw - 0.05) / W, (H - HEAD - hb - 0.05 - iw * 9 / 16 - 0.0) / H, iw / W, iw * 9 / 16 / H])
    ins.set_zorder(5)
    locator_inset(ins, fd, it)

    # ---- C: the prototype
    header(XC, "C", "Immersive digital twin")
    c = fig.add_axes(box(XC, WC))
    c.imshow(S.crop(S.load_screenshot("fig1_c_twin"), *CROP_C), interpolation="lanczos", aspect="auto")
    c.set_xticks([]), c.set_yticks([])
    for sp in c.spines.values():
        sp.set_color(S.FRAME), sp.set_linewidth(0.6)

    # ---- flow arrows A -> B -> C
    ymid = (H - HEAD - PH / 2) / H
    for x in (XA + WA, XB + WB):
        fig.add_artist(FancyArrowPatch(((x + 0.025) / W, ymid), ((x + GAP - 0.025) / W, ymid), transform=fig.transFigure,
                                       arrowstyle="-|>", mutation_scale=8, lw=1.1, color=S.MUTED))
    S.save_all(fig, "fig1")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dataset", type=Path, default=S.DEFAULT_DATASET)
    main(ap.parse_args().dataset)
