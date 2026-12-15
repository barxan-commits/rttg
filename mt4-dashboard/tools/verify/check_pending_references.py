"""Where are the outstanding historical ticket references? (brief: 'investigate the 803 outstanding references without inventing missing trades')
Reads a frozen generation read-only (trade files, open_now.csv.gz) and the reference ledger (account, ticket, evidence). Writes nothing but a JSON summary.
It never creates a trade, a fill or a P/L figure: it only looks whether a reference is in the published data and whether any loaded order's comment cites it.
Usage: python3 -I check_pending_references.py <gen files dir> <ticket_layers.csv> <pending_counts.csv or ''> <out.json>"""
import csv, gzip, json, re, sys
from collections import Counter, defaultdict
from pathlib import Path

files_dir, ledger_csv, pending_csv, out_json = sys.argv[1:5]
ref_re = re.compile(r'#[A-Za-z]*(\d{6,})(?:\[(?:sl|tp|so)\])?\s*$', re.I)

closed, cited, last_ticket = {}, Counter(), {}
for f in sorted(Path(files_dir).iterdir()):
    n = f.name
    if not (n.startswith('trades_') or n.startswith('archive_trades_')) or not n.endswith('.csv.gz'):
        continue
    with gzip.open(f, 'rt', encoding='utf-8', newline='') as fh:
        for r in csv.DictReader(fh):
            if r.get('type') not in ('BUY', 'SELL'):
                continue
            closed[(r['account'], r['ticket'])] = (r['open_time'], r['magic'])
            m = ref_re.search(r.get('comment') or '')
            if m:
                cited[m.group(1)[-10:]] += 1
openp = {}
op = Path(files_dir) / 'open_now.csv.gz'
if op.exists():
    with gzip.open(op, 'rt', encoding='utf-8', newline='') as fh:
        for r in csv.DictReader(fh):
            if r.get('ticket'):
                openp[(r['account'], r['ticket'])] = r.get('magic', '')
ledger = [(r['account'], r['ticket'], r.get('evidence', '')) for r in csv.DictReader(open(ledger_csv, encoding='utf-8-sig', newline=''))]
absent = [x for x in ledger if (x[0], x[1]) not in closed]
in_open = [x for x in absent if (x[0], x[1]) in openp]
cited_hits = [x for x in absent if cited.get(x[1], 0)]
by_acc = Counter(a for a, _, _ in absent)
by_ev = Counter(e for _, _, e in absent)
out = {'ledger': len(ledger), 'absent_from_closed': len(absent), 'present_in_open_positions': len(in_open),
       'cited_by_a_loaded_order_comment': len(cited_hits), 'by_evidence': dict(by_ev), 'accounts': len(by_acc),
       'top_accounts': by_acc.most_common(5)}
if pending_csv:
    hinted = unknown = 0
    rows = 0
    for r in csv.DictReader(open(pending_csv, encoding='utf-8-sig', newline='')):
        v = int(r['unconfirmed_references'])
        if r['magic_hint'] == 'unknown': unknown += v
        else: hinted += v; rows += 1
    out['pending_counts_csv'] = {'hinted': hinted, 'rows_with_hint': rows, 'unknown_magic': unknown, 'total': hinted + unknown}
print(json.dumps(out, indent=1))
json.dump(out, open(out_json, 'w'), indent=1)
