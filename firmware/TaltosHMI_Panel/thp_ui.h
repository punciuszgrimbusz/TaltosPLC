// Táltos HMI-panel – a Studióban tervezett HMI-képernyők megjelenítése LVGL-lel
// Ugyanazok az objektumok és kinézetek, mint a PLC-n futó webes HMI-oldalon (app/src/hmi.js): nyomógomb (nyomva tartás,
// váltó, beállítás, törlés, visszajelzéssel), jelzőlámpa (villogással), kijelző, beviteli mező (számbillentyűzettel),
// sávkijelző, csúszka, szöveg, téglalap, képernyőváltó; kinézetek: Egyszerű, Klasszikus 3D, Fényes, Modern, Sötét ipari.
// A változók értékét és az írásokat a főprogram adja (Io), így a megjelenítés nem tud a Modbusról.
// Licenc: MIT
#pragma once
#include <Arduino.h>
#include <lvgl.h>
#include <ArduinoJson.h>
#include <vector>
#include <math.h>

LV_FONT_DECLARE(thp_font_m12)
LV_FONT_DECLARE(thp_font_m14)
LV_FONT_DECLARE(thp_font_m18)
LV_FONT_DECLARE(thp_font_m22)
LV_FONT_DECLARE(thp_font_m28)
LV_FONT_DECLARE(thp_font_m36)
LV_FONT_DECLARE(thp_font_b14)
LV_FONT_DECLARE(thp_font_b18)
LV_FONT_DECLARE(thp_font_b22)
LV_FONT_DECLARE(thp_font_b28)
LV_FONT_DECLARE(thp_font_b36)

namespace ui {

enum TagType : uint8_t { T_BOOL, T_BYTE, T_WORD, T_INT, T_DWORD, T_DINT, T_REAL, T_TIME };
struct Tag { uint8_t type; bool w; uint16_t reg; uint8_t n; };

// a főprogram adja: érték olvasása (false = nincs még adat), írás sorba állítása (false = nem lehet), írhat-e most
struct Io {
  bool (*read)(int idx, double &v);
  bool (*write)(int idx, double v);
  bool (*canWrite)();
};

enum ObjType : uint8_t { O_BUTTON, O_LAMP, O_VALUE, O_INPUT, O_BAR, O_SLIDER, O_TEXT, O_RECT, O_NAV, O_UNKNOWN };
enum Look : uint8_t { L_FLAT, L_CLASSIC, L_GLOSSY, L_MODERN, L_DARK };
enum Mode : uint8_t { M_PUSH, M_TOGGLE, M_SET, M_RESET };

struct Obj {
  uint8_t type = O_UNKNOWN, look = L_FLAT, mode = M_PUSH, align = 2;
  int16_t tag = -1, fb = -1;
  String text, onText, offText, label, unit, target;
  uint32_t color = 0x2f6fde, onColor = 0x1f9d55;
  int dec = -1, size = 18, radius = 8;
  double min = 0, max = 100, step = 1;
  bool hasMin = false, hasMax = false, bold = false, vertical = false, showValue = true, square = false;
  float blinkHz = 0;
  lv_obj_t *o = nullptr, *lbl = nullptr, *val = nullptr;
  // futás közben
  bool held = false, known = false, dragging = false;
  double last = NAN; uint8_t lastOn = 2; bool lastRo = false;
};

static std::vector<Tag> tags;
static JsonDocument *doc = nullptr;   // a projekt (PSRAM-ban); a képernyőket innen építjük fel váltáskor
static Io io = { nullptr, nullptr, nullptr };
static std::vector<Obj> objs;
static lv_obj_t *stage = nullptr, *kbBox = nullptr;
static int curScreen = -1;
static float scale = 1; static int offX = 0, offY = 0;
static uint8_t baseLook = L_FLAT;

// ---------------------------------------------------------------- segédek
static uint8_t tagTypeOf(const char *s) {
  static const char *N[] = { "Bool", "Byte", "Word", "Int", "DWord", "DInt", "Real", "Time" };
  for (uint8_t i = 0; i < 8; i++) if (!strcmp(s, N[i])) return i;
  return T_WORD;
}
static uint8_t objTypeOf(const char *s) {
  static const char *N[] = { "button", "lamp", "value", "input", "bar", "slider", "text", "rect", "nav" };
  for (uint8_t i = 0; i < 9; i++) if (!strcmp(s, N[i])) return i;
  return O_UNKNOWN;
}
static uint8_t lookOf(const char *s, uint8_t def) {
  if (!s || !*s) return def;
  static const char *N[] = { "flat", "classic", "glossy", "modern", "dark" };
  for (uint8_t i = 0; i < 5; i++) if (!strcmp(s, N[i])) return i;
  return def;
}
static uint32_t colorOf(JsonVariantConst v, uint32_t def) {
  const char *s = v.as<const char *>();
  if (!s || s[0] != '#') return def;
  size_t n = strlen(s + 1);
  uint32_t x = strtoul(s + 1, nullptr, 16);
  if (n == 3) return ((x >> 8) & 0xF) * 0x110000 + ((x >> 4) & 0xF) * 0x1100 + (x & 0xF) * 0x11;
  return n == 6 ? x : def;
}
// szám a JSON-ból: lehet szám vagy (akár tizedesvesszős) szöveg; üres → nincs
static bool numOf(JsonVariantConst v, double &out) {
  if (v.isNull()) return false;
  if (v.is<double>() || v.is<long>()) { out = v.as<double>(); return true; }
  if (v.is<bool>()) { out = v.as<bool>() ? 1 : 0; return true; }
  const char *s = v.as<const char *>();
  if (!s || !*s) return false;
  char b[32]; strncpy(b, s, 31); b[31] = 0;
  for (char *p = b; *p; p++) if (*p == ',') *p = '.';
  char *e; out = strtod(b, &e);
  return e != b && isfinite(out);
}
static double numOr(JsonVariantConst v, double def) { double x; return numOf(v, x) ? x : def; }
static String strOf(JsonVariantConst v) { if (v.isNull()) return String(); if (v.is<const char *>()) return String(v.as<const char *>()); if (v.is<double>()) return String(v.as<double>(), 6); return String(); }

static const lv_font_t *fontFor(float px, bool bold) {
  px *= scale;
  if (bold) {
    if (px < 16) return &thp_font_b14; if (px < 20) return &thp_font_b18; if (px < 25) return &thp_font_b22;
    if (px < 32) return &thp_font_b28; return &thp_font_b36;
  }
  if (px < 13) return &thp_font_m12; if (px < 16) return &thp_font_m14; if (px < 20) return &thp_font_m18;
  if (px < 25) return &thp_font_m22; if (px < 32) return &thp_font_m28; return &thp_font_m36;
}
static int S(float v) { return (int)lroundf(v * scale); }

// szám formázása, mint a webes HMI-n (fmtNum): tizedesvessző, Time → s / min
static String fmtNum(double v, int dec, uint8_t type) {
  if (isnan(v)) return String("–");
  char b[40];
  if (type == T_TIME) {
    double s = v / 1000;
    if (fabs(s) >= 60) snprintf(b, sizeof b, "%.1f min", s / 60);
    else snprintf(b, sizeof b, fabs(s) < 10 ? "%.1f s" : "%.0f s", s);
  } else {
    int d = dec < 0 ? (type == T_REAL ? 1 : 0) : (dec > 6 ? 6 : dec);
    snprintf(b, sizeof b, "%.*f", d, v);
  }
  for (char *p = b; *p; p++) if (*p == '.') *p = ',';
  return String(b);
}
static String fmtLim(double v) { return fmtNum(v, v == floor(v) ? 0 : -1, T_REAL); }
static uint8_t tagType(int idx) { return idx >= 0 && idx < (int)tags.size() ? tags[idx].type : T_WORD; }
static bool readTag(int idx, double &v) { return idx >= 0 && idx < (int)tags.size() && io.read && io.read(idx, v); }

// ---------------------------------------------------------------- kinézetek
static lv_color_t C(uint32_t x) { return lv_color_hex(x); }
static void styleBox(lv_obj_t *o) {   // üres, nem görgethető alap
  lv_obj_remove_style_all(o);
  lv_obj_remove_flag(o, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
}
static void styleButton(Obj &b, lv_obj_t *o, uint32_t col, bool pressed) {
  lv_obj_set_style_bg_color(o, C(col), 0);
  lv_obj_set_style_text_color(o, C(0xffffff), 0);
  lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_NONE, 0);
  lv_obj_set_style_shadow_width(o, 0, 0); lv_obj_set_style_border_width(o, 0, 0);
  lv_obj_set_style_translate_y(o, 0, 0);
  lv_color_t base = C(col);
  switch (b.look) {
    case L_CLASSIC:
      lv_obj_set_style_radius(o, S(2), 0);
      lv_obj_set_style_border_width(o, S(3), 0);
      lv_obj_set_style_border_color(o, pressed ? lv_color_darken(base, 120) : lv_color_lighten(base, 140), 0);
      if (pressed) lv_obj_set_style_bg_color(o, lv_color_darken(base, 40), 0);
      break;
    case L_GLOSSY:
      lv_obj_set_style_radius(o, S(8), 0);
      lv_obj_set_style_border_width(o, 1, 0); lv_obj_set_style_border_color(o, lv_color_darken(base, 110), 0);
      lv_obj_set_style_bg_color(o, lv_color_lighten(base, pressed ? 40 : 110), 0);
      lv_obj_set_style_bg_grad_color(o, lv_color_darken(base, pressed ? 60 : 25), 0);
      lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_VER, 0);
      lv_obj_set_style_shadow_width(o, S(4), 0); lv_obj_set_style_shadow_opa(o, LV_OPA_40, 0); lv_obj_set_style_shadow_offset_y(o, 1, 0);
      break;
    case L_MODERN:
      lv_obj_set_style_radius(o, S(16), 0);
      lv_obj_set_style_shadow_width(o, S(pressed ? 4 : 14), 0); lv_obj_set_style_shadow_opa(o, LV_OPA_30, 0); lv_obj_set_style_shadow_offset_y(o, S(pressed ? 1 : 4), 0);
      if (pressed) lv_obj_set_style_bg_color(o, lv_color_darken(base, 30), 0);
      break;
    case L_DARK:
      lv_obj_set_style_radius(o, S(6), 0);
      lv_obj_set_style_border_width(o, 1, 0); lv_obj_set_style_border_color(o, C(0xffffff), 0); lv_obj_set_style_border_opa(o, LV_OPA_20, 0);
      if (pressed) lv_obj_set_style_bg_color(o, lv_color_darken(base, 40), 0);
      break;
    default:
      lv_obj_set_style_radius(o, S(10), 0);
      lv_obj_set_style_shadow_width(o, pressed ? 0 : 1, 0); lv_obj_set_style_shadow_offset_y(o, pressed ? 0 : 2, 0); lv_obj_set_style_shadow_opa(o, LV_OPA_30, 0);
      if (pressed) { lv_obj_set_style_bg_color(o, lv_color_darken(base, 35), 0); lv_obj_set_style_translate_y(o, 1, 0); }
  }
}
static void styleField(Obj &b, lv_obj_t *o, bool input) {   // kijelző / beviteli mező kerete
  lv_obj_set_style_bg_color(o, C(0xffffff), 0);
  lv_obj_set_style_border_width(o, 1, 0);
  lv_obj_set_style_border_color(o, C(input ? 0x2f6fde : 0xb9c3cd), 0);
  lv_obj_set_style_radius(o, S(6), 0);
  lv_obj_set_style_text_color(o, C(0x1d2733), 0);
  lv_obj_set_style_pad_hor(o, S(10), 0);
  switch (b.look) {
    case L_CLASSIC: lv_obj_set_style_radius(o, 0, 0); lv_obj_set_style_border_width(o, S(2), 0); lv_obj_set_style_border_color(o, C(0x7a7a7a), 0); break;
    case L_GLOSSY: lv_obj_set_style_radius(o, S(3), 0); lv_obj_set_style_border_color(o, C(0x7f9db9), 0);
      lv_obj_set_style_bg_grad_color(o, C(0xeaf0f8), 0); lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_VER, 0); break;
    case L_MODERN: lv_obj_set_style_radius(o, S(14), 0); lv_obj_set_style_border_width(o, input ? 2 : 0, 0);
      lv_obj_set_style_shadow_width(o, S(10), 0); lv_obj_set_style_shadow_opa(o, LV_OPA_20, 0); lv_obj_set_style_shadow_offset_y(o, S(2), 0); break;
    case L_DARK: lv_obj_set_style_bg_color(o, C(0x10161d), 0); lv_obj_set_style_border_color(o, C(input ? 0x2f6fde : 0x3a4756), 0);
      lv_obj_set_style_text_color(o, C(0xe8edf3), 0); break;
  }
}
static void styleLamp(Obj &b, lv_obj_t *o, uint32_t col, bool on) {
  lv_obj_set_style_bg_color(o, C(col), 0);
  lv_obj_set_style_radius(o, b.square ? S(6) : LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_text_color(o, C(0xffffff), 0);
  lv_obj_set_style_border_width(o, 0, 0); lv_obj_set_style_shadow_width(o, 0, 0);
  lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_NONE, 0);
  switch (b.look) {
    case L_CLASSIC: lv_obj_set_style_border_width(o, S(3), 0); lv_obj_set_style_border_color(o, C(0x5d5d5d), 0);
      lv_obj_set_style_bg_color(o, lv_color_lighten(C(col), 120), 0); lv_obj_set_style_bg_grad_color(o, C(col), 0);
      lv_obj_set_style_bg_main_stop(o, 0, 0); lv_obj_set_style_bg_grad_stop(o, 120, 0); lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_VER, 0); break;
    case L_GLOSSY: lv_obj_set_style_border_width(o, S(2), 0); lv_obj_set_style_border_color(o, C(0x000000), 0); lv_obj_set_style_border_opa(o, LV_OPA_40, 0);
      lv_obj_set_style_bg_color(o, lv_color_lighten(C(col), 170), 0); lv_obj_set_style_bg_grad_color(o, C(col), 0);
      lv_obj_set_style_bg_main_stop(o, 0, 0); lv_obj_set_style_bg_grad_stop(o, 110, 0); lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_VER, 0); break;
    case L_MODERN: lv_obj_set_style_shadow_color(o, C(on ? col : 0x000000), 0); lv_obj_set_style_shadow_width(o, S(on ? 18 : 8), 0);
      lv_obj_set_style_shadow_spread(o, on ? 0 : S(2), 0); lv_obj_set_style_shadow_opa(o, on ? LV_OPA_80 : LV_OPA_10, 0); break;
    case L_DARK: lv_obj_set_style_border_width(o, S(3), 0); lv_obj_set_style_border_color(o, C(0x2a333d), 0);
      lv_obj_set_style_shadow_color(o, C(col), 0); lv_obj_set_style_shadow_width(o, on ? S(14) : 0, 0); lv_obj_set_style_shadow_opa(o, LV_OPA_80, 0); break;
    default: lv_obj_set_style_border_width(o, 0, 0);
      lv_obj_set_style_bg_grad_color(o, lv_color_darken(C(col), 50), 0); lv_obj_set_style_bg_main_stop(o, 150, 0); lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_VER, 0);
  }
}

// ---------------------------------------------------------------- írás (a kezelő)
static void flash(Obj &b) {   // elutasított írás: rövid villanás (mint a webes hmi-wait)
  lv_obj_set_style_opa(b.o, LV_OPA_50, 0);
  lv_timer_t *t = lv_timer_create([](lv_timer_t *t) { lv_obj_t *o = (lv_obj_t *)lv_timer_get_user_data(t); if (lv_obj_is_valid(o)) lv_obj_set_style_opa(o, LV_OPA_COVER, 0); lv_timer_delete(t); }, 300, b.o);
  (void)t;
}
static bool writeVal(Obj &b, int idx, double v, bool force = false) {
  if (!force && (!io.canWrite || !io.canWrite())) { flash(b); return false; }
  if (!io.write || !io.write(idx, v)) { flash(b); return false; }
  return true;
}
static void showScreenIdx(int i);
static int screenIndexOf(const String &id);

static Obj *objOf(lv_event_t *e) { size_t i = (size_t)(uintptr_t)lv_event_get_user_data(e); return i < objs.size() ? &objs[i] : nullptr; }

static void buttonEv(lv_event_t *e) {
  Obj *b = objOf(e); if (!b) return;
  lv_event_code_t c = lv_event_get_code(e);
  if (b->type == O_NAV) {
    if (c == LV_EVENT_PRESSED) styleButton(*b, b->o, b->color, true);
    else if (c == LV_EVENT_RELEASED || c == LV_EVENT_PRESS_LOST) styleButton(*b, b->o, b->color, false);
    // a váltás az esemény után (a gombot magát is törli a képernyőcsere)
    if (c == LV_EVENT_CLICKED) { int k = screenIndexOf(b->target); if (k >= 0) lv_async_call([](void *p) { showScreenIdx((int)(intptr_t)p); }, (void *)(intptr_t)k); }
    return;
  }
  if (b->tag < 0) return;
  if (b->mode == M_PUSH) {
    // nyomva tartás: lenyomáskor 1, elengedéskor (vagy ha az ujj lecsúszik) 0 – az elengedés mindig kimegy
    if (c == LV_EVENT_PRESSED && !b->held) { if (writeVal(*b, b->tag, 1)) b->held = true; }
    else if ((c == LV_EVENT_RELEASED || c == LV_EVENT_PRESS_LOST || c == LV_EVENT_DELETE) && b->held) { b->held = false; writeVal(*b, b->tag, 0, true); }
  } else if (c == LV_EVENT_CLICKED) {
    double cur = 0; bool k = readTag(b->tag, cur);
    double v = b->mode == M_SET ? 1 : b->mode == M_RESET ? 0 : (k && cur ? 0 : 1);
    writeVal(*b, b->tag, v);
  }
}

// beviteli mező: számbillentyűzet egy felugró ablakban
static int kbObj = -1;
static lv_obj_t *kbTa = nullptr, *kbMsg = nullptr;
static void kbClose() { if (kbBox) { lv_obj_delete(kbBox); kbBox = nullptr; kbTa = nullptr; kbMsg = nullptr; } kbObj = -1; }
static void kbEv(lv_event_t *e) {
  lv_event_code_t c = lv_event_get_code(e);
  if (c == LV_EVENT_CANCEL) { kbClose(); return; }
  if (c != LV_EVENT_READY || kbObj < 0 || kbObj >= (int)objs.size()) return;
  Obj &b = objs[kbObj];
  char t[40]; strncpy(t, lv_textarea_get_text(kbTa), 39); t[39] = 0;
  for (char *p = t; *p; p++) if (*p == ',') *p = '.';
  char *end; double v = strtod(t, &end);
  if (end == t || !isfinite(v)) { lv_label_set_text(kbMsg, "Érvénytelen szám"); return; }
  uint8_t ty = tagType(b.tag);
  if (ty == T_TIME) v *= 1000;   // időt másodpercben adja meg a kezelő
  if ((b.hasMin && v < b.min) || (b.hasMax && v > b.max)) {
    String m = "Megengedett: " + (b.hasMin ? fmtLim(b.min) : String("…")) + " – " + (b.hasMax ? fmtLim(b.max) : String("…"));
    lv_label_set_text(kbMsg, m.c_str()); return;
  }
  static const double LO[] = { 0, 0, 0, -32768, 0, -2147483648.0, -3.4e38, -2147483648.0 }, HI[] = { 1, 255, 65535, 32767, 4294967295.0, 2147483647.0, 3.4e38, 2147483647.0 };
  if (ty != T_REAL) v = round(v);
  if (v < LO[ty] || v > HI[ty]) { lv_label_set_text(kbMsg, "A változó típusa ezt az értéket nem tudja tárolni"); return; }
  if (writeVal(b, b.tag, v)) kbClose(); else lv_label_set_text(kbMsg, "Most nem írható (nincs kapcsolat a PLC-vel)");
}
static void inputEv(lv_event_t *e) {
  if (lv_event_get_code(e) != LV_EVENT_CLICKED) return;
  Obj *b = objOf(e); if (!b || b->tag < 0) return;
  if (!io.canWrite || !io.canWrite()) { flash(*b); return; }
  kbClose();
  kbObj = (int)(b - &objs[0]);
  kbBox = lv_obj_create(lv_layer_top());
  lv_obj_set_size(kbBox, 800, 480); lv_obj_set_pos(kbBox, 0, 0);
  lv_obj_set_style_bg_color(kbBox, C(0x000000), 0); lv_obj_set_style_bg_opa(kbBox, LV_OPA_50, 0);
  lv_obj_set_style_border_width(kbBox, 0, 0); lv_obj_set_style_radius(kbBox, 0, 0);
  lv_obj_remove_flag(kbBox, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *card = lv_obj_create(kbBox);
  lv_obj_set_size(card, 520, 440); lv_obj_center(card);
  lv_obj_remove_flag(card, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *t = lv_label_create(card);
  String title = b->label.length() ? b->label : String("Új érték");
  uint8_t ty = tagType(b->tag);
  if (ty == T_TIME) title += " (s)"; else if (b->unit.length()) title += " (" + b->unit + ")";
  lv_label_set_text(t, title.c_str()); lv_obj_set_style_text_font(t, &thp_font_b18, 0);
  lv_obj_align(t, LV_ALIGN_TOP_LEFT, 0, 0);
  kbTa = lv_textarea_create(card);
  lv_textarea_set_one_line(kbTa, true);
  lv_textarea_set_accepted_chars(kbTa, ty == T_REAL || ty == T_TIME ? "0123456789-.," : "0123456789-");
  lv_textarea_set_max_length(kbTa, 20);
  lv_obj_set_style_text_font(kbTa, &thp_font_m28, 0);
  lv_obj_set_width(kbTa, 480); lv_obj_align(kbTa, LV_ALIGN_TOP_LEFT, 0, 30);
  double cur; if (readTag(b->tag, cur)) { String s = fmtNum(ty == T_TIME ? cur / 1000 : cur, ty == T_TIME ? 3 : b->dec, ty == T_TIME ? T_REAL : ty); if (s.indexOf(',') >= 0 && ty != T_REAL && ty != T_TIME) s = s.substring(0, s.indexOf(',')); lv_textarea_set_text(kbTa, s.c_str()); }
  kbMsg = lv_label_create(card);
  lv_label_set_text(kbMsg, b->hasMin || b->hasMax ? ("Megengedett: " + (b->hasMin ? fmtLim(b->min) : String("…")) + " – " + (b->hasMax ? fmtLim(b->max) : String("…"))).c_str() : "");
  lv_obj_set_style_text_color(kbMsg, C(0xb3261e), 0); lv_obj_set_style_text_font(kbMsg, &thp_font_m14, 0);
  lv_obj_align(kbMsg, LV_ALIGN_TOP_LEFT, 0, 92);
  lv_obj_t *kb = lv_keyboard_create(card);
  lv_keyboard_set_mode(kb, LV_KEYBOARD_MODE_NUMBER);
  lv_keyboard_set_textarea(kb, kbTa);
  lv_obj_set_size(kb, 480, 270); lv_obj_align(kb, LV_ALIGN_BOTTOM_MID, 0, 0);
  lv_obj_set_style_text_font(kb, &lv_font_montserrat_22, 0);   // a beépített betűkészletben a billentyűk jelei is benne vannak
  lv_obj_add_event_cb(kb, kbEv, LV_EVENT_ALL, nullptr);
}

static void sliderEv(lv_event_t *e) {
  Obj *b = objOf(e); if (!b || b->tag < 0) return;
  lv_event_code_t c = lv_event_get_code(e);
  if (c == LV_EVENT_PRESSED) b->dragging = true;
  else if (c == LV_EVENT_RELEASED || c == LV_EVENT_PRESS_LOST) {
    b->dragging = false;
    double v = b->min + (b->max - b->min) * lv_slider_get_value(b->o) / 1000.0;
    if (b->step > 0) v = b->min + round((v - b->min) / b->step) * b->step;
    if (!writeVal(*b, b->tag, v)) b->last = NAN;   // a frissítés visszaállítja a PLC értékére
  }
}

// ---------------------------------------------------------------- felépítés
static void place(Obj &b, lv_obj_t *o, JsonObjectConst j) {
  lv_obj_set_pos(o, offX + S(numOr(j["x"], 0)), offY + S(numOr(j["y"], 0)));
  lv_obj_set_size(o, S(numOr(j["w"], 100)), S(numOr(j["h"], 40)));
}
static lv_text_align_t alignOf(uint8_t a) { return a == 0 ? LV_TEXT_ALIGN_LEFT : a == 1 ? LV_TEXT_ALIGN_CENTER : LV_TEXT_ALIGN_RIGHT; }
static uint8_t alignCode(JsonVariantConst v, uint8_t def) { const char *s = v.as<const char *>(); if (!s) return def; return !strcmp(s, "left") ? 0 : !strcmp(s, "center") ? 1 : !strcmp(s, "right") ? 2 : def; }

static void buildObj(Obj &b, JsonObjectConst j, size_t idx) {
  void *ud = (void *)(uintptr_t)idx;
  b.type = objTypeOf(j["type"] | "");
  b.look = lookOf(j["look"] | "", baseLook);
  b.tag = j["tag"] | -1; b.fb = j["fb"] | -1;
  b.text = strOf(j["text"]); b.onText = strOf(j["onText"]); b.offText = strOf(j["offText"]);
  b.label = strOf(j["label"]); b.unit = strOf(j["unit"]); b.target = strOf(j["target"]);
  double d; b.dec = numOf(j["dec"], d) ? (int)d : -1;
  b.hasMin = numOf(j["min"], b.min); b.hasMax = numOf(j["max"], b.max);
  lv_obj_t *o;
  switch (b.type) {
    case O_RECT: {
      o = lv_obj_create(stage); styleBox(o);
      lv_obj_set_style_bg_color(o, C(colorOf(j["fill"], 0xeef2f6)), 0);
      if (!strcmp(j["fill"] | "", "transparent") || !strcmp(j["fill"] | "", "none")) lv_obj_set_style_bg_opa(o, LV_OPA_TRANSP, 0);
      lv_obj_set_style_border_width(o, j["stroke"].isNull() || !strcmp(j["stroke"] | "", "none") ? 0 : 1, 0);
      lv_obj_set_style_border_color(o, C(colorOf(j["stroke"], 0x9aa7b4)), 0);
      lv_obj_set_style_radius(o, S(numOr(j["radius"], 8)), 0);
      break;
    }
    case O_TEXT: {
      o = lv_label_create(stage);
      lv_label_set_long_mode(o, LV_LABEL_LONG_WRAP);
      lv_label_set_text(o, b.text.c_str());
      lv_obj_set_style_text_color(o, C(colorOf(j["color"], 0x1d2733)), 0);
      lv_obj_set_style_text_font(o, fontFor(numOr(j["size"], 18), j["bold"] | false), 0);
      lv_obj_set_style_text_align(o, alignOf(alignCode(j["align"], 0)), 0);
      break;
    }
    case O_BUTTON: case O_NAV: {
      o = lv_obj_create(stage); styleBox(o);
      lv_obj_add_flag(o, LV_OBJ_FLAG_CLICKABLE);
      b.color = colorOf(j["color"], b.type == O_NAV ? 0x56606b : 0x2f6fde);
      b.onColor = colorOf(j["onColor"], 0x1f9d55);
      const char *m = j["mode"] | "push";
      b.mode = !strcmp(m, "toggle") ? M_TOGGLE : !strcmp(m, "set") ? M_SET : !strcmp(m, "reset") ? M_RESET : M_PUSH;
      b.lbl = lv_label_create(o);
      lv_label_set_text(b.lbl, b.text.c_str());
      lv_obj_set_style_text_font(b.lbl, fontFor(b.type == O_NAV ? 16 : 18, true), 0);
      lv_label_set_long_mode(b.lbl, LV_LABEL_LONG_WRAP);
      lv_obj_set_style_text_align(b.lbl, LV_TEXT_ALIGN_CENTER, 0);
      lv_obj_set_width(b.lbl, LV_PCT(100));
      lv_obj_center(b.lbl);
      styleButton(b, o, b.color, false);
      lv_obj_add_event_cb(o, buttonEv, LV_EVENT_ALL, ud);
      break;
    }
    case O_LAMP: {
      o = lv_obj_create(stage); styleBox(o);
      b.square = !strcmp(j["shape"] | "circle", "square") || !strcmp(j["shape"] | "circle", "rect");
      b.color = colorOf(j["on"], 0x2ecc71); b.onColor = colorOf(j["off"], 0x56606b);   // color = BE, onColor = KI színe
      b.blinkHz = numOr(j["blink"], 0);
      if (b.text.length()) {
        b.lbl = lv_label_create(o); lv_label_set_text(b.lbl, b.text.c_str());
        lv_obj_set_style_text_font(b.lbl, fontFor(13, true), 0); lv_obj_center(b.lbl);
      }
      styleLamp(b, o, b.onColor, false);
      break;
    }
    case O_VALUE: case O_INPUT: {
      o = lv_obj_create(stage); styleBox(o);
      b.align = alignCode(j["align"], 2);
      styleField(b, o, b.type == O_INPUT);
      if (b.label.length()) {
        b.lbl = lv_label_create(o); lv_label_set_text(b.lbl, b.label.c_str());
        lv_obj_set_style_text_font(b.lbl, fontFor(12, false), 0);
        lv_obj_set_style_text_color(b.lbl, C(b.look == L_DARK ? 0x93a1b0 : 0x5b6670), 0);
        lv_obj_align(b.lbl, LV_ALIGN_TOP_LEFT, 0, S(2));
      }
      b.val = lv_label_create(o);
      lv_label_set_long_mode(b.val, LV_LABEL_LONG_CLIP);
      lv_obj_set_width(b.val, LV_PCT(100));
      lv_obj_set_style_text_align(b.val, alignOf(b.align), 0);
      lv_obj_set_style_text_font(b.val, fontFor(b.type == O_INPUT ? 20 : numOr(j["size"], 22), true), 0);
      lv_obj_align(b.val, b.lbl ? LV_ALIGN_BOTTOM_MID : LV_ALIGN_LEFT_MID, 0, b.lbl ? -S(2) : 0);
      lv_label_set_text(b.val, "–");
      if (b.type == O_INPUT) { lv_obj_add_flag(o, LV_OBJ_FLAG_CLICKABLE); lv_obj_add_event_cb(o, inputEv, LV_EVENT_CLICKED, ud); }
      break;
    }
    case O_BAR: {
      o = lv_bar_create(stage);
      if (!b.hasMin) b.min = 0; if (!b.hasMax) b.max = 100;
      b.color = colorOf(j["color"], 0x2f6fde);
      b.vertical = j["vertical"] | false;
      b.showValue = j["showValue"].isNull() ? true : (bool)(j["showValue"] | true);
      lv_bar_set_range(o, 0, 1000);
      bool dark = b.look == L_DARK;
      lv_obj_set_style_bg_color(o, C(dark ? 0x10161d : 0xe3e8ee), LV_PART_MAIN);
      lv_obj_set_style_bg_opa(o, LV_OPA_COVER, LV_PART_MAIN);
      lv_obj_set_style_border_width(o, 1, LV_PART_MAIN);
      lv_obj_set_style_border_color(o, C(dark ? 0x3a4756 : b.look == L_GLOSSY ? 0x7f9db9 : 0xb9c3cd), LV_PART_MAIN);
      int r = b.look == L_MODERN ? LV_RADIUS_CIRCLE : b.look == L_CLASSIC ? 0 : b.look == L_GLOSSY ? S(3) : S(6);
      lv_obj_set_style_radius(o, r, LV_PART_MAIN); lv_obj_set_style_radius(o, r, LV_PART_INDICATOR);
      if (b.look == L_MODERN) lv_obj_set_style_border_width(o, 0, LV_PART_MAIN);
      lv_obj_set_style_pad_all(o, 0, LV_PART_MAIN);
      lv_obj_set_style_bg_color(o, C(b.color), LV_PART_INDICATOR);
      if (b.look == L_GLOSSY) { lv_obj_set_style_bg_grad_color(o, lv_color_darken(C(b.color), 40), LV_PART_INDICATOR); lv_obj_set_style_bg_grad_dir(o, b.vertical ? LV_GRAD_DIR_HOR : LV_GRAD_DIR_VER, LV_PART_INDICATOR); }
      if (b.showValue) {
        b.val = lv_label_create(o); lv_label_set_text(b.val, "");
        lv_obj_set_style_text_font(b.val, fontFor(14, true), 0);
        lv_obj_set_style_text_color(b.val, C(dark ? 0xe8edf3 : 0x1d2733), 0);
        lv_obj_center(b.val);
      }
      break;
    }
    case O_SLIDER: {
      o = lv_slider_create(stage);
      if (!b.hasMin) b.min = 0; if (!b.hasMax) b.max = 100;
      b.step = numOr(j["step"], 1);
      lv_slider_set_range(o, 0, 1000);
      lv_obj_set_style_bg_color(o, C(0x2f6fde), LV_PART_INDICATOR);
      lv_obj_set_style_bg_color(o, C(0x2f6fde), LV_PART_KNOB);
      lv_obj_add_event_cb(o, sliderEv, LV_EVENT_ALL, ud);
      // a csúszka sávja vékonyabb a kijelölt területnél (mint a böngésző csúszkája), a gomb a teljes magasságot kapja
      int x = offX + S(numOr(j["x"], 0)), y = offY + S(numOr(j["y"], 0)), h = S(numOr(j["h"], 44)), w = S(numOr(j["w"], 220));
      int th = h / 4 < 6 ? 6 : h / 4;
      lv_obj_set_size(o, w - S(24), th);
      lv_obj_set_pos(o, x + S(12), y + (h - th) / 2);
      lv_obj_set_style_pad_all(o, h / 2 - th / 2 - 2, LV_PART_KNOB);
      lv_obj_set_ext_click_area(o, h / 2);
      b.o = o;
      return;
    }
    default:
      o = lv_obj_create(stage); styleBox(o); lv_obj_set_style_bg_opa(o, LV_OPA_TRANSP, 0);
  }
  place(b, o, j);
  b.o = o;
}

// ---------------------------------------------------------------- frissítés (a PLC értékei)
static void refreshObj(Obj &b, bool ro, uint32_t ms) {
  bool roChange = ro != b.lastRo;
  if (roChange && (b.type == O_BUTTON || b.type == O_INPUT || b.type == O_SLIDER)) lv_obj_set_style_opa(b.o, ro ? LV_OPA_60 : LV_OPA_COVER, LV_PART_MAIN);
  b.lastRo = ro;
  if (b.type == O_SLIDER && ro) lv_obj_add_state(b.o, LV_STATE_DISABLED); else if (b.type == O_SLIDER) lv_obj_remove_state(b.o, LV_STATE_DISABLED);
  double v = NAN;
  switch (b.type) {
    case O_BUTTON: {
      int src = b.fb >= 0 ? b.fb : b.tag;
      double x; uint8_t on = readTag(src, x) && x ? 1 : 0;
      if (b.held) on = b.fb >= 0 ? on : 1;
      if (on == b.lastOn) return;
      b.lastOn = on;
      styleButton(b, b.o, on ? b.onColor : b.color, b.held);
      lv_label_set_text(b.lbl, on && b.onText.length() ? b.onText.c_str() : b.text.c_str());
      return;
    }
    case O_LAMP: {
      double x; bool on = readTag(b.tag, x) && x;
      uint8_t show = on ? 1 : 0;
      if (on && b.blinkHz > 0) { uint32_t p = (uint32_t)(1000 / b.blinkHz); show = (ms % p) < p / 2 ? 1 : 0; }
      if (show == b.lastOn) return;
      b.lastOn = show;
      styleLamp(b, b.o, show ? b.color : b.onColor, show);
      return;
    }
    case O_VALUE: case O_INPUT: {
      bool k = readTag(b.tag, v);
      if (k && v == b.last && b.known) return;
      b.last = v; b.known = k;
      String s;
      uint8_t ty = tagType(b.tag);
      if (!k) s = "–";
      else if (ty == T_BOOL) s = v ? (b.onText.length() ? b.onText : String("BE")) : (b.offText.length() ? b.offText : String("KI"));
      else { s = fmtNum(v, b.dec, ty); if (b.unit.length()) s += " " + b.unit; }
      lv_label_set_text(b.val, s.c_str());
      return;
    }
    case O_BAR: {
      bool k = readTag(b.tag, v);
      if (k && v == b.last && b.known) return;
      b.last = v; b.known = k;
      double f = k && b.max > b.min ? (v - b.min) / (b.max - b.min) : 0;
      if (f < 0) f = 0; if (f > 1) f = 1;
      lv_bar_set_value(b.o, (int32_t)(f * 1000), LV_ANIM_OFF);
      if (b.val) { String s = k ? fmtNum(v, b.dec < 0 ? 0 : b.dec, tagType(b.tag)) : String("–"); if (k && b.unit.length()) s += " " + b.unit; lv_label_set_text(b.val, s.c_str()); }
      return;
    }
    case O_SLIDER: {
      if (b.dragging) return;
      bool k = readTag(b.tag, v);
      if (!k || (v == b.last && b.known)) return;
      b.last = v; b.known = true;
      double f = b.max > b.min ? (v - b.min) / (b.max - b.min) : 0;
      if (f < 0) f = 0; if (f > 1) f = 1;
      lv_slider_set_value(b.o, (int32_t)(f * 1000), LV_ANIM_OFF);
      return;
    }
  }
}
static void refresh() {
  bool ro = !io.canWrite || !io.canWrite();
  uint32_t ms = millis();
  for (auto &b : objs) refreshObj(b, ro, ms);
  if (ro && kbBox) kbClose();
}
// a kapcsolat helyreállásakor: a nyomva tartott gombok elengedése, ha a PLC-ben még 1 (az elengedés a szakadás alatt elveszett)
static void releaseStuck() {
  for (auto &b : objs) {
    if (b.type != O_BUTTON || b.mode != M_PUSH || b.tag < 0 || b.held) continue;
    double x; if (readTag(b.tag, x) && x) io.write(b.tag, 0);
  }
}

// ---------------------------------------------------------------- képernyők
static JsonArrayConst screens() { return (*doc)["hmi"]["screens"].as<JsonArrayConst>(); }
static int screenIndexOf(const String &id) {
  if (!doc) return -1;
  int i = 0;
  for (JsonObjectConst s : screens()) { if (id == (s["id"] | "")) return i; i++; }
  return -1;
}
static void showScreenIdx(int i) {
  if (!doc || !stage) return;
  JsonArrayConst sc = screens();
  if (i < 0 || i >= (int)sc.size()) i = 0;
  kbClose();
  // a nyomva tartott gombot elengedjük (a DELETE esemény írja a 0-t), utána építjük az új képernyőt
  lv_obj_clean(stage);
  objs.clear();
  curScreen = i;
  if (!sc.size()) return;
  JsonObjectConst s = sc[i];
  lv_obj_set_style_bg_color(stage, C(colorOf(s["bg"], baseLook == L_DARK ? 0x1b232c : 0xf4f6f8)), 0);
  JsonArrayConst list = s["objects"].as<JsonArrayConst>();
  objs.resize(list.size());
  size_t k = 0;
  for (JsonObjectConst j : list) { buildObj(objs[k], j, k); k++; }
  refresh();
}
static void showScreen(const String &id) { showScreenIdx(screenIndexOf(id)); }
static int screenCount() { return doc ? (int)screens().size() : 0; }

// a projekt betöltése: doc = a teljes panel-projekt (format taltos-panel); a tags a regisztertérképhez kell
static bool load(JsonDocument *d, lv_obj_t *parent) {
  doc = d;
  tags.clear();
  for (JsonObjectConst t : (*doc)["tags"].as<JsonArrayConst>()) {
    Tag x; x.type = tagTypeOf(t["type"] | "Word"); x.w = t["w"] | false; x.reg = t["reg"] | 0; x.n = t["n"] | 1;
    tags.push_back(x);
  }
  JsonObjectConst h = (*doc)["hmi"];
  baseLook = lookOf(h["look"] | "flat", L_FLAT);
  float W = h["size"]["w"] | 800, H = h["size"]["h"] | 480;
  scale = min(800.0f / W, 480.0f / H);
  offX = (int)((800 - W * scale) / 2); offY = (int)((480 - H * scale) / 2);
  if (!stage) {
    stage = lv_obj_create(parent);
    styleBox(stage);
    lv_obj_set_size(stage, 800, 480); lv_obj_set_pos(stage, 0, 0);
  }
  showScreen(String(h["start"] | ""));
  return true;
}
static void unload() {
  kbClose();
  if (stage) { lv_obj_delete(stage); stage = nullptr; }
  objs.clear(); tags.clear(); doc = nullptr; curScreen = -1;
}

}  // namespace ui
