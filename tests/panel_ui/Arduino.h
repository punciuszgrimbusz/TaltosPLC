// Minimális Arduino-felület a panel-firmware megjelenítési rétegének (thp_ui.h) PC-s teszteléséhez
#pragma once
#include <stdint.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string>
#include <algorithm>
using std::min; using std::max;
extern uint32_t fakeMs;
static inline uint32_t millis() { return fakeMs; }
#define HEX 16
class String {
 public:
  std::string s;
  String() {}
  String(const char *c) : s(c ? c : "") {}
  String(const std::string &x) : s(x) {}
  String(int v) : s(std::to_string(v)) {}
  String(unsigned v) : s(std::to_string(v)) {}
  String(long v) : s(std::to_string(v)) {}
  String(unsigned long v, int base = 10) { char b[24]; snprintf(b, sizeof b, base == 16 ? "%lx" : "%lu", v); s = b; }
  String(double v, int dec) { char b[48]; snprintf(b, sizeof b, "%.*f", dec, v); s = b; }
  const char *c_str() const { return s.c_str(); }
  unsigned length() const { return (unsigned)s.size(); }
  int indexOf(char c) const { auto p = s.find(c); return p == std::string::npos ? -1 : (int)p; }
  String substring(unsigned a, unsigned b) const { return String(s.substr(a, b - a)); }
  String &operator+=(const String &o) { s += o.s; return *this; }
  String &operator+=(const char *o) { s += o; return *this; }
  bool operator==(const String &o) const { return s == o.s; }
  bool operator==(const char *o) const { return s == o; }
  friend String operator+(const String &a, const String &b) { return String(a.s + b.s); }
  friend String operator+(const String &a, const char *b) { return String(a.s + b); }
  friend String operator+(const char *a, const String &b) { return String(std::string(a) + b.s); }
};
