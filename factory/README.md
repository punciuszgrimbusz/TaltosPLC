# Táltos Gyár

Önálló, voxeles 3D folyamatszimulátor: kis automatizált gépek építése és PLC-program kipróbálása hardver nélkül.

- Webes változat: https://punciuszgrimbusz.github.io/TaltosPLC/gyar/
- Windows-alkalmazás: `TaltosGyar-telepito.exe` vagy `TaltosGyar-hordozhato.exe` a kiadások között (Releases). A telepített Studiót magától megtalálja.
- Helyi build: `npm ci && npm run build` → `../dist/TaltosGyar.html` (egy fájl, internet nélkül is fut)

## Használat

1. A **Példák** menüben a *Válogatószalag* kész programmal indul: **Indítás**, majd a 3D-képen a zöld gomb.
2. Saját gép: válassz elemet balról, tedd le a csarnokban (R: forgatás), a tulajdonságait jobb oldalon állítod.
3. Az **I/O-táblában** minden jel címet kap (`%I0.0`, `%Q0.0` …). Kézi módban a kimeneteket itt kapcsolod.
4. **Studio (élő)**: nyisd meg a TaltosPLC Studiót ugyanebben a böngészőben, egy másik ablakban, és válaszd fent ezt a módot.
   A PLC-t a Studio szimulátora futtatja, a Gyár folyamatosan küldi az érzékelőket és fogadja a kimeneteket, közben a Studióban
   megy a megfigyelés. *A gép projektjének megnyitása a Studióban* gombbal a jelek kész PLC-változóként kerülnek át.
   A Studióból a Gyár a PLC menüből nyitható.
   **Beépített PLC**: a jelenetbe mentett `.taltos` programot a Gyár maga futtatja, Studio nélkül.
   **Valódi PLC**: ha a Studio (0.30.0 vagy újabb) USB-n egy 0.18.0-s vagy újabb firmware-ű PLC-hez kapcsolódik, az online kártya *Táltos Gyár* részén
   *A valódi PLC hajtsa a gépet…* gombbal a lapon futó program mozgatja a gépet. A gép bemeneteit ilyenkor a Gyár adja, a lap valódi
   kimenetei alapból tiltva vannak. Kilépéskor a CPU STOP-ba kerül.
5. A **Kényszer** oszlop egy jelet 0-ra vagy 1-re rögzít: így próbálható ki egy beragadt érzékelő.

Válogatáshoz: **görgős pálya** (egyenes és íves), **döntött pálya** (szalag vagy görgősor, két magasság között), **fordítóasztal** (90°), **emelő** két vagy három szinttel. Emeletes pályához az
*Alátámasztás* legyen *Bakokon* vagy *Láb nélkül*, a munkamagasság pedig az emelő tulajdonságainál kiírt szint. A **darabadagoló**
darabjait te állítod össze (név, alak, méret, szín, anyag, arány; legfeljebb hatfélét). A **színérzékelőnek** legfeljebb hat digitális
kimenete van, mindegyikhez saját szín és tűrés tartozik. Az érzékelőnél előbb a fajtáját
választod (optikai, induktív, szín), utána a **rögzítését**: állványon, vagy karos állványon, ahonnan fölülről nézi a pályát.

**SCARA robot**: két karral és vákuumos megfogóval visz át darabokat. Legfeljebb nyolc betanított pontja lehet, mindegyiknek saját jele van
(*Menj ide*), ezen kívül egy süllyesztés- és egy megfogójelet kap. Pontot a *Betanítás a képen* gombbal, majd a helyre vagy futó gépnél a megállt darabra
kattintva adsz meg. A pontok számát a képen az egérrel a helyére húzhatod, futó gépnél is.
Minden pontnak lehet saját magassága (a szalag vagy asztal munkamagassága), így a robot alacsonyabb szalagról magasabbra is átrak. A robot addig ereszkedik, amíg fel nem fekszik, legkésőbb a pont magasságáig. Vízszintesen csak felhúzott Z-tengellyel indul.
Az adagoló darabja lehet **doboz alja** vagy **doboz fedele** is: az aljba tárgyak tehetők, a rátett fedél bepattan, és onnantól egy kész doboz.
A darabokat a pálya végén **ütköző** állítja meg. Kész minták: *Doboz összerakása robottal*, *Dobozoló sor robottal*, *Átrakás magasabb szalagra*.

A **jelzőoszlopnak** egy–öt lámpája lehet, mindegyik színe választható, és minden lámpának saját jele van. A falon ugyanez kézzel kötendő be.

**Séta (Tab)**: a csarnok belső nézetben is bejárható. W A S D: járás, Shift: futás, Szóköz: ugrás, C: guggolás (még egyszer: felállás), Q: ráközelítés, Tab: vissza.
A séta onnan indul, ahol a szabad kamera áll, és kilépéskor a kamera is ott marad, ugyanarra nézve; csak a magasság változik. Szabad kameránál a W A S D a kamerát viszi, a Shift gyorsít.
Séta közben építhetsz is: E: elempaletta, kattintás: az elem beállításai, nyomva tartva: áthelyezés, R vagy görgő: forgatás, Ctrl+C / Ctrl+V: másolás, Delete: törlés.
A megnézett robot pontjai is húzhatók. F5: indítás és szünet, Shift + F5: leállítás. Futó gépnél a gombokat megnyomod, a darabokat megfogod. Sétapályához
**lépcső**, **híd** és **pódium** van (Járószintek), korláttal; kész minta a *Sétapálya* példa.

Az elemek nem csúszhatnak egymásba: ütköző helyen a keret piros, elengedéskor az elem az utolsó szabad helyre ugrik vissza.

## Gyakorlófal

Fent a **Gyakorlófal** gombbal váltasz át. Pneumatikai oktatófal: szelepek, hengerek, érzékelők, relék és egy PLC kerülhet rá, és
csak az működik, amit csővel, illetve vezetékkel rendesen bekötöttél.

1. A **Példák** menüben a *Három henger, egy PLC* kész programmal indul. Kattints a képre: W A S D: járás, egér: nézelődés, Q nyomva tartva: ráközelítés, Tab: vissza a menükhöz.
   Szóköz: ugrás (a fal alatti asztalra is), C: guggolás, még egyszer C: felállás.
2. Elem: a fal jobb oldalán álló palettáról kattintással veszed kézbe, majd kattints a helyére a falon (R vagy görgő: forgatás). A hengerérzékelő a hengerre pattan.
   Végálláskapcsolót vagy érzékelőt egy hengerhez közelítve zöld mező mutatja a löketet, és azt, hol kapcsolna.
3. Cső és vezeték: kattints az egyik csatlakozóra, majd a másikra. Csövet a csatlakozójára kattintva, vezetéket a jobb gombbal húzol ki.
   A nyomás alatt kihúzott cső vége csapkod és fúj, amíg vissza nem dugod.
   A késve kikapcsoló időrelé a tekercsén (A1, A2) kívül állandó tápfeszültséget is kér (L+, M).
4. Rendezés: a kábelt megfogva bilincset teszel rá, felette a görgő a hosszát állítja, a T magától elrendezi vagy újra lazára engedi.
   Beállítások (nyomás, fojtás, idő, löket, szín…): séta közben kattints az elemre, kis ablakban nyílnak meg.
5. Az elzárócsapot, a tápegységet, a gombokat és karokat kattintással működteted. Alul az **Ellenőrzés** sorolja a bekötési hibákat.
   Az elemek előlapján rajzjel mutatja, melyik érintkező nyitó (NC) és melyik záró (NO), mindig alaphelyzetben. Ha egy tekercs vagy lámpa
   a bekötés miatt sosem kaphat feszültséget, azt is jelzi.
6. Másolás: Ctrl+C a megcélzott vagy kijelölt elemen, Ctrl+V a kézbe adja a másolatot a beállításaival.
7. A falon lévő PLC-t a **Studio (élő)** vagy a **Beépített PLC** futtatja, ha az L+ és az M be van kötve.

A fal `.tfal` fájlba menthető.

## Mester mód

Fent a **Mester mód** gombbal váltasz át. A csarnok gépei és a Gyakorlófal bekötése egyben: a gép elemei csak azt kapják meg, amit
felszereltél és bekötöttél. Induló minták a **Példák** menüben: két teljesen bekötött gép és egy *Félkész gép*, amelyet neked kell befejezni.

1. **Gép**: tedd le az elemeket, ahogy a Csarnokban. A hajtómotor és a robot megfogója az elemmel együtt jár, csak be kell kötnöd; a szalag, a görgős és a
   döntött pálya motorjának a helye (eleje, közepe, vége, jobb vagy bal oldal) a Tulajdonságoknál választható.
   Az **érzékelő** állhat állványon, vagy lerakáskor egy szalagra mutatva állvány nélkül is felszerelődik: a szalag szélére vagy konzolra (R váltja, merre néz). Más elem álló oldalára is tehető.
   A felszerelt érzékelő a hordozójával együtt mozog, és húzva csúsztatható rajta.
2. **Szekrény**: minden gépnek egy közös gépszekrénye van, benne a 24 V-os tápegység a sorkapcsával és a levegő-előkészítő: az áramot és a levegőt innen
   vételezed. A szerelőlapra ugyanazok az elemek kerülhetnek, mint a Gyakorlófalra (PLC, szelepek, relék…).
3. **Kis gépszekrények**: állítható méretben, bárhová leteheted őket, és a szerelőlapjukra is bármi kerülhet. A lábakon álló szekrényből a kábelek az alján
   vagy az oldalán lévő kábelátvezetőn jönnek ki (megfogva szabadon áthúzhatod máshová, két sorban is), onnan pedig szabadon lógnak, ahogy a Gyakorlófalon.
4. **Kábelek**: kattints a gép csatlakozójára, majd a szekrényben a másikra. Amelyik készüléknek egyetlen jele van (érzékelő, nyomógomb, kétállású kapcsoló), annak a kábele **M8-as**, három
   pólussal (+24 V, 0 V, jel), a kétjeleseké **M12-es**, négy pólussal, a nagyobb gépeké M23-as. A szekrények **I/O
   szigeteit** egyetlen M23-as kábel köti össze: a gép felől 8 db M12-es aljzat (X1–X8), a PLC felől aljzatonként egy kapocspár (X1.0 és X1.1), a +24 V-ot és a 0 V-ot pedig egyszer kell bekötni, a központi L+ és M kapocsra.
   Egy aljzatba egy kábel megy. Az M8-as kábel M8-as és M12-es aljzatba is bedugható (fordítva nem), M12-esben mindig a .0 csatornára kerül. Két egyjeles készülékhez a szekrénybe szerelhető **M12-ből két M8-asra bontó** átalakító vagy
   az M12-es sorkapcsos átalakító kell; M8-asból sorkapocsba is van átalakító. Az aljzatos szigetnek nem kell külön táp, a 24 V a kábelén érkezik, és bármelyik csatorna lehet be- vagy kimenet. A **24 V-os kábelelosztóról** egyetlen tápkábel mehet másik
   szekrénybe vagy közvetlenül a HMI-re; a kis **tápelosztó** ebből a kábelből ad külön +24 V-os és 0 V-os kapcsokat. Két tápegység +24 V-ját ne kösd össze: indításkor
   az egyik lefüstölhet. Ilyenkor sehol nincs áram, amíg a kormos, KIÉGETT cédulás tápot ki nem cseréled a Tulajdonságoknál.
5. **Távoli I/O**: 16 be- és kimenetes állomás kapcsokkal vagy M12-es aljzatokkal. Rendes +24 V-ot és 0 V-ot kér a kapcsain (külön az elektronikának és a kimeneteknek), a PLC hálózati kábelen vagy RS485-buszon éri el, a Studióban
   ez a SIM-IO eszköz. Etherneten a PLC az **eszközneve** alapján találja meg: a nevet futó gépnél a Studióból osztod ki neki (az állomás tulajdonságai → Eszköznév kiosztása), az IP-címét már a PLC adja.
   Ha a PLC STOP-ba megy, vagy megszakad a kapcsolat, a kimenetei a Studióban csatornánként beállított állapotba kerülnek (alapból 0).
6. **Munkahenger**: szögben is felszerelhető, lefelé vagy felfelé is nézhet. A **hengerérzékelő** külön elem: vedd a kezedbe, és kattints a henger zöld hornyán
   oda, ahol jeleznie kell. Később megfogva eltolhatod, X-szel leveszed; a sebességét a
   csatlakozóira csavart fojtó-visszacsapó szelepekkel állítod.
7. **Rendezés**: a kábelt a szekrényben és azon kívül is megfoghatod és a helyére húzhatod. A szekrény **vezetékcsatornájában** nem kell bilincs: a belehúzott vezetékek maguktól,
   több rétegben rendeződnek, te azt állítod, a fésű melyik résén bújjanak ki: fogd meg a vezetéket a csatornában, és húzd a másik réshez. A szekrényen kívüli **kábelcsatornában** ugyanígy, csak ott a vezeték oldalt vagy a csatorna végén lép ki.
   Ha a vezetékcsatorna hosszát növeled, két irányba egyformán nő, akadálynál pedig a szabad oldala felé megy tovább. Kis szekrénybe a nagyobb is letehető: akkora lesz, amekkora ott elfér.
   Az *Elrendezés* (T) a csatornákban viszi végig a kábeleket, a kábel lazasága pedig a szekrényen belül és kívül külön állítható. A **kábelcsatorna**
   a padlóra vagy állítható magasságú állványra kerülhet, falra vagy keretre célozva pedig felszerelődik: laposan vízszintesen, laposan függőlegesen vagy konzolon (R váltja).
   A csatorna tömör: a kábel benne fut, a végén vagy a nyitott oldalán lép ki, és ahol két
   csatorna összeér, a közös oldaluk magától kinyílik. Egymásba is csúsztathatók: keresztbe, végével a másik oldalába vagy hosszában. Több szintben is mehetnek egymás fölött: ilyenkor az alsó áll lábon, a felsőt a két végén áthidalók kötik hozzá. Lerakáskor egy csatornára célozva a következő fölé kerül, az R keresztbe vagy alá teszi. A lábak maguktól kikerülik a többi csatornát, és eltűnnek, ha szalag vagy más elem kerül a helyükre: a csatornák és a konzolok alatt minden átvihető, ami magasságban elfér. A kábel és a cső bilincse a csatornákba, a falra és a gépelemek állványára, keretére is letehető, utána az elemmel együtt mozog. A **kis szerelőlap** nyitott szerelőfal-darab: egy szalag lábára, egy henger állványára vagy falra
   célozva odasimul, és vele együtt mozog (máshol a saját állványán áll). Szelepnek a henger mellé ideális: a lapnak nincs átvezetője, a csövek szabadon lógnak át a hengerre. A **kábelfésű** egyenletes közökkel tartja a vezetékeket.
   **Lerakás előtt** a kézben lévő elem beállításai a jobb oldalon látszanak (séta közben a T billentyűre), a hossza Shift + görgővel, a magassága Ctrl + görgővel is állítható. A kábelcsatornák és a szállítópályák hossza negyed méterenként változik.
   A csatorna egy közeli másikkal egy vonalba ugrik, akkor is, ha az egyik egy konvejor oldalán van, a másik a földről indul. Két közel azonos magasságú csatorna közé magától kerül egy lejtős átvezető, ha összeérnek, vagy legfeljebb 37 cm rés van köztük.
8. **Feliratok**: az I/O szigeteknek és a többi elemnek saját felirata lehet, és külön feliratcsíkot is letehetsz.
9. Alul az **Ellenőrzés** sorolja, mi nincs felszerelve, bekötve, vagy hol hiányzik a feszültség. Futás közben is kihúzhatsz egy kábelt: csak az az elem áll meg.
    Leállított gépnél a szekrény is áll: a szelepek és a relék nem kapcsolhatók, a tápkapcsolót viszont előre beállíthatod.

A **Bekötések** gomb (vagy a B billentyű, séta közben is) egy listában mutatja minden sorkapocs, I/O sziget, PLC és gépelem összes csatlakozóját: mi van
rákötve, és az elosztókon, szigeteken át végül hová jut a jel. Kereshető, szűrhető; a kötésre kattintva a másik végére ugrik, a *Megmutatás* a gépen is odavisz.
A Gyakorlófalon is megvan.

Séta közben (Tab) minden ugyanígy megy; az E palettáján a *Gép* és a *Szekrény* elemei között válthatsz. A gép `.tmester` fájlba menthető.

## Felhasznált könyvtárak

three.js (MIT), Rapier (Apache 2.0). A licencszövegek a kész HTML-fájl végén is benne vannak.
