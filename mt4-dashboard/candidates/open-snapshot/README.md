# Open-position builder correction (staged, private staging only)

Nothing here is deployed. The production builder (`mt4-dashboard/Build-DashboardData.ps1`, SHA-256 `a5d357c75d350dda4b80cb4b61667fb566d4c4457bda92a1b2795503f319d728`) is **not changed**; `Build-DashboardData.staged.ps1` is a copy for review and testing.

| file | SHA-256 |
|---|---|
| `Open-snapshot.patch` (the owner's three hunks) | `15a43a2cb5940bec1c9f4ad056853e71f5bb2e0e5fce781a5a717df620586486` |
| `Build-DashboardData.staged.ps1` (the owner's staged builder) | `d7e33ec0498149e18b325e03447d4e163ff3bb03e6966c5d60648151805a2afb` |
| `Test-OpenSnapshot.ps1` (the owner's 26 checks, unchanged) | `ebfc64a35aa48504ea1925e8ca459a2c4a92b7af7fab87707b929ba30befbc46` |

Applying `Open-snapshot.patch` to the production builder reproduces the staged builder byte for byte (checked here with `patch` on a copy of the repository file: `d7e33ec0…`).

## What the correction does (from the handoff)

The old `BuildOpen` chose, per account, among the open files that contain **at least one data row** and ignored the `#END` trailer. A later valid report that says "no open positions" (zero rows plus a dated trailer) could therefore never clear an older file. `SelectOpen` (new, runs before the first output is written) reads one complete snapshot at a time, validates it (header, account, unique tickets, row count, trailer run and written time), lets a valid dated empty snapshot take part, and takes the latest written time per account. A snapshot that cannot be validated, two newest snapshots that disagree at the same time, no snapshot at all, or only evidence copies stop the build **before anything is published**. Only files directly under `Reports` or `GPT_REPORTS` take part; every other path is logged and skipped.

## What was verified here (Linux, PowerShell 7.4.6, not Windows PowerShell 5.1)

1. **The owner's 26 checks**, `Test-OpenSnapshot.ps1` unchanged: 26 of 26 PASS under PowerShell 7.4.6 (`results/Test-OpenSnapshot.pwsh7.log`). The owner's own run on Windows PowerShell 5.1.26100.9818 is in the handoff and was **not repeated** (not available here).
2. **Old builder against staged builder on identical frozen inputs, separate directories, separate processes** (`tools/run_differential.py`, `tools/Run-Builder.ps1`, `tools/make_frozen_inputs.py`; result `results/DIFFERENTIAL.md`, 36 checks, all PASS). The C# of each builder script is compiled unchanged and run on the same tree. The tree is built from the 2026-12-15T21:02:05Z generation: every open row is a row of that generation's own `open_now.csv.gz`, every closed trade a published trade of six accounts (14 statement files, 59,486 closed trades); the only synthetic lines are the valid dated zero-row reports of the handoff and the `#END` trailers.
   * D1 the two scripts differ in exactly the three hunks of the patch; no changed line is in the closed-trade code; `BuildTrades` is byte-identical text.
   * D2 closed trades: the published trade files of the two builders are **byte-identical** (13 files, 59,486 trades) and carry exactly the account + ticket + close time + net of the generation's published files.
   * D3 open positions: the **old** builder on the frozen tree reproduces the published `open_now.csv.gz` ticket for ticket (7,966 rows, 55 accounts), so the frozen tree is faithful. The **staged** builder differs on exactly four accounts and nowhere else: T9 48740502 405 → 0 and T2 48733632 16 → 0 (later valid zero-row reports, written 2026.09.11 23:54:59 and 2026.10.18 15:29:50), 48743741 1 → absent and 48738775 261 → absent (only copies outside `Reports` / `GPT_REPORTS`: no authoritative report). 421 + 262 = 683 fewer rows (7,966 → 7,283); the other 51 accounts keep their exact ticket sets.
   * D4 the staged selection equals an independent per-account rule; reversing the input order gives a byte-identical file; the log names the selected file, account, written time and row count of every selection (53) and the two excluded evidence copies.
   * D5 nine invalid inputs (trailer count wrong, trailer names another account, duplicate ticket, data after `#END`, two newest snapshots with different rows at the same time, truncated modern file, unrecognised name inside `Reports`, no open files, evidence folders only): the staged builder **stops before writing**, and the previously published files stay byte-identical (rollback); one benign input (an undated empty legacy file next to real rows) does not clear them. The old builder publishes in every one of these cases (for example 0 rows when no open file exists, 262 evidence rows when only evidence copies exist). The table is in `results/DIFFERENTIAL.md`.
3. **What the page does with the staged output** (the same generation with the staged `open_now.csv.gz` instead of the published one; `results/page_open_states_*.json`): T9 and T2 become "zero positions, known flat as of their report, stale"; 48738775 becomes **unknown**; 48743741 has no row and no other evidence and leaves the account list; every other account keeps its state and its positions. The page already dropped 724 ghost rows (open rows whose ticket is a closed trade), which is why 7,966 raw rows are 7,242 positions on screen.

## Not run (exact list)

* `Test-OpenSnapshot.ps1` under **Windows PowerShell 5.1** (the owner's run is the only 5.1 evidence).
* `Smoke-OpenSnapshot.ps1` (reads the build PC's local mirrors; read-only, but those paths exist only on that PC).
* A **full staging build** on a frozen copy of the raw source folders of the build PC, and the deployment. The differential above covers the open selection and the closed-trade code on frozen inputs, not the whole script.

## Rollout and rollback (owner's steps; none was done)

1. Check the deployed builder hash against `a5d357c7…`. If it differs, port only the three hunks of `Open-snapshot.patch`.
2. Run a separate staging build on a frozen source copy, read the `open selected account=…` log lines for T2, T9, T30, T40, T41, T43, compare every account's ticket set with its selected snapshot and check that closed-ticket counts and cash equal an unmodified staging build on the same inputs.
3. Keep the prior builder and the last complete data generation. The staged builder stops before publishing when a snapshot is invalid, so a failed run leaves the last published generation as it was; the dashboard keeps showing its last verified generation with a warning when a refresh fails. To roll back: put the prior builder back and run it once.
4. A fleet completeness check (a missing newer file or unsynchronised clocks can still leave an old snapshot as the best available) is a separate follow-up of the builder; the page already marks a snapshot more than 24 trading hours behind as stale and hides its figures.
