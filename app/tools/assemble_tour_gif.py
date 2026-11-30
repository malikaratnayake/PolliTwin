#!/usr/bin/env python3
"""Assemble the tour frames (tools/make_tour_frames.mjs) into a captioned GIF with ffmpeg.

Usage: python3 tools/assemble_tour_gif.py <frames_dir> <out.gif> [width]
Needs Pillow and ffmpeg. Each frame gets a caption strip above it naming the workflow step.
"""
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

frames_dir, out = Path(sys.argv[1]), Path(sys.argv[2])
width = int(sys.argv[3]) if len(sys.argv) > 3 else 880
man = json.loads((frames_dir / "manifest.json").read_text())

FONT = None
for p in ["/System/Library/Fonts/Helvetica.ttc", "/Library/Fonts/Arial.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
    if Path(p).exists():
        FONT = ImageFont.truetype(p, 26)
        break
FONT = FONT or ImageFont.load_default()

cap_dir = frames_dir / "captioned"
cap_dir.mkdir(exist_ok=True)
STRIP = 46
lines = []
for i, fr in enumerate(man["frames"]):
    im = Image.open(frames_dir / fr["file"]).convert("RGB")
    canvas = Image.new("RGB", (im.width, im.height + STRIP), "#1f1e1c")
    canvas.paste(im, (0, STRIP))
    ImageDraw.Draw(canvas).text((16, STRIP // 2), fr["caption"], fill="#fcfcfb", font=FONT, anchor="lm")
    name = cap_dir / f"c{i:04d}.png"
    canvas.save(name)
    lines += [f"file '{name}'", f"duration {fr['ms'] / 1000:.3f}"]
lines.append(f"file '{cap_dir / ('c%04d.png' % (len(man['frames']) - 1))}'")   # concat quirk: repeat last
lst = frames_dir / "list.txt"
lst.write_text("\n".join(lines) + "\n")

out.parent.mkdir(parents=True, exist_ok=True)
vf = (f"fps=10,scale={width}:-1:flags=lanczos,split[a][b];"
      "[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
                "-vf", vf, "-loop", "0", str(out)], check=True)
print(f"{out} ({out.stat().st_size / 1e6:.1f} MB)")
