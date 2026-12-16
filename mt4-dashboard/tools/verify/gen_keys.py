#!/usr/bin/env python3
"""Independent key list of one generation for the current-data test: every account + ticket in the trade files (current and archive copies), and the open tickets.

  usage: python3 -I gen_keys.py <generation files dir> <out.json>

The page is not involved: the files are read with the standard library only. The output holds the unique keys 'account|ticket' of BUY / SELL rows (history included, a ticket in several files once),
the same keys of the current build only, and the account + ticket of every open row, so a test can derive the expected figures of ANY generation instead of hard-coding the counts of one."""
import csv, gzip, json, os, sys
files, out = sys.argv[1], sys.argv[2]
cur, arc, openk = set(), set(), set(); n = {'current_rows': 0, 'archive_rows': 0}
for fn in sorted(os.listdir(files)):
    if not (fn.startswith('trades_') or fn.startswith('archive_trades_')): continue
    is_arch = fn.startswith('archive_'); target = arc if is_arch else cur
    with gzip.open(os.path.join(files, fn), 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh):
            if (r.get('type') or '').upper() not in ('BUY', 'SELL'): continue
            target.add(r['account'] + '|' + r['ticket']); n['archive_rows' if is_arch else 'current_rows'] += 1
p = os.path.join(files, 'open_now.csv.gz')
if os.path.exists(p):
    with gzip.open(p, 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh): openk.add(r['account'] + '|' + r['ticket'])
man = json.load(open(os.path.join(files, 'mt4dash_manifest.json'))) if os.path.exists(os.path.join(files, 'mt4dash_manifest.json')) else {}
json.dump({'manifest': man.get('generatedUtc', ''), 'declared': man.get('trades'), 'current': sorted(cur), 'history': sorted(cur | arc), 'open': sorted(openk), 'rows': n}, open(out, 'w'))
print('manifest', man.get('generatedUtc'), 'current keys', len(cur), 'history keys', len(cur | arc), 'open keys', len(openk), n)
