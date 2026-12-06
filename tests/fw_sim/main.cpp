#include "Arduino.h"
#include "LittleFS.h"
uint8_t simGpio[64], simMode[64];
SerialC Serial; EspC ESP; LittleFSC LittleFS;
#include "../../firmware/TaltosPLC_Runtime/TaltosPLC_Runtime.ino"
int main() { setup(); for (;;) loop(); }
