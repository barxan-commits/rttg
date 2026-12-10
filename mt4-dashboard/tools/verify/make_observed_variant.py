"""Test variant of a page: the same page with some roster faders REMOVED from its embedded roster (and from the independent roster file), so that the dashboard treats them as
observed faders (not in the roster). Real trades, real generation; only the roster membership differs. Used to exercise observed multi-master routes, an observed T15 pair and an
observed missing-source row, none of which exist as observed routes in the real data.
usage: python3 -I make_observed_variant.py <page_in> <page_out> <roster_src_in> <roster_src_out> <account|magic> ..."""
import json, re, sys
page_in, page_out, rin, rout, *drop = sys.argv[1:]
h = open(page_in, encoding='utf-8').read()
m = re.search(r'(<script[^>]*id="rosterData"[^>]*>)(.*?)(</script>)', h, re.S)
R = json.loads(m.group(2)); n0 = len(R['faders'])
R['faders'] = [e for e in R['faders'] if (e['a'] + '|' + str(e['m'])) not in set(drop)]
print('embedded roster faders', n0, '->', len(R['faders']), '(removed', n0 - len(R['faders']), ')')
body = json.dumps(R, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
open(page_out, 'w', encoding='utf-8').write(h[:m.start(2)] + body + h[m.end(2):])
S = json.load(open(rin, encoding='utf-8')); n1 = len(S['faders'])
S['faders'] = [e for e in S['faders'] if (e['a'] + '|' + str(e['m'])) not in set(drop)]
json.dump(S, open(rout, 'w', encoding='utf-8'), ensure_ascii=False)
print('roster_src faders', n1, '->', len(S['faders']))
