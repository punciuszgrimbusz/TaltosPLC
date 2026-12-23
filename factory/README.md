# Táltos Gyár

Önálló, voxeles 3D folyamatszimulátor: kis automatizált gépek építése és PLC-program kipróbálása hardver nélkül.

- Webes változat: https://punciuszgrimbusz.github.io/TaltosPLC/gyar/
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
5. A **Kényszer** oszlop egy jelet 0-ra vagy 1-re rögzít: így próbálható ki egy beragadt érzékelő.

Válogatáshoz: **görgős pálya** (egyenes és íves), **döntött pálya** (szalag vagy görgősor, két magasság között), **fordítóasztal** (90°), **emelő** két vagy három szinttel. Emeletes pályához az
*Alátámasztás* legyen *Bakokon* vagy *Láb nélkül*, a munkamagasság pedig az emelő tulajdonságainál kiírt szint. A **darabadagoló**
darabjait te állítod össze (név, alak, méret, szín, anyag, arány; legfeljebb hatfélét). A **színérzékelőnek** legfeljebb hat digitális
kimenete van, mindegyikhez saját szín és tűrés tartozik. A **felső érzékelő** fentről lefelé néz a pályára.

Az elemek nem csúszhatnak egymásba: ütköző helyen a keret piros, elengedéskor az elem az utolsó szabad helyre ugrik vissza.

## Felhasznált könyvtárak

three.js (MIT), Rapier (Apache 2.0). A licencszövegek a kész HTML-fájl végén is benne vannak.
