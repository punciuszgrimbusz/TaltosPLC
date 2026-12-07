#pragma once
// esp_reset_reason utánzat: a TPLC_RESET környezeti változóval szimulálható a watchdog-újraindítás
#include <stdlib.h>
#include <string.h>
typedef enum { ESP_RST_UNKNOWN, ESP_RST_POWERON, ESP_RST_EXT, ESP_RST_SW, ESP_RST_PANIC, ESP_RST_INT_WDT, ESP_RST_TASK_WDT, ESP_RST_WDT } esp_reset_reason_t;
inline esp_reset_reason_t esp_reset_reason() {
  const char *r = getenv("TPLC_RESET");
  if (r && !strcmp(r, "wdt")) return ESP_RST_TASK_WDT;
  if (r && !strcmp(r, "panic")) return ESP_RST_PANIC;
  return ESP_RST_POWERON;
}
