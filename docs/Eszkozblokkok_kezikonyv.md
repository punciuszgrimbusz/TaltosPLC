# Eszközök funkcióblokkjai – terepi eszköz vezérlése kész FB-vel

*Lépésről lépésre haladó útmutató a TaltosPLC Studióhoz (Studio 0.23.0-tól; valódi PLC-n firmware 0.15.0-tól)*

Sok ipari eszközhöz nem csak leíró, hanem **kész funkcióblokk** is jár: behúzod a programba, megadod, melyik eszközről van
szó, és bitek meg nyers számok helyett „engedélyezés”, „alapjel” és „hiba” lábakkal dolgozol. Ebben a gyakorlatban a
szimulált fűtésvezérlőt (**SIM-F**) kapcsolod így, a végén pedig a saját eszközöd leírójába teszel blokkot.

> **Gyorsan:** (1) eszköz bekötése az *Eszközök és hálózatok* nézetben; (2) *Utasítások* kártya → *Eszközök
> funkcióblokkjai* → a blokk behúzása; (3) *Hívási beállítások*: példány-DB; (4) LADDR = az eszköz rendszerállandója, pl.
> `"SIM_F_1~IO"`; (5) letöltés, megfigyelés. Kész példa: *Projekt → Példa: Klímavezérlők a saját funkcióblokkjukkal*.

---

## Tartalom

1. [Miből áll össze?](#1-miből-áll-össze)
2. [Az eszköz bekötése](#2-az-eszköz-bekötése)
3. [A blokk behúzása](#3-a-blokk-behúzása)
4. [A hardverazonosító](#4-a-hardverazonosító)
5. [A blokk lábai](#5-a-blokk-lábai)
6. [Mi van a blokkban?](#6-mi-van-a-blokkban)
7. [DPRD_DAT és DPWR_DAT](#7-dprd_dat-és-dpwr_dat)
8. [Blokk a saját eszközleírómban](#8-blokk-a-saját-eszközleírómban)
9. [Hibakeresés](#9-hibakeresés)

---

## 1. Miből áll össze?

| Rész | Mit tud? | Hol találod? |
|---|---|---|
| Eszközleíró (`.tdd`) | milyen adatai vannak az eszköznek, és hogyan kell lekérdezni | hálózati nézet, katalógus |
| Funkcióblokk (FB) | az adatokból kezelhető lábakat csinál | *Utasítások* → *Eszközök funkcióblokkjai* |
| Hardverazonosító | megmondja a blokknak, melyik eszközzel dolgozzon | *PLC-változók* → *Rendszerállandók* |

Az iparban a leírófájl (GSD, GSDML) **csak az eszközt írja le**, a blokkot a gyártó külön könyvtárban vagy támogatási
csomagban adja. A Studióban a kettő egy fájlban utazik, hogy ne kelljen külön könyvtárat keresni. A használat ettől
ugyanaz: a blokk másolata a *Rendszerblokkok* közé kerül, és a hardverazonosítóval címzed az eszközt.

## 2. Az eszköz bekötése

1. Válaszd a **Gyakorlóteret**, és hozz létre egy projektet egy **Táltos SIM** PLC-vel.
2. Az *Eszközök és hálózatok* nézetben húzd be a **SIM-F** eszközt, és kösd a PLC RS485- vagy ETH-portjához.

Bekötés után az eszköz tulajdonságainál látszik a **hardverazonosítója** (256-tól osztja a Studio) és a hozzá járó blokk neve.

## 3. A blokk behúzása

Nyisd meg a *Main [OB1]* blokkot, és az *Utasítások* kártya alján, az **Eszközök funkcióblokkjai** csoportból húzd a
hálózatba a `SIMF_Futes` blokkot. A *Hívási beállítások* ablakban fogadd el a felajánlott példány-DB-t.

- A `SIMF_Futes` FB és a példány-DB-je a *Programblokkok* → *Rendszerblokkok* → **Eszközblokkok** mappába kerül, így nem
  keveredik a saját blokkjaiddal.
- **Dupla kattintás a hívás dobozán** megnyitja a blokkot. Megfigyelés közben annak a példánynak az értékeit látod,
  amelyik hívásról megnyitottad. Ez minden FB és FC hívásán működik.
- Az eszközblokk **írásvédett**: megnyithatod, megfigyelheted, másolhatsz belőle, de nem módosíthatod. Ha át akarod írni, a
  *Projekt* → **Projektbeállítások…** ablakban pipáld be az *Eszközblokkok szerkesztésének engedélyezése* jelölőt.
- Több egyforma eszköznél az FB csak egyszer kerül be, de **minden eszköznek külön példány kell**.

## 4. A hardverazonosító

A blokk **LADDR** bemenete várja, hogy melyik eszközről van szó. Kattints duplán a lábra, és válaszd a listából az eszköz
rendszerállandóját:

![A LADDR láb kitöltése a rendszerállandók listájából](img/eszkozblokk/laddr.png)

A rendszerállandó neve az eszköz nevéből és a `~IO` végződésből áll, a típusa `HW_IO`. Ha az eszközt átnevezed, a program
magától követi, a száma pedig nem változik. Az összeset a *PLC-változók* → **Rendszerállandók** fülön látod.

## 5. A blokk lábai

A három klímavezérlő blokkja (`SIMF_Futes`, `SIMP_Parasitas`, `SIMV_Szellozes`) egyforma:

| Láb | Típus | Jelentés |
|---|---|---|
| LADDR | HW_IO | az eszköz hardverazonosítója |
| Enged | Bool | 1 = működhet, 0 = az alapjel 0 |
| Alapjel | Real | alapjel a névleges érték százalékában, 0…100 |
| Nevleges | Real | a 100 %-hoz tartozó érték; üresen 3000 W, 2000 g/h, 800 m³/h |
| Kesz, Uzem | Bool | üzemkész, illetve éppen dolgozik |
| Tiltva | Bool | az eszköz EN bemenetén nincs engedélyező jel |
| Teljesitmeny | Real | pillanatnyi teljesítmény W-ban, g/h-ban, illetve m³/h-ban |
| Hiba | Bool | kommunikációs hiba vagy az eszköz hibája |
| Allapot | Word | állapotkód, lásd lent |
| DiagId | Word | a hibás adatcsere kódja (a 7. fejezet táblázata) |

| Allapot | Jelentés |
|---|---|
| `16#7002` | nincs hiba |
| `16#8401` | az eszköz hibát jelez |
| `16#8402` | tiltva: hiányzik az EN jel (ez nem hiba) |
| `16#8600` | nem sikerült az olvasás |
| `16#8601` | nem sikerült az írás |

Az XY-MD02 érzékelő blokkja (`XYMD02_Homero`) valódi PLC-hez is használható: °C-ban és %-ban adja a mért értékeket, az
`Ervenyes` láb pedig megmondja, hogy frissek-e.

![A blokk futás közben, megfigyeléssel](img/eszkozblokk/hivas.png)

## 6. Mi van a blokkban?

Nyisd meg a `SIMF_Futes` blokkot a projektfából. Létrában van megírva, és mindig ugyanazt a három lépést végzi:

1. **Olvasás:** a `DPRD_DAT` az eszköz összes bemeneti adatát egyszerre a `#Be` struktúrába teszi.
2. **Feldolgozás:** a százalékot névleges értékké számolja, és kiosztja az állapotbiteket.
3. **Írás:** a `DPWR_DAT` a `#Ki` struktúrát egyszerre elküldi.

![A blokk belseje: az alapjel átszámítása és a kimenetek írása](img/eszkozblokk/fb.png)

**Gyakorlat:** egészítsd ki a blokkot egy `Max` bemenettel, amely a megadott százaléknál levágja az alapjelet!

## 7. DPRD_DAT és DPWR_DAT

A két utasítást (*Utasítások* → *Elosztott I/O*) a saját programodban is használhatod. Egy eszköz **teljes** adatát viszik át
egyszerre, így az összetartozó értékek mindig ugyanabból a lekérdezésből származnak.

- **LADDR**: az eszköz hardverazonosítója.
- **RECORD**: az adatok helye: struktúra, tömb, változó vagy `P#…` terület. Legalább akkora legyen, mint az eszköz adata.
- **RET_VAL**: 0, ha sikerült, különben hibakód; ilyenkor az ENO is 0.

| RET_VAL | Jelentés |
|---|---|
| `16#0000` | rendben |
| `16#8090` | nincs ilyen azonosítójú eszköz, vagy nincs ilyen irányú adata |
| `16#80A0` / `16#80A1` | az eszköz nem válaszol: olvasási / írási hiba |
| `16#80B1` | a RECORD rövidebb az eszköz adatánál |
| `16#80C0` | még nem érkezett adat (közvetlenül indulás után) |

Hibás olvasáskor a RECORD tartalma nem változik.

## 8. Blokk a saját eszközleírómban

1. Írj a projektben egy FB-t, amelynek van egy **HW_IO** típusú bemenete (pl. `LADDR`).
2. Nyisd meg az *Eszközleíró-szerkesztőt* a saját eszközöddel, és a **Funkcióblokkok** kártyán válaszd ki az FB-t.
3. Telepítsd a leírót, vagy mentsd fájlba. A blokk ezután mindenhol megjelenik, ahol a leírót telepítik.

A blokk csak a **saját (#) változóit** használhatja: PLC-változó, adatblokk, abszolút cím vagy másik FB nem lehet benne,
mert azok a másik projektben nincsenek meg.

> A már használt blokkot a leíró frissítése **nem** írja át a projektben. Ha az újat szeretnéd, töröld a régi FB-t, és
> húzd be újra.

## 9. Hibakeresés

| Amit látsz | Ok és teendő |
|---|---|
| „a LADDR nincs bekötve” figyelmeztetés | válaszd ki az eszköz rendszerállandóját |
| „Nincs ilyen rendszerállandó” | az eszköz nincs ehhez a PLC-hez kötve, vagy törölted |
| „a blokk a(z) … eszközhöz készült” | másik típusú eszköz azonosítóját adtad meg |
| Allapot `16#8600` | nézd meg az eszköz tápját, címét és a kábelt |
| Allapot `16#8402` | kapcsold be az EN jelet; szimulátorban az eszköz tulajdonságainál |
| Kesz = 1, de nem dolgozik | az Enged láb 0, vagy az Alapjel 0 |
| „Írásvédett rendszerblokk” üzenet | a szerkesztést a *Projektbeállítások…* ablakban engedélyezheted |
| A letöltés firmware-frissítést kér | valódi PLC-n legalább 0.15.0-s firmware kell |
