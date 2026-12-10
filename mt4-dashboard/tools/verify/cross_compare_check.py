"""Cross-account Compare on its COMMON window, against the independent ledger.

usage: python3 -I cross_compare_check.py <out_dir> <feed_dir> <roster_json>        (out_dir holds cross_surfaces.json from cross_collect.mjs)
Exit code 1 on any failure.

For every pair of routes of two different accounts the Compare panel counts the orders of both inside the common window of the two accounts
(selected dates limited to what both accounts have loaded: first open .. last close of each account's trades; account snapshots would widen it, none are in a trade-only feed).
This check derives that window from the data files (not from the dashboard), runs the ledger limited to it, and asserts:
  * the window the dashboard used is the derived one, to the second, and the panel's window row shows it
  * every common-window row (matched parents, matched master / first-copy net, capture, linked legs, net of all orders, closed DD and net / closed DD of the matched first copies,
    all-order closed DD) equals the ledger of that window
  * every whole-period row (net / closed DD of all orders, coverage on the card) equals the ledger of the whole period
  * a pair that threw is a failure
"""
import json, re, subprocess, sys, tempfile, os
from datetime import datetime, timezone
here = os.path.dirname(os.path.abspath(__file__))
out_dir, feed, roster = sys.argv[1], sys.argv[2], sys.argv[3]
S = json.load(open(out_dir + '/cross_surfaces.json'))
bad = []; checks = 0
def fail(m): bad.append(m)
def ok(c, m):
    global checks; checks += 1
    if not c: fail(m)

def ledger(*extra):
    f = tempfile.NamedTemporaryFile(suffix='.json', delete=False); f.close()
    subprocess.run([sys.executable, '-I', here + '/ledger2.py', feed, roster, f.name] + list(extra), check=True, stdout=subprocess.DEVNULL)
    d = json.load(open(f.name)); os.unlink(f.name); return d

def stamp(ms): return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime('%Y.%m.%d %H:%M:%S')

def num(s):
    if s is None: return None
    t = str(s).replace('−', '-').replace(',', '').replace('$', '').replace('%', '').strip()
    m = re.match(r'^-?\d+(?:\.\d+)?', t)
    return float(m.group(0)) if m else None
def close(a, b, t=0.0051):
    if a is None or b is None: return a is None and b is None
    return abs(a - b) <= t

EMPTY = {'n': 0, 'net_all': '0', 'matched_parents': 0, 'master_net': '0', 'first_net': '0', 'legs_net': '0', 'dd': '0', 'dd_all': '0', 'net_dd': None, 'net_dd_all': None,
         'capture': None, 'capture_all': None, 'capture_note': 'No matched master trades', 'cov_eligible': 0, 'cov_copied': 0,
         'buckets': {k: {'n': 0, 'net': '0', 'tickets': []} for k in ('first', 'rep', 'pw', 'xm', 'pwonly', 'xo', 'await', 'pre', 'unres', 'other')}}

base = ledger()
print('data windows (from the files):', {a: (w['lo'], w['hi']) for a, w in base['accounts'].items()})
# every account that has an eligible route (roster fader with orders and an assigned master) must be in a pair with every other such account
rf = {(e['a'], str(e['m'])) for e in json.load(open(roster, encoding='utf-8'))['faders']}
elig = {}
for k, r in base['routes'].items():
    a, m, sa, sm = k.split('|')
    if r['n'] > 0 and sa != '' and (a, m) in rf: elig.setdefault(a, []).append((r['n'], k))
want = len(elig) * (len(elig) - 1) // 2
SAMPLED = 'accountsWithEligibleRoutes' in S      # staging_cross.mjs: a chosen spread of pairs, not every pair (one independent ledger run per pair)
if SAMPLED:
    ok(S['accountsWithEligibleRoutes'] == len(elig), 'accounts with eligible routes: dashboard %s vs ledger %d' % (S['accountsWithEligibleRoutes'], len(elig)))
    ok(len(S['pairs']) >= 1, 'no cross-account pair was built')
    print('sampled mode: %d pairs of %d possible' % (len(S['pairs']), want))
else:
    ok(len(S['pairs']) == want, 'cross-account pairs: %d built, %d expected for %d accounts with eligible routes (%s)' % (len(S['pairs']), want, len(elig), ', '.join(sorted(elig))))
    seen = {a for rec in S['pairs'] for a in rec['accounts']}
    ok(len(elig) < 2 or seen == set(elig), 'cross-account pairs leave out accounts with eligible routes: %s' % sorted(set(elig) - seen))
rows_done = 0
for rec in S['pairs']:
    k1, k2 = rec['keys']; a1, a2 = rec['accounts']; label = '%s ~ %s' % (k1.replace('|', '/'), k2.replace('|', '/'))
    if 'error' in rec: fail('%s: the Compare panel threw: %s' % (label, rec['error'][:160])); continue
    lo = max(base['accounts'][a1]['lo'], base['accounts'][a2]['lo']); hi = min(base['accounts'][a1]['hi'], base['accounts'][a2]['hi'])
    if lo > hi:
        ok(rec['win'] is None, '%s: no common window exists but the dashboard used %s' % (label, rec['win'])); print('  %-70s no common window (as expected)' % label[:70]); continue
    ok(rec['win'] is not None and stamp(rec['win'][0]) == lo and stamp(rec['win'][1]) == hi, '%s: window used by the dashboard %s vs derived from the data %s' % (label, [stamp(x) for x in rec['win']] if rec['win'] else None, (lo, hi)))
    win = ledger('', '', lo, hi)['routes']
    rows = rec['rows']; wrow = rows.get('Comparison window') or ['', '']
    dash = lambda x: x[:16].replace('.', '-')   # the panel writes the window as 2026-10-21 16:00
    ok(dash(lo) in wrow[0] and dash(hi) in wrow[0], '%s: the Comparison window row shows %r, expected %s -> %s' % (label, wrow[0], dash(lo), dash(hi)))
    for i, k in enumerate((k1, k2)):
        g = lambda lab: (rows.get(lab) or [None, None])[i]
        W = base['routes'].get(k); R = win.get(k, EMPTY)
        ok(W is not None, '%s: route %s is not in the whole-period ledger' % (label, k))
        if W is None: continue
        mp = R['matched_parents']
        need = lambda lab: ok(g(lab) is not None, '%s %s: required row "%s" is missing' % (label, k.split('|')[1], lab))
        for lab in ('Net · all orders', 'Closed drawdown · all orders', 'Net ÷ closed drawdown · all orders', 'Closed drawdown · matched first copies', 'Net ÷ closed drawdown · matched first copies', 'Master trades matched', 'Matched first-copy net'): need(lab)
        # whole selected period (the card's own numbers)
        ok(close(num(g('Net · all orders')), float(W['net_all'])), '%s %s: net all orders %r vs ledger %s' % (label, k.split('|')[1], g('Net · all orders'), W['net_all']))
        ok(close(num(g('Closed drawdown · all orders')), -float(W['dd_all'])), '%s %s: all-order closed DD %r vs ledger %s' % (label, k.split('|')[1], g('Closed drawdown · all orders'), W['dd_all']))
        ok(close(num(g('Net ÷ closed drawdown · all orders')), W['net_dd_all']), '%s %s: all-order net/DD %r vs ledger %r' % (label, k.split('|')[1], g('Net ÷ closed drawdown · all orders'), W['net_dd_all']))
        w = g('Whole selected dates (as on the card)')
        if w and W['cov_eligible']:
            m = re.search(r'(\d+) eligible · (\d+) copied', w); ok(bool(m) and int(m.group(1)) == W['cov_eligible'] and int(m.group(2)) == W['cov_copied'], '%s %s: card coverage %r vs ledger %s eligible · %s copied' % (label, k.split('|')[1], w[:50], W['cov_eligible'], W['cov_copied']))
        # common window
        ok(num(g('Master trades matched')) == mp, '%s %s: master trades matched %r vs ledger (window) %s' % (label, k.split('|')[1], g('Master trades matched'), mp))
        ok(close(num(g('Matched master net')), float(R['master_net']) if mp else None), '%s %s: matched master net %r vs %s' % (label, k.split('|')[1], g('Matched master net'), R['master_net']))
        ok(close(num(g('Matched first-copy net')), float(R['first_net']) if mp else None), '%s %s: matched first-copy net %r vs %s' % (label, k.split('|')[1], g('Matched first-copy net'), R['first_net']))
        cap = g('Loss captured %')
        if R['capture'] is not None: ok(close(num(cap), R['capture'], 0.051), '%s %s: loss captured %r vs ledger %.2f' % (label, k.split('|')[1], cap, R['capture']))
        else: ok(cap is not None and cap.startswith(R['capture_note']), '%s %s: capture note %r vs ledger %r' % (label, k.split('|')[1], cap, R['capture_note']))
        lg = g('Linked legs $: repeats / PREWIN / extras')
        if lg:
            parts = [num(x) for x in lg.split('/')]
            if len(parts) == 3: ok(all(close(a, float(R['buckets'][b]['net'])) for a, b in zip(parts, ('rep', 'pw', 'xm'))), '%s %s: linked legs %r vs ledger %s' % (label, k.split('|')[1], lg, [R['buckets'][b]['net'] for b in ('rep', 'pw', 'xm')]))
        ok(close(num(g('Net of ALL closed orders (common dates)')), float(R['net_all'])), '%s %s: net of all closed orders (common dates) %r vs ledger %s' % (label, k.split('|')[1], g('Net of ALL closed orders (common dates)'), R['net_all']))
        ok(close(num(g('Closed drawdown · matched first copies')), -float(R['dd']) if mp else None), '%s %s: first-copy closed DD %r vs ledger %s' % (label, k.split('|')[1], g('Closed drawdown · matched first copies'), R['dd']))
        ok(close(num(g('Net ÷ closed drawdown · matched first copies')), R['net_dd']), '%s %s: first-copy net/DD %r vs ledger %r' % (label, k.split('|')[1], g('Net ÷ closed drawdown · matched first copies'), R['net_dd']))
        ac = g('All closed orders: average win / loss · closed drawdown (common dates)')
        if ac and R['n']:
            m = re.search(r'DD (\S+)', ac); ok(bool(m) and close(num(m.group(1)), -float(R['dd_all'])), '%s %s: all-order closed DD (common dates) %r vs ledger %s' % (label, k.split('|')[1], ac, R['dd_all']))
        rows_done += 1
    print('  %-70s window %s -> %s' % (label[:70], lo, hi))
print('\n%d pairs, %d route sides compared, %d checks, %d failures' % (len(S['pairs']), rows_done, checks, len(bad)))
ok(not S['errors'], 'page errors: %s' % S['errors'][:2])
for b in bad[:30]: print('FAIL', b[:280])
sys.exit(1 if bad else 0)
