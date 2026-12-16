# AutoRoster - automatic saved-profile roster (PRIVATE STAGING, production NOT approved)

Continues from candidate **v161-f** (`../reliability/index.html`, SHA-256 `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359`, kept intact for rollback).
Newly attached masters, faders and receivers, and changed source lists, appear on the dashboard after the next successful sync + build + refresh, with zero closed trades, without anyone regenerating the roster by hand.
A saved profile is evidence of what was **saved**, never of what ran or copied: nothing here creates a trade, a route or a verified result.

| Read first | |
|---|---|
| `docs/INSTALL.md` | installation for future approval, switches, acceptance checks, rollback |
| `docs/TESTS.md` | what was run, results, before/after table, performance, what was not run |
| `docs/EXCEPTIONS.md` | the 55 configuration exceptions, the four source discovery failures, the six unmapped accounts, held IDs with reasons, proposals (not applied) |
| `docs/CHANGES.md` | what was challenged in the review package and what changed |
| `docs/HASHES.md` | SHA-256 of every shipped file |

## Layout

```
engine/      roster_engine.js (pure engine, the same text runs in the tests and in the page), test_engine.mjs (85 tests), test_pipeline.mjs
producer/    Export-SavedRoster.ps1 (1.3), Test-SavedRoster.ps1, the 1.1 prototype for diffing
sync/        Roster-SyncHook.ps1, Test-SyncHook.ps1, Patch-SyncScript.ps1 (on-site patcher), the generated HOME v3.6 / VPS v3.7 copies, make_sync_copies.py
builder/     Roster-Sidecar.ps1, Test-RosterSidecar.ps1, test_builder_equiv.sh, Build-DashboardData.autoroster.ps1 (staged builder + 15 additive lines), make_builder.py
page/        autoroster_page.js (the module inserted by patch a01), syntax_check.mjs
patches/     a01 module, a02 loaders, a03 screens and exports, a04 sync health, a09 build label; build_autoroster.sh <v161-f index.html> <output>
backlog/     stage_backlog.mjs (dated December 15 / 16 evidence -> sanitized snapshots), make_scenarios.mjs, run_sidecar.ps1
tools/       check_overlay.mjs, scenarios.mjs, check_exports.mjs, check_manual_import.mjs, check_test_files.mjs, check_health.mjs, check_sync_clock.mjs, roster_keys.mjs (machine-readable accepted / changed / held / missing / retired keys), t10_check.py, make_hashes.py, make_gen_roster.py, assemble_gen.py (a newly frozen generation, read-only), overlay_roster_src.py, screenshot scripts
index.html   the complete private staging candidate (build v162-a), rebuilt byte-for-byte by patches/build_autoroster.sh from the v161-f file
challenge/   challenge_codex.mjs (9 reproduced defects of the review package's consumer)
run_all.sh   every test that needs no browser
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
