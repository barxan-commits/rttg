"""How old are the open-position snapshots of a generation? Read straight from open_now.csv.gz (no page involved, nothing is inferred or written).
Per account the snapshot time is the newest `last_seen` of its rows; ages are measured against the newest snapshot of the same generation (never against a wall clock, so the two PCs'
time zones cannot matter: HOME and VPS write the same clock kind). Classes the page uses: current = within 1 h of the newest snapshot, behind = 1 h to 24 h, stale = more than 24 h.
usage: python3 -I open_age_check.py <generation files dir> [--json]"""
import csv, gzip, json, sys
from datetime import datetime
from collections import defaultdict
files = sys.argv[1]
P = lambda s: datetime.strptime(s.strip(), '%Y.%m.%d %H:%M:%S')
rows = defaultdict(int); newest = {}
with gzip.open(files + '/open_now.csv.gz', 'rt', encoding='utf-8-sig', newline='') as fh:
    for r in csv.DictReader(fh):
        a = r['account']; rows[a] += 1
        try: t = P(r['last_seen'])
        except Exception: continue
        if a not in newest or t > newest[a]: newest[a] = t
top = max(newest.values())
cls = {'current': [], 'behind': [], 'stale': []}
for a, t in newest.items():
    age = (top - t).total_seconds() / 3600
    cls['current' if age <= 1 else 'behind' if age <= 24 else 'stale'].append((a, age))
out = {'newest_snapshot': top.strftime('%Y.%m.%d %H:%M:%S'), 'accounts_with_rows': len(rows), 'rows': sum(rows.values()),
       'no_readable_time': sorted(set(rows) - set(newest))}
for k, v in cls.items(): out[k] = {'accounts': len(v), 'rows': sum(rows[a] for a, _ in v)}
out['oldest'] = [{'account': a, 'days_behind': round(age / 24, 1), 'rows': rows[a]} for a, age in sorted(cls['stale'], key=lambda x: -x[1])[:6]]
if '--json' in sys.argv: print(json.dumps(out))
else:
    print('newest snapshot of the generation %s; %d accounts with open rows, %d rows' % (out['newest_snapshot'], out['accounts_with_rows'], out['rows']))
    for k in ('current', 'behind', 'stale'): print('  %-8s %3d accounts, %5d rows' % (k, out[k]['accounts'], out[k]['rows']))
    if out['no_readable_time']: print('  rows without a readable time:', out['no_readable_time'])
    print('  oldest:', ', '.join('%s %.1f days (%d rows)' % (o['account'], o['days_behind'], o['rows']) for o in out['oldest']))
