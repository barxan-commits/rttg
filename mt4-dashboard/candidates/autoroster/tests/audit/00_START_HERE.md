# Private staging only

Read CLAUDE_FIXES.md before changing the candidate. No account enrollment, remote sync, operational mapping or publishing. These additional fixtures use synthetic examples. They contain no real trade ledger or account table.

Run the JavaScript checks against the exact reviewed commit by giving the candidate directory as the first argument.

    node regressions.cjs path/to/mt4-dashboard/candidates/autoroster

Read the failed count in checks.json. The process can exit cleanly even when checks fail. The pinned v162-a result should reproduce 27 assertions, 20 failures. The synthetic harness selects specific original function blocks under a SHA check. For the successor, port the assertions into your regression suite with the correct imports and no blind replacement of line numbers. Preserve the original baseline test.

For Windows, run the cache cases with a path to the reviewed candidate.

    pwsh -NoProfile -File cache_cases.ps1 -Candidate path/to/mt4-dashboard/candidates/autoroster

This Windows fixture creates a mock installation under scratch alongside the test and writes cache_cases.json. It uses inert bytes and the reviewed exporter scripts. Use a clean test directory. The included expected results are baseline observations of defects, not acceptance criteria for the fix.
