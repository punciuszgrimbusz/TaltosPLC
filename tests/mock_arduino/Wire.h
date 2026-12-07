// Minimális Wire-utánzat a szintaxis-ellenőrzéshez.
#pragma once
#include <stdint.h>
struct TwoWire {
  bool begin(int, int, uint32_t) { return true; }
  bool end() { return true; }
  void setTimeOut(uint16_t) {}
  void beginTransmission(uint8_t) {}
  size_t write(uint8_t) { return 1; }
  uint8_t endTransmission() { return 0; }
  uint8_t requestFrom(int, int n) { return (uint8_t)n; }
  int read() { return 0; }
};
extern TwoWire Wire;
