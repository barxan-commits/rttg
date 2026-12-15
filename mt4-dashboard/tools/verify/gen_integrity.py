"""Integrity of a frozen generation, read straight from the files (independent of the page).
Checks: manifest file list present, market rows of the current trade files against the manifest's declared count, unique closed trades by account + ticket over current and archive files,
duplicate rows and conflicting copies, trades only an archive file holds, open positions per account, files in the folder that the manifest does not list.
Usage: python3 -I gen_integrity.py <gen dir with files/ and connector_listing.json> <out.json>"""
import csv, gzip, json, os, re, sys
from collections import Counter
from decimal import Decimal as D
from pathlib import Path

gen, out_json = sys.argv[1:3]
files = Path(gen) / 'files'
man = json.load(open(files / 'mt4dash_manifest.json', encoding='utf-8-sig'))
listing = json.load(open(Path(gen) / 'connector_listing.json'))
names = {p.name for p in files.iterdir()}
mf = set(man['files'])
res = {'generatedUtc': man.get('generatedUtc'), 'manifest_trades': man.get('trades'), 'manifest_files': len(mf),
       'manifest_files_missing': sorted(mf - names), 'listing_records': len(listing['records']),
       'listing_distinct_ids': len({r['id'] for r in listing['records']}), 'titles_with_two_ids': []}
by = {}
for r in listing['records']: by.setdefault(r['title'], set()).add(r['id'])
res['titles_with_two_ids'] = sorted(t for t, s in by.items() if len(s) > 1)
extra = sorted(names - mf)
res['extra_files_not_in_manifest'] = len(extra)
res['extra_by_kind'] = dict(Counter('archive_trades' if n.startswith('archive_trades_') else 'archive_equity' if n.startswith('archive_equity_') else 'other' for n in extra))
cur_rows = 0; cur_files = 0; arch_files = 0; arch_rows = 0
trades = {}; dup = 0; conflict = 0; cur_keys = set(); arch_keys = set()
for p in sorted(files.iterdir()):
    n = p.name
    is_cur = n.startswith('trades_') and n.endswith('.csv.gz'); is_arch = n.startswith('archive_trades_') and n.endswith('.csv.gz')
    if not (is_cur or is_arch): continue
    if is_cur: cur_files += 1
    else: arch_files += 1
    with gzip.open(p, 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh):
            if (r.get('type') or '').strip().upper() not in ('BUY', 'SELL'): continue
            k = (r['account'], r['ticket'])
            row = (r['magic'], r['close_time'], r['open_time'], r['symbol'], r['type'], r['net_profit'])
            if is_cur and n in mf: cur_rows += 1; cur_keys.add(k)
            if is_arch: arch_rows += 1; arch_keys.add(k)
            if k in trades:
                dup += 1
                if trades[k] != row: conflict += 1
            else:
                trades[k] = row
res.update({'current_trade_files': cur_files, 'current_buy_sell_rows': cur_rows, 'current_equals_manifest': cur_rows == man.get('trades'), 'archive_trade_files': arch_files,
            'archive_buy_sell_rows': arch_rows, 'unique_closed_trades': len(trades), 'duplicate_rows': dup, 'conflicting_copies': conflict,
            'archive_only_unique': len(arch_keys - cur_keys), 'archive_only_net': str(sum(D(trades[k][5]) for k in arch_keys - cur_keys)),
            'net_all_unique': str(sum(D(v[5]) for v in trades.values()))})
op = files / 'open_now.csv.gz'
acc = Counter(); n_open = 0
if op.exists():
    with gzip.open(op, 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh):
            if r.get('ticket'): n_open += 1; acc[r.get('account', '')] += 1
res['open_positions'] = n_open; res['open_accounts'] = len(acc)
json.dump(res, open(out_json, 'w'), indent=1)
for k, v in res.items(): print('%-30s %s' % (k, v))
