import json, sys, collections
d = sys.argv[1]
P = json.load(open(d + '/pairs.json'))['accounts']
def r2(v): return None if v is None else round(v, 2)
for acc, nm in (('48761260', 'T29'), ('48753031', 'T15'), ('48761286', 'T30')):
    a = P[acc]; print('==', nm, acc, 'closes', a['picked'], 'net', r2(a['net']), '· masters', r2(a['masters']), '· faders', r2(a['faders']), '· other', r2(a['other']), '· consistent', a['consistent'], '· routes', len(a['routes']), '· strategies', len(a['whole']))
    mt = sum(r['masterNet'] or 0 for r in a['routes'] if r['comparable']); ft = sum(r['firstNet'] or 0 for r in a['routes'] if r['comparable']); pn = sum(r['pairNet'] or 0 for r in a['routes'] if r['comparable'])
    print('   matched (comparable routes): master', r2(mt), 'first copies', r2(ft), 'combined', r2(pn), '· fader route nets', r2(sum(r['fs']['net'] for r in a['routes'] if r['fs'])))
    by = collections.defaultdict(lambda: [0, 0.0, 0, 0.0])
    for r in a['routes']:
        k = (r['f'], r['sa'] or 'unassigned', r['sm'] or '-'); o = by[k]; o[0] += r['fs']['n'] if r['fs'] else 0; o[1] += r['fs']['net'] if r['fs'] else 0; o[2] += r['fN']; o[3] += r['firstNet'] or 0
    if nm == 'T15':
        for k, o in sorted(by.items()):
            if k[0] in ('7691', '7692'): print('   fader', k, 'orders', o[0], 'net', r2(o[1]), 'matched first-copy parents', o[2], 'first-copy net', r2(o[3]))
    if nm == 'T30':
        for k, o in sorted(by.items()):
            if k[0] == '261122206' or k[0] in ('261122162', '261122167'): print('   fader', k, 'orders', o[0], 'net', r2(o[1]), 'parents', o[2], 'first-copy net', r2(o[3]))
    if nm == 'T29':
        for r in a['routes']: print('   pair', r['f'], '<-', r['sa'], r['sm'], 'orders', r['fs']['n'], 'fader net', r2(r['fs']['net']), 'matched master', r2(r['masterNet']), 'first', r2(r['firstNet']), 'combined', r2(r['pairNet']), 'coverage', r2(r['coverage']))
