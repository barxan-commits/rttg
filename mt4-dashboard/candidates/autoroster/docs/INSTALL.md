# Installation for FUTURE approval - AutoRoster (private staging candidate v162-b)

**Nothing described here has been done.** No terminal, sync script, scheduled task, Drive folder, offline copy or production page was touched. Every step below needs the owner's explicit approval of that step.
Every step is additive and has its own undo (section 7). The order matters: the page and the build can be installed without any terminal being read, and nothing reads a terminal until Step D.
**Work that only the owner can do** (own PC, VPS, broker history, approvals) is marked **[OWNER]**; everything else was done and tested here (`TESTS.md`).

## 1. What ships and what each part does

| Part | Files (SHA-256 in `HASHES.md`) | Installed on | Effect | Switch that turns it off |
|---|---|---|---|---|
| Dashboard page | `index.html`, build `v162-b` (v161-f + patches a01-a07, a09; rebuilt byte for byte by `patches/build_autoroster.sh`) | the Claude artifact (private staging first) | "Saved profile" view, cards and exports show new / changed strategies; sync health reads reports by time and per (terminal, account); open-positions evidence per account | Files tab: Automatic roster **off** = the research roster and the v161-f loaders at once, on every load path; "Sync health: v161-f reading" is a second, separate switch |
| Build sidecar | `builder/Roster-Sidecar.ps1`, `builder/Build-DashboardData.autoroster.ps1` (staged builder `d7e33ec0...` + 34 added lines and two extended lines; `builder/make_builder.py` reproduces it) | the build PC (VPS, next to the builder) | validates and republishes the sanitized snapshots as `roster_<sha256>.json` + `mt4dash_roster_index.json`, pins them in the manifest (`roster` block), and records **the open snapshot it selected for every account** (`open` block: file, collector, run id, written time, rows; a flat account has `rows: 0`) | delete `ROSTER_SIDECAR_ON.txt` (and do not pass `-RosterSidecar`): no `roster` and no `open` block, output identical to the staged builder |
| Exporter | `producer/Export-SavedRoster.ps1` (parser 1.3) | HOME and VPS, next to the sync script | reads the SAVED profile of enrolled installations (read-only); local cache, key and raw inputs never leave the PC | `ROSTER_HOOK_OFF.txt` or `$RosterHookEnabled = $false` |
| Sync hook | `sync/Roster-SyncHook.ps1` + the patched sync script (`sync/Patch-SyncScript.ps1`) | HOME and VPS | publishes sanitized snapshots under `<terminal>\Roster\`, a receipt, a UTC status line; adds UTC lines to the existing status files; **adds the label guard** (an account whose collector files exist but whose label selects none is reported as `STATUS: LABEL MISMATCH - NO FILES COPIED` instead of staying silent) | same |
| Enrolment | `ROSTER_ENROLLED.txt` (one per PC) and one next to the builder | HOME, VPS, build PC | the explicit list of installations that are read; nothing is enrolled because it appears | edit or delete the file |
| Dated backlog (optional) | the private package of 31 staged snapshots (December 15 evidence, December 16 dry run) | the Drive project folders (`<terminal>\Roster\`) | shows the new strategies and review lines before the first real scan; superseded prospectively by the first complete scan | delete those files |
| Controller maps (optional) | `ROSTER_CONTROLLER_MAPS.txt` (from `docs/ROSTER_CONTROLLER_MAPS.proposed.txt`) | next to the exporter | releases the held controller expansions after the owner's review | delete the file |
| Role maps (optional) | `ROSTER_ROLE_MAPS.txt` (format in `docs/CLASSIFICATION.md`) | next to the exporter | settles `role_unknown` / `role_conflict` for ONE account + expert + build + symbol + period + magic | delete the file |
| Recovery tools | `tools/validate_recovery.mjs` | any PC with Node | read-only check of a closed-trade statement of ONE account before it is loaded (`docs/RECOVERY.md`) | not installed anywhere |

What a page WITHOUT this patch does with the new files: nothing. It filters Drive files by name; `roster_*.json`, `mt4dash_roster_index.json` and the new manifest blocks (`roster`, `open`) are ignored. **Tested against the exact deployed live page (v158, SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e`, read back from the live artifact, identical to the repository copy `candidates/observed-routes/index.html`) on the newest complete real generation with and without the roster files: see `TESTS.md`.**

## 2. Read-only checks BEFORE anything is installed

1. **The deployed sync scripts are not the repository copies.** The VPS runs `v3.7.1 NATIVE344`; the HOME script maps about 36 terminals, the repository copy 20. Do not replace a deployed script with a repository copy and never replace a scheduled script by a reference to Git. Hash the deployed files, compare with the repository originals, and run the patcher in check mode (writes nothing but an optional report):
   ```powershell
   Get-FileHash <deployed HOME script> -Algorithm SHA256       # repository original: 52bcbc9c6ff36cd29574915a018834ed4dbe95df4a49d1e6547bb939388cc360 (HOME v3.6)
   Get-FileHash <deployed VPS script>  -Algorithm SHA256       # repository original: 63fefdc85bc7f9438664bb25afea1dff2643736198be16651535069cd1d332be (VPS v3.7)
   .\Patch-SyncScript.ps1 -Source <deployed HOME script> -SyncProfile HOME -Check -ReportPath home_anchors.json
   .\Patch-SyncScript.ps1 -Source <deployed VPS script>  -SyncProfile VPS  -Check -ReportPath vps_anchors.json
   ```
   The patcher prints the source SHA-256 and whether it is byte-identical to a repository baseline, lists every anchor with the number of times it was found, and writes the same as JSON. `-ExpectSha256 <hash>` refuses any file that is not the one you hashed. Exit code 0: every edit would apply. 2: some optional edit would not (the UTC lines, or the five edits of the label guard, which are applied together or not at all). 3: a required anchor is missing (or the hash differs from `-ExpectSha256`): nothing is written; send the deployed script for a matching patch, do not insert by hand.
   **[OWNER] The available VPS script copy failed one required anchor in the earlier check and is older than the VPS status reports: keep the VPS roster hook disabled until the deployed VPS script's SHA-256 and every anchor have been checked on the VPS.**
2. **Windows PowerShell 5.1 [OWNER].** The suites ran on PowerShell 7.4.6 on Linux. The test scripts now resolve their default paths inside the script body (a `$PSScriptRoot` parameter default is not evaluated in every way Windows PowerShell 5.1 starts a script) and accept explicit paths, but 5.1 itself was not available here. On each PC run the suites; each touches only its own scratch folder:
   ```powershell
   powershell.exe -NoProfile -File producer\Test-SavedRoster.ps1       # 60 cases, expect only PASS lines
   powershell.exe -NoProfile -File sync\Test-SyncHook.ps1              # H1..H19
   powershell.exe -NoProfile -File sync\Test-LabelGuard.ps1            # 51 cases: label masks on fixtures, the guard, the patcher
   powershell.exe -NoProfile -File builder\Test-RosterSidecar.ps1      # S0..S10
   powershell.exe -NoProfile -File builder\Test-OpenRecords.ps1        # 9 cases: the open-snapshot records of the builder
   ```
   Or everything at once (also runs the audit's cache cases with their five expected values and, when Node.js is installed, the engine, audit-engine, recovery, pipeline and page-syntax suites; one table, exit code 0 = all passed, logs in `results\windows\`):
   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Run-AllTests.ps1
   ```
   Send the table and `$PSVersionTable` back: that is the one open Windows PowerShell 5.1 result.
3. **The exporter's prerequisites on each enrolled terminal**: a collector status file `MQL4\Files\GPT_REPORTS\*collector_status.txt` that names `Terminal:`, `Account:` and `Server:` and was written within the last hours; `profiles\lastprofile.ini`; the saved `.chr` files of that profile. The collector status carries **no live/demo flag**, so the exporter cannot refuse a live account by itself: **the explicit enrolment list is the only guard. Enrol demo installations only.**
4. **The deployed builder.** The patched builder is the staged builder `d7e33ec0498149e1...` plus the lines described in section 1. Hash the deployed builder: if it is that file, the shipped `Build-DashboardData.autoroster.ps1` (SHA-256 in `HASHES.md`) is the patched copy; if not, generate the copy from the deployed one with `python3 builder/make_builder.py <deployed builder> <output> ` (it stops when its anchors do not match) and compare the two with a diff. Never overwrite the deployed builder.
5. Back up what you will change with the owner's existing backup scripts (`Backup-ActiveTerminals.ps1`), and copy the deployed sync scripts and the builder to a dated folder.

## 3. Installation order (each step has a check and an undo)

**Step A - the page (private first).** Publish `index.html` (build label `v162-b`) as a new version of the private staging artifact; keep the v161-f bytes (SHA-256 `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359`) and the exact live page bytes (v158, SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e`) for rollback. Read the published file back and compare its SHA-256 with `HASHES.md` (the claude.ai host adds a 349-byte prefix and a 15-byte suffix around the page; strip them before hashing).
*Check:* Files tab shows "Automatic roster (private staging)" with the switch **on** and "This generation has no roster sidecar yet"; every view equals v161-f; the Health tab lists every failing terminal. *Undo:* switch off, or republish the previous bytes.

**Step B - the build sidecar (VPS).** Copy `Roster-Sidecar.ps1` next to the builder and run the patched builder copy once:
```powershell
# ROSTER_ENROLLED.txt next to the builder (format in section 4); then
.\Build-DashboardData.autoroster.ps1 -RosterSidecar        # or create an empty ROSTER_SIDECAR_ON.txt next to it to make it permanent
```
*Check:* the manifest has a `roster` block (`index`, `indexSha256`, `files`, `streams`, ...) and an `open` block (`schema mt4.open.selection.v1`, one record per account, `flat` count); `mt4dash_roster_index.json` exists next to it; **the manifest is still written last**; a build with no roster files writes `files: 0` and the page says "waiting for the first scan". An error in the sidecar never stops the trade build: the block then carries an `error` text. The page's Open positions tab shows the per-account evidence (positions / flat / all closed / zero observed / missing / stale).
*Undo:* delete `ROSTER_SIDECAR_ON.txt`; the roster files stay in the folder and are ignored.

**Step C - the dated backlog (31 files, private package, optional).** Copy `<terminal>\Roster\*.snapshot.json` from the package into the same relative folders of the Drive project, or place them in the hook's stage folder so that the hook publishes them with read-back verification. They are immutable files; they never overwrite anything.
*Check:* after the next build the page shows 23 of 30 installations read (seven have no evidence yet), 93 new strategies, 46 changed sets (the 33 the dated evidence lists plus 13 resolved by their explicit method), 29 review lines, 70 held IDs listed in `held_ids.csv`. *Undo:* delete those files.

**Step D - the exporter and the hook, one terminal first (HOME) [OWNER].**
0. *Antivirus first.* On 2026-12-17 Avast (Behavior Shield, `IDP.Generic`) quarantined the live HOME `SyncToDrive.ps1` and blocked its hidden launcher `HOME_SYNC.vbs`. Make sure the live sync runs again (hash against the offline backup, restore, check `_sync_status_HOME.txt`) before anything is added to it, and try the patched copy in a test folder first: a patched script that Avast quarantines must not be put in the live folder.
1. Copy `Export-SavedRoster.ps1` and `Roster-SyncHook.ps1` into the folder of the HOME sync script (never into a synced folder).
2. Produce the patched copy `HOME-SyncToDrive_...autoroster.ps1` with the patcher (`-Output`, `-ExpectSha256`, `-ReportPath`), compare it with the original (`fc /b` or a diff: only added lines), keep the original.
3. Create `ROSTER_ENROLLED.txt` with **one** line, for example `HOME | 48765100 | Terminal_36 | ForexTimeFXTM-ECN-demo | HOME`.
4. Set `$RosterHookEnabled = $true` in the patched copy and let the existing scheduled task run it (do not add a task, do not change an interval).
*Check:* `<project>\_roster_status_HOME.txt` says `scan=changed` then `scan=unchanged` with UTC times; `Terminal_36\Roster\` holds one snapshot and `roster_receipt.json`; the local stage folder (`%LOCALAPPDATA%\MT4DashRoster\...`) holds the cache and key and is **not** synced; the second run parses **zero** charts (unchanged terminals are not re-parsed; a full check runs daily and re-hashes every compiled program). The patched sync prints no `LABEL MISMATCH` for any mapped account.
*Undo:* `ROSTER_HOOK_OFF.txt` next to the script (immediate), or `$RosterHookEnabled = $false`.

**Step E - widen [OWNER].** Add the other enrolled installations, then repeat Step D on the VPS **only after the deployed VPS script has been hashed and its anchors checked** (section 2.1). Compare the first complete scan of each terminal with the backlog: the page's Detachments list must be empty (an installation whose first complete scan omits a backlog strategy shows "detachment pending", never "detached", until a second scan agrees).

**Step F - controller maps and role maps (optional, after review) [OWNER].** Copy `ROSTER_CONTROLLER_MAPS.proposed.txt` to `ROSTER_CONTROLLER_MAPS.txt` next to the exporter and remove the leading `# ` only from lines you have confirmed (the five reviewed lines expand to 19 / 18 / 1 / 19 / 13 identities, see `CLASSIFICATION.md`). Held IDs appear on the next scan; a replaced binary is held again. Role maps (`ROSTER_ROLE_MAPS.txt`) follow the same rule for one account + expert + build.

**Step G - account mapping [OWNER].** Only after reading `ACCOUNT_MAPPING.md`: the label in the account map must be the label the collector writes into its file names (never the account number appended). The patched sync script reports a label that selects no file.

## 4. Enrolment file

One installation per line, `#` starts a comment, pipes separate fields:
```
PROFILE | account | collector terminal label | broker server | machine alias [| logical terminal folder]
HOME | 48765100 | Terminal_36 | ForexTimeFXTM-ECN-demo | HOME
HOME | 1420829734 | ftmo-test1 | FTMO-Demo2 | HOME
```
* `PROFILE` is `HOME` or `VPS` (the PC that runs the line). The **machine alias is yours and never changes**: it is not the collector's `Machine:` label, which switches between `pc` and `HOME` for the same installations (T43-T46 print `pc`).
* A changed login on the same installation is a **different** line (different account), never an edit of the old one. A login is never inferred from an old folder.
* The logical folder is only needed when the collector's label differs from the sync folder (`Phase4--223` is both).
* The builder reads the same format from its own `ROSTER_ENROLLED.txt`: a snapshot from an installation that is not listed there is counted and ignored, never promoted into the generation; the page enrols exactly the installations the build lists (an enrolled installation without a snapshot shows as "waiting for the first scan").
* `ROSTER_ENROLLED.txt` for the 30 evidence installations is in the private package; the owner decides what is added.

## 5. Switches and kill-switches

| Where | What | Effect |
|---|---|---|
| Page, Files tab | Automatic roster on/off (`localStorage` key `mt4dash-autoroster`) | off = the embedded research roster **at once, on every load path** (Drive, folder, hand-picked files, refresh, cached read); on again re-uses the roster already in memory when it belongs to the generation on screen, otherwise it is read again |
| Page, Files tab | Sync health: v161-f reading (`localStorage` key `mt4dash-synchealth`) | restores only the v161-f reading of the sync reports; independent of the roster switch (the corrected sync health stays when the roster is off) |
| Builder | `-RosterSidecar` / `ROSTER_SIDECAR_ON.txt` | no sidecar, no `roster` / `open` block: output identical to the staged builder |
| Sync script | `$RosterHookEnabled` (default `$false`) | the patched script writes only its UTC lines (and reports a label that selects no file) |
| Sync PC | `ROSTER_HOOK_OFF.txt` next to the script | the hook returns at once |
| Exporter | not enrolled = not read | |

## 6. Acceptance checks after Steps A-E (the exact list)

1. Page with the switch on and off on the same generation: identical closed trades, digest, fee-inclusive net, unique tickets; the Faders table, Roster, Compare, By magic, CSV and Excel differ only by the explained new rows (`TESTS.md` has the expected differences).
2. A strategy attached on an enrolled terminal appears on the **Saved profile** screen after the next successful sync + build + refresh, with zero closed trades, and in Roster / Faders / Excel as `configured · saved profile (added by the automatic roster)`.
3. Change a source list or a setting on one terminal: the earlier version stays on the Version history screen; the card shows the new value; **closed trades keep the source list that applied when they were opened** (the Changed sets screen shows declared / saved / observed / effective dates).
4. Remove a strategy from a chart: one scan shows "detachment pending", a second scan "detached"; nothing is deleted.
5. Stop the scanner on one terminal: only that installation goes "held" / "waiting", with its terminal, the failure and the age of its last good scan; the rest of the fleet keeps updating.
6. A roster-only update never changes the age of closed trades, open positions or the sync (Files tab).
7. Health tab: every explicit sync failure is listed with its own PC's last report; no PC is called behind on two local clocks; two accounts that share a label are two records.
8. Open positions: every account is in exactly one evidence state (positions / flat / all closed / zero observed / build record and file disagree / missing / no evidence) and an age flag (behind 1-24 h, stale over 24 h); a closed ticket that reappears in the open inventory is excluded and listed in the exceptions export.
9. Machine-readable state after each build (optional, offline): copy `mt4dash_roster_index.json` and the `roster_<sha256>.json` files to a scratch folder and run `node tools/roster_keys.mjs engine/roster_engine.js <folder> <UTC read time> keys.json` (accepted / changed / held / missing / retired identity keys).
10. Without the Drive connector the page still reads the roster: **Choose folder** on a folder of real files that holds the generation and the `roster_*.json` files gives the same saved-profile result (labelled as a manual import, not pinned by a manifest).

## 7. Rollback (exact; every item was tested, see `TESTS.md` section 9)

| To undo | Do | Verify |
|---|---|---|
| the page (private staging) | publish the previous bytes (v161-f `44073d82...` or the v162-a artifact version `1797445517-6783`) as a new version of the staging artifact; or switch the roster **off** | read the artifact back; SHA-256 of the page between the host's 349-byte prefix and 15-byte suffix equals the bytes you published |
| the page (production) | nothing was changed there; the live page is the v158 bytes `fc8a864d...`, which the candidate leaves untouched | `Artifact read` of the live artifact, strip the host wrapper, hash |
| the build sidecar | delete `ROSTER_SIDECAR_ON.txt`; run the previous builder | the next manifest has no `roster` / `open` block |
| the hook | create `ROSTER_HOOK_OFF.txt`; then `$RosterHookEnabled = $false` or restore the original sync script from your dated copy | the next `_sync_status_*.txt` has no roster line |
| the backlog / any snapshot | delete the files under `<terminal>\Roster\` (the next build no longer lists them) | the page says "waiting for the first scan" |
| a bad roster generation | the page keeps the last complete generation when a read fails or is incomplete; a corrupted `roster_<sha256>.json` (name does not equal its own hash) is refused and named | Files tab "Automatic roster: newest read: not accepted (...)" |
| everything | the lines above; nothing else was changed | |

**Local-only, reproducible rollback of the page:** keep the previous page file next to its hash (`Get-FileHash page.html -Algorithm SHA256 > page.sha256`), open the previous file with "Open files" and a copy of the generation folder: the live v158 page opens a generation that carries the roster files exactly as without them (the files are ignored by name; `TESTS.md` section 9 has the measured equality).

## 8. Not tested here (exact remaining checks) [OWNER]

* **Real viewer**: every page test ran through a stand-in for the Drive connector in a headless browser (replay) and the page file was read back from the private staging artifact byte for byte. Open the private staging link in the real viewer and run the acceptance list above, plus the connector consent path.
* **VPS / HOME / MT4**: no terminal was read, no sync or build ran on the owner's machines. The exporter, hook and sidecar ran only on synthetic profiles and on the frozen evidence.
* **Windows PowerShell 5.1**: section 2.2.
* **Real saved profiles**: the first scan of each terminal must reproduce the backlog identities (Step E).
* **Deployed script hashes and anchors on HOME and VPS**: section 2.1.
