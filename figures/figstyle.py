"""Shared style and data selection for Figures 1 and 2 (WIDgiT 2027 paper).

Colours reuse the prototype's semantic palette (app/src/config.js COLORS) so that one variable has
one colour in every panel and in the 3D screenshots:
    flower detections  green   #1baf7a (light: #9fdfc5)
    honeybee track     orange  #eb6834
    flower visit       blue    #2a78d6   (also the selected-station ring)
    unobserved         neutral grey
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib as mpl

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
sys.path.insert(0, str(REPO / "pipeline"))
from agricam_io import DATA_OUT, DEFAULT_DATASET  # noqa: E402  (existing project loaders / paths)

SHOTS = HERE / "screenshots"

# -- semantic colours (from the prototype) ------------------------------------------------------------------------
C_FLOWER, C_FLOWER_LIGHT = "#1baf7a", "#9fdfc5"
C_BEE = "#eb6834"
C_VISIT = "#2a78d6"            # flower visit; also the selection ring of the prototype
C_SELECTED = C_VISIT
INK, INK2, MUTED, FRAME = "#0b0b0b", "#52514e", "#898781", "#c3c2b7"
C_UNOBSERVED = "#c9c7bf"
C_CAMERA_BG = "#f4f3ef"        # background of the prototype's camera view
C_ROW_MON, C_ROW_OTHER = "#7e9c6c", "#c9d6c0"      # monitored / other crop rows in the prototype's map
C_CANOPY = "#6f9a5b"

# -- the selected observations (verified against the dataset by selection_check() in make_fig1.py) --------------------
TUNNEL, DATE, STATION = "B", "2025-07-30", 30
OBS_MAIN = "Row_B_20250730_S_30_C0_131048"     # Fig. 1B, Fig. 2B and 2C  (traversal B_20250730_T05, 12:44-13:15)
OBS_LATER = "Row_B_20250730_S_30_C0_131953"    # Fig. 2D                  (traversal B_20250730_T06, 13:16-13:45)
TRAV_MAIN, TRAV_LATER = "B_20250730_T05", "B_20250730_T06"
PLAYBACK_FRAME = 480                            # Fig. 2C: 16.0 s into the 30 s clip (all three visits have started)

mpl.rcParams.update({
    "font.family": "sans-serif", "font.sans-serif": ["Arial", "Helvetica", "DejaVu Sans"],
    "pdf.fonttype": 42, "svg.fonttype": "none", "font.size": 6.5,
    "axes.linewidth": 0.5,
})


def load_screenshot(name: str):
    import matplotlib.pyplot as plt
    return plt.imread(SHOTS / f"{name}.png")


def load_sidecar(name: str) -> dict:
    return json.loads((SHOTS / f"{name}.json").read_text())


def crop(img, x0, y0, x1, y1):
    """Pixel crop (x0, y0, x1, y1) of a screenshot."""
    return img[int(y0):int(y1), int(x0):int(x1)]


def save_all(fig, stem: str, out: Path = HERE):
    for ext in ("pdf", "svg"):
        fig.savefig(out / f"{stem}.{ext}", dpi=600)
    fig.savefig(out / f"{stem}.png", dpi=600)
    print("wrote", ", ".join(str(out / f"{stem}.{e}") for e in ("pdf", "svg", "png")))
