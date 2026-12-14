# Orbyn Engineering

[`orbyn-engineering`](https://github.com/orbyn-dev/orbyn-engineering) is the local-first desktop and web workbench for coding agents in the Orbyn suite. It wraps local coding CLIs and SDKs using your own provider logins, bundles the [`orbyn-fullstack-skills`](https://github.com/orbyn-dev/orbyn-fullstack-skills) library, and runs locally without cloud dependencies.

See [Local Setup](local-setup.md#2-orbyn-engineering) for prerequisites and commands, and [Deployment](deployment.md) for remote mode behind TLS/Cloudflare.

## Workspace crate map

The root Cargo workspace (`edition = "2024"`, Rust `>= 1.90`) contains seven crates; the desktop shells live beside it as independent crates (`exclude = ["desktop/src-tauri", "desktop/src-gpui"]`).

| Path | Responsibility |
| --- | --- |
| `crates/orbyn-contracts` | Wire DTOs and `ts-rs` bindings that generate `web/src/generated/` |
| `crates/orbyn-util` | Shared leaf utilities, error types (`CoreError`, `Result`), primitives, and test helpers |
| `crates/orbyn-host` | Host processes, child environments, Landlock/`bwrap` confinement, terminals, IDE integration, and shell helpers |
| `crates/orbyn-store` | Local SQLite durable state for runs, approvals, and events (short transactions, never spanning `.await`) |
| `crates/orbyn-code-sandbox` | QuickJS + TypeScript sandbox for Code Mode (`ORBYN_CODE_MODE`, on by default) |
| `crates/orbyn-core` | Core product behavior: runs, engine drivers, workspaces/worktrees, approvals, Crew orchestration, and storage coordination |
| `crates/orbynd` | Local HTTP/WebSocket daemon and CLI (transport layer only) |
| `engine-host/` | Node.js sidecar running engine SDKs over newline-JSON stdio |
| `web/` | React `19.3` + TypeScript UI shared by desktop and browser |
| `desktop/src-tauri` | Thin Tauri 2 desktop shell (macOS and Windows bundles) |
| `desktop/src-gpui` | Opt-in `orbyn-gpui-host` GPUI shell primitives for ADE ↔ IDE mode (origin-guarded bridge, layout state machine, loopback `orbynd` client, canonical themes) |

## Supported engines and harnesses

`orbyn-engineering` runs engines using your existing local CLI logins and never reads or stores provider credentials:

- **Claude** (SDK via `engine-host/` and CLI)
- **Codex** (app server via `engine-host/`)
- **Cursor** (via `engine-host/`)
- **OpenCode** (via `engine-host/`)
- **ACP agents** (via `engine-host/src/families/acpAgents.mjs`), including **Gemini CLI** and **DeepSeek harness** (`dsh --profile acp`, with `model` and `reasoning_effort` config mapping)
- **Muse**, **Pi**, **AG-UI**, and plain terminal tools

### Background tools lifecycle and per-family capabilities

Engine hosts declare exact capabilities in their handshake, and `orbyn-core` enforces them honestly rather than exposing unsupported controls:

- **`backgroundReport`:** Host emits structured background task updates.
- **`backgroundHold`:** Host keeps the session open past `RunFrame::Done` while background tasks remain active. Without `backgroundHold`, open background tasks terminate at run end with no result.
- **`stopTask`:** Host accepts `stopTask` requests to cancel an active background shell or subagent. Hosts without `stopTask` do not expose a control channel on `RunHandle`.

| Engine family | `background` | `backgroundReport` | `backgroundHold` | `stopTask` |
| --- | --- | --- | --- | --- |
| `opencode` | Yes | Yes | Yes | Yes |
| `claude` | Yes | Yes | No | Yes |
| `codex` | No | Yes | No | No |
| `cursor`, `acp` (Gemini CLI, DeepSeek harness, etc.), `muse`, `pi` | No | No | No | No |

## Key workspace workflows

- **Crew Team, Crew Home, and Project Crew Setup:** Multi-agent Crew orchestration (`ORBYN_CREW_PREVIEW`, on by default) includes `CrewHome` (Team, Activity, and Inbox tabs, surfacing Decisions and Run Diagram), `CrewProjectSetup` (role table and project rules), Independent Oracle, Swim Lanes messaging, reviewer lane writes, and compact `CrewPanelTab` views (Background, Merge queue, Dashboard, Capacity, Coverage).
- **Session Plan:** Accepted plans (`SessionPlan`) track step progress, support step search, and let you preview a plan before continuing into a linked, empty Supervised Solo session in the same project. Crew assignments stay in the original session, and nothing runs until you send a message.
- **Quick Jump (`⌘K` / `Ctrl+K`):** Command palette (`CommandPalette`) for jumping across projects, threads, Crew entries, and Session Plan steps.
- **Full App Reset:** Person-only `POST /api/settings/reset-app` under **Settings → Maintenance → Reset app data**. Requires typing exact uppercase `RESET` and erases all local Orbyn app data and resets the SQLite database.

## Dev and CI speed tooling

### GitHub Actions workflows

On pull requests, six fast workflows run automatically (`pr-title.yml`, `pr-commit-trailers.yml`, `pr-ai-usage.yml`, `arch-guardrails.yml`, `real-smoke.yml` informational, and `cla.yml`). The full multi-OS suite (`ci.yml`) runs via manual `workflow_dispatch`.

- **`arch-guardrails.yml`:** Zero-compile architecture and hygiene checks (5-minute timeout) running Rust architecture rules, structure audit baseline checks, `web/scripts/arch-check.mjs`, CI required-name checks, and test/CI hygiene checks.
- **`real-smoke.yml`:** Runs eight real-service Playwright smoke specs against a built `orbynd` and `orbyn-fake-engine` using `lld`, a shared Rust cache warmed on `main`, and a cached Playwright headless shell.

### Local build and check speedups

- **`cargo-nextest`:** Runs Rust tests in parallel using `.config/nextest.toml` (`cargo nextest run --workspace`).
- **`sccache`:** Caches compiled Rust crates across worktrees (`RUSTC_WRAPPER=sccache`).
- **Fast linker (`lld` / `mold`):** Speeds up Linux debug/test linking (`RUSTFLAGS="-C link-arg=-fuse-ld=lld"`).
- **TypeScript 7 native (`tsgo`):** `web/package.json` maps `@typescript/native` (`npm:typescript@7.0.2`) to `tsc --noEmit` for fast typechecking, with `npm run typecheck:tsc6` (`tsc6 --noEmit`) available as the TypeScript 6 fallback.
- **ESLint cache:** `cd web && npm run check` runs `eslint . --cache --cache-location node_modules/.cache/eslint`.
