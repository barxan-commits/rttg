"""Where do the outstanding historical references stand on a generation? (account + ticket identities only; nothing here creates a trade, a fill or a P/L figure)
For every reference identity of a ledger (account, ticket, optional evidence class): how many rows of the CURRENT trade files carry it, whether an ARCHIVE trade file or an open position
carries it, the closed net of the ones that are published, and the movement against an earlier generation (a list of accounts + tickets that were absent there).
Optional independent membership test: a CSV of SHA-256 hashes of the ASCII text '<account>:<ticket>' (no spaces, no line ending) with the flag expected on one cited snapshot.
The flag applies to that snapshot only; on another generation movement is reported, never forced to match.
Optional per-terminal totals fixture (terminal, old_candidates, now_confirmed, absent, confirmed_net) is compared by terminal name taken from status_all.txt of the same generation.
Usage: python3 -I reference_movement.py <gen files dir> <ledger csv> <out.json> [--hashes hashes.csv] [--totals totals.csv] [--earlier-absent absent.json]"""
import argparse, csv, gzip, hashlib, json, re
from collections import Counter, defaultdict
from decimal import Decimal as D
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('files'); ap.add_argument('ledger'); ap.add_argument('out')
ap.add_argument('--hashes'); ap.add_argument('--totals'); ap.add_argument('--earlier-absent')
a = ap.parse_args()
files = Path(a.files)

cur_rows = Counter(); arch_rows = Counter(); trade = {}
for p in sorted(files.iterdir()):
    n = p.name
    is_cur = n.startswith('trades_') and n.endswith('.csv.gz'); is_arch = n.startswith('archive_trades_') and n.endswith('.csv.gz')
    if not (is_cur or is_arch): continue
    with gzip.open(p, 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh):
            if (r.get('type') or '').strip().upper() not in ('BUY', 'SELL'): continue
            k = (r['account'], r['ticket'])
            (cur_rows if is_cur else arch_rows)[k] += 1
            trade.setdefault(k, (r['magic'], r['close_time'], D(r['net_profit'])))
open_keys = set()
op = files / 'open_now.csv.gz'
if op.exists():
    with gzip.open(op, 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh):
            if r.get('ticket'): open_keys.add((r['account'], r['ticket']))
term_of = {}
st = files / 'status_all.txt'
if st.exists():
    for block in re.split(r'(?m)^#FILE: ', st.read_text(encoding='utf-8', errors='replace')):
        t = re.search(r'(?m)^Terminal: (.+)$', block); ac = re.search(r'(?m)^Account: (\d+)$', block)
        if t and ac: term_of.setdefault(ac.group(1), t.group(1).strip())

ledger = [(r['account'], r['ticket'], r.get('evidence', '')) for r in csv.DictReader(open(a.ledger, encoding='utf-8-sig', newline=''))]
res = {'ledger_rows': len(ledger)}
status = {}
for acc, tk, ev in ledger:
    k = (acc, tk)
    status[k] = {'current_rows': cur_rows.get(k, 0), 'archive_rows': arch_rows.get(k, 0), 'open': k in open_keys}
pub = [k for k, s in status.items() if s['current_rows'] or s['archive_rows']]
res.update({'published': len(pub), 'published_exactly_once_in_current_files': sum(1 for k in pub if status[k]['current_rows'] == 1 and not status[k]['archive_rows']),
            'published_in_current_files_more_than_once': sum(1 for k in pub if status[k]['current_rows'] > 1),
            'published_archive_only': sum(1 for k in pub if not status[k]['current_rows']),
            'absent_from_closed': len(ledger) - len(pub), 'absent_but_open': sum(1 for k, s in status.items() if not (s['current_rows'] or s['archive_rows']) and s['open'])})
if a.earlier_absent:
    prior = {(x[0], x[1]) for x in json.load(open(a.earlier_absent))}
    now_pub = [k for k in prior if status.get(k) and (status[k]['current_rows'] or status[k]['archive_rows'])]
    res['earlier_absent'] = len(prior); res['earlier_absent_now_published'] = len(now_pub); res['earlier_absent_still_absent'] = len(prior) - len(now_pub)
    res['earlier_absent_now_published_net'] = str(sum(trade[k][2] for k in now_pub))
    res['earlier_absent_now_published_by_account'] = dict(Counter(k[0] for k in now_pub))
    still = [k for k in prior if k not in set(now_pub)]
    res['earlier_absent_still_absent_by_account'] = dict(Counter(k[0] for k in still))
    ev_of = {(x[0], x[1]): x[2] for x in ledger}
    res['earlier_absent_still_absent_by_evidence'] = dict(Counter(ev_of.get(k, '') for k in still))
    res['earlier_absent_now_published_by_evidence'] = dict(Counter(ev_of.get(k, '') for k in now_pub))
if a.hashes:
    exp = {}
    for r in csv.DictReader(open(a.hashes, encoding='utf-8-sig', newline='')):
        exp[r['sha256_account_colon_ticket']] = int(r[[c for c in r if c.startswith('expected')][0]])
    h = {}
    for acc, tk, ev in ledger: h[hashlib.sha256(('%s:%s' % (acc, tk)).encode('ascii')).hexdigest()] = (acc, tk)
    members = [x for x in h if x in exp]
    flag1 = [x for x in members if exp[x] == 1]; flag0 = [x for x in members if exp[x] == 0]
    agree = sum(1 for x in members if (exp[x] == 1) == bool(status[h[x]]['current_rows'] or status[h[x]]['archive_rows']))
    res['hash_file'] = {'hashes': len(exp), 'flag_1': sum(1 for v in exp.values() if v == 1), 'flag_0': sum(1 for v in exp.values() if v == 0),
                        'ledger_identities_found_in_hash_file': len(members), 'hashes_with_no_ledger_identity': len(set(exp) - set(h)),
                        'expected_flag_equals_this_generation': agree, 'expected_flag_differs': len(members) - agree,
                        'expected_1_now_absent': sum(1 for x in flag1 if not (status[h[x]]['current_rows'] or status[h[x]]['archive_rows'])),
                        'expected_0_now_published': sum(1 for x in flag0 if (status[h[x]]['current_rows'] or status[h[x]]['archive_rows']))}
    # the identities that belong to the hash file (the 803): their own movement
    mine = [h[x] for x in members]
    res['hash_set_published'] = sum(1 for k in mine if status[k]['current_rows'] or status[k]['archive_rows'])
    res['hash_set_published_net'] = str(sum(trade[k][2] for k in mine if k in trade and (status[k]['current_rows'] or status[k]['archive_rows'])))
    res['hash_set_absent'] = len(mine) - res['hash_set_published']
    res['hash_set_published_exactly_once'] = sum(1 for k in mine if status[k]['current_rows'] == 1 and not status[k]['archive_rows'])
    res['hash_set_open'] = sum(1 for k in mine if status[k]['open'])
    res['hash_set_by_terminal'] = {}
    if a.totals:
        tot = {r['terminal']: r for r in csv.DictReader(open(a.totals, encoding='utf-8-sig', newline=''))}
        agg = defaultdict(lambda: [0, 0, 0, D(0)])
        for acc, tk in mine:
            t = term_of.get(acc, '(unknown terminal)'); s = status[(acc, tk)]; isp = bool(s['current_rows'] or s['archive_rows'])
            agg[t][0] += 1; agg[t][1] += isp; agg[t][2] += (not isp)
            if isp: agg[t][3] += trade[(acc, tk)][2]
        rows = []
        for t in sorted(set(tot) | set(agg)):
            f = tot.get(t); m = agg.get(t, [0, 0, 0, D(0)])
            rows.append({'terminal': t, 'fixture': None if not f else {'old': int(f['old_candidates']), 'confirmed': int(f['now_confirmed']), 'absent': int(f['absent']), 'net': f['confirmed_net']},
                         'here': {'old': m[0], 'confirmed': m[1], 'absent': m[2], 'net': str(m[3])},
                         'equal': bool(f) and int(f['old_candidates']) == m[0] and int(f['now_confirmed']) == m[1] and int(f['absent']) == m[2] and D(f['confirmed_net']) == m[3]})
        res['hash_set_by_terminal'] = rows
        res['terminals_equal'] = sum(1 for r in rows if r['equal']); res['terminals_total'] = len(rows)
json.dump(res, open(a.out, 'w'), indent=1)
for k, v in res.items():
    if k != 'hash_set_by_terminal': print('%-45s %s' % (k, v if not isinstance(v, dict) or len(v) < 8 else '{%d entries}' % len(v)))
for r in res.get('hash_set_by_terminal', []):
    print('  %-16s fixture %-48s here %s %s' % (r['terminal'], r['fixture'], r['here'], 'EQUAL' if r['equal'] else 'DIFFERENT'))
