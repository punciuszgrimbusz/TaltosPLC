#pragma once
// a firmware szintaxis-ellenőrzéséhez (g++ -fsyntax-only): az ESP-IDF OTA-függvényeinek üres változata
#include <stdint.h>
#include <stddef.h>
typedef int esp_err_t;
#ifndef ESP_OK
#define ESP_OK 0
#endif
typedef uint32_t esp_ota_handle_t;
typedef struct { uint32_t address, size; } esp_partition_t;
#define OTA_WITH_SEQUENTIAL_WRITES 0xfffffffe
inline const esp_partition_t *esp_ota_get_next_update_partition(const esp_partition_t *) { return nullptr; }
inline esp_err_t esp_ota_begin(const esp_partition_t *, size_t, esp_ota_handle_t *) { return 0; }
inline esp_err_t esp_ota_write(esp_ota_handle_t, const void *, size_t) { return 0; }
inline esp_err_t esp_ota_end(esp_ota_handle_t) { return 0; }
inline esp_err_t esp_ota_abort(esp_ota_handle_t) { return 0; }
inline esp_err_t esp_ota_set_boot_partition(const esp_partition_t *) { return 0; }
inline esp_err_t esp_partition_read(const esp_partition_t *, size_t, void *, size_t) { return 0; }
