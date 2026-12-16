"""Independent checks of the By magic "Master and fader pairs" panel (output of magic_pairs_collect.mjs).
  M1  the port equals the reviewer's own build on every common field (needs --oracle: the collector output of magic-pairs.patch applied to candidate e)
  M2  every account: the headline is the sum of its strategies (each magic once), routes add up to their fader, no inconsistent account
  M3  both CSVs equal their views, row by row (the reviewer's header order first, additions last, then the data-set columns)
  M4  the strategies of every account against the raw trade files (closes, net, closed DD with close time then ticket, win rate, payoff, best day, size groups, buy / sell, costs, dates) (needs --gen)
  M5  every pair against the independent ticket ledger ledger2.py (closes, net, matched parents, matched master net, first-copy net, loss recovered, route closed DD) and the selected master closes / net
      against the raw files (needs --gen --ledger)
  M6  the pairs against the Roster cards of the same routes: matched master net, matched first-copy net, net, closed DD, floating P/L of the route (needs --surfaces of consistency_collect.mjs on the same selection)
  M7  the reviewer's December 13 acceptance values (only on the generation they were written for; a versioned fixture, never applied to another generation)
Usage: python3 -I magic_pairs_check.py <collector dir> [--oracle dir] [--gen files dir] [--ledger ledger2.json] [--surfaces surfaces.json] [--selection '{"symbol":"EURUSD"}'] [--acceptance]"""
import argparse, csv, gzip, json, math, os, sys
from collections import defaultdict, Counter
from datetime import datetime, timedelta
from decimal import Decimal as D
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('dir'); ap.add_argument('--oracle'); ap.add_argument('--gen'); ap.add_argument('--ledger'); ap.add_argument('--surfaces')
ap.add_argument('--selection', default='{}'); ap.add_argument('--acceptance', action='store_true')
a = ap.parse_args()
R = json.load(open(os.path.join(a.dir, 'pairs.json')))
sel = json.loads(a.selection); has_sel = any(v not in ('', None) for v in sel.values())
res = defaultdict(lambda: [0, 0, []])
def chk(name, ok, ex=''):
    r = res[name]; r[0 if ok else 1] += 1
    if not ok and len(r[2]) < 4: r[2].append(str(ex)[:230])
def num(x):
    if x is None or x == '': return None
    try: return float(x)
    except Exception: return None
def close(x, y, tol=0.0051):
    if x is None or y is None: return x is None and y is None
    return abs(x - y) <= tol + 1e-9 * max(abs(x), abs(y))
def pct_close(x, y): return close(x, y, 1e-5 * 100)

# ---- M1 the port equals the reviewer's build ----------------------------------------------------------------------------------------------------------------------------------------
if a.oracle:
    O = json.load(open(os.path.join(a.oracle, 'pairs.json')))
    def strip(x):
        if isinstance(x, dict): return {k: strip(v) for k, v in x.items() if k not in ('open', 'noClosed', 'text', 'ms')}
        if isinstance(x, list): return [strip(v) for v in x]
        return x
    for acc, d in R['accounts'].items():
        o = O['accounts'].get(acc)
        if o is None: chk('M1 account present in the reviewer build', False, acc); continue
        A, B = strip(d), strip(o)
        chk('M1 port == reviewer build, every common field of the account', A == B, acc + ' ' + ', '.join(k for k in A if A[k] != B.get(k)))
        # also the CSV files byte for byte on the reviewer's columns
        for kind in ('pairs', 'strategies'):
            f1, f2 = Path(a.dir) / (acc + '_%s.csv' % kind), Path(a.oracle) / (acc + '_%s.csv' % kind)
            if f1.exists() and f2.exists():
                r1 = list(csv.reader(open(f1, encoding='utf-8-sig'))); r2 = list(csv.reader(open(f2, encoding='utf-8-sig')))
                h2 = r2[0]; idx = [r1[0].index(h) for h in h2 if h in r1[0] and not h.startswith(('Data generation', 'Archive mode', 'Dashboard build', 'Generation complete', 'Refresh status', 'Data source'))]
                keep = [h for h in h2 if h in r1[0] and not h.startswith(('Data generation', 'Archive mode', 'Dashboard build', 'Generation complete', 'Refresh status', 'Data source'))]
                same = len(r1) == len(r2) and all([row[r1[0].index(h)] for h in keep] == [row2[h2.index(h)] for h in keep] for row, row2 in zip(r1[1:], r2[1:]))
                chk('M1 %s CSV: the reviewer\'s columns equal the reviewer build' % kind, same, acc)

# ---- M2 internal consistency --------------------------------------------------------------------------------------------------------------------------------------------------------
for acc, d in R['accounts'].items():
    chk('M2 account is consistent (routes add up to their fader, one currency)', bool(d['consistent']) and (len(d['currencies']) == 1 or (not d['picked'] and not d['currencies'])), acc)   # an account with no closed order in the selection has no currency to name
    tot = round(sum(round(x['s']['net'] * 100) for x in d['whole'])) / 100 if d['whole'] else 0.0
    chk('M2 headline selected net = sum of the strategies (each magic once)', close(d['net'], tot), '%s %s %s' % (acc, d['net'], tot))
    byrole = defaultdict(float)
    for x in d['whole']: byrole[x['role']] += round(x['s']['net'] * 100) / 100
    chk('M2 masters + faders + other = selected net', close((d['masters'] or 0) + (d['faders'] or 0) + (d['other'] or 0), d['net']), acc)
    chk('M2 headline masters = sum of the Master strategies', close(d['masters'], byrole.get('Master', 0.0)), acc)
    chk('M2 headline faders = sum of the Fader strategies', close(d['faders'], byrole.get('Fader', 0.0)), acc)
    chk('M2 every strategy is listed once', len({x['m'] for x in d['whole']}) == len(d['whole']), acc)
    chk('M2 pair rows are unique (fader, master account, master magic)', len({r['key'] for r in d['routes']}) == len(d['routes']), acc)
    for r in d['routes']:
        if r['fN'] and r['masterNet'] is not None and r['firstNet'] is not None: chk('M2 matched sum = matched master net + matched first-copy net', close(r['pairNet'], r['masterNet'] + r['firstNet']), r['key'])
        if r['sm'] and r['ms'] is not None and r['comparable']: chk('M2 comparable pair: unmatched source closes = selected closes - matched firsts', r['rest'] == r['ms']['n'] - r['fN'], r['key'])
        if not r['comparable']: chk('M2 a pair that cannot be compared withholds the unmatched count and the coverage', r['rest'] is None and r['coverage'] is None, r['key'])
        if r['masterNet'] is not None and r['masterNet'] >= 0: chk('M2 a profitable or flat matched master has no loss recovery percentage', r['capture'] is None, r['key'])
    # shared masters: the repeated master columns are flagged
    cnt = Counter(r['sa'] + '|' + r['sm'] for r in d['routes'] if r['sm'])
    for r in d['routes']:
        if r['sm']: chk('M2 shared master flag equals the number of rows that use it', r['repeated'] == (cnt[r['sa'] + '|' + r['sm']] > 1), r['key'])

# ---- M3 CSVs equal their views -------------------------------------------------------------------------------------------------------------------------------------------------------
PAIR_HDR = ['Account', 'Currency', 'Symbols', 'Master account', 'Master magic', 'Saved signal', 'Shared master in this view', 'Selected master closes (reference only)', 'Selected master net (reference only)', 'Master max closed DD',
            'Fader magic', 'Route closes', 'Route net all orders', 'Route max closed DD', 'Route net without best day', 'Matched first copies', 'Matched master net', 'Matched first-copy net', 'Matched sum',
            'Source closes outside matched firsts', 'Source net outside matched firsts', 'Matched firsts / selected source closes %', 'Lot multiplier (matched firsts)', 'Master net loss recovered %', 'Verified links',
            'Reconstructed links', 'Awaiting parent close', 'Unresolved', 'Not recognized as copies', 'Source opened before period', 'Route net outside firsts']
STRAT_HDR = ['Account', 'Currency', 'Magic', 'Role', 'Symbols', 'Closes', 'Net', 'Max closed DD (magnitude)', 'Net / closed DD', 'Win %', 'Avg win / avg loss', 'Closing days', 'Positive days', 'Best day', 'Best day net',
             'Net without best day', 'Largest order size', 'Net at largest size', 'Smaller size net', 'Buy net', 'Sell net', 'Commission + swap', 'First close date', 'Last close date']
PROV = ['Data generation', 'Archive mode', 'Dashboard build', 'Generation complete', 'Refresh status', 'Data source']
for acc, d in R['accounts'].items():
    for kind, hdr, trailing in (('pairs', PAIR_HDR, ['Open positions (now, route)', 'Current floating P/L (route, open snapshot)', 'Open snapshot (account)']),
                                ('strategies', STRAT_HDR, ['Open positions (now, magic)', 'Current floating P/L (magic, open snapshot)', 'Open snapshot (account)'])):
        f = Path(a.dir) / (acc + '_%s.csv' % kind)
        if not f.exists():
            chk('M3 %s CSV exists when the view has rows' % kind, not (d['routes'] if kind == 'pairs' else d['whole']), acc); continue
        rows = list(csv.reader(open(f, encoding='utf-8-sig', newline='')))
        h = rows[0]; body = rows[1:]
        chk('M3 %s CSV: the reviewer\'s headings and order, then the additions, then the data-set columns' % kind, h == hdr + trailing + PROV, '%s %s' % (acc, h[:3]))
        recs = [dict(zip(h, r)) for r in body]
        chk('M3 %s CSV: every row carries the generation, archive mode, build, completeness, refresh and source' % kind, all(all(r.get(c, '') != '' for c in PROV) for r in recs), acc)
        if kind == 'pairs':
            view = d['routes']
            chk('M3 pairs CSV has one row per pair of the view', len(recs) == len(view), '%s %d %d' % (acc, len(recs), len(view)))
            for r, v in zip(recs, view):
                k = v['key']
                chk('M3 pairs CSV identity (account, fader, master account, master magic)', (r['Account'], r['Fader magic'], r['Master account'], r['Master magic']) == (acc, v['f'], v['sa'], v['sm']), k)
                m = [('Route closes', v['fs']['n']), ('Route net all orders', v['fs']['net']), ('Route max closed DD', v['fs']['dd']), ('Route net without best day', v['fs']['ex']), ('Matched first copies', v['fN']),
                     ('Matched master net', v['masterNet']), ('Matched first-copy net', v['firstNet']), ('Matched sum', v['pairNet']), ('Selected master closes (reference only)', v['ms'] and v['ms']['n']),
                     ('Selected master net (reference only)', v['ms'] and v['ms']['net']), ('Master max closed DD', v['ms'] and v['ms']['dd']), ('Source closes outside matched firsts', v['rest']),
                     ('Source net outside matched firsts', v['restCash']), ('Lot multiplier (matched firsts)', v['lotRatio']), ('Verified links', v['ver']), ('Reconstructed links', v['rec']),
                     ('Awaiting parent close', v['await']), ('Unresolved', v['unm']), ('Not recognized as copies', v['other']), ('Source opened before period', v['preAll']),
                     ('Route net outside firsts', v['fs']['net'] - v['firstNet'] if False else None)]
                for name, val in m:
                    if name == 'Route net outside firsts': continue
                    chk('M3 pairs CSV: ' + name + ' = view', close(num(r[name]), val, 1e-5), '%s %s csv=%s view=%s' % (k, name, r[name], val))
                chk('M3 pairs CSV: coverage % = view', pct_close(num(r['Matched firsts / selected source closes %']), None if v['coverage'] is None else v['coverage'] * 100), k)
                chk('M3 pairs CSV: loss recovered % = view', pct_close(num(r['Master net loss recovered %']), None if v['capture'] is None else v['capture'] * 100), k)
                chk('M3 pairs CSV: shared master flag', r['Shared master in this view'] == ('yes' if v['repeated'] else 'no'), k)
                if v.get('open') is not None:
                    chk('M3 pairs CSV: open positions / floating P/L / snapshot state = view', (num(r['Open positions (now, route)']) == v['open']['n'] or (v['open']['n'] is None and r['Open positions (now, route)'] == '')) and close(num(r['Current floating P/L (route, open snapshot)']), v['open']['pnl'], 1e-5) and r['Open snapshot (account)'] == v['open']['state'], k)
        else:
            def vkey(x): return (-(x['s']['score']) if x['s']['score'] is not None else float('inf'), x['m'])
            view = sorted(d['whole'], key=lambda x: (x['s']['score'] is None, -(x['s']['score'] or 0), x['m']))
            chk('M3 strategies CSV has one row per strategy of the view', len(recs) == len(view), '%s %d %d' % (acc, len(recs), len(view)))
            order_ok = [r['Magic'] for r in recs] == [v['m'] for v in view]
            chk('M3 strategies CSV order = the ranking of the view (Net / closed DD, an unavailable ratio last, ties by magic)', order_ok, '%s %s' % (acc, [r['Magic'] for r in recs][:5]))
            vm = {v['m']: v for v in d['whole']}
            for r in recs:
                v = vm.get(r['Magic'])
                if not v: chk('M3 strategies CSV: magic is in the view', False, r['Magic']); continue
                s = v['s']
                for name, val in (('Closes', s['n']), ('Net', s['net']), ('Max closed DD (magnitude)', s['dd']), ('Net / closed DD', s['score']), ('Avg win / avg loss', s['payoff']), ('Closing days', s['days']), ('Positive days', s['good']),
                                  ('Best day net', s['bestNet']), ('Net without best day', s['ex']), ('Largest order size', s['top']), ('Net at largest size', s['topNet']), ('Smaller size net', s['smaller']),
                                  ('Buy net', s['buy']), ('Sell net', s['sell']), ('Commission + swap', s['cost'])):
                    chk('M3 strategies CSV: ' + name + ' = view', close(num(r[name]), val, 1e-5), '%s %s %s csv=%s view=%s' % (acc, v['m'], name, r[name], val))
                chk('M3 strategies CSV: win % = view', pct_close(num(r['Win %']), None if s['win'] is None else s['win'] * 100), v['m'])
                chk('M3 strategies CSV: role, symbols, dates = view', r['Role'] == v['role'] and set(r['Symbols'].split(', ')) == set(s['syms'].split(', ')) and r['First close date'] == s['first'] and r['Last close date'] == s['last'], '%s %s' % (acc, v['m']))
                chk('M3 strategies CSV: best day = view', r['Best day'] == s['best'], v['m'])

# ---- raw files -----------------------------------------------------------------------------------------------------------------------------------------------------------------------
RAW = None
if a.gen:
    def load_raw():
        rows = {}
        for p in sorted(Path(a.gen).iterdir()):
            n = p.name
            if not ((n.startswith('trades_') or n.startswith('archive_trades_')) and n.endswith('.csv.gz')): continue
            with gzip.open(p, 'rt', encoding='utf-8-sig', newline='') as fh:
                for r in csv.DictReader(fh):
                    if (r.get('type') or '').strip().upper() not in ('BUY', 'SELL'): continue
                    k = (r['account'], r['ticket'])
                    if k not in rows: rows[k] = (r['close_time'], r['ticket'], D(r['net_profit']), D(r['commission'] or 0), D(r['swap'] or 0), D(r['lots']), r['type'].strip().upper(), r['symbol'], r['magic'], r['account'])
        return rows
    RAW = load_raw()
    f_from = (sel.get('from') or '').replace('-', '.') + ' 00:00:00' if sel.get('from') else None
    f_to = ((datetime.strptime(sel['to'], '%Y-%m-%d') + timedelta(days=1)).strftime('%Y.%m.%d') + ' 00:00:00') if sel.get('to') else None
    def passes(t):
        if f_from and t[0] < f_from: return False
        if f_to and t[0] >= f_to: return False
        if sel.get('symbol') and t[7] != sel['symbol']: return False
        if sel.get('side') and t[6] != sel['side']: return False
        if sel.get('account') and t[9] != sel['account']: return False
        return True
    SEL = {k: t for k, t in RAW.items() if passes(t)}
    BY = defaultdict(list)
    for t in SEL.values(): BY[(t[9], t[8])].append(t)
    for l in BY.values(): l.sort(key=lambda t: (t[0], t[1]))
    def istats(rows):
        n = len(rows); net = sum(t[2] for t in rows); cum = peak = dd = D(0); wins = []; losses = []; days = defaultdict(D)
        for t in rows:
            cum += t[2]; peak = max(peak, cum); dd = max(dd, peak - cum)
            (wins if t[2] > 0 else losses if t[2] < 0 else []).append(t[2]); days[t[0][:10]] += t[2]
        best = max(days.items(), key=lambda kv: (kv[1], '')) if days else None
        # an equal best day: the page keeps the first inserted day among equals
        bestv = max(days.values()) if days else None; bestd = next(d for d in sorted(days) if days[d] == bestv) if days else None
        sizes = defaultdict(D)
        for t in rows: sizes[t[5]] += t[2]
        allpos = all(t[5] > 0 for t in rows)
        top = max(sizes) if sizes and allpos else None
        return {'n': n, 'net': float(net), 'dd': float(dd), 'score': float(net / dd) if dd > D('0.005') else None, 'win': len(wins) / n if n else None,
                'payoff': (float(sum(wins) / len(wins)) / float(-sum(losses) / len(losses))) if wins and losses else None, 'days': len(days), 'good': sum(1 for v in days.values() if v > 0),
                'best': bestd.replace('.', '-') if bestd else None, 'bestNet': float(bestv) if bestv is not None else None, 'ex': float(net - bestv) if bestv is not None else None,
                'top': float(top) if top is not None else None, 'topNet': float(sizes[top]) if top is not None else None, 'smaller': float(net - sizes[top]) if top is not None and len(sizes) > 1 else None,
                'buy': float(sum(t[2] for t in rows if t[6] == 'BUY')), 'sell': float(sum(t[2] for t in rows if t[6] == 'SELL')), 'cost': float(sum(t[3] + t[4] for t in rows)),
                'first': rows[0][0][:10].replace('.', '-') if rows else None, 'last': max(t[0] for t in rows)[:10].replace('.', '-') if rows else None, 'syms': {t[7] for t in rows}}
    # M4 strategies against the raw files
    for acc, d in R['accounts'].items():
        for v in d['whole']:
            rows = BY.get((acc, v['m']), [])
            i = istats(rows) if rows else None; s = v['s']
            if i is None: chk('M4 strategy has closed trades in the raw files', False, '%s %s' % (acc, v['m'])); continue
            ok = i['n'] == s['n'] and close(i['net'], s['net']) and close(i['dd'], s['dd']) and close(i['score'], s['score'], 1e-6) and close(i['win'], s['win'], 1e-9) and close(i['payoff'], s['payoff'], 1e-6)
            chk('M4 strategy vs raw files: closes, net, closed DD, net / DD, win rate, payoff', ok, '%s %s raw=%s page=%s' % (acc, v['m'], {k: i[k] for k in ('n', 'net', 'dd', 'score')}, {k: s[k] for k in ('n', 'net', 'dd', 'score')}))
            chk('M4 strategy vs raw files: days, positive days, best day, net without best day', i['days'] == s['days'] and i['good'] == s['good'] and i['best'] == s['best'] and close(i['bestNet'], s['bestNet']) and close(i['ex'], s['ex']), '%s %s' % (acc, v['m']))
            chk('M4 strategy vs raw files: largest size, net at that size, smaller sizes', close(i['top'], s['top'], 1e-9) and close(i['topNet'], s['topNet']) and close(i['smaller'], s['smaller']), '%s %s' % (acc, v['m']))
            chk('M4 strategy vs raw files: buy net, sell net, commission + swap, dates, symbols', close(i['buy'], s['buy']) and close(i['sell'], s['sell']) and close(i['cost'], s['cost']) and i['first'] == s['first'] and i['last'] == s['last'] and i['syms'] == set(s['syms'].split(', ')), '%s %s' % (acc, v['m']))
        # every magic of the account in the raw files is a strategy of the view (no strategy lost, none invented)
        raw_magics = {m for (ac, m) in BY if ac == acc}
        chk('M4 the strategies of the view are exactly the magics with closed trades in the raw files', raw_magics == {v['m'] for v in d['whole']}, '%s only raw %s only page %s' % (acc, sorted(raw_magics - {v['m'] for v in d['whole']})[:3], sorted({v['m'] for v in d['whole']} - raw_magics)[:3]))
        chk('M4 headline selected net = raw net of the account', close(d['net'], float(sum(t[2] for (ac, m), l in BY.items() if ac == acc for t in l))), acc)
        chk('M4 headline closes = raw closes of the account', d['picked'] == sum(len(l) for (ac, m), l in BY.items() if ac == acc), acc)

# M5 pairs against the independent ledger
if a.ledger and RAW is not None:
    L = json.load(open(a.ledger))['routes']
    for acc, d in R['accounts'].items():
        for r in d['routes']:
            lr = L.get(r['key'])
            if lr is None: chk('M5 pair is a route of the independent ledger', False, r['key']); continue
            tks = set(); [tks.update(b['tickets']) for b in lr['buckets'].values()]
            rows = sorted((SEL[(acc, t)] for t in tks if (acc, t) in SEL), key=lambda t: (t[0], t[1]))
            i = istats(rows) if rows else {'n': 0}
            chk('M5 route closes, net and closed DD = independent ledger tickets on the raw files (same selection)', i['n'] == r['fs']['n'] and close(i.get('net'), r['fs']['net']) and close(i.get('dd'), r['fs']['dd']), '%s raw=%s page=%s' % (r['key'], {k: i.get(k) for k in ('n', 'net', 'dd')}, {k: r['fs'][k] for k in ('n', 'net', 'dd')}))
            if not has_sel:
                chk('M5 route closes / net = ledger totals', lr['n'] == r['fs']['n'] and close(float(lr['net_all']), r['fs']['net']), r['key'])
                chk('M5 matched first copies = ledger matched parents', lr['matched_parents'] == r['fN'], '%s %s %s' % (r['key'], lr['matched_parents'], r['fN']))
                if r['fN']:
                    chk('M5 matched master net / first-copy net = ledger', close(float(lr['master_net']), r['masterNet']) and close(float(lr['first_net']), r['firstNet']), '%s' % r['key'])
                    cap = lr.get('capture')
                    chk('M5 loss recovered % = ledger (blank when the matched master did not lose)', (cap is None and r['capture'] is None) or (cap is not None and r['capture'] is not None and abs(float(cap) - r['capture'] * 100) < 0.01), '%s ledger=%s page=%s' % (r['key'], cap, r['capture']))
                chk('M5 route closed DD = ledger all-order DD', close(float(lr['dd_all']), r['fs']['dd']), r['key'])
            if r['sm']:
                src = BY.get((r['sa'], r['sm']), [])
                if sel.get('account') and sel['account'] != r['sa']: src = []
                si = istats(src) if src else None
                if r['ms'] is None: chk('M5 selected master closes are outside the selection (page shows none) = raw files have none in the selection', si is None, r['key'])
                else: chk('M5 selected master closes / net / closed DD = raw files', si is not None and si['n'] == r['ms']['n'] and close(si['net'], r['ms']['net']) and close(si['dd'], r['ms']['dd']), '%s' % r['key'])

# M6 pairs against the Roster cards
if a.surfaces and not has_sel:
    S = json.load(open(a.surfaces)); cards = S['roster_split'] if isinstance(S.get('roster_split'), dict) else {c['key']: c for c in S['roster_split']}
    def money(sx):
        if sx is None: return None
        s = str(sx).replace('−', '-').replace(',', '').replace('*', '').strip()
        try: return float(s)
        except Exception: return None
    for acc, d in R['accounts'].items():
        for r in d['routes']:
            c = cards.get(r['key'])
            if c is None: chk('M6 pair has a Roster card (route mode)', False, r['key']); continue
            t = c['tiles']
            chk('M6 Roster card: net of all orders = pair route net', close(money(t.get('Net · all orders')), r['fs']['net']), r['key'])
            chk('M6 Roster card: closed DD of all orders = pair route DD', close(money(t.get('Closed DD · all orders')), -r['fs']['dd'] if r['fs']['dd'] else 0.0), '%s %s %s' % (r['key'], t.get('Closed DD · all orders'), r['fs']['dd']))
            if r['fN']:
                chk('M6 Roster card: matched master net = pair', close(money(t.get('Master net (matched)')), r['masterNet']), '%s %s %s' % (r['key'], t.get('Master net (matched)'), r['masterNet']))
                chk('M6 Roster card: matched first-copy net = pair', close(money(t.get('Matched first-copy net')), r['firstNet']), '%s %s %s' % (r['key'], t.get('Matched first-copy net'), r['firstNet']))
            fl = t.get('Floating P/L · this route')
            if r.get('open') is not None and fl is not None:
                o = r['open']; exp = ('stale' if o['state'].startswith('stale') else 'unknown' if o['state'].startswith('unknown') else '–') if o['n'] is None or o['n'] == 0 else None
                if o['n'] is None: chk('M6 Roster card: floating P/L of a stale or unknown snapshot is not shown, same as the pair', fl in ('stale', 'unknown'), '%s %s %s' % (r['key'], fl, o))
                elif o['n'] == 0: chk('M6 Roster card: no open position on this route, same as the pair', fl == '–', '%s %s' % (r['key'], fl))
                else: chk('M6 Roster card: floating P/L of the route = pair', close(money(fl), o['pnl']), '%s %s %s' % (r['key'], fl, o))

# M7 the reviewer's December 13 acceptance values (versioned)
if a.acceptance:
    DIGEST = 'f43d22efe0b5b20f'
    chk('M7 acceptance applies to the December 13 generation (digest %s)' % DIGEST, R['meta']['digest'] == DIGEST, R['meta']['digest'])
    if R['meta']['digest'] == DIGEST and not has_sel:
        A = R['accounts']
        t29 = A.get('48761260')
        if t29:
            chk('M7 T29: 3,774 closes', t29['picked'] == 3774); chk('M7 T29: six master strategies -6,343.75', close(t29['masters'], -6343.75)); chk('M7 T29: six faders +1,622.31', close(t29['faders'], 1622.31))
            chk('M7 T29: combined -4,721.44', close(t29['net'], -4721.44)); chk('M7 T29: six pairs, no positive sum on matched first copies', len(t29['routes']) == 6 and not any((r['pairNet'] or 0) > 0 for r in t29['routes']))
            rt = {(r['sm'], r['f']): r for r in t29['routes']}
            r1 = rt[('261121361', '261121371')]; r2 = rt[('261121362', '261121372')]
            chk('M7 T29 M15: master closes 245, +9,870.27; matched 195, +4,033.04; outside 50, +5,837.23; fader -5,362.17', r1['ms']['n'] == 245 and close(r1['ms']['net'], 9870.27) and r1['fN'] == 195 and close(r1['masterNet'], 4033.04) and r1['rest'] == 50 and close(r1['restCash'], 5837.23) and close(r1['fs']['net'], -5362.17))
            chk('M7 T29 M5: master closes 1,301, -15,660.72; matched 1,289, -15,984.70; outside 12, +323.98; fader +6,940.54; combined matched -9,044.16; lots 1.00; recovered 43.42%', r2['ms']['n'] == 1301 and close(r2['ms']['net'], -15660.72) and r2['fN'] == 1289 and close(r2['masterNet'], -15984.70) and r2['rest'] == 12 and close(r2['restCash'], 323.98) and close(r2['fs']['net'], 6940.54) and close(r2['pairNet'], -9044.16) and close(r2['lotRatio'], 1.0, 0.005) and abs(r2['capture'] * 100 - 43.42) < 0.005)
            w = {x['m']: x for x in t29['whole']}
            chk('M7 T29 rankings: 261121361 net / DD 3.20, ex-best-day +5,562.63', close(w['261121361']['s']['score'], 3.20, 0.005) and close(w['261121361']['s']['ex'], 5562.63))
            chk('M7 T29 rankings: 261121303 ratio 2.11, ex-best-day +120.06', close(w['261121303']['s']['score'], 2.11, 0.005) and close(w['261121303']['s']['ex'], 120.06))
            chk('M7 T29 rankings: 261121372 without its best day -2,229.65', close(w['261121372']['s']['ex'], -2229.65))
            chk('M7 T29: 12 strategy rows and 6 pair rows in the two CSVs', len(w) == 12 and len(list(csv.reader(open(Path(a.dir) / '48761260_strategies.csv', encoding='utf-8-sig')))) == 13 and len(list(csv.reader(open(Path(a.dir) / '48761260_pairs.csv', encoding='utf-8-sig')))) == 7)
        t15 = A.get('48753031')
        if t15:
            chk('M7 T15: 32,529 closes +2,986.92', t15['picked'] == 32529 and close(t15['net'], 2986.92))
            r7 = [r for r in t15['routes'] if r['f'] == '7691']; un = [r for r in r7 if not r['sm']]; ln = [r for r in r7 if r['sm'] == '2604172']
            chk('M7 T15 7691: 80 unassigned orders apart from 1,605 linked orders of 2604172', len(un) == 1 and un[0]['fs']['n'] == 80 and len(ln) == 1 and ln[0]['fs']['n'] == 1605)
            chk('M7 T15 7691: first-copy net +1,077.40 on 932 parents', ln[0]['fN'] == 932 and close(ln[0]['firstNet'], 1077.40))
        t30 = A.get('48761286')
        if t30:
            chk('M7 T30: 9,317 closes -8,794.22', t30['picked'] == 9317 and close(t30['net'], -8794.22))
            r6 = [r for r in t30['routes'] if r['f'] == '261122206']
            chk('M7 T30 261122206: six populated master groups', len(r6) == 6)
            m6 = {r['sm']: r for r in r6}
            chk('M7 T30 261122206: 261122162 +6,200.94 and 261122167 +1,206.69 kept apart', close(m6['261122162']['fs']['net'], 6200.94) and close(m6['261122167']['fs']['net'], 1206.69))

ok_all = True
for name in sorted(res):
    g, b, ex = res[name]
    ok_all &= (b == 0)
    print('%s %s · %d ok%s' % ('pass' if b == 0 else 'FAIL', name, g, '' if b == 0 else ', %d FAILED e.g. %s' % (b, ' || '.join(ex))))
tot = sum(r[0] + r[1] for r in res.values())
print('RESULT: %s (%d checks, %d comparisons)' % ('PASS' if ok_all else 'FAIL', len(res), tot))
sys.exit(0 if ok_all else 1)
