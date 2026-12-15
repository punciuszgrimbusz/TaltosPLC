#define TPLC_SIM 1
#include "Arduino.h"
#include "LittleFS.h"
uint8_t simGpio[64], simMode[64];
SerialC Serial; HardwareSerial Serial1; EspC ESP; LittleFSC LittleFS;
#include "Wire.h"
TwoWire Wire;
#include "../../firmware/TaltosPLC_Runtime/TaltosPLC_Runtime.ino"
int main() { setup(); for (;;) { loop(); Serial1.simTick(); } }
