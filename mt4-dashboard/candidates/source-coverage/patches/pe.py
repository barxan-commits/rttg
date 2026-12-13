"""Tiny exact-match patch helper: every edit must match exactly once (or the stated count)."""
import sys, hashlib

class Patch:
    def __init__(self, path):
        self.path = path
        self.text = open(path, encoding='utf-8', newline='').read()
        self.log = []

    def rep(self, old, new, count=1, name=''):
        n = self.text.count(old)
        if n != count:
            raise SystemExit('PATCH FAILED [%s]: expected %d match(es), found %d for: %r' % (name, count, n, old[:120]))
        self.text = self.text.replace(old, new)
        self.log.append(name or old[:50])

    def between(self, start, end, new, name=''):
        """replace [start, end) where start/end are exact anchors that each occur once; end must come after start"""
        a = self.text.count(start); b = self.text.count(end)
        if a != 1 or b != 1:
            raise SystemExit('PATCH FAILED [%s]: anchors found %d / %d' % (name, a, b))
        i = self.text.index(start); j = self.text.index(end)
        if j < i:
            raise SystemExit('PATCH FAILED [%s]: end anchor before start anchor' % name)
        self.text = self.text[:i] + new + self.text[j:]
        self.log.append(name or start[:50])

    def save(self):
        open(self.path, 'w', encoding='utf-8', newline='').write(self.text)
        b = open(self.path, 'rb').read()
        print('saved', self.path, len(b), 'bytes sha256', hashlib.sha256(b).hexdigest())
        for l in self.log: print('  ok:', l)
