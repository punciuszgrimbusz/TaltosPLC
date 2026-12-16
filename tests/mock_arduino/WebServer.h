#pragma once
#include "WiFi.h"
#include "LittleFS.h"
enum HTTPMethod { HTTP_ANY = 0, HTTP_GET = 1, HTTP_POST = 3, HTTP_OPTIONS = 6 };
struct WebServer {
  explicit WebServer(int) {}
  void collectHeaders(const char **, size_t) {}
  void onNotFound(void (*)()) {}
  void begin() {}
  void handleClient() {}
  HTTPMethod method() { return HTTP_GET; }
  String uri() { return String("/"); }
  String arg(const char *) { return String(); }
  String header(const char *) { return String(); }
  void sendHeader(const char *, const char *) {}
  void sendHeader(const char *, const String &) {}
  void send(int, const char *, const String &) {}
  size_t streamFile(File &, const char *) { return 0; }
};
