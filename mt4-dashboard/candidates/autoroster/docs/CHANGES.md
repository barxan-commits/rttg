# What was challenged, what was found, what changed (versus the review package)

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
