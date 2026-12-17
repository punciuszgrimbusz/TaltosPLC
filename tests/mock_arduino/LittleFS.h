#pragma once
#include <stdint.h>
#include <stddef.h>
struct File { explicit operator bool() const { return false; } uint32_t size() { return 0; } int read() { return -1; } size_t read(uint8_t *, size_t) { return 0; } bool seek(uint32_t) { return true; } size_t write(uint8_t) { return 1; } size_t write(const uint8_t *, size_t n) { return n; } void close() {} };
struct LittleFSC { bool begin(bool) { return true; } File open(const char *, const char *) { return File(); } bool exists(const char *) { return false; } bool remove(const char *) { return true; } bool rename(const char *, const char *) { return true; } };
extern LittleFSC LittleFS;
