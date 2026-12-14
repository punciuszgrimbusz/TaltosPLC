#!/bin/sh
# A panel-firmware megjelenítésének PC-s tesztje. Kell: az LVGL 9.2.2 forrása (LVGL_DIR, alap: ~/Arduino/libraries/lvgl)
# és az ArduinoJson 7 (AJ_DIR). Képek: $1 (alap /tmp/shots) – panel_*.png
set -e
cd "$(dirname "$0")"
LV=${LVGL_DIR:-$HOME/Arduino/libraries/lvgl}; AJ=${AJ_DIR:-$HOME/Arduino/libraries/ArduinoJson/src}
OUT=${1:-/tmp/shots}; B=/tmp/panel_ui_build; mkdir -p "$B" "$OUT"
FW=../../firmware/TaltosHMI_Panel
CF="-O1 -DLV_CONF_INCLUDE_SIMPLE -DLV_LVGL_H_INCLUDE_SIMPLE -I. -I$FW -I$LV -I$LV/src"
if [ ! -f "$B/liblv.a" ]; then
  find "$LV/src" -name "*.c" | CF="$CF" B="$B" xargs -P4 -I{} sh -c 'gcc $CF -c "{}" -o "$B/$(echo "{}" | md5sum | cut -c1-12).o"'
  ar rcs "$B/liblv.a" "$B"/*.o
fi
gcc $CF -c $FW/src/fonts/*.c && mv thp_font_*.o "$B/"
g++ $CF -std=gnu++17 -I"$AJ" main.cpp "$B"/thp_font_*.o "$B/liblv.a" -lm -o "$B/panel_ui"
node make_project.js /tmp/panel_project.json
"$B/panel_ui" /tmp/panel_project.json "$OUT"
# PNG-be (ha van PIL); különben a .ppm marad
for f in "$OUT"/panel_*.ppm; do python3 -c "import sys;from PIL import Image;Image.open(sys.argv[1]).save(sys.argv[1][:-4]+'.png')" "$f" 2>/dev/null && rm "$f" || true; done
