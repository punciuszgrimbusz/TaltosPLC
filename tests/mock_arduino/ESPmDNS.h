#pragma once
#include "WiFi.h"
struct MDNSC { bool begin(const char *) { return true; } void end() {} bool addService(const char *, const char *, int) { return true; } IPAddress queryHost(const char *, uint32_t = 2000) { return IPAddress(); } };
extern MDNSC MDNS;
