"""Independent check of what tabs_collect.mjs captured: headline numbers, the four charts and every grouping tab against a ticket-level ledger built here from the raw feed files.
Does NOT share code with the dashboard (the de-duplication rule and the broker-comment repair are written out again from the documented definitions).

usage: python3 -I tabs_check.py <tabs_collect.json> <feed dir (the generation's files)>             check against the ledger
       python3 -I tabs_check.py --diff <a.json> <b.json> [<label a> <label b>]                      same numbers in two collections (e.g. v161-f and the candidate, switch on and off)
exit code 0 = every check passed.

Ledger rules (the same ones ledger2.py uses): a ticket that appears in several files keeps ONE row (newest collector_version, then newest recorded_at, then a current file over an archive copy,
then the smaller file name); only BUY / SELL rows count; net = net_profit (profit + commission + swap when it is empty); the order of the cumulative walk is (close time, ticket as text).
"""
import csv, gzip, json, math, os, re, sys, calendar
from collections import defaultdict
from datetime import datetime, timedelta
from decimal import Decimal as D
from pathlib import Path

PASS = FAIL = 0


def say(ok, msg, detail=None):
    global PASS, FAIL
    if ok: PASS += 1
    else: FAIL += 1
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok and detail:
        for d in detail[:6]: print('       ' + str(d))


def ms(s):   # 'YYYY.MM.DD HH:MM:SS' read as UTC, like the page
    return calendar.timegm(datetime.strptime(s, '%Y.%m.%d %H:%M:%S').timetuple()) * 1000


def num0(v):
    try: return float(v)
    except (TypeError, ValueError): return 0.0


def load_unique(feed):
    T = {}
    files = sorted(Path(feed).glob('trades_*.csv.gz')) + sorted(Path(feed).glob('archive_trades_*.csv.gz'))
    for f in files:
        arch = f.name.startswith('archive_')
        with gzip.open(f, 'rt', encoding='utf-8-sig') as fh:
            for r in csv.DictReader(fh):
                if r['type'].upper() not in ('BUY', 'SELL'): continue
                try: net = D(r['net_profit']) if r['net_profit'] != '' else D(r['profit'] or '0') + D(r['commission'] or '0') + D(r['swap'] or '0')
                except Exception: net = D(0)
                row = {'account': r['account'], 'ticket': r['ticket'], 'magic': r['magic'] or '0', 'symbol': r['symbol'], 'type': r['type'].upper(), 'open': r['open_time'], 'close': r['close_time'], 'net': net,
                       'comment': r['comment'], 'base0': r.get('base_comment', ''), 'exit': r.get('exit_reason', ''), 'ver': num0(r.get('collector_version')), 'rec': r.get('recorded_at', ''), 'arch': arch, 'src': f.name}
                if not row['close']: continue
                key = (row['account'], row['ticket']); prev = T.get(key)
                if prev is None: T[key] = row; continue
                if row['ver'] != prev['ver']: newer = row['ver'] > prev['ver']
                elif row['rec'] != prev['rec']: newer = row['rec'] > prev['rec']
                elif row['arch'] != prev['arch']: newer = not row['arch']
                else: newer = row['src'] < prev['src']
                if newer: T[key] = row
    rows = sorted(T.values(), key=lambda t: (t['close'], t['ticket']))
    strip = lambda c: re.sub(r'\s*\[(sl|tp|so)\]\s*$', '', c or '', flags=re.I).strip()
    for t in rows:
        b = t['base0'] or strip(t['comment']); r = re.sub(r'\s*\+?#[A-Za-z]*\d{6,}$', '', b).strip(); t['base'] = r or b
    bare = re.compile(r'^\[(tp|sl|so)\]$', re.I); cnt = defaultdict(lambda: defaultdict(int))
    for t in rows:
        if t['magic'] == '0' or not t['base'] or bare.match(t['base']): continue
        cnt[t['magic']][t['base']] += 1
    for t in rows:
        if t['magic'] == '0' or (t['base'] and not bare.match(t['base'])): continue
        c = cnt.get(t['magic'])
        if c: t['base'] = max(c.items(), key=lambda kv: kv[1])[0]
    for t in rows:
        e = (t['exit'] or '').strip()
        if not e:
            m = re.search(r'\[(sl|tp|so)\]\s*$', t['comment'] or '', flags=re.I)
            t['ex'] = 'Other' if not m else ('Stop out' if m.group(1).upper() == 'SO' else m.group(1).upper())
        else: t['ex'] = e.upper() if e.upper() in ('SL', 'TP') else e
    return rows


def keep(t, f, skip_date=False):
    if f.get('account') and t['account'] != f['account']: return False
    if f.get('symbol') and t['symbol'] != f['symbol']: return False
    if f.get('side') and t['type'] != f['side']: return False
    if f.get('magic') and t['magic'] != str(f['magic']): return False
    if not skip_date:
        if f.get('from') and t['close'] < f['from'].replace('-', '.') + ' 00:00:00': return False
        if f.get('to'):
            nd = (datetime.strptime(f['to'], '%Y-%m-%d') + timedelta(days=1)).strftime('%Y.%m.%d')
            if t['close'] >= nd + ' 00:00:00': return False
    return True


def groups(rows, kf):
    g = defaultdict(lambda: {'n': 0, 'net': D(0)})
    for t in rows:
        o = g[kf(t)]; o['n'] += 1; o['net'] += t['net']
    return g


def close_to(a, b, tol=0.011):
    try: return abs(float(a) - float(b)) <= tol
    except (TypeError, ValueError): return False


def cmp_groups(name, page_rows, led, keyfn, detail_label, partial=None):
    """page_rows: list of dicts with n/net (and a key); led: key -> {n, net}. Rows of one key are added together (a fader split by master has several).
    partial = the table record when the collector kept only the largest rows of a very long table (fullN rows, sumN, sumNet of all rows): every kept row must equal the ledger, the row count and the sums must too."""
    got = defaultdict(lambda: [0, 0.0])
    for r in page_rows:
        if r.get('noTrades'): continue
        k = keyfn(r)
        got[k][0] += r.get('n') or 0; got[k][1] += r.get('net') or 0.0
    bad = []
    if partial:
        for k, a in got.items():
            b = led.get(k)
            if b is None: bad.append('only on the page: %s n=%s net=%s' % (k, a[0], round(a[1], 2)))
            elif a[0] != b['n'] or not close_to(a[1], b['net']): bad.append('%s page n=%s net=%.2f ledger n=%d net=%s' % (k, a[0], a[1], b['n'], b['net']))
        tn = sum(v['n'] for v in led.values()); tx = sum((v['net'] for v in led.values()), D(0))
        if partial.get('fullN') != len(led): bad.append('row count: page %s ledger %d' % (partial.get('fullN'), len(led)))
        if partial.get('sumN') != tn or not close_to(partial.get('sumNet'), tx, 0.5): bad.append('sums of all rows: page n=%s net=%s ledger n=%d net=%s' % (partial.get('sumN'), partial.get('sumNet'), tn, tx))
        say(not bad, '%s: %d rows (the %d largest compared one by one, the count and the sums of all of them compared too) equal the ledger' % (name, len(led), len(page_rows)) if not bad else '%s: %d differences of %d groups' % (name, len(bad), len(led)), bad)
        return
    for k in set(got) | set(led):
        a = got.get(k); b = led.get(k)
        if a is None: bad.append('only in the ledger: %s n=%d net=%s' % (k, b['n'], b['net']))
        elif b is None: bad.append('only on the page: %s n=%s net=%s' % (k, a[0], round(a[1], 2)))
        elif a[0] != b['n'] or not close_to(a[1], b['net']): bad.append('%s page n=%s net=%.2f ledger n=%d net=%s' % (k, a[0], a[1], b['n'], b['net']))
    say(not bad, '%s: %d groups, every count and net equal to the ledger' % (name, len(led)) if not bad else '%s: %d differences of %d groups' % (name, len(bad), len(led)), bad)


def check(path, feed):
    d = json.load(open(path, encoding='utf-8'))
    print('collection:', path, '| build', d['meta']['build'], '| switch', d['meta']['switch'], '| trades in the page', d['meta']['trades'])
    rows = load_unique(feed)
    say(len(rows) == d['meta']['trades'], 'ledger holds the same number of unique closed trades as the page (%d vs %d)' % (len(rows), d['meta']['trades']))
    for sel in d['selections']:
        f = sel['filters']; S = [t for t in rows if keep(t, f)]; tag = '[%s]' % sel['name']
        n = len(S); net = sum((t['net'] for t in S), D(0)); wins = sum(1 for t in S if t['net'] > 0); loss = sum(1 for t in S if t['net'] < 0)
        gp = sum((t['net'] for t in S if t['net'] > 0), D(0)); gl = sum((t['net'] for t in S if t['net'] < 0), D(0))
        st = sel['stats']
        say(sel['current'] == n, '%s trades in view %d equal the ledger %d' % (tag, sel['current'], n))
        say(st.get('n') == n and close_to(st.get('net'), net) and st.get('wins') == wins and st.get('losses') == loss and close_to(st.get('gp'), gp) and close_to(st.get('gl'), gl),
            '%s headline numbers (n, net, wins, losses, gross profit, gross loss) equal the ledger' % tag, ['page %s' % {k: st.get(k) for k in ('n', 'net', 'wins', 'losses', 'gp', 'gl')}, 'ledger n=%d net=%s wins=%d losses=%d gp=%s gl=%s' % (n, net, wins, loss, gp, gl)])
        cum = peak = D(0); dd = D(0); cums = []
        for t in S:
            cum += t['net']
            if cum > peak: peak = cum
            if peak - cum > dd: dd = peak - cum
            cums.append(cum)
        say(close_to(st.get('maxDD'), dd), '%s closed max drawdown %.2f equals the ledger walk in (close time, ticket) order %.2f' % (tag, st.get('maxDD') or 0, dd))
        if n:
            say(st.get('first') == ms(S[0]['close']) and st.get('last') == ms(S[-1]['close']), '%s first and last close equal the ledger (%s .. %s)' % (tag, S[0]['close'], S[-1]['close']))
        tiles = {t['label']: t for t in sel['tiles']}
        nt = [t for k, t in tiles.items() if k.startswith('Closed trades')]
        say(bool(nt) and re.sub(r'[^0-9]', '', nt[0]['value']) == str(n), '%s tile "Closed trades" shows %s' % (tag, nt[0]['value'] if nt else 'nothing'))
        nn = [t for k, t in tiles.items() if k.startswith('Net profit')]
        if nn:
            v = nn[0]['value']; x = float(re.sub(r'[^0-9.]', '', v) or 0) * (-1 if re.search(r'[-\u2212]', v) else 1)
            say(abs(x - float(net)) < 0.6 or abs(abs(x) - abs(float(net))) < 0.6, '%s tile "Net profit" shows %s (ledger %s)' % (tag, v, net))
        # charts
        ch = sel['charts']
        cc = (ch.get('cumChart') or {}).get('series', [{}])[0].get('pts', [])
        cd = (ch.get('ddChart') or {}).get('series', [{}])[0].get('pts', [])
        if n:
            ok = bool(cc) and close_to(cc[-1][1], net) and cc[0][0] >= ms(S[0]['close']) and cc[-1][0] == ms(S[-1]['close'])
            if len(cc) <= 1500 + 1 or True:
                ok = ok and close_to(max(p[1] for p in cc), max(cums)) and close_to(min(p[1] for p in cc), min(cums))
            say(ok, '%s cumulative-net chart: last point %s = ledger net %s, its highest and lowest points equal the ledger path' % (tag, cc[-1][1] if cc else None, net), ['%d points drawn' % len(cc)])
            say(bool(cd) and close_to(min(p[1] for p in cd), -dd) and close_to(cd[-1][1], float(cum - peak)), '%s drawdown chart: deepest point %s = -ledger max drawdown %s' % (tag, min(p[1] for p in cd) if cd else None, dd))
        days = defaultdict(lambda: [0, D(0)])
        for t in S:
            o = days[t['close'][:10]]; o[0] += 1; o[1] += t['net']
        items = (ch.get('dailyChart') or {}).get('items', [])
        got = {}
        for it in items:
            m = re.match(r'(\d{4})-(\d{2})-(\d{2})', it.get('title', ''))
            if m: got['%s.%s.%s' % m.groups()] = (int((re.match(r'(\d+) trades', it.get('sub', '')) or [0, 0])[1]), it.get('v'))
        bad = []
        for k in set(got) | set(days):
            a, b = got.get(k), days.get(k)
            if a is None or b is None or a[0] != b[0] or not close_to(a[1], b[1]): bad.append('%s page %s ledger %s' % (k, a, b and (b[0], str(b[1]))))
        say(not bad, '%s daily-net chart: %d days, every day\'s trades and net equal the ledger' % (tag, len(days)) if not bad else '%s daily-net chart: %d days differ' % (tag, len(bad)), bad)
        am = groups(S, lambda t: t['account'] + '|' + t['magic'])
        bars = (ch.get('magicChart') or {}).get('items', [])
        bad = []
        for it in bars:
            k = '%s|%s' % (it.get('acc'), it.get('magic')); b = am.get(k)
            if b is None or it.get('n') != b['n'] or not close_to(it.get('v'), b['net']): bad.append('%s page n=%s v=%s ledger %s' % (k, it.get('n'), it.get('v'), b and (b['n'], str(b['net']))))
        want = len(am) if len(am) <= 24 else 24
        order = sorted((float(v['net']) for v in am.values()), reverse=True)
        edge_ok = True
        if len(am) > 24: edge_ok = sorted((it.get('v') for it in bars), reverse=True) and all(close_to(a, b) for a, b in zip(sorted((it.get('v') for it in bars), reverse=True), order[:12] + order[-12:]))
        say(not bad and len(bars) == want and edge_ok, '%s strategy bars: %d drawn of %d account + magic groups, each bar equals the ledger, the top and bottom ones are the right ones' % (tag, len(bars), len(am)), bad or ['%d bars drawn, expected %d; edge ok %s' % (len(bars), want, edge_ok)])
        # tabs
        sym = groups(S, lambda t: t['symbol']); acc = groups(S, lambda t: t['account']); mg = groups(S, lambda t: t['magic']); cb = groups(S, lambda t: t['base'] or '(empty)'); cr = groups(S, lambda t: t['comment'] or '(empty)')
        ex = groups(S, lambda t: t['ex']); mc = groups(S, lambda t: t['account'] + '|' + t['magic'] + '\x00' + (t['base'] or '(empty)')); mca = groups(S, lambda t: t['magic'] + '\x00' + (t['base'] or '(empty)'))
        hours = groups([t for t in S if t['open']], lambda t: int(t['open'][11:13])); wdays = groups(S, lambda t: (datetime.strptime(t['close'][:10], '%Y.%m.%d').weekday() + 1) % 7)
        nofilter_date = [t for t in rows if keep(t, f, True)]
        allN = defaultdict(int); firstT = {}; lastT = {}
        for t in nofilter_date:
            for k in (t['account'] + '|' + t['magic'], t['magic']):
                allN[k] += 1; fo = min(t['open'], t['close']) if t['open'] else t['close']
                if k not in firstT or fo < firstT[k]: firstT[k] = fo
                if k not in lastT or t['close'] > lastT[k]: lastT[k] = t['close']
        for label, rec in sel['tabs'].items():
            if 'error' in rec: say(False, '%s %s threw: %s' % (tag, label, rec['error'])); continue
            tabs = rec['tables']; L = '%s %s' % (tag, label)
            if label.startswith('Trades'):
                say(len(tabs) == 1 and tabs[0]['n'] == n, '%s: %d rows = ledger %d' % (L, tabs[0]['n'] if tabs else -1, n)); continue
            if not tabs: say(False, '%s drew no table' % L); continue
            tb = tabs[0]; R = tb.get('rows') or []
            if label == 'By symbol': cmp_groups(L, R, sym, lambda r: r['label'], 'symbol')
            elif label == 'By account': cmp_groups(L, R, acc, lambda r: r['label'], 'account')
            elif label.startswith('By magic: fleet'): cmp_groups(L, R, mg, lambda r: str(r['magic']), 'magic')
            elif label.startswith('By magic'): cmp_groups(L, R, am, lambda r: r['key'], 'account|magic')
            elif label == 'By comment: base': cmp_groups(L, R, cb, lambda r: r['label'], 'comment', tb if tb.get('partial') else None)
            elif label == 'By comment: raw': cmp_groups(L, R, cr, lambda r: r['label'], 'comment', tb if tb.get('partial') else None)
            elif label == 'Magic x comment: account + magic': cmp_groups(L, R, mc, lambda r: r['account'] + '|' + r['magic'] + '\x00' + r['comment'], 'magic+comment', tb if tb.get('partial') else None)
            elif label == 'Magic x comment: fleet aggregate': cmp_groups(L, R, mca, lambda r: r['magic'] + '\x00' + r['comment'], 'magic+comment', tb if tb.get('partial') else None)
            elif label.startswith('Exit reasons'): cmp_groups(L, R, ex, lambda r: r['label'], 'exit')
            elif label.startswith('Hour'):
                H = [x for x in tabs if x['tabId'] == 'hours']; W = [x for x in tabs if x['tabId'] == 'weekday']
                if H: cmp_groups(L + ' (open hour)', H[0]['rows'], hours, lambda r: r['hour'], 'hour')
                if W: cmp_groups(L + ' (close weekday)', W[0]['rows'], wdays, lambda r: r['wd'], 'weekday')
            elif label.startswith('Added'):
                agg = 'fleet' in label
                gk = (lambda t: t['magic']) if agg else (lambda t: t['account'] + '|' + t['magic'])
                cmp_groups(L, R, groups(S, gk), lambda r: str(r['magic']) if agg else r['key'], 'strategy')
                bad = []
                for r in R:
                    k = str(r['magic']) if agg else r['key']
                    if k in allN and (r.get('allN') != allN[k] or r.get('firstTime') != ms(firstT[k]) or r.get('lastTime') != ms(lastT[k])): bad.append('%s page allN=%s first=%s last=%s ledger allN=%d first=%s last=%s' % (k, r.get('allN'), r.get('firstTime'), r.get('lastTime'), allN[k], ms(firstT[k]), ms(lastT[k])))
                say(not bad, '%s: first trade, last trade and all-dates count of %d strategies equal the ledger' % (L, len(R)), bad)
            # a footer, when the table has one, equals the selection
            ft = tb.get('footer')
            if ft and 'n' in ft and label.split(':')[0] in ('By magic', 'By comment', 'By symbol', 'By account', 'Added (first trade)'):
                say(ft.get('n') == n and close_to(ft.get('net'), net), '%s footer: %s trades, net %s equal the selection (%d, %s)' % (L, ft.get('n'), ft.get('net'), n, net))
    return FAIL == 0


def num_fields(r): return {k: v for k, v in r.items() if isinstance(v, (int, float)) and not isinstance(v, bool) and k in ('n', 'net', 'gp', 'gl', 'winRate', 'pf', 'exp', 'maxDD', 'lots', 'avgWin', 'avgLoss')}


def diff(pa, pb, la='A', lb='B'):
    a = json.load(open(pa, encoding='utf-8')); b = json.load(open(pb, encoding='utf-8'))
    print('%s: build %s switch %s | %s: build %s switch %s' % (la, a['meta']['build'], a['meta']['switch'], lb, b['meta']['build'], b['meta']['switch']))
    sa = {s['name']: s for s in a['selections']}; sb = {s['name']: s for s in b['selections']}
    for name in sa:
        if name not in sb: say(False, 'selection %s missing in %s' % (name, lb)); continue
        x, y = sa[name], sb[name]; bad = []
        for k in ('n', 'net', 'wins', 'losses', 'gp', 'gl', 'maxDD', 'first', 'last', 'lots'):
            if not (x['stats'].get(k) == y['stats'].get(k) or close_to(x['stats'].get(k), y['stats'].get(k), 1e-6)): bad.append('stats.%s %s vs %s' % (k, x['stats'].get(k), y['stats'].get(k)))
        for cid in ('cumChart', 'ddChart', 'dailyChart', 'magicChart'):
            if json.dumps(x['charts'].get(cid), sort_keys=True) != json.dumps(y['charts'].get(cid), sort_keys=True): bad.append('chart %s differs' % cid)
        say(not bad, '[%s] headline numbers and the four charts are identical in %s and %s' % (name, la, lb), bad)
        for label in x['tabs']:
            ta = (x['tabs'][label] or {}).get('tables'); tb = (y['tabs'].get(label) or {}).get('tables')
            if ta is None or tb is None: say(False, '[%s] %s missing a table in one side' % (name, label)); continue
            bad = []
            if len(ta) != len(tb): bad.append('%d vs %d tables' % (len(ta), len(tb)))
            for t1, t2 in zip(ta, tb):
                r1 = t1.get('rows'); r2 = t2.get('rows')
                if r1 is None or r2 is None: continue
                k1 = {(r.get('key'), r.get('label'), r.get('account'), r.get('magic'), r.get('comment'), i2): r for i2, r in enumerate([])}
                f1 = defaultdict(list); f2 = defaultdict(list)
                for r in r1:
                    if not r.get('noTrades'): f1[(r.get('tabId'), str(r.get('key')), str(r.get('label')), str(r.get('account')), str(r.get('comment')))].append(num_fields(r))
                for r in r2:
                    if not r.get('noTrades'): f2[(r.get('tabId'), str(r.get('key')), str(r.get('label')), str(r.get('account')), str(r.get('comment')))].append(num_fields(r))
                for k in set(f1) | set(f2):
                    if json.dumps(sorted(map(json.dumps, f1.get(k, [])))) != json.dumps(sorted(map(json.dumps, f2.get(k, [])))): bad.append('row %s differs' % (k,))
            say(not bad, '[%s] %s: the numbers of every row are identical in %s and %s (%d rows)' % (name, label, la, lb, sum(len(t.get('rows') or []) for t in ta)), bad)
    return FAIL == 0


if __name__ == '__main__':
    args = sys.argv[1:]
    if args and args[0] == '--diff':
        ok = diff(args[1], args[2], *(args[3:5] if len(args) >= 5 else ()))
    elif len(args) == 2:
        ok = check(args[0], args[1])
    else:
        print(__doc__); sys.exit(2)
    print('SUMMARY pass %d fail %d' % (PASS, FAIL))
    sys.exit(0 if ok else 1)
