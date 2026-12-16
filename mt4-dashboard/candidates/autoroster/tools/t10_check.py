#!/usr/bin/env python3
"""The T10 open-only strategies (evidence/T10_open_only.csv): fader magics 261203781 / 261203782 / 261203783 on account 48754085 (master 26041762).
Reads the surfaces.json of staging_release.mjs runs (Feed rows and Roster cards) and prints what each surface says about those routes.
usage: python3 -I t10_check.py <surfaces.json> [<surfaces.json> ...]"""
import json, sys

FADERS = ('261203781', '261203782', '261203783'); ACCT = '48754085'
for path in sys.argv[1:]:
    S = json.load(open(path, encoding='utf-8'))
    feed = S['feed']['rows']
    print('==', path.split('/')[-2], '· build', S['meta']['build'], '· generation', S['meta']['genManifest'])
    keys = sorted(k for k in feed if k.split('|')[0] == ACCT and k.split('|')[1] in FADERS)
    print('  Feed rows for the three faders:', len(keys))
    for k in keys:
        r = feed[k]
        print('   ', k, {h: r.get(h) for h in ('Orders', 'Net $ (all orders)', 'Roster entry', 'Status') if h in r})
    cards = S.get('roster', {}).get('cards') or S.get('roster', {})
    n = 0
    if isinstance(cards, dict):
        for k, c in cards.items():
            if isinstance(k, str) and k.split('|')[0] == ACCT and len(k.split('|')) > 1 and k.split('|')[1] in FADERS:
                n += 1
    print('  Roster cards for the three faders:', n)
