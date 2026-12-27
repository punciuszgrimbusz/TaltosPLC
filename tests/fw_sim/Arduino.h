// Működő Arduino-utánzat: a firmware PC-n fut, a soros port = stdin/stdout.
// Csak tesztelésre (tests/firmware_protocol.test.js).
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <stdio.h>
#include <unistd.h>
#include <fcntl.h>
#include <time.h>
#include <poll.h>
#define HIGH 1
#define LOW 0
#define INPUT 1
#define OUTPUT 3
#define INPUT_PULLUP 5
#define ESP_ARDUINO_VERSION_MAJOR 3
#define CONFIG_IDF_TARGET_ESP32C6 1
#define ARDUINO_USB_CDC_ON_BOOT 1
extern uint8_t simGpio[64];
extern uint8_t simMode[64];
inline void pinMode(uint8_t p, uint8_t m) { simMode[p] = m; if (m == INPUT_PULLUP) simGpio[p] = 1; }
inline void digitalWrite(uint8_t p, uint8_t v) { simGpio[p] = v; }
inline uint16_t analogRead(uint8_t) { return 2048; }
inline void analogReadResolution(uint8_t) {}
inline uint64_t realUs() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (uint64_t)t.tv_sec * 1000000ull + t.tv_nsec / 1000; }
// TPLC_CLOCK_JUMP="utána_ms,ugrás_us": az indulás után ennyi ms-mal a rendszeróra egyszer ugrik (negatív = vissza) –
// a valódi ESP32-C6-on WiFi mellett megfigyelt esp_timer-ugrás utánzása
#include <stdlib.h>
#include <stdio.h>
inline uint64_t nowUs() {
  static uint64_t t0 = 0; static long long at = -1, jump = 0;
  uint64_t r = realUs();
  if (!t0) { t0 = r; const char *e = getenv("TPLC_CLOCK_JUMP"); if (e) { long long a, b; if (sscanf(e, "%lld,%lld", &a, &b) == 2) { at = a * 1000; jump = b; } } }
  // a fw_sim órája 300 s-ról indul, hogy egy visszaugrás se menjen 0 alá
  uint64_t t = r - t0 + 300000000ull;
  if (at >= 0 && (long long)(r - t0) >= at) t = (uint64_t)((long long)t + jump);
  return t;
}
#include <stdlib.h>
// TPLC_GPIO_PULSE="gpio,periódus_us,magas_us": a láb periodikus impulzust ad (pergés / zavarjel szimulálása)
inline int digitalRead(uint8_t p) {
  static int g = -2; static uint64_t per = 0, hi = 0;
  if (g == -2) { const char *e = getenv("TPLC_GPIO_PULSE"); g = -1; if (e) { unsigned long a, b, c; if (sscanf(e, "%lu,%lu,%lu", &a, &b, &c) == 3) { g = (int)a; per = b; hi = c; } } }
  if ((int)p == g && per) return (nowUs() % per) < hi ? 1 : 0;
  // TPLC_GPIO_WIRE="be,ki": a „be” láb össze van kötve a „ki” kimenettel – így látszik, mi jut ki valóban a lábra
  static int wi = -2, wo = -1;
  if (wi == -2) { const char *e = getenv("TPLC_GPIO_WIRE"); wi = -1; if (e && sscanf(e, "%d,%d", &wi, &wo) != 2) wi = -1; }
  if ((int)p == wi) return simGpio[wo];
  return simGpio[p];
}
inline uint32_t millis() { return (uint32_t)(nowUs() / 1000); }
// TPLC_SCAN_EXTRA_US: minden micros() hívás ennyit „késik” – így tesztelhető a ciklusidő-felügyelet
#include <stdlib.h>
inline uint32_t micros() {
  static uint64_t extra = 0; static long step = -1;
  if (step < 0) { const char *e = getenv("TPLC_SCAN_EXTRA_US"); step = e ? atol(e) : 0; }
  extra += (uint64_t)step;
  return (uint32_t)(nowUs() + extra);
}
inline void delay(uint32_t ms) { usleep(ms * 1000); }
inline void rgbLedWrite(uint8_t, uint8_t, uint8_t, uint8_t) {}
struct SerialC {
  uint8_t buf[8192]; int n = 0, r = 0;
  void begin(unsigned long) { fcntl(0, F_SETFL, fcntl(0, F_GETFL) | O_NONBLOCK); }
  size_t setRxBufferSize(size_t s) { return s; }
  void fill() { if (r >= n) { r = n = 0; } int k = ::read(0, buf + n, sizeof buf - n); if (k > 0) n += k; if (k == 0) _exit(0); }
  int available() { fill(); return n - r; }
  int read() { if (r < n) return buf[r++]; return -1; }
  size_t write(const uint8_t *p, size_t k) { size_t w = 0; while (w < k) { ssize_t x = ::write(1, p + w, k - w); if (x > 0) w += x; } return k; }
};
extern SerialC Serial;
#include "HardwareSerial1.h"
struct EspC { const char *getChipModel() { return "SIM-C6"; } uint16_t getChipRevision() { return 2; } };
extern EspC ESP;
