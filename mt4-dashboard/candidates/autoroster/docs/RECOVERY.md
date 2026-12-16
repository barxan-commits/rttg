# Recovery of closed trades the dashboard does not hold (T16 / account 48745285) - prepared, not applied

Principle: **a ticket is never invented, never moved to another account and never assigned to a master.** Recovery adds closed trades of ONE account from a file the owner provides; the operational data, the sync, the builder and the live Drive generation are not modified by anything described here.

## 1. What exists, what does not (T16, account 48745285, HOME `Terminal_16`, "hunter2", the Gold Hunter forward campaign)

| Item | Evidence |
|---|---|
| Closed trades in Drive | `gold hunter\Terminal_16\Reports\HOME_Terminal_16_48745285_QuantV205_DetailedStatementLive.csv`, 683,346 bytes, SHA-256 `1b0b45c8c5f4331ed4ef0b9c989e1e325d1c6cd21dc967cc4eebca39ca153898`: **1,332 distinct closed tickets**, one account, no repeated ticket, opened 2026-09-14 13:58:12 to 2026-10-02 16:15:00, closed to 2026-10-02 16:19:45, net sum 62.65, 15 magic numbers (716001-716009, 716011-716015, 718108). An identical snapshot sits under `Terminal_16\analysis_2026-10-02\`. |
| Why the dashboard does not show them | that folder is outside the roots the builder reads (the project root and one extra VPS folder), and the sync has no line for the account. |
| Against the frozen complete generation G5 (186 trade files, 739,824 tickets) | all 1,332 tickets are **new**: 0 identical, 0 conflicting, 0 under another account (`tools/validate_recovery.mjs`). |
| The two tickets the campaign record lists as uncollected (2050263230 and 2050263231, +1.54 each) | **absent from the file**, as the record says. They are not added. |
| The terminal after 2026-10-02 | the campaign retired its arms on 2026-10-02; the terminal kept running at least until 2026-10-28. Nothing after 2026-10-02 is in Drive. |
| The owner's figure of 2,505 historical trades | 2,505 - 1,332 = **1,173 trades are not in Drive** (older than 2026-09-14 and/or later than 2026-10-02). Their number, tickets and amounts cannot be known without the broker history. Two terminal configuration backups in Drive (`Terminal_16_48745285`, `hunter2_48745285`) hold charts, presets and libraries only. |

## 2. What the owner has to provide (the owner's PC / broker; nothing else can supply it)

The full closed-order history of account 48745285, **as exported by the terminal or the broker**, without editing: MT4 `Account History` tab, period "All History", `Save as Detailed Report`, or the collector's own `Statement_48745285.csv` / `…DetailedStatementLive.csv` from the terminal's `MQL4\Files`. Do not add columns by hand; if the file lacks `account` or `magic`, say so and a conversion is prepared separately.

## 3. Steps (all read-only until the last)

1. **Validate** (changes nothing, sends nothing):
   ```
   node tools/validate_recovery.mjs <the file> --account 48745285 --generation <folder of the newest complete generation>
   ```
   Errors it reports and why they stop the recovery: a header without `account`/`ticket`/`close_time`/`magic`/`net_profit`; several accounts in one file; a file name that names another account than its rows; conflicting repeated tickets; a ticket that is already in the generation with another close time or amount; **a ticket number that the generation holds under another account** (broker tickets do not repeat across accounts, so one of the two files is mislabelled).
2. **Rehearse in the dashboard**: open the file with "Open files" next to a generation. The page loads it as its own account (own terminal label, own trades), de-duplicates identical repeated tickets, reports conflicting ones as CONFLICT rows and assigns nothing to a master (page test F9).
3. **Check the numbers against the source**: ticket count, first and last close and net sum of the validator against the terminal's own report.
4. **Only then**, as the owner's decision: add the folder as an extra folder of the builder (or put the statement where the sync collects it) so that every future generation carries it.

## 4. What was tested

`tests/recovery/test_validate_recovery.mjs` (13 checks, synthetic files) and page scenario F9 (4 checks): clean file, repeated identical rows, repeated conflicting rows, two accounts, wrong account, wrong file name, missing columns, unusable rows, overlap with a generation (identical / conflicting / other account), `.csv.gz`, read-only behaviour. The private statement above was validated against G5 on the sandbox only; it is **not** in the repository.
