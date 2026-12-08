// Minimális WiFi-utánzat a szintaxis-ellenőrzéshez.
#pragma once
#include "Arduino.h"
#include <string>
struct String {
  std::string s;
  String() {}
  String(const char *c) : s(c ? c : "") {}
  const char *c_str() const { return s.c_str(); }
  size_t length() const { return s.size(); }
};
struct IPAddress { uint8_t b[4] = { 0, 0, 0, 0 }; uint8_t operator[](int i) const { return b[i]; } };
enum { WL_CONNECTED = 3 };
enum wifi_mode_t { WIFI_OFF = 0, WIFI_STA = 1, WIFI_AP = 2, WIFI_AP_STA = 3 };
struct WiFiC {
  bool mode(wifi_mode_t) { return true; }
  bool setHostname(const char *) { return true; }
  bool setSleep(bool) { return true; }
  int begin(const char *, const char *) { return 0; }
  bool disconnect(bool) { return true; }
  bool softAPdisconnect(bool) { return true; }
  bool softAP(const char *, const char *) { return true; }
  int status() { return 0; }
  IPAddress localIP() { return IPAddress(); }
  IPAddress softAPIP() { return IPAddress(); }
  int8_t RSSI() { return 0; }
  uint8_t *macAddress(uint8_t *m) { return m; }
};
extern WiFiC WiFi;
// FreeRTOS-utánzat
typedef void *SemaphoreHandle_t;
typedef int BaseType_t;
typedef struct { int x; } portMUX_TYPE;
#define portMUX_INITIALIZER_UNLOCKED { 0 }
#define pdTRUE 1
#define pdMS_TO_TICKS(x) (x)
inline void taskENTER_CRITICAL(portMUX_TYPE *) {}
inline void taskEXIT_CRITICAL(portMUX_TYPE *) {}
inline SemaphoreHandle_t xSemaphoreCreateBinary() { return nullptr; }
inline BaseType_t xSemaphoreTake(SemaphoreHandle_t, uint32_t) { return 1; }
inline BaseType_t xSemaphoreGive(SemaphoreHandle_t) { return 1; }
inline void vTaskDelay(uint32_t) {}
inline BaseType_t xTaskCreate(void (*)(void *), const char *, uint32_t, void *, int, void *) { return 1; }
inline BaseType_t xTaskCreatePinnedToCore(void (*)(void *), const char *, uint32_t, void *, int, void *, int) { return 1; }
