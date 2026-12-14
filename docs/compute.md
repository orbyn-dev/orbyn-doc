# Orbyn Compute

[`orbyn-compute`](https://github.com/orbyn-dev/orbyn-compute) turns your trusted Linux, Windows, and macOS machines into shared remote compute authenticated through [`orbyn-engine`](https://github.com/orbyn-dev/orbyn-engine), with end-to-end `XChaCha20-Poly1305` encryption and an MCP interface (`compute-mcp`) for coding agents.

Status: Units 1–15 implemented on `main` (pre-v1; unreleased). See [Architecture](architecture.md) for suite topology, [Local Setup](local-setup.md#4-orbyn-compute) for local Docker Compose wiring, and [Deployment](deployment.md) for staging/production setup.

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
