# Táltos programozási kézikönyv – adattípusok, példányok, megszakítások, idő

*Lépésről lépésre haladó útmutató a TaltosPLC Studióhoz (Studio 0.16.0-tól, firmware 0.14.0-tól)*

Ez a kézikönyv a Studio 0.11–0.16-os változataiban érkezett, az ipari szabvány (IEC 61131-3) szerinti programozási
eszközöket mutatja be: az új adattípusokat, a struktúrákat és a saját adattípusokat, az időzítők és számlálók látható
példányait, a megszakítás-OB-kat, a PLC óráját és a dátum-idő utasításokat, végül a kereszthivatkozásokat. Minden fejezet
egy kis gyakorlattal zárul, ami a beépített **szimulátorban** is kipróbálható – valódi PLC nélkül.

> **Firmware:** a régi projektek változatlanul futnak a régi firmware-en. Ha egy új funkciót használsz, a Studio
> letöltéskor szól, ha a PLC firmware-je ehhez régi (*PLC → Firmware telepítése…* vagy WiFin *Firmware-frissítés*).
> Hogy melyik funkcióhoz melyik firmware kell, azt a [10. fejezet](#10-melyik-funkcióhoz-melyik-firmware-kell) táblázata mutatja.

---

## Tartalom

1. [Elemi adattípusok és állandók](#1-elemi-adattípusok-és-állandók)
2. [Struktúra, PLC-adattípus, DTL és String](#2-struktúra-plc-adattípus-dtl-és-string)
3. [Időzítők, számlálók és élek példányai – a Hívási beállítások](#3-időzítők-számlálók-és-élek-példányai--a-hívási-beállítások)
4. [Többszörös példány: FB az FB-ben](#4-többszörös-példány-fb-az-fb-ben)
5. [Megszakítás-OB-k](#5-megszakítás-ob-k)
6. [A PLC órája: időzóna, nyári idő, NTP](#6-a-plc-órája-időzóna-nyári-idő-ntp)
7. [Dátum- és időutasítások](#7-dátum--és-időutasítások)
8. [Kereszthivatkozások és programinformáció](#8-kereszthivatkozások-és-programinformáció)
9. [Gyakorló feladatok](#9-gyakorló-feladatok)
10. [Melyik funkcióhoz melyik firmware kell?](#10-melyik-funkcióhoz-melyik-firmware-kell)

---

## 1. Elemi adattípusok és állandók

A Bool, Byte, Word, DWord, Int, DInt, Real és Time mellé a következő típusok kerültek – a nevük, méretük és tartományuk
ugyanaz, mint az ipari PLC-knél:

| Típus | Méret | Tartomány / jelentés | Állandó (példa) |
|---|---|---|---|
| **SInt** | 1 bájt | −128 … 127 | `SINT#-5` |
| **USInt** | 1 bájt | 0 … 255 | `USINT#200` |
| **UInt** | 2 bájt | 0 … 65 535 | `UINT#50000` |
| **UDInt** | 4 bájt | 0 … 4 294 967 295 | `UDINT#3000000000` |
| **LReal** | 8 bájt | dupla pontosságú lebegőpontos szám | `LREAL#3.14159265358979` |
| **Char** | 1 bájt | egy karakter | `'A'`, `CHAR#'A'`, `'$41'` |
| **Date** | 2 bájt | dátum (napok 1990-01-01 óta) | `D#2026-12-20` |
| **Time_Of_Day** | 4 bájt | napszak (ms éjfél óta) | `TOD#18:30:00` |

**Hol használhatók?** PLC-változóként, DB-ben, blokk-interfészben, és a dobozok (MOVE, ADD, CMP, CONV, MIN/MAX…)
adattípus-választójában. A doboz alatti típusfeliratra kattintva választod ki a doboz típusát.

**LReal-ről:** az alapműveletek, összehasonlítás, MOVE, CONV, négyzet/gyök, kerekítések működnek vele; a szögfüggvények
és a CALCULATE csak Real-lel (a pontosan azonos eredmény miatt a PLC-n és a szimulátorban).

> **Gyakorlat 1.** Vegyél fel egy `Szamlalo_U` nevű UDInt PLC-változót (%MD100), és egy ADD dobozzal (típus: UDInt)
> növeld minden ciklusban 1-gyel. Megfigyelésben nézd meg, hogy 2 147 483 647 fölött is pozitív marad.

---

## 2. Struktúra, PLC-adattípus, DTL és String

### 2.1 Struktúra (Struct) egy DB-ben

1. Nyiss meg egy globális DB-t (vagy hozz létre: *Programblokkok → Új blokk hozzáadása → Adatblokk*).
2. Új változó → az *Adattípus* oszlopban válaszd: **Struct (struktúra)**.
3. A sor elején lévő **▸** jellel nyisd le, és a **+ új tag** gombbal vedd fel a tagokat (pl. `Fut` Bool, `Fordulat` Int).
4. Hivatkozás a programban: `"Adatok".Motor.Fut`.

### 2.2 Saját adattípus (PLC-adattípus)

Ha ugyanaz a szerkezet többször kell (pl. három motor adatai), készíts belőle típust:

1. Projektfa: **PLC-adattípusok → Új adattípus hozzáadása** → név: `Motor_adat`.
2. Vedd fel a tagokat (név, típus, alapérték, megjegyzés).
3. A DB-ben a változó típusa: a *PLC-adattípusok* csoportból `"Motor_adat"`. Tömbként is lehet:
   `Array[1..3] of "Motor_adat"` → hivatkozás: `"Adatok".Motorok[2].Fordulat` vagy változó indexszel `"Adatok".Motorok[#i].Fut`.
4. Ha a típust átnevezed, a hivatkozások követik; ha törölnéd, a Studio felsorolja, hol használod.

Egy egész struktúra egyetlen **MOVE**-val átmásolható egy azonos típusú másikba.

### 2.3 DTL – dátum és idő egy struktúrában

A **DTL** beépített, 12 bájtos struktúra: YEAR, MONTH, DAY, WEEKDAY (1 = vasárnap), HOUR, MINUTE, SECOND, NANOSECOND.
A PLC órája (RD_LOC_T) ilyen formában adja az időt (7. fejezet). Állandó: `DTL#2026-12-20-18:30:00`.

### 2.4 String – szöveg

`String[n]` legfeljebb *n* karaktert tárol (1…254, alap 254). DB-ben és FB Static részében használható. Állandó:
`'Hello'` (aposztróf a szövegben: `$'`). Szövegutasítások a *Szöveg (String)* csoportban: S_MOVE, LEN, CONCAT, LEFT,
RIGHT, MID, FIND, DELETE, INSERT, REPLACE, S_CONV (szám ↔ szöveg). Ha az eredmény nem fér el, levágódik; hibás
pozíciónál az ENO 0.

> **Gyakorlat 2.** Készíts `Motor_adat` típust (Fut Bool, Uzemora DInt, Nev String[16]), egy `Gepsor` DB-ben
> `Array[1..2] of "Motor_adat"` tömböt, és CONCAT-tal írd a `"Gepsor".Motorok[1].Nev`-be: `'Szivattyú ' + '1'`.

---

## 3. Időzítők, számlálók és élek példányai – a Hívási beállítások

Az időzítő (TP, TON, TOF, TONR), a számláló (CTU, CTD, CTUD) és az él-érzékelő (R_TRIG, F_TRIG) **emlékszik**: az eltelt
időt, a számlált értéket, az előző bemenetet valahol tárolnia kell. Ezt a tárolót hívjuk **példánynak**. Az ipari
PLC-khez hasonlóan a Studio 0.16.0-tól a példány látható: vagy saját adatblokk, vagy egy FB statikus változója.

### 3.1 Időzítő beszúrása egy OB-be vagy FC-be (egyszeres példány)

1. Húzd a **TON**-t a hálózatba (vagy kattints rá duplán a katalógusban).
2. Megjelenik a **Hívási beállítások** ablak. OB-ben és FC-ben az **Egyszeres példány** választható:
   - **Név:** a javaslat `IEC_Timer_0_DB` (a következő `IEC_Timer_1_DB` …). Átírhatod, pl. `Szellozes_kesl`.
   - **Szám:** *Automatikus* bejelöléssel a következő szabad DB-szám; kivéve a jelölőt kézzel is megadhatod.
3. **OK** → létrejön az adatblokk, a doboz fölött a neve látszik. **Mégse** → a TON nem kerül be.

A példány-DB a projektfában itt van: **Programblokkok → Rendszerblokkok → Programerőforrások**. Megnyitva látod a tagjait:

| Tag | Típus | Jelentés |
|---|---|---|
| **PT** | Time | a beállított idő (a doboz PT lába írja minden híváskor; a -(PT)- tekercs is írhatja) |
| **ET** | Time | az eltelt idő |
| **IN** | Bool | a bemenet állapota |
| **Q** | Bool | a kimenet |

A tagok a programban olvashatók: `"IEC_Timer_0_DB".Q`, `"IEC_Timer_0_DB".ET`. Így a TON kimenetét egy másik hálózat is
felhasználhatja anélkül, hogy a Q lábra változót kötnél.

A számláló példánya `IEC_Counter_0_DB` (típusa a számlálóéhoz igazodik: Int → IEC_COUNTER, DInt → IEC_DCOUNTER …; ha
a doboz típusát átállítod, a példányé követi), tagjai CU, CD, QU, QD, CV. Az él-érzékelőé `R_TRIG_DB` / `F_TRIG_DB`, tagjai CLK, Q.

**Másolás, beillesztés:** a beillesztett időzítő magától új példányt kap (IEC_Timer_1_DB …), hogy ne osztozzon a
másikkal. Ha szándékosan közös példányt akarsz, írd be kézzel a meglévő nevét – a fordító ilyenkor figyelmeztet.

### 3.2 Időzítő-tekercsek és a -(PT)-

Az *Időzítők* csoportban tekercs alakban is megvan a négy időzítő: **-(TP)- -(TON)- -(TOF)- -(TONR)-**. A tekercs
fölé a példány neve, alá az idő kerül; az eredményt érintkezővel olvasod: `"IEC_Timer_0_DB".Q`.

- **-(RT)-** – ha az áramút 1, nullázza a fölötte megadott időzítő példányát.
- **-(PT)-** – ha az áramút 1, az alá írt időt beírja a fölötte megadott példány PT tagjába (pl. műszakonként más
  késleltetés). Csak látható példánnyal működik.

### 3.3 Régi projektek

A 0.16.0 előtti projektekben az időzítők példánya rejtett volt (a név látszott, DB nem tartozott hozzá). Ezek
változatlanul működnek, a régi firmware-en is. Ha egy ilyen időzítőt TIA-szerűvé akarsz tenni, töröld és szúrd be újra,
vagy hozz létre *Új blokk → Adatblokk → Példány-DB: IEC_TIMER* típusú DB-t ugyanazzal a névvel.

---

## 4. Többszörös példány: FB az FB-ben

Ha egy funkcióblokkban (FB) használsz időzítőt, a példányának ott a helye, ahol az FB többi adata is van: az **FB
példány-DB-jében**. Ezt hívjuk **többszörös példánynak** (multipéldánynak). Így egy `Motor` FB minden példánya saját
időzítőt kap, és nem kell minden időzítőnek külön DB.

### 4.1 Időzítő egy FB-ben

1. Nyisd meg az FB-t, és szúrj be egy TON-t.
2. A Hívási beállításokban FB-ben a **Többszörös példány** az alap; a név javaslata `IEC_Timer_0_Instance`.
3. **OK** → az FB interfészében, a **Static** részben megjelenik a változó (`IEC_Timer_0_Instance : IEC_TIMER`), a
   doboz fölött pedig `#IEC_Timer_0_Instance` áll. A tagjai: `#IEC_Timer_0_Instance.Q`, `.ET` …

A Static rész *Adattípus* listájában kézzel is választhatsz időzítő-, számláló- és él-típust (IEC_TIMER, TON_TIME,
IEC_COUNTER, R_TRIG …), és a projekt többi FB-jét.

### 4.2 Egy FB hívása egy másik FB-ben

1. Legyen egy `Motor` FB (pl. Start bemenet, Fut kimenet, benne egy késleltető TON) és egy `Gepsor` FB.
2. Nyisd meg a `Gepsor`-t, és húzd be a `Motor`-t a *Projekt blokkjai* közül (kétszer, két motorhoz).
3. A Hívási beállításokban a **Többszörös példány (a hívó FB Static részében)** az alap; a név `Motor_Instance`, a
   másodiknál `Motor_Instance_1`. **OK** → a `Gepsor` Static részében `Motor_Instance : "Motor"`.
4. Az OB1-ben a `Gepsor`-t egyszeres példánnyal hívod (`Gepsor_DB`). Ebben az egy DB-ben lesz minden: a két motor adata
   és mindkettő időzítője – hivatkozás: `"Gepsor_DB".Motor_Instance.IEC_Timer_0_Instance.ET`.

> **Gyakorlat 3.** Készítsd el a fenti `Motor` FB-t (Start → TON 2 s → Fut), hívd meg kétszer a `Gepsor` FB-ben
> többszörös példánnyal, a `Gepsor`-t pedig az OB1-ben. A szimulátorban figyeld meg, hogy a két motor ideje külön fut.

---

## 5. Megszakítás-OB-k

A főciklus (OB1) mellett a program bizonyos részei **eseményre** futhatnak, akár a főciklus közepén is:

| Fajta | OB-szám | Mikor fut? | Alapprioritás |
|---|---|---|---|
| **Ciklikus megszakítás** | OB30–38 | állandó időközönként (pl. 100 ms), a ciklusidőtől függetlenül | 8 |
| **Késleltetett megszakítás** | OB20–23 | az SRT_DINT utasítás után a megadott idő elteltével, egyszer | 3 |
| **Hardveres megszakítás** | OB40–47 | egy digitális bemenet felfutó vagy lefutó élére | 18 |
| **Időhiba** | OB80 | ha a ciklus túllépi a maximális ciklusidőt | 22 |

A nagyobb prioritású megszakítja a kisebbet. Az OB1 mindig a legkisebb.

### 5.1 Ciklikus OB létrehozása

1. *Programblokkok → Új blokk hozzáadása → Szervezőblokk* → **Fajta:** Ciklikus megszakítás. A szám magától a
   következő szabad (OB30), a **ciklusidő** itt megadható (pl. 100 ms).
2. Az OB fejléce alatti sávban később is állítható a ciklusidő, a **fáziseltolás** (ha több ciklikus OB azonos ütemben
   indulna, széthúzhatók) és a prioritás.
3. Az OB interfészének *Input* része az **indítási adatokat** mutatja (csak olvasható): `Initial_Call` (első futás),
   `Event_Count` (hány indítás maradt ki, mert az előző még futott).

Tipikus felhasználás: szabályozó (PID) futtatása pontos ütemben, mintavételezés, villogó.

### 5.2 Hardveres megszakítás egy bemenetre

1. Hozz létre egy *Hardveres megszakítás* OB-t (OB40).
2. *Eszközkonfiguráció* → a digitális bemenetek táblájában a **Megszakítás** oszlopban válaszd ki a bemenet felfutó
   (vagy lefutó) éléhez az OB40-et. (Ugyanitt a *+ új hardveres OB…* rögtön létre is hozza.)
3. Az OB40 indítási adatai közt az `LADDR`, `IChannel`, `EventType` mondja meg, melyik bemenet, milyen él indította.

Felhasználás: gyors esemény (pl. darabszámlálás, vészjelzés), amit a főciklus ideje alatt nem szabad elmulasztani. A
bemeneti szűrési idő (*Bemeneti szűrés* oszlop) itt is érvényes.

### 5.3 Időhiba-OB (OB80)

Ha van OB80, a ciklusidő túllépésekor a CPU nem áll le azonnal STOP-ba, hanem lefuttatja az OB80-at, és RUN-ban marad
(a maximális ciklusidő kétszereséig). OB80 nélkül a túllépés STOP-ot okoz – ugyanúgy, mint az ipari PLC-knél.

### 5.4 A megszakítások utasításai

A *Megszakítások* csoportban: **SRT_DINT** / **CAN_DINT** / **QRY_DINT** (késleltetett megszakítás indítása, törlése,
lekérdezése), **SET_CINT** / **QRY_CINT** (ciklikus OB ütemének állítása futás közben), **ATTACH** / **DETACH**
(hardveres esemény OB-hez rendelése a programból), **DIS_AIRT** / **EN_AIRT** (a megszakítások késleltetése egy
programrész idejére – pl. több változó egyben történő írásához).

> **Gyakorlat 4.** Készíts egy OB30-at 500 ms-os ciklusidővel, amelyben egy MW10-et minden futáskor 1-gyel növelsz.
> A szimulátorban figyeld meg: 10 s alatt pontosan 20-at lép, akármilyen hosszú az OB1.

---

## 6. A PLC órája: időzóna, nyári idő, NTP

A CPU órája **UTC-ben** (rendszeridő) jár; a helyi időt az időzóna és a nyári időszámítás szabálya adja – mint az ipari
PLC-knél. A lapnak nincs elemes órája: tápkimaradás után az óra 2012-01-01-ről indul, amíg be nem állítják.

1. *Eszközkonfiguráció → **Pontos idő*** kártya: időzóna (pl. *Közép-európai idő (Budapest…)*), a nyári időszámítás
   magától az EU-szabályra áll (március utolsó vasárnapja – október utolsó vasárnapja).
2. **NTP** (időszerver): bekapcsolva a PLC a megadott szerverekről magától veszi az időt – ehhez a PLC-nek
   internetet elérő WiFi-hálózatra kell csatlakoznia (meglévő hálózat mód).
3. Kézi beállítás: **PLC → Idő beállítása (online)…** – a számítógép idejének átvétele vagy kézi helyi idő. A
   szimulátor az első letöltéskor magától a számítógép idejét kapja.

---

## 7. Dátum- és időutasítások

A *Dátum és idő* csoportban:

| Utasítás | Mire jó? |
|---|---|
| **RD_LOC_T** / **RD_SYS_T** | a helyi / UTC idő kiolvasása DTL-be |
| **WR_LOC_T** / **WR_SYS_T** | az óra beállítása a programból |
| **T_CONV** | átalakítás: Time ↔ egész, Date/TOD ↔ egész, DTL → Date/TOD, Date → DTL |
| **T_ADD** / **T_SUB** | idő hozzáadása / kivonása (Time, TOD, DTL) |
| **T_DIFF** | két időpont különbsége Time-ban |
| **T_COMBINE** | Date + Time_Of_Day → DTL |
| **TIME_TCK** | ms-os rendszerszámláló (időmérésre) |

Az összehasonlítók (CMP ==, <, >…) DTL-re is működnek.

> **Gyakorlat 5 – esti világítás.** RD_LOC_T → `"Ido".Most` (DTL). T_CONV-val vedd ki belőle a napszakot (TOD), és két
> összehasonlítóval kapcsold a lámpát, ha `TOD#18:00:00` ≤ napszak < `TOD#22:00:00`. A *PLC → Idő beállítása* ablakban
> állíts be 17:59:50-et, és figyeld, ahogy 10 s múlva bekapcsol.

---

## 8. Kereszthivatkozások és programinformáció

Nagyobb programban gyakori kérdés: *hol írja ezt a bitet a program?* Erre valók a kereszthivatkozások.

- **Eszközök → Kereszthivatkozások** (F11), vagy jobb klikk egy operanduson → *Kereszthivatkozások: …*. A listában
  minden változó, cím és blokk szerepel azzal, hogy melyik blokk melyik hálózata **olvassa** (R) vagy **írja** (W);
  a sorra kattintva a Studio a hálózatra ugrik. A ⚠ jel azt mutatja, ha egy bitet több helyen ír a program – ez a
  leggyakoribb hiba a kezdőknél. A szimbolikus (`"Motor"`) és az abszolút (`%Q0.0`) hivatkozás egy sorba kerül.
- **Projektfa → Programinformáció:**
  - **Hívási struktúra** – melyik OB melyik FC/FB-t hívja (a példánnyal, a hívás helyével);
  - **Kiosztási lista** – az I, Q, M terület bájtonként és bitenként: mi foglalt, mit használ a program, melyik bit
    tartozik lábhoz – új változónak így könnyű szabad címet találni;
  - **Erőforrások** – a blokkok, a memória és a programkép mérete.

---

## 9. Gyakorló feladatok

1. **Parkoló számláló:** CTUD-val számold a be- és kihajtó autókat (két bemenet), a `"IEC_Counter_0_DB".CV` értéket
   jelenítsd meg a webes HMI-n, és kapcsold a „MEGTELT” lámpát, ha a CV ≥ 20.
2. **Szivattyúpár FB-vel:** egy `Szivattyu` FB (Start, Hiba bemenet; Fut kimenet; bekapcsolás-késleltetés TON-nal,
   többszörös példánnyal). Egy `Szivattyuhaz` FB hívja kétszer; a működési időt (DInt, s) egy OB30 (1 s) számolja.
3. **Pontos ütemű villogó:** OB30 (250 ms) negálja egy kimenet állapotát; hasonlítsd össze az órajel-memória 2 Hz-es
   bitjével.
4. **Gyors darabszámlálás:** egy bemenet felfutó éléhez rendelj OB40-et, abban növelj egy DInt-et. Nézd meg, hogy a
   főciklus mesterséges lassítása (pl. egy hosszú FOR-szerű ugrásos ciklus) sem veszít el impulzust.
5. **Műszaknapló:** RD_LOC_T + struktúratömb (`Array[0..9] of "Esemeny"`, benne DTL és String[20]) – minden
   gépindításkor írd be az időt és egy szöveget a következő helyre.

---

## 10. Melyik funkcióhoz melyik firmware kell?

| Funkció | Studio | Firmware |
|---|---|---|
| Kereszthivatkozások, programinformáció | 0.11.0 | – (nem kell új) |
| SInt, USInt, UInt, UDInt, LReal, Char, Date, Time_Of_Day | 0.12.0 | 0.10.0 |
| Struct, PLC-adattípus, DTL, String és szövegutasítások | 0.13.0 | 0.11.0 |
| Dátum- és időutasítások, időzóna, NTP | 0.14.0 | 0.12.0 |
| Megszakítás-OB-k és utasításaik | 0.15.0 | 0.13.0 |
| Látható példányok (példány-DB, többszörös példány), -(PT)- | 0.16.0 | 0.14.0 |

A firmware-t a Studio telepíti: USB-n *PLC → Firmware telepítése…*, WiFin (megbízható gépről) *Firmware-frissítés WiFin…*.
A PLC-n tárolt program a frissítés után is megmarad.
