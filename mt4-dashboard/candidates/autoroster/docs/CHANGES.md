# What changed: v162-a (audited) -> v162-b (this candidate), then what the review package changed (v161-f -> v162-a)

# Part 1 - v162-b: the independent Windows audit of v162-a and everything found next to it

Baseline: v162-a (private staging Version 6, SHA-256 `9ca077879aae14fa447a548935843646df4b454efd060c30af6e072b31afefbb`), the auditor's `regressions.cjs` (27 assertions, 20 failing on v162-a, reproduced here), `cache_cases.ps1`, the sync-health fixture (63 assertions: 2 pass and 61 fail with the roster off on v162-a) and `CLAUDE_FIXES.md`. Every change below has a test that fails on v162-a and passes on v162-b (`TESTS.md`). Production, the sync scripts, the schedules, the terminals and Drive were not modified.

| Audit item | Defect on v162-a | v162-b | Evidence |
|---|---|---|---|
| 1 Switch OFF and sync health | the roster switch did not re-apply the research roster after a load with the switch off; the corrected sync health was tied to the roster switch (61 of 63 assertions failed with it off) | OFF is atomic on every path (Drive, folder, hand-picked files, refresh, cached read, failed read); turning ON again re-uses the sidecar in memory when it belongs to the generation on screen; sync health has its own switch (default: corrected reading); the page says when the roster on screen is not the sidecar of the data on screen | page F1-*, F-labels-*, sync clock 63/63 on, 63/63 off |
| 2 Historical attribution independent of today's configuration | a source list edited later was applied to closed orders of earlier dates | every closed order keeps the source list that applied when it was opened (research list before the first saved observation, then each saved version from the moment it was first observed); an order placed after the edit uses the new list | page F2-*; real data: `check_history_immutable` / `compare_history` ON vs OFF |
| 3 Settings changes accurate | a changed multiplier / additions / caps / stops / entry windows / sources / compiled build / EA name on the same name + magic was not reflected or not listed; 29 of 35 changed entries kept the older EA metadata | each saved value is compared with the research value and listed with both (declared, saved now, observed, effective, versions); the card shows the saved value; an input outside the saved subset is marked "value unknown", never invented | page F3-*, Changed-sets table |
| 4 Roster history | blind / partial / flagged observations could confirm an absence; two receipts confirmed a past absence; a lost snapshot released its stream; warm and cold caches disagreed | the state machine of `engine/roster_engine.js`: only complete observations prove an absence, a receipt of another inventory or after the return confirms nothing, a lost snapshot keeps its stream held, one open version per identity | `engine/test_audit.mjs` 37/37 (19 of 37 fail on the audited engine), `engine/test_engine.mjs` 85/85 |
| 5 Exporter cache and review mappings | a same-length, same-timestamp binary swap kept the old hash even with a full check; the 1.1 parser cache kept an observer classification | parser version stored in the cache (a cache of another parser is not trusted), the compiled program is never read through the stamp shortcut under `-FullCheck` or when a controller map names it, a program that changes during the scan aborts the scan, the cache is written on a full check; reviewed role maps | `producer/Test-SavedRoster.ps1` 60 cases (C1, C2, C4c, C5b fail and C6 errors on the audited exporter); `tests/cache_cases_port.ps1` |
| 6 Classification | five controllers held, 26 explicit method rows unresolved, no evidence next to the review lines | 26 explicit-method rows resolved; the five reviewed controller maps simulated (19 / 18 / 1 / 19 / 13 identities, 70 IDs, nothing applied); an "observed in closed trades" column shows what the trades say for every review line, labelled as observed | `CLASSIFICATION.md`, `tools/simulate_controller_maps.mjs`, `tools/check_controller_maps.mjs` |
| 7 Label versus storage location | the proposed labels with the account number appended select **no file** (0 of 6 / 7 / 8) and the sync stays silent; two accounts sharing a label were folded into one health record | the proposal is withdrawn (`ACCOUNT_MAPPING.md`); the patched sync scripts report `LABEL MISMATCH - NO FILES COPIED`; the patcher pins the source hash, writes an anchor report and applies the guard all-or-nothing; the page keeps one health record per (label, account) | `sync/Test-LabelGuard.ps1` 51 cases, page F7-* |
| 8 Flat evidence | a flat account (valid newest snapshot, zero rows) looked like a missing file; a stale snapshot looked like zero; a closed ticket in the open inventory was only counted | the builder records the snapshot it selected for every account (`open` block); the page shows seven distinct states and an age flag, lists every excluded closed ticket and exports `OPEN_ROW_ALREADY_CLOSED`, `OPEN_SNAPSHOT_MISSING`, `OPEN_RECORD_MISMATCH`, `OPEN_SNAPSHOT_STALE`; snapshot floating P/L is never presented as route drawdown | `builder/Test-OpenRecords.ps1` 9 cases, page F8-* |
| Windows / sign-off | `Test-SyncHook.ps1` and `Test-RosterSidecar.ps1` failed on Windows PowerShell 5.1 with their default paths; verification scripts had absolute Linux paths, a fixed browser and `file://` + path URLs | defaults resolved in the body, explicit paths accepted; one shared `tools/verify/env.mjs` (Playwright path, browser program, Windows-safe file URLs); `run_browser.sh` | Windows PowerShell 5.1 itself is **not** available here: **[OWNER]** to run |
| Account mapping, T16 | no recovery path for closed trades the sync never collected | `RECOVERY.md`: facts, a read-only validator and a rehearsal in the page (account kept apart, duplicates counted once, conflicts reported, nothing assigned to a master) | `tests/recovery/test_validate_recovery.mjs` 13 checks, page F9-* |

## Found next to the audit (not in `CLAUDE_FIXES.md`)

* **Hand-picked files could not be re-read** (a defect of v161-f, still in v162-a): the page kept the browser's live file list, which is emptied when the file input is cleared, so Refresh, an archive switch or the roster switch could never re-read hand-picked files. The page now keeps its own copy of the list.
* My own first version of the per-account sync records crashed in the sync-clock harness, which builds `DB.sync` without the raw records (the shape the auditor's harness uses too): found by the existing check, fixed, and the page now tolerates that shape.
* An exporter test searched random hex for "999" and failed about one run in three: made deterministic.
* The statement of the sync patcher `-Check` was silent about the source: it now prints the SHA-256 and whether it is a known baseline.
* The builder's open-snapshot selection was invisible to the dashboard (it chose the newest valid snapshot but published nothing about it): now recorded per account.

## Deliberate deviation from the auditor's expectation

`blind-changed-versions` expects `['superseded','present']`; three configurations were observed (one seen next to an unreadable chart), so the engine keeps `['superseded','superseded','present']` with exactly one open version (tests A06 and A06b). Nothing else of the 27 assertions deviates (`tests/audit_id_map.json`).

## The final verification run (documents, tests and tools only: the page and every shipped script are unchanged since commit `580eece`)

* **Four real generations** (G5 to G8, the newest built 2026-12-17 04:02 UTC) frozen by read-only reads; the four surfaces, the differential against v161-f, the state, the history, a four-generation successive refresh and the exports ran on the newest one; the deepest checks ran on G7 (`TESTS.md` Part A).
* **New permanent checks**: `tools/tabs_collect.mjs` + `tools/tabs_check.py` (headline numbers, the four charts and every grouping tab under eight filter selections against a ledger built from the raw files) with their own self-test `tests/page/tabs_selftest.mjs` (four seeded defects); `tools/bench_expand.mjs` (memory, mass expansion, same-session switch); `tools/check_replay_gen.py` (a replay generation whose pin, index time or file hashes are inconsistent is refused); `tools/activity_check.py` and `tools/open_age_check.py` (account activity and open-snapshot age from the raw files, independent of the page); `tools/references_check.py` (the 803 historical references); `tools/run_four_surface.sh` + `tools/switch_off.js` (reproducible four-surface runs); `Run-AllTests.ps1` (one command for the PowerShell suites on Windows PowerShell 5.1 or 7).
* **Rewritten**: `tests/page/real_generations.mjs` (counts the way the page does; every failure injected in a fresh session and followed by a recovery check); `tools/check_manual_import.mjs` (copies real file bytes, removes its copy); the Excel step of `staging_release.mjs` (a fresh page and a garbage collection before every save: the renderer peak fell from 12.3 GB to about 5.7 GB); `tools/check_test_files.mjs` (expectations of v162-b).
* **Defects of my own verification tooling found and fixed** (none was a page defect): the invalid first set of "automatic roster on" runs (stale roster pin in the replay generations), the same-page Excel memory peak, the real-generation test's expectations and cache, the folder-import check's symbolic links, stale expectations of the previous candidate. Details and the discarded results: `PRODUCTION_READINESS.md` section 4.3.

---

# Part 2 - what was challenged in the review package and what changed (v161-f -> v162-a)

Baseline: the review package (producer `Export-SavedRoster.ps1` 1.1, consumer `roster.mjs`, evidence) and the v161-f page (SHA-256 `44073d82...`). Every item has a test; the test that reproduces a defect fails against the package and passes here.

## 1. Consumer (`roster.mjs`) - reproduced against the unmodified package (`challenge/challenge_codex.mjs`, 9 cases)

| # | Defect in the package | Consequence | Here | Test |
|---|---|---|---|---|
| C1 | An expert name with brackets (`(copy)`) is accepted by the exporter and rejected by the consumer | one such chart freezes the whole fleet | same character set as the exporter | engine C1 |
| C2 | One bad snapshot, or one enrolled installation that has not reported yet, rejects the whole generation | one terminal freezes all terminals | per-stream isolation: only that stream is held at its last good snapshot; others keep updating | C2, C2b, C2c, C2d, E14, E15, page S7 |
| C3 | A producer clock 90 s ahead of the read time holds the whole roster | | a lead up to 10 minutes is accepted and noted; beyond it only that stream is held | C3, C3b |
| C4 | A collector label switch (HOME to pc) is a hard conflict | | the machine alias is the owner's, never the collector's label; two installations reporting one broker server + account are both held, nothing else | C4 |
| C5 | A lost local key makes every strategy look changed | | the key id is recorded; a new key is a labelled rebaseline, the same key with a new revision is a real change | C5, page S6 |
| C6 | One scan without a chart ends its version at once | | one scan = "detachment pending"; a later snapshot or a later successful scan of the same inventory = "detached" | C6, D1-D9, page S2/S3 |
| C7 | A transient duplicate or flagged row ends the version as absent | | the version stays open and "uncertain" | C7, E12 |
| C8 | The review list repeats once per stored snapshot | | the newest state per installation, once | C8 |

## 2. Exporter (`Export-SavedRoster.ps1` 1.1 -> 1.3)

* Windows-only path test failed on Linux ("terminal output path blocked"): platform-neutral now (test passes on PowerShell 7.4.6, Linux).
* An unreadable chart used to abort the scan or be dropped: it becomes a flagged placeholder row (`chart_unparsed` + reason); the snapshot is then **blind** for absences (nothing is ended by it).
* Receipts (`mt4.roster.receipt.v1`) on every scan, also failed ones, with a dated reason: proof of freshness separate from the snapshots.
* `semantic_hash` (ignores chart numbering, order, profile name), `key_id`, `exporter` label, on-disk `.ex4` SHA-256 per row (a replaced binary under an unchanged name is a visible change).
* `InpMasterMagic` is read as a magic only for masters (on a fader it is the SOURCE); observer rule anchors `ZUP`; invariant-culture UTC strings; a damaged cache is a lost cache (new key epoch), not a stop.
* **1.3: reviewed controller maps** (`ROSTER_CONTROLLER_MAPS.txt`): applied only when account + expert name + `.ex4` SHA-256 all match; a replaced binary is held again (`controller_map_stale`); two lines for one build conflict (`controller_map_conflict`). Tests M1-M6, X1 (an edited `.set` file is not read).
* Safety facts that remain: the collector status has no live/demo field, so the explicit enrolment list is the only guard; the cache, key and raw inputs stay in a local, unsynced stage folder.

## 3. New in this candidate

* **Engine** (`engine/roster_engine.js`, 85 tests): identity key `[broker server, account, role, magic]`; per-stream isolation; two-scan detachment; uncertain state; labelled rebaseline; late snapshots merged in time order; **partial observations** (the dated backlog lists only new and changed strategies and proves no absence); **first-complete-observation rule** ("fresh validated evidence supersedes earlier observations prospectively": identity facts decide, more recorded values are completeness); exporter label allowlist.
* **Sync hook** (`sync/Roster-SyncHook.ps1`, tests H1-H19): enrolled installations only, outbox with read-back acknowledgement, never overwrites a published file, heals a vanished one, kill-switch file, never throws, no strict mode leak into the sync script. **Additive patch** for the HOME v3.6 and VPS v3.7 scripts (21 lines each, 0 changed) and an on-site patcher (`Patch-SyncScript.ps1`) that reports every anchor, writes a copy and refuses when the hook anchor is missing.
* **Builder sidecar** (`builder/Roster-Sidecar.ps1`, tests S0-S10): validates every snapshot again (same rules as the page), writes immutable `roster_<sha256>.json` and an index, pins it in the manifest, never stops the trade build.
* **Page** (patches a01-a04, a09 on v161-f): overlay that rebuilds the visible roster from the embedded one plus the newest saved version of each identity; the embedded arrays are never changed; Saved profile screen (review list grouped, new strategies, changed sets, version history, detachments, installations); card badge; workbook columns; Files-tab switch; roster files cached by hash; roster-only refresh; no patch touches a number computed from closed trades.
* **Sync health fix (a04)**: reports are reconciled by the time they were written; explicit failures are never hidden; each PC's age is its own label; no PC is called behind on two local clocks.

## 4. Defects found in my own first version while testing (fixed, with a test)

* The sidecar validator refused any snapshot with an empty-settings row (unreadable chart, partial observation): strict-mode member enumeration of an empty object. Found by staging the backlog through the real builder. Test S10.
* `Get-RosterSha256Hex('')` threw ("ambiguous overloads"): the pipeline unrolled the empty byte array. Same test.
* Two vacuous assertions (`... -or $true`, `... || true`) in the hook and engine suites made H14 and E15 pass without testing anything: replaced by real assertions.
* A partial snapshot first marked every earlier strategy "uncertain": it now leaves them as last observed.
* The first real scan after the dated backlog would have reported a settings change for every strategy (binary fingerprint, opaque revision, fuller settings): labelled rebaseline / completeness instead, a real identity change still creates a version.
* An account number saved on two broker servers could merge in the roster (keyed by account and magic): never merged now, on the review list. Test S9.
* The exporter label was an unchecked free string shown on the page: allowlisted in both validators.
* **A strategy that came back after a confirmed detachment lost its very first observation** (it looked new again and its "first saved" date jumped to the return). Found by replay scenario S4 on one open page; the identity now keeps its first-ever observation across an absence and the new version starts at the return. Engine test E10b fails on the earlier engine and passes now.
* The scenario generator built the "complete" Terminal_40 scan from the last dated partial list only, so nine strategies looked absent in S8: a wrong fixture, not an engine defect; a complete scan now lists every strategy of the installation.
* The workbook Info sheet got a label-only row when the generation has no sidecar: removed.
* Text from a saved profile in the new tables and CSVs (expert names, reasons, notes) is guarded against being read as a spreadsheet formula (leading apostrophe); covered by `tools/check_exports.mjs`, together with a check that every CSV row matches the rows shown and carries the six provenance columns.

## 5. What was deliberately NOT changed

Every number computed from closed trades (net, drawdown, coverage, rank), the loaders' trade path, the open-snapshot logic, the By magic pairing, the exports' existing columns. With the switch off the page runs the v161-f code paths (the v161-f functions are kept verbatim where a patch had to branch).
