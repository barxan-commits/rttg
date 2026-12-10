"""Differential of two builds on the SAME generation: what changed on the four surfaces (Feed, Roster cards, Compare, saved Excel)?

usage: python3 -I diff_surfaces.py <out_dir_build1> <out_dir_build2>        (each holds surfaces.json + workbook.xlsx [+ workbook_<account>.xlsx] from staging_release.mjs)
Every difference is classified:
  NUMBER   a Feed cell, a Roster tile value, a bucket / table cell other than a row label, a Compare cell, a workbook cell: must be zero for a presentation-only patch
  WORDING  a tooltip, a chip, a tile class, a card name, a row LABEL or a Compare cell of an observed route that says "roster says ..." / "saved" / "not stated" instead of "unknown"
Prints the counts per class and per kind of card (observed / configured) and the first examples; exit code 1 when a NUMBER differs.
"""
import json, sys, glob, os
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from read_xlsx import read
d1, d2 = sys.argv[1], sys.argv[2]
A = json.load(open(d1 + '/surfaces.json')); B = json.load(open(d2 + '/surfaces.json'))
num_diff = []; word_diff = []
def note(kind, where, key, a, b): (num_diff if kind == 'NUMBER' else word_diff).append((where, key, str(a)[:110], str(b)[:110]))

# Feed
ka, kb = set(A['feed']['rows']), set(B['feed']['rows'])
if ka != kb: note('NUMBER', 'feed route set', '', len(ka - kb), len(kb - ka))
for k in ka & kb:
    for h in set(A['feed']['rows'][k]) | set(B['feed']['rows'][k]):
        a, b = A['feed']['rows'][k].get(h), B['feed']['rows'][k].get(h)
        if a != b: note('NUMBER', 'feed ' + h, k, a, b)
# Roster cards
ra, rb = A['roster'], B['roster']
if set(ra) != set(rb): note('NUMBER', 'roster card set', '', len(set(ra) - set(rb)), len(set(rb) - set(ra)))
for k in set(ra) & set(rb):
    ca, cb = ra[k], rb[k]
    for lab in set(ca['tiles']) | set(cb['tiles']):
        if ca['tiles'].get(lab) != cb['tiles'].get(lab): note('NUMBER', 'roster tile ' + lab, k, ca['tiles'].get(lab), cb['tiles'].get(lab))
        if ca['tips'].get(lab) != cb['tips'].get(lab): note('WORDING', 'roster tooltip ' + lab, k, ca['tips'].get(lab), cb['tips'].get(lab))
        if ca.get('cls', {}).get(lab) != cb.get('cls', {}).get(lab): note('WORDING', 'roster tile class ' + lab, k, ca.get('cls', {}).get(lab), cb.get('cls', {}).get(lab))
    if ca.get('name') != cb.get('name'): note('WORDING', 'roster card name', k, ca.get('name'), cb.get('name'))
    if ca.get('chips') != cb.get('chips'): note('WORDING', 'roster chips', k, ca.get('chips'), cb.get('chips'))
    if len(ca['rows']) != len(cb['rows']): note('NUMBER', 'roster row count', k, len(ca['rows']), len(cb['rows']))
    else:
        for (la, va), (lb, vb) in zip(ca['rows'], cb['rows']):
            if la != lb: note('WORDING', 'roster row label', k, la, lb)
            if va != vb: note('NUMBER', 'roster row cells ' + lb[:40], k, va, vb)
# Compare
pa, pb = A['compare'], B['compare']
if set(pa) != set(pb): note('NUMBER', 'compare pair set', '', len(set(pa) - set(pb)), len(set(pb) - set(pa)))
for pk in set(pa) & set(pb):
    ra_, rb_ = pa[pk].get('rows') or {}, pb[pk].get('rows') or {}
    labs_a, labs_b = set(ra_), set(rb_)
    for lab in labs_a | labs_b:
        a, b = ra_.get(lab), rb_.get(lab)
        if a != b:
            wording = any(w in str(a) + str(b) for w in ('roster says', 'not in the roster', 'not stated', 'unknown')) or lab.startswith('Extra')
            note('WORDING' if wording else 'NUMBER', 'compare row ' + lab[:50], pk, a, b)
# Excel
def sheets(p): return read(p)
def cmp_wb(p1, p2, tag):
    w1, w2 = sheets(p1), sheets(p2)
    if list(w1) != list(w2): note('NUMBER', tag + ' sheet names', '', list(w1), list(w2)); return
    for sh in w1:
        r1, r2 = w1[sh], w2[sh]
        if len(r1) != len(r2): note('NUMBER', tag + ' ' + sh + ' row count', '', len(r1), len(r2)); continue
        for i, (x, y) in enumerate(zip(r1, r2)):
            if sh == 'Info' and x and str(x[0]).startswith(('Exported', 'Refresh status')): continue      # clock of the export / of the last read: differs between two runs by construction
            if x != y: note('NUMBER', tag + ' ' + sh + ' row ' + str(i), (x[0] if x else ''), [c for c in x if c not in y][:2], [c for c in y if c not in x][:2])
cmp_wb(d1 + '/workbook.xlsx', d2 + '/workbook.xlsx', 'workbook')
n_chunks = 0
for f in sorted(glob.glob(d1 + '/workbook_*.xlsx')):
    g = d2 + '/' + os.path.basename(f)
    if os.path.exists(g): cmp_wb(f, g, os.path.basename(f)); n_chunks += 1
    else: note('NUMBER', 'missing per-account workbook', os.path.basename(f), '', '')
print('compared: Feed %d rows, Roster %d cards, Compare %d pairs, workbook + %d per-account workbooks' % (len(ka), len(ra), len(pa), n_chunks))
import collections
print('NUMBER differences: %d' % len(num_diff)); [print('   ', x) for x in num_diff[:10]]
by = collections.Counter(w[0] for w in word_diff)
print('WORDING differences: %d  (%s)' % (len(word_diff), ', '.join('%s: %d' % kv for kv in by.most_common(8))))
observed_am = {k.split('|')[0] + '|' + k.split('|')[1] for k, c in rb.items() if (c.get('name') or '').startswith('Observed copy')}
def is_obs(key):
    parts = (key or '').replace('~', '|').split('|')
    return any(parts[i] + '|' + parts[i + 1] in observed_am for i in range(0, len(parts) - 1, 4)) if len(parts) >= 2 else False
obs = collections.Counter('observed route' if is_obs(w[1]) else 'configured route' for w in word_diff if w[1])
print('wording differences by kind of route:', dict(obs))
for w in word_diff[:6]: print('   ', w)
sys.exit(1 if num_diff else 0)
