"""Closed-drawdown convention check (brief: Sorting and DD).
For every route and every fader of the independent ledger: the cumulative-net walk over ALL its closed orders
  A = ordered by close time, ties by ticket text (the convention of the brief and of every surface of the dashboard)
  B = orders closed in the same second added together before the peak is updated ('same-second grouping')
and how many rows each convention changes. Reads the frozen generation read-only.
Usage: python3 -I dd_convention_check.py <gen files dir> <ledger2.json> <out.json>"""
import csv, gzip, json, sys
from collections import defaultdict
from decimal import Decimal as D
from pathlib import Path

files_dir, ledger_json, out_json = sys.argv[1:4]
trades = {}
for f in sorted(Path(files_dir).iterdir()):
    n = f.name
    if not (n.startswith('trades_') or n.startswith('archive_trades_')) or not n.endswith('.csv.gz'):
        continue
    with gzip.open(f, 'rt', encoding='utf-8', newline='') as fh:
        for r in csv.DictReader(fh):
            if r.get('type') not in ('BUY', 'SELL'):
                continue
            k = (r['account'], r['ticket'])
            if k not in trades:
                trades[k] = (r['close_time'], D(r['net_profit']))
print('unique closed trades', len(trades))

L = json.load(open(ledger_json))
routes = L['routes']


def walk_a(items):   # items: (close, ticket, net)
    cum = peak = dd = D(0)
    for _, _, net in sorted(items, key=lambda x: (x[0], x[1])):
        cum += net
        if cum > peak: peak = cum
        if peak - cum > dd: dd = peak - cum
    return dd


def walk_b(items):
    by = defaultdict(D)
    for c, _, net in items: by[c] += net
    cum = peak = dd = D(0)
    for c in sorted(by):
        cum += by[c]
        if cum > peak: peak = cum
        if peak - cum > dd: dd = peak - cum
    return dd


def order_tickets(r):
    out = set()
    for b in r['buckets'].values():
        out.update(b['tickets'])
    return out


route_rows, fader_items = [], defaultdict(list)
for key, r in routes.items():
    acct, magic, sa, sm = key.split('|')
    items = []
    for t in order_tickets(r):
        tr = trades.get((acct, t))
        if tr: items.append((tr[0], t, tr[1]))
    a, b = walk_a(items), walk_b(items)
    route_rows.append({'key': key, 'n': len(items), 'dd_a': str(a), 'dd_b': str(b), 'ledger_dd_all': r.get('dd_all')})
    fader_items[acct + '|' + magic].extend(items)
fader_rows = []
for key, items in fader_items.items():
    a, b = walk_a(items), walk_b(items)
    fader_rows.append({'key': key, 'n': len(items), 'dd_a': str(a), 'dd_b': str(b)})

def count(rows, minn=0):
    rs = [x for x in rows if x['n'] >= minn]
    return len(rs), sum(1 for x in rs if x['dd_a'] != x['dd_b'])

print('routes with ledger dd_all equal to walk A:', sum(1 for x in route_rows if x['ledger_dd_all'] is not None and D(x['ledger_dd_all']) == D(x['dd_a'])), 'of', len(route_rows))
print('split rows (all)      rows %d, convention changes %d' % count(route_rows))
print('split rows (50+)      rows %d, convention changes %d' % count(route_rows, 50))
print('faders (all)          rows %d, convention changes %d' % count(fader_rows))
print('faders (50+)          rows %d, convention changes %d' % count(fader_rows, 50))
for key in ('261122417',):
    for x in route_rows + fader_rows:
        if key in x['key'] and '|' in x['key'] and x['key'].split('|')[1] == key:
            print('  ', x['key'], 'n', x['n'], 'A', x['dd_a'], 'B (same second)', x['dd_b'])
json.dump({'routes': route_rows, 'faders': fader_rows}, open(out_json, 'w'))
