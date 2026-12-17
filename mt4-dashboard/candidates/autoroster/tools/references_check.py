"""Where are the outstanding historical ticket references? Read-only: for every (account, ticket) of the list of 803 (CSV with the columns account, ticket, evidence_class) it looks
whether the pair is in the published closed data (current or archive trade files of a frozen generation) or in the open positions. Nothing is assigned to a master, no trade or
cash figure is created. Output: one JSON line (counts, net of the published ones, absent per account and per evidence class).
usage: python3 -I references_check.py <references.csv> <generation files dir>"""
import csv, gzip, sys, json
from collections import Counter, defaultdict
from pathlib import Path
refs_csv, files_dir = sys.argv[1], sys.argv[2]
refs = {}
for r in csv.DictReader(open(refs_csv, encoding='utf-8')):
    refs[(r['account'], r['ticket'])] = r
found = {}; opened = set()
for f in sorted(Path(files_dir).iterdir()):
    n = f.name
    if n.endswith('.csv.gz') and (n.startswith('trades_') or n.startswith('archive_trades_')):
        with gzip.open(f, 'rt', encoding='utf-8-sig', newline='') as fh:
            for r in csv.DictReader(fh):
                k = (r.get('account'), r.get('ticket'))
                if k in refs and r.get('type') in ('BUY', 'SELL') and k not in found:
                    found[k] = (n, r.get('net_profit'), r.get('close_time'))
    elif n.startswith('open_now') and n.endswith('.csv.gz'):
        with gzip.open(f, 'rt', encoding='utf-8-sig', newline='') as fh:
            for r in csv.DictReader(fh):
                k = (r.get('account'), r.get('ticket'))
                if k in refs: opened.add(k)
absent = [k for k in refs if k not in found and k not in opened]
net = sum(float(v[1] or 0) for v in found.values())
byacc = Counter(a for a, t in absent); bycls = Counter(refs[k]['evidence_class'] for k in absent)
print(json.dumps({'refs': len(refs), 'published_once': len(found), 'in_open_positions': len(opened), 'absent': len(absent), 'net_of_published': round(net, 2), 'absent_by_account': dict(sorted(byacc.items(), key=lambda x: -x[1])), 'absent_by_class': dict(bycls)}))
