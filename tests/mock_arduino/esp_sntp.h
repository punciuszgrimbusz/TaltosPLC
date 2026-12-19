#pragma once
// a firmware szintaxis-ellenőrzéséhez (g++ -fsyntax-only): az ESP-IDF SNTP-függvényeinek üres változata
#include <stdint.h>
#include <sys/time.h>
typedef void (*sntp_sync_time_cb_t)(struct timeval *tv);
inline void sntp_set_time_sync_notification_cb(sntp_sync_time_cb_t) {}
inline void esp_sntp_set_sync_interval(uint32_t) {}
inline void esp_sntp_stop() {}
inline void configTime(long, int, const char *, const char * = nullptr, const char * = nullptr) {}
