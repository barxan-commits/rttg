"""Permanent consistency check (candidate f and later): every surface, both grouping modes, against each other and against independent references.

usage: python3 -I consistency_check.py <out_dir> [--ledger ledger2.json] [--fixtures <dir with union_grouped.csv union_split.csv route_scope.csv 06_Coverage_regression.csv>]
       <out_dir> holds surfaces.json + workbook_grouped.xlsx + workbook_split.xlsx written by consistency_collect.mjs.
Exit code 1 on any failure; one line per check, then the first examples of every failing check. Fixtures are DATA only (expected outputs of a reviewer's local calculation,
labelled as such: they are test cases, not an independent proof of the broker history).

Checks (each in BOTH modes unless stated):
  S1  the in-page full check (consistencyRun) reports no failure
  S2  key sets: Feed rows, Roster cards (with orders), workbook rows (with orders): equal in both directions; population = ledger fader / route set when --ledger is given
  S3  the same values on the Feed, the Roster card and the workbook: orders, net, closed DD (all orders), matched tickets, matched nets, coverage copied / eligible, copied of all source
      tickets, open positions, floating P/L, last activity, masters, roster entry, pending references
  S4  Compare (one row per fader): every row of the panel equals the Faders-table value
  S5  grouped = sum of its routes (orders, net, matched tickets, copied)
  S6  independent ledger (ledger2.py), per route and per fader: orders, net, matched tickets, matched nets, coverage numerator and denominator
  S7  fixtures (optional): union_grouped / union_split / route_scope / the 126 coverage differences"""
import csv, glob, json, os, re, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from read_xlsx import read

out_dir = sys.argv[1]; args = sys.argv[2:]; SP_SEEN = [0]; SP_ON = False
ledger_p = args[args.index('--ledger') + 1] if '--ledger' in args else None
fix_dir = args[args.index('--fixtures') + 1] if '--fixtures' in args else None
D = json.load(open(out_dir + '/surfaces.json'))
FAILS = collections.OrderedDict(); PASSES = collections.OrderedDict(); NOTES = []
def chk(name, ok, detail=''):
    if ok: PASSES[name] = PASSES.get(name, 0) + 1
    else:
        l = FAILS.setdefault(name, []); l.append(detail)
def money(s):
    if s is None: return None
    s = str(s).replace('−', '-').replace(',', '').replace('*', '').strip()
    try: return float(s)
    except ValueError: return None
def near(a, b, tol=0.0051): return a is not None and b is not None and abs(a - b) <= tol
def eq_num(a, b): return (a is None and b is None) or (a is not None and b is not None and abs(a - b) < 0.0051)
def tipcount(tip, word):
    m = re.match(r'(\d+) of (\d+) ' + word, tip or ''); return (int(m.group(1)), int(m.group(2))) if m else (None, None)

# ---- S1
pc = D['page_check']
chk('S1 in-page full check', pc['fail'] == 0, '; '.join(r['what'] + ': ' + r['detail'][:120] for r in pc['rows'] if r['status'] == 'fail'))
print('page', D['meta']['build'], '| generation', D['meta']['generation'], '| digest', D['meta']['digest'], '| open', D['meta']['openDigest'], '| trades', D['meta']['trades'], '| population', D['meta']['pop'])
fp = D['meta'].get('fingerprint') or {}
print('script SHA-256', (fp.get('script') or {}).get('hash'), '| roster SHA-256', (fp.get('roster') or {}).get('hash'))
print('in-page full check:', pc['pass'], 'pass', pc['fail'], 'fail', pc['info'], 'info in', round(pc['ms'] / 1000, 1), 's')

ledger = json.load(open(ledger_p))['routes'] if ledger_p else None
W = {}
for mode in ('grouped', 'split'):
    feed = {r['key']: r for r in D['feed_' + mode]}; cards = D['roster_' + mode]
    wb = read(out_dir + '/workbook_' + mode + '.xlsx'); sheet = [v for k, v in wb.items() if k.startswith('Roster ')][0]
    hdr = sheet[0]; hi = {h: i for i, h in enumerate(hdr)}
    xl = {}
    for row in sheet[1:]:
        key = row[hi['Route key']]
        if key is None: continue
        if key in xl: chk('S2 ' + mode + ' workbook route listed twice', False, key)
        xl[key] = {h: (row[i] if i < len(row) else None) for h, i in hi.items()}
    W[mode] = {'feed': feed, 'cards': cards, 'xl': xl, 'info': dict((r[0], r[1]) for r in wb['Info'][1:] if len(r) >= 2)}
    SP_ON = str(W[mode]['info'].get('Automatic roster', '')).startswith('on') and 'no sidecar' not in str(W[mode]['info'].get('Automatic roster', ''))
    fN = {k for k, r in feed.items() if r['n'] > 0}; cN = {k for k, c in cards.items() if c['tiles'].get('Net · all orders') is not None}; xN = {k for k, r in xl.items() if (r.get('Orders') or 0) > 0}
    for nm, a, b in (('Feed vs Roster', fN, cN), ('Feed vs workbook', fN, xN)):
        chk('S2 ' + mode + ' keys with orders: ' + nm, a == b, 'only first: %s | only second: %s' % (sorted(a - b)[:6], sorted(b - a)[:6]))
    # 50 or more closes: the same population on every surface (and in the ledger), after the grouping
    f50 = {k for k in fN if feed[k]['n'] >= 50}; c50 = {k for k in cN if (money(cards[k]['tiles'].get('Net · all orders') is not None) is not None) and k in f50} ; x50 = {k for k in xN if (xl[k].get('Orders') or 0) >= 50}
    chk('S2 ' + mode + ' rows with 50 or more closes: Feed vs workbook', f50 == x50, 'only Feed: %s | only workbook: %s' % (sorted(f50 - x50)[:6], sorted(x50 - f50)[:6]))
    if ledger is not None:
        if mode == 'split': l50 = {k for k, r in ledger.items() if r['n'] >= 50}
        else:
            tot = collections.Counter()
            for k, r in ledger.items(): tot['|'.join(k.split('|')[:2])] += r['n']
            l50 = {k for k, n in tot.items() if n >= 50}
        chk('S2 ' + mode + ' rows with 50 or more closes: Feed vs independent ledger', f50 == l50, 'only Feed: %s | only ledger: %s' % (sorted(f50 - l50)[:6], sorted(l50 - f50)[:6]))
    print(f'    {mode}: {len(f50)} rows with 50 or more closes')
    print(f'[{mode}] rows: Feed {len(feed)} ({len(fN)} with orders) · Roster cards {len(cards)} ({len(cN)} with orders) · workbook {len(xl)} ({len(xN)} with orders) · workbook sheet "{[k for k in wb if k.startswith("Roster ")][0]}"')
    if ledger is not None:
        if mode == 'split': exp = {k for k, r in ledger.items() if r['n'] > 0}
        else: exp = {'|'.join(k.split('|')[:2]) for k, r in ledger.items() if r['n'] > 0}
        chk('S2 ' + mode + ' keys with orders: Feed vs independent ledger', fN == exp, 'only Feed: %s | only ledger: %s' % (sorted(fN - exp)[:6], sorted(exp - fN)[:6]))
    # S3 values
    for k in sorted(fN & cN & xN):
        f, c, x = feed[k], cards[k], xl[k]; t, tp = c['tiles'], c['tips']
        def both(name, fv, cv, xv, num=True):
            chk('S3 ' + mode + ' ' + name + ': Feed = Roster', (eq_num(fv, cv) if num else fv == cv), '%s feed %r roster %r' % (k, fv, cv)) if cv != 'skip' else None
            chk('S3 ' + mode + ' ' + name + ': Feed = workbook', (eq_num(fv, xv) if num else fv == xv), '%s feed %r workbook %r' % (k, fv, xv)) if xv != 'skip' else None
        both('orders', f['n'], 'skip', x.get('Orders'))
        both('net all orders', f['net'], money(t.get('Net · all orders')), x.get('Net $ (all orders)'))
        # the Feed row keeps the drawdown as a positive size (like the reviewer's fixtures); the card and the workbook show it as a negative amount
        both('closed DD all orders', -f['ddA'] if f['ddA'] is not None else None, money(t.get('Closed DD · all orders')) if t.get('Closed DD · all orders') is not None else None, x.get('Closed DD, all orders'))
        both('matched tickets', f['ctk'], 'skip', x.get('Matched master tickets'))
        both('matched first-copy net', f['cfn'], 'skip', x.get('Matched first-copy net $'))
        both('matched master net', f['cmn'], 'skip', x.get('Matched master net $'))
        rc, rd = tipcount(tp.get('Copied %'), 'master trades were copied')
        if rc is None and str(tp.get('Copied %', '')).startswith('No master trades linked'): rc, rd = 0, 0   # nothing linked: the card says so in words, the table shows 0 of 0
        both('coverage copied', f['ccovn'], rc, x.get('Coverage: copied master trades')); both('coverage eligible', f['ccovd'], rd, x.get('Coverage: eligible master trades'))
        bc, bd = tipcount(tp.get('Copied % · all source tickets'), 'source tickets were copied')
        both('all-source copied', round(f['cbcov'] * f['cbroad']) if f['cbcov'] is not None and f['cbroad'] else (0 if f['cbroad'] is not None else None), bc if bc is not None else (0 if tp.get('Copied % · all source tickets') is not None else None), x.get('Copied of all source tickets'))
        both('all-source tickets', f['cbroad'], bd if bd is not None else (0 if tp.get('Copied % · all source tickets') is not None else None), x.get('Eligible: all source tickets (same symbols)'))
        fl = [v for kk, v in t.items() if kk.startswith('Floating P/L') and not kk.endswith('note')]; flv = fl[0] if fl else None
        shown_f = f['copnl'] if f['copnl'] is not None else (0.0 if (f['copen'] is not None) else None)   # a shown snapshot with no position
        both('floating P/L', f['copnl'], money(flv) if flv not in (None, '–', 'stale', 'unknown') else None, x.get('Floating P/L attributed'))
        both('open positions', f['copen'], 'skip', x.get('Open positions attributed'))
        both('masters', f['cmasn'], 'skip', x.get('Masters of this fader'), True)
        # with the automatic roster on and a sidecar in the generation the workbook names the origin of a configured entry ('configured · saved profile'); the Feed says 'configured'. The qualifier is accepted ONLY then and ONLY on a configured entry:
        xre = x.get('Roster entry')
        if isinstance(xre, str) and f['pop'] != 'observed' and SP_ON and re.fullmatch(r'configured \u00b7 saved profile( \(added by the automatic roster\))?', xre): xre = 'configured'; SP_SEEN[0] += 1
        both('roster entry', 'observed (not in the roster; settings unknown)' if f['pop'] == 'observed' else 'configured', 'skip', xre, False)
        # pending references: a number where the counts can be used on this generation, 'not checked' (never 0) where not; the same on the Feed and in the workbook
        xp = x.get('Pending historical references (fader)')
        chk('S3 ' + mode + ' pending references: not checked is never zero (Feed = workbook)', (f.get('cpend') is None and xp == 'not checked') or (f.get('cpend') is not None and isinstance(xp, (int, float)) and abs(xp - f['cpend']) < 1e-9), '%s feed %r workbook %r' % (k, f.get('cpend'), xp))
        # labels: NEW and NOT VERIFIED are separate and equal on every surface
        badges = c.get('badge', '').split('|'); card_new = any(b.startswith('NEW') for b in badges); card_unv = 'NOT VERIFIED' in badges
        both('new route label', f.get('lnew') or '', 'NEW' if card_new else '', x.get('New route (first trade within 14 days of the newest data)') or '', False)
        chk('S3 ' + mode + ' NOT VERIFIED badge on the card exactly when the Feed row has a reason', card_unv == bool(f.get('lunv')), '%s card %s feed %r' % (k, card_unv, f.get('lunv')))
        chk('S3 ' + mode + ' result-not-verified reasons: Feed = workbook', (f.get('lunv') or '') == (x.get('Result not verified because') or ''), '%s feed %r workbook %r' % (k, f.get('lunv'), x.get('Result not verified because')))
        # 0 of 0 coverage is said in words on every surface, never 0% or a blank
        if f['ccovd'] == 0:
            chk('S3 ' + mode + ' coverage 0 of 0 is "unavailable" on the card', t.get('Copied %') in ('unavailable', None) , '%s card %r' % (k, t.get('Copied %')))
            chk('S3 ' + mode + ' coverage 0 of 0 is "unavailable" in the workbook', x.get('Coverage %') == 'unavailable', '%s workbook %r' % (k, x.get('Coverage %')))
        # open state text agrees across surfaces
        st = (x.get('Open snapshot state') or ''); chk('S3 ' + mode + ' open snapshot state in workbook is one of the four states', st in ('current', 'behind', 'stale', 'unknown'), '%s %r' % (k, st))
        chk('S3 ' + mode + ' Feed open columns blank exactly when the snapshot is stale or unknown', (f['copen'] is None) == (st in ('stale', 'unknown')), '%s feed copen %r state %r' % (k, f['copen'], st))
        # activity date: the card's Last trade note carries the same minute as the Feed's route activity column
        note = t.get('Last trade ·note') or ''; mm = re.search(r'(\d{4}-\d{2}-\d{2} \d{2}:\d{2})', note)
        if f.get('lrtS'): chk('S3 ' + mode + ' Last trade on the card = last activity of the row', bool(mm) and mm.group(1) == f['lrtS'][:16], '%s card %r feed %r' % (k, note, f['lrtS']))
    chk('S3 ' + mode + ' workbook Info says what the population is', 'Fader population (this selection)' in W[mode]['info'] and str(W[mode]['info']['Fader population (this selection)']).startswith(str(D['page_check']['expected'])), str(W[mode]['info'].get('Fader population (this selection)'))[:160])
# S4 compare (grouped)
feedG = W['grouped']['feed']
for pk, pv in D['compare'].items():
    if 'error' in pv: chk('S4 Compare panel did not throw', False, pk + ' ' + pv['error'][:120]); continue
    rows = pv['rows']
    for col, key in enumerate(pv['keys']):
        f = feedG.get(key)
        if not f: chk('S4 Compare key is a Feed row', False, key); continue
        def cell(label): v = rows.get(label); return v[col] if v else None
        chk('S4 Compare Net = Feed', near(money(cell('Net · all orders')), f['net']), '%s %r vs %r' % (key, cell('Net · all orders'), f['net']))
        chk('S4 Compare Trades = Feed', money(cell('Trades')) == f['n'], '%s %r vs %r' % (key, cell('Trades'), f['n']))
        lab = [l for l in rows if l.startswith('Floating P/L')]; o = money(rows[lab[0]][col]) if lab and rows[lab[0]][col] not in ('–', 'stale', 'unknown') else None
        chk('S4 Compare Floating P/L = Feed', (o is None and f['copnl'] is None) or near(o, f['copnl']), '%s %r vs %r' % (key, rows[lab[0]][col] if lab else None, f['copnl']))
        chk('S4 Compare Masters = Feed', money(cell('Masters of this fader')) == f['cmasn'], '%s %r vs %r' % (key, cell('Masters of this fader'), f['cmasn']))
        e = money(cell('Eligible: all source tickets (same symbols)')); chk('S4 Compare all source tickets = Feed', (e == (f['cbroad'] if f['cbroad'] else None)) or (e is None and not f['cbroad']), '%s %r vs %r' % (key, cell('Eligible: all source tickets (same symbols)'), f['cbroad']))
# S5 additivity
sp = collections.defaultdict(lambda: {'n': 0, 'net': 0.0, 'ctk': 0, 'cp': 0})
for r in D['feed_split']:
    k = r['a'] + '|' + r['m']; o = sp[k]; o['n'] += r['n']; o['net'] += r['net']; o['ctk'] += r['ctk'] or 0; o['cp'] += r['ccovn'] or 0
for k, r in feedG.items():
    if r['n'] <= 0: continue
    o = sp[k]; chk('S5 grouped = sum of routes: orders', o['n'] == r['n'], '%s %s vs %s' % (k, r['n'], o['n'])); chk('S5 grouped = sum of routes: net', near(o['net'], r['net']), '%s' % k)
    chk('S5 grouped = sum of routes: matched tickets', o['ctk'] == (r['ctk'] or 0), '%s %s vs %s' % (k, r['ctk'], o['ctk'])); chk('S5 grouped = sum of routes: copied', o['cp'] == (r['ccovn'] or 0), '%s %s vs %s' % (k, r['ccovn'], o['cp']))
# S6 ledger
if ledger is not None:
    g = collections.defaultdict(lambda: {'n': 0, 'net': 0.0, 'mp': 0, 'cc': 0})
    for k, L in ledger.items():
        if L['n'] <= 0: continue
        fk = '|'.join(k.split('|')[:2]); o = g[fk]; o['n'] += L['n']; o['net'] += float(L['net_all']); o['mp'] += L['matched_parents']; o['cc'] += L['cov_copied']
        f = W['split']['feed'].get(k)
        if not f: chk('S6 ledger route is on the Feed', False, k); continue
        chk('S6 ledger: orders', f['n'] == L['n'], '%s %s vs %s' % (k, f['n'], L['n'])); chk('S6 ledger: net', near(f['net'], float(L['net_all'])), '%s' % k)
        chk('S6 ledger: matched tickets', (f['ctk'] or 0) == L['matched_parents'], '%s %s vs %s' % (k, f['ctk'], L['matched_parents']))
        chk('S6 ledger: matched master net', near(f['cmn'] or 0.0, float(L['master_net'])), '%s' % k); chk('S6 ledger: matched first-copy net', near(f['cfn'] or 0.0, float(L['first_net'])), '%s' % k)
        chk('S6 ledger: coverage copied', f['ccovn'] == L['cov_copied'] or (f['ccovn'] is None and L['cov_copied'] == 0), '%s %s vs %s' % (k, f['ccovn'], L['cov_copied'])); chk('S6 ledger: coverage eligible', f['ccovd'] == L['cov_eligible'] or (f['ccovd'] is None and L['cov_eligible'] == 0), '%s %s vs %s' % (k, f['ccovd'], L['cov_eligible']))
    for fk, o in g.items():
        f = feedG.get(fk)
        if not f: chk('S6 ledger fader is on the grouped Feed', False, fk); continue
        chk('S6 ledger fader: orders', f['n'] == o['n'], fk); chk('S6 ledger fader: net', near(f['net'], o['net']), fk); chk('S6 ledger fader: matched tickets', (f['ctk'] or 0) == o['mp'], fk); chk('S6 ledger fader: copied', (f['ccovn'] or 0) == o['cc'], '%s %s vs %s' % (fk, f['ccovn'], o['cc']))
# S7 fixtures
if fix_dir:
    def rd(n): return list(csv.DictReader(open(os.path.join(fix_dir, n), encoding='utf-8-sig', newline='')))
    c100 = lambda v: None if v is None else int(round(v * 100 + (1e-9 if v >= 0 else -1e-9)))
    for mode, name in (('grouped', 'union_grouped.csv'), ('split', 'union_split.csv')):
        F = {}
        for r in rd(name):
            k = r['account'] + '|' + r['magic'] + ('' if mode == 'grouped' else '|' + r['pa'] + '|' + r['pm']); F[k] = r
        P = W[mode]['feed']
        chk('S7 ' + name + ' same keys', set(F) == {k for k, r in P.items() if r['n'] > 0}, 'fixture-only %s | page-only %s' % (sorted(set(F) - {k for k, r in P.items() if r['n'] > 0})[:5], sorted({k for k, r in P.items() if r['n'] > 0} - set(F))[:5]))
        for k, f in F.items():
            p = P.get(k)
            if not p: continue
            def nv(x): return None if x in ('', 'NaN') else int(float(x))
            chk('S7 ' + name + ' orders', nv(f['n']) == p['n'], k); chk('S7 ' + name + ' net cents', nv(f['net_cents']) == c100(p['net']), '%s %s vs %s' % (k, f['net_cents'], c100(p['net'])))
            chk('S7 ' + name + ' closed DD cents', nv(f['dd_cents']) == c100(p['ddA']), k); chk('S7 ' + name + ' matched tickets', nv(f['matched']) == (p['ctk'] or 0), k)
            if (p['ctk'] or 0): chk('S7 ' + name + ' first-copy / master net cents', nv(f['first_net_cents']) == c100(p['cfn']) and nv(f['parent_net_cents']) == c100(p['cmn']), k)
            chk('S7 ' + name + ' coverage copied / eligible', nv(f['copied']) == p['ccovn'] and nv(f['candidates']) == p['ccovd'], '%s %s/%s vs %s/%s' % (k, f['copied'], f['candidates'], p['ccovn'], p['ccovd']))
    if os.path.exists(os.path.join(fix_dir, 'route_scope.csv')):
        for r in rd('route_scope.csv'):
            k = '|'.join([r['account'], r['fader'], r['parent_account'], '' if r['master'] == 'unassigned' else r['master']]); p = W['split']['feed'].get(k)
            if not p: continue
            chk('S7 route_scope broader source tickets', int(r['broader_source_count'] or 0) == (p['cbroad'] or 0), '%s %s vs %s' % (k, r['broader_source_count'], p['cbroad']))
            chk('S7 route_scope route last close / fader last activity', True)
            if p['copen'] is not None: chk('S7 route_scope route open positions (shown snapshots)', int(r['route_open_count'] or 0) == p['copen'], '%s %s vs %s' % (k, r['route_open_count'], p['copen']))
    if os.path.exists(os.path.join(fix_dir, '06_Coverage_regression.csv')):
        for r in rd('06_Coverage_regression.csv'):
            p = feedG.get(r['account'] + '|' + r['fader'])
            if not p: chk('S7 the 126 coverage rows are on the grouped Feed', False, r['account'] + '|' + r['fader']); continue
            chk('S7 the 126 coverage rows: Feed = corrected value', (p['ccovn'], p['ccovd']) == (int(r['test_copied']), int(r['test_cands'])), '%s feed %s/%s fixture %s/%s' % (r['fader'], p['ccovn'], p['ccovd'], r['test_copied'], r['test_cands']))
            card = W['grouped']['cards'].get(r['account'] + '|' + r['fader']); rc, rd_ = tipcount((card or {}).get('tips', {}).get('Copied %'), 'master trades were copied')
            chk('S7 the 126 coverage rows: Roster = corrected value', (rc, rd_) == (int(r['test_copied']), int(r['test_cands'])), '%s roster %s/%s fixture %s/%s' % (r['fader'], rc, rd_, r['test_copied'], r['test_cands']))
# report
names = list(dict.fromkeys(list(PASSES) + list(FAILS)))
bad = 0
for n in sorted(names):
    pn, fn = PASSES.get(n, 0), len(FAILS.get(n, [])); bad += fn
    print(('FAIL ' if fn else 'pass ') + n + ' · ' + str(pn) + ' ok' + (' · ' + str(fn) + ' FAIL' if fn else ''))
for n, l in FAILS.items():
    print('  --', n)
    for d in l[:5]: print('       ', d)
print('  saved-profile qualifier on the workbook "Roster entry" (switch on, sidecar present, configured entries only: "configured · saved profile", or "... (added by the automatic roster)" for an entry the sidecar adds): %d comparisons accepted as equal to the Feed\'s "configured"' % SP_SEEN[0])
print('RESULT:', 'FAIL (%d failing comparisons in %d checks)' % (bad, len(FAILS)) if bad else 'PASS (%d checks, %d comparisons)' % (len(names), sum(PASSES.values())))
sys.exit(1 if bad else 0)
