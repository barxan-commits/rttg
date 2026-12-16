"""Which COLUMNS differ between two builds on the SAME generation? (companion of diff_surfaces.py, which only prints the first examples)

usage: python3 -I diff_classify.py <out_dir_build1> <out_dir_build2> [--allow allow.json]     (each holds surfaces.json + workbook.xlsx [+ workbook_<account>.xlsx] from staging_release.mjs)
Counts every difference of the four surfaces per surface and column / tile / row label, so that "the builds agree on every number" can be stated per column:
  Feed rows (one dict per route)      per column header
  Roster cards                        per tile label / row label
  Compare panels                      per row label
  workbook sheets                     per column header (a column present on one side only is counted as added / removed, never as a value difference)
With --allow the columns listed in the file are the ones that are EXPECTED to differ (new columns, "unavailable" instead of 0 %, "not checked" instead of a blank): the script then reports the differences
OUTSIDE that list and exits 1 when there are any. Without --allow it only prints the table."""
import json, sys, glob, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from read_xlsx import read
args = [a for a in sys.argv[1:]]
allow = None
if '--allow' in args:
    i = args.index('--allow'); allow = json.load(open(args[i + 1])); del args[i:i + 2]
d1, d2 = args[0], args[1]
A = json.load(open(d1 + '/surfaces.json')); B = json.load(open(d2 + '/surfaces.json'))
cnt = collections.Counter(); ex = {}
def note(where, key, a, b):
    cnt[where] += 1
    if where not in ex: ex[where] = (key, str(a)[:90], str(b)[:90])
# Feed
ka, kb = set(A['feed']['rows']), set(B['feed']['rows'])
if ka != kb: note('feed route set', '', len(ka - kb), len(kb - ka))
for k in ka & kb:
    for h in set(A['feed']['rows'][k]) | set(B['feed']['rows'][k]):
        a, b = A['feed']['rows'][k].get(h), B['feed']['rows'][k].get(h)
        if a != b: note('feed | ' + h, k, a, b)
# Roster cards
ra, rb = A['roster'], B['roster']
if set(ra) != set(rb): note('roster card set', '', len(set(ra) - set(rb)), len(set(rb) - set(ra)))
for k in set(ra) & set(rb):
    ca, cb = ra[k], rb[k]
    for lab in set(ca['tiles']) | set(cb['tiles']):
        if ca['tiles'].get(lab) != cb['tiles'].get(lab): note('roster tile | ' + lab, k, ca['tiles'].get(lab), cb['tiles'].get(lab))
    if len(ca['rows']) != len(cb['rows']): note('roster row count', k, len(ca['rows']), len(cb['rows']))
    else:
        for (la, va), (lb, vb) in zip(ca['rows'], cb['rows']):
            if va != vb: note('roster row | ' + lb[:50], k, va, vb)
# Compare
pa, pb = A['compare'], B['compare']
if set(pa) != set(pb): note('compare pair set', '', len(set(pa) - set(pb)), len(set(pb) - set(pa)))
for pk in set(pa) & set(pb):
    xa, xb = pa[pk].get('rows') or {}, pb[pk].get('rows') or {}
    for lab in set(xa) | set(xb):
        if xa.get(lab) != xb.get(lab): note('compare | ' + lab[:50], pk, xa.get(lab), xb.get(lab))
# workbooks: per column header
def cmp_wb(p1, p2, tag):
    w1, w2 = read(p1), read(p2)
    if list(w1) != list(w2): note(tag + ' sheet names', '', list(w1), list(w2)); return
    for sh in w1:
        r1, r2 = w1[sh], w2[sh]
        if not r1 or not r2: continue
        if sh == 'Info':      # key / value rows: compared by label, so that one inserted row does not shift the rest
            skip = ('Exported', 'Refresh status', 'Generation age at export')
            m1 = {str(x[0]): x for x in r1 if x}; m2 = {str(x[0]): x for x in r2 if x}
            for lab in m1.keys() | m2.keys():
                if lab.startswith(skip): continue
                if lab not in m2: note('workbook Info | only in build 1: ' + lab[:60], '', m1[lab], '')
                elif lab not in m1: note('workbook Info | only in build 2: ' + lab[:60], '', '', m2[lab])
                elif m1[lab] != m2[lab]: note('workbook Info | ' + lab[:60], '', m1[lab], m2[lab])
            continue
        h1, h2 = r1[0], r2[0]
        if len(r1) != len(r2): note('workbook ' + sh + ' | row count', '', len(r1), len(r2)); continue
        idx2 = {h: i for i, h in enumerate(h2) if isinstance(h, str)}
        for h in h1:
            if isinstance(h, str) and h not in idx2: note('workbook ' + sh + ' | column only in build 1: ' + h, '', '', '')
        for h in h2:
            if isinstance(h, str) and h not in set(x for x in h1 if isinstance(x, str)): note('workbook ' + sh + ' | column only in build 2: ' + h, '', '', '')
        pairs = [(i, idx2[h]) for i, h in enumerate(h1) if isinstance(h, str) and h in idx2]
        for ri in range(1, len(r1)):
            x, y = r1[ri], r2[ri]
            for i, j in pairs:
                a = x[i] if i < len(x) else None; b = y[j] if j < len(y) else None
                if a != b: note('workbook ' + sh + ' | ' + str(h1[i])[:60], str(x[0] if x else ''), a, b)
cmp_wb(d1 + '/workbook.xlsx', d2 + '/workbook.xlsx', 'workbook')
n = 0
for f in sorted(glob.glob(d1 + '/workbook_*.xlsx')):
    g = d2 + '/' + os.path.basename(f)
    if os.path.exists(g): cmp_wb(f, g, 'per-account workbook'); n += 1
    else: note('missing per-account workbook', os.path.basename(f), '', '')
print('compared: Feed %d rows, Roster %d cards, Compare %d pairs, workbook + %d per-account workbooks' % (len(ka), len(ra), len(pa), n))
print('differences: %d in %d columns / labels' % (sum(cnt.values()), len(cnt)))
for w, c in sorted(cnt.items(), key=lambda kv: (-kv[1], kv[0])):
    mark = ''
    if allow is not None: mark = '   [expected]' if any(w == a or w.startswith(a) for a in allow) else '   [NOT EXPECTED]'
    print('%7d  %-95s e.g. %s %r -> %r%s' % (c, w[:95], ex[w][0][:40], ex[w][1][:40], ex[w][2][:40], mark))
if allow is not None:
    bad = [w for w in cnt if not any(w == a or w.startswith(a) for a in allow)]
    print('\nOUTSIDE the expected list: %d column(s) / label(s)' % len(bad)); [print('   ', w) for w in bad]
    sys.exit(1 if bad else 0)
