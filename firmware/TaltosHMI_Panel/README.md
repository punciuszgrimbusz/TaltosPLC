# Táltos HMI-panel – natív kezelőpanel-firmware

A Studióban tervezett HMI-képernyőket egy 7"-os érintőpanelen jeleníti meg, **webes réteg nélkül** (LVGL grafika).
A panel **önálló HMI-eszköz**: saját képernyői vannak (a Studióban a panel alatt szerkeszthetők, a PLC webes HMI-jétől
függetlenül), a megjelenítés teljesen a panel dolga. A PLC és a panel között csak a változók értéke és a diagnosztika megy;
a PLC a programmal együtt megkapja a panel elvárt változótábláját (fehérlista + aláírás), ezért ha a panel képernyői más
PLC-változót használnak, a PLC-t is le kell tölteni.
A panel a PLC-vel ipari mintára beszél: a **PLC a vezérlő** (Modbus master, TCP-n kliens), a **panel az eszköz**
(Modbus slave, TCP-n szerver a 502-es porton) – ugyanúgy, ahogy egy terepi buszon az IO-vezérlő és az IO-eszköz.

## Hardver

ESP32-S3-as 7"-os érintőpanel (800×480, RGB-interfész, GT911 kapacitív érintés, CH422G I/O-bővítő, 8 MB PSRAM,
16 MB flash, RS485, USB–soros átalakító) – a fejlesztés a Waveshare ESP32-S3-Touch-LCD-7 lapon történt.

| Funkció | Láb |
|---|---|
| RS485 (automatikus irányváltás) | TX GPIO15, RX GPIO16 |
| Érintés (I2C) | SDA GPIO8, SCL GPIO9, INT GPIO4 |
| W5500 Ethernet (kísérleti, a bővítő csatlakozón) | SPI: MOSI 11, SCK 12, MISO 13, CS GPIO6 (IRQ nélkül) |

## Kapcsolat a PLC-vel

| Mód | Ki kezdeményez | Beállítás |
|---|---|---|
| Modbus RTU (RS485) | a PLC (master) kérdezi a panelt | slave-cím, sebesség, keretformátum – a PLC buszáéval egyezik |
| Modbus TCP, WiFi | a PLC csatlakozik a panelhez (502) | eszköznév (mDNS: `<név>.local`) vagy fix IP; SSID/jelszó letöltéskor |
| Modbus TCP, Ethernet (W5500) | ugyanígy | eszköznév vagy fix IP |

A PLC a **frissítési időnként** beírja a HMI-változók értékét a panelbe, és kiveszi a kezelő írásait (gombnyomás,
beállított érték) – egyenként, nyugtázva. Ha a **felügyeleti időn** (3 × frissítési idő, legalább 1 s) belül nincs
adatcsere, a panel „Nincs kapcsolat a PLC-vel” jelzést ad, letiltja a kezelőelemeket, és eldobja a még ki nem ment
írásokat (nem hajtódik végre percekkel később egy régi gombnyomás). A kapcsolat visszatértekor a nyomva tartott
gombok elengedését (0) újra kiküldi, ha a PLC-ben 1-ben maradtak.

**Konfiguráció-ellenőrzés:** a panel-projekt magával viszi a HMI-változótábla aláírását (CRC32). A PLC minden körben
összeveti a sajátjával; eltérésnél a PLC állapotbájtja 3, a panel pedig kiírja, hogy újra kell tölteni.

Regisztertérkép (holding): 0 = 'TH', 1 = verzió, 2 = változók, 3 = értékregiszterek, 4–5 = aláírás,
6–10 = a soron lévő kezelői írás; 20–25 = nyugta, PLC-állapot, életjel, tábla egyezik, írás eredménye, felügyeleti idő
(a PLC írja); 100-tól a változók értéke a tábla sorrendjében (Bool/Byte/Word/Int 1, DWord/DInt/Real/Time 2 regiszter,
magas szó elöl). Részletek: `thp_slave.h`.

## Telepítés

1. **Firmware:** Studio → Eszközök és hálózatok → a panel → *Panel-firmware telepítése…* (USB, Arduino IDE nélkül).
2. **Projekt:** ugyanott *Letöltés a panelre (USB)…* – a képernyők, a változótábla, a kapcsolat, WiFi-nél az SSID és
   a jelszó. A panel utána újraindul. Hálózaton át projekt és beállítás nem tölthető a panelre.
3. **Diagnosztika:** a kijelző jobb felső sarkát hosszan nyomva: kapcsolat, PLC-állapot, aláírás, számlálók.

## Fordítás kézzel

Arduino-ESP32 **3.3.13**, alaplap „ESP32S3 Dev Module”, PSRAM: **OPI PSRAM**, Flash Size: **16MB**, Partition Scheme:
**Huge APP**. Könyvtárak: **lvgl 9.2.2** és **ArduinoJson 7**; a mellékelt `lv_conf.h`-t az `lvgl` könyvtár mellé kell
másolni (`…/Arduino/libraries/lv_conf.h`).

```
arduino-cli compile --fqbn esp32:esp32:esp32s3:PSRAM=opi,FlashSize=16M,PartitionScheme=huge_app firmware/TaltosHMI_Panel
```

PC-s tesztek: `tests/panel_link.test.cpp` (PLC ↔ panel protokoll), `tests/panel_ui/run.sh` (a képernyők LVGL-lel
rajzolva, kezelői írások – a képek a megadott mappába kerülnek).

A betűkészlet Montserrat (SIL Open Font License, `src/fonts/Montserrat-OFL.txt`), magyar ékezetekkel.
