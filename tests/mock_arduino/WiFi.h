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
struct IPAddress {
  uint8_t b[4] = { 0, 0, 0, 0 };
  IPAddress() {}
  explicit IPAddress(uint32_t v) { b[0] = v; b[1] = v >> 8; b[2] = v >> 16; b[3] = v >> 24; }
  IPAddress(uint8_t a, uint8_t c, uint8_t d, uint8_t e) { b[0] = a; b[1] = c; b[2] = d; b[3] = e; }
  uint8_t operator[](int i) const { return b[i]; }
  operator uint32_t() const { return (uint32_t)b[0] | ((uint32_t)b[1] << 8) | ((uint32_t)b[2] << 16) | ((uint32_t)b[3] << 24); }
};
enum { WL_CONNECTED = 3 };
enum { WIFI_SCAN_RUNNING = -1, WIFI_SCAN_FAILED = -2 };
enum wifi_auth_mode_t { WIFI_AUTH_OPEN = 0 };
enum wifi_power_t { WIFI_POWER_15dBm = 60 };
enum wifi_mode_t { WIFI_OFF = 0, WIFI_STA = 1, WIFI_AP = 2, WIFI_AP_STA = 3 };
struct WiFiC {
  bool mode(wifi_mode_t) { return true; }
  bool setHostname(const char *) { return true; }
  bool setSleep(bool) { return true; }
  bool setTxPower(wifi_power_t) { return true; }
  int begin(const char *, const char *) { return 0; }
  bool disconnect(bool) { return true; }
  bool softAPdisconnect(bool) { return true; }
  bool softAP(const char *, const char *) { return true; }
  bool softAPConfig(IPAddress, IPAddress, IPAddress) { return true; }
  bool config(IPAddress, IPAddress, IPAddress, IPAddress = IPAddress()) { return true; }
  int status() { return 0; }
  IPAddress localIP() { return IPAddress(); }
  IPAddress softAPIP() { return IPAddress(); }
  int8_t RSSI() { return 0; }
  uint8_t *macAddress(uint8_t *m) { return m; }
  wifi_mode_t getMode() { return WIFI_OFF; }
  int16_t scanNetworks(bool, bool) { return WIFI_SCAN_FAILED; }
  int16_t scanComplete() { return 0; }
  void scanDelete() {}
  String SSID(uint8_t) { return String(""); }
  int32_t RSSI(uint8_t) { return 0; }
  wifi_auth_mode_t encryptionType(uint8_t) { return WIFI_AUTH_OPEN; }
  int32_t channel(uint8_t) { return 0; }
  uint8_t softAPgetStationNum() { return 0; }
  void persistent(bool) {}
};
extern WiFiC WiFi;
// FreeRTOS-utánzat
typedef void *SemaphoreHandle_t;
typedef int BaseType_t;
typedef void *TaskHandle_t;
inline uint32_t uxTaskGetStackHighWaterMark(TaskHandle_t) { return 0; }
typedef struct { int x; } portMUX_TYPE;
#define portMUX_INITIALIZER_UNLOCKED { 0 }
#define pdTRUE 1
#define configTICK_RATE_HZ 1000
#define pdMS_TO_TICKS(x) (x)
inline void taskENTER_CRITICAL(portMUX_TYPE *) {}
inline void taskEXIT_CRITICAL(portMUX_TYPE *) {}
inline SemaphoreHandle_t xSemaphoreCreateBinary() { return nullptr; }
inline SemaphoreHandle_t xSemaphoreCreateRecursiveMutex() { return nullptr; }
inline BaseType_t xSemaphoreTakeRecursive(SemaphoreHandle_t, uint32_t) { return 1; }
inline BaseType_t xSemaphoreGiveRecursive(SemaphoreHandle_t) { return 1; }
inline BaseType_t xSemaphoreTake(SemaphoreHandle_t, uint32_t) { return 1; }
inline BaseType_t xSemaphoreGive(SemaphoreHandle_t) { return 1; }
inline void vTaskDelay(uint32_t) {}
inline void vTaskPrioritySet(void *, int) {}
inline uint32_t xTaskGetTickCount() { return 0; }
#define portMAX_DELAY 0xFFFFFFFFu
inline uint32_t ulTaskNotifyTake(BaseType_t, uint32_t) { return 1; }
inline BaseType_t xTaskNotifyGive(TaskHandle_t) { return 1; }
inline BaseType_t xTaskCreate(void (*)(void *), const char *, uint32_t, void *, int, void *) { return 1; }
inline BaseType_t xTaskCreatePinnedToCore(void (*)(void *), const char *, uint32_t, void *, int, void *, int) { return 1; }
// Modbus TCP kliens (HMI-panelek, 0.4.2)
struct WiFiClient {
  bool connect(IPAddress, uint16_t, int32_t) { return false; }
  uint8_t connected() { return 0; }
  int available() { return 0; }
  int read() { return -1; }
  size_t write(const uint8_t *, size_t n) { return n; }
  void stop() {}
  void setNoDelay(bool) {}
  explicit operator bool() { return false; }
};
// Modbus TCP szerver (TáltosNet, fw 0.5.0)
struct WiFiServer {
  explicit WiFiServer(uint16_t) {}
  void begin() {}
  void end() {}
  void setNoDelay(bool) {}
  WiFiClient accept() { return WiFiClient(); }
};
