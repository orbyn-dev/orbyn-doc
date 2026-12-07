# Orbyn Documentation

Public documentation hub for the Orbyn product line. Status across the suite is early; no product has launched or been released yet.

## Documentation map

| Document | Covers |
| --- | --- |
| [Architecture](docs/architecture.md) | Suite topology, trust boundaries, auth, encrypted sync, and client connections |
| [Local setup](docs/local-setup.md) | Running `orbyn-engine` locally and wiring each app against it |
| [Design and skills workflow](docs/design-workflow.md) | Working with `orbyn-designs` frame catalogs and `orbyn-fullstack-skills` |
| [Repositories](docs/repos.md) | Full product-line repository directory, stacks, licenses, and entry points |
| [Contributing](CONTRIBUTING.md) | Verification rules and link checks for documentation changes |

## Architecture at a glance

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
- [`orbyn-designs`](https://github.com/orbyn-dev/orbyn-designs) — Design frame catalogs, themes, briefs, and PR visual diffs
- [`orbyn-fullstack-skills`](https://github.com/orbyn-dev/orbyn-fullstack-skills) — Portable skills library for coding agents (`MIT`)
- [`orbyn.dev`](https://github.com/orbyn-dev/orbyn.dev) — Product home site (`PolyForm Strict License 1.0.0`)

See [Repositories](docs/repos.md) for stacks, entry docs, and status details.

## Domains

- **Live:** [`orbyn.dev`](https://orbyn.dev) — product-line home site (early overview; no apps launched yet).
- **Planned:** `doc.orbyn.dev` (public docs hub), `designs.orbyn.dev` (`orbyn-designs` catalogs), `api.orbyn.dev`, `account.orbyn.dev`, `log.orbyn.dev`, `compute.orbyn.dev`, `githubrecap.orbyn.dev`, `planner.orbyn.dev`, `notes.orbyn.dev`, and `engineer.orbyn.dev`.

See [Domains](docs/repos.md#domains) for the full host table and staging hostnames.

## Getting started

Follow [Local setup](docs/local-setup.md) to boot a local `orbyn-engine` stack on `http://127.0.0.1:8080` and run `orbyn-engineering`, `orbyn-planner`, `orbyn-compute`, `orbyn-notes`, or `orbyn-recap`. Use test data only on local stacks.

## License

This repository is dual-licensed under `MIT OR Apache-2.0`. See [LICENSE](LICENSE), [LICENSE-MIT](LICENSE-MIT), and [LICENSE-APACHE](LICENSE-APACHE).
