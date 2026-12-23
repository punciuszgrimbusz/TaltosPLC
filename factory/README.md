# Táltos Gyár

Önálló, voxeles 3D folyamatszimulátor: kis automatizált gépek építése és PLC-program kipróbálása hardver nélkül.

- Webes változat: https://punciuszgrimbusz.github.io/TaltosPLC/gyar/
- Helyi build: `npm ci && npm run build` → `../dist/TaltosGyar.html` (egy fájl, internet nélkül is fut)

## Használat

1. A **Példák** menüben a *Válogatószalag* kész programmal indul: **Indítás**, majd a 3D-képen a zöld gomb.
2. Saját gép: válassz elemet balról, tedd le a csarnokban (R: forgatás), a tulajdonságait jobb oldalon állítod.
3. Az **I/O-táblában** minden jel címet kap (`%I0.0`, `%Q0.0` …). Kézi módban a kimeneteket itt kapcsolod.
4. **PLC → PLC-projekt mentése a Studióhoz**: olyan `.taltos` projekt készül, amelyben a gép jelei már PLC-változók.
   Írd meg a programot a TaltosPLC Studióban, mentsd, és nyisd meg itt. Chrome-ban és Edge-ben a mentett fájlt a Gyár
   figyeli, így a program minden mentés után magától frissül.
5. A **Kényszer** oszlop egy jelet 0-ra vagy 1-re rögzít: így próbálható ki egy beragadt érzékelő.

## Felhasznált könyvtárak

three.js (MIT), Rapier (Apache 2.0). A licencszövegek a kész HTML-fájl végén is benne vannak.
