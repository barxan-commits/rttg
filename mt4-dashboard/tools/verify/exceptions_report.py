"""Per-route account of the reviewer's exception groups (route_exceptions.csv: 40 formerly Feed-only + 60 formerly Roster-only routes).

usage: python3 -I exceptions_report.py <route_exceptions.csv> <ledger_0952.json> <ledger_1312.json> <ledger_now.json> <surfaces_now.json> <out_dir>

Per group (receiver account, fader magic, source account, master magic): orders and net in the original 09:52Z release-session ledger, in the reviewer's 13:12Z CSV, in an independent
ledger of the 13:12Z generation and in the ledger of the generation checked now, what the Feed row, the Roster card and the workbook row of that generation show (observed / unverified label,
settings wording), whether Compare is offered, and the reviewer's disposition. Also: key set substitutions between the generations, routes that appeared or vanished, and every group whose amounts changed.
Writes exceptions_report.csv and exceptions_report.md; prints the summary. Exit code 1 when a group of the CSV is missing from the ledger of the generation checked now.
"""
import csv, json, os, sys
from decimal import Decimal as D
exc_file, l0952, l1312, lnow, surf_file, out = sys.argv[1:7]
os.makedirs(out, exist_ok=True)
EX = list(csv.DictReader(open(exc_file, encoding='utf-8-sig')))
L0 = json.load(open(l0952))['routes']; LA = json.load(open(l1312))['routes']; LB = json.load(open(lnow))['routes']
S = json.load(open(surf_file))
key = lambda r: '|'.join([r['receiver'], r['fader'], r['source'], r['master']])
nets = lambda L, k: (L[k]['n'], round(float(D(L[k]['net_all'])), 2)) if k in L else (None, None)
bk = lambda L, k: {b: v['n'] for b, v in L[k]['buckets'].items() if v['n']} if k in L else {}
rows = []; missing = []
for r in EX:
    k = key(r); n0, x0 = nets(L0, k); nA, xA = nets(LA, k); nB, xB = nets(LB, k)
    if k not in LB: missing.append(k)
    card = S['roster'].get(k) or {}
    feed = (S['feed']['rows'].get(k) or {})
    cmp_pairs = [pk for pk, v in S['compare'].items() if k in (v.get('keys') or [])]
    rows.append({
        'formerly': r['surface'], 'receiver': r['receiver'], 'fader': r['fader'], 'source': r['source'] or 'unassigned', 'master': r['master'] or '—',
        'orders_0952': n0, 'net_0952': x0, 'orders_1312_csv': int(r['orders']), 'net_1312_csv': float(r['net']), 'orders_1312_ledger': nA, 'net_1312_ledger': xA, 'orders_now': nB, 'net_now': xB,
        'matched_parents_now': LB[k]['matched_parents'] if k in LB else None, 'buckets_now': json.dumps(bk(LB, k), sort_keys=True),
        'feed_orders_now': (feed.get('Orders') if feed else 'NOT ON FEED'), 'card_name_now': (card.get('name') or 'NO CARD')[-110:], 'card_settings_chip': next((c for c in card.get('chips', []) if c.startswith('Settings:')), ''),
        'compare_now': ('in %d pair(s)' % len(cmp_pairs)) if cmp_pairs else ('not offered (no assigned source)' if not r['source'] else 'NOT IN ANY PAIR'),
        'disposition_reviewer': r['disposition'], 'comment_patterns': r['common_comment_patterns'][:160],
    })
with open(out + '/exceptions_report.csv', 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
with open(out + '/exceptions_report.md', 'w') as fh:
    fh.write('| formerly | route (receiver/fader ← source/master) | orders 09:52 → 13:12 → now | net 09:52 → 13:12 → now | label now | Compare |\n|---|---|---|---|---|---|\n')
    for x in rows:
        fh.write('| %s | %s/%s ← %s/%s | %s → %s → %s | %s → %s → %s | %s | %s |\n' % (x['formerly'], x['receiver'], x['fader'], x['source'], x['master'], x['orders_0952'], x['orders_1312_ledger'], x['orders_now'], x['net_0952'], x['net_1312_ledger'], x['net_now'], x['card_name_now'][-70:], x['compare_now']))
# summary
print('groups in the reviewer file: %d (%d formerly Feed-only, %d formerly Roster-only)' % (len(EX), sum(1 for r in EX if r['surface'] == 'feed_only'), sum(1 for r in EX if r['surface'] == 'roster_only')))
print('keys: 09:52Z ledger %d · 13:12Z ledger %d · now %d · identical 09:52=13:12: %s · identical 13:12=now: %s' % (len(L0), len(LA), len(LB), set(L0) == set(LA), set(LA) == set(LB)))
print('substitutions / new / vanished routes 09:52Z -> 13:12Z: +%d -%d · 13:12Z -> now: +%d -%d' % (len(set(LA) - set(L0)), len(set(L0) - set(LA)), len(set(LB) - set(LA)), len(set(LA) - set(LB))))
print('groups of the reviewer file missing from the ledger now: %d %s' % (len(missing), missing[:3]))
print('reviewer CSV keys vs the 09:52Z ledger: %d of %d present' % (sum(1 for r in EX if key(r) in L0), len(EX)))
for surf in ('feed_only', 'roster_only'):
    ks = [key(r) for r in EX if r['surface'] == surf]
    t = lambda L: (sum(L[k]['n'] for k in ks if k in L), round(sum(float(D(L[k]['net_all'])) for k in ks if k in L), 2))
    print('%-11s %2d groups  09:52Z %s · 13:12Z csv (%d, %.2f) · 13:12Z ledger %s · now %s' % (surf, len(ks), t(L0), sum(int(r['orders']) for r in EX if r['surface'] == surf), sum(float(r['net']) for r in EX if r['surface'] == surf), t(LA), t(LB)))
ch = [x for x in rows if (x['orders_1312_ledger'], x['net_1312_ledger']) != (x['orders_now'], x['net_now'])]
print('groups whose amounts changed between 13:12Z and now: %d' % len(ch))
for x in ch: print('   %s/%s <- %s/%s: orders %s -> %s, net %s -> %s' % (x['receiver'], x['fader'], x['source'], x['master'], x['orders_1312_ledger'], x['orders_now'], x['net_1312_ledger'], x['net_now']))
unas = [x for x in rows if x['source'] == 'unassigned']
print('unassigned groups: %d (%d formerly Feed-only, %d formerly Roster-only), orders %d, net %.2f' % (len(unas), sum(1 for x in unas if x['formerly'] == 'feed_only'), sum(1 for x in unas if x['formerly'] == 'roster_only'), sum(x['orders_now'] or 0 for x in unas), sum(x['net_now'] or 0 for x in unas)))
print('feed rows shown now: %d of %d groups' % (sum(1 for x in rows if x['feed_orders_now'] != 'NOT ON FEED'), len(rows)))
print('cards shown now: %d of %d groups; "Observed copy" cards: %d; cards that say "unverified: no recognised copy orders": %d' % (sum(1 for x in rows if x['card_name_now'] != 'NO CARD'), len(rows), sum(1 for x in rows if 'Observed copy' in x['card_name_now']), sum(1 for x in rows if 'unverified: no recognised copy orders' in x['card_name_now'])))
sys.exit(1 if missing else 0)
