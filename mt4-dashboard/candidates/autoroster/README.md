# AutoRoster - automatic saved-profile roster (PRIVATE STAGING, production NOT approved)

Continues from candidate **v161-f** (`../reliability/index.html`, SHA-256 `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359`, kept intact for rollback).
Newly attached masters, faders and receivers, and changed source lists, appear on the dashboard after the next successful sync + build + refresh, with zero closed trades, without anyone regenerating the roster by hand.
A saved profile is evidence of what was **saved**, never of what ran or copied: nothing here creates a trade, a route or a verified result.

| Read first | |
|---|---|
| `docs/PRODUCTION_READINESS.md` | **the one report for independent verification before any deployment decision**: identification (version, commit, hashes), before / after, evidence on four real generations, remaining exceptions, deployment and rollback, what only the owner can do |
| `docs/INSTALL.md` | installation for future approval, switches, acceptance checks, rollback |
| `docs/TESTS.md` | what was run, results, before/after table, performance, what was not run |
| `docs/CHANGES.md` | what the audit of v162-a found and what changed (Part 1); what the review package changed (Part 2) |
| `docs/EXCEPTIONS.md` | the four source discovery failures, the six unmapped accounts, the review cases, held IDs, historical references |
| `docs/ACCOUNT_MAPPING.md` | what the account map label does, why the appended-label proposal was wrong, what is safe, the six accounts |
| `docs/CLASSIFICATION.md` | the 70 controller IDs and the 56 review cases: resolved, evidence, what only the owner can supply |
| `docs/RECOVERY.md` | T16 and the closed trades the dashboard does not hold: facts, read-only validator, rehearsal |
| `docs/HASHES.md` | SHA-256 of every shipped file |

## Layout

```
engine/      roster_engine.js (pure engine, the same text runs in the tests and in the page), test_engine.mjs (85 tests), test_pipeline.mjs
producer/    Export-SavedRoster.ps1 (1.3), Test-SavedRoster.ps1, the 1.1 prototype for diffing
sync/        Roster-SyncHook.ps1, Test-SyncHook.ps1, Test-LabelGuard.ps1, Patch-SyncScript.ps1 (on-site patcher: hash pin, anchor report, label guard), the generated HOME v3.6 / VPS v3.7 copies, make_sync_copies.py
builder/     Roster-Sidecar.ps1, Test-RosterSidecar.ps1, Test-OpenRecords.ps1, test_builder_equiv.sh, Build-DashboardData.autoroster.ps1 (staged builder + 34 added lines, two lines extended), make_builder.py
page/        autoroster_page.js (the module inserted by patch a01), syntax_check.mjs
patches/     a01 module, a02 loaders, a03 screens and exports, a04 sync health, a05 time-valid attribution, a06 open-snapshot evidence, a07 sync records per (label, account) and the label guard, a09 build label; build_autoroster.sh <v161-f index.html> <output>
backlog/     stage_backlog.mjs (dated December 15 / 16 evidence -> sanitized snapshots), make_scenarios.mjs, run_sidecar.ps1
tools/       run_four_surface.sh (+ switch_off.js: the four-surface release check of one page on one generation), activity_check.py and open_age_check.py (raw-file checks of account activity and open-snapshot age), check_replay_gen.py, check_overlay.mjs, scenarios.mjs, check_exports.mjs, check_manual_import.mjs, check_test_files.mjs, check_health.mjs, check_sync_clock.mjs, check_history_immutable.mjs + compare_history.mjs (today's configuration cannot rewrite history), tabs_collect.mjs + tabs_check.py (headline numbers, charts and every grouping tab against a ticket ledger), probe_state.mjs (activity, coverage, floating P/L, unresolved, held streams, open evidence), bench_expand.mjs (memory, mass expansion, same-session switch), references_check.py, validate_recovery.mjs, roster_keys.mjs, t10_check.py, make_hashes.py, make_gen_roster.py + check_replay_gen.py + assemble_gen.py (frozen and replay generations, read-only), overlay_roster_src.py, screenshot scripts
index.html   the complete private staging candidate (build v162-b), rebuilt byte-for-byte by patches/build_autoroster.sh from the v161-f file
tests/       audit/ (the auditor's six files, unchanged), page/ (page-level tests on the real page: page_audit.mjs, real_generations.mjs, tabs_selftest.mjs), recovery/, fixtures/, audit_id_map.json
challenge/   challenge_codex.mjs (9 reproduced defects of the review package's consumer)
run_all.sh   every test that needs no browser (Linux, macOS, WSL)
Run-AllTests.ps1   the PowerShell suites (and the Node ones when Node is installed) with the PowerShell that starts it: Windows PowerShell 5.1 or 7, one table
results/     the logs behind every number: results/final/ is the final verification of v162-b (the older files directly in results/ belong to v162-a)
run_browser.sh   the browser tests (synthetic world; optionally real generations: successive, interrupted, history, charts and tabs, state probe)
```

## Build the candidate page

```bash
bash patches/build_autoroster.sh ../reliability/index.html /tmp/index.html     # refuses a base that is not v161-f; every edit must match exactly once
```

## Run the tests that need no browser

```bash
PWSH=/path/to/pwsh ./run_all.sh            # engine, exporter, sync hook, sidecar, pipeline cross-check, patcher, page build and syntax
```

The browser tests (replay through a stand-in for the Drive connector) are listed in `docs/TESTS.md` with the exact commands; they use the frozen generations of the verification harness (`../../tools/verify/`).

## The switch

Files tab > Automatic roster: **off** restores the embedded research roster, the v161-f loaders and the v161-f sync reading (one switch, v161-f code paths kept verbatim). Default on in private staging.

## Privacy

The staged backlog and the evidence behind it contain account numbers, magic numbers and expert names of the owner's demo terminals: they are **not** in this repository and not in the artifact. They were handed to the owner separately as the **private package** (31 dated snapshots, `ROSTER_ENROLLED.txt`, `held_ids.csv`, `EXPECTED_RESULT.json`, `historical_references_G5.csv`, machine-readable key lists, the AccountMap and controller-map proposals; its SHA-256 is in `docs/HASHES.md`). The page embeds no snapshot, no account dump and no evidence; roster files are read from the owner's own Drive folder (or loaded by hand in memory).
