#pragma once
#include <stdio.h>
#include <string>
#include <stdlib.h>
struct File {
  FILE *f = nullptr;
  explicit operator bool() const { return f != nullptr; }
  uint32_t size() { long p = ftell(f); fseek(f, 0, SEEK_END); long s = ftell(f); fseek(f, p, SEEK_SET); return (uint32_t)s; }
  int read() { return fgetc(f); }
  size_t read(uint8_t *b, size_t n) { return fread(b, 1, n, f); }
  bool seek(uint32_t pos) { return fseek(f, (long)pos, SEEK_SET) == 0; }
  size_t write(uint8_t c) { return fwrite(&c, 1, 1, f); }
  size_t write(const uint8_t *b, size_t n) { return fwrite(b, 1, n, f); }
  void close() { if (f) fclose(f); f = nullptr; }
};
struct LittleFSC {
  std::string dir;
  bool begin(bool) { const char *d = getenv("TPLC_FS"); dir = d ? d : "/tmp"; return true; }
  File open(const char *path, const char *mode) { File x; x.f = fopen((dir + path).c_str(), mode[0] == 'w' ? "wb" : "rb"); return x; }
  bool exists(const char *path) { FILE *f = fopen((dir + path).c_str(), "rb"); if (f) fclose(f); return f != nullptr; }
  bool remove(const char *path) { return ::remove((dir + path).c_str()) == 0; }
  bool rename(const char *a, const char *b) { return ::rename((dir + a).c_str(), (dir + b).c_str()) == 0; }
};
extern LittleFSC LittleFS;
