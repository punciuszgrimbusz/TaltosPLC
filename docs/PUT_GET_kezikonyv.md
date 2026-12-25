# Táltos PUT/GET kézikönyv – adatcsere két PLC között TáltosNeten

*Lépésről lépésre haladó útmutató a TaltosPLC Studióhoz (Studio 0.10.7-től, firmware 0.9.0-tól)*

Ebben a gyakorlatban két PLC beszélget egymással WiFin: a **PLC_C6C** (Táltos C6C) másodpercenként kiolvassa a
**PLC_S3** (ESP32-S3 DevKitC nyers lap) egyik adatblokkját (**GET**), és egy nyomógomb állapotát beírja a PLC_S3 memóriájába (**PUT**),
ahol az egy lámpát kapcsol. A lépések ugyanazok, mint az ipari PLC-knél: hálózati cím a projektben, közös alhálózat,
kapcsolat a kapcsolattáblában, engedély a partneren, utasítás a programban, letöltés, megfigyelés.

> **Gyorsan, ha már csináltál ilyet:** (1) mindkét PLC-nek IP-cím a projektben, egy alhálózatban; (2) a partneren
> *Eszközkonfiguráció → Védelem és biztonság → PUT/GET-hozzáférés engedélyezése*; (3) a partner DB-jén *Optimalizált
> elérés* ki; (4) a kliens programjában GET/PUT doboz → a doboz sarkában lévő ikon → *Kapcsolati paraméterek*: partner
> kiválasztása (az ID magától W#16#100 lesz) → *Blokkparaméterek*: a partner kezdőcíme + hossz, a saját változó;
> (5) fordítás, mindkét PLC letöltése, ERROR / STATUS figyelése.

> **Nincs még két PLC-d?** Az egész feladat kipróbálható a beépített **szimulátorban**: a projekt minden szimulált PLC-je
> ugyanúgy cserél adatot, mint a valódiak. A 9. fejezet szerint érdemes ott kezdeni. A gyakorlat két C6C-vel (vagy
> bármely két választható CPU-val) is ugyanígy megy. A Táltos S3 még tervezett hardver, ezért itt egy ESP32-S3 nyers lap szerepel.

---

## Tartalom

1. [Mi a PUT/GET, és mikor használjuk?](#1-mi-a-putget-és-mikor-használjuk)
2. [Amire szükség van](#2-amire-szükség-van)
3. [A projekt és a két PLC](#3-a-projekt-és-a-két-plc)
4. [IP-cím a projektben, közös alhálózat](#4-ip-cím-a-projektben-közös-alhálózat)
5. [A partner: PUT/GET-engedély a védelmi beállításoknál](#5-a-partner-putget-engedély-a-védelmi-beállításoknál)
6. [A kapcsolat létrehozása: kapcsolati paraméterek](#6-a-kapcsolat-létrehozása-kapcsolati-paraméterek)
7. [A GET és a PUT utasítás paraméterei](#7-a-get-és-a-put-utasítás-paraméterei)
8. [A mintaprogram](#8-a-mintaprogram)
9. [Próba a szimulátorban](#9-próba-a-szimulátorban)
10. [A WiFi-hálózat előkészítése a valódi PLC-ken](#10-a-wifi-hálózat-előkészítése-a-valódi-plc-ken)
11. [Letöltés](#11-letöltés)
12. [Megfigyelés](#12-megfigyelés)
13. [Hibakeresés](#13-hibakeresés)
14. [Összefoglaló ellenőrzőlista](#14-összefoglaló-ellenőrzőlista)

---

## 1. Mi a PUT/GET, és mikor használjuk?

A **GET** utasítás egy másik PLC memóriájából **olvas**, a **PUT** egy másik PLC memóriájába **ír**. Mindkettőt a saját
programunk indítja (a **REQ** bemenet felfutó élére), a partner programjában ehhez semmit nem kell írni – elég, ha a
partner **megengedi** a hozzáférést. Ezt hívjuk egyoldalú kommunikációnak: a kezdeményező (kliens) dolgozik, a partner
(szerver) csak kiszolgál.

| Kifejezés | Jelentése ebben a gyakorlatban |
|---|---|
| **Kliens** (kezdeményező) | PLC_C6C – ebben van a GET és a PUT utasítás |
| **Partner** (szerver) | PLC_S3 – csak engedélyezi a hozzáférést |
| **TáltosNet** | a PLC-k IP-hálózata (WiFi, később vezetékes Ethernet); a gerinc a Modbus TCP, 502-es port |
| **TáltosBus** | ugyanez RS485-ön (Modbus RTU) – a PUT/GET ott is működik, ez az útmutató a TáltosNetet mutatja be |
| **Alhálózat** | a hálózati interfészeket összekötő hálózat-objektum a projektben (pl. `TaltosNet_1`) |
| **Kapcsolat (ID)** | a kliens kapcsolattáblájának egy sora; a GET/PUT utasítás ezzel az azonosítóval hivatkozik a partnerre. Az első kapcsolat azonosítója 256, a dobozon hexában: `W#16#100` |

**Mikor válaszd a PUT/GET-et?** Ha alkalmanként, a program által meghatározott időpontban kell néhány adatot átvinni
(egy recept, egy számláló állása, egy parancs). Ha folyamatosan, ciklikusan kell nagyobb adatmennyiséget cserélni, a
**PLC–PLC kapcsolat** (Eszközök és hálózatok nézetben két WiFi-port összehúzása, átadási területekkel) a jobb választás:
ott nem kell utasítás, a Studio maga tartja frissen az adatokat.

> **Ha ipari PLC-n már használtál PUT/GET-et:** a menet ugyanaz. Az utasítás konfigurációjában (*Kapcsolati paraméterek*)
> kiválasztod a partnert – a kapcsolat ekkor jön létre a kliens kapcsolattáblájában, az azonosítója (ID) 256-tól, azaz
> `W#16#100`-tól számozódik, és magától a doboz ID bemenetére kerül. A *Blokkparaméterek* részben a partner területét
> kezdőcímmel és hosszal adod meg, ebből lesz a `P#DB1.DBX0.0 BYTE 10` alakú mutató. A partneren a védelmi beállításoknál
> (*Kapcsolati mechanizmusok*) engedélyezni kell a PUT/GET-hozzáférést, a partner DB-je pedig csak szabványos (nem
> optimalizált) elérésű lehet. A kapcsolat a *Kapcsolatok* nézetben is látszik. A különbség csak a háttérben van: a
> TaltosPLC a kéréseket Modbus TCP-n (TáltosNet) vagy Modbus RTU-n (TáltosBus) viszi át.

---

## 2. Amire szükség van

- **TaltosPLC Studio 0.10.7** vagy újabb (webes változat Chrome-ban / Edge-ben, vagy az asztali alkalmazás).
- **Firmware 0.9.0** vagy újabb a GET/PUT-ot futtató PLC-n (a partneren 0.8.0 is elég). A 0.9.0-tól a GET/PUT pontosan az ipari
  szabvány szerint működik (több területpár, BUSY nélkül, szabványos STATUS-kódok). 200 bájtnál hosszabb területhez mindkét
  oldalon 0.9.1 kell (a régebbi partner ezt 2-es STATUS-szal elutasítja). Az IP-cím projektből való letöltéséhez 0.8.0
  kell. A firmware a *PLC → Firmware telepítése az ESP32-re (USB)…* menüpontból telepíthető, WiFin a
  *Firmware-frissítés WiFin…* menüponttal frissíthető.
- Egy **WiFi-hálózat**, amelyen mindkét PLC rajta van (iskolai/otthoni router, vagy az egyik PLC saját hálózata – lásd a
  10. fejezetet).
- Valódi PLC-hez: USB-kábel az első beállításokhoz. Később minden mehet WiFin is, ha a PLC-n be van kapcsolva a
  **mérnöki hozzáférés** (*Hálózat és biztonság (online)…* ablak).

---

## 3. A projekt és a két PLC

1. A kezdőlapon **Új projekt**, adj neki nevet (pl. `PUT_GET_pelda`).
2. A projektnavigátorban **Új eszköz hozzáadása** → *Táltos PLC* → **Táltos C6C**. Nevezd át **PLC_C6C**-re
   (jobb klikk a PLC-n → *Átnevezés…*).
3. Ugyanígy vegyél fel egy **ESP32-S3 DevKitC**-t (*Nyers lapok*), a neve legyen **PLC_S3**.

A két PLC most egy projektben van, de még nem tudnak egymásról. A projektnavigátorban mindig az a PLC az **aktív**, amelyik
elemére (Eszközkonfiguráció, Main, változótábla…) utoljára kattintottál – a fordítás, a letöltés és a megfigyelés erre
vonatkozik. Az állapotsor jobb oldalán és a fejlécben is látod, melyik az aktív.

---

## 4. IP-cím a projektben, közös alhálózat

Az ipari gyakorlatnak megfelelően a PLC-k IP-címét **a projektben** adjuk meg, és a programmal együtt töltődik le. A
kliens is ebből tudja, hol keresse a partnert.

Mindkét PLC-n: projektnavigátor → **Eszközkonfiguráció** → **TáltosNet-interfész [X1]** kártya.

1. **Alhálózat:** az első PLC-nél válaszd a *+ Új alhálózat hozzáadása* elemet (létrejön a `TaltosNet_1`), a másodiknál
   válaszd a már meglévő `TaltosNet_1`-et.
2. **IP-protokoll:** *IP-cím beállítása a projektben*.
3. **IP-cím** és **alhálózati maszk** – a példában:

   | PLC | IP-cím | Maszk | Eszköznév |
   |---|---|---|---|
   | PLC_C6C | 192.168.0.10 | 255.255.255.0 | plc-c6c |
   | PLC_S3 | 192.168.0.20 | 255.255.255.0 | plc-s3 |

   Ha a PLC-k egy meglévő routerre csatlakoznak, a címeket **a router hálózatából** válaszd (pl. 192.168.1.201 és
   192.168.1.202), és olyat, amit a router DHCP-je nem oszt ki másnak – lásd a 10. fejezetet.
4. **Router használata:** csak akkor kell, ha a két PLC különböző alhálózatban van. Most nem kell.
5. **Eszköznév:** tetszőleges név (kisbetű, szám, kötőjel). Ezen a néven látszik a PLC az elérhető eszközök között, és ez
   lesz a saját WiFi-hálózatának a neve is. A címzés azonban IP alapú, nem a név alapján történik.

![TáltosNet-interfész: alhálózat, IP-cím, maszk, eszköznév](img/putget/01_netif.png)

A fordító ellenőrzi, hogy egy alhálózatban ne legyen két azonos cím, a cím ne legyen a hálózat vagy a szórás címe, és a
partner elérhető legyen (azonos hálózatcím, vagy van router).

Az **Eszközök és hálózatok** nézetben (projektnavigátor teteje) a két PLC WiFi-portjáról szaggatott leágazás fut a zöld
`TaltosNet_1` vonalra. Itt is beköthetsz egy PLC-t: húzd a WiFi-portját a zöld vonalra.

![A két PLC a TaltosNet_1 alhálózaton](img/putget/05_halozat.png)

> **Vigyázz:** ne a két PLC WiFi-portját húzd össze egymással! Az egy ciklikus PLC–PLC kapcsolatot hoz létre (a húzás
> kezdete a master), ami más, mint a PUT/GET. A PUT/GET-hez elég, ha mindkét PLC ugyanabban az alhálózatban van.

---

## 5. A partner: PUT/GET-engedély a védelmi beállításoknál

A partner (PLC_S3) programjába nem kell semmi, csak **meg kell engednie** a hozzáférést – ahogy az iparban is, ez a
partner védelmi beállítása. Projektnavigátor → **PLC_S3** → **Eszközkonfiguráció** → **Eszközök közti kommunikáció**
kártya → **Védelem és biztonság – Kapcsolati mechanizmusok**:

- ☑ **PUT/GET-hozzáférés engedélyezése a távoli partnereknek** – más PLC-k GET-tel olvashatják az I/Q/M/DB-területét,
  PUT-tal írhatják az M/DB-területét.

Más nem kell: a PLC a jelölővel együtt fogadja a kéréseket a hálózaton (TáltosNet, 502-es port). A *TáltosNet-szerver*
jelölő és az *átadási területek* táblázata a ciklikus PLC–PLC kapcsolathoz valók, a PUT/GET-hez nem kellenek.
(TáltosBuson – RS485 – a partneren a *TáltosBus-eszköz* módot is be kell kapcsolni, mert az RS485-port egyszerre csak
master vagy slave lehet.)

![A partneren: PUT/GET-hozzáférés a Védelem és biztonság részben](img/putget/02_partner_putget.png)

> **Biztonság:** a Modbusnak nincs jelszava. Bekapcsolt PUT/GET mellett bárki, aki eléri a PLC-t a hálózaton, olvashatja és
> (M/DB-területen) írhatja a memóriáját. Ezt a Studio piros figyelmeztetéssel jelzi, és a fordítás is figyelmeztet. Csak
> zárt, saját hálózaton kapcsold be, a routeren soha ne nyiss rá portot. A programletöltés, a RUN/STOP és a beállítások
> hálózatról továbbra sem érhetők el ezen az úton.

---

## 6. A kapcsolat létrehozása: kapcsolati paraméterek

A kapcsolatot a kliens (PLC_C6C) **GET vagy PUT utasításának konfigurációjában** hozod létre – először tedd be a dobozt
a programba (7. és 8. fejezet), aztán:

1. Kattints a doboz jobb felső sarkában lévő kis **konfiguráció-ikonra** (vagy: jobb klikk a dobozon → *Kapcsolati
   paraméterek…*, vagy *Tulajdonságok* lap → *Kapcsolati paraméterek…*).
2. A **Kapcsolati paraméterek** fülön a táblázat két oszlopa a két végpont: **Helyi** (a saját PLC) és **Partner**.
3. **Végpont (partner):** válaszd a **PLC_S3**-at. Ha a partner nincs a projektben, válaszd a *Nem megadott* elemet, és a
   **Cím** sorba írd be az IP-címét.
4. A Studio kitölti a többit a projektből: **Interfész** (WiFi [X1] – TáltosNet), **Alhálózat** (`TaltosNet_1`) és a két
   **Cím** (192.168.0.10 → 192.168.0.20). A **Hálózat** sorban válthatsz TáltosBusra (RS485), ha ott kötöd össze őket.
5. **Kapcsolat-azonosító (ID):** az első kapcsolat 256 = **W#16#100**, a következő 257 = W#16#101 … Ez kerül a doboz
   **ID** bemenetére; ha átírod, minden GET/PUT, amelyik ezt a kapcsolatot használja, követi.
6. **Kapcsolat neve:** tetszőleges név (pl. `Kapcsolat_1`). A lenyíló listából egy **meglévő** kapcsolatot is
   választhatsz – egy kapcsolatot több GET/PUT is használhat (a példában a GET és a PUT ugyanazt).

![A GET kapcsolati paraméterei: helyi és partner végpont, alhálózat, cím, ID](img/putget/03_kapcsolat.png)

Az ablak azonnal szól, ha a partneren nincs engedélyezve a PUT/GET-hozzáférés, ha a partnernek nincs IP-címe a projektben,
vagy ha a két PLC más alhálózatban van router nélkül. Ezeket a fordító is jelzi (figyelmeztetésként), az utasítás lábait
viszont nem húzza alá miattuk.

**Hol látom a kapcsolatokat?**

- A kliens **Eszközkonfiguráció → Eszközök közti kommunikáció → PUT/GET-kapcsolatok** táblájában (ott is felvehetsz,
  átírhatsz vagy törölhetsz kapcsolatot). Legfeljebb **8 kapcsolat** lehet PLC-nként.
- Az **Eszközök és hálózatok** nézet **Kapcsolatok** módjában narancs vonal köti össze a két PLC-t
  (`PUT/GET · Kapcsolat_1 (ID W#16#100) · PLC_C6C → PLC_S3`). Rákattintva alul a kapcsolat adatai és az őt használó
  utasítások látszanak; a Delete billentyű törli.

![Kapcsolatok nézet: a PUT/GET-kapcsolat](img/putget/09_kapcsolatok_nezet.png)

---

## 7. A GET és a PUT utasítás paraméterei

Mindkettő az **Utasítások** lista **Kommunikáció** csoportjában van; húzd be a hálózatba, mint bármelyik dobozt. A Studio
példány-adatblokkot is ad neki (`GET_DB`, `PUT_DB` …) – ebben tárolja, hol tart a kérés.

### GET – olvasás a partnertől

| Láb | Irány | Típus | Jelentése |
|---|---|---|---|
| **REQ** | be | Bool | **Felfutó élre** indul egy kérés. Amíg a kérés fut (STATUS = 25), az újabb élek nem indítanak újat (STATUS 11). |
| **ID** | be | Word | A kapcsolat azonosítója (pl. `W#16#100`) – a kapcsolati paraméterek írják be. |
| **ADDR_1 … ADDR_4** | be | mutató | A **partner** területei, ahonnan olvasunk (lásd lent). Alapból csak az ADDR_1 látszik. |
| **RD_1 … RD_4** | be | mutató | A **saját** területek, ahová a kapott adat kerül. Az RD_i legalább akkora legyen, mint az ADDR_i. |
| **NDR** | ki | Bool | *New Data Received*: egy ciklus hosszan 1, amikor minden terület adata megérkezett. |
| **ERROR** | ki | Bool | Egy ciklus hosszan 1, ha a kérés hibával zárult. *Nem kötelező.* |
| **STATUS** | ki | Word | Részletes állapot (13. fejezet): 25 = folyamatban, ERROR = 1 mellett a hiba kódja. **Egy ciklusig érvényes.** *Nem kötelező.* |

**BUSY nincs** – ahogy az ipari szabvány szerinti GET/PUT-nál sem: a folyamatban lévő kérést a STATUS = 25 mutatja. (A régebbi
Studióban volt BUSY kimenet; ha egy régi projektben be volt kötve, betöltéskor lekerül, és a napló jelzi.)

**Több terület egy kéréssel:** a doboz alatti sárga ✱ jellel (vagy jobb klikk egy ADDR/RD lábon → beszúrás) további
területpár vehető fel, legfeljebb négy: ADDR_2 ↔ RD_2 … ADDR_4 ↔ RD_4. Az NDR csak akkor 1, ha minden pár megérkezett.
Hogy egy kérés mennyi adatot vihet, azt a lenti táblázat mutatja („Mennyi adat fér egy kérésbe?”).

A nem kötelező kimenetek üresen `...`-ként látszanak (szürkén) – ez nem hiba. A kötelező bemenet üresen piros `<??.?>`.
Az **ADDR_i** a *partner* címe, ezért a Studio nem a saját változóid között keresi: a `P#DB1.DBX0.0 BYTE 4` akkor sem
hibás, ha a saját PLC-den nincs DB1, és nem kap helyi nevet akkor sem, ha van.

### PUT – írás a partnerbe

| Láb | Irány | Típus | Jelentése |
|---|---|---|---|
| **REQ** | be | Bool | Felfutó élre indul a kérés. |
| **ID** | be | Word | A kapcsolat azonosítója (pl. `W#16#100`). |
| **ADDR_1 … ADDR_4** | be | mutató | A **partner** területei, ahová írunk – **csak M- vagy DB-terület** lehet. |
| **SD_1 … SD_4** | be | mutató | A **saját** területek, amiket elküldünk (az indításkor másolja ki). Az ADDR_i legalább akkora legyen, mint az SD_i. |
| **DONE** | ki | Bool | Egy ciklus hosszan 1, ha a partner minden terület írását nyugtázta. |
| **ERROR**, **STATUS** | ki | | Ugyanaz, mint a GET-nél. |

### A területek megadása

| Írásmód | Példa | Jelentése |
|---|---|---|
| Mutató DB-re | `P#DB1.DBX0.0 BYTE 4` | Az 1-es számú DB 0. bájtjától 4 bájt |
| Mutató M-területre | `P#M200.0 BYTE 1` | %MB200, 1 bájt |
| Mutató más egységgel | `P#M100.0 WORD 2`, `P#DB2.DBX10.0 REAL 3` | 2 szó = 4 bájt; 3 Real = 12 bájt |
| Egyszerű cím | `%MW100`, `%MB4`, `%DB1.DBD0` | Bájt, szó vagy duplaszó |
| **Egyetlen bit** | `P#M10.3 BOOL 1`, `P#DB1.DBX4.3 BOOL 1`, `%M10.3` | Egy bit (BOOL) – ilyenkor a másik oldal is egy bit |
| Változó (csak a saját oldalon) | `"Kuldes"`, `"Adatok".Puffer`, `"Gomb"` | Bool-, bájt-, szó-, duplaszó-változó, vagy **egész tömb** |

Szabályok, amelyeket a fordító ellenőriz:

- A mutató **bájthatáron** kezdődik (`.0`), kivéve a **BOOL**-t. Egységek: BOOL, BYTE, CHAR, WORD, INT, DWORD, DINT, REAL, TIME.
- **BOOL-ból csak egy** vihető (`BOOL 1`, bittömb nem – több bithez BYTE vagy WORD kell). Ha az egyik oldal egy bit, a
  másik is az legyen (pl. ADDR_1 = `P#M200.0 BOOL 1`, SD_1 = `"Gomb"`). A bit átviteléhez mindkét PLC-n 0.9.1-es firmware kell.
- **GET:** a saját tároló (RD_i) legalább akkora legyen, mint a kiolvasott terület (ADDR_i). Ha nagyobb, a vége érintetlen marad.
- **PUT:** a partner területe (ADDR_i) legalább akkora legyen, mint az elküldött (SD_i). Csak az SD_i hossza megy át.
- A területek együtt legfeljebb annyi bájtot vihetnek, amennyit a lenti táblázat enged.
- A **PUT** távolról csak M- vagy DB-területet írhat; a partner bemenetei és kimenetei az övéi.
- A GET olvashat I-, Q-, M- és DB-területet.
- A helyi terület nem lehet Bool-tömb, változó indexű tömbelem vagy ideiglenes (Temp) változó – a kérés több
  cikluson át tart, ezért állandó helyen kell lennie.
- A DB-t a **száma** azonosítja (DB1, DB2 …). A partner DB-jének számát és a változók eltolását a partner DB-szerkesztőjében
  látod (*Eltolás* oszlop). Ha a partneren nincs ilyen DB, a DB **optimalizált elérésű**, vagy a terület kilóg belőle,
  ERROR = 1 és STATUS 8 (hozzáférési hiba a partnernél) lesz.
- Csak **szabványos elérésű** DB érhető el kívülről (a DB-szerkesztőben az *Optimalizált elérés* jelölő kikapcsolva). Az
  optimalizált DB-nek nincs rögzített belső címe, ezért abszolút címmel (`%DB1.DBW0`, `P#DB1…`) a saját programból sem
  hivatkozhatsz rá – a fordító ezt hibaként jelzi.

### Mennyi adat fér egy kérésbe?

Az ipari kis CPU-k szabálya szerint a hasznos adat (az összes területpár együtt) a párok számától függ:

| Területpárok száma | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| **GET** legfeljebb (bájt) | 222 | 218 | 214 | 210 |
| **PUT** legfeljebb (bájt) | 212 | 196 | 180 | 164 |

Minden **páratlan hosszú** terület 1 bájttal csökkenti a keretet (pl. egyetlen GET-terület páratlan hosszal legfeljebb
221 bájt lehet). Ha ennél többet adsz meg, a fordító szól. 200 bájtnál hosszabb területhez mindkét PLC-n 0.9.1-es firmware kell.

### Honnan veszem a címet?

A `P#DB1.DBX0.0 BYTE 4` négy adatból áll, és mindegyiket a **partner** projektjéből olvasod ki:

| Rész | Példa | Honnan? |
|---|---|---|
| A DB száma | `DB1` | A partner DB-jének **száma** (Projektnavigátor → a DB neve mellett, vagy a DB tulajdonságai). |
| Kezdő bájt | `DBX0.0` | A DB-szerkesztő **Eltolás** oszlopa annál a változónál, ahonnan olvasni akarsz (pl. `2.0` → `DBX2.0`). |
| Egység | `BYTE`, `INT`, `REAL` … | Az olvasott változó típusa – vagy egyszerűen `BYTE`. |
| Darab | `4` | Hány ilyen egységet kérsz. A hossz bájtban = darab × egységméret (Int 2, Real 4 bájt). |

Tehát ugyanazt a 4 bájtot jelenti a `P#DB1.DBX0.0 BYTE 4`, a `P#DB1.DBX0.0 INT 2` és a `P#DB1.DBX0.0 WORD 2` is. Ha nem
DB-ből olvasol, a partner **PLC-változók** táblájának *Cím* oszlopa adja a kezdőcímet: `%IW22` → `P#I22.0 INT 1` vagy
egyszerűen `%IW22`; `%MD8` → `P#M8.0 REAL 1` vagy `%MD8`.

### A területek megadása mezőkkel: blokkparaméterek

A mutatót nem kell fejből beírnod. Nyisd meg a doboz konfigurációját (sarokikon, vagy jobb klikk → *Blokkparaméterek…*),
és válts a **Blokkparaméterek** fülre:

1. **Kérés indítása (REQ)** – a doboz előtti logika felfutó éle; itt csak emlékeztető.
2. **Területpár** – alapból egy (ADDR_1 ↔ RD_1). A **+ Terület** gombbal legfeljebb négy lehet; a listából választod ki, melyiket
   szerkeszted, a *Terület törlése* a kiválasztottat veszi le.
3. **Olvasási terület a partneren (ADDR_i)** – GET-nél; PUT-nál *Írási terület*:
   - **Kezdőcím:** a partner abszolút címe, pl. `DB1.DBX0.0`, `M200.0`, GET-nél `I2.0` vagy `Q0.0` is. Az egyszerű
     címet is érti (`%MW200` → M200.0).
   - **Hossz:** darab × típus (BYTE, WORD, INT, DWORD, DINT, REAL, CHAR, TIME). Alatta élőben látod a kész mutatót és a
     hosszt bájtban.
4. **Tárolási terület a saját PLC-n (RD_i)** – PUT-nál *Küldési terület (SD_i)*:
   - vagy egy **változó** (szimbolikusan, a változólistából, pl. `"S3_adatok".Fogadott` vagy egy tömb) – a hossza a
     típusából adódik, ilyenkor a DB maradhat **optimalizált** is;
   - vagy egy **kezdőcím** (pl. `DB1.DBX0.0`, `M50.0`) a hosszal – ehhez a saját DB-nek is szabványos elérésűnek kell lennie.
5. **Kimenetek** – ERROR és STATUS változója (nem kötelezők; hibakereséshez érdemes bekötni).

Ha a két oldal hossza nem illik össze (GET: a tároló kisebb, PUT: a küldött nagyobb), az ablak azonnal szól. Az **OK** után a mezőkből összerakott szöveg kerül a doboz lábaira –
ugyanaz, mintha kézzel írtad volna be, és kézzel később is átírhatod. A partner DB-jének számát és az eltolást itt is a
partner projektjéből kell tudnod: a Studio – ahogy az iparban is – nem nézi meg helyetted a másik PLC belsejét.

![A GET blokkparaméterei: a partner DB1-ének 0. bájtjától 4 bájt, a saját DB1-be](img/putget/08_blokkparameterek.png)

A helyi oldalon (RD_1 / SD_1) ugyanígy adhatsz meg mutatót, de kényelmesebb egy **ugyanolyan típusú változó** (pl. egy Real,
ha 4 bájtos Realt olvasol) – így biztosan illik a két oldal hossza.
A változót a létrán közvetlenül a dobozon is megadhatod: kattints az RD_1 (SD_1) lábra, és a mező jobb szélén lévő ▾
gombbal (vagy a Le nyíllal) ugyanabból a lenyíló listából választhatsz, mint bármelyik másik lábnál – felül a PLC-változók,
alattuk az adatblokkok mappaként. Az ADDR_1-nél ilyen lista nincs, mert az a **partner** címe, nem a saját változód.

Egyszerre legfeljebb **8 kérés** lehet úton egy PLC-ből (több GET/PUT doboz is lehet a programban, és ugyanarra a
kapcsolatra több is hivatkozhat).

> **Tipp a REQ-hez:** ciklikus lekérdezéshez kösd a REQ-et az órajel-memória egy bitjére (pl. `"Clock_1Hz"` – az
> Eszközkonfiguráció → *Rendszer- és órajel-memória* résznél kapcsolható be). Minden felfutó élnél indul egy kérés; ha az
> előző még fut, az él kimarad (STATUS 11), így a partnert nem lehet túlterhelni.

---

## 8. A mintaprogram

### PLC_S3 (partner)

Egy **globális DB** kell: *Programblokkok → Új blokk hozzáadása → Adatblokk (DB)*, neve **Adatok**, száma **1**, két
változóval:

| Név | Típus | Kezdőérték | Eltolás |
|---|---|---|---|
| Szamlalo | Int | 0 | 0.0 |
| Homerseklet | Int | 215 | 2.0 |

**Fontos:** az új DB-n alapból be van kapcsolva az **Optimalizált elérés** (a DB-szerkesztő eszköztárán lévő jelölő). Ilyenkor
nincs *Eltolás* oszlop, és a DB-t sem abszolút címmel, sem GET/PUT-tal nem lehet elérni – a változóit csak a nevükkel. A
partner DB-jén ezért **vedd ki a pipát**: ekkor megjelenik az *Eltolás* oszlop, és a DB elérhetővé válik a GET/PUT számára.

PLC-változók: `Tavoli_gomb` = `%M200.0` (ezt írja a PLC_C6C), `Lampa` = `%Q0.0`.
Kapcsold be az órajel-memóriát (Eszközkonfiguráció → *Rendszer- és órajel-memória* → Órajel-memória, MB0).

- **1. hálózat:** `-|P|- "Clock_1Hz"` → `ADD Int` (IN1 = `"Adatok".Szamlalo`, IN2 = `1`, OUT = `"Adatok".Szamlalo`) –
  másodpercenként eggyel nő.
- **2. hálózat:** `-| |- "Tavoli_gomb"` → `-( )- "Lampa"`.

![A partner programja megfigyelés közben: a számláló nő, a távolról beírt bit kapcsolja a lámpát](img/putget/07_partner_megfigyeles.png)

### PLC_C6C (kliens)

Egy **globális DB** a fogadott adatnak: neve **S3_adatok**, száma **1**, ugyanazzal a szerkezettel (Szamlalo Int,
Homerseklet Int) – így a 4 bájt a helyére kerül és név szerint olvasható. Mivel az RD_1-en P#-mutatóval hivatkozunk rá,
ezen a DB-n is **kapcsold ki az optimalizált elérést**. (Ha az RD_1-re változót kötsz – pl. egy tömböt –, maradhat
optimalizált.) Kapcsold be itt is az órajel-memóriát.

PLC-változók:

| Név | Típus | Cím | Megjegyzés |
|---|---|---|---|
| Gomb | Bool | %I0.0 | nyomógomb |
| Kuldes | Byte | %MB20 | ezt a bájtot küldi a PUT |
| Kuldes_gomb | Bool | %M20.0 | a Kuldes bájt 0. bitje |
| GET_hiba / GET_kesz | Bool | %M30.0 / %M30.2 | |
| GET_status / GET_hibakod | Word | %MW32 / %MW36 | a STATUS (egy ciklusig) / az utolsó hibakód |
| PUT_hiba | Bool | %M30.1 | |
| PUT_status / PUT_hibakod | Word | %MW34 / %MW38 | |

- **1. hálózat – GET:** REQ ← `"Clock_1Hz"`, ID = `W#16#100` (a kapcsolati paraméterekben a PLC_S3 kiválasztásakor jön), ADDR_1 = `P#DB1.DBX0.0 BYTE 4` (a partner „Adatok” DB-je),
  RD_1 = `P#DB1.DBX0.0 BYTE 4` (a saját „S3_adatok” DB), ERROR → `"GET_hiba"`,
  STATUS → `"GET_status"`, NDR → `-(S)- "GET_kesz"` (jelzi, hogy legalább egyszer megjött az adat).
- **2. hálózat:** `-| |- "Gomb"` → `-( )- "Kuldes_gomb"`.
- **3. hálózat – PUT:** REQ ← `"Clock_10Hz"`, ID = `W#16#100` (ugyanaz a kapcsolat – a lenyíló listából választod), ADDR_1 = `P#M200.0 BYTE 1` (a partner %MB200-a),
  SD_1 = `"Kuldes"`, ERROR → `"PUT_hiba"`, STATUS → `"PUT_status"`.
  *Másik megoldás egyetlen bittel:* ADDR_1 = `P#M200.0 BOOL 1` és SD_1 = `"Gomb"` – így csak a gomb bitje megy át, a partner
  %MB200 többi bitje érintetlen marad (mindkét PLC-n 0.9.1-es firmware kell).
- **4. hálózat – a hibakód megőrzése:** `-| |- "GET_hiba"` → MOVE `"GET_status"` → `"GET_hibakod"`.
- **5. hálózat:** ugyanígy `-| |- "PUT_hiba"` → MOVE `"PUT_status"` → `"PUT_hibakod"`.

![A kliens programja: GET és PUT](img/putget/04_program.png)

Fordítsd le mindkét PLC-t (aktiváld, majd **Fordítás**, Ctrl+B). Az **Info** fülön 0 hibának kell lennie; a partneren
megmarad egy figyelmeztetés a jelszó nélküli Modbusról – ez szándékos emlékeztető.

> **Miért kell a 4. és az 5. hálózat?** Az ERROR és a STATUS – az ipari szabvány szerint – csak abban az egy ciklusban érvényes,
> amelyben a kérés lezárult; megfigyelésben szinte sosem látod őket. Ezért szokás az ERROR = 1 ciklusában a STATUS-t egy
> saját változóba másolni (MOVE), és hibakereséskor azt figyelni. A megfigyelésben a STATUS 25 is jól látszik: ilyenkor
> éppen fut egy kérés.

### Második példa: egy terepi eszköz mért értéke a másik PLC-n (XY-MD02)

Gyakori feladat: az egyik PLC a TáltosBuson (RS485) olvas egy érzékelőt, a másiknak pedig szüksége van a mért értékre.
Itt a **PLC_C6C** olvassa az XY-MD02 hőmérséklet- és páratartalom-távadót, a **PLC_S3** pedig GET-tel lekéri a páratartalmat.
Most tehát a C6C a **partner** (ő szolgáltatja az adatot), az S3 a **kliens** (ő kérdez).

**1. Az érzékelő a C6C-n.** Az *Eszközök és hálózatok* nézetben húzd az XY-MD02-t a vászonra, és kösd a PLC_C6C RS485-portjára.
A Studio felveszi a PLC-változókat (a nevük az eszköz nevéből jön, pl. `XY_MD02_1`):

| PLC-változó | Típus | Cím (példa) | Mi ez? |
|---|---|---|---|
| `XY_MD02_1_Paratartalom` | Real | %MD8 | a skálázott érték, pl. 45,2 (%RH) |
| `XY_MD02_1_Paratartalom_Nyers` | Int | %IW22 | a nyers regiszter, pl. 452 |
| `XY_MD02_1_Allapot` | Byte | %IB40 | 0 = rendben, 1 = nem válaszol … |

A pontos címeket a C6C **PLC-változók** táblájában látod – a te projektedben mások is lehetnek.

**2. Átadási DB a C6C-n.** Közvetlenül a `%MD8`-at is lekérhetnéd (`P#M8.0 REAL 1`), de a skálázott értékek címét a Studio
**automatikusan** osztja ki, és egy későbbi bővítéskor el is mozdulhat – a másik PLC programja erről nem tud. Ezért (ahogy az
iparban is szokás) tegyél a partnerre egy kis **átadási DB-t**, aminek a szerkezetét te rögzíted:

- új globális DB, neve **Atadas**, száma pl. **2**, **optimalizált elérés kikapcsolva** (különben az S3 nem éri el),
  egy változó: `Paratartalom` – **Real**, eltolás **0.0**;
  (ha később a hőmérséklet is kell: `Homerseklet` – Real, eltolás 4.0);
- egy hálózat: `MOVE` – IN = `"XY_MD02_1_Paratartalom"`, OUT1 = `"Atadas".Paratartalom`.

A C6C-n engedélyezd a **PUT/GET-hozzáférést** (lásd az 5. fejezetet), mert most ő a partner.

**3. A GET az S3-on.** Hozz létre egy Real változót a fogadáshoz (pl. egy **C6C_adatok** DB `Paratartalom` Real változója –
ez maradhat optimalizált), tedd be a GET-et, és a konfigurációjában:

- **Kapcsolati paraméterek:** Végpont (partner) = PLC_C6C → az ID magától `W#16#100` (az S3 első kapcsolata).
- **Blokkparaméterek:** Kezdőcím = `DB2.DBX0.0`, Hossz = 1 × REAL – ebből lesz az ADDR_1 = `P#DB2.DBX0.0 REAL 1` (a C6C
  „Atadas” DB-je, 0. bájttól egy Real); Tárolási terület = `"C6C_adatok".Paratartalom`; STATUS → egy Word változó.

A cím olvasata: **DB2** = az átadási DB száma a C6C-n, **DBX0.0** = a `Paratartalom` eltolása, **REAL 1** = egy darab
4 bájtos valós szám. Ha a hőmérsékletet is kéred, elég egy kérés: `P#DB2.DBX0.0 REAL 2`, a helyi oldalon pedig egy
ugyanilyen szerkezetű DB (Paratartalom, Homerseklet) – a hossz mindkét oldalon 8 bájt.

> **Tipp:** ha az érzékelő nem válaszol, a C6C-n a skálázott érték az utolsó jó értéken marad. Ha az S3-nak ezt tudnia kell,
> másold az `XY_MD02_1_Allapot` bájtot is az átadási DB-be (pl. `Allapot` – Byte, a valós számok után), és kérd le vele együtt.


---

## 9. Próba a szimulátorban

Valódi hardver előtt érdemes a szimulátorban kipróbálni – itt a hálózati beállítások hibái nem zavarnak, csak a program
logikáját látod.

1. Az eszköztáron a célrendszer legyen **Szimulátor**.
2. Aktiváld a **PLC_S3**-at, **Letöltés** (Ctrl+L). Utána aktiváld a **PLC_C6C**-t, **Letöltés**. Mindkét szimulált CPU
   RUN-ba áll (az állapotsorban látod).
3. Nyisd meg a PLC_C6C **Main** blokkját, **Megfigyelés** (Ctrl+M).
4. Az **Online eszközök** fülön kapcsold be a PLC_C6C `%I0.0` bemenetét (vagy **Kapcsolgatás** módban kattints a „Gomb”
   érintkezőre).

Elvárt eredmény: a `GET_hibakod` 0 marad, a `GET_kesz` 1, az `"S3_adatok".Szamlalo` másodpercenként nő; a PLC_S3 programjában a
`Tavoli_gomb` és a `Lampa` követi a PLC_C6C gombját.

![Megfigyelés: a GET és a PUT rendben (STATUS 0)](img/putget/06_megfigyeles.png)

A szimulátor a projekt összes szimulált PLC-je között továbbítja a kéréseket, ugyanazzal a szabályrendszerrel, mint a
firmware: a hiányzó engedély STATUS 2-t ad, a rossz DB-szám STATUS 8-at, a túl hosszú terület fordítási hibát.
Érdemes szándékosan elrontani egy-egy beállítást, és megnézni, milyen kódot kapsz.

---

## 10. A WiFi-hálózat előkészítése a valódi PLC-ken

Ahhoz, hogy a két valódi PLC elérje egymást, **ugyanazon a WiFi-hálózaton** kell lenniük, **ugyanabban az IP-tartományban**.
A WiFi beállítása a PLC alatti **Hálózat és biztonság (online)…** ablakban, a **WiFi** fülön történik – USB-kapcsolattal
(vagy WiFin, megbízható gépről). Két jól bevált megoldás:

### A) Meglévő hálózat (router)

Mindkét PLC-n: WiFi-mód **Meglévő hálózat**, válaszd ki a hálózatot (*Hálózatok keresése*), add meg a jelszavát, **Mentés**.

- A projektbeli IP-címek legyenek **a router hálózatából** (nézd meg a géped címét: ha 192.168.1.35, akkor a hálózat
  192.168.1.x), maszk 255.255.255.0.
- Olyan címet válassz, amit a router DHCP-je **nem oszt ki** (sok routernél a .100–.199 tartomány a DHCP-é; a
  .200 fölötti címek általában szabadok – ezt a router beállításainál ellenőrizd).
- **Iskolai és vendég-hálózatokon** gyakran be van kapcsolva a *kliensleválasztás* (client isolation): az eszközök a
  routeren keresztül elérik az internetet, de **egymást nem**. Ilyenkor a PLC-k nem tudnak beszélgetni (STATUS 1),
  és a Studio sem éri el őket WiFin. Ilyen helyen a B) megoldás működik.

### B) Az egyik PLC saját hálózata

- **PLC_S3:** WiFi-mód **Saját hálózat**, adj meg legalább 8 karakteres jelszót. A hálózat neve az eszköznév (`plc-s3`).
  Ha az IP-cím a projektben van, a letöltés után a saját hálózat címe a PLC projektbeli címe lesz (192.168.0.20) – az
  ablakban látható 192.168.4.1 csak az alapértelmezés.
- **PLC_C6C:** WiFi-mód **Meglévő hálózat**, hálózat: `plc-s3`, a fenti jelszóval.
- A saját hálózat a csatlakozó gépeknek (pl. a laptopodnak) a PLC címe utáni néhány címet osztja ki (192.168.0.21-től).
  Ezért a másik PLC fix címe ne essen ide – a példa 192.168.0.10-e jó.
- A laptopot is a `plc-s3` hálózatra kösd, ha WiFin akarsz letölteni vagy megfigyelni.

> A WiFi-beállítás nem a projekt része, hanem a PLC-n tárolódik (USB-n vagy megbízható gépről írható), ezért elég
> egyszer elvégezni. Az IP-cím viszont a projektből jön, és minden letöltéskor ellenőrizzük.

---

## 11. Letöltés

1. Az eszköztáron a célrendszer legyen **ESP32**.
2. Aktiváld a **PLC_S3**-at, és kapcsolódj hozzá: **Online kapcsolat** (USB, Ctrl+K), vagy **WiFi** gomb / *PLC → Online
   kapcsolat WiFin (elérhető eszközök)…* (Ctrl+Shift+K). Az elérhető eszközök listájában a **LED villogtatása** gombbal
   ellenőrizheted, hogy tényleg a jó PLC-hez kapcsolódsz.
3. **Letöltés** (Ctrl+L). A letöltés előtti ellenőrzés megmutatja, ha a PLC-n más IP-cím vagy eszköznév volt, mint a
   projektben – a letöltés után a projektbelit kapja. Ha WiFin töltesz, és változik a cím, a Studio az új címen kapcsolódik
   vissza (a gépednek is ebben a hálózatban kell lennie). Ha eltér a CPU-típus (pl. a projektben S3, a vonalon C6), a
   letöltés tiltott.
4. Bontsd a kapcsolatot, aktiváld a **PLC_C6C**-t, kapcsolódj hozzá, és töltsd le ugyanígy.
5. Mindkét PLC legyen **RUN**-ban.

A sorrend nem kötelező, de ha előbb a partner kapja meg a programot (és vele az IP-címét és a PUT/GET-engedélyt), a kliens
első kérései már sikeresek lesznek.

---

## 12. Megfigyelés

- **A programban:** nyisd meg a PLC_C6C **Main** blokkját, **Megfigyelés** (Ctrl+M). A GET/PUT doboz kimenetei mellett
  látod az ERROR és a STATUS értékét (fut a kérés: 25). A partner programját egyszerre nem figyelheted – ehhez kapcsolódj át a PLC_S3-ra.
- **Megfigyelőtábla:** *Megfigyelőtáblák → Új megfigyelőtábla*, és vedd fel: `"GET_hibakod"`, `"PUT_hibakod"`,
  `"S3_adatok".Szamlalo`, `"S3_adatok".Homerseklet`, `"GET_kesz"`. Itt a STATUS értéke is jól követhető.
- **Diagnosztika:** online kapcsolatban az alsó panel **Diagnosztika** fülén a kliensen a *PUT/GET (saját)* sor a
  sikeres és hibás kérések számát mutatja, a partneren a *Modbus-szerver* sor a kiszolgált PUT/GET-kérésekét. Ha a
  számlálók nőnek, a kommunikáció él.

---

## 13. Hibakeresés

### A STATUS kódjai

A kódok az ipari szabvány szerinti GET/PUT kódjai (decimálisan). Az ERROR és a STATUS csak egy ciklusig érvényes – lásd a
mintaprogram 4. és 5. hálózatát.

| ERROR | STATUS | Jelentése | Mit nézz meg |
|---|---|---|---|
| 0 | **0** | Nincs hiba (a kérés kész, vagy nincs kérés) | – |
| 0 | **11** | Az új kérés hatástalan, mert az előző még fut | Ritkább REQ (pl. lassabb órajelbit). Nem hiba, csak figyelmeztetés. |
| 0 | **25** | A kommunikáció elindult, a kérés folyamatban | Normális; ha sokáig így marad, a partner lassan vagy nem válaszol. |
| 1 | **1** | Kommunikációs hiba: nincs meg a kapcsolat, megszakadt, a partner nem válaszol (1 s), vagy nincs ilyen ID | Fut-e a partner, ugyanazon a WiFin van-e, jó-e a projektbeli IP-címe; az ID (pl. W#16#100) szerepel-e a kapcsolattáblában, és le van-e töltve. |
| 1 | **2** | A partner negatívan nyugtázta a kérést – leggyakrabban: **nincs engedélyezve rajta a PUT/GET-hozzáférés** | A partner Eszközkonfigurációjában: *Védelem és biztonság → PUT/GET-hozzáférés engedélyezése*, majd **töltsd le a partnert**. |
| 1 | **4** | A helyi és a távoli terület nem illik össze (hossz, darab), vagy túl hosszú a kérés | GET: RD_i ≥ ADDR_i, PUT: ADDR_i ≥ SD_i; a teljes hossz a táblázat szerint. |
| 1 | **8** | Hozzáférési hiba a partnernél | Van-e a partneren ilyen számú DB, ki van-e rajta kapcsolva az *Optimalizált elérés*, és belefér-e a terület (DB mérete, eltolás). |
| 1 | **10** | A saját memória nem érhető el | Az RD_i / SD_i a saját memórián belül van-e (pl. törölt DB). |
| 1 | **20** | Túl sok egyidejű kérés (legfeljebb 8) | Kevesebb doboz induljon egyszerre, vagy ritkább REQ. |

### Gyakori helyzetek

- **A STATUS sokáig 25, aztán ERROR = 1, STATUS 1.** A partner nem érhető el: rossz IP, más WiFi, a partner ki van kapcsolva,
  vagy kliensleválasztás van a hálózaton (10. fejezet). Próbáld ki: a laptopról, ugyanarról a WiFiről, az *Online
  kapcsolat WiFin* ablak megtalálja-e a partnert.
- **ERROR = 1, STATUS 1 rögtön, 25 nélkül.** A kliens WiFi-je nem csatlakozott (nézd meg a *Hálózat és biztonság (online)*
  ablakban), vagy az ID nincs a letöltött kapcsolattáblában (fordítás + letöltés kell, ha a táblát módosítottad).
- **STATUS 2.** A PUT/GET-engedélyt bekapcsoltad, de a partnert nem töltötted le újra – az engedély a programmal együtt
  kerül a PLC-re.
- **A fordító figyelmeztet: „a partner IP-címe nincs a projektben”.** A partner TáltosNet-interfészén *IP-cím beállítása a
  projektben* kell. Nélküle a kliens a partner eszköznevével (mDNS, `<név>.local`) próbálkozik, ami nem minden hálózaton
  megy – az ipari gyakorlat is IP-címet használ.
- **A fordító hibát ad: „más alhálózatban van … és nincs megadva router”.** A két PLC hálózatcíme eltér (pl. 192.168.0.10
  és 192.168.1.20 /24-es maszkkal). Tedd őket egy tartományba, vagy állíts be routert.
- **„IP-cím ütközés a TaltosNet_1 alhálózatban”.** Két eszköznek ugyanaz a címe – a fordító nem engedi letölteni.
- **Megjön az adat, de értelmetlen számok.** A két DB szerkezete eltér (pl. a partneren Int, nálad DInt), vagy elcsúszott
  az eltolás. Nézd meg mindkét DB-ben az *Eltolás* oszlopot.
- **A PUT-tal írt bit a partneren „visszaugrik”.** A partner programja is írja ugyanazt a címet. A PUT célterülete
  legyen olyan, amit a partner csak olvas.

---

## 14. Összefoglaló ellenőrzőlista

**Mindkét PLC-n**
- [ ] Firmware 0.9.0 vagy újabb (a partneren 0.8.0 is elég).
- [ ] TáltosNet-interfész: ugyanaz az alhálózat (`TaltosNet_1`), IP-cím a projektben, eltérő címek, azonos maszk.
- [ ] WiFi: ugyanarra a hálózatra csatlakoznak (*Hálózat és biztonság (online)* → WiFi).

**A partneren (szerver)**
- [ ] PUT/GET-hozzáférés engedélyezve (*Védelem és biztonság – Kapcsolati mechanizmusok*).
- [ ] A kért DB létezik, a száma és mérete megfelel, és **nem optimalizált elérésű**.
- [ ] Letöltve, RUN.

**A kliensen**
- [ ] GET/PUT doboz → Kapcsolati paraméterek: partner kiválasztva, ID (W#16#100 …) a dobozon, Hálózat = TáltosNet.
- [ ] Blokkparaméterek: a partner kezdőcíme és hossza, a saját terület; GET-nél a tároló nem kisebb, PUT-nál a küldött nem nagyobb, PUT csak M/DB-be ír.
- [ ] REQ felfutó éllel (pl. órajel-memória).
- [ ] ERROR és STATUS bekötve, a hibakód ERROR = 1-nél egy változóba mentve (MOVE).
- [ ] Letöltve, RUN.

---

*A TaltosPLC független, nyílt forráskódú projekt. A leírás saját szavainkkal mutatja be az ipari szabvány szerinti
(IEC 61131-3 alapú) PLC-k kommunikációs gyakorlatát.*
