// Minimális ETH-utánzat (W5500, fw 0.16.0) a szintaxis-ellenőrzéshez: g++ … -DCONFIG_IDF_TARGET_ESP32S3
#pragma once
#include "WiFi.h"
enum eth_phy_type_t { ETH_PHY_W5500 = 1 };
enum spi_host_device_t { SPI1_HOST, SPI2_HOST, SPI3_HOST };
struct EthC {
  bool begin(eth_phy_type_t, int32_t, int, int, int, spi_host_device_t, int, int, int, uint8_t) { return true; }
  void end() {}
  void setPollPeriod(uint32_t) {}
  bool setHostname(const char *) { return true; }
  bool config(IPAddress, IPAddress, IPAddress, IPAddress = IPAddress()) { return true; }
  bool setDefault() { return true; }
  bool connected() { return false; }
  bool hasIP() { return false; }
  uint16_t linkSpeed() { return 100; }
  bool fullDuplex() { return true; }
  uint8_t *macAddress(uint8_t *m) { return m; }
  IPAddress localIP() { return IPAddress(); }
};
extern EthC ETH;
struct NetworkC { bool begin() { return true; } };
extern NetworkC Network;
