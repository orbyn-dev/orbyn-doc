# Orbyn Documentation

Public documentation hub for the Orbyn product line. Status across the suite is early; no product has launched or been released yet.

## Set up a server

Start with [SERVER-SETUP.md](SERVER-SETUP.md). A server agent can read it directly from this checkout without installing Node or building the documentation site.

```sh
git clone https://github.com/orbyn-dev/orbyn-doc.git
cd orbyn-doc
cat SERVER-SETUP.md
```

For an existing checkout, review local changes and use `git pull --ff-only` on a clean `main`. The agent must ask **“Is this PC staging or production?”** in chat before setup. Each environment has its own PC. The agent asks for missing settings and fills the environment files. Provide passwords through a hidden prompt or the server’s secret store.

## Documentation map

| Document | Covers |
| --- | --- |
| [Architecture](docs/architecture.md) | Suite topology, trust boundaries, auth, encrypted sync, and client connections |
| [Orbyn Engine](docs/engine.md) | Install the account backend, verify signup and connect mail |
| [Orbyn Engineering](docs/engineering.md) | Workspace crate map, supported engines and background capabilities, Crew/Session Plan workflows, and CI/dev speed tooling |
| [Rebuild summary](docs/rebuild-summary.md) | Sign-in fixes, interface changes, test evidence and release checks |
| [Orbyn Compute](docs/compute.md) | Polyglot sharding, LRU persistent warm-cache volumes (`CacheMountPolicy`), 10 built-in presets, and MCP tools |
| [Local setup](docs/local-setup.md) | Running `orbyn-engine` locally and wiring each app against it |
| [Deployment](docs/deployment.md) | Cloudflare Tunnel routes, Docker container counts, setup order and environment variables |
| [Design and skills workflow](docs/design-workflow.md) | Working with `orbyn-designs` frame catalogs and `orbyn-fullstack-skills` |
| [Repositories](docs/repos.md) | Full product-line repository directory, stacks, licenses, and entry points |
| [Contributing](CONTRIBUTING.md) | Verification rules and link checks for documentation changes |

## Choose a setup

| Goal | Start here |
| --- | --- |
| Install Compute and submit work | [Client and worker installation](docs/compute.md#install-compute) |
| Run both backends on a development machine | [Local Engine and Hub](docs/local-setup.md) |
| Connect Cloudflare to Docker | [Hostnames, ports and container counts](docs/deployment.md#cloudflare-tunnel-setup) |
| Operate the server | [Deployment order](docs/deployment.md#end-to-end-server-setup-order) |
| Send verification email through Google Workspace | [Gmail SMTP](docs/deployment.md#gmail-smtp) |

## Architecture at a glance

```mermaid
flowchart TD
  App["Compute app or CLI"] -->|Sign in| Engine["Orbyn Engine"]
  App -->|Submit encrypted job| Hub["Compute Hub"]
  Hub -->|Validate session| Engine
  Hub -->|Assign work| Worker["Paired machine"]
  Worker -->|Return encrypted result| Hub
  Engine -->|Queue email| Mail["Engine mail worker"]
  Mail -->|TLS| Relay["Gmail or other SMTP relay"]
```

- **Shared backend (`orbyn-engine`):** One Rust + Postgres service (`orbyn-server` and `orbyn-worker` in a single Docker image) handling accounts via OPAQUE (RFC 9807), trusted device pairing, client-side XChaCha20-Poly1305 encrypted sync, keychain, and transparency logs.
- **App-owned local state:** Each client keeps its own UI and local storage (`SQLite` or client/browser store) and remains usable offline.
- **Client connections:** Native Rust clients (`orbyn-engineering`) connect via `orbyn-device-client`; web and Tauri clients (`orbyn-planner`, `orbyn-notes`) use `orbyn-wasm`; `orbyn-compute` connects via `HttpEngineClient` on nodes and `POST /internal/v1/sessions/check` on `compute-hub`.

## Repositories

All repositories live under `https://github.com/orbyn-dev`:

- [`orbyn-doc`](https://github.com/orbyn-dev/orbyn-doc) — Public documentation hub (`MIT OR Apache-2.0`)
- [`orbyn-engine`](https://github.com/orbyn-dev/orbyn-engine) — Shared backend, auth, crypto, and sync core (`MIT OR Apache-2.0`)
- [`orbyn-engineering`](https://github.com/orbyn-dev/orbyn-engineering) — Desktop and web workbench for coding CLIs (`PolyForm Strict License 1.0.0`)
- [`orbyn-compute`](https://github.com/orbyn-dev/orbyn-compute) — Shared remote compute and MCP interface (`MIT OR Apache-2.0`)
- [`orbyn-planner`](https://github.com/orbyn-dev/orbyn-planner) — Tasks, lists, projects, calendar, and sharing (`PolyForm Strict License 1.0.0`; engine crates `MIT OR Apache-2.0`)
- [`orbyn-notes`](https://github.com/orbyn-dev/orbyn-notes) — Offline-first encrypted notes, Study, Journal, and Clips (`PolyForm Strict License 1.0.0`)
- [`orbyn-recap`](https://github.com/orbyn-dev/orbyn-recap) — GitHub year-in-review story and PNG poster (`PolyForm Strict License 1.0.0`)
- [`orbyn-designs`](https://github.com/orbyn-dev/orbyn-designs) — Design frame catalogs, themes, briefs, and PR visual diffs (public for engineers and contributors working on Orbyn products only; not for third-party or unrelated products)
- [`orbyn-account`](https://github.com/orbyn-dev/orbyn-account) — Dedicated Orbyn Account web portal (`account.orbyn.dev`; `PolyForm Strict License 1.0.0`; engine crates `MIT OR Apache-2.0`)
- [`orbyn-fullstack-skills`](https://github.com/orbyn-dev/orbyn-fullstack-skills) — Portable skills library for coding agents (`MIT`)
- [`orbyn.dev`](https://github.com/orbyn-dev/orbyn.dev) — Product home site (`PolyForm Strict License 1.0.0`)

See [Repositories](docs/repos.md) for stacks, entry docs, and status details.

## Domains

Each `<product>.orbyn.dev` hostname maps 1-to-1 to its dedicated owning repository:

- **Live:** [`orbyn.dev`](https://orbyn.dev) → `orbyn-dev/orbyn.dev` (product-line home site; no apps launched yet).
- **Planned (1-to-1 repo ownership):** `doc.orbyn.dev` → `orbyn-doc`, `designs.orbyn.dev` → `orbyn-designs` (Orbyn product engineers & contributors only), `api.orbyn.dev` & `log.orbyn.dev` → `orbyn-engine`, `account.orbyn.dev` → `orbyn-account`, `engineer.orbyn.dev` → `orbyn-engineering`, `compute.orbyn.dev` → `orbyn-compute`, `planner.orbyn.dev` → `orbyn-planner`, `notes.orbyn.dev` → `orbyn-notes`, and `githubrecap.orbyn.dev` → `orbyn-recap`.

See [Domains](docs/repos.md#domains) for the full 1-to-1 ownership table and staging hostnames.

## Local docs site

Build and preview the `doc.orbyn.dev` static site locally (requires Node.js `>= 22`):

```sh
npm ci          # Install the locked build-time SVG renderer
npm run build   # Build static HTML and search index into dist/
npm run serve   # Preview dist/ at http://127.0.0.1:4173
npm run check   # Verify secrets/paths, Markdown links, and built HTML links
npm test        # Run static site generator tests
```

## Getting started

Follow [Local setup](docs/local-setup.md) to boot a local `orbyn-engine` stack on `http://127.0.0.1:8080` and run `orbyn-engineering`, `orbyn-planner`, `orbyn-compute`, `orbyn-notes`, or `orbyn-recap`. Use test data only on local stacks.

## License

This repository is dual-licensed under `MIT OR Apache-2.0`. See [LICENSE](LICENSE), [LICENSE-MIT](LICENSE-MIT), and [LICENSE-APACHE](LICENSE-APACHE).
