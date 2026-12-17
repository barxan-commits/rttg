"""Self-check of a REPLAY generation (a real frozen generation plus the roster sidecar files, made by make_gen_roster.py): the manifest must pin the index that is really in the folder,
the index must be the one of this generation (its generatedUtc equal to the manifest's), and every roster file the index lists must exist and carry the SHA-256 in its name.
Why: a replay generation whose manifest pinned another index (a stale block) made the page refuse the sidecar - correctly - and every "switch on" run on it looked exactly like "switch off".
usage: python3 -I check_replay_gen.py <generation folder (the one that holds connector_listing.json and files/)> [...more folders]     exit code 1 on any failure"""
import hashlib, json, os, sys

def check(gen):
    ok = True; files = os.path.join(gen, 'files'); say = lambda good, msg: print(('PASS ' if good else 'FAIL ') + os.path.basename(gen.rstrip('/')) + ': ' + msg)
    man = json.load(open(os.path.join(files, 'mt4dash_manifest.json'), encoding='utf-8-sig')); blk = man.get('roster')
    if not blk:
        say(True, 'no roster block in the manifest (a plain generation)'); return True
    idx_path = os.path.join(files, blk.get('index') or 'mt4dash_roster_index.json')
    if not os.path.exists(idx_path): say(False, 'the manifest names an index that is not in the folder'); return False
    raw = open(idx_path, 'rb').read(); sha = hashlib.sha256(raw).hexdigest(); idx = json.loads(raw.decode('utf-8-sig'))
    good = sha == blk.get('indexSha256'); ok &= good; say(good, 'manifest pin %s... equals the index file %s...' % (str(blk.get('indexSha256'))[:12], sha[:12]))
    good = idx.get('generatedUtc') == man.get('generatedUtc') == blk.get('generatedUtc'); ok &= good; say(good, 'generatedUtc of the manifest %s, of the roster block %s and of the index %s are the same' % (man.get('generatedUtc'), blk.get('generatedUtc'), idx.get('generatedUtc')))
    bad = []
    for f in idx.get('files', []):
        name = f.get('file') or f.get('name') or ('roster_' + str(f.get('sha256')) + '.json'); p = os.path.join(files, name)
        if not os.path.exists(p): bad.append(name + ' missing'); continue
        h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
        if h != f.get('sha256') or (name.startswith('roster_') and name != 'roster_' + h + '.json'): bad.append(name + ' hash differs')
    good = not bad; ok &= good; say(good, '%d roster files listed by the index exist and carry their own SHA-256%s' % (len(idx.get('files', [])), '' if good else ': ' + '; '.join(bad[:3])))
    return ok

if __name__ == '__main__':
    if len(sys.argv) < 2: print(__doc__); sys.exit(2)
    sys.exit(0 if all([check(g) for g in sys.argv[1:]]) else 1)
