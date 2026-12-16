# Classification: the 70 controller IDs and the 56 review cases - what is resolved, what the evidence says, what only the owner can supply

Evidence sources: the saved-profile snapshots of the December 15 evidence package and the December 16 dry run (the 31 staged snapshots), the closed trades of the frozen complete generation G5 (2026-12-16T15:42:04Z) read through the page's own resolver, and the review package (`Controller_candidates.csv`). Nothing here approves a mapping; an approval is a line in a file the owner places next to the exporter.

## 1. The 70 controller IDs (five controllers)

| Terminal | Account | Controller | IDs | Kind |
|---|---|---|---|---|
| T30 | 48761286 | `Matrix_Protected_T30_P333_DEMO` | 19 | versions of existing masters |
| T34 | 48763186 | `Matrix_MX307B_v2_101_P401_DEMO` | 18 | versions of existing masters |
| T40 | 48765147 | `Matrix_Gold_D_P400_DEMO` | 1 | new master |
| T44 | 48765667 | `P410_T44_Matrix_Master_DEMO` | 19 | new masters |
| T45 | 48766388 | `P417_T45_MatrixF_Master_DEMO` | 13 | new masters |

The five lines are in `ROSTER_CONTROLLER_MAPS.proposed.txt` (account, expert, SHA-256 of the compiled `.ex4` from the review package, method magics). They take effect only when the owner places `ROSTER_CONTROLLER_MAPS.txt` next to the exporter **and** the account, the expert name and the on-disk build hash on that terminal all match (a different build is held again).

**Simulation on the real sidecar of G5 (nothing applied; `tools/simulate_controller_maps.mjs`, `tools/check_controller_maps.mjs`):** without the maps the five controllers are held (`magic_unknown`); with the five lines no controller is held, the master identities are exactly **19 / 18 / 1 / 19 / 13 on T30 / T34 / T40 / T44 / T45**, each shown once in Masters and once in the Excel export, no identity is duplicated, the 33 additions and 37 updates of the research roster are kept, and the two retired T34 sources (261122303, 261122306) are **not** added. The review list shrinks by the five controller lines; the new-strategies panel grows from 93 to 126.

## 2. The 56 review cases

| Group | Lines | Status | What the evidence says | What is still needed |
|---|---|---|---|---|
| Phase4 + T7 explicit controller methods (`PH4_Matrix_ATR_DEMO`, `Master_Matrix_ATR`) | 26 | **resolved** | the saved inputs name each method magic and enable it; a row with an explicit magic is a saved master (the flag stays on the row as provenance). A controller map with a blank magic cannot resolve them and is not needed. | nothing |
| T46 pacer | 1 | **resolved** (infrastructure) | read-only pacer; classified as infrastructure, not a trading role | nothing |
| T33 remote faders (`HC_RemoteReverse_*`, `HC_P378_*`) | 8 | evidence complete, **awaits the owner** | the saved inputs name no source account. In the closed trades the six faders 261129831-36 copy only from account 48761286 (T30) and the two faders 261129841/42 only from 48763186 (T34); 0 copy orders unresolved. The review table shows these observed sources next to the saved line, labelled as observed. | the owner's decision to bind the source (a source is never taken from a trade comment alone) |
| T15 fader 7667 (account 48753031) | 1 | evidence complete, **awaits the owner** | the declared source is a wildcard; 1,138 copy orders were observed from four sources: 2604194 (444), 2604195 (362), 261122410 (180), 261122411 (152). The declared wildcard stays separate from the four observed sources; nothing is merged. | whether the wildcard is intended |
| T99 (12 magics 19033501-12, account 48750213) and T3 (magic 1781072, account 48735541), `PropFirm_MultiPyramid_Auto-31-5-3_STRICT_TRUE_MIRROR` | 13 | evidence collected, **needs the owner's PC** | T99 independently generates signals: 40,093 own closed orders, none a copy; 77 of its tickets are copied by account 1420790397 (magic 1246). T3 has 3,152 own orders and no observed children in G5, and runs a different build of the same expert. The role cannot be settled from the saved inputs; the two terminals are verified separately and each keeps its own role history. | the `.ex4` SHA-256 of each terminal and the owner's role decision (`ROSTER_ROLE_MAPS.txt`, see section 3) |
| T36 `DirectReverse_v1_00_DEMO` (magics 4104063, 4104064, account 48765100) | 2 | evidence collected, **awaits the owner** | 30 and 36 own closed orders, no observed children. A direct reverse receiver is **not** a reverse fader: nothing is combined with a fader family by magic alone. | the family and role |
| T25 HC199 (History / Fast demo versions) | 5 | **needs the owner's PC** | these rows exist only in the independent Windows replay of the auditor, not in the evidence package; the exact build, inputs and charts must be checked on the terminal | build hashes and a fresh scan |

Totals: 26 + 1 resolved, 8 + 1 + 2 awaiting a decision with the evidence shown, 13 + 5 needing the owner's PC. **The review list on G5 shows 29 lines (55 before) and 93 new strategies (126 with the five controller lines applied).**

## 3. How an approval is written (not applied)

`ROSTER_ROLE_MAPS.txt` next to `Export-SavedRoster.ps1`, one line per verified role (the exporter applies it only when the account, expert name, compiled build hash, symbol, period and magic all match; a changed build is held again and flagged `role_map_stale`):

```
<account> | <expert> | <sha256 of the .ex4 on that terminal> | <symbol> | <chart minutes> | <master|observer> | <magic>,<magic>... | <note>
```
Read the hash on the terminal with `Get-FileHash '<terminal>\MQL4\Experts\<expert>.ex4' -Algorithm SHA256`. Test lines are in `producer/Test-SavedRoster.ps1` (cases R0-R7c). The T99 / T3 / T36 / T25 lines cannot be written here because their build hashes are not in any evidence this session can read.
