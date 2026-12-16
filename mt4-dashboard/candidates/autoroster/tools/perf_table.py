import json, sys, os
SC = "/tmp/claude-0/-home-user-rttg/c01b5316-2c46-5ed0-963b-801fe9675b2f/scratchpad/ar_work/reg/perf/"
names = sys.argv[1:] or ["v161f", "v162on", "v162off"]
D = {}
for n in names:
    p = SC + "ui_%s.json" % n
    if os.path.exists(p):
        D[n] = {s["name"]: s["ms"] for s in json.load(open(p))["steps"]}
keys = list(next(iter(D.values())).keys())
print("%-62s" % "interaction (replay, ms of frozen page)" + "".join("%10s" % n for n in D))
for k in keys:
    print("%-62s" % k[:62] + "".join("%10s" % D[n].get(k, "") for n in D))
