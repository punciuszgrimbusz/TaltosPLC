#pragma once
struct MDNSC { bool begin(const char *) { return true; } void end() {} bool addService(const char *, const char *, int) { return true; } };
extern MDNSC MDNS;
