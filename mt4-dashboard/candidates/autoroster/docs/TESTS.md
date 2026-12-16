# Tests - AutoRoster candidate v162-a (private staging; production NOT approved)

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
