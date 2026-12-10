"""Release table: every route x {Feed/Faders, Roster->Faders, Compare, saved Excel read back} against the independent ledger.

usage: python3 -I release_table.py <out_dir> <ledger2.json> <roster_json> [routes-file]   (out_dir holds surfaces.json + workbook.xlsx from release_collect.mjs)
Writes <out_dir>/release_table.md, <out_dir>/release_table.csv and <out_dir>/failures.txt ; prints a summary.
"""
import csv, json, re, sys
from decimal import Decimal as D
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from read_xlsx import read

out_dir, ledger_file, roster_file = sys.argv[1], sys.argv[2], sys.argv[3]
only = None
if len(sys.argv) > 4:
    only = set(x.strip() for x in open(sys.argv[4]).read().split() if x.strip())
S = json.load(open(out_dir + '/surfaces.json'))
L = json.load(open(ledger_file))['routes']
roster = json.load(open(roster_file, encoding='utf-8'))
roster_faders = {(e['a'], str(e['m'])) for e in roster['faders']}

def num(s):
    if s is None: return None
    if isinstance(s, (int, float)): return float(s)
    t = str(s).replace('−', '-').replace(',', '').replace('$', '').replace('%', '').strip()
    if t in ('', '–', '-', 'n/a', '∞'): return None
    m = re.match(r'^-?\d+(?:\.\d+)?', t)
    return float(m.group(0)) if m else None

def fl(x): return None if x is None else float(x)

class Chk:
    def __init__(self):
        self.bad = []; self.maxd = 0.0; self.n = 0
    def money(self, label, got, exp, tol=0.0051):
        self.n += 1
        exp = fl(exp); got = fl(got)
        if exp is None and (got is None or abs(got) < 0.005): return
        if exp is None or got is None: self.bad.append('%s: surface %s vs ledger %s' % (label, got, exp)); self.maxd = max(self.maxd, abs((got or 0) - (exp or 0))); return
        d = abs(got - exp); self.maxd = max(self.maxd, d)
        if d > tol: self.bad.append('%s: surface %.2f vs ledger %.2f (diff %.2f)' % (label, got, exp, got - exp))
    def cnt(self, label, got, exp):
        self.n += 1
        if (got is None or got == 0) and (exp is None or exp == 0): return
        if got is None or exp is None or int(round(got)) != int(exp): self.bad.append('%s: surface %s vs ledger %s' % (label, got, exp))
    def pct(self, label, got, exp, tol=0.051):
        self.n += 1
        if exp is None and got is None: return
        if exp is None or got is None: self.bad.append('%s: surface %s vs ledger %s' % (label, got, exp)); return
        if abs(got - exp) > tol: self.bad.append('%s: surface %.3f vs ledger %.3f' % (label, got, exp))
    def ratio(self, label, got, exp, tol=0.0051):
        self.n += 1
        if exp is None and got is None: return
        if exp is None or got is None: self.bad.append('%s: surface %s vs ledger %s' % (label, got, exp)); return
        if abs(got - exp) > tol: self.bad.append('%s: surface %.4f vs ledger %.4f' % (label, got, exp))
    def text(self, label, ok, detail):
        self.n += 1
        if not ok: self.bad.append('%s: %s' % (label, detail))

def b_n(r, k): return r['buckets'][k]['n']
def b_net(r, k): return D(r['buckets'][k]['net'])
def mp0(r, v):   # money that only exists when there are matched parents
    return float(v) if r['matched_parents'] else None

# ------------------------------------------------------------------ A. Feed / Faders
def check_feed(rk, r, row):
    c = Chk(); g = lambda h: row.get(h)
    c.cnt('orders', num(g('Orders')), r['n'])
    c.cnt('matched master tickets', num(g('Matched master tickets')), r['matched_parents'])
    c.cnt('coverage copied', num(g('Copied')), r['cov_copied'] if r['cov_eligible'] else None)
    c.cnt('coverage eligible', num(g('Eligible')), r['cov_eligible'] if r['cov_eligible'] else None)
    c.money('matched master net', num(g('Matched master net $')), mp0(r, r['master_net']))
    c.money('matched first-copy net', num(g('Matched first-copy net $')), mp0(r, r['first_net']))
    c.pct('loss captured %', num(g('Loss captured %')), r['capture'])
    c.pct('capture incl. linked legs %', num(g('Capture incl. linked legs %')), r['capture_all'])
    note = g('Capture note') or ''
    c.text('capture note', note.startswith(r['capture_note']) or (r['capture_note'] == 'Master lost' and note.startswith('Master lost')), 'surface %r vs ledger %r' % (note, r['capture_note']))
    c.money('linked legs $', num(g('Linked legs $')), r['legs_net'] if r['matched_parents'] else None)
    c.money('awaiting $', num(g('Awaiting master close $')), b_net(r, 'await') if b_n(r, 'await') else None)
    c.money('unresolved $', num(g('Unresolved $')), b_net(r, 'unres') if b_n(r, 'unres') else None)
    nm = D(r['net_all']) - D(r['first_net']) - D(r['legs_net']) if r['matched_parents'] else D(r['net_all'])
    c.money('not in the matched set $', num(g('Not in the matched set $')), nm)
    c.money('total fader net $', num(g('Total fader net $')), r['net_all'])
    c.money('closed DD (matched first copies)', num(g('Closed DD (matched first copies)')), -float(r['dd']) if r['matched_parents'] else None)
    c.ratio('net ÷ closed DD', num(g('Net ÷ closed DD')), r['net_dd'] if r['matched_parents'] else None)
    c.cnt('days', num(g('Days')), r['days']); c.cnt('baskets', num(g('Baskets')), r['baskets'])
    return c

# ------------------------------------------------------------------ B. Roster -> Faders cards
ROW_BUCKET = [('First copies on matched master trades', 'first'), ('Repeated base copies of a matched master trade', 'rep'), ('PREWIN (PW) copies of a matched master trade', 'pw'),
              ('Explicit extras (+#) of a matched master trade', 'xm'), ('PREWIN-only master trades (no base copy of them)', 'pwonly'), ('Extras of master trades without a base copy', 'xo'),
              ('Master opened before the selected dates', 'pre'), ('Awaiting master close (master open, or closed after the cutoff)', 'await'), ('Orders not recognised as copies', 'other')]
def check_roster(rk, r, card):
    c = Chk(); t = card['tiles']; rows = card['rows']
    c.money('net', num(t.get('Net')), r['net_all'])
    c.cnt('days traded', num(t.get('Days traded')), r['days'])
    c.cnt('master trades copied', num(t.get('Master trades copied')), r['matched_parents'])
    m = re.search(r'(\d+) of (\d+) master trades were copied', card['tips'].get('Copied %', ''))
    if r['cov_eligible']:
        c.text('coverage copied/eligible', bool(m) and int(m.group(1)) == r['cov_copied'] and int(m.group(2)) == r['cov_eligible'], 'tooltip %r vs ledger %s of %s' % (card['tips'].get('Copied %', '')[:60], r['cov_copied'], r['cov_eligible']))
    c.money('master net (matched)', num(t.get('Master net (matched)')), mp0(r, r['master_net']))
    c.money('matched first-copy net', num(t.get('Matched first-copy net')), mp0(r, r['first_net']))
    c.pct('loss captured %', num(t.get('Loss captured %')), r['capture'])
    if r['capture'] is None: c.text('capture missing: same reason', (t.get('Loss captured %') or '').startswith(r['capture_note']), 'tile says %r, ledger reason %r' % (t.get('Loss captured %'), r['capture_note']))
    c.pct('capture incl. linked legs %', num(t.get('Capture incl. linked legs %')), r['capture_all'])
    c.money('linked legs $', num(t.get('Linked legs $')), r['legs_net'] if r['matched_parents'] else None)
    nm = D(r['net_all']) - D(r['first_net']) - D(r['legs_net']) if r['matched_parents'] else D(r['net_all'])
    c.money('not in the matched set $', num(t.get('Not in the matched set $')), nm)
    c.money('total fader net $', num(t.get('Total fader net $')), r['net_all'])
    c.cnt('unresolved orders', num(t.get('Unresolved orders')), b_n(r, 'unres')); c.money('unresolved profit', num(t.get('Unresolved profit')), b_net(r, 'unres') if b_n(r, 'unres') else None)
    c.cnt('baskets', num(t.get('Baskets')), r['baskets'])
    # opened sections
    def row(prefix):
        for k, v in rows:          # document order: the bucket table comes before the lot-ratio table that repeats some labels
            if k.startswith(prefix): return v
        return None
    for pref, bk in ROW_BUCKET:
        v = row(pref)
        if v is None or len(v) < 2: c.text('bucket ' + bk, b_n(r, bk) == 0, 'row missing in the card'); continue
        c.cnt('bucket %s orders' % bk, num(v[0]), b_n(r, bk)); c.money('bucket %s $' % bk, num(v[1]), b_net(r, bk))
    unres_n = sum((num(row(p)[0]) or 0) for p in ('Unresolved: no master ticket', 'Unresolved: master ticket not in', 'Unresolved: cut ticket') if row(p))
    unres_net = sum((num(row(p)[1]) or 0) for p in ('Unresolved: no master ticket', 'Unresolved: master ticket not in', 'Unresolved: cut ticket') if row(p))
    c.cnt('bucket unresolved orders', unres_n, b_n(r, 'unres')); c.money('bucket unresolved $', unres_net, b_net(r, 'unres'))
    tot = row('Total of the rows above')
    if tot: c.cnt('buckets total orders', num(tot[0]), r['n']); c.money('buckets total $', num(tot[1]), r['net_all'])
    dd = row('Closed drawdown: matched first copies'); nd = row('Net ÷ closed drawdown: matched first copies')
    if dd: c.money('closed DD (matched first copies)', num(dd[0].split('→')[0]), -float(r['dd']) if r['matched_parents'] else None)
    if nd: c.ratio('net ÷ closed DD', num(nd[0].split('→')[0]), r['net_dd'] if r['matched_parents'] else None)
    cov = row('Coverage %')
    if cov and r['cov_eligible']:
        mm = re.search(r'(\d+) of (\d+)', cov[0]); c.text('coverage section copied/eligible', bool(mm) and int(mm.group(1)) == r['cov_copied'] and int(mm.group(2)) == r['cov_eligible'], '%r vs ledger %s of %s' % (cov[0][:50], r['cov_copied'], r['cov_eligible']))
    return c

# ------------------------------------------------------------------ C. Compare (pairs of routes of one receiver account)
def check_compare_side(rk, r, rows, i):
    c = Chk(); g = lambda lab: (rows.get(lab) or [None, None])[i]
    c.cnt('master trades matched', num(g('Master trades matched')), r['matched_parents'])
    c.money('matched master net', num(g('Matched master net')), mp0(r, r['master_net']))
    c.money('matched first-copy net', num(g('Matched first-copy net')), mp0(r, r['first_net']))
    c.pct('loss captured %', num(g('Loss captured %')), r['capture'])
    if r['capture'] is None: c.text('capture missing: same reason', (g('Loss captured %') or '').startswith(r['capture_note']), 'compare says %r, ledger reason %r' % (g('Loss captured %'), r['capture_note']))
    c.pct('capture incl. linked legs %', num(g('Capture incl. linked legs %')), r['capture_all'])
    lg = g('Linked legs $: repeats / PREWIN / extras')
    if lg is not None:
        parts = [num(x) for x in lg.split('/')]
        if len(parts) == 3:
            c.money('repeated base copies $', parts[0], b_net(r, 'rep')); c.money('PREWIN copies $', parts[1], b_net(r, 'pw')); c.money('explicit extras $', parts[2], b_net(r, 'xm'))
    c.money('net of all closed orders (common dates)', num(g('Net of ALL closed orders (common dates)')), r['net_all'])
    br = g('= first + linked legs + PW-only + extras-only + pre-window + awaiting + unresolved + other')
    if br:
        parts = [num(x) for x in br.split('+')]
        if parts and None not in parts: c.money('bucket line adds to the net', sum(parts), r['net_all']); c.money('bucket line: first copies', parts[0], mp0(r, r['first_net']) if r['matched_parents'] else 0)
    dd = g('Closed drawdown')
    if dd is not None: c.money('closed DD (matched first copies, common dates)', num(dd), -float(r['dd']) if r['matched_parents'] else None)
    w = g('Whole selected dates (as on the card)')
    if w and r['cov_eligible']:
        mm = re.search(r'(\d+) eligible · (\d+) copied', w); c.text('coverage eligible · copied', bool(mm) and int(mm.group(1)) == r['cov_eligible'] and int(mm.group(2)) == r['cov_copied'], '%r vs ledger %s · %s' % (w[:50], r['cov_eligible'], r['cov_copied']))
    return c

# ------------------------------------------------------------------ D. saved Excel
BUCKET_LABEL = {'First copy (matched)': 'first', 'Repeated base copy': 'rep', 'PREWIN (PW) copy of a matched master trade': 'pw', 'Explicit extra (+#) of a matched master trade': 'xm',
                'PREWIN-only master trade': 'pwonly', 'Extra of a master trade without a base copy': 'xo', 'Master opened before the selected dates': 'pre', 'Awaiting master close': 'await',
                'Unresolved: no master ticket in the comment': 'unres', 'Unresolved: master ticket not in the loaded data': 'unres', 'Unresolved: cut ticket fits several master trades': 'unres', 'Not recognised as a copy': 'other'}
wb = read(out_dir + '/workbook.xlsx')
sheet = [k for k in wb if k.startswith('Roster')][0]
RS = wb[sheet]; H = {h: i for i, h in enumerate(RS[0])}
XR = {}
for row in RS[1:]:
    XR[row[H['Route key']]] = row
TS = wb.get('Tickets'); TH = {h: i for i, h in enumerate(TS[0])} if TS else {}
XT = {}
for row in (TS[1:] if TS else []):
    XT.setdefault(row[TH['Route key']], []).append(row)
def tk(v):
    if v is None: return ''
    if isinstance(v, float): return str(int(v))
    return str(v)
def check_xlsx(rk, r):
    c = Chk(); row = XR[rk]; g = lambda h: row[H[h]] if h in H and H[h] < len(row) else None
    c.cnt('orders', g('Orders'), r['n'])
    c.cnt('matched master tickets', g('Matched master tickets'), r['matched_parents'] if r['n'] else None)
    c.cnt('coverage copied', g('Coverage: copied master trades'), r['cov_copied'] if r['cov_eligible'] else None); c.cnt('coverage eligible', g('Coverage: eligible master trades'), r['cov_eligible'] if r['cov_eligible'] else None)
    c.money('matched master net', g('Matched master net $'), mp0(r, r['master_net'])); c.money('matched first-copy net', g('Matched first-copy net $'), mp0(r, r['first_net']))
    c.pct('loss captured %', g('Loss captured % (first copies only)'), r['capture'], 1e-6); c.pct('capture incl. linked legs %', g('Capture incl. linked legs %'), r['capture_all'], 1e-6)
    if r['n'] and r['capture'] is None: c.text('capture missing: same reason', str(g('Capture note') or '').startswith(r['capture_note']), 'workbook says %r, ledger reason %r' % (g('Capture note'), r['capture_note']))
    c.money('repeated base copies $', g('Repeated base copies $'), b_net(r, 'rep') if r['matched_parents'] else None); c.money('PREWIN copies $', g('PREWIN copies $ (matched)'), b_net(r, 'pw') if r['matched_parents'] else None)
    c.money('explicit extras $', g('Explicit extras $ (matched)'), b_net(r, 'xm') if r['matched_parents'] else None); c.money('linked legs $', g('Linked legs $ (repeats + PREWIN + extras)'), r['legs_net'] if r['matched_parents'] else None)
    c.cnt('awaiting orders', g('Awaiting master close: orders'), b_n(r, 'await') if r['n'] else None); c.money('awaiting $', g('Awaiting master close $'), b_net(r, 'await') if b_n(r, 'await') else None)
    c.cnt('unresolved orders', g('Unresolved orders'), b_n(r, 'unres') if r['n'] else None); c.money('unresolved $', g('Unresolved $'), b_net(r, 'unres') if b_n(r, 'unres') else None)
    c.cnt('not copies orders', g('Not copies: orders'), b_n(r, 'other') if r['n'] else None); c.money('not copies $', g('Not copies $'), b_net(r, 'other') if b_n(r, 'other') else None)
    c.money('total fader net', g('Total fader net $'), r['net_all'] if r['n'] else None)
    c.money('closed DD (matched first copies)', g('Closed DD, matched first copies'), -float(r['dd']) if r['matched_parents'] else None)
    c.ratio('net ÷ closed DD', g('Net ÷ closed DD, matched first copies'), r['net_dd'] if r['matched_parents'] else None)
    c.cnt('trading days', g('Trading days'), r['days'] if r['n'] else None); c.cnt('baskets', g('Baskets'), r['baskets'] if r['n'] else None)
    # ticket sets
    rows = XT.get(rk, []); sets = {}
    for t in rows: sets.setdefault(BUCKET_LABEL.get(t[TH['Counted as']], '?'), set()).add(tk(t[TH['Child ticket']]))
    diffs = 0; detail = []
    for bk in ('first', 'rep', 'pw', 'xm', 'pwonly', 'xo', 'pre', 'await', 'unres', 'other'):
        a = sets.get(bk, set()); e = set(r['buckets'][bk]['tickets']); d = a ^ e
        if d: diffs += len(d); detail.append('%s: only workbook %s · only ledger %s' % (bk, sorted(a - e)[:4], sorted(e - a)[:4]))
    par = {tk(t[TH['Master ticket']]) for t in rows if t[TH['Counted as']] == 'First copy (matched)'}; pd = par ^ set(r['parent_tickets'])
    if pd: diffs += len(pd); detail.append('parent tickets: only workbook %s · only ledger %s' % (sorted(par - set(r['parent_tickets']))[:4], sorted(set(r['parent_tickets']) - par)[:4]))
    c.n += 1
    if diffs: c.bad.append('ticket sets differ by %d: %s' % (diffs, ' | '.join(detail)))
    s = sum(float(t[TH['Child net $']]) for t in rows); c.money('Tickets sheet sum', s, r['net_all'] if r['n'] else None)
    c.n += 1
    if len(rows) != r['n']: c.bad.append('Tickets sheet rows %d vs orders %d' % (len(rows), r['n']))
    return c, diffs

# ------------------------------------------------------------------ run
cmp_by_route = {}
for pk, v in S['compare'].items():
    if 'error' in v or not v.get('heads'): continue
    for i, k in enumerate(v['keys']): cmp_by_route.setdefault(k, []).append((pk, v, i))
table = []; fails = []
keys = sorted(set(L) | set(S['feed']['rows']))
if only is not None: keys = [k for k in keys if k in only]
for rk in keys:
    a, m = rk.split('|')[:2]
    r = L.get(rk); inr = (a, m) in roster_faders
    res = {'route': rk}; maxd = 0.0; tdiff = 0; allbad = []
    def put(surface, chk, note=''):
        global maxd
        if chk is None: res[surface] = 'n/a'; res[surface + '_note'] = note; return
        res[surface] = 'PASS' if not chk.bad else 'FAIL(%d)' % len(chk.bad); maxd = max(maxd, chk.maxd)
        for b in chk.bad: allbad.append('[%s] %s' % (surface, b))
    if r is None:
        res.update({'feed': 'FAIL', 'roster': 'n/a', 'compare': 'n/a', 'excel': 'n/a'}); allbad.append('route is in the dashboard but not in the independent ledger')
    else:
        row = S['feed']['rows'].get(rk)
        put('feed', check_feed(rk, r, row)) if row else (res.__setitem__('feed', 'FAIL(missing)'), allbad.append('[feed] route not shown in Feed/Faders'))
        if not inr: res['roster'] = res['excel'] = res['compare'] = 'n/a'; res['note'] = 'not a roster fader: Feed only'
        else:
            card = S['roster'].get(rk)
            put('roster', check_roster(rk, r, card)) if card else (res.__setitem__('roster', 'FAIL(missing)'), allbad.append('[roster] route has no card in Roster -> Faders'))
            if r['matched_parents'] == 0 and r['n'] and not cmp_by_route.get(rk): res['compare'] = 'n/a'; res['compare_note'] = 'no matched master trades: not in a compare pair'
            elif cmp_by_route.get(rk):
                cs = [check_compare_side(rk, r, v['rows'], i) for (pk, v, i) in cmp_by_route[rk]]
                worst = max(cs, key=lambda x: len(x.bad)); put('compare', worst)
                res['compare_pairs'] = len(cs)
            else: res['compare'] = 'n/a'; res['compare_note'] = 'route not in any compare pair'
            if rk in XR:
                cx, td = check_xlsx(rk, r); tdiff += td; put('excel', cx)
            else: res['excel'] = 'FAIL(missing)'; allbad.append('[excel] route not in the saved workbook')
    res['maxdiff'] = round(maxd, 2); res['ticketdiff'] = tdiff
    surf = [res.get(s) for s in ('feed', 'roster', 'compare', 'excel')]
    res['result'] = 'FAIL' if any(x and x.startswith('FAIL') for x in surf) else 'PASS'
    res['bad'] = allbad; table.append(res)
    if res['result'] == 'FAIL': fails.append(res)

with open(out_dir + '/release_table.csv', 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['route', 'feed', 'roster', 'compare', 'excel', 'largest dollar difference', 'ticket differences', 'result'])
    for t in table: w.writerow([t['route'], t.get('feed'), t.get('roster'), t.get('compare'), t.get('excel'), t['maxdiff'], t['ticketdiff'], t['result']])
with open(out_dir + '/release_table.md', 'w') as fh:
    fh.write('| route | feed | roster | compare | Excel | largest $ difference | ticket differences | result |\n|---|---|---|---|---|---:|---:|---|\n')
    def pretty(k):   # receiver/fader <- source/master (the pipe-separated key stays in the CSV)
        a = k.split('|')
        return '%s / %s ← %s / %s' % (a[0], a[1], a[2] or 'unassigned', a[3] or '—') if len(a) == 4 else k
    for t in table: fh.write('| %s | %s | %s | %s | %s | %.2f | %d | %s |\n' % (pretty(t['route']), t.get('feed'), t.get('roster'), t.get('compare'), t.get('excel'), t['maxdiff'], t['ticketdiff'], t['result']))
with open(out_dir + '/failures.txt', 'w') as fh:
    for t in fails:
        fh.write('%s  (%s)\n' % (t['route'], ' '.join('%s=%s' % (s, t.get(s)) for s in ('feed', 'roster', 'compare', 'excel'))))
        for b in t['bad']: fh.write('    - ' + b + '\n')
cnt = lambda s, v: sum(1 for t in table if (t.get(s) or '').startswith(v))
print('routes', len(table), 'PASS', len(table) - len(fails), 'FAIL', len(fails))
for s in ('feed', 'roster', 'compare', 'excel'): print('  %-8s PASS %d  FAIL %d  n/a %d' % (s, cnt(s, 'PASS'), cnt(s, 'FAIL'), cnt(s, 'n/a')))
print('largest dollar difference over all routes: %.2f' % max([t['maxdiff'] for t in table] or [0]))
for t in fails[:12]:
    print('FAIL', t['route'], {s: t.get(s) for s in ('feed', 'roster', 'compare', 'excel')}); [print('     -', b[:230]) for b in t['bad'][:6]]
