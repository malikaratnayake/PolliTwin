#!/bin/bash
# Capture prototype screenshots with headless Chrome (WebGL via SwiftShader).
# Usage: tools/capture.sh <out_dir> [scale] [name-filter]
#   serve the prototype first:  python3 -m http.server 8765 --bind 127.0.0.1   (from app)
#   e.g. tools/capture.sh screenshots 1            all workflow views at 1600x1000
#        tools/capture.sh screenshots/hires 2 7_   the Figure 1C view at 3200x2000
# Each view is a URL state, so every screenshot is reproducible.
# Views follow the investigative workflow: WHERE (overview) -> WHAT (selected location) ->
# EVIDENCE (camera-view observation) -> TIME (same location, another traversal).
set -euo pipefail
OUT=${1:-screenshots}
SCALE=${2:-1}
FILTER=${3:-}
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
BASE=${BASE:-"http://127.0.0.1:8765/index.html"}
PROFILE=$(mktemp -d)
mkdir -p "$OUT"
shot() {   # name width height query
  [[ -n "$FILTER" && "$1" != $FILTER* ]] && return 0
  "$CHROME" --headless=new --user-data-dir="$PROFILE" --use-angle=swiftshader --enable-unsafe-swiftshader \
    --ignore-gpu-blocklist --hide-scrollbars --force-device-scale-factor="$SCALE" --window-size="$2,$3" \
    --virtual-time-budget=20000 --screenshot="$OUT/$1.png" "$BASE?$4" >/dev/null 2>&1
  echo "$OUT/$1.png"
}
C=B_20250730_T05        # traversal 12:44-13:15 (outbound), contains the validated observation at station 30
L=B_20250730_T06        # traversal 13:16-13:45 (return)
shot 1_overview_where          1600 1000 "view=overview&trav=$C&ui=0&timebar=1"
shot 2_location_what           1600 1000 "view=station&trav=$C&station=30&ui=0&timebar=1"
shot 3_evidence                1600 1000 "view=inspect&trav=$C&station=30&ui=0"
shot 4_same_location_later     1600 1000 "view=station&trav=$L&station=30&ui=0&timebar=1"
shot 5_provenance_older        1600 1000 "view=station&trav=$L&station=35&ui=0&timebar=1"
shot 6_desktop_ui              1600 1000 "view=station&trav=$C&station=30"
shot 7_figure                  1600 1000 "view=figure&trav=$C&station=30&ui=0&timebar=1"
shot 8_map_overview            1600 1000 "view=overview&trav=$C"
shot 9_evidence_playback       1600 1000 "view=inspect&trav=$C&station=30&ui=0&playat=330"
shot 10_layer_flowers          1600 1000 "view=station&trav=$C&station=30&layer=flowers"
# Figure 2 workflow strip (paper): capture at scale 2 into screenshots/hires, e.g. tools/capture.sh screenshots/hires 2 f2_
shot f2_a_where                1600 1000 "view=overview&trav=$C&ui=0&map=1"
shot f2_b_what                 1600 1000 "view=inspect&trav=$C&station=30&ui=0"
shot f2_c_evidence             1600 1000 "view=inspect&trav=$C&station=30&ui=0&playat=480"
shot f2_d_persistence          1600 1000 "view=inspect&trav=$L&station=30&ui=0"
rm -rf "$PROFILE"
