# Candidate f · reliability (private staging only)

Build label **v160-f (2026-12-15)**. Built from candidate e (`../source-coverage/index.html`) plus the numbered patch files in `patches/`.
Nothing here was published to the live page, the reviewer Drive or the offline folder. Production needs the owner's explicit approval.

| | |
|---|---|
| file | `index.html` · 2,230,210 bytes · SHA-256 `22a4fc962cbe84733e093f9876427fc46ee8d452671fc19479942e4cabc956fa` |
| main script | SHA-256 `de0910cae1aeeb264a871f51e8ed4c658a142ca24e86b2d02b474844793665aa` (the page shows this under Files → Data generation → Fingerprints and writes it into every workbook) |
| roster data | SHA-256 `36559f3517ca6035c20d6cceba1435f3dafe47ac4844e8395d1ddb41899f13da` |
| base | candidate e, SHA-256 `6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed` (the reviewer's proposal was written against build d, `fc8a864d…`) |
| live page for comparison | build d (v158), SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e` (unchanged) |

Rebuild and prove the file is exactly base + patches:

```
bash patches/build_candidate.sh ../source-coverage/index.html /path/to/out.html   # asserts the base hash, applies p10 … p16 in order
sha256sum /path/to/out.html                                                      # 22a4fc96…
```

Every patch edits by exact text match (`patches/pe.py`) and refuses to apply if the text is not found exactly once, so a changed base cannot be patched by accident.

## What it adds, by assignment item

| # | item | what changed (patch) |
|---|---|---|
| 1 | 126 coverage discrepancies | `rosMissing` no longer treats a whole-fader entry as a route (`rosIsRoute(e) = e._rk && !e._all`): the reviewer's hunk (c), found independently. Open children are counted again and the eligible window starts at the fader's first copy (p10) |
| 2 | 14 missing qualifying faders | the Faders tab lists every configured fader with closes (+60, 55 with 50+ closes); the Roster Faders list shows the 43 observed copy faders (14 with 50+ closes) in grouped mode. One population definition (`faderPopulation`), written in the table title and in the workbook Info sheet; a "Roster entry" column and a population filter (all / configured / observed) keep old screenshots comparable (p10, p11) |
| 3 | route-level floating P/L and last-trade dates | an open position belongs to the route named by the master ticket in its own comment; unresolved positions go to the fader and its unassigned route, never to a sibling. Snapshot age is measured in trading hours behind the newest terminal data: current (up to 1 h) / behind (up to 24 h, figure kept with its age) / stale (more) / unknown, stale and unknown figures are blank, positions without a P/L value are counted apart. Route last close, last linked open, fader last activity are separate columns and tiles, each with its scope; Trading / Quiet / Silent, the NEW badge (from the first trade date, replacing the static label) and the Excel columns follow (p12) |
| 4 | master relationships | masters of a fader (list, orders and net by master, declared / undeclared / never copied / on another account / unassigned), flag when all profit comes from one master, "Copied % · all source tickets" next to "copied / known eligible" (p13) |
| 5 | 803 historical references | optional counts file (`pending_counts.csv`), shown on the identified fader or once per account when the magic is unknown; never a fill, a loss or a distribution (p14) |
| 6 | Faders = Roster = Compare = Excel | one attribution function per figure; the consistency check below proves it on every release |
| 7 | permanent checks | in-page check (collapsed box under the banner, 12 checks, both grouping modes, hidden rows, unresolved references, generation) and the tools in `../../tools/verify/` (p15) |
| 8 | speed | memoised generation key, indexed lookups, row caches for the Faders table and the Roster, no re-derivation on sort / page / Show / search (p16). Measured numbers are in `FINDINGS.md` |
| 9 | independent challenge | `FINDINGS.md` |

Existing downloads keep their columns. Additions are trailing columns and Info rows that the assignment asked for (population, fingerprint, open inventory, activity, masters, pending references).

## Checks (all run read-only against a frozen real generation through the page's own Drive loader; nothing is typed in)

| script (in `../../tools/verify/`) | what it proves |
|---|---|
| `served_hash_test.mjs` | the file served is the file hashed, fingerprints equal the values computed from the file |
| `smoke_tabs.mjs` | every tab opens, no page error |
| `scenario_test.mjs` | 24 synthetic checks: open children, unrecognised orders, absent parents, stale snapshot, observed fader, broader eligibility; fails when the 126-row defect is put back |
| `digest_compare.mjs` (d vs f) | the loaders read exactly the same data: digest, per-file report, money per account and per account + magic, Feed totals |
| `consistency_collect.mjs` + `consistency_check.py` | 102 checks / 63,514 comparisons in both grouping modes: key sets in both directions (Feed, Roster, workbook, independent ledger), every value equal on Faders, Roster card and workbook, Compare, fader = Σ routes, the reviewer's fixtures |
| `release_collect.mjs` + `release_table.py` | the strict four-surface table: 999 routes, Faders = Roster = Compare = saved Excel to the cent |
| `check_recovered.py`, `check_pending_references.py` | the "344 recovered closes" statement and the broker-evidence file against the published generation; where the 803 outstanding references are (and are not) |
| `lookup_keys_test.mjs` | an observed fader's key resolves to the observed entry on the Faders tab, also when the same key is a master or history entry in the roster |
| `alive_verdicts.mjs`, `dd_convention_check.py` | Trading / Quiet / Silent counts (route's own last trade against the fader's) and the closed-drawdown tie convention |
| `run_all.sh` | the older release / ranking / cross-account Compare / refresh / regression suite on the five-account set |

Results, hashes per screen and workbook, the independent challenge of the reviewer's findings, the remaining exceptions and the approval checklist are in **`FINDINGS.md`**; raw logs are in `logs/`.
