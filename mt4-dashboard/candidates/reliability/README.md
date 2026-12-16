# Candidate f · reliability (private staging only)

Build label **v161-f (2026-12-15)** = v160-f plus the follow-up of 16 December (patches p17 … p29, record in **`FOLLOWUP_v161.md`**). The v160-f record stays in `FINDINGS.md` (its file is `git show 3acde4b:mt4-dashboard/candidates/reliability/index.html`).
Built from candidate e (`../source-coverage/index.html`) plus the numbered patch files in `patches/`.
Nothing here was published to the live page, the reviewer Drive or the offline folder. Production needs the owner's explicit approval; none was given.

| | v161-f (this file) | v160-f (start of the follow-up) |
|---|---|---|
| file | `index.html` · 2,278,227 bytes · SHA-256 `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359` | 2,230,210 bytes · `22a4fc962cbe84733e093f9876427fc46ee8d452671fc19479942e4cabc956fa` (= base + p10 … p16) |
| main script | `e90cd3517a46956d6b933616cd35604d441c0f790dfdd3f273b95d4e86882ff0` (761,749 bytes; the page shows this under Files → Data generation → Fingerprints and writes it into every workbook) | `de0910cae1aeeb264a871f51e8ed4c658a142ca24e86b2d02b474844793665aa` |
| roster data | `36559f3517ca6035c20d6cceba1435f3dafe47ac4844e8395d1ddb41899f13da` (unchanged) | same |
| base | candidate e, SHA-256 `6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed` (the reviewer's proposal was written against build d, `fc8a864d…`) | same |
| live page for comparison | build d (v158), SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e` (unchanged) | same |

Rebuild and prove the file is exactly base + patches:

```
bash patches/build_candidate.sh ../source-coverage/index.html /path/to/out.html   # asserts the base hash, applies p10 … p25 and p29 in order, prints the hash after each patch
sha256sum /path/to/out.html                                                      # 44073d82…  (after p16: 22a4fc96… = v160-f)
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

### Follow-up v161-f (details, numbers and tests in `FOLLOWUP_v161.md`)

| patch | change |
|---|---|
| p17 `magic_pairs` | By magic: master / fader pairing, whole and split views, two CSVs; the reviewer's patch ported by function (byte-identical to the reviewer's candidate when applied to candidate e) plus open-only / never-copied route counts, current floating P/L next to the closed figures, close-time-then-ticket convention, generation provenance columns |
| p18 `pending_by_generation` | the pending historical references are recomputed from the reference list by account + ticket on every generation (170 of 1,615 on 15 Dec, not 803); an optional counts file only adds the magic hint, is used per account when stamped for this generation or when it agrees with the recomputation, and is shown with its date otherwise; no reference list = "not checked" (never zero) |
| p19 `generation_age` | newest data-file change read against the clock in trading hours (current ≤ 1.5 h, late ≤ 6 h, otherwise stopped?): header, Files, Roster header, consistency box, workbook Info, export refresh text, warning banner, last-verified-generation note |
| p20 `unavailable_labels_ties` | coverage "unavailable" where 0 of 0 is eligible; separate NEW (first trade ≤ 14 days) and NOT VERIFIED (and why) labels; the close-time-then-ticket tie convention written where drawdown is ranked |
| p21 `open_only_inventory` | faders with open positions and no closed order are counted apart and classified by snapshot freshness |
| p23 `coverage_date_window` | with a date window the coverage accounting counts the masters of children opened after the cutoff or closed before the first date as outside the eligible population (by rule), not as a defect; a copied master outside it for any other reason still fails the check (a defect that also existed in v160-f) |
| p24 `settings_history` | "Settings history: unknown before <roster date>" for configured faders whose first trade predates the 6 Dec roster |
| p25 `magic_open_only_faders` | By magic names the faders that have no closed order at all in the selection (open positions only, or no trade) in its "not listed" line, per account, as a count: nothing is added to a total and no row is invented; the in-page check lists an open-only fader only when a position of it passes the selection |
| p29 `build_label` | label `v161-f (2026-12-15)` (last patch) |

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
| `current_data_test.mjs` (+ `gen_keys.py`) | every expectation is derived from the generation's own files and the reference fixtures: references recovered / absent, pending counts per account, hash file, terminal totals, no 803 on screen, no list = "not checked", counts file of another generation excluded (any generation) |
| `e_coverage_test.mjs` | versioned: the hard-coded counts of the 2026-12-13T09:22:02Z generation; prints "NOT APPLICABLE" and exits 0 on any other generation |
| `generation_age_test.mjs`, `smoke_staged.mjs`, `pairs_extras.mjs` | generation age against a replaced clock (10 checks); every tab and mode on a whole generation; By magic roles, CSVs, mixed / cross-account / open-only / staged cases |
| `magic_pairs_collect.mjs` + `magic_pairs_check.py`, `pairs_report.py` | By magic on every account against the reviewer's own build, the independent ledger, the raw files and the Roster card tiles (whole, split, with selections) |
| `open_scope.mjs` | open positions by route (attributed once), by snapshot state, repeated magic-level figure, open-only faders, coverage gaps (the section 3.4 analogue) |
| `staging_switch.mjs` + `switch_check.py` | one open page switched G2 → G3 → G4, each step against the independent ledger of its generation |

Results, hashes per screen and workbook, the independent challenge of the reviewer's findings, the remaining exceptions and the approval checklist of v160-f are in **`FINDINGS.md`**; the follow-up (v161-f) is in **`FOLLOWUP_v161.md`**; raw logs are in `logs/` (v160-f) and `logs_v161/`.
