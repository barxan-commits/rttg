# Candidate: observed copies + configured faders with closed orders (private staging only)

Not production. `mt4-dashboard/index.html` (af3755a, SHA-256 `6a5bb3b0aba261bd390ee79c25d407ec69a735c2aceb5b6fc81e8a5b0bc398a6`) is unchanged; the live artifact is unchanged.

| file | what |
|---|---|
| `observed-routes.patch` | the reviewer's patch, byte for byte. af3755a + this patch = `index.html` with SHA-256 `ee25a95499b9470155e34564841d12c1faf7fbc2e6c3ea65f5d5ff82e2204bb1` (equals `candidate_sha256` of the reviewer's verification.json) |
| `index.html` | the supplied candidate (this commit) |

The reviewer's patch changes which routes are listed: the Feed includes the closed orders of configured faders even with no recognised link; the Roster one-row-per-master view and the Compare lookup /
Excel export include observed copy groups. It does not add settings to the roster and does not change parent matching.
