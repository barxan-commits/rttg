#!/usr/bin/env python3
"""a01 - the automatic saved-roster module (engine + overlay + screens), inserted after the embedded roster, and the generation key that must change with it."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pe import Patch
P = Patch(sys.argv[1])
engine = open(os.path.join(HERE, '..', 'engine', 'roster_engine.js'), encoding='utf-8').read()
engine = '\n'.join(l for l in engine.split('\n') if not l.startswith('if (typeof module') and not l.startswith('if (typeof globalThis')).rstrip('\n') + '\n'
module = open(os.path.join(HERE, '..', 'page', 'autoroster_page.js'), encoding='utf-8').read()
assert '/*@@ENGINE@@*/' in module
module = module.replace('/*@@ENGINE@@*/', engine.rstrip('\n'))
ROSTER = "const ROSTER = (() => { try { return JSON.parse(document.getElementById('rosterData').textContent); } catch (e) { return null; } })();\n"
P.rep(ROSTER, ROSTER + module.rstrip('\n') + '\n', name='automatic roster module after the embedded roster')
# every cache keyed by the generation must also change when the visible roster changes
P.rep("let GK_ID, GK_D, GK_O, GK_S = '';", "let GK_ID, GK_D, GK_O, GK_S = '', GK_R = -1, AR_REV = 0;", name='generation key: roster revision')
P.rep("const GEN_KEY = () => { const g = DB.gen; if (g.id !== GK_ID || g.digest !== GK_D || g.openDigest !== GK_O || !GK_S) { GK_ID = g.id; GK_D = g.digest; GK_O = g.openDigest; GK_S = g.id + ':' + g.digest + ':' + g.openDigest; } return GK_S; };",
      "const GEN_KEY = () => { const g = DB.gen; if (g.id !== GK_ID || g.digest !== GK_D || g.openDigest !== GK_O || GK_R !== AR_REV || !GK_S) { GK_ID = g.id; GK_D = g.digest; GK_O = g.openDigest; GK_R = AR_REV; GK_S = g.id + ':' + g.digest + ':' + g.openDigest + (AR_REV ? ':r' + AR_REV : ''); } return GK_S; };", name='generation key includes the roster revision')
P.save()
