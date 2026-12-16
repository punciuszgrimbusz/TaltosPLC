# Táltos IO-N – távoli I/O-modul Arduino Nanóból vagy Unóból

Tesztmodul a **TáltosBushoz** (RS485, Modbus RTU). A TaltosPLC a master, a Nano/Uno a slave. A PLC ciklikusan
olvassa a modul bemeneteit, és írja a kimeneteit, ugyanúgy, mint egy PROFIBUS DP-s távoli I/O-állomásnál:

| Ipari terepi busz (PROFIBUS DP) | TáltosBus |
|---|---|
| GSD-fájl | eszközleíró (`.tdd`, a Studióba beépítve: „IO-N”) |
| PROFIBUS-cím | slave-cím (gyárilag 1) |
| I/O-címek a hardverkonfigurációban | a Studio osztja ki (pl. %IW20…, %QW10), bitenként is: `IO_N_1_DI0` = %I20.0 |
| felügyeleti idő (watchdog), helyettesítő érték 0 | 1000 ms kimeneti írás nélkül → minden kimenet 0 |
| eszközdiagnosztika | állapotbájt a PLC-ben (`IO_N_1_Allapot_1/2`) + modulállapot-szó |

A hosszabb távú terv egy saját, ESP32-C3-as „Táltos IO” modul; ez a Nano/Uno-s változat a teszteléshez készült.

## Mi kell hozzá

- Arduino **Nano** (ATmega328P, 5 V) vagy **Uno**
- TTL-RS485 modul: a meglévő automatikus irányváltású modul vagy MAX485-ös modul (ennél a DE/RE a D2-re kell)
- 2 vezeték a buszhoz (A+ és B−), lehetőleg csavart érpár, és egy közös GND vezeték
- a PLC oldalán a megszokott RS485 modul (Táltos C6C: GPIO6 TX, GPIO7 RX)

## Lábkiosztás

| Funkció | Nano | Uno | Megjegyzés |
|---|---|---|---|
| RS485 RX (← a modul **kimenete**: RO, a buszról vett adat) | D11 | D11 | szoftveres soros port (firmware 1.2-től) |
| RS485 TX (→ a modul **bemenete**: DI) | D12 | D12 | |
| USB (Studio: feltöltés, beállítás, I/O-próba) | D0/D1 | D0/D1 | szabad, semmit nem kell kihúzni |
| RS485 DE + RE (MAX485) | D2 | D2 | automatikus irányváltású modulnál nincs bekötve |
| DI0 … DI7 | D3 … D10 | D3 … D10 | belső felhúzóval: GND-re kötve = 1 |
| DQ0 … DQ5 | A0 … A5 | A0 … A3 (csak DQ0…DQ3) | Nanón 6, Unón 4 kimenet |
| AI0, AI1 | A6, A7 | A4, A5 | 0…5 V → 0…27648 |
| állapot-LED | D13 („L”) | D13 („L”) | lásd lent |

Az Unón nincs A6/A7, ezért ott az analóg bemenetek az A4/A5-re kerültek, és így csak 4 kimenet maradt. A firmware az
Arduino IDE alaplap-beállításából tudja, melyik lapra fordítod.

**Miért nem a D0/D1-en a busz (1.2-től)?** Az Uno/Nano USB-illesztője (16U2 / CH340) 1 kΩ-on át rá van kötve a D0-ra, és
folyamatosan „húzza”. Ha az RS485 modul kimenete gyenge (sok automatikus irányváltású modulé ilyen), a D0-n a jel elromlik,
és a modul nem hallja a PLC-t – főleg USB-ről táplálva. Ezért a busz most szoftveres soros porton megy a D11/D12-n
(legfeljebb **38400 baud**), az USB pedig szabad: a modul USB-ről táplálva is megy a buszon, és feltöltéshez sem kell semmit kihúzni.
A régi (1.1-es) bekötéshez a vázlatban `#define TIO_BUS_HW 1` (busz a D0/D1-en, DQ0/DQ1 a D11/D12-n, 115200 baudig).

**A modul TXD/RXD feliratai gyártónként mást jelentenek!** Az számít, melyik lábon jön ki a buszról vett adat (a modul RX
LED-je ilyenkor villog, ha semmi sincs rákötve): az megy a **D11**-re, a másik a **D12**-re.

### Bekötés (automatikus irányváltású modul)

```
   Arduino Nano/Uno            TTL-RS485 modul                      busz
  ┌────────────┐              ┌────────────────┐
  │        5V  ├──────────────┤ VCC            │
  │       GND  ├──────────────┤ GND            ├──── GND (közös föld a PLC felé)
  │  D12 (TX)  ├──────────────┤ bemenet (DI)   │
  │  D11 (RX)  ├──────────────┤ kimenet (RO) A+├──── A+  ───►  PLC RS485 A+
  │  USB: D0/D1│              │             B− ├──── B−  ───►  PLC RS485 B−
  └────────────┘              └────────────────┘
```

MAX485-ös modulnál: `RO → D11`, `DI → D12`, `DE` és `RE` összekötve `→ D2`, `VCC → 5V`, `GND → GND`.

### Feszültségszintek – 5 V és 3,3 V

- A Nano/Uno **5 V-os**, ezért a mellette lévő RS485 modult az Arduino **5 V**-járól tápláld. A MAX485 5 V-os IC,
  az automatikus modulok 3,3–5 V-ról is mennek.
- A busz (A+/B−) **differenciális**, nincs „5 V-os” vagy „3,3 V-os” busz. Az 5 V-os Nano és a 3,3 V-os ESP32-es PLC
  ugyanarra a buszra köthető.
- A **PLC (ESP32) oldalán** a modult **3,3 V**-ról tápláld. Az ESP32 lábai nem 5 V-tűrők: egy 5 V-ról táplált modul
  RO/RXD kimenete károsíthatja az ESP RX lábát.
- Közös GND a két oldal között ajánlott (a meghajtók közös módusú tartománya véges).

### A busz

- Rövid asztali buszon (néhány méter) lezáró ellenállás nélkül is működik. Hosszabb vezetéknél a busz **két végére**
  120 Ω kell A+ és B− közé (sok modulon van jumperes vagy beforrasztott R7/R8 120 Ω, ezt csak a két szélső
  eszközön hagyd meg).
- Egy buszon minden eszköz slave-címe különböző legyen: az XY-MD02 és az IO-N is gyárilag 1-es. A Studio jelzi
  az ütközést; az egyiket állítsd át (lásd Beállítások).

### Bemenetek és kimenetek bekötése

- **Bemenet:** nyomógomb/kapcsoló a láb és a GND közé (a belső felhúzó miatt nem kell ellenállás). Ilyenkor megnyomva
  = 1 (alapból mind a 8 bemenet invertált). **24 V-os érzékelőt soha ne köss közvetlenül a lábra!** Ehhez optocsatolós
  illesztő modul (pl. PC817-es, 24 V → 5 V) kell; ennek kimenete aktívan a GND-re húz, ez is 1-et ad.
- **Kimenet:** lábanként legfeljebb 20 mA, összesen kb. 200 mA. LED ellenállással mehet közvetlenül. Relét csak
  **relémodulon** (tranzisztoros meghajtóval, szabadonfutó diódával) keresztül köss rá, a relétekercset soha ne közvetlenül.
  Sok olcsó relémodul **aktív alacsony** (0-ra húz be). Ilyenkor a vázlatban `TIO_DQ_INVERT 0xFF`, hogy a PLC-ben az
  1 legyen a „bekapcsolva”.
- **Analóg bemenet:** 0…5 V közvetlenül (potméter a 5 V és a GND közé, a csúszka az A6-ra). 0…10 V-os jelhez
  2 × 10 kΩ-os osztó kell, ekkor 27648 = 10 V. 5 V-nál nagyobb feszültség nem érheti a lábat.

### Állapot-LED (D13)

| LED | Jelentés |
|---|---|
| lassan villog (1 Hz) | indulás óta még nem jött kimeneti írás a PLC-től (nincs master, rossz cím vagy sebesség, PLC STOP) |
| folyamatosan ég | adatcsere rendben |
| gyorsan villog (5 Hz) | lejárt a felügyeleti idő: a kimenetek 0-ban vannak (PLC STOP-ban, vagy megszakadt a busz) |

## Feltöltés

### A Studióból (ajánlott, Chrome vagy Edge)

1. Eszközök és hálózatok → kattints az IO-N modulra → **„Firmware feltöltése (USB)…”**.
2. Válaszd ki a lapot (Uno vagy Nano; a régi bootloaderes Nanót a Studio magától felismeri), majd válaszd ki az Arduino
   soros portját. A Studio a firmware-csomagból tölti le a `.hex`-et, feltölti és visszaolvasva ellenőrzi.
3. Utána **„Beállítás és I/O-próba (USB)…”**: slave-cím, sebesség, felügyeleti idő, invertálás, szűrés átírása, és élő
   I/O-próba (bemenetek lámpái, analóg értékek, kimenetek kapcsolása). Bezáráskor a kimenetek kikapcsolnak.

A modul az USB-n 9600 baudon válaszol, a busz sebességétől függetlenül. Ha a lapon még a régi, 1.1-es firmware van és az
RS485 modul a D0/D1-en, az első feltöltés előtt húzd ki a D0-ra menő vezetéket, utána kösd át a modult a D11/D12-re.

A Studio a **248-as szervizcímen** éri el a modult, így akkor is megtalálja, ha nem tudod a slave-címét (firmware 1.1-től).
A busz master ne használja a 248-as címet.

### Arduino IDE-vel

1. Arduino IDE → nyisd meg a `TaltosIO_Nano.ino`-t (a `tio_slave.h` legyen mellette, ugyanabban a mappában).
2. Eszközök → Alaplap: **Arduino Nano** (a legtöbb kínai Nanónál Processzor: **ATmega328P (Old Bootloader)**), vagy
   **Arduino Uno**.
3. Feltöltés.

A GitHub Actions minden építésnél lefordítja a `.hex` fájlokat is (Nano, régi bootloaderes Nano, Uno; `firmware-remote-io-avr` artifact), és a Pages-en a firmware-csomagba is bekerülnek.

## Beállítások

A vázlat elején (`#define`): slave-cím (`TIO_SLAVE`, alap 1), sebesség (`TIO_BAUD`, alap 9600), felügyeleti idő
(`TIO_WATCHDOG_MS`, alap 1000), bemenet-/kimenet-invertálás, bemeneti szűrés. Ha itt átírsz valamit és újra feltöltöd,
a modul az új értékekkel indul. Ez egyben a gyári visszaállítás is.

Modbuson is átírhatók a 0x0101…0x0106 tartóregiszterekkel (06-os írás). Ilyenkor az EEPROM-ba mentődnek, a cím és a
sebesség a válasz után lép életbe. A modulállapot bit2 jelzi, hogy EEPROM-beállítással fut.

A felügyeleti idő legyen legalább a PLC frissítési idejének (alap 100 ms) háromszorosa. A 0 kikapcsolja a felügyeletet,
de ilyenkor busz-szakadáskor a kimenetek az utolsó állapotban maradnak, ezért nem ajánlott.

A mikrovezérlő saját watchdogja (1 s) az Unón alapból be van kapcsolva. A Nanón alapból ki van kapcsolva, mert a régi
Nano-bootloader watchdog-újraindítás után végtelen újraindításba esik. Új (optiboot) bootloaderes Nanón a vázlatban
`#define TIO_HW_WDT 1`.

## A Studióban

1. **Eszközök és hálózatok** → katalógus → *Relé- és I/O-modulok* → **IO-N** → húzd a vászonra (vagy dupla kattintás).
2. Húzz vonalat az IO-N RS485-portjától a PLC RS485-portjáig (TáltosBus).
3. A Studio kiosztja a címeket, és felveszi a PLC-változókat, például:

| Változó | Cím | Jelentés |
|---|---|---|
| `IO_N_1_DI0` … `IO_N_1_DI7` | %I20.0 … %I20.7 | a modul bemenetei |
| `IO_N_1_AI0`, `IO_N_1_AI1` | %IW22, %IW24 | 0…27648 (NORM_X / SCALE_X) |
| `IO_N_1_Modulallapot` | %IW26 | %I27.0 = felügyeleti idő lejárt, %I27.1 = még nem jött írás |
| `IO_N_1_DQ0` … `IO_N_1_DQ7` | %Q10.0 … %Q10.7 | a modul kimenetei |
| `IO_N_1_Allapot_1` / `_2` | %IB40 / %IB41 | olvasás / írás Modbus-állapota: 0 rendben, 1 nem válaszol, 2 hibás keret |

Ezután a programban úgy használod, mint a helyi I/O-t: `"IO_N_1_DI0"` → `"IO_N_1_DQ0"`. A frissítési idő alapból
100 ms, ennél gyorsabb folyamathoz (és vészleállítóhoz) a távoli I/O nem való. Biztonsági funkciót mindig helyi,
vezetékes áramkörrel oldj meg.

## Regisztertérkép (idegen masterhez, pl. SCADA, Home Assistant)

**Bemeneti regiszterek (04):** 0 DI (S7-bájtsorrend: magas bájt = DI0…DI7), 1 AI0, 2 AI1, 3 modulállapot,
4 DI (Modbus-bitsorrend, bit k = DIk), 5 kimenetek tényleges állapota, 8 azonosító `0x5449` („TI”), 9 firmware-verzió
(`0x0100`), 10 lap (1 Nano, 2 Uno), 11 DI-k száma << 8 | DQ-k száma, 12 AI-k száma, 16–19 számlálók (jó keret,
CRC-hiba, kivétel, felügyeleti kioldás).

**Tartóregiszterek (03/06/16):** 0 DQ (S7-bájtsorrend), 1 DQ (Modbus-bitsorrend), 0x0101 slave-cím, 0x0102 sebesség/100
(96 = 9600 … 384 = 38400; a régi, D0/D1-es buszon 1152 = 115200-ig), 0x0103 felügyeleti idő ms, 0x0104 DI-invertálás, 0x0105 DI-szűrés ms, 0x0106 DQ-invertálás.

**Tekercsek (01/05/15):** 0…7 = DQ0…DQ7. **Diszkrét bemenetek (02):** 0…7 = DI0…DI7. Kimeneti írás bármelyik úton
(06/16 a 0–1-re, 05/15) újraindítja a felügyeleti időt.

## Teszt PC-n

```
g++ -O1 -std=c++17 -Wall -I firmware/TaltosPLC_Runtime -I firmware/TaltosIO_Nano tests/tio_link.test.cpp -o tests/tio_link && tests/tio_link
```

A teszt a slave-et önmagában (minden funkciókód, kivételek, beállítások) és a PLC Modbus-mesterével (`tplc_modbus.h`)
összekötve is kipróbálja. Kipróbált esetek: DI → %I, %Q → DQ, PLC STOP → felügyeleti idő → kimenetek 0, busz-szakadás
és visszatérés.
