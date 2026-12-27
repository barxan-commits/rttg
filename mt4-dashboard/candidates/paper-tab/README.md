# Paper experiments tab (dashboard v162-g, live in production since 2026-12-27)

One permanent tab, **Paper experiments**, for the paper register of the HOME research project: every paper ID with its test, control, source account,
strategy, closed / open trade counts, profit, floating P/L, drawdown, status with the time of its last evidence, and the Friday verdict; plus the weekly
review (stage, decision, check cards, next checks), the feed checks, historical results, the offline archive, the portfolio cases, other studies and an
explanation. Code and tests only: **no register data, no reference list and no page that contains owner data is stored in this repository.**

## Files

| File | What it is |
|---|---|
| `src/paper_tab.js` | the module (`const PAPER = (() => { … })();`), inserted into the page before `function renderTabsNav()` |
| `src/paper_tab.css` | scoped styles (`.px-*`), appended to the page's `<style>` |
| `src/apply.py` | `python3 -I src/apply.py <in index.html> <out index.html> "<build label>" --reference <reference.json> --reference-sha256 <hex>`: ten anchored edits of the page; every anchor must match exactly once or the build stops |
| `src/make_reference.py` | makes the reference list from a register the owner has read, and reports what differs from the reference of the release before (`--previous`, or `--diff old new`) |
| `tests/paper_tab_test.mjs` | page-level test through the page's own Google Drive loader (stand-in connector, `tools/verify/stage_drive.mjs`) |
| `tests/reference_guard_test.mjs` | the reference check on its own (module run in a vm): the review's cases, a differential test against an independent comparison, hostile shapes |
| `DRIVE_COPY_LOG.md` | the one-time copy of the register into Drive that the owner asked for |

The edits of the page: build label; the tab in `TABS` (after Roster); the reference constants and the module; `renderTab` dispatch; `driveListFolder` hands the newest register file of the folder
to the tab **without adding it to the data generation** (the generation signature, the file list, the Info sheet and every measure are untouched);
`loadFromDrive` tells the tab after every folder listing; `loadFiles` (Choose files) and `loadFromFolder` (Choose folder) accept the register; the file picker also offers `.json` and `.html`.

## How the register reaches the tab

The HOME task (every morning 02:15 HOME time) writes `Paper_Experiments.html` (the page carries the register as `<script type="application/json" id="paper-data">`)
or `paper_experiments.json`. **The dashboard reads only Google Drive.** The file in the dashboard folder (`_DASHBOARD`) is kept current from the owner's side (see `DRIVE_COPY_LOG.md`); the dashboard never writes to Drive.

1. the newest `Paper_Experiments.html` / `paper_experiments.json` in the dashboard folder is used; the tab looks at every Drive refresh (a page left open: every 15 minutes);
2. if the folder has none, the newest file of that exact name anywhere in the Drive is used (two exact-title searches, newest first; the tab says it was found outside the folder);
3. a file can always be picked by hand (Choose files / Choose folder); in a picked folder with two copies the newest wins.

Only the data block is read (JSON parse, values shown with `textContent`); nothing of the HOME page is run, no HTML is inserted, no network call is added (the tab uses the page's own `driveCall`).

## The reference list (first, and final)

**Every register, incoming or kept by the browser, is compared with a reference list that is built into the dashboard release before anything else is looked at** (`requirePaperReference`, the first line of `clean()`).
The list is a file the owner reviewed; the build embeds it (`PAPER_TRUSTED`, with the SHA-256 of that file as `PAPER_TRUSTED_DIGEST`). It is never read from Google Drive or from the browser, and never made from the register being checked:
**the daily report cannot approve its own changes.** A register that differs is refused, on a freshly opened page as well, and **no click accepts it** (the one-click override of the layers below does not reach it).

What the register must equal, per paper ID: control / comparison, role, group, title, chart, account, source, source file, **rule text** (size, spacing, adds, filters and exits are in it) and the partner list;
and as a whole: the set of paper IDs (nothing missing, nothing added, nothing repeated), the feed-check IDs, the reader groups (name and count), the portfolio cases (case, cost, linked ID, delay) and the currency.
Order does not matter; a missing or null text is the empty text (a control has no comparison); a number where text belongs is a change.
What may change every day is not compared: status, evidence, verdict, times, figures, the Friday wording, the archive, studies, findings, session, week, stage.

* The refusal says what differs (the IDs, the field, old → new, for a rule the changed part of the text) and names the reference by the first eight characters of its SHA-256.
  A page that has a register on screen keeps it ("The last verified copy (built … UTC) stays on screen."); a freshly opened page shows the register this browser kept if that one still matches, otherwise nothing.
* A page built without a usable reference list shows no register at all ("Expected baseline unavailable").
* The line under the title says which reference the register on screen was checked against; *How it works* explains it.
* **What it cannot check:** broker fills, the figures, or an expert advisor whose registered rule text did not change. Not compared either: the archive, studies, findings, forward portfolio rows and the per-ID Friday wording.

**Releasing a changed cohort** (new experiments, a changed rule): the owner reads the difference, then a new dashboard release carries the new list.

1. `python3 -I src/make_reference.py <the register the owner has read> <new reference.json> --previous <reference of the release now live>` writes the file (two-space JSON, Windows line ends, IDs and lists sorted)
   and prints what joins, what leaves and what changed. The file's SHA-256 is printed too.
2. The owner reviews that report and the file. The SHA-256 of the reviewed file goes to the build: `apply.py … --reference <file> --reference-sha256 <hex>` stops when the file is another one,
   or when the list contradicts itself (a partner list that does not follow the comparisons, a rule that does not match its own SHA-256, a feed-check ID that is not in the list, reader counts that do not add up).
3. Private staging first; the tests below; production only on the owner's decision.

Until the new release is live, a register of the new cohort is refused and the last verified copy stays on screen, with the differences listed.

## Behaviour that matters for accuracy (the layers below the reference)

A register that matches the reference is still checked before it replaces the one on screen. The tab says what it found and **the last good register stays on screen**. Two kinds of finding:

* **Refused** (the file is damaged; nothing to accept):
  broken JSON or no data block; larger than 5 MB; not an `R<n>` register; no or unreadable snapshot time (`created`), or one more than 10 minutes ahead of this computer's clock
  (a snapshot dated hours ahead would otherwise make every later, correct register look older); no experiments (empty `main`);
  an entry that is not an experiment, a row without paper ID, title, group or status; a repeated ID;
  a figure (`closed`, `open`, `net`, `floating`, `drawdown`, a portfolio value, `scored`, a team figure) that is neither a finite number nor missing (a text where a number belongs is a damaged file, never a dash);
  a control / comparison ID that is not another ID of the register; a comparison chain that loops back on itself (a variant of a variant of a control is fine, a loop has no control at its end);
  a feed-check (`coverage`) ID that is not a register row; a portfolio case linked to an ID that is not in the register; from R77 on, no `checks`.
* **Held back** (a valid file that would take something away or contradicts itself; the owner can accept it with one click, **Use the new register anyway**), compared with the register on screen:
  a snapshot time older than (or equal to, with other content) the one on screen; an older version; an earlier session target or week; sections the register on screen has that are now empty or lost
  (checks, findings, studies, portfolio cases also forward, source files); IDs that lost the historical replay they had; and the file against itself: status counts that do not match the rows, checks that do not add up to the rows,
  an experiment whose comparisons do not end at a control. (Missing IDs, feed-check IDs and changed assignments are caught by the reference first; these checks stay as a second line.)
  A finding the register on screen already had is not reported again (accepted once, not every day).

A complete, newer register replaces a held one by itself. The register on screen served again clears the notice. Versions other than R76 / R77 are used with a notice.

**A page opened afresh has no register on screen, so it compares with the register this browser accepted last** (kept in the browser's own storage, key `mt4dash-paper-last-good`; nothing is sent anywhere).
That register is also shown when the new file is refused, held back, damaged or cannot be downloaded, labelled as kept by this browser, with the name, changed time and build time of the file it came from and the error.
A kept register that is not valid any more (damaged, dated ahead of the clock, **not matching this release's reference**) is dropped on reopen, not trusted.

Other rules:

* A figure that is missing stays `–`; a measured zero is shown as zero.
* An old register is flagged: older than the next scheduled report = the day after `created` at 03:05 in the time zone `created` carries. Errors listed in the file are shown as "Partial update · …".
* Views: Register, Feed checks (when the register lists `coverage`), Friday review, Historical results (with a delta against the control in the same window), Offline archive, Portfolio (forward rows with "Skip test" when present, else the dated rehearsal), Other studies, How it works. Sorting, filters, search, CSV of the visible rows, full JSON exactly as read.
* The owner's explanatory sentences of the R77 page (R50 / R70 / R69 notes, the Friday_Review path, the review order) are shown only for `version === "R77"`; another version shows the generic text and what the file says on every row. The groups named in the explanation come from the file's `checks`.
* Register versions R76 and R77 are supported (a release's reference decides which cohort is shown); unknown fields are ignored.

## Tests (private staging)

Three builds of the same code are used, and they differ only where stated (verified with a diff each time):

* **production build** (`apply.py … --reference …`): the reference check on;
* **soft-layer build** (`--test-skip-reference-check`, label "TEST BUILD, reference check off"): the same page with the one line `requirePaperReference(raw);` left out, so the layers below the reference can be tested with registers of other cohorts; never published;
* **no-reference build** (no `--reference`): must show nothing.

1. `node tests/reference_guard_test.mjs <production page> <reference.json> <register> [<no-reference page>]` — the module of the page with its own embedded reference, in a vm with a stand-in browser storage:
   the embedded list is the reviewed file; the register that matches is accepted; **nine ways to damage a register × four stages** (freshly opened page, page with the register accepted, reopened page, one-click override) — each refused,
   the complete copy stays, the next correct register accepted; the wording; what may change every day is accepted; **1,500 random damages** (guarded and unguarded fields) against an independently written comparison of the whole reference-shaped content;
   unusable reference lists; hostile shapes (rows that are not objects, IDs named `__proto__`, numbers where text belongs); the browser's memory.
   Tested against twelve deliberately weakened copies of the guard (rule not compared, partners, extra IDs, feed IDs, currency, repeats, lost IDs, reader groups, check skipped, null ≠ empty, number as text): every one fails the test.
2. `PLAYWRIGHT_PATH=… STAGE_PAGING=recorded [PAPER_REFERENCE=<reference.json> PAPER_NOREF_PAGE=<no-reference page>] node tests/paper_tab_test.mjs <page.html> <work dir> <register .json> [<Paper_Experiments.html> [<registers oldest first, comma separated>]]`
   (`PAPER_AUDIT=<variant>:<its control>:<an unrelated experiment>` replays one reported case with its IDs). Without `PAPER_REFERENCE` the page is a soft-layer build and the sections below run;
   with it (production build) sections P, V and X, which feed other cohorts, are replaced by section R and W is adapted.

Sections: A no file anywhere (empty state, the two by-name searches); B every row, tile, column, status and verdict against the file, every view, the details dialog, CSV and JSON exports;
C a new revision by refresh; D damaged, E duplicate-ID and no-data-block files; F stale and partial registers and the due time; M forward portfolio rows and the team line; L the file leaving the folder;
I the page file in the folder; J / K the file found by name outside the folder and the folder's own file winning; G / N files and folders picked by hand; H every other tab still draws; O a damaged first file.
**V** (soft-layer build) damages the register on purpose, the way an audit does: an empty register, a missing experiment, a missing control row, a broken control reference, missing feed checks, one feed ID removed / replaced / 54 of 55 removed,
a control changed to an unrelated experiment or removed, a changed role / account / source / group / title, a whole group moved to another timeframe, a comparison loop, lost check groups, findings, studies, portfolio cases and source files,
an older register, older version, session and week, another currency, snapshot times 12 and 25 hours ahead of the clock, text instead of a number, lost replays, counts that do not match.
**X** feeds the earlier registers in order (R76, R77, R77, …). **W** reloads the page: a freshly opened page compares with the register the browser kept.
**T** a snapshot time 11 minutes ahead of the clock is refused, 9 minutes is used, a kept register dated far ahead is dropped on reopen. **Y** when the download fails on reopen the kept register is shown with the error and the dates of its file.
**R** (production build): the register that matches is shown and says which reference checked it; a consistent register that lost one experiment, a rule with another size, a lost feed-check ID and a comparison pointed at an unrelated control —
each on a freshly opened page (nothing shown, nothing kept, no button), on a page that shows the register (refused, the complete register stays, the override refused too, the next correct register accepted) and on a reopened page (the kept register shown, labelled);
a current report cut back to the previous cohort or by its last three rows (refused cold, warm, reopened and forced); a browser that kept the register of the previous cohort accepts the current one (the old one cannot block the upgrade); a newer register with other evidence, times and order accepted without a notice; an older snapshot and wrong status counts still held back by the layers below; the registers of the earlier days refused as other cohorts; a build without a list shows nothing.

Result on the staged build (private staging Version 14, page SHA-256 `be23d95be95a…`, reference `415826847f11`; Version 13 differs from it only in the two reference constants): reference test 137 checks; production build with the live 134-ID register and the chain of four earlier registers 168 checks;
the acceptance numbers of that release (134 rows, 31 rows of the largest group, 55 feed checks, the control with its 29 partners, six of its alternatives, on a fresh browser and on one that holds the previous cohort's register) 26 checks;
soft-layer build 185 (134-ID register), 183 (113), 181 (the newest 103-ID register), 164 (the earlier R77 register), 138 (R76); 0 failures in every run.

Real-size regression (747,250 trades, 272 Drive records, the newest real generation frozen at 2026-12-17T08:42:02Z plus the register as a Drive record; read again with the 113-ID register and this build: complete, 113 rows from Google Drive, 0 page and connector errors, offline path too): four-surface check against the independent ledger
1,050 / 1,050 on the build whose page outside the paper module is byte-identical to this one, 0 page and connector errors; differential against the previous production build: only the Info rows (build label, script fingerprint, listing count, generation age) differ, no measure.
The offline path (the real `dashboard-shim.js` serving the generation as `_DASHBOARD`) reads the register too.
Every build staged after the regression differs from the regression-tested one only inside `src/paper_tab.js` and the reference constants (verified each time: everything outside the module, its constants and its CSS is byte-identical).

## Reference releases

| Reference (first 12 of SHA-256) | Content | Register it was made from | Status |
|---|---|---|---|
| `e7d53c0c0888` | 113 experiments, 55 feed-check IDs, 6 reader groups, 30 portfolio cases, USD | R77 built 2026-12-27T22:40:34+02:00 (file SHA-256 `990747e47690…`); made independently with `make_reference.py --crlf` and found byte-identical to the file the owner's auditor reviewed | label `CANDIDATE_ONLY`; staged privately (Version 13), **superseded within the hour: it rejects the register that followed** |
| `415826847f11` | 134 experiments (the 113 plus 21 variants of one control), 55 feed-check IDs, 6 reader groups, 30 portfolio cases, USD | R77 built 2026-12-27T23:34:50+02:00 (file SHA-256 `6c1e08733199…`); made independently with `make_reference.py` and found byte-identical to the file the owner's auditor supplied; of the first 113 rows only the partner list of the control changed | approved by the owner; live in the production artifact since 2026-12-27 (Version 163, page SHA-256 `be23d95be95a…`, read back byte-identical); the file keeps its label `CANDIDATE_ONLY` |

The reference files themselves hold strategy and account identifiers: they are kept with the owner's private material, never in this repository.

## Known limits

* The reference closes the first-use gap (a browser that has never accepted a register used to have nothing to compare with) for everything it covers. It does not cover what is listed above under "What it cannot check".
* A register of another cohort needs a new release. A dated or one-off note written into a rule text, or a changed source-file path, counts as a changed rule / source file and is refused like any other change.
* The reference is only as good as its review: the SHA-256 identifies the file that was reviewed, not that its content is the cohort the owner meant.

## Checked in the real viewer

Independent reviews of staging Versions 11 and 12 confirmed in the private viewer that the tab reads `Paper_Experiments.html` from Google Drive and replayed the feed-ID, comparison, clock, chart-identity, loop and failed-download cases.
No scheduled task or PC was changed by this work.
