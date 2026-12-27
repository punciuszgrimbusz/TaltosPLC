// Minimális Arduino-utánzat a firmware PC-s szintaxis-ellenőrzéséhez (nem fut, csak fordul).
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#define HIGH 1
#define LOW 0
#define INPUT 1
#define OUTPUT 3
#define INPUT_PULLUP 5
#define ESP_ARDUINO_VERSION_MAJOR 3
#define CONFIG_IDF_TARGET_ESP32C6 1
#define ARDUINO_USB_CDC_ON_BOOT 1
inline void pinMode(uint8_t, uint8_t) {}
inline void digitalWrite(uint8_t, uint8_t) {}
inline int digitalRead(uint8_t) { return 0; }
inline uint16_t analogRead(uint8_t) { return 0; }
inline void analogReadResolution(uint8_t) {}
inline uint32_t millis() { return 0; }
inline uint32_t micros() { return 0; }
inline void delay(uint32_t) {}
inline void rgbLedWrite(uint8_t, uint8_t, uint8_t, uint8_t) {}
struct SerialC { void begin(unsigned long) {} void flush() {} int availableForWrite() { return 0; } size_t setTxBufferSize(size_t n) { return n; } size_t setRxBufferSize(size_t n) { return n; } int available() { return 0; } int read() { return -1; } size_t write(const uint8_t *, size_t n) { return n; } };
extern SerialC Serial;
struct HWCDC { static bool isPlugged() { return true; } };
// Modbus RTU (Serial1, RS485 félduplex mód)
#define SERIAL_8N1 0x800001c
#define SERIAL_8E1 0x800001e
#define SERIAL_8O1 0x800001f
#define SERIAL_8N2 0x800003c
enum uart_mode_t { UART_MODE_UART = 0, UART_MODE_RS485_HALF_DUPLEX = 1 };
struct HardwareSerial {
  void begin(unsigned long, uint32_t = SERIAL_8N1, int8_t = -1, int8_t = -1) {}
  void end() {}
  bool setPins(int8_t, int8_t, int8_t = -1, int8_t = -1) { return true; }
  bool setMode(uart_mode_t) { return true; }
  int available() { return 0; }
  int read() { return -1; }
  size_t write(const uint8_t *, size_t n) { return n; }
  void onReceive(void (*)(), bool = false) {}
  bool setRxTimeout(uint8_t) { return true; }
  size_t setRxBufferSize(size_t n) { return n; }
};
extern HardwareSerial Serial1;
struct EspC { const char *getChipModel() { return "ESP32-C6"; } uint16_t getChipRevision() { return 2; } uint32_t getFreeHeap() { return 0; } uint32_t getMinFreeHeap() { return 0; } void restart() {} };
extern EspC ESP;

// esp_timer (óravédő)
inline int64_t esp_timer_get_time() { return 0; }
