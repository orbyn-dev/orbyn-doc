# Orbyn Compute

[`orbyn-compute`](https://github.com/orbyn-dev/orbyn-compute) turns your trusted Linux, Windows, and macOS machines into shared remote compute authenticated through [`orbyn-engine`](https://github.com/orbyn-dev/orbyn-engine), with end-to-end `XChaCha20-Poly1305` encryption and an MCP interface (`compute-mcp`) for coding agents.

Status: Units 1–15 implemented on `main` (pre-v1; unreleased). See [Architecture](architecture.md) for suite topology, [Local Setup](local-setup.md#4-orbyn-compute) for local Docker Compose wiring, and [Deployment](deployment.md) for staging/production setup.

## Install Compute

Use a source checkout while signed releases are unavailable. Install Git and current stable Rust with Cargo. The locked SQLx release requires Rust 1.94 or newer. Run these commands in a terminal on the machine that will submit jobs.

```sh
git clone https://github.com/orbyn-dev/orbyn-compute.git
cd orbyn-compute
cargo install --locked --path crates/compute-cli
orbyn-compute --version
orbyn-compute presets
```

For the desktop client, also install Node.js 22 or later and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the operating system. From the checkout run

```sh
cargo install tauri-cli --version "^2" --locked
cd desktop
npm ci
cargo tauri dev
```

Use `cargo tauri build` from the desktop directory for a local package. The app manages a local daemon. The web dashboard is served separately by Compute Hub.

| Machine | What runs there | Docker requirement |
| --- | --- | --- |
| Submitter | Desktop, CLI or MCP | None for submitting work |
| Worker | Compute node and local policy | Default container jobs need a Docker-compatible runtime. Native process jobs require explicit permission and run with host access. |
| Server | Engine and Compute Hub with separate storage | The documented deployment uses Docker Compose. Users of an existing service skip this step. |

## Sign in to the web dashboard

On a [configured Hub](deployment.md#compute-web-sign-in), choose **Sign in with Orbyn**. The same tab opens Account. Use an existing Account session or sign in and complete any required second factor and device approval. Check the email and destination before choosing **Continue to Compute**. **Cancel** returns without granting access.

The dashboard can read fleet, queue and job status for up to 15 minutes. It cannot run jobs, control workers or obtain device keys with this grant. Use [the native client](#connect-and-verify) for those operations. Keep the tab open. Reloading clears the in-memory credential.

```mermaid
sequenceDiagram
  participant C as Compute dashboard
  participant A as Account
  participant E as Engine
  participant H as Compute Hub
  C->>A: Open sign-in with state and S256 challenge
  A->>E: Authorize after consent on a trusted device
  E-->>A: Single-use code valid for 60 seconds
  A-->>C: Return code and state in the URL fragment
  C->>C: Remove fragment and check state
  C->>E: Exchange code with the original verifier
  E-->>C: Read-only grant
  C->>H: Request dashboard status
  H->>E: Check grant on private listener
  E-->>H: Account ID, scope and remaining lifetime
```

Account keeps its session and device keys. **Disconnect** clears the dashboard credential and requests its revocation without signing out of Account. If revocation fails, the grant can remain valid until expiry. Signing out of the originating Account session or removing that trusted device invalidates the grant on the next Hub check. If sign-in expires or returns to the wrong tab, start again from the dashboard.

## Check Compute from Engineering

Signing in to one app does not sign you in to the others or sync private device keys. The dashboard can reuse an Account session after consent. Engineering uses its own trusted native session. Planner and Notes still require their own sign-in and local unlock steps.

1. Ask the operator to [enable Compute access](deployment.md#compute-web-sign-in) for the same environment. Sign in locally to Engineering with the `engine-client` feature enabled. Use a release build for staging or production. Debug builds accept only loopback Engine URLs. Complete device approval if prompted.
2. Open **Settings → Account → Compute** and choose **Check status**. Verify that active nodes, queued jobs and up to five recent job states appear. An empty fleet is valid. Choose **Check status** again to refresh.
3. To submit jobs or share a worker, [connect a Compute device](#connect-and-verify) separately.

Each check gives Hub a read-only grant valid for at most 60 seconds. The Engine session stays in the local daemon. Remote viewers cannot run the check. It neither opens a browser session nor enables a worker.

If the check fails, verify the Engine environment and device approval. Older devices without the signed `engineering` label need enrollment through the current Engineering client. Renaming the device cannot add that label. If rate limited, wait a minute before retrying.

## Approve a new computer

Check **Settings → Account** in Compute Desktop or run `orbyn-compute devices status`. If already trusted, skip email confirmation. To connect encrypted data, follow [the pairing steps](#connect-and-verify).

If still **pending**, use an option available in Desktop or Account.

- **Email an 8-digit code** sends a code to the account address. Enter the newest code on the requesting device within ten minutes. Current Engine can approve a pending device. Older servers may only return account information. Choose **Check again** in Desktop after an interruption. If still pending, use a trusted peer.
- **Email approval link** opens **Devices** in Account. Use a trusted browser profile in the same environment. Check the highlighted device before choosing **Approve**. Opening the link alone changes nothing.

Both options share a one-minute cooldown and three sends per account per hour. A new request invalidates the previous code for that session. Neither option supplies encryption keys or replaces sign-in MFA.

Operators should apply Engine migration `0023_device_approval_email.sql`, update the API and worker together, and check `ORBYN_ACCOUNT_URL` and [Gmail settings](deployment.md#gmail-smtp) before updating clients.

## Connect and verify

Use an account on the selected Engine. Ask the operator for the public Engine and Hub URLs. Set `ENGINE_URL`, `HUB_URL` and `EMAIL` in your shell. Supply `ORBYN_PASSWORD` through a secret manager and clear it immediately after login. The terminal prompt may echo input.

```sh
orbyn-compute login --engine "$ENGINE_URL" --hub "$HUB_URL" --email "$EMAIL"
orbyn-compute devices status
```

In Desktop, choose **Connect encrypted data** beside the enrolled peer or **Approve** for a pending peer. With the CLI, run `orbyn-compute devices list` on the trusted machine, check the name and ID, then run `orbyn-compute devices approve DEVICE_ID`. Run `orbyn-compute devices status --wait` on the receiving device. Compare all six digits. If they match, confirm on the trusted device first and then the receiving device. Otherwise cancel. A signature alone cannot prove that an encrypted object can be opened.

Only share a machine with its owner's permission. For a submitter, keep the `client` role. With the [client-only default](https://github.com/orbyn-dev/orbyn-compute/pull/50), `orbyn-compute pair` creates a new policy with sharing off. Older versions can default to `both`, so include `--role client` explicitly. Pairing preserves existing settings. Check `orbyn-compute node limits show` and use `orbyn-compute share off` to stop existing sharing.

On the worker, stop the daemon or quit Desktop. Check any existing limits with `orbyn-compute node limits show` before replacing them. Choosing `both` enables sharing when the daemon starts. The example permits two cores and 4 GiB of RAM. The default storage allowance is 20 GiB with 15 GiB reserved free. Adjust these limits to fit the machine.

```sh
orbyn-compute node init --role both --cpu 2 --ram 4GiB --sandbox container
orbyn-compute node limits show
orbyn-compute node start
```

Keep the node running. On the submitter, use an empty directory for the first job. The worker needs access to the Alpine image.

```sh
orbyn-compute nodes
orbyn-compute run --image alpine:3.20 --no-warm-cache -- echo compute-ready
orbyn-compute jobs
```

Inspect `orbyn-compute status <job-id>`. Next, enter a trusted repository and run `orbyn-compute test .`. Container networking is disabled by default, so make dependencies available in the image or approved caches. Use `orbyn-compute share off` on the worker to stop sharing. For scoped credentials, native process safeguards or a queued job, see the [worker guide](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/setup.md).

```mermaid
sequenceDiagram
  participant C as Client
  participant H as Hub
  participant E as Engine
  participant W as Worker
  C->>E: Sign in and establish device trust
  C->>H: Submit encrypted work
  H->>E: Validate session privately
  E-->>H: Session status
  H->>W: Lease eligible shard
  W-->>H: Encrypted output and status
  H-->>C: Retrieve results
```

## Universal polyglot sharding

`orbyn-compute test [dir]` (implemented in `compute-core::{workflows,affected}`) detects workspace frameworks and splits test suites across up to 64 shards (`--shards 1..=64`) with Longest-Processing-Time (LPT) scheduling and EMA duration history:

| `--framework` | Sharding strategy | Default container image | Notes |
| --- | --- | --- | --- |
| `cargo`, `cargo-nextest` | `cargo nextest run --partition count:{shard_index}/{shard_count}` (clean fallback to `cargo test`) | `rust:1.86-slim` | Supports `--nextest`, `--check`, `--clippy` / `--include-clippy`, `--filter <EXPR>` |
| `vitest` | `vitest run --shard={shard_index}/{shard_count}` | `node:22-alpine` | Auto-detects JS package manager (`pnpm` → `yarn` → `bun` → `npm`) |
| `playwright` | `playwright test --shard={shard_index}/{shard_count}` | `mcr.microsoft.com/playwright:v1.50.0-noble` | Auto-detects JS package manager; mounts cached Playwright browsers |
| `pytest` | EMA duration-balanced file sharding (`uv run pytest`, `.venv/bin/pytest`, or system `pytest`) | `python:3.12-slim` | Detects `pyproject.toml`, `pytest.ini`, or `tests/` |
| `go-test` | Package-sharded `go test ./...` | `golang:1.24-bookworm` | Detects `go.mod` |
| `generic` | Expands `{shard_index}`, `{shard_zero_index}`, `{shard_count}` and injects `ORBYN_SHARD_INDEX`, `ORBYN_SHARD_ZERO_INDEX`, `ORBYN_SHARD_COUNT` | `ubuntu:24.04` | Arbitrary command sharding via `test --framework generic` or `run --shards <1..=64>` |

- **Affected-target planning:** `--affected --base-ref <REF> [--features <CSV>] [--dry-run]` plans mixed-toolchain affected targets before submission.
- **Hub-blind sparse checkouts:** `--sparse <PATH>...` stays E2E-encrypted inside `EncryptedShardCommand` under `JobKey` so workers only fetch and materialize requested subtrees.

## Persistent warm-cache volumes (`CacheMountPolicy`)

Worker nodes maintain LRU persistent warm-cache volumes (`compute-core::cache_policy`, `compute-node::warm_cache`, `compute-node::cache`) outside `workspace_dir` under `<data_dir>/warm_caches/<blake3_hex>/`, so dependency and build caches are never uploaded as job outputs or deleted on shard exit.

- **Keying and lifecycle:** Volumes are keyed by `(account, scope, toolchain, key)`, RAII-pinned while mounted via `WarmCacheLease` (reported in `CacheStatusView` / `compute_cache_status` as `warm_cache_bytes`, `warm_cache_entries`, and `warm_cache_pinned`), LRU-evicted alongside CAS blobs under `max_storage_bytes` + `min_free_disk_bytes`, and wiped on `orbyn-compute logout --forget`.
- **Modes and privacy:** Supports `read-write` (default), `read-only`, and `warm-once`. `CacheMountPolicy` stays sealed inside `EncryptedShardCommand` under `JobKey` (Hub-blind).
- **CLI flags (`test` and `run`):** `--no-warm-cache`, `--cache-scope <KEY>`, `--cache-read-only`, `--cache-mount <SPEC>...`, `--cache-ecosystem <ECOSYSTEM>...`.

| Ecosystem | Default mounts (`key` → `container_path` / `env_var`) |
| --- | --- |
| `rust` | `cargo-target` (`/cache/cargo-target`, `CARGO_TARGET_DIR`), `cargo-home` (`/cache/cargo-home`, `CARGO_HOME`), `sccache` (`/cache/sccache`, `SCCACHE_DIR`) |
| `node` | `npm-cache` (`/cache/npm`, `npm_config_cache`), `pnpm-store` (`/cache/pnpm-store`, `PNPM_STORE_DIR`), `yarn-cache` (`/cache/yarn`, `YARN_CACHE_FOLDER`), `bun-cache` (`/cache/bun`, `BUN_INSTALL_CACHE_DIR`), `playwright-browsers` (`/cache/ms-playwright`, `PLAYWRIGHT_BROWSERS_PATH`), `turbo-cache` (`/cache/turbo`, `TURBO_CACHE_DIR`), `xdg-cache` (`/cache/xdg`, `XDG_CACHE_HOME`) |
| `python` | `uv-cache` (`/cache/uv`, `UV_CACHE_DIR`), `pip-cache` (`/cache/pip`, `PIP_CACHE_DIR`), `pytest-cache` (`/cache/pytest`, `PYTEST_CACHE_DIR`) |
| `go` | `go-build` (`/cache/go-build`, `GOCACHE`), `go-mod` (`/cache/go-mod`, `GOMODCACHE`) |
| `cxx` | `ccache` (`/cache/ccache`, `CCACHE_DIR`) |
| `custom` | User-defined mounts passed via `--cache-mount` |

## Built-in workload presets

`orbyn-compute presets [--category build-test|ai-batch]` (and MCP `compute_presets` / Desktop `list_workload_presets`) exposes 10 curated `WorkloadPresetView` presets from `crates/compute-core/src/workflows.rs`:

| Preset ID | Aliases | Category | Default image | Shards | GPU / VRAM | Cache ecosystem | Default command template |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `rust-check` | — | `build-test` | `rust:1.86-slim` | 1 | No | `rust` | `cargo check --workspace --all-targets` |
| `rust-test` | `cargo-nextest`, `cargo-test` | `build-test` | `rust:1.86-slim` | 4 | No | `rust` | `cargo nextest run --partition count:{shard_index}/{shard_count}` |
| `web-check` | — | `build-test` | `node:22-alpine` | 1 | No | `node` | `npx tsc --noEmit && npx eslint --cache .` |
| `web-test` | `node-vitest` | `build-test` | `node:22-alpine` | 4 | No | `node` | `npx vitest run --shard={shard_index}/{shard_count}` |
| `playwright-e2e` | — | `build-test` | `mcr.microsoft.com/playwright:v1.50.0-noble` | 4 | No | `node` | `npx playwright test --shard={shard_index}/{shard_count}` |
| `python-test` | `python-pytest` | `build-test` | `python:3.12-slim` | 4 | No | `python` | `pytest` |
| `go-test` | — | `build-test` | `golang:1.24-bookworm` | 4 | No | `go` | `go test ./...` |
| `whisper-transcribe` | — | `ai-batch` | `python:3.12-slim` | 1 | Optional (4 GiB rec.) | `python` | `sh -c 'whisper audio.wav --model small --output_dir out'` |
| `pytorch-cuda` | — | `ai-batch` | `pytorch/pytorch:2.6.0-cuda12.4-cudnn9-runtime` | 1 | Required (`>= 8 GiB`) | `python` | `python3 -c 'import torch; print(torch.cuda.is_available(), torch.cuda.device_count())'` |
| `llama-cpp-batch` | — | `ai-batch` | `ghcr.io/ggml-org/llama.cpp:full-cuda` | 1 | Required (`>= 8 GiB`) | `cxx` | `llama-cli -m model.gguf -p Hello -n 128` |

## MCP interface (`compute-mcp`)

Run `orbyn-compute mcp --stdio` or `orbyn-compute mcp --http 127.0.0.1:<port>` (or configure one-click setup in Desktop **Settings → MCP & Agents** for Claude Desktop, Cursor, Windsurf, and Antigravity):

- **Synchronous inspection:** `compute_nodes`, `compute_presets`, `compute_cache_status`, `compute_plan`, `compute_telemetry_summary`.
- **Asynchronous MCP Tasks (`io.modelcontextprotocol/tasks`):** `compute_run`, `compute_fanout`, `compute_dag`, `compute_affected_tests`, `compute_bisect`, `compute_status`, `compute_logs` (bounded `<= 64 KiB` window), `compute_artifacts`, `compute_cancel`.
