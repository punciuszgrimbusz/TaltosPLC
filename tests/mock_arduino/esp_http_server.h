// Az ESP-IDF esp_http_server.h utánzata a szintaxis-ellenőrzéshez.
#pragma once
#include <stddef.h>
#include <stdint.h>
#ifndef ESP_OK
#define ESP_OK 0
#endif
#ifndef ESP_FAIL
#define ESP_FAIL -1
#endif
typedef int esp_err_t;
typedef void *httpd_handle_t;
enum httpd_method_t { HTTP_GET = 1, HTTP_POST = 3, HTTP_OPTIONS = 6 };
struct httpd_req_t { int method; char uri[513]; size_t content_len; };
struct httpd_uri_t { const char *uri; httpd_method_t method; esp_err_t (*handler)(httpd_req_t *); void *user_ctx; };
struct httpd_config_t {
  unsigned task_priority; size_t stack_size; int core_id; size_t max_req_hdr_len; uint16_t max_open_sockets; bool lru_purge_enable;
  uint16_t recv_wait_timeout, send_wait_timeout; bool keep_alive_enable; int keep_alive_idle, keep_alive_interval, keep_alive_count;
  esp_err_t (*open_fn)(httpd_handle_t, int); bool (*uri_match_fn)(const char *, const char *, size_t);
};
#define HTTPD_DEFAULT_CONFIG() {}
#define HTTPD_SOCK_ERR_TIMEOUT -3
inline bool httpd_uri_match_wildcard(const char *, const char *, size_t) { return true; }
inline esp_err_t httpd_start(httpd_handle_t *, const httpd_config_t *) { return ESP_OK; }
inline esp_err_t httpd_stop(httpd_handle_t) { return ESP_OK; }
inline esp_err_t httpd_register_uri_handler(httpd_handle_t, const httpd_uri_t *) { return ESP_OK; }
inline esp_err_t httpd_req_get_hdr_value_str(httpd_req_t *, const char *, char *, size_t) { return ESP_FAIL; }
inline int httpd_req_recv(httpd_req_t *, char *, size_t n) { return (int)n; }
inline int httpd_send(httpd_req_t *, const char *, size_t n) { return (int)n; }
