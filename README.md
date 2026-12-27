# TaltosPLC

Nyílt forráskódú, **TIA Portal-szerű PLC programozó környezet** és **ESP32 alapú PLC** –
ipari automatizálás oktatására és otthoni automatizálásra.

![TaltosPLC Studio](docs/screenshot.png)

## Mit tud a 0.2-es verzió?

**TaltosPLC Studio** (programozó felület)
- Projektnavigátor, eszközkonfiguráció, PLC-változótábla, megfigyelő- és kényszerítőtáblák
- **Programblokkok:** OB1 (főciklus), OB100 (indítás), **FC**, **FB + példány-DB**, **globális DB** – blokk-interfész
  (Input/Output/InOut/Static/Temp/Return), `#lokális` és `"DB".változó` hivatkozás, FB-n belüli időzítők példányonként
- **LAD (létra)** és **FBD (funkcióblokk)** szerkesztő – ugyanaz a program mindkét nézetben
- Húzd-és-ejtsd utasításlista a TIA Portal V20 „Basic instructions” szerkezetében
- TIA-s gyorsbillentyűk (Shift+F2/F3/F7/F8), operandus-szerkesztés Tab-bal, „változó definiálása”
- Fordítás hibalistával, visszavonás/újra, másolás/beillesztés, automatikus mentés
- **Beépített szimulátor (PLCSIM-szerű)**: kapcsolók, nyomógombok, analóg csúszka, LED-ek
- **Online megfigyelés**: zöld áramút, élő értékek, időzítők/számlálók belső állapota
- Letöltés USB-n az ESP32-re, RUN/STOP/MRES, diagnosztika, online ≡ offline összehasonlítás
- Példaprojektek: öntartás, közlekedési lámpa, darabszámlálás, analóg skálázás

**Utasítások**: bitlogika (érintkezők, tekercsek, S/R, SR/RS, P/N élek, R_TRIG/F_TRIG, SET_BF/RESET_BF),
időzítők (TP, TON, TOF, TONR), számlálók (CTU, CTD, CTUD), összehasonlítók (==, <>, >=, <=, >, <, IN_RANGE, OUT_RANGE),
matematika (ADD, SUB, MUL, DIV, MOD, NEG, INC, DEC, ABS, MIN, MAX, LIMIT, SQR, SQRT), MOVE,
konvertálás (CONV, ROUND, TRUNC, CEIL, FLOOR, NORM_X, SCALE_X), szó-logika (AND, OR, XOR, INV),
léptetés (SHL, SHR, ROL, ROR), programvezérlés (JMP, JMPN, LABEL, RET).

**TaltosPLC Runtime** (ESP32 firmware)
- Bájtkódot futtató virtuális gép – letöltéskor nincs újrafordítás, pár tized másodperc
- Siemens-szerű memóriamodell: %I, %Q, %M (big-endian szavak, mint az S7-ben)
- Program a flash-ben, áramszünet után automatikus RUN; hiba esetén kimenetek kikapcsolva
- Analóg bemenet 0..27648 tartományban (Siemens-konvenció), állapotjelző RGB LED
- Támogatott lapok: Táltos C6C (prototípus), nyers lapként ESP32-C3 SuperMini, ESP32-C6 SuperMini, ESP32-S3 DevKitC, ESP32 DevKit (WROOM);
  a nyers lapokhoz bővítők vehetők fel ajánlott lábkiosztással (RS485, analóg bemenet, tápkimaradás-érzékelő; vezetékes Ethernet az ESP32-S3 és a WROOM lapon; az I/O-bővítő egyelőre csak a szimulátorban működik)

## Kipróbálás böngészőben (telepítés nélkül)

**https://punciuszgrimbusz.github.io/TaltosPLC/** – mindig a legfrissebb változat. Chrome-ban, Edge-ben és
Firefox 151+ alatt az ESP32-höz is tud kapcsolódni USB-n (Firefoxszal még nem teszteltük).

Hibát találtál? Súgó → **Hibajelentés…** → másold ki a diagnosztikát, és nyiss egy
[hibajelentést](https://github.com/punciuszgrimbusz/TaltosPLC/issues/new/choose).

## Kézikönyvek

- [PUT/GET – adatcsere két PLC között TáltosNeten](docs/PUT_GET_kezikonyv.md) – lépésről lépésre: IP-cím a projektben,
  közös alhálózat, kapcsolat, GET/PUT utasítás, letöltés, megfigyelés, hibakeresés. A Studióban: Súgó → **PUT/GET kézikönyv**.
- [Eszközök funkcióblokkjai](docs/Eszkozblokkok_kezikonyv.md) – terepi eszköz vezérlése kész FB-vel.
- [Hálózati eszközök kommunikációs leírása](docs/Eszkozkommunikacio_kezikonyv.md) – a klímavezérlők és az XY-MD02 regiszterei,
  állapotszava, hibakódjai és bekötése, és hogyan írj hozzájuk saját FB-t.

## Gyors indulás (Windows)

1. Töltsd le a legújabb építést: **Actions → Építés és tesztek → TaltosPLC-Windows** (vagy a Releases oldalról).
   - `TaltosPLC-Studio-…-telepito.exe` – telepíthető asztali alkalmazás
   - `TaltosPLC-Studio-…-hordozhato.exe` – telepítés nélkül futtatható
   - `TaltosGyar-telepito.exe` / `TaltosGyar-hordozhato.exe` – a Táltos Gyár (folyamatszimulátor) önálló alkalmazásként
   - `TaltosPLC-webes-inditoval.zip` – Edge/Chrome-ban futó változat
2. A firmware feltöltése az ESP32-re (egyszer): Studio → **PLC → Firmware telepítése…** → *Telepítés*.
   Arduino IDE nem kell; a Studio a lap gyári bootloaderén keresztül írja fel és ellenőrzi (MD5).
   (Haladó út továbbra is: Arduino IDE 2, `firmware/TaltosPLC_Runtime/TaltosPLC_Runtime.ino`, **USB CDC On Boot: Enabled**.)
3. Studio: induláskor válaszd a **PLC-teret** (a **Gyakorlótér** hardver nélküli: szimulált PLC, Táltos Gyár), majd *Célrendszer → ESP32 (USB) → Online kapcsolat → Letöltés*.

## Felépítés

```
app/                 TaltosPLC Studio (HTML/JS, keretrendszer nélkül)
  src/core.js        adatmodell, utasításkészlet, fordító, szimulátor VM, protokoll-keretezés
  src/render.js      LAD és FBD rajzolás (SVG)
  src/link.js        kommunikáció a PLC-vel (Web Serial)
  src/ui.js          felület
firmware/TaltosPLC_Runtime/
  tplc_vm.h          a virtuális gép C++-ban (bitre azonos a szimulátorral)
  TaltosPLC_Runtime.ino  ESP32 runtime: lábak, soros protokoll, tárolás
desktop/             Electron asztali alkalmazás
factory/             Táltos Gyár: önálló voxeles 3D folyamatszimulátor (webes: …/TaltosPLC/gyar/)
launcher/            Windows indító a webes változathoz
tests/               egységtesztek, JS<->C++ keresztellenőrzés, firmware protokollteszt, felület-tesztek
tools/build.js       egyfájlos változat: dist/TaltosPLC.html
```

## Fejlesztés

```
node tests/core.test.js                       # egységtesztek
g++ -O2 -std=c++17 -I firmware/TaltosPLC_Runtime tests/vm_host.cpp -o tests/vm_host
node tests/cross_check.js 400                 # 400 véletlen program: JS és C++ VM egyezik-e
g++ -O1 -std=gnu++17 -I tests/fw_sim -I firmware/TaltosPLC_Runtime tests/fw_sim/main.cpp -o tests/fw_sim/fw_sim
node tests/firmware_protocol.test.js          # a firmware PC-n futtatva, valódi protokollal
node tests/flasher.test.js                    # firmware-feltöltő ál-ROM-bootloaderrel
node tools/build.js                           # dist/TaltosPLC.html
```

## Ütemterv

- **0.2** – ✓ FC, FB + példány-DB, globális DB, OB100, ✓ firmware telepítése egy gombbal a Studio-ból (0.2.1)
- **0.3** – remanens változók, watchdog, WiFi (letöltés és megfigyelés kábel nélkül), NTP óra és időprogramok
- **0.4** – HMI szerkesztő és kezelőpanel (ESP32 kijelző és web), Modbus RTU/TCP, MQTT / Home Assistant
- **következő saját hardver** – a Táltos C6C után a **Táltos S3EC**: ESP32-S3 alapú PLC Ethernet-porttal (E) és RS485 soros porttal (C)
- **később** – további saját PLC hardver (24 V I/O modulok, DIN-sín), PID, további utasítások

---
A SIMATIC, STEP 7 és TIA Portal a Siemens AG védjegyei. A TaltosPLC független projekt, nem kapcsolódik a Siemenshez.
Licenc: MIT
