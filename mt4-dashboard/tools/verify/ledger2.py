"""Independent ticket ledger v2 for fader routes: every bucket with its tickets, coverage, closed drawdown, baskets, days.
Does NOT share code with the dashboard. Written from the Friday handoff definitions.

Usage: python3 -I ledger2.py <feed_dir> <roster_json> <out_json> [cutoff 'YYYY.MM.DD HH:MM:SS'] [from 'YYYY.MM.DD HH:MM:SS'] [member_from] [member_to]
  cutoff / from  = the SELECTED dates: a master trade counts only if it closed by the cutoff; a master opened before `from` is "pre-window"
  member_from / member_to = limit which orders of the route are counted (default: from / cutoff). The Compare panel of two routes of different accounts counts the
                  orders inside the COMMON window of the two accounts while the selected dates stay open-ended; run the ledger with the window here to check it.

Definitions
  copy      = a trade whose comment (without a trailing [tp]/[sl]/[so]) ends with  [+]#[letters]<6+ digits>
  master    = any trade (a fader may copy another fader); coverage candidates are keyed by (account, magic, comment base)
  route     = receiver account + fader magic + source account + master magic   ('' + '' = unassigned: no usable master, or not a copy)
  class     = base | pw (front text ends with PW) | extra (+#)
  parent    = the master trade a copy points at (exact ticket; a cut ticket < 10 digits only through ONE candidate or the one closed within 5 s)
  first     = earliest base copy of a parent (open time, then ticket); other base copies = repeats
  buckets   = first | rep | pw | xm (extras on a parent with a first copy) | pwOnly | xo (extras on a parent without base copy) | await | pre | unresolved | other
  coverage  = copied distinct parents / master trades with the same (account, magic, comment base) as any copied parent and opened >= the earliest copied parent
  closed DD = max(peak - cum) of the cumulative net of the first copies in (close time, ticket) order, cum and peak start at 0   ('dd', 'net_dd': matched first copies, the comparable route population)
  all-order closed DD = the same walk over EVERY closed order of the route ('dd_all', 'net_dd_all'); the dashboard ranks on either population, named explicitly
"""
import csv, gzip, json, re, sys
from collections import defaultdict, Counter
from datetime import datetime
from decimal import Decimal as D
from pathlib import Path

feed, roster_file, out_file = sys.argv[1], sys.argv[2], sys.argv[3]
CUT = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] else None
FROM = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] else None
MFROM = sys.argv[6] if len(sys.argv) > 6 and sys.argv[6] else FROM
MCUT = sys.argv[7] if len(sys.argv) > 7 and sys.argv[7] else CUT
P_ = lambda s: datetime.strptime(s, '%Y.%m.%d %H:%M:%S')

REF = re.compile(r'^(?P<front>.*?)\s*(?P<plus>\+)?#(?P<tag>[A-Za-z]*)(?P<tk>\d{6,})$')
strip_suffix = lambda c: re.sub(r'\s*\[(sl|tp|so)\]\s*$', '', c or '', flags=re.I).strip()

def parse_ref(comment):
    c = strip_suffix(comment)
    m = REF.match(c)
    if not m or not m.group('front').strip():
        return None
    front = m.group('front').strip()
    tk = m.group('tk')
    if len(tk) > 10:
        tk = tk[-10:]
    return {'plus': bool(m.group('plus')), 'tk': tk, 'pw': bool(re.search(r'(?:^|\s)PW$', front, flags=re.I))}

def base_of(base, comment):
    b = base or strip_suffix(comment)
    r = re.sub(r'\s*\+?#[A-Za-z]*\d{6,}$', '', b).strip()
    return r or b

roster = json.load(open(roster_file, encoding='utf-8'))
fader_set = {(e['a'], str(e['m'])) for e in roster['faders']}
src_by_fader = {}
for e in roster['faders']:
    if e.get('src'):
        src_by_fader[(e['a'], str(e['m']))] = set(x.strip() for x in str(e['src']).split(',') if x.strip())

T = {}
by_ticket = defaultdict(list)
for f in sorted(Path(feed).glob('trades_*.csv.gz')):
    with gzip.open(f, 'rt', encoding='utf-8-sig') as fh:
        for r in csv.DictReader(fh):
            if r['type'].upper() not in ('BUY', 'SELL'):
                continue
            key = (r['account'], r['ticket'])
            if key in T:
                continue
            T[key] = {'acct': r['account'], 'ticket': r['ticket'], 'magic': r['magic'] or '0', 'symbol': r['symbol'], 'type': r['type'].upper(),
                      'open': r['open_time'], 'close': r['close_time'], 'net': D(r['net_profit'] or '0'), 'comment': r['comment'],
                      'base0': r.get('base_comment', ''), 'basket': r.get('basket_id', ''), 'lots': r['lots']}
            by_ticket[r['ticket']].append(key)

# comment base of every trade, with the broker-comment repair ("[tp]"/"[sl]" only -> the main base of that magic)
bare = re.compile(r'^\[(tp|sl|so)\]$', re.I)
for t in T.values():
    t['base'] = base_of(t['base0'], t['comment'])
cnt = defaultdict(Counter)
for t in T.values():
    if t['magic'] == '0' or not t['base'] or bare.match(t['base']):
        continue
    cnt[t['magic']][t['base']] += 1
for t in T.values():
    if t['magic'] == '0' or (t['base'] and not bare.match(t['base'])):
        continue
    c = cnt.get(t['magic'])
    if c:
        t['base'] = max(c.items(), key=lambda kv: kv[1])[0]

def cut_ok(ts):
    return CUT is None or ts <= CUT
def member_ok(ts):
    return (MFROM is None or ts >= MFROM) and (MCUT is None or ts <= MCUT)

def link(child, ref):
    tk = ref['tk']
    if len(tk) >= 10:
        keys = by_ticket.get(tk, [])
        same = [k for k in keys if k[0] == child['acct']]
        if len(same) == 1:
            return same[0], 'exact'
        if not same and len(keys) == 1:
            return keys[0], 'exact-cross-account'
        if not keys:
            return None, 'gone'
        return None, 'ambiguous'
    srcm = src_by_fader.get((child['acct'], child['magic']))
    cands = []
    for t in T.values():
        if not t['ticket'].startswith(tk) or t['symbol'] != child['symbol']:
            continue
        if srcm is not None and t['magic'] not in srcm:
            continue
        if t['open'] > child['open']:
            continue
        cands.append(t)
    if len(cands) == 1:
        return (cands[0]['acct'], cands[0]['ticket']), 'reconstructed-prefix'
    if len(cands) > 1:
        near = [c for c in cands if abs((P_(c['close']) - P_(child['close'])).total_seconds()) <= 5]
        if len(near) == 1:
            return (near[0]['acct'], near[0]['ticket']), 'reconstructed-close-time'
        return None, 'cut-ambiguous'
    return None, 'cut-none'

# every (account, magic) that is a roster fader or has at least one copy trade is a fader (the Feed tab lists faders by their copies, the roster by its file)
for t in T.values():
    if parse_ref(t['comment']):
        fader_set.add((t['acct'], t['magic']))
# route members: every trade of a fader (account, magic) closed at the cutoff
members = []
for key, t in T.items():
    if (t['acct'], t['magic']) not in fader_set:
        continue
    if not member_ok(t['close']):
        continue
    ref = parse_ref(t['comment'])
    if not ref:
        members.append({'child': key, 'cls': 'other', 'parent': None, 'ev': 'not-a-copy', 'net': t['net']})
        continue
    pk, ev = link(t, ref)
    cls = 'extra' if ref['plus'] else ('pw' if ref['pw'] else 'base')
    members.append({'child': key, 'cls': cls, 'parent': pk, 'ev': ev, 'net': t['net']})

routes = defaultdict(lambda: {'parents': defaultdict(list), 'unassigned': []})
for c in members:
    ch = T[c['child']]
    if c['parent'] is None:
        routes[(ch['acct'], ch['magic'], '', '')]['unassigned'].append(c)
        continue
    p = T[c['parent']]
    routes[(ch['acct'], ch['magic'], p['acct'], p['magic'])]['parents'][c['parent']].append(c)

masters = list(T.values())   # any trade can be the master trade of a route (a fader may copy another fader); keys are account + magic + comment base
by_key = defaultdict(list)
for m in masters:
    by_key[(m['acct'], m['magic'], m['base'])].append(m)

def tick_list(cs):
    return sorted(c['child'][1] for c in cs)

acct_win = {}
for t in T.values():
    w = acct_win.setdefault(t['acct'], {'lo': t['open'] or t['close'], 'hi': t['close']})
    o = t['open'] or t['close']
    if o < w['lo']: w['lo'] = o
    if t['close'] > w['hi']: w['hi'] = t['close']
out = {'cutoff': CUT, 'from': FROM, 'member_from': MFROM, 'member_to': MCUT, 'accounts': acct_win, 'routes': {}}
for rk, R in routes.items():
    a, m, sa, sm = rk
    row = {k: 0 for k in ('n', 'first_n', 'rep_n', 'pw_n', 'xm_n', 'pwonly_n', 'xo_n', 'await_n', 'pre_n', 'unres_n', 'other_n')}
    net = {k: D(0) for k in ('all', 'first', 'rep', 'pw', 'xm', 'pwonly', 'xo', 'await', 'pre', 'unres', 'other')}
    tick = {k: [] for k in ('first', 'rep', 'pw', 'xm', 'pwonly', 'xo', 'await', 'pre', 'unres', 'other')}
    matched_parents, master_net = [], D(0)
    copied_parents = set()
    all_children = []
    for pk, cs in R['parents'].items():
        p = T[pk]
        all_children += cs
        parent_closed = p['close'] != '' and cut_ok(p['close'])
        base = sorted([c for c in cs if c['cls'] == 'base'], key=lambda c: (T[c['child']]['open'], c['child'][1]))
        pws = [c for c in cs if c['cls'] == 'pw']; exs = [c for c in cs if c['cls'] == 'extra']
        def put(b, lst):
            for c in lst:
                row[b + '_n'] += 1; net[b] += c['net']; tick[b].append(c['child'][1])
        if not parent_closed:
            put('await', cs); copied_parents.add(pk); continue
        if FROM and T[pk]['open'] < FROM:
            put('pre', [c for c in cs if c['cls'] != 'extra']);
            put('pre', [c for c in cs if c['cls'] == 'extra']);
            if any(c['cls'] != 'extra' for c in cs):
                copied_parents.add(pk)
            continue
        if base:
            matched_parents.append(pk); master_net += p['net']; copied_parents.add(pk)
            put('first', base[:1]); put('rep', base[1:]); put('pw', pws); put('xm', exs)
        else:
            if pws:
                put('pwonly', pws); copied_parents.add(pk)
            put('xo', exs)
    for c in R['unassigned']:
        all_children.append(c)
        b = 'other' if c['cls'] == 'other' else 'unres'
        row[b + '_n'] += 1; net[b] += c['net']; tick[b].append(c['child'][1])
    row['n'] = len(all_children)
    net['all'] = sum((c['net'] for c in all_children), D(0))
    total_buckets = sum((net[k] for k in ('first', 'rep', 'pw', 'xm', 'pwonly', 'xo', 'await', 'pre', 'unres', 'other')), D(0))
    # capture
    mp = len(matched_parents)
    if mp == 0:
        note, cap, capall = 'No matched master trades', None, None
    elif master_net > D('0.005'):
        note, cap, capall = 'Master profitable', None, None
    elif master_net >= D('-0.005'):
        note, cap, capall = 'Master broke even', None, None
    else:
        note = 'Master lost'; cap = float(net['first'] / -master_net * 100)
        capall = float((net['first'] + net['rep'] + net['pw'] + net['xm']) / -master_net * 100)
    # closed drawdown of the first copies
    firsts = sorted([T[(a, t)] for t in tick['first']], key=lambda t: (t['close'], t['ticket']))
    cum = peak = dd = D(0)
    for t in firsts:
        cum += t['net']
        if cum > peak: peak = cum
        if peak - cum > dd: dd = peak - cum
    # closed drawdown of ALL closed orders of the route (the second, explicitly named population: repeats, PREWIN legs, extras and unmatched orders included)
    allord = sorted([T[c['child']] for c in all_children], key=lambda t: (t['close'], t['ticket']))
    cum = peak = dd_all = D(0)
    for t in allord:
        cum += t['net']
        if cum > peak: peak = cum
        if peak - cum > dd_all: dd_all = peak - cum
    # coverage
    cov_n = len(copied_parents); cov_d = 0; since = None
    if copied_parents and not (sa == '' and sm == ''):
        since = min(T[pk]['open'] for pk in copied_parents)
        keys = {(T[pk]['acct'], T[pk]['magic'], T[pk]['base']) for pk in copied_parents}
        elig = set()
        for k in keys:
            for mt in by_key.get(k, []):
                if FROM and mt['close'] < FROM:
                    continue
                if mt['open'] >= since and (CUT is None or mt['open'] <= CUT):
                    elig.add((mt['acct'], mt['ticket']))
        cov_d = len(elig); inside = len(copied_parents & elig); cov_n_in = inside
    else:
        cov_n_in = 0
    days = len({T[c['child']]['close'][:10] for c in all_children})
    bsk = len({(T[c['child']]['acct'], T[c['child']]['magic'], T[c['child']]['basket']) for c in all_children if T[c['child']]['basket']})
    ev = Counter(c['ev'] for c in all_children)
    out['routes']['|'.join(rk)] = {
        'n': row['n'], 'net_all': str(net['all']), 'matched_parents': mp, 'parent_tickets': sorted(p[1] for p in matched_parents), 'master_net': str(master_net),
        'first_net': str(net['first']), 'capture': cap, 'capture_all': capall, 'capture_note': note,
        'buckets': {k: {'n': row[k + '_n'], 'net': str(net[k]), 'tickets': sorted(tick[k])} for k in ('first', 'rep', 'pw', 'xm', 'pwonly', 'xo', 'await', 'pre', 'unres', 'other')},
        'legs_net': str(net['rep'] + net['pw'] + net['xm']), 'total_buckets': str(total_buckets),
        'cov_copied': cov_n_in, 'cov_eligible': cov_d, 'cov_all_copied': cov_n, 'since': since,
        'dd': str(dd), 'net_dd': (float(net['first'] / dd) if dd > 0 else None), 'dd_all': str(dd_all), 'net_dd_all': (float(net['all'] / dd_all) if dd_all > 0 else None), 'days': days, 'baskets': bsk,
        'evidence': dict(ev), 'reconstructed_n': sum(v for k, v in ev.items() if k.startswith('reconstructed')),
    }
json.dump(out, open(out_file, 'w'), indent=1, default=str)
print('members', len(members), 'routes', len(out['routes']))
