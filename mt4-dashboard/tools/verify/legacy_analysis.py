"""Legacy underscore-suffix copier candidates (reviewer's legacy_ticket_candidates.csv), checked against the trade files of ONE read generation.

usage: python3 -I legacy_analysis.py <feed_dir> <legacy_ticket_candidates.csv> <out_dir>

For every candidate row it re-derives, from the trade files only (current + archive, deduplicated by account+ticket):
  * the child exists, is a closed market order of the receiver, and its comment is  <PREFIX>_<ticket>[tp|sl|so]
  * how many records of ANY account carry the candidate parent ticket (must be exactly one) and that record's account / magic equal the candidate's
  * same symbol, same side, parent opened no later than the child, delay child-open - parent-open
  * lots ratio, close-time distance, sign agreement of the two results
  * how often one parent ticket is used by more than one child (double-count risk) and whether the parent is itself a recognised copy of a master (second hop)
and lists, individually, the orders of the two unassigned groups of the receiver that are NOT in the candidate list.
It never creates a link: the result is evidence for the owner's decision, nothing is backfilled.
"""
import csv, gzip, glob, json, os, re, sys
from collections import Counter, defaultdict
from datetime import datetime
from statistics import median

feed, cand_file, out_dir = sys.argv[1:4]
os.makedirs(out_dir, exist_ok=True)
P_ = lambda s: datetime.strptime(s, '%Y.%m.%d %H:%M:%S')
cands = list(csv.DictReader(open(cand_file, encoding='utf-8-sig')))
RECV = {c['receiver'] for c in cands}
assert len(RECV) == 1, RECV
RECV = RECV.pop()
want_parent = {c['candidate_parent'] for c in cands}
REF = re.compile(r'^(?P<front>.*?)\s*(?P<plus>\+)?#(?P<tag>[A-Za-z]*)(?P<tk>\d{6,})$')
strip_suffix = lambda c: re.sub(r'\s*\[(sl|tp|so)\]\s*$', '', c or '', flags=re.I).strip()
UND = re.compile(r'^(?P<prefix>[A-Za-z][A-Za-z0-9]*)_(?P<tk>\d{6,})$')

def is_copy_comment(c):
    m = REF.match(strip_suffix(c)); return bool(m and m.group('front').strip())

rows_by_key = {}                      # (account, ticket) -> row (current file wins over archive)
recv_rows = {}
anyacct = defaultdict(dict)           # parent ticket (candidates only) -> {(account, ticket): row}
nfiles = 0
for f in sorted(glob.glob(feed + '/trades_*.csv.gz')) + sorted(glob.glob(feed + '/archive_trades_*.csv.gz')):
    arch = os.path.basename(f).startswith('archive_'); nfiles += 1
    with gzip.open(f, 'rt', encoding='utf-8-sig') as fh:
        for r in csv.DictReader(fh):
            if r['type'].upper() not in ('BUY', 'SELL'): continue
            key = (r['account'], r['ticket'])
            if r['account'] == RECV:
                if key not in recv_rows or (recv_rows[key][1] and not arch): recv_rows[key] = (r, arch)
            if r['ticket'] in want_parent:
                if key not in anyacct[r['ticket']] or (anyacct[r['ticket']][key][1] and not arch): anyacct[r['ticket']][key] = (r, arch)
print('files read', nfiles, '· receiver trades', len(recv_rows), '· candidate parent tickets with a record', len(anyacct), 'of', len(want_parent))

res = []; delays = defaultdict(list); ratios = defaultdict(list); closed_gap = defaultdict(list); agree = defaultdict(lambda: [0, 0])
parent_use = defaultdict(list); fmt_counts = Counter(); problems = defaultdict(list)
for c in cands:
    ch = recv_rows.get((RECV, c['child']))
    fmt = None; out = {'child': c['child'], 'route': c['route'], 'candidate': c['candidate_account'] + '/' + c['candidate_magic'], 'ok': True, 'why': []}
    if not ch: out['ok'] = False; out['why'].append('child not found in the trade files'); res.append(out); problems['child missing'].append(c['child']); continue
    r = ch[0]; cm = strip_suffix(r['comment']); m = UND.match(cm)
    if not m: out['ok'] = False; out['why'].append('comment %r is not <PREFIX>_<ticket>' % r['comment'])
    else:
        fmt = m.group('prefix') + '_<ticket>'
        if m.group('tk') != c['candidate_parent']: out['ok'] = False; out['why'].append('comment ticket %s != candidate parent %s' % (m.group('tk'), c['candidate_parent']))
    if r['comment'] != c['comment']: out['ok'] = False; out['why'].append('comment differs from the CSV')
    out['format'] = fmt; fmt_counts[(fmt, c['candidate_account'] + '/' + c['candidate_magic'])] += 1
    recs = anyacct.get(c['candidate_parent'], {})
    out['records_with_ticket'] = len(recs)
    if len(recs) != 1: out['ok'] = False; out['why'].append('%d records carry the ticket %s' % (len(recs), c['candidate_parent']))
    pr = None
    for (a_, t_), (pp, _arch) in recs.items():
        if a_ == c['candidate_account'] and pp['magic'] == c['candidate_magic']: pr = pp
    if pr is None: out['ok'] = False; out['why'].append('no record of account %s magic %s with that ticket' % (c['candidate_account'], c['candidate_magic']))
    else:
        out['same_symbol'] = pr['symbol'] == r['symbol']; out['same_side'] = pr['type'].upper() == r['type'].upper()
        po, co = P_(pr['open_time']), P_(r['open_time']); d = (co - po).total_seconds(); out['delay_s'] = d; out['child_open'] = r['open_time']; out['parent_open'] = pr['open_time']
        out['parent_opened_by_child'] = po <= co
        if not out['same_symbol']: out['ok'] = False; out['why'].append('symbol differs')
        if not out['same_side']: out['ok'] = False; out['why'].append('side differs')
        if not out['parent_opened_by_child']: out['ok'] = False; out['why'].append('parent opened after the child')
        key = c['candidate_account'] + '/' + c['candidate_magic']; delays[key].append(d)
        try: ratios[key].append(float(r['lots']) / float(pr['lots']))
        except Exception: pass
        if r['close_time'] and pr['close_time']:
            closed_gap[key].append(abs((P_(r['close_time']) - P_(pr['close_time'])).total_seconds()))
        try:
            a_, b_ = float(r['net_profit']), float(pr['net_profit'])
            agree[key][0] += 1 if (a_ >= 0) == (b_ >= 0) else 0; agree[key][1] += 1
        except Exception: pass
        parent_use[(c['candidate_account'], c['candidate_parent'])].append(c['child'])
        out['parent_comment'] = pr['comment']; out['parent_is_recognised_copy'] = is_copy_comment(pr['comment'])
        mm = REF.match(strip_suffix(pr['comment'])); out['parent_upstream_ticket'] = mm.group('tk') if mm else ''
    res.append(out)
    if not out['ok']: problems['; '.join(out['why'])[:90]].append(c['child'])

def pct(v, q):
    v = sorted(v); return v[min(len(v) - 1, int(q * (len(v) - 1) + 0.5))] if v else None
summary = {'candidates': len(cands), 'all_checks_pass': sum(1 for o in res if o['ok']), 'by_format_and_parent': {'%s -> %s' % k: v for k, v in fmt_counts.items()}, 'problems': {k: len(v) for k, v in problems.items()}}
summary['parents_used_by_more_than_one_child'] = sum(1 for v in parent_use.values() if len(v) > 1)
summary['distinct_parents'] = len(parent_use)
summary['parent_is_itself_a_recognised_copy'] = Counter(str(o.get('parent_is_recognised_copy')) for o in res)
summary['delay_seconds (child open - parent open)'] = {k: {'n': len(v), 'min': min(v), 'p50': pct(v, .5), 'p90': pct(v, .9), 'p99': pct(v, .99), 'max': max(v)} for k, v in delays.items()}
summary['lots_ratio child/parent'] = {k: {'min': round(min(v), 4), 'median': round(median(v), 4), 'max': round(max(v), 4)} for k, v in ratios.items()}
summary['close_gap_seconds |child close - parent close|'] = {k: {'p50': pct(v, .5), 'p90': pct(v, .9), 'max': max(v)} for k, v in closed_gap.items()}
summary['result sign agreement child/parent'] = {k: '%d of %d' % (v[0], v[1]) for k, v in agree.items()}

# ---- the receiver's unassigned groups: orders not in the candidate list, individually
cand_children = {c['child'] for c in cands}
routes = sorted({c['route'] for c in cands})
magics = sorted({r.split('|')[1] for r in routes})
rest = []
for (a_, t_), (r, arch) in sorted(recv_rows.items(), key=lambda kv: kv[0][1]):
    if r['magic'] not in magics or not r['close_time']: continue          # closed orders only (open orders are not route orders)
    if is_copy_comment(r['comment']): continue                           # recognised copies are on their own routes
    if t_ in cand_children: continue
    # diagnostic only: same-symbol same-side records of the candidate senders opened within 60 s before the child (never used to create a link)
    rest.append({'ticket': t_, 'magic': r['magic'], 'comment': r['comment'], 'symbol': r['symbol'], 'type': r['type'], 'lots': r['lots'], 'open_time': r['open_time'], 'close_time': r['close_time'], 'net_profit': r['net_profit'], 'file_tag': r.get('file_tag', '')})
summary['unassigned group orders not in the candidate list'] = len(rest)
group_tot = Counter(); group_net = defaultdict(float)
for (a_, t_), (r, arch) in recv_rows.items():
    if r['magic'] in magics and r['close_time'] and not is_copy_comment(r['comment']):
        group_tot[r['magic']] += 1; group_net[r['magic']] += float(r['net_profit'])
summary['unassigned group sizes (closed orders outside the recognised-copy parser)'] = {m: {'orders': group_tot[m], 'net': round(group_net[m], 2), 'in candidate list': sum(1 for t in cand_children if recv_rows.get((RECV, t)) and recv_rows[(RECV, t)][0]['magic'] == m)} for m in magics}

# the four (or however many) remaining orders: look for any same-symbol, same-side record opened within 120 s BEFORE the child on the two candidate senders
senders = {('48750213', '78235'), ('48752374', '7675')}
sender_rows = defaultdict(list)
for f in sorted(glob.glob(feed + '/trades_48750213_*.csv.gz')) + sorted(glob.glob(feed + '/trades_48752374_*.csv.gz')) + sorted(glob.glob(feed + '/archive_trades_48750213*.csv.gz')) + sorted(glob.glob(feed + '/archive_trades_48752374*.csv.gz')):
    with gzip.open(f, 'rt', encoding='utf-8-sig') as fh:
        for r in csv.DictReader(fh):
            if r['type'].upper() in ('BUY', 'SELL') and (r['account'], r['magic']) in senders: sender_rows[(r['account'], r['magic'])].append(r)
for o in rest:
    co = P_(o['open_time']); near = []
    for k, lst in sender_rows.items():
        for pr in lst:
            if pr['symbol'] == o['symbol']:
                d = (co - P_(pr['open_time'])).total_seconds()
                if -5 <= d <= 120: near.append({'sender': '%s/%s' % k, 'ticket': pr['ticket'], 'type': pr['type'], 'open': pr['open_time'], 'delay_s': d, 'same_side': pr['type'].upper() == o['type'].upper(), 'comment': pr['comment']})
    o['diagnostic_nearby_sender_records (NOT links)'] = near[:6]; o['why_not_a_candidate'] = ('comment %r has no <PREFIX>_<ticket> form' % o['comment']) if not UND.match(strip_suffix(o['comment'])) else 'underscore form, but the reviewer file has no row for it (ticket not found / not unique / wrong side or symbol / parent opened later)'
json.dump({'summary': summary, 'remaining_orders': rest}, open(out_dir + '/legacy_summary.json', 'w'), indent=1, default=str)
with open(out_dir + '/legacy_checked.csv', 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['child', 'route', 'candidate', 'format', 'ok', 'records_with_ticket', 'same_symbol', 'same_side', 'parent_opened_by_child', 'delay_s', 'child_open', 'parent_open', 'parent_comment', 'parent_is_recognised_copy', 'parent_upstream_ticket', 'why'])
    for o in res: w.writerow([o['child'], o['route'], o['candidate'], o.get('format'), o['ok'], o.get('records_with_ticket'), o.get('same_symbol'), o.get('same_side'), o.get('parent_opened_by_child'), o.get('delay_s'), o.get('child_open'), o.get('parent_open'), o.get('parent_comment'), o.get('parent_is_recognised_copy'), o.get('parent_upstream_ticket'), '; '.join(o['why'])])
print(json.dumps(summary, indent=1, default=str))
print('remaining orders:', json.dumps(rest, indent=1, default=str)[:3500])
