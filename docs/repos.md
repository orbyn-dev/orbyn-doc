# Repositories

Product-line directory for `https://github.com/orbyn-dev`. All products are currently in early development with no public releases.

| Repository | Purpose | Primary Stack | License | Status | Key Docs / Files |
| --- | --- | --- | --- | --- | --- |
| [`orbyn-doc`](https://github.com/orbyn-dev/orbyn-doc) | Public documentation hub for the Orbyn suite | Markdown | `MIT OR Apache-2.0` | Active docs hub | `README.md`, `docs/` |
| [`orbyn-engine`](https://github.com/orbyn-dev/orbyn-engine) | Shared backend, OPAQUE auth, crypto, and encrypted sync core | Rust (edition `2024`, `>= 1.90`), Postgres, Docker (`orbyn-server`, `orbyn-worker`), `wasm-bindgen` | `MIT OR Apache-2.0` | Early; nothing released | `README.md`, `crates/README.md`, `docs/local.md`, `docs/staging.md`, `docs/architecture.md` |
| [`orbyn-engineering`](https://github.com/orbyn-dev/orbyn-engineering) | Desktop and web workbench wrapping coding CLIs (Claude, Codex, ACP, AG-UI) with Crew workflows and skills | Rust (`orbyn-contracts`, `orbyn-core`, `orbyn-code-sandbox`, `orbynd`), SQLite, React `19.3`, TypeScript, Vite, Zustand, Tauri 2, Vitest, Playwright | `PolyForm Strict License 1.0.0` | Early; no releases yet | `README.md`, `docs/architecture.md`, `docs/setup.md`, `CONTRIBUTING.md` |
| [`orbyn-compute`](https://github.com/orbyn-dev/orbyn-compute) | Shared remote compute across trusted Linux, Windows, and macOS machines with MCP (`compute-mcp`) | Rust (`compute-contracts`, `compute-core`, `compute-crypto`, `compute-hub` Axum + Postgres, `compute-mcp`, `compute-node`, `compute-cli`), React `19.3`, TypeScript, Vite, Vitest, Tauri 2 | `MIT OR Apache-2.0` | Early; nothing released | `README.md`, `compose.yaml`, `compose.local.yaml` |
| [`orbyn-planner`](https://github.com/orbyn-dev/orbyn-planner) | Tasks, lists, projects, calendar, and sharing on web, desktop, and phone | React `19.3`, TypeScript, Vite, Vitest, `@tanstack/react-virtual`, Tauri 2, `orbyn-wasm` | `PolyForm Strict License 1.0.0` (engine crates/WASM `MIT OR Apache-2.0`) | Early; nothing released | `README.md`, `docs/architecture.md`, `desktop/README.md` |
| [`orbyn-notes`](https://github.com/orbyn-dev/orbyn-notes) | Offline-first encrypted notes, pages, Study, Journal, and Clips linking to Planner tasks | React `19.3`, TypeScript, Vite, Tiptap, Vitest, Playwright, Tauri 2 | `PolyForm Strict License 1.0.0` | Early / being built; no public release; local web beta does not sync yet | `README.md`, `docs/architecture.md`, `docs/beta-staging.md` |
| [`orbyn-recap`](https://github.com/orbyn-dev/orbyn-recap) | GitHub year-in-review animated story and PNG poster from public GraphQL data (no database) | Vercel Functions (`api/` on Node `24.x`), Vite, TypeScript, Vitest | `PolyForm Strict License 1.0.0` | Being built; nothing launched | `README.md`, `docs/architecture.md`, `vercel.json` |
| [`orbyn-designs`](https://github.com/orbyn-dev/orbyn-designs) | Design source catalogs, themes, briefs, and Playwright PR visual diffs | Single-file HTML (`artifacts/`), Python (`kit/`), Playwright (`tools/pr-preview/`) | No `LICENSE` file | Active | `README.md`, `CONTRIBUTING.md`, `artifacts.json`, `briefs/` |
| [`orbyn-fullstack-skills`](https://github.com/orbyn-dev/orbyn-fullstack-skills) | Portable engineering, design, UX, and CI skills (`50` skills) for coding agents | Markdown skills (`skills/`), cross-harness instructions (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) | `MIT` | Active | `skills/`, `AGENTS.md` |
| [`orbyn.dev`](https://github.com/orbyn-dev/orbyn.dev) | Product home site | Zero-dependency Node `22` static generator (`scripts/build-site.mjs`, `scripts/serve-site.mjs`), Cloudflare Workers / nginx Docker | `PolyForm Strict License 1.0.0` | Active site repo | `scripts/`, `site/previews/` |

## Domains

Public and planned `*.orbyn.dev` hostnames across the product line:

| Domain | Target | Status | Notes |
| --- | --- | --- | --- |
| [`orbyn.dev`](https://orbyn.dev) | Product home site (`orbyn.dev`) | Live | Early product-line overview; no apps launched yet |
| `doc.orbyn.dev` | Public documentation hub (`orbyn-doc`) | Planned | Planned public host for this repository |
| `designs.orbyn.dev` | Design frame catalogs (`orbyn-designs`) | Planned | Planned public host for `artifacts/` HTML catalogs |
| `api.orbyn.dev` | `orbyn-engine` API | Planned | Staging host: `api-staging.orbyn.dev` |
| `account.orbyn.dev` | Account management UI | Planned | Staging host: `account-staging.orbyn.dev` |
| `log.orbyn.dev` | Transparency log (`orbyn-engine`) | Planned | Staging host: `log-staging.orbyn.dev` |
| `compute.orbyn.dev` | `orbyn-compute` hub | Planned | Staging host: `compute-staging.orbyn.dev` |
| `githubrecap.orbyn.dev` | `orbyn-recap` | Planned | GitHub year-in-review story and PNG poster |
| `planner.orbyn.dev`, `notes.orbyn.dev`, `engineer.orbyn.dev` | App web surfaces | Planned | Planned app domains (`engineer-staging.orbyn.dev` for staging) |
