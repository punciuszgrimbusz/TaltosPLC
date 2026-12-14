// Táltos HMI-panel – LVGL 9.2 beállításai. A többi érték az LVGL alapértéke (lv_conf_internal.h).
// Arduino alatt ezt a fájlt az lvgl könyvtár MELLÉ kell másolni (…/Arduino/libraries/lv_conf.h) – a CI ezt teszi.
#ifndef LV_CONF_H
#define LV_CONF_H

#define LV_COLOR_DEPTH 16
// a memóriát a C-könyvtár adja (a 8 MB-os PSRAM is), így sok képernyő is elfér
#define LV_USE_STDLIB_MALLOC LV_STDLIB_CLIB
#define LV_USE_STDLIB_STRING LV_STDLIB_CLIB
#define LV_USE_STDLIB_SPRINTF LV_STDLIB_CLIB
#define LV_DEF_REFR_PERIOD 20
#define LV_DPI_DEF 130
#define LV_USE_OS LV_OS_NONE
#define LV_USE_LOG 0
#define LV_USE_ASSERT_NULL 1
#define LV_USE_ASSERT_MALLOC 1
#define LV_USE_PERF_MONITOR 0
#define LV_USE_SYSMON 0
// saját betűkészletek (Montserrat, magyar ékezetekkel – src/fonts); a beépített 14-es marad tartaléknak
#define LV_FONT_MONTSERRAT_14 1
#define LV_FONT_MONTSERRAT_22 1   // a számbillentyűzet (a jelek: törlés, OK, bezárás)
#define LV_FONT_DEFAULT &lv_font_montserrat_14
#define LV_USE_FONT_COMPRESSED 1
#define LV_USE_THEME_DEFAULT 1
#define LV_THEME_DEFAULT_DARK 0
#define LV_USE_KEYBOARD 1
#define LV_USE_TEXTAREA 1
#define LV_USE_BAR 1
#define LV_USE_SLIDER 1
#define LV_USE_LABEL 1
#define LV_USE_BUTTON 1
#define LV_BUILD_EXAMPLES 0
#define LV_BUILD_DEMOS 0
#define LV_USE_DEMO_WIDGETS 0

#endif
