"""Account activity from the raw closed-trade files only (no page involved, nothing inferred): for every account the newest close time over every trades_* / archive_trades_* file of a frozen
generation, then how many accounts closed a trade within 24 hours and within 7 days of the newest close of the whole generation, and how many were quiet for more than 7 days.
These are the figures `tools/probe_state.mjs` reads from the page (`activity`), so the two can be compared line by line. The reference time is the data's own newest close, never the clock of the machine.
usage: python3 -I activity_check.py <generation files dir> [--json]"""
import csv, gzip, glob, json, os, sys
from datetime import datetime
files = sys.argv[1]
P = lambda s: datetime.strptime(s.strip(), '%Y.%m.%d %H:%M:%S')
newest = {}; n_rows = 0
for p in sorted(glob.glob(os.path.join(files, 'trades_*.csv.gz')) + glob.glob(os.path.join(files, 'archive_trades_*.csv.gz'))):
    with gzip.open(p, 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh):
            if r.get('type') not in ('BUY', 'SELL'): continue
            try: t = P(r['close_time'])
            except Exception: continue
            a = r['account']; n_rows += 1
            if a not in newest or t > newest[a]: newest[a] = t
ref = max(newest.values())
h = lambda t: (ref - t).total_seconds() / 3600
out = {'accounts_with_closed_trades': len(newest), 'newest_close': ref.strftime('%Y-%m-%dT%H:%M:%S'), 'last_24h': sum(1 for t in newest.values() if h(t) <= 24), 'last_7d': sum(1 for t in newest.values() if h(t) <= 168),
       'quiet_over_7d': sum(1 for t in newest.values() if h(t) > 168), 'rows_read': n_rows}
print(json.dumps(out) if '--json' in sys.argv else '%d accounts with closed trades; newest close %s; closed a trade within 24 h: %d, within 7 days: %d, quiet for more than 7 days: %d (%d trade rows read, current and archive copies)' % (out['accounts_with_closed_trades'], out['newest_close'], out['last_24h'], out['last_7d'], out['quiet_over_7d'], n_rows))
