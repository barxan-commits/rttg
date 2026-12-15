"""Independent check of the 'previously recovered closes' statement of the brief (Separate check on broker history).
Reads the frozen generation (trade files only, read-only) and two files supplied earlier (reference ledger, broker evidence).
Usage: python3 -I check_recovered.py <gen files dir> <ticket_layers.csv> <P411_confirmed_312.csv> <out.json>
Never writes a trade anywhere; prints counts and differences."""
import csv, gzip, json, sys
from collections import Counter, defaultdict
from decimal import Decimal as D
from pathlib import Path

files_dir, ledger_csv, evid_csv, out_json = sys.argv[1:5]

# unique closed trades by (account, ticket); first row kept, differing copies counted
trades, dup, conflict = {}, 0, 0
for f in sorted(Path(files_dir).iterdir()):
    n = f.name
    if not (n.startswith('trades_') or n.startswith('archive_trades_')) or not n.endswith('.csv.gz'):
        continue
    with gzip.open(f, 'rt', encoding='utf-8', newline='') as fh:
        for r in csv.DictReader(fh):
            if r.get('type') not in ('BUY', 'SELL'):
                continue
            k = (r['account'], r['ticket'])
            row = (r['magic'], r['close_time'], r['open_time'], r['symbol'], r['type'], r['net_profit'])
            if k in trades:
                dup += 1
                if trades[k] != row:
                    conflict += 1
            else:
                trades[k] = row
print('unique closed trades', len(trades), 'duplicate rows', dup, 'conflicting copies', conflict)

# reference ledger (tickets the earlier review still missed): which are in the published data now
ledger = []
with open(ledger_csv, encoding='utf-8-sig', newline='') as fh:
    for r in csv.DictReader(fh):
        ledger.append((r['account'], r['ticket'], r.get('evidence', '')))
present = [x for x in ledger if (x[0], x[1]) in trades]
absent = [x for x in ledger if (x[0], x[1]) not in trades]
net_present = sum(D(trades[(a, t)][5]) for a, t, _ in present)
print('ledger', len(ledger), 'in the data now', len(present), 'net', net_present, 'still absent', len(absent))
by_ev = Counter(e for _, _, e in absent)
print('still absent by evidence', dict(by_ev))
by_ev_pres = Counter(e for _, _, e in present)
print('now present by evidence', dict(by_ev_pres))
net_by_ev = defaultdict(D)
for a, t, e in present:
    net_by_ev[e] += D(trades[(a, t)][5])
print('net of the present tickets by evidence class', {k: str(v) for k, v in net_by_ev.items()})
nl = [x for x in present if x[2] != 'LOCAL_STATEMENT']
print('present with a journal/EA evidence class (not LOCAL_STATEMENT):', len(nl), 'net', sum(D(trades[(a, t)][5]) for a, t, _ in nl))
ok_fields = Counter()
for a, t, e in nl:
    ok_fields[trades[(a, t)][0]] += 1
print('those by magic: distinct', len(ok_fields))

# broker evidence file: field by field against the published rows
evid = list(csv.DictReader(open(evid_csv, encoding='utf-8-sig', newline='')))
mis = Counter()
net_evid = D(0)
net_pub = D(0)
missing = []
for r in evid:
    k = (r['account'], r['ticket'])
    if k not in trades:
        missing.append(k)
        continue
    magic, close, opn, sym, typ, net = trades[k]
    net_evid += D(r['net_profit'])
    net_pub += D(net)
    if r['magic'] != magic: mis['magic'] += 1
    if r['close_time'] != close: mis['close_time'] += 1
    if r['open_time'] != opn: mis['open_time'] += 1
    if r['symbol'] != sym: mis['symbol'] += 1
    if r['type'] != typ: mis['type'] += 1
    if D(r['net_profit']) != D(net): mis['net_profit'] += 1
print('evidence rows', len(evid), 'found in the published data', len(evid) - len(missing), 'missing', len(missing))
print('field mismatches (ticket matched):', dict(mis) or 'none')
print('net of the evidence rows', net_evid, ' net of the same tickets in the published data', net_pub)
by_acc = Counter(r['account'] for r in evid)
print('evidence by account', dict(by_acc))
json.dump({'unique': len(trades), 'dup': dup, 'conflict': conflict, 'ledger': len(ledger), 'present': len(present),
           'present_net': str(net_present), 'absent': len(absent), 'evidence_rows': len(evid), 'evidence_missing': len(missing),
           'field_mismatches': dict(mis), 'evidence_net': str(net_evid), 'published_net_same_tickets': str(net_pub),
           'absent_by_evidence': dict(by_ev), 'present_by_evidence': dict(by_ev_pres)}, open(out_json, 'w'), indent=1)
