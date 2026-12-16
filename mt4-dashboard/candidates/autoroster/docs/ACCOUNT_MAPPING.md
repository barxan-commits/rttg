# Account mapping: what is safe, what was wrong, and the six accounts the sync does not collect

Nothing in this file was applied. It is analysis and a procedure for the owner; no sync script, account map, schedule, terminal or Drive file was changed.

## 1. What the account map does (three jobs from one word)

In the HOME and VPS sync scripts the value on the right of `'<account>' = '<label>'` is used for three different things at once:

1. **the file mask** that picks the collector files out of `MQL4\Files\GPT_REPORTS`: `*_<label>_<account>_Quant*`. The collector writes its own label into every file name (`HOME_Terminal_8_48764299_QuantV204_open_now.csv`), so the label in the account map must be **exactly** the label in those names;
2. **the destination folder** in Drive: `<project root>\<label>`;
3. **the status file** `<label>\_sync_status.txt` (one per label).

The statement and trade filters (`Statement_<account>.csv`, `Trades_<account>_*.csv`, the terminal id / exporter status files) name only the account.

## 2. The earlier advice was wrong and is withdrawn ("Option B")

v162-a proposed new labels with the account appended (`'48764299' = 'Terminal_8--48764299'`). That label is a different string from the one the collector writes, so the mask becomes `*_Terminal_8--48764299_48764299_Quant*` and **selects nothing**, while the sync still reports a normal run. Tested on fixtures that carry the real file-name pattern (`sync/Test-LabelGuard.ps1`): the three replacement logins match 6, 7 and 8 files with the collector's label and **0 files** with the appended label, for both the HOME v3.6 and the VPS v3.7 script text. The label is not a free naming choice.

**Rule:** the label in the account map is the label in the collector's file names. Do not add an account number, a suffix or a new name to it.

## 3. What is safe (nothing below is applied)

**Option A, a new login on the existing label (the convention used for Terminal_6 on 2026-09-16).** Replace the old line, keep the label:
```
'48764299' = 'Terminal_8'      # replaces '48745453' = 'Terminal_8'   (silent since 2026-10-31)
'48764300' = 'Terminal_18'     # replaces '48750176' = 'Terminal_18'  (silent since 2026-10-31)
'48762327' = 'Terminal_2'      # replaces '48733632' = 'Terminal_2'   (VPS; silent since 2026-10-18)
'48755851' = 'Terminal_9'      # replaces '48740502' = 'Terminal_9'   (VPS; silent since 2026-09-12)
```
Files carry the account number in their names, so the old account's files in Drive are never overwritten and its history stays in the dashboard under its own account. The old account stops reporting a failure because it is no longer in the map; the dashboard keeps its history and its age.

**Keeping the old line next to the new one** is also file-safe (the names differ) but the two lines write the same `_sync_status.txt`, so the last writer wins and the old line reports SOURCE NOT DISCOVERED on every run. The patched sync script now says "LABEL MISMATCH - NO FILES COPIED" when an account's collector files exist but the label selects none of them; and the dashboard (patch a07) keeps one health record per (label, account) so the two accounts are never folded into one (the account that reported last holds the plain label, the other shows as `<label> (<account>)`). Remove the old line once the old account is retired.

**New labels for terminals that do not have one yet** (for example the VPS `M15_Terminal` installation, account 48765742): set the label in the collector EA first (its terminal-label input), let the collector write files, read the label from the file names, then add the line with that exact label.

## 4. The six accounts

| Account | PC | Label the collector must already be writing (read it from the file names; not guessed) | Evidence in Drive | Research roster of 2026-12-06 | Needs |
|---|---|---|---|---|---|
| 48764299 | HOME | `Terminal_8` (research roster `HOME_Terminal_8`, 20 masters) | nothing | 20 masters | owner adds the line (Option A) |
| 48764300 | HOME | `Terminal_18` (`HOME_Terminal_18`, 20 masters + 6 faders) | nothing | 26 entries | owner adds the line (Option A) |
| 48745285 | HOME | `Terminal_16` (`HOME_Terminal_16`, 1 fader) | `gold hunter\Terminal_16\Reports\HOME_Terminal_16_48745285_QuantV205_DetailedStatementLive.csv` (1,332 closed tickets, 2026-09-14 to 2026-10-02); two terminal configuration backups (`Terminal_16_48745285`, `hunter2_48745285`: charts, presets, libraries, no trades) | 1 fader | see `RECOVERY.md` |
| 48762327 | VPS | the label of the VPS `Terminal_2` installation (to be read from the files of 2026-11-25) | a 55.7 MB archive `5_48762327.zip` (2026-11-30), not opened: the connector returns a file as one in-line block, which cannot be read here | none | owner: contents of the archive, or the collector files on the VPS |
| 48755851 | VPS | the label of the VPS `Terminal_9` installation (files of 2026-10-28) | nothing | none | owner |
| 48765742 | VPS | the label of the VPS `M15_Terminal` installation (files of 2026-12-10) | nothing | none | owner |

* **No trade of these six accounts is in the dashboard**, and none is invented. Until an account is mapped, collected and built, nothing about it can be ranked. 47 research-roster entries (20 + 26 + 1) sit on the three HOME accounts.
* The dashboard lists the six accounts as UNMAPPED (Health and the exceptions export) and now also lists a mapped account whose collector files exist but whose label selects none (LABEL MISMATCH), a closed ticket that reappears in the open inventory and an account with no open snapshot in a generation, each by name.

## 5. Owner decisions

1. Option A for each of the four replacement logins (and whether the four silent old accounts are retired).
2. Whether 48745285, 48762327, 48755851 and 48765742 are wanted in the dashboard at all.
3. The VPS labels, read from the VPS file names. **The VPS script copy available here failed one required anchor in the earlier check and is older than the VPS status reports: keep the VPS roster hook disabled until the deployed VPS script's SHA-256 and anchors have been checked on the VPS** (`Patch-SyncScript.ps1 -Source <deployed VPS script> -SyncProfile VPS -ExpectSha256 <hash> -Check -ReportPath <file>`).

## 6. How to check the result after a change (read-only)

* the sync's own status for the account says `STATUS: OK`, with `Files copied/verified` greater than zero; `STATUS: LABEL MISMATCH - NO FILES COPIED` means the label does not match the file names;
* in the dashboard Health tab the account is no longer listed as UNMAPPED and its terminal shows a recent snapshot;
* `sync/Test-LabelGuard.ps1` (46 cases) proves the masks, the guard and the patcher on fixtures.
