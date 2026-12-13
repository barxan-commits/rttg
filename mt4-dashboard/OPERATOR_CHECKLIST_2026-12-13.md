# Operator checklist · reconcile missing inputs and reduce load time (13 December 2026)

Scope: **private staging and measurement only.** Nothing in this list changes the live dashboard page (build d, artifact version 158), the offline copy, the Drive folders, any account, or any existing export.
Do not share anything new on Drive. Every step says what it changes and how to undo it. Steps for the PCs are for the person who runs them; the dashboard steps use the **private staging** page (candidate e).

| Item | Where | Who | Changes | Undo |
|---|---|---|---|---|
| A. Sync map for account 7013972 | HOME PC | operator | one line in the sync script | restore the saved copy |
| B. Six more unmapped accounts | HOME PC, VPS | operator | same | same |
| C. Bounded history sweep test | the PC of each collector | EA owner | a test build of the collector (not described here) | keep the old EA |
| D. Broker history for the remaining 835 | broker terminals | operator | nothing (exports only) | – |
| E. Check candidate e (private page) | browser | operator | nothing | – |
| F. Real-connector load benchmark | browser | operator | nothing | – |
| G. Builder measurement run | VPS | operator | nothing in Drive (local folder only) | delete the local folder |

---

## A. HOME PC: account 7013972 is not collected (the finding behind 468 + 180 absent closes)

What the published data says (generation 2026-12-13T09:02:02Z and 09:22:02Z): the HOME sync lists `7013972` as **UNMAPPED** (terminal data folder hash `6FF70E42F4694C2A31FC5D3B76804616`, `C:\Users\mic\AppData\Roaming\MetaQuotes\Terminal\6FF70E42…`),
and `Terminal_fusion` is listed with expected account `7010264` and status **SOURCE NOT DISCOVERED**. There is no file of account 7013972 anywhere in the `_DASHBOARD` folder, so none of its closes can be in the dashboard.
(`equity_7010264.csv.gz` was last written on 2026-12-01.) Keep the profile as it is (Default profile, most recently saved): only the sync map needs the account.

1. Find the script the schedule really runs (do not assume):
   `schtasks /Query /TN "MT4 HOME sync to Drive" /V /FO LIST | findstr /i "Task To Run"` → it names `HOME_SYNC.vbs`; the script is the `HOME-SyncToDrive_v36.ps1` **in the same folder** as that file.
2. Record which script that is: `Get-FileHash -Algorithm SHA256 '<that folder>\HOME-SyncToDrive_v36.ps1'` and compare:
   | copy | bytes | SHA-256 |
   |---|---|---|
   | Drive `HOME-SyncToDrive_v36.ps1` (created 2026-10-21) | 24,069 | `ed97ee10e1e3442c0396ef6a57abdb422f68a4499e52e3098cd1fa036ab1df7c` |
   | repository copy `mt4-dashboard/tools/HOME-SyncToDrive_v36.ps1` | 24,595 | `52bcbc9c6ff36cd29574915a018834ed4dbe95df4a49d1e6547bb939388cc360` |
   The copy on the PC may be neither: then use the file on the PC and note its hash in your report. Make a backup copy of it first (`Copy-Item … …\HOME-SyncToDrive_v36.ps1.before_7013972`).
3. Find the label the collector uses for 7013972: in `C:\Users\mic\AppData\Roaming\MetaQuotes\Terminal\6FF70E42F4694C2A31FC5D3B76804616\MQL4\Files\GPT_REPORTS` look at the collector files of that account:
   `HOME_<label>_7013972_Quant…_collector_status.txt`. The `<label>` between `HOME_` and `_7013972` is the **logical terminal name** the map must use (the script matches `*_<logical>_<account>_Quant*`).
4. Edit `$AccountMap` (an ordered hashtable, one `'<account>' = '<logical terminal>'` line per account). Add exactly one line with the label from step 3, for example (label shown is a placeholder):
   `'7013972' = 'Terminal_fusion'`
   Decide what happens to `'7010264' = 'Terminal_fusion'`: **replace** it only if account 7010264 will not run on that PC again (its history is already published; do not relabel old trades); **keep both** if it may return. While 7010264 stays in the map and is not discovered, the dashboard keeps showing "Terminal_fusion · SOURCE NOT DISCOVERED".
5. Run the sync once by hand (`powershell -NoProfile -ExecutionPolicy Bypass -File '<folder>\HOME-SyncToDrive_v36.ps1'`), then open `_terminal_identity_map_HOME.txt` in Drive: `7013972` must no longer be on an `UNMAPPED` line, and `_sync_status_HOME.txt` must show a recent run.
6. If the account's statement/collector files for the days 2–4 and 7–11 December are not in the collector folder (the sync only copies what exists), export the account history with `HistoryExporter_AUTOID_v2` (attach to one chart once) so that `…_DetailedStatementLive.csv` holds the 648 local closes (180 on 2–4 Dec, 468 on 7–11 Dec; −528.24 net after fees for the 468 per the review brief).
7. After the next VPS build (up to ~30 min) open the private dashboard page → Files → **Source coverage**: "Unmapped sources" must drop by one and the 468 ledger tickets of account 7013972 must change from "absent" to "in the data". If they do not, send the exceptions CSV (E.6) with the run log of the sync.

Undo: copy the backup over the edited script.

## B. Six more unmapped accounts (new in the coverage panel)

The same identity map lists these as UNMAPPED. They are not in the review ledger, so there is no evidence either way whether they trade:
HOME PC (`C:\Users\mic\…`): `48745285`, `48764299`, `48764300` · VPS (`C:\Users\Administrator\…`): `48755851`, `48762327`, `48765742`.
For each: open the terminal, check whether the account trades; if yes, add it to the `$AccountMap` of the script of **that** PC (HOME or VPS: `VPS-SyncToDrive_v3x.ps1`, find the active file the same way as in A.1/A.2) with its collector label; if it is a spare or retired login, leave it and write that down.
Until then the dashboard says "the sync does not collect them, so their trades are NOT in this data" and marks routes of these accounts incomplete.

Also listed in the coverage panel for the latest complete generation (2026-12-13T09:22:02Z, data cutoff: newest closed trade 2026-12-11 23:50:03 server time):
- **Not syncing** (HOME map, status `SOURCE NOT DISCOVERED`): `Terminal_8` expects account `48745453`, `Terminal_18` expects `48750176`, `Terminal_fusion` expects `7010264`. For each: does the terminal still run that account? If it runs another account, change that line of `$AccountMap` (as in A.4); if the terminal is retired, leave it and write that down.
- **Files but no trades**: accounts `48740712` and `48743741` have status, snapshot or open-position files in the folder but no closed trade is loaded: either they never traded, or their statement file is not collected.
- Counted but not marking routes: 23 stale terminals and 42 inactive ones (the Health tab's rules; on a weekend many look stale).

## C. Collector: why short closes are missed, and the bounded history sweep

Evidence from the broker file `P411_confirmed_312.csv` (all 312 verified present at the broker, none in the published exports):
- T30 (account 48761286): 302 closes, **277 lasted ≤ 1 s, 294 ≤ 5 s**, the longest 44 s, median 1 s → polls that look at open positions every few seconds can miss them completely.
- T44 (account 48765667): 10 closes, none ≤ 5 s (median 37 s), all opened 15:30:20 and closed 15:30:57 on 10 Dec → not a poll-speed problem: the collector had a **gap** around 15:30–15:31 (64 of the 510 EA-supported candidates cluster there). Look in the EA log and the Journal of that terminal for 10 Dec 15:25–15:35 (restart, reconnect, chart change, "timer stall").
- T1 (account 48741426): 0 of its 32 journal-only closes (9 Dec ×22, 10 Dec ×10) are in the broker file: still **awaiting history**.

Test plan for the sweep (a collector change is outside this repository; this is what a test build must prove, on a **demo/test terminal first**):
1. Sweep rule: after every collector start, after every reconnect/session gap, and at least every N minutes (suggest N = 15) read the account history for a bounded window (from the newest ticket already written minus an overlap of 30 min, never more than 48 h), write only tickets not yet written (key = account + ticket), and log `swept=<n> added=<n> window=<from..to>`.
2. Tests, each compared with a broker history export of the same window (account + ticket sets must be equal, no duplicates in the output):
   a. restart the terminal while 20 short trades (≤ 1 s) are being opened and closed;
   b. disconnect the network for 20 min while trades close, then reconnect;
   c. a busy period of ≥ 50 closes per minute for 10 minutes;
   d. two restarts within the overlap window (duplicates must not appear).
3. Acceptance: missing = 0, duplicates = 0, and the dashboard coverage panel (E) shows no new absent tickets for the test account after the next build.

## D. The remaining unresolved tickets (counts are exact; nothing is inferred)

Ledger `ticket_layers.csv`: **1,615** tickets on 24 accounts, **all absent** from the latest complete generation (2026-12-13T09:22:02Z; also from 09:02:02Z) and from its archive files.
| Group | Tickets | Status |
|---|---|---|
| Local statement, account 7013972 (not synced) | 468 | absent; fix A (the brief also names 180 more local closes on 2–4 Dec that are not in this ledger: 648 in all) |
| Collector/history candidates | 1,147 | 312 broker-confirmed (staging evidence only), **835 awaiting history** |
| of which confirmed (`P411`) | 312 | T30 account 48761286 ×302 (net +164.74), T44 account 48765667 ×10 (net +8.86; five children −113.20) |
| awaiting history | 835 | table below: ask the broker/terminal for the closed-trade history of these tickets |
| **still unresolved after the broker file** | **1,303** | 835 + 468 |

Awaiting history, by account (journal-only / EA+journal / EA-only):
`48750213` 191 (146/45/0) · `48737170` 165 (165/0/0) · `48735541` 155 (155/0/0) · `48763072` 46 (0/0/46) · `48741426` 32 (32/0/0) · `48757888` 32 (2/29/1) · `48756631` 27 (22/5/0) · `48763186` 25 (0/16/9) · `48765596` 25 (25/0/0) · `48765147` 22 (0/22/0) · `7011221` 19 (19/0/0) · `48755314` 18 (14/3/1) · `48759452` 15 (5/10/0) · `48753031` 14 (11/1/2) · `48753218` 12 (6/4/2) · `48752709` 10 (3/7/0) · `48752374` 9 (4/1/4) · `48758868` 8 (4/4/0) · `48747502` 4 (3/1/0) · `48765294` 4 (4/0/0) · `48763182` 2 (2/0/0).
For each account: export the closed-trade history for the period of its tickets (MT4: Account History → right click → All History → Save as Detailed Report, or `HistoryExporter_AUTOID_v2`), put the CSV in the same column layout as `P411_confirmed_312.csv`, and hand it over. A ticket is only counted as confirmed when a broker line with that account + ticket exists.
The dashboard checks every line (E.4) and shows which are accepted, which are rejected and why.

## E. Check candidate e on the private staging page

Candidate file: `mt4-dashboard/candidates/source-coverage/index.html` · SHA-256 `6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed` · 2,173,335 bytes · label `v159-e (2026-12-13)`. Open the **private staging artifact** `https://claude.ai/artifact/RGjH5kvFpCZqpgf2fPTdck` (version 3, owner-only, not the live page; it reads `MT4_Terminals/_DASHBOARD` through the same Drive grant as before) and wait for the load.
1. **Which build is this?** Files → Data generation, two rows:
   - *Fingerprints* (shown at once, nothing is fetched): SHA-256 of the text of the page's main script and of its roster data, as this page holds them. Expected: main script `699663db3a218264a57541b3eca5599c635f3d409abf07e39e026d602c73eacb` (661,501 bytes), roster data `36559f3517ca6035c20d6cceba1435f3dafe47ac4844e8395d1ddb41899f13da` (1,471,565 bytes). You can compute the same values for any `index.html` with `python3 -I tools/verify/fingerprint_page.py <file>` or `tools/verify/Fingerprint-Page.ps1 <file>`.
   - *Served file* → **Check the served file**: the page re-reads itself from where it is served and shows the SHA-256 of the whole dashboard file; it must equal the hash above. This depends on the host letting the page fetch itself: if it says "could not be confirmed", write down the reason it shows and the whole-text hash it prints; the fingerprints above still identify the build.
2. **Source coverage** (Files tab, below Data generation): for the 09:02:02Z and 09:22:02Z generations it says *Not proven complete*: 7 unmapped sources, 3 terminals not syncing, 2 accounts with files but no trades (23 stale and 42 inactive terminals are counted but do not mark routes), 12 accounts marked incomplete; and *PROOF UNAVAILABLE* until a ledger is loaded.
3. **Load a reference ledger**: `ticket_layers.csv` → expected: 1,615 tickets on 24 accounts, in the data 0, still absent 1,615 (while the figures are those of the generation named above).
4. **Load a broker evidence file**: `P411_confirmed_312.csv` → expected: 312 lines, eligible 312, rejected 0. Evidence is OFF by default. To look at the effect, press *Show the 312 eligible rows in every figure* (the page reads the generation again, ~20 s): T30 +302 closes / +164.74, T44 +10 closes / +8.86, each of the five T44 fader arms −22.64; a red banner says the figures are STAGED and **exports are switched off**. Press the button again to go back: the generation digest must return to the published one. (No ticket outside the file is added: the 835 stay absent.)
5. **Roster**: faders of accounts with a gap show "⚠ Source coverage incomplete: not a verified result"; the *Show* filter has "Incomplete / Complete source coverage".
6. **Exceptions**: Files → Source coverage → **Save the exceptions (CSV)**: one new file per day (`mt4_exceptions_<generation>.csv`): proof unavailable, unmapped and not-syncing sources, ledger tickets absent, staged rejections, conflicts, unassigned copy orders, affected routes. Existing exports are unchanged.
7. **Refresh**: *Refresh from Drive* with nothing new now answers "Checked Drive at …: nothing changed" after a manifest search and a folder listing (no downloads, no rebuild; under a second on the local replay); **Shift+click** reads everything again.

## F. Real-connector load benchmark (what the local replay cannot measure)

The local replay has no Drive round trip. The page now records its own load timings: Files → **Load timings** (phases per load: discovery, listing, download wall and sum, decode, cache lookups, parse, ingest, sort, derive, check, render, stability; files from cache / downloaded / MB / retries; first view and verified view; longest stall and stalls > 0.1 s on Chromium; heap; cache errors). **Save the load timings (CSV)** exports the table.
Procedure, 3 paired runs (use the same browser profile, nothing else heavy running; Chrome Task Manager `Shift+Esc` for the tab's memory):
| Case | How | Record |
|---|---|---|
| cold open | new private window or "Clear site data" for the artifact, open the staging page | total, first/verified view, download wall, from cache = 0 |
| warm reopen | close the tab, open it again | total, from cache = all files |
| unchanged refresh | press *Refresh from Drive* | "checked: nothing changed" row |
| forced re-read | **Shift+click** *Refresh from Drive* | total |
| one changed file | wait for the next VPS build (one trade file changes) and press Refresh | downloaded = changed files, total |
| interrupted sync | start a refresh, switch the network off for 30 s, back on | result must say the last complete generation is kept |
Baseline for build d: the **old private staging build d** (or the live page, read-only use) has no table: time "click → data on screen" with a stopwatch, three times each.
Decision rule for the builder side: if on a warm open the *download wall* is more than half of the total, test fewer, larger immutable files (publish per month instead of per account-month) in a private folder; if the *download sum* is small and *render* dominates, the page is the limit, not Drive.

## G. Builder: measure before changing anything (VPS)

Files: `Build-DashboardData.measure.ps1` (made from the deployed builder 2026-10-21 by exact edits; produces the same outputs; refuses to write into `_DASHBOARD`) and `Compare-DashboardOutputs.ps1`. Both are in `mt4-dashboard/` of the repository. Copy them to a **local** folder on the VPS (not into `_DASHBOARD_BUILD`).
1. Run once (does not touch the schedule; the mutex of the real build still applies, so it waits/skips if a build is running):
   `powershell -NoProfile -ExecutionPolicy Bypass -File C:\Temp\Build-DashboardData.measure.ps1 -ProjectRoot 'I:\My Drive\MT4_Terminals' -MeasureDir C:\Temp\mt4_measure_1 -NoCache`
   (`-NoCache` = the worst case: every file is read). It writes `builder_folders.csv` (seconds per folder, files, matches per kind), `builder_files.csv` (per input file: size, cache hit, ms, rows), `builder_totals.csv` (unique tickets and net per account) and `last_build_measure_<PC>.txt` into `C:\Temp\mt4_measure_1`; the output files go to `C:\Temp\mt4_measure_1\out`.
2. Compare with the published folder (read only): `Compare-DashboardOutputs.ps1 -A 'I:\My Drive\MT4_Terminals\_DASHBOARD' -B C:\Temp\mt4_measure_1\out -Mode NoLoss` → expect `VERDICT: OK`, lost 0, changed 0 (tickets added = what happened since the last production build). Between two measurement runs without new data use `-Mode Identical`.
3. Repeat with the options that change only how files are read: `-ReadBufferKB 1024`, then `-ReadBufferKB 1024 -StageInputs`, each into its own `-MeasureDir`, each compared with the first run in `-Mode Identical` (it must say OK: same files, same content, same tickets, same money). Read `Staging:` and `Cache:` in the run logs.
4. What to look at: `builder_folders.csv` sorted by seconds (the 18 s `Terminal_3/Reports/IND___EXTRA_REPORT_PAD` listing: how many files does it hold and does any match a kind?), `builder_files.csv` sorted by ms (the 38 s `…48738866…` statement: cache hit or miss, size, rows), the `Cache:` line (files reused vs read again), `open` (not cached by the deployed builder: every run reads all open files).
5. **No folder is to be excluded** until at least five measurement runs over two days show the folder never holds a matching file (all match columns 0) **and** a build with the exclusion compared with one without it gives `-Mode Identical` OK. Exclusions are made by name in the scheduled task's `-Exclude` list (it matches names that *start with* the entry).
Facts already established by reading the deployed builder (no run needed): the scan walks every folder once (excluded only: names starting `ARCHIVE`, `_DASHBOARD`, `_MASTER`, `mastergpt`); statement and snapshot files are cached per path + size + last-write time (an active file changes on every run and is read again in full); open-position files are not cached; every output is written only if its bytes changed (stable files are not re-uploaded); the manifest is written last of the outputs, then the daily snapshot zip; nothing is deleted (retired or shrunk files are kept as `archive_<name>`).
Its re-reads of its own outputs are small: the 256 published files are 37.6 MB (33.7 MB of `trades_`/`equity_` are copied to a temp folder before every build, and each output is read once more to decide whether it changed), against statement inputs that are read in full whenever their size or time changed.
Drive's own upload order is not controlled by the builder (the health file was stamped 34 ms **after** the manifest in one build): that is why the page treats a count mismatch as "not complete" and retries.

## H. Stays as it is until the owner decides

Live page = build d (artifact version 158, private). Offline copy = build d (4 pieces in DASH_OFFLINE). The candidate is **not** published there and the offline copy is **not** updated; "update offline" is a separate instruction from the owner.
