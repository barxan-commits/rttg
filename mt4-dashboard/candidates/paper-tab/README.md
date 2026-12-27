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

The nine edits: build label; the tab in `TABS` (after Roster); the module; `renderTab` dispatch; `driveListFolder` hands the newest register file of the folder
to the tab **without adding it to the data generation** (the generation signature, the file list, the Info sheet and every measure are untouched);
`loadFromDrive` tells the tab after every folder listing; `loadFiles` (Choose files) and `loadFromFolder` (Choose folder) accept the register; the file picker also offers `.json` and `.html`.

## How the register reaches the tab

The HOME task (every morning 02:15 HOME time) writes `Paper_Experiments.html` (the page carries the register as `<script type="application/json" id="paper-data">`)
or `paper_experiments.json`. **The dashboard reads only Google Drive**, so that file has to be in Drive:

1. the newest `Paper_Experiments.html` / `paper_experiments.json` in the dashboard folder (`_DASHBOARD`) is used; the tab looks at every Drive refresh (a page left open: every 15 minutes);
2. if the folder has none, the newest file of that exact name anywhere in the Drive is used (two exact-title searches, newest first; the tab says it was found outside the folder);
3. a file can always be picked by hand (Choose files / Choose folder); in a picked folder with two copies the newest wins.

Only the data block is read (JSON parse, values shown with `textContent`); nothing of the HOME page is run, no HTML is inserted, no network call is added (the tab uses the page's own `driveCall`).

## Behaviour that matters for accuracy

* A figure that is missing stays `–`; a measured zero is shown as zero. Numbers must be finite, otherwise they are treated as missing.
* **A register is checked before it replaces the one on screen; the tab says what it found and the last good register stays.** Two kinds of finding:
  * *Refused* (the file is damaged; nothing to accept): broken JSON or no data block; larger than 5 MB; not an `R<n>` register; no, unreadable or future-dated snapshot time (`created`); no experiments (empty `main`);
    an entry that is not an experiment, a row without paper ID, title, group or status; a repeated ID; a figure (`closed`, `open`, `net`, `floating`, `drawdown`, a portfolio value, `scored`, a team figure) that is
    neither a finite number nor missing; a control / comparison ID that is not another ID of the register (a missing control row shows up here); a feed-check (`coverage`) ID that is not a register row; a portfolio case linked
    to an ID that is not in the register; from R77 on, no `checks`.
  * *Held back* (a valid file that would take something away or contradicts itself; the owner can accept it with one click, **Use the new register anyway**), compared with the register on screen:
    paper IDs missing; **feed-check IDs missing (one removed, most removed, or one replaced by another ID)**; **an ID whose control (`comparison`), role, account, source or group changed or was removed**;
    check groups, findings, studies, portfolio cases (also forward) or source files missing; a section the register on screen has is empty; IDs that lost the historical replay they had;
    a snapshot time older than (or equal to, with other content) the one on screen; an older version; an earlier session target or week; another currency.
    The file against itself: a variant without a control, a control that has one, an experiment compared with one of another group or chart, partner lists that disagree with the comparison assignments,
    status counts that do not match the rows, checks that do not add up to the rows. A finding the register on screen already had is not reported again (accepted once, not every day).
  A complete, newer register replaces a held one by itself. The register on screen served again clears the notice. Versions other than R76 / R77 are used with a notice.
* **A page opened afresh has no register on screen, so it compares with the register this browser accepted last** (kept in the browser's own storage, key `mt4dash-paper-last-good`; nothing is sent anywhere) and shows that one when
  the new file is held back or damaged. With nothing kept (a new browser or cleared storage) only the file's own checks apply: a first register that is incomplete but consistent cannot be told from a complete one.
* A figure that is missing stays `–`; a measured zero is shown as zero. Numbers must be finite, otherwise they are treated as missing.
* **A register is checked before it replaces the one on screen; the tab says what it found and the last good register stays.** Two kinds of finding:
  * *Refused* (the file is damaged; nothing to accept): broken JSON or no data block; larger than 5 MB; not an `R<n>` register; no or unreadable snapshot time (`created`); no experiments (empty `main`);
    an entry that is not an experiment, a row without paper ID, title, group or status; a repeated ID; a figure (`closed`, `open`, `net`, `floating`, `drawdown`, a portfolio value, `scored`, a team figure) that is
    neither a finite number nor missing; a control / comparison ID that is not another ID of the register (a missing control row shows up here); a feed-check (`coverage`) ID that is not a register row; a portfolio case linked
    to an ID that is not in the register; from R77 on, no `checks`.
  * *Held back* (a valid file that would take something away; the owner can accept it with one click, **Use the new register anyway**): paper IDs of the register on screen are missing; its snapshot time is older than
    (or equal to, with other content) the one on screen; its version is older; a section the one on screen has is empty (checks, feed checks, findings, portfolio cases, studies, source files); IDs lost the historical replay they had;
    the status counts of the file do not match its rows; the checks do not add up to the rows. With nothing on screen yet, only the last two apply.
  A complete, newer register replaces a held one by itself. The register on screen served again clears the notice. Versions other than R76 / R77 are used with a notice.
* A figure that is missing stays `–` (never turned into zero); a text where a number belongs is a damaged file, not a dash.
* An old register is flagged: older than the next scheduled report = the day after `created` at 03:05 in the time zone `created` carries. Errors listed in the file are shown as "Partial update · …".
* Views: Register, Feed checks (when the register lists `coverage`), Friday review, Historical results (with a delta against the control in the same window), Offline archive, Portfolio (forward rows with "Skip test" when present, else the dated rehearsal), Other studies, How it works. Sorting, filters, search, CSV of the visible rows, full JSON exactly as read.
* The owner's explanatory sentences of the R77 page (R50 / R70 / R69 notes, the Friday_Review path, the review order) are shown only for `version === "R77"`; another version shows the generic text and what the file says on every row. The groups named in the explanation come from the file's `checks`.
* Register versions R76 and R77 are supported; unknown fields are ignored.

## Tests (private staging)

`PLAYWRIGHT_PATH=… STAGE_PAGING=recorded node tests/paper_tab_test.mjs <page.html> <work dir> <register .json or .html> [<Paper_Experiments.html>]`
covers: no file anywhere (empty state, the two by-name searches); every row, tile, column, status and verdict against the file; every view; the details dialog; CSV and JSON exports;
a new revision by refresh; damaged, duplicate-id and no-data-block files; stale and partial registers and the due time; forward portfolio rows and the team line; the file leaving the folder;
the page file in the folder; the file found by name outside the folder and the folder's own file winning; files and folders picked by hand; every other tab still draws; no page or connector error; and the damaged, incomplete and older registers of section V.
Section V damages the register on purpose, the way an audit does (empty register, missing experiment, missing control row, broken control reference, missing feed checks, one feed ID removed / replaced / 54 of 55 removed, a control changed to an unrelated experiment or removed, changed role / account / source / group, lost check groups, findings, studies, portfolio cases and source files, an older register, older version, session and week, another currency, a future snapshot time, text instead of a number, lost replays, counts that do not match) and checks that a held register is accepted only by the click and that a deviation accepted once is not reported again. Section X feeds the earlier registers in order (R76, R77, R77): each replaces the one before without a notice and an older one never replaces a newer. Section W reloads the page: a freshly opened page compares with the register the browser kept, shows it when the new file is held back or damaged, and holds back a first register that contradicts itself. Result on the staged build: 165 checks (R77 with feed checks), 154 (earlier R77 as the base), 137 (R76 as the base), 0 failures.

Real-size regression (747,250 trades, 272 Drive records, the newest real generation frozen at 2026-12-17T08:42:02Z plus the register as a Drive record): four-surface check against the independent ledger
1,050 / 1,050, 0 page and connector errors; differential against the previous production build: only the Info rows (build label, script fingerprint, listing count, generation age) differ, no measure.
The offline path (the real `dashboard-shim.js` serving the generation as `_DASHBOARD`) reads the register too.
The build staged last differs from the regression-tested one only inside `src/paper_tab.js` (verified: everything outside the module and its CSS is byte-identical).

## Not verified here

* The artifact runtime's own transport for an `.html` file download (the connector itself was checked read-only: an HTML file of the Drive downloads complete and byte-exact). A `paper_experiments.json` goes the same way.
* Nothing has been written to Drive and no scheduled task or PC was changed.
