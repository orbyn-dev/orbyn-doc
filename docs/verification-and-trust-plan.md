# Orbyn Account, Engine and Compute rebuild

**Decision proposal · 15 December 2026 · For product, design, security and engineering review**

Approve a first milestone in which a person signs up in Account, signs in to Compute on another machine, runs a permitted job, connects encrypted data if needed, and can revoke that machine. Prove the same account state reaches Engineering without redesigning its interface. In parallel, measure how much repeated verification work Compute can safely eliminate.

This proposal authorizes no rollout. Publishing this document records the design for review. Implementation, production policy changes and infrastructure spend remain separate decisions.

## Decisions to review

| Question | Recommendation | Why it matters |
| --- | --- | --- |
| What should a successful login unlock? | Keep normal account access after password, required MFA and device proof. Ask for additional proof at the action that requires it. | A new user can start without knowing which browser originally signed up. |
| What does the email code do? | Preserve account approval for legacy pending devices on capable servers. Re-read the device before reporting success. | Mailbox access cannot supply a missing encryption key. |
| Who owns the Engine interface? | Rebuild every customer-facing Engine flow in Account and the embedding apps. Give operators a separate restricted console, initially read-only. | Avoid a second login portal or public access to infrastructure. |
| Where can a test pass count? | Start with advice to trusted agents. Keep independent hosted checks for every PR and merge candidate. | An invalid cache hit could otherwise approve a broken change. |
| What changes in Engineering? | Only the account adapter, verification logic and tests required for compatibility. | The other Engineering session owns its interface and product roadmap. |

## What the code does today

Reviewed against repository main revisions on 15 December. These are source observations. Confirm the revisions actually running on each server before diagnosis.

- [Engine #179](https://github.com/orbyn-dev/orbyn-engine/pull/179) grants account trust to new devices after successful sign-in and device proof. An eight-digit email code can promote a **legacy pending** device. The six-digit comparison and device signatures still protect peer key sharing. Earlier deployments can behave differently.
- [Account #11](https://github.com/orbyn-dev/orbyn-account/pull/11) can infer trust from the same email response older servers used for status only. [Compute #47](https://github.com/orbyn-dev/orbyn-compute/pull/47) filters the approval list to pending peers. A person can therefore be signed in and still have no obvious way to connect encrypted data. The earlier status-only instructions in `docs/compute.md` need version-aware replacement.
- [Engineering at 5d5235e31](https://github.com/orbyn-dev/orbyn-engineering/tree/5d5235e31/crates/orbyn-core/src/account) pins the device client to `engine-v0.2.4`. Its approval poll can interpret a missing request as waiting or gone without refreshing device trust. Reproduce this before changing the adapter.
- [Compute’s throughput pilot](https://github.com/orbyn-dev/orbyn-compute/blob/1e6d9e6/docs/compute-throughput.md) already includes affected targets, scheduling, shared execution and Cargo input experiments. Real application savings remain unproven.

## One account, distinct permissions

Engine owns session validity, enrollment, revocation and granted scopes. The client verifies peer signatures and proves it can open the relevant data locally. Compute owns worker permission and execution policy. Track these facts independently. Never use a single `trusted` Boolean to answer all three questions.

| User sees | Required evidence | Next action |
| --- | --- | --- |
| Sign in / Finish sign-in | No session or MFA outstanding | Resume the right step. Never substitute a device email code for MFA. |
| Confirm this device | Current server still reports pending | Show supported email or peer options. Explain which machine to use. |
| Signed in | Live session and server-confirmed enrollment | Allow authorized account actions. Offer Compute connection separately. |
| Encrypted data locked | No verified peer chain or required local key | **Connect encrypted data** from either device, including enrolled peers. |
| Sync ready | Verified chain, required keys and successful scoped read | Show last successful sync and separate per-zone failures. |
| Connection interrupted | Timeout, stale response or offline state | Preserve work, show last confirmed status and retry. Avoid claiming success. |
| Access removed | Revoked session, device or scope | Stop privileged work, invalidate grants and hide sensitive views. Preserve recoverable local work under existing policy. |

### Example journey on a new Mac

1. Sign in once in Compute. Show the account, environment and device name. Finish MFA only when challenged. A valid existing Account browser session may authorize a scoped web dashboard after consent. Native enrollment still requires device proof.
2. Ask Engine for the current device and supported actions. If it already has account access, skip the approval screen. Show the next available task and any missing permission.
3. For legacy pending devices, **Email me a code** explains where the eight digits go and when they expire. **Open Devices by email** opens the matching device in a trusted browser. A link never grants access. Support resend cooldown, wrong inbox, expired code, denied requests and a lost response without restarting sign-in.
4. If encrypted data is needed, show the matching peer on both screens. Compare the same six digits, confirm on both devices and verify key receipt locally. Mismatch cancels. If no peer remains, explain exactly what is recoverable. Do not reset keys or promise recovery that is unavailable.
5. Run a small permitted job on an existing worker. Sharing the Mac as a worker requires separate consent, visible limits and a stop control. Revoke the Mac from Account and confirm that new protected requests fail.

### Proposed state reconciliation

```mermaid
flowchart TD
    A[Login and required MFA] --> B[Read current session and device]
    B --> C{Server state}
    C -->|Pending| D[Email code or signed peer approval]
    D --> B
    C -->|Offline| E[Show last confirmation and retry]
    E --> B
    C -->|Revoked| F[Stop access and offer sign-in]
    C -->|Enrolled| G{Product scope granted?}
    G -->|No| L[Deny and explain missing permission]
    G -->|Yes| H{Needs encrypted data?}
    H -->|No| I[Allow scoped operation]
    H -->|Yes| J{Verified keys available?}
    J -->|Yes| I
    J -->|No| K[Pair with a key holder or explain recovery]
    K -->|Refresh after pairing| B
```

Refresh on launch, resume, sign-in, email completion, missing approval, peer confirmation and revocation events. Bind replies to environment, account, device, session generation and request ID. Discard stale responses. A timeout after a successful write triggers a read before retrying. Use bounded retries with backoff and an explicit manual retry. Version the capability contract. On older servers, fall back to an authoritative read and keep unavailable actions locked.

## Product rebuild

| Owner | Experience and deliverables | Completion evidence |
| --- | --- | --- |
| Account web | Rebuild entry, invitation and signup, email verification, login, MFA, recovery, overview, devices and sessions, linked apps, protection, sign-out and deletion. Put pending actions first. Distinguish this browser, other devices, last use and sync readiness. | A first-time user can finish the Mac journey, identify a wrong account and revoke access without CLI help. |
| Engine and operator UX | Redesign challenge responses, error copy, security emails, audit events and setup diagnostics. Prototype a private console for environment, service health, mail delivery, approval timelines, migrations and key-version readiness. | A support operator can distinguish queued mail, expired proof, stale client and missing keys using a redacted request ID. No codes, tokens or private keys exposed. |
| Compute desktop and web | Rebuild onboarding, connect versus share, fleet capacity, jobs, queue reasons, verification results, failures, resources, preferences and diagnostics. Keep read-only web grants visibly scoped. | Users can find their first failure, understand reuse, cancel their own request and stop sharing. A read-only dashboard cannot submit jobs. |
| Engineering integration | Test `crates/orbyn-core/src/account/engine/approval.rs`, `flow/approval.rs` and `flow/compute.rs`. Refresh external approval and revocation, reconcile on restart, preserve MFA and local-only restrictions. Upgrade the SDK only with compatibility evidence. | Existing screens receive accurate states. Hand any missing presentation or new interaction to the Engineering UI owner. No layout, styling, navigation or unrelated feature changes here. |

Design in `orbyn-designs` first. Review journey maps and clickable prototypes before building screens. Cover light, dark and dim themes, narrow layouts, keyboard navigation, focus recovery, screen readers, reduced motion, long translations and 200% zoom. Include loading, empty, interrupted, expired, denied and offline examples. Use the same words across email, web, desktop and CLI. Label identity actions **Confirm device** or **Connect encrypted data**. Reserve **Verify changes** for code checks.

The proposed operator console needs its own authorization review, restricted roles and audit trail before implementation. Start with read-only diagnostics over a dedicated authenticated API. Keep private Engine listeners, databases and raw logs inaccessible from public routes. Defer administrative writes and any additional service until operators validate the need.

## Compute verification

**Proposal for review.** Give an agent a useful answer while it edits and reduce repeated work when several agents change the same repository. Start with Compute’s own Rust tests and two trusted submitters. Keep GitHub-hosted checks on every PR head and merge-group commit throughout the pilot.

The [throughput pilot](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/compute-throughput.md) already covers scheduling, duration estimates and Cargo input comparisons. The [agent protocol](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/engineering-integration.md) already defines checkpoints, composition, verification and resumption. Use [Cutset](https://cutset.dev/#cut) as inspiration for sharing work. Measure the savings on Orbyn workloads.

### Proposed delivery order

1. **Measure the current path.** Compute CLI and Hub owners record queue delay, setup, transfer, execution, peak memory, CPU seconds and time to first actionable failure for each candidate. Separate cold and warm runs. Use the same machine limits and edits for each comparison.
2. **Predict affected checks.** Compute Node and Core owners extend the existing planner to follow reverse Cargo dependencies, features, build scripts and generated inputs. Compare every prediction with an independent full run. Unknown inputs trigger full verification. Add TypeScript and Vitest only after the Cargo pilot passes.
3. **Share identical work.** The Hub matches eligible actions by account, trust scope, exact input contents, command, environment, toolchain, platform and policy. Five requests for the same action should produce one execution and five results. Cancelling one subscriber must leave the others running. Test restart, revocation, expiry and the last subscriber leaving.
4. **Return evidence.** Compute’s CLI and MCP report which checks ran, joined or reused a result and why. Show failures also seen on the same base under matching conditions. Keep unresolved failures visible. Engineering can consume this contract through its existing integration. Its interface stays with the Engineering team.

### Acceptance and rollback

Change a shared scheduler function in one worktree and a dependent caller in another. Verify each separately and together. The combined candidate must expose an intentionally seeded incompatibility. Moving the base invalidates the verdict.

Replay bursts of 1, 5, 10, 20 and 50 agents. Target 50% lower p95 verification latency and 60% fewer CPU seconds per verified revision. These targets remain unproven. Require zero missed failures, invalid reuse or resource-limit breaches. On any discrepancy, disable reuse for the affected scope, invalidate suspect results and rerun the full checks. Any future change to required GitHub checks needs separate review.

### From pilot to merge queue

- **Shadow.** Record predictions and full outcomes on the same snapshot. Separate scheduling estimates from reuse keys. Exercise uncommitted edits, changed lockfiles, generated code, environment changes and cross-repository contract updates. Skip reuse for undeclared inputs, nondeterministic jobs and external effects.
- **Advisory.** Let agents checkpoint selected paths, debounce edits and request a machine-readable verdict. Show failure location, revision, missing checks and the reason for each reuse. A known failure on main stays visible. Reserve memory before launching work. Compare 1, 2, 4 and 8 shards using queue delay, setup, transfer and observed runtime within local power and resource limits.
- **Audited reuse.** Initially recheck every hit independently. Only reduce sampling after a reviewer accepts evidence across representative changes, platforms and bursts. Bind producer identity, input digest, check policy and expiry to each result. Revocation invalidates affected evidence. No sharing across environments, unauthorized projects, fork trust boundaries or incompatible platforms. Keep untrusted jobs off personal workers.
- **Merge trial.** Compose likely interacting revisions in landing order, run the affected combination and split failed batches. Compare against full hosted checks on the exact resulting SHA. Require a new verdict when the base moves. Prevent superseded subscriptions from completing a newer candidate. Keep release signing, publication and deployment outside verification.

Measure p50 and p95 feedback time, total worker time, CPU seconds, memory, coalesced requests and verified revisions per fleet hour. Use under five seconds for unchanged work and under thirty seconds for a small edit as stretch goals. Report sample size, cold-start cost and mismatches alongside time saved. The [Cutset technical summary](https://cutset.dev/llms.txt) describes an unreleased product. Its modeled figures are not Orbyn benchmarks.

## Delivery sequence and ownership

Each row is a proposed reviewable milestone. The identity and compute tracks can run in parallel after baseline capture. Do not combine schema migrations, new screens and a change to CI enforcement in one release.

| Order | Lead and work | Dependency and review gate |
| --- | --- | --- |
| 0. Establish facts | Product, QA and security reproduce current flows on a clean browser, returning profile, old client and second PC. Compute records a representative PR baseline. | Record actual client and server revisions, anonymized failure reasons and time spent per step. Confirm the decisions above. |
| 1. Prove one complete path | Engine owns the session and device contract in `orbyn-core`, `orbyn-server`, contracts and SDK. Account and Compute build the Mac journey behind independent flags. | Contract fixtures cover old and new responses. A fresh signup, existing pending device, encrypted read and revocation all succeed or fail as expected. |
| 2. Repair client consistency | Account owns `src/features/account` and session services. Compute owns `compute-node` approval, desktop bridge and web grants. Engineering owner reviews the narrow adapter patch. | Step 1 fixtures pass on restart, lost responses, expiry and account switching. No Engineering UI changes. |
| 3. Rebuild complete surfaces | Design and app owners deliver the reviewed screens, emails, accessibility and error states. Engine operators validate the console prototype. | Observe at least five first-time users on the core journey. Target four unassisted completions and zero mistaken approvals. Investigate every failure before expansion. |
| 4. Pilot verification | Compute Core, Node and Hub run the shadow and advisory trials above. | Start after step 0. Share a reproducible report and rollback exercise. No changes to mandatory CI. |
| 5. Qualify and release | QA and release owners rehearse upgrade and rollback on staging. Update server, client, recovery and support guides with verified behavior. | Steps 2–4 have separate go/no-go decisions. Roll out by cohort. Keep each unproven capability disabled. |

## Required evidence

| Scenario | Expected result |
| --- | --- |
| New profile, existing profile, MFA or recovery code | Exactly one appropriate challenge at a time. A stale login never consumes a recovery code. No repeated prompt after a confirmed transition. |
| Old Engine with new app and reverse combination | No optimistic trust from a generic success. Unknown state gets a useful retry or upgrade path. Older clients retain a documented supported route. |
| Email delivery delayed, duplicate or expired | The correct sender and environment are visible. Superseded and used codes cannot work. Opening links never changes server state. |
| Wrong account, wrong device, mismatched digits or revoked peer | No key transfer. Explain the mismatch safely and return to the right step. |
| Lost last key holder, unsupported recovery or unavailable key service | Account access and encrypted-data availability remain distinct. Offer only supported recovery paths. No silent deletion or regeneration. |
| Offline, restart, simultaneous approvals or sign-out during a request | Ignore stale replies, stop polling on exit and converge on one authoritative result after reconnect. |
| Compute web, local desktop and remote Engineering viewer | Enforce each scope on the server. Remote viewers cannot invoke local account actions. A web grant cannot authorize worker execution. |
| Staging and production, same email | Separate accounts, credentials, grants, caches and machine identities. No cross-environment link or result acceptance. |
| Agent burst, stale worker, cancellation and moved base | No duplicate eligible execution or stale pass. Fall back safely when a worker disappears. |

Use synthetic accounts, disposable databases, captured mail and isolated clients first. Record timings and coarse reason codes without addresses, passwords, codes, tokens, key material or user content. Validate macOS, Windows and Linux where supported and real browser refresh, back navigation and deep links. Document what was simulated separately from live evidence.

**Rollout and rollback.** Start with additive versioned reads and backwards-compatible writers. Upgrade Engine and its worker together, then clients. Preserve existing device identities, encrypted records and session generations. Rehearse a restore with matching data and keys on the staging PC. Keep production separate. Disable a failing client path, revoke affected grants and revert to the last compatible contract. Never roll back to a binary that cannot read newly written records. No forced device reset or secret rotation as part of the redesign.

**Stop immediately** on an unauthorized action, wrong-account display, lost recoverable edit, incorrect test reuse or missed required failure. Hold the affected rollout until a regression test reproduces the defect and passes with the fix.

## First review

1. Product and security agree which actions require enrollment, recent authentication, a peer signature or explicit worker consent.
2. Design walks through the new Mac, the lost browser and the last remaining device. Confirm whether the restricted operator console belongs in the first release.
3. Engineering confirms the adapter boundary. Compute selects two real workloads and a fixed comparison budget.
4. After approval, create scoped implementation PRs with the owning repositories. The first demo must show the complete journey and the matching server state, including one failed attempt and recovery.
