# Old vs staged builder on identical frozen inputs

Old builder SHA-256 `a5d357c75d350dda4b80cb4b61667fb566d4c4457bda92a1b2795503f319d728`, staged `d7e33ec0498149e18b325e03447d4e163ff3bb03e6966c5d60648151805a2afb`, generation `G4`.

| check | result |
|---|---|
| D1 the two builder scripts differ in exactly three hunks (the three hunks of Open-snapshot.patch) | PASS |
| D1 no changed line lies in the closed-trade code (BuildTrades and everything before the open-position section, lines 484-575 of the old script) | PASS |
| D1 the text of BuildTrades itself (up to the open-position section) is byte-identical | PASS |
| runs completed without a stop (old, staged, staged reversed) | PASS |
| D2 closed trade files: same names, byte-identical content (old vs staged) | PASS |
| D2 closed trades counted the same | PASS |
| D2 closed identities and net equal the published generation, file by file | PASS |
| D3 old builder on the frozen tree reproduces the published open_now.csv.gz ticket for ticket | PASS |
| D3 staged differs from the old builder on exactly the four accounts of the HANDOFF | PASS |
| D3 421 stale rows cleared by later flat reports + 262 rows on evidence-only accounts = 683 fewer rows | PASS |
| D3 every other account keeps exactly its ticket set (51 accounts) | PASS |
| D3 the expected total of the independent rule equals the staged output | PASS |
| D4 the staged output equals the independent per-account rule (row counts) | PASS |
| D4 reversing the input order gives a byte-identical open_now.csv.gz | PASS |
| D4 the log names the selected file, account, written time and row count of every account (53 selections) | PASS |
| D4 the T9 and T2 flat reports are logged with their written times | PASS |
| D4 the two evidence-only copies are excluded and logged | PASS |
| D5 bad_trailer_count: the staged builder stops | PASS |
| D5 bad_trailer_count: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 trailer_names_other_account: the staged builder stops | PASS |
| D5 trailer_names_other_account: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 duplicate_ticket: the staged builder stops | PASS |
| D5 duplicate_ticket: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 data_after_END: the staged builder stops | PASS |
| D5 data_after_END: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 same_time_different_rows: the staged builder stops | PASS |
| D5 same_time_different_rows: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 truncated_modern_file: the staged builder stops | PASS |
| D5 truncated_modern_file: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 unrecognized_name_in_Reports: the staged builder stops | PASS |
| D5 unrecognized_name_in_Reports: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 no_open_files: the staged builder stops | PASS |
| D5 no_open_files: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 evidence_folders_only: the staged builder stops | PASS |
| D5 evidence_folders_only: nothing was written, the previous files are byte-identical (rollback) | PASS |
| D5 undated_empty_legacy_file: the staged builder does not stop and the open selection is unchanged | PASS |

## Invalid inputs: staged vs old

| case | staged builder | old builder |
|---|---|---|
| bad_trailer_count | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "invalid open snapshot /tmp/cl | published 7966 open rows |
| trailer_names_other_account | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "invalid open snapshot /tmp/cl | published 7966 open rows |
| duplicate_ticket | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "invalid open snapshot /tmp/cl | published 7966 open rows |
| data_after_END | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "invalid open snapshot /tmp/cl | published 7966 open rows |
| same_time_different_rows | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "conflicting newest open snaps | published 7964 open rows |
| truncated_modern_file | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "invalid open snapshot /tmp/cl | published 7966 open rows |
| unrecognized_name_in_Reports | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "invalid open snapshot /tmp/cl | published 7966 open rows |
| no_open_files | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "no open snapshot files discov | published 0 open rows |
| evidence_folders_only | STOPPED: MethodInvocationException: Exception calling "SelectOpen" with "1" argument(s): "no eligible open snapshot fil | published 262 open rows |
| undated_empty_legacy_file | published | published 7966 open rows |
