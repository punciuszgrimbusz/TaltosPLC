# Hálózati eszközök kommunikációs leírása – regiszterek, állapotszó, hibakódok, saját FB

*A SIM-F, SIM-P, SIM-V klímavezérlőkhöz, az XY-MD02 érzékelőhöz és a SIM-IO távoli I/O-hoz (Studio 0.25.0-tól, a SIM-IO 0.31.0-tól; valódi PLC-n firmware 0.15.0-tól)*

Az iparban minden buszos eszközhöz jár egy **kommunikációs leírás**: melyik regiszterben mi van, mit jelentenek az állapotszó
bitjei, mit kell írni, hogy elinduljon, és mit válaszol, ha baj van. Aki ezt el tudja olvasni, bármelyik eszközhöz
tud saját funkcióblokkot írni, akkor is, ha a gyártó nem adott hozzá készet. Itt a mi eszközeink leírását találod,
a végén pedig lépésről lépésre megírod belőle a **saját FB-det**.

> **Kész blokk is van.** Ha csak használni szeretnéd az eszközt, húzd be a kész FB-t: *Súgó → Eszközök funkcióblokkjai*.
> Ha érteni is szeretnéd, mi történik benne, vagy másképp működő blokk kell, akkor jó helyen jársz. A megoldás kész
> projektként is megvan: *Projekt → Példa: Fűtésvezérlő saját FB-vel*.

---

## Tartalom

1. [Hogyan jut el az adat a programig?](#1-hogyan-jut-el-az-adat-a-programig)
2. [Közös hibakódok](#2-közös-hibakódok)
3. [SIM-F, SIM-P és SIM-V klímavezérlő](#3-sim-f-sim-p-és-sim-v-klímavezérlő)
4. [XY-MD02 hőmérséklet- és páratartalom-távadó](#4-xy-md02-hőmérséklet--és-páratartalom-távadó)
5. [Saját FB a SIM-F-hez, lépésről lépésre](#5-saját-fb-a-sim-f-hez-lépésről-lépésre)
6. [Saját FB az XY-MD02-höz](#6-saját-fb-az-xy-md02-höz)
7. [SIM-IO távoli I/O-állomás](#7-sim-io-távoli-io-állomás)
8. [Hibakeresés](#8-hibakeresés)

---

## 1. Hogyan jut el az adat a programig?

Mindegyik eszköz **Modbus** protokollon beszél. A PLC a master (kérdez), az eszköz a slave (válaszol). Az adatok 16 bites
**regiszterekben** vannak, és a kérés elején álló **funkciókód** mondja meg, mit szeretnél velük:

| Funkciókód | Művelet | Mire használjuk itt? |
|---|---|---|
| 03 | tartóregiszterek olvasása | beállítás, alapjel visszaolvasása |
| 04 | bemeneti regiszterek olvasása | állapot és mért értékek |
| 06 | egy tartóregiszter írása | alapjel, beállítás |
| 16 | több tartóregiszter írása | ugyanaz, mint a 06, más formában |

A kereteket nem neked kell összeraknod. A Studio az eszközleíró alapján a letöltött programmal együtt átadja a PLC-nek a
lekérdezések listáját, a PLC pedig a program mellett, a háttérben, a beállított időközönként végrehajtja:

1. Az olvasott regiszterek az eszköz **bemeneti címére** (`%IW…`) kerülnek, a leírás szerinti sorrendben, hézag nélkül.
2. A **kimeneti címen** (`%QW…`) lévő értéket a PLC írja ki az eszközbe, de csak RUN állapotban.
3. A cserék eredménye egy **állapotbájtba** (`%IB…`) kerül.

A programban kétféleképpen éred el ezeket: közvetlenül a PLC-változókkal, vagy a `DPRD_DAT` és `DPWR_DAT` utasítással, amely
az eszköz összes adatát egyszerre, a **hardverazonosító** alapján másolja. FB-ben a második a jó út, mert így ugyanaz a
blokk bármelyik példányhoz használható.

**Számformátum:** egy regiszter két bájt, a magas helyi értékű bájt jön elöl. A negatív számok kettes komplemensben vannak,
ezért ezeket `Int` típusként olvasd, ne `Word`-ként.

## 2. Közös hibakódok

Három helyen találkozol hibakóddal, és mindhárom ugyanarról szól, csak más szemszögből.

**Az eszköz válasza (Modbus-kivétel).** Ha az eszköz megkapta a kérést, de nem tudja teljesíteni, a funkciókód legfelső bitjét
1-be állítja, és egy kivételkódot küld:

| Kivételkód | Jelentés | Tipikus ok |
|---|---|---|
| 1 | nem ismert funkciókód | olyan műveletet kértél, amit az eszköz nem tud |
| 2 | nem létező regiszter | rossz regisztercím, vagy túl sok regiszter egy kérésben |
| 3 | érvénytelen érték | tartományon kívüli szám, a SIM vezérlőknél például negatív alapjel |

**Az állapotbájt a PLC-ben.** RS485-ön lekérdezésenként egy (a SIM vezérlőknél az első az olvasásé, a második az írásé),
Etherneten eszközönként egy:

| Állapotbájt | Jelentés |
|---|---|
| `16#00` | rendben |
| `16#01` | nem válaszol (időtúllépés) |
| `16#02` | hibás keret: zavar a buszon, vagy két eszköznek azonos a címe |
| `16#81`, `16#82`, `16#83` | az eszköz 1-es, 2-es vagy 3-as kivétellel felelt |
| `16#FF` | még nem érkezett adat |

**A DPRD_DAT és a DPWR_DAT visszatérési értéke (RET_VAL).** A saját FB-dben ezt figyeld:

| RET_VAL | Jelentés | Mit tegyen a blokk? |
|---|---|---|
| `16#0000` | rendben | feldolgozhatod az adatot |
| `16#8090` | nincs ilyen azonosítójú eszköz, vagy nincs ilyen irányú adata | hibajelzés; a LADDR bekötése rossz |
| `16#80A0` | olvasási hiba | hibajelzés, a régi adatot ne használd |
| `16#80A1` | írási hiba | hibajelzés, az alapjel nem jutott el |
| `16#80B1` | a RECORD rövidebb az eszköz adatánál | javítsd a struktúrát |
| `16#80C0` | még nem érkezett adat | várj, induláskor ez természetes |

A `RET_VAL` nem mondja meg, hogy időtúllépés vagy kivétel volt-e. Ehhez az állapotbájtot kell megnézned.

## 3. SIM-F, SIM-P és SIM-V klímavezérlő

Szimulált teljesítményvezérlők a **Gyakorlótérben**. A Studio szimulátorában önmagukban is válaszolnak, a Táltos Gyár
Gyakorlófalán pedig a szoba klímáját állítják. A kommunikációjuk teljesen azonos, csak a mennyiség más:

| Adat | SIM-F | SIM-P | SIM-V |
|---|---|---|---|
| Feladat | fűtés (olajradiátor) | párásítás | szellőztetés |
| Mértékegység | W | g/h | m³/h |
| Névleges érték | 3000 | 2000 | 800 |
| Gyári slave-cím (RS485) | 11 | 12 | 13 |
| Gyári IP-cím (Ethernet) | `192.168.0.11` | `192.168.0.12` | `192.168.0.13` |
| Kész blokk | `SIMF_Futes` | `SIMP_Parasitas` | `SIMV_Szellozes` |

**Kommunikációs adatok:** RS485-ön Modbus RTU, 9600 baud, 8N1 (a sebesség 19200 és 38400 is lehet); Etherneten Modbus TCP,
502-es port. A Studio 200 ms-onként kérdezi le.

### Regisztertábla

| Regiszter | Funkció | Név | Típus | Tartomány | Hova kerül? |
|---|---|---|---|---|---|
| 0 | 04 | Állapotszó | Word | bitek, lásd lent | bemenet, 0. bájttól |
| 1 | 04 | Pillanatnyi teljesítmény | Int | 0…névleges | bemenet, 2. bájttól |
| 0 | 06, 16 (írás), 03 (olvasás) | Teljesítmény-alapjel | Int | 0…32767 | kimenet, 0. bájttól |

Összesen tehát **4 bájt bemenet és 2 bájt kimenet**. Más regiszter nincs, arra 2-es kivétel jön.

### Állapotszó

Az állapotjelzők a szó **magas bájtjában** vannak. Mivel az a bájt jön elöl, a program az első bemeneti bájt bitjeiként látja
őket (`%In.0`…`%In.4`), a szó többi bitje mindig 0:

| Bit | Érték a szóban | Név | 1, ha… |
|---|---|---|---|
| %In.0 | `16#0100` | Kesz | van tápfeszültség, és nincs hiba |
| %In.1 | `16#0200` | Uzem | éppen dolgozik (a teljesítmény nem 0) |
| %In.2 | `16#0400` | Engedely | az EN bemeneten van engedélyező jel |
| %In.3 | `16#0800` | Hiba | túlmelegedés miatt letiltott (csak a SIM-F-nél fordul elő) |
| %In.4 | `16#1000` | Idotullepes | 3 másodperce nem kapott alapjelet |

A leggyakoribb értékek a megfigyelőtáblában, hexadecimális kijelzéssel:

| Állapotszó | Mit jelent? |
|---|---|
| `16#0500` | készen áll, engedélyezve van, az alapjel 0 |
| `16#0700` | dolgozik |
| `16#0100` | készen áll, de hiányzik az EN jel |
| `16#1500` | készen áll, de a PLC nem küld alapjelet (például STOP-ban van) |
| `16#0C00` | túlmelegedett, hiba miatt letiltott |

> A **Kesz** az EN jeltől függetlenül 1. Azt, hogy az eszköz valóban el tud-e indulni, a Kesz és az Engedely együtt mondja meg.

### Vezérlés: az alapjel

Ezeknek az eszközöknek **nincs külön vezérlőszavuk**, a működésüket egyetlen szám, az alapjel irányítja:

- **0 = kikapcsolva**, minden nagyobb érték a kívánt teljesítmény a táblázat mértékegységében.
- A névleges értéknél nagyobb számot elfogadja, de csak a névleges teljesítményt adja le.
- A 32767-nél nagyobb szám (ilyen a **negatív** is) 3-as kivételt ad, és a régi alapjel marad érvényben.
- A teljesítmény fokozatosan változik, 0-ról a névleges értékig 2 másodperc alatt ér fel.
- Indítójel vagy hibanyugtázás nincs. A hiba magától törlődik, amikor az ok megszűnt.

Más gyártók eszközeinél gyakran van külön **vezérlőszó** is, benne indító, leállító és nyugtázó bittel. Ilyenkor a kimeneti
struktúra első tagja a vezérlőszó, a második az alapjel, minden más ugyanígy működik.

### Mi történik hiba esetén?

| Helyzet | Az eszköz viselkedése | Amit a program lát |
|---|---|---|
| Nincs alapjel 3 másodpercig (PLC STOP, kábelhiba) | az alapjelet 0-nak veszi, leáll | Idotullepes = 1, amíg újra nem jön írás |
| Megszűnik az EN jel | azonnal leáll, a kommunikáció él | Engedely = 0, Uzem = 0 |
| Megszűnik a tápfeszültség | leáll, nem válaszol | RET_VAL `16#80A0`, állapotbájt `16#01` |
| SIM-F: az olaj eléri a 90 °C-ot | letilt, 60 °C alatt indul újra | Hiba = 1, Kesz = 0, Uzem = 0 |

A 3 másodperces **felügyeleti idő** miatt nem elég egyszer elküldeni az alapjelet. A PLC RUN-ban magától ismétli, ezért ezzel
a programban nincs dolgod. A `DPWR_DAT`-ot viszont **minden ciklusban hívd meg**: ha kimarad, a PLC a legutóbb kiírt értéket
küldi tovább, így a fűtés bekapcsolva maradhat, és időtúllépés sem jelzi.

### Mintakeretek

SIM-F, 11-es slave-címmel, RS485-ön. Az utolsó két bájt az ellenőrző összeg (CRC):

| Művelet | Kérés | Válasz |
|---|---|---|
| Állapotszó és teljesítmény olvasása | `0B 04 00 00 00 02 71 61` | `0B 04 04 05 00 00 00 51 48` |
| Alapjel írása: 1500 W | `0B 06 00 00 05 DC 8B A9` | `0B 06 00 00 05 DC 8B A9` |
| Olvasás üzem közben, 1500 W-nál | `0B 04 00 00 00 02 71 61` | `0B 04 04 07 00 05 DC 52 39` |
| Hibás írás: −1 | `0B 06 00 00 FF FF 88 D0` | `0B 86 03 22 63` |

Az első válasz így olvasható: `0B` a slave-cím, `04` a funkció, `04` az adatbájtok száma, `05 00` az állapotszó (készen áll,
engedélyezve), `00 00` a teljesítmény. Az `05 DC` tizenhatos számrendszerben 1500.

Etherneten ugyanez a kérés megy, csak elöl van egy hétbájtos fejléc, a végén pedig nincs CRC. Az állapot olvasása:
`00 01 00 00 00 06 01 04 00 00 00 02`. A fejléc a sorszám (2 bájt), a protokoll (2 bájt, mindig 0), a hátralévő bájtok
száma (2 bájt) és az egységazonosító (1 bájt).

### Bekötés

| Csatlakozó | Mit köss rá? |
|---|---|
| L+, M | 24 V-os táp. Enélkül a buszon sem válaszol. |
| EN | engedélyező jel, 24 V. Köthető fixen az L+-ra, kapcsolón vagy vészleállító érintkezőjén át. |
| RS | RS485-busz, a PLC RS csatlakozójától, több eszköznél egymás után fűzve |
| NET | hálózati kábel a PLC-hez vagy egy ipari switchhez |

Az RS és a NET közül **egy elég**, de a Studióban ugyanazt a kapcsolatot kell beállítanod. A falon a vezérlő *Alapjel*
beállítása „Ipari kommunikáció” legyen. A „Helyi” módban a vezérlő a buszról kapott alapjellel nem törődik, engedélyezéskor
mindig a névleges teljesítményt adja. Gyár nélkül, a Studio szimulátorában a tápot és az EN jelet az eszköz tulajdonságainál
kapcsolhatod.

## 4. XY-MD02 hőmérséklet- és páratartalom-távadó

Valódi, megvásárolható érzékelő, a Gyakorlófalon szimulált párja is van. Csak mér, ezért **kimeneti adata nincs**.

**Kommunikációs adatok:** RS485, Modbus RTU, 9600 baud (19200 is lehet), 8N1, gyári slave-cím: 1. A Studio másodpercenként
kérdezi le.

### Regisztertábla

| Regiszter | Funkció | Név | Típus | Átszámítás | Hova kerül? |
|---|---|---|---|---|---|
| 1 | 04 | Hőmérséklet | Int, előjeles | × 0,1 °C | bemenet, 0. bájttól |
| 2 | 04 | Páratartalom | Int | × 0,1 %RH | bemenet, 2. bájttól |

Összesen **4 bájt bemenet**. A mért értékek tizedes pontosságú egész számok: 235 = 23,5 °C, −205 = −20,5 °C, 452 = 45,2 %.

A beállításai tartóregiszterekben vannak. Ezeket a Studio nem kérdezi le és nem írja, egy PC-s Modbus-programmal állíthatod át őket:

| Regiszter | Funkció | Név | Érték |
|---|---|---|---|
| `16#0101` (257) | 03, 06, 16 | Slave-cím | 1…247 |
| `16#0102` (258) | 03, 06, 16 | Sebesség | 9600 vagy 19200 |
| `16#0103` (259) | 03, 06, 16 | Hőmérséklet-korrekció | −100…100, tized °C |
| `16#0104` (260) | 03, 06, 16 | Páratartalom-korrekció | −100…100, tized %RH |

> A beállítóregisztereket a szenzor nyilvános leírásaiból vettük át, valódi példányon még nem próbáltuk ki. Írás után
> kapcsold ki és be az érzékelő tápját, és ellenőrizd az új beállítást. A Gyakorlófalon a címet és a sebességet az elem
> beállításainál írhatod át, a buszon érkező írásra a szimulált érzékelő 1-es kivétellel felel.

### Állapot és hiba

Az XY-MD02-nek **nincs állapotszava**, saját hibáját nem jelzi. Csak abból tudod, hogy baj van, hogy nem válaszol. Ezért:

- az adat akkor érvényes, ha a `DPRD_DAT` visszatérési értéke 0;
- hiba esetén a RECORD az **utolsó jó értéket** őrzi, tehát a szám önmagában nem árulja el, hogy régi;
- szabályozásnál döntsd el, mi történjen hibás mérésnél. Fűtésnél a biztonságos válasz a kikapcsolás.

### Mintakeretek

| Művelet | Kérés | Válasz |
|---|---|---|
| 23,5 °C és 45,2 % olvasása | `01 04 00 01 00 02 20 0B` | `01 04 04 00 EB 01 C4 8B B3` |
| −20,5 °C és 45,2 % olvasása | `01 04 00 01 00 02 20 0B` | `01 04 04 FF 33 01 C4 3B 9C` |
| Slave-cím átírása 5-re | `01 06 01 01 00 05 19 F5` | `01 06 01 01 00 05 19 F5` |

### Bekötés

| Csatlakozó | Mit köss rá? |
|---|---|
| +, − | tápfeszültség, 5–30 V DC (24 V-ról is megy) |
| A+, B− | RS485-busz, a PLC azonos jelű vezetékére. Ha nem válaszol, próbáld meg felcserélni a kettőt. |

Valódi PLC-hez RS485-ös CPU kell (például Táltos C6C). Két egyforma érzékelőnél az egyik címét **előbb egyedül a buszon** írd
át, mert gyárilag mindkettő 1-es.

## 5. Saját FB a SIM-F-hez, lépésről lépésre

A feladat: egy FB, amely egy indítójelre a wattban megadott teljesítménnyel fűt, és jelzi, ha baj van. A regisztertáblából
minden megvan hozzá, amit tudni kell.

### 1. lépés: az eszköz bekötése

Hozz létre a **Gyakorlótérben** egy projektet Táltos SIM PLC-vel, az *Eszközök és hálózatok* nézetben húzd be a SIM-F
vezérlőt, és kösd a PLC RS485-portjához. Az eszköz neve `SIM_F_1`, a rendszerállandója `"SIM_F_1~IO"` lesz.

### 2. lépés: a regisztertáblából struktúra

Készíts egy új, létrás FB-t `Sajat_Futes` néven, és vedd fel a változóit. A lényeg a két struktúra: a tagjaiknak **pontosan
abban a sorrendben** kell követniük egymást, ahogy a regisztertáblában a bájtok jönnek.

| Szakasz | Név | Típus | Megjegyzés |
|---|---|---|---|
| Input | LADDR | HW_IO | melyik eszköz |
| Input | Start | Bool | 1 = fűtés |
| Input | Watt | Int | kívánt teljesítmény |
| Output | Uzem | Bool | az eszköz dolgozik |
| Output | Hiba | Bool | bármilyen hiba |
| Output | HibaKod | Word | a hibás adatcsere kódja |
| Output | Teljesitmeny | Int | pillanatnyi teljesítmény, W |
| Static | Be | Struct | 4 bájt, a bemeneti adat |
| Static | Ki | Struct | 2 bájt, a kimeneti adat |
| Static | RetBe, RetKi | Word | a két adatcsere eredménye |
| Static | KommRendben | Bool | az olvasás sikerült |

| Struktúra | Tagok sorban | Melyik regiszter? |
|---|---|---|
| Be | Kesz, Uzem, Engedely, Hiba, Idotullepes (mind Bool) | állapotszó, 0. bájt 0–4. bitje |
| Be | Teljesitmeny (Int) | pillanatnyi teljesítmény, 2. bájttól |
| Ki | Alapjel (Int) | teljesítmény-alapjel |

Az öt Bool az első bájtban fér el, az Int pedig mindig páros bájton kezdődik, ezért magától a 2. bájtra kerül. A két struktúra
így bájtra pontosan megegyezik az eszköz adatával.

![Az FB változói a két struktúrával](img/eszkozkomm/iface.png)

### 3. lépés: olvasás és ellenőrzés

- **1. hálózat:** `DPRD_DAT`, LADDR = `#LADDR`, RET_VAL = `#RetBe`, RECORD = `#Be`.
- **2. hálózat:** ha `#RetBe` = 0, akkor `#KommRendben` = 1.

### 4. lépés: az alapjel

- **3. hálózat:** `MOVE` 0 → `#Ki.Alapjel`, és 0 → `#Teljesitmeny`. Ez az alapállapot, ha a következő hálózat feltételei nem teljesülnek.
- **4. hálózat:** `#Start`, `#KommRendben` és `#Be.Kesz` érintkező sorban, utánuk `LIMIT` (Int): MN = 0, IN = `#Watt`, MX = 3000,
  OUT = `#Ki.Alapjel`. A határolás nem dísz: egy negatív szám 3-as kivételt adna.
- **5. hálózat:** `DPWR_DAT`, LADDR = `#LADDR`, RECORD = `#Ki`, RET_VAL = `#RetKi`. Előtte **ne legyen feltétel**, mert a
  leállító 0-t is el kell küldeni.

![A 3–5. hálózat: alapállapot, határolás, írás](img/eszkozkomm/fb.png)

### 5. lépés: visszajelzés és hiba

- **6. hálózat:** `#KommRendben` és `#Be.Uzem` → `#Uzem`.
- **7. hálózat:** `#KommRendben` után `MOVE` (Int): `#Be.Teljesitmeny` → `#Teljesitmeny`.
- **8. hálózat:** három párhuzamos ág, bármelyik elég a `#Hiba` jelzéshez: `#KommRendben` negálva; `#Be.Hiba`; `#RetKi` nem 0.
- **9. hálózat:** `MOVE` (Word) `#RetBe` → `#HibaKod`.
- **10. hálózat:** ha `#RetBe` = 0, akkor `MOVE` (Word) `#RetKi` → `#HibaKod`.

### 6. lépés: hívás és próba

Hívd meg a blokkot a *Main [OB1]*-ben, példány-DB-vel, LADDR = `"SIM_F_1~IO"`. Töltsd le a szimulátorba, és kapcsold be a megfigyelést.

![A saját FB hívása futás közben](img/eszkozkomm/hivas.png)

- [ ] Start = 1, Watt = 1500: két másodpercen belül Teljesitmeny = 1500, Uzem = 1, Hiba = 0.
- [ ] Watt = 5000: a teljesítmény 3000-en megáll.
- [ ] Watt = −1: a teljesítmény 0, és **nincs** hiba, mert a LIMIT 0-t küld.
- [ ] Az eszköz tulajdonságainál vedd le az EN jelet: Uzem = 0, Hiba = 0. Hogyan jeleznéd ezt a kezelőnek?
- [ ] Vedd le a 24 V tápot: Hiba = 1, HibaKod = `16#80A0`.
- [ ] Kapcsold vissza: a blokk magától újraindul. Egy valódi gépnél ez jó így?

**Továbbfejlesztés:**

1. Adj hozzá egy `Tiltva` kimenetet, amely a hiányzó EN jelet mutatja.
2. Valódi PLC-n az induláskor pár ciklusig `16#80C0` a RetBe, ilyenkor a blokk hibát jelez. Szűrd ki.
3. Csinálj belőle párásító- és szellőztetővezérlőt: melyik egyetlen számot kell átírnod? Hogyan lehetne ez bemenet?
4. Hasonlítsd össze a kész `SIMF_Futes` blokkal. Mit old meg másképp?

## 6. Saját FB az XY-MD02-höz

Itt csak a vázlatot adjuk, a többi az előző fejezet alapján menni fog.

| Szakasz | Név | Típus |
|---|---|---|
| Input | LADDR | HW_IO |
| Output | Homerseklet, Paratartalom | Real |
| Output | Ervenyes | Bool |
| Static | Be | Struct: Homerseklet (Int), Paratartalom (Int) |
| Static | RetBe | Word |

1. `DPRD_DAT` a `#Be` struktúrába, a visszatérési érték a `#RetBe`-be.
2. Ha `#RetBe` = 0, akkor `#Ervenyes` = 1.
3. `#Ervenyes` után `CONV` Int → Real, majd `MUL` 0.1-gyel. Külön a hőmérsékletre és a páratartalomra.

**Gyakorlat:** egészítsd ki `Also` és `Felso` határértékkel (Real) és egy `Riasztas` kimenettel. A riasztás hibás mérésnél is
szólaljon meg: a néma érzékelő is veszélyes.

A Gyár nélküli szimulátorban az XY-MD02 nem mér, az értékét a bemenetek között kézzel állíthatod. A Gyakorlófalon a szoba
valódi, változó levegőjét méri.

## 7. SIM-IO távoli I/O-állomás

Szimulált **távoli I/O**: 16 digitális bemenet és 16 digitális kimenet a gép mellett, amelyet a PLC egyetlen buszkábelen vagy
hálózati kábelen ér el. A Táltos Gyárban kétféle kivitele van: kapcsos (DI0…DI15, DQ0…DQ15) és M12-es aljzatos (DI0…DI7, DQ0…DQ7).
A kommunikációjuk azonos.

A passzív I/O sziget csak vezetékeket gyűjt egy kábelbe, ezért nem kell neki táp. A távoli I/O viszont elektronika: **saját
24 V-ot kér**, címe van, és ha elveszíti a PLC-t, magának kell biztonságos állapotba állnia.

**Kommunikációs adatok:** gyári slave-cím 21, 9600 baud, 8N1 (19200 és 38400 is lehet); Etherneten `192.168.0.21`, 502-es port.
A Studio 50 ms-onként kérdezi le. Kész blokk: `SIMIO_Allomas`.

### Így állítsd be a Studióban

1. **Eszközök és hálózatok** nézet: húzd a vászonra a SIM-IO-t, majd kösd a PLC ETH- vagy RS485-portjára. Ettől az állomás
   I/O-címeket kap, PLC-változókat viszont nem.
2. Kattints az állomásra. Az **I/O-változók** táblázatban annak a csatornának adj nevet, amelyiket használod (`Start_gomb`,
   `Szalag`…). A név PLC-változóként jelenik meg, és a program ezen keresztül éri el a csatornát.
3. Állítsd be a csatornákat: **bemeneti késleltetés** (ennél rövidebb jelet nem vesz észre) és **reakció CPU STOP-ra**
   (kikapcsolás, utolsó érték tartása vagy helyettesítő érték: 1).
4. Állítsd be a **frissítési időt** és az elfogadott kimaradó frissítések számát. A kettő szorzata a **felügyeleti idő**, a
   szimulációban legalább 500 ms. A **diagnosztika** jelölőivel kéred, hogy a hiányzó terhelési táp és a zárlat hibaként látszódjon.
5. Töltsd le a programot a PLC-re.
6. Etherneten oszd ki az **eszköznevet**: az *Eszköznév kiosztása (online)…* ablakban válaszd ki az állomást, és nyomd meg a
   *Név kiosztása* gombot. A PLC a neve alapján keresi meg az állomást, és ő adja neki az IP-címet meg a beállításokat. Ha több egyforma
   állomás van, a *LED villogtatása* megmutatja, melyik melyik. RS485-ön név nem kell, ott a slave-cím azonosít.

Ha valami nincs rendben, az állomás kártyáján a hálózati nézetben piros jel látszik, a tulajdonságainál pedig a hiba szövege. A
hiba megjelenése és megszűnése a naplóba is bekerül.

### Regisztertábla

| Regiszter | Funkció | Név | Típus | Hova kerül? |
|---|---|---|---|---|
| 0 | 04 | Állapotszó | Word | bemenet, 0. bájttól |
| 1 | 04 | Digitális bemenetek DI0…DI15 | Word | bemenet, 2. bájttól |
| 0 | 06, 16 (írás), 03 (olvasás) | Digitális kimenetek DQ0…DQ15 | Word | kimenet, 0. bájttól |

A következőket a PLC magától intézi, a programban nem kell velük foglalkoznod:

| Regiszter | Funkció | Név | Tartalom |
|---|---|---|---|
| 2 | 04 | Zárlatos kimenetek | bitenként egy csatorna, mint a kimeneteknél |
| 1 | 06 (írás), 03 (olvasás) | A PLC állapota | 1 = RUN, 0 = STOP: a kimenetek a beállított STOP-reakciót veszik fel |
| 256 | 16, egyszerre 8 regiszter | Felügyeleti idő | ms, legalább 100 |
| 257 | 16 | Diagnosztika | 0. bit: 2L+ hiánya, 1. bit: zárlat |
| 258…261 | 16 | Bemeneti késleltetés | csatornánként 4 bit, a 0. csatorna a legalsó: 0; 0,05; 0,1; 0,4; 0,8; 1,6; 3,2; 12,8; 20 ms sorszáma |
| 262…263 | 16 | Reakció CPU STOP-ra | csatornánként 2 bit: 0 kikapcsolás, 1 utolsó érték, 2 helyettesítő 1 |

Összesen **4 bájt bemenet és 2 bájt kimenet**. A csatornák a szóban bájtonként következnek, a magas bájt jön elöl, így a programban
természetes sorrendben látod őket: ha a kimenet címe `%QW10`, akkor DQ0 = `%Q10.0`, DQ7 = `%Q10.7`, DQ8 = `%Q11.0`.

Az állapotszó bitjei az első bemeneti bájtban:

| Bit | Név | 1, ha… |
|---|---|---|
| %In.0 | Kesz | van tápfeszültség, és nincs hiba |
| %In.1 | Uzem | legalább egy kimenet be van kapcsolva |
| %In.2 | Terheles_tap | a kimenetek terhelési tápja (2L+) megvan |
| %In.3 | Zarlat | egy bekapcsolt kimenet zárlatos |
| %In.4 | Idotullepes | a felügyeleti idő óta nem kapott adatot (beállítások nélkül 3 másodperc) |

### Használat a programban

A legegyszerűbb út, hogy a **PLC-változókat** használod: amelyik csatornának az I/O-változók táblázatban nevet adtál, azt a program
ugyanúgy írja és olvassa, mint a PLC saját lábait. A blokk akkor hasznos, ha a hibát is
kezelni szeretnéd: kapcsolat nélkül a `Bemenetek` 0 lesz, így egy régi 1-es érték nem tart mozgásban semmit. A kettőt ne keverd:
ha a blokk írja a kimeneteket, a `%Q` címüket ne írd máshol.

> A bemenetek a hálózaton **kis késéssel** érkeznek, 50 ms-os lekérdezéssel legfeljebb ennyivel. Egy gyors szalagon ez néhány
> centiméter, ezért az időre érzékeny jelet inkább a PLC saját bemenetére kösd.

### Mi történik hiba esetén?

| Helyzet | Az állomás viselkedése | Amit a program lát |
|---|---|---|
| A PLC STOP-ba megy | a kimenetek azonnal a beállított STOP-reakciót veszik fel (alapból 0) | a program nem fut, a bemenetek tovább frissülnek |
| Kábelhiba, vagy a PLC elhallgat | a felügyeleti idő után ugyanez a reakció | az állapotbájt nem 0, a bemenetek 0-nak olvasódnak |
| Más vagy hiányzó eszköznév (Ethernet) | nem kap adatot, a kimenetek a reakció szerint állnak | mint kábelhibánál; a hálózati nézet megmondja, melyik nevet keresi |
| Megszűnik a terhelési táp (2L+) | a kimenetek feszültségmentesek, a bemenetek élnek | Terheles_tap = 0 |
| Megszűnik az elektronika tápja (L+) | nem válaszol, a kimenetek 0-k | RET_VAL `16#80A0`, állapotbájt `16#01` |
| Zárlatos kimenet | az állomás letiltja a kimeneteit | Zarlat = 1, Kesz = 0 |

A két külön táp miatt a kimenetek egy vészleállító érintkezőjén át lekapcsolhatók úgy, hogy közben a kommunikáció él, és a program
látja, mi történt. Az M12-es kivitelnek ugyanez a négy kapcsa van.

### Mintakeretek

21-es (`16#15`) slave-címmel, RS485-ön. DI0 és DI9 jelez, a PLC a DQ0-t és a DQ2-t kapcsolja be:

| Művelet | Kérés | Válasz |
|---|---|---|
| Kimenetek írása: DQ0, DQ2 | `15 06 00 00 05 00 89 8E` | `15 06 00 00 05 00 89 8E` |
| Állapotszó és bemenetek olvasása | `15 04 00 00 00 02 72 DF` | `15 04 04 07 00 01 02 2E A0` |
| Kimenetek visszaolvasása | `15 03 00 00 00 01 87 1E` | `15 03 02 05 00 8B 17` |

### Bekötés

| Csatlakozó | Mit köss rá? |
|---|---|
| L+, M | az elektronika 24 V-os tápja |
| 2L+ | a kimenetek terhelési tápja; köthető az L+-ra is |
| DI0…DI15 | érzékelők, nyomógombok kimenete (24 V = 1) |
| DQ0…DQ15 | motorindítás, szeleptekercs, lámpa; a másik végük az M-re megy |
| RS vagy NET | RS485-busz, illetve hálózati kábel a PLC-hez vagy egy switchhez |
| X1…X8 (M12-es kivitel) | X1–X4: bemenetek; X5–X8: kimenetek, aljzatonként két csatorna |

## 8. Hibakeresés

| Amit látsz | Ok és teendő |
|---|---|
| RET_VAL `16#80A0`, állapotbájt `16#01` | nem válaszol: táp, kábel, slave- vagy IP-cím, sebesség |
| Állapotbájt `16#02` | két eszköznek azonos a slave-címe, vagy zavaros a busz |
| Állapotbájt `16#83` | érvénytelen értéket írsz, a SIM vezérlőknél jellemzően negatív alapjelet |
| RET_VAL `16#80B1` | a struktúrád rövidebb, mint az eszköz adata: hiányzik egy tagja |
| Nincs hiba, de az értékek összekeverednek | a struktúra tagjainak sorrendje vagy típusa nem egyezik a regisztertáblával |
| Az érték 65331 a −20,5 °C helyett | előjel nélküli típusként olvasod, `Int` legyen |
| Kesz = 1, van alapjel, mégsem indul | nincs EN jel, nézd meg az Engedely bitet |
| Idotullepes = 1 | az írás nem jut el az eszközig: a PLC STOP-ban van, vagy a második állapotbájt hibát mutat |
| Start = 0, mégis dolgozik | a `DPWR_DAT` feltétel mögött van, ezért a leállító 0 nem megy ki |
