# Paper experiments tab (dashboard v162-g, private staging candidate)

One permanent tab, **Paper experiments**, for the paper register of the HOME research project: every paper ID with its test, control, source account,
strategy, closed / open trade counts, profit, floating P/L, drawdown, status with the time of its last evidence, and the Friday verdict; plus the weekly
review (stage, decision, check cards, next checks), the feed checks, historical results, the offline archive, the portfolio cases, other studies and an
explanation. Code and tests only: **no register data and no page that contains owner data is stored in this repository.**

## Files

| File | What it is |
|---|---|
| `src/paper_tab.js` | the module (`const PAPER = (() => { … })();`), inserted into the page before `function renderTabsNav()` |
| `src/paper_tab.css` | scoped styles (`.px-*`), appended to the page's `<style>` |
| `src/apply.py` | `python3 -I src/apply.py <in index.html> <out index.html> "<build label>"`: nine anchored edits of the page; every anchor must match exactly once or the build stops |
| `tests/paper_tab_test.mjs` | page-level test through the page's own Google Drive loader (stand-in connector, `tools/verify/stage_drive.mjs`) |
| `DRIVE_COPY_LOG.md` | the one-time copy of the register into Drive that the owner asked for |

The nine edits: build label; the tab in `TABS` (after Roster); the module; `renderTab` dispatch; `driveListFolder` hands the newest register file of the folder
to the tab **without adding it to the data generation** (the generation signature, the file list, the Info sheet and every measure are untouched);
`loadFromDrive` tells the tab after every folder listing; `loadFiles` (Choose files) and `loadFromFolder` (Choose folder) accept the register; the file picker also offers `.json` and `.html`.

## How the register reaches the tab

The HOME task (every morning 02:15 HOME time) writes `Paper_Experiments.html` (the page carries the register as `<script type="application/json" id="paper-data">`)
or `paper_experiments.json`. **The dashboard reads only Google Drive**, so that file has to be in Drive (the task has no Drive step yet; see `DRIVE_COPY_LOG.md`):

1. the newest `Paper_Experiments.html` / `paper_experiments.json` in the dashboard folder (`_DASHBOARD`) is used; the tab looks at every Drive refresh (a page left open: every 15 minutes);
2. if the folder has none, the newest file of that exact name anywhere in the Drive is used (two exact-title searches, newest first; the tab says it was found outside the folder);
3. a file can always be picked by hand (Choose files / Choose folder); in a picked folder with two copies the newest wins.

Only the data block is read (JSON parse, values shown with `textContent`); nothing of the HOME page is run, no HTML is inserted, no network call is added (the tab uses the page's own `driveCall`).

## Behaviour that matters for accuracy

A register is checked before it replaces the one on screen. The tab says what it found and **the last good register stays on screen**. Two kinds of finding:

* **Refused** (the file is damaged; nothing to accept):
  broken JSON or no data block; larger than 5 MB; not an `R<n>` register; no or unreadable snapshot time (`created`), or one more than 10 minutes ahead of this computer's clock
  (a snapshot dated hours ahead would otherwise make every later, correct register look older); no experiments (empty `main`);
  an entry that is not an experiment, a row without paper ID, title, group or status; a repeated ID;
  a figure (`closed`, `open`, `net`, `floating`, `drawdown`, a portfolio value, `scored`, a team figure) that is neither a finite number nor missing (a text where a number belongs is a damaged file, never a dash);
  a control / comparison ID that is not another ID of the register (a missing control row shows up here); a comparison chain that loops back on itself (a variant of a variant of a control is fine, a loop has no control at its end);
  a feed-check (`coverage`) ID that is not a register row; a portfolio case linked to an ID that is not in the register; from R77 on, no `checks`.
* **Held back** (a valid file that would take something away or contradicts itself; the owner can accept it with one click, **Use the new register anyway**), compared with the register on screen:
  paper IDs missing; **feed-check IDs missing (one removed, most removed, or one replaced by another ID)**;
  **an ID whose control (`comparison`), role, account, source, group, chart or title changed or was removed** (a whole group moved to another timeframe included);
  check groups, findings, studies, portfolio cases (also forward) or source files missing; a section the register on screen has is empty; IDs that lost the historical replay they had;
  a snapshot time older than (or equal to, with other content) the one on screen; an older version; an earlier session target or week; another currency.
  The file against itself: a variant without a control, a control that has one, an experiment whose comparisons do not end at a control, an experiment compared with one of another group or chart,
  partner lists that disagree with the comparison assignments, status counts that do not match the rows, checks that do not add up to the rows.
  A finding the register on screen already had is not reported again (accepted once, not every day).

A complete, newer register replaces a held one by itself. The register on screen served again clears the notice. Versions other than R76 / R77 are used with a notice.

**A page opened afresh has no register on screen, so it compares with the register this browser accepted last** (kept in the browser's own storage, key `mt4dash-paper-last-good`; nothing is sent anywhere).
That register is also shown when the new file is held back, damaged or cannot be downloaded, labelled as kept by this browser, with the name, changed time and build time of the file it came from and the error.
A kept register that is not valid any more (damaged, dated ahead of the clock) is dropped on reopen, not trusted.

Other rules:

* A figure that is missing stays `–`; a measured zero is shown as zero.
* An old register is flagged: older than the next scheduled report = the day after `created` at 03:05 in the time zone `created` carries. Errors listed in the file are shown as "Partial update · …".
* Views: Register, Feed checks (when the register lists `coverage`), Friday review, Historical results (with a delta against the control in the same window), Offline archive, Portfolio (forward rows with "Skip test" when present, else the dated rehearsal), Other studies, How it works. Sorting, filters, search, CSV of the visible rows, full JSON exactly as read.
* The owner's explanatory sentences of the R77 page (R50 / R70 / R69 notes, the Friday_Review path, the review order) are shown only for `version === "R77"`; another version shows the generic text and what the file says on every row. The groups named in the explanation come from the file's `checks`.
* Register versions R76 and R77 are supported; unknown fields are ignored.

## Tests (private staging)

`PLAYWRIGHT_PATH=… STAGE_PAGING=recorded node tests/paper_tab_test.mjs <page.html> <work dir> <register .json or .html> [<Paper_Experiments.html> [<registers oldest first, comma separated>]]`
(`PAPER_AUDIT=<variant>:<its control>:<an unrelated experiment>` replays one reported case with its IDs).

Sections: A no file anywhere (empty state, the two by-name searches); B every row, tile, column, status and verdict against the file, every view, the details dialog, CSV and JSON exports;
C a new revision by refresh; D damaged, E duplicate-ID and no-data-block files; F stale and partial registers and the due time; M forward portfolio rows and the team line; L the file leaving the folder;
I the page file in the folder; J / K the file found by name outside the folder and the folder's own file winning; G / N files and folders picked by hand; H every other tab still draws; O a damaged first file.

**V damages the register on purpose, the way an audit does:** an empty register, a missing experiment, a missing control row, a broken control reference, missing feed checks, one feed ID removed / replaced / 54 of 55 removed,
a control changed to an unrelated experiment or removed, a changed role / account / source / group / title, a whole group moved to another timeframe, a comparison loop, a control that stops being one,
lost check groups, findings, studies, portfolio cases and source files, an older register, older version, session and week, another currency, snapshot times 12 and 25 hours ahead of the clock, text instead of a number,
lost replays, counts that do not match; it checks that a held register is accepted only by the click and that a deviation accepted once is not reported again.
**X** feeds the earlier registers in order (R76, R77, R77): each replaces the one before without a notice and an older one never replaces a newer.
**W** reloads the page: a freshly opened page compares with the register the browser kept, shows it when the new file is held back or damaged, holds back a first register that contradicts itself and refuses a comparison loop.
**T** a snapshot time 11 minutes ahead of the clock is refused, 9 minutes is used, a kept register dated far ahead is dropped on reopen and the next correct report is accepted.
**Y** when the download fails on reopen the kept register is shown with the error and the dates of its file.

Result on the staged build: 181 checks (R77 with feed checks), 170 (earlier R77 as the base), 153 (R76 as the base), 0 failures.

Real-size regression (747,250 trades, 272 Drive records, the newest real generation frozen at 2026-12-17T08:42:02Z plus the register as a Drive record): four-surface check against the independent ledger
1,050 / 1,050, 0 page and connector errors; differential against the previous production build: only the Info rows (build label, script fingerprint, listing count, generation age) differ, no measure.
The offline path (the real `dashboard-shim.js` serving the generation as `_DASHBOARD`) reads the register too.
Every build staged after the regression differs from the regression-tested one only inside `src/paper_tab.js` (verified each time: everything outside the module and its CSS is byte-identical).

## Known limit

A browser that has never accepted a register has nothing to compare with, so a first register that is incomplete but consistent (for example five checks and an empty feed-check list) cannot be told from a complete one there.
Closing it needs a baseline from outside the browser: an owner-approved cohort manifest (a small Drive file), or the previous revision of the register file in Drive. Neither is built; both need a decision.

## Checked in the real viewer

An independent review of staging Version 11 confirmed in the private viewer that the tab reads `Paper_Experiments.html` from Google Drive (103 IDs, 55 feed IDs) and replayed the feed-ID and comparison cases.
No scheduled task or PC was changed; the only Drive write is the one-time copy in `DRIVE_COPY_LOG.md`.
