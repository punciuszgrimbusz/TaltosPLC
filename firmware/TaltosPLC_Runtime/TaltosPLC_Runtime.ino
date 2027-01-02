/*
 * TaltosPLC Runtime - ESP32 firmware
 *
 * Ezt a programot EGYSZER kell feltölteni az ESP32-re (Arduino IDE-vel, vagy
 * később a TaltosPLC Studio "Firmware telepítése" gombjával). Utána a létra/FBD
 * programokat a TaltosPLC Studio tölti le USB-n keresztül, újrafordítás nélkül.
 *
 * Arduino IDE beállítások:
 *   - Alaplapkezelő: "esp32" by Espressif Systems, 3.x verzió
 *   - Alaplap: ESP32C6 Dev Module (C6 SuperMini-hez), vagy a saját lapod
 *   - Tools > USB CDC On Boot: Enabled   (C3/C6/S3 natív USB esetén KÖTELEZŐ)
 *   - Tools > Partition Scheme: Default (SPIFFS-sel) – a program a LittleFS-be kerül
 *
 * Licenc: MIT
 */
#include <Arduino.h>
#include <LittleFS.h>
#include <Wire.h>
#include <math.h>
#include "esp_task_wdt.h"
#include "esp_system.h"
#include <stdio.h>
#include "tplc_vm.h"
#include "tplc_net.h"
#include "tplc_modbus.h"
#include "tplc_hmimap.h"
// Hálózat (WiFi + webes HMI): a valódi lapon. A PC-s szimulációban (TPLC_SIM) a HTTP-réteg helyett
// a C_NET_SIM soros parancs hívja ugyanazt a magot (tplc_net.h), így a biztonsági logika is tesztelhető.
#if !defined(TPLC_SIM) && !defined(TPLC_NO_NET)
#define TPLC_NET 1
#include <WiFi.h>
#include "esp_mac.h"
#include <ESPmDNS.h>
#include <esp_http_server.h>
#include <lwip/sockets.h>
#include "esp_random.h"
#include "esp_sntp.h"
#endif
// Vezetékes Ethernet (W5500 SPI-n, fw 0.16.0). Az Arduino-ESP32 Ethernet-meghajtója kb. 85–95 kB: az S3 és a klasszikus ESP32
// 1,25 MB-os alkalmazás-partíciójába belefér, a C6-éba és a C3-éba nem (2026-12-25: 105 % és 103 %), ezért ott nincs benne.
#if TPLC_NET && (defined(CONFIG_IDF_TARGET_ESP32S3) || defined(CONFIG_IDF_TARGET_ESP32))
#define TPLC_ETH 1
#include <ETH.h>
#include "driver/spi_master.h"
#if defined(CONFIG_IDF_TARGET_ESP32)
#define TPLC_ETH_HOST SPI3_HOST   // VSPI: az ajánlott 18 / 19 / 23 / 5 lábak a saját lábai
#else
#define TPLC_ETH_HOST SPI2_HOST
#endif
#endif
#include <sys/time.h>
// Firmware-frissítés hálózaton (OTA, fw 0.6.0): a másik alkalmazás-partícióba ír (Default partíciós séma: app0/app1)
#if !defined(TPLC_SIM)
#include "esp_ota_ops.h"
#endif

#define TPLC_FW_VERSION "0.18.1"

#if (defined(CONFIG_IDF_TARGET_ESP32C6) || defined(CONFIG_IDF_TARGET_ESP32C3)) && defined(ARDUINO_USB_CDC_ON_BOOT) && !ARDUINO_USB_CDC_ON_BOOT
#error "Állítsd be: Tools > USB CDC On Boot > Enabled  (különben a soros port nem az USB-n lesz). Ha a lapodon külön USB-UART chip van, ezt a sort törölheted."
#endif

// a soros port a lapka beépített USB Serial/JTAG egysége (C6, C3, S3)
#if !defined(TPLC_SIM) && defined(ARDUINO_USB_CDC_ON_BOOT) && ARDUINO_USB_CDC_ON_BOOT && defined(ARDUINO_USB_MODE) && ARDUINO_USB_MODE
#define TPLC_HWCDC 1
#else
#define TPLC_HWCDC 0
#endif

using namespace tplc;

// --------------------------------------------------------------------------
// Állapot
// --------------------------------------------------------------------------
enum PlcState : uint8_t { ST_STOP = 0, ST_RUN = 1, ST_FAULT = 2 };

static VM vm;
static uint8_t progBuf[16384];
static uint32_t progLen = 0;
// letöltési puffer: csak letöltés közben foglalt (0.3.8, kupacon) – 16 kB-tal több szabad RAM futás közben,
// és a klasszikus ESP32 statikus DRAM-jában is marad tartalék
static const uint32_t DL_MAX = 16384;
static uint8_t *dlBuf = nullptr;
static uint32_t dlSize = 0, dlGot = 0;
static bool dlActive = false;

static ImageInfo info;
static bool hasProg = false;
static PlcState state = ST_STOP;
static uint8_t minCycleMs = 0;            // 0 = szabadon futó ciklus (S7-1200 alapértelmezés)
static uint16_t maxCycleMs = 150;
static uint8_t commLoad = 20;          // kommunikációs terhelés, % (0.16.5, commPlan)
static uint32_t timeErrs = 0;             // időhiba-OB-hívások (fw 0.13.0)         // ciklusidő-felügyelet (S7-1200 alapérték: 150 ms)
// Rendszer-watchdog: a PLC-ciklust (a loop taszkot) figyeli, nem az üresjárati taszkot – így a ciklus
// szabadon futhat. Ha a firmware maga akadna el, ennyi idő után hardveres újraindítás jön.
static const uint32_t SYS_WDT_MS = 3000;
static PinMap pins[64];
static uint8_t pinCount = 0;
static int statusGpio = -1;

static uint32_t lastCycleMs = 0, cycleLastUs = 0, cycleMaxUs = 0, scanCount = 0;
// ciklusidő-felügyelet kezdete: a ciklus elején, a RE_TRIGR utasítás (fw 0.4.0) újraindítja
static uint64_t wdStartUs = 0;
static uint8_t stateWhy = 0;   // az állapotváltás oka a naplóban (1 = STP utasítás)
// Diagnosztika (0.3.3): mikor volt a max. ciklusidő (üzemidő ms), az a WiFi átkapcsolása közben volt-e,
// és hány ciklusidő-túllépést tűrtünk el, mert a WiFi-rádió (újra)indítása foglalta a processzort.
static uint32_t cycleMaxAtMs = 0, sysOverruns = 0, diagWinMaxUs = 0;
static bool cycleMaxNet = false;
// A WiFi-rádió indítása/átkapcsolása (PHY-kalibrálás, keresés) egymagos lapkán (C6, C3) a PLC-ciklusnál magasabb
// prioritású rendszertaszkokban több tíz–száz ms-ig foglalja a processzort; ezt a hálózati taszk jelzi.
// Ilyenkor a ciklusidő-túllépés 1 s-ig nem állítja le a CPU-t (számoljuk), e fölött viszont igen.
static volatile uint32_t netBusyUntil = 0;
static volatile bool netBusySet = false;
static const uint32_t NETBUSY_MAX_US = 1000000;
static bool firstScan = false;  // az első ciklus RUN után: OB100 (Startup) fut

static const char *PROG_FILE = "/program.tplc";
static const char *RUN_FILE = "/autorun";
static const char *RETAIN_FILE = "/retain.bin", *RETAIN_TMP = "/retain.tmp";
// --- remanens adatok ---
static uint32_t retainLastSave = 0, retainLastCrc = 0;
static bool retainDirtyKnown = false;
// --- bemeneti szűrés (lábanként) és tápkimaradás-érzékelés ---
static uint8_t diStable[64], diCand[64];
static uint32_t diSince[64];
static bool pfActive = false;
// --- külső analóg bemenetek: ADS1115 az I2C-n, háttérben, csatornánként egymás után ---
struct AixCh { uint16_t ibyte; uint8_t addr, ch, mode; float gain; int16_t offMv; int16_t value; };
static AixCh aix[16];
static uint8_t aixCount = 0, aixCur = 0;
static bool aixBusy = false, wireOn = false;
static uint8_t wireSda = 0xFF, wireScl = 0xFF;
static uint32_t aixStartUs = 0;
static const uint32_t AIX_CONV_US = 6000;   // 250 SPS → kb. 4 ms átalakítás + tartalék
// --- Modbus RTU master (0.3.9): RS485 a Serial1-en (TX, RX, DE lábak a programképből), a kupacon ---
struct MbPort {
  int available() { return Serial1.available(); }
  int read() { return Serial1.read(); }
  void write(const uint8_t *b, size_t k) { Serial1.write(b, k); }
};
static tmb::Master *mb = nullptr;
static bool mbUartOn = false;
// --- HMI-panelek (0.4.2, tplc_hmimap.h + tplc_modbus.h): a PROFINET IO controller mintájára a PLC a vezérlő, a panel az
// eszköz (Modbus slave RTU-n, Modbus TCP szerver WiFin/Etherneten); a PLC ciklikusan beírja a HMI-változók értékét, és
// lekéri a kezelő írásait. Minden panelnek saját HMI-je van (fw 0.4.3): a panel elvárt változótáblája (fehérlista +
// aláírás) a programkép 'HPT1' függelékéből jön – a webes HMI /hmi.tags-étől független. Csak a loop taszk éri el
// (letöltés, ciklushatár), a táblák a kupacon vannak, és csak akkor foglalnak memóriát, ha van panel.
struct PanelTab { thm::Map m; tnet::Tag t[1]; };   // a t[] a tényleges darabszámmal foglalva
static const uint8_t MAX_PTABS = 20;               // legfeljebb 16 RS485-ös + 4 hálózati panel
static PanelTab *ptabs[MAX_PTABS];
static uint8_t ptabN = 0, ptabRtu = 0;             // táblák száma; ebből az RS485-ösök (a hálózatiak utánuk jönnek)
struct VmMem { uint8_t *area(uint8_t a, uint16_t &size) { return vm.areaPtr(a, size); } };
struct LoopHmi : tmb::HmiIO {
  uint8_t k = 0;
  PanelTab *tab() { return k < ptabN ? ptabs[k] : nullptr; }
  bool ready() override { return tab() != nullptr; }
  uint16_t nTags() override { PanelTab *p = tab(); return p ? p->m.n : 0; }
  uint16_t nRegs() override { PanelTab *p = tab(); return p ? p->m.regs : 0; }
  uint32_t sig() override { PanelTab *p = tab(); return p ? p->m.sig : 0; }
  void readVals(uint16_t rel, uint16_t cnt, uint8_t *out) override { VmMem mem; PanelTab *p = tab(); if (p) thm::readVals(p->m, mem, rel, cnt, out); else memset(out, 0, cnt * 2); }
  uint8_t writeTag(uint16_t idx, const uint8_t *v, uint8_t nregs) override { VmMem mem; PanelTab *p = tab(); return p ? thm::writeTagIdx(p->m, mem, idx, v, nregs) : thm::EX_ADDR; }
  uint16_t plcState() override { return state; }
  uint16_t beat() override { return (uint16_t)scanCount; }
};
static LoopHmi loopHmis[MAX_PTABS];
static tmb::HmiIO *loopHmiList[MAX_PTABS];
// HMI-panelek TCP-n ('HMP1' függelék): a hálózati taszk a kliens (502-es port), a PLC-memóriát a postafiókon át,
// a ciklushatáron éri el. Az állapotbájtot (mint a Modbus-tételeknél) a readInputs másolja az I-területre.
struct TcpPanel { uint8_t ip[4]; uint16_t port, per, st; char name[27]; };
static TcpPanel tcpPanels[4];
static uint8_t tcpPanelN = 0;
static uint16_t tcpPanelTmo = 500;
static volatile uint32_t tcpPanelGen = 0;         // a beállítás változott (letöltés) → a hálózati taszk újraolvassa
static volatile uint8_t tcpPanelSt[4] = { 0xFF, 0xFF, 0xFF, 0xFF };
#if TPLC_NET
struct HpConn { WiFiClient c; uint32_t ip, nextMs, okMs; uint8_t fails; uint16_t tid; };   // a hálózati taszk kapcsolatai
#endif
// --- Eszközök közti kommunikáció (fw 0.5.0) – Modbus a gerinc, a PROFIBUS/PROFINET az ihlet:
//  TáltosBus-eszköz: a PLC Modbus RTU slave az RS485-ön (a programkép 'MBS1' függeléke szerint, a loop-ban, a ciklushatáron);
//  TáltosNet-szerver: Modbus TCP (502) a hálózati taszkban, a kérés a postafiókon át a ciklushatáron fut;
//  TáltosNet-master: a hozzá kötött slave PLC-k ('MBT1') ciklikus lekérdezése a hálózati taszkban (a PLC a kliens);
//  PUT/GET ('PGC1'): a GET/PUT utasítás kérései RS485-ön (a tmb::Master soron kívüli kérése) vagy TCP-n (hálózati taszk).
// A hálózati réteg (WiFiClient / WiFiServer) az Arduino-ESP32 3.x-ben a NetworkClient/NetworkServer neve: bármely lwIP-
// interfészen működik, így a vezetékes Ethernet (W5500, ETH.h) később csak a netUp() feltételét bővíti.
static tmb::Server mbs;
static volatile uint8_t mbsNetFlags = 0;           // a hálózati taszknak: a szerver jelzői (bit0 TCP)
static bool mbsUartOn = false;
struct MbsFrame { uint16_t n; uint8_t b[260]; };
static MbsFrame *mbsFrames = nullptr;              // 2 beérkezett keret (kupacon, csak TáltosBus-eszköz módban)
static volatile uint8_t mbsHead = 0, mbsTail = 0;
static uint8_t mbsLastTx[264]; static uint16_t mbsLastTxN = 0;   // a saját válasz visszhangja (RE → GND) ne legyen kérés
// TáltosNet-master: partnerek és tételek ('MBT1'); a beolvasott I-bájtok árnyéka és a kimenő Q-kép (spinlock alatt)
struct TcpPart { uint8_t ip[4]; uint16_t port, per, st; uint8_t unit; char name[27]; };
struct TcpItem { uint8_t p, fc, qty; uint16_t reg, off; };
static TcpPart tcpParts[4];
static TcpItem tcpItems[16];
static uint8_t tcpPartN = 0, tcpItemN = 0;
static uint16_t tcpTmo = 500;
static volatile uint32_t tcpGen = 0;
static volatile uint8_t tcpPartSt[4] = { 0xFF, 0xFF, 0xFF, 0xFF };
static uint8_t tcpShadow[64], tcpMask[64], tcpQ[64];
static bool tcpRun = false;
// PUT/GET: kapcsolatok ('PGC1') és a hálózati taszknak átadott kérések (a VM jobs[] indexével)
struct PgConn { uint16_t id, port, tmo; uint8_t kind, unit, ip[4]; char name[27]; };
static PgConn pgConns[8];
static uint8_t pgConnN = 0;
struct PgXfer { volatile uint8_t st; uint8_t conn, len, pduLen; uint16_t status; uint32_t epoch; uint8_t pdu[8 + PG_MAX_LEN], data[PG_MAX_LEN]; };   // st: 0 szabad, 1 a hálózatnak, 2 kész
static PgXfer *pgx = nullptr;
static uint32_t pgEpoch = 1, pgRtuEpoch = 0;
static int8_t pgRtuJob = -1;
static uint32_t pgOk = 0, pgErr = 0;
static uint8_t mbsTcpClients = 0;

// --------------------------------------------------------------------------
// Lábak (GPIO) kezelése
// --------------------------------------------------------------------------
// Diagnosztikai eseménynapló (0.3.4, tesztüzemhez): körpuffer a RAM-ban (kupacon, mert a klasszikus ESP32 statikus
// DRAM-ja szűkös), a Studio C_DIAG_LOG-gal olvassa és fájlba menti. Minden bejegyzés két időalappal: millis() és a
// FreeRTOS ütemszámláló (ha az esp_timer ugrik, az ütemszámláló független viszonyítás).
enum DiagEv : uint8_t { DE_BOOT = 1, DE_STATE = 2, DE_CLOCK = 3, DE_LONGCYC = 4, DE_LOOPGAP = 5, DE_WIFI = 6, DE_RETAIN = 7,
                        DE_STATS = 8, DE_HEAP = 9, DE_LOST = 10, DE_CRUMB = 11, DE_TASKS = 12, DE_MODBUS = 13, DE_ARRAY = 14,
                        DE_ENG = 15,    // 0.6.0: mérnöki hozzáférés hálózaton (a = 1 letöltés kezdete, 2 OTA kezdete, 3 OTA kész, 4 OTA-hiba, 0.7.0: 5 megbízható gép felvéve, 6 visszavonva – b = 1 hálózatról, c = azonosító)
                        DE_ETH = 16,    // 0.16.0: vezetékes Ethernet (a = EthSt, b = Mbit/s | 0x8000 teljes duplex, c = IP)
                        DE_PROC = 18,   // 0.18.0: szimulált folyamat (a = 1 be: b = 1 a valódi kimenetek is élnek, 2 ki, 3 a gép elhallgatott, 4 újra jelentkezik)
                        DE_USB = 17 };   // 0.16.1: USB-kapcsolat (a = 1 válasz eldobva: b parancs, c hossz, d szabad hely; 2 félbemaradt kérés eldobva: b parancs, c megjött, d várt bájt; 3 nincs USB-jel a géptől; 4 újra van, c = kiesés ms)
// „Morzsák” (0.3.5): mit csinált utoljára a loop és a hálózati taszk – újraindítást túlélő RAM-ban (RTC noinit), így
// watchdog/összeomlás után az indulási naplóban látszik, hol akadt el. Loop-szakaszok: 1 soros parancs, 2 HMI-postafiók,
// 3 analóg (I2C), 4 PLC-ciklus, 5 diagnosztika, 6 átadás a hálózatnak; hálózat: 1 WiFi-kezelés, 2 webszerver, 3 kérés
// feldolgozása, 4 válasz/fájl küldése, 5 alvás, 6 HMI-panelek TCP-n (0.4.2), 7 TáltosNet-szerver, 8 TáltosNet-master,
// 9 PUT/GET TCP-n (0.5.0); útvonal: 1 /, 2 hello, 3 nonce, 4 login, 5 logout, 6 hmi.json, 7 state,
// 8 read, 9 write, 10 egyéb, 11 /api/eng (mérnöki hozzáférés, 0.6.0).
struct Crumbs { uint32_t magic; uint8_t loopSt, netSt, path, pad; uint32_t loopMs, netMs; };
static const uint32_t CRUMB_MAGIC = 0x434D5242;
struct DiagRec { uint32_t ms, tick; uint8_t type, a; uint16_t b; uint32_t c, d; };   // 20 bájt
struct DiagRate { uint32_t at; uint8_t n; };   // gyakoriság-korlát (lásd diagRateOk)
struct PeakLog { uint32_t top, pend, at; uint8_t pendWhy; bool over; };   // ismétlődő hosszú idők ritkított naplózása (lásd peakLog)
static const uint32_t DIAG_N = 128;
static DiagRec *diagBuf = nullptr;
#ifndef RTC_NOINIT_ATTR
#define RTC_NOINIT_ATTR
#endif
RTC_NOINIT_ATTR static Crumbs crumbs;
// az indulás oka és az előző futás morzsái a C_INFO-ban is (0.3.6, @148..163): a napló körpufferéből kieshetnek
// (RTC-memóriában, mert a klasszikus ESP32 DRAM-ja tele van; minden induláskor újra kitöltjük)
struct BootInfo { uint8_t reason, crumbsValid, pad[2]; Crumbs c; };
RTC_NOINIT_ATTR static BootInfo bootInfo;
#define bootReason bootInfo.reason
#define bootCrumbsValid bootInfo.crumbsValid
#define bootCrumbs bootInfo.c
#define CRUMB_LOOP(x) do { crumbs.loopSt = (x); crumbs.loopMs = millis(); } while (0)
#define CRUMB_NET(x) do { crumbs.netSt = (x); crumbs.netMs = millis(); } while (0)
static volatile uint32_t diagSeq = 0;   // a következő bejegyzés sorszáma (összesen ennyi volt)
#if TPLC_NET
static portMUX_TYPE diagMux = portMUX_INITIALIZER_UNLOCKED;
static portMUX_TYPE hpMux = portMUX_INITIALIZER_UNLOCKED;   // a TCP-s HMI-panelek beállítása (loop ↔ hálózati taszk)
#endif
static uint32_t diagTick() {
#if TPLC_NET
  return (uint32_t)xTaskGetTickCount();
#else
  return 0;
#endif
}
// sűrűn ismétlődő eseményfajtánál legfeljebb 5 bejegyzés másodpercenként (ne szorítsa ki a többit a körpufferből)
static bool diagRateOk(DiagRate &r) { uint32_t ms = millis(); if (ms - r.at > 1000) { r.at = ms; r.n = 0; } return r.n++ < 5; }
static void diagAdd(uint8_t type, uint8_t a, uint16_t b, uint32_t c, uint32_t d) {
  if (!diagBuf) return;
  DiagRec r = { (uint32_t)millis(), diagTick(), type, a, b, c, d };
#if TPLC_NET
  taskENTER_CRITICAL(&diagMux);
#endif
  diagBuf[diagSeq % DIAG_N] = r; diagSeq = diagSeq + 1;
#if TPLC_NET
  taskEXIT_CRITICAL(&diagMux);
#endif
}
// Hosszú ciklusok és loop-szünetek a naplóban (fw 0.16.4): egy tartósan 20 ms fölötti program minden ciklusa bejegyzést adna, és percek
// alatt kiszorítana minden mást. Ezért csak az első, a legutóbb naplózottnál több mint 10 %-kal hosszabb, a határt először túllépő, és
// 5 percenként az időszak leghosszabbja kerül be. a = ok (0, 1 WiFi-átkapcsolás, 2 időhiba-OB, 3 remanens mentés), b = hálózati állapot.
static void peakLog(PeakLog &p, uint8_t ev, uint32_t us, uint8_t why, uint8_t net, uint32_t limit) {
  uint32_t ms = millis();
  if (us > p.pend) { p.pend = us; p.pendWhy = why; }
  bool due = p.top && ms - p.at >= 300000;
  if (p.top && us <= p.top + p.top / 10 && !(limit && us > limit && !p.over) && !due) return;
  if (due) { us = p.pend; why = p.pendWhy; }
  diagAdd(ev, why, net, us, limit);
  p.top = us; p.pend = 0; p.at = ms; p.over = limit && us > limit;
}
static PeakLog cycLog = { 0, 0, 0, 0, false }, gapLog = { 0, 0, 0, 0, false };

// a TáltosNet-master adatai (loop ↔ hálózati taszk) – 0.5.0
#if TPLC_NET
static portMUX_TYPE tcpMux = portMUX_INITIALIZER_UNLOCKED;
#endif
static void tcpLock() {
#if TPLC_NET
  taskENTER_CRITICAL(&tcpMux);
#endif
}
static void tcpUnlock() {
#if TPLC_NET
  taskEXIT_CRITICAL(&tcpMux);
#endif
}

// Monoton PLC-óra (0.3.2). (Az első függvénydefiníció előtt az Arduino automatikus prototípusai miatt nem állhat
// olyan típus-hivatkozás, ami később van – ezért áll itt, a típusok után.) A valódi ESP32-C6-on WiFi mellett megfigyeltük, hogy a micros()/millis() (esp_timer)
// egyszer kb. 239 s-ot visszaugrott → hamis „Ciklusidő-túllépés: 4055892 ms”. A PLC ideje ezért soha nem megy vissza,
// és lehetetlen előreugrást (> 5 s két loop-kör között – a 3 s-os feladat-watchdog miatt valódi nem lehet) sem fogad el.
// Csak a loop taszk hívja. Az ugrásokat számoljuk (C_INFO @132), hogy a diagnosztikában látszódjon.
static uint64_t monoBase = 0;
static uint32_t monoLast = 0, clockJumps = 0;
static bool monoInit = false;
static uint64_t monoUs() {
  uint32_t m = micros();
  if (!monoInit) { monoInit = true; monoLast = m; monoBase = m; return monoBase; }
  uint32_t d = m - monoLast;              // a 71 percenkénti 32 bites körbefordulás így magától rendben van
  monoLast = m;
  if (d > 5000000u) { clockJumps++; diagAdd(DE_CLOCK, 0, 0, m - d, m); d = 0; }   // visszaugrás (d „negatív”) vagy lehetetlen előreugrás: kihagyjuk
  monoBase += d;
  return monoBase;
}
static inline uint32_t monoMs() { return (uint32_t)(monoUs() / 1000u); }
// Óravédő (0.3.7). Az ESP32-C6 (főleg a v0.2-es revízió) ismert hibája: WiFi mellett a rendszeridőzítő (SYSTIMER UNIT0,
// az esp_timer alapja) számlálójából bitek törlődnek, így az esp_timer percekkel–órákkal VISSZAUGRIK (esp-idf #19036,
// arduino-esp32 #13215; nálunk 2026-12-09: 977 s → 4 s, 944 s → 2 s, újraindulás nélkül). A PLC-időt a monoUs() már
// védi, de a WiFi-meghajtó, a webszerver és a többi esp_timer-ütemezett feladat az ugrás idejére „megfagy” – ez okozhat
// leakadást és megszakítás-watchdogot. Ezért a loop minden körben összeveti az esp_timer-t a FreeRTOS-ütemmel (külön
// számláló, nem érinti a hiba), és visszaugráskor az esp_timer-t előretolja oda, ahol lennie kellene (ugyanezt teszi a
// közösségi „clock_guard” is). Előreugrást soha nem javít (lassú olvasás csak előre tévedhet).
// Csak C6-on (ott ismert a hiba; a klasszikus ESP32 DRAM-ja amúgy is tele van).
#if !TPLC_SIM && !defined(TPLC_NO_NET) && (defined(CONFIG_IDF_TARGET_ESP32C6) || defined(TPLC_MOCK_C6))
extern "C" void esp_timer_private_advance(int64_t time_diff_us);
static uint32_t clockFixes = 0;
static void clockGuard() {
  static int64_t lastUs = 0; static uint32_t lastTick = 0; static bool init = false;
  int64_t now = esp_timer_get_time(); uint32_t tk = xTaskGetTickCount();
  if (!init) { init = true; lastUs = now; lastTick = tk; return; }
  if (now < lastUs - 1000) {   // visszaugrott: ahol lennie kellene = az előző érték + az azóta eltelt ütemidő
    int64_t want = lastUs + (int64_t)(uint32_t)(tk - lastTick) * (1000000LL / configTICK_RATE_HZ);
    esp_timer_private_advance(want - now);
    clockFixes++;
    diagAdd(DE_CLOCK, 1, 0, (uint32_t)lastUs, (uint32_t)now);
    now = esp_timer_get_time();
  }
  lastUs = now; lastTick = tk;
}
#else
static uint32_t clockFixes = 0;
static inline void clockGuard() {}
#endif
static void netMarkBusy() { netBusyUntil = millis() + 1500; netBusySet = true; }
static bool netBusyNow() {
#if TPLC_SIM
  if (getenv("TPLC_SIM_NETBUSY")) return true;
#endif
  return netBusySet && (int32_t)(netBusyUntil - millis()) > 0;
}
static bool gpioReserved(uint8_t g) {
#if defined(CONFIG_IDF_TARGET_ESP32C6)
  return g == 12 || g == 13 || (g >= 24 && g <= 30);
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
  return g == 18 || g == 19 || (g >= 11 && g <= 17);
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
  return g == 19 || g == 20 || (g >= 26 && g <= 32);
#else
  return g == 1 || g == 3 || (g >= 6 && g <= 11);
#endif
}

static void releasePins() {
  for (uint8_t i = 0; i < pinCount; i++) {
    if (pins[i].kind == PK_DO || pins[i].kind == PK_DI) pinMode(pins[i].gpio, INPUT);
  }
  pinCount = 0;
  statusGpio = -1;
}

static void writeDo(const PinMap &p, uint8_t v) {
  if (p.flags & 1) v = !v;
  digitalWrite(p.gpio, v ? HIGH : LOW);
}

// --------------------------------------------------------------------------
// Szimulált folyamat (0.18.0, C_PROC, csak USB-n): a bemeneteket a lábak helyett a Táltos Gyár gépe adja (a Studio a híd), a kimeneteket
// az olvassa vissza. A maszkban nem szereplő bemenetek továbbra is a lábakról jönnek. Amíg tart, a valódi kimenetek és a buszon kimenő
// írások tiltva vannak (kivéve, ha a gazda kifejezetten kérte). Ha a gép elhallgat, a szimulált bemenetek 0-ra esnek, a kimenetek pedig
// biztosan kikapcsolnak: magától SOHA nem áll vissza a valódi lábakra, mert akkor a szimulált állapotban lévő program egyszer csak igazi
// berendezést mozgatna. Kilépés: C_PROC 0 (a CPU STOP-ba kerül) vagy újraindítás.
// --------------------------------------------------------------------------
static uint8_t procSt = 0;           // 0 ki, 1 él, 2 a gép elhallgatott
static bool procOut = false;         // a valódi kimenetek is éljenek
static uint32_t procMs = 0;          // az utolsó adatcsere
static uint8_t procIn[64], procMask[64];
static const uint32_t PROC_TIMEOUT_MS = 1500;
static inline bool outsLive() { return !procSt || (procSt == 1 && procOut); }   // mehet-e jel a valódi világ felé
static void procApply() {
  if (procSt) for (uint8_t i = 0; i < 64 && i < SIZE_I; i++) vm.I[i] = (vm.I[i] & ~procMask[i]) | (procIn[i] & procMask[i]);
}

static void configurePins() {
  releasePins();
  for (uint16_t i = 0; i < info.pinCount && i < 64; i++) {
    const uint8_t *e = info.pins + i * 5;
    PinMap p = { e[0], e[1], e[2], e[3], e[4] };
    if (gpioReserved(p.gpio)) continue;
    switch (p.kind) {
      case PK_DI: case PK_PFAIL: {
        pinMode(p.gpio, (p.flags & 2) ? INPUT_PULLUP : INPUT);
        uint8_t v = digitalRead(p.gpio) ? 1 : 0; if (p.flags & 1) v = !v;
        diStable[pinCount] = 0; diCand[pinCount] = v; diSince[pinCount] = (uint32_t)monoUs();   // induláskor is a szűrési idő után érvényes
        break;
      }
      case PK_DO: pinMode(p.gpio, OUTPUT); writeDo(p, 0); break;
      case PK_AI: analogReadResolution(12); break;
      case PK_STATUS: statusGpio = p.gpio; break;
      default: continue;
    }
    pins[pinCount++] = p;
  }
}

// egy digitális bemenet logikai (invertált, szűrt) szintje – a folyamattükör és a hardveres megszakítás közös szűrője
static uint8_t sampleDi(uint8_t i) {
  const PinMap &p = pins[i];
  uint8_t v = digitalRead(p.gpio) ? 1 : 0;
  if (p.flags & 1) v = !v;
  // szoftveres szűrés: az új szint csak akkor érvényes, ha a szűrési ideig stabil (pergésmentesítés)
  uint32_t fus = FILTER_US[((p.flags >> 2) & 0x0F) < 11 ? ((p.flags >> 2) & 0x0F) : 0];
  if (fus) {
    uint32_t t = (uint32_t)monoUs();
    if (v != diCand[i]) { diCand[i] = v; diSince[i] = t; }
    if (diCand[i] != diStable[i] && (uint32_t)(t - diSince[i]) >= fus) diStable[i] = diCand[i];
    v = diStable[i];
  } else diStable[i] = v;
  return v;
}

// hardveres megszakítások (fw 0.13.0): a bemenetek éleit a ciklus elején, ciklus közben (a VM 64 lépésenként hívja)
// és a ciklusok között is figyeljük – a folyamattükör a ciklus alatt nem változik, az OB a saját indítási adatait kapja
static int8_t hwPin[32];
static void hwMap() {
  for (uint8_t k = 0; k < vm.hwN; k++) {
    hwPin[k] = -1;
    for (uint8_t i = 0; i < pinCount; i++) if (pins[i].kind == PK_DI && pins[i].byte == vm.hwEv[k].byte && pins[i].bit == vm.hwEv[k].bit) { hwPin[k] = (int8_t)i; break; }
    vm.hwEv[k].last = hwPin[k] >= 0 ? sampleDi((uint8_t)hwPin[k]) : 0;   // a már fennálló szint nem esemény
  }
}
static void hwPoll() {
  for (uint8_t k = 0; k < vm.hwN; k++) {
    tplc::VM::HwEv &v = vm.hwEv[k];
    const bool sim = procSt && v.byte < 64 && (procMask[v.byte] >> v.bit & 1);
    if (!sim && hwPin[k] < 0) continue;
    uint8_t lvl = sim ? procIn[v.byte] >> v.bit & 1 : sampleDi((uint8_t)hwPin[k]);
    if (lvl != v.last) { v.last = lvl; if (lvl ? v.edge == 0 : v.edge == 1) vm.hwEvent(v.ev); }
  }
}
static uint32_t irqHookFw() { hwPoll(); return monoMs(); }

static void readInputs() {
  for (uint8_t i = 0; i < pinCount; i++) {
    const PinMap &p = pins[i];
    if (p.kind == PK_DI || p.kind == PK_PFAIL) {
      uint8_t v = sampleDi(i);
      if (p.kind == PK_PFAIL) { pfActive = v; continue; }
      if (p.byte < SIZE_I) { if (v) vm.I[p.byte] |= (1 << p.bit); else vm.I[p.byte] &= ~(1 << p.bit); }
    } else if (p.kind == PK_AI) {
      // 0..4095 -> 0..27648 (Siemens-szabvány szerinti analóg tartomány)
      uint32_t raw = analogRead(p.gpio);
      int32_t v = (int32_t)((raw * 27648UL) / 4095UL);
      if (p.byte + 1 < SIZE_I) { vm.I[p.byte] = (v >> 8) & 0xFF; vm.I[p.byte + 1] = v & 0xFF; }
    }
  }
  for (uint8_t i = 0; i < aixCount; i++) {
    const AixCh &c = aix[i];
    if (c.ibyte + 1 < SIZE_I) { vm.I[c.ibyte] = (uint8_t)((uint16_t)c.value >> 8); vm.I[c.ibyte + 1] = (uint8_t)(c.value & 0xFF); }
  }
  if (mb) mb->apply(vm.I, SIZE_I);   // Modbus-adatok és állapotbájtok (a háttérben beolvasott utolsó értékek)
  for (uint8_t i = 0; i < tcpPanelN; i++) if (tcpPanels[i].st < SIZE_I) vm.I[tcpPanels[i].st] = tcpPanelSt[i];   // HMI-panelek TCP-n (0.4.2)
  if (tcpItemN) {   // TáltosNet-master (0.5.0): a slave PLC-ktől jött adatok és a partnerek állapotbájtja
    tcpLock();
    for (uint8_t b = 0; b < 64 && b < SIZE_I; b++) if (tcpMask[b]) vm.I[b] = tcpShadow[b];
    for (uint8_t i = 0; i < tcpPartN; i++) if (tcpParts[i].st < SIZE_I) vm.I[tcpParts[i].st] = tcpPartSt[i];
    tcpUnlock();
  }
  if (mbs.on() && mbs.st < SIZE_I) vm.I[mbs.st] = mbs.status(monoMs());   // a Modbus-szerver felügyelete (0.5.0)
  procApply();   // szimulált folyamat (0.18.0): a hajtott bitek felülírják a lábakat és a busz adatait
}

static void writeOutputs(bool allOff) {
  if (!outsLive()) allOff = true;
  for (uint8_t i = 0; i < pinCount; i++) {
    const PinMap &p = pins[i];
    if (p.kind != PK_DO) continue;
    uint8_t v = 0;
    if (!allOff && p.byte < SIZE_Q) v = (vm.Q[p.byte] >> p.bit) & 1;
    writeDo(p, v);
  }
}

// --------------------------------------------------------------------------
// Állapotjelző RGB LED (RUN zöld, STOP sárga, hiba piros, nincs program kék)
// --------------------------------------------------------------------------
// 0.6.1: azonosításkor (C_IDENT / POST /api/ident) 5 s-ig gyorsan villog fehéren-kéken (mint az ipari CPU-k „LED villogtatása”)
static uint32_t identUntil = 0;
static void identStart() {
  identUntil = millis() + 5000;
#if defined(TPLC_SIM)
  fprintf(stderr, "IDENT\n");
#endif
}
static void statusLed() {
  if (statusGpio < 0) return;
  static uint32_t last = 0;
  static uint8_t lastKey = 255;
  uint32_t now = millis();
  bool blink = (now / 500) & 1;
  uint8_t r = 0, g = 0, b = 0, key;
  if (identUntil && (int32_t)(identUntil - now) > 0) { bool f = (now / 125) & 1; r = g = b = f ? 40 : 0; if (!f) b = 40; key = f ? 7 : 8; }
  else if (!hasProg) { b = blink ? 20 : 0; key = blink ? 1 : 2; }
  else if (state == ST_RUN && procSt) { g = 20; b = blink ? 30 : 0; key = blink ? 9 : 10; }   // szimulált folyamat: zöld–türkiz
  else if (state == ST_RUN) { g = 20; key = 3; }
  else if (state == ST_FAULT) { r = blink ? 30 : 0; key = blink ? 4 : 5; }
  else { r = 20; g = 12; key = 6; }
  if (key == lastKey && now - last < 1000) return;
  last = now; lastKey = key;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  rgbLedWrite(statusGpio, r, g, b);
#else
  neopixelWrite(statusGpio, r, g, b);
#endif
}

// --------------------------------------------------------------------------
// Program betöltése / mentése
// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// Remanens adatok: a megjelölt M- és DB-tartományok a flash-be (LittleFS) kerülnek, induláskor visszatöltődnek.
// Fájl: 'RTD1' sig(u32) len(u32) crc(u32) adat. A meglévő fájlt helyben írjuk felül ("r+", 0.17.1): a LittleFS a változást a lezáráskor,
// egyetlen lépésben érvényesíti, addig áramszünet után is a régi tartalom látszik. Ez mentésenként egy bejegyzés az addigi három
// (új fájl, tartalom, átnevezés) helyett. A "w" itt TILOS: az ESP-illesztés megnyitáskor azonnal érvényesíti a nullára vágást.
// Az első mentés ideiglenes fájl + átnevezés.
// Az időközönkénti mentés háttértaszkban fut (0.16.2): a LittleFS naplója mentésenként nő, és ha egy blokkja betelt, a tömörítés
// valódi C6C-n 246 ms-ig tartott, addig a ciklus állt. A háttérmentés csak egy-egy flash-műveletre akasztja meg a ciklust.
// A retainBuf mentés közben a háttértaszké: a loop előbb megvárja (retainWait).
// --------------------------------------------------------------------------
static uint8_t retainBuf[4096];
static uint32_t retainGather() {
  uint32_t n = 0;
  for (uint8_t i = 0; i < info.retainCount; i++) {
    const uint8_t *e = info.retainTab + i * 5;
    uint16_t size; uint8_t *m = vm.areaPtr(e[0], size);
    uint16_t off = e[1] | (e[2] << 8), len = e[3] | (e[4] << 8);
    if (!m || off + len > size || n + len > sizeof retainBuf) continue;
    memcpy(retainBuf + n, m + off, len); n += len;
  }
  return n;
}
static void retainScatter(const uint8_t *src, uint32_t total) {
  uint32_t n = 0;
  for (uint8_t i = 0; i < info.retainCount; i++) {
    const uint8_t *e = info.retainTab + i * 5;
    uint16_t size; uint8_t *m = vm.areaPtr(e[0], size);
    uint16_t off = e[1] | (e[2] << 8), len = e[3] | (e[4] << 8);
    if (!m || off + len > size || n + len > total) continue;
    memcpy(m + off, src + n, len); n += len;
  }
}
static void putLE32(uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; }
static uint32_t getLE32(const uint8_t *p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }
enum : uint8_t { RJ_IDLE = 0, RJ_RUN = 1, RJ_DONE = 2 };
static volatile uint8_t retainJob = RJ_IDLE;
static uint32_t rjLen = 0, rjCrc = 0, rjSig = 0, rjUs = 0;   // a mentés adatai; RJ_RUN alatt a háttértaszk használja
static bool rjOk = false, rjForce = false;
static bool retainBusy() { return retainJob == RJ_RUN; }
// -1: a fájl nem nyitható meg, 0: írási hiba (a fclose hibája is: ekkor kerül a flash-be), 1: kész
static int retainPut(const char *path, const char *mode, const uint8_t *hdr) {
#if TPLC_SIM
  FILE *f = fopen((LittleFS.dir + path).c_str(), mode);
#else
  char full[40]; snprintf(full, sizeof full, "/littlefs%s", path);   // a LittleFS alap csatolási pontja
  FILE *f = fopen(full, mode);
#endif
  if (!f) return -1;
  bool ok = fwrite(hdr, 1, 16, f) == 16 && fwrite(retainBuf, 1, rjLen, f) == rjLen;
  return fclose(f) == 0 && ok;
}
static void retainWrite() {
  uint8_t hdr[16] = { 'R', 'T', 'D', '1' };
  putLE32(hdr + 4, rjSig); putLE32(hdr + 8, rjLen); putLE32(hdr + 12, rjCrc);
  uint32_t w0 = diagTick();   // FreeRTOS-ütem (ms): a háttértaszk nem hívhatja a loop monoton óráját
  int r = retainPut(RETAIN_FILE, "r+b", hdr);
  if (r < 0) r = retainPut(RETAIN_TMP, "wb", hdr) == 1 && LittleFS.rename(RETAIN_TMP, RETAIN_FILE);
  rjOk = r == 1;
  rjUs = (diagTick() - w0) * 1000u;
}
// a befejezett mentés eredménye (a loop hívja)
static void retainDone() {
  if (retainJob != RJ_DONE) return;
  __sync_synchronize();
  if (rjOk) { retainLastCrc = rjCrc; retainDirtyKnown = true; }
  // b: 1 azonnali (a ciklus megvárta), 2 a háttérben. A 10 s-onkénti háttérmentés önmagában megtöltötte volna a naplót (0.16.3):
  // csak a hiba, az első, az eddiginél hosszabb, különben 5 percenként egy kerül be (az időszak leghosszabbja)
  static uint32_t maxUs = 0, winUs = 0, lastLog = 0; static bool logged = false;
  uint32_t ms = millis();
  if (rjUs > winUs) winUs = rjUs;
  if (rjForce || !rjOk || !logged || rjUs > maxUs || ms - lastLog >= 300000) {
    bool own = rjForce || !rjOk;
    diagAdd(DE_RETAIN, rjOk ? 0 : 1, rjForce ? 1 : 2, own ? rjUs : winUs, rjLen);
    if (!own) { logged = true; lastLog = ms; winUs = 0; if (rjUs > maxUs) maxUs = rjUs; }
  }
  retainJob = RJ_IDLE;
}
#if TPLC_NET
static TaskHandle_t retainTaskH = nullptr;
static void retainTask(void *) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    if (retainJob != RJ_RUN) continue;
    __sync_synchronize();
    retainWrite();
    __sync_synchronize();
    retainJob = RJ_DONE;
  }
}
// csak akkor jön létre, ha van remanens adat (6 kB verem); ha nincs rá memória, a mentés a régi módon, a loopban fut
static bool retainStart() {
  if (!retainTaskH) {
#if CONFIG_FREERTOS_UNICORE
    xTaskCreate(retainTask, "tplc_ret", 6144, nullptr, 1, &retainTaskH);   // a PLC-ciklus (2) alatt
#else
    xTaskCreatePinnedToCore(retainTask, "tplc_ret", 6144, nullptr, 1, &retainTaskH, 0);
#endif
  }
  if (!retainTaskH) return false;
  __sync_synchronize();
  retainJob = RJ_RUN;
  xTaskNotifyGive(retainTaskH);
  return true;
}
static void retainPoll() { retainDone(); }
#else
// PC-s teszt: a „háttérmentés” TPLC_RETAIN_MS (alap 5) ms múlva készül el, addig a ciklus fut
static uint32_t rjAt = 0;
static bool retainStart() { retainJob = RJ_RUN; rjAt = millis(); return true; }
static void retainPoll() {
  static const char *e = getenv("TPLC_RETAIN_MS");
  if (retainJob == RJ_RUN && millis() - rjAt >= (uint32_t)(e ? atoi(e) : 5)) { retainWrite(); retainJob = RJ_DONE; }
  retainDone();
}
#endif
// a folyamatban lévő háttérmentés megvárása (STOP, letöltés, tápkimaradás, MRES előtt)
static void retainWait() {
  while (retainJob != RJ_IDLE) {
    retainPoll();
    if (retainJob != RJ_IDLE) { esp_task_wdt_reset(); delay(1); }
  }
}
// force: mentés akkor is, ha az időköz még nem telt le (STOP, letöltés, tápkimaradás) – ez a visszatérés előtt a flash-ben van
static void retainSave(bool force) {
  if (force) retainWait();
  if (!hasProg || !info.retainCount || retainJob != RJ_IDLE) return;
  uint32_t now = monoMs();
  if (!force && (uint32_t)(now - retainLastSave) < (uint32_t)(info.retainSaveS ? info.retainSaveS : 10) * 1000u) return;
  retainLastSave = now;
  uint32_t n = retainGather();
  uint32_t c = crc32(retainBuf, n);
  if (retainDirtyKnown && c == retainLastCrc) return;   // nincs változás: nem koptatjuk a flash-t
  rjLen = n; rjCrc = c; rjSig = info.retainSig; rjForce = force;
  if (!force && retainStart()) return;
  retainWrite();
  rjForce = true;
  retainJob = RJ_DONE;
  retainDone();
}
// visszatöltés: csak ha az aláírás (a remanens elrendezés) egyezik
static void retainRestore() {
  retainWait();
  retainDirtyKnown = false;
  if (!info.retainCount) return;
  File f = LittleFS.open(RETAIN_FILE, "r");
  if (!f) return;
  uint8_t hdr[16];
  if (f.read(hdr, 16) == 16 && hdr[0] == 'R' && hdr[1] == 'T' && hdr[2] == 'D' && hdr[3] == '1' && getLE32(hdr + 4) == info.retainSig) {
    uint32_t n = getLE32(hdr + 8);
    if (n <= sizeof retainBuf && f.read(retainBuf, n) == n && crc32(retainBuf, n) == getLE32(hdr + 12)) {
      retainScatter(retainBuf, n);
      retainLastCrc = getLE32(hdr + 12); retainDirtyKnown = true;
    }
  }
  f.close();
}
static void retainClear() { retainWait(); LittleFS.remove(RETAIN_FILE); retainDirtyKnown = false; }

// ADS1115: egyszeri átalakítás indítása (OS=1, MUX = AINx–GND, PGA ±2,048 V, single-shot, 250 SPS, komparátor ki)
static bool adsStart(const AixCh &c) {
  uint16_t cfg = 0x8000 | ((uint16_t)(4 + c.ch) << 12) | (2 << 9) | 0x0100 | (5 << 5) | 0x0003;
  Wire.beginTransmission(c.addr);
  Wire.write((uint8_t)0x01); Wire.write((uint8_t)(cfg >> 8)); Wire.write((uint8_t)(cfg & 0xFF));
  return Wire.endTransmission() == 0;
}
static bool adsRead(const AixCh &c, int16_t &raw) {
  Wire.beginTransmission(c.addr);
  Wire.write((uint8_t)0x00);
  if (Wire.endTransmission() != 0) return false;
  if (Wire.requestFrom((int)c.addr, 2) != 2) return false;
  uint8_t hi = Wire.read(), lo = Wire.read();
  raw = (int16_t)((hi << 8) | lo);
  return true;
}
// nyers érték → S7-skála (0–10 V = 0..27648, túlvezérlés 32511-ig, felette 32767 = hiba/túlcsordulás)
static int16_t aixScale(const AixCh &c, int16_t raw) {
  float vAdc = raw * (2.048f / 32768.0f);
  float vIn = vAdc * (57.0f / 10.0f);               // 47k / 10k osztó
  vIn = vIn * c.gain + c.offMv / 1000.0f;
  float sc = vIn / 10.0f * 27648.0f;
  if (sc > 32511.5f) return 32767;
  if (sc < -4864.5f) return -32768;
  return (int16_t)lroundf(sc);
}
static void aixSetup() {
  aixCount = 0; aixCur = 0; aixBusy = false;
  if (!info.aixCount) return;
  for (uint8_t i = 0; i < info.aixCount && i < 16; i++) {
    const uint8_t *e = info.aixTab + i * 9;
    AixCh &c = aix[aixCount++];
    c.ibyte = e[0] | (e[1] << 8); c.addr = e[2]; c.ch = e[3] & 3; c.mode = e[4];
    c.gain = (e[5] | (e[6] << 8)) / 10000.0f; c.offMv = (int16_t)(e[7] | (e[8] << 8));
    c.value = 32767;                                // első mérésig: „nincs érvényes érték”
  }
  if (!wireOn || wireSda != info.aixSda || wireScl != info.aixScl) {
    if (wireOn) Wire.end();
    wireOn = Wire.begin(info.aixSda, info.aixScl, 400000);
    wireSda = info.aixSda; wireScl = info.aixScl;
    Wire.setTimeOut(5);
  }
}
// háttérben hívódik minden loop-körben: indítás → várakozás → kiolvasás → következő csatorna
static void aixPoll() {
  if (!aixCount || !wireOn) return;
  AixCh &c = aix[aixCur];
  uint32_t now = (uint32_t)monoUs();
  if (!aixBusy) {
    if (adsStart(c)) { aixBusy = true; aixStartUs = now; return; }
    c.value = 32767;                               // nem válaszol (nincs bekötve / hibás cím)
  } else {
    if ((uint32_t)(now - aixStartUs) < AIX_CONV_US) return;
    int16_t raw;
    c.value = adsRead(c, raw) ? aixScale(c, raw) : 32767;
    aixBusy = false;
  }
  aixCur = (aixCur + 1) % aixCount;
}

// Modbus RTU: a soros port és a tételek beállítása a programkép 'MBR1' függeléke alapján
static void mbSetup() {
  if (mbsUartOn) Serial1.onReceive(NULL);
  if (mbUartOn || mbsUartOn) { Serial1.end(); mbUartOn = false; mbsUartOn = false; }
  pgRtuJob = -1;
  if (!info.mbTab) { if (mb) { free(mb); mb = nullptr; } return; }   // nincs 'MBR1': az RS485 nem vezérlő (lehet eszköz, lásd mbsSetup)
  if (!mb) mb = (tmb::Master *)malloc(sizeof(tmb::Master));
  if (!mb) return;
  mb->init(info.mbTab, info.mbCount, info.mbBaud, info.mbFmt, info.mbTimeout);
  uint32_t cfg = info.mbFmt == 1 ? SERIAL_8E1 : info.mbFmt == 2 ? SERIAL_8O1 : info.mbFmt == 3 ? SERIAL_8N2 : SERIAL_8N1;
  Serial1.begin(mb->baud, cfg, info.mbRx, info.mbTx);
  if (info.mbDe != 0xFF) {
    // DE (adó engedélyezése) a UART RTS-éről, hardveresen: pontosan az utolsó bit után enged el, a ciklustól függetlenül
    Serial1.setPins(info.mbRx, info.mbTx, -1, info.mbDe);
    Serial1.setMode(UART_MODE_RS485_HALF_DUPLEX);
  }
  mbUartOn = true;
}
static void mbPoll() {
  if (!mb || !mbUartOn) return;
  MbPort port;
  uint64_t u = monoUs();
  mb->poll(port, (uint32_t)u, (uint32_t)(u / 1000), vm.Q, state == ST_RUN && outsLive(), loopHmiList, ptabRtu < ptabN ? ptabRtu : ptabN);
  if (mb->evItem != 0xFF) {
    static DiagRate rm = { 0, 0 };
    if (diagRateOk(rm)) diagAdd(DE_MODBUS, mb->evItem, mb->evSt, mb->evPrev, mb->cOk);
    mb->evItem = 0xFF;
  }
}

// TáltosBus-eszköz: a soros port megszakításából (UART-taszk) – a keret végét a hardveres RX-időtúllépés (≈ 3,5 karakter
// csend) jelzi; a keret a sorba kerül, a loop dolgozza fel a ciklushatáron
static void mbsOnRx() {
  if (!mbsFrames) { while (Serial1.available() > 0) Serial1.read(); return; }
  uint8_t h = mbsHead, nx = (uint8_t)((h + 1) % 2);
  MbsFrame &f = mbsFrames[h];
  uint16_t n = 0;
  while (Serial1.available() > 0) { int c = Serial1.read(); if (c < 0) break; if (n < sizeof f.b) f.b[n++] = (uint8_t)c; }
  if (!n || nx == mbsTail) return;              // tele a sor: a keret elveszik (a master megismétli)
  f.n = n; mbsHead = nx;
}
static void mbsSetup() {
  mbs.init(info.mbsTab, info.mbsCount, info.dbdTab, info.dbdCount);
  mbsNetFlags = mbs.flags;
  mbsHead = mbsTail = 0;
  if (!(mbs.flags & tmb::Server::F_RTU) || mbUartOn) return;
  if (!mbsFrames) mbsFrames = (MbsFrame *)malloc(sizeof(MbsFrame) * 2);
  if (!mbsFrames) return;
  uint32_t cfg = mbs.fmt == 1 ? SERIAL_8E1 : mbs.fmt == 2 ? SERIAL_8O1 : mbs.fmt == 3 ? SERIAL_8N2 : SERIAL_8N1;
  Serial1.setRxBufferSize(512);
  Serial1.begin(tmb::BAUDS[mbs.baudIdx & 7], cfg, mbs.rx, mbs.tx);
  if (mbs.de != 0xFF) { Serial1.setPins(mbs.rx, mbs.tx, -1, mbs.de); Serial1.setMode(UART_MODE_RS485_HALF_DUPLEX); }
  Serial1.setRxTimeout(4);                      // ≈ 3,5 karakternyi csend = a keret vége (Modbus RTU)
  Serial1.onReceive(mbsOnRx, true);
  mbsUartOn = true;
}
// a beérkezett RTU-keretek feldolgozása – a loop-ban, a ciklusok között (konzisztens memóriakép)
static void mbsPoll() {
  if (!mbsUartOn || !mbsFrames) return;
  while (mbsTail != mbsHead) {
    MbsFrame &f = mbsFrames[mbsTail];
    bool echo = f.n == mbsLastTxN && memcmp(f.b, mbsLastTx, f.n) == 0;
    if (!echo) {
      VmMem mem;
      uint16_t r = mbs.rtu(f.b, f.n, mbsLastTx, mem, monoMs());
      if (r) { mbsLastTxN = r; Serial1.write(mbsLastTx, r); } else mbsLastTxN = 0;
    } else mbsLastTxN = 0;
    mbsTail = (uint8_t)((mbsTail + 1) % 2);
  }
}
// TáltosNet-master: a 'MBT1' függelék (partnerek 38 bájtosan, tételek 8 bájtosan)
static void tcpSetup() {
  TcpPart tp[4]; TcpItem ti[16];
  uint8_t np = info.mbtParts > 4 ? 4 : info.mbtParts, ni = info.mbtItems > 16 ? 16 : info.mbtItems;
  for (uint8_t i = 0; i < np; i++) {
    const uint8_t *e = info.mbtTab + i * 38; TcpPart &p = tp[i];
    memcpy(p.ip, e, 4); p.port = e[4] | (e[5] << 8); p.unit = e[6]; p.per = e[8] | (e[9] << 8); p.st = e[10] | (e[11] << 8);
    memcpy(p.name, e + 12, 26); p.name[26] = 0;
    if (!p.port) p.port = 502;
    if (p.per < 20) p.per = 20;
  }
  for (uint8_t i = 0; i < ni; i++) { const uint8_t *e = info.mbtItemTab + i * 8; TcpItem &t = ti[i]; t.p = e[0]; t.fc = e[1]; t.reg = e[2] | (e[3] << 8); t.qty = e[4]; t.off = e[6] | (e[7] << 8); }
  tcpLock();
  memcpy(tcpParts, tp, sizeof tp); memcpy(tcpItems, ti, sizeof ti); tcpPartN = np; tcpItemN = ni; tcpTmo = info.mbtTimeout ? info.mbtTimeout : 500;
  memset(tcpMask, 0, sizeof tcpMask); memset(tcpShadow, 0, sizeof tcpShadow);
  for (uint8_t i = 0; i < ni; i++) if (ti[i].fc == 3 || ti[i].fc == 4) for (uint16_t b = ti[i].off; b < ti[i].off + ti[i].qty * 2 && b < 64; b++) tcpMask[b] = 1;
  for (uint8_t i = 0; i < 4; i++) tcpPartSt[i] = 0xFF;
  tcpGen = tcpGen + 1;
  tcpUnlock();
}
// PUT/GET-kapcsolatok ('PGC1')
static void pgSetup() {
  pgConnN = info.pgcCount > 8 ? 8 : info.pgcCount;
  for (uint8_t i = 0; i < pgConnN; i++) {
    const uint8_t *e = info.pgcTab + i * 38; PgConn &c = pgConns[i];
    c.id = e[0] | (e[1] << 8); c.kind = e[2]; c.unit = e[3]; memcpy(c.ip, e + 4, 4); c.port = e[8] | (e[9] << 8); c.tmo = e[10] | (e[11] << 8);
    memcpy(c.name, e + 12, 26); c.name[26] = 0;
    if (!c.port) c.port = 502;
    if (c.tmo < 100) c.tmo = 1000;
  }
  pgEpoch++; pgRtuJob = -1;
}
// a ciklus után: a kimenő Q-kép a TáltosNet-masternek (írni csak RUN-ban)
static void tcpSyncQ() {
  if (!tcpItemN) return;
  tcpLock(); memcpy(tcpQ, vm.Q, sizeof tcpQ); tcpRun = state == ST_RUN && outsLive(); tcpUnlock();
}
static int pgConnIdx(uint16_t id) { for (uint8_t i = 0; i < pgConnN; i++) if (pgConns[i].id == id) return i; return -1; }
static bool netUp();
// PUT/GET: a VM kéréseinek továbbítása és lezárása – a loop-ban, a ciklusok között
static void pgDispatch() {
  if (!vm.jobs) return;
  if (pgx) for (int i = 0; i < PG_MAX_JOBS; i++) {
    if (pgx[i].st != 2) continue;
    if (pgx[i].epoch == pgEpoch) { vm.jobDone(i, pgx[i].status, pgx[i].data, pgx[i].len); if (pgx[i].status) pgErr++; else pgOk++; }
    pgx[i].st = 0;
  }
  if (mb && mb->jobState == 3) {
    if (pgRtuJob >= 0 && pgRtuEpoch == pgEpoch) { vm.jobDone(pgRtuJob, mb->jobStatus, mb->jobResp, mb->jobRespLen); if (mb->jobStatus) pgErr++; else pgOk++; }
    mb->jobState = 0; pgRtuJob = -1;
  }
  for (int i = 0; i < PG_MAX_JOBS; i++) {
    Job &j = vm.jobs[i];
    if (j.state != 1) continue;
    int ci = pgConnIdx(j.conn);
    if (ci < 0 || (j.put && !outsLive())) { vm.jobDone(i, 3); pgErr++; continue; }   // szimulált folyamat alatt másik PLC-be sem írunk
    const PgConn &c = pgConns[ci];
    uint8_t pdu[8 + PG_MAX_LEN];
    pdu[0] = j.put ? tmb::FC_PUT : tmb::FC_GET; pdu[1] = j.area; pdu[2] = j.db >> 8; pdu[3] = (uint8_t)j.db; pdu[4] = j.off >> 8; pdu[5] = (uint8_t)j.off; pdu[6] = j.len;
    uint8_t n = 7; if (j.put) { memcpy(pdu + 7, j.data, j.len); n = (uint8_t)(7 + j.len); }
    if (c.kind == 1) {
      if (!mb) { vm.jobDone(i, 3); pgErr++; continue; }
      if (pgRtuJob >= 0 || mb->jobState) continue;   // egyszerre egy RS485-ös kérés; ez a következő körben megy
      if (mb->jobPut(c.unit, pdu, n)) { j.state = 2; pgRtuJob = (int8_t)i; pgRtuEpoch = pgEpoch; }
      continue;
    }
#if TPLC_NET
    if (!netUp()) { vm.jobDone(i, 3); pgErr++; continue; }
    if (!pgx) pgx = (PgXfer *)calloc(PG_MAX_JOBS, sizeof(PgXfer));
    if (!pgx || pgx[i].st) continue;
    PgXfer &x = pgx[i];
    x.conn = (uint8_t)ci; memcpy(x.pdu, pdu, n); x.pduLen = n; x.len = 0; x.status = 0; x.epoch = pgEpoch;
    j.state = 2;
    __sync_synchronize();
    x.st = 1;
#else
    vm.jobDone(i, 3); pgErr++;
#endif
  }
}
// a programkép 'HPT1' függelékéből panelenként a változótábla (a régi táblák felszabadítása után) – csak a loop taszkból
static void ptabLoad() {
  for (uint8_t i = 0; i < ptabN; i++) { free(ptabs[i]); ptabs[i] = nullptr; }
  ptabN = 0; ptabRtu = 0;
  for (uint8_t i = 0; i < MAX_PTABS; i++) { loopHmis[i].k = i; loopHmiList[i] = &loopHmis[i]; }
  for (uint8_t i = 0; i < info.mbCount; i++) if (info.mbTab[i * 11 + 1] == tmb::FC_PANEL) ptabRtu++;
  const uint8_t *e = info.ptTab;
  uint8_t n = info.ptCount > MAX_PTABS ? MAX_PTABS : info.ptCount;
  for (uint8_t i = 0; i < n && e; i++) {
    uint16_t len = e[0] | (e[1] << 8); const uint8_t *b = e + 2;
    e += 2 + len;
    uint16_t c = b[4] | (b[5] << 8);
    if (c > tnet::MAX_TAGS) c = tnet::MAX_TAGS;
    PanelTab *p = (PanelTab *)malloc(sizeof(PanelTab) + (c ? c - 1 : 0) * sizeof(tnet::Tag));
    ptabs[i] = p; ptabN = (uint8_t)(i + 1);
    if (!p) continue;                               // nincs memória: a panel „eltérő konfiguráció” (3) lesz
    bool ok = true;
    for (uint16_t k = 0; k < c; k++) {
      const uint8_t *q = b + 6 + k * 6;
      tnet::Tag &t = p->t[k];
      t.area = q[0]; t.off = q[1] | (q[2] << 8); t.bit = q[3]; t.size = q[4]; t.flags = q[5];
      bool areaOk = t.area == A_I || t.area == A_Q || t.area == A_M || t.area == A_D;
      bool sizeOk = t.bit != 0xFF ? t.bit < 8 : (t.size == 1 || t.size == 2 || t.size == 4);
      if (!areaOk || !sizeOk) ok = false;
      if ((t.flags & 1) && !(t.area == A_M || t.area == A_D)) t.flags &= ~1;   // írni csak M-et és DB-t
    }
    if (!ok) { free(p); ptabs[i] = nullptr; continue; }
    p->m.build(p->t, c, crc32(b, len));   // aláírás: a HTG1-tábla CRC32-je (a Studio ugyanígy számolja a panelnek)
  }
}
// HMI-panelek TCP-n: a programkép 'HMP1' függeléke (ip[4] port(u16) időköz(u16) állapot(u16) név[26]) – 36 bájt/panel
static void hpSetup() {
  uint8_t n = info.hpCount > 4 ? 4 : info.hpCount;
  TcpPanel tmp[4];
  for (uint8_t i = 0; i < n; i++) {
    const uint8_t *e = info.hpTab + i * 36;
    TcpPanel &p = tmp[i];
    memcpy(p.ip, e, 4); p.port = e[4] | (e[5] << 8); p.per = e[6] | (e[7] << 8); p.st = e[8] | (e[9] << 8);
    memcpy(p.name, e + 10, 26); p.name[26] = 0;
    if (!p.port) p.port = 502;
    if (p.per < 20) p.per = 20;
  }
#if TPLC_NET
  taskENTER_CRITICAL(&hpMux);
#endif
  memcpy(tcpPanels, tmp, sizeof tmp); tcpPanelN = n; tcpPanelTmo = info.hpTimeout ? info.hpTimeout : 500;
  for (uint8_t i = 0; i < 4; i++) tcpPanelSt[i] = 0xFF;
  tcpPanelGen = tcpPanelGen + 1;
#if TPLC_NET
  taskEXIT_CRITICAL(&hpMux);
#endif
}

// --------------------------------------------------------------------------
// PLC-óra (fw 0.12.0; TIA: Pontos idő, Időszinkronizálás). A VM órája (RD_SYS_T…) a monoton időhöz mért UTC; forrása:
// a rendszeróra indításkor (ESP32: szoftveres újraindulás után megmarad, tápkimaradás után nem), a Studio (C_TIME),
// az NTP (WiFi-állomáson) vagy a program (WR_SYS_T / WR_LOC_T). Beállítatlanul 2012-01-01 00:00 UTC-ről indul.
// --------------------------------------------------------------------------
static uint8_t clkSrc = 0;            // 0 nincs beállítva, 1 Studio, 2 NTP, 3 program, 4 indításkor a rendszerórából
static volatile bool ntpSynced = false;
static uint32_t ntpLastMs = 0;
#if defined(TPLC_SIM)
static int64_t simUtc = 0; static uint32_t simAt = 0;    // a PC-s tesztben nem állítjuk a gép óráját
static int64_t sysTimeGet() { return simUtc ? simUtc + (int64_t)(uint32_t)(millis() - simAt) : 0; }
static void sysTimeSet(int64_t ms) { simUtc = ms; simAt = millis(); }
#else
static int64_t sysTimeGet() { struct timeval tv; gettimeofday(&tv, nullptr); return (int64_t)tv.tv_sec * 1000 + tv.tv_usec / 1000; }
static void sysTimeSet(int64_t ms) { struct timeval tv; tv.tv_sec = (time_t)(ms / 1000); tv.tv_usec = (suseconds_t)((ms % 1000) * 1000); settimeofday(&tv, nullptr); }
#endif
static const int64_t CLK_VALID_MIN = 1577836800000LL;   // 2020-01-01: ennél korábbi rendszeridő = nincs beállítva
static void clockInit() {
  int64_t t = sysTimeGet();
  if (t >= CLK_VALID_MIN) { vm.setClock(t, monoMs()); clkSrc = 4; }
}
static void clockSet(int64_t utc, uint8_t src) { sysTimeSet(utc); vm.setClock(utc, monoMs()); clkSrc = src; }
// a ciklus után: a program állította az órát → a rendszeróra is; az NTP szinkronizált → a VM órája
static void clockPoll() {
  if (vm.clkWritten) { vm.clkWritten = false; sysTimeSet(vm.clockUtc(monoMs())); clkSrc = 3; }
  if (ntpSynced) { ntpSynced = false; int64_t t = sysTimeGet(); if (t >= CLK_VALID_MIN) { vm.setClock(t, monoMs()); clkSrc = 2; ntpLastMs = millis(); } }
}
// NTP-kiszolgálók a programképből ('TMZ1'); a hálózati taszk indítja, ha a WiFi-állomás vagy az Ethernet kapcsolódott
static char ntpSrv[3][16];
static uint8_t ntpN = 0; static uint32_t ntpIntS = 10;
static volatile uint16_t ntpGen = 0;
static void ntpLoad() {
  uint8_t n = 0;
  if (info.tmz && (info.tmz[4] & 2)) {
    for (uint8_t i = 0; i < info.tmz[15] && i < 4 && n < 3; i++) { const uint8_t *a = info.tmz + 18 + i * 4; snprintf(ntpSrv[n++], 16, "%u.%u.%u.%u", a[0], a[1], a[2], a[3]); }
    ntpIntS = info.tmz[16] | (info.tmz[17] << 8);
  }
  ntpN = n; ntpGen = ntpGen + 1;
}

static bool loadImage(const uint8_t *img, uint32_t len) {
  ImageInfo h;
  if (parseImage(img, len, h) != 0) return false;
  if (img != progBuf) memcpy(progBuf, img, len);
  progLen = len;
  parseImage(progBuf, progLen, info);
  vm.setImage(info);
  retainRestore();
  minCycleMs = info.minCycleMs;
  maxCycleMs = info.maxCycleMs ? info.maxCycleMs : 150;
  commLoad = info.commLoad;
  configurePins();
  aixSetup();
  ptabLoad();
  mbSetup();
  mbsSetup();
  hpSetup();
  tcpSetup();
  pgSetup();
  ntpLoad();
  hwMap();
  hasProg = true;
  return true;
}

static void saveAutorun(bool run) {
  File f = LittleFS.open(RUN_FILE, "w");
  if (f) { f.write((uint8_t)(run ? 1 : 0)); f.close(); }
}

static bool loadFromFlash() {
  File f = LittleFS.open(PROG_FILE, "r");
  if (!f) return false;
  uint32_t n = f.size();
  if (n > sizeof progBuf) { f.close(); return false; }
  f.read(progBuf, n);
  f.close();
  return loadImage(progBuf, n);
}

static void goStop() {
  if (state == ST_RUN) retainSave(true);
  state = ST_STOP;
  writeOutputs(true);
}

// Kommunikációs terhelés (0.16.5, mint az ipari CPU-k „Communication load” beállítása): egymagos lapkán a program alatt a hálózati taszk nem
// jut szóhoz, ezért a ciklusok között a futásidővel arányos szünetet kap: futásidő × p / (100 − p), azaz a teljes idő p %-a. A szünet
// alatt a loop 1 ms-onként körbejár (postafiók, soros port, Modbus, megszakítás-OB-k), csak új ciklust nem indít. Kikapcsolt hálózatnál
// legfeljebb 1 ms. Két magnál a hálózat a másik magon fut, ott nincs szünet.
static uint16_t commTicks = 0;       // hátralévő szünet (ms)
static uint64_t commFromUs = 0;      // a legutóbbi szünet vége
static bool commShared() {
#if TPLC_NET && CONFIG_FREERTOS_UNICORE
  return true;
#elif defined(TPLC_SIM)
  static int e = -1; if (e < 0) e = getenv("TPLC_SIM_UNICORE") ? 1 : 0; return e == 1;
#else
  return false;
#endif
}
static bool netUp();
static void commPlan() {             // ciklus után: mekkora szünet jár
  uint64_t us = (monoUs() - commFromUs) * commLoad / (100 - commLoad);
  if (!netUp() && us > 1000) us = 1000;
  commTicks = us > 1000000 ? 1000 : (uint16_t)(us / 1000);
}
static void commPause() {            // egy rendszer-ütemnyi idő a hálózatnak
  delay(1);
  if (commTicks) commTicks--;
  if (!commTicks) commFromUs = monoUs();
}

static bool goRun() {
  if (!hasProg) return false;
  vm.fault[0] = 0;
  state = ST_RUN;
  firstScan = true;
  cycleMaxUs = 0; cycleMaxAtMs = 0; cycleMaxNet = false;
  cycLog = { 0, 0, 0, 0, false };
  commTicks = 0; commFromUs = monoUs();
  lastCycleMs = monoMs() - minCycleMs;
  return true;
}

// --------------------------------------------------------------------------
// Hálózati HMI: fájlok, beállítások, a PLC-memória elérése a ciklushatáron
// --------------------------------------------------------------------------
static tnet::Core netCore;
static const char *NET_FILE = "/net.cfg", *USERS_FILE = "/users.bin", *TRUST_FILE = "/trust.bin";   // trust.bin: megbízható gépek (0.7.0)
// 4: /proj.sig – a letöltött projekt blokkonkénti aláírásai (0.8.0, a Studio írja és olvassa vissza: online–offline összevetés)
static const char *HMI_FILES[5] = { nullptr, "/hmi.json", "/hmi.tags", "/hmi.html.gz", "/proj.sig" };
static const uint32_t HMI_MAX[5] = { 0, 98304, 4096, 196608, 24576 };
// net.cfg: jelzők (bit0 WiFi be, bit1 tartalék hozzáférési pont), SSID, jelszó, gépnév, AP-jelszó
struct NetCfg { uint8_t flags; char ssid[33], pass[65], host[33], apPass[65]; };
static NetCfg netCfg;
static const uint16_t NETCFG_LEN = 1 + 33 + 65 + 33 + 65;
static volatile bool netReloadUsers = false, netReloadTags = false, netApplyReq = false, netReloadTrust = false;
static volatile uint32_t netApplyAt = 0;     // 0.8.0: a hálózat újraindítása legkorábban ekkor (a válasz előbb kimegy)
// TáltosNet-interfész (0.8.0, TIA: PROFINET-interfész → IP-protokoll): /ip.cfg 'IPD1' mód(0 DHCP, 1 fix) ip[4] maszk[4] router[4]
// A projektből (a programkép 'IPC1' függeléke) letöltéskor ide íródik, ezért MRES / más program után is megmarad (mint az S7-nél);
// amíg a betöltött program a projektből adja, online (C_IP_SET) nem írható át (ipLock bit0 IP, bit1 eszköznév).
struct IpCfg { uint8_t mode, ip[4], mask[4], gw[4]; };
static IpCfg ipCfg = { 0, { 0 }, { 0 }, { 0 } };
static uint8_t ipLock = 0;
static const char *IP_FILE = "/ip.cfg";
// A WiFi adatai a loop taszknak (0.16.1): a WiFi-könyvtárat csak a hálózati taszk hívja. Közvetlen hívásnál a C_NET_INFO épp a rádió
// leállítása közben is belenyúlhatott, kikapcsolt állomásnál (csak saját hálózat) pedig csupa nulla MAC jött vissza.
struct NetSnap { uint8_t ip[4], apIp[4], mac[6], clients; int8_t rssi; };
static NetSnap netSnap = { { 0 }, { 0 }, { 0 }, 0, 0 };
static uint8_t netStatus = 0;   // WiFi: 0 ki, 1 kapcsolódik, 2 kapcsolódva (állomás), 3 saját hozzáférési pont
// Vezetékes Ethernet (0.16.0): /eth.cfg 'ETD1' be jelzők SCLK MISO MOSI CS – a programkép 'ETH1' függelékéből letöltéskor íródik ide,
// ezért program nélkül (MRES, új firmware) is elérhető marad a PLC a kábelen. Jelzők bit0: a TáltosNet-interfész (a projekt
// IP-címe) az Ethernet-porton él; ilyenkor a WiFi DHCP-vel kap címet, különben az Ethernet.
struct EthCfg { uint8_t on, flags, sclk, miso, mosi, cs; };
static EthCfg ethCfg = { 0, 0, 0, 0, 0, 0 };
static const char *ETH_FILE = "/eth.cfg";
enum EthSt : uint8_t { ETH_OFF = 0, ETH_START = 1, ETH_NOCHIP = 2, ETH_NOLINK = 3, ETH_NOIP = 4, ETH_UP = 5, ETH_UNSUPPORTED = 255 };
static volatile uint8_t ethSt = ETH_OFF;
#if TPLC_ETH || defined(TPLC_SIM)
static const bool ETH_HW = true;
#else
static const bool ETH_HW = false;
#endif
static bool ethPrimary() { return ETH_HW && ethCfg.on && (ethCfg.flags & 1); }
// van-e IP-hálózat (WiFi-állomás, saját hozzáférési pont vagy vezetékes Ethernet)
static bool netUp() { return netStatus == 2 || netStatus == 3 || ethSt == ETH_UP; }
// Jelzők (/net.cfg 0. bájt): bit0 WiFi be, bit1 saját hálózat tartaléknak (ha a megadott hálózat nem érhető el),
// bit4 saját hálózat mindig (0.3.1). Saját hálózat neve: a gépnév, ha nem az alapértelmezett, különben TaltosPLC-xxxx.
static const uint8_t NF_WIFI = 1, NF_AP_FALLBACK = 2, NF_AP_ALWAYS = 16;
// bit5 (0.6.0): mérnöki hozzáférés hálózaton – programletöltés, RUN/STOP, megfigyelés, OTA a Studióból WiFin, csak mérnök
// szerepkörű felhasználóval. Alapból KI, és csak USB-n kapcsolható be (fizikai hozzáférés kell hozzá, mint a WiFi-beállításhoz).
static const uint8_t NF_ENG = 32;
// bit6 (0.7.0): védelem nélküli (oktatási) mód – alapból KI; bekapcsolva bárki mérnökként lép be, a mérnöki hozzáférés és minden
// beállítás (WiFi, felhasználók, OTA) megbízható gép nélkül is elérhető. Bekapcsolni USB-n vagy megbízható gépről lehet.
static const uint8_t NF_OPEN = 64;
// egy mérnöki kérés legnagyobb adatrésze (a Studio ennyit küld egyszerre; a /api/hello is ezt jelzi, 0 = kikapcsolva)
#if defined(TPLC_SIM)
static const uint16_t ENG_CHUNK = 1000;   // a PC-s tesztben a C_NET_SIM soros kerete szab határt
#else
static const uint16_t ENG_CHUNK = 4096;
#endif
static void netSecApply() {
  netCore.open = (netCfg.flags & NF_OPEN) != 0;
  netCore.engMax = (netCfg.flags & (NF_ENG | NF_OPEN)) ? ENG_CHUNK : 0;
}
// WiFi-keresés (C_NET_SCAN): 0 nincs, 1 kérve, 2 fut, 3 kész, 4 sikertelen
struct ScanNet { int8_t rssi; uint8_t enc, ch; char ssid[33]; };
static const int SCAN_MAX = 16;
static ScanNet scanRes[SCAN_MAX];
static volatile uint8_t scanState = 0;
static uint8_t scanN = 0;
static void apNameOf(char *out, size_t n, const uint8_t *mac) {
  if (strcmp(netCfg.host, "taltosplc") != 0) { strncpy(out, netCfg.host, n - 1); out[n - 1] = 0; }
  else snprintf(out, n, "TaltosPLC-%02X%02X", mac[4], mac[5]);
}
// a találatok rendezése jelerősség szerint, azonos nevűekből a legerősebb, rejtett hálózat nélkül
static void scanAdd(const char *ssid, int rssi, uint8_t enc, uint8_t ch) {
  if (!ssid[0]) return;
  for (int i = 0; i < scanN; i++) if (!strcmp(scanRes[i].ssid, ssid)) { if (rssi > scanRes[i].rssi) { scanRes[i].rssi = rssi; scanRes[i].enc = enc; scanRes[i].ch = ch; } return; }
  if (scanN < SCAN_MAX) { ScanNet &r = scanRes[scanN++]; r.rssi = rssi; r.enc = enc; r.ch = ch; strncpy(r.ssid, ssid, 32); r.ssid[32] = 0; }
  else if (rssi > scanRes[SCAN_MAX - 1].rssi) { ScanNet &r = scanRes[SCAN_MAX - 1]; r.rssi = rssi; r.enc = enc; r.ch = ch; strncpy(r.ssid, ssid, 32); r.ssid[32] = 0; }
  for (int i = scanN - 1; i > 0 && scanRes[i].rssi > scanRes[i - 1].rssi; i--) { ScanNet t = scanRes[i]; scanRes[i] = scanRes[i - 1]; scanRes[i - 1] = t; }
}

static uint32_t crc32Upd(uint32_t c, const uint8_t *p, uint32_t n) {
  c = ~c;
  for (uint32_t i = 0; i < n; i++) { c ^= p[i]; for (int k = 0; k < 8; k++) c = (c >> 1) ^ (0xEDB88320u & (0u - (c & 1))); }
  return ~c;
}
static bool readWholeFile(const char *path, uint8_t *buf, uint32_t max, uint32_t &len) {
  File f = LittleFS.open(path, "r");
  if (!f) return false;
  len = f.read(buf, max);
  bool tooBig = f.read() >= 0;
  f.close();
  return !tooBig;
}
static void netLoadUsers() {
  static uint8_t b[5 + 8 * 65 + 1]; uint32_t n = 0;
  if (readWholeFile(USERS_FILE, b, sizeof b - 1, n)) netCore.loadUsers(b, n); else netCore.userCount = 0;
  netCore.clearSessions();
}
// megbízható gépek (0.7.0): a hálózati taszk a saját példányát a fájlból tölti (módosításkor a netReloadTrust jelzi)
static const uint16_t TRUST_FILE_MAX = 5 + tnet::MAX_TRUST * tnet::TRUST_REC;
static void netLoadTrust() {
  uint8_t b[TRUST_FILE_MAX + 1]; uint32_t n = 0;
  if (!(readWholeFile(TRUST_FILE, b, sizeof b - 1, n) && netCore.loadTrust(b, n))) netCore.trustCount = 0;
}
static void netLoadTags() {
  static uint8_t b[6 + 512 * 6 + 1]; uint32_t n = 0;
  if (!(readWholeFile(HMI_FILES[2], b, sizeof b - 1, n) && netCore.loadTags(b, n))) { netCore.tagCount = 0; netCore.hmiLoaded = false; }
  netCore.hmiPage = LittleFS.exists(HMI_FILES[3]);
}
// 0.6.1: a /api/hello azonosító sorai (gépnév, lapka, firmware) – a Studio „Elérhető eszközök” listájához
static void netSetIdent() {
  snprintf(netCore.ident, sizeof netCore.ident, "%s\n%s\n%s", netCfg.host, ESP.getChipModel(), TPLC_FW_VERSION);
}
static void netLoadCfg() {
  memset(&netCfg, 0, sizeof netCfg);
  strcpy(netCfg.host, "taltosplc");
  uint8_t b[NETCFG_LEN + 1]; uint32_t n = 0;
  if (readWholeFile(NET_FILE, b, sizeof b - 1, n) && n == NETCFG_LEN) {
    netCfg.flags = b[0];
    memcpy(netCfg.ssid, b + 1, 33); memcpy(netCfg.pass, b + 34, 65); memcpy(netCfg.host, b + 99, 33); memcpy(netCfg.apPass, b + 132, 65);
    netCfg.ssid[32] = netCfg.pass[64] = netCfg.host[32] = netCfg.apPass[64] = 0;
    if (!netCfg.host[0]) strcpy(netCfg.host, "taltosplc");
  }
  netSecApply();
  netSetIdent();
  memset(&ipCfg, 0, sizeof ipCfg);
  uint8_t ib[18]; uint32_t in = 0;
  if (readWholeFile(IP_FILE, ib, sizeof ib - 1, in) && in == 17 && !memcmp(ib, "IPD1", 4)) { ipCfg.mode = ib[4] ? 1 : 0; memcpy(ipCfg.ip, ib + 5, 4); memcpy(ipCfg.mask, ib + 9, 4); memcpy(ipCfg.gw, ib + 13, 4); }
  memset(&ethCfg, 0, sizeof ethCfg);
  uint8_t eb[11]; uint32_t en = 0;
  if (readWholeFile(ETH_FILE, eb, sizeof eb - 1, en) && en == 10 && !memcmp(eb, "ETD1", 4)) memcpy(&ethCfg, eb + 4, 6);
}
static bool ethSave() {
  uint8_t b[10]; memcpy(b, "ETD1", 4); memcpy(b + 4, &ethCfg, 6);
  File f = LittleFS.open("/eth.tmp", "w");
  if (!f || f.write(b, sizeof b) != sizeof b) { if (f) f.close(); return false; }
  f.close();
  LittleFS.remove(ETH_FILE);
  return LittleFS.rename("/eth.tmp", ETH_FILE);
}
// a négy SPI-láb létezik, különböző, és nem a flash / PSRAM / USB lába (hibás kép ne tehesse indíthatatlanná a lapot)
static bool ethPinsOk(const uint8_t *g) {
  for (int i = 0; i < 4; i++) {
    for (int k = 0; k < i; k++) if (g[k] == g[i]) return false;
#if TPLC_ETH && defined(CONFIG_IDF_TARGET_ESP32S3)
    if (g[i] > 48 || (g[i] >= 19 && g[i] <= 20) || (g[i] >= 22 && g[i] <= 37)) return false;
#elif TPLC_ETH
    if (g[i] > 39 || (g[i] >= 6 && g[i] <= 11) || (i != 1 && g[i] > 33)) return false;   // 34–39 csak bemenet: csak MISO lehet
#else
    if (g[i] > 48) return false;
#endif
  }
  return true;
}
// (a függvények a globális példányokat írják – saját típus a szignatúrában az Arduino-prototípusok miatt nem lehet)
static bool ipSave() {
  const IpCfg &c = ipCfg;
  uint8_t b[17]; memcpy(b, "IPD1", 4); b[4] = c.mode; memcpy(b + 5, c.ip, 4); memcpy(b + 9, c.mask, 4); memcpy(b + 13, c.gw, 4);
  File f = LittleFS.open("/ip.tmp", "w");
  if (!f || f.write(b, sizeof b) != sizeof b) { if (f) f.close(); return false; }
  f.close();
  LittleFS.remove(IP_FILE);
  return LittleFS.rename("/ip.tmp", IP_FILE);
}
static bool netCfgSave() {
  const NetCfg &c = netCfg;
  uint8_t b[NETCFG_LEN];
  b[0] = c.flags; memcpy(b + 1, c.ssid, 33); memcpy(b + 34, c.pass, 65); memcpy(b + 99, c.host, 33); memcpy(b + 132, c.apPass, 65);
  File f = LittleFS.open(NET_FILE, "w");
  if (!f || f.write(b, sizeof b) != sizeof b) { if (f) f.close(); return false; }
  f.close();
  return true;
}
// érvényes (folytonos, /8…/30) alhálózati maszk és hozzá illő cím (nem hálózat- és nem szórási cím, a router ugyanabban a hálózatban)
// c: mód(1) ip[4] maszk[4] router[4] – az IpCfg bájtjai
static bool ipCfgOk(const uint8_t *c) {
  if (!c[0]) return true;
  uint32_t ip = (uint32_t)c[1] << 24 | c[2] << 16 | c[3] << 8 | c[4];
  uint32_t m = (uint32_t)c[5] << 24 | c[6] << 16 | c[7] << 8 | c[8];
  uint32_t gw = (uint32_t)c[9] << 24 | c[10] << 16 | c[11] << 8 | c[12];
  int bits = 0; while (bits < 32 && (m & (0x80000000u >> bits))) bits++;
  if (bits < 8 || bits > 30 || (uint32_t)(m << bits) != 0) return false;
  if ((ip & ~m) == 0 || (ip & ~m) == ~m || c[1] == 0 || c[1] == 127 || c[1] >= 224) return false;
  if (gw && ((gw & m) != (ip & m) || gw == ip)) return false;
  return true;
}
static void netReapply(uint32_t delayMs) { netApplyAt = millis() + delayMs; netApplyReq = true; }
static bool hostOk(const char *h);
// a betöltött program 'IPC1' függeléke → /ip.cfg és a gépnév (csak ha eltér); a hálózat 1,5 s múlva indul újra az új címmel
static void netFromImage(bool reapply) {
  uint8_t lock = 0;
  bool changed = false;
  if (hasProg && info.ipc) {
    const uint8_t *t = info.ipc;
    if (t[0] & 1) {
      IpCfg c; c.mode = 1; memcpy(c.ip, t + 1, 4); memcpy(c.mask, t + 5, 4);
      if (t[0] & 4) memcpy(c.gw, t + 9, 4); else memset(c.gw, 0, 4);
      if (ipCfgOk((const uint8_t *)&c)) {
        lock |= 1;
        if (memcmp(&c, &ipCfg, sizeof c) != 0) { IpCfg old = ipCfg; ipCfg = c; if (!ipSave()) ipCfg = old; else changed = true; }
        if (changed) { diagAdd(DE_WIFI, 10, 1, (uint32_t)c.ip[0] << 24 | c.ip[1] << 16 | c.ip[2] << 8 | c.ip[3], 0); }
      }
    }
    if (t[0] & 2) {
      char nm[33]; memcpy(nm, t + 13, 32); nm[32] = 0;
      if (hostOk(nm)) {
        lock |= 2;
        if (strcmp(nm, netCfg.host) != 0) { NetCfg old = netCfg; strcpy(netCfg.host, nm); if (netCfgSave()) { netSetIdent(); changed = true; diagAdd(DE_WIFI, 10, 2, 0, 0); } else netCfg = old; }
      }
    }
  }
  ipLock = lock;
  // vezetékes Ethernet ('ETH1', 0.16.0): a betöltött program hardverkonfigurációja dönt; program nélkül a régi beállítás marad
  if (ETH_HW && hasProg) {
    EthCfg e = { 0, 0, 0, 0, 0, 0 };
    if (info.eth && ethPinsOk(info.eth + 1)) { e.on = 1; e.flags = info.eth[0] & 1; e.sclk = info.eth[1]; e.miso = info.eth[2]; e.mosi = info.eth[3]; e.cs = info.eth[4]; }
    if (memcmp(&e, &ethCfg, sizeof e) != 0) { EthCfg old = ethCfg; ethCfg = e; if (!ethSave()) ethCfg = old; else changed = true; }
#if defined(TPLC_SIM)
    // PC-s teszt: TPLC_SIM_ETH=1 – a modul válaszol és van kábel, különben a modul nincs a buszon
    ethSt = !ethCfg.on ? ETH_OFF : getenv("TPLC_SIM_ETH") ? ETH_UP : ETH_NOCHIP;
#endif
  }
  if (changed && reapply) netReapply(1500);
}
static bool hostOk(const char *h) {
  size_t l = strlen(h);
  if (!l || l > 32 || h[0] == '-' || h[l - 1] == '-') return false;
  for (size_t i = 0; i < l; i++) { char c = h[i]; if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-')) return false; }
  return true;
}

// A HMI-kérés végrehajtása a VM memóriáján (a hívó gondoskodik róla, hogy ciklushatáron fusson)
static void netDoJob(tnet::Job &j) {
  j.ok = true; j.len = 0;
  for (uint16_t i = 0; i < j.n; i++) {
    const tnet::Tag &t = j.t[i];
    uint16_t size; uint8_t *m = vm.areaPtr(t.area, size);
    uint16_t need = t.bit != 0xFF ? 1 : t.size;
    if (!m || (t.area != A_I && t.area != A_Q && t.area != A_M && t.area != A_D) || t.off + need > size) { j.ok = false; return; }
    if (j.op == tnet::J_READ) {
      if (t.bit != 0xFF) j.data[j.len++] = (m[t.off] >> t.bit) & 1;
      else { memcpy(j.data + j.len, m + t.off, t.size); j.len += t.size; }
    } else {
      if (!(t.flags & 1) || (t.area != A_M && t.area != A_D)) { j.ok = false; return; }
      if (t.bit != 0xFF) { if (j.data[0]) m[t.off] |= (1 << t.bit); else m[t.off] &= ~(1 << t.bit); }
      else memcpy(m + t.off, j.data, t.size);
    }
  }
}
static void netStateText(char *out, size_t n) {
  snprintf(out, n, "%s\n%lu\n%s\n%s", state == ST_RUN ? "RUN" : state == ST_STOP ? "STOP" : "HIBA",
           (unsigned long)cycleLastUs, hasProg ? info.name : "", vm.fault);
}

#if TPLC_NET
// Postafiók a hálózati taszk és a PLC-ciklus (loop) között: a kérés a ciklus végén fut le,
// így a HMI mindig teljes ciklus utáni állapotot lát, és az írás a következő ciklus elején hat.
static portMUX_TYPE mbMux = portMUX_INITIALIZER_UNLOCKED;
static volatile uint8_t mbState = 0;   // 0 üres, 1 vár, 3 feldolgozás alatt, 2 kész, 4 elhagyott
static volatile uint8_t mbKind = 0;    // a munka fajtája: 0 = webes HMI (netCore.job), 1 = HMI-panel TCP-n (hpJob), 2 = TáltosNet-szerver (mbsTcpJob),
                                       // 3 = mérnöki parancs (engJob, 0.6.0)
static SemaphoreHandle_t mbSem = nullptr;
static SemaphoreHandle_t netLock = nullptr;   // a postafiók és a netCore: a webszerver és a hálózati taszk közül egyszerre csak az egyik (0.17.0)
// a munka átadása a loop-nak és várakozás az eredményre (alapból legfeljebb 2 s) – a hálózati és a webszerver-taszkból
static bool mailboxPost(uint8_t kind, uint32_t waitMs) {
  taskENTER_CRITICAL(&mbMux); bool idle = mbState == 0; if (idle) { mbState = 1; mbKind = kind; } taskEXIT_CRITICAL(&mbMux);
  if (!idle) return false;
  if (xSemaphoreTake(mbSem, pdMS_TO_TICKS(waitMs)) == pdTRUE) { taskENTER_CRITICAL(&mbMux); mbState = 0; taskEXIT_CRITICAL(&mbMux); return true; }
  bool done = false;
  taskENTER_CRITICAL(&mbMux);
  if (mbState == 1) mbState = 0; else if (mbState == 3) mbState = 4; else if (mbState == 2) { done = true; mbState = 0; }
  taskEXIT_CRITICAL(&mbMux);
  if (done) xSemaphoreTake(mbSem, 0);
  return done;
}
static bool mailboxRun(uint8_t kind, uint32_t waitMs = 2000) {
  if (xSemaphoreTakeRecursive(netLock, pdMS_TO_TICKS(2000)) != pdTRUE) return false;
  bool ok = mailboxPost(kind, waitMs);
  xSemaphoreGiveRecursive(netLock);
  return ok;
}
struct LoopIO : tnet::PlcIO {
  bool ready() override { return mbState == 0; }
  bool run(tnet::Job &) override { return mailboxRun(0); }
  void state(char *out, size_t n) override { netStateText(out, n); }
};
// HMI-panel TCP-n: a panel 0..20 regisztere be, a fejléc és az értékek pillanatképe ki (a ciklushatáron)
static uint8_t hpIn[42], hpHdrRegs[tmb::PANEL_HDR * 2], hpRes = 0;
static uint16_t hpWd = 1000;   // a soron lévő panel felügyeleti ideje
static tmb::PanelHdr hpHdr;
static uint8_t *hpVals = nullptr;   // legfeljebb 1024 regiszter (512 változó), kupacon
static uint16_t hpRegs = 0;
static volatile uint8_t hpCur = 0;   // a soron lévő hálózati panel sorszáma (a változótábla: ptabRtu + hpCur)
static void hpJob() {
  hpRegs = 0;
  uint16_t k = (uint16_t)ptabRtu + hpCur;
  tmb::HmiIO *io = k < ptabN ? loopHmiList[k] : nullptr;
  hpRes = tmb::panelCheck(io, hpIn, hpHdr);
  if (hpRes != tmb::ST_OK) return;
  tmb::panelHdrRegs(io, hpHdr, hpWd, hpHdrRegs);
  if (!hpHdr.sigOk) return;
  uint16_t n = io->nRegs();
  if (!hpVals) hpVals = (uint8_t *)malloc(tnet::MAX_TAGS * 4);
  if (!hpVals) return;
  io->readVals(0, n, hpVals);
  hpRegs = n;
}
// TáltosNet-szerver (0.5.0): a beérkezett Modbus TCP kérés PDU-ja és a válasz – a postafiókon át, a ciklushatáron
static uint8_t mbsReq[256], mbsResp[260];
static uint16_t mbsReqN = 0, mbsRespN = 0;
static void mbsTcpJob() { VmMem mem; mbsRespN = mbs.process(mbsReq, mbsReqN, mbsResp, mem, monoMs()); }
static void engJob();
static void serviceMailbox() {
  if (mbState != 1) return;
  taskENTER_CRITICAL(&mbMux); bool go = mbState == 1; if (go) mbState = 3; taskEXIT_CRITICAL(&mbMux);
  if (!go) return;
  if (mbKind == 1) hpJob(); else if (mbKind == 2) mbsTcpJob(); else if (mbKind == 3) engJob(); else netDoJob(netCore.job);
  bool give = false;
  taskENTER_CRITICAL(&mbMux); if (mbState == 3) { mbState = 2; give = true; } else mbState = 0; taskEXIT_CRITICAL(&mbMux);
  if (give) xSemaphoreGive(mbSem);
}
#else
struct LoopIO : tnet::PlcIO {
  bool run(tnet::Job &j) override { netDoJob(j); return true; }
  void state(char *out, size_t n) override { netStateText(out, n); }
};
static void serviceMailbox() {}
#endif
static LoopIO loopIO;
static tnet::Resp netResp;
static uint32_t netNow() { return millis(); }
static void netRnd(uint8_t *p, size_t n) {
#if TPLC_NET
  esp_fill_random(p, n);
#else
  static uint32_t x = 0;
  if (!x) { FILE *f = fopen("/dev/urandom", "rb"); if (!f || fread(&x, 4, 1, f) != 1) x = 0x12345678u ^ (uint32_t)millis(); if (f) fclose(f); if (!x) x = 1; }
  for (size_t i = 0; i < n; i++) { x ^= x << 13; x ^= x >> 17; x ^= x << 5; p[i] = (uint8_t)x; }
#endif
}

#if TPLC_NET
// ---------------- WiFi + webszerver (külön taszkban, hogy a PLC-ciklust ne tartsa fel) ----------------
// A webszerver az ESP-IDF saját esp_http_server komponense (fw 0.17.0). Az addigi Arduino WebServer egyszerre egy kapcsolattal foglalkozott:
// egy üres (a böngésző által előre megnyitott) vagy félbemaradt kérésre 5 s-ig várt, addig minden más kliens állt, és kérésenként új TCP-
// kapcsolat kellett. Ez több, nyitva tartott kapcsolatot kezel egy saját taszkban, és csak azt olvassa, amelyiken adat jött.
static httpd_handle_t web = nullptr;
static bool apOn = false, mdnsOn = false;
static uint32_t netStartMs = 0;
static int engHandle(const char *tok, const char *hex, size_t hlen, const char *&out);
static const size_t WEB_BUF = 3200;    // fejléc + a szokásos válasz egyben: egy TCP-szegmens, nincs várakozás a nyugtára
static char *webBuf = nullptr;
static const char *webReason(int c) {
  switch (c) {
    case 200: return "OK"; case 204: return "No Content"; case 400: return "Bad Request"; case 401: return "Unauthorized"; case 403: return "Forbidden";
    case 404: return "Not Found"; case 405: return "Method Not Allowed"; case 413: return "Payload Too Large"; case 429: return "Too Many Requests";
    case 500: return "Internal Server Error"; case 503: return "Service Unavailable"; default: return "Status";
  }
}
static bool webOut(httpd_req_t *r, const char *p, size_t n) {
  while (n) { int k = httpd_send(r, p, n); if (k <= 0) return false; p += k; n -= (size_t)k; }
  return true;
}
// a válasz fejléce a webBuf-ba; cors: az engedélyezett eredet vagy nullptr
static size_t webHead(int code, const char *ctype, size_t len, const char *cors, const char *extra) {
  int n = snprintf(webBuf, WEB_BUF, "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nContent-Length: %u\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\n"
                   "Referrer-Policy: no-referrer\r\nCache-Control: no-store\r\n%s%s%s%s\r\n",
                   code, webReason(code), ctype, (unsigned)len, cors ? "Access-Control-Allow-Origin: " : "", cors ? cors : "", cors ? "\r\nVary: Origin\r\n" : "", extra);
  return n < 0 ? 0 : (size_t)n < WEB_BUF ? (size_t)n : WEB_BUF - 1;
}
static bool webSend(httpd_req_t *r, int code, const char *ctype, const char *body, size_t len, const char *cors, const char *extra = "") {
  size_t h = webHead(code, ctype, len, cors, extra), k = WEB_BUF - h < len ? WEB_BUF - h : len;
  memcpy(webBuf + h, body, k);
  return webOut(r, webBuf, h + k) && webOut(r, body + k, len - k);
}
static bool webText(httpd_req_t *r, int code, const char *s, const char *cors) { return webSend(r, code, "text/plain; charset=utf-8", s, strlen(s), cors); }
// a kérés törzse; elveszett csomagnál egy darabra legfeljebb 2 (nagy mérnöki kérésnél 5) másodpercig vár
static bool webBody(httpd_req_t *r, char *b, size_t n, int tries) {
  size_t at = 0; int left = tries;
  while (at < n) {
    int k = httpd_req_recv(r, b + at, n - at);
    if (k == HTTPD_SOCK_ERR_TIMEOUT && --left > 0) continue;
    if (k <= 0) return false;
    at += (size_t)k; left = tries;
  }
  b[n] = 0;
  return true;
}
static bool webServe(httpd_req_t *r) {
  char m = r->method == HTTP_POST ? 'P' : r->method == HTTP_GET ? 'G' : 'O';
  char u[64]; size_t ul = strcspn(r->uri, "?");
  if (ul >= sizeof u) return webText(r, 404, "Nincs ilyen oldal", nullptr);
  memcpy(u, r->uri, ul); u[ul] = 0;
  // A Studio (más eredetű oldal: GitHub Pages, asztali alkalmazás) csak bekapcsolt mérnöki hozzáféréskor érheti el az API-t
  // (CORS, 0.6.0); különben a böngésző – mint eddig – csak a PLC saját HMI-oldalának engedi olvasni a válaszokat.
  char origin[96]; const char *cors = nullptr;
  if ((netCfg.flags & (NF_ENG | NF_OPEN)) && !strncmp(u, "/api/", 5) &&
      httpd_req_get_hdr_value_str(r, "Origin", origin, sizeof origin) == ESP_OK && origin[0] && tnet::corsOk(origin)) cors = origin;
  if (m == 'O') {
    if (!cors) return webText(r, 405, "Nem tamogatott metodus", nullptr);
    return webSend(r, 204, "text/plain", "", 0, cors, "Access-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: X-Taltos-Token, Content-Type\r\n"
                   "Access-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n");
  }
  // biztonsági szelep (0.3.8): kevés szabad memóriánál a PLC nem szolgál ki (a ciklus fontosabb, mint a HMI)
  if (ESP.getFreeHeap() < 24576) {
    static uint32_t lastLog = 0;
    if (millis() - lastLog > 10000) { lastLog = millis(); diagAdd(DE_TASKS, 2, 0, ESP.getFreeHeap(), ESP.getMinFreeHeap()); }
    webText(r, 503, "A PLC-nek most kevés a szabad memóriája - próbáld újra később", cors);
    return false;   // a kapcsolat is bont: felszabadul a memóriája
  }
  const bool eng = m == 'P' && !strcmp(u, "/api/eng");
  const size_t blen = m == 'P' ? r->content_len : 0;
  if (blen > (eng ? 2u * (ENG_CHUNK + 16) + 100u : 1024u)) { webText(r, 413, "Túl nagy kérés", cors); return false; }
  char tok[80] = "";
  if (httpd_req_get_hdr_value_str(r, "X-Taltos-Token", tok, sizeof tok) != ESP_OK) tok[0] = 0;
  char *body = (char *)malloc(blen + 1);
  if (!body) { webText(r, 503, "Kevés a szabad memória", cors); return false; }
  if (!webBody(r, body, blen, eng ? 5 : 2)) { free(body); return false; }
  // a mag és a postafiók közös a hálózati taszkkal (Modbus TCP, HMI-panel)
  if (xSemaphoreTakeRecursive(netLock, pdMS_TO_TICKS(5000)) != pdTRUE) { free(body); return webText(r, 503, "A PLC foglalt", cors); }
  if (netReloadUsers) { netReloadUsers = false; netLoadUsers(); }
  if (netReloadTags) { netReloadTags = false; netLoadTags(); }
  if (netReloadTrust) { netReloadTrust = false; netLoadTrust(); }
  const char *out = ""; int code = 0;
  if (eng) code = engHandle(tok, body, blen, out);
  else netCore.handle(m, u, tok, body, blen, netResp, loopIO);
  xSemaphoreGiveRecursive(netLock);
  free(body);
  CRUMB_NET(4);
  // a netResp és az engTxt csak ebben a taszkban változik, ezért a küldés már a zár nélkül mehet
  if (eng) return webText(r, code, out, cors);
  if (!netResp.file) return webSend(r, netResp.code, netResp.ctype, netResp.body, netResp.len, cors);
  File f = LittleFS.open(netResp.file, "r");
  if (!f) return webText(r, 404, "Nincs ilyen fajl", cors);
  size_t left = f.size();
  bool ok = webOut(r, webBuf, webHead(200, netResp.ctype, left, cors, netResp.ctype[5] == 'h'
    ? "Content-Encoding: gzip\r\nContent-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'\r\n" : ""));
  while (ok && left) {
    size_t k = f.read((uint8_t *)webBuf, left < 2048 ? left : 2048);
    if (!k || k > left) { ok = false; break; }   // közben cserélt fájl: a kapcsolat bont, a böngésző hibát lát (nem csonka oldalt)
    ok = webOut(r, webBuf, k); left -= k;
  }
  f.close();
  return ok;
}
static esp_err_t webHandle(httpd_req_t *r) {
  static const char *P[] = { "/", "/api/hello", "/api/nonce", "/api/login", "/api/logout", "/hmi.json", "/api/state", "/api/read", "/api/write" };
  uint8_t pc = 10; size_t ul = strcspn(r->uri, "?");
  for (uint8_t i = 0; i < 9; i++) if (strlen(P[i]) == ul && !strncmp(r->uri, P[i], ul)) { pc = i + 1; break; }
  if (ul == 8 && !strncmp(r->uri, "/api/eng", 8)) pc = 11;
  crumbs.path = pc;
  CRUMB_NET(3);
  bool ok = webServe(r);
  crumbs.path = 0;   // a morzsában csak a kiszolgálás alatti összeomlásnál marad ott (a webszerver külön taszk)
  return ok ? ESP_OK : ESP_FAIL;   // ESP_FAIL: a kapcsolat bont
}
static esp_err_t webOpen(httpd_handle_t, int fd) {
  int on = 1; setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &on, sizeof on);
  return ESP_OK;
}
// Az lwIP 16 foglalatából a webszervernek 3 saját kell; a többin a kapcsolatai és a Modbus TCP (szerver 1 + 3, partnerek, panelek, PUT/GET) osztoznak.
static uint8_t webCap = 0;
static uint8_t webCapWant();
static void webStart() {
  if (web) return;
  if (!webBuf) webBuf = (char *)malloc(WEB_BUF);
  if (!webBuf) return;
  httpd_config_t c = HTTPD_DEFAULT_CONFIG();
  c.task_priority = 1;                 // mint a hálózati taszk: a PLC-ciklus alatt
  c.stack_size = 8192;
#if !CONFIG_FREERTOS_UNICORE
  c.core_id = 0;
#endif
  c.max_open_sockets = webCap = webCapWant();
  c.lru_purge_enable = true;           // ha több kliens jön, a legrégebben használt kapcsolat zárul (a böngésző újranyitja)
  c.max_req_hdr_len = 2048;
  c.recv_wait_timeout = 1; c.send_wait_timeout = 5;
  c.keep_alive_enable = true; c.keep_alive_idle = 10; c.keep_alive_interval = 5; c.keep_alive_count = 3;   // az elhagyott telefon kapcsolata
  c.open_fn = webOpen;
  c.uri_match_fn = httpd_uri_match_wildcard;
  if (httpd_start(&web, &c) != ESP_OK) { web = nullptr; return; }
  static const httpd_method_t M[] = { HTTP_GET, HTTP_POST, HTTP_OPTIONS };
  for (httpd_method_t m : M) { httpd_uri_t u = {}; u.uri = "/*"; u.method = m; u.handler = webHandle; httpd_register_uri_handler(web, &u); }
}
// letöltés után a programnak más számú Modbus TCP kapcsolat kellhet: a webszerver ehhez igazított kerettel indul újra (a munkamenetek élnek)
static void webPoll() {
  static uint32_t since = 0;
  if (!web || webCapWant() == webCap) { since = 0; return; }
  if (!since) since = millis() | 1;
  if (millis() - since < 5000) return;
  since = 0;
  httpd_stop(web); web = nullptr; webStart();
}
// ---- Vezetékes Ethernet (W5500, 0.16.0): az Arduino-ESP32 meghajtója, INT láb nélkül (5 ms-os lekérdezés), RST az EN-ről ----
#if TPLC_ETH
static bool ethRun = false;          // a meghajtó fut (a modul válaszolt)
static uint8_t ethPins[4];           // ezekkel a lábakkal indult
static uint32_t ethTryAt = 0;
static void ethStop() { ETH.end(); spi_bus_free(TPLC_ETH_HOST); ethRun = false; }
// fix IP a projektből, ha a TáltosNet-interfész az Ethernet-porton él, különben DHCP
static void ethIp() {
  ETH.setHostname(netCfg.host);
  const IpCfg &c = ipCfg;
  if (ethPrimary() && c.mode == 1) { IPAddress gw(c.gw[0], c.gw[1], c.gw[2], c.gw[3]); ETH.config(IPAddress(c.ip[0], c.ip[1], c.ip[2], c.ip[3]), gw, IPAddress(c.mask[0], c.mask[1], c.mask[2], c.mask[3]), gw); }
  else ETH.config(IPAddress((uint32_t)0), IPAddress((uint32_t)0), IPAddress((uint32_t)0));
}
static void ethApply() {
  if (ethRun && (!ethCfg.on || memcmp(ethPins, &ethCfg.sclk, 4) != 0)) ethStop();
  if (ethRun) ethIp();
  ethTryAt = millis();
}
static void ethPoll() {
  uint8_t st = ETH_OFF;
  if (ethCfg.on) {
    if (!ethRun) {
      if ((int32_t)(millis() - ethTryAt) < 0) return;
      netMarkBusy();
      Network.begin();
      memcpy(ethPins, &ethCfg.sclk, 4);
      ETH.setPollPeriod(5);
      // 10 MHz: vezetékes próbabekötéssel is megbízható, és bőven több, mint amennyit a PLC forgalma kíván
      ethRun = ETH.begin(ETH_PHY_W5500, 1, ethCfg.cs, -1, -1, TPLC_ETH_HOST, ethCfg.sclk, ethCfg.miso, ethCfg.mosi, 10);
      if (!ethRun) { ethStop(); ethTryAt = millis() + 10000; }
      else ethIp();
    }
    st = !ethRun ? ETH_NOCHIP : !ETH.connected() ? ETH_NOLINK : !ETH.hasIP() ? ETH_NOIP : ETH_UP;
  }
  if (st == ethSt) return;
  if (st == ETH_UP && ethPrimary()) ETH.setDefault();   // a router felé is az Ethernet az út, nem a WiFi
  IPAddress ip = st == ETH_UP ? ETH.localIP() : IPAddress((uint32_t)0);
  diagAdd(DE_ETH, st, st >= ETH_NOIP ? (uint16_t)(ETH.linkSpeed() | (ETH.fullDuplex() ? 0x8000 : 0)) : 0, (uint32_t)ip[0] << 24 | (uint32_t)ip[1] << 16 | (uint32_t)ip[2] << 8 | ip[3], 0);
  ethSt = st;
}
#else
static void ethApply() {}
static void ethPoll() {}
#endif
static void netSnapshot(bool sta) {
  IPAddress a = sta ? WiFi.localIP() : IPAddress((uint32_t)0), b = apOn ? WiFi.softAPIP() : IPAddress((uint32_t)0);
  for (int i = 0; i < 4; i++) { netSnap.ip[i] = a[i]; netSnap.apIp[i] = b[i]; }
  netSnap.rssi = sta ? (int8_t)WiFi.RSSI() : 0;
  netSnap.clients = apOn ? WiFi.softAPgetStationNum() : 0;
}
static void netApply() {
  netMarkBusy();
  diagAdd(DE_WIFI, 8, netCfg.flags, 0, 0);
  WiFi.persistent(false);   // a beállítás a /net.cfg-ben van: a WiFi-könyvtár ne írjon NVS-be (flash-írás = minden áll)
  MDNS.end(); mdnsOn = false;
  netStatus = 0; apOn = false; netSnapshot(false);
  WiFi.softAPdisconnect(true);
  WiFi.disconnect(true);
  ethApply();
  if (!(netCfg.flags & 1)) { WiFi.mode(WIFI_OFF); netStatus = 0; return; }
  WiFi.mode(WIFI_STA);
  WiFi.setHostname(netCfg.host);
  WiFi.setSleep(false);              // nincs modemalvás: az óra-hibánál ez vezetett megszakítás-watchdoghoz (esp-idf #19036)
  WiFi.setTxPower(WIFI_POWER_15dBm); // csökkentett adóteljesítmény (0.3.7): kisebb áramlökések a 3,3 V-on; több felhasználónál ez szüntette meg az óra-hibát
  // 0.8.0: fix IP (a projektből vagy online kiosztva) – különben DHCP (a csupa nulla cím a DHCP-t kapcsolja vissza)
  // (0.16.0: ha a TáltosNet-interfész az Ethernet-porton él, a cím azé, a WiFi DHCP-t használ)
  if (ipCfg.mode == 1 && !ethPrimary()) WiFi.config(IPAddress(ipCfg.ip[0], ipCfg.ip[1], ipCfg.ip[2], ipCfg.ip[3]), IPAddress(ipCfg.gw[0], ipCfg.gw[1], ipCfg.gw[2], ipCfg.gw[3]),
                                   IPAddress(ipCfg.mask[0], ipCfg.mask[1], ipCfg.mask[2], ipCfg.mask[3]), IPAddress(ipCfg.gw[0], ipCfg.gw[1], ipCfg.gw[2], ipCfg.gw[3]));
  else WiFi.config(IPAddress((uint32_t)0), IPAddress((uint32_t)0), IPAddress((uint32_t)0));
  if (netCfg.ssid[0]) WiFi.begin(netCfg.ssid, netCfg.pass);
  netStartMs = millis(); netStatus = 1;
  webStart();
}
// Közeli hálózatok keresése (a Studio online WiFi-felületéhez). Keresni csak állomás (STA) módban lehet:
// kikapcsolt WiFinél ideiglenesen bekapcsoljuk, csak saját hálózatnál AP+STA-ra váltunk, utána visszaállítjuk.
static bool scanTempOff = false, scanWasAp = false;
static uint32_t scanStartMs = 0;
static void scanPoll() {
  if (scanState == 1) {
    netMarkBusy();
    wifi_mode_t m = WiFi.getMode();
    scanTempOff = (m == WIFI_OFF); scanWasAp = (m == WIFI_AP);
    if (scanTempOff) WiFi.mode(WIFI_STA); else if (scanWasAp) WiFi.mode(WIFI_AP_STA);
    // egy éppen kapcsolódó (de nem kapcsolódott) állomás mellett a keresés nem indul el
    if (netCfg.ssid[0] && WiFi.status() != WL_CONNECTED) WiFi.disconnect(false);
    scanN = 0;
    diagAdd(DE_WIFI, 6, 0, 0, 0);
    int r = WiFi.scanNetworks(true, false);
    scanStartMs = millis();
    scanState = (r == WIFI_SCAN_FAILED) ? 4 : 2;
    if (scanState != 2) { if (scanTempOff) WiFi.mode(WIFI_OFF); else if (scanWasAp) WiFi.mode(WIFI_AP); }
    return;
  }
  if (scanState != 2) return;
  int k = WiFi.scanComplete();
  if (k == WIFI_SCAN_RUNNING && millis() - scanStartMs < 12000) return;
  netMarkBusy();
  for (int i = 0; i < k; i++) scanAdd(WiFi.SSID(i).c_str(), WiFi.RSSI(i), (uint8_t)WiFi.encryptionType(i), (uint8_t)WiFi.channel(i));
  WiFi.scanDelete();
  scanState = k >= 0 ? 3 : 4;
  diagAdd(DE_WIFI, 7, (uint16_t)(k < 0 ? 0xFFFF : k), millis() - scanStartMs, 0);
  if (scanTempOff) WiFi.mode(WIFI_OFF);
  else if (scanWasAp && !netCfg.ssid[0]) WiFi.mode(WIFI_AP);
  if ((netCfg.flags & NF_WIFI) && netCfg.ssid[0] && WiFi.status() != WL_CONNECTED) WiFi.begin(netCfg.ssid, netCfg.pass);
}
static void netPoll() {
  if (netApplyReq && (int32_t)(millis() - netApplyAt) >= 0) { netApplyReq = false; netApply(); }
  scanPoll();
  static uint32_t last = 0;
  if (millis() - last < 500) return;
  last = millis();
  ethPoll();
  if (ethSt == ETH_UP) {   // kikapcsolt WiFinél is él a webszerver és a név
    webStart();
    if (!mdnsOn) { mdnsOn = MDNS.begin(netCfg.host); if (mdnsOn) MDNS.addService("http", "tcp", 80); }
  }
  if (!(netCfg.flags & NF_WIFI) || scanState == 2) return;
  bool sta = netCfg.ssid[0] && WiFi.status() == WL_CONNECTED;
  {
    static bool prevSta = false; static uint8_t prevClients = 0;
    if (sta != prevSta) { prevSta = sta; IPAddress ip = WiFi.localIP(); diagAdd(DE_WIFI, sta ? 1 : 2, (uint16_t)(int8_t)(sta ? WiFi.RSSI() : 0), sta ? ((uint32_t)ip[0] << 24 | (uint32_t)ip[1] << 16 | (uint32_t)ip[2] << 8 | ip[3]) : 0, 0); }
    netSnapshot(sta);
    uint8_t cl = netSnap.clients;
    if (cl != prevClients) { prevClients = cl; diagAdd(DE_WIFI, 5, cl, 0, 0); }
  }
  bool apOk = strlen(netCfg.apPass) >= 8;
  // saját hálózat: mindig (bit4), vagy tartaléknak, ha a megadott hálózathoz 30 s alatt sem sikerült csatlakozni
  bool wantAp = apOk && ((netCfg.flags & NF_AP_ALWAYS) || ((netCfg.flags & NF_AP_FALLBACK) && !sta && (!netCfg.ssid[0] || millis() - netStartMs > 30000)));
  if (apOn && !wantAp) { netMarkBusy(); WiFi.softAPdisconnect(true); WiFi.mode(WIFI_STA); apOn = false; diagAdd(DE_WIFI, 4, 0, 0, 0); }
  static uint32_t apFailMs = 0;   // sikertelen indítás után legfeljebb 10 s-onként próbáljuk újra (0.3.8)
  if (!apOn && wantAp && (!apFailMs || millis() - apFailMs > 10000)) {
    netMarkBusy();
    char ap[33]; apNameOf(ap, sizeof ap, netSnap.mac);
    WiFi.mode(netCfg.ssid[0] ? WIFI_AP_STA : WIFI_AP);
    apOn = WiFi.softAP(ap, netCfg.apPass);
    // 0.8.0: csak saját hálózatnál a PLC fix címe az AP címe is (a többi eszköz ebből a hálózatból kap címet); „Mindkettő”
    // módban az AP marad 192.168.4.1, a fix cím a meglévő hálózaté
    if (apOn && ipCfg.mode == 1 && !netCfg.ssid[0] && !ethPrimary()) {
      IPAddress ip(ipCfg.ip[0], ipCfg.ip[1], ipCfg.ip[2], ipCfg.ip[3]);
      WiFi.softAPConfig(ip, ip, IPAddress(ipCfg.mask[0], ipCfg.mask[1], ipCfg.mask[2], ipCfg.mask[3]));
    }
    WiFi.setTxPower(WIFI_POWER_15dBm);
    diagAdd(DE_WIFI, apOn ? 3 : 9, 0, 0, 0);
    apFailMs = apOn ? 0 : (millis() | 1);
  }
  if ((sta || apOn) && !mdnsOn) { mdnsOn = MDNS.begin(netCfg.host); if (mdnsOn) MDNS.addService("http", "tcp", 80); }
  netSnapshot(sta);
  netStatus = sta ? 2 : apOn ? 3 : 1;
}
// ---------------- HMI-panelek TCP-n (0.4.2): a PLC a kliens, a panel a Modbus TCP szerver ----------------
// Mint a PROFINET IO controller: a PLC keresi meg a panelt (fix IP, vagy a neve alapján mDNS-sel: <név>.local),
// ciklikusan, a beállított frissítési időnként. Egy kör: 03 (a panel 0..20 regisztere) → postafiók (a ciklushatáron:
// írási parancs végrehajtása + az értékek pillanatképe) → 16 (fejléc a 20-as regisztertől) → 16 (értékek 100-tól).
static HpConn *hpc = nullptr;
static TcpPanel hpCfg[4];
static uint8_t hpN = 0;
static uint16_t hpTmo = 500;
static uint32_t hpGenSeen = 0;
// egy Modbus TCP kérés–válasz; 0 = rendben, különben állapotkód (1 időtúllépés, 2 hibás keret, 0x80|kód kivétel)
// (unit: a Modbus TCP egységazonosító, tmo: időtúllépés ms; respLen: a válasz-PDU tényleges hossza)
static uint8_t mbXfer(HpConn &h, const uint8_t *pdu, uint16_t len, uint8_t *resp, uint16_t want, uint8_t unit, uint16_t tmo, uint16_t *respLen) {
  static uint8_t f[7 + 250];
  h.tid++;
  f[0] = h.tid >> 8; f[1] = (uint8_t)h.tid; f[2] = 0; f[3] = 0; f[4] = (uint8_t)((len + 1) >> 8); f[5] = (uint8_t)(len + 1); f[6] = unit;
  memcpy(f + 7, pdu, len);
  while (h.c.available() > 0) h.c.read();
  if (h.c.write(f, 7 + len) != (size_t)(7 + len)) return tmb::ST_TIMEOUT;
  uint32_t t0 = millis();
  uint16_t got = 0, need = 7;
  static uint8_t r[7 + 256];
  while (got < need) {
    if (millis() - t0 > tmo || !h.c.connected()) return got ? tmb::ST_BADFRAME : tmb::ST_TIMEOUT;
    int a = h.c.available();
    if (a <= 0) { vTaskDelay(1); continue; }
    while (a-- > 0 && got < need) r[got++] = (uint8_t)h.c.read();
    if (got >= 7 && need == 7) {
      uint16_t l = (uint16_t)(r[4] << 8 | r[5]);
      if (r[0] != f[0] || r[1] != f[1] || r[2] || r[3] || l < 2 || l > 250) return tmb::ST_BADFRAME;
      need = (uint16_t)(6 + l);
    }
  }
  const uint8_t *p = r + 7; uint16_t pl = (uint16_t)(need - 7);
  if (pl >= 2 && p[0] == (pdu[0] | 0x80)) return (uint8_t)(0x80 | (p[1] & 0x7F));
  if ((want && pl != want) || p[0] != pdu[0]) return tmb::ST_BADFRAME;
  if (resp) memcpy(resp, p, pl);
  if (respLen) *respLen = pl;
  return tmb::ST_OK;
}
static uint8_t hpXfer(HpConn &h, const uint8_t *pdu, uint16_t len, uint8_t *resp, uint16_t want) { return mbXfer(h, pdu, len, resp, want, 1, hpTmo, nullptr); }
// kapcsolódás a partnerhez (fix IP, vagy a neve alapján mDNS-sel); false = nem érhető el
static bool mbConnect(HpConn &h, const uint8_t *ip4, const char *name, uint16_t port) {
  if (h.c.connected()) return true;
  h.c.stop();
  uint32_t ip = (uint32_t)ip4[0] | ((uint32_t)ip4[1] << 8) | ((uint32_t)ip4[2] << 16) | ((uint32_t)ip4[3] << 24);
  if (!ip && name[0]) { netMarkBusy(); IPAddress a = MDNS.queryHost(name, 1000); ip = (uint32_t)a; }   // <név>.local
  if (!ip) return false;
  h.ip = ip;
  if (!h.c.connect(IPAddress(ip), port, 1000)) return false;
  h.c.setNoDelay(true);
  return true;
}
static uint8_t hpRound(uint8_t i) {
  HpConn &h = hpc[i]; const TcpPanel &p = hpCfg[i];
  if (!mbConnect(h, p.ip, p.name, p.port)) return tmb::ST_TIMEOUT;
  uint8_t pdu[6 + 2 * tmb::PANEL_CHUNK + 1], resp[2 + 42];
  pdu[0] = 3; pdu[1] = 0; pdu[2] = 0; pdu[3] = 0; pdu[4] = 21;
  uint8_t st = hpXfer(h, pdu, 5, resp, 44);
  if (st) return st;
  if (resp[1] != 42) return tmb::ST_BADFRAME;
  memcpy(hpIn, resp + 2, 42);
  hpWd = tmb::panelWd(p.per); hpCur = i;
  if (!mailboxRun(1)) return tmb::ST_TIMEOUT;
  if (hpRes != tmb::ST_OK) return hpRes;
  // fejléc: nyugta, PLC-állapot, életjel, egyezik-e a tábla, az írás eredménye, felügyeleti idő
  pdu[0] = 16; pdu[1] = 0; pdu[2] = 20; pdu[3] = 0; pdu[4] = tmb::PANEL_HDR; pdu[5] = tmb::PANEL_HDR * 2; memcpy(pdu + 6, hpHdrRegs, tmb::PANEL_HDR * 2);
  st = hpXfer(h, pdu, 6 + tmb::PANEL_HDR * 2, nullptr, 5);
  if (st) return st;
  if (!hpHdr.sigOk) return tmb::ST_MISMATCH;
  for (uint16_t k = 0; k < hpRegs; k = (uint16_t)(k + tmb::PANEL_CHUNK)) {
    uint16_t q = (uint16_t)(hpRegs - k > tmb::PANEL_CHUNK ? tmb::PANEL_CHUNK : hpRegs - k), a = (uint16_t)(100 + k);
    pdu[0] = 16; pdu[1] = a >> 8; pdu[2] = (uint8_t)a; pdu[3] = 0; pdu[4] = (uint8_t)q; pdu[5] = (uint8_t)(q * 2);
    memcpy(pdu + 6, hpVals + k * 2, q * 2);
    st = hpXfer(h, pdu, (uint16_t)(6 + q * 2), nullptr, 5);
    if (st) return st;
  }
  return tmb::ST_OK;
}
static void hpPoll() {
  if (tcpPanelGen != hpGenSeen) {
    taskENTER_CRITICAL(&hpMux);
    hpGenSeen = tcpPanelGen; memcpy(hpCfg, tcpPanels, sizeof hpCfg); hpN = tcpPanelN; hpTmo = tcpPanelTmo;
    taskEXIT_CRITICAL(&hpMux);
    if (hpc) { for (uint8_t i = 0; i < 4; i++) hpc[i].c.stop(); }
    if (hpN && !hpc) hpc = new HpConn[4];
    if (hpc) for (uint8_t i = 0; i < 4; i++) { hpc[i].nextMs = 0; hpc[i].fails = 0; hpc[i].ip = 0; }
  }
  if (!hpN || !hpc) return;
  bool up = netUp();
  for (uint8_t i = 0; i < hpN; i++) {
    HpConn &h = hpc[i];
    if ((int32_t)(millis() - h.nextMs) < 0) continue;
    uint8_t st = up ? hpRound(i) : tmb::ST_TIMEOUT;
    if (st != tmb::ST_OK && st != tmb::ST_MISMATCH) h.c.stop();
    // felügyeleti idő (mint a PROFINET watchdog): egy-egy elmaradt kör még nem hiba
    if (st == tmb::ST_OK) h.okMs = millis();
    else if ((st == tmb::ST_TIMEOUT || st == tmb::ST_BADFRAME) && tcpPanelSt[i] == tmb::ST_OK && millis() - h.okMs < tmb::panelWd(hpCfg[i].per)) { h.nextMs = millis() + hpCfg[i].per; continue; }
    if (tcpPanelSt[i] != st) { static DiagRate rp = { 0, 0 }; if (diagRateOk(rp)) diagAdd(DE_MODBUS, (uint8_t)(0x80 | i), st, tcpPanelSt[i], h.ip); }
    tcpPanelSt[i] = st;
    if (st == tmb::ST_TIMEOUT) { if (h.fails < 255) h.fails++; } else h.fails = 0;
    h.nextMs = millis() + (h.fails >= 3 && hpCfg[i].per < 5000 ? 5000 : hpCfg[i].per);
  }
}
// ---------------- TáltosNet (0.5.0): Modbus TCP szerver, master és PUT/GET a hálózati taszkban ----------------
// Szerver (a PLC az eszköz, mint a PROFINET I-device): 502-es port, legfeljebb 3 kliens; a kérés a postafiókon át a
// ciklushatáron fut (konzisztens kép), a válasz a kliensnek megy. Ha a postafiók foglalt, 06-os kivétel (foglalt).
// Biztonság: csak a programképben megadott átadási területek (és, ha engedélyezett, a PUT/GET M/DB-írása) érhetők el;
// programletöltés, RUN/STOP, felhasználók, WiFi hálózatról továbbra sincs.
struct MbsCli { WiFiClient c; uint32_t lastMs; uint16_t got; uint8_t b[7 + 256]; };
static WiFiServer *mbsSrv = nullptr;
static MbsCli *mbsCli = nullptr;
static const uint8_t MBS_CLIENTS = 3;
static void mbsTcpPoll() {
  bool want = (mbsNetFlags & tmb::Server::F_TCP) && netUp();
  if (!want) {
    if (mbsSrv) { for (uint8_t i = 0; i < MBS_CLIENTS; i++) mbsCli[i].c.stop(); mbsSrv->end(); delete mbsSrv; mbsSrv = nullptr; }
    mbsTcpClients = 0;
    return;
  }
  if (!mbsCli) { mbsCli = new MbsCli[MBS_CLIENTS]; if (!mbsCli) return; }
  if (!mbsSrv) { mbsSrv = new WiFiServer(tmb::MB_TCP_PORT); if (!mbsSrv) return; mbsSrv->begin(); mbsSrv->setNoDelay(true); }
  WiFiClient nc = mbsSrv->accept();
  if (nc) {
    int slot = -1; uint32_t oldest = 0;
    for (uint8_t i = 0; i < MBS_CLIENTS; i++) if (!mbsCli[i].c.connected()) { slot = i; break; }
    if (slot < 0) for (uint8_t i = 0; i < MBS_CLIENTS; i++) if (millis() - mbsCli[i].lastMs >= oldest) { oldest = millis() - mbsCli[i].lastMs; slot = i; }   // tele: a legrégebben hallgató helyére
    MbsCli &k = mbsCli[slot];
    k.c.stop(); k.c = nc; k.c.setNoDelay(true); k.got = 0; k.lastMs = millis();
  }
  uint8_t n = 0;
  for (uint8_t i = 0; i < MBS_CLIENTS; i++) {
    MbsCli &k = mbsCli[i];
    if (!k.c.connected()) { k.got = 0; continue; }
    if (millis() - k.lastMs > 60000) { k.c.stop(); k.got = 0; continue; }   // 60 s tétlenség: bontjuk
    n++;
    int a = k.c.available();
    while (a-- > 0) {
      int c = k.c.read(); if (c < 0) break;
      k.b[k.got++] = (uint8_t)c; k.lastMs = millis();
      if (k.got < 7) continue;
      uint16_t l = (uint16_t)(k.b[4] << 8 | k.b[5]);
      if (k.b[2] || k.b[3] || l < 2 || l > 254) { k.c.stop(); k.got = 0; break; }   // nem Modbus TCP
      if (k.got < 6 + l) continue;
      memcpy(mbsReq, k.b + 7, l - 1); mbsReqN = (uint16_t)(l - 1);
      uint8_t out[7 + 260];
      uint16_t r;
      if (mailboxRun(2) && mbsRespN) { r = mbsRespN; memcpy(out + 7, mbsResp, r); }
      else { out[7] = (uint8_t)(mbsReq[0] | 0x80); out[8] = 6; r = 2; }   // 06: az eszköz foglalt
      memcpy(out, k.b, 5); out[4] = (uint8_t)((r + 1) >> 8); out[5] = (uint8_t)(r + 1); out[6] = k.b[6];
      k.c.write(out, 7 + r);
      k.got = 0;
    }
  }
  mbsTcpClients = n;
}
// TáltosNet-master: a hozzá kötött slave PLC-k ciklikus lekérdezése (a PLC a kliens, mint a PROFINET IO-controller)
static HpConn *mtc = nullptr;
static TcpPart mtCfg[4];
static TcpItem mtItem[16];
static uint8_t mtN = 0, mtIN = 0;
static uint16_t mtTmo = 500;
static uint32_t mtGenSeen = 0;
static uint8_t mtRound(uint8_t i) {
  HpConn &h = mtc[i]; const TcpPart &p = mtCfg[i];
  if (!mbConnect(h, p.ip, p.name, p.port)) return tmb::ST_TIMEOUT;
  uint8_t in[64]; uint8_t inMask[64]; memset(inMask, 0, sizeof inMask);
  uint8_t q[64]; bool run;
  tcpLock(); memcpy(q, tcpQ, sizeof q); run = tcpRun; tcpUnlock();
  uint8_t pdu[6 + 250], resp[2 + 250];
  for (uint8_t k = 0; k < mtIN; k++) {
    const TcpItem &t = mtItem[k];
    if (t.p != i || !t.qty) continue;
    if (t.fc == 3 || t.fc == 4) {
      pdu[0] = t.fc; pdu[1] = t.reg >> 8; pdu[2] = (uint8_t)t.reg; pdu[3] = 0; pdu[4] = t.qty;
      uint8_t st = mbXfer(h, pdu, 5, resp, (uint16_t)(2 + t.qty * 2), p.unit, mtTmo, nullptr);
      if (st) return st;
      if (resp[1] != t.qty * 2) return tmb::ST_BADFRAME;
      for (uint16_t b = 0; b < t.qty * 2u && t.off + b < 64; b++) { in[t.off + b] = resp[2 + b]; inMask[t.off + b] = 1; }
    } else if ((t.fc == 16 || t.fc == 6) && run) {
      if (t.off + t.qty * 2u > 64) continue;
      uint16_t len;
      if (t.fc == 6) { pdu[0] = 6; pdu[1] = t.reg >> 8; pdu[2] = (uint8_t)t.reg; pdu[3] = q[t.off]; pdu[4] = q[t.off + 1]; len = 5; }
      else { pdu[0] = 16; pdu[1] = t.reg >> 8; pdu[2] = (uint8_t)t.reg; pdu[3] = 0; pdu[4] = t.qty; pdu[5] = (uint8_t)(t.qty * 2); memcpy(pdu + 6, q + t.off, t.qty * 2); len = (uint16_t)(6 + t.qty * 2); }
      uint8_t st = mbXfer(h, pdu, len, nullptr, 5, p.unit, mtTmo, nullptr);
      if (st) return st;
    }
  }
  // a kör minden olvasása sikerült: egyszerre kerül az árnyékba (a program egy kör adatait látja együtt)
  tcpLock(); for (uint8_t b = 0; b < 64; b++) if (inMask[b]) tcpShadow[b] = in[b]; tcpUnlock();
  return tmb::ST_OK;
}
static void mtPoll() {
  if (tcpGen != mtGenSeen) {
    tcpLock();
    mtGenSeen = tcpGen; memcpy(mtCfg, tcpParts, sizeof mtCfg); memcpy(mtItem, tcpItems, sizeof mtItem); mtN = tcpPartN; mtIN = tcpItemN; mtTmo = tcpTmo;
    tcpUnlock();
    if (mtc) for (uint8_t i = 0; i < 4; i++) mtc[i].c.stop();
    if (mtN && !mtc) mtc = new HpConn[4];
    if (mtc) for (uint8_t i = 0; i < 4; i++) { mtc[i].nextMs = 0; mtc[i].fails = 0; mtc[i].ip = 0; mtc[i].okMs = 0; }
  }
  if (!mtN || !mtc) return;
  bool up = netUp();
  for (uint8_t i = 0; i < mtN; i++) {
    HpConn &h = mtc[i];
    if ((int32_t)(millis() - h.nextMs) < 0) continue;
    uint8_t st = up ? mtRound(i) : tmb::ST_TIMEOUT;
    if (st != tmb::ST_OK) h.c.stop();
    // felügyeleti idő (a frissítési idő háromszorosa, legalább 1 s): egy-egy elmaradt kör még nem hiba
    if (st == tmb::ST_OK) h.okMs = millis();
    else if ((st == tmb::ST_TIMEOUT || st == tmb::ST_BADFRAME) && tcpPartSt[i] == tmb::ST_OK && millis() - h.okMs < tmb::panelWd(mtCfg[i].per)) { h.nextMs = millis() + mtCfg[i].per; continue; }
    if (tcpPartSt[i] != st) { static DiagRate rt = { 0, 0 }; if (diagRateOk(rt)) diagAdd(DE_MODBUS, (uint8_t)(0x40 | i), st, tcpPartSt[i], h.ip); }
    tcpPartSt[i] = st;
    if (st == tmb::ST_TIMEOUT) { if (h.fails < 255) h.fails++; } else h.fails = 0;
    h.nextMs = millis() + (h.fails >= 3 && mtCfg[i].per < 5000 ? 5000 : mtCfg[i].per);
  }
}
// PUT/GET TCP-n: a loop által átadott kérések (pgx) végrehajtása; kapcsolatonként egy TCP-kapcsolat, amely megmarad
static HpConn *pgc = nullptr;
static uint32_t pgcKey[8];
static void pgPoll() {
  if (!pgx) return;
  for (uint8_t i = 0; i < PG_MAX_JOBS; i++) {
    PgXfer &x = pgx[i];
    if (x.st != 1) continue;
    if (!pgc) { pgc = new HpConn[8]; for (uint8_t k = 0; k < 8; k++) pgcKey[k] = 0; }
    uint16_t status = 3; uint8_t len = 0;
    if (pgc && x.conn < 8 && netUp()) {
      const PgConn c = pgConns[x.conn];
      HpConn &h = pgc[x.conn];
      uint32_t key = ((uint32_t)c.ip[0] | ((uint32_t)c.ip[1] << 8) | ((uint32_t)c.ip[2] << 16) | ((uint32_t)c.ip[3] << 24)) ^ ((uint32_t)c.port << 1) ^ c.id ^ x.epoch;
      if (pgcKey[x.conn] != key) { h.c.stop(); pgcKey[x.conn] = key; }   // új letöltés / más partner: új kapcsolat
      if (mbConnect(h, c.ip, c.name, c.port)) {
        static uint8_t resp[2 + 250]; uint16_t rl = 0;
        uint8_t st = mbXfer(h, x.pdu, x.pduLen, resp, 0, c.unit, c.tmo, &rl);
        if (st == tmb::ST_OK) {
          bool get = x.pdu[0] == tmb::FC_GET;
          if (get && rl == 2 + x.pdu[6] && resp[1] == x.pdu[6]) { memcpy(x.data, resp + 2, resp[1]); len = resp[1]; status = 0; }
          else if (!get && rl == 7 && memcmp(resp, x.pdu, 7) == 0) status = 0;
          else status = 2;
        } else status = st & 0x80 ? tmb::pgExcStatus(st & 0x7F) : st;
        if (st && !(st & 0x80)) h.c.stop();
      } else h.c.stop();
    }
    x.len = len; x.status = status;
    __sync_synchronize();
    x.st = 2;
  }
}
static volatile uint32_t netBeatMs = 0;      // a hálózati taszk életjele (0.3.8)
static TaskHandle_t netTaskH = nullptr;
static void ntpCb(struct timeval *) { ntpSynced = true; }
static void ntpPoll() {
  static uint16_t seen = 0xFFFF; static bool started = false;
  bool want = ntpN && (netStatus == 2 || ethSt == ETH_UP);
  if (seen != ntpGen || (started && !want)) { if (started) { esp_sntp_stop(); started = false; } seen = ntpGen; }
  if (want && !started) {
    sntp_set_time_sync_notification_cb(ntpCb);
    esp_sntp_set_sync_interval((ntpIntS < 15 ? 15 : ntpIntS) * 1000u);   // az ESP-IDF 15 s-nál sűrűbben nem kérdez
    configTime(0, 0, ntpSrv[0], ntpN > 1 ? ntpSrv[1] : nullptr, ntpN > 2 ? ntpSrv[2] : nullptr);
    started = true;
  }
}
static uint8_t webCapWant() {
  int left = 16 - 3 - ((mbsNetFlags & tmb::Server::F_TCP) ? 4 : 0) - mtN - hpN - (pgConnN ? 1 : 0);
#if CONFIG_FREERTOS_UNICORE
  const int most = 5;   // kevesebb RAM
#else
  const int most = 7;
#endif
  return (uint8_t)(left > most ? most : left < 2 ? 2 : left);
}
static void netTask(void *) {
  for (;;) {
    netBeatMs = millis();
    CRUMB_NET(1); netPoll(); webPoll();
    CRUMB_NET(6); hpPoll();
    CRUMB_NET(7); mbsTcpPoll();
    CRUMB_NET(8); mtPoll();
    CRUMB_NET(9); pgPoll();
    ntpPoll();
    CRUMB_NET(5); vTaskDelay(pdMS_TO_TICKS(2));
  }
}
#endif

// --------------------------------------------------------------------------
// Soros protokoll: A5 5A len(2) cmd payload crc16(2)
// --------------------------------------------------------------------------
enum Cmd : uint8_t {
  C_INFO = 0x01, C_STOP = 0x02, C_RUN = 0x03, C_MEMRESET = 0x04,
  C_DL_BEGIN = 0x10, C_DL_DATA = 0x11, C_DL_END = 0x12,
  C_READ = 0x20, C_WRITE = 0x21, C_WRITE_BIT = 0x22, C_FORCE = 0x23, C_FORCE_CLEAR = 0x24,
  C_FILE_BEGIN = 0x30, C_FILE_DATA = 0x31, C_FILE_END = 0x32, C_FILE_DEL = 0x33,
  C_FILE_READ = 0x34,                                        // 0.8.0: fájl visszaolvasása (csak a /proj.sig: online–offline összevetés)
  C_NET_SET = 0x40, C_NET_INFO = 0x41, C_USERS_SET = 0x42, C_NET_SCAN = 0x43, C_NET_SIM = 0x4F, C_DIAG_LOG = 0x50,
  C_IDENT = 0x51,                                            // 0.6.1: LED villogtatása (az eszköz azonosítása)
  C_TRUST_ADD = 0x52, C_TRUST_LIST = 0x53, C_TRUST_DEL = 0x54,   // 0.7.0: megbízható gépek (felvenni csak USB-n)
  C_IP_SET = 0x55,
  C_TIME = 0x56,                                             // 0.12.0: a PLC órája (olvasás; 8 bájttal: beállítás UTC ms-ban)                                           // 0.8.0: IP-cím és eszköznév kiosztása online (TIA: Assign IP / name)
  C_PROC = 0x57,                                             // 0.18.0: szimulált folyamat – a bemeneteket a Táltos Gyár adja (csak USB-n)
  C_OTA_BEGIN = 0x60, C_OTA_DATA = 0x61, C_OTA_END = 0x62,   // 0.6.0: firmware-frissítés (hálózaton és USB-n is)
};
enum Status : uint8_t { S_OK = 0, S_ERR = 1, S_BADARG = 2, S_NOPROG = 3, S_CRC = 4, S_FLASH = 5, S_UNKNOWN = 6, S_LOCKED = 7 };

static File upFile;
static uint8_t upId = 0;
static uint32_t upSize = 0, upGot = 0, upCrc = 0;
static uint8_t rx[2200];
static uint16_t rxLen = 0;
static uint8_t tx[2200];
// közös válaszpuffer: a soros parancsok egymás után, ugyanabban a taszkban futnak (a klasszikus ESP32 DRAM-ja szűkös)
static uint8_t rbuf[2100];

// Mérnöki parancs hálózatról (0.6.0): a válasz nem a soros portra megy, hanem ide (parancskód + adat, keret nélkül)
static uint8_t *capBuf = nullptr;
static uint16_t capN = 0, capMax = 0;
static void sendFrame(uint8_t cmd, const uint8_t *p, uint16_t n) {
  if (capBuf) {
    if ((uint32_t)n + 1 > capMax) { capBuf[0] = cmd; capBuf[1] = S_ERR; capN = 2; return; }
    capBuf[0] = cmd; if (n) memcpy(capBuf + 1, p, n); capN = n + 1;
    return;
  }
  uint16_t len = n + 1;
  tx[0] = 0xA5; tx[1] = 0x5A; tx[2] = len & 0xFF; tx[3] = len >> 8; tx[4] = cmd;
  if (n) memcpy(tx + 5, p, n);
  uint16_t c = crc16(tx + 4, len);
  tx[4 + len] = c & 0xFF; tx[5 + len] = c >> 8;
#if TPLC_HWCDC
  // A PLC-ciklus nem várhat az USB-re: ha a gép nem olvas, a meghajtó 2 s-ig is blokkolna. A flush (legfeljebb kb. 0,1 s) megmozdítja
  // vagy kiüríti az elakadt sort; ha így sincs hely az egész keretnek, inkább ez a válasz marad el, mint hogy csonkán menjen ki.
  if (Serial.availableForWrite() < 6 + len) Serial.flush();
  int room = Serial.availableForWrite();
  if (room < 6 + len) { static DiagRate rl = { 0, 0 }; if (diagRateOk(rl)) diagAdd(DE_USB, 1, cmd & 0x7F, len, (uint32_t)room); return; }
#endif
  Serial.write(tx, 6 + len);
}
static void reply(uint8_t cmd, uint8_t st) { sendFrame(cmd | 0x80, &st, 1); }

static void putU32(uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; }
static uint32_t getU32(const uint8_t *p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }

// ---- Firmware-frissítés (OTA, 0.6.0): az új alkalmazás-kép a nem futó partícióba kerül, a régi megmarad (a LittleFS-en
// tárolt program, a WiFi- és a felhasználói beállítás érintetlen). A kép épségét az ESP-IDF a végén ellenőrzi (ellenőrzőösszeg,
// SHA-256, lapkatípus); csak ezután vált a rendszerbetöltő az új partícióra. A frissítés idejére a CPU STOP-ban van, és
// frissítés után is STOP-ban indul (a Studio kérésre RUN-ba kapcsolja).
static bool otaActive = false;
static uint32_t otaSize = 0, otaGot = 0, otaCrc = 0, otaRestartAt = 0;
#if defined(TPLC_SIM)
static uint8_t *otaSim = nullptr;   // a PC-s tesztben a kép a memóriába kerül
#else
static esp_ota_handle_t otaH = 0;
static const esp_partition_t *otaPart = nullptr;
#endif
static void otaAbort() {
  if (!otaActive) return;
  otaActive = false;
#if defined(TPLC_SIM)
  free(otaSim); otaSim = nullptr;
#else
  esp_ota_abort(otaH); otaH = 0;
#endif
}

static int engHandle(const char *tok, const char *hex, size_t hlen, const char *&out);
static void handleFrame(uint8_t cmd, const uint8_t *p, uint16_t n) {
  switch (cmd) {
    case C_INFO: {
      const size_t oN = 220; uint8_t *o = rbuf;   // 0.5.0: 216 bájt (@180..183 nulla: ott a HMI-panel 'THMI' jele áll)
      memset(o, 0, oN);
      o[0] = S_OK; o[1] = state; o[2] = hasProg;
      putU32(o + 4, hasProg ? info.crc : 0);
      putU32(o + 8, cycleLastUs); putU32(o + 12, cycleMaxUs);
      putU32(o + 16, (uint32_t)monoMs()); putU32(o + 20, scanCount);   // üzemidő a monoton óráról (0.3.6): az esp_timer visszaugrása (2026-12-09, C6) ne látszódjon újraindulásnak
      putU32(o + 132, clockJumps);   // 0.3.2: az óra ugrásai (lásd monoUs)
      putU32(o + 136, cycleMaxAtMs); putU32(o + 140, sysOverruns); o[144] = cycleMaxNet;   // 0.3.3
      o[153] = (uint8_t)ESP.getChipRevision();   // 0.3.7: lapka-revízió (C6-on 2 = v0.2, az óra-hiba főleg ezt érinti)
      { uint16_t cf = (uint16_t)(clockFixes > 0xFFFF ? 0xFFFF : clockFixes); o[154] = cf & 0xFF; o[155] = cf >> 8; }   // 0.3.7: javított esp_timer-visszaugrások
      o[148] = bootReason; o[149] = bootCrumbsValid;   // 0.3.6: indulás oka + az előző futás utolsó szakaszai
      if (bootCrumbsValid) { o[150] = bootCrumbs.loopSt; o[151] = bootCrumbs.netSt; o[152] = bootCrumbs.path; putU32(o + 156, bootCrumbs.loopMs); putU32(o + 160, bootCrumbs.netMs); }
      if (mb) {   // 0.3.9: Modbus RTU – tételek, utolsó hiba, számlálók
        o[145] = mb->n; o[146] = mb->lastErrItem; o[147] = mb->lastErr;
        putU32(o + 164, mb->cOk); putU32(o + 168, mb->cTimeout); putU32(o + 172, mb->cBad); putU32(o + 176, mb->cExc);
      }
      {   // 0.5.0: eszközök közti kommunikáció – Modbus-szerver (TáltosBus-eszköz / TáltosNet-szerver), TáltosNet-master, PUT/GET
        putU32(o + 184, mbs.cReq); putU32(o + 188, mbs.cExc); putU32(o + 192, mbs.cPg); putU32(o + 212, mbs.cBad);
        o[196] = mbs.flags; o[197] = mbsTcpClients; o[198] = mbs.on() ? mbs.status(monoMs()) : 0xFF;
        o[199] = tcpPartN; for (uint8_t i = 0; i < 4; i++) o[200 + i] = tcpPartSt[i];
        putU32(o + 204, pgOk); putU32(o + 208, pgErr);
      }
      o[216] = procSt; o[217] = procSt == 1 && procOut;   // 0.18.0: szimulált folyamat
      strncpy((char *)o + 24, TPLC_FW_VERSION, 11);
      strncpy((char *)o + 36, ESP.getChipModel(), 15);
      if (hasProg) strncpy((char *)o + 52, info.name, 15);
      strncpy((char *)o + 68, vm.fault, 63);
      sendFrame(cmd | 0x80, o, oN);
      break;
    }
    case C_STOP: goStop(); saveAutorun(false); reply(cmd, S_OK); break;
    case C_RUN: if (goRun()) { saveAutorun(true); reply(cmd, S_OK); } else reply(cmd, S_NOPROG); break;
    case C_MEMRESET: vm.memReset(); retainClear(); pgEpoch++; reply(cmd, S_OK); break;

    case C_DL_BEGIN: {
      if (n < 4) { reply(cmd, S_BADARG); break; }
      uint32_t sz = getU32(p);
      if (sz < 36 || sz > DL_MAX) { reply(cmd, S_BADARG); break; }
      if (!dlBuf) dlBuf = (uint8_t *)malloc(DL_MAX);
      if (!dlBuf) { reply(cmd, S_ERR); break; }
      goStop();
      dlSize = sz; dlGot = 0; dlActive = true;
      reply(cmd, S_OK);
      break;
    }
    case C_DL_DATA: {
      if (!dlActive || !dlBuf || n < 4) { reply(cmd, S_BADARG); break; }
      uint32_t off = getU32(p);
      uint16_t len = n - 4;
      if (off + len > dlSize) { reply(cmd, S_BADARG); break; }
      memcpy(dlBuf + off, p + 4, len);
      if (off + len > dlGot) dlGot = off + len;
      reply(cmd, S_OK);
      break;
    }
    case C_DL_END: {
      if (!dlActive || !dlBuf || dlGot != dlSize) { reply(cmd, S_BADARG); break; }
      dlActive = false;
      uint8_t st = S_OK;
      ImageInfo h;
      if (parseImage(dlBuf, dlSize, h) != 0) st = S_CRC;
      else {
        File f = LittleFS.open(PROG_FILE, "w");
        if (!f || f.write(dlBuf, dlSize) != dlSize) { if (f) f.close(); st = S_FLASH; }
        else {
          f.close();
          retainSave(true);           // a régi program remanens adatai (azonos elrendezésnél az új program megkapja)
          vm.memReset();
          loadImage(dlBuf, dlSize);   // a progBuf-ba másol
          goStop();
          netFromImage(true);         // 0.8.0: IP-cím / eszköznév a projektből (a hálózat a válasz után indul újra)
        }
      }
      free(dlBuf); dlBuf = nullptr;
      reply(cmd, st);
      break;
    }

    case C_READ: {
      // count, (area, off16, len16)*count  ->  status + adatok
      if (n < 1) { reply(cmd, S_BADARG); break; }
      uint8_t cnt = p[0];
      if (n < 1 + cnt * 5) { reply(cmd, S_BADARG); break; }
      const size_t oN = 2050; uint8_t *o = rbuf;
      uint16_t w = 1;
      o[0] = S_OK;
      for (uint8_t i = 0; i < cnt; i++) {
        const uint8_t *q = p + 1 + i * 5;
        uint8_t area = q[0];
        uint16_t off = q[1] | (q[2] << 8), len = q[3] | (q[4] << 8);
        uint16_t size;
        uint8_t *src = vm.areaPtr(area, size);
        if (!src || off + len > size || w + len > oN) { o[0] = S_BADARG; w = 1; break; }
        memcpy(o + w, src + off, len);
        w += len;
      }
      sendFrame(cmd | 0x80, o, w);
      break;
    }
    case C_WRITE: {
      if (n < 5) { reply(cmd, S_BADARG); break; }
      uint8_t area = p[0];
      uint16_t off = p[1] | (p[2] << 8), len = p[3] | (p[4] << 8);
      uint16_t size;
      uint8_t *dst = vm.areaPtr(area, size);
      if (!dst || (area > A_X && area != A_D) || off + len > size || n < 5 + len) { reply(cmd, S_BADARG); break; }
      memcpy(dst + off, p + 5, len);
      reply(cmd, S_OK);
      break;
    }
    case C_WRITE_BIT: {
      if (n < 5) { reply(cmd, S_BADARG); break; }
      vm.setBit(p[0], p[1] | (p[2] << 8), p[3] & 7, p[4]);
      reply(cmd, S_OK);
      break;
    }
    case C_FORCE: {
      // area(0=I,1=Q), off16, bit, mode(0=ki,1=0-ra,2=1-re)
      if (n < 5 || p[0] > 1) { reply(cmd, S_BADARG); break; }
      uint16_t off = p[1] | (p[2] << 8);
      uint8_t bit = p[3] & 7, mode = p[4];
      if (off >= 64) { reply(cmd, S_BADARG); break; }
      if (mode == 0) vm.forceMask[p[0]][off] &= ~(1 << bit);
      else {
        vm.forceMask[p[0]][off] |= (1 << bit);
        if (mode == 2) vm.forceVal[p[0]][off] |= (1 << bit); else vm.forceVal[p[0]][off] &= ~(1 << bit);
      }
      reply(cmd, S_OK);
      break;
    }
    // szimulált folyamat (0.18.0). Kérés: mód (0 ki, 1 adatcsere, 2 lekérdezés); adatcserénél: jelzők (bit0 a valódi kimenetek is élnek),
    // db (1..64), db × bemenet, db × maszk. Válasz: állapot, procSt, CPU-állapot, ciklusszámláló u32, 64 × kimenet (STOP-ban 0)
    case C_PROC: {
      if (n < 1 || p[0] > 2) { reply(cmd, S_BADARG); break; }
      if (p[0] == 1) {
        uint8_t k = n >= 3 ? p[2] : 0;
        if (!k || k > 64 || n < 3 + 2 * k) { reply(cmd, S_BADARG); break; }
        memset(procIn, 0, sizeof procIn); memset(procMask, 0, sizeof procMask);
        memcpy(procIn, p + 3, k); memcpy(procMask, p + 3 + k, k);
        procOut = p[1] & 1; procMs = millis();
        if (procSt != 1) { diagAdd(DE_PROC, procSt ? 4 : 1, procOut, 0, 0); procSt = 1; writeOutputs(true); }
      } else if (p[0] == 0 && procSt) {
        // a program a szimulált gép állapotában van: STOP nélkül a kimenetei azonnal a valódi berendezésre kerülnének
        goStop(); saveAutorun(false);
        procSt = 0; procOut = false; memset(procMask, 0, sizeof procMask);
        diagAdd(DE_PROC, 2, 0, 0, 0);
      }
      uint8_t *o = rbuf;
      memset(o, 0, 71);
      o[0] = S_OK; o[1] = procSt; o[2] = state; putU32(o + 3, scanCount);
      if (state == ST_RUN && !pfActive) for (uint8_t i = 0; i < 64 && i < SIZE_Q; i++) o[7 + i] = vm.Q[i];
      sendFrame(cmd | 0x80, o, 71);
      break;
    }
    case C_FORCE_CLEAR: memset(vm.forceMask, 0, sizeof vm.forceMask); reply(cmd, S_OK); break;

    // ---- firmware-frissítés (0.6.0): BEGIN méret u32, CRC32 u32; DATA eltolás u32 + adat (sorban); END → ellenőrzés, átváltás,
    //      újraindítás 1,5 s múlva (hogy a válasz még kimenjen)
    case C_OTA_BEGIN: {
      if (n < 8) { reply(cmd, S_BADARG); break; }
      otaAbort();
      uint32_t sz = getU32(p);
#if defined(TPLC_SIM)
      if (sz < 1024 || sz > 0x200000) { reply(cmd, S_BADARG); break; }
      otaSim = (uint8_t *)malloc(sz);
      if (!otaSim) { reply(cmd, S_ERR); break; }
#else
      otaPart = esp_ota_get_next_update_partition(nullptr);
      if (!otaPart) { reply(cmd, S_FLASH); break; }   // nincs második alkalmazás-partíció (más partíciós séma)
      if (sz < 1024 || sz > otaPart->size) { reply(cmd, S_BADARG); break; }
#endif
      goStop(); saveAutorun(false);
#if !defined(TPLC_SIM)
      if (esp_ota_begin(otaPart, OTA_WITH_SEQUENTIAL_WRITES, &otaH) != ESP_OK) { reply(cmd, S_FLASH); break; }
#endif
      otaActive = true; otaSize = sz; otaGot = 0; otaCrc = getU32(p + 4);
      diagAdd(DE_ENG, 2, 0, sz, 0);
      reply(cmd, S_OK);
      break;
    }
    case C_OTA_DATA: {
      if (!otaActive || n < 5 || getU32(p) != otaGot || otaGot + (n - 4) > otaSize) { reply(cmd, S_BADARG); break; }
      if (otaGot == 0 && p[4] != 0xE9) { otaAbort(); reply(cmd, S_BADARG); break; }   // nem ESP-alkalmazáskép
      uint16_t len = n - 4;
#if defined(TPLC_SIM)
      memcpy(otaSim + otaGot, p + 4, len);
#else
      if (esp_ota_write(otaH, p + 4, len) != ESP_OK) { diagAdd(DE_ENG, 4, 1, otaGot, 0); otaAbort(); reply(cmd, S_FLASH); break; }
#endif
      otaGot += len;
      reply(cmd, S_OK);
      break;
    }
    case C_OTA_END: {
      if (!otaActive || otaGot != otaSize) { otaAbort(); reply(cmd, S_BADARG); break; }
      uint8_t st = S_OK;
#if defined(TPLC_SIM)
      if (crc32Upd(0, otaSim, otaSize) != otaCrc) st = S_CRC;
      otaAbort();
#else
      // a CRC-t visszaolvasva számoljuk: a flash-re valóban az került-e, amit a Studio küldött
      { uint32_t c = 0; static uint8_t rb[1024];
        for (uint32_t o = 0; o < otaSize && st == S_OK; o += sizeof rb) {
          uint32_t k = otaSize - o < sizeof rb ? otaSize - o : sizeof rb;
          if (esp_partition_read(otaPart, o, rb, k) != ESP_OK) st = S_FLASH; else c = crc32Upd(c, rb, k);
          if ((o & 0xFFFF) == 0) esp_task_wdt_reset();
        }
        if (st == S_OK && c != otaCrc) st = S_CRC; }
      if (st != S_OK) otaAbort();
      else {
        otaActive = false;
        esp_err_t e = esp_ota_end(otaH);   // a kép ellenőrzése (fejléc, ellenőrzőösszeg, SHA-256, lapkatípus)
        otaH = 0;
        if (e != ESP_OK) st = S_CRC;
        else if (esp_ota_set_boot_partition(otaPart) != ESP_OK) st = S_FLASH;
      }
#endif
      diagAdd(DE_ENG, st == S_OK ? 3 : 4, st, otaSize, 0);
      if (st == S_OK) otaRestartAt = millis() + 1500;
      reply(cmd, st);
      break;
    }

    // ---- HMI-fájlok feltöltése (csak USB-n): id 1 = hmi.json, 2 = hmi.tags, 3 = hmi.html.gz
    case C_FILE_BEGIN: {
      static const char *TMP = "/up.tmp";
      if (n < 5 || p[0] < 1 || p[0] > 4) { reply(cmd, S_BADARG); break; }
      uint32_t sz = getU32(p + 1);
      if (sz > HMI_MAX[p[0]]) { reply(cmd, S_BADARG); break; }
      if (upFile) upFile.close();
      upFile = LittleFS.open(TMP, "w");
      if (!upFile) { reply(cmd, S_FLASH); break; }
      upId = p[0]; upSize = sz; upGot = 0; upCrc = 0;
      reply(cmd, S_OK);
      break;
    }
    case C_FILE_DATA: {
      if (!upId || n < 4 || getU32(p) != upGot || upGot + (n - 4) > upSize) { reply(cmd, S_BADARG); break; }
      if (upFile.write(p + 4, n - 4) != (size_t)(n - 4)) { upFile.close(); upId = 0; reply(cmd, S_FLASH); break; }
      upCrc = crc32Upd(upCrc, p + 4, n - 4); upGot += n - 4;
      reply(cmd, S_OK);
      break;
    }
    case C_FILE_END: {
      if (!upId || n < 4) { reply(cmd, S_BADARG); break; }
      upFile.close();
      uint8_t id = upId; upId = 0;
      if (upGot != upSize || getU32(p) != upCrc) { LittleFS.remove("/up.tmp"); reply(cmd, S_CRC); break; }
      LittleFS.remove(HMI_FILES[id]);
      if (!LittleFS.rename("/up.tmp", HMI_FILES[id])) { reply(cmd, S_FLASH); break; }
#if TPLC_NET
      netReloadTags = true;
#else
      netLoadTags();
#endif
      reply(cmd, S_OK);
      break;
    }
    case C_FILE_DEL: {
      if (n < 1 || p[0] < 1 || p[0] > 4) { reply(cmd, S_BADARG); break; }
      LittleFS.remove(HMI_FILES[p[0]]);
#if TPLC_NET
      netReloadTags = true;
#else
      netLoadTags();
#endif
      reply(cmd, S_OK);
      break;
    }
    // ---- fájl visszaolvasása (0.8.0): id(u8) eltolás(u32) hossz(u16, ≤ 1024) → állapot, teljes méret(u32), adat. Csak a /proj.sig
    //      (a HMI-felhasználók és a WiFi-jelszavak fájljai soha nem olvashatók vissza)
    case C_FILE_READ: {
      if (n < 7 || p[0] != 4) { reply(cmd, S_BADARG); break; }
      uint32_t off = getU32(p + 1); uint16_t want = p[5] | (p[6] << 8);
      if (want > 1024) want = 1024;
      File f = LittleFS.open(HMI_FILES[4], "r");
      if (!f) { reply(cmd, S_NOPROG); break; }
      uint32_t total = f.size();
      uint8_t *o = rbuf; o[0] = S_OK; o[1] = total & 0xFF; o[2] = (total >> 8) & 0xFF; o[3] = (total >> 16) & 0xFF; o[4] = total >> 24;
      uint16_t got = 0;
      if (off < total) { f.seek(off); got = (uint16_t)f.read(o + 5, want); }
      f.close();
      sendFrame(cmd | 0x80, o, 5 + got);
      break;
    }
    // ---- IP-cím és eszköznév kiosztása online (0.8.0, TIA: „IP-cím hozzárendelése” / „Eszköznév hozzárendelése”):
    //      mit(bit0 IP, bit1 név) mód(0 DHCP, 1 fix) ip[4] maszk[4] router[4] név[32]. Ha a betöltött program a projektből adja,
    //      S_LOCKED (7) – mint az S7-nél: a projektben beállított címet csak új letöltés változtatja meg.
    case C_IP_SET: {
      if (n != 46) { reply(cmd, S_BADARG); break; }
      uint8_t what = p[0];
      if (((what & 1) && (ipLock & 1)) || ((what & 2) && (ipLock & 2))) { reply(cmd, S_LOCKED); break; }
      IpCfg c = ipCfg;
      if (what & 1) { c.mode = p[1] ? 1 : 0; memcpy(c.ip, p + 2, 4); memcpy(c.mask, p + 6, 4); memcpy(c.gw, p + 10, 4); if (!c.mode) memset(c.ip, 0, 12); }
      char nm[33]; memcpy(nm, p + 14, 32); nm[32] = 0;
      if (((what & 1) && !ipCfgOk((const uint8_t *)&c)) || ((what & 2) && !hostOk(nm))) { reply(cmd, S_BADARG); break; }
      bool changed = false;
      if ((what & 1) && memcmp(&c, &ipCfg, sizeof c) != 0) { IpCfg old = ipCfg; ipCfg = c; if (!ipSave()) { ipCfg = old; reply(cmd, S_FLASH); break; } changed = true; }
      if ((what & 2) && strcmp(nm, netCfg.host) != 0) { NetCfg old = netCfg; strcpy(netCfg.host, nm); if (!netCfgSave()) { netCfg = old; reply(cmd, S_FLASH); break; } netSetIdent(); changed = true; }
      if (changed) { diagAdd(DE_WIFI, 11, what, (uint32_t)c.ip[0] << 24 | c.ip[1] << 16 | c.ip[2] << 8 | c.ip[3], 0); netReapply(1500); }
      reply(cmd, S_OK);
      break;
    }
    // ---- hálózati beállítás (csak USB-n): jelzők(bit2: STA-jelszó marad, bit3: AP-jelszó marad), ssid, jelszó, gépnév, AP-jelszó
    case C_NET_SET: {
      if (n != NETCFG_LEN) { reply(cmd, S_BADARG); break; }
      NetCfg c; memset(&c, 0, sizeof c);
      c.flags = p[0];
      memcpy(c.ssid, p + 1, 32); memcpy(c.pass, p + 34, 64); memcpy(c.host, p + 99, 32); memcpy(c.apPass, p + 132, 64);
      if (c.flags & 4) memcpy(c.pass, netCfg.pass, sizeof c.pass);
      if (c.flags & 8) memcpy(c.apPass, netCfg.apPass, sizeof c.apPass);
      c.flags &= NF_WIFI | NF_AP_FALLBACK | NF_AP_ALWAYS | NF_ENG | NF_OPEN;
      if (!c.host[0]) strcpy(c.host, "taltosplc");
      if (ipLock & 2) memcpy(c.host, netCfg.host, sizeof c.host);   // 0.8.0: a projektből adott eszköznév csak letöltéssel változik
      if (!hostOk(c.host) || ((c.flags & (NF_AP_FALLBACK | NF_AP_ALWAYS)) && strlen(c.apPass) < 8) ||
          ((c.flags & NF_WIFI) && !c.ssid[0] && !(c.flags & (NF_AP_FALLBACK | NF_AP_ALWAYS)))) { reply(cmd, S_BADARG); break; }
      uint8_t b[NETCFG_LEN];
      b[0] = c.flags; memcpy(b + 1, c.ssid, 33); memcpy(b + 34, c.pass, 65); memcpy(b + 99, c.host, 33); memcpy(b + 132, c.apPass, 65);
      File f = LittleFS.open(NET_FILE, "w");
      if (!f || f.write(b, sizeof b) != sizeof b) { if (f) f.close(); reply(cmd, S_FLASH); break; }
      f.close();
      netCfg = c;
      { bool wasOpen = netCore.open; netSecApply(); if (wasOpen && !netCore.open) netCore.clearSessions(); }   // a védelem visszakapcsolásakor a nyitott munkamenetek megszűnnek
      netSetIdent();
      if (!(c.flags & (NF_ENG | NF_OPEN))) netCore.clearSessions();   // kikapcsoláskor a meglévő mérnöki munkamenetek is megszűnnek
      netReapply(300);   // a válasz előbb menjen ki, csak utána áll le a rádió
#if !TPLC_NET
      netStatus = !(c.flags & NF_WIFI) ? 0 : (!c.ssid[0] || (c.flags & NF_AP_ALWAYS)) ? 3 : 1;   // a PC-s tesztben: ki / AP / kapcsolódik
#endif
      reply(cmd, S_OK);
      break;
    }
    case C_NET_INFO: {
      // 0.3.1-től 132 bájt: … ssid@60, saját hálózat neve@96 (33), csatlakozott eszközök@129, keresés állapota@130, AP be@131
      // 0.8.0-tól 148 bájt: @132 IP-mód (0 DHCP, 1 fix), @133 zár (bit0 IP, bit1 név a projektből), @134 ip, @138 maszk, @142 router
      // 0.16.0-tól 168 bájt: vezetékes Ethernet: @148 állapot (EthSt), @149 a TáltosNet-interfész az Ethernet-porton, @150 ip, @154 MAC[6],
      // @160 sebesség (Mbit/s), @161 teljes duplex
      const size_t oN = 168; uint8_t *o = rbuf;
      memset(o, 0, oN);
      o[0] = S_OK; o[1] = netStatus;
#if TPLC_NET
      if (netStatus == 2) { memcpy(o + 2, netSnap.ip, 4); o[10] = (uint8_t)netSnap.rssi; }
      if (apOn) { memcpy(o + 6, netSnap.apIp, 4); o[129] = netSnap.clients; }
      memcpy(o + 11, netSnap.mac, 6);
      o[131] = apOn;
#else
      { static const uint8_t fm[6] = { 0x54, 0x32, 0x04, 0x11, 0xA3, 0xF2 }; memcpy(o + 11, fm, 6); }
      if (netStatus == 3) { o[6] = 192; o[7] = 168; o[8] = 4; o[9] = 1; o[131] = 1; }
#endif
      apNameOf((char *)o + 96, 33, o + 11);
      o[130] = scanState;
      o[17] = netCore.userCount; o[18] = netCore.hmiLoaded; o[19] = netCore.hmiPage; o[20] = netCore.sessionCount();
      o[21] = netCore.failTotal & 0xFF; o[22] = netCore.failTotal >> 8; o[23] = netCore.isLocked();
      o[24] = netCfg.flags; o[25] = netCfg.pass[0] ? 1 : 0; o[26] = netCfg.apPass[0] ? 1 : 0;
      memcpy(o + 27, netCfg.host, 32); memcpy(o + 60, netCfg.ssid, 32);
      o[132] = ipCfg.mode; o[133] = ipLock; memcpy(o + 134, ipCfg.ip, 4); memcpy(o + 138, ipCfg.mask, 4); memcpy(o + 142, ipCfg.gw, 4);
#if !TPLC_NET
      if (ipCfg.mode == 1 && !ethPrimary()) { if (netStatus == 2) memcpy(o + 2, ipCfg.ip, 4); else if (netStatus == 3 && !netCfg.ssid[0]) memcpy(o + 6, ipCfg.ip, 4); }
#endif
      o[148] = ETH_HW ? (uint8_t)ethSt : (uint8_t)ETH_UNSUPPORTED; o[149] = ethPrimary();
#if TPLC_ETH
      if (ethRun) {
        ETH.macAddress(o + 154);
        if (ethSt >= ETH_NOIP) { o[160] = (uint8_t)ETH.linkSpeed(); o[161] = ETH.fullDuplex(); }
        if (ethSt == ETH_UP) { IPAddress ip = ETH.localIP(); for (int i = 0; i < 4; i++) o[150 + i] = ip[i]; }
      }
#elif defined(TPLC_SIM)
      if (ethSt == ETH_UP) {
        static const uint8_t em[6] = { 0x56, 0x32, 0x04, 0x11, 0xA3, 0xF5 }, dh[4] = { 192, 168, 0, 50 };
        memcpy(o + 154, em, 6); o[160] = 100; o[161] = 1;
        memcpy(o + 150, ethPrimary() && ipCfg.mode == 1 ? ipCfg.ip : dh, 4);
      }
#endif
      sendFrame(cmd | 0x80, o, oN);
      break;
    }
    // ---- diagnosztikai napló (0.3.4): p = u32 „ettől a sorszámtól”; válasz: u32 következő sorszám, u32 első, db (≤ 64),
    //      db × 20 bájt (ms u32, ütem u32, típus, a, b u16, c u32, d u32) – a régebbiek a körpufferből már kikerülhettek
    case C_IDENT: identStart(); reply(cmd, S_OK); break;   // 0.6.1: LED villogtatása 5 s-ig
    // ---- PLC-óra (0.12.0, TIA: Online és diagnosztika → Idő beállítása): üresen olvas, 8 bájttal (UTC ms, LE) beállít.
    //      Válasz: állapot, UTC ms u64, helyi ms u64, forrás, NTP (0 ki, 1 vár, 2 szinkron), időzóna-eltolás i16 (perc), nyári idő most, NTP kora (s, u16)
    case C_TIME: {
      if (n == 8) {
        int64_t u = 0; for (int i = 7; i >= 0; i--) u = (u << 8) | p[i];
        if (u < 0 || u > 9000000000000LL) { reply(cmd, S_BADARG); break; }
        clockSet(u, 1); reply(cmd, S_OK); break;
      }
      if (n != 0) { reply(cmd, S_BADARG); break; }
      uint8_t o[24] = { 0 };
      uint32_t now = monoMs();
      int64_t u = vm.clockUtc(now), l = tm::tzLocal(vm.tz, u);
      o[0] = S_OK;
      for (int i = 0; i < 8; i++) { o[1 + i] = (uint8_t)(u >> (8 * i)); o[9 + i] = (uint8_t)(l >> (8 * i)); }
      o[17] = clkSrc; o[18] = !ntpN ? 0 : (clkSrc == 2 ? 2 : 1);
      o[19] = (uint8_t)vm.tz.off; o[20] = (uint8_t)((uint16_t)vm.tz.off >> 8); o[21] = tm::tzIsDst(vm.tz, u) ? 1 : 0;
      uint32_t age = clkSrc == 2 ? (millis() - ntpLastMs) / 1000 : 0xFFFF; if (age > 0xFFFF) age = 0xFFFF;
      o[22] = (uint8_t)age; o[23] = (uint8_t)(age >> 8);
      sendFrame(cmd | 0x80, o, 24);
      break;
    }
    case C_DIAG_LOG: {
      uint8_t *o = rbuf;
      uint32_t from = n >= 4 ? getLE32(p) : 0;
#if TPLC_NET
      taskENTER_CRITICAL(&diagMux);
#endif
      uint32_t seq = diagSeq, first = from;
      if (seq > DIAG_N && first < seq - DIAG_N) first = seq - DIAG_N;
      if (first > seq) first = seq;
      uint8_t k = (uint8_t)((seq - first) > 64 ? 64 : (seq - first));
      for (uint8_t i = 0; i < k && diagBuf; i++) memcpy(o + 10 + i * 20, &diagBuf[(first + i) % DIAG_N], 20);
#if TPLC_NET
      taskEXIT_CRITICAL(&diagMux);
#endif
      o[0] = S_OK; putLE32(o + 1, seq); putLE32(o + 5, first); o[9] = k;
      sendFrame(cmd | 0x80, o, 10 + k * 20);
      break;
    }
    // ---- közeli WiFi-hálózatok keresése (csak USB-n): p[0] = 1 indítás, 0 lekérdezés
    //      válasz: állapot (0 nincs, 1–2 fut, 3 kész, 4 sikertelen), db, db×(jel i8, titkosítás, csatorna, név[33])
    case C_NET_SCAN: {
      if (n >= 1 && p[0] == 1 && scanState != 1 && scanState != 2) {
#if TPLC_NET
        scanState = 1;
#elif TPLC_SIM
        scanN = 0; scanAdd("Tanya-WiFi", -48, 3, 6); scanAdd("Szomszed_5G", -79, 3, 11); scanAdd("Tanya-WiFi", -70, 3, 6); scanAdd("Vendeg", -86, 0, 1); scanAdd("", -40, 3, 1);
        scanState = 3;
#else
        scanState = 4;
#endif
      }
      uint8_t *o = rbuf;   // legfeljebb 3 + SCAN_MAX * 36 bájt
      uint8_t st = scanState, k = st == 3 ? scanN : 0;
      o[0] = S_OK; o[1] = st; o[2] = k;
      for (int i = 0; i < k; i++) { uint8_t *e = o + 3 + i * 36; e[0] = (uint8_t)scanRes[i].rssi; e[1] = scanRes[i].enc; e[2] = scanRes[i].ch; memcpy(e + 3, scanRes[i].ssid, 33); }
      sendFrame(cmd | 0x80, o, 3 + k * 36);
      break;
    }
    // ---- megbízható gépek (0.7.0). TRUST_ADD (csak USB-n): azonosító[4] név[24] kulcs[32] – azonos azonosítónál csere;
    //      TRUST_LIST: válasz db, db×(azonosító[4] név[24]) – a kulcsot soha nem adja ki; TRUST_DEL: azonosító[4] (FF×4 = mind)
    case C_TRUST_ADD: case C_TRUST_DEL: {
      if ((cmd == C_TRUST_ADD && n != tnet::TRUST_REC) || (cmd == C_TRUST_DEL && n != 4)) { reply(cmd, S_BADARG); break; }
      if (cmd == C_TRUST_ADD && capBuf) { reply(cmd, S_ERR); break; }   // hálózatról soha (az engCmdOk sem engedi)
      static uint8_t tb[TRUST_FILE_MAX + 1]; uint32_t tn = 0;
      if (!readWholeFile(TRUST_FILE, tb, sizeof tb - 1, tn)) tn = 0;
      size_t sz = tn;
      if (cmd == C_TRUST_ADD) {
        char nm[25] = { 0 }; memcpy(nm, p + 4, 24);
        if (!tnet::Core::trustFileAdd(tb, sz, p, nm, p + 28)) { reply(cmd, S_ERR); break; }   // megtelt (legfeljebb 8)
      } else tnet::Core::trustFileDel(tb, sz, p);
      File f = LittleFS.open(TRUST_FILE, "w");
      if (!f || f.write(tb, sz) != sz) { if (f) f.close(); reply(cmd, S_FLASH); break; }
      f.close();
      diagAdd(DE_ENG, cmd == C_TRUST_ADD ? 5 : 6, capBuf ? 1 : 0, getU32(p), 0);
#if TPLC_NET
      netReloadTrust = true;
#else
      netLoadTrust();
#endif
      reply(cmd, S_OK);
      break;
    }
    case C_TRUST_LIST: {
      static uint8_t tb[TRUST_FILE_MAX + 1]; uint32_t tn = 0;
      uint8_t *o = rbuf; o[0] = S_OK; o[1] = 0;
      if (readWholeFile(TRUST_FILE, tb, sizeof tb - 1, tn) && tnet::Core::checkTrust(tb, tn)) {
        o[1] = tb[4];
        for (uint8_t i = 0; i < tb[4]; i++) memcpy(o + 2 + i * 28, tb + 5 + i * tnet::TRUST_REC, 28);
      }
      sendFrame(cmd | 0x80, o, 2 + o[1] * 28);
      break;
    }
    // ---- HMI-felhasználók (csak USB-n): 'TUS1' db, db×(név[16] só[16] hash[32] szerep)
    case C_USERS_SET: {
      if (!tnet::Core::checkUsers(p, n)) { reply(cmd, S_BADARG); break; }
      File f = LittleFS.open(USERS_FILE, "w");
      if (!f || f.write(p, n) != n) { if (f) f.close(); reply(cmd, S_FLASH); break; }
      f.close();
#if TPLC_NET
      netReloadUsers = true;
#else
      netLoadUsers();
#endif
      reply(cmd, S_OK);
      break;
    }
#if defined(TPLC_SIM)
    // PC-s szimuláció: egy HTTP-kérés a hálózati magon át. metódus, útvonal-hossz, útvonal, token-hossz, token, törzs
    case C_NET_SIM: {
      if (n < 3) { reply(cmd, S_BADARG); break; }
      char path[64] = { 0 }, tok[64] = { 0 };
      uint8_t pl = p[1]; if (pl > 63 || 2u + pl + 1 > n) { reply(cmd, S_BADARG); break; }
      memcpy(path, p + 2, pl);
      uint8_t tl = p[2 + pl]; if (tl > 63 || 3u + pl + tl > n) { reply(cmd, S_BADARG); break; }
      memcpy(tok, p + 3 + pl, tl);
      const uint8_t *body = p + 3 + pl + tl; uint16_t bl = n - (3 + pl + tl);
      if (p[0] == 'P' && !strcmp(path, "/api/eng")) {   // mérnöki parancs (0.6.0): a válasz szöveg (hex vagy hibaüzenet)
        const char *out = "";
        int code = engHandle(tok, (const char *)body, bl, out);
        uint8_t *o = rbuf; size_t l = strlen(out); if (l > sizeof rbuf - 3) l = sizeof rbuf - 3;
        o[0] = S_OK; o[1] = code & 0xFF; o[2] = code >> 8; memcpy(o + 3, out, l);
        sendFrame(cmd | 0x80, o, 3 + l);
        break;
      }
      netCore.handle((char)p[0], path, tok, (const char *)body, bl, netResp, loopIO);
      uint8_t *o = rbuf;
      o[0] = S_OK; o[1] = netResp.code & 0xFF; o[2] = netResp.code >> 8;
      uint16_t w = 3;
      if (netResp.file) { w += snprintf((char *)o + 3, 100, "FILE:%s", netResp.file); }
      else { memcpy(o + 3, netResp.body, netResp.len); w += netResp.len; }
      sendFrame(cmd | 0x80, o, w);
      break;
    }
#endif
    default: reply(cmd, S_UNKNOWN); break;
  }
}

// ---- Mérnöki hozzáférés hálózaton (0.6.0): a Studio ugyanazokat a parancsokat küldi HTTP-n (POST /api/eng, a törzs a
// parancskód + adat hexában), mint USB-n; a válasz is ugyanaz (parancskód | 0x80 + adat, hexában). Feltételek: a /net.cfg-ben
// bekapcsolt mérnöki hozzáférés (csak USB-n állítható) és mérnök szerepkörű bejelentkezés. A WiFi-, a felhasználó-beállítás és
// a hálózatkeresés hálózatról nem érhető el – így hálózaton át senki nem zárhatja ki a jogos tulajdonost, és nem nyithat új kaput.
// 0.7.0: a WiFi- és felhasználó-beállítás, a hálózatkeresés, a firmware-frissítés és a megbízható gépek listája/visszavonása
// hálózaton csak USB-n párosított megbízható gépről (aláírt kéréssel) mehet; új megbízható gépet felvenni csak USB-n lehet.
// Visszatérés: 0 tiltott, 1 mérnöki munkamenettel, 2 csak megbízható gépről.
static uint8_t engCmdOk(uint8_t c) {
  switch (c) {
    case C_INFO: case C_STOP: case C_RUN: case C_MEMRESET: case C_DL_BEGIN: case C_DL_DATA: case C_DL_END:
    case C_READ: case C_WRITE: case C_WRITE_BIT: case C_FORCE: case C_FORCE_CLEAR:
    case C_FILE_BEGIN: case C_FILE_DATA: case C_FILE_END: case C_FILE_DEL: case C_FILE_READ: case C_NET_INFO: case C_DIAG_LOG: case C_IDENT: case C_TIME: return 1;
    case C_OTA_BEGIN: case C_OTA_DATA: case C_OTA_END: case C_IP_SET:
    case C_NET_SET: case C_USERS_SET: case C_NET_SCAN: case C_TRUST_LIST: case C_TRUST_DEL: return 2;
    default: return 0;
  }
}
static const uint32_t ENG_OUT_MAX = 2200;
static uint8_t *engReq = nullptr, *engOut = nullptr;
static char *engTxt = nullptr;
static uint16_t engReqN = 0, engOutN = 0;
// a loop-ban (a ciklushatáron) fut: a parancs végrehajtása, a válasz a capBuf-ba
static void engJob() {
  capBuf = engOut; capMax = ENG_OUT_MAX; capN = 0;
  if (engReq[0] == C_DL_BEGIN) diagAdd(DE_ENG, 1, 0, engReqN > 4 ? getU32(engReq + 1) : 0, 0);
  handleFrame(engReq[0], engReq + 1, engReqN - 1);
  capBuf = nullptr;
  engOutN = capN;
}
// a hálózati taszkban fut (a PC-s tesztben a C_NET_SIM-ből): visszatérés a HTTP-kód, out = a válasz szövege
static int engHandle(const char *tok, const char *hex, size_t hlen, const char *&out) {
  const bool openMode = (netCfg.flags & NF_OPEN) != 0;
  if (!(netCfg.flags & (NF_ENG | NF_OPEN))) { out = "A mérnöki hozzáférés hálózaton ki van kapcsolva – USB-n, a Studio Hálózati és biztonsági beállításaiban kapcsolható be."; return 403; }
  tnet::Session *s = netCore.session(tok);
  if (!s) { out = "Bejelentkezés szükséges"; return 401; }
  if (s->role < tnet::R_ADMIN) { out = "Ehhez mérnök szerepkörű felhasználó kell"; return 403; }
  bool signedReq = hlen >= 2 && hex[0] == 'S' && hex[1] == ':';
  if (hlen < 2 || hlen > 2u * (ENG_CHUNK + 16) + (signedReq ? 100u : 0u) || (!signedReq && (hlen & 1))) { out = "Hibás kérés"; return 400; }
  if (!engReq) engReq = (uint8_t *)malloc(ENG_CHUNK + 16);
  if (!engOut) engOut = (uint8_t *)malloc(ENG_OUT_MAX);
  if (!engTxt) engTxt = (char *)malloc(ENG_OUT_MAX * 2 + 1);
  if (!engReq || !engOut || !engTxt) { out = "Kevés a szabad memória"; return 503; }
  int trustIdx = -1;
  if (signedReq) {   // megbízható gép aláírt (és esetleg titkosított) kérése (0.7.0)
    int code = netCore.openSigned(s, tok, hex, hlen, engReq, ENG_CHUNK + 16, engReqN, trustIdx, out);
    if (code) return code;
  } else {
    engReqN = (uint16_t)(hlen / 2);
    if (!tnet::fromHex(hex, engReqN, engReq)) { out = "Hibás kérés"; return 400; }
  }
  uint8_t lvl = engCmdOk(engReq[0]);
  if (!lvl) { out = "Ez a parancs csak USB-n érhető el"; return 403; }
  if (lvl == 2 && trustIdx < 0 && !openMode) { out = "Ez a beállítás hálózaton csak megbízható gépről érhető el – a gépet egyszer USB-n párosítsd (Hálózati és biztonsági beállítások → Megbízható gépek)."; return 403; }
  engOutN = 0;
  // 0.8.0: függő IP-/névváltás (letöltés vagy online kiosztás után) csak a mérnöki forgalom elcsendesedése után, hogy a Studio még
  // befejezhesse a letöltést (HMI, aláírások, RUN) a régi címen; utána bont, és az új címen kapcsolódik újra
  if (netApplyReq) netApplyAt = millis() + 3000;
#if TPLC_NET
  // a hosszabb műveletek (programmentés a flash-re, a firmware-kép ellenőrzése) miatt bővebb várakozás
  if (!mailboxRun(3, 15000)) { out = "A PLC nem válaszol"; return 503; }
#else
  engJob();
#endif
  if (!engOutN) { out = "Nincs válasz"; return 500; }
  tnet::toHex(engOut, engOutN, engTxt);
  out = engTxt;
  return 200;
}

static void pollSerial() {
  int avail;
  // egy elveszett bájt miatt félbemaradt keret ne nyelje el a következő kéréseket: 300 ms csend után újrakezdjük (0.16.1)
  static uint32_t rxMs = 0;
  if (rxLen && Serial.available() <= 0 && millis() - rxMs > 300) {
    static DiagRate rl = { 0, 0 };
    if (rxLen >= 4 && diagRateOk(rl)) diagAdd(DE_USB, 2, rxLen > 4 ? rx[4] : 0, rxLen, (uint32_t)(rx[2] | (rx[3] << 8)) + 6);
    rxLen = 0;
  }
#if TPLC_HWCDC
  { // tartós (> 0,5 s) USB-jelkiesés a naplóba
    static uint32_t seenMs = 0; static bool seen = false, lost = false;
    if (HWCDC::isPlugged()) { if (lost) { lost = false; diagAdd(DE_USB, 4, 0, millis() - seenMs, 0); } seen = true; seenMs = millis(); }
    else if (seen && !lost && millis() - seenMs > 500) { lost = true; diagAdd(DE_USB, 3, 0, 0, 0); }
  }
#endif
  while ((avail = Serial.available()) > 0) {
    int c = Serial.read();
    if (c < 0) break;
    rxMs = millis();
    if (rxLen >= sizeof rx) rxLen = 0;
    rx[rxLen++] = (uint8_t)c;
    // szinkronizálás az A5 5A fejlécre
    if (rxLen == 1 && rx[0] != 0xA5) { rxLen = 0; continue; }
    if (rxLen == 2 && rx[1] != 0x5A) { rxLen = (rx[1] == 0xA5) ? 1 : 0; if (rxLen) rx[0] = 0xA5; continue; }
    if (rxLen >= 4) {
      uint16_t len = rx[2] | (rx[3] << 8);
      if (len < 1 || len > sizeof rx - 6) { rxLen = 0; continue; }
      if (rxLen == (uint16_t)(len + 6)) {
        uint16_t c16 = crc16(rx + 4, len);
        if ((rx[4 + len] | (rx[5 + len] << 8)) == c16) handleFrame(rx[4], rx + 5, len - 1);
        rxLen = 0;
      }
    }
  }
}

// --------------------------------------------------------------------------
static void setupWatchdog() {
  esp_task_wdt_config_t cfg = { SYS_WDT_MS, 0 /* üresjárati taszk NEM */, true };
  if (esp_task_wdt_reconfigure(&cfg) == ESP_ERR_INVALID_STATE) esp_task_wdt_init(&cfg);
  esp_task_wdt_add(NULL);   // a loop taszk (PLC-ciklus) jelentkezik minden körben
}

void setup() {
  vm.onRetrig = []() { wdStartUs = monoUs(); esp_task_wdt_reset(); };   // RE_TRIGR (fw 0.4.0)
  vm.irqHook = irqHookFw; vm.hwImageEdges = false;   // megszakítás-OB-k (fw 0.13.0): a lábak élei közvetlenül, nem a tükörből
  clockInit();
  Serial.setRxBufferSize(2048);
#if TPLC_HWCDC
  // Egy teljes válaszkeret férjen el (0.16.1). Az alap 256 bájtnál a meghajtó, ha épp „nem csatlakozottnak” látja a gépet (pár ms-os
  // jelkiesésnél is), a hosszabb válasznak csak az első 256 bájtját küldi ki, a Studio pedig a csonka keret végére vár.
  Serial.setTxBufferSize(3072);
#endif
  Serial.begin(115200);
  // Ha a lap watchdog vagy összeomlás miatt indult újra, NEM indulunk magától RUN-ba:
  // a kimenetek kikapcsolva maradnak, a CPU HIBA állapotban vár (mint egy ipari PLC diagnosztikai esemény után).
  esp_reset_reason_t rr = esp_reset_reason();
  diagBuf = (DiagRec *)calloc(DIAG_N, sizeof(DiagRec));
  diagAdd(DE_BOOT, (uint8_t)rr, 0, 0, 0);
  memset(&bootInfo, 0, sizeof bootInfo);
  bootReason = (uint8_t)rr;
  if (crumbs.magic == CRUMB_MAGIC && rr != ESP_RST_POWERON) {
    diagAdd(DE_CRUMB, crumbs.loopSt, (uint16_t)(crumbs.netSt | (crumbs.path << 8)), crumbs.loopMs, crumbs.netMs);
    bootCrumbs = crumbs; bootCrumbsValid = true;
  }
  memset(&crumbs, 0, sizeof crumbs); crumbs.magic = CRUMB_MAGIC;
  bool crashReset = rr == ESP_RST_TASK_WDT || rr == ESP_RST_INT_WDT || rr == ESP_RST_WDT || rr == ESP_RST_PANIC;
  if (!LittleFS.begin(true)) {
    strncpy(vm.fault, "LittleFS hiba - ellenorizd a Partition Scheme-et", sizeof vm.fault - 1);
  }
  if (loadFromFlash()) {
    File f = LittleFS.open(RUN_FILE, "r");
    bool autorun = f && f.read() == 1;
    if (f) f.close();
    if (crashReset) {
      goStop();
      state = ST_FAULT;
      strncpy(vm.fault, rr == ESP_RST_PANIC ? "Ujraindulas osszeomlas utan - RUN-nal indithato"
                                             : "Ujraindulas watchdog miatt - RUN-nal indithato", sizeof vm.fault - 1);
    } else if (autorun) goRun(); else goStop();
  }
  // hálózati HMI: felhasználók, HMI-változók, WiFi-beállítás
  netCore.begin(netNow, netRnd);
  netLoadCfg(); netLoadUsers(); netLoadTags(); netLoadTrust();
  netFromImage(false);
#if TPLC_NET
  mbSem = xSemaphoreCreateBinary();
  netLock = xSemaphoreCreateRecursiveMutex();
  esp_read_mac(netSnap.mac, ESP_MAC_WIFI_STA);   // a lap gyári címe, a WiFi állapotától függetlenül
  netApplyReq = true;
#if CONFIG_FREERTOS_UNICORE
  vTaskPrioritySet(nullptr, 2);   // a PLC-ciklus (loop) a webszerver fölött – lásd a kommunikációs terhelést a loop végén
  xTaskCreate(netTask, "tplc_net", 8192, nullptr, 1, &netTaskH);
#else
  xTaskCreatePinnedToCore(netTask, "tplc_net", 8192, nullptr, 1, &netTaskH, 0);   // a PLC-ciklus az 1-es magon fut
#endif
#endif
  setupWatchdog();
}

void loop() {
  clockGuard();
  clockPoll();
  // sikeres firmware-frissítés után újraindítás (a válasz addigra kiment)
  if (otaRestartAt && (int32_t)(millis() - otaRestartAt) >= 0) {
    otaRestartAt = 0;
    writeOutputs(true);
#if defined(TPLC_SIM)
    fprintf(stderr, "OTA_RESTART\n");
#else
    ESP.restart();
#endif
  }
  static uint64_t loopEndUs = 0;
  { // a loop két köre közötti szünet (más taszk foglalta a processzort, vagy flash-művelet)
    uint64_t t = monoUs();
    if (loopEndUs && t - loopEndUs > 30000) peakLog(gapLog, DE_LOOPGAP, (uint32_t)(t - loopEndUs), netBusyNow() ? 1 : retainBusy() ? 3 : 0, netStatus, 0);
  }
  CRUMB_LOOP(1); pollSerial();
  if (procSt == 1 && millis() - procMs > PROC_TIMEOUT_MS) {   // a gép elhallgatott (0.18.0)
    procSt = 2; memset(procIn, 0, sizeof procIn); writeOutputs(true); diagAdd(DE_PROC, 3, 0, 0, 0);
  }
  CRUMB_LOOP(2); serviceMailbox();
  CRUMB_LOOP(3); if (hasProg) { aixPoll(); mbPoll(); mbsPoll(); pgDispatch(); tcpSyncQ(); }
  CRUMB_LOOP(4);
  uint32_t now = monoMs();   // a PLC ideje (TON, TP, órajel-memória, ciklus): monoton, lásd monoUs
  // a watchdog „etetése” 100 ms-onként elég (3 s a határ) – így nem lassítja a ciklust
  static uint32_t lastWdt = 0;
  if (now - lastWdt >= 100) { lastWdt = now; esp_task_wdt_reset(); }
  bool worked = false;
  // tápkimaradás-érzékelő bemenet (PFAIL láb): azonnali mentés, kimenetek ki, a ciklus szünetel
  if (pfActive && state == ST_RUN) {
    static bool pfDone = false;
    readInputs();
    if (pfActive) { if (!pfDone) { pfDone = true; writeOutputs(true); retainSave(true); } statusLed(); delay(1); return; }
    pfDone = false;
  }
  if (state == ST_RUN) {
    // minCycleMs == 0: szabadon futó ciklus – amint az előző kész, jön a következő (mint az S7-1200-on)
    if (!commTicks && (minCycleMs == 0 || (uint32_t)(now - lastCycleMs) >= minCycleMs)) {
      worked = true;
      lastCycleMs = now;
      bool busy0 = netBusyNow(), save0 = retainBusy();
      uint64_t t0 = monoUs();
      wdStartUs = t0;
      readInputs();
      if (vm.hwN) hwPoll();   // 0.18.0: a ciklus elején is; a VM csak 64 lépésenként hívja, ezért szabadon futó, rövid programnál a hardveres OB sosem futott
#if defined(TPLC_SIM)
      { static const int ms = getenv("TPLC_SIM_SCAN_MS") ? atoi(getenv("TPLC_SIM_SCAN_MS")) : 0; if (ms) delay(ms); }   // PC-s teszt: hosszú program
#endif
      bool ok = vm.scan(now, firstScan);
      firstScan = false;
      uint64_t t1 = monoUs();
      cycleLastUs = (uint32_t)(t1 - t0);
      uint32_t wdUs = (uint32_t)(t1 - wdStartUs);   // RE_TRIGR után csak az újraindítás óta eltelt idő számít
      bool netBusy = busy0 || netBusyNow();
      bool timeErr = false;
      bool saving = save0 || retainBusy();         // a háttérben futó remanens mentés flash-művelete megállíthatta a ciklust
      // ciklusidő-felügyelet: túllépéskor a CPU leáll, a kimenetek kikapcsolnak – kivéve, ha a WiFi-rádió indítása vagy a remanens mentés
      // foglalta a processzort (és a ciklus 1 s alatt maradt): ezt csak számoljuk
      if (ok && maxCycleMs && wdUs > (uint32_t)maxCycleMs * 1000u) {
        if ((netBusy || saving) && cycleLastUs < NETBUSY_MAX_US) sysOverruns++;
        // időhiba-OB (OB80, fw 0.13.0): az első túllépésnél a CPU RUN-ban marad és az OB80 fut; a kétszeres
        // ciklusidőn túl (az iparban is) mindenképp leáll
        else if (vm.hasTimeErrOb() && wdUs <= (uint32_t)maxCycleMs * 2000u) { vm.timeError(1, 1); timeErrs++; timeErr = true; }
        else {
          ok = false;
          snprintf(vm.fault, sizeof vm.fault, "Ciklusido-tullepes: %lu ms > %u ms", (unsigned long)(cycleLastUs / 1000), (unsigned)maxCycleMs);
        }
      }
      if (ok) writeOutputs(false);
      else { state = ST_FAULT; writeOutputs(true); }
      // STP utasítás (fw 0.4.0): a ciklus végén STOP, mintha a Studióból állították volna le (újraindulás után is STOP)
      if (ok && vm.stopReq) { stateWhy = 1; goStop(); saveAutorun(false); }
      // tartományon kívüli tömbindex (fw 0.4.1): a CPU RUN-ban marad (ENO = 0); a naplóba az első, utána legfeljebb 10 s-onként
      // b = alsó határ, c = index, d = felső határ (felső 16 bit) | eddigi darabszám (alsó 16 bit)
      static uint32_t idxSeen = 0, idxLogMs = 0; static bool idxLogged = false;
      if (vm.idxErrs != idxSeen && (!idxLogged || millis() - idxLogMs > 10000)) {
        idxSeen = vm.idxErrs; idxLogged = true; idxLogMs = millis();
        diagAdd(DE_ARRAY, 0, (uint16_t)vm.idxLastLo, (uint32_t)vm.idxLastIx, ((uint32_t)(uint16_t)vm.idxLastHi << 16) | (vm.idxErrs > 0xFFFF ? 0xFFFF : vm.idxErrs));
      }
      if (cycleLastUs > cycleMaxUs) { cycleMaxUs = cycleLastUs; cycleMaxAtMs = millis(); cycleMaxNet = netBusy; }
      if (cycleLastUs > diagWinMaxUs) diagWinMaxUs = cycleLastUs;
      if (cycleLastUs > 20000 || timeErr) peakLog(cycLog, DE_LONGCYC, cycleLastUs, timeErr ? 2 : netBusy ? 1 : saving ? 3 : 0, netStatus, (uint32_t)maxCycleMs * 1000u);
      scanCount++;
      if (state == ST_RUN) retainSave(false);   // változáskor, legfeljebb a beállított időközönként
    }
    else {
      // rögzített ciklusidő vagy kommunikációs szünet: a várakozás alatt is futnak a megszakítás-OB-k (fw 0.13.0), és él a tápkimaradás-érzékelő
      for (uint8_t i = 0; i < pinCount; i++) if (pins[i].kind == PK_PFAIL) pfActive = sampleDi(i);
      if (vm.irqN) {
        hwPoll();
        if (!vm.irqIdle(now)) { state = ST_FAULT; writeOutputs(true); }
      }
    }
  } else {
    // STOP-ban is frissítjük a bemeneti tükörképet a megfigyeléshez
    static uint32_t lastIn = 0;
    if (hasProg && now - lastIn >= 20) { lastIn = now; readInputs(); }
  }
  if (netCore.identReq) { netCore.identReq = false; identStart(); }   // a hálózati taszk kérte (POST /api/ident)
  retainPoll();
  statusLed();
  // diagnosztika: állapotváltás, 30 s-os statisztika
  CRUMB_LOOP(5);
#if TPLC_NET
  { // a hálózati taszk 10 s-nál tovább nem adott életjelet (pl. egy lassú kliensre vár, vagy elakadt): naplózzuk egyszer
    static bool stallLogged = false;
    uint32_t age = netBeatMs ? millis() - netBeatMs : 0;
    if (age > 10000 && !stallLogged) { stallLogged = true; diagAdd(DE_TASKS, 1, (uint16_t)(age / 1000), crumbs.netSt, crumbs.path); }
    else if (age < 2000) stallLogged = false;
  }
#endif
  {
    static uint8_t prevState = 255;
    if (state != prevState) { diagAdd(DE_STATE, state, stateWhy, 0, 0); prevState = state; stateWhy = 0; }
    static uint32_t lastStat = 0, lastScans = 0;
    uint32_t ms = millis();
    if (ms - lastStat >= 30000) {
      lastStat = ms;
      uint8_t clients = 0;
#if TPLC_NET
      if (apOn) clients = netSnap.clients;
      // memória és taszkok (0.16.3): 5 percenként, vagy ha a legkisebb szabad memória 2 kB-tal csökkent – így egy hosszú teszt eleje sem esik ki
      static uint32_t lastMem = 0, seenMin = 0; static bool memLogged = false;
      uint32_t minHeap = ESP.getMinFreeHeap();
      if (!memLogged || ms - lastMem >= 300000 || minHeap + 2048 <= seenMin) {
      memLogged = true; lastMem = ms; seenMin = minHeap;
      diagAdd(DE_HEAP, (uint8_t)(netStatus == 2 ? netSnap.rssi : 0), netCore.sessionCount(), ESP.getFreeHeap(), ESP.getMinFreeHeap());
      // taszkok (0.3.8): a hálózati taszk utolsó életjele, a loop és a hálózati taszk legkevesebb szabad verme (bájt)
      { uint32_t age = netBeatMs ? (millis() - netBeatMs) / 1000 : 0;
        diagAdd(DE_TASKS, 0, (uint16_t)(age > 0xFFFF ? 0xFFFF : age), uxTaskGetStackHighWaterMark(nullptr), netTaskH ? uxTaskGetStackHighWaterMark(netTaskH) : 0); }
      }
#endif
      diagAdd(DE_STATS, state, (uint16_t)(netStatus | (clients << 8)), scanCount - lastScans, diagWinMaxUs);
      lastScans = scanCount; diagWinMaxUs = 0;
    }
  }
  // Ha most nem volt ciklus, adjunk időt a rendszernek (watchdog, USB)
  CRUMB_LOOP(6);
  if (worked && commShared()) commPlan();   // egymagos lapkán a hálózat része a ciklusidőből
  if (!worked || commTicks) commPause();
  loopEndUs = monoUs();
}
