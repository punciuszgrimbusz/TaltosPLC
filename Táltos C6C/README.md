# Táltos C6C – ipari kommunikációs (RS485 / Modbus RTU) változat

A `Táltos SuperMini C6` kapcsolási rajzából készült (2026-12-10). Ami változott:

**Kikerült – a 7. és 8. digitális bemenet (GPIO6, GPIO7):**
R7, R8 (4,7k), D7, D8 (BAT85), D16, D17 (LED), U7, U8 (PC817), R16, R17 (10k), a hozzájuk tartozó vezetékek és
tápszimbólumok. A J2 7–8. kapcsa nincs bekötve (no-connect jel). Marad **7 bemenet**: %I0.0–%I0.5 és %I1.0 (GPIO21).

**Bekerült – RS485 (SCM TTL-RS485 modul, automatikus irányváltás):**

| Csatlakozó | Láb | Jel |
|---|---|---|
| J8 – modul TTL oldala | 1 | +3,3 V |
| | 2 | TXD ← GPIO6 (`RS485_TX`) |
| | 3 | RXD → GPIO7 (`RS485_RX`) |
| | 4 | GND |
| J10 – modul busz oldala | 1 / 2 | A / B |
| J9 – sorkapocs a terepre | 1 | +24 V (az érzékelők tápja, a biztosíték után) |
| | 2 | GND |
| | 3 / 4 | A / B |

- A GPIO6/7 és a csatlakozók **címkékkel** (`RS485_TX`, `RS485_RX`, `RS485_A`, `RS485_B`) vannak összekötve, nem vezetékkel.
- Ha a modul nem válaszol, cseréld fel a TXD/RXD-t (a feliratozás modulonként más nézőpontú).
- 120 Ω-os lezárás: a modul R0 átkötésével, csak ha a PLC a busz végén van és hosszú a vezeték.
- A Studióban a CPU típusa: **Táltos C6C** (TX GPIO6, RX GPIO7, DE nincs).

**Darabjegyzék a C6-hoz képest:** −2 × 4,7k, −2 × 10k, −2 × BAT85, −2 × LED, −2 × PC817;
+1 × SCM TTL-RS485 modul, +1 × 4 pólusú sorkapocs (J9), + tüskesor / aljzat a modulhoz (J8: 1×4, J10: 1×2).

A hivatkozási számokban hézag maradt (R7, R8, U7…) – KiCadben az „Annotate” újraszámozza, ha zavar.
Ellenőrzés: a KiCad ERC-je (az itteni gépen nincs KiCad – a kapcsolatokat szkripttel ellenőriztem: a meglévő
hálózatok a törölt alkatrészeken kívül változatlanok).
