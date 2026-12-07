# Repositories

Product-line directory for `https://github.com/orbyn-dev`. All products are currently in early development with no public releases.

| Repository | Purpose | Primary Stack | License | Status | Key Docs / Files |
| --- | --- | --- | --- | --- | --- |
| [`orbyn-doc`](https://github.com/orbyn-dev/orbyn-doc) | Public documentation hub (`doc.orbyn.dev`) for the Orbyn suite | Markdown, zero-dependency Node.js static site generator (`scripts/build-site.mjs`, `scripts/serve-site.mjs`), Cloudflare Workers / nginx Docker | `MIT OR Apache-2.0` | Active docs hub | `README.md`, `docs/`, `scripts/`, `wrangler.jsonc` |
| [`orbyn-engine`](https://github.com/orbyn-dev/orbyn-engine) | Shared backend, OPAQUE auth, crypto, and encrypted sync core | Rust (edition `2024`, `>= 1.90`), Postgres, Docker (`orbyn-server`, `orbyn-worker`), `wasm-bindgen` | `MIT OR Apache-2.0` | Early; nothing released | `README.md`, `crates/README.md`, `docs/local.md`, `docs/staging.md`, `docs/architecture.md` |
| [`orbyn-engineering`](https://github.com/orbyn-dev/orbyn-engineering) | Desktop and web workbench wrapping coding CLIs (Claude, Codex, ACP, AG-UI) with Crew workflows and skills | Rust (`orbyn-contracts`, `orbyn-core`, `orbyn-code-sandbox`, `orbynd`), SQLite, React `19.3`, TypeScript, Vite, Zustand, Tauri 2, Vitest, Playwright | `PolyForm Strict License 1.0.0` | Early; no releases yet | `README.md`, `docs/architecture.md`, `docs/setup.md`, `CONTRIBUTING.md` |
| [`orbyn-compute`](https://github.com/orbyn-dev/orbyn-compute) | Shared remote compute across trusted Linux, Windows, and macOS machines with MCP (`compute-mcp`) | Rust (`compute-contracts`, `compute-core`, `compute-crypto`, `compute-hub` Axum + Postgres, `compute-mcp`, `compute-node`, `compute-cli`), React `19.3`, TypeScript, Vite, Vitest, Tauri 2 | `MIT OR Apache-2.0` | Early; nothing released | `README.md`, `compose.yaml`, `compose.local.yaml` |
| [`orbyn-planner`](https://github.com/orbyn-dev/orbyn-planner) | Tasks, lists, projects, calendar, and sharing on web, desktop, and phone | React `19.3`, TypeScript, Vite, Vitest, `@tanstack/react-virtual`, Tauri 2, `orbyn-wasm` | `PolyForm Strict License 1.0.0` (engine crates/WASM `MIT OR Apache-2.0`) | Early; nothing released | `README.md`, `docs/architecture.md`, `desktop/README.md` |
| [`orbyn-notes`](https://github.com/orbyn-dev/orbyn-notes) | Offline-first encrypted notes, pages, Study, Journal, and Clips linking to Planner tasks | React `19.3`, TypeScript, Vite, Tiptap, Vitest, Playwright, Tauri 2 | `PolyForm Strict License 1.0.0` | Early / being built; no public release; local web beta does not sync yet | `README.md`, `docs/architecture.md`, `docs/beta-staging.md` |
| [`orbyn-recap`](https://github.com/orbyn-dev/orbyn-recap) | GitHub year-in-review animated story and PNG poster from public GraphQL data (no database) | Vercel Functions (`api/` on Node `24.x`), Vite, TypeScript, Vitest | `PolyForm Strict License 1.0.0` | Being built; nothing launched | `README.md`, `docs/architecture.md`, `vercel.json` |
| [`orbyn-designs`](https://github.com/orbyn-dev/orbyn-designs) | Design source catalogs, themes, briefs, and Playwright PR visual diffs — public for engineers and contributors working on Orbyn products only (not for third-party or unrelated products) | Single-file HTML (`artifacts/`), Python (`kit/`), Playwright (`tools/pr-preview/`) | No `LICENSE` file | Active (Orbyn products only) | `README.md`, `CONTRIBUTING.md`, `artifacts.json`, `briefs/` |
| [`orbyn-account`](https://github.com/orbyn-dev/orbyn-account) | Dedicated Orbyn Account web portal (`account.orbyn.dev`: OPAQUE sign-up/sign-in, two-factor sign-in, data protection, trusted devices, account deletion) | React 19, TypeScript, Vite (port `5174` locally), `orbyn-wasm`, generated TS contracts from `orbyn-engine`, unprivileged static nginx container with strict CSP | `PolyForm Strict License 1.0.0` (engine crates/WASM `MIT OR Apache-2.0`) | Early; nothing released (staging `account-staging.orbyn.dev` temporarily routed to `orbyn-planner`'s web container) | `README.md`, `Dockerfile`, `deploy/nginx.conf`, `wasm.lock.json` |
| [`orbyn-fullstack-skills`](https://github.com/orbyn-dev/orbyn-fullstack-skills) | Portable engineering, design, UX, and CI skills (`50` skills) for coding agents | Markdown skills (`skills/`), cross-harness instructions (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) | `MIT` | Active | `skills/`, `AGENTS.md` |
| [`orbyn.dev`](https://github.com/orbyn-dev/orbyn.dev) | Product home site | Zero-dependency Node `22` static generator (`scripts/build-site.mjs`, `scripts/serve-site.mjs`), Cloudflare Workers / nginx Docker | `PolyForm Strict License 1.0.0` | Active site repo | `scripts/`, `site/previews/` |

## Domains

Each `<product>.orbyn.dev` domain maps 1-to-1 to its dedicated owning repository:

| Domain | Owning Repo | Status | Notes |
| --- | --- | --- | --- |
| [`orbyn.dev`](https://orbyn.dev) | [`orbyn-dev/orbyn.dev`](https://github.com/orbyn-dev/orbyn.dev) | Live | Early product-line overview; no apps launched yet |
| `doc.orbyn.dev` | [`orbyn-dev/orbyn-doc`](https://github.com/orbyn-dev/orbyn-doc) | Planned | Static docs site ready for Cloudflare |
| `designs.orbyn.dev` | [`orbyn-dev/orbyn-designs`](https://github.com/orbyn-dev/orbyn-designs) | Planned | Orbyn product engineers & contributors only; not for third-party or unrelated products |
| `api.orbyn.dev`, `log.orbyn.dev` | [`orbyn-dev/orbyn-engine`](https://github.com/orbyn-dev/orbyn-engine) | Planned | Staging: `api-staging.orbyn.dev`, `log-staging.orbyn.dev` |
| `account.orbyn.dev` | [`orbyn-dev/orbyn-account`](https://github.com/orbyn-dev/orbyn-account) | Planned | Staging: `account-staging.orbyn.dev`, temporarily routed to `orbyn-planner`'s web container |
| `engineer.orbyn.dev` | [`orbyn-dev/orbyn-engineering`](https://github.com/orbyn-dev/orbyn-engineering) | Planned | Staging: `engineer-staging.orbyn.dev` |
| `compute.orbyn.dev` | [`orbyn-dev/orbyn-compute`](https://github.com/orbyn-dev/orbyn-compute) | Planned | Staging: `compute-staging.orbyn.dev` |
| `planner.orbyn.dev` | [`orbyn-dev/orbyn-planner`](https://github.com/orbyn-dev/orbyn-planner) | Planned | Tasks, lists, projects, calendar, and sharing |
| `notes.orbyn.dev` | [`orbyn-dev/orbyn-notes`](https://github.com/orbyn-dev/orbyn-notes) | Planned | Offline-first encrypted notes, Study, Journal, and Clips |
| `githubrecap.orbyn.dev` | [`orbyn-dev/orbyn-recap`](https://github.com/orbyn-dev/orbyn-recap) | Planned | GitHub year-in-review story and PNG poster |
