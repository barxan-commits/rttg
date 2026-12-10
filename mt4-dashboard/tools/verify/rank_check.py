"""Ranking regression, checking half: the order of the Roster -> Faders list in every named sort, on the screen AND in the saved workbook, against the independent ledger.

usage: python3 -I rank_check.py <out_dir> <ledger2.json> [roster_json]      (out_dir holds rank_surfaces.json + rank_*.xlsx from rank_collect.mjs)
Exit code 1 on any failure.

What is asserted
  1. every route card on the screen is a route of the ledger (a populated route the ledger does not know is a FAIL, not skipped)
  2. for each of the 8 named sorts the whole list is sorted by the UNROUNDED ledger value of that sort's population, unknown values last in both directions
  3. the saved workbook lists the same routes in the same order as the screen, and its 'Roster order (Sort by)' info row names the sort
  4. the two chosen routes (default T15 7691 / 7692 -> master 2604172): their order in each sort equals the order of the ledger values; the all-order and matched-first-copy
     orders differ where the ledger says they differ; the six values (net, closed DD, net / closed DD, both populations) read back from Excel equal the ledger, unrounded
  5. the card tiles and the Compare rows show the same numbers as Excel (to the displayed rounding)
  6. a threshold on a named population keeps exactly the routes the ledger says it keeps, on the screen and in Excel
"""
import json, re, sys
from decimal import Decimal as D
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from read_xlsx import read

out_dir, ledger_file = sys.argv[1], sys.argv[2]
S = json.load(open(out_dir + '/rank_surfaces.json'))
L = json.load(open(ledger_file))['routes']
PAIR = S['pair']
bad = []; checks = 0
def fail(msg): bad.append(msg)
def ok(cond, msg):
    global checks
    checks += 1
    if not cond: fail(msg)

def val(r, fld):
    """ledger value used for ordering: (known, float)"""
    mp = r['matched_parents']
    if fld == 'net_dd':      return (r['net_dd'] is not None, r['net_dd'])
    if fld == 'net_dd_all':  return (r['net_dd_all'] is not None, r['net_dd_all'])
    if fld == 'first_net':   return (mp > 0, float(r['first_net']))
    if fld == 'net_all':     return (r['n'] > 0, float(r['net_all']))
    if fld == 'dd':          return (mp > 0, float(r['dd']))
    if fld == 'dd_all':      return (r['n'] > 0, float(r['dd_all']))
    raise KeyError(fld)

SORTS = {   # sort key -> (ledger field, direction: -1 highest first, +1 lowest first, population text expected in the sort label)
    'effFc': ('net_dd', -1, 'matched first copies'), 'effAll': ('net_dd_all', -1, 'all orders'),
    'netFc': ('first_net', -1, 'matched first copies'), 'netAll': ('net_all', -1, 'all closed orders'),
    'lossFc': ('first_net', +1, 'matched first copies'), 'lossAll': ('net_all', +1, 'all closed orders'),
    'ddFcLow': ('dd', +1, 'matched first copies'), 'ddAllLow': ('dd_all', +1, 'all orders')}

def tol(a, b): return 1e-9 * max(1.0, abs(a), abs(b))

def rval(k, fld):
    """a route the ledger does not know has no orders in the loaded data (idle roster entry): every measure is unknown for it; a populated one is flagged separately"""
    return val(L[k], fld) if k in L else (False, None)

def sorted_violations(keys, fld, direction):
    v = []
    for i in range(len(keys) - 1):
        ka, xa = rval(keys[i], fld); kb, xb = rval(keys[i + 1], fld)
        if not ka and kb: v.append('%s (unknown) is listed before %s (%.6g)' % (keys[i], keys[i + 1], xb)); continue
        if ka and kb and direction * (xa - xb) > tol(xa, xb): v.append('%s (%.6g) is listed before %s (%.6g)' % (keys[i], xa, keys[i + 1], xb))
    return v

def expected_pair_order(fld, direction):
    ks = list(PAIR); vs = [val(L[k], fld) for k in ks]
    if not vs[0][0] and vs[1][0]: return [ks[1], ks[0]], False
    if vs[0][0] and not vs[1][0]: return [ks[0], ks[1]], False
    if not vs[0][0] and not vs[1][0]: return None, True
    a, b = vs[0][1], vs[1][1]
    if abs(a - b) <= tol(a, b): return None, True      # a true tie: either order, the tie-break decides
    return ([ks[0], ks[1]] if direction * (a - b) < 0 else [ks[1], ks[0]]), False

def info_rows(wb):
    for name, rows in wb.items():
        for r in rows:
            if r and r[0] == 'Roster order (Sort by)': return {x[0]: (x[1] if len(x) > 1 else None) for x in rows if x}
    return {}

def roster_sheet(wb):
    name = [k for k in wb if k.startswith('Roster')][0]
    rows = wb[name]; H = {h: i for i, h in enumerate(rows[0])}
    return H, rows[1:]

def cell(row, H, h): return row[H[h]] if h in H and H[h] < len(row) else None
def close(a, b, t=1e-6):
    if a is None or b is None: return a is None and b is None
    return abs(float(a) - float(b)) <= t

def num(s):
    if s is None: return None
    t = str(s).replace('−', '-').replace(',', '').replace('$', '').replace('%', '').strip()
    m = re.match(r'^-?\d+(?:\.\d+)?', t)
    return float(m.group(0)) if m else None

# ---------------------------------------------------------------- 1-3: every sort, all routes
print('build', S['build'], '· pair', PAIR)
for sort, (fld, direction, pop) in SORTS.items():
    m = S['modes'][sort]; keys = m['all']['keys']
    ok(m['all']['sortKey'] == sort, '%s: the dashboard resolved the sort to %r' % (sort, m['all']['sortKey']))
    ok(pop in m['all']['label'], '%s: the sort label %r does not name its population (%r)' % (sort, m['all']['label'], pop))
    ok(pop in m['all']['ranked'] if sort != 'netAll' else 'all closed orders' in m['all']['ranked'], '%s: the "Ranked by" line %r does not name the population' % (sort, m['all']['ranked'][:90]))
    wb = read('%s/rank_%s_all.xlsx' % (out_dir, sort)); H, rows = roster_sheet(wb)
    xk = [r[H['Route key']] for r in rows]
    orders_of = {r[H['Route key']]: (cell(r, H, 'Orders') or 0) for r in rows}
    unknown = [k for k in keys if k not in L and orders_of.get(k, 1) > 0]    # idle roster entries (no order in the loaded data) are fine; a POPULATED route outside the ledger is not
    ok(not unknown, '%s: %d populated route card(s) the ledger does not know: %s' % (sort, len(unknown), unknown[:4]))
    idle = [k for k in keys if k not in L and k not in unknown]
    ok(len(set(keys)) == len(keys), '%s: a route is listed twice' % sort)
    v = sorted_violations(keys, fld, direction)
    ok(not v, '%s: %d ordering violation(s) on the screen, first: %s' % (sort, len(v), v[:2]))
    ok(xk == keys, '%s: the workbook rows are not the screen list in the same order (screen %d, workbook %d; first difference at %s)' % (sort, len(keys), len(xk), next((i for i, (a, b) in enumerate(zip(keys, xk)) if a != b), min(len(keys), len(xk)))))
    inf = info_rows(wb); ok(('Roster order (Sort by)' in inf) and m['all']['label'].split(':')[0] in str(inf.get('Roster order (Sort by)')), '%s: the workbook info row does not name the sort (%r)' % (sort, inf.get('Roster order (Sort by)')))
    # the workbook values for every route, unrounded
    for r in rows:
        k = r[H['Route key']]
        if k not in L: continue
        e = L[k]; mp = e['matched_parents']
        ok(close(cell(r, H, 'Net $ (all orders)'), float(e['net_all']), 1e-6), '%s: %s workbook net all orders %r vs ledger %s' % (sort, k, cell(r, H, 'Net $ (all orders)'), e['net_all']))
        ok(close(cell(r, H, 'Closed DD, all orders'), -float(e['dd_all']) if e['n'] else None, 1e-6), '%s: %s workbook all-order closed DD %r vs ledger %s' % (sort, k, cell(r, H, 'Closed DD, all orders'), e['dd_all']))
        ok(close(cell(r, H, 'Net ÷ closed DD, all orders'), e['net_dd_all'], 1e-9), '%s: %s workbook all-order net / DD %r vs ledger %r' % (sort, k, cell(r, H, 'Net ÷ closed DD, all orders'), e['net_dd_all']))
        ok(close(cell(r, H, 'Matched first-copy net $'), float(e['first_net']) if mp else None, 1e-6), '%s: %s workbook first-copy net %r vs ledger %s' % (sort, k, cell(r, H, 'Matched first-copy net $'), e['first_net']))
        ok(close(cell(r, H, 'Closed DD, matched first copies'), -float(e['dd']) if mp else None, 1e-6), '%s: %s workbook first-copy closed DD %r vs ledger %s' % (sort, k, cell(r, H, 'Closed DD, matched first copies'), e['dd']))
        ok(close(cell(r, H, 'Net ÷ closed DD, matched first copies'), e['net_dd'], 1e-9), '%s: %s workbook first-copy net / DD %r vs ledger %r' % (sort, k, cell(r, H, 'Net ÷ closed DD, matched first copies'), e['net_dd']))
    print('%-9s %4d route cards (%d with orders, %d idle): screen sorted %s · workbook order %s' % (sort, len(keys), len(keys) - len(idle), len(idle), 'OK' if not v else 'FAIL(%d)' % len(v), 'identical' if xk == keys else 'DIFFERENT'))

# ---------------------------------------------------------------- 4-5: the pair
print()
print('pair order per sort (screen · workbook) with the values read back from Excel')
orders = {}
for sort, (fld, direction, pop) in SORTS.items():
    m = S['modes'][sort]['pair']; got = [k for k in m['keys'] if k in PAIR]
    wb = read('%s/rank_%s_pair.xlsx' % (out_dir, sort)); H, rows = roster_sheet(wb)
    xk = [r[H['Route key']] for r in rows]; xs = [k for k in xk if k in PAIR]
    exp, tie = expected_pair_order(fld, direction)
    ok(len(got) == 2, '%s: the pair selection shows %d of the 2 routes' % (sort, len(got)))
    ok(xk == m['keys'], '%s: pair workbook rows differ from the pair screen list' % sort)
    if exp is not None: ok(got == exp and xs == exp, '%s: pair order screen %s / workbook %s, ledger says %s' % (sort, [g.split('|')[1] for g in got], [g.split('|')[1] for g in xs], [g.split('|')[1] for g in exp]))
    orders[sort] = [g.split('|')[1] for g in got]
    print('  %-9s %-38s %s' % (sort, ' > '.join(orders[sort]) + ('  (tie)' if tie else ''), ''))
    byk = {r[H['Route key']]: r for r in rows}
    for k in PAIR:
        e = L[k]; mp = e['matched_parents']; r = byk.get(k)
        ok(r is not None, '%s: %s not in the pair workbook' % (sort, k))
        if r is None: continue
        ok(close(cell(r, H, 'Net $ (all orders)'), float(e['net_all'])), '%s %s net all' % (sort, k))
        ok(close(cell(r, H, 'Closed DD, all orders'), -float(e['dd_all'])), '%s %s dd all' % (sort, k))
        ok(close(cell(r, H, 'Net ÷ closed DD, all orders'), e['net_dd_all'], 1e-9), '%s %s net/dd all' % (sort, k))
        ok(close(cell(r, H, 'Matched first-copy net $'), float(e['first_net'])), '%s %s first net' % (sort, k))
        ok(close(cell(r, H, 'Closed DD, matched first copies'), -float(e['dd'])), '%s %s first dd' % (sort, k))
        ok(close(cell(r, H, 'Net ÷ closed DD, matched first copies'), e['net_dd'], 1e-9), '%s %s first net/dd' % (sort, k))
        t = (S['modes'][sort]['pair']['tiles'] or {}).get(k) or {}
        ok(close(num(t.get('Net · all orders')), float(e['net_all']), 0.0051), '%s %s tile net all: %r' % (sort, k, t.get('Net · all orders')))
        ok(close(num(t.get('Closed DD · all orders')), -float(e['dd_all']) if e['dd_all'] != '0' else 0.0, 0.0051), '%s %s tile dd all: %r' % (sort, k, t.get('Closed DD · all orders')))
        if e['net_dd_all'] is not None: ok(close(num(t.get('Net ÷ closed DD · all orders')), e['net_dd_all'], 0.0051), '%s %s tile net/dd all: %r' % (sort, k, t.get('Net ÷ closed DD · all orders')))
        if mp:
            ok(close(num(t.get('Closed DD · first copies')), -float(e['dd']), 0.0051), '%s %s tile first dd: %r' % (sort, k, t.get('Closed DD · first copies')))
            if e['net_dd'] is not None: ok(close(num(t.get('Net ÷ closed DD · first copies')), e['net_dd'], 0.0051), '%s %s tile first net/dd: %r' % (sort, k, t.get('Net ÷ closed DD · first copies')))
            ok(close(num(t.get('Matched first-copy net')), float(e['first_net']), 0.0051), '%s %s tile first net: %r' % (sort, k, t.get('Matched first-copy net')))
for a, b, what in (('effFc', 'effAll', 'net / closed DD'), ('netFc', 'netAll', 'net'), ('ddFcLow', 'ddAllLow', 'closed DD')):
    ea, _ = expected_pair_order(SORTS[a][0], SORTS[a][1]); eb, _ = expected_pair_order(SORTS[b][0], SORTS[b][1])
    print('  ledger: %s order %s vs %s -> the two populations %s' % (what, [x.split('|')[1] for x in ea] if ea else 'tie', [x.split('|')[1] for x in eb] if eb else 'tie', 'DISAGREE' if ea and eb and ea != eb else 'agree'))

# ---------------------------------------------------------------- 4b: Compare rows of the pair
print()
C = S['compare']
if C is None or 'error' in C: fail('Compare panel of the pair: %r' % (C,))
else:
    rows = C['rows']
    for i, k in enumerate(PAIR):
        e = L[k]; mp = e['matched_parents']; g = lambda lab: (rows.get(lab) or [None, None])[i]
        ok(g('Closed drawdown · all orders') is not None, 'Compare: row "Closed drawdown · all orders" is missing')
        ok(g('Net ÷ closed drawdown · matched first copies') is not None and g('Closed drawdown · matched first copies') is not None, 'Compare: matched-first-copy DD rows are missing')
        ok(close(num(g('Net · all orders')), float(e['net_all']), 0.0051), 'Compare %s net all orders %r vs %s' % (k, g('Net · all orders'), e['net_all']))
        ok(close(num(g('Closed drawdown · all orders')), -float(e['dd_all']), 0.0051), 'Compare %s all-order closed DD %r vs %s' % (k, g('Closed drawdown · all orders'), e['dd_all']))
        if e['net_dd_all'] is not None: ok(close(num(g('Net ÷ closed drawdown · all orders')), e['net_dd_all'], 0.0051), 'Compare %s all-order net/DD %r vs %r' % (k, g('Net ÷ closed drawdown · all orders'), e['net_dd_all']))
        if mp:
            ok(close(num(g('Closed drawdown · matched first copies')), -float(e['dd']), 0.0051), 'Compare %s first-copy closed DD %r vs %s' % (k, g('Closed drawdown · matched first copies'), e['dd']))
            if e['net_dd'] is not None: ok(close(num(g('Net ÷ closed drawdown · matched first copies')), e['net_dd'], 0.0051), 'Compare %s first-copy net/DD %r vs %r' % (k, g('Net ÷ closed drawdown · matched first copies'), e['net_dd']))
            ok(close(num(g('Matched first-copy net')), float(e['first_net']), 0.0051), 'Compare %s first-copy net %r vs %s' % (k, g('Matched first-copy net'), e['first_net']))
    print('Compare panel of the pair read: %d rows' % len(rows))

# ---------------------------------------------------------------- 6: threshold filters
print()
print('threshold filters (pair): measure, bound, threshold -> routes kept')
for f in S['filters']:
    if 'skipped' in f: print('  %-5s skipped (%s)' % (f['measure'], f['skipped'])); continue
    fld = f['ledger']; kept = [k for k in f['kept'] if k in PAIR]; exp = []
    for k in PAIR:
        kn, x = val(L[k], fld)
        if kn and ((f['bound'] == 'min' and x >= f['threshold']) or (f['bound'] == 'max' and x <= f['threshold'])): exp.append(k)
    ok(sorted(kept) == sorted(exp), 'filter %s %s %s keeps %s, ledger keeps %s' % (f['measure'], f['bound'], f['threshold'], [x.split('|')[1] for x in kept], [x.split('|')[1] for x in exp]))
    extra_unknown = [k for k in f['kept'] if k not in L]; ok(not extra_unknown, 'filter %s lists routes the ledger does not know: %s' % (f['measure'], extra_unknown[:3]))
    if f.get('xlsx'):
        H, rows = roster_sheet(read('%s/%s' % (out_dir, f['xlsx']))); xk = [r[H['Route key']] for r in rows]
        ok(xk == f['kept'], 'filter %s %s: workbook rows %s differ from the screen list %s' % (f['measure'], f['bound'], xk, f['kept']))
    print('  %-5s %-3s %-10s -> %s %s' % (f['measure'], f['bound'], f['threshold'], [x.split('|')[1] for x in kept], 'OK' if sorted(kept) == sorted(exp) else 'FAIL'))
ok(not S['errors'], 'page errors: %s' % S['errors'][:2])

print()
print('%d checks, %d failures' % (checks, len(bad)))
for b in bad[:40]: print('FAIL', b[:260])
sys.exit(1 if bad else 0)
