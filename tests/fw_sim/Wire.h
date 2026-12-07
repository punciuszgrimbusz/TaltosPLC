// ADS1115-emuláció a PC-s firmware-teszthez.
// TPLC_ADS_V="v0,v1,v2,v3": a sorkapocson lévő feszültség (V) az A0..A3 csatornán; a modul a 47k/10k osztó után mér.
// Csak a 0x48 címen válaszol (más címre NACK – így a „nincs bekötve” eset is tesztelhető).
#pragma once
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <math.h>
struct TwoWire {
  uint8_t addr = 0, buf[8]; int n = 0, rd = 0, rn = 0; uint8_t ptr = 0; uint16_t cfg = 0; uint8_t out[2];
  double v[4] = { 0, 0, 0, 0 };
  bool begin(int, int, uint32_t) {
    const char *e = getenv("TPLC_ADS_V");
    if (e) sscanf(e, "%lf,%lf,%lf,%lf", &v[0], &v[1], &v[2], &v[3]);
    return true;
  }
  bool end() { return true; }
  void setTimeOut(uint16_t) {}
  void beginTransmission(uint8_t a) { addr = a; n = 0; }
  size_t write(uint8_t b) { if (n < 8) buf[n++] = b; return 1; }
  uint8_t endTransmission() {
    if (addr != 0x48) return 2;               // NACK
    if (n >= 1) ptr = buf[0];
    if (n >= 3 && ptr == 1) cfg = (buf[1] << 8) | buf[2];
    return 0;
  }
  uint8_t requestFrom(int a, int k) {
    if (a != 0x48) return 0;
    int16_t raw = 0;
    if (ptr == 0) {
      int ch = ((cfg >> 12) & 7) - 4; if (ch < 0) ch = 0;
      double vadc = v[ch] * 10.0 / 57.0;
      double r = vadc / (2.048 / 32768.0);
      if (r > 32767) r = 32767; if (r < -32768) r = -32768;
      raw = (int16_t)lround(r);
    } else raw = (int16_t)cfg;
    out[0] = (uint8_t)((uint16_t)raw >> 8); out[1] = (uint8_t)(raw & 0xFF); rd = 0; rn = k > 2 ? 2 : k;
    return (uint8_t)rn;
  }
  int read() { return rd < rn ? out[rd++] : -1; }
};
extern TwoWire Wire;
