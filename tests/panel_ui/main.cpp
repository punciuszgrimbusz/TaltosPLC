// A panel-firmware megjelenítési rétegének PC-s tesztje: az LVGL szoftveres rajzolójával a Studióban tervezett
// képernyőket 800×480-as képekké rajzolja (a valódi panel képe), és ellenőrzi a kezelői írásokat (nyomógomb, váltó,
// beviteli mező, csúszka) és a tiltást kapcsolat nélkül. Fordítás és futtatás: lásd tests/panel_ui/run.sh
#include "Arduino.h"
#include "thp_slave.h"
#include "thp_ui.h"
#include <vector>
uint32_t fakeMs = 1000;

static thp::Slave slave;
static uint16_t fb[800 * 480];
static int fails = 0;
static void ok(bool c, const char *m) { printf("%s %s\n", c ? "  ok " : "  HIBA", m); if (!c) fails++; }

static bool tagRead(int idx, double &v) {
  if (idx < 0 || idx >= (int)ui::tags.size() || !slave.seen) return false;
  const ui::Tag &t = ui::tags[idx]; uint8_t b[4] = { 0 };
  slave.tagRegs(t.reg, t.n, b);
  uint32_t u = (uint32_t)b[0] << 24 | (uint32_t)b[1] << 16 | (uint32_t)b[2] << 8 | b[3];
  switch (t.type) {
    case ui::T_BOOL: v = (b[0] | b[1]) ? 1 : 0; break;
    case ui::T_BYTE: v = b[1]; break;
    case ui::T_WORD: v = (uint16_t)(b[0] << 8 | b[1]); break;
    case ui::T_INT: v = (int16_t)(b[0] << 8 | b[1]); break;
    case ui::T_DWORD: v = u; break;
    case ui::T_DINT: case ui::T_TIME: v = (int32_t)u; break;
    case ui::T_REAL: { float f; memcpy(&f, &u, 4); v = f; break; }
  }
  return true;
}
struct W { int idx; double v; };
static std::vector<W> writes;
static bool tagWrite(int idx, double v) { writes.push_back({ idx, v }); return true; }
static bool linkUp = true;
static bool canWrite() { return linkUp; }

static void flush(lv_display_t *d, const lv_area_t *a, uint8_t *px) {
  const uint16_t *p = (const uint16_t *)px;
  for (int y = a->y1; y <= a->y2; y++) for (int x = a->x1; x <= a->x2; x++) fb[y * 800 + x] = *p++;
  lv_display_flush_ready(d);
}
static uint32_t tick() { return fakeMs; }
static void render() { for (int i = 0; i < 5; i++) { fakeMs += 30; lv_timer_handler(); } lv_refr_now(nullptr); }
static void savePpm(const char *path) {
  FILE *f = fopen(path, "wb"); fprintf(f, "P6\n800 480\n255\n");
  for (int i = 0; i < 800 * 480; i++) { uint16_t c = fb[i]; uint8_t rgb[3] = { (uint8_t)((c >> 11) << 3), (uint8_t)(((c >> 5) & 63) << 2), (uint8_t)((c & 31) << 3) }; fwrite(rgb, 1, 3, f); }
  fclose(f);
}
static void setReg(uint16_t r, uint16_t v) { slave.vals[r] = v; }
static void setReal(uint16_t r, float f) { uint32_t u; memcpy(&u, &f, 4); setReg(r, u >> 16); setReg(r + 1, (uint16_t)u); }
static ui::Obj *findObj(uint8_t type, int nth = 0) { for (auto &o : ui::objs) if (o.type == type && nth-- == 0) return &o; return nullptr; }
static void send(lv_obj_t *o, lv_event_code_t c) { lv_obj_send_event(o, c, nullptr); }

int main(int argc, char **argv) {
  const char *in = argc > 1 ? argv[1] : "/tmp/panel_project.json", *out = argc > 2 ? argv[2] : "/tmp/shots";
  FILE *f = fopen(in, "rb"); if (!f) { printf("nincs %s\n", in); return 1; }
  std::string js; char buf[4096]; size_t n; while ((n = fread(buf, 1, sizeof buf, f)) > 0) js.append(buf, n); fclose(f);
  static JsonDocument doc;
  if (deserializeJson(doc, js)) { printf("JSON-hiba\n"); return 1; }
  lv_init(); lv_tick_set_cb(tick);
  lv_display_t *d = lv_display_create(800, 480);
  lv_display_set_color_format(d, LV_COLOR_FORMAT_RGB565);
  static uint8_t b1[800 * 40 * 2];
  lv_display_set_buffers(d, b1, nullptr, sizeof b1, LV_DISPLAY_RENDER_MODE_PARTIAL);
  lv_display_set_flush_cb(d, flush);
  ui::io.read = tagRead; ui::io.write = tagWrite; ui::io.canWrite = canWrite;
  slave.init(doc["tags"].size(), doc["regs"] | 0, doc["sig"] | 0);
  ui::load(&doc, lv_screen_active());
  ok(ui::screenCount() == 5 && ui::curScreen == 0, "5 képernyő, a kezdőképernyő látszik");
  ok(ui::objs.size() == 17, "a képernyő minden objektuma létrejött");
  render();
  char p[256]; snprintf(p, sizeof p, "%s/panel_nodata.ppm", out); savePpm(p);
  // a PLC értékei: Motor_Fut=1 (fb), Szivattyu=1, Riasztas=1, Homerseklet=21,5, Alapjel=45, Kesleltetes=2500 ms, Szint=63
  slave.seen = true; slave.lastMs = fakeMs; slave.w[3] = 1; slave.w[1] = 1;
  setReg(1, 1); setReg(2, 1); setReg(3, 1); setReal(4, 21.5f); setReg(6, 45); setReg(7, 0); setReg(8, 2500); setReg(9, 63);
  static const char *names[] = { "flat", "classic", "glossy", "modern", "dark" };
  for (int s = 0; s < 5; s++) {
    ui::showScreenIdx(s); ui::refresh(); render();
    snprintf(p, sizeof p, "%s/panel_%s.ppm", out, names[s]); savePpm(p);
  }
  ui::showScreenIdx(0); ui::refresh(); render();
  ui::Obj *v = findObj(ui::O_VALUE);
  ok(v && !strcmp(lv_label_get_text(v->val), "21,5 °C"), "kijelző: Real, tizedesvessző, mértékegység");
  ui::Obj *tm = findObj(ui::O_VALUE, 1);
  ok(tm && !strcmp(lv_label_get_text(tm->val), "2,5 s"), "kijelző: Time másodpercben");
  ui::Obj *bv = findObj(ui::O_VALUE, 2);
  ok(bv && !strcmp(lv_label_get_text(bv->val), "FUT"), "kijelző: Bool → saját BE-felirat");
  ui::Obj *bt = findObj(ui::O_BUTTON);
  ok(bt && !strcmp(lv_label_get_text(bt->lbl), "Fut"), "nyomógomb: a visszajelzés (fb) váltja a feliratot");
  // nyomva tartás: lenyomás 1, elengedés 0
  writes.clear(); send(bt->o, LV_EVENT_PRESSED); send(bt->o, LV_EVENT_RELEASED);
  ok(writes.size() == 2 && writes[0].idx == 0 && writes[0].v == 1 && writes[1].v == 0, "nyomógomb: lenyomás 1, elengedés 0");
  // lecsúszó ujj: elengedés akkor is
  writes.clear(); send(bt->o, LV_EVENT_PRESSED); send(bt->o, LV_EVENT_PRESS_LOST);
  ok(writes.size() == 2 && writes[1].v == 0, "nyomógomb: lecsúszott ujjnál is kimegy a 0");
  // képernyőváltás nyomva tartott gombbal: a törléskor elengedi
  writes.clear(); send(bt->o, LV_EVENT_PRESSED); ui::showScreenIdx(1);
  ok(writes.size() == 2 && writes[1].v == 0, "képernyőváltáskor a nyomva tartott gomb elenged");
  ui::showScreenIdx(0); bt = findObj(ui::O_BUTTON);
  // váltó: a PLC értékéből (1) → 0
  ui::Obj *tg = findObj(ui::O_BUTTON, 1);
  writes.clear(); send(tg->o, LV_EVENT_CLICKED);
  ok(writes.size() == 1 && writes[0].idx == 2 && writes[0].v == 0, "váltó gomb: 1 → 0");
  // csúszka: elengedéskor ír, lépésközre kerekítve
  ui::Obj *sl = findObj(ui::O_SLIDER);
  writes.clear(); send(sl->o, LV_EVENT_PRESSED); lv_slider_set_value(sl->o, 500, LV_ANIM_OFF); send(sl->o, LV_EVENT_RELEASED);
  ok(writes.size() == 1 && writes[0].idx == 5 && writes[0].v == 45, "csúszka: 0..90, közép = 45");
  // beviteli mező: számbillentyűzet, határ-ellenőrzés
  ui::Obj *in2 = findObj(ui::O_INPUT);
  send(in2->o, LV_EVENT_CLICKED); render();
  ok(ui::kbBox != nullptr, "beviteli mező: felugrik a számbillentyűzet");
  snprintf(p, sizeof p, "%s/panel_keyboard.ppm", out); savePpm(p);
  writes.clear(); lv_textarea_set_text(ui::kbTa, "120");
  lv_obj_t *kb = lv_obj_get_child(lv_obj_get_child(ui::kbBox, 0), 3);
  send(kb, LV_EVENT_READY);
  ok(writes.empty() && ui::kbBox && strstr(lv_label_get_text(ui::kbMsg), "Megengedett"), "beviteli mező: a határon kívüli értéket nem írja");
  lv_textarea_set_text(ui::kbTa, "55"); send(kb, LV_EVENT_READY);
  ok(writes.size() == 1 && writes[0].idx == 5 && writes[0].v == 55 && !ui::kbBox, "beviteli mező: 55 beírva, az ablak bezárul");
  // kapcsolat nélkül: tiltva, nem ír
  linkUp = false; ui::refresh(); render();
  writes.clear(); send(bt->o, LV_EVENT_PRESSED); send(bt->o, LV_EVENT_RELEASED); send(tg->o, LV_EVENT_CLICKED);
  ok(writes.empty(), "kapcsolat nélkül nem ír (és nem is enged el hamisan)");
  snprintf(p, sizeof p, "%s/panel_offline.ppm", out); savePpm(p);
  // visszaálláskor a beragadt (1-ben maradt) nyomógomb elengedése
  linkUp = true; setReg(0, 1); writes.clear(); ui::releaseStuck();
  ok(writes.size() == 1 && writes[0].idx == 0 && writes[0].v == 0, "visszaálláskor a PLC-ben 1-ben maradt nyomógomb 0-t kap");
  // képernyőváltó
  ui::Obj *nv = findObj(ui::O_NAV, 1);
  send(nv->o, LV_EVENT_CLICKED); render();
  ok(ui::curScreen == 1, "képernyőváltó: a következő képernyő");
  printf(fails ? "\nPanel-UI teszt: %d HIBA\n" : "\nPanel-UI teszt: minden rendben.\n", fails);
  return fails ? 1 : 0;
}
