# Sign-in, device trust and Compute rebuild

**Review snapshot · 15 December 2026.** Signing in, connecting encrypted data and sharing a computer now have separate controls. The tests below used local services and isolated profiles. No staging or production deployment is included in this report.

## What went wrong

A person could sign in on a second computer, see it listed as trusted, and still have no way to open encrypted data. Several screens used the same word for different decisions. The distinction matters even on a single laptop with two browser profiles.

| Question | What proves it |
| --- | --- |
| Can I use my account? | Engine confirms the active session and the enrolled device after any required second factor. |
| Can this app open my encrypted data? | The app verifies the peer signatures, receives the right keys and opens data in the requested area. A successful comparison alone proves only pairing. |
| Can someone run work on my computer? | The machine owner enables sharing and sets limits in Compute. A dashboard session grants read-only access. |

## What changed on main

| Symptom | Change |
| --- | --- |
| A correct email code could appear to unlock an older server that only returned account information. | [Account #12](https://github.com/orbyn-dev/orbyn-account/pull/12) checks the actual device after submission, including when the reply is lost. If it remains pending, the person can use a trusted peer. |
| A returning browser could get stuck checking protection before it knew whether it was still enrolled. | Account checks first and offers a retry. [Planner #240](https://github.com/orbyn-dev/orbyn-planner/pull/240) preserves local work during network loss and blocks denied or malformed replies. |
| Apps could offer an email method the server could not complete. | [Engine #180](https://github.com/orbyn-dev/orbyn-engine/pull/180) describes supported actions. [Account #13](https://github.com/orbyn-dev/orbyn-account/pull/13) and [Compute #49](https://github.com/orbyn-dev/orbyn-compute/pull/49) use those hints. The device record remains authoritative on older servers. |
| Two enrolled devices could disappear from the pairing choices. Repeated refreshes could interrupt a comparison. | [Compute #48](https://github.com/orbyn-dev/orbyn-compute/pull/48) offers **Connect encrypted data** for eligible peers and serializes competing approval operations in the app. |
| Notes could reject a newly enrolled browser or get stuck replaying an expired comparison. | [Notes #242](https://github.com/orbyn-dev/orbyn-notes/pull/242) keeps the library locked until it verifies the matching signed receipt. An expired attempt can be replaced without discarding local edits. |
| Engineering could keep waiting after approval elsewhere, or race with cancellation. | [Engineering #3473](https://github.com/orbyn-dev/orbyn-engineering/pull/3473) reconciles the current device and orders cancellation and acceptance. Its interface is unchanged. |

For the steps to take on a real machine, see [device recovery](engine.md#device-status-and-recovery), [Compute setup](compute.md#approve-a-new-computer) and [upgrade and rollback](deployment.md#device-confirmation-rollout). [Docs #17](https://github.com/orbyn-dev/orbyn-doc/pull/17) covers the first round of changes.

## Interface and release status

**Designs.** The clickable references cover [device confirmation](https://github.com/orbyn-dev/orbyn-designs/pull/1037), [Account](https://github.com/orbyn-dev/orbyn-designs/pull/1038), [Compute desktop and dashboard](https://github.com/orbyn-dev/orbyn-designs/pull/1039) and [Engine diagnostics and security mail](https://github.com/orbyn-dev/orbyn-designs/pull/1040). A merged prototype does not make an operator console or a product screen available on a server.

### Changes on main

| Where | What users will notice |
| --- | --- |
| Account | People previously lacked a clear way to remove one dashboard connection. [Account #14](https://github.com/orbyn-dev/orbyn-account/pull/14) rebuilds signup, sign-in and recovery, puts pending actions on the overview and separates devices, active sessions, linked apps and protection. [Engine #181](https://github.com/orbyn-dev/orbyn-engine/pull/181) lets you revoke a single grant after reauthentication. |
| Browser compatibility | An older browser library rejected signed device lists containing Compute. [Account #15](https://github.com/orbyn-dev/orbyn-account/pull/15) accepts the new device type without modifying signed data. [#16](https://github.com/orbyn-dev/orbyn-account/pull/16) makes the browser build reproducible. |
| Security mail | [Engine #182](https://github.com/orbyn-dev/orbyn-engine/pull/182) labels the environment, keeps codes out of subjects and skips stale messages. The authorized From address can differ from the Gmail login. If mail is delayed, [Engine #183](https://github.com/orbyn-dev/orbyn-engine/pull/183) and [Account #17](https://github.com/orbyn-dev/orbyn-account/pull/17) optionally show a 15-minute support reference. Share only that reference with support. |
| Compute | Previously, connecting a machine could also offer its resources. [#50](https://github.com/orbyn-dev/orbyn-compute/pull/50) defaults new CLI pairings to client only. [#53](https://github.com/orbyn-dev/orbyn-compute/pull/53) requires local consent for sharing, shows limits and preserves local stop decisions. Existing policies remain in effect. |
| Compute overview | [#51](https://github.com/orbyn-dev/orbyn-compute/pull/51) brings failures, capacity and jobs together. A scoped web dashboard stays read-only and clears protected data on denial. Local settings stay on the desktop. |
| Verification | [Compute #52](https://github.com/orbyn-dev/orbyn-compute/pull/52) checks which worker produced each reusable result. Older results without that evidence must run again. [#54](https://github.com/orbyn-dev/orbyn-compute/pull/54) follows Rust dependencies to find affected callers and falls back to full checks when uncertain. |

### App compatibility and diagnostics

- [Engineering #3474](https://github.com/orbyn-dev/orbyn-engineering/pull/3474) and [Planner #241](https://github.com/orbyn-dev/orbyn-planner/pull/241) update their clients to recognize Compute peers. Engineering’s screens remain unchanged.
- [Compute #55](https://github.com/orbyn-dev/orbyn-compute/pull/55) shows failed shards, exit codes, reuse sources and queue conditions. The submitting desktop can cancel its own request while shared work continues for others. The fleet view excludes offline machines and client-only devices from available capacity.
- [Engine #184](https://github.com/orbyn-dev/orbyn-engine/pull/184) adds an optional private CLI and read-only API for separate health and support roles. There is no public operator app. An operator can check relay handoff and proof status. Inbox delivery, worker heartbeat and key readiness still need separate evidence.

## How to read a verification result

- **Can I trust a reused pass?** [Compute #57](https://github.com/orbyn-dev/orbyn-compute/pull/57) runs mixed policies once without reuse. When every remote check opts in as deterministic, the verifier independently reruns all remote checks without caches. It compares states and exit codes. Matching outcomes cannot establish byte-identical artifacts. Missing evidence cannot pass.
- **What happens if results disagree?** A mismatch blocks the verdict and disables reuse for this client’s account, device, Hub and Engine combination. Other clients remain independent. Disable reuse across the pilot, resubmit full checks and investigate. Preserve the local quarantine marker.
- **Where did the time go?** [Compute #58](https://github.com/orbyn-dev/orbyn-compute/pull/58) distinguishes execution, joining work in progress and reuse of a completed result. Job details can report queue, setup, input fetch, execution, output publication and time to first terminal failure. Input fetch overlaps setup. Missing CPU time and peak memory stay unknown. Resource limits do not measure actual use.
- **Did the base already fail?** For safe deterministic checks, `verify --compare-base` can run the pinned base uncached under the same policy. This can cost a third run. A matching failed check or Rust error location offers a clue. The candidate still fails. If the location is unavailable, inspect decrypted logs.

## What we verified locally

- **Two Chromium profiles.** Signup and a second sign-in worked. A simulated legacy status-only reply left the device pending. Opening a review link granted nothing. Dropping the response after a successful email approval still allowed recovery through a fresh read.
- **Pairing and restart.** Two already enrolled profiles completed the six-digit comparison. An interrupted startup check held the portal closed until retry. Removing the second device returned it to sign-in after reload.
- **Linked apps.** Revoking one Compute dashboard grant made its next protected request return HTTP 401. Account stayed signed in. The Account test suite passed 339 tests.
- **Native Engineering.** The local daemon received HTTP 403 before sign-in, 200 with a valid session and 403 after sign-out when checking Compute access.
- **Native Compute.** A new Account user connected a machine, explicitly shared it, ran a job and decrypted its output. Removing that machine in Account blocked further CLI access.
- **Peer compatibility.** Engineering received encrypted settings only after signed pairing. Planner passed nine end-to-end tests on both Node 22 and Node 26 with a local Engine, PostgreSQL and test mail server.
- **Verification.** Two local runs against Engine and Hub covered cold submission, a warm result with an independent recheck and a base failure that stayed failed. Compute passed 440 Rust tests in the default run. All 48 tests excluded from that run passed separately, including the PostgreSQL and Docker scenarios, fleet replay and scheduler benchmark. All 101 desktop tests passed.

## Compute performance baseline

The [final GitHub-hosted Mac job on Compute #58](https://github.com/orbyn-dev/orbyn-compute/actions/runs/49505572606/job/152406736166) waited 10 minutes 26 seconds for a runner and ran for 5 minutes 56 seconds. In this one sample, waiting accounted for 64% of the elapsed time. Track queue time separately from execution. Faster tests alone cannot remove that wait.

The local replay ran 250 synthetic batches against PostgreSQL with simulated workers. Across ten cold batches of 50 identical requests, ten executions served 500 requests. The other 490 joined shared work. For that burst size, 95% of cold batches finished within 849 ms, compared with 436 ms for warm batches. Repeating the replay on the combined build produced the same execution counts, with 672 ms cold and 219 ms warm at the 95th percentile. Machine load differed between runs. These figures measure coordination and reuse on a synthetic workload. They cannot predict the time saved on a real build.

The [local Rust trial in Compute #56](https://github.com/orbyn-dev/orbyn-compute/pull/56) ran 65 real Rust tests in 800 batches, for 52,000 test executions. All batches matched the reference run. The trial simulated 1, 5, 10, 20 and 50 readers and compared 1, 2, 4 and 8 shards. With 50 readers, two shards finished 95% of cold batches within 6.09 ms. Eight took 14.09 ms. Process startup can outweigh the benefit of splitting small tests. A separate fixture caught a broken caller when two passing edits were combined. These results establish no production savings.

## Remaining release checks

Compare predictions and reused results with independent full builds, including changes that break a dependent package. Keep hosted checks required. Verify recovery with real encrypted records, complete cross-platform and first-time user testing, and rehearse the upgrade and rollback on the staging PC before a separate production decision.
