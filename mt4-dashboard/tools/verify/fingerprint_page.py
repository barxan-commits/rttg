#!/usr/bin/env python3
"""usage: python3 -I fingerprint_page.py <index.html>
Prints what Files -> Data generation shows for a dashboard file: the SHA-256 of the whole file, of the text of the main script element (<script id="mt4main">) and of the roster data element
(<script type="application/json" id="rosterData">), each with its size in UTF-8 bytes. The page computes the last two from its own DOM, so they can be compared without reading the served file."""
import hashlib, sys
raw = open(sys.argv[1], 'rb').read(); t = raw.decode('utf-8')
def between(a, b):
    i = t.index(a) + len(a); return t[i:t.index(b, i)]
def line(label, s):
    b = s if isinstance(s, bytes) else s.encode('utf-8'); print('%-12s SHA-256 %s  (%d bytes)' % (label, hashlib.sha256(b).hexdigest(), len(b)))
line('file', raw)
line('main script', between('<script id="mt4main">', '</script>'))
line('roster data', between('<script type="application/json" id="rosterData">', '</script>'))
