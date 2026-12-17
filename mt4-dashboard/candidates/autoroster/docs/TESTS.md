# Tests - AutoRoster candidate v162-b (private staging; production NOT approved)

**This file has two parts.** Part A is the record of the final verification of **v162-b** (the candidate that answers the independent Windows audit of v162-a). Part B is the earlier record of v162-a, kept unchanged below its own heading as history: its numbers belong to that page, not to this one.

**Replay is not the real viewer.** Every page test below ran in a headless Chromium against a **stand-in for the Google Drive connector** that replays the listing pages and downloads of a frozen generation (`../../tools/verify/stage_drive.mjs`), so the page runs its real startup path (manifest search, folder listing, pinned generation, downloads, validation, load). It exercises the page's own Drive loader code, not the claude.ai transport, its consent prompt or its content-security rules. The real viewer, the live connector, Windows PowerShell 5.1 and the owner's terminals are listed in section A15 as **not run**.

# Part A - v162-b

## A1. Environment and data

| | |
|---|---|
| Runtime | Linux 6.18, 4 CPUs, 15 GB RAM (the memory limit of the shell's cgroup is 14.3 GB), Node 22.23.5, Python 3.11.18, PowerShell **7.4.6** (Windows PowerShell 5.1 was **not** available), Chrome for Testing 158.0.8127.36 with Playwright 1.63.0, headless |
| Page under test | `index.html`, build `v162-b (2026-12-16)`, SHA-256 `f8970d9ed5696adf7fd422067240f8ef35d5f876cc81a219aab6e1f5c2cf6a3b`, 2,402,070 bytes, rebuilt byte for byte from v161-f by `patches/build_autoroster.sh`; read back from the private staging artifact (Version 7, `1797474132-09e2`) and identical after removing the host's 349-byte prefix and 15-byte suffix |
| Baselines | v161-f `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359` (the page v162-a was built on; rollback target of the staging artifact); the exact **live** page v158 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e` (read back from the live artifact, identical to `candidates/observed-routes/index.html`) |
| The audited candidate | v162-a: page `9ca077879aae14fa447a548935843646df4b454efd060c30af6e072b31afefbb` (private staging Version 6), engine / exporter / patcher / builder from Git commit `d680508` (copy in the session scratch, used for the "fails on the old candidate" runs) |
| Real generations (frozen by read-only reads of the owner's Drive folder) | **G5** build 2026-12-16 15:42:04 UTC (manifest 725,505 rows, 739,824 unique closed trades, 236 files); **G6** 2026-12-16 21:42:03 UTC (728,589 / 742,908, 236 files, 66 files changed since G5); **G7** 2026-12-17 01:32:02 UTC (730,866 / 745,185, 237 files, 67 changed; the builder split account 48753031 of December into `_p1` / `_p2` parts and wrote an archive copy, the manifest no longer lists the single file, which stays in the folder: the part files contain every row of the single file and of the archive copy, 0 conflicting values); **G8** build 2026-12-17 04:02:02 UTC (731,727 / 746,046, 237 files, 63 files changed since G7, no file created; 7,828 open rows in 55 accounts); **G9**, the newest complete generation at the time of the final run, build **2026-12-17 08:42:02 UTC** (732,931 / **747,250**, 237 files, 61 files changed since G8, no file created; 7,946 open rows in 55 accounts). Each was assembled with `tools/assemble_gen.py` from the previous frozen generation plus the files whose Drive modification time is newer, every changed record matched one-to-one with a downloaded file by size; integrity (`../../tools/verify/gen_integrity.py`, independent of the page): complete, 0 conflicting copies, current rows equal the manifest |
| Replay variants **G5r, G6r, G7r, G8r, G9r** | the same generation plus the roster sidecar the real PowerShell builder wrote from the staged December 15 / 16 backlog (`backlog/run_sidecar.ps1` with `-Started` = the generation's build time, so every generation has its own index and its own pin; the evidence is the same dated backlog for every generation: no terminal was scanned); `tools/check_replay_gen.py` verifies pin, index time and file hashes of each |
| Synthetic worlds | `tests/page/lib/world.mjs` (one-account profiles, receipts, flat / ghost / stale open snapshots, statements) and the G4 trade files with one real sidecar build per step (`backlog/make_scenarios.mjs`, scenarios S0-S9) |
| The independent ledger | `../../tools/verify/ledger2.py` (route buckets, tickets, coverage, closed drawdown) and `tools/tabs_check.py` (totals, charts and groupings): written from the handoff definitions, **no shared code with the page**; one ticket in several files keeps ONE row (newest collector version, newest record time, a current file over an archive copy, the smaller file name) |

**A defect in my own test data, found and fixed during this run (not a page defect).** The first set of "automatic roster ON" runs of this session used replay generations G6r and G7r whose manifest pinned a stale roster index. The page refused that sidecar, as designed, so those runs behaved like "switch off": the differential against v161-f showed 0 wording differences where the earlier build showed 90 routes becoming configured. All replay generations were rebuilt (one sidecar per generation), `tools/check_replay_gen.py` now refuses a generation whose pin, index time or file hashes do not match (it fails on the two broken ones), `run_browser.sh` runs it first, and **every ON-mode result in this part comes from the corrected generations**. The OFF runs and the runs without a sidecar were never affected (the files are ignored by name).


## A2. Browser-free suites (`run_all.sh`; the same suites run with `Run-AllTests.ps1` on Windows)

| Suite | Result on v162-b | The same suite on the audited v162-a files | What it covers |
|---|---|---|---|
| Engine `engine/test_engine.mjs` | **85 / 85** | n/a (new cases) | identity keys `[server, account, role, magic]`, per-stream isolation, two-scan detachment, uncertain / blind / partial observations, first-complete-observation rule, re-baselines, late snapshots, duplicate IDs, replay |
| Audit engine `engine/test_audit.mjs` | **37 / 37** | **18 / 37 pass, 19 fail** (A03 A04 A05 A06 A06b A07 A07b A08 A08b A08d A09 A10 A12 A12b A13 A14 A14b B01 C01) | the auditor's 14 engine assertions, ported against the engine module, plus the cases the audit asked for: a complete missing scan followed by an unreadable, partial or flagged one, a partial old snapshot, two different missing snapshots, reappearance, a receipt of another inventory, a future receipt, a lost snapshot, warm cache = cold cache |
| Recovery validator `tests/recovery/test_validate_recovery.mjs` | **13 / 13** | n/a (new) | one account per file, repeated identical and conflicting tickets, a ticket the generation holds under another account, wrong file name, missing columns, `.csv.gz`, read-only behaviour |
| Exporter `producer/Test-SavedRoster.ps1` | **60 PASS** | 43 PASS, **4 FAIL (C1 C2 C4c C5b)**, then C6 stops with an error | read-only scan of synthetic profiles, parser version in the cache, no stamp shortcut under a full check, a replaced binary of the same length and time, controller maps, role maps, an unreadable chart, receipts |
| Cache cases `tests/cache_cases_port.ps1` (the auditor's `cache_cases.ps1`, three paths written with `Join-Path`) | five expected values hold: after the upgrade the role is `master`, the upgraded cache parsed 2 rows, a forced scan detects the change, it does not use the obsolete hash, 2 rows after the swap | the auditor's baseline: role `observer`, 0 rows parsed, change **not** detected, obsolete hash **used**, 3 rows (`tests/audit/baseline_cache.json`) | the exporter cache and the stale-hash defect |
| Sync hook `sync/Test-SyncHook.ps1` | **19 / 19** (H1-H19) | n/a | enrolled installations only, outbox with read-back acknowledgement, never overwrites a published file, heals a vanished one, kill switch, never throws |
| Label guard `sync/Test-LabelGuard.ps1` | **51 PASS** | with the audited patcher: P1 fails (no `-ReportPath`), the run stops | the real trade masks and status filters on isolated fixtures (6 / 7 / 8 files with the collector's label, 0 with the account appended), the guard, the all-or-nothing patch, the hash pin and the anchor report |
| Builder sidecar `builder/Test-RosterSidecar.ps1` | **11 / 11** (S0-S10) | n/a | validation, immutable `roster_<sha256>.json`, index, manifest pin, rejected files |
| Open records `builder/Test-OpenRecords.ps1` | **9 PASS** | with the audited builder: F1 fails (no record is written) | one record per account including flat accounts: file, collector tag, run id, written time, rows, trailer |
| Pipeline `engine/test_pipeline.mjs` | **6 / 6** | n/a | what the PowerShell builder wrote is what the page's engine reads |
| Patcher `sync/test_patcher.sh` | byte-identical copies for HOME and VPS | n/a | `make_sync_copies.py` regenerates the staged scripts exactly; the patcher refuses a changed baseline |
| Builder equivalence `builder/test_builder_equiv.sh` | PASSED | n/a | without the roster switch the patched builder's output equals the staged builder's |
| Page build | `f8970d9e...` (the SHA-256 above), deterministic | n/a | every edit matches exactly once; a second build gives the same bytes |
| Page syntax | ok | n/a | the module and the engine parse |

## A3. The auditor's own assertions

The auditor's `regressions.cjs` (27 assertions, pinned to the exact v162-a page by SHA-256 and sliced by line numbers) is kept unchanged in `tests/audit/` and **still reproduces 27 assertions / 20 failures on v162-a** (log: `results/final/old_candidate/audit_regressions_on_v162a.log`). It cannot run on another page, so every assertion was ported against the real page or the engine module with the same id (`engine/test_audit.mjs`, `tests/page/page_audit.mjs`) and `tests/audit_id_map.json` names, for each of the 27, the tests that carry it. `node tests/audit_id_map.mjs results/engine_audit.log <page_audit results>` prints each assertion with the verdicts:

| Auditor's assertion | Tests that carry it | Verdict |
|---|---|---|
| `control-two-absent` | engine:A01 | **PASS** |
| `control-source-change` | engine:A02 | **PASS** |
| `blind-confirmed-absence` | engine:A03 | **PASS** |
| `partial-confirmed-absence` | engine:A04 | **PASS** |
| `flagged-reappearance-confirmed-absence` | engine:A05 | **PASS** |
| `blind-changed-versions` | engine:A06, engine:A06b | **PASS** (documented deviation) |
| `blind-savedAt-current` | engine:A07, engine:A07b | **PASS** |
| `partial-overwrites-past` | engine:A08, engine:A08b, engine:A08c, engine:A08d, engine:A08e | **PASS** |
| `receipt-returns` | engine:A09 | **PASS** |
| `receipt-future` | engine:A10 | **PASS** |
| `receipt-valid` | engine:A11, engine:A11b, engine:A11c, engine:A11d | **PASS** |
| `receipt-for-another-inventory` | engine:A12, engine:A12b, engine:A12c | **PASS** |
| `lost-snapshot-still-held` | engine:A13, engine:A13b, engine:A13c | **PASS** |
| `warm-cache-metadata-same-as-cold` | engine:A14, engine:A14b | **PASS** |
| `control-overlay-drive` | page:F1-drive-control-overlay | **PASS** |
| `switch-off-drive` | page:F1-drive-off-immediate, page:F1-drive-off-load-drops-old-sidecar, page:F1-drive-off-after-failed-refresh | **PASS** |
| `control-overlay-folder` | page:F1-folder-control-overlay | **PASS** |
| `switch-off-folder` | page:F1-folder-off-immediate, page:F1-folder-refresh-while-off, page:F1-folder-off-after-interrupted | **PASS** |
| `control-overlay-manual` | page:F1-manual-overlay-and-label | **PASS** |
| `switch-off-manual` | page:F1-manual-off-immediate, page:F1-manual-selection-while-off | **PASS** |
| `same-closed-trades-after-new-source` | page:same-closed-trades-after-new-source, page:F2-per-route-tickets-fader-and-master-net-unchanged, page:F2-order-placed-after-the-edit-uses-the-new-list | **PASS** |
| `master-followers-consistent` | page:master-followers-consistent, page:F2-switch-off-restores-followers | **PASS** |
| `same-name-multiplier-change-listed` | page:same-name-multiplier-change-listed, page:F3-multiplier-both-values | **PASS** |
| `same-name-multiplier-reflected` | page:same-name-multiplier-reflected, page:F3-multiplier-size-pill | **PASS** |
| `reused-magic-roles-flagged` | page:reused-magic-roles-flagged | **PASS** |
| `manual-unpinned-sidecar-labelled` | page:manual-unpinned-sidecar-labelled, page:F-labels-manual-import-replaced-the-roster | **PASS** |
| `failed-refresh-pinned-label` | page:failed-refresh-pinned-label, page:F-labels-stage-not-attached-to-the-new-generation, page:F-labels-says-so | **PASS** |

The **one deliberate deviation**: `blind-changed-versions` expects `['superseded','present']`; three configurations were observed (one seen next to an unreadable chart), so the engine keeps `['superseded','superseded','present']` with exactly one open version (tests A06 and A06b). The auditor's expectation would drop a configuration the saved profile really showed, which is the opposite of "preserve historical configurations".

## A4. The page against synthetic worlds (`tests/page/page_audit.mjs`, 76 checks)

One real page, one small synthetic Drive generation per scenario, the stand-in connector, the page's own refresh (`tests/page/lib/`): switch off on every load path (Drive, folder, hand-picked files, refresh, a failed refresh, a cached read), the labels that say which roster belongs to which data, per-route tickets unchanged by a new source, orders placed after an edit using the new list, the changed-sets display with both values, per-(label, account) sync health, the open-snapshot evidence states and flags, the recovery rehearsal, the auditor's page-level assertions. **76 PASS / 0 FAIL on v162-b.**

The same suite on the audited v162-a page (`results/final/old_candidate/page_suite_on_v162a.log`): **27 PASS / 32 FAIL**, and three scenarios (labels, per-account sync records, open evidence) **crash** because the page has no such feature: by group, F1 (switch off) 12 of 31 fail, F2 (attribution) 3 of 6, F3 (settings changes) 9 of 10, the ported audit assertions 5 of 7. Every check that fails there passes on v162-b; none of the 76 was weakened to make it pass.

| Scenario group | Checks | What it proves |
|---|---|---|
| F1 `drive` / `folder` / `manual` | 31 | the switch is immediate and atomic on every load path, a failed or interrupted refresh keeps the last complete generation **with its own roster**, a manual import is labelled "not pinned", turning the switch on again re-uses the sidecar of the generation on screen |
| F2 | 6 | closed orders keep the source list that applied when they were opened; an order placed after the edit uses the new list; switching off restores the research list and the followers |
| F3 | 10 | a changed multiplier / extras / caps / stops / sources / build is listed with both values and shown on the card; an input outside the saved subset is "value unknown", never invented |
| F-labels | 3 | the page says when the roster on screen is not the sidecar of the data on screen |
| F7 | 6 | two accounts that share a label are two sync-health records; the patched sync scripts' `LABEL MISMATCH - NO FILES COPIED` is a failure with advice that never tells anyone to append the account number |
| F8 | 9 | flat / all-closed / zero observed / record-and-file-disagree / missing / unknown evidence states, the behind and stale flags, the excluded closed ticket and its exceptions rows |
| F9 | 4 | the recovery rehearsal: one account per file, repeated identical tickets counted once, conflicting ones reported, nothing assigned to a master |
| ported audit assertions | 7 | the page-level assertions of the auditor's 27 (the rest are engine assertions) |

## A5. The four surfaces against the independent ledger (`tools/run_four_surface.sh`: `staging_release.mjs` + `release_table.py`)

For every route the **Feed / Faders table**, the **Roster card**, the **Compare panel** and the **saved Excel** (the workbook of all routes, then one workbook per receiver account so that the Tickets sheet is written and every ticket behind every route can be read back) are collected through the page's own code, with the page opened exactly the way claude.ai opens a Drive-connected artifact (nothing is pushed into it: the page runs its manifest search, listing, download and validation itself), and compared with a ledger computed from the raw trade files by **separate code** (`tools/verify/ledger2.py`). A route counts as PASS only when every applicable surface agrees to the cent: orders, net, closed drawdown (both populations), matched tickets and their nets, coverage, capture, links, last trade, open positions, sort order, the required tiles, and for Excel the **ticket membership** (the set of tickets behind each route equals the ledger's). No route is exempt; routes the ledger knows but a surface does not show, and the reverse, are failures.

| Run (tag) | Page | Roster switch / sidecar | Generation | Routes with orders | Feed | Roster | Compare | Excel (all + 58 per account) | Largest $ difference | Page errors |
|---|---|---|---|---|---|---|---|---|---|---|
| `fin_base_G6` | v161-f | n/a | G6 2026-12-16 21:42Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_on_G6r` | v162-b | on, sidecar | G6 2026-12-16 21:42Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_off_G6r` | v162-b | off, sidecar files present | G6 2026-12-16 21:42Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_base_G7` | v161-f | n/a | G7 2026-12-17 01:32Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_on_G7r` | v162-b | on, sidecar | G7 2026-12-17 01:32Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_off_G7r` | v162-b | off, sidecar files present | G7 2026-12-17 01:32Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_on_G7` | v162-b | on, no sidecar in the generation | G7 2026-12-17 01:32Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_base_G8` | v161-f | n/a | G8 2026-12-17 04:02Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_on_G8r` | v162-b | on, sidecar | G8 2026-12-17 04:02Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_off_G8r` | v162-b | off, sidecar files present | G8 2026-12-17 04:02Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_on_G8` | v162-b | on, no sidecar in the generation | G8 2026-12-17 04:02Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_base_G9` | v161-f | n/a | G9 2026-12-17 08:42Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_on_G9r` | v162-b | on, sidecar | G9 2026-12-17 08:42Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_off_G9r` | v162-b | off, sidecar files present | G9 2026-12-17 08:42Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_on_G9` | v162-b | on, no sidecar in the generation | G9 2026-12-17 08:42Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_live_G7` | live v158 | n/a | G7 2026-12-17 01:32Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |
| `fin_live_G7r` | live v158 | n/a (roster files in the folder) | G7 2026-12-17 01:32Z | 1,050 | 1050 / 1050 | 1050 / 1050 | 1045 / 1045 (+5 n/a) | 1050 / 1050 | 0.00 | 0 |

Reading the table. **Compare** applies to 1,045 of the 1,050 routes; for the other five the panel is not offered (the only eligible route of its receiver account, so no same-account pair exists, or no orders / no assigned master); cross-account pairs are checked by `cross_compare_check.py` in the five-account suite. v161-f, v162-b with the switch off, and v162-b on a generation with no sidecar are the same page behaviour (identical figures, section A6). The runs "on with the sidecar" use the replay generations with their own sidecar and the expected roster `research roster + what the dated evidence says` (`tools/overlay_roster_src.py`, built from the evidence files, never from the page): **93 new strategies and 46 changed identities** are expected and shown (62 new faders, 30 new masters, 1 new receiver). The ledger does not depend on the roster's source lists (its route populations are derived from the order comments): the ledgers computed with the research roster and with the overlay roster are **byte-identical** on G6, G7 and G8. Ledger totals: G8: 1,050 routes with orders, 411,048 orders, net −103,370.90; G7: 1,050 routes with orders, 410,426 orders, net −92,043.20; G6: 1,050 routes with orders, 408,842 orders, net −70,389.62. The Excel Tickets sheet is not written into the single workbook of all routes (the child orders exceed the 150,000 limit that the page documents inside the file); it is read back from the 58 per-account workbooks (1,050 of 1,050 routes with orders read back). The live page v158 rows are the rollback evidence (section A13): they show what the production page does with and without the roster files in the folder, not that v158 passes this release's requirements.

**The retest after "settings only" changes.** Every "on with the sidecar" run is the same generation as its off and no-sidecar twins with a different saved configuration on top: 46 identities changed (6 of them source lists) and 93 added. All twins agree with the same ledger, route by route and ticket by ticket (section A8 shows that the attribution of every copy order is bit-identical with and without the saved configuration).

## A6. Differential against v161-f on the same generation (`diff_surfaces.py`, `diff_classify.py`)

| Compared | Feed | Roster cards | Compare | Differences |
|---|---|---|---|---|
| **OFF** on G7r (roster files in the folder) against v161-f on G7 | 1050 | 1151 | 538 | **0 wording, 0 value.** Only the workbook Info rows differ (build label, file fingerprint, listing size, the roster line): 236 cells in 4 columns |
| **ON, no sidecar** (G7) against v161-f | 1050 | 1151 | 538 | **0 wording, 0 value.** Only the workbook Info rows differ (build label, file fingerprint, listing size, the roster line): 177 cells in 3 columns |
| **ON with the sidecar** (G7r) against v161-f | 1050 | 1151 | 538 | 2,575 differences in 46 columns (diff_surfaces: 1,473 numbers, 793 wording), every one a saved-profile descriptor (below) |
| **OFF** on G8r against v161-f on G8 | 1050 | 1151 | 538 | **0 wording, 0 value.** Only the workbook Info rows differ (build label, file fingerprint, listing size, the roster line); each of the 59 workbooks has one Info row more (the roster line) |
| **ON, no sidecar** (G8) against v161-f | 1050 | 1151 | 538 | **0 wording, 0 value.** Only the workbook Info rows differ (build label, file fingerprint, listing size, the roster line); each of the 59 workbooks has one Info row more (the roster line) |
| **ON with the sidecar** (G8r) against v161-f | 1050 | 1151 | 538 | 2,575 differences in 46 columns (diff_surfaces: 1,473 numbers, 793 wording), every one a saved-profile descriptor (below) |
| **OFF** on G9r against v161-f on G9 | 1050 | 1151 | 538 | **0 wording, 0 value.** Only the workbook Info rows differ (build label, file fingerprint, listing size, the roster line); each of the 59 workbooks has one Info row more (the roster line) |
| **ON, no sidecar** (G9) against v161-f | 1050 | 1151 | 538 | **0 wording, 0 value.** Only the workbook Info rows differ (build label, file fingerprint, listing size, the roster line); each of the 59 workbooks has one Info row more (the roster line) |
| **ON with the sidecar** (G9r) against v161-f | 1050 | 1151 | 538 | 2,577 differences in 46 columns (diff_surfaces: 1,475 numbers, 793 wording), every one a saved-profile descriptor (below) |

**What the ON differences are** (G8; the G7 figures are in `results/final/differential/`):

* **90 routes** that v161-f could only call *observed (not in the roster)* are **configured** by their saved profile ("Roster entry" observed -> configured, "Result not verified because: no roster entry (settings unknown)" gone): their Roster card name, chips, tooltips and row labels name the EA and the saved settings; 59 Compare panels show the saved configuration (EA version, guards, source protection, copy scope, rollover, ...) instead of "not established". Their orders and net are **unchanged** (the ledger is the same).
* **438 workbook Roster rows** say `configured · saved profile` instead of `configured` (the entry is confirmed by the saved profile; nothing about the entry changed); the Roster tab and workbook gain 3 columns (saved-profile state, version since, review reasons).
* The Roster has **71 more cards** (configured routes with zero orders: the new strategies before their first trade) and the workbook the same number of rows.
* One route moves orders between "other repeated copies" and "configured extras" because the saved profile says extra copies are on; its total orders and net are unchanged (differences in: 3 compare; 2 roster row; 2 roster row).
* Closed trades, unique tickets, digest, open positions and every fee-inclusive net are **identical** in every run (the sidecar files are never counted in the closed-trade checks).

On the newest generation (G9) the same comparison, switch on with the sidecar, gives 1,475 number differences and 793 wording differences (G8: 1,473 and 793); classified by family, the families and their counts are the same as on G8 except compare | Comparison type: 21 on G9 against 19 on G8 (total 2,577 in 46 columns). With the switch off and with the sidecar absent the comparison shows no wording difference and no value difference outside the 59 workbook Info rows, on G9 as on G7 and G8.

## A6b. The established five-account suite (`tools/verify/run_all.sh`; filters, cutoffs and every ranking)

The suite of the earlier releases, run unchanged on the final page with the switch on and off, on the frozen five-account set of the original handoff (a different, smaller data set than G5 to G8): the four-surface release harness for **four cases** (all data, two cutoffs at 2026-12-09 21:11 and 23:41 where a master's trade counts only if it closed by the cutoff, and a period from 2026-12-01), **every named sort** with the threshold filters, the Compare panel of routes of **two accounts** on their common window, interrupted and failed refreshes of the Drive and the folder loaders, the regressions (replay, acceptance routes, open sibling, fader analysis, variants, cutoff, loader, baskets, audit cache, equity drawdown) and a smoke of every tab.

| Step | v162-b, roster on | v162-b, roster off |
|---|---|---|
| release: rel_base | routes 253 PASS 253 FAIL 0 · global requirement failures 0 | routes 253 PASS 253 FAIL 0 · global requirement failures 0 |
| release: rel_cut_21_11 | routes 244 PASS 244 FAIL 0 · global requirement failures 0 | routes 244 PASS 244 FAIL 0 · global requirement failures 0 |
| release: rel_cut_23_41 | routes 253 PASS 253 FAIL 0 · global requirement failures 0 | routes 253 PASS 253 FAIL 0 · global requirement failures 0 |
| release: rel_from_dec01 | routes 249 PASS 249 FAIL 0 · global requirement failures 0 | routes 249 PASS 249 FAIL 0 · global requirement failures 0 |
| ranking (8 sorts, T15 pair, Excel, filters) | 12485 checks, 0 failures | 12485 checks, 0 failures |
| cross-account Compare (common window) | 10 pairs, 20 route sides compared, 442 checks, 0 failures | 10 pairs, 20 route sides compared, 442 checks, 0 failures |
| refresh (Drive + folder, retained generation) | 271 checks, 0 failures | 271 checks, 0 failures |
| regression: replay_new | ran, 462 bytes of observations (reg_replay_new.json) | ran, 462 bytes of observations (reg_replay_new.json) |
| regression: routes_new | ran, 2742 bytes of observations (reg_routes_new.json) | ran, 2742 bytes of observations (reg_routes_new.json) |
| regression: open_sibling | ran, 298 bytes of observations (reg_open_sibling.json) | ran, 298 bytes of observations (reg_open_sibling.json) |
| regression: fa_check | ran, 1457 bytes of observations (reg_fa_check.json) | ran, 1457 bytes of observations (reg_fa_check.json) |
| regression: variants_sort | ran, 224 bytes of observations (reg_variants_sort.json) | ran, 224 bytes of observations (reg_variants_sort.json) |
| regression: cutoff_t33 | ran, 1043 bytes of observations (reg_cutoff_t33.json) | ran, 1043 bytes of observations (reg_cutoff_t33.json) |
| regression: loader (exploratory scenarios) | 0 page errors; see reg_loader.json | 0 page errors; see reg_loader.json |
| regression: baskets | "partialAtMiddle":6,"wholeEqualsFull":true,"cashEqualsSelectedNet":true, | "partialAtMiddle":6,"wholeEqualsFull":true,"cashEqualsSelectedNet":true, |
| regression: audit cache | "staleAfterSameCountCorrection":true,"keysDiffer":true | "staleAfterSameCountCorrection":true,"keysDiffer":true |
| regression: equity drawdown | "maxDD":20,"lowerBound":false"maxDD":0,"lowerBound":false"maxDD":20,"lowerBound":false"maxDD":0,"lowerBound":true | "maxDD":20,"lowerBound":false"maxDD":0,"lowerBound":false"maxDD":20,"lowerBound":false"maxDD":0,"lowerBound":true |
| smoke: every tab | tabs: 27 problems: 0 page errors total: 0 | tabs: 27 problems: 0 page errors total: 0 |
| exit code of the suite | 0 | 0 |

## A7. Headline numbers, the four charts, every grouping tab, both grouping modes, the By magic pairs

### A7.1 Headline numbers, charts and every grouping tab (`tools/tabs_collect.mjs` + `tools/tabs_check.py`)

`tabs_collect.mjs` drives the page's **own controls** (global filters, tab buttons, grouping and mode switches) and reads what is on screen and the data the four charts were drawn from. `tabs_check.py` builds its **own ledger from the raw generation files** (one ticket in several files keeps one row: newest collector version, newest record time, a current file over an archive copy, the smaller file name; orders in close-time-then-ticket order) and compares. It is independent of the page and of `ledger2.py`. Eight selections are applied through the page's controls: all trades; the busiest account; that account's busiest symbol from 2026-11-15; the last 30 days of the data; the window 2026-10-01 to 2026-11-15; the busiest symbol; BUY only; the busiest magic. In each selection the checker verifies:

* the number of trades in view, the headline numbers (trades, net, wins, losses, gross profit, gross loss), the closed maximum drawdown (the walk in close-time-then-ticket order), the first and last close, and the "Closed trades" and "Net profit" tiles;
* the **four charts**: cumulative net (last point, highest and lowest point), drawdown (deepest point), daily net (every day's trades and net), strategy bars (the drawn bars, their values, and that the top and bottom ones are the right ones);
* **every grouping tab in every mode**: By magic (one row per account + magic; faders split by master; fleet aggregate; roster entries without trades), By comment (base and raw), Magic x comment (two modes), By symbol, By account, Added (first trade) (two modes), Exit reasons, Hour / weekday (open hour and close weekday), and the Trades table: every group's trade count and net, the footers and the fleet aggregate equal the ledger of the same selection. Tables over 3,000 rows are checked on their largest rows plus their full count and net.

| Run | Checks passed / failed | all trades (745,185 trades) | busiest account (65,257 trades) | busiest account + its busiest symbol + from 2026-11-15 (10,253 trades) | last 30 days of the data (224,923 trades) | window 2026-10-01 .. 2026-11-15 (353,868 trades) | busiest symbol (265,499 trades) | BUY only (352,818 trades) | busiest magic (11,888 trades) |
|---|---|---|---|---|---|---|---|---|---|
| v161-f on G7 (the baseline page) | **305 / 0** | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 |
| v162-b ON, G7 with sidecar | **305 / 0** | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 |
| v162-b OFF, G7 with sidecar files present | **305 / 0** | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 |
| v162-b ON, G8 | **305 / 0** | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 |
| v162-b ON, G9 (the newest generation) | **305 / 0** | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 | 38 / 0 |



The checker is itself tested (`tests/page/tabs_selftest.mjs`, part of `run_browser.sh`): on a synthetic generation it passes every check, and each of four seeded defects (headline net +1.00, one group figure +1.00, one chart point moved, one row too few in the Trades table) is detected.

### A7.2 Both grouping modes of Faders / Roster / Excel / Compare (`consistency_collect.mjs` + `consistency_check.py`)

The Faders table, the Roster cards and the saved workbook each have two grouping modes (one row per fader, one row per route). The collector reads all of them through the page's controls; the checker compares them with each other (S2 keys and rows with 50 or more closes, S3 field by field: orders, net, matched tickets, coverage copied / eligible, closed drawdown of all orders, floating P/L, last trade, the "not verified" badge, pending references, open-snapshot states) and with the independent ledger (S6: orders, net, matched tickets, matched first-copy net, matched master net, coverage). `0 of 0` coverage must read "unavailable", never zero.

* v162-b ON on G7 (with sidecar): **PASS** (95 checks, 60,684 comparisons)
* v162-b OFF on G7: **PASS** (95 checks, 60,694 comparisons)
* v162-b ON on G8: **PASS** (95 checks, 60,684 comparisons)
* v162-b ON on G9 (the newest generation): **PASS** (95 checks, 60,684 comparisons)

**One wording difference between two surfaces, accepted by the checker on purpose.** With the automatic roster on and a sidecar in the generation, the saved Excel names the origin of a configured entry in its "Roster entry" column (`configured · saved profile`, or `configured · saved profile (added by the automatic roster)` for an entry the sidecar adds), while the Faders table says `configured`. The same fact is stated at two levels of detail; **no number differs**. The checker before this change compared the two strings for equality and reported exactly these comparisons and nothing else (718 of them on G7: 566 plus 152; `results/final/tabs_consistency_pairs/cons_on_check_strict.log`). It now accepts the qualifier only when the workbook's own Info sheet says the roster is on with a sidecar and only on a configured entry, and prints how many comparisons it accepted; with the switch off (and on a generation without a sidecar) equality stays strict. This is listed as a known difference in `PRODUCTION_READINESS.md` section 7, not hidden.

### A7.3 The By magic master / fader pairs (`magic_pairs_collect.mjs` + `magic_pairs_check.py`)

The pairs panel (one row per fader, master account and master magic) is collected for every account and compared with the reviewer's build of the same panel (M1: the port equals the reviewer's columns), with itself (M2: routes add up to their fader, headline faders + masters + other = selected net, pair rows are unique, a pair that cannot be compared withholds the unmatched count and the coverage, a profitable or flat matched master has no loss-recovery percentage), with its CSV export (M3: one row per pair, identity and every figure equal), with the independent ledger on the raw files (M5: route closes, net and closed drawdown; the selected master's closes, net and drawdown), and with the Roster card of the same route (M6: closed drawdown of all orders, net, matched nets, floating P/L, "no open position").

* v162-b ON on G7, every account: **PASS** (84 checks, 73,514 comparisons)
* v162-b OFF on G7, every account: **PASS** (84 checks, 73,514 comparisons)
* v162-b ON on G8, every account: **PASS** (84 checks, 73,516 comparisons)
* v162-b ON on G9, every account (the newest generation): **PASS** (84 checks, 73,523 comparisons)
* v162-b ON on G7 under a filter selection (symbol XAUUSD, BUY only, from 2026-11-15): **PASS** (69 checks, 10,038 comparisons)

## A8. Today's configuration cannot rewrite history (`tools/check_history_immutable.mjs`, `tools/compare_history.mjs`)

The same generation is loaded twice by the page: with the automatic roster **on** (the saved profile of every strategy applied) and **off** (the embedded research roster only). For both, the page's own attribution of every closed copy order to its source ticket, route and class is dumped and hashed, and the two dumps are compared.

| Generation | Closed trades | Copy orders attributed | Routes | Attribution hash, switch ON | Attribution hash, switch OFF | Orders attributed differently | Orders opened before the first saved observation that differ | Verdict |
|---|---|---|---|---|---|---|---|---|
| G7 (01:32 UTC) | 745,185 | 375,543 | 957 | `0af45e3d84601964` | `0af45e3d84601964` | 0 | 0 of 375543 | 4 PASS / 0 FAIL |
| G8 (04:02 UTC) | 746,046 | 376,155 | 957 | `626f54dfca8b64fc` | `626f54dfca8b64fc` | 0 | 0 of 376155 | 4 PASS / 0 FAIL |
| G9 (08:42 UTC) | 747,250 | 376,951 | 957 | `e517634962a9679e` | `e517634962a9679e` | 0 | 0 of 376951 | 4 PASS / 0 FAIL |

What this proves: the saved profile of today does not move one closed order to another master, route, class or source list. Where the saved profile changed a source list (two real extensions on G7, G8 and G9: fader 261122606 on account 48761286 from 6 to 13 masters, fader 261122636 on account 48763186 from 10 to 19) the page keeps, for every order, the list that applied when the order was opened (research list before the first saved observation, then each saved version from the moment it was first observed); an order placed after the change uses the new list. The page-level versions of the same property are F2-* (per-route tickets, fader and master net unchanged after a new source; an order placed after the edit uses the new list; switching off restores the followers).

## A9. Successive real generations, an interrupted refresh, damaged files (`tests/page/real_generations.mjs`)

One page session, the real Drive loader path, the stand-in connector. The page loads the oldest generation, then refreshes onto the next ones exactly the way its 15-minute refresh does (manifest search, listing, only the changed files downloaded, validation, atomic swap):

| Check | Verdict | What it shows |
|---|---|---|
| `R1-first-generation-loaded` | PASS | oldest generation 2026-12-16T15:42:04Z: 739824 closed trades on screen = 725505 current rows + 14319 only in archive files; the manifest says 725505 rows |
| `R2.1-generation-2-replaces-the-previous-one` | PASS | 2026-12-16T21:42:03Z adds 3084 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 23747 ms |
| `R2.1-roster-belongs-to-the-data-shown` | PASS | saved profile 2/2026-12-16T21:42:03Z / 2/2026-12-16T21:42:03Z; 622 faders, 848 masters, 29 review lines |
| `R2.2-generation-3-replaces-the-previous-one` | PASS | 2026-12-17T01:32:02Z adds 2277 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 22797 ms |
| `R2.2-roster-belongs-to-the-data-shown` | PASS | saved profile 3/2026-12-17T01:32:02Z / 3/2026-12-17T01:32:02Z; 622 faders, 848 masters, 29 review lines |
| `R2.3-generation-4-replaces-the-previous-one` | PASS | 2026-12-17T04:02:02Z adds 861 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 22993 ms |
| `R2.3-roster-belongs-to-the-data-shown` | PASS | saved profile 4/2026-12-17T04:02:02Z / 4/2026-12-17T04:02:02Z; 622 faders, 848 masters, 29 review lines |
| `R2.4-generation-5-replaces-the-previous-one` | PASS | 2026-12-17T08:42:02Z adds 1204 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 22161 ms |
| `R2.4-roster-belongs-to-the-data-shown` | PASS | saved profile 5/2026-12-17T08:42:02Z / 5/2026-12-17T08:42:02Z; 622 faders, 848 masters, 29 review lines |
| `R3a-a-failed-download-keeps-the-last-complete-generation` | PASS | trades_48761277_2026-12.csv.gz cannot be downloaded: 1 file(s) could not be downloaded or parsed: trades_48761277_2026-12.csv.gz |
| `R3b-a-damaged-file-is-refused-and-the-last-complete-generation-stays` | PASS | trades_48761277_2026-12.csv.gz arrives as something that is not a gzip stream: 1 file(s) could not be downloaded or parsed: trades_48761277_2026-12.csv.gz |
| `R4-download-and-damaged-file-recovery-the-newest-generation-is-read-completely` | PASS | 2026-12-17T08:42:02Z: all 732931 current rows, 1204 more than the generation before; refresh 20630 ms |
| `R5-no-page-errors` | PASS |  |

Generations: 2026-12-16T15:42:04Z → 2026-12-16T21:42:03Z → 2026-12-17T01:32:02Z → 2026-12-17T04:02:02Z → 2026-12-17T08:42:02Z. Timings of the same-session refreshes: refresh to generation 2 23.7 s; refresh to generation 3 22.8 s; refresh to generation 4 23.0 s; refresh to generation 5 22.2 s; refresh to the newest generation after download-and-damaged-file 20.6 s. Failed checks: 0.

The same test over G5 to G8 and over G5, G6 and G7 (earlier runs of the same page; the G5 to G7 run can also inject an unreadable new part file, which G8 and G9 do not create):

| Check | Verdict | What it shows |
|---|---|---|
| `R1-first-generation-loaded` | PASS | oldest generation 2026-12-16T15:42:04Z: 739824 closed trades on screen = 725505 current rows + 14319 only in archive files; the manifest says 725505 rows |
| `R2.1-generation-2-replaces-the-previous-one` | PASS | 2026-12-16T21:42:03Z adds 3084 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 21285 ms |
| `R2.1-roster-belongs-to-the-data-shown` | PASS | saved profile 2/2026-12-16T21:42:03Z / 2/2026-12-16T21:42:03Z; 622 faders, 848 masters, 29 review lines |
| `R2.2-generation-3-replaces-the-previous-one` | PASS | 2026-12-17T01:32:02Z adds 2277 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 20843 ms |
| `R2.2-roster-belongs-to-the-data-shown` | PASS | saved profile 3/2026-12-17T01:32:02Z / 3/2026-12-17T01:32:02Z; 622 faders, 848 masters, 29 review lines |
| `R2.3-generation-4-replaces-the-previous-one` | PASS | 2026-12-17T04:02:02Z adds 861 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 22146 ms |
| `R2.3-roster-belongs-to-the-data-shown` | PASS | saved profile 4/2026-12-17T04:02:02Z / 4/2026-12-17T04:02:02Z; 622 faders, 848 masters, 29 review lines |
| `R3a-a-failed-download-keeps-the-last-complete-generation` | PASS | trades_48761277_2026-12.csv.gz cannot be downloaded: 1 file(s) could not be downloaded or parsed: trades_48761277_2026-12.csv.gz |
| `R3b-a-damaged-file-is-refused-and-the-last-complete-generation-stays` | PASS | trades_48761277_2026-12.csv.gz arrives as something that is not a gzip stream: 1 file(s) could not be downloaded or parsed: trades_48761277_2026-12.csv.gz |
| `R4-download-and-damaged-file-recovery-the-newest-generation-is-read-completely` | PASS | 2026-12-17T04:02:02Z: all 731727 current rows, 861 more than the generation before; refresh 18419 ms |
| `R5-no-page-errors` | PASS |  |

Generations: 2026-12-16T15:42:04Z → 2026-12-16T21:42:03Z → 2026-12-17T01:32:02Z → 2026-12-17T04:02:02Z. Timings of the same-session refreshes: refresh to generation 2 21.3 s; refresh to generation 3 20.8 s; refresh to generation 4 22.1 s; refresh to the newest generation after download-and-damaged-file 18.4 s. Failed checks: 0.

| Check | Verdict | What it shows |
|---|---|---|
| `R1-first-generation-loaded` | PASS | oldest generation 2026-12-16T15:42:04Z: 739824 closed trades on screen = 725505 current rows + 14319 only in archive files; the manifest says 725505 rows |
| `R2.1-generation-2-replaces-the-previous-one` | PASS | 2026-12-16T21:42:03Z adds 3084 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 19250 ms |
| `R2.1-roster-belongs-to-the-data-shown` | PASS | saved profile 2/2026-12-16T21:42:03Z / 2/2026-12-16T21:42:03Z; 622 faders, 848 masters, 29 review lines |
| `R2.2-generation-3-replaces-the-previous-one` | PASS | 2026-12-17T01:32:02Z adds 2277 current rows; the page shows exactly the manifest count (+ 14319 only in archive files); same-session refresh 17431 ms |
| `R2.2-roster-belongs-to-the-data-shown` | PASS | saved profile 3/2026-12-17T01:32:02Z / 3/2026-12-17T01:32:02Z; 622 faders, 848 masters, 29 review lines |
| `R3a-a-failed-download-keeps-the-last-complete-generation` | PASS | trades_48761277_2026-12.csv.gz cannot be downloaded: 1 file(s) could not be downloaded or parsed: trades_48761277_2026-12.csv.gz |
| `R3b-a-damaged-file-is-refused-and-the-last-complete-generation-stays` | PASS | trades_48761277_2026-12.csv.gz arrives as something that is not a gzip stream: 1 file(s) could not be downloaded or parsed: trades_48761277_2026-12.csv.gz |
| `R4-download-and-damaged-file-recovery-the-newest-generation-is-read-completely` | PASS | 2026-12-17T01:32:02Z: all 730866 current rows, 2277 more than the generation before; refresh 16602 ms |
| `R3c-a-new-part-file-that-cannot-be-read-keeps-the-last-complete-generation` | PASS | trades_48753031_2026-12_p1.csv.gz (a new part file of a split account) cannot be downloaded: 1 file(s) could not be downloaded or parsed: trades_48753031_2026-12_p1.csv.gz |
| `R4-part-file-recovery-the-newest-generation-is-read-completely` | PASS | 2026-12-17T01:32:02Z: all 730866 current rows, 2277 more than the generation before; refresh 18134 ms |
| `R5-no-page-errors` | PASS |  |

Generations: 2026-12-16T15:42:04Z → 2026-12-16T21:42:03Z → 2026-12-17T01:32:02Z. Timings of the same-session refreshes: refresh to generation 2 19.2 s; refresh to generation 3 17.4 s; refresh to the newest generation after download-and-damaged-file 16.6 s; refresh to the newest generation after part-file 18.1 s. Failed checks: 0.

Failures are injected on the newest generation, **each in a fresh session** (the page caches every file it downloaded intact for the session, so an injection in a session that already holds the file would not fail) and each followed by a recovery check:

* **R3a, a failed download**: the connector refuses one changed trade file. Expected and observed: the refresh is reported as failed (`1 file(s) could not be downloaded or parsed: <file>`), the page still shows **the same generation** (same generation id, same closed-trade count as before, complete) and the saved profile that belongs to it, and the next good refresh reads the newest generation completely (R4: every current row of the manifest, exactly the new rows added).
* **R3b, a damaged file**: the connector returns a body that is not a gzip stream for the same file. Same expectations as R3a, then the same recovery.
* **R3c, a new part file that cannot be read**: the builder split an account-month into `_p1` / `_p2` parts (it did between G6 and G7) and a part cannot be read. Same expectations, then the same recovery. It can only be run when the last step creates part files: it is part of the G5 to G7 run, not of the G5 to G8 run (G8 creates none).
* **R5**: no page error in any step.

## A10. Exports, health, overlay against the dated evidence, folder import, hand-picked files, replay scenarios

| Check | Tool | Result |
|---|---|---|
| Every saved-profile screen has a CSV; each CSV has the screen's columns plus six provenance columns (data generation, build, source, ...), the same row count as the screen, no cell that a spreadsheet would read as a formula; the workbook gains exactly three Roster columns and an Info row naming the state of the roster | `tools/check_exports.mjs` | on G7r **38 PASS / 0 FAIL**; on G8r **38 PASS / 0 FAIL**; on G9r **38 PASS / 0 FAIL**; off G7r **3 PASS / 0 FAIL**; off G8r **3 PASS / 0 FAIL**; off G9r **3 PASS / 0 FAIL** |
| Sync health: four terminals "SOURCE NOT DISCOVERED" (HOME `Terminal_8`, `Terminal_18`, VPS `Terminal_2`, `Terminal_9`) and six unmapped accounts, identical with the roster on and off, one record per (label, account) | `tools/check_health.mjs` | G7r on: 4 not syncing, 6 unmapped; G7r off: 4 not syncing, 6 unmapped; G8r on: 4 not syncing, 6 unmapped; G8r off: 4 not syncing, 6 unmapped; G9r on: 4 not syncing, 6 unmapped; G9r off: 4 not syncing, 6 unmapped |
| The overlay against the dated evidence: 93 new strategies (62 faders, 30 masters, 1 receiver), 46 changed identities (the 33 the evidence lists plus 13 resolved by their explicit method), 29 review lines (55 before the 26 explicit-method rows were resolved), 30 installations (23 read, 7 awaiting their first scan), 0 detachments; the expected sets are computed from the evidence files by `tools/overlay_roster_src.py` and `backlog/`, never by the page | `tools/check_overlay.mjs` | G7r: adds 93 expected / 93 got (missing 0, extra 0); 46 changed identities; review 29; installations read 23, awaiting 7; errors 0; G8r: adds 93 expected / 93 got (missing 0, extra 0); 46 changed identities; review 29; installations read 23, awaiting 7; errors 0; G9r: adds 93 expected / 93 got (missing 0, extra 0); 46 changed identities; review 29; installations read 23, awaiting 7; errors 0 |
| "Choose folder" import without any Drive connector (303 real files): same closed trades, digest and open digest on and off; on gives the saved-profile result of the Drive path; off ignores the roster files | `tools/check_manual_import.mjs` | on G7r **6 of 6 checks pass**; off G7r **4 of 4 checks pass**; on G8r **5 of 5 checks pass**; off G8r **5 of 5 checks pass**; on G9r **5 of 5 checks pass**; off G9r **5 of 5 checks pass** (the check "same closed trades, digest and open digest on and off" runs in whichever of the two runs comes second, so the counts differ by one) |
| Hand-picked sidecar files on a generation without a sidecar: the same saved-profile result as the Drive path, labelled "not pinned", a forced re-read restores the generation's own roster | `tools/check_test_files.mjs` | 8 PASS / 0 FAIL |
| Sync-clock / health fixture, 63 assertions | `tools/check_sync_clock.mjs` | roster on **63 / 63**, off **63 / 63**; the same fixture on the audited v162-a with the roster off: **2 PASS / 61 FAIL** |
| Replay scenarios S0-S9 on one open page, each with a sidecar built by the real PowerShell builder: S0 the dated backlog, S1 first complete scan, S2 one scan without a fader (detachment pending), S3 a second scan (detached), S4 return and changed set (both versions kept), S5 unreadable chart (nothing is ended), S6 lost key (re-baseline), S7 payload missing (only that stream is held), S8 late snapshot (merged in time order), S9 an account number saved on two broker servers (never merged); closed trades, digests and the newest data-file time identical in every step | `tools/scenarios.mjs` | **15 PASS / 0 FAIL** |
| Roster-only refresh (only the manifest and the roster files changed) | `tools/refresh_timing.mjs` | median 6.0 s (5.3 to 6.3 s), no page error |

**Where the expected 55 review lines and 33 changed rows went.** Against the expectation of v162-a (55 review lines, 33 changed rows) the overlay check reports "review: expected 55, got 29" and "changed: 33 expected, 46 identities". Both differences are the same fact: the 26 review rows of the explicit-method controllers (13 identities on account 48747502 and 13 on account 48752709, each resolved by the method the controller declares) are no longer review lines, and the 13 identities of account 48747502 that this resolution turns into changed sets are the 13 identities "not in the evidence's changed list" (33 + 13 = 46). The 13 on account 48752709 are new strategies (inside the 93). `CLASSIFICATION.md` shows the evidence for each.

## A11. Activity, coverage, floating P/L, unresolved tickets and held streams, reported separately

| Group | Figure | G7 (build 01:32 UTC) | G8 (build 04:02 UTC) | G9 (build 08:42 UTC) |
|---|---|---|---|---|
| Activity (closed trades only) | accounts in the data | 70 | 70 | 70 |
|  | newest closed trade (broker server time) | 2026-12-17T03:24:21 | 2026-12-17T05:50:03 | 2026-12-17T10:20:19 |
|  | accounts with a closed trade in the last 24 h / 7 days / none for more than 7 days (the raw-file check `tools/activity_check.py` gives the same three numbers) | 31 / 32 / 36 | 31 / 32 / 36 | 31 / 32 / 36 |
| Coverage and orders (ledger) | routes with orders; copy orders; their net (all four surfaces equal these figures, route by route) | 1,050; 410,426; −92,043.20 | 1,050; 411,048; −103,370.90 | 1,050; 411,844; −111,896.04 |
|  | routes by share of the master’s eligible trades that the route copied: 90 % or more / 50 to 90 % / 10 to 50 % / under 10 % / no master known | 595 / 163 / 148 / 51 / 93 | 595 / 164 / 146 / 52 / 93 | 595 / 164 / 146 / 52 / 93 |
|  | orders in the ledger buckets: first copies / extras on a parent with a first copy / PW copies / PW-only / extras without a base copy / awaiting the master’s close / other | 312,715 / 60,310 / 1,896 / 264 / 1 / 357 / 34,609 | 313,169 / 60,340 / 1,896 / 272 / 1 / 477 / 34,619 | 313,909 / 60,369 / 1,900 / 272 / 1 / 500 / 34,619 |
| Floating P/L (open-position snapshots, never a route drawdown) | accounts by snapshot state: current / behind (1 to 24 h) / stale (over 24 h) / unknown | 31 / 0 / 35 / 4 | 30 / 1 / 35 / 4 | 29 / 2 / 35 / 4 |
|  | positions shown as current / their floating P/L | 2,415 / −11,247.50 | 2,201 / −8,437.92 | 2,325 / −8,104.94 |
|  | positions in stale or unknown snapshots (left blank on the cards, listed with their age) | 4,914 | 4,914 | 4,914 |
|  | raw check of the open file (`tools/open_age_check.py`): accounts with rows: current / behind / stale (rows in stale snapshots) | 30 / 0 / 25 (5,620) | 29 / 1 / 25 (5,620) | 28 / 2 / 25 (5,620) |
| Open evidence | accounts by evidence state: rows / zero rows / unclear / unknown (no builder records are published yet, so no age flag is raised from them) | 52 / 13 / 1 / 4 | 51 / 14 / 1 / 4 | 51 / 14 / 1 / 4 |
|  | closed tickets found in the open inventory: excluded and listed | 706 (5 accounts) | 713 (6 accounts) | 707 (6 accounts) |
| Unresolved tickets | copy orders whose master ticket is not in the data (never assigned to a master) | 274 of 375,817 | 274 of 376,429 | 274 of 377,225 |
|  | historical ticket references: published once / still absent (the same eight accounts) | 703 / 100 | 703 / 100 | 703 / 100 |
| Held streams (saved profiles) | installations / read / held at their last good snapshot / waiting for their first scan | 30 / 23 / 0 / 7 | 30 / 23 / 0 / 7 | 30 / 23 / 0 / 7 |
|  | review lines / new strategies / changed sets / detachments | 29 / 93 / 46 / 0 | 29 / 93 / 46 / 0 | 29 / 93 / 46 / 0 |

Reading this block: **activity** is derived from closed trades only (the newest close per account); **coverage** is how many of the master's trades a route copied (ledger definition in `tools/verify/ledger2.py`); **floating P/L** is the snapshot's own figure for the positions of snapshots that are current, never an inference from closed results and never a route drawdown; **unresolved** orders are copy orders whose master ticket is not in the data (they are never assigned to a master); **held streams** are installations whose last good saved profile is kept because the newest payload could not be read. No figure in one group is used to fill in another.

## A12. Loading, refreshing, filtering, sorting and memory

**Method.** Replay through the stand-in connector (the page's own loader code; no network), headless Chromium, 4 CPUs. Each benchmark ran alone: nothing else ran on the machine during a timing, and the same generation (G7r: 745,185 closed trades, 70 accounts, with its sidecar) was used for every page. Pages compared: v161-f (the baseline of the work), the audited v162-a, v162-b with the roster on and v162-b with the switch off. Two repetitions each; the tables show the median (load) or the second pass (interactions, the first pass includes building the lookup caches). Run-to-run spread on this machine is of the order of 5 to 10 %.

### Loading and refreshing (`tools/verify/bench_load.mjs`, `tools/refresh_timing.mjs`)

| Page | Cold load (ms) | Warm load, files cached | Refresh, nothing changed | Refresh, one file changed | Refresh interrupted (last generation kept) | Parse | Ingest | Derive | First render | Peak JS heap (MB) | Repetitions |
|---|---|---|---|---|---|---|---|---|---|---|---|
| v161-f | 19,913 | 17,922 | 89 | 18,503 | 24,052 | 1,439 | 4,954 | 2,032 | 6,365 | 1,092 | 2 |
| v162-b on | 20,163 | 18,986 | 80 | 18,754 | 25,059 | 1,325 | 4,708 | 1,979 | 7,003 | 1,116 | 2 |
| v162-b off | 20,443 | 18,323 | 82 | 18,073 | 25,531 | 1,398 | 5,219 | 2,013 | 6,417 | 1,077 | 2 |

"Warm" re-reads the same generation with the viewer's file cache filled; "refresh, nothing changed" is the 15-minute refresh finding the same manifest; "refresh, one file changed" downloads and re-reads one trade file and swaps atomically; "interrupted" is a refresh whose download fails (the last complete generation stays on screen). A refresh in which only the manifest and the roster files changed (the common case when the builder wrote a new sidecar and no trade changed) takes a median of 6.0 s (5.3 to 6.3 s) and does not touch the age of trades or open positions.

### Filtering, sorting, switching (`tools/verify/bench_ui.mjs`, milliseconds, second pass)

| Interaction | v161-f | v162-a (audited) | v162-b on | v162-b off |
|---|---|---|---|---|
| Faders tab, one row per fader (open tab) | 2,344 | 2,233 | 2,465 | 2,213 |
| Faders tab: switch to one row per route | 2,400 | 2,972 | 2,601 | 2,427 |
| Faders tab: switch back to one row per fader | 1,455 | 1,481 | 1,576 | 1,566 |
| Faders tab: sort by orders | 113 | 106 | 122 | 106 |
| Faders tab: next page | 79 | 87 | 81 | 85 |
| Roster Faders, one card per fader (open) | 3,356 | 3,269 | 3,356 | 3,408 |
| Roster: switch to one card per route | 4,961 | 4,288 | 5,131 | 4,890 |
| Roster: Show only faders in profit | 1,473 | 1,485 | 1,396 | 1,404 |
| Roster: change the sort | 1,465 | 1,377 | 1,471 | 1,409 |
| Roster: search one magic | 98 | 83 | 109 | 96 |
| Roster: clear search and Show | 3,448 | 3,023 | 3,212 | 3,249 |
| Global filter: one symbol (render, By magic tab) | 3,343 | 3,274 | 3,381 | 3,233 |
| Global filter: all symbols again | 4,842 | 4,415 | 5,115 | 4,870 |
| Global filter: one account (render, By magic tab) | 951 | 728 | 993 | 942 |
| Global filter: all accounts again | 4,716 | 4,194 | 4,606 | 4,536 |

On the 12 interactions that take 500 ms or more, v162-b with the roster on is between 0.93 and 1.08 times v161-f (median 1.02) and with the switch off between 0.94 and 1.08 (median 0.98); the same page’s own pass-to-pass spread on the same steps is 0.72 to 1.23, so no interaction is measurably slower or faster. The shortest steps (sort, next page, search: about 100 ms) are likewise within a few milliseconds.

### Memory and mass expansion (`tools/bench_expand.mjs`)

| Measurement point (renderer resident memory MB / JS heap used MB / DOM elements) | v161-f | v162-b on | v162-b off |
|---|---|---|---|
| after the load (garbage collected) | 1,408 / 951 / 59,333 | 1,407 / 952 / 59,336 | 1,398 / 952 / 59,333 |
| Roster drawn: 1151 cards, all closed | 1,644 / 1,079 / 256,623 | 1,650 / 1,059 / 265,445 | 1,642 / 1,079 / 256,623 |
| details of 900 cards open | 8,469 / 1,253 / 2,441,130 | 7,886 / 1,255 / 2,449,952 | 7,862 / 1,261 / 2,441,130 |
| closed, Faders tab, garbage collected | 1,600 / 1,108 / 51,331 | 1,593 / 1,109 / 51,331 | 1,577 / 1,108 / 51,331 |

| Step (ms) | v161-f | v162-b on | v162-b off |
|---|---|---|---|
| Roster, one card per route: render | 7,169 | 8,128 | 8,315 |
| close all details, open the Faders tab | 4,490 | 4,796 | 4,601 |
| switch the automatic roster (the other way) (Roster open): synchronous work | n/a (v161-f has no switch) | 10,331 | 9,230 |
| switch it back | n/a (v161-f has no switch) | 9,124 | 9,623 |
| cards whose details were opened (of the cards drawn) / total expansion time (ms) | 900 / 5,395 (stopped: stopped by the guard at 7322 MB (limit 7000 MB) after 900 of 1151 cards) | 900 / 5,877 (stopped: stopped by the guard at 7334 MB (limit 7000 MB) after 900 of 1222 cards) | 900 / 5,350 (stopped: stopped by the guard at 7318 MB (limit 7000 MB) after 900 of 1151 cards) |
| page errors | 0 | 0 | 0 |

The renderer's memory is read from `/proc` (resident set), the JavaScript heap and the DOM node count from the page; every page was measured once, so the single-step times (first Roster draw, the switch) carry the usual 5 to 15 % run-to-run spread.

* **Nothing leaks, and nothing got heavier.** After the load, with the Roster drawn and after everything is closed again (garbage collected) v162-b with the roster on or off is within 2 % of v161-f (about 1.4 GB renderer after the load, 1.6 GB with the Roster drawn and 1.6 GB after closing); the 71 additional idle cards of the roster on add about 9,000 DOM elements and 6 MB.
* **Opening the details of cards is the expensive action, in every version.** Each open card adds about 2,400 DOM elements and about 7 MB: 900 open cards take the renderer from 1.6 GB to 7.9 to 8.5 GB (v161-f 8.5 GB, v162-b 7.9 GB). A person opens a handful; a script that opens them all is stopped by the benchmark's guard at 7 GB. This is a property of the Roster details panel that v162-b inherits unchanged, not something this release introduced; closing them all returns the renderer to its earlier size.
* **Switching the automatic roster with the Roster tab open is a long synchronous step** (9 to 10 s each way on this machine, because the Roster is re-drawn with 1,151 or 1,222 cards). It is an administrator's action (the rollback switch), not an everyday one.

## A13. Rollback

* **The page's own off switch** (Files tab, Automatic roster off) restores the embedded research roster and the v161-f loaders on every load path at once (page F1-*, 31 checks), keeps the corrected sync health (its own switch), and gives, on the real generations, **0 wording and 0 value differences against v161-f** (section A6; only four workbook Info rows name the build and the switch).
* **The exact live page v158 on a generation that carries the roster files** (`fin_live_G7` against `fin_live_G7r`): the page read back from the live artifact (SHA-256 `fc8a864d...5f83e`, 2,128,089 bytes) was run on G7 and on G7r (the same generation with its roster files in the folder). **Both runs agree with the independent ledger on 1050 of 1,050 routes on every surface** (largest dollar difference 0.00, 0 / 0 page errors), and the two runs differ in **59 workbook Info rows and nothing else (0 wording differences, no value difference)**: the "Drive listing" row, 271 records against 303, because the listing now also holds the roster files. The roster files are ignored by name, so a page rolled back to v158 after the builder started writing a sidecar shows exactly what it showed before.
* **Reproducible, local only**: keep every page next to its SHA-256; open the previous file with "Choose folder" on a copy of the generation folder (`INSTALL.md`, section 7). Nothing needs the viewer, Drive or a publish.
* **Private staging**: the artifact keeps its history; publishing the previous bytes as a new version restores them (v162-a Version 6 `1797445517-6783`; v161-f SHA-256 `44073d82...`).

## A14. Old-candidate evidence and seeded defects

The audited v162-a **is** the seeded defect set: every permanent test of this candidate was run against it and fails there (section 4.1 of `PRODUCTION_READINESS.md`, logs in `results/final/old_candidate/`). Further negative controls:

| Control | Expected | Observed |
|---|---|---|
| `tools/check_replay_gen.py` on the two replay generations whose manifest pins a stale roster index (`G6r_badpin`, `G7r_badpin`) | FAIL | FAIL (pin, index time and generatedUtc differ); PASS on the corrected generations |
| the four-surface checker with the page ignoring the sidecar (the first, invalid ON run) | FAIL on the routes whose configuration comes from the sidecar | FAIL on exactly 90 of 1,050 routes (Roster and Excel: "Observed copy (not in the roster)"), `results/final/negative_control_sidecar_ignored/` |
| `tests/page/tabs_selftest.mjs`: the tab / chart checker on a synthetic generation with four seeded defects (headline net +1.00, one group figure +1.00, one chart point moved, one row too few in the Trades table) | each detected | **4 of 4 detected**, 115 checks pass on the unseeded collection (`results/final/tabs_selftest.log`) |
| the auditor's `regressions.cjs`, `cache_cases.ps1`, the sync-health fixture on v162-a | fail as reported | 27 / 20, `observer` / 0 rows / not detected / obsolete hash, 2 PASS / 61 FAIL |

## A15. What was NOT run, and why

| Not run | Why | Who can |
|---|---|---|
| **Windows PowerShell 5.1** | not available in this container; PowerShell 7.4.6 ran every PowerShell suite, `Run-AllTests.ps1` ran under it (**ALL 11 SUITES PASSED**) | `[OWNER PC]` one command, `INSTALL.md` section 2.2 |
| **The real claude.ai viewer, its consent prompt and the live Drive connector inside the artifact** | the stand-in replays the connector's answers; the private staging artifact was published and read back byte for byte, but its Drive access is unobserved from here | `[NOT TESTED HERE]` open the private link |
| The page in a Windows browser | only Chromium on Linux was available | `[OWNER PC]` |
| First real scans of the owner's terminals (exporter, hook), the patched sync scripts in place, the builder sidecar on the VPS | nothing may be run on or deployed to the owner's systems from here | `[OWNER PC]` `[VPS]` after approval (`INSTALL.md`) |
| A restart of the VPS or a PC | not possible from here; its effects on the data flow were tested instead (R3a-R3c: a refresh that stops after some files; S7: a payload that is not in the folder yet; the hook's outbox, read-back and heal cases H1-H19; the page pins every generation to its manifest, which the builder writes last) | `[VPS]` |
| Broker history for T16 and the 100 absent references | outside Drive | `[BROKER]` |
| Memory on the owner's own PC | measured here with Chromium on Linux | `[OWNER PC]` |

## A16. Commands (all paths relative to `mt4-dashboard/candidates/autoroster/`; Playwright via `PLAYWRIGHT_PATH`)

```
# identity
sha256sum index.html ../reliability/index.html ../observed-routes/index.html
bash patches/build_autoroster.sh ../reliability/index.html /tmp/index_rebuilt.html      # must print the SHA-256 of index.html
python3 -I tools/make_hashes.py . ../reliability/index.html                              # docs/HASHES.md: no diff expected
# everything without a browser (13 suites) and the Windows runner
PWSH=pwsh bash run_all.sh results_check
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Run-AllTests.ps1               # Windows PowerShell 5.1: send the table back
# the page against synthetic worlds, the sync clock on and off, the replay scenarios
bash run_browser.sh index.html results_browser
node tools/scenarios.mjs index.html <scenarios dir> out.json                              # scenarios dir: node backlog/make_scenarios.mjs
node tests/audit_id_map.mjs results/final/run_all/engine_audit.log results_browser/page_audit.json
# a frozen real generation (folder with connector_listing.json and files/; private data, not in the repository)
python3 -I ../../tools/verify/ledger2.py <gen>/files <roster json> <gen>/../ledger2.json   # the independent ledger
python3 -I tools/make_gen_roster.py <gen> <gen>r <sidecar dir> <block.json> <manifest modifiedTime>   # replay variant with the roster sidecar
python3 -I tools/check_replay_gen.py <gen>r                                               # refuses an inconsistent pin
tools/run_four_surface.sh <out> index.html <gen>r on  <ledger> [roster]                   # Feed / Roster / Compare / Excel against the ledger (switch on)
tools/run_four_surface.sh <out> index.html <gen>r off <ledger>                            # the same with the switch off
python3 -I ../../tools/verify/diff_surfaces.py <out v161-f> <out this page>               # differential against the baseline page
node tools/tabs_collect.mjs index.html <gen>r tabs.json && python3 -I tools/tabs_check.py tabs.json <gen>/files
node ../../tools/verify/consistency_collect.mjs index.html <gen>r <out> && python3 -I ../../tools/verify/consistency_check.py <out> --ledger <ledger>
node ../../tools/verify/magic_pairs_collect.mjs index.html <gen>r <out> all && python3 -I ../../tools/verify/magic_pairs_check.py <out> --gen <gen>/files --ledger <ledger> --surfaces <consistency out>/surfaces.json
node tests/page/real_generations.mjs index.html out.json <gen A>r <gen B>r <gen C>r      # successive refreshes + failures
node tools/check_history_immutable.mjs index.html <gen>r on.json   # and --switch-off, then: node tools/compare_history.mjs on.json off.json
node tools/probe_state.mjs index.html <gen>r state.json            # activity, floating P/L, unresolved, held streams
node tools/check_overlay.mjs index.html <gen>r backlog/out/expected_overlay.json out.json
node tools/check_exports.mjs / check_health.mjs / check_manual_import.mjs / check_test_files.mjs   (usage line at the top of each file)
node ../../tools/verify/bench_load.mjs / bench_ui.mjs, node tools/bench_expand.mjs, node tools/refresh_timing.mjs
python3 -I tools/references_check.py <references.csv> <gen>/files                         # the 803 historical references
node tools/validate_recovery.mjs <statement.csv> --account <n> --generation <gen>/files   # read-only, T16
```

Switch off for a tool that has no `--switch-off` option: `STAGE_INIT_SCRIPT=tools/switch_off.js`. Every browser tool needs `STAGE_PAGING=recorded` for the stand-in connector (set by `run_four_surface.sh`).


---

# Part B - v162-a (the earlier record, kept unchanged as history: its numbers belong to that page, not to v162-b)

**Replay is not the real viewer.** Every page test below ran in a headless Chromium against a **stand-in for the Google Drive connector** that replays the listing pages and downloads of a frozen generation (`../../tools/verify/stage_drive.mjs`, `recorded` paging). It exercises the page's own Drive loader, but it is not the claude.ai transport, not the real viewer, and not the owner's machines. Section 10 lists what was **not** run and the exact checks that remain.

## 1. Environment and data

| | |
|---|---|
| Runtime | PowerShell **7.4.6** on Linux (Windows PowerShell 5.1 was **not** available), Node 22, Chromium + Playwright of this container |
| Page under test | `index.html` build `v162-a (2026-12-16)`, rebuilt byte for byte from the v161-f file by `patches/build_autoroster.sh` (SHA-256 in `HASHES.md`) |
| Baseline | v161-f `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359` (unchanged, kept for rollback) |
| Frozen generations (real owner data, read-only from Drive) | **G2** (2026-12-13 09:22 UTC build, 689,395 rows), **G3** (2026-12-13 17:02 UTC build, 690,387 rows), **G4** (2026-12-15 21:02:05 UTC build, 713,441 current rows), **G5** (2026-12-16 **15:42:04 UTC** build, **725,505** current rows, 739,824 unique closed trades, 7,524 open positions on 56 accounts, 0 conflicting copies) |
| G5 provenance | assembled from G4 plus the 67 files that changed (31 monthly trade files, 31 equity files, `open_now`, `health_events`, `status_all`, `sync_all`, the manifest), read with the Drive connector (`download_file_content`, read only). Stable: no file in the folder was newer than the manifest (modified 15:49:43.980 UTC) when the files were read at 15:50 UTC and again at 15:53 UTC; every changed record matched exactly one downloaded blob by size and account; every size equals the listing |
| `G4r`, `G5r` | the same generation plus the **sanitized roster sidecar the real PowerShell builder wrote** from the staged backlog (32 files + a manifest with the `roster` block); replay only (synthetic Drive ids) |
| Scenario generations `S0 ... S9` | G4 trade files + one real sidecar build per step (`backlog/make_scenarios.mjs`) |

## 2. Browser-free suites (`run_all.sh`, all PASS, exit code 0)

| Suite | Result | What it covers |
|---|---|---|
| Engine (`engine/test_engine.mjs`) | **85 / 85** | identity keys, per-stream isolation, two-scan detachment, uncertain / blind / partial, first-complete-observation rule, rebaselines, late snapshots, duplicate IDs, replay order independence, **E10b: a returning strategy keeps its first-ever observation** |
| Exporter (`producer/Test-SavedRoster.ps1`) | **39 / 39** | read-only scan of synthetic profiles, unreadable chart placeholder, receipts, semantic hash, key epochs, controller maps M1-M6, an edited `.set` is not read (X1) |
| Sync hook (`sync/Test-SyncHook.ps1`) | **19 / 19** (H1-H19) | enrolled installations only, outbox with read-back acknowledgement, never overwrites a published file, heals a vanished one, kill switch, never throws |
| Builder sidecar (`builder/Test-RosterSidecar.ps1`) | **11 / 11** (S0-S10) | validation, immutable `roster_<sha256>.json`, index, manifest pin, rejected files, empty-settings rows |
| Pipeline cross-check (`engine/test_pipeline.mjs`) | **6 / 6** | what the PowerShell builder wrote is what the page's engine reads |
| Sync patcher (`sync/test_patcher.sh`) | PASS | the patched HOME and VPS scripts are **byte-identical** to the generated copies; a missing required anchor writes nothing; a missing optional anchor gives exit 2 and a partial file |
| Page build + syntax | PASS | `patches/build_autoroster.sh` asserts the base SHA and that every edit matches exactly once |
| Challenge of the review package's consumer (`challenge/challenge_codex.mjs`) | 9 defects reproduced | see `CHANGES.md` section 1 |
| Builder equivalence (`builder/test_builder_equiv.sh`) | PASS | deployed builder vs the same builder + the 15 additive AutoRoster lines (`make_builder.py --any-base`) on the synthetic project tree: **22 trade/open files byte-identical** with the switch off, with the switch on and no enrolment file, and with an unreadable enrolment file (the roster failure never stops the build); the manifest has no new key unless the sidecar runs. The staged builder itself cannot run on that tree (it refuses the tree's old-format open snapshots by design), which is why the same lines were applied to the deployed builder for this end-to-end run; the staged-builder text differs from the AutoRoster builder by **15 added lines and 0 changed lines** |

## 3. The review package's evidence against what the page built (`tools/check_overlay.mjs`, `G4r`)

| Evidence | Expected | Page |
|---|---|---|
| New strategies (`Dec15_Roster_delta` candidates, chart-input rows) | 93 (62 faders, 30 masters, 1 receiver) | **93 / 93 exact** |
| Changed sets (`review_version` rows with a different EA name or source list) | 33 identities (32 EA name, 2 source lists: T30 `261122606` 6 -> 13, T34 `261122636` 10 -> 19) | **33 / 33** |
| Review queue (`Review_queue.csv`) | 55 lines | **55 / 55**, shown in 16 groups |
| Controller mapping candidates | 70 rows (T44 19, T45 13, T40 1 new masters; T30 19, T34 18 versions) | **held**, none added (`held_ids.csv`, private package) |
| Installations | 30 enrolled, 31 snapshots | 30 streams, 23 reporting, 7 waiting for the first scan |
| Research roster after the overlay | 560 / 818 / 28 | **622 / 848 / 29** (the embedded arrays are never modified) |

## 4. Replay scenarios on ONE open page (`tools/scenarios.mjs`, 15 / 15 PASS)

The stand-in connector is pointed at the next generation and the page's own **Refresh from Drive** is pressed (a roster-only refresh each time). Each step is a real PowerShell sidecar build.

| Step | What the page must show | INTEGRATION.md case | Result |
|---|---|---|---|
| S0 dated backlog | 23 of 30 installations read, Terminal_36 partial | new attachment before the first trade | PASS |
| S1 first complete scan | the opaque revision and fingerprint are recorded on the SAME versions (no version added, labelled) | identical restart, binary fingerprint first seen | PASS |
| S2 one scan misses a fader | detachment **pending**, nothing ended | removal | PASS |
| S3 a second scan | **detached**, confirmed by a later snapshot, history kept | removal | PASS |
| S4 it returns, and a source list changes | new version, **first observation kept** (2026-12-15), earlier version kept, version history lists both | return, same-magic set change, changed list | PASS (3 checks) |
| S5 an unreadable chart | ends nothing: **uncertain**, chart on the review list | layout change / half-written chart | PASS |
| S6 a lost local key | labelled rebaseline, no version added | lost cache | PASS |
| S7 a payload not in the folder yet | only Terminal_40 is **held** at its last good snapshot; the fleet updates | missing scanner / delayed sync | PASS |
| S8 an old snapshot arrives late | merged in time order, final state unchanged | late snapshot | PASS |
| S9 one account number on two broker servers | never merged: review list (`server_collision`), 18 entries before, 0 after | duplicate IDs / server collision | PASS |
| every step | closed trades, digest, open digest and the age of the data files are identical (no double counting, no reset of any age) | metadata-only refresh | PASS |

The scenario run **found a real defect in the engine** (a strategy that returned after a confirmed detachment lost its first-ever observation and would have looked new again): fixed, engine test E10b fails on the earlier engine and passes now. It also exposed a wrong fixture (S7's "complete" scan listed only the last partial list): fixed.

Other INTEGRATION.md cases and where they are tested: edited-but-unapplied `.set` (exporter X1), identical restart (engine E3, builder B5), layout change (E4), failed initialization (log-only: no saved-profile effect by design), account switch (E5), profile switch (E6), binary replacement (E7), ambiguous remote link (E8, T33: 8 review lines, no route created), duplicate IDs (E9), missing scanner (E14, hook H12-H13, S7).

## 5. Four surfaces against an independent ledger (`staging_release.mjs` + `release_table.py`)

For every route the Feed, the Roster card, the Compare panel and the saved Excel workbook (the main workbook and the 58 per-account workbooks) are collected through the page's own code and compared with a ledger computed from the raw trade files by **separate code** (`ledger2.py`, which shares nothing with the page). Net, drawdown, coverage, capture, links, last trade and sort order are in the comparison; a route counts as PASS only when every applicable surface agrees to the cent.

| Run | Page | Generation | Switch | Routes | Result |
|---|---|---|---|---|---|
| baseline | v161-f | **G5** | - | 1050 | PASS 1050 / 1050, largest $ difference 0.00 |
| ON, no sidecar | v162-a | G5 | on | 1050 | **PASS 1050 / 1050**, 0.00 |
| ON, with the sidecar | v162-a | **G5r** | on | 1050 | **PASS 1050 / 1050**, 0.00 (expected roster = research roster + what the evidence says: `overlay_roster_src.py`) |
| OFF | v162-a | G5r | **off** | 1050 | **PASS 1050 / 1050**, 0.00 |
| ON, with the sidecar | v162-a | G4r | on | 1044 | **PASS 1044 / 1044**, 0.00 |
| earlier page build (before four small edits, see `CHANGES.md` section 4) | v162-a | G4, G4r | on / off | 1044 | PASS 1044 / 1044 in all four combinations |
| v161-f on a generation that CARRIES the roster files | v161-f | G5r | - | 1050 | PASS 1050 / 1050; Feed, Roster cards and Compare identical to v161-f on G5, only 2 workbook Info rows differ (Drive listing 268 -> 300 records, generation age): **v161-f ignores the roster files** |
| fixture G2 (2026-12-13 09:22 UTC build) | v162-a | **G2** | on | 993 | **PASS 993 / 993**, 0.00 |
| fixture G3 (2026-12-13 17:02 UTC build) | v162-a | **G3** | on | 999 | **PASS 999 / 999**, 0.00 |

Ledger totals on G5: 1050 routes with orders, 406,723 orders, net -95,516.67 (G4: 1044 routes, 398,803 orders, net -115,175.19). The sort-order and "required tile" checks are part of the table; none failed.

## 6. Differential against v161-f on the same generation (`diff_surfaces.py`, `diff_classify.py`)

| Compared | Feed | Roster cards | Compare | Differences |
|---|---|---|---|---|
| **OFF** (G5r) vs v161-f (G5) | 1050 = 1050 | 1151 = 1151 | 538 = 538 | **0 wording, 0 value.** Only 4 workbook Info rows per workbook differ (build label, generation age, Drive listing 268 -> 300 records, file fingerprint) |
| **ON, no sidecar** (G5) vs v161-f | identical | identical | identical | only the workbook Info sheet gains the row "Automatic roster: on, no sidecar in this generation" |
| **ON with the sidecar** (G5r) vs v161-f | 1050 = 1050 | 1151 -> **1222** (+71 configured routes with zero orders) | 538 = 538 | explained below |

The ON differences on G5 (2,566 cells in 50 columns, every one traced to a saved-profile entry):

* **90 routes** that v161-f could only call *observed (not in the roster)* are **configured** by their saved profile (G5: orders on observed routes 4,368 -> 227; the 90 routes carry 4,141 orders, net +3,779.73). Their "Result not verified because: no roster entry (settings unknown)" is gone, their Roster card has name, EA, sources and settings, their workbook rows say `Saved profile (auto)`.
* 50 Compare panels now show the saved configuration instead of "not stated"; 19 "Comparison type" lines change from "no setting differences found" to what the two saved profiles really differ in.
* **One** route on Terminal_40 (fader `261208924` copying `261208920`) moves its **110 `+#` orders (-429.56)** from "other repeated copies" to "configured extras" because the saved profile says extra copies are on (G4: 95 orders, -655.91); **one** link on `48763186 / 261122636` changes from "reconstructed" to "verified" because the changed source list now declares its master. Every other number is identical.
* 438 workbook Roster rows say `configured · saved profile` instead of `configured` (the roster entry is confirmed by the saved profile; nothing about the entry changed).
* The Roster tab and workbook gain 3 columns (saved-profile state, version since, review reasons).
* The same families, 87 routes instead of 90, on G4 (`diff_classify` of G4r).

Closed trades, unique tickets, digest, open positions and every fee-inclusive net are **identical** in every run (the sidecar files are never counted in the closed-trade checks).

## 7. CSV, Excel and the other ways to load data

| Check | Tool | Result |
|---|---|---|
| Every CSV the Saved profile screen can save (review groups 16 rows, all 55 review lines, 93 new strategies, 34 changed fields, version history, detachments, entries not in the saved profile, 30 installations) is taken through the page's own export button and compared with the table on screen | `tools/check_exports.mjs` (G4r, plus the S3 and S4 generations for non-empty detachment and history files) | **PASS**: each file has exactly the rows shown, the same number of cells in every row, the six provenance columns (data generation, archive mode, build, completeness, refresh status, source) identical on every row, 0 cells readable as a spreadsheet formula; the formula guard itself is unit-tested (`=1+1`, `+SUM(A1)`, `@cmd`, `-x` get an apostrophe, `-655.91` and plain text do not) |
| Same page, switch **off** | same tool, `--switch-off` | PASS: no saved-profile state, none of its sections on the Roster screen |
| Excel: Roster sheet columns, Info sheet rows, the 58 per-account workbooks | four-surface runs (section 5) and `check_exports.mjs` | PASS: the Roster sheet adds exactly 3 columns (saved-profile state, version since, review reasons); the Info sheet says whether the automatic roster is on, how many installations were read, and which index (pinned by the manifest or not) |
| **Choose folder** import without any Drive connector, the folder of G4r (300 real files, 727,760 closed trades) | `tools/check_manual_import.mjs` | PASS ON and OFF: same closed trades, digest and open digest in both; ON gives the same saved-profile result as the Drive path (62 / 30 / 1 new, 33 changed, 55 to review, research roster 622 / 848 / 29); OFF ignores the roster files and keeps 560 / 818 / 28. (The browser's folder picker reads real files only: a folder of symbolic links is skipped with "No collector files found".) |
| **Load a staged sidecar from files...** (Files tab) on a generation without a sidecar | `tools/check_test_files.mjs` | PASS: the 32 picked files give the same result as the Drive path, labelled "not pinned (test files)", closed trades untouched; a forced re-read of the folder (Shift+click Refresh) restores the generation's own state |
| Machine-readable keys: accepted, changed, held, missing, retired identities per replay step | `tools/roster_keys.mjs` (the page's engine text, no browser) | PASS on S0, S3, S4, S7 and the G5r backlog: e.g. S3 retired 1, S4 changed 2, S7 held 56 (55 review lines + the held installation), 7 installations waiting. The files carry account and magic numbers: they are in the private package, not in the repository |

## 8. Sync health (the four failures, the six unmapped accounts)

* The review package's **sync clock fixture** (`checks/sync_clock_fixture.txt`), fed to the page's own parser and health model in **10 file orders** plus later-success cases: v161-f hides two of the four failing terminals in every order (it compares the local-clock "Run" of two PCs); v162-a ON shows **4 distinct explicit failures, 6 unmapped accounts, separate per-PC age labels, UTC lines labelled "behind PC"** in all orders and keeps each failure until its own terminal reports a later success (**63 / 63** checks); with the switch **off** it reproduces v161-f (`tools/check_sync_clock.mjs`).
* On the newly frozen **G5r** (`tools/check_health.mjs`, the page's own Health model): **v161-f shows 2 not syncing** (Terminal_8 and Terminal_18; Terminal_2 and Terminal_9 are hidden), **v162-a ON shows 4** (all four `SOURCE NOT DISCOVERED`), **v162-a OFF shows 2** (= v161-f); 6 unmapped accounts in all three. The sync report of G5 names the same four terminals and the same six unmapped accounts as G4.

## 9. The dated backlog, the open-only strategies and the historical references

* **Dated backlog** (`backlog/stage_backlog.mjs`, December 15 evidence + the December 16 dry run): 31 sanitized snapshots for 30 enrolled installations, staged through the **real** PowerShell builder (not a mock); every row of `Dec15_Roster_delta` is either staged (126 "chart input" rows, dated 2026-12-15 23:59 UTC, exporter label `backlog-dec15`, flagged *partial*: the backlog lists only new and changed strategies and proves no absence), held (70 controller candidates, `held_ids.csv`) or a review line (55). Fresh validated evidence supersedes the dated rows prospectively only (the first complete scan of a terminal records the full settings on the same version, labelled, unless an identity fact differs). The result is deterministic: the same bytes on every run.
* **T10 open-only strategies** (`evidence/T10_open_only.csv`: account 48754085, faders `261203781`, `261203782`, `261203783`, master `26041762`, 24 child tickets open on 2026-12-16 01:45-10:09). On **G4** the data files hold no row at all for these magics: the page shows **three Roster cards with zero orders**, state "new, not traded yet", from the saved profile alone (`tools/t10_check.py`). On the newly frozen **G5** the same strategies have **closed trades 6 / 6 / 12** and open positions **1 / 1 / 2**, and all 24 evidence child tickets are closed; the four-surface table agrees with the independent ledger for them (section 5).
* **Historical references**: 803 outstanding references -> 633 published on G4 (170 absent) -> **703 published on G5 (+70, net +171.53), 100 absent on eight accounts**; no reference was assigned to a master, no cash invented (`EXCEPTIONS.md` section 5).

## 10. Page smoke of every view

`smoke_staged.mjs` opens the whole generation through the page's Drive loader, then draws **every tab and every Roster mode** (33 views) and fails on a page error or an empty view. **G5r, switch on: 33 views, 0 problems, 0 page errors. G5r, switch off: 33 views, 0 problems, 0 page errors.** (The earlier dev build passed the same smoke on G4.)

## 11. Performance (REPLAY: the stand-in connector, one machine, headless Chromium; not the real viewer)

The machine's speed drifts by about +-10 % between runs (the same v161-f code path measured as "switch off" is 9-16 % slower than v161-f in some rows below); read differences smaller than that as noise.

**Whole-page loads** (`bench_load.mjs`, G4r, 727,760 closed trades, 2 repetitions, ms, no emulated network delay):

| Condition | v161-f | v162-a switch ON | v162-a switch OFF |
|---|---|---|---|
| cold (first open, nothing cached) | 23,183 | 23,652 | 25,221 |
| warm (page reloaded, browser cache filled) | 20,191 | 22,805 | 23,397 |
| unchanged ("Refresh from Drive", nothing changed) | 175 | 113 | 97 |
| changed (one trade file revision changed) | 20,368 | 21,275 | 22,770 |
| interrupted (that download fails: the last complete generation is kept) | 27,247 | 27,826 | 28,328 |

**Refresh when only the manifest and the roster files changed** (a build that closed no new trade but saw an attachment; `refresh_timing.mjs`, the nine scenario steps on one open page, median):

| v161-f | **v162-a ON** | v162-a OFF |
|---|---|---|
| 23,885 ms (it reads everything again and shows no roster change) | **7,279 ms** (the closed trades are not read again; of that about 0.3 s is the connector and the roster, the rest the page's normal redraw) | 21,646 ms (= v161-f) |

**3.3 times faster** than v161-f for that kind of build, and it is the only kind where the roster work is visible. The AutoRoster phases of a full load are `roster` about 16 ms and `rosterDownload` about 70 ms for the 31 files of the backlog (cold, replay); the roster files are cached by their SHA-256, so a warm load downloads none.

**Interactions on a loaded page** (`bench_ui.mjs`; synchronous time the page is frozen; pass 2 of 2; the Roster is deliberately pushed to its worst case, all 1,222 cards at once, where the page's normal limit is 48):

| Interaction | v161-f | ON | OFF |
|---|---|---|---|
| Faders tab, one row per fader (open) | 3,631 | 3,319 | 2,805 |
| Faders tab: one row per route | 2,934 | 2,818 | 3,404 |
| Roster Faders, one card per fader (open) | 3,964 | 5,186 | 4,985 |
| Roster: one card per route | 5,119 | 6,506 | 5,903 |
| Roster: search one magic | 108 | 114 | 112 |
| Global filter: one account | 1,058 | 934 | 1,102 |
| Global filter: all accounts again | 5,575 | 5,140 | 5,270 |

The full table (30 interactions, two passes) is `perf_table.py`'s output. A **CPU profile of the heaviest Roster interaction** (one card per route, G5r) shows **no AutoRoster function among the top 20 by self time**; the time is spent in code that v161-f already has (`masterExtra` 0.9 s, `faderInfo` 0.5-0.6 s, `stats`, `ticketIndex`, `rosMissing`); ON took 5.7 s and OFF 6.7 s in that run.

**Conclusion.** No load or filter got slower beyond the run-to-run noise; the roster-only refresh is 3.3 times faster than v161-f; unchanged terminals are not re-parsed by the exporter (hook test: the second run parses zero charts, a full check runs daily); roster files are immutable and cached by hash.

**What would make the dashboard faster, measured but NOT changed here** (each touches code that v161-f already validated, so each needs its own regression run): the load's single long main-thread stall of about 12 s (parse + ingest + first view) could be split into slices that let the page stay responsive; `masterExtra`, `ingestTrades` and the content digest (`genDigest`, 0.8 s) are the largest single functions of a cold load; a refresh that changed nothing visible could skip the 6 s redraw. **Scale-out of the roster itself**: one new immutable file per changed inventory per installation (about 30 a day for 30 terminals); the page reads each once. Beyond roughly 2,000 roster files the index should be folded into checkpoints (documented, not needed yet).

## 12. Before / after

| | v161-f | v162-a, switch ON | Where |
|---|---|---|---|
| Research roster entries (faders / masters / receivers) | 560 / 818 / 28 (2026-12-06, edited by hand) | **622 / 848 / 29**, each added entry labelled and dated | section 3 |
| A newly attached strategy | invisible until its first closed trade and a manual roster | listed from its first saved observation, zero closed trades, card "NEW" | sections 3, 9 |
| A changed source list / EA name | not noticed | new version, earlier version kept, listed under "Changed sets" and in the version history | sections 3, 4 |
| A strategy removed from a chart | not noticed | pending after one scan, detached after a second, history kept | section 4 |
| Conflicts the saved profile cannot settle | not shown | **55 review lines in 16 groups**; nothing created from them | section 3 |
| Routes with orders called "observed (not in the roster)" on G5 | 94 (4,368 orders) | **4** (227 orders); 90 routes (4,141 orders, net +3,779.73) are configured by their saved profile | section 6 |
| Roster cards on G5 | 1,151 | 1,222 (+71 configured routes with zero orders) | section 6 |
| Terminals the Health tab calls "not syncing" (the sync reports 4) | **2** | **4** | section 8 |
| Closed trades, unique tickets, digest, open positions, fee-inclusive nets | - | **identical** | sections 5, 6 |
| Independent four-surface check | PASS 1050 / 1050 (G5) | PASS 1050 / 1050 (G5, G5r), 1044 / 1044 (G4r), 993 / 993 (G2), 999 / 999 (G3) | section 5 |
| Refresh when only the manifest and roster changed | 23.9 s | 7.3 s | section 11 |

## 13. NOT run, and the exact checks that remain

| Not run | Why | What to run |
|---|---|---|
| **The real viewer** (claude.ai transport) | the private staging link can only be opened by the owner | open the staging link; press Refresh; Files tab shows "Automatic roster (private staging)" with the switch on and "This generation has no roster sidecar yet"; flip the switch off and on (the page must equal v161-f when off); then the acceptance list of `INSTALL.md` section 6 once Steps B-C are approved |
| **VPS and HOME machines, MT4, the real exporter and sync hook, the real builder** | nothing may be run on or against the owner's terminals, schedules or Drive data without approval | `INSTALL.md` sections 2 and 3, Steps A-F, each with its check and its undo |
| **Windows PowerShell 5.1** | not available here (PowerShell 7.4.6 on Linux only) | on each PC: `powershell.exe -NoProfile -File producer\Test-SavedRoster.ps1`, `sync\Test-SyncHook.ps1`, `builder\Test-RosterSidecar.ps1` (each touches only its scratch folder) |
| The deployed sync scripts | they differ from the repository copies (VPS v3.7.1 NATIVE344; HOME maps about 36 terminals) | hash them, run `Patch-SyncScript.ps1 -Check` (writes nothing) |
| The live page (v158) against a generation that carries roster files | not in scope | confirm on a private copy of that page before Step B |
| The reference-list tests of the earlier assignment (`e_coverage_test.mjs`) | the reference list file (`ticket_layers.csv`) is not part of this package; the code path is unchanged by this candidate | rerun with the list if it is wanted again |
| A multi-day soak with real saved profiles | needs the installed hook | Step E of `INSTALL.md`: the first complete scan of each terminal must reproduce the backlog identities |

## 14. Commands

```bash
# no browser
PWSH=/path/to/pwsh ZIP_DIR=/path/to/extracted/review/package ./run_all.sh results
# page (needs Playwright; PLAYWRIGHT_PATH=.../playwright/index.mjs  STAGE_PAGING=recorded)
node tools/scenarios.mjs index.html <scenario dir> out.json                # 15 checks
node tools/check_overlay.mjs index.html <G4r> expected_overlay.json out.json
node tools/check_exports.mjs index.html <G4r> out.json [--switch-off]
node tools/check_manual_import.mjs index.html <folder of real files> scenarios.json out.json [--switch-off]
node tools/check_test_files.mjs index.html <G4 without sidecar> <sidecar dir> out.json
node tools/check_health.mjs index.html <G5r> out.json [--switch-off]
node ../../tools/verify/staging_release.mjs index.html <generation> <out dir> ; python3 ../../tools/verify/release_table.py <out dir> <ledger2.json> <roster_src.json>
node tools/roster_keys.mjs engine/roster_engine.js <sidecar dir> <UTC read time> keys.json
```

## 15. Private staging publish (record)

* Artifact `RGjH5kvFpCZqpgf2fPTdck` (private staging; the live page `TN6q9WSaaW2kGbwTjtYrq5` was **not** touched): **Version 6**, version id `1797445517-6783`, build `v162-a (2026-12-16)`, 2,365,314 bytes, SHA-256 `9ca077879aae14fa447a548935843646df4b454efd060c30af6e072b31afefbb`.
* Read back from the artifact service and compared after removing the host wrapper (364 bytes): **byte-identical** to `index.html` of this folder.
* The previous version (v161-f, Version 5, version id `1797396504-ac72`, SHA-256 `44073d82...`) stays in the artifact's history; the repository copy `../reliability/index.html` is the rollback file.
* The private evidence package was handed to the owner as `AutoRoster_private_backlog_2026-12-16.zip` (SHA-256 in `HASHES.md`); it is not in the repository and not in the artifact.
