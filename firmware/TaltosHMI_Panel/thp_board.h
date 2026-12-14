// Táltos HMI-panel – a 7"-os ESP32-S3 érintőpanel (800×480, RGB-interfész, GT911 érintés, CH422G I/O-bővítő) kezelése
// A lábkiosztás a gyártó nyilvános kapcsolási rajza szerint (ESP32-S3-Touch-LCD-7); saját kód, gyári mintakód nélkül.
// Licenc: MIT
#pragma once
#include <Arduino.h>
#include <Wire.h>
#include <esp_lcd_panel_ops.h>
#include <esp_lcd_panel_rgb.h>
#include <esp_heap_caps.h>

namespace board {

static const int LCD_W = 800, LCD_H = 480;
static const int I2C_SDA = 8, I2C_SCL = 9, TP_INT = 4;
static const int RS485_TX = 15, RS485_RX = 16;            // automatikus irányváltású adó-vevő a lapon
static const int SPI_MOSI = 11, SPI_SCK = 12, SPI_MISO = 13; // az SD-kártya SPI-buszja – a W5500 is erre kerülhet
static const int ETH_CS = 6;                                // W5500 CS a bővítő csatlakozón (IRQ nélkül, lekérdezéssel)

// CH422G: 0x24 = üzemmód (1: az IO0..7 kimenet), 0x38 = kimenetek. EXIO1 érintés-reset, EXIO2 háttérvilágítás,
// EXIO3 LCD-reset, EXIO4 SD-kártya CS (1 = nincs kiválasztva, hogy a W5500 használhassa a buszt), EXIO5 USB/CAN választó.
static uint8_t exio = 0;
static void exioWrite(uint8_t v) {
  exio = v;
  Wire.beginTransmission(0x24); Wire.write(0x01); Wire.endTransmission();
  Wire.beginTransmission(0x38); Wire.write(v); Wire.endTransmission();
}
static void backlight(bool on) { exioWrite(on ? (exio | 0x04) : (exio & ~0x04)); }

// ---------------------------------------------------------------- kijelző
static esp_lcd_panel_handle_t panel = nullptr;
static bool lcdInit() {
  esp_lcd_rgb_panel_config_t c;
  memset(&c, 0, sizeof c);
  c.clk_src = LCD_CLK_SRC_DEFAULT;
  c.timings.pclk_hz = 16 * 1000 * 1000;
  c.timings.h_res = LCD_W; c.timings.v_res = LCD_H;
  c.timings.hsync_pulse_width = 4; c.timings.hsync_back_porch = 8; c.timings.hsync_front_porch = 8;
  c.timings.vsync_pulse_width = 4; c.timings.vsync_back_porch = 8; c.timings.vsync_front_porch = 8;
  c.timings.flags.pclk_active_neg = 1;
  c.data_width = 16; c.bits_per_pixel = 16; c.num_fbs = 1;
  c.bounce_buffer_size_px = LCD_W * 10;   // a DMA belső RAM-ból olvas – a PSRAM-ot a rajzolás terhelheti, villódzás nélkül
  c.dma_burst_size = 64;
  c.hsync_gpio_num = 46; c.vsync_gpio_num = 3; c.de_gpio_num = 5; c.pclk_gpio_num = 7; c.disp_gpio_num = -1;
  // RGB565: D0..D4 = kék 3..7, D5..D10 = zöld 2..7, D11..D15 = vörös 3..7
  static const int d[16] = { 14, 38, 18, 17, 10, 39, 0, 45, 48, 47, 21, 1, 2, 42, 41, 40 };
  for (int i = 0; i < 16; i++) c.data_gpio_nums[i] = d[i];
  c.flags.fb_in_psram = 1;
  if (esp_lcd_new_rgb_panel(&c, &panel) != ESP_OK) return false;
  esp_lcd_panel_reset(panel);
  esp_lcd_panel_init(panel);
  return true;
}
// egy téglalap kirajzolása (a meghajtó a keretpufferbe másolja, utána a puffer újra használható)
static inline void lcdDraw(int x1, int y1, int x2, int y2, const void *px) { esp_lcd_panel_draw_bitmap(panel, x1, y1, x2 + 1, y2 + 1, px); }

// ---------------------------------------------------------------- érintés (GT911, I2C 0x5D)
static uint8_t tpAddr = 0x5D;
static bool tpWrite(uint16_t reg, const uint8_t *d, uint8_t n) {
  Wire.beginTransmission(tpAddr); Wire.write(reg >> 8); Wire.write(reg & 0xFF);
  for (uint8_t i = 0; i < n; i++) Wire.write(d[i]);
  return Wire.endTransmission() == 0;
}
static bool tpRead(uint16_t reg, uint8_t *d, uint8_t n) {
  Wire.beginTransmission(tpAddr); Wire.write(reg >> 8); Wire.write(reg & 0xFF);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)tpAddr, (int)n) != n) return false;
  for (uint8_t i = 0; i < n; i++) d[i] = Wire.read();
  return true;
}
static bool tpOk = false;
static void tpInit() {
  // reset: az INT láb alacsony a reset elengedésekor → 0x5D cím
  pinMode(TP_INT, OUTPUT); digitalWrite(TP_INT, LOW);
  exioWrite((exio & ~0x02));
  delay(20);
  exioWrite(exio | 0x02);
  delay(60);
  pinMode(TP_INT, INPUT);
  delay(50);
  uint8_t id[4] = { 0 };
  tpOk = tpRead(0x8140, id, 4);
  if (!tpOk) { tpAddr = 0x14; tpOk = tpRead(0x8140, id, 4); }
}
// az első érintési pont (true = érintve); a GT911 a panel felbontásában adja a koordinátát
static bool tpGet(int &x, int &y) {
  static bool last = false; static int lx = 0, ly = 0;
  static uint32_t lastMs = 0;
  if (!tpOk) return false;
  if (millis() - lastMs < 10) { x = lx; y = ly; return last; }
  lastMs = millis();
  uint8_t st = 0;
  if (!tpRead(0x814E, &st, 1)) return last;
  if (!(st & 0x80)) { x = lx; y = ly; return last; }   // nincs új adat
  uint8_t n = st & 0x0F;
  if (n) {
    uint8_t p[4];
    if (tpRead(0x8150, p, 4)) { lx = p[0] | (p[1] << 8); ly = p[2] | (p[3] << 8); }
  }
  uint8_t z = 0; tpWrite(0x814E, &z, 1);
  last = n > 0;
  if (lx >= LCD_W) lx = LCD_W - 1;
  if (ly >= LCD_H) ly = LCD_H - 1;
  x = lx; y = ly;
  return last;
}

static void begin() {
  Wire.begin(I2C_SDA, I2C_SCL, 400000);
  exioWrite(0x3C);   // LCD-reset fel, SD CS fel, USB-választó, érintés-reset még alacsony, háttérvilágítás be
  delay(20);
  tpInit();
  lcdInit();
}

}  // namespace board
