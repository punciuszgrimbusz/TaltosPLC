# TaltosPLC – fejlesztői leírás (Claude és más fejlesztők számára)

## A projekt
TIA Portal-szerű, nyílt forráskódú PLC programozó környezet (**TaltosPLC Studio**) és ESP32 alapú
PLC firmware (**TaltosPLC Runtime**). Elsődleges felhasználó: ipari automatizálást oktató
mechatronikai mérnök – órákon és **otthoni automatizálásra is** használja, ezért a megbízhatóság
(biztonságos kimenetek, megmaradó program, hibakezelés) ugyanolyan fontos, mint az oktatási érték.

- A felület **magyar nyelvű**; a felhasználóval tegező, közvetlen hangnemben, magyarul beszélünk.
- Az utasítások nevei és viselkedése a **TIA Portal V20 / S7-1200/1500** konvencióit követi
  (TON, CTU, MOVE, NORM_X…, %I/%Q/%M címzés, big-endian szavak, 0..27648 analóg tartomány).
- Tesztlap: **ESP32-C6 SuperMini** (BOOT = GPIO9 – nem PLC-bemenet, kék LED = GPIO15 = %Q0.0, RGB = GPIO8 állapotjelző).
  Alapkiosztás (Studio 0.4.1-től; elérhető: GPIO0–9, 14–20 oldalt + 21, 22, 23 a lap közepén; 12/13 = USB, tilos):
  **9 DI** %I0.0–%I1.0 = GPIO 18, 19, 20, 14, 17, 0, 6, 7, 21 (a BOOT gomb, GPIO9 indító láb, nincs a kiosztásban – a
  hordozólapra nem vezethető ki); 6 DO %Q0.0–0.5 = GPIO 15, 1–5; RGB = 8; I2C (ADS1115) SDA 22 / SCL 23; GPIO16 (UART TX,
  indításkor jelet ad) a tápkimaradás-érzékelőé. A 0.2.7-es kiosztás (10 DI, %I0.0 = GPIO9 BOOT) = `legacyTarget`:
  a 0.2.7-es projektek változatlanok maradnak; a még régebbi, módosítatlan kiosztásokat a `normalizeProject` erre
  (nem az újraszámozottra!) állítja át, hogy a címek jelentése ne változzon. „Alapértelmezett kiosztás” gombnál a
  `pinRemap`/`applyPinRemap` a program, változótábla, megfigyelőtáblák és HMI bit-címeit a lábakhoz igazítja; a megszűnő
  cím kiürül (a fordító jelzi), nem mutathat csendben másik lábra.
- **Jogi óvatosság (a felhasználóval egyeztetve, 2026-12-10; későbbi árusítás lehetséges):** a TIA/S7 *működését* utánozzuk
  (funkció, nyelv, fájlformátum nem szerzői jogi védett – EUB C-406/10; LAD/FBD/TON… IEC 61131-3), de **soha** ne vegyünk át
  Siemens kódot, ikont, képernyőgrafikát vagy kézikönyv-szöveget (súgó, dokumentáció saját szavakkal). A „Siemens”, „SIMATIC”,
  „TIA Portal”, „S7-1200”, „WinCC” védjegyek: ne kerüljenek terméknévbe, logóba, új felhasználói felirat-szövegbe;
  belső kódkommentben, fejlesztői leírásban leíró jelleggel maradhatnak. Új UI-szövegben inkább „IEC 61131-3” / „ipari szabvány szerinti”.
- **Termékcsalád / CPU-típusok** (a felhasználóval egyeztetve, 2026-12-10): **Táltos C6** (ESP32-C6, 9 DI / 6 DO, RS485 nélkül),
  **Táltos C6C** (C = communication: + RS485 / Modbus RTU a GPIO6/7-en, ezért 7 DI; a nyákhoz igazított sorrend 2026-12-11:
  %I0.0–%I0.6 = GPIO 17, 0, 21, 20, 19, 18, 14 – Studio 0.6.9-től, a C6C v1.1 nyák kapocssorrendje szerint (előtte fordítva: 14, 18, 19, 20, 21, 0, 17 –
  a katalógustétel `oldDi`-je; a régi projekt kiosztását betöltéskor nem írjuk át, a `pinsOutdated` felismeri, az Eszközkonfiguráció
  „Átállás a nyák sorrendjére…” gombja a `resetPins`-t hívja: „Csak a kiosztás” = a program címei a nyákfeliratot követik) – az „Alapértelmezett kiosztás” gomb is a CPU-típus kiosztását adja; PFAIL: GPIO16, invertálás és belső felhúzó nélkül –
  a nyákon tápvesztéskor magas, R22 a felhúzó; Studio 0.5.3-tól **opcionális, alapból KI** (kész hordozólap nélkül a lebegő láb hamis
  tápkimaradást jelezne): katalógustétel `pfail` (`pfailPinOf`), Eszközkonfiguráció → Remanens adatok → „Tápkimaradás-érzékelő a
  hordozólapon” jelölő teszi a lábkiosztásba / veszi ki; az „Alapértelmezett kiosztás” megtartja; az S3/S3C-nél ugyanígy, GPIO9), **Táltos S3** (ESP32-S3, 14 DI / 10 DO /
  4 AI, tervezett hordozólap), **Táltos S3C** (+ RS485 a GPIO8/3-on, 12 DI) és **Táltos S3EC** (E = Ethernet, C = communication: az S3C
  vezetékes Ethernettel, W5500; **a C6C után ez a következő fizikai hardver** – a felhasználó döntése, 2026-12-25; terve az
  ütemterv 7. pontjában). **Kész hardver csak a C6C prototípusa és a nyers lapok** (2026-12-25), lásd „Eszközpaletta és bővítők”. Katalógus: `DEVICE_CATALOG.plc` tételenként
  `profile` (lapprofil: lábak) + `comm` (van-e RS485) + `pins(prof)` (a „C” változat kiosztása); a PLC-n `device.cpu` = a
  katalógustétel (`cpuOf`/`catalogOf`/`hasRs485`); régi projektben a `normalizeSolution` állítja be (RS485-öt használ → „C”).
  RS485 nélküli CPU-n a fordító hibát ad, a UI (`ensureCommCpu`) felajánlja a „C” párt (`COMM_PAIR`). Nyers lapokon `comm: true`.
- Célplatform: **Windows**. A fejlesztés és a tesztelés elsősorban a **webes változaton** (GitHub Pages) folyik;
  az Electron exe csak keret ugyanerre.

## Felépítés
| Fájl | Szerep |
|---|---|
| `app/src/core.js` | adatmodell, utasításkatalógus, operandus-értelmező, **fordító** (hálózat-fa → bájtkód), **szimulátor VM**, CRC, protokoll-keretezés. UMD: böngészőben `window.TPLC`, Node-ban `require`. |
| `app/src/render.js` | LAD és FBD SVG-rajzolás ugyanabból a fából (`window.TPLC_RENDER`) |
| `app/src/link.js` | PLC-kommunikáció (Web Serial), `PlcLink` kérés/válasz |
| `app/src/flasher.js` | beépített firmware-feltöltő: ESP ROM-bootloader protokoll (SLIP, SYNC, FLASH_DEFL_*, MD5), `window.TPLC_FLASH` |
| `app/src/avrflash.js` | AVR-feltöltő (Arduino Uno/Nano, STK500 v1, Intel HEX) + USB-s Modbus-kliens az IO-N beállításához, `window.TPLC_AVR` |
| `app/src/ui.js` | teljes felület (keretrendszer nélkül, `h()` DOM-építő) |
| `app/src/examples.js` | példaprojektek |
| `app/src/hmi.js` | HMI-objektumok rajzolása és futtatása (tervező, előnézet és a PLC-n futó oldal közös kódja), SHA-256, kihívás–válasz (`window.TPLC_HMI`) |
| `app/src/vargrid.js` | változótáblák táblázatszerű szerkesztése (navigáció, kitöltés, sorok másolása, címválasztó), `window.TPLC_GRID` |
| `app/src/colsize.js` | húzható oszlopszélességek minden fejléces táblázatban, `window.TPLC_COLS` |
| `app/src/sorttab.js` | táblázatok rendezése az oszlopcímre kattintva (`TPLC_SORT`, a UI-ban `sortT(table, kulcs, opts)`) |
| `app/src/gyarreal.js` | valódi PLC a Gyárban: az USB-n kapcsolt lap a Gyár felé szimulátornak látszik (`TPLC_GYARREAL`, a UI-ban `GR`) |
| `app/src/gyarlink.js` | élő kapcsolat a Táltos Gyárral, a Studio oldala (`window.TPLC_GYARLINK`, a UI-ban `GY`) |
| `app/src/hmi_editor.js` | HMI-képernyőtervező, futtatási előnézet, HMI-letöltés, „Hálózat és felhasználók” ablak (`TPLC_HMIED(env)`) |
| `app/src/hmi_runtime.html` | a PLC által kiszolgált webes HMI-oldal (bejelentkezés + képernyők); a build gzip-eli és a Studióba ágyazza |
| `firmware/TaltosPLC_Runtime/tplc_net.h` | hálózati mag: felhasználók, munkamenetek, kihívás–válasz, HTTP API, írási fehérlista – PC-n is tesztelhető |
| `firmware/TaltosPLC_Runtime/tplc_vm.h` | a VM C++-ban – **bitre azonos** a `core.js` VM-mel |
| `firmware/TaltosPLC_Runtime/TaltosPLC_Runtime.ino` | ESP32 runtime: lábak, soros protokoll, LittleFS |
| `firmware/TaltosPLC_Runtime/tplc_hmimap.h` | a HMI-változótábla regisztertérképe (a PLC oldalán a panelhez) |
| `firmware/TaltosIO_Nano/` | **Táltos IO-N**: Arduino Nano/Uno távoli I/O (Modbus RTU slave), `tio_slave.h` protokollmag |
| `firmware/TaltosHMI_Panel/` | **natív HMI-panel firmware** (ESP32-S3, 7", LVGL): `thp_slave.h` protokollmag, `thp_ui.h` képernyők, `thp_board.h` kijelző/érintés |
| `desktop/` | két Electron-alkalmazás egy mappában: Studio (`main.js`, `select-serial-port` kezelés) és Táltos Gyár (`gyar-main.js`, `gyar.builder.js`); közös híd: `bridge.js` |
| `tools/build.js` | egyfájlos `dist/TaltosPLC.html` (ezt teszi ki a Pages, ezt csomagolja az Electron) |
| `tools/fw_manifest.js` | CI: `merged.bin` → végéről levágott kép + `firmware/manifest.json` a Pages-re és az exe-be (a levágás miatt a LittleFS-en tárolt PLC-program megmarad) |

### Projekt = több eszköz (0.4.0, TIA-szerű)
Projektfájl v2: `{ format: 'taltosplc-project', version: 2, name, devices: [PLC…] }`. Egy PLC adatai a régi (v1) projekt
szerkezete (`{ id, type: 'plc', device, tags, blocks, watch, hmi }`), így a fordító és a szerkesztő változatlanul egy PLC-t kap.
A UI-ban `S.sol` = a teljes projekt, `S.project` = az **aktív PLC** (null, ha nincs) – a szerkesztő, fordítás, megfigyelés
mindig erre vonatkozik; `activatePlc(id)` vált. `S.sim` getter → `S.sims[plc.id]` (PLC-nként saját szimulátor, mind fut
egy közös időzítővel). Az USB-kapcsolat egy PLC-hez tartozik (`S.linkPlc`), másik PLC aktiválásakor bomlik. Fülek:
`'<plcId>~<fül>'`, projekt szintű: `'net'`. Visszavonás a teljes projektet menti (`snapUndo`). A v1 fájlt (és a példákat)
a `normalizeSolution`/`toSolution` alakítja át; a 0.3.0 üres alap-HMI-je ekkor eldobódik. **A webes HMI opcionális**:
`plc.hmi = null`, ha nincs; a `+ Új eszköz` párbeszédben (`DEVICE_CATALOG`) adható hozzá egy PLC-hez (PLC-nként egy),
a fában külön eszköz (`HMI_n [Webes HMI – PLC_n]`). Katalógus: tételenként `specs` (adatlap) és `limits` (korlátok – a
kiválasztáskor látszanak), a HMI-nél `hostLimits(profil, katalógustétel)` a futtató PLC-től függő korlátokhoz; új
korlát/kizárás ide kerüljön (és ha kell, a `checkSolution`-be vagy a fordítóba ellenőrzésként). `checkSolution`: egyedi
eszköznevek és gépnevek. `device.host` = gépnév (`hostNameFor`), a „Hálózat és felhasználók” ablak ezt ajánlja/menti.
Indításkor **kezdőlap** (portálnézet: megnyitás, új üres projekt → eszköz hozzáadása, legutóbbi munka = autosave, példák);
„Projekt bezárása” ide tér vissza. Az **Eszközök és hálózatok** nézet (`renderNetView`): PLC-k és Modbus RTU terepi eszközök vászna (lásd lent); a WiFi/PLC–PLC
kapcsolatok még nem itt állíthatók. A Studio és a firmware verziója független.

### Blokkok (0.2)
`project.blocks`: OB1 (Main), OB100 (Startup), FC, FB (`iface`: Input/Output/InOut/Static/Temp, FC-nél `Return`),
DB (globális: `vars` kezdőértékkel; példány: `instanceOf`). Memóriaterületek: I, Q, M, X (rejtett példánymemória OB/FC-ben),
**D** (összes DB, S7 "standard" elrendezés), **L** (Temp-verem, blokkonként keret), **DI** (az aktuális FB példány-DB-je).
Operandusok: `#Lokális`, `"DB".Változó`, `%DB1.DBW2`. Hívás: `{t:'B', k:'CALL', block, inst, pins}` → `OP_CALL`
(paraméterek másolása be/ki, a hívott blokk saját L-kerettel; FB-ben az időzítők/élbitek a példány-DB-ben, 0x8000 jelzővel).
Programkép v2: 48 bájtos fejléc + blokktábla + DB kezdőértékek + kód. Fejléc[5] = min. ciklusidő (0 = szabadon futó),
fejléc[46..47] = max. ciklusidő ms (ciklusidő-felügyelet, 0 = 150).

### Ciklus és watchdog (0.2.4, S7-1200-szerű)
Szabadon futó ciklus (`minCycleMs = 0`, alapértelmezés; a régi 5 ms-os alapot a `normalizeProject` átállítja, `cycleCfg: 2`).
Ciklus: bemenetek beolvasása → program → kimenetek kiírása a ciklus végén (folyamattükör). Ciklusidő-felügyelet:
`maxCycleMs` (alap 150 ms) túllépésekor HIBA, kimenetek ki. A feladat-watchdog (3 s) a loop taszkot figyeli, nem az
üresjárati taszkot (`esp_task_wdt_reconfigure`, idle_core_mask = 0) – ezért a ciklusnak nem kell várakoznia.
Watchdog/összeomlás utáni újraindításkor (`esp_reset_reason`) a CPU HIBA állapotban vár, nem indul magától RUN-ba.
PC-s firmware-tesztben: `TPLC_SCAN_EXTRA_US` (ciklusidő-túllépés), `TPLC_RESET=wdt|panic` (újraindítás oka).
**Monoton PLC-óra** (fw 0.3.2): valódi C6-on WiFi mellett a `micros()` egyszer ~239 s-ot visszaugrott → hamis
„Ciklusido-tullepes: 4055892 ms” (2026-12-09). Ezért a loop taszk minden PLC-időt (`now` a VM-nek, ciklusmérés, bemeneti
szűrés, ADS1115, retain-időköz) a `monoUs()`/`monoMs()`-ből vesz: soha nem megy vissza, > 5 s-os ugrást két loop-kör között
nem fogad el (a 3 s-os watchdog miatt valódi nem lehet); a kiszűrt ugrások száma `C_INFO` @132 (136 bájtos válasz) →
Diagnosztika „Rendszeróra-ugrás”. PC-s teszt: `TPLC_CLOCK_JUMP=utána_ms,ugrás_us` (a fw_sim órája 300 s-ról indul).
**Kommunikációs terhelés** (fw 0.3.3, egymagos lapkán: C6, C3): a loop (PLC-ciklus) prioritása 2, a webszerver-taszké 1,
így a webszerver nem szakítja meg a ciklust; a ciklusok között szünet ad időt a hálózatnak (0.16.5-től a futásidővel arányos, lásd lent;
S7-1200 „Cycle load due to communication”-szerű, kb. 20%). A WiFi-rádió indítása/átkapcsolása (PHY-kalibrálás, keresés)
magasabb prioritású rendszertaszkokban fut és megszakíthatja a ciklust (valódi C6-on 139 ms-os max. ciklusidő, 2026-12-09):
ezt a hálózati taszk `netMarkBusy()`-val jelzi (1,5 s ablak); ilyenkor a ciklusidő-túllépés 1 s-ig nem állítja le a CPU-t,
csak számolja (`sysOverruns`). `WiFi.persistent(false)` (nincs NVS-flash-írás WiFi-indításkor). `C_INFO` 0.3.3-tól 148 bájt:
@136 a max. ciklusidő ideje (üzemidő ms), @140 eltűrt túllépések, @144 a max. WiFi-átkapcsolás közben volt-e. PC-s teszt:
`TPLC_SIM_NETBUSY=1`. **Az Arduino automatikus prototípusai** az első függvénydefiníció elé kerülnek: függvény-szignatúrában
használt saját típus (struct/enum) csak az első függvény ELŐTT deklarálható – ezt a `tests/arduino_order.test.js` ellenőrzi
(a PC-s fordítás nem veszi észre, a valódi ESP32-fordítás elhasal).
**Diagnosztikai napló** (fw 0.3.4, tesztüzemhez): RAM-körpuffer (128 × 20 bájt, kupacon), `diagAdd(típus, a, b, c, d)`,
bejegyzés: millis + FreeRTOS-ütem (független időalap óraugráshoz). Események: 1 indulás (a = reset oka), 2 állapot, 3 óraugrás
(c → d nyers micros), 4 hosszú ciklus > 20 ms (a = WiFi-átkapcsolás közben), 5 loop-szünet > 30 ms, 6 WiFi (a: 1 kapcsolódva
c = IP, 2 megszakadt, 3/4 AP be/ki, 5 AP-eszközök, 6/7 keresés, 8 beállítás, 9 AP-hiba), 7 remanens mentés (c = µs), 8 30 s-os
statisztika, 9 memória/jel. Sűrű fajták legfeljebb 5/s (`diagRateOk`). `C_DIAG_LOG` (0x50, u32 sorszámtól ≤ 64 bejegyzés).
**esp_timer-visszaugrás** (2026-12-09, valódi C6, saját hálózat + HMI): a `micros()` többször is néhány s-ra esett vissza
(977 s → 4 s) újraindulás NÉLKÜL – a FreeRTOS-ütem és a napló sorszáma folytonos maradt; a monoton óra kiszűrte. Ezért a
`C_INFO` üzemideje 0.3.6-tól a `monoMs()` (nem a `millis()`), hogy a Studio ne vegye újraindulásnak.
**C6 óra-hiba és óravédő** (fw 0.3.7): az ESP32-C6 (főleg v0.2) ismert hibája, hogy WiFi mellett a SYSTIMER UNIT0
(esp_timer) számlálójából bitek törlődnek → percekkel–órákkal visszaugrik (esp-idf #19036, arduino-esp32 #13215; I2C és
modemalvás rontja, a megszakítás-watchdog is ebből jöhet). `clockGuard()` a loop elején: az esp_timer-t a FreeRTOS-ütemhez
(UNIT1, nem érintett) méri, visszaugráskor `esp_timer_private_advance`-szel előretolja (napló: óraugrás a = 1), csak valódi
lapon, csak C6-on (a klasszikus ESP32 DRAM-ja tele; szintaxis: `-DTPLC_MOCK_C6`). WiFi: `setSleep(false)` + `setTxPower(WIFI_POWER_15dBm)` (STA és AP). `C_INFO` @153 lapka-revízió
(`ESP.getChipRevision()`, C6 v0.2 = 2), @154 u16 óravédő-javítások; Studio: Diagnosztika „Lapka … v0.2”, „Óravédő javítások”.
**Stabilitás** (fw 0.3.8): a letöltési puffer (`dlBuf`, 16 kB) csak letöltés közben foglalt, kupacon (`DL_MAX`) – több
szabad RAM és statikus DRAM-tartalék a klasszikus ESP32-n; hálózati taszk életjele (`netBeatMs`) – 10 s fölött egyszer
naplózza (`DE_TASKS` 12, a = 1); 30 s-onként `DE_TASKS` a = 0: életjel kora, loop és hálózati taszk legkevesebb szabad verme;
24 kB alatti szabad kupacnál a webszerver 503-mal válaszol (a = 2); sikertelen AP-indítás után 10 s-os várakozás. HMI-oldal
(Studio 0.4.9): háttérbe került lapnál (`document.hidden`) nincs lekérdezés, hibák után lassul (legfeljebb 2 s).
**Indulás oka a `C_INFO`-ban** (fw 0.3.6, 164 bájt): @148 `esp_reset_reason`, @149 morzsák érvényesek, @150 loop-szakasz,
@151 hálózati szakasz, @152 HTTP-útvonal, @156/@160 ms – a napló körpufferéből (vagy „Napló ürítése” után) kieshet, ez nem.
Studio: Diagnosztika „Utolsó indulás oka”, diagnosztikai fájl `inditasOka`. **Megszakadt USB** (Studio 0.4.7): Firefoxban a
`disconnect` esemény nem mindig jön, ezért a `pollLoop` 4 egymás utáni (vagy írási) hiba után megszakadtnak veszi a kapcsolatot
(nem mutat elavult RUN-t), és az `autoReconnect` 60 s-ig próbál visszakapcsolódni (csendben, `connectPort(…, silent)`), utána
naplózza az indulás okát. Teszt: `ui_wifi.py` (`window.__serialDown`).
**Beragadt USB-port** (Studio 0.27.3, 2026-12-27: „visszakapcsolódás…”, majd „The port is already open”, csak a Studio újraindítása segített): a
háttérbeli visszakapcsolódás néma lapnál körönként ~10 s-ig fogta a portot, a kézi kapcsolódás ezért hibázott; egy beragadt `setSignals` / `reader.cancel`
pedig örökre megállította. Most a `link.js` minden soros hívása időkorlátos (`limit`), a portot fogó kapcsolatot a `holders` tartja nyilván (`freePort`,
új megnyitás előtt felszabadít), a UI-ban egyszerre egy kapcsolódás fut, és a kézi félbeszakítja a háttérbelit (`stopTrying`). Új, portot nyitó kód előtt is
`stopTrying()` + `LINK.freePort(port)` kell. Teszt: `tests/link_serial.test.js`, `ui_wifi.py` (`__serialMute`, `__serialHang`).
**Csak a kiválasztott lap** (Studio 0.27.4, 2026-12-27: a választott C6C nem válaszolt, és a Studio magától a másik lapra, az S3-ra kapcsolódott): két ESP32 portja Web Serialon
nem különböztethető meg (azonos VID/PID), ezért gyártó szerint portot keresni tilos. `usbSel` (`chooseUsb`) = a választott lap: a port, a választáskor jelen lévő többi port (`others`, ezeket soha nem nyitjuk meg),
majd a MAC-cím és a lapka; `findUsb` / `waitUsb` = ugyanez a lap újraindulás után, `null`, ha nem dönthető el. Visszakapcsolódáskor a MAC-cím dönt. Ha a lapka nem az aktív PLC-é, kézi kapcsolódáskor kérdez.
Az asztali alkalmazás (`desktop/main.js`) egyetlen portnál is kérdez, magától nem választ. Teszt: `tests/ui_twoboards.py` (`serial_bridge.js --two`).
**A valódi lapok tesztjének hibái** (Studio 0.27.5, fw 0.16.1, 2026-12-27): a HWCDC alap 256 bájtos küldőpufferénél a meghajtó pár ms-os jelkieséskor a hosszabb válasznak csak az első
256 bájtját küldi ki, a Studio pedig a csonka keret végére várva a következő válaszokat is elnyelte → „megszakadt” (az S3 kieséseinek **valószínű** oka, valódi lapon még ellenőrizni kell). Most 3072 bájtos puffer (`TPLC_HWCDC`),
a `sendFrame` csak egész keretet küld (ha nincs hely, a válasz elmarad), a `pollSerial` 300 ms csend után, a `link.js` minden kérés előtt (`parser.reset()`) eldobja a félbemaradt keretet. Napló: `DE_USB` (17): 1 válasz eldobva,
2 félbemaradt kérés, 3 / 4 nincs / újra van USB-jel. **A WiFi-könyvtárat csak a hálózati taszk hívja**, a loop a `netSnap`-ból olvas; a MAC-cím `esp_read_mac` (csak saját hálózatnál a `WiFi.macAddress()` csupa nulla; a nullás címre mentett
párosítási kulcsot a `trustMigrate` viszi át). Néma lapot a Studio csak firmware-telepítés után indít újra magától, máskor a hibaablak „A lap újraindítása” gombjával (a program USB-hiba alatt is futhat). A diagnosztikai napló laponként külön
(`DGS`, `dgSelect`; a fájlban `lap`). A WiFi „Ki” módja megtartja a hálózat nevét és jelszavát.
**Újabb hibák a valódi lapokról** (Studio 0.27.6, fw 0.16.2, 2026-12-27): a firmware-ablak mindig portot kér (a `S.port` másik lapé is lehet), a firmware-t az aktív PLC profilja, annak híján a lapkája szerint ajánlja; ha a feltöltés az írás előtt áll le
(más lapka), a `flashWebSerial` a lapot visszaindítja letöltő módból. A `withSuggest` a listából választás után a böngésző második `change`-ét elnyeli (a megfigyelőtábla új sora kétszer került be; `tests/ui_watch.py`).
**Remanens mentés a háttérben**: a LittleFS metaadat-naplója mentésenként nő, és betelve tömörít – C6C-n 29 → 58, majd 246 ms, addig a ciklus állt. Az időközönkénti mentés most külön taszkban fut (`retainTask`, prioritás 1, csak ha van remanens adat), a `retainBuf`
közben azé; STOP, letöltés, PFAIL és MRES előtt `retainWait()`, a kényszerített mentés helyben fut. Csere előtt a régi fájlt nem töröljük. Fw 0.17.1-től a meglévő fájl helyben íródik felül (`r+b`; a LittleFS a lezáráskor egy lépésben érvényesít; `w` tilos, mert az azonnal nullára vág): C6C-n terhelés alatt 0,3–5,5 s volt egy háttérmentés, PC-s LittleFS-szimulációban negyedannyi olvasás kell, és tízezer véletlen áramszünetből egy sem rontotta el az adatot. Háttérmentés alatti ciklusidő-túllépés 1 s-ig csak számolódik (mint a WiFi-átkapcsolásnál). Napló: `DE_RETAIN` b = 1 azonnali, 2 háttér;
`DE_LONGCYC` / `DE_LOOPGAP` a = 3 mentés közben. PC-s teszt: `TPLC_RETAIN_MS` (a mentés tartama). **Valódi lapon még ellenőrizni kell.**
**Naplósűrűség** (fw 0.16.3): a 128 bejegyzést a szokásos tételek (30 s-onként 3, remanens mentésenként 1) kb. 10 perc alatt megtöltötték. A háttérmentésből csak a hiba, az első, az új leghosszabb és 5 percenként egy kerül be (a leghosszabb), a memória / taszkok 5 percenként
vagy 2 kB-os csökkenéskor; a 30 s-os statisztika marad. Új, rendszeres naplóbejegyzésnél ezzel számolj.
A 0.16.4-től a hosszú ciklus és a loop-szünet (`peakLog`) is: az első, a legutóbbinál 10 %-kal hosszabb, a max. ciklusidőt először túllépő, és 5 percenként az időszak leghosszabbja.
**DB módosítása a megfigyelőtáblából** (fw 0.16.4): a `C_WRITE` addig csak az I/Q/M/X területet fogadta el, a DB-re „Hibás paraméter” jött (a bitírás ment); régi firmware-nél a Studio megmondja, hogy frissíteni kell.
**Kommunikációs terhelés beállítása** (Studio 0.27.9, fw 0.16.5 – a felhasználó jóváhagyásával, 2026-12-27; ipari minta: a CPU „Communication load” tulajdonsága): az addigi, ciklusonként legfeljebb 1 ms-os hálózati idő hosszú ciklusnál kevés volt (C6C-n 78 ms-os ciklusnál
a webkérések többsége időtúllépés). Most a ciklusok közti szünet = futásidő × p / (100 − p) (`commPlan`/`commPause`, csak egymagos lapkán: `commShared`); alatta a loop 1 ms-onként körbejár (postafiók, Modbus, megszakítás-OB-k, PFAIL), csak új ciklust nem indít. Kikapcsolt hálózatnál (`netUp()`) legfeljebb 1 ms;
a ciklusidő-felügyeletbe nem számít bele. `device.commLoad` 15..50 %, alap 20 (`commLoadOf`, `singleCore`), Eszközkonfiguráció → `#comm-load`; csak az eltérő érték kerül a képbe: **'COM1'** függelék az ETH1 után, a lánc végén (1 bájt), `minFirmware` 0.16.5. PC-s teszt: `TPLC_SIM_UNICORE=1`, `TPLC_SIM_SCAN_MS` (a program futásideje). **Valódi lapon még ellenőrizni kell.**
**Webszerver: esp_http_server** (Studio 0.28.0, fw 0.17.0 – a felhasználó megfigyelése nyomán, 2026-12-27: két telefonnal és három böngészővel a HMI frissítése akadozott): az Arduino `WebServer` egyszerre egy kapcsolatot szolgált ki, üres vagy félbemaradt kérésre 5 s-ig várt, és minden kérés
új TCP-kapcsolat volt. Most az ESP-IDF komponense fut saját taszkban (`webStart`, `webHandle` → `webServe`; prioritás 1, kétmagoson a 0. mag), nyitva tartott kapcsolatokkal (egymagoson legfeljebb 5, kétmagoson 7; `webCapWant`: a 16 lwIP-foglalatból a Modbus TCP-nek is jut), betelve a legrégebben használt zárul.
A `netCore` és a postafiók közös a hálózati taszkkal: **mindkettőhöz `netLock` kell** (rekurzív; a `mailboxRun` maga fogja). Félbemaradt kérés még mindig feltarthatja a többit, de csak 1–2 s-ig (nagy mérnöki kérésnél darabonként legfeljebb 5 s). A válasz egy darabban megy (`webBuf`). A morzsák HTTP-útvonala csak a kiszolgálás alatti összeomlásnál nem nulla.
A HMI-oldal kérései időkorlátosak (`H.timed`, 6 s; az olvasásé 0.28.1-től a mért válaszidőhöz igazodik: átlag + 4 × eltérés, 0,4–2 s, 0.28.2-től késésnél az első kérés él tovább, mellé egy második megy, és az előbb érkező válasz számít; az lwIP az elveszett csomagot csak 1–3 s múlva küldi újra, valószínűleg ez a megmaradt röccenés); 0.28.1-től egy képernyő egy kapcsolatot használ (`inTurn`), mert betelt keretnél a szerver a legrégebbit zárja, és az azon induló kérés elvész – brownoutnál félbemaradt kérés 300 s-ig lógott. PC-n csak a szintaxis ellenőrizhető (`tests/mock_arduino/esp_http_server.h`), a mag (`tplc_net.h`) a régi tesztekkel. **Valódi lapon még ellenőrizni kell.**
**Morzsák** (fw 0.3.5): `Crumbs` RTC_NOINIT RAM-ban – a loop és a hálózati taszk utolsó szakasza (+ HTTP-útvonal); nem
bekapcsolásos újraindulás után `DE_CRUMB` (11) esemény a BOOT után (2026-12-09: INT_WDT erős HMI-gombnyomkodás közben).
Az újraindulást a Studio csak nagy üzemidő-esésnél (> 10 s, vagy < 30 s-ra) veszi újraindulásnak; a naplósorszámot a `dgPoll` kezeli.
Studio: online pollozáskor 1 s-os minták + 2 s-onként a napló (`DG`), Diagnosztika fül → „Diagnosztikai fájl mentése…”
(JSON: PLC-adatok, WiFi, eszköz, események szöveggel és nyersen, minták, Studio-napló); a PLC menüben is.

### Rendszer- és órajel-memória (0.2.5, TIA: System and clock memory)
`device.sysMem` / `device.clockMem` = `{ enabled, byte }` (TIA-alap: MB1 / MB0). `OP_SYSB` (0x70, `sysBájt u16, órajelBájt u16`,
0xFFFF = nincs) az OB1 és az OB100 elején: rendszerbájt bit0 FirstScan, bit1 DiagStatusUpdate (első ciklusban 1),
bit2 AlwaysTRUE, bit3 AlwaysFALSE; órajelbájt bit0..7 = 10 / 5 / 2,5 / 2 / 1,25 / 1 / 0,625 / 0,5 Hz (`CLOCK_PERIODS`,
`(now % p) < p/2`). JS és C++ azonos (keresztellenőrzés). Engedélyezéskor a UI felveszi a változókat (FirstScan,
Clock_1Hz…), foglalt bájtnál szabadot ajánl. `compileProject().minFirmware`: a letöltés régebbi firmware-re nem engedi.

### Remanens adatok és bemeneti szűrés (0.2.6)
**Retain** (TIA-szerű): `device.retainM` = remanens M-bájtok MB0-tól, `device.retainSaveS` = mentési időköz (alap 10 s),
DB-n `retain: true` (globális és példány-DB is, az egész DB). A programkép végén opcionális függelék:
`'RTN1' sig(u32) mentésiIdő(u16) db(u8) db×(terület u8, eltolás u16, hossz u16)`; `sig` = az elrendezés (tartományok +
DB-változók) CRC-je – ha eltér, a firmware nem tölti vissza a régi adatot. Firmware: `/retain.bin` ('RTD1' sig len crc adat),
atomikus csere (első mentés: `/retain.tmp` + rename, utána helyben); mentés változáskor (CRC) legfeljebb az időközönként, STOP-kor, letöltés előtt és
a **tápkimaradás-érzékelő** (`PFAIL`, láb-típus 5, cím nélkül, legfeljebb egy) jelére azonnal (ekkor kimenetek ki, a ciklus
szünetel). Visszatöltés a `loadImage`-ben (indulás, letöltés). MRES törli. Szimulátor: `vm.powerCycle()`
(„⏻ Ki-be” gomb), letöltéskor azonos elrendezésnél a remanens adat megmarad. `minFirmware` = 0.2.6 retain/PFAIL esetén.
**Bemeneti szűrés**: DI/PFAIL lábanként `pin.filter` ms (`INPUT_FILTERS` 0…20, alap 6,4 – S7-1200), a láb flags 2..5.
bitjében indexként; firmware: stabilitás-időzítés µs-ban, induláskor 0-ról a szűrési idő után. Régi firmware figyelmen kívül
hagyja (nincs minFirmware). PC-s firmware-tesztben: `TPLC_GPIO_PULSE=gpio,periódus_us,magas_us`.

### Külső analóg bemenet: ADS1115 (0.2.7)
Láb-típus `AIX` (kód 6, nem a lábtáblában): `{ addr: '%IWn', ads: 0x48..0x4B, ch: 0..3, gain: %, offsetMv }`, mód 1 = 0–10 V
(47k/10k osztó, PGA ±2,048 V). I2C lábak: `device.i2c` vagy profil-alap (`i2cPinsOf`). Programkép-függelék a 'RTN1' után:
`'AIX1' sda scl db, db×(I-bájt u16, cím, csatorna, mód, erősítés u16 [1/10000], nullpont i16 mV)`. Firmware: `Wire`,
háttérben (`aixPoll` minden loop-körben, single-shot 250 SPS, kb. 6 ms/csatorna), S7-skála 0..27648, túlvezérlés 32511-ig,
hiba/nem válaszol = 32767; STOP-ban is frissül. PC-s teszt: `TPLC_ADS_V="v0,v1,v2,v3"` (0x48 válaszol, más cím NACK).

### Modbus RTU master (Studio 0.5.0, fw 0.3.9)
`device.modbus = { enabled, tx, rx, de (null = automatikus irányváltású modul, pl. „SCM” TTL-RS485), baud, format ('8N1'…),
timeoutMs, items: [{ slave, fc 3/4/6/16, reg (protokollcím, 0-tól), qty, addr, status, periodMs, comment }] }` (`modbusDefaults`;
C6-alap: TX GPIO6, RX GPIO7, DE nincs – ezért a %I0.6/%I0.7 sor kiesik, a felhasználó a PFAIL-t és a GPIO21-et megtartja).
Olvasás (03/04) → `%IW` (I-terület, mint a bemenetek), írás (06/16) ← `%QW`; állapotbájt (`%IB`): 0 rendben, 1 időtúllépés,
2 hibás keret, 0x80|kód kivétel, 0xFF még nincs adat (`mbStatusText`); hibánál az utolsó jó érték marad. A fordító az I-bájtok
átfedését (DI/AI/ADS1115/Modbus/állapot) és a lábütközést ellenőrzi. Programkép-függelék az 'AIX1' után: `'MBR1' tx rx de(0xFF)
baudIdx formátum időtúllépés(u16) db, db×(slave fc reg u16 db eltolás u16 állapot u16 időköz u16)`; `minFirmware` 0.3.9.
Firmware: `tplc_modbus.h` (`tmb::Master`, hardver nélküli protokollmag, a portot sablonként kapja), a kupacon; `mbPoll()` a
loop-ban (nem blokkoló, egyszerre egy kérés, keretek közt ≥ 3,5 karakter/5 ms), `apply()` a `readInputs`-ban; STOP-ban csak
olvas. DE: `Serial1.setPins(rx, tx, -1, de)` + `setMode(UART_MODE_RS485_HALF_DUPLEX)` (hardveres RTS, a ciklustól független).
Visszhang (RE → GND) automatikusan felismerve és levágva; a néma eszközt 3 időtúllépés után 5 s-onként kérdezi. Írás változáskor
azonnal is. `C_INFO` 180 bájt: @145 tételek, @146 utolsó hibás tétel, @147 hibakód, @164/168/172/176 sikeres / időtúllépés /
hibás keret / kivétel. Napló: `DE_MODBUS` (13) állapotváltáskor. Studio: Eszközkonfiguráció → „Ipari kommunikáció” kártya
(`modbusSection`, a busz beállításai; eszköz 0.5.6-tól csak a hálózati nézetben), Diagnosztika, szimulátorban kézzel állítható érték. Példa: „Szoba
hőmérséklete és páratartalma (Modbus)”. PC-s teszt: `TPLC_MB_SIM="1:23.5,45.2;2:-20.5,80"`, `TPLC_MB_ECHO=1`, `TPLC_MB_BADCRC=1`
(`tests/fw_sim/HardwareSerial1.h`); UI: `tests/ui_modbus.py`.

### Terepi eszközök és eszközleírók (Studio 0.5.0, TIA: GSD + Devices & networks)
**Eszközleíró** (`.tdd`, saját JSON, nem GSDML): `{ format: 'taltosplc-device', version: 1, id (kisbetűs, egyedi), vendor, model,
name, category, desc, specs: [[név, érték]], iface: { type: 'modbus-rtu', slave, baud, format, bauds, responseMs, pollMs },
points: [{ name (PLC-változó-utótag), label, fc 3/4/6, reg (0-tól), type Int/Word/DInt/DWord/Real, scale, unit, comment }],
config: { slaveReg, baudReg } }` – `validateTdd`, beépített: `BUILTIN_TDD` (XY-MD02). `tddRequests`: a listában egymás utáni,
azonos funkciójú, folytonos regiszterű olvasási pontok egy kérésbe (≤ 32 reg.), írás (06) pontonként; I-címek az olvasási
pontok sorrendjében folytonosak, Q-címek az írásiakéban; kérésenként egy állapotbájt. **Terepi eszköz** a projektben:
`sol.devices` `{ type: 'mbdev', id, name, tdd, master (PLC id | null), slave, periodMs, iAddr, qAddr, statusAddr, pos }`;
a nem beépített leíró másolata `sol.descriptors`-ban (a projektfájl önálló). `plcContext(sol, plc)` → `{ fieldItems,
fieldErrors }` (slave-ütközés, a busz sebessége/formátuma vs. leíró) → `compileProject(plc, ctx)`: a soros port akkor is él,
ha a kézi Modbus ki van kapcsolva, de van bekötött eszköz; a tételek a kézi tételek után, hibáik `device` mezővel.
`assignFieldAddrs` (adat %IW20-tól, állapot %IB40-től, írás %QW10-től az első szabad helyre), `fieldDeviceTags`,
`modbusFrameHex` (mintakeret CRC-vel, oktatáshoz). UI: Eszközök és hálózatok = vászon (`renderNetView`): PLC-k és eszközök
húzhatók (`device.netPos` / `pos`), a katalógusból (`tddCatalog`: beépített + böngészőben telepített `taltosplc.tdd.lib.v1` +
projekt) behúzás vagy dupla kattintás, port → port vonalhúzás köt (`connectField`, felajánlja a GPIO6/7 felszabadítását,
címet oszt, PLC-változókat vesz fel), a busz lila vonal; kijelölt kapcsolat Delete-tel bontható; tulajdonságok lent
(`netProps`: cím, I/Q-címek, adatpontok élő értékkel és szorzóval, mintakeretek, hibák); a PLC RS485-portjára kattintva a busz
beállításai. **Eszközleíró-szerkesztő** (`renderTddEditor`, fül `'tdd'`): saját Modbus RTU eszköz adatlapból – alapadatok,
kommunikáció, adatpont-táblázat (a 30001/40001 jelölést átszámolja), élő ellenőrzés, „Így kérdezi le a PLC” mintakeretek,
mentés `.tdd` fájlba, telepítés a katalógusba. Az „Új eszköz hozzáadása” ablakban is van „Terepi eszközök” csoport.
A monitorozás a teljes I/Q-területet (64–64 bájt) olvassa. Teszt: `tests/ui_netview.py`, `core.test.js`.
**Skálázás** (Studio 0.5.4, a felhasználó kérésére, 2026-12-14; firmware-csere nélkül): olvasott adatpontonként valós érték =
nyers × szorzó + eltolás, Real a %MD-területen (`dev.scaleAddr` kezdőcím, pontonként 4 bájt; `dev.scaling[pont] = { on, mul, off }`,
alap: a leíró `scale`-je, bekapcsolva, ha ≠ 1 – `fieldScaleOf`/`fieldScaledPoints`). A `plcContext` → `ctx.fieldScale`, a fordító az
OB1 elején (SYSB után, a hálózatok előtt) meglévő dobozokkal számolja: `CONV nyers→Real`, `MUL`, `ADD` (a C++ VM is ugyanígy fut).
A PLC-változó (`név_pont`) a Real-t kapja, a nyers `név_pont_Nyers` lesz; `assignScaleAddr` az első szabad 4 bájtos helyre
(`scaleUsedBytes`: PLC-változók, `programMBytes` = a program közvetlen M-címei, rendszer-/órajel-bájt, remanens M-terület, más eszközök).
Tulajdonságok: „Skálázott értékek” cím + „Skálázás” táblázat (`syncFieldScale` frissíti a változókat). Írási pontokra (06) még nincs.
**Automatikus címzés** (Studio 0.5.5, a felhasználó kérésére: „a rendszerfunkciók címeit rendezze magától, mint a TIA”):
`autoAddrs(sol, plc)` – a Studio által kiosztott címek (rendszer-/órajel-bájt, terepi eszközök I/Q/állapot-címei és skálázott
értékei) ütközéskor vagy hiányukban az első szabad helyre kerülnek; a UI `recompile` előtt fut (`autoAddrsAll`), a PLC-változók
követik (`setSysTagsOf`, `syncFieldScale`), a naplóba bejegyzés kerül. A rendszer-/órajel-bájt bekapcsoláskor `freeSysByte`
(alap MB1 / MB0, ha szabad); a program saját bitjeinek olvasása nem számít ütközésnek. A lábak és az ADS1115 címei kézi (hardver).
**Fix cím és eszközfelvétel** (Studio 0.5.6, a felhasználó kérésére, 2026-12-14): a rendszer-/órajel-bájt címe a UI-ban csak
„Fix cím” jelölővel írható (`cfg.fixed`, az `autoAddrs` nem mozdítja); a terepi eszköz címei (I/Q/állapot, skálázott terület)
csak „Fix címek (kézi)” jelölővel (`dev.fixAddr`). Az Eszközkonfiguráció „Ipari kommunikáció” kártyáján a PLC saját RS485-portja
(be/ki, lábak, sebesség, formátum, időtúllépés) marad; **terepi eszközt (XY-MD02 stb.) csak az Eszközök és hálózatok nézetben**
lehet felvenni. Régi projekt kézi `modbus.items`-e látszik (szerkeszthető, törölhető, új nem vehető fel); az XY-MD02-szerű
tételek (04, reg 1, 2 db) „Átalakítás hálózati eszközzé” gombbal (`convertLegacyModbus`) fix címes terepi eszközzé válnak.
A fordító a kézi tételeket továbbra is kezeli. **Változó definiálása** (ismeretlen név): cél I / Q (cím kézzel, szabad
javaslattal), M (automatikus első szabad cím, „Fix cím” opcióval), meglévő globális DB (`"DB".név`), FB-ben az FB saját adatai
(Static, `#név`, ott ez az alap); névütközést jelez. Teszt: `tests/ui_define.py`.

**Kézi I/O-cím, haladó rendszercímek** (Studio 0.6.3, a felhasználó kérésére, 2026-12-15): a terepi eszközök, PLC–PLC kapcsolatok
I/Q-kezdőcíme **alapból kézi** (bekötéskor a Studio az első szabad helyet ajánlja, utána nem mozdítja; az ütközést a fordító jelzi),
az „Automatikus címkiosztás” jelölő (`autoAddr`) csak opció, és van egyszeri „Szabad címek kiosztása most” gomb. A rendszercímek –
állapotbájt (`statusFix`), skálázott értékek (`scaleFix`), panel-állapotbájt, rendszer-/órajel-bájt (`cfg.fixed`) – automatikusak,
átírni csak a „Haladó” részben (`advBox`, `<details>`, nyitottsága `S.advOpen`) lehet, a kézi I/Q nem rögzíti őket. Mag: `ioAuto`
(hiányzót mindig kioszt; ütköző I/Q-t csak `autoAddr`-nál, ütköző állapotbájtot, ha nincs rögzítve). A régi `fixAddr`-t a
`normalizeSolution`/`normalizeComm` alakítja át (→ `statusFix`, ha volt állapotcím; a skálázás nem rögzül). **Görgetés**: a
`renderEditor` újrarajzoláskor megtartja a szerkesztő és a belső görgethető részek (`ED_SCROLLERS`) helyzetét, ha a nézet nem
változott – addig minden jelölő pipálása a lap tetejére ugrott. Teszt: `tests/ui_addr.py`.

**Görgetés megtartása mindenhol** (Studio 0.10.4, a felhasználó hibajelentése, 2026-12-19: a projektfában és máshol is kattintás
után a görgető a tetejére ugrott): `keepScrolls(gyökér, fn, ugyanaz)` / `saveScrolls` / `restoreScrolls` – a gyökér és minden elgörgetett
leszármazottja helyét DOM-útvonal szerint (`scrollSig`: tag#id.első-osztály + sorszám az ilyen testvérek között) menti és az új fában
visszaállítja (rAF-ban még egyszer). Használja: `renderTree` (mindig), `renderEditor` (azonos nézetnél – az `ED_SCROLLERS` lista
helyett), `renderCards`, `renderInsp` (azonos fülnél). Új, egészében újrarajzolt panelnél ezt használd. Teszt: `tests/ui_scroll.py`.

### Kereszthivatkozások és programinformáció (Studio 0.11.0 – a felhasználó kérésére, 2026-12-19, a V20 eltéréslista 4. pontja)
`crossRefs(plc, compiled)` (core.js): minden operandus-hivatkozás `{ key, kind 'mem'|'inst'|'block', name, addr, block, blockId,
blockType, blockNum, net, elem, access 'R'|'W'|'RW'|'call', as }`; a `key` címre egyedi (`terület:eltolás:bit|-:méret`), így a
szimbolikus és az abszolút hivatkozás egy objektum; a lokális változók blokkonként külön. Elérés: érintkező R, tekercs W, P/N élbit
RW, doboz bemenet R / kimenet W (`inout` RW, SR/RS OP W), blokkhívás a hívott blokk interfésze szerint, időzítő-példány RW.
`assignmentList(plc, compiled)` → I/Q/M bájtonként bitek (r/w), bájt/szó/duplaszó elérés, PLC-változók, rendszer-/órajel-bájt.
UI: Eszközök menü + F11 + jobb klikk az elemen („Kereszthivatkozások: …”) → `xref` fül (szűrő, kibontható csoportok, ugrás a
hálózatra a `gotoMessage`-dzsel, „Használaton kívüli PLC-változók is”, ⚠ ha egy bitet több helyen ír a program); a projektfában
„Programinformáció” (`pinfo` fül: Hívási struktúra – rekurzióval, hívás helyével –, Kiosztási lista – I/Q/M, a lábhoz rendelt
bitek jelölve –, Erőforrások). Teszt: `core.test.js`, `tests/ui_xref.py`.

### Változótáblák táblázatszerű szerkesztése (Studio 0.6.6 – a felhasználó kérésére, 2026-12-16)
`app/src/vargrid.js` (`TPLC_GRID(env)`, a ui.js-ben `G`): a PLC-változók, a globális DB és a blokk-interfész táblája Excel/TIA-szerű.
Sor: `tr[data-gk="kulcs"][data-gi="index"]` (kulcs: `tags`, `db:<id>`, `if:<id>:<szakasz>`; az „új változó” sor is, `data-gi` = hossz),
cella: `[data-c="mező"]`; leíró: `G.attach(table, spec)` minden rajzoláskor (`tagGridSpec`, `dbGridSpec`, `ifaceGridSpec`: `list()` mindig
frissen – visszavonás után új objektumok –, `tsv` oszlopok, `make`, `usedNames`, `fromObj`, `fillCol`, `fillExtra`). Két mód: navigáció
(`data-gm="nav"`, az input `readOnly`; nyilak, Tab, Enter/F2 = szerkesztés, gépelés = felülírás, Del, Insert = sor fölé / Shift+Insert = alá,
Ctrl+Z/Y, Ctrl+A) és szerkesztés (egérkattintás; Enter = kilépés, Esc = elvetés, Fel/Le = mentés és lépés). A mentés a mező elhagyásával
(`blur` → a meglévő `onchange`), újrarajzolás után a fókusz visszakerül (`wantFocus`), kivéve ha egy kezelő máshová tette. Sorkijelölés a
sorszámra kattintva (Shift: tartomány, Shift+Fel/Le); Ctrl+C/X/V a `copy/cut/paste` eseményből: tabulátoros szöveg (Excelbe/-ből is),
a saját vágólap (`clip`) a teljes sort megtartja; beillesztés az aktuális / kijelölt sor alá, egyedi névvel. Kitöltő fogantyú (`.g-fill`, a név
cella sarka): lehúzva `nextNames` (BE_1 → BE_2 …, a nullás kitöltés marad, foglalt név kimarad), a PLC-változók címe is lép (Bool bitenként,
a többi a mérete szerint). Jobb klikk: beszúrás fölé/alá, kivágás, másolás, beillesztés, törlés. A PLC-változók címénél lenyíló (`.g-dd`,
Alt+Le/F4): bemenet / kimenet / memória, bájt + bit, „Első szabad”, I/Q-nál a lábkiosztás lábai a foglaltsággal (`G.addrPicker`).
**Operandus-választó** (`attachSuggest`): üres mezőnél / a ▾ gombbal (`.op-dd`) / Le nyíllal felül a lokális és PLC-változók, alattuk az
adatblokkok mappaként (`data-folder`); belépés kattintással, Enterrel vagy → nyíllal (a mező `"DB".` lesz, csak a DB elemei látszanak,
◂ vissza / Backspace / ←); gépeléskor mindenben keres. Teszt: `tests/ui_grid.py`.
**Rendszerváltozók rejtve** (Studio 0.6.7, a felhasználó kérésére, 2026-12-16): a bekapcsolt rendszer-/órajel-memória változói
(`isSysTag`: név a `sysTagDefs`-ből és a jelenlegi bájtnak megfelelő cím) a PLC-változók táblájában nem látszanak (tájékoztató sor
„Megjelenítés” gombbal, `S.showSysTags`), a modellben (`plc.tags`) és a fordításban változatlanul ott vannak; a rejtett sorokat a táblázat-
modul nem másolja és nem törli (`spec.skip`). Az operandus-választóban külön csoport: „Rendszer- és órajel-memória” (a PLC-változók után).
**Átméretezhető panelek, kattintásra nyíló lista** (Studio 0.6.8, a felhasználó kérésére, 2026-12-16): a projektnavigátor, a jobb oldali
kártyák és az alsó panel határa húzható (`initSplitters`: `body`-ba tett fix `.splitter`-ek, `#split-tree/-cards/-insp`, a `#app` CSS-
változói `--tree-w`, `--cards-w`, `--insp-h`; korlátok, dupla kattintás = alapméret, `localStorage` `taltosplc.layout.v1`; a kezdőlap
(`#start`, z 50) eltakarja őket). A `withSuggest` mezők (HMI-tervező változója, tulajdonságok, megfigyelőtábla) kattintásra is lenyitják a
változólistát. Teszt: `tests/ui_layout.py`.
Studio 0.27.2 / Gyár 0.12.2 (a felhasználó kérésére, 2026-12-27): a menüsor lenyíló menüi (`.menu .drop`, a Gyárban `.menu > div`) a kijelző magasságáig nyúlnak és görgethetők; a feliratok egy sorban maradnak.
Studio 0.6.10 (a felhasználó kérésére): a kitöltő fogantyú húzásakor a szerkesztő alja/teteje közelében (vagy azon túl) automatikusan
görget, a sebesség a távolsággal nő; a tábla végén ideiglenes alsó kitöltés (`#editor` padding-bottom, elengedéskor törlődik) ad helyet.

**Húzható oszlopszélességek** (Studio 0.25.1, a felhasználó kérésére, 2026-12-25): `app/src/colsize.js` (`TPLC_COLS`) – minden egysoros fejlécű `table.grid` / `table.net-tab` oszlophatára húzható, külön bekötés nélkül (dokumentumszintű
egérkezelő + `MutationObserver`, új táblázatnál nincs teendő). Dupla kattintás a határon = a tartalomhoz igazít, jobb klikk a fejlécen = igazítás / eredeti szélességek. `localStorage` `taltosplc.cols.v1`: táblázatfajtánként (a fejléc feliratai),
oszloponként felirat + sorszám szerint; az első húzáskor minden oszlop a mostani szélességén rögzül (`colgroup.cw-cols`, `table.cw`). `.cw` alatt a szélességet a `colgroup` adja, nem a cellák CSS-e. Teszt: `tests/ui_cols.py`.
**Rendezés az oszlopcímre kattintva** (Studio 0.35.0 – a felhasználó kérésére, 2027-01-02; ipari minta): növekvő → csökkenő → eredeti sorrend, a fejléc helyi menüjéből is. **Csak a nézet változik**: a modellben, a címekben és a fájlban a sorrend marad, a sorok a `data-gi`-vel
mutatnak az eredeti elemre – ezért a sorműveletek a látott sorrendet a DOM-ból veszik (`vargrid.js` `visIdx`, `sel.ids`), ne az indexekből. Új táblázat: `sortT(h('table', …), kulcs)`; `only` / `live` = mi (nem) rendezhető, `child` = az előző sorral mozgó sorok. A szakaszcím és az „új sor” a helyén marad, az élő érték nem rendezhető. Teszt: `tests/ui_sort.py`.
**Ragadós fejléc** (Studio 0.27.5): `table.grid th` alapból `top: 0`; a szerkesztőben a ragadós eszközsor mért magassága (`--edbar-h`, `watchEdBar`). Saját görgetősávú résznél (`.rack-ch`, `.tdd-wrap`) `top: 0` kell. Teszt: `tests/ui_tables.py`.

### Táltos IO-N – Arduino Nano/Uno távoli I/O (Studio 0.5.17 – a felhasználó kérésére, 2026-12-15)
Tesztmodul a TáltosBuson (RS485 / Modbus RTU; a PROFIBUS DP távoli I/O-állomásának mintájára), a felhasználó otthoni
Nanóival/Unóival – a hosszabb távú terv egy ESP32-C3-as „Táltos IO”. Firmware: `firmware/TaltosIO_Nano` (`TaltosIO_Nano.ino`
+ hardver nélküli protokollmag `tio_slave.h`, bekötés és regisztertérkép a `README.md`-ben). Nano: 8 DI (D3–D10, felhúzó,
alapból invertált) / 6 DQ (A0–A5) / 2 AI (A6, A7); Uno: A4/A5 az AI, ezért 4 DQ (`ARDUINO_AVR_UNO`). RS485 (fw 1.2-től): szoftveres
soros port D11/D12, DE/RE a D2-n (automatikus modulnál nincs bekötve); D13 = állapot-LED. **Felügyeleti idő** (alap 1000 ms,
HR 0x0103): ennyi ideig nincs kimeneti írás → kimenetek 0 (a PLC STOP-ban nem ír, így STOP → kimenetek 0); csak kimeneti írás
indítja újra, olvasás nem. Regiszterek: IR0 DI **S7-bájtsorrendben** (magas bájt = DI0..7 → %IWn-ből %In.k), IR1/2 AI 0..27648,
IR3 modulállapot, IR4/5 Modbus-bitsorrendű DI/DQ, IR8.. azonosító 'TI'; HR0 DQ (S7), HR1 DQ (Modbus), 0x0101..0x0106 beállítás
(EEPROM; a vázlat `#define`-jainak megváltozása elveti az EEPROM-ot = gyári visszaállítás); 01/02/05/15 is. AVR-watchdog Unón
alapból be, Nanón ki (régi bootloader). Studio: beépített leíró `taltos-io-n` (`BUILTIN_TDD[1]`, „IO-N”), pollMs 100.
**Bitnevek a leíróban** (`pt.bits`, csak Word): a `fieldDeviceTags` a szó után bitenként Bool-változót is felvesz
(k. bit = `%I(n + k>>3).(k&7)`), így `IO_N_1_DI0` = %I20.0, `IO_N_1_DQ0` = %Q10.0. Teszt: `tests/ui_remote_io.py`, `tests/tio_link.test.cpp` (a slave
és a `tmb::Master` együtt), `core.test.js`; CI: `remote-io` job (arduino-cli, arduino:avr – nano, nano régi bootloader, uno → .hex).
**Feltöltés és beállítás a Studióból** (Studio 0.6.1, IO-N fw 1.1 – a felhasználó kérésére, 2026-12-15): hálózati nézet → IO-N
tulajdonságai → „Firmware feltöltése (USB)…” (`ioFirmware`: lapválasztás Uno/Nano – Nanónál 115200, majd 57600 = régi bootloader –,
vagy saját .hex; a hex a firmware-csomag manifestjének `avr` részéből, MD5-tel; `TPLC_AVR.flashWebSerial`: DTR/RTS-reset, STK500 v1,
aláírás 1E 95 0F, oldalanként írás + visszaolvasás; a PLC saját portjára nem tölt) és „Beállítás és I/O-próba (USB)…” (`ioSetup`).
Az Uno/Nano USB-je és a busz ugyanaz a UART, ezért a D0 (RO) vezetéket ki kell húzni – a UI figyelmeztet (`d0Warn`).
**Szervizcím 248** (`SERVICE_ADDR`): a modul a saját címe mellett erre is válaszol (a válaszban 248), így a Studio USB-n ismeretlen
slave-címmel is eléri (`connectModule`: a port nyitása újraindítja a lapot, ~2,2 s várakozás, sebességkeresés 9600…115200); a
0x0101..0x0106 írása (a sebesség utolsóként), a slave-cím változásakor a projektbeli `dev.slave` is követi; élő I/O-próba 300 ms-onként
(HR1 írás + IR0..5), bezáráskor DQ = 0. Teszt: `tests/avrflash.test.js` (`tests/avr_fake.js`: ál-bootloader + ál-modul, Node és
böngésző közös), `tests/ui_io_flash.py`. **Valódi lapon még nem próbált.**
**Foglalt port** (Studio 0.6.2, a felhasználó hibajelentése, 2026-12-15: „a port foglalt”, pedig semmi más nem volt nyitva): a
`link.js` bezárása megvárja az olvasó ciklust (különben a `port.close()` zárolt folyam miatt hibát dobott és a port nyitva maradt,
pl. sikertelen PLC-kapcsolódás után); az `autoReconnect` csak azonos gyártójú portot próbál (`findPortAgain(vid, true)`) és az
Arduino-ablakok alatt (`avrBusy`) szünetel; az `avrflash.js` `openRaw` az oldal által nyitva hagyott portot bezárja és újranyitja,
a `NetworkError`-t (más program) és a zárolt portot külön üzenettel magyarázza.
**Bootloader-szinkron** (Studio 0.6.3, a felhasználó hibajelentése, 2026-12-15: szűz Unón „A bootloader nem válaszol”): a RESET
DTR/RTS-e külön hívásokban (RTS, majd DTR); RESET után változó várakozás (100/400/50/800 ms) és egyszerre csak egy GET_SYNC úton
(400 ms) – az optiboot induláskor villog, közben a UART-ja csak 3 bájtot tart meg, és hibás keretre (nem 0x20 a vége) kilép a
firmware-be; az Uno is próbálja az 57600-at (régi bootloaderes klónok); sikertelen szinkronnál a napló kiírja, jött-e bájt a laptól.
Az ál-lap (`avr_fake.js`) `ledMs`/`strict` opciója ezt utánozza.
Studio 0.6.4 (a 0.6.3-mal is „egyetlen bájt sem jött a laptól”): a napló első sora a kiválasztott port (`portLabel`: VID:PID,
eredeti 16U2 / CH340 / ESP32 / nem USB-s port) és a böngésző; a DTR/RTS-impulzusok után RESET a port bezárásával/újranyitásával,
végül (az utolsó sebességen) 10 s-ig kézi RESET-gombra vár (`manualMs`); a `setSignals` hibáját naplózza. Ál-port: `noDtr`.
**A valódi ok** (a felhasználó megfigyelése: az RX és a TX LED is villog, tehát a lap válaszol): a Web Serial RESET-kor nem végzetes
olvasási hibát (pl. `FramingError`) adhat, utána a `port.readable` átmenetileg null – az olvasó ciklus (`while (port.readable)`)
ilyenkor kilépett, és többé semmit sem olvasott. Most vár az új folyamra (`openPort`, `flasher.js` is), a hibákat és az olvasó-
újraindításokat naplózza (`io.stats`). Ál-port: `errOnReset` (a 0.6.3-as kód ezzel pontosan a jelentett hibát adja).
**Böngésző** (Studio 0.6.5, 2026-12-15: a felhasználónál az Uno-feltöltés Chrome-ban ment, Firefoxban nem): a Firefox (151+) Web Serial-
megvalósítása új és hiányos. `serialBrowser()` (UA alapján: Chromium-alapú / asztali = rendben), `browserWarn()` sáv az USB-s ablakokban
(IO-N feltöltés és beállítás, firmware-telepítő), `confirmSerialBrowser()` munkamenetenként egyszer rákérdez a PLC-kapcsolódás és a
panel-letöltés előtt („Folytatás így is” / „Mégse”). Teszt: `tests/ui_io_flash.py` (Firefox UA).
**Cím feltöltéskor** (Studio 0.7.1, a felhasználó kérésére, 2026-12-16): a feltöltő ablakban „Feltöltés után beállítás: cím + sebesség”
(alap: a projektbeli `dev.slave` és a master buszának sebessége, bekapcsolva; saját .hex-nél kimarad) – a sikeres feltöltés után az
`ioWriteAddr` USB-n a szervizcímen (`connectModule`) beírja a címet, majd a sebességet az EEPROM-ba, és a projekt `dev.slave`-je követi.
A firmware-képet nem módosítjuk (a gyári alap a vázlat `TIO_SLAVE`/`TIO_BAUD`-ja marad).
**Diagnosztikai fájl `modbus` része** (Studio 0.7.2, 2026-12-16 – a felhasználó naplójából nem derült ki, melyik tétel melyik eszköz):
`diagModbus()` – busz (lábak, sebesség, formátum, időtúllépés) és a PLC tételei sorszámmal (előbb a kézi, utána a terepi tételek,
eszköznévvel, slave, fc, reg, db, címek), valamint a `plcContext` hibái; a C_INFO „utolsó hibás tétel” ehhez a sorszámhoz igazodik.
**Busz a D11/D12-n** (IO-N fw 1.2, Studio 0.7.3 – a felhasználó kérésére, 2026-12-16): valódi Unón a busz a D0-n nem ment – az USB-illesztő
(16U2/CH340) 1 kΩ-on át húzza a D0-t, az automatikus RS485-modul gyenge kimenete ezt nem győzi, a felhasználó pedig csak USB-ről tud
táplálni. Ezért a busz `SoftwareSerial`-en (RX D11 ← a modul kimenete/RO, TX D12 → DI, DE továbbra is D2), legfeljebb 38400 baud
(`Slave.maxBaud100` = 384, `MAX_BAUD100`; a 0x0102 írása fölötte kivétel 3); a DQ-k: Nano A0–A5 (6), Uno A0–A3 (4). Az USB (D0/D1)
közben is Modbus-slave (9600 fix, külön `Framer`; `serve()` a kérés portján válaszol), így a D0-t soha nem kell kihúzni, és a Studio
(`connectModule` előbb 9600-on keres; `ioSetup` 1.2-től sebességváltáskor nem bont). A régi bekötés: `#define TIO_BUS_HW 1`.
A modulok TXD/RXD felirata gyártónként mást jelent – a felhasználóé: „RX” = kimenet; a UI funkció szerint (RO/DI) nevezi meg.

### Natív HMI-panel (Studio 0.5.12, fw 0.4.2, panel-fw 0.1.0 – a felhasználó kérésére, 2026-12-14)
Külön kezelőpanel (ESP32-S3 7" 800×480 érintőpanel, Waveshare ESP32-S3-Touch-LCD-7), **nem webes**: a `firmware/TaltosHMI_Panel`
LVGL 9.2-vel rajzolja a Studióban tervezett HMI-jét (ugyanazok az objektumok és kinézetek, mint a `hmi.js`-ben).
**A panel önálló HMI-eszköz** (Studio 0.5.13, fw 0.4.3 – a felhasználó kérésére, 2026-12-14: „egy teljesen új HMI felület …
a HMI és a PLC között csak a változók értékei és diag adatok”): saját képernyők a `panel.hmi`-ben (ugyanaz a modell, mint a webes
`plc.hmi`, `normalizePanelHmi`: a méret a panel kijelzőjéé, nincs telefonos átrendezés), a fában a panel alatt (Panel-beállítások,
Képernyők, Panel futtatása); fordítás a kötött PLC változóival (`panelHmiProject(plc, panel)`), szerkesztéskor a PLC lesz az aktív.
A HMI-tervező a nyitott képernyő azonosítójából tudja, kié (`ownerOfScreen`; a képernyő-azonosítók egyediek), `HE.addScreen(gazda)`,
`HE.openPreview(képernyő, gazda)`, `HE.compiled(gazda)`. Régi (0.5.12-es) panel betöltéskor a PLC webes HMI-jének másolatát kapja
(`copyHmi`: új azonosítók, képernyőváltó/kezdőképernyő átírva). A PLC a panel elvárt változótábláját a **programképben** kapja
(**'HPT1'** függelék a HMP1 után: `db, db × (hossz u16, HTG1-tábla)`, sorrend: RTU-panelek az MBR1 fc 80-as tételeinek sorrendjében,
utána a HMP1 panelei; `minFirmware` 0.4.3) – ez a fehérlista és az aláírás forrása, a webes HMI `/hmi.tags`-étől független.
Ezért ha a panel más PLC-változót használ, a PLC-t is le kell tölteni (különben állapot 3). A panel HMI-hibái a PLC fordításában
figyelmeztetések (`where: 'hmi'`, `device`), a panel letöltését viszont megakadályozzák. Firmware: `ptabLoad()` a `loadImage`-ben
(panelenként `PanelTab` a kupacon), `tmb::Item.pidx` + `poll(…, HmiIO *const *ios, n)`; TCP: a tábla `ptabRtu + hpCur`.
Studio 0.5.14 (a felhasználó kérésére): a panel az „Új eszköz hozzáadása” ablakban is felvehető (`pnl:<modell>`, PLC + kapcsolat
választással); a webes HMI fájában az „Új képernyő” / futtatás kifejezetten a webes HMI-re hat (`HE.addScreen(p)`), nem a nyitott
képernyő gazdájára; a hálózati nézetben a Modbus RTU busz kijelölhető (`netSel.kind = 'bus'`) és törölhető (`deleteBus`: minden
eszköz leválik, a vásznon és a PLC-változók között megmarad).
Studio 0.5.15: Ethernet/WiFi-bekötés húzásakor zöld vonal. Studio 0.5.16 (a felhasználó kérésére): eszköz kivétele a hálózati
nézetben – jobb klikk a kártyán (helyi menü) vagy a tulajdonságok gombjai: „Leválasztás a hálózatról” (alap; `disconnectField`/
`disconnectPanel`, a vásznon megmarad) és „Törlés a projektből…” (megerősítéssel); a PLC is törölhető innen (`deleteDevice`, Delete is).
**Ipari analógia (a felhasználó kérése: PROFIBUS/PROFINET-elv, oktatási célból):** a PLC a vezérlő (Modbus master, TCP-n kliens),
a panel az eszköz (slave, TCP-n szerver :502) – a PLC-n nem nyílik Modbus-port. Eszköznév (`host`, mDNS) vagy fix IP;
frissítési idő (`periodMs`), **felügyeleti idő** = `panelWdMs` = max(1000, min(60000, 3 × per)) mindkét oldalon; **elvárt vs.
tényleges konfiguráció**: aláírás = a panel HTG1-változótáblájának CRC32-je; állapotbájt %IB-ben (0 rendben, 1 időtúllépés, 2 hibás keret,
3 eltérő konfiguráció, 4 nem panel válaszol, 0xFF még nincs adat; a felügyeleti türelem csak 1/2-re).
Regiszterek (`thp_slave.h`): 0 'TH', 1 verzió, 2 változók, 3 regiszterek, 4–5 aláírás, 6 a soron lévő írás sorszáma (üresen = nyugta),
7 index, 8 regszám, 9–10 érték; 20–25 (a PLC írja) nyugta, PLC-állapot, életjel, tábla egyezik, írás eredménye, felügyeleti idő;
100-tól az értékek (Bool/Byte/Word/Int 1, 32 bites 2 regiszter, magas szó elöl). PLC-kör: FC03 0..20 → a ciklushatáron
(`panelCheck`, postafiók) a parancs végrehajtása csak írható M/D változóra → FC16 20..25 → FC16 értékek (≤ 120 reg/kérés). A panel
írásai FIFO-ban (16), egyenként nyugtázva; idempotens (elveszett nyugtánál az újra-végrehajtás nem árt).
Projekt: `sol.devices` `{ type: 'hmipanel', model: 'tpanel7', conn: 'rtu'|'wifi'|'eth', slave, host, ip, periodMs, statusAddr, master,
fixAddr, pos, hmi }` (`createPanel`, `PANEL_MODELS`, `PANEL_CONNS`); RTU: MBR1-tétel `fc = 80`; TCP: **'HMP1'** függelék az MBR1 után
(`időtúllépés u16, db, db × 36 bájt: ip[4] port u16 per u16 st u16 név[26]`), legfeljebb 4; `minFirmware` 0.4.2. Firmware: RTU a
`tmb::Master`-ben (`HmiIO`, `panelResp`), TCP a hálózati taszkban (`hpPoll`/`hpRound`, mDNS `queryHost`, 3 időtúllépés után 5 s-onként).
`compilePanel(sol, panel)` → `{ format: 'taltos-panel', conn, plc, periodMs, watchdogMs, sig, regs, tags[{type,w,reg,n,name}], hmi }`.
Studio (hálózati nézet): katalógus „HMI-panelek”, RS485-port → PLC RS485 (RTU), LAN/WiFi-port → PLC WiFi-portja (TCP, szaggatott
vonal), tulajdonságok: elvárt konfiguráció, regisztertérkép, felügyeleti idő; **„Letöltés a panelre (USB)…”** (`downloadToPanel`: a
C_INFO @180 'THMI' jelöli a panelt – PLC-re nem tölt; `C_FILE_*` id 1 = `/project.json`, WiFinél `C_NET_SET`; a panel 1,5 s csend
után újraindul) és „Panel-firmware telepítése…” (`firmwareHelp('tpanel7')`, a manifest `boards.tpanel7` – `tools/fw_manifest.js`
`EXTRA`; soha nem a PLC portjára). Panel: offline/eltérés sáv, kezelőelemek tiltva; kapcsolatvesztéskor a várakozó írások
eldobva (`clearQueue`), visszatéréskor a PLC-ben 1-ben maradt nyomógombok 0-t kapnak (`releaseStuck`); diagnosztika a jobb felső
sarok hosszú nyomására. Fordítás: Arduino-ESP32 **3.3.13** (rögzítve, RGB-meghajtó), `esp32s3:PSRAM=opi,FlashSize=16M,
PartitionScheme=huge_app`, lvgl 9.2.2 (+ `lv_conf.h` a könyvtár mellé), ArduinoJson 7. Betű: Montserrat (OFL), `src/fonts`
(lv_font_conv, magyar ékezetek). Teszt: `tests/panel_link.test.cpp`, `tests/panel_ui/run.sh` (LVGL PC-n, képek a kinézetekről),
`firmware_protocol.test.js` (`TPLC_PANEL_SIM`), `tests/ui_panel.py`.

### Eszközök közti kommunikáció: TáltosBus / TáltosNet, PUT/GET (Studio 0.6.0, fw 0.5.0 – a felhasználó kérésére, 2026-12-15)
**Nevek** (a felhasználó döntése): **TáltosBus** = RS485 / Modbus RTU (ihlet: PROFIBUS), **TáltosNet** = WiFi vagy Ethernet (W5500)
/ Modbus TCP, 502-es port (ihlet: PROFINET); a gerinc mindkettőnél a Modbus. `COMM_KINDS` `{ rtu, wifi }` – a felületen ezek a nevek.
**A PLC mint eszköz** (`device.mbServer = { tcp, rtu, unit, putget, wdMs, statusAddr, areas: [{ name, dir 'out'|'in', words, addr, comment }] }`,
`mbServerOf`, alap: minden ki): átadási területek (PROFINET I-eszköz-szerűen), a regiszterek 0-tól folytonosan a sorrendben
(`serverAreas`); 'out' = a master olvassa (FC03/04), 'in' = a master írja (FC06/16, csak M/DB). Felügyelet: `wdMs` után az
állapotbájt 1 (0 rendben, 0xFF még nem kérdezték). Egy RS485-port nem lehet egyszerre master és slave (fordítási hiba).
**PLC–PLC kapcsolat** (hálózati nézet: port → port húzás, a húzás kezdete a master; RS485 ↔ RS485 vagy WiFi ↔ WiFi): a slave-en
`device.mbLink = { master, conn 'rtu'|'wifi', periodMs, iAddr, qAddr, statusAddr, fixAddr, ip }` (`mbLinkOf`, `connectLink` a UI-ban
két alap területet is felvesz). A master kérései `linkRequests` (olvasás ≤ 32, írás FC16 ≤ 16 regiszter egy kérésben), címei
`assignLinkAddrs` (I %IW20-tól, állapot %IB40-től, Q %QW10-től; `autoAddrs` `{ kind: 'io', dev: slavePLC, link: true }` – itt a
`dev` PLC, a neve `dev.device.name`), PLC-változói `linkTags` (`<Slave>_<Terület>`, `<Slave>_Allapot`). Felügyeleti idő =
`commWdMs(per)` = `panelWdMs`-szel azonos. RTU: a master MBR1-tételei között (`fieldItems` `link: true`); TCP: **'MBT1'** függelék.
**PUT/GET** (Siemens PUT/GET-szerű, a név általános – nem védjegy): `GET`/`PUT` doboz (BOX id 142/143, „Kommunikáció”), lábak REQ
(él), ID (Word, a `device.conns` táblából: `{ id, name, conn, partner (PLC id | ''), host, ip, unit }`), ADDR_1 (távoli: `parsePtr` –
`P#DB1.DBX0.0 BYTE 10`, `P#M100.0 WORD 2`, `%MW100`), RD_1/SD_1 (helyi: P#, operandus vagy egész tömb, nem Temp), NDR/DONE (1 ciklus),
ERROR, STATUS (0.10.6-tól ipari kódok, lásd lent; belül `PG_STATUS`: 0 ok, 1 időtúllépés, 2 hibás keret, 3 nincs kapcsolat/hálózat, 4 a partner nem engedi, 5 hibás cím,
6 hibás hossz, 7 túl sok kérés, 8 helyi terület, 9 megszakítva). ≤ 200 bájt/kérés, ≤ 8 egyidejű kérés (VM `jobs`, mindkét VM-ben
bitre azonosan: `jobTake`/`jobDone`; a keresztellenőrzés `J` sorral visszacsatolva teszteli), PUT csak távoli M/DB-be, a partneren
`putget: true` kell. Protokoll: saját funkciókódok **65 (GET) / 66 (PUT)**, PDU `[fc, terület, db u16, eltolás u16, hossz, adat…]`
(BE), válasz GET `[65, n, adat]`, PUT a kérés első 7 bájtja; DB-szám → cím a **'DBD1'** könyvtárból.
**Programkép-függelékek** a HPT1 után: **'MBS1'** `jelzők (bit0 TCP, bit1 RTU, bit2 PUT/GET) unit wd u16 st u16 tx rx de baudIdx fmt db,
db × (reg u16, szavak u16, terület, írható, eltolás u16)`; **'MBT1'** `időtúllépés u16, np, np × 38 (ip4 port u16 unit rsv per u16 st u16
név[26]), ni, ni × 8 (partner fc reg u16 qty rsv eltolás u16)`; **'PGC1'** `n, n × 38 (id u16 fajta 0 tcp/1 rtu unit ip4 port u16 tmo u16
név[26])` (csak ha a program GET/PUT-ot használ); **'DBD1'** `n u16, n × (szám, eltolás, méret)`; `minFirmware` 0.5.0.
**Firmware**: `tmb::Server` (tplc_modbus.h, sablonos memória – a fw_sim társ-PLC-je is ezt használja); TáltosBus-eszköz: a UART
`onReceive` + `setRxTimeout(4)` (≈ 3,5 karakter csend = keret vége) → 2 keretes sor → `mbsPoll` a loop-ban (ciklushatár), saját
visszhang kiszűrve; TáltosNet-szerver: `mbsTcpPoll` a hálózati taszkban (WiFiServer 502, ≤ 3 kliens, 60 s tétlenség), a kérés a
postafiókon (`mbKind` 2) át fut, foglaltnál 06-os kivétel; TáltosNet-master `mtPoll` (partnerenként kapcsolat, mDNS/fix IP, egy kör
olvasásai együtt kerülnek a `tcpShadow`-ba, írás csak RUN-ban, felügyelet és 3 időtúllépés után 5 s); PUT/GET: `pgDispatch` (loop) →
RS485-ön a `tmb::Master` soron kívüli kérése (`jobPut`), TCP-n `pgx` → `pgPoll` (hálózati taszk); letöltés/MRES után a régi
eredmény eldobva (`pgEpoch`). Az Ethernet (W5500, fw 0.16.0) a `netUp()`-on át ugyanezt használja – a WiFiClient/Server bármely lwIP-interfészen megy.
Morzsák: hálózat 7/8/9. `C_INFO` 216 bájt (@180..183 nulla – ott a panel 'THMI' jele): @184 kérések, @188 kivételek, @192 PUT/GET
kiszolgálva, @212 hibás keret, @196 szerver-jelzők, @197 TCP-kliensek, @198 szerver-felügyelet, @199 partnerek, @200..203 állapotuk,
@204/@208 saját PUT/GET sikeres/hibás (`link.js` `info().comm`, Diagnosztika). Napló: `DE_MODBUS` a = 0x40|partner.
**Biztonság**: a Modbusnak nincs jelszava → a fordító figyelmeztet (TáltosNet-szerver), a UI a PUT/GET engedélyezésénél; hálózatról
csak az átadási területek és (engedéllyel) az M/DB írása érhető el – programletöltés, RUN/STOP, felhasználók, WiFi továbbra is csak USB-n.
**Szimulátor**: `simComm(list, ms)` a `simTick`-ben a projekt összes szimulált PLC-je között (STOP-ban csak olvas): RTU-cél a slave-cím,
TCP-cél a gépnév szerint; `mbServe` a JS-szerver. Teszt: `core.test.js`, `cross_check.js` (GET/PUT), `firmware_protocol.test.js`
(`TPLC_MBS_PEER=cím` – társ-PLC a buszon; `TPLC_MBS_REQ="hex;…"` – a PLC slave, válaszai „MBSTX” sorként a stderr-en),
`tests/ui_comm.py`. A TCP-ág (WiFi) PC-n nem fut (fw_sim-ben nincs hálózat), valódi lapon kell kipróbálni.

### Programletöltés és online kapcsolat WiFin, OTA (Studio 0.8.0, fw 0.6.0 – a felhasználó kérésére, 2026-12-16: kiégett az USB-leválasztója)
**Mérnöki hozzáférés** (TIA: PG/PC-interfész USB helyett hálózaton): `/net.cfg` jelzők **bit5** (`NF_ENG`), alapból KI, **csak USB-n**
kapcsolható be (WiFi és felhasználók ablak → „Mérnöki hozzáférés WiFin”, `encodeNetCfg` `eng`, `netInfo().eng`). Bekapcsolva a Studio
`POST /api/eng`-en ugyanazokat a soros parancsokat küldi (törzs: parancskód + adat hexában, válasz: parancskód|0x80 + adat hexában),
**csak mérnök (3) szerepkörű** munkamenettel (`X-Taltos-Token`); fehérlista `engCmdOk`: INFO, RUN/STOP/MRES, DL_*, READ/WRITE/FORCE,
FILE_* (HMI), NET_INFO, DIAG_LOG, OTA_* – a NET_SET, USERS_SET, NET_SCAN hálózatról 403 (így hálózaton át senki nem zárhatja ki a
tulajdonost, és nem nyithat új kaput). Végrehajtás a postafiókon át (`mbKind` 3, `engJob`, 15 s várakozás), a válasz a `sendFrame`
helyett a `capBuf`-ba kerül. `/api/hello` 4. sora = `engMax` (egy kérés legnagyobb adatrésze, 4096; fw_sim-ben 1000; 0 = ki) – a
Studio ebből választja a darabméretet (`link.chunk`). **CORS** csak bekapcsolt mérnöki hozzáféréskor és csak `/api/`-ra, eredet-fehérlista
`tnet::corsOk` (GitHub Pages, `null`/`file://` = asztali alkalmazás, localhost), OPTIONS-előkérés kezelve. A Pages címe `https://taltosmuvek.github.io` (fw 0.18.1-től; a GitHub-név cseréje előtti
cím szándékosan kikerült, mert a felszabadult nevet bárki lefoglalhatja) – névváltáskor ide, a ui.js-be (`FW_ONLINE`, `REPO`, `DOC_RAW`) és az asztali Gyárba is az új név kell. Kikapcsoláskor a munkamenetek
törlődnek. **Böngésző**: https oldalról (Pages) a `http://192.168.4.1` elérése Chrome-ban a helyi hálózat engedélyével megy
(Local Network Access: `fetch(…, { targetAddressSpace: 'local' })` – a `link.js` `openHttp` `local` opciója); az Electron engedélykezelője
a `local-network` engedélyt megadja. Studio: eszköztár „WiFi” gomb / PLC → „Online kapcsolat WiFin…” (Ctrl+Shift+K), `connectNet`,
`LINK.openHttp` (bejelentkezés kihívás–válasszal, lejárt munkamenetnél újra), cím + név a `localStorage` `taltosplc.net.v1`-ben (jelszó
nem), megszakadáskor `autoReconnectNet`. **OTA** (`C_OTA_BEGIN/DATA/END` 0x60–0x62, USB-n is): méret + CRC32, sorban küldött darabok,
`esp_ota_begin(…, OTA_WITH_SEQUENTIAL_WRITES)` a másik alkalmazás-partícióba (Default séma: app0/app1, 1,25 MB), a végén visszaolvasott
CRC + `esp_ota_end` (ESP-képellenőrzés) + `esp_ota_set_boot_partition`, 1,5 s múlva újraindulás STOP-ban (autorun törölve). Studio:
„Firmware-frissítés WiFin…” (`otaDialog`): a manifest összefésült képéből `TPLC_FLASH.appImage` vágja ki az alkalmazást (0x10000, hossz az
ESP-fejlécből), vagy fájl; utána visszakapcsolódik és kérésre RUN. Napló: `DE_ENG` (15). A 0.28.3 előtt a Studio saját csomagjából egyik lapra sem ment (elgépelt manifest-útvonal, csak a fájlválasztás működött). Teszt: `firmware_protocol.test.js`,
`flasher.test.js`, `tests/ui_netconn.py` (`hmi_bridge.js --eng`: a Studio a `/studio` címen, az API ugyanott). **Valódi lapon még nem próbált.**

**Elérhető eszközök, LED villogtatása, beragadás javítása** (Studio 0.8.1, fw 0.6.1 – a felhasználó kérésére, 2026-12-16: „TIA-sabb
hálózati csatlakozás”): a WiFi gomb / PLC → „Online kapcsolat WiFin (elérhető eszközök)…” TIA „Go online”-szerű párbeszéd (`connectNet`):
interfész (WiFi – TáltosNet / USB / Ethernet – tervezett, tiltva), a megnyitáskor induló keresés (`netCandidates`: legutóbbi cím,
192.168.4.1, a projekt PLC-inek `<gépnév>.local`-ja, korábbi címek, http-oldalnál a saját host; kérésre alhálózat x.y.z.1–254, 12 párhuzamos
próba) a nyilvános `/api/hello`-val (`LINK.probe`), táblázat: gépnév, típus, cím, firmware, mérnöki hozzáférés, melyik projektbeli PLC
(`plcOfHost`); dupla kattintás = kapcsolódás. A böngésző nem tud mDNS-t böngészni / UDP-t küldeni, ezért jelölt címeket kérdezünk.
**`/api/hello` 5.–7. sora** (fw 0.6.1): gépnév, lapka, firmware (`netCore.ident`, `netSetIdent`; `LINK.parseHello`). **LED villogtatása**:
nyilvános `POST /api/ident` (legfeljebb 1/s, különben 429) és `C_IDENT` (0x51, USB-n és a mérnöki fehérlistán) → az RGB 5 s-ig fehér–kék
(`identStart`; fw_sim: „IDENT” a stderr-en); Studio: a párbeszédben és online (PLC menü, online kártya, `identifyPlc`). Kapcsolódáskor a
projektbeli gépnévtől eltérő PLC naplóbeli figyelmeztetést ad. Online állapotban narancs állapotsor + szerkesztő-szegély (`body.plc-online`).
**Beragadás** (2026-12-16, valódi lap: „A PLC nem érhető el … 192.168.4.1”, csak az újraindítás segített, pedig a PLC válaszolt): a
HTTP-kérésekre nem volt időkorlát, a nem válaszolt kérések a böngésző címenkénti 6 kapcsolatát lefoglalták, és a bontás (kijelentkezés)
is rájuk várt. Most `fetchT`: minden kérés időkorláttal (a PlcLink korlátja előtt), a megszakítás akkor is él, ha a fetch nem figyeli a jelet;
bontáskor előbb minden kérés megszakad, a kijelentkezés nem blokkol; hálózati hibánál egyszer azonnal újra; a hibaablakban „Újrapróbálás”.
Teszt: `tests/ui_netconn.py` (keresés, LED, USB-választás, nem válaszoló PLC → megszakadt → magától visszakapcsolódik), `firmware_protocol.test.js`.

### Megbízható gépek és védelmi szint (Studio 0.9.0, fw 0.7.0 – a felhasználó kérésére, 2026-12-16)
A WiFi- és a felhasználó-beállítás, a hálózatkeresés, a **firmware-frissítés (OTA)** és a megbízható gépek listája/visszavonása
hálózaton csak **megbízható gépről** megy (`engCmdOk` 2-es szint; 1 = elég a mérnöki munkamenet, 0 = csak USB). **Párosítás csak
USB-n**: a Studio véletlen 4 bájtos azonosítót + 256 bites kulcsot állít elő (`LINK.trustStore`, `localStorage`
`taltosplc.trust.v1`, a PLC MAC-címe szerint – böngészőnként / az asztali alkalmazásban külön), `C_TRUST_ADD` (0x52: id[4] név[24]
kulcs[32], hálózatról soha), `C_TRUST_LIST` (0x53: db, db×(id név) – kulcs nélkül), `C_TRUST_DEL` (0x54: id, FF×4 = mind); PLC:
`/trust.bin` (`'TTR1' db db×60`, legfeljebb 8), a hálózati taszk a `netReloadTrust` jelzésre tölti újra. **Aláírt kérés** (POST
/api/eng törzse): `S:<id hex8>:<sorszám>:<titkosítva 0/1>:<HMAC hex64>:<adat hex>`, HMAC-SHA256(kulcs, token ":" id ":" sorszám ":"
titk ":" adat-hex) – a token a PLC véletlen munkamenet-azonosítója, a sorszámnak munkamenetenként nőnie kell (`Session.seq`) →
visszajátszás és ellopott token ellen; titkosítás (NET_SET, USERS_SET): XOR a SHA256(kulcs "E:" token ":" sorszám ":" blokk)
kulcsfolyammal (`tnet::Core::openSigned`, `LINK.signEng` – bitre azonos). Megbízható gépnél a Studio minden kérést aláír; visszavont
kulcsnál (403 „nem megbízható”) a transport eldobja a kulcsot és aláírás nélkül megy tovább (`onTrustLost`). Kapcsolódáskor
`attachTrust` (NET_INFO → MAC → kulcs → TRUST_LIST próba). Napló: `DE_ENG` a = 5 felvéve / 6 visszavonva.
**Védelmi szint** (TIA-hozzáférési szintek mintájára): `/net.cfg` jelzők **bit6** `NF_OPEN` = védelem nélküli (oktatási) mód, alapból
KI. Bekapcsolva: bármilyen név/jelszó mérnökként lép be (`Core.open`, a nonce sem kell), a mérnöki hozzáférés vele jár (`engMax`),
megbízható gép nem kell; `/api/hello` 8. sora `open` (`parseHello`), név nélkül a Studio „oktatas” néven lép be. Visszakapcsoláskor a
munkamenetek megszűnnek. Studio: **„Hálózati és biztonsági beállítások”** ablak (`HE.netDialog(fül)`, fülek WiFi / HMI-felhasználók /
Megbízható gépek / Védelem; régen „WiFi és felhasználók”), WiFin megbízható gépről vagy nyitott módban is megnyílik; állapotsor
„megbízható gép” / „VÉDELEM NÉLKÜL”. Teszt: `firmware_protocol.test.js`, `tests/ui_wifi.py` (párosítás, nyitott mód),
`tests/ui_netconn.py` (`hmi_bridge.js --eng` `/__pair`: párosítás a tesztben). **Valódi lapon még nem próbált.**

**Kísérleti mód** (Studio 0.29.0, firmware-csere nélkül – a felhasználó kérésére, 2026-12-27: „hogy a jelszavak minél kevesebbet hátráltassanak”): ugyanaz a védelem nélküli szint (`NF_OPEN`),
egy gombbal: PLC → „Kísérleti mód – jelszó nélkül (online)…” (`HE.trialDialog`, a `/net.cfg` többi része változatlan). Ilyenkor a HMI-oldal magától belép (`enter` a `hmi_runtime.html`-ben, a PLC újraindulása után is;
10 s-on belüli újabb kiesésnél megáll, mert legfeljebb 6 munkamenet él), az Online kapcsolat ablak nem kér nevet és jelszót, a hálózati firmware-frissítés párosítás nélkül megy (`linkOpen`), az állapotsor USB-n is jelzi.
Alapból KI, csak a felhasználó kapcsolja be. Teljes védelem visszakapcsolásakor hálózaton a Studio bont (`openChanged`). Az alpha tesztek után sem kell kivenni: az oktatási mód része.

### TáltosNet-interfész: IP a projektben, alhálózat, letöltés előtti ellenőrzés (Studio 0.10.0, fw 0.8.0 – a felhasználó kérésére, 2026-12-17)
Alapelv: a hálózatépítés ne legyen egyszerűbb, mint az iparban; a címzés **IP-alapú**, a gépnév (`device.host`) csak tetszőleges
eszköznév (mDNS-név tartalékként marad). `device.netIf = { ipMode 'project'|'device', ip, mask, gwOn, gw, nameMode 'project'|'device',
subnet }` (`netIfOf`; új PLC: projektben, 192.168.0.x – `freePlcIp`; régi projekt: 'device', így a viselkedése nem változik).
`checkNetIf` (cím, maszk, router az alhálózatban, eszköznév-szintaxis `HOST_RE`) → fordítási hiba (`netIf: true`). **Alhálózat**:
`sol.subnets [{ id, name }]` (`addSubnet`, `subnetMembers`, „TaltosNet_1”), a hálózati nézetben zöld sáv a tagok alatt, kijelölhető,
átnevezhető, törölhető; WiFis PLC–PLC kapcsolat közös alhálózatba teszi őket. `netIfSolErrors`: azonos IP / eszköznév egy alhálózatban,
eltérő hálózatcím; `ipReach`: TCP-partner más alhálózatban router nélkül. A TCP-kapcsolat és a PUT/GET partnere a partner **projektbeli
IP-jét** használja (`plcIpOf`), anélkül figyelmeztetés + mDNS.
**'IPC1'** programkép-függelék a DBD1 után (49 bájt: jelzők bit0 IP a projektből, bit1 név a projektből, bit2 router; ip[4] maszk[4]
router[4] név[32]); `minFirmware` 0.8.0, ha van (`readImageHeader` → `h.netIf`). Firmware: `/ip.cfg` ('IPD1' mód ip maszk router),
letöltéskor a projekt címe ide íródik és zárolódik (`ipLock` bit0 IP, bit1 név – MRES után is marad, mint az iparban; „az eszközön”
módú program feloldja); `WiFi.config` (STA) / `softAPConfig` (AP) – fix IP vagy DHCP; az újraalkalmazás 1,5 s késleltetett
(`netApplyAt`, mérnöki kérésenként +3 s), hogy a WiFis letöltés befejeződjön; a Studio utána az új címen kapcsolódik (`reconnectAtNewIp`).
**`C_IP_SET`** (0x55, 46 bájt: jelzők bit0 IP, bit1 név, mód, ip, maszk, router, név[32]; zárolt → 7, hálózaton megbízható gép kell),
`C_NET_INFO` 148 bájt (@132 mód, @133 zár, @134 ip, @138 maszk, @142 router), napló `DE_WIFI` a = 10 (projektből) / 11 (online).
`C_NET_SET` zárolt névnél nem írja át a gépnevet. **Letöltés előtti ellenőrzés** (`downloadChecks`, `#dl-checks`): lapka/CPU-típus
eltérésnél tilos a letöltés, IP- és eszköznév-változás figyelmeztetés. **Online kiosztás** („IP-cím és eszköznév kiosztása (online)…”,
`assignNetDialog`) és **összevetés** („Összehasonlítás: online / offline…”, `compareDialog`): letöltés után a Studio a projekt
lenyomatát (`projectSig`: blokkonként CRC, változók, hardver) `/proj.sig`-ként (HMI-fájl id 4) a PLC-re teszi, `C_FILE_READ` (0x34)
olvassa vissza, `compareSig` sorai azonos / eltér / csak offline / csak online. Teszt: `core.test.js`, `firmware_protocol.test.js`
(„TáltosNet-interfész”), `tests/ui_ipcfg.py`.

### Hálózati nézet: ETH- és WiFi-port, sávos vonalvezetés, Kapcsolatok nézet (Studio 0.10.1 – a felhasználó kérésére, 2026-12-18)
A PLC-kártyán külön **ETH** (`plceth:<id>`) és **WiFi** (`plcnet:<id>`) port; a TáltosNet-interfész az egyiken él (`netIf.medium`
'wifi' | 'eth', `plcMedium`/`plcTcpPort`). Vezetékes Ethernet `hasEth(dev)` esetén (lásd „Vezetékes Ethernet: W5500”),
különben az ETH-port látszik („ETH –”), de nem köthető. A panel portjai: RS485 / ETH / WiFi (`pnl:<id>:rtu|eth|wifi`,
a `d.conn`-t a húzás kezdőportja adja); hálózati bekötéskor a master PLC alhálózatba kerül (TIA: két interfész összekötése PN/IE-t hoz
létre), hálózati port az alhálózat zöld vonalára is húzható (`joinSubnet`). **Rajz** (`drawWires`): minden hálózat (alhálózat, RS485-busz,
régi projekt közvetlen TCP-kapcsolata – `netNetworks`) egy vízszintes sín, a portokból (a kártya széléről) függőleges leágazás;
`placeLanes` sávokra osztja (18 px, x-átfedésnél lép), `placeLabels` a feliratot a bal végre vagy az első olyan helyre teszi, amelyet
függőleges vonal nem keresztez; a leágazás alatti háttérszínű kontúr (`.nv-halo`) jelzi a keresztezést. WiFi-leágazás szaggatott
(`.nv-drop.wifi`), Ethernet és RS485 folytonos. A PLC–PLC TCP-kapcsolat a közös alhálózatban nem kap külön vonalat: kijelölése a slave
kártyáján a „⇄ slave · …” sorral (`data-lksel`), vagy **Kapcsolatok** nézetben (`S.netMode = 'conn'`, TIA: Connections) – ott a logikai
kapcsolatok (PLC–PLC, PLC–panel) narancs vonalak (`netConnections`), a hálózatok halványak. **Elrendezés** gomb (`arrangeNet`, visszavonható):
PLC-k felül (a slave a masterje után), alattuk a hozzájuk kötött eszközök, köztük a sínek sávjainak hellyel; új, bekötött eszköz a mastere
alá, az első szabad helyre (`nvFreeSpot`, `nvRowY`). A vászon a tartalomhoz nő. Teszt: `tests/ui_netview.py`, `ui_comm.py`, `ui_panel.py`.

### Kézikönyvek (Studio 0.10.2 – a felhasználó kérésére, 2026-12-18)
`docs/*.md` (magyar, oktatási, lépésről lépésre; első: `docs/PUT_GET_kezikonyv.md`, képei `docs/img/putget/`). A build (`tools/build.js`
`docs`) a Markdown-szöveget beágyazza (`window.TPLC_DOCS`), a Studio Súgó menüje és a „Kézikönyv…” gombok az `openDoc(kulcs)`-csal
(`DOCS` tábla a ui.js-ben) saját Markdown-nézőben (`mdToDom`: címsor GitHub-szerű azonosítóval, bekezdés, lista + folytatósor + beágyazott
táblázat, jelölőnégyzet, táblázat, idézet, kép, hivatkozás, kód, kiemelés) mutatják. A képek a GitHub `main` ágáról töltődnek (`DOC_RAW`),
internet nélkül a felirat látszik – a Studio így kicsi marad. Új kézikönyv: a fájl + a `build.js` `docs` és a ui.js `DOCS` tétele.
A kézikönyv szövegében se legyen idegen védjegy (ugyanaz, mint a felületen). Teszt: `tests/ui_docs.py`.

### GET / PUT blokkparaméterei (Studio 0.10.3 – a felhasználó kérésére, 2026-12-18)
A TIA GET/PUT „Block parameters” mintájára: `pgParamsDialog(el)` (ui.js) – Tulajdonságok → „Kapcsolat és területek…” (`#pgp-open`)
vagy jobb klikk a dobozon. Kapcsolat (ID) a `device.conns`-ból (partner neve, IP, PUT/GET-engedély figyelmeztetés); távoli terület
mezőkben (`#pgp-r-area/db/off/unit/n`; GET: DB/M/I/Q, PUT: DB/M) → `ptrText` → ADDR_1; helyi oldal változóként (`#pgp-l-var`,
operandus-ajánlóval) vagy mezőkkel (`#pgp-l-*`); hosszeltérésnél jelez. A `ptrFields` a meglévő P#-t / egyszerű címet (`%MW200`)
bontja mezőkre. OK után a lábak szövege változik, a kézi beírás megmarad. A partner belsejét (DB-szám, eltolás) szándékosan
nem kínálja fel (iparban sem). `T.PTR_UNITS` exportálva. Teszt: `tests/ui_pgparams.py`.
**TIA-szerű GET/PUT-konfiguráció** (Studio 0.10.5, a felhasználó kérésére, 2026-12-19: „tényleg olyan legyen, mint a TIA-ban …
ne húzzon alá dolgokat, ha nem kell”): a `pgParamsDialog(el, 'conn'|'blk')` két fül – **Kapcsolati paraméterek** (Helyi | Partner
táblázat: végpont – projekt PLC-je vagy „Nem megadott” + IP/unit –, interfész, hálózat TáltosNet/TáltosBus, alhálózat, cím,
kapcsolat-azonosító, név; meglévő kapcsolat választható, OK-ra a `device.conns`-ba kerül, ID-váltáskor minden GET/PUT követi –
`pgUsers`) és **Blokkparaméterek** (ADDR_1: „Kezdőcím” szöveg `DB1.DBX0.0`/`M200.0`/`%MW200` – `parseStart` – + hossz + típus →
P#; RD_1/SD_1: változó szimbolikusan – hossz a típusból – vagy kezdőcím + hossz; BUSY/ERROR/STATUS). Megnyitás: a GET/PUT doboz
jobb felső sarkának ikonja (`data-pgcfg`, LAD és FBD), jobb klikk, Tulajdonságok. **Kapcsolat-azonosító 256-tól** (`nextConnId`,
`PG_ID_BASE`), a lábon `W#16#100` (`connIdText`; `connIdOf` olvassa: 1, 256, 16#100, W#16#100); a régi kis ID-k maradnak.
**Rajz** (`render.js` `opDisplay(text, ctx, pin)`, `pinOpts`): az ADDR_1 (`remote`) a partner címe – nem a helyi szimbólumok közt
oldódik fel (`op-remote`, csak `parsePtr`-rel ellenőrzött); minden nem kötelező (`opt`) üres láb „...” (`op-opt`, szürke), nem
piros `<??.?>`. A UI `normalizeOperand('pin:ADDR_1')` nem keres helyi nevet. **PUT/GET-engedély** (TIA: Protection & Security →
Connection mechanisms): Eszközkonfiguráció „Védelem és biztonság – Kapcsolati mechanizmusok” (`#prot-conn`, `#srv-pg`), a
szerver-módtól függetlenül; a `putget` magában is bekapcsolja a TCP-szervert (`srvTcp` → MBS1 bit0, firmware-csere nélkül), a
kliens nem kér külön „TáltosNet-szervert” a partneren (RTU-n a slave mód kell). **Kapcsolatok nézet**: a PUT/GET-kapcsolat narancs
vonal (`netSel.kind = 'pgc'`, id `<plcId>~<ID>`, `pgConnProps`, Delete = `deletePgConn`). Kézikönyv-képek: `tools/docshots_putget.py`.
Studio 0.10.6 (a felhasználó kérésére): a létrán az RD_1/SD_1 lábon is van operandus-választó (▾ lista, `ptrLocal` a `startOpEdit`-ben;
Ptr típusú láb, ezért addig kimaradt), az ADDR_i-n szándékosan nincs.
**GET/PUT a TIA V20 leírása szerint** (Studio 0.10.6, fw 0.9.0 – a felhasználó kérésére, 2026-12-19: „minden funkcióban a TIA V20-at
kövessük, amíg mást nem mondok”): **nincs BUSY** (a régi bekötést a `normalizeProject` leveszi, `pgBusyDropped` → betöltési üzenet);
**ADDR_1..4 ↔ RD_1..4 / SD_1..4** (`varPins` páros sorozat, ✱ / jobb klikk; a konfigurációs ablakban `#pgp-area`, `+ Terület`), egy kérés
összesen ≤ 200 bájt; **ipari STATUS-kódok** (`PG_TIA_STATUS`, `pgTiaStatus` – a belső átviteli kódokból a VM fordítja: 1 komm. hiba,
2 negatív nyugta / nincs PUT/GET-engedély, 4 terület nem illik, 8 hozzáférési hiba a partnernél, 10 helyi memória, 20 túl sok kérés;
ERROR = 0 mellett 25 folyamatban, 11 új REQ foglalt állapotban); az ERROR és a STATUS **egy ciklusig érvényes**. Bájtkód: új dobozkód
**GET2/PUT2 (144/145)** – `ID, ERROR, STATUS, területenként (terület, DB, eltolás, hossz, helyi cím)`; a területek egymás után, külön
kérésként mennek ugyanazzal a példánnyal (példány [1] = aktuális terület), így az átvitel (szimulátor, firmware) nem változott; a
142/143 a régi programképeké. `minFirmware` 0.9.0, ha GET/PUT van (`st.fw090`). JS és C++ VM bitre azonos (`cross_check` 1–4 pár).
Teszt: `tests/ui_pgparams.py`, `core.test.js`.
**Adathossz és hosszszabályok az ipari kézikönyv szerint** (Studio 0.10.7, fw 0.9.1 – a felhasználó által küldött V20 S7-kommunikáció
fejezet alapján, 2026-12-19): a hasznos adat a területpárok számától függ (`PG_USER_MAX`/`pgUserMax`: GET 222/218/214/210, PUT
212/196/180/164, páratlan hosszú területenként −1; a kis CPU 240 bájtos adatblokkja); `PG_MAX_LEN` 222 (JS, `tplc_vm.h`, a szerver
kérés-ellenőrzése, a `tmb::Master` és a `PgXfer` pufferei). GET: RD_i ≥ ADDR_i, PUT: ADDR_i ≥ SD_i (az átvitt hossz a kisebb);
200 bájt fölötti területnél `minFirmware` 0.9.1 (a 0.9.0-s partner 03-as kivétellel → STATUS 2). Teszt: `core.test.js`,
`firmware_protocol.test.js` (222 bájtos GET a szerveren).
**Egy bit (BOOL)** (Studio 0.10.7, fw 0.9.1 – a felhasználó kérésére): `P#M10.3 BOOL 1` / `%M10.3` / `P#DB1.DBX4.3 BOOL 1` (`parsePtr`
→ `isBit`, `bit`; BOOL csak 1 darab), a helyi oldal Bool változó vagy bitcím; bit ↔ bájt keverése fordítási hiba. Bájtkód: a terület-
operandus `0x80 | bit << 4 | terület`, hossz 1, a helyi operandus Bool (a VM `rdBool`/`wrBool`-lal másol); az átvitel változatlan, a
szerver (`mbServe`, `tmb::Server`) a 0x80-as területbájtból tudja, hogy bitet olvas/ír (adat 0/1). `minFirmware` 0.9.1. A `cross_check`
visszahurka (és a `vm_host` 'J') a bitet is kezeli.
**Optimalizált elérés** (Studio 0.10.3, a felhasználó döntése): globális DB-n `db.optimized` (új DB-n alapból `true`, régi
projektben hiányzik = szabványos). A belső elrendezés változatlan (szabványos), csak a láthatóság és az elérés más: a
DB-szerkesztőben `#db-opt` jelölő, az Eltolás oszlop rejtve (`table.db-opt .off`); abszolút cím (`%DB…`) és helyi `P#DB…`
fordítási hiba; a 'DBD1' jegyzékből kimarad (a partner GET/PUT-ja → 02-es kivétel = STATUS 5). Példány-DB-re nem vonatkozik.
Teszt: `core.test.js`, `tests/ui_blocks.py`.

### Webes HMI (0.3.0, WinCC Unified-szerű)
`project.hmi = { size: '800x480', screens: [{ id, name, bg, objects }], start }` (`normalizeHmi`; régi projektben üres alap).
Objektumok (`hmi.js` `TYPES`): button (push/toggle/set/reset, `fb` visszajelzés), lamp, value, input, bar, slider, text, rect, nav.
`compileHmi(project, compiled)` → futtatási JSON (az objektum `tag`-je index) + `HTG1` változótábla
(`terület, eltolás u16, bit|0xFF, méret, jelzők bit0 = írható`); csak globális operandus, írás csak M/D területre,
max. 128 változó/képernyő, 512 összesen. Feltöltés USB-n fájlként (`C_FILE_BEGIN/DATA/END/DEL` 0x30–0x33, CRC32):
`/hmi.json`, `/hmi.tags`, `/hmi.html.gz` (a build `window.TPLC_HMI_PAGE_GZ`-ként beágyazza). Letöltéskor a program után megy,
ha a firmware ≥ 0.3.0. Firmware: WiFi (STA, 30 s sikertelenség után WPA2-es AP „TaltosPLC-XXXX”), mDNS (`<gépnév>.local`),
`esp_http_server` külön FreeRTOS-taszkban (0.17.0-tól); a VM-et csak a `loop()` éri el: postafiók (`serviceMailbox`) a ciklushatáron → konzisztens kép.
HTTP API: `GET /`, `GET /api/hello`, `POST /api/nonce`, `POST /api/login`; tokennel (`X-Taltos-Token`): `/api/logout`,
`/hmi.json`, `/api/state`, `/api/read` („3,5,12” → hex), `/api/write` („idx=hex”).
**Biztonság** (ezt ne gyengítsd): felhasználó nélkül a hálózati HMI zárva; felhasználó és WiFi **csak USB-n** (fw 0.7.0-tól WiFin megbízható gépről is) állítható
(`C_NET_SET` 0x40, `C_NET_INFO` 0x41, `C_USERS_SET` 0x42); programletöltés, RUN/STOP, HMI-fájl hálózaton csak a USB-n bekapcsolt
mérnöki hozzáféréssel és mérnök szerepkörrel (fw 0.6.0, lásd fent). A PLC csak
`H = SHA256(hex(só) + ":" + jelszó)`-t tárol; belépés: `R = SHA256(nonce + ":" + hex(H))`, egyszer használható, 60 s-os nonce
(ismeretlen névre hamis só). Szerepkörök: 1 megfigyelő, 2 kezelő, 3 mérnök. Olvasás/írás csak a HMI-változótáblán át, írás
csak az írható jelzésű M/D változóra (a firmware a `loadTags`-ben és a feladatnál is ellenőriz). 5 hibás próba → 60 s zár; **írási gyakoriság-korlát** (fw 0.3.5) munkamenetenként 5/s, 0.3.6-tól 8 egymás után, a fölösleg
429 és eldobva; a HMI-oldal (`hmi.js`, 0.4.6/0.4.7) nem sorba állít: egyszerre egy kérés, ugyanarra a változóra csak a legutolsó
érték, objektumonként új parancs csak az előző kiküldése + 250 ms után (különben eldobva, `hmi-wait` villanás), és ugyanazt a
keretet tartja (5 egymás után, 5/s), mint a PLC. **Nyomógomb**: lenyomáskor az elengedés írását is lefoglalja (2 token); a
lefoglalt írást 429/hálózati hiba után addig ismétli, amíg ki nem megy, bezáráskor/háttérbe kerüléskor (`visibilitychange`,
`blur`) elenged – 2026-12-09: csépeléskor a „KI” gomb 1-ben ragadt, mert az elengedést a PLC 429-cel eldobta (`ui_hmi_web.py` teszteli);
**HMI-tervező 0.5.7** (a felhasználó kérésére, 2026-12-14; firmware-csere nélkül – a HMI-oldal a Studióval együtt töltődik le):
a HMI-képernyő szerkesztésekor a jobb oldali panel „HMI-elemek” katalógus (`HE.renderPalette`, a `renderCards` vált a fül alapján),
behúzás a vászonra (`text/x-tplc-hmi`, ejtési előkép `.hmi-ghost`) vagy dupla kattintás; többes kijelölés (`st.ids`, Ctrl/Shift +
kattintás, lasszó üres helyről, Ctrl+A), csoportos mozgatás, Ctrl+C / Ctrl+X / Ctrl+V (`st.clip`, másik képernyőre is), Ctrl+D.
**Kinézetek** (`LOOKS`: flat Egyszerű, classic Klasszikus 3D, glossy Fényes, modern Modern, dark Sötét ipari): `hmi.look` (alap),
objektumonként `o.look`; CSS-osztály `lk-<kinézet>` (a színek `backgroundColor`-ként, hogy a kinézet rétegei rajtuk maradjanak).
Idegen terméknevet (pl. operációs rendszer) a kinézetek neve ne tartalmazzon. **Nyomógomb visszajelzése** `o.fb` (Bool, csak
olvasott; a futtatási modellben `fb` index, -1 = nincs): ha meg van adva, ez váltja a 0/1 kinézetet (szín, `onText`), nem a parancsbit.
**Kijelző/beviteli mező igazítása** `o.align` (left/center/right, alap right). **Jelzőlámpa villogása** `o.blink` (Hz) – a böngésző
villogtatja (CSS), ezért WiFin is egyenletes; a tervezőben nem villog. **Lekérdezés**: nem `setInterval`, hanem ütemezett ciklus
(`pollLoop`, a következő kérés az előző indítása után `interval` ms-mal; PLC-oldal 200 ms) – 2026-12-14: az 1 Hz-es órajelbit a
HMI-n egyenetlenül villogott (300 ms-os mintavétel + WiFi-késés + kimaradó minták), ez nem C6-hiba. **Automatikus átrendezés**
(`hmi.reflow`, alap be; a modellben `reflow`): ha a kép a képernyőre < 0,7-szeresre kicsinyülne (álló telefon), a `flowLayout`
az objektumokat olvasási sorrendben, a tervezett sorokat megtartva, olvasható méretben rendezi, függőlegesen görgethetően; a
más objektumokat magába foglaló téglalap csoport (a tartalma benne rendeződik). Előnézetben „📱 Telefon” gomb (390×780).
Teszt: `tests/ui_hmi2.py`.
128 bites token, 30 perc tétlenség / 12 óra; max. 6 munkamenet; kérés max. 1 kB; biztonsági fejlécek + CSP. Nincs HTTPS →
távoli eléréshez VPN, portnyitás soha. `C_NET_SIM` (0x4F, csak `TPLC_SIM`): HTTP-kérés a PC-s firmware-tesztben.
**WiFi-módok** (fw 0.3.1, Studio 0.4.2): `/net.cfg` jelzők bit0 WiFi, bit1 saját hálózat tartaléknak (30 s sikertelen
csatlakozás után), bit4 saját hálózat mindig. Studio: `WIFI_MODES` Ki / Meglévő hálózat / Saját hálózat / Mindkettő
(`netCfgFromMode`, `wifiModeOf`); a „Saját hálózat” SSID nélkül + bit1 + bit4 – így a 0.3.0-s firmware is azonnal AP-t indít.
A 30 s utáni automatikus tartalékot a Studio már nem kínálja (a felhasználó kérésére, 2026-12-09): a mód mindig kifejezett;
a firmware a régi bit1-es beállítást még érti.
Firmware alapból WiFi KI. Saját hálózat neve = gépnév (ha nem az alap „taltosplc”), különben TaltosPLC-xxxx (MAC);
cím 192.168.4.1. `C_NET_SCAN` (0x43, p[0]=1 indít, 0 lekérdez → állapot, db, db×(jel, titkosítás, csatorna, név[33]),
legfeljebb 16, erősség szerint, ismétlés és rejtett hálózat nélkül; a keresés a hálózati taszkban fut, kikapcsolt WiFinél
ideiglenesen STA, AP-nál AP+STA). `C_NET_INFO` 0.3.1-től 132 bájt (+ AP neve@96, csatlakozott eszközök@129, keresés@130,
AP be@131). Studio: **„WiFi (online)”** a PLC alatt a fában (USB-n, élő állapot 1,5 s-onként, keresés, mód, gépnév) és
„HMI-felhasználók” fül (`HE.netDialog('users')`). Teszt: `tests/serial_bridge.js` (fw_sim „soros portként” a böngészőnek,
a Studiót is kiszolgálja) + `tests/ui_wifi.py`; a PC-s firmware keresése fix hálózatlistát ad.

### Hálózat-modell
Soros/párhuzamos fa: `S` (sor, `items`), `P` (párhuzamos, `branches`: S-ek), `C` (érintkező: NO/NC/P/N/NOT),
`O` (tekercs: = / S R P N SET_BF RESET_BF JMP JMPN RET), `B` (doboz: `k` = BOX kulcs, `dt`, `dt2`, `inst`, `pins`).
Minden elemnek egyedi `id`-je van. LAD és FBD ugyanezt a fát jeleníti meg.
Fordítás: minden elem RLO-be → RLO-ki függvény; párhuzamos ág: `DUP … SWAP/ORU … DROP`.
Minden levélelem után `TRACE` → a megfigyelés ebből rajzolja a zöld áramutat.
**Doboz-bemenet elé logika** (0.2.3): `B.pinNets[láb] = { t:'S', items, tap? }` a Bool bemenetekre (SR R1, CTU R, FB/FC
Bool Input…; `logicPins`). Fordítás új opkód nélkül: `PUSH1 [CT_NO megcsapolás] … COIL rejtett DROP`, a doboz a rejtett
bitet olvassa. `tap = { s: sor id, i: pont }`: a forrás a fő sor egy pontja (ott `COIL` rejtett bitbe), különben a bal sín.
A fa-műveletek (`findNode/findParent/walk/normalize/removeNode/ensureIds`) bejárják a `pinNets`-et.
**Ágak egérrel** (LAD): `branchBetween` (két pont közé új ág), `moveBranchEnd(root, ágId, 'L'|'R', {s,i})` (egyetlen ág elejét / végét viszi át); a rajzon
`data-slot` = kattintható csomópont, `data-bh` = fogantyú (`par|ágId|L/R`, `tap|elemId|láb`, `open|parId|ágId`), `data-pinslot` = doboz-láb ejtési hely.
**Nyitott leágazás** (TIA „ág nyitása”): `P` ága `open: true` → fordításkor `DUP … DROP` (nem VAGY-ol vissza, csak a saját
kimenetei hatnak); kimenet nélkül fordítási hiba. `openBranchAt` nyitja (kedvencek „Leágazás”, eszköztár, vagy egy pontból
lefelé húzás), `closeOpenBranch` köti be: a kezdőpont utáni pontra (→ zárt ág), doboz Bool bemenetére (→ `pinNets` a
kezdőpontról), vagy azonos forrású bemenet-logikába (→ VAGY). Két egymást követő `P` közé a rajz 20 px vezetéket tesz.
Forráspont (`tap`) = `{ s, i, after }` (`makeTap`): az `after` elem-id alapján a `normalizeProject` újraszámolja `i`-t, így
beszúrás/törlés után is a helyén marad. Érvényes: a sín vagy a doboz előtti pont a doboz áramútjában (`validTapPoint`);
a UI máshová nem engedi, a fordító hibát jelez, betöltéskor a `repairTaps` a sínre állítja (fordításkor szándékosan nem).
LAD-rajz: a sorkezdő (és a sínről/megcsapolásból induló bemenet-logika eleji) `P` ágai közvetlenül a sínből/a betápláló
vonalról indulnak (`ctx.atRail`); a bemenet-logika sora a doboz előtti elemek alá kerül (`clearBelow`); a bal sín teljes
hossza ejtési pont (`.rail-slot`; 0.33.0-tól a sínre ejtett elem **új áramutat** kezd). Új DB-változó alapból Bool.
**Elemek húzása** (0.2.5): egérrel (`startElemDrag`) egy csomópontra (`moveItems`, egymás melletti kijelölt elemek is,
hálózatok között is; Ctrl = másolás `reIdTree`-vel) vagy doboz-bemenetre. **Csomópont kijelölése** kattintással
(`S.selSlot`, `.slot.picked`): ide kerül a Ctrl+V és a billentyűvel beszúrt elem (F9 / F10 / F8 / Shift+F7); jobb klikk a ponton: helyi menü. A kijelölt pontot
zöld jel (`.sv.picked`) és az állapotsor mutatja, Esc megszünteti. **Lasszó**: üres helyről húzott téglalap
(`startLasso`, Shift/Ctrl: hozzáadás); másolás/húzás a `coverItems`-szel a legmélyebb közös sor összefüggő tartományát veszi.
Új leágazásnál az üres hely lesz a kijelölt pont. **Ág törlése** (`removeBranch`): jobb klikk az ág vonalán / pontján,
Del üres ág kijelölt pontján; a kiürülő nyitott leágazás magától megszűnik. **Élbit** (P/N érintkező, P/N tekercs,
M_BIT) – TIA-tól eltérően nem kötelező: üresen rejtett bit, a rajzon halvány „auto” (`memText`); FC-ben figyelmeztetés.
Kimenet utáni érintkező / sorba kötött tekercsek: nincs figyelmeztetés (S7-1200 is engedi).

### Létraszerkesztő a TIA V20 menete szerint (Studio 0.33.0 – a felhasználó kérésére, 2027-01-02)
Kérése: a hosszú címzést ne takarja a létra vonala, a behúzás és az ágak bekötése olyan legyen, mint a TIA-ban, és ne legyen fölösleges csatlakozási mező. Forrás: a V20 súgója (docs.tia.siemens.cloud).
**Rajz** (`render.js`): a név több sorba törik (`nameBox`, `wrapName`), a sor magassága ehhez igazodik, az oszlop szélessége nem (lásd lent). Az egy pontban záródó, egymásba ágyazott párhuzamos ágak egyetlen közös függőlegesen zárnak (`seriesSlots` `ext`).
**Csatlakozási pontok**: nyugalomban csak a vonalra mutatva látszanak; húzás közben a `markPoints` csak a megengedett `[data-sv]` pontokat teszi zölddé (`ok`), a `nearestPoint` a legközelebbire ugrik (`hot`). Ami köthető, azt az `elemsFit` (elemek) és a `branchPred` (ágvégek) dönti el – **új szabály ide kerüljön**:
doboz-bemenet elé csak logikai elem, SET_BF / RESET_BF / JMP / JMPN / JMP_LIST / SWITCH / RET csak az áramút végére, ág visszafelé vagy önmagába nem. A magban a `linkPoints`, `tidySeries`, `syncTaps` tartja rendben a fát; `detachBranchEnd` = a bekötés bontása (újra nyitott ág).
**Honnan húzható**: utasításlista, kedvencek, projekt blokkjai, a felső sáv gombjai (`data-drag`), meglévő elem; az előnézet a létrán belül látszik (lásd lent), Esc elveti. A blokk-interfész sorszáma (`td.num`) a hálózat operandus-helyére húzható (`startOpDrag`). Kijelölt elem sarkában narancs háromszög = utasításcsere (`data-repl`).
**Billentyűk**: F9 záró, F10 nyitó, F8 üres doboz, Shift+F7 tekercs, Shift+F8 ág nyitása / Shift+F9 zárása a kijelölt elem **után**, nyilak, Home / End, Enter / F2 / gépelés = operandus, Ctrl+X, Ctrl+A. A régi Shift+F2 / F3 is megy.
**Enter és Részletnézet** (Studio 0.33.1): operandus-szerkesztésnél az Enter rögzít és a hálózat következő üres kötelező operandusára (`op-missing`) lép (üres mezőn csak bezár); a projektfa alatti Részletnézetből (`detailView`, `#detail`: PLC-változók vagy egy adatblokk) a változók az operandus helyére húzhatók. Teszt: `tests/ui_ladder.py`, `core.test.js` (véletlen ágműveletek).
**Közös oszlopok, előnézet a létrán belül** (Studio 0.34.0 – a felhasználó kérésére, 2027-01-02): minden elem `CELL` (120) széles, a doboz ennek többszöröse, az ágak nem tolnak el semmit: a függőlegesek `VX`-re az oszlophatártól, a rajzjelek közti üres sávban futnak
(`wireEnds`). **Új elemnél is `cells()` adja a szélességet**, különben szétcsúsznak az oszlopok; megfigyeléskor az 1/0 jel a vonal alatt van, ezért nem szélesít. Húzáskor a `showGhost` a hálózat másolatát rajzolja ki a beszúrt elemmel (`placeNew`, `placeMove`); az eredeti rajz átlátszóan
a helyén marad, a célpontokat az adja, így az előnézet nem ugrál. Beszúrási pont: a vonalra mutatva jelenik meg (`onWireHover`), kattintással kijelölhető (zöld marad), az utasításra kattintás oda teszi. Kijelölés nélkül az elem a kiválasztott hálózat **végére** kerül (érintkező is; csak a JMP, RET és társai elé).
Studio 0.34.1: a doboz előtti hely (`OPL`) csak akkora, amekkora a lábak feliratának kell; a láb elé kötött logika az előző elemek alatt fut (`room`), a kijelölés mezője (`selBox`) a dobozt és feliratait fogja körül.

### Az alapkészlet többi létra-utasítása (Studio 0.5.8, fw 0.4.0 – a felhasználó kérésére, 2026-12-14, a V20 alapkészlete szerint)
Új dobozok (`BOX`, id 90–141): **EXP, LN, SIN, COS, TAN, ASIN, ACOS, ATAN, FRAC** (Real, nem véges eredménynél ENO 0), **EXPT**
(`dt2` = kitevő típusa, `dt2sep: ' ** '`), **CALCULATE** (`el.expr`, `parseCalc` → RPN; operandusok: OUT, IN1..INn, a képlet
állandói; az operandusok után u8 hossz + kódok: < 0x40 operandus-sorszám, 0x80.. `CALC_OPS`/`CALC_FUNCS`; egész típusnál
műveletenként túlcsordulás-ellenőrzés → ENO 0), **OK / NOT_OK** (inline, egy lábú összehasonlító: véges-e a Real),
**SWAP**, **MOVE_BLK / UMOVE_BLK / FILL_BLK / UFILL_BLK** (`blk`: tömb helyett a megadott címtől folytonos terület, COUNT elem;
memmove; kilógó terület → nem másol, ENO 0), **SEL, MUX, DEMUX** (ELSE opcionális), **DECO, ENCO**, **RE_TRIGR** (VM `onRetrig`
→ a ciklusidő-felügyelet onnan számol: firmware `wdStartUs`, szimulátor `wd0`), **STP** (`vm.stopReq` → a ciklus végén STOP,
firmware: `goStop` + autorun ki, napló `DE_STATE` b = 1), **JMP_LIST / SWITCH** (`jump`: a meglévő opkódokra fordul –
célonként `DUP, CMP, JMP, DROP` –, ezekhez nem kell új firmware; a DEST lábak típusa `Label`, a rajz címkeként írja ki).
**Változó lábszám** (`varPins`: CALCULATE, MUX, DEMUX, JMP_LIST, SWITCH): a lábak száma `el.n`, a SWITCH összehasonlításai
`el.cmps` (`SWITCH_CMPS`); a kibontott definíciót mindenhol a `boxDefOf(el)` adja (gyorsítótárazva) – `T.BOX[el.k]` helyett
ezt kell használni, ha a lábak kellenek. Láb-felirat: `pin.label` (SWITCH: `==`, `>=` …).
**Időzítő-tekercsek** `-(TP)- -(TON)- -(TOF)- -(TONR)-` (`COILS[k].timer`, `el.inst` = példány, `el.pt` = idő): `DUP, BOX időzítő,
DROP` – az RLO továbbmegy; **-(RT)-** (`timerRef`, belső `RT` doboz, id 132) nullázza a példányt. **Példány-tagok** (csak
olvasható, `instMember`): `"Példány".Q / .ET / .IN` (időzítő), `.CV / .Q / .QU / .QD / .CU / .CD` (számláló – a QU/QD jelzőbitet
fw 0.4.0-tól a VM is tárolja: [4] bit2/bit3), `.Q / .CLK` (R_TRIG/F_TRIG); FB-ben `#Példány.Q` is. A példányokat a fordító
előre lefoglalja (`preallocInstances`), így a hivatkozás a doboz előtt is állhat; a UI a `ifaces[b].insts`-ből oldja fel.
`minFirmware` = 0.4.0, ha új doboz-id (≥ 90) vagy számláló Q/QU/QD tag szerepel; a firmware dobozonként legfeljebb 32 operandust
fogad (`MAX_BOX_OPS`, a dekódolás a nem beágyazott `runBox`-ban, hogy ne a rekurzív `execBlock` keretét növelje). A NaN-t
mindkét VM 0x7FC00000 bitmintával írja (`wrReal`). Nincs: RUNTIME (nincs LReal), GET_ERROR, -(PT)- (a példány nem tárolja a PT-t).
Teszt: `core.test.js`, `cross_check.js` (az új utasítások véletlen programokban is), `firmware_protocol.test.js`, `tests/ui_instr.py`.

### Bővíthető be- és kimenetek (Studio 0.7.0, fw 0.5.1 – a felhasználó kérésére, 2026-12-16; TIA „Insert input / Insert output”)
A `varPins` most az **ADD, MUL, MIN, MAX, AND, OR, XOR** (IN1..INn, 2–16) és a **MOVE** (OUT1..OUTn, 1–16; OUT2-től üresen is
maradhat) dobozra is vonatkozik; a `varPins.seq` adja a lábsorozatokat (`[előtag, kezdőszám]`, SWITCH-nél IN + DEST), `unit` a
felirathoz. Mag: `varPinIndex`, `insertVarPin(el, at)`, `removeVarPin(el, at)` – a lábak operandusai, a `pinNets`, a SWITCH `cmps`
és a CALCULATE képletének `INk` hivatkozásai is átszámozódnak. VM (JS és C++ azonosan): balról jobbra, lépésenként ugyanaz a
művelet, mint két bemenetnél (egész túlcsordulás lépésenként körbefordul, ENO 0); a Real MIN/MAX mindkét VM-ben `a < b ? a : b`.
`minFirmware` 0.5.1, ha bármelyik ilyen doboz az alapnál több lábat használ (`FW051_EXPAND`); a régi kétbemenetes kép változatlan.
Szerkesztő: sárga ✱ jel az utolsó bővíthető láb alatt (`data-addpin`, LAD és FBD), jobb klikk a lábon: beszúrás alá/fölé, törlés
(`pinMenuItems`); utasításcserénél (ADD → MUL) a lábszám marad. **SR/RS és más Bool bemenet** (TIA-ban rögzített lábszám): jobb klikk
a lábon → „VAGY-/ÉS-feltétel hozzáadása” (`addPinCondition`, a láb elé kötött logika: párhuzamos ág / soros érintkező). **FBD ÉS/VAGY
kapu** bővítése (`addGateInput`): ÉS = új érintkező sorba (`addAfter`), VAGY = új ág. Teszt: `core.test.js`, `cross_check.js`
(XADD/XAND/XMOVE), `tests/ui_expand.py`.

### Tömbök (Studio 0.5.9, fw 0.4.1 – a felhasználó kérésére, 2026-12-14)
Egydimenziós tömb: típusszöveg `Array[alsó..felső] of Elemtípus` (`parseVarType` → `{ type: elem, arr: { lo, hi, n } }`, -32768..32767,
legfeljebb `ARRAY_MAX` = 4096 elem, elem: Bool…Time). Globális és példány-DB-ben, FB Static-ban és Temp-ben (OB/FC Temp is);
paraméterként (Input/Output/InOut) még nem. Elrendezés (`layoutVars`): páros címen kezdődik, Bool-tömb bitenként, utána páros
címre igazít. Kezdő-/alapérték elemenként `;`-vel (nem Real-nél `,` is), a hiányzók 0. Operandus (`parseOperand` = indexelő
burok a `parseOperandRaw` körül): `"DB".A[3]` / `#A[3]` → az elem statikus címe (új firmware nem kell; `elemOf`, `index`);
`"DB".A[#i]` / `["Idx"]` / `[%MW10]` → `dyn: true`, `index` = egész típusú operandus (beágyazott tömbindex nincs); index nélküli
tömb: hiba. **OP_IDX** (0x71): `rés u8, terület u8, eltolás u16, bit u8, lépés (bit) u8, lo i16, hi i16, index (5 bájt)` – az
utasítás előtt (`prepIdx`: érintkező, tekercs, SET_BF, doboz, CALL-kötések), utasításonként legfeljebb 4 rés (`IDX_SLOTS`);
az operandus területe 9+rés, a VM a `decOp`/`dec`-ben a résből oldja fel (`lim` = hátralévő elemek). A CALL a réseket menti/
visszaállítja (a C++ a kimeneti kötéseket a hívás után dekódolja). **Tartományon kívüli index** (S7-1200-szerűen): a CPU RUN-ban
marad; a résnek nincs címe (olvasás 0, írás elmarad), a közvetlenül következő doboz nem hajtódik végre (RLO/ENO 0 – `idxPrev`),
`vm.idxErrs` + `idxLast`; firmware-napló `DE_ARRAY` (14, első + legfeljebb 10 s-onként: b = lo, c = index, d = hi<<16 | darab),
szimulátor: figyelmeztetés a naplóba + egyszer felugró üzenet. **MOVE_BLK / FILL_BLK** tömbelemmel (TIA-szerű): az elemtípus = a
doboz típusa; állandó index + állandó COUNT → fordításkor ellenőrzött, különben `forceIdx` és a VM a `lim`-mel (kilógna → nem
másol, ENO 0). HMI-hoz csak állandó indexű elem köthető. UI (Studio 0.5.10, a felhasználó kérésére): `typeSelect` – az „Array (tömb)”
választásakor kis lenyíló ablak (`arrayPopover`: elemtípus, alsó/felső határ, élő ellenőrzés, Enter/Esc), kész tömbnél a
típusgomb (`button.arr-type`) nyitja újra; a tömbsor ▸-tel lenyitható (`S.arrOpen`, `arrElemRows`, legfeljebb 256 sor):
elemenként név (`A[i]`), eltolás, kezdő-/alapérték (`setArrayValue`/`splitArrayValues` – a tárolt szöveg továbbra is `;`-s
lista) és megfigyelt érték (`data-ai`); a fő sorban összefoglaló (`arrSummary`) + elemlista (`arrayValueText`). DB, példány-DB
(csak olvasható) és FB-interfész (Static alapérték, Temp). Operandus-ajánló `X[lo]`-t ad, átnevezés a tömbindexekben is. `minFirmware` 0.4.1, ha OP_IDX van. Teszt: `core.test.js`, `cross_check.js` (DB/Static/Temp-tömbök,
változó index, határ, hibás index), `firmware_protocol.test.js`, `tests/ui_arrays.py`.

### Új elemi típusok (Studio 0.12.0, fw 0.10.0 – a felhasználó kérésére, 2026-12-19, a V20 eltéréslista 1. pontja)
**SInt, USInt, UInt, UDInt, LReal** (VM-típuskód 9..13) és **Char, Date, Time_Of_Day** (csak a front-endben: `T.CHAR/DATE/TOD`
16..18, a VM-nek `VM_TYPE`/`vmT` → USInt / UInt / UDInt; 14–15 fenntartva, pl. String). Date = napok 1990-01-01 óta, TOD = ms éjfél óta
(mint az iparban). Típusos állandók (`parseTypedLiteral`): `SINT#…`, `USINT#`, `UINT#`, `UDINT#`, `LREAL#`, `REAL#`, `CHAR#'A'` / `'A'` /
`'$41'`, `D#2026-12-19` / `DATE#`, `TOD#12:30:15.250` / `TIME_OF_DAY#`; int32 fölötti egész = UDInt. **LReal**: 8 bájt, big-endian double,
a NaN mindkét VM-ben 0x7FF8000000000000; LReal állandó nem fér az 5 bájtos operandusba → **állandókészlet** a D-terület végén
(`st.kbase` = a DB-k után 8-ra igazítva, `st.kpool`; a dInit ezzel bővül). PLC-változóként `%MD` címen 8 bájtot foglal (`buildSymbols`).
LReal-lel: aritmetika, CMP, MIN/MAX/LIMIT, MOVE (+ blokk), CONV, SQR/SQRT, ABS/NEG, ROUND/TRUNC/CEIL/FLOOR – transzcendens függvény és
CALCULATE nincs (a platformok közti bitazonosság nem garantálható). Egész MUL 32 biten `Math.imul`/`wrapT`, UDInt-számláló `>>> 0`.
`minFirmware` 0.10.0, ha új VM-típus szerepel (`e.fw0100`). A HMI (webes és panel) az új típusokat még nem köti (fordítási hiba, tipp:
MOVE/CONV segédváltozóba). P#-mutatóban is (`PTR_UNITS`). Teszt: `core.test.js`, `cross_check.js` (mindig jelen lévő „Nt” DB, NT dobozok).

### Struct, PLC-adattípus (UDT), DTL, String (Studio 0.13.0, fw 0.11.0 – a felhasználó kérésére, 2026-12-19, a V20 eltéréslista 1. pontja)
**Struktúra**: `T.STRUCT` (20, csak front-end). `parseVarType(s, members)` → `{ type: STRUCT, st: { key, name, size, members[{ name, off, bit,
type, arr, st, sd, def }] } }`; forrás: inline `Struct` (tagok a változó `members`-ében), **UDT** `"Név"` (`plc.types [{ id, name, comment,
members }]`, `normalizeProject` alap `[]`), beépített **DTL** (12 bájt: YEAR UInt, MONTH…SECOND USInt, NANOSECOND UDInt – `DTL_MEMBERS`).
A típusjegyzéket a `useTypes(plc)` állítja (modulszintű, `stCache` törlődik) – fordítás és rajzolás előtt hívni kell. `checkTypes` (UDT-hibák,
`where: 'udt'`, `udtId`; rekurzió, ismeretlen típus). Elrendezés S7 „standard” (páros igazítás). Operandus-útvonal `"DB".M.a`, `#S[i].b`,
`"DB".T[#i].x` (`parseOperand`: `.tag` és `[index]` lánc, dinamikus indexnél `dynOff`; struktúratömb változó indexe ≤ 31 bájtos elemig).
Kezdőérték tagonként a `v.starts[útvonal]`-ban. Egész struktúra MOVE-ja → MOVE_BLK Byte (`compileStructMove`, azonos típus kell). PLC-változó
nem lehet struktúra; FB/FC-paraméter még nem (csak Static/Temp, DB). UI: típusválasztóban DTL, Struct, „PLC-adattípusok” csoport;
▸ lenyitás (`structRows`, `data-tw`), tag hozzáadása (`data-stadd`); projektfa „PLC-adattípusok” mappa (`addUdt`, `renameUdt` → a hivatkozások
átírása, `deleteUdt` a használókat listázza), szerkesztő `udt:<id>` fül (`renderUdtEditor`).
**String**: `String[n]` (1..254, alap 254), VM-típus 14; elrendezés max + akt. hossz + karakterek, méret `(n+3)&~1` (`stringDesc`, `sd`);
a fejlécet a dInit írja (`initString`). Csak DB-ben és Static-ban (PLC-változó, Temp, paraméter nem). Állandó: `'szöveg'` (`$'`, `$$`, `$41`)
→ az állandókészletbe (`strConst`, `kAlloc` – a LReal mellett). Dobozok 146–156: **S_MOVE, LEN, CONCAT, LEFT, RIGHT, MID, FIND, DELETE,
INSERT, REPLACE, S_CONV** (S_CONV a nyers dt/dt2-t kapja, Char = 16 marad; számformátum mindkét VM-ben azonos), CMP_* String-re is.
Csonkolás a cél max. hosszára, hibás pozíció/hossz → ENO 0. VM: `sRef/sRead/sWrite`, `strBox` (C++: noinline, verem-pufferek).
`minFirmware` 0.11.0 (`st.fw0110`). Keresztellenőrzés: a „Nt” DB struktúrái és szövegei (`ntBox`). Teszt: `core.test.js`, `cross_check.js`,
`tests/ui_struct.py`.

### Dátum és idő, PLC-óra (Studio 0.14.0, fw 0.12.0 – a felhasználó kérésére, 2026-12-19, a V20 eltéréslista 5. pontja)
Dobozok 157–166 (`b.tm`, „Dátum és idő” csoport): **T_CONV** (Time ↔ DInt/Int/UDInt, Date/TOD ↔ egész, DTL → Date/TOD, Date → DTL – `tConvOk`),
**T_ADD / T_SUB** (Time ± Time, TOD ± Time körbefordulva, DTL ± Time), **T_DIFF** (DTL/Date/TOD → Time, túlcsordulás → ENO 0), **T_COMBINE**
(Date + TOD → DTL), **RD_SYS_T / RD_LOC_T** (RET_VAL, OUT DTL), **WR_SYS_T / WR_LOC_T** (DST láb; hibás DTL → RET_VAL 16#8081..8087, ENO 0),
**TIME_TCK**; CMP_* DTL-re is (a hét napja nem számít). DTL-láb: `pin.t 'DTL'` / dt 'DTL' → `dtlOperand` (DTL típusú struktúra címe BYTE-
operandusként, vagy `DTL#2026-12-19-12:30:00[.ns]` állandó az állandókészletben); a dt-bájt DTL-nél 20 (`DTL_T`), a tm-dobozok nyers dt-t
kapnak (Date 17, TOD 18 – `keepT`). Számolás csak egész műveletekkel: napok 1970 óta + ms (`daysFromCivil`/`civilFromDays`, `dtlDecode`/
`dtlEncode`, DTL év 1970..2262), JS és C++ (`tm::`) bitre azonos. **VM-óra**: UTC = `clkUtc + (now − clkAt)` (u32-különbség), alap
2012-01-01 (`CLOCK_DEFAULT_UTC`), `setClock(utc, now)`, WR_* után `clkWritten`. **Időzóna** `device.clock = { off, dst, dstOff, start, end
[hónap, hét 1..5 (5 = utolsó), nap 1 = vasárnap, óra, perc], ntp, ntpServers[], ntpIntervalS }` (`clockCfgOf`, `checkClockCfg`, alap UTC+1 +
EU-szabály, `TZ_DEFAULT`); a kezdet helyi téli, a vég helyi nyári időben (`tzIsDst`, `tzLocal`). **'TMZ1'** függelék az IPC1 után (38 bájt:
off i16, dstOff i16, jelzők bit0 nyári idő bit1 NTP, kezdet[5], vég[5], NTP-db, időköz u16, 4×ip) – csak ha óra-utasítás van vagy a beállítás
nem alap; `minFirmware` 0.12.0 (`st.fw0120`). **Firmware**: `clockInit` (a rendszeróra szoftveres újraindulás után megmarad, ≥ 2020 → érvényes),
`clockPoll` a loop elején (WR_* → `settimeofday`, NTP-szinkron → VM), forrás `clkSrc` (0 nincs, 1 Studio, 2 NTP, 3 program, 4 megmaradt);
NTP: `ntpPoll` a hálózati taszkban, csak WiFi-állomáson (`configTime`, ≥ 15 s), PC-s szimulációban nincs és a gép óráját nem állítjuk (`simUtc`).
**`C_TIME`** (0x56): üresen olvas (állapot, UTC u64, helyi u64, forrás, NTP, eltolás i16, nyári idő, NTP kora), 8 bájttal (UTC ms LE) beállít;
mérnöki fehérlistán (1). `link.timeGet/timeSet`. UI: Eszközkonfiguráció „Pontos idő” kártya (`clockSection`, `#clock-card`, `data-clk`;
időzóna-választáskor a nyári idő szabálya is beáll – `tzRules`), PLC → „Idő beállítása (online)…” (`timeDialog`: a CPU helyi/UTC ideje, a
számítógép idejének átvétele vagy kézi helyi idő; szimulátorban is). A szimulátor VM-je az első letöltéskor a PC idejét kapja, utána megtartja.
Nincs még: RTM (üzemóra-számláló), SET_TIMEZONE utasítás, LTime/LDT. Teszt: `core.test.js`, `cross_check.js` (véletlen időzóna, DTL-ek),
`firmware_protocol.test.js` (C_TIME), `tests/ui_clock.py`.

### Megszakítás-OB-k (Studio 0.15.0, fw 0.13.0 – a felhasználó kérésére, 2026-12-19, a V20 eltéréslista 3. pontja)
`OB_KINDS` (core.js): főciklus 1, indítás 100, **késleltetett** 20–23 (prio 3, kód 2), **ciklikus** 30–38 (prio 8, kód 1), **hardveres** 40–47
(prio 18, kód 3), **időhiba** 80 (prio 22, kód 4) – a fajtát a szám adja (`obKindOf`). OB-tulajdonság: `b.cyclic = { cycleMs 1..60000, phaseMs <
cycleMs }` (`obCycleOf`), `b.prio` 2..24 (`obPrioOf`, OB80: 22 rögzített). Interfész: `IFACE_SECTIONS.OB = ['Input','Temp']`, az Input az
**indítási adatok** rögzített elrendezéssel (`OB_START_INFO`/`obStartInfo`: ciklikus Initial_Call, Event_Count; késleltetett Sign; hardveres
LADDR, USI, IChannel, EventType; időhiba fault_id, csg_OBnr, csg_prio) – a VM a keret elejére írja (big-endian); az L-verem = főág + megszakítás.
**Hardveres esemény**: DI lábon `pin.hwRise` / `pin.hwFall` = OB-szám (`hwEventsOf`, esemény-azonosító 1..N a sorrendben; nem létező OB → hiba).
**'IRQ1'** függelék a TMZ1 után (`n, n × 12: blokk u16, fajta, ob u16, prio, ciklus u32 ms, fázis u16; m, m × 8: esemény, bájt, bit, él, gpio,
inv|szűrő<<4, ob u16 / 0xFFFF`); `minFirmware` 0.13.0 (`st.fw0130`). Dobozok 167–175 („Megszakítások”): **SRT_DINT, CAN_DINT, QRY_DINT,
SET_CINT, QRY_CINT, ATTACH, DETACH, DIS_AIRT, EN_AIRT** (OB_NR-en az OB neve is állhat → Int állandó; RET_VAL 8090/8091/8092/80A0/1).
**VM** (JS és C++ bitre azonos): `irqInit` (prioritás szerint csökkenő, azonosnál kisebb OB-szám elöl), `irqStart` (első ciklus), `irqPoll`
(ciklikus: elmaradt indítások → Event_Count; késleltetett: lejárat; hardveres: a folyamattükör éle, ha `hwImageEdges`), `hwEvent(id)`,
`timeError(ob, prio)`, `irqService` → `runIrq` (a teljes VM-állapot mentése, L-keret a `lTop`-tól), `irqIdle(now)` (ciklusok között),
`irqHook` – a gazda órája: az `execBlock` 64 lépésenként hívja, így a megszakítás ciklus közben is lefut. A DIS_AIRT/EN_AIRT a futó OB végéig
késleltet. **Firmware**: `vm.irqHook = irqHookFw` (a `hwPoll` a lábakat a bemeneti szűrővel közösen mintavételezi – `sampleDi` –, `hwImageEdges =
false`, a már fennálló szint nem esemény – `hwMap` a `loadImage`-ben), rögzített ciklusidőnél a várakozásban `hwPoll` + `vm.irqIdle`; ciklusidő-
túllépésnél OB80-nal RUN marad (a kétszeres max. ciklusidőig; napló `DE_LONGCYC` a = 2), nélküle STOP. **Szimulátor** (ui.js `simRun`): hook =
`performance.now()`, várakozásban `irqIdle`, időhiba ugyanígy. **UI**: „Új blokk” → Szervezőblokk → Fajta (`#ob-kind`, első szabad szám,
ciklikusnál `#ob-cycle-new`), átszámozás csak a fajta tartományán belül; a blokk fejléce alatt `#ob-props` (ciklusidő, fáziseltolás, prioritás,
hozzárendelt események); interfész Input = indítási adatok csak olvashatóan (`tr[data-obinfo]`); Eszközkonfiguráció DI-sor „Megszakítás” oszlop
(`select[data-hw=hwRise|hwFall]`, „+ új hardveres OB…”). Teszt: `core.test.js`, `cross_check.js` (OB30/20/40 + dobozok, `H` sor = a gazda órája
a vm_host-ban), `firmware_protocol.test.js` (OB30, OB40 GPIO-impulzusra, OB80), `tests/ui_irq.py`.

### TIA-szerű példányok: Hívási beállítások, multipéldány, -(PT)- (Studio 0.16.0, fw 0.14.0 – a felhasználó kérésére, 2026-12-20, a V20 eltéréslista 2. pontja)
**Rendszer-példánytípusok** (`SYS_INST_NAMES`, `sysInstSt`): IEC_TIMER, TP_TIME/TON_TIME/TOF_TIME/TONR_TIME (20 bájt: ET@0, IN@12.0, Q@12.1,
**PT@16** – új), IEC_SCOUNTER…IEC_UDCOUNTER (8 bájt: CU/CD/QU/QD@4.x, CV jobbra igazítva), R_TRIG/F_TRIG (4 bájt: CLK, Q); `sysInstTypeFor(k, dt)`,
`sysInstFits`. Példány-DB: `{ type: 'DB', instanceOf: 'IEC_TIMER' }` (a változói a típus tagjai); FB Static változó típusa lehet rendszer-példánytípus
vagy `"FB"` (**multipéldány**, `fbInstSt`: az FB DI-elrendezése; a `compileProject` előzetes menete az FB-ket függőségi sorrendben fordítja, hogy a méret
– a rejtett időzítőkkel – ismert legyen; körkörös multipéldány hiba). Globális DB-ben FB-típusú változó és példánytömb (még) nem lehet.
**Bájtkód**: dobozpéldány `inst` = `0x4000 | cím` → abszolút D-cím (látható példány-DB vagy DB-tag), `0x8000 | eltolás` DI-relatív (FB Static),
egyébként a régi rejtett X-terület; időzítőnél `dt2` bit0 = a VM a PT-t a példány +16-ra írja. CALL `inst` `0x8000 | eltolás` = a hívó példány-DB-jéhez
relatív (multipéldány). **-(PT)- tekercs** (`COILS.PT`): `DUP, MOVE Time → példány+16, DROP` – csak látható példánnyal (rejtettnél hiba). A fordító
(`visibleInstance`) a DB nevét, a `#Static`-ot és a `"DB".tag`-et fogadja el; a régi, DB nélküli név rejtett példány marad (a régi projektek
változatlanok, firmware-csere nélkül futnak). `minFirmware` 0.14.0, ha látható példány vagy multipéldány van (`st.fw0140`). JS és C++ VM bitre azonos.
**UI**: időzítő/számláló/él beszúrásakor **„Hívási beállítások”** ablak (`callOptions`: `#co-single` / `#co-multi` – FB-ben az alap, OB/FC-ben tiltva –,
`#co-name` IEC_Timer_0_DB / R_TRIG_DB, `#co-num` + `#co-auto`, `#co-mname` IEC_Timer_0_Instance; Mégse = nem kerül be; `S.callOpts = false` kikapcsolja);
beillesztés, másolás és utasításcsere ablak nélkül hoz létre példányt (`prepareNew` → `applySysInst`); a számláló típusváltásakor a példány típusa
követi (`syncSysInstType`). FB hívása FB-ben: `chooseInstance` `#ci-sel` `__multi` (Static `"FB"` típussal, `#FB_Instance`). Projektfa: Programblokkok →
**Rendszerblokkok → Programerőforrások** (`isSysDb`); a rendszer-példány-DB nézete (`renderSysDbEditor`, `tr[data-sysm]`, `#sysdb-users`) csak olvasható;
FB Static típusválasztójában a rendszer-példánytípusok és a többi FB; „Új blokk” → DB → „Példány-DB: IEC_TIMER…”. Az új PLC (`createPlc`) üres; a
`createProject` sablon régi rejtett TON-ja szándékosan maradt (a tesztek erre épülnek). Még nincs: példány InOut-paraméterként, példánytömb, GET/PUT
látható DB-je, régi rejtett példányok átalakítása. Teszt: `core.test.js`, `cross_check.js` (látható DB-k, Static időzítő, FB az FB-ben, -(PT)-),
`tests/ui_inst.py`.

### Szimulált CPU: Táltos SIM (Studio 0.18.0, Gyár 0.7.0 – a felhasználó kérésére, 2026-12-23: „fiktív szimulált PLC … sok ki és bemenetes dolgot”)
Katalógustétel és lapprofil: `taltos-sim` (`SIM_CPU`, `virtual: true`; `isVirtual(dev)`), csak szimulátorban fut, valódi PLC-re nem tölthető
(`simOnly()` a ui.js-ben). I/O: **modulsor** `device.modules = [{ id, t, at }]` (`SIM_MODULES`: DI16, DI32, DQ16, DQ32, AI8; `at` = kezdőbájt), alap 64 DI / 64 DQ,
legfeljebb 512 / 512 (a 64 bájtos I/Q-terület – a Gyár-kapcsolat is ennyit visz át). A `device.pins`-t a `syncRack` állítja elő (`{ addr, kind, mod, ch, comment,
hwRise, hwFall }`, **nincs `gpio`** – új kód, ami a lábakat járja be, ezt vegye figyelembe). `addModule`, `growRack` (a megadott címekig bővít),
`rackProblems` (ütközés, kilógás; a hiba `mod` mezővel), `setCpu(plc, típus, címek)` = CPU-váltás. A programképbe nem kerülnek lábak; a képméret-korlát 65535 bájt
(`maxImageOf`), a nyomkövetés 16384 elem. Firmware-csere nincs. UI: `rackSection` (`#rack-card`), a bemenetpanel modulonként csoportosít (`details.io-mod`).
**Gyár**: `scene.cpu` ('auto' | katalóguskulcs; `pickCpu`, `withCpu`, `CPUS`, `#sc-cpu`); ha a gép használ olyan címet, amely a PLC-n nincs, `growHint` →
`#plc-grow`: élő kapcsolaton a `grow` üzenet (a Studio megerősítést kér: `growCpu`), beépített PLC-nél `setCpu`. A Gyakorlófalon a `plc` elem `cpu` paramétere
`sim32` / `sim64` (`PLC_IO`, `PLC_PORTS`, `PLC_CPU`). Példa: „Nyolcsoros válogatóüzem”. Teszt: `core.test.js`, `factory.test.js`, `gyakorlofal.test.js`,
`tests/ui_simcpu.py`, `tests/ui_gyarlink.py`.

### Szimulációs eszközök, Ethernet a Táltos SIM-en, switch (Studio 0.21.0 – a felhasználó kérésére, 2026-12-24)
A `taltos-sim` katalógustételen `eth: true`: az ETH-port köthető, új SIM PLC-n ez az alap (valódi lapon: lásd „Vezetékes Ethernet: W5500”). **Terepi eszköz Etherneten**: `mbdev.conn` 'rtu' | 'eth' + `ip`, ha a leíró engedi (`iface.tcp`, `iface.ip`); a fordító
az 'MBT1' függelékbe teszi név nélküli partnerként (host ''), eszközönként egy állapotbájttal (`fieldStatusCount`), firmware-csere nincs; `mbtLimits`: szimulált CPU-n 16 partner / 64 tétel, valódin 4 / 16. **Szimulációs eszközök** (`SIM_DEVS`, `BUILTIN_TDD`-ben `sim`): SIM-F, SIM-P, SIM-V, 0.31.0-tól SIM-IO (távoli I/O);
a szimulátorban a `simDevTick` futtatja (táp és EN jel a tulajdonságoknál kapcsolható), a `simComm` `devs`-e szolgálja ki; ha a Táltos Gyár hajtja az állapotbájtját (`gyarDrives`), a Studio a sajátját elengedi. **Switch**: `sol.devices` `{ type: 'netsw', model 'sw5'|'sw8'|'sw16', subnet }`
(`SWITCH_MODELS`, `switchProblem`: 3 vezetékes eszköztől kell, portszám-ellenőrzés – figyelmeztetés). Teszt: `core.test.js`, `tests/ui_simdev.py`.

### A Studio két tere: Gyakorlótér és PLC-tér (Studio 0.22.0 – a felhasználó kérésére, 2026-12-25; szándékos eltérés a TIA-tól)
Induláskor térválasztó (`renderChooser`, `#space-sim` / `#space-plc`), utána a tér saját kezdőlapja; a tér a projektfájlban `sol.space` ('sim' | 'plc', `SPACES`), a UI-ban `practice()`.
**Gyakorlótér**: minden csak szimulátorban fut (nincs célrendszer-váltó, USB/WiFi-kapcsolat, firmware, panel- és IO-N-feltöltés; `simOnly()` jelez), a katalógusban a Táltos SIM, a
szimulációs terepi eszközök és a switchek is (a valódi típusok is, gyakorláshoz). **PLC-tér**: csak valódi eszközök (`cpuCatalog`, `tddCatalog` szűr); a szimulátor és a Táltos Gyár itt is használható.
Mi fiktív: `T.isFictive` / `fictiveOf(sol)` (core.js) – **új szimulált eszköz ide is kerüljön**; ha egy valódi CPU `eth: true` lesz, a switch kikerül belőle. Fiktív eszközt tartalmazó projektet a `normalizeSolution`
mindig a Gyakorlótérbe tesz (semmit nem töröl); a régi, `space` nélküli projekt az éppen választott teret kapja (`loadProject`). Átvitel: Projekt menü (`moveToSpace`) – új, mentetlen példány (`detachFile`), a PLC-térbe a SIM CPU-k
helyett valódit kell választani, a többi fiktív eszköz kimarad; visszavonható. A Gyár `growCpu` kérése a PLC-térből szintén így visz át. Automatikus mentés terenként (`AUTOSAVE`; a 0.22.0 előtti közöset a `migrateAutosave` osztja el).
A tesztekben a `loadProject` tér nélkül a PLC-térbe tölt, szimulált CPU-hoz `sol.space = 'sim'`. Teszt: `core.test.js`, `tests/ui_spaces.py`.

### Eszközök saját funkcióblokkjai: hardverazonosító, DPRD_DAT / DPWR_DAT (Studio 0.23.0, fw 0.15.0 – a felhasználó kérésére, 2026-12-25)
Az iparban a GSD/GSDML csak leírja az eszközt; a hozzá való FB gyártói könyvtárból vagy támogatási csomagból (HSP) jön, a hardverazonosítót (HW_IO) kapja meg, és
DPRD_DAT / DPWR_DAT utasítással cserél adatot. Nálunk az FB is a leíróban utazik, a használat ugyanaz. **Hardverazonosító**: `mbdev.hwId` 256-tól, a projektben egyedi (`ensureHwIds`),
rendszerállandó `"<Eszköznév>~IO"` (`hwConstsOf(sol, plc)` → `plcContext().hw` → `symCtx.hw`, a `parseOperandRaw` UInt állandóként oldja fel); típusnév `HW_IO` (UInt, `TYPE_BY_NAME` álnév – PLC-változó
típusaként a UI nem kínálja). Átnevezéskor `renameHwConst` írja át a programokat. UI: PLC-változók → „Rendszerállandók” fül (`#sysc-tab`), operandus-választó, eszköz tulajdonságai (`#nv-hwid`).
**Dobozok** 176/177 (`b.dp`, „Elosztott I/O”, `compileDp`, operandusok: LADDR, RET_VAL, RECORD kezdőcíme, hossza): RECORD = struktúra, tömb, változó vagy P# (közös `ptrArea`). RET_VAL: 0, 8090 nincs ilyen
azonosító / irány, 80B1 rövid RECORD, 80C0 még nincs adat, 80A0 / 80A1 olvasási / írási hiba; hibánál ENO 0, a RECORD olvasáskor változatlan. VM `dpBox` (JS és C++ bitre azonos).
**'HWI1'** függelék az IRQ1 után, csak ha a program használja (`n ≤ 32, n × 12: azonosító u16, I-eltolás u16, I-hossz, Q-eltolás u16, Q-hossz, állapotbájt u16, olvasási / írási állapot-maszk`); `minFirmware` 0.15.0.
**Blokkok a leíróban**: `tdd.blocks [{ name, type, title, comment, version, lang, iface, networks }]` (`checkLibBlocks` a `validateTdd`-ben; `libBlockProblem`: csak a saját # változói, más blokk hívása nélkül).
Beépítettek: `simDevBlock` (SIMF_Futes, SIMP_Parasitas, SIMV_Szellozes), `xymdBlock` (XYMD02_Homero) – létrában megírt, nyitott FB-k; **új szimulációs eszközhöz blokk is járjon**. `addLibBlock(plc, tdd, név)` a másolatot a
Programblokkok közé teszi (`b.lib = { tdd, name, version }`), utána rendes FB-hívás (`insertLibCall`; „Mégse” esetén a blokk is kikerül). UI: Utasítások → „Eszközök funkcióblokkjai” (`#cat-lib`, terenként szűrve), a blokk
fejlécén `#lib-tag`, leíró-szerkesztőben `#tdd-blocks`. A LADDR-t szándékosan nem töltjük ki magunktól (iparban sem). Bekötetlen vagy más típusú eszközre mutató LADDR: figyelmeztetés. Példa: „Klímavezérlők a saját
funkcióblokkjukkal” (`space: 'sim'` – csak a Gyakorlótérben látszik). Kézikönyv: `docs/Eszkozblokkok_kezikonyv.md`, képei: `tools/docshots_eszkozblokk.py`. Teszt: `core.test.js`, `cross_check.js` (`randDp`), `tests/ui_devblocks.py`.
**Rendszerblokkok, írásvédelem, dupla kattintás** (Studio 0.24.0 – a felhasználó kérésére, 2026-12-25; döntése: a leíró és a blokk egy fájlban maradhat, ez vállalt egyszerűsítés a TIA-hoz képest): az eszközblokkok
(`isLibBlock`: `b.lib`) és a példány-DB-ik (`isLibInst`) a fában Programblokkok → Rendszerblokkok → Eszközblokkok alatt vannak. Alapból írásvédettek (`isRo`, `activeRo`): a belépési pontok a `roStop()`-pal állnak meg,
a végső biztosíték a `mutate` – ha a nyitott írásvédett blokk tartalma változna, visszaállítja. Új szerkesztőművelet elejére `roStop()` kell. Feloldás: Projekt → Projektbeállítások… (`projectSettings`, `sol.sysEdit`, `#ps-sysedit`).
A nyelvváltás (LAD/FBD), megfigyelés, másolás írásvédetten is megy. **Dupla kattintás** egy FB/FC hívásán (`onEditorDblClick`, `openCalled`) megnyitja a blokkot, FB-nél a hívás példánya lesz a megfigyelt.

**Távoli I/O ipari menettel** (Studio 0.32.0, Gyár 0.25.0 – a felhasználó kérésére, 2026-12-30: „most ugye behúzom hálózati nézetben és bbumm meg is kapom az összes változómat … a Stúdióban is nagyon hasonló menettel kelljen beállítani mint ahogy azt a TIA-ban”; a jövőbeli saját
távoli I/O-inknak is ez a mintája; moduláris állomást nem kért). **Bekötéskor semmilyen terepi eszközhöz nem jön létre PLC-változó.** A felhasználó a tulajdonságoknál ad nevet az I/O-címnek (`ioTagIn`, `ioChannels`, `setIoTag` = felvétel, átnevezés a programban is, törlés); a cím vagy név változását a meglévő
változók követik (`fieldSnap` + `syncFieldTags`, `changeField`), újat ez sem vesz fel. Az érzékelőknél, vezérlőknél a „PLC-változók létrehozása” gomb megmaradt; a sokbites I/O-knál (`hasIoRows`) nincs. **Állomás** = a leíró `station`-nel (SIM-IO): `dev.host` / `hostAuto` (eszköznév), `dev.phys` (a szimulált hardver: MAC, a beírt név),
`dev.station` = `{ delay[16], stop[16], diag[2], miss }` (`stationOf`, `stationWdMs` = frissítési idő × `miss`, legalább 500 ms). **'STN1'** függelék a COM1 után, a lánc végén (`n, n × 54`: fajta, slave, ip, 16 bájt beállítás, név) → `header.stations`; a master (`simComm`, a Gyárban `WallSim.field`) a név alapján keresi az állomást, `stationPrep` adja át az IP-t,
a beállításokat (FC16, 256. regiszter) és a STOP-ot. Kiesett állomás bemenetei 0-k. **Valódi firmware még nem kezeli** (csak szimulátor és Gyár). Diagnosztika: `stationProblems`, `stationWatch` (napló), `.fd-st.diag`. „Eszköznév kiosztása (online)…”: `stationNameDialog`, forrása a `stationsOn` (a Gyár `stations` üzenete, anélkül a Studio saját állomásai), vissza `station` üzenet (név, villogtatás).
Gyár: `nev` paraméter, `regi` = a 0.25 előtti fájl névtelen állomása, IP szerint felel, amíg nevet nem kap; `exportWall` csak a bekötött csatornáknak ad változót, a rákötött elem nevével. Régi projekt változói és nevei megmaradnak (`stationInit`). Teszt: `core.test.js`, `mester.test.js`, `tests/ui_simdev.py`, `tests/ui_mester_studio.py`.

**Kommunikációs leírás** (Studio 0.25.0 – a felhasználó kérésére, 2026-12-25: „minden ilyen hálózati eszközhöz amit mi tervezünk egy jó kis leírást csinálunk a kommunikációjához, hogy abból saját FB-t
tudjon felépíteni, de majd kész blokkokat is csinálunk”): `docs/Eszkozkommunikacio_kezikonyv.md` (Súgó; az eszköz tulajdonságainál `#nv-komm-doc`, `DEV_DOC` a ui.js-ben = leíró-azonosító → a fejezet címében szereplő típusnév,
`openDoc(kulcs, fejezet)`). **Új saját hálózati eszközhöz ide is kerüljön fejezet**: regisztertábla, állapot- és vezérlőszó, hibaviselkedés, mintakeretek, bekötés. A `core.test.js` a leírást a kóddal veti össze (keretek CRC-je és válasza,
regiszterek, állapotbitek). Az 5. fejezet megoldása a „Fűtésvezérlő saját FB-vel” példa (`sajat-fb`) – a kettő maradjon egyforma. Képei: `tools/docshots_eszkozkomm.py`.

### Eszközpaletta és bővítők a nyers lapokon (Studio 0.26.0 – a felhasználó kérésére, 2026-12-25)
„Az eszköz palettában minden eddigi legyen benne viszont csak a c6c legyen választható meg a nyers lapok.” Katalógustétel `planned: true` (Táltos C6, S3, S3C, S3EC) = látszik, megnézhető, de nem vehető fel, és a CPU-típus
listában is tiltott; régi projektben változatlanul megmarad. `raw: true` = nyers lap (C3, C6, S3, WROOM). Az `esp32c6-supermini` kulcs **a nyers C6 lap**, a tervezett Táltos C6 kulcsa `taltos-c6` (a 0.26.0 előtti „Táltos C6” projektek nyers C6-ként
nyílnak meg, a kiosztás ugyanaz). Ha egy hardver elkészül: `planned` le, és a lábkiosztás a felhasználó kapcsolási rajza és nyákterve alapján (a kész PLC-kéit ő küldi) – az S3EC mostani `pins`-e csak előzetes.
**Bővítők** (`EXT_MODULES`, csak nyers lapon; Eszközkonfiguráció → `#ext-card`, `extSection`): `rs485` (= `device.modbus`), `eth` W5500 (`device.w5500 = { sclk, miso, mosi, cs }`), `ai` ADS1115 (4 `AIX` sor, legfeljebb 4 modul), `io` MCP23017
(16 sor a `device.pins`-ben: `{ addr, kind DI|DO, mcp: 0x20..0x27, ch: 0..15 }`, **nincs `gpio`** – `isMcp`; legfeljebb 8), `pfail`. Ajánlott lábak: `EXT_PINS` (laponként; a csoportok egymással nem ütköznek, `core.test.js` ellenőrzi), `extPlan` (lábak +
az útban lévő sorok), `addExt` / `removeExt`, `extsOf`, `busPinsOf` (a buszok lábai), `defaultPins` (alapértelmezés a bővítők megtartásával). MCP23017: a GPA7 / GPB7 az újabb adatlap szerint csak kimenet, a kiosztások (`MCP_LAYOUTS`) ehhez igazodnak.
**A firmware az MCP23017-et még nem kezeli** (`fw: false`): nem kerül a programképbe, a szimulátorban él, a kártya, a fordító és a letöltés előtti ellenőrzés jelzi. Ha elkészül a firmware-ben: programkép-függelék, `minFirmware`, `fw: true`. A W5500 fw 0.16.0-tól él, de nem minden lapon: `extFw(t, dev)` (`noFw`: C3, C6).
**A C6-ra és a C3-ra vezetékes Ethernet nem vehető fel** (Studio 0.27.1, a felhasználó döntése, 2026-12-25: „Kevés a lábuk így nem igazán működne”): `extOffered(t, dev)`; a 0.26.0–0.27.0-s projektben már felvett megmarad, a kártyán jelölve, és eltávolítható.
Van-e Ethernet: `hasEth(dev)` (katalógustétel `eth` vagy nyers lap `w5500`-zal) – ne a katalógust nézd. Switch a PLC-térben továbbra sincs (`switchProblem` ott nem jelez). Teszt: `core.test.js`, `tests/ui_ext.py`.

### Vezetékes Ethernet: W5500 (Studio 0.27.0, fw 0.16.0 – a felhasználó kérésére, 2026-12-25)
Az Arduino-ESP32 `ETH` könyvtárával, **csak ESP32-S3-on és klasszikus ESP32-n** (`TPLC_ETH` a .ino elején): a meghajtó 85–95 kB, és az 1 310 720 bájtos alkalmazás-partícióba a C6-on (105 %) és a C3-on (103 %)
nem fér be. Mért méretek fw 0.16.0-val: S3 92,8 %, WROOM 96,8 %, C6 97,8 % és C3 96,1 % (Ethernet nélkül) – **a WROOM-on és a C6-on kevés a tartalék**. A C6-ra és a C3-ra a felhasználó döntése szerint nem is kell.
**'ETH1'** függelék a HWI1 után, a lánc végén (9 bájt: jelzők bit0 = a TáltosNet-interfész az Ethernet-porton él, `netIf.medium`; SCLK MISO MOSI CS), `ethTrailer`; csak ha `ethOnDevice(dev)` = van lábkiosztás (`ethPinsOf`: nyers lapon `device.w5500`, kész CPU-n a katalógustétel
`ethPins`-e) és a lap firmware-e kezeli. **Az S3EC-nek a végleges kapcsolási rajz után `ethPins` kell**, addig figyelmeztetést ad. `minFirmware` 0.16.0. Firmware: `/eth.cfg` ('ETD1', letöltéskor íródik; program nélkül és MRES után is megmarad, a modul nélküli program kikapcsolja), `ethPinsOk`,
`ethApply`/`ethPoll` a hálózati taszkban: nincs INT láb (5 ms-os lekérdezés), RST az EN-ről, 10 MHz SPI (S3: SPI2, WROOM: SPI3/VSPI); ha a modul nem válaszol, 10 s-onként újra. A projekt IP-címe egyszerre egy porté: `ethPrimary()` = az Etherneté, ilyenkor a WiFi DHCP-t használ, különben
fordítva; elsődlegesként az Ethernet az alapértelmezett útvonal. A `netUp()` az Ethernetet is nézi, így webszerver, HMI, mérnöki hozzáférés, OTA, Modbus TCP, panel, PUT/GET, NTP kikapcsolt WiFi mellett is megy; a hozzáférési szabályok ugyanazok, mint WiFin.
`C_NET_INFO` 168 bájt: @148 állapot (0 nincs beállítva, 1 indul, 2 a modul nem válaszol, 3 nincs kábel, 4 nincs IP, 5 kapcsolódva, 255 a lap nem tudja), @149 elsődleges, @150 ip, @154 MAC, @160 Mbit/s, @161 duplex; `link.netInfo().eth`, `ethStatusText`. Napló: `DE_ETH` (16). PC-s teszt: `TPLC_SIM_ETH=1`.
Studio: Eszközkonfiguráció → TáltosNet-interfész „Port” (`data-nif="medium"`), Online kapcsolat → Interfész: Ethernet (`S.netVia`, `viaW()`/`viaN()`), élő állapot a „Hálózati és biztonsági beállítások” ablakban (`#net-ethstate`) és a Diagnosztikában. **Valódi W5500-zal még nem próbált.**
Szintaxis: `-DCONFIG_IDF_TARGET_ESP32S3` a mock_arduino-val. Teszt: `core.test.js`, `firmware_protocol.test.js`, `tests/ui_ext.py`, `tests/ui_netconn.py`.

### Színes projektfa-ikonok (Studio 0.16.1 – a felhasználó kérésére, 2026-12-20)
A projektfa saját, kétszínű ikonkészletet kap (`TI` a ui.js-ben, `tiSvg`, osztály `tic`; rögzített színek, világos és sötét módban is
olvashatók): projekt, mappa (nyitva `folderOpen` – a `treeItem` cseréli), „Új …” zöld plusz, PLC, eszközkonfiguráció, diagnosztika, online,
változótábla, PLC-adattípus (`udt`), megfigyelőtábla, programinformáció (`info`), HMI, képernyő, futtatás, terepi eszköz, eszközleíró (`tdd`).
Blokkok (`blockIcon`, az „Új blokk” ablakban is): OB lila, FB kék, FC zöld, DB borostyán (`TI.blkColor`), a példány-DB szaggatott keretes.
Az eszköztár és a menük ikonjai (`IC`) változatlanul egyszínűek. Saját rajz – idegen ikon nem kerülhet ide.

### Firmware-méret (fw 0.13.0, 2026-12-20)
A C6 alkalmazás-partíciója (alap séma, OTA miatt app0/app1) 1 310 720 bájt; a 0.13.0 ezt 400 bájttal túllépte. Ezért a
`firmware/TaltosPLC_Runtime/build_opt.h` (az Arduino-ESP32 ezt minden fordítási parancs végére teszi, a `cpp_flags` `-fexceptions`-e
UTÁN) `-fno-exceptions -fno-asynchronous-unwind-tables -fno-unwind-tables` – a kód nem használ kivételt, az `.eh_frame` kb. 37 kB-tal
kisebb (C6: 97 %). A sikertelen `new` ugyanúgy leállást okoz, mint előtte. Helyi méretmérés: arduino-cli + a `package_esp32_index.json`
a raw.githubusercontent.com-ról (gh-pages ág), a sketch `fw.cpp`-ként (a ctags nélkül), `riscv32-esp-elf-nm --size-sort`. Ha újra
szűkül a hely: a partíciós séma váltása (pl. min_spiffs) a felhasználó döntése – a LittleFS (program, WiFi, felhasználók) törlődik, USB-s
feltöltés kell.

### Valódi PLC a Táltos Gyárban, asztali Táltos Gyár (Studio 0.30.0, fw 0.18.0, Gyár 0.13.0 – a felhasználó jóváhagyásával, 2026-12-27)
**Szimulált folyamat** (`C_PROC` 0x57, **csak USB-n**: az `engCmdOk`-ban szándékosan nincs benne): 1 = adatcsere (`jelzők` bit0 = a valódi kimenetek is kapcsolnak, `db`, bemenetek, maszk), 0 = kilépés (STOP, autorun ki, vissza a lábakra), 2 = lekérdezés.
Válasz: állapot, `procSt` (0 ki, 1 él, 2 a gép elhallgatott), CPU-állapot, ciklusszám, 64 bájt Q (RUN-on kívül 0). A maszkolt bemeneteket a PC adja (`procApply` a `readInputs` végén; a hardveres eseményeknél is), a többi a lábakról jön. 1,5 s csend → a maszkolt bemenetek 0-k,
**de a lap soha nem áll vissza magától a lábakra**. Alatta a kimenetek, a Modbus-írások (RTU, TCP) és a PUT tiltva (`outsLive()` – új, kifelé író kód ezt nézze meg), hacsak a felhasználó nem kérte. Újraindulás = kilépés. `C_INFO` 220 bájt: @216 `procSt`, @217 élnek-e a kimenetek. Napló: `DE_PROC` (18).
**Studio** = a híd: Gyár ↔ `gyarlink.js` ↔ `gyarreal.js` ↔ `link.procIo`. A `GR.sim` szimulátornak látszik, a memóriája a lap tükre; az adatcserét a Gyár üzenetei és egy 20 ms-os időzítő is hajtják (`kick`, egyszerre egy kérés), a megfigyelés ilyenkor kis kérésekkel olvas. HMI-elem: 100 ms-os olvasás, írás csak írható változóra.
Másik lap nem veheti át (`realSel`). UI: online kártya → Táltos Gyár: `#btn-real-on`, `#btn-real-off`; szimulált üzemben maradt lapnál figyelmeztet (`#gy-left`, `#btn-real-end`). Bontáskor kilép.
**Asztali Gyár**: `npx electron-builder --config gyar.builder.js` → `desktop/dist-gyar` (`TaltosGyar-<verzió>-telepito/hordozhato.exe`, a Release-ben verzió nélküli néven is; `.tgyar` és `.tfal` társítás). Két külön alkalmazás közt a BroadcastChannel nem megy át, ezért a `bridge.js` helyi nevesített csövön
továbbítja (hálózati port nincs): az első nyitja, a többi rákapcsolódik, bezáráskor újra egymásra találnak.
**Hardveres OB-k javítása** (fw 0.18.0): 64 lépésnél rövidebb, szabadon futó programnál a `hwPoll` soha nem futott le, így a hardveres OB-k nem indultak; most a ciklus elején is mintavételez.
**A laptopos próba javításai** (Studio 0.30.1, Gyár 0.13.1, 2026-12-28; a valódi S3 hajtotta a gépet): a „Vissza a szimulátorra…” nem léptette ki a lapot (`GR.stop` a `plcId` törlése után kérte a kapcsolatot); a sikertelen kilépés most felugró hibaüzenet. A Gyár a nagyobb
teljesítményű videokártyát kéri (`force_high_performance_gpu`, csak a külön alkalmazás; laptopon még ellenőrizni kell). **Telepítők**: az electron-builder 25 sablonja első telepítéskor 16 kB-ot olvasott egy mappanév helyéről (0xC0000005 a System.dll-ben, a Studio telepítőjében is;
meglévő telepítésnél kimaradt), ezért rögzített 26.18.1. A `tests/install_win.ps1` minden Windows-építésnél telepíti mindkettőt, az indításnál page heappel.
Teszt: `firmware_protocol.test.js` (`TPLC_GPIO_WIRE="ki,be"` = összekötött lábak), `tests/gyarreal.test.js`, `tests/ui_gyarreal.py`, `tests/bridge.test.js`, `tests/ui_desktop.js` (két valódi Electron; CI: Windowson). **Valódi lapon még nem próbált.**

### Invariánsok – ezeket ne törd el
1. **A JS és a C++ VM viselkedése bitre azonos.** Ha új utasítást/opkódot adsz hozzá vagy módosítasz,
   mindkét helyen meg kell csinálni, és le kell futtatni a keresztellenőrzést. A számhordozó mindkét oldalon
   `double`, a Real műveletek `Math.fround` / `(float)` kerekítéssel.
2. A programkép-formátum (`TPLC` fejléc, 36 bájt) és a soros protokoll (`A5 5A len cmd … crc16`) változásakor
   a firmware-t is frissíteni kell; a verziót emeld.
3. Megfigyelés közben a szerkesztő **nem cserélheti le** a DOM-elemeket (`patchNode`), különben elvész a
   húzás/kattintás. Új élő frissítés is ezt használja.
4. A projektfájl (`.taltos`) visszafelé kompatibilis maradjon; új mezőknek legyen alapértelmezése.

### Táltos Gyár – önálló folyamatszimulátor (Gyár 0.1.0 – a felhasználó kérésére, 2026-12-23)
A felhasználó döntései (2026-12-23): **teljesen önálló program**, amelyben szabadon építhetők kis automatizált rendszerek; **voxeles
(„pixel”) 3D**, egyszerű grafika; az elején **webes** (Pages: `/gyar/`), az exe később. Mappa: `factory/` (ES-modulok, saját `package.json`:
three.js, Rapier, esbuild – rögzített verziók), build: `dist/TaltosGyar.html` (egy fájl, internet nélkül is fut).
| Fájl | Szerep |
|---|---|
| `src/voxel.js` | voxelmodell (`Vox`) + hálókészítő sarokárnyékolással; 1 cella = 16 voxel = 1 világegység |
| `src/elements.js` | **elemkatalógus**: paraméterek, jelek (`signals`: dir I/Q, `opt` = nem kap magától címet), modell (`build`), munkadarabok |
| `src/scene.js` | `.tgyar` adatmodell (`normalizeScene`), I/O-címek (`bitAddr`, `freeAddr`, `ioProblems`), Studio-projekt készítése (`exportProject`) |
| `src/sim.js` | fizika és működés (`Sim`, 10 ms-os rögzített lépés, `makeInst` elemenként `pre`/`post`/`sense`) – megjelenítés nélkül, Node-ban is |
| `src/plc.js` | beépített PLC: a `core.js` fordítója és VM-je szimulált órával (`SoftPlc`) |
| `src/hmi.js` | HMI-elem: a Studióban tervezett képek vászonra rajzolva, kapcsolat, érintés |
| `src/walk.js`, `src/lamps.js` | séta a csarnokban / a jelzőoszlop lámpái (közös a gyakorlófallal) |
| `src/mester/` | Mester mód: a gép összeszerelése és bekötése egy közös gépszekrénybe |
| `src/sound.js` | számolt hangok (`createSound`, `HallEar`), a csarnok és a gyakorlófal közösen használja |
| `src/view.js` / `src/ui.js` | Three.js megjelenítés / felület (`window.TaltosGyar` a tesztekhez) |
Új elem: `ELEMENTS` tétel + `makeInst` ág (+ ha mozog/világít: `View.update`). Szalag: a kinematikus test sebessége a súrlódásba számít, a helyét
lépésenként visszaállítjuk. A `h` munkamagasság közös szint: minden elem ehhez igazodik. Elemforgatás `rot` = 0..3 × 90°. Vezérlés: `mode`
'kezi' (kimenetek az I/O-táblából) vagy 'plc'. A `.taltos` a jelenetbe ágyazva mentődik; Chrome/Edge alatt a megnyitott fájlt figyeli, és a
Studióban mentett program magától frissül (`watchPlc`). Kényszer (`sim.force`) = hibaszimulálás. Egy jelenetet egy PLC vezérel; a PLC-k közti
kommunikáció és az analóg jelek még nincsenek benne. Idegen gyárszimulátor neve a felületre nem kerülhet.
**Döntött pálya** (Gyár 0.4.0, a felhasználó kérésére, 2026-12-23): `lejto`, `kind` szalag / gorgos, `h` a pálya elején, `rise` előjeles emelkedés a végéig
(a `fix` korlátozza: `SLOPE_MAX`, kb. 19° / 11°; az indítás / megállás itt lágyabb, különben a magas darab felborul, a vége 6..80 voxel). A pályatest a vízszintes szalag / görgősor modellje, nyírva (`def.shear`, csoportonként
`shear: true`; a nézetben `deck` csoport, az ütközésvizsgálatban oszloponként eltolva), így a végei függőlegesek; a fizikában `wedge` hasáb.
**Színérzékelő** (Gyár 0.4.0, a felhasználó kérésére, 2026-12-23): `szin`, `p.colors` = `{ n, name, color, tol }` (1–6, `normalizeColors`), kimenetenként
egy `Szin<n>` bemenőjel (`n` állandó, törléskor a többi címe marad), 1, ha `colorDiff` ≤ `tol` %; `Targy` = bármilyen tárgy; `view` oldal / felul.
**Élő kapcsolat a Studióval** (Gyár 0.2.0, Studio 0.17.0 – a felhasználó kérésére, 2026-12-23: „folyamatosan aktív kapcsolat … a PLC-szimulációt a
Studió végzi”): `mode` 'studio' a fő út ('plc' = Beépített PLC, Studio nélkül). Két lap közti `BroadcastChannel` (`taltos.gyar.v1`, azonos eredet; `file://`
alatt is megy), Gyár: `factory/src/studio.js` (`StudioLink`, ugyanaz a felület a `Sim` felé, mint a `SoftPlc`), Studio: `gyarlink.js`. Szimulációs
lépésenként `io` (64 bájt I + maszk: a hajtott bitek) → a Studio két ciklus között beírja, `simTick`, válasz `out` (állapot + 64 bájt Q). A maszkon kívüli
bemenetek a Studióban kapcsolhatók. Bontás: `bye`, ill. 3 s (Studio) / 1,5 s (Gyár) csend → a hajtott bemenetek és a kimenetek 0-ra esnek, a Gyár
magától visszakapcsolódik. PLC-nként egy Gyár (a második FOGLALT). A gép ilyenkor mindig 1×-es, valós időben fut. **Háttérlap**: a böngésző a rejtett lap
időzítőit lassítja, ezért a Gyár óráját Worker adja (`pump`), a Studio ciklusait pedig a beérkező üzenet is hajtja (mérve: mindkét irányban 1,00×).
Átadás: `project` (a jelenet projektje, a Studio megerősítést kér) és `tags` (hiányzó PLC-változók). Az exe-ben a Gyár külön ablak (`app/gyar.html`,
`createGyar`). A valódi PLC-t a `gyarreal.js` köti be (lásd „Valódi PLC a Táltos Gyárban”).
**Ütközésvizsgálat** (`collide.js`): a látható voxelek számítanak; a mozgó rész (lap, rúd) útja álló testtel nem, másik mozgó rész útjával fedhet át.
Módosítás a `tryChange`-dzsel (új ütközésnél visszaáll, a régi jelenet meglévő átfedése nem akadály), húzásnál az utolsó szabad helyre ugrik vissza.
**Új elemek és saját darabok** (Gyár 0.3.0, a felhasználó kérésére, 2026-12-23): görgős pálya (`gorgos`), görgős ív (`iv`, 90°, a test a kanyar
középpontja körüli szögsebességet kap), fordítóasztal (`fordito`: Fordul → 90°, Alap / Elfordulva), emelő (`emelo`: Fel / Le, Lent / Közép / Fent, `h` az alsó
szint; a középsőn megállás után pontosan beáll), a kettőn együtt mozgó `Darab` érzékelő; felső érzékelő (`felso`, lefelé néz, `min` = legkisebb érzékelt
magasság). Hajtott felület: `drive`/`surface`/`ramp` a sim.js-ben; `inst.move` = a felület útja (görgők, szalagminta), `inst.pos` = a kocsi / asztal helyzete
(`def.carrier` 'emel' | 'fordul', a modellben `carry: true`). Görgők: `def.rollers(p)` → InstancedMesh (`rollTo`). Pályákon `rail` (terelősín) és `legs`
(lab / bak / nincs – emeletes pályához). Darabok: az adagoló `p.items` listája (`normalizePart`, `PART_LIMITS`: 6 féle, 3..12 × 3..12 × 3..15 voxel, doboz /
henger, `share` arány), a darab a szimulációban `q.spec`; a régi `mix` betöltéskor alakul át. Láda: `kinds` (azonosító) és `names` (név szerint, ezt írja ki).
**Gyakorlófal** (Gyár 0.5.0, a felhasználó kérésére, 2026-12-23: 3D pneumatikai oktatófal, kézzel bekötött csövekkel és vezetékekkel, WASD-vel
bejárható): a Gyár második világa (`A.world` 'gyar' | 'fal', `setWorld`, `#gyakorlofal` cím), saját dokumentum (`.tfal`, `taltos-fal`), kód: `factory/src/fal/`.
`parts.js` = elemkatalógus (`PARTS`: `ports` levegő / villamos csatlakozók, `ops` kezelőszervek, `sym` jelkép, voxelmodell), `model.js` = dokumentum, illeszkedés,
ütközés, dugaszolás szabályai, `tidy` (A* nyomvonal bilincsekkel), `wallIo`/`exportWall` (a PLC-hez bekötött jelek, projekt a Studióhoz), `sim.js` = `WallSim`
(csomóponti nyomások, kamrák, dugattyú, fojtás; 24 V-os hálózat zárlatfigyeléssel), `plc.js` = a falon lévő PLC (csak bekötött L+/M mellett fut), `rope.js` =
kábelek (Verlet; megnyugszik és leáll), `pick.js` = célzás, `view.js` / `ui.js` = tanműhely és kezelés, `examples.js`. Egység: mm a fal síkjában (x középről, y alulról,
z a faltól), a világban m. A szimuláció mindig fut (élő fal, menet közben is szerelhető). A csatlakozónak csak saját fajtájú kábele lehet, levegőcsőből egy. Elővezérelt
szelep 2 bar alatt nem vált; nyitott szelepkimenet fúj, az elosztó önzáró. A Studióval ugyanaz a `StudioLink` köti össze, mint a csarnokot: egyszerre csak a
látható világ kapcsolódik, és csak a vezetékkel bekötött PLC-láb hajtott. Új elem: `PARTS` tétel + `sim.js` (szelepnél elég a táblázat). Új példa: a
`gyakorlofal.test.js` minden példán ellenőrzi az ütközést, a bekötést és a kábelek megnyugvását.
Gyár 0.5.1 (a felhasználó első visszajelzése, 2026-12-23): a képre kattintva azonnal FPS-szerű nézelődés (egérbefogás, `lock`; az egérmutatós szerelés, `F.mouse`, csak
tartalék: érintőképernyő, tiltott befogás, tesztek); **elempaletta** a fal jobb oldalán a 3D-térben (`PAL`, `FalView.palette/pickPal`); ráközelítés a jobb gomb nyomva
tartásával (röviden: mégse / kihúzás), a görgő csak a kábel hosszát és a kézben lévő elemet állítja; az árnyéktérkép a látott falrészt követi (`focus`).
Árnyéktípus: `PCFShadowMap` – a three r182 `PCFSoftShadowMap`-je simítatlan árnyékra esik vissza. A `koppan` hang csak megérkezéskor szól (`s.free`).
Gyár 0.5.2 (a felhasználó kérésére, 2026-12-23): séta közben kattintás (húzás nélkül) egy `params`-szal rendelkező elemre → **beállítóablak** (`#pop`, `openPop`/`closePop`; az egér
felszabadul, de `F.walk` marad; Enter / kattintás a képre = vissza, Esc = a félbehagyott érték elvetve). **Képkockasebesség**: az árnyéktérkép csak változáskor készül (`FalView.dirty`; ami
árnyékot vet és elmozdul, annak be kell állítania), a lefedett terület tartalékkal lép; dugók és bilincsek `InstancedMesh`-ben, a paletta mintái egy hálóban (`fuse`); elem mozgatásakor csak a
közeli kábelek ébrednek; a mozgás ideje a `requestAnimationFrame` órájából jön; tartósan késő képkockáknál takarékosabb árnyék (`tune`, 0.12.1-től). Séta közben a panelek
nem rajzolódnak újra. Mérés: Tulajdonságok → „Képkockaszám mutatása a képen”.
Gyár 0.5.3 (a felhasználó kérésére, 2026-12-23): az érintkezős elemek **előlapján rajzjel** a hüvelyek között (`own: true` + `plate`: `pairPlate`, `changePlate`, a relén `change` oszloponként;
mindig alaphelyzetben, a Tulajdonságok rajza élő), `contactKind` = nyitó (NC) / záró (NO) felirat a célkeresztnél. A relé **négy** váltóérintkezős és szélesebb (210 mm): régi falon a `normalizeDoc` a legközelebbi szabad
helyre teszi, ha a szomszédjába lógna. Koppintásra a gomb legalább `HOLD` (150 ms) ideig nyomva marad (`pressOp`/`release`). `WallSim.dead()`: tekercs vagy lámpa, amely egyetlen érintkezőállásban sem kaphat feszültséget
(Ellenőrzés). A kézi / görgős 3/2 szelep `alap` paramétere: zárt / nyitott. Ctrl+C / Ctrl+V (`F.clip`): a másolat a kézbe kerül. Új példa: „Öntartás levegővel”.
Gyár 0.5.4 (a felhasználó kérésére, 2026-12-23): az **aktív vezeték megtartja a saját színét**, világos csíkok jelzik (`wireMat`, `along` attribútum, `uLive`): áramnál vándorolnak a technikai irányban, puszta
24 V-nál halványak és állnak. Az áramutat a `WallSim.flow()` adja (kábel → ±1): a tápegységtől a működő fogyasztókig és vissza az M-ig a legrövidebb utakon, így a kék vezeték is csak áram alatt csíkos.
Gyár 0.5.5 (a felhasználó kérésére, 2026-12-23): az áramjelzés ki-/bekapcsolható (`F.amps`, `#fal-amps`, V billentyű séta közben is; `localStorage` `taltosgyar.fal.aram.v1`), a csövek nyomásszínétől (`F.show`) külön.
Gyár 0.6.0 (a felhasználó kérésére, 2026-12-23; a szelepnevek és rajzjelek az általa küldött PDF szerint): a közelítés a **Q** billentyű nyomva tartása (a jobb gomb csak mégse / kihúzás). Elnevezés: az elektromos és a pneumatikus
vezérlésű szelepek **monostabil / bistabil** névvel (`valve()`). Új elemek: 3/2-es bistabil (`sz32ket`, `sz32lev`) és pneumatikus monostabil (`sz32levr`), `vissza` (sima / rugós, 0,3 bar), `ido` = pneumatikus időzítő (meghúzásra / elengedésre, zárt / nyitott),
`diff` = differenciáló szelep (tartós jelből egy impulzus), `latjelzo`. **Löketjelző**: hengerhez közelített végálláskapcsoló / érzékelő mellett zöld mező (`strokeHint`, `strokeRange` a sim.js-ben, `FalView.stroke`). **Élesség**: az előlapok kézzel rajzolt
kicsinyített szintekkel (`plate`/`face` a view.js-ben, kis szinten vastagabb vonal), a rajzolás felbontása 0.12.1-től a képernyőé. Bilincs: nagyobb, `CLIP` = a megfogható sugár.
**Hangok** (`src/sound.js`): közös `createSound()` a két világnak (`env.snd`), a csarnokban a `HallEar.listen` a szimuláció változásaiból (Node-ban is ellenőrizhető); ki-/bekapcsolás a Jelenet lapon (`#sc-sound`) és a falon (`#fal-sound`), közös beállítás.
Gyár 0.7.1 (a felhasználó kérésére, 2026-12-23): **kézben lévő cső** a szimulációban is él: `WallSim.loose` = a bedugott vége (a UI `hang()`-ja állítja), az önzáró csatlakozót is nyitva tartja, és szivárgásként (`leaks[].loose`) fúj; a vége
csapkod (`Rope.want`, `flail`), a részecskék a cső végéből jönnek (`FalView.jet`). **Rajzjelek**: a `plateMat` képpontonként négy mintát vesz finomabb szintről, nagyításkor élesít; a szelepek jele kitölti a világos előlapot (`fit`, `SIDE`). **Guggolás**: csak a C (0.8.0-tól, 0.22.0-tól egy nyomásra vált, nem kell nyomva tartani: `W.duck` / `F.duck`; a Ctrl+W a böngészőben bezárja a lapot, ezért a Ctrl nem járás-billentyű).
**Ugrás** (`JUMP`): a fal alatti asztalra (`T`) fel lehet
ugrani. **Időrelék**: `idorele` késve bekapcsoló, `idoreleki` késve kikapcsoló – ez az A1/A2 mellett állandó tápot kér (L+ / M, `UB`/`U0`), nélküle nem húz meg; a régi `mode: 'ki'` betöltéskor átalakul.
Gyár 0.8.0 (a felhasználó kérésére, 2026-12-24): **jelzőoszlop** 1–5 lámpával, választható színekkel mindkét világban (`src/lamps.js`: `lampParams`, `lampsOf`; a jel kulcsa a szín, az ismétlődőé számozott – `Piros2`; a csarnokban
színváltáskor a cím a lámpa helyét követi: `byPlace`, `setParam`; a falon `jelzo`, X1..Xn + közös X0 = M). **Séta a csarnokban** (`src/walk.js`: `Walker` = mozgás és ütközés, Node-ban is; `createWalk` = billentyűk, célzás, beállítóablak, gombnyomás, darab megfogása;
Tab / „Séta” gomb): a járható felület a látható voxelekből jön (`collide.js` `solidsOf`/`boxTop`), a futó szalag és az emelő kocsija viszi a látogatót; séta közben az OrbitControls tiltva. **Járószintek**: `lepcso`, `hid`, `podium` (`top` = a járószint
magassága, `STEP`, `stairLen`), példa: „Sétapálya”.
**SCARA robot, dobozfelek** (Gyár 0.14.0 – a felhasználó kérésére, 2026-12-28: „egyszerű kis pick and place scara robotot hogy egy dobozt két félből össze tudjon rakni vagy dobozba tárgyakat tudjon belerakni”): `scara`, a geometriája a `src/scara.js`-ben
(`solve` = csuklószögek vagy `null`, `why` = miért nem éri el, `normalizePoints`). Szelepszigetszerű bitek: pontonként `P<n>` (menj ide) és `Ott<n>`, `Le`, `Fog`, vissza `Fent`, `Lent`, `Fogva`, `Hiba` (`i.err` szövege a lapon). A pont helyi koordináta voxelben (x, z, rot), magasság nincs: `room` = süllyedés
felfekvésig. Vízszintesen csak `Fent` állásban indul; `armHit` = a kar útja a látható voxelek szerint (a munkadarabokat nem nézi). A megfogott darab kinematikus és súrlódásmentes (`slick`), különben magával rántja a sorban mögötte állót. A pontok futás közben is átírhatók (`e.p` élő); betanítás a képen: `A.teach`,
`teach()`. Rajz: egymásba ágyazott karok (`g.arm` 1..3, `armTo`), a kijelölt robot pontjai `drawMarks`. A mozgó kar az építéskori ütközésvizsgálatból kimarad (`gridOf`). Darabalakok: `SHAPES` `alj` / `fedel` (üreges, `partSolids` = összetett test, legalább 7 voxel); a helyére tett fedél bepattan (`joinBoxes`), az eredmény egyetlen
`closedBox` darab, a nevében a tartalommal („Kész doboz (2 tárggyal)”). `utkozo` = a pálya végén megállítja a darabot. Példák: „Doboz összerakása robottal”, „Dobozoló sor robottal”.
**Húzható robotpontok, építés séta közben, pontonkénti magasság** (Gyár 0.15.0 – a felhasználó kérésére, 2026-12-29; a Mester módba is bekerül, ezért közös modul): `factory/src/grab.js` = `createGrab(env)` (`elems` / `mark` → `to` → `turn` → `end(keep)`; elem vagy robotpont mozgatása egy visszavonási
lépésként, `toLocal` / `toWorld`), az egér (ui.js) és a célkereszt (walk.js, `carry`) is ezt hívja; új nézet is ezt használja. A pontok fogantyúi a `View.drawMarks`-ban (`userData.mark`, `pickMark`, `setHot`, `setBots`, `poseArm`; a célzott / megfogott pont szára és talpa megvastagszik – `userData.fat`, 0.15.1, a felhasználó kérésére). A húzás csak síkban mozgat (a felhasználó kérése), futó gépnél is megy, és álló darab közepére ugrik.
Séta közben: E = elempaletta (`palette`), rövid kattintás = beállítások, nyomva tartva = áthelyezés, R / görgő forgat, jobb gomb = mégse, F5 / Shift+F5 indít / leállít; a megnézett robot pontjai látszanak. **Magasság**: `point.h` (voxel a padlótól; hiányzik = a robot munkamagassága, `level`); a felhúzott szerszám a legmagasabb pont fölött jár `lift`-tel (`topOf`),
az oszlop és az orsó ehhez igazodik (`strokeOf`), süllyedés legfeljebb a pont magasságáig. `p.h + p.lift` helyett mindig `topOf(p)`. Példa: „Átrakás magasabb szalagra”.
**Mester mód** (Gyár 0.16.0 – a felhasználó kérésére, 2026-12-28/29: a csarnok és a gyakorlófal ötvözve, „minden elemét ugyan úgy össze kell építeni összedugdosni”; előbb csak a szabadon építhető változat, a kampányt a felhasználó alapos próbája **után**
dolgozzuk ki): harmadik világ (`A.mester`, `setWorld('mester')`, `#mester`), saját dokumentum (`.tmester`, `taltos-mester`), kód: `factory/src/mester/`. A dokumentum = csarnokjelenet (`elems`, elemenként `fit` = a felszerelt egységek) + `panel` = a gépszekrény, ami egy gyakorlófal-dokumentum;
a gépelemek a `panel.field`-ben mint a fal elemei látszanak (`field.js`), ezért a fal áram- és levegőszámítása, bekötési szabályai, kábelei és felülete változtatás nélkül működnek rajtuk. `rig.js` = mi kell egy elemre (`slots` hajtómotor / érzékelőfej / megfogó, `sockets` M12 vagy M23, `air`, `ports`; **új csarnokelemhez ide is kell
ág**), `sim.js` = `MSim` (a kimenet csak felszerelt egységnél, 24 V-tal és jellel él; `fieldProblems` = Ellenőrzés), `route.js` = a padlón futó kábelek útja, `place.js` = szekrény ↔ csarnok koordináták, `view.js` / `ui.js` = megjelenítés, kezelés. A fal nézete és felülete beágyazva fut (`FalView` `into`, `createFal` `env.host`). Mester-elemek
(`ELEMENTS` / `PARTS` `mester: true`, máshol nem látszanak): `kapcsoloszekreny` (jelenetenként egy, benne a közös 24 V és levegő: `supply`), `kisszekreny`, `kabelcsatorna`, falszakasz, I/O szigetek, `m12kapocs`, 24 V-os elosztó, `m12blokk`, `csatorna` (szekrényen belül, a `tidy` ebben vezet), `fesu`, `felirat`. A csarnoki elemek csupasz modellje: `p.bare`. A robot pontja elsőbbséget élvez a mögötte lévő kábellel szemben (`onMark`).
**Átalakítás a felhasználó első próbája után** (Gyár 0.17.0, 2026-12-29; kérése: „kis változtatható méretű kis gépszekrényeket lehessen lerakosgatni … a kábelcsatornákat lehessen a földre is de kis állványra is rakni … legyen realisztikus”): a kötődoboz megszűnt (régi fájlban a betöltés kis szekrénnyé alakítja, `.tmester` 2-es verzió).
**Több szerelőlap egy dokumentumban**: `panel.boards` (`boardsOf` / `boardOf` a `fal/model.js`-ben, laponként `STRIDE` x-eltolás), így a hálózat- és levegőszámítás közös; két lap közti kábel (`torn`) a szekrényen kívül a `route.js`-ben fut, a furata (`gland`, a kábelen `ga` / `gb`: alul, bal, jobb) húzható. Szekrény zsugorítását a `M.fits` őrzi.
**I/O sziget** = passzív (`passive`, `feed`), 0.22.0-tól 8 csatornás, központi tápkapoccsal (lásd lent); a `WallSim.passive()` automatikus 24 V-ja már csak a régi gépeké. A 24 V tápkábelen (`pwr`) szekrények közt és HMI-hez is vihető. **Több táp**: összekötött +24 V-nál (`parallel()`) indításkor `SMOKE` eséllyel egy táp leég (`burnt`, `renew`), csak összekötött 0 V-nál a busz néha
akadozik (`loop`, `STUTTER`) – közös 0 V önmagában nem okoz füstöt. **Munkahenger**: `szog` (a cső körül elforgatva és döntve), külön felszerelt érzékelők a löket %-ában (`hengererz`) és fojtó-visszacsapó szelepek (`fojto`, nyitás %); az `fit` értéke ezeknél szám. **Kábelcsatorna**: `alak` egyenes / sarok / te / kereszt, `h` állványmagasság; a
`route.js` keresője két rétegen jár (padló, magas csatorna), a kettő közt a függőleges elem az olcsó átjáró; a töréspont `[x, z, h]`. **Kijelölt kábel**: világoszöld fény, a falon is.
**Finomítások a második próba után** (Gyár 0.19.0, 2026-12-29): a hengerérzékelő külön elem, a célzott helyre kerül a horonyban (`groove`, `sensorSpot` a `rig.js`-ben), utána csúsztatható (`M.slideStart`, a `view.pick` `fit`-je). A 0.19-ben az **I/O szigeteknek nem volt tápkapcsuk (0.22.0-tól a sorkapcsosnak van)**, a távoli I/O mindkét kivitele rendes `L+`/`M` és `2L+`/`2M` kapcsot kér;
az egykábeles 24 V szekrényen kívülre és szekrények közé való, a `tapbonto` bontja kapcsokra (`rail`). A 0.18-as fájlt a `splitPower` alakítja át. **Kábelcsatornák**: közös geometria a `mester/tray.js`-ben: `clipAt` = hová tehető a bilincs (csatorna, falszakasz); a töréspont álló felületen
`[x, z, y, kód]`, a kód az iránya (függőleges csatornában +10). **Kiégett táp** (a felhasználó kérése): `WallSim.dark()` – amíg bármelyik tápegység ki van égve, sehol nincs 24 V, a táp kormos és KIÉGETT cédulát kap (`FalView.soot`), az Ellenőrzés csak ezt az okot írja. **Törlés**: ami eltűnik a dokumentumból, arra a célkereszt, a kézben lévő kábel és a kijelölés sem mutathat tovább (`dropSel`) – enélkül
a séta rajzolása minden képkockán hibára futott, és a kép kattintásig állt. A kijelölt kábel bármilyen kattintásra elereszt (`unselect`), a falon is.
**Kis szerelőlap** (Gyár 0.20.0 – a felhasználó kérésére, 2026-12-29: „kis szerelő fal darabot is … amit különböző más elemekre lehetne rárakni mint a munkahenger állványa vagy a konvejor állványa”): `szerelolap`, a `kisszekreny`-hez hasonló szerelőlap doboz nélkül (`plateOf` → `open`, `inner`, `under`, `side`; új kódban ezeket használd, ne állandót).
`mester/mount.js`: `mountSpot` = bármely elem álló, függőleges síkjára (a mozgó rész nem hordozhat lapot), `elem.on = { id, x, z, rot }` a hordozó saját rendszerében, `settle(elems, ids)` minden változás után: a lap a hordozóval mozog, ha lekerül róla, állványra áll. Aki elemet mozgat, hívja a `settle`-t, és az ütközésvizsgálatba vegye bele a `riders`-t.
Kábel a lap és a mellette (1,6 m-en belül) lévő gépelem közt nem megy le a padlóra (`direct` a `route.js`-ben).
**Tömör kábelcsatornák, bilincs az elemeken, álló gép** (Gyár 0.21.0 – a felhasználó harmadik próbája után, 2026-12-29: „most áthatolható objektumként kezeli de így nem lesz jó”): `mester/net.js` = a csatornák hálózata: csatornánként saját keret (u, v, n), `buildNet` (csatlakozások és szabad végek),
`threader` (be- és kilépés, a kábelek helye a csatornában), `openings(elems)` = hol nyílik ki az oldalfal; ez a modellbe `p.nyit`-ként megy (`carve`, `view.dressAll`), a dokumentumba nem. **Új csatornaalaknál** a `mester.test.js` söprésébe is kerüljön eset: egyetlen kábelpont sem lehet a csatorna anyagában.
Bilincs bármely elem álló, függőleges felületén: `clipOn` / `hostOf` (`mount.js`), pontja `[x, z, y, kód]`, mint a falon; aki elemet mozgat, előtte `M.hold(ids)`, utána `M.settle(ids)` (`holdClips` / `moveClips`; eltűnt elemnél `dropClips` a padlóra teszi). **Álló gép**: `M.idle` / `still()` – leállítva a `WallSim` nem lép, csak a felirathoz és az Ellenőrzéshez számol alaphelyzetet, a kezelőszervek közül csak a reteszelt
ellátás-kapcsolók állíthatók. **Nagyobb szelepek**: `p.nagy` (`BIG`, `scaleOf` a `fal/parts.js`-ben) a szelepeken és a pneumatikus logikán, csak a Mester dokumentumában; a méret, a csatlakozók és a rajz együtt nő, régi gépnél az ütköző elem arrébb kerül. A fali hengerek és ami csak hozzájuk való (végállás-érzékelők), a Mester palettáján nem látszanak, régi fájlban megmaradnak.
**Kinézet**: `hallLook` (`fal/view.js`) a Mester módban a csarnok tompább, voxeles felületéhez igazítja a faltól átvett elemeket; a Gyakorlófal változatlan. A felülről néző érzékelők (`felso`, `szin`) origója a talpuk (`ARM_LEN` = a kar hossza); a régi jelenet a betöltéskor átszámolódik (`.tgyar` 2-es, `.tmester` 3-as verzió), így az érzékelő ugyanoda néz.
**Szabad kábelek, egyféle csatorna, 8 csatornás I/O szigetek** (Gyár 0.22.0 – a felhasználó negyedik próbája után, 2026-12-29: „szabadon menne pont úgy mint a gyakorló falon is”): a szekrényen kívüli kábel lógó kötél (`mester/loose.js`, `Loose`: rögzített pontok közt, a padlón, a csatornák tetején és az elemeken megfekszik;
a `route.js` `routes()` ezt adja, merev csak a csatornán belül), a közös időkeret és az ébresztés a `fal/rope.js`-ben. A kis szerelőlapnak nincs átvezetője: a kábel a szabad szélén lép le. Az átvezetők mérete: `HOLE`. **Egyetlen `kabelcsatorna`** (`mod` fekvo | sik, `irany`, `allas`, `konz`): falra, keretre célozva a `mountSpot` teszi fel, az R a `wallModes` állásai közt
lépked (`reseat`), kézi leszerelés: `takeOff`. A csatlakozásoknál a kábel megtartja a sávját (`lam`, `gate`), az `openings` az átmenet kitöltését is adja (`told`). **I/O sziget**: 8 aljzat, X1–X8, mindegyiken két csatorna (X1.0 = 4-es, X1.1 = 2-es ér), `m12sziget` (aljzatos) és `m23kapocs` (kapocspárok a jeleknek, külön központi `L+` / `M` kapocs a 24 V-nak; ugyanilyen az `m12blokk`-on: `supplyPorts`, `central`), köztük 19 pólusú M23 (3..18 = jelek); passzív, ezért az irányt a PLC-oldali bekötés adja. A 24 V-ot a központi kapocsra kell kötni; a 0.22 előtti gépekben a szigetek bekötés nélkül is megkapják (`p.auto`, `autoFeed`).
**Két csatorna egy M12-es aljzaton** (a felhasználó kérése: „ránézek pl a remote X1 csatira és választani tudjak hogy di0-át vagy di1-et akarom”): `port.pair` = a két csatorna neve (I/O sziget, `m12blokk`, `taviom12`), `cable.ch` = 1, ha az egyjeles kábel a `.1`-en van. A `fal/model.js`-ben `chanOf` / `usedCh` / `cableOn` / `moveCh`, az erek párosítása egy helyen: `pinPairs`
(a szimuláció és a `wallIo` is ezt használja). Egyjeles kábelből kettő fér egy aljzatba, kétjelesből (motor, két érzékelő) egy, az mindkét csatornát viszi. Az egész aljzat egy célpont (a felhasználó kérése: „ne ilyen 1-2 pixelt kelljen eltalálni”): a csatornaválasztást lásd a 0.23.0-nál.
**I/O-választék** (a felhasználó döntése): `m12sziget`, `m23kapocs`, `taviom12`, `tavio` és az `m12bonto` (M12-ből sorkapocsba; 0.25.1-től: egy M12-es aljzat, négy kapocs = az 1–4-es pólus, `poles`; 24 V-ot csak a kapcsain vagy a kábelén kap, és szándékosan semmi mást nem tud – a felhasználó kérése, 2026-12-30: „egy M12-ből a négy sorkapocsra”); minden más (`old`: `m12blokk` = a korábbi négyes átalakító, 26 pólusú elemek, `m12kapocs`, Y-elosztó) csak régi fájlban élnek, a palettán nem látszanak. **Szelepek**: `BIG` = 2. **Kezelőszervek** a Mester módban karcsúak (rejtett `karcsu` paraméter, `desk()`); a Csarnokéi a régiek. `.tmester` 4-es verzió: `oneTray`, `loosen`.
**Csatornaválasztás görgővel, egymásra dugott M12-esek, egymásba csúsztatható csatornák** (Gyár 0.23.0 – a felhasználó ötödik próbája után, 2026-12-29: a 0.22-es húzós csúszka „annyira nem tetszik”): a kétcsatornás aljzatra nézve a görgő vagy az R vált
(`fal/ui.js` `channel` / `flip` / `canFlip`), a két csatornát a célkeresztnél a `chips` mutatja, alapból a szabad van kijelölve, kétjeles kábelnél vagy egyetlen szabad helynél nincs választás. **Minden** aljzat egyetlen csatlakozó („egy csatlakozóból jön ki mind a kettő vezeték”): a második dugó az elsőn ül, alul a kábel oldalt,
lefelé lép ki (`portPos`, `plugNo` = a bedugás sorrendje, `PLUG`). **Kábelcsatornák**: `mester/merge.js` – a `split` az egymásba lógó csatornákból virtuális darabokat készít (hosszában összeolvaszt, a kereszteződésnél elvág), a hálózat ezekből épül, a `dressed` osztja vissza a rajzukat a valódi elemekre;
a `joinable` mondja meg az ütközésvizsgálatnak, hogy az átfedés szabályos-e (párhuzamosan félig egymásban vagy teljesen a másikban nem). A szabad helyek gyűrűje és a célzás sugara a nagyított szelepekhez igazodik (`scaleOf`).
**Csatornák lábai, több szint** (Gyár 0.24.0 – a felhasználó hatodik próbája után, 2026-12-29): `mester/legs.js` – a lábak helye a jelenettől függ (`legsOf` → `p.labak`, csak a modellben, a dokumentumba nem kerül): ami másik csatornába, lábba vagy gépelembe lógna, arrébb kerül;
a másikhoz csatlakozó csatornának ott nincs lába; a másik fölött futót áthidalók kötik az alsó peremeihez, a csatorna belseje szabad marad. A csatorna lába, konzolja semmivel sem ütközik (`gridOf(e, true)`; csak a `mount.js` `touches`-e nézi, a `full` paraméterrel): amit alátolnak, az elől a láb elmegy, és visszajön, ha szabad a hely.
**Csatorna mint szerelőfelület**: lerakáskor álló csatornára célozva a `stackSpots` adja a szabad helyeket (fölé, keresztbe, alá), az R lépked köztük (`stackOn`, `placeTip`); falon lévő csatornánál a `raise`, húzáskor a `liftOver` (`grab.js` `env.lift`) emel a következő szabad szintre. Falról elnézve (0.24.1) lerakáskor és húzáskor is visszakapja az előtte volt módját és irányát (`hold`, `g.wall`). A séta és a lógó kábel a `withLegs` elemeit nézi. A `route.js` keresője magasságonként külön réteget használ.
**Távoli I/O** (Gyár 0.18.0, Studio 0.31.0, 2026-12-29; „lehessen akár ethernetes vagy busz kommunikációs Remot I/O-kat is lepakolni”): a Studióban a **SIM-IO** szimulációs eszköz (`SIM_DEVS['taltos-sim-io']`, `kind: 'io'`: FC04 0 állapotszó `SIM_IO_BITS`, 1 = DI-szó, FC06/16 0 = DQ-szó, S7-bájtsorrend; beállítások nélkül 3 s írás nélkül minden kimenet 0; blokkja
`SIMIO_Allomas`, a leírása a kommunikációs kézikönyv 7. fejezete), a Gyárban két kivitele: `tavio` (kapcsos, a falon is; L+/M elektronika, 2L+ a kimenetek terhelési tápja) és `taviom12` (Mester: X1–X4 bemenet, X5–X8 kimenet) – `remoteIo()` a `parts.js`-ben, `ios` = csatorna → csatlakozó. Több is lehet belőle, saját slave- / IP-címmel. A `wallIo(doc, elem)` a csatornáin
lévő elemeket adja, ez kerül átadáskor a változók megjegyzésébe. Etherneten csak Táltos SIM PLC-ről érhető el. Példa: „Válogatószalag távoli I/O-val”. A Studio katalógusában 0.31.2-től a „Relé- és I/O-modulok” csoportban van (a többi szimulációs eszköz alatt nem volt könnyű megtalálni).
**Csatlakozók, csatornák, érzékelők átdolgozása** (Gyár 0.27.0 – a felhasználó kérésére, 2026-12-31): a korábbi szakaszok ezzel módosulnak.
**M8** (3 pólus: 24 V, 0 V, jel) minden egyjeles készüléken, **M12** (4 pólus) a kétjeleseken. M8-as kábel M12-es aljzatba is megy (fordítva nem: `canPlug`, `mates`, `M812`), ott mindig a `.0` csatorna; egy M12-es aljzatba egy kábel, a görgős csatornaválasztás megszűnt. Új: `m12m8` (M12-ből két M8), `m8bonto` (M8-ból sorkapocs).
`.tmester` 5-ös verzió: a régi, két kábeles aljzat a `splitPairs`-tól átalakítót kap (`c.ch` csak ha nem jutott neki hely).
**Vezetékcsatorna a szekrényben** (`fal/duct.js`, a falon is): a csatorna közepén lévő bilincs = „ezen a csatornán át”, a szélén vagy a végén lévő = rögzített kilépés; a sávokat (több rétegben, összeérés nélkül) és a fésűk közti réseket a `ductPlan` osztja ki, a dokumentumba nem kerül. Húzás: `dragDuct`. Kívül ugyanez az elv a `mester/net.js`-ben. Új csatornaszabálynál a teszt
„egyetlen vezeték sem ér össze” ellenőrzése (három példa, 40 vezetékes csatorna) maradjon meg.
**Átvezetők**: `ga` / `gb` = `[oldal, hely, mélység]`, két sor (`ROWS`), a `dragHole` szabadon húzza. **Lazaság** kívül: `c.kint` (`outKey`, `outSlack`), a szekrényben `c.slack`.
**Fixen járó egységek** (motor, megfogó, érzékelőfej) az elem részei: `mounted` csak a `num` helyekre (hengerérzékelő, fojtó) nézi az `e.fit`-et. A szállítópályák motorja: `mhol`, `mold`, a helye `motorAt` (kikerüli a lábakat; a Csarnok is ezt rajzolja).
**Érzékelők**: három fajta (`optikai`, `induktiv`, `szin`), közös `tarto` paraméter: `allvany`, `felul` (a régi `felso` elem és a színérzékelő `view`-ja betöltéskor erre alakul: `renew`), a Mester módban `szel` (a pálya szélén) és `konzol`. Felszerelés: `mester/sense.js` – `perch` = hely a hordozó álló síkján (a pálya tetejére mutatva a közelebbi szélén),
`e.on = { id, x, z, rot, h }`, rejtett `fy` (a talplemez magassága) és `fd` (merre van a hordozó); a `settle` viszi a hordozóval, nélküle `unperch` (állványra). A `rayOf`, a modell és a csatlakozó helye a `tarto`-t követi.
**Sebesség, hurkok, kamera** (Gyár 0.28.0 – a felhasználó kérésére, 2027-01-01: „amikor kicsit is hosszabb vezetékeket mozgatok leesik az FPS … már használhatatlan lesz”): húzás közben csak a megfogott kábel számolódik újra (`ductPlan` memo és `keep`, `steady` a `route.js`-ben, `dragFloor` / `pullTo` ritkítása, a kábelhálók
képkockánkénti időkerete a `syncCables`-ben); ezekbe ne kerüljön minden kábelt bejáró munka. Az elengedéskor kimaradt utolsó hely pótlandó (`g.skip`). 0.28.1: húzás közben `drafting` (`fal/duct.js`) = zsúfolt csatornában sem rendeződik át a többi vezeték, a helyszűkét elengedéskor a `makeRoom` oldja meg (csak az útban lévők mozdulnak).
**Csatorna módosítása és feszes kábelek** (Gyár 0.28.2 – a felhasználó kérésére, 2027-01-01): csatorna lerakásakor, hosszabbításakor, mozgatásakor akit nem érint, a helyén marad (`carry`); ha sokakat érint, szerelés közben (`background`) előbb
vázlat készül, a végleges hely képkockánként, kis adagokban (`settleStep`, a UI-ban `arrange`) – a `pass` / `makeRoom` / `solve` ezért generátor, új hosszú ciklusba is kell `yield`. Hossz növelése: `stretch` (`fal/model.js`): két irányba egyformán, akadálynál a szabad oldal felé, a be nem férő részről üzenet.
Kívül a feszes kábel is kikerüli a csatornák anyagát (`loose.js` `clear` / `tight`; ami feszes, az nem mozog), és a csatornák csatlakozásánál nincs oldalsó kilépés (`net.js` `sideAt`). Új kábelszabály után: `node tests/mester_fuzz.mjs 200`.
**Csatornák illesztése, beállítás lerakás előtt, rajzolás** (Gyár 0.29.0 – a felhasználó kérésére, 2027-01-01): `mester/magnet.js` – a pályák és a kábelcsatornák hossza negyedméteres, a rácson az elem **végei** ülnek (`onGrid`, hosszváltáskor `resized`), a csatorna pedig egy közeli másikkal egy vonalba ugrik (`magnet`;
az oldalra szereltnél `inLine` a `mount.js`-ben). **Szintváltó**: legfeljebb fél méterrel eltérő magasságú, egymáshoz érő vagy legfeljebb 37 cm-re lévő fekvő csatornák közt magától lejtős átvezető készül (`stepTo`, `stepGate`, `ramp` a `net.js`-ben; `p.luk` = kivágás a fedélen). Lerakás előtt a kézben lévő elem paraméterei a Tulajdonságok lapon (`panePlace`, `setPlace`), séta közben a T ablakában,
Shift + görgő = hossz, Ctrl + görgő = magasság (`tunePlace`). A vezetékcsatorna lerakáskor akkora, amekkora elfér (`fitDuct`, a kért hossz `g.want`). **Sebesség**: csatorna húzása közben csak az érintett kábelek kapnak új, vázlatos utat (`carryOn`, `routes(s, draft)`), a végleges rend elengedéskor, képkockánként készül (`polish`);
az árnyéktérkép csak változáskor (`View.shade`: ami árnyékot vet és elmozdul, annak jeleznie kell), a kábel egyenes szakaszain ritkább a háló (`thin`), a képen kívüli nem rajzolódik. A felbontás változatlan. Teszt: `tests/ui_csatorna.py`.
**Betöltés**: a kábelek nyugalmi alakja a `localStorage`-ben (`Ropes.rest` / `recall`, kulcs a rögzített pontokból), különben `hush` + legfeljebb 0,8 s rendeződés az első kép előtt. **Hurkok**: kívül a `net.js` `rank` egyszer dönti el két kábel sorrendjét a közös úton, a `tidyWay` (elengedés) és a `laid` (elrendezés) kiveszi a visszafordító bilincset;
a szekrényben az `unloop` (`fal/duct.js`, a `flaws` szerint) – a most odahúzott pontot egyik sem veszi el. **Aljzatok**: minden csatlakozó a modellhez ér (a `mester.test.js` a szélső paraméterekkel is ellenőrzi). A szekrény lába vékony lemez, köztük befér egy kábelcsatorna belseje.
**Kamera**: séta ↔ szabad mód váltásakor a hely és az irány megmarad (`walk.js` `start` / `out`, mozdulatlan visszaváltás = pontosan ugyanaz a nézet), szabad módban W A S D + Shift mozgat (`flyStep`, `View.move`).
**Bekötések áttekintő** (Gyár 0.26.0 – a felhasználó kérésére, 2026-12-30: „szeretnék egy menüt ahol az összes sorkapocs összes I/O sziget meg minden kötését megtudom nézni”): `fal/wiring.js` – `wiring(doc)` = elemenként minden csatlakozó (`rows`: felirat, változó, `links` = mi van közvetlenül rákötve, `ends` = az
elosztókon, szigeteken át végigkövetett végpont), `openWiring` = az ablak (`#bekotesek`; felső sáv `#bekot`, B billentyű séta közben is; keresés, csoportszűrő, élő érték, `H.show` / „Megmutatás”). Csak néz, a dokumentumot nem módosíthatja. A hálózatokat a `netsOf` (`fal/model.js`) adja, a `wallIo` is ezt használja. Új sorkapocs- vagy sziget-elemnél nézd meg, a
megfelelő csoportba kerül-e. A Gyakorlófalon is él. Teszt: `tests/ui_bekotesek.py`.
A kábelek színe, a Q / C / görgő / jobb gomb szerepe ugyanaz, mint a falon. Példák: `mester/examples.js` (a `mester.test.js` mindet ellenőrzi). Teszt: `tests/mester.test.js`, `tests/ui_mester.py`, `tests/ui_mester_studio.py`.
**HMI-elem** (Gyár 0.9.0, Studio 0.19.0 – a felhasználó kérésére, 2026-12-24: „legyen egy lehelyezhető HMI elem … ami a stúdióból kommunikál”, a falon bekötve, „mint való életben”): `hmi`
a csarnokban (állványos, bekötés nélkül) és a falon. A Studióban tervezett HMI-panel vagy webes HMI képei futnak rajta, élő értékekkel, érintéssel. Közös kód: `factory/src/hmi.js` – `HmiClient` (elemenként egy: 100 ms-os
lekérdezés egyszerre egy kéréssel, íráslista, lenyomott gomb elengedése megszakadás után is, számbillentyűzet), `paintScreen` (a `hmi.js` objektumai és kinézetei vászonra; **új objektum vagy kinézet ide is kerüljön**), `HmiSet`, `hmiMirror`
(kezelhető tükör a Tulajdonságok lapon és nagyban). Elem `hmi` paramétere = a HMI azonosítója, üres = automatikus (`chooseHmi`). Kérés: `{ id, sig, seq, idx, w }` → `{ sig, model }` (eltérő aláírásnál) vagy `{ vals }`; kiszolgálja a
`T.hmiServe` (`hmisOf`, `compileHmiOf`, `hmiRead`, `hmiWrite` – csak írható változó): a Studio a `gyarlink.js` `hmi` üzenetével, a beépített PLC helyben (`SoftPlc.hmi`). A Studio csak a letöltött programhoz tartozó HMI-t adja (`gyarHmi`: a program CRC-je
szerint; változás után a letöltéskori kép marad, amíg újra le nem töltik), és csak a szimulátort írja. A panel állapotbájtját (%IB) a Gyár hajtja (`marks`: 0 rendben, 1 nem válaszol).
Falon: L+ / M (`loads` 'P') és **hálózati kábel** – új csatlakozófajta, `kind: 'net'` (egy aljzatba egy kábel; a `kind !== 'air'` / `=== 'el'` vizsgálatoknál figyelj rá) – vagy RS485, aszerint, hogy a panel a projektben hogyan csatlakozik
(`WallSim.hmiWhy`: hiányzó, felcserélt vagy feszültség alatti vezeték is). A PLC-ken ezért van RS és NET csatlakozó; `halozat` = hálózati kapcsoló, csak 24 V-tal továbbít. A kijelző `ops` tétele `screen: true` (`pick` → `uv`); ha nincs kapcsolat, a kijelzőnél fogva is mozgatható. Példa: `addPanel` (examples.js).
**RS485-kábel** (Gyár 0.9.1, a felhasználó kérésére, 2026-12-24): `kind: 'bus'`, kulcs `RS` (`bus()` a parts.js-ben; lila keret, A zöld, B piros): egy kábel = csavart érpár lila köpenyben (`FalView.pair` rajzolja a kibújó ereket), egy
csatlakozóba legfeljebb 2 (`MAX_BUS`), így a busz eszközről eszközre fűzhető. A szimulációban két csomópont (`RS.A`, `RS.B`), `cable.swap` = felcserélt erek (hibakeresés gyakorlásához); `WallSim.rtuWhy(elem, plc)` bármely RS485-ös elemre megmondja, eljut-e
hozzá a busz. A 0.9.0-s két külön A/B vezetéket a `pairWires` betöltéskor egy kábellé alakítja. A hálózati csatlakozó és kábel sötétzöld.
**A szoba klímája** (Gyár 0.10.0, Studio 0.20.0 – a felhasználó kérésére, 2026-12-24: „a kis szobában egy párásító meg egy kis olaj radiátor … az XY-MD02 alapján”): `src/fal/room.js` = a tanműhely levegője
(hőmérséklet, páratartalom, az olaj hőtárolása; `doc.room` = nyugalmi értékek és a szoba órájának gyorsítása, alap 20×). Falra tehető elemek: `xymd02` (24 V + RS485, `slave`, `baud`; `regs(fc, reg, qty, st)` = Modbus-regiszterek,
hibánál a kivétel kódja; `tdd` = a Studio eszközleírója), `radiator` és `parasito` = kapcsolt konnektorok (`mains`, `room: 'heat' | 'mist'`), maguk a készülékek a faltól balra állnak (`FalView.climate`/`showRoom`). **Busz**: a letöltött programkép
Modbus-tételeit a `T.busOf` adja (Studio: `info` üzenet `plcs[].bus`, beépített PLC: `SoftPlc.modbus`); a `WallSim.field` a tételenkénti időközzel felel rájuk, az adat és az állapotbájt (0 / 1 / 2 / 0x80 + kód) a PLC %I-területére kerül
(`c.bus`), STOP-ban is. Amit a Studióban másik szimulált PLC szolgál ki, azt a Gyár nem írja. Hiba oka: `busWhy` (táp, `rtuWhy`, sebesség), az Ellenőrzés az azonos címet és a nem kérdezett címet is jelzi. Új terepi eszköz: `PARTS` tétel `regs`-szel és `tdd`-vel;
az `exportWall` terepi eszközként viszi át a projektbe. Példa: „A szoba klímája”.
**Szellőztetés** (Gyár 0.11.0, a felhasználó kérésére, 2026-12-24: „a párásítás és fűtés ellentéteként szellőztetés is legyen … a szoba 35% és 10C°-ra törekedjen klassan visszaesni”): `szellozteto` (`room: 'vent'`, légáram m³/h) = a falba
épített ventilátor konnektora (`FalView.fan`, forgó lapátok); a friss levegő állapota a szoba nyugalmi értéke (`t0`, `rh0`; alap 10 °C, 35 %), ezért a szellőztetés ugyanoda viszi a szobát, ahová magától is visszaáll, csak sokkal gyorsabban. `doc.room.v` = 2: a régi fal
változatlanul hagyott 16 °C-a betöltéskor 10 lesz. A példa programja 2 °C / 6 % túllépésnél szellőztet, közben nem párásít; a HMI-ről kézzel is indítható.
**Éles kép** (Gyár 0.12.1, a felhasználó hibajelentése, 2026-12-24: a falon „mindennek az éle, ha nem közvetlen közelről nézed, el van mosódva”, a csarnokban nem): a fal lassú gépen a képernyő felbontása
alá (akár 0,67×) lépett vissza. A felbontást magától **soha** ne csökkentsd; helyette `FalView.eco` (kisebb, ritkábban frissülő árnyéktérkép). Kézi választás: Képélesség (`#fal-fine`, `FINES`). A vászon mérete a
fizikai képpontokhoz igazodik (`View.resize`, `device-pixel-content-box`), így 125 / 150 %-os nagyításnál sem méretezi át a böngésző.
**Klímavezérlők ipari hálózaton** (Gyár 0.12.0, Studio 0.21.0 – a felhasználó kérésére, 2026-12-24: „maradjon meg ez az egyszerű mód is viszont legyen egy összetettebb verzió is ahol alapból keljen a vezérlőnek egy táp plusz külön kapcsolgatás is és tudjon
ipari kommunikálni”, Ethernettel és switchcsel): `futesvez`, `paravez`, `szellvez` (`controller()` a parts.js-ben) = L+/M táp + EN engedélyező jel (`loads` 'P', 'E') + RS485 / NET; `vez` busz | helyi, `slave`, `baud`, `ip` (`kind: 'ip'` paraméter). A működésük a
core.js-ben van, közös a Studióval: `SIM_DEVS`, `simDevice` / `simDevStep` / `simDevPdu` (FC04 0 állapotszó, 1 teljesítmény; FC06/16 0 alapjel; 3 s írás nélkül 0). Hővédelem 90 / 60 °C olajnál. A `WallSim.field` a `T.busOf` `tcp` listájára is felel (IP szerint, `ethWhy`/`netWhy`:
kábel a feszültség alatti switcheken át, csak Táltos SIM-ről), írni csak RUN-ban ír (`outByte` = a PLC %Q-ja). `halozat` = Ipari switch, 5 vagy 8 port. A konnektorok teljesítménye nagyobb (radiátor 3000 W, párásító 1500 g/h); a szoba számítása szándékosan egyszerű maradt, csak a radiátor
hőleadása nő a névleges teljesítménnyel. A paletta sormagassága a sorok számából adódik. Átadás: `bindField`, `bindSwitches`. Példa: „A szoba klímája, ipari hálózattal”.
Teszt: `tests/factory.test.js`, `tests/gyakorlofal.test.js`, `tests/gyar_hmi.test.js` (CI-ben is), `tests/ui_gyar_klima.py`, `tests/ui_gyar_vezerlok.py`, `tests/ui_walk.py`, `tests/ui_factory.py`, `tests/ui_gyarlink.py`, `tests/ui_gyakorlofal.py`, `tests/ui_gyar_hmi.py`.

## Tesztek (minden változtatás után)
```
(cd factory && npm ci && npm run build) && node tests/factory.test.js && node tests/gyakorlofal.test.js && node tests/gyar_hmi.test.js && node tests/mester.test.js && node tools/build.js && python3 tests/ui_factory.py /tmp/shots && python3 tests/ui_walk.py /tmp/shots && python3 tests/ui_gyarlink.py /tmp/shots && python3 tests/ui_gyakorlofal.py /tmp/shots && python3 tests/ui_gyar_hmi.py /tmp/shots && python3 tests/ui_gyar_klima.py /tmp/shots && python3 tests/ui_gyar_vezerlok.py /tmp/shots && python3 tests/ui_mester.py /tmp/shots && python3 tests/ui_mester_szereles.py /tmp/shots && python3 tests/ui_csatorna.py /tmp/shots && python3 tests/ui_mester_studio.py /tmp/shots && python3 tests/ui_bekotesek.py /tmp/shots     # Táltos Gyár
node tests/core.test.js && node tests/blocks.test.js && node tests/flasher.test.js && node tests/link_serial.test.js && node tests/arduino_order.test.js && node tests/avrflash.test.js && node tests/bridge.test.js && node tests/gyarreal.test.js
g++ -O2 -std=c++17 -I firmware/TaltosPLC_Runtime tests/vm_host.cpp -o tests/vm_host && node tests/cross_check.js 400
g++ -O1 -std=gnu++17 -I tests/fw_sim -I firmware/TaltosPLC_Runtime tests/fw_sim/main.cpp -o tests/fw_sim/fw_sim && node tests/firmware_protocol.test.js
node tools/build.js
python3 tests/ui_smoke.py /tmp/shots && python3 tests/ui_edit.py /tmp/shots && python3 tests/ui_ladder.py /tmp/shots && python3 tests/ui_features.py /tmp/shots && python3 tests/ui_blocks.py /tmp/shots && python3 tests/ui_flash.py /tmp/shots && python3 tests/ui_tia.py /tmp/shots && python3 tests/ui_move.py /tmp/shots
python3 tests/ui_hmi.py /tmp/shots && python3 tests/ui_hmi_web.py /tmp/shots && python3 tests/ui_netconn.py /tmp/shots && python3 tests/ui_devices.py /tmp/shots && python3 tests/ui_wifi.py /tmp/shots && python3 tests/ui_modbus.py /tmp/shots && python3 tests/ui_netview.py /tmp/shots && python3 tests/ui_define.py /tmp/shots && python3 tests/ui_hmi2.py /tmp/shots && python3 tests/ui_instr.py /tmp/shots && python3 tests/ui_arrays.py /tmp/shots && python3 tests/ui_panel.py /tmp/shots && python3 tests/ui_comm.py /tmp/shots && python3 tests/ui_remote_io.py /tmp/shots && python3 tests/ui_addr.py /tmp/shots && python3 tests/ui_io_flash.py /tmp/shots && python3 tests/ui_grid.py /tmp/shots && python3 tests/ui_layout.py /tmp/shots && python3 tests/ui_expand.py /tmp/shots && python3 tests/ui_ipcfg.py /tmp/shots && python3 tests/ui_docs.py /tmp/shots && python3 tests/ui_pgparams.py /tmp/shots && python3 tests/ui_scroll.py /tmp/shots && python3 tests/ui_xref.py /tmp/shots && python3 tests/ui_struct.py /tmp/shots && python3 tests/ui_clock.py /tmp/shots && python3 tests/ui_irq.py /tmp/shots && python3 tests/ui_inst.py /tmp/shots && python3 tests/ui_simcpu.py /tmp/shots && python3 tests/ui_simdev.py /tmp/shots && python3 tests/ui_spaces.py /tmp/shots && python3 tests/ui_devblocks.py /tmp/shots && python3 tests/ui_cols.py /tmp/shots && python3 tests/ui_sort.py /tmp/shots && python3 tests/ui_ext.py /tmp/shots && python3 tests/ui_twoboards.py /tmp/shots && python3 tests/ui_tables.py /tmp/shots && python3 tests/ui_watch.py /tmp/shots && python3 tests/ui_gyarreal.py /tmp/shots
(cd desktop && npm install) && NODE_PATH=$(npm root -g) xvfb-run -a node tests/ui_desktop.js /tmp/shots     # a két asztali alkalmazás
g++ -O1 -std=c++17 -I firmware/TaltosPLC_Runtime -I firmware/TaltosHMI_Panel tests/panel_link.test.cpp -o tests/panel_link && tests/panel_link
g++ -O1 -std=c++17 -Wall -I firmware/TaltosPLC_Runtime -I firmware/TaltosIO_Nano tests/tio_link.test.cpp -o tests/tio_link && tests/tio_link
sh tests/panel_ui/run.sh /tmp/shots     # LVGL_DIR / AJ_DIR: az lvgl 9.2.2 és az ArduinoJson 7 forrása
```
A UI-tesztek Playwrightot és a `/usr/bin/google-chrome`-ot használják; a képernyőképeket érdemes meg is nézni.
A Studio kezdőlappal indul: a tesztek `window.TaltosStudio.loadProject(window.TPLC.createProject(), '')`-vel töltenek be projektet.
A `ui_hmi_web.py` a PLC-n futó HMI-oldalt valódi böngészőben, a PC-s firmware hálózati magjával teszteli (`tests/hmi_bridge.js` híd).
Firmware-szintaxis gyorsan: `g++ -fsyntax-only -std=gnu++17 -I tests/mock_arduino -I firmware/TaltosPLC_Runtime -x c++ firmware/TaltosPLC_Runtime/TaltosPLC_Runtime.ino`.
A valódi ESP32-fordítást a GitHub Actions végzi (4 lap).

## Kiadás és terjesztés
- Push a `main` ágra → Actions-építés (tesztek, firmware 4 lapra), majd **GitHub Pages**
  (https://taltosmuvek.github.io/TaltosPLC/, a Gyár a `gyar/` alatt: webes változat + `firmware/` csomag; a felhasználó ezen tesztel). Egyetlen workflow: `build.yml`.
- `v*` címke → GitHub Release az exe-kkel és a firmware-rel.
- **Windows-telepítő csak külön indításra** (a felhasználó kérésére, 2026-12-29: szól, ha mehet): Actions → „Építés és tesztek” → Run workflow a `main` ágon
  (`workflow_dispatch`); a PR-eken és a main-pushnál a `windows` job kimarad, így a Windowsos próbák is csak ilyenkor futnak. Ez GitHub Release-t is ad (`v<desktop/package.json verzió>`, „Latest”; azonos verziónál a fájlok
  cserélődnek) – állandó link: `releases/latest/download/TaltosPLC-Studio-telepito.exe` (verziószám nélküli másolat; hordozható: `…-hordozhato.exe`).
- Verziószám: Studio = `core.js` `VERSION` + `desktop/package.json`; firmware = `TPLC_FW_VERSION` (külön emelendő, ha a firmware változik).
- Hibajelentések: GitHub Issues (`hiba` / `ötlet` sablon); a Studio Súgó → Hibajelentés… diagnosztikát másol.

## Ütemterv (a felhasználóval egyeztetve, 2026-12-06)
1. **Most:** szimulátoros tesztelés, a felhasználó hibajelentései alapján javítás.
2. **ESP-teszt** (ESP32-C6 SuperMini): I/O, USB-kapcsolat, flash, ciklusidő mérése.
   2026-12-07: firmware-telepítés, online kapcsolat, letöltés, BOOT gomb → TON → kék LED rendben.
   Tanulság: Windows usbser.sys alatt az RTS csak DTR-hívással jut ki (lásd `flasher.js` setRTS, `link.js` releaseLines).
3. ✓ **Egygombos firmware-telepítés** a Studio-ból (saját feltöltő, `flasher.js`, 0.2.1) – valódi C6 SuperMinin, Windows + Chrome alatt működik (2026-12-07).
4. **Szoftveres biztosítékok:** bemeneti pergésszűrés, watchdog, remanens adatok, biztonságos indulás/leállás; WiFi.
5. **TIA-funkciók átemelése** a tananyag szerinti sorrendben + megfelelőségi tesztprojekt (TIA vs TaltosPLC).
   Közben indul a hardvertervezés.
6. **Saját hardver – termékcsalád**, mint az S7-1200 CPU-változatai: hordozólap (breakout) + ház, előre definiált
   I/O-val. Az első változat a **C6 SuperMini** modulra épül (foglalatba dugva). Védelmek: ESD, túlfeszültség,
   tranzisztoros kimenetek, leválasztás. Később kis kijelző. A Studio eszközkonfigurációja ekkor TIA-szerű
   **hardverkatalógus** lesz (CPU-típus kiválasztása rögzített I/O-val; a szabad GPIO-kiosztás haladó profil marad).
7. **Vezetékes Ethernet** (programletöltés és online kapcsolat, mint az S7-1200-nál). C6-on SPI-s W5500-zal.
   Megjegyzés: böngészőből nem nyitható nyers TCP, és https oldalról ws:// sem → Ethernethez az asztali (Electron)
   alkalmazás vagy a PLC által kiszolgált Studio-oldal kell.
   **Táltos S3EC – a következő fizikai hardver a C6C után** (név és sorrend: a felhasználó döntése, 2026-12-25; E = Ethernet-port, C = soros
   port, RS485; korábban „Ethernetes S3C” néven szerepelt, a Táltos S3C az Ethernet nélküli változat marad). Műszaki terv (2026-12-14): W5500 SPI-n, takarékos bekötés (CS = GPIO0 felhúzóval, RST az EN-ről, INT nélkül,
   SCLK/MOSI/MISO 3 lassú bemenet helyén, a gyors 1/2/10/11 marad) → 9 DI / 10 DO / 4 AI; a kieső bemeneteket **MCP23017**
   I2C-s bővítő (0x20, az ADS1115 buszán) pótolja; ez a változat **nem kap OLED-et**. Az I/O-bővítőt a firmware-nek kezelnie kell.
   Első hordozólap – eddigi döntések: tápfeszültség valószínűleg **24 V DC**, lehetőleg **12 V-ról is** működjön;
   **2 analóg bemenet** (háromvezetékes érzékelőkhöz) már az első változaton; kimenetek **MOSFET-es, pozitív oldalt
   kapcsoló (high-side, PNP-jellegű)**. Nyitott: leválasztás, az analóg jel típusa (0–10 V / 4–20 mA / PT100).
   Nagyobb CPU-változat (jövő, 2026-12-07): **ESP32-S3** DevKitC-1 (Hestore: ESP32-S3-DEV-N16R8; R8-nál GPIO35–37 foglalt)
   sok I/O-hoz, gyors számlálóhoz (PCNT, 4 db) és impulzuskimenethez (RMT, FastAccelStepper) – gyors optó (6N137/H11L1)
   és külön gyors push-pull kimenetek kellenek. Addig a C6 SuperMini marad a tesztlap.
8. **HMI-tervező** (mint a TIA WinCC) és **ipari kommunikáció** (Modbus RTU/TCP, MQTT / Home Assistant).
   ✓ 0.3.0 (2026-12-08): PLC által kiszolgált webes HMI WiFin, tervező a Studióban, felhasználók + kihívás–válasz belépés.
   Következő lehet: riasztások, trendek, több képernyőelem; Ethernet (W5500) ugyanezzel az API-val.
   ✓ 0.5.0 / fw 0.3.9 (2026-12-10): Modbus RTU master (RS485, XY-MD02 hőmérséklet/pára érzékelők) – első éles teszt:
   szoba hőmérséklet- és páraszabályozása a C6-tal. Következő: MB_MASTER-szerű utasítás, Modbus TCP, MQTT.
   ✓ 0.6.0 / fw 0.5.0 (2026-12-15): eszközök közti kommunikáció – TáltosBus (RTU) és TáltosNet (TCP, WiFin) master–slave, PUT/GET.
   Következő: valódi lapos TCP-teszt, W5500-as Ethernet a `netUp()` mögé, MQTT.
   ✓ 0.8.0 / fw 0.6.0 (2026-12-16): programletöltés, online kapcsolat és firmware-frissítés (OTA) WiFin, mérnöki hozzáféréssel.
   ✓ 0.5.0 (2026-12-10): eszközleírók (.tdd, GSD-szerű) + leíró-szerkesztő, terepi eszközök a hálózati nézetben (húzás,
   bekötés, címkiosztás). Következő: online slave-cím átírása a PLC-n át (a leíró `config.slaveReg`-je), Modbus TCP.
   ✓ 0.4.0 (2026-12-08): TIA-szerű projektkezelés – kezdőlap, üres projekt, eszközkatalógus korlátokkal, több PLC egy
   projektben, opcionális HMI-eszköz, Eszközök és hálózatok nézet (a hálózati funkciók helye, még nem él).
9. **Táltos Gyár – folyamatszimulátor** (a felhasználó ötlete és névválasztása, 2026-12-11; a digitális iker / gyár- és pneumatika-szimulátorok mintájára
   – idegen terméknevet a felületre és a terméknévbe ne vigyünk). Gépi folyamatok virtuális modellje a PLC-program
   kipróbálásához: munkahengerek (egy/kétoldali, 5/2 és 5/3 szelepek, véghelyzet-érzékelők), szállítószalagok, darabok,
   adagoló, emelő, érzékelők (induktív, optikai, közelítő), nyomógombok/jelzőlámpák, később analóg (tartály, szint, hőmérséklet).
   Tervezett lépések:
   a) **2D** (felülnézet / pneumatikus kapcsolási rajz), egyszerű fizikával – a Studióba építve vagy külön lapon, ugyanabban a buildben;
   b) **I/O-hozzárendelés**: a modell érzékelői → %I, beavatkozói ← %Q (vagy M/DB), a változótáblából választva;
   c) vezérlés a **beépített szimulátorból** (a VM folyamattükrével, ciklushatáron cserélve – determinisztikus, tanuláshoz ez az alap);
   d) **fizikai PLC rákapcsolása** USB-n (a Studio a híd): új firmware-mód, amelyben a bemeneteket a PC adja (a lábak helyett),
      a kimeneteket visszaolvassuk – szándékosan USB-hez kötve, hálózaton nem (a HMI-biztonsági modell érintetlen);
      később külön **I/O-doboz** (ESP + 24 V-os illesztés), hogy a valódi PLC vezetéken kapja a szimulált jeleket;
   e) **3D** nézet (Three.js + egyszerű merevtest-fizika), kész példafeladatokkal (válogató szalag, raktár, keverőtartály) és
      hibainjektálással (beragadt érzékelő, lassú henger) – oktatásban ez adja a legtöbbet.
   **Döntés (2026-12-11): önálló program** („Táltos Gyár”), de ugyanebben a repóban (`factory/`), a `core.js`-t (VM, protokoll)
   közösen használva; saját build (`dist/TaltosGyar.html`, Pages alútvonal) és saját Electron-exe. Javasolt első lépés (MVP):
   2D jelenetszerkesztő (szalag, henger + szelep, érzékelők, darabforrás/-nyelő) + futtatás beágyazott VM-mel (a `.taltos`
   projektet betöltve), utána a Studióval élő kapcsolat, majd 3D nézet ugyanarról a modellről, végül fizikai PLC USB-n.
   ✓ Gyár 0.1.0 (2026-12-23): a 2D-s lépés kimaradt (a felhasználó kérésére rögtön voxeles 3D), szabad építés, `.tgyar`, beépített PLC,
   válogatószalag. ✓ Gyár 0.2.0: élő kapcsolat a Studióval, ütközésvizsgálat. ✓ Gyár 0.3.0: görgős pályák, fordítóasztal, emelő,
   felső érzékelő, saját munkadarabok. ✓ Gyár 0.4.0: döntött pálya, színérzékelő. ✓ Gyár 0.5.0: Gyakorlófal (pneumatika, villamos bekötés). ✓ Gyár 0.6.0: további szelepek, rajzjelek, hangok a csarnokban. ✓ Gyár 0.7.0: szimulált, sok I/O-s PLC. ✓ Gyár 0.8.0: séta a csarnokban, járószintek, állítható jelzőoszlop. ✓ Gyár 0.9.0: HMI-elem. ✓ Gyár 0.10.0: a szoba klímája (RS485-ös érzékelő, olajradiátor, párásító). ✓ Gyár 0.11.0: szellőztetés. ✓ Gyár 0.12.0: klímavezérlők ipari hálózaton, switch. ✓ Gyár 0.13.0: Windows-alkalmazás, valódi PLC USB-n. ✓ Gyár 0.14.0: SCARA robot, kétfeles doboz. ✓ Gyár 0.15.0: húzható robotpontok, építés séta közben, átrakás különböző magasságok között. ✓ Gyár 0.16.0: Mester mód (szabad építés). ✓ Gyár 0.17.0: kis szekrények, I/O szigetek, kábelcsatornák, állítható hengerek. ✓ Gyár 0.18.0: távoli I/O. ✓ Gyár 0.19.0: oldalára szerelt kábelcsatorna, tápelosztó. ✓ Gyár 0.20.0: kis szerelőlap más elemeken. ✓ Gyár 0.21.0: tömör kábelcsatornák, bilincs az elemeken. ✓ Gyár 0.22.0: szabadon lógó kábelek, egyféle kábelcsatorna, 8 csatornás I/O szigetek. ✓ Gyár 0.23.0: csatornaválasztás görgővel, egymásba csúsztatható csatornák. ✓ Gyár 0.24.0: kábelcsatornák több szintben. ✓ Gyár 0.25.0: távoli I/O eszköznévvel. ✓ Gyár 0.26.0: Bekötések áttekintő. ✓ Gyár 0.27.0: M8-as csatlakozók, magától rendező vezetékcsatornák, állvány nélküli érzékelők. ✓ Gyár 0.28.0: gyorsabb kábelmozgatás, hurokmentes rendezés, közös nézet a séta és a szabad kamera közt. ✓ Gyár 0.29.0: kábelcsatornák illesztése és átvezetője, beállítás lerakás előtt, gyorsabb rajzolás. Következő: a Mester mód kampánya (a felhasználó próbája után), analóg elemek, több elem.
