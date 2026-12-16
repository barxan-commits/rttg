# Installation for FUTURE approval - AutoRoster (private staging candidate v162-a)

**Nothing described here has been done.** No terminal, sync script, scheduled task, Drive folder, offline copy or production page was touched. Every step below needs the owner's explicit approval of that step.
Every step is additive and has its own undo (section 7). The order matters: the page and the build can be installed without any terminal being read, and nothing reads a terminal until the last step.

## 1. What ships and what each part does

| Part | Files (see `HASHES.md`) | Installed on | Effect | Switch that turns it off |
|---|---|---|---|---|
| Dashboard page | `index.html` build `v162-a` (v161-f + patches a01-a04, a09) | the Claude artifact (private staging first) | "Saved profile" view, cards and exports show new / changed strategies; sync health reads reports by time | Files tab: Automatic roster switch **off** = exactly v161-f (page, roster, sync reading); or republish the v161-f bytes |
| Build sidecar | `builder/Roster-Sidecar.ps1`, `builder/Build-DashboardData.autoroster.ps1` | the build PC (VPS, next to the builder) | validates and republishes the sanitized snapshots as `roster_<sha256>.json` + `mt4dash_roster_index.json`, pins them in the manifest (`roster` block) | delete `ROSTER_SIDECAR_ON.txt` (and do not pass `-RosterSidecar`) |
| Exporter | `producer/Export-SavedRoster.ps1` (v1.3) | HOME and VPS, next to the sync script | reads the SAVED profile of enrolled installations (read-only), keeps its cache and key local | `ROSTER_HOOK_OFF.txt` or `$RosterHookEnabled = $false` |
| Sync hook | `sync/Roster-SyncHook.ps1` + the patched sync script (`sync/Patch-SyncScript.ps1`) | HOME and VPS | publishes sanitized snapshots under `<terminal>\Roster\`, a receipt, a UTC status line; adds UTC lines to the existing status files | same |
| Enrolment | `ROSTER_ENROLLED.txt` (one per PC) and one next to the builder | HOME, VPS, build PC | the explicit list of installations that are read; nothing is enrolled because it appears | edit or delete the file |
| Dated backlog | the private package of 31 staged snapshots (December 15 evidence and the December 16 dry run) | the Drive project folders (`<terminal>\Roster\`) | shows the new strategies and review lines before the first real scan; superseded prospectively by the first complete scan | delete those files |
| Controller maps (optional) | `ROSTER_CONTROLLER_MAPS.txt` | next to the exporter | releases the held controller expansions after the owner's review | delete the file |

What a page WITHOUT this patch does with the new files: nothing. It filters Drive files by name; `roster_*.json`, `mt4dash_roster_index.json` and the new keys of the manifest are ignored. **Tested for v161-f** (v161-f on the newly frozen generation with the roster files gives the same Feed, Roster cards and Compare as on the same generation without them; only the workbook's Drive-listing count and the age text differ). **The live page (v158, candidate d) was not run against a generation that carries the files**: its loader uses the same name filter, but confirm it on a private copy of that page before Step B puts roster files into the shared Drive folder.

## 2. Read-only checks BEFORE anything is installed

1. **The deployed sync scripts are not the repository copies.** The VPS runs `v3.7.1 NATIVE344`; the HOME script maps about 36 terminals, the repository copy 20. Do not replace a deployed script with a repository copy. Hash the deployed files and run the patcher in check mode (writes nothing):
   ```powershell
   Get-FileHash <deployed HOME script> -Algorithm SHA256       # repository original: 52bcbc9c6ff36cd29574915a018834ed4dbe95df4a49d1e6547bb939388cc360 (HOME v3.6)
   Get-FileHash <deployed VPS script>  -Algorithm SHA256       # repository original: 63fefdc85bc7f9438664bb25afea1dff2643736198be16651535069cd1d332be (VPS v3.7)
   .\Patch-SyncScript.ps1 -Source <deployed HOME script> -SyncProfile HOME -Check
   .\Patch-SyncScript.ps1 -Source <deployed VPS script>  -SyncProfile VPS  -Check
   ```
   Exit code 0: every edit would apply. 2: some optional UTC edit would not (the dashboard then labels that PC's clock "no UTC offset", which is correct, just less precise). 3: a required anchor is missing: send the deployed script for a matching patch; do not insert by hand.
2. **Windows PowerShell 5.1.** The test suites were run on PowerShell 7.4.6 on Linux only. On each PC run the three suites; each touches only its own scratch folder:
   ```powershell
   powershell.exe -NoProfile -File producer\Test-SavedRoster.ps1      # expect only PASS lines
   powershell.exe -NoProfile -File sync\Test-SyncHook.ps1             # H1..H19
   powershell.exe -NoProfile -File builder\Test-RosterSidecar.ps1     # S0..S10
   ```
3. **The exporter's prerequisites on each enrolled terminal**: a collector status file `MQL4\Files\GPT_REPORTS\*collector_status.txt` that names `Terminal:`, `Account:` and `Server:` and was written within the last hours; `profiles\lastprofile.ini`; the saved `.chr` files of that profile. The collector status carries **no live/demo flag**, so the exporter cannot refuse a live account by itself: **the explicit enrolment list is the only guard. Enrol demo installations only.**
4. Back up what you will change with the owner's existing backup scripts (`Backup-ActiveTerminals.ps1`), and copy the deployed sync scripts and the builder to a dated folder.

## 3. Installation order (each step has a check and an undo)

**Step A - the page (private first).** Publish `index.html` (build label `v162-a`) as a new version of the private staging artifact; keep the v161-f bytes (SHA-256 `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359`) for rollback.
*Check:* Files tab shows "Automatic roster (private staging)" with the switch **on** and "This generation has no roster sidecar yet"; every view equals v161-f; the Health tab now lists all failing terminals (4 for the December 15 generation). *Undo:* switch off, or republish v161-f.

**Step B - the build sidecar (VPS).** Copy `Roster-Sidecar.ps1` next to the builder and run the patched builder copy once (it is the staged builder plus 15 additive lines):
```powershell
# ROSTER_ENROLLED.txt next to the builder (format in section 4); then
.\Build-DashboardData.autoroster.ps1 -RosterSidecar        # or create an empty ROSTER_SIDECAR_ON.txt next to it to make it permanent
```
*Check:* the manifest has a `roster` block (`index`, `indexSha256`, `files`, `streams`, ...); `mt4dash_roster_index.json` exists next to it; **the manifest is still written last**; a build with no roster files writes `files: 0` and the page says "waiting for the first scan". An error in the sidecar never stops the trade build: the block then carries an `error` text.
*Undo:* delete `ROSTER_SIDECAR_ON.txt`; the roster files stay in the folder and are ignored.

**Step C - the dated backlog (31 files, private package).** Copy `<terminal>\Roster\*.snapshot.json` from the package into the same relative folders of the Drive project (the sync's logical terminal folders), or place them in the hook's stage folder so that the hook publishes them with read-back verification. They are immutable files; they never overwrite anything.
*Check:* after the next build the page shows 23 of 30 installations read (seven installations have no evidence yet), 93 new strategies, 33 changed sets, 55 review lines in 16 groups, 70 held IDs listed in `held_ids.csv`. *Undo:* delete those files (the next build no longer lists them).

**Step D - the exporter and the hook, one terminal first (HOME).**
1. Copy `Export-SavedRoster.ps1` and `Roster-SyncHook.ps1` into the folder of the HOME sync script (never into a synced folder).
2. Produce the patched copy `HOME-SyncToDrive_...autoroster.ps1` with the patcher (`-Output`), compare it with the original (`fc /b` or a diff: only added lines), keep the original.
3. Create `ROSTER_ENROLLED.txt` with **one** line, for example `HOME | 48765100 | Terminal_36 | ForexTimeFXTM-ECN-demo | HOME`.
4. Set `$RosterHookEnabled = $true` in the patched copy and let the existing scheduled task run it (do not add a task, do not change an interval).
*Check:* `<project>\_roster_status_HOME.txt` says `scan=changed` then `scan=unchanged` with UTC times; `Terminal_36\Roster\` holds one snapshot and `roster_receipt.json`; the local stage folder (`%LOCALAPPDATA%\MT4DashRoster\...`) holds the cache and key and is **not** synced; the second run parses **zero** charts (unchanged terminals are not re-parsed; a full check runs daily).
*Undo:* `ROSTER_HOOK_OFF.txt` next to the script (immediate), or `$RosterHookEnabled = $false`.

**Step E - widen.** Add the other enrolled installations, then repeat Step D on the VPS. Compare the first complete scan of each terminal with the backlog: the page's Detachments list must be empty (an installation whose first complete scan omits a backlog strategy shows "detachment pending", never "detached", until a second scan agrees).

**Step F - controller maps (optional, after review).** Copy `ROSTER_CONTROLLER_MAPS.proposed.txt` to `ROSTER_CONTROLLER_MAPS.txt` next to the exporter and remove the leading `# ` only from lines you have confirmed. Held IDs appear on the next scan; a replaced binary is held again.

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
| Page, Files tab | Automatic roster on/off (`localStorage` key `mt4dash-autoroster`) | off = the embedded research roster, the v161-f loaders and the v161-f sync reading, nothing else; the source is read again when it is flipped |
| Builder | `-RosterSidecar` / `ROSTER_SIDECAR_ON.txt` | no sidecar, no `roster` block: output identical to the staged builder |
| Sync script | `$RosterHookEnabled` (default `$false`) | the patched script writes only its UTC lines |
| Sync PC | `ROSTER_HOOK_OFF.txt` next to the script | the hook returns at once |
| Exporter | not enrolled = not read | |

## 6. Acceptance checks after Steps A-E (the exact list)

1. Page with the switch on and off on the same generation: identical closed trades, digest, fee-inclusive net, unique tickets; the Faders table, Roster, Compare, By magic, CSV and Excel differ only by the explained new rows (TESTS.md has the expected differences).
2. A strategy attached on an enrolled terminal appears on the **Saved profile** screen after the next successful sync + build + refresh, with zero closed trades, and in Roster / Faders / Excel as `configured · saved profile (added by the automatic roster)`.
3. Change a source list on one terminal: the earlier version stays on the Version history screen; the card shows the new list.
4. Remove a strategy from a chart: one scan shows "detachment pending", a second scan "detached"; nothing is deleted.
5. Stop the scanner on one terminal: only that installation goes "held" / "waiting", with its terminal, the failure and the age of its last good scan; the rest of the fleet keeps updating.
6. A roster-only update never changes the age of closed trades, open positions or the sync (Files tab).
7. Health tab: every explicit sync failure is listed with its own PC's last report; no PC is called behind on two local clocks.
8. Machine-readable state after each build (optional, offline): copy `mt4dash_roster_index.json` and the `roster_<sha256>.json` files of the Drive project folder to a scratch folder and run `node tools/roster_keys.mjs engine/roster_engine.js <folder> <UTC read time> keys.json`. The file lists the **accepted**, **changed**, **held**, **missing** and **retired** identity keys (broker server, account, role, magic) with their terminal, versions and dates, so that two builds can be compared by a script. It carries account and magic numbers: keep it private.
9. Without the Drive connector the page still reads the roster: **Choose folder** on a folder of real files (not symbolic links) that holds the generation and the `roster_*.json` files gives the same saved-profile result (labelled as a manual import, not pinned by a manifest).

## 7. Rollback

| To undo | Do |
|---|---|
| the page | Files tab switch **off**, or publish the v161-f bytes (the previous artifact version stays available) |
| the build sidecar | delete `ROSTER_SIDECAR_ON.txt`; run the previous builder |
| the hook | create `ROSTER_HOOK_OFF.txt`; then `$RosterHookEnabled = $false` or restore the original sync script from your dated copy |
| the backlog / any snapshot | delete the files under `<terminal>\Roster\` (the next build no longer lists them) |
| everything | the four lines above; nothing else was changed |

## 8. Not tested here (exact remaining checks)

* **Real viewer**: every page test ran through a stand-in for the Drive connector in a headless browser (replay). Open the private staging link in the real viewer and run the acceptance list above, plus load a staged sidecar by hand through **Files > Automatic roster > Load a staged sidecar from files…** (index + roster files, read in memory only, labelled "not pinned (test files)"; a forced re-read restores the generation's own state).
* **VPS / HOME / MT4**: no terminal was read, no sync or build ran on the owner's machines. The exporter, hook and sidecar ran only on synthetic profiles.
* **Windows PowerShell 5.1**: section 2.2.
* **Real saved profiles**: the first scan of each terminal must reproduce the backlog identities (Step E).
