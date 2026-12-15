# Architecture

The Orbyn suite shares one account, cryptography, and encrypted sync backend ([`orbyn-engine`](https://github.com/orbyn-dev/orbyn-engine)), while each application owns its user interface and local storage.

## Suite topology

```mermaid
flowchart TD
  Apps["Engineering, Planner and Notes"] -->|Account and sync| API["Engine API"]
  Client["Compute desktop or CLI"] -->|Sign in| API
  Client -->|Encrypted jobs| Hub["Compute Hub on server"]
  Hub -->|Private session check| API
  Hub -->|Lease and encrypted input| Node["Paired worker"]
  Node -->|Encrypted results| Hub
  Hub --> Store["Compute database and encrypted files"]
  API --> DB["Engine database"]
  Worker["Engine mail worker"] --> DB
  Worker -->|Required TLS| SMTP["SMTP relay"]
```

Engine handles accounts and device approval. Compute Hub runs on the server and schedules work on paired machines. Each service owns its database. Docker can host these services and isolate jobs on a worker. The desktop client can submit jobs without Docker.

A future Engineering client can submit through the local Compute CLI or MCP. The diagram shows the current service boundaries. No automatic handoff from Engineering is assumed.

`orbyn-recap` has no database and does not connect to `orbyn-engine`; it serves a static Vite frontend and Node `24.x` Vercel Functions reading public GitHub GraphQL data.

## Shared backend (`orbyn-engine`)

`orbyn-engine` is a Rust workspace (edition `2024`, Rust `>= 1.90`) backed by Postgres and shipped as a single Docker image running `orbyn-server`, `orbyn-worker`, or CLI utilities via the `orbyn` binary (`orbyn-cli`).

| Component / Crate | Responsibility |
| --- | --- |
| `orbyn-contracts` | Wire types, `DeviceApp` (`Planner` / `"planner"`, `Engineering` / `"engineering"`, `Compute` / `"compute"`), and generated TypeScript bindings (`ts-rs`) |
| `orbyn-crypto` | XChaCha20-Poly1305 record/key sealing, Ed25519 device signatures, X25519 key wrapping, recovery keys |
| `orbyn-auth-client` | OPAQUE (RFC 9807) client ciphersuite and signed device registration/login messages |
| `orbyn-sync` | Hybrid logical clocks (HLC) and field-by-field merge |
| `orbyn-client` | IO-free sync engine, record encryption, zone keys, trusted device state, and service-key verification |
| `orbyn-translog` | Transparency log Merkle tree/map verification, cosignatures, and witness threshold checks |
| `orbyn-device-client` | Native async Rust client over `reqwest` (rustls) and `tokio-tungstenite` |
| `orbyn-wasm` | `wasm-bindgen` bindings exposing sign-in, device keys, and sync to browser and Tauri UIs |
| `orbyn-core`, `orbyn-store` | Server accounts, job queue, zones, encrypted records, change tokens, and live notices |
| `orbyn-keyservice*`, `orbyn-witness` | HSM boundary, service envelopes, transparency-log store, and cosigning witness |
| `orbyn-server`, `orbyn-worker`, `orbyn-cli` | HTTP API + `/v1/sync` WebSocket, background job runner, and `orbyn` entrypoint |

### Authentication and trusted devices

- **OPAQUE (RFC 9807):** Passwords never reach the server; `orbyn-server` stores only the registration record and seals transient sign-in state under `ORBYN_AUTH_SETUP`.
- **Two-way SAS device pairing:** Two enrolled devices can still need a signed comparison to share encrypted data. Pairing starts at `POST /v1/devices/approvals`. After commitment and reveal, compare the six digits on both screens. The client verifies peer signatures and key access separately from [account enrollment](engine.md#device-status-and-recovery).
- **App labels:** Devices sign their `DeviceApp` (`planner`, `engineering`, `compute`) into registration and pairing payloads so approvers see which app is requesting access.

### Encrypted sync and keychain

- Records are encrypted on the device with XChaCha20-Poly1305 before upload; `orbyn-store` stores ciphertext, IDs, types, zones, and versions.
- Changes propagate over HTTP endpoints and the `/v1/sync` WebSocket, merged per field with HLC timestamps in `orbyn-sync`.
- Standard-protection service keys are verified against the transparency log (`orbyn-translog`). Local development stacks (`./scripts/local.sh`) do not run the key service and return `503` on `/v1/keychain/service-key`.

### Internal session verification

When `ORBYN_INTERNAL_ADDR` is set on `orbyn-engine` (for example `127.0.0.1:8081`), `orbyn-server` opens a separate private-network listener serving `POST /internal/v1/sessions/check`. Requests authenticate with `x-orbyn-internal-token` matching `ORBYN_INTERNAL_TOKEN`. This endpoint performs a read-only session check without extending session expiry and is never mounted on the public router.

## Client connections and local storage

| Repository | Engine transport | Local storage / ownership |
| --- | --- | --- |
| `orbyn-engineering` | `orbyn-device-client` (`DeviceApp::Engineering`) behind Cargo feature `engine-client`; debug builds accept `ORBYN_ENGINE_URL=http://127.0.0.1:8080` (loopback only, mutually exclusive with `ORBYN_ACCOUNT_DEV`) | `orbyn-store` (`SQLite`), `orbyn-core`, `orbyn-host`, `orbyn-code-sandbox`, and `orbynd`; Node `engine-host/`; React `19.3` UI in `web/`; Tauri 2 shell in `desktop/src-tauri` and opt-in GPUI host primitives in `desktop/src-gpui` ([details](engineering.md)) |
| `orbyn-planner` | `orbyn-wasm` (`WasmAuthCrypto`) talking directly to `VITE_ENGINE_URL` (default `http://localhost:8080`) or `desktop/config.json` `engineUrl` / `ORBYN_ENGINE_URL` | Local browser/client storage; React `19.3` UI in `web/` and thin Tauri 2 window shell in `desktop/` |
| `orbyn-compute` | `compute-node` uses `HttpEngineClient` against `engine_url` (`app: "compute"`); `compute-hub` calls `POST /internal/v1/sessions/check` via `ORBYN_ENGINE_INTERNAL_URL` + `ORBYN_ENGINE_INTERNAL_TOKEN` | `compute-hub` Axum + Postgres state; `compute-node` local daemon with LRU warm-cache volumes and polyglot sharding; React `19.3` + Tauri 2 tray app in `desktop/` ([details](compute.md)) |
| `orbyn-notes` | `VITE_ENGINE_URL` enables account entry; local web beta does not sync yet | Single-browser encrypted library in `web/` (Tiptap + React `19.3`) + Tauri 2 shell in `web/src-tauri/` |

## Trust boundaries

1. **Client-side encryption:** Plaintext record contents and device private keys never leave the client unencrypted.
2. **Offline-first local copies:** Applications read and write their local store (`SQLite` or client store) directly; the server is not required for local operation.
3. **Engine credential isolation:** `orbyn-engineering` wraps local coding CLIs and SDKs (Claude, Codex, Cursor, OpenCode, ACP agents including Gemini CLI and DeepSeek harness `dsh --profile acp`, Muse, Pi, AG-UI) using the user's existing CLI logins and does not read or store provider credentials. See [Orbyn Engineering](engineering.md#supported-engines-and-harnesses).
4. **Private internal network boundary:** `ORBYN_INTERNAL_ADDR` must stay bound to loopback or a private network between `orbyn-engine` and trusted internal services such as `compute-hub`.

## Domain and repository ownership

Each `<product>.orbyn.dev` domain is owned 1-to-1 by its dedicated repository under `orbyn-dev`:

- **Account portal (`account.orbyn.dev`):** Dedicated [`orbyn-account`](https://github.com/orbyn-dev/orbyn-account) repository (React 19, TypeScript, Vite on port `5174`, `orbyn-wasm`, generated TypeScript contracts from `orbyn-engine`, and an unprivileged static nginx container with strict CSP) connecting directly to `orbyn-engine` over HTTPS and WebSockets (`WSS`) for `/sign-in`, `/sign-up`, `/protection`, `/protection/two-factor`, `/devices`, `/delete-account`, `/cancel-deletion`, and `/delete-unused`. Until the dedicated `orbyn-account` container is deployed on staging, `account-staging.orbyn.dev` is temporarily routed to `orbyn-planner`'s web container.
- **Design catalogs (`designs.orbyn.dev`):** Owned by [`orbyn-designs`](https://github.com/orbyn-dev/orbyn-designs), which is public for Orbyn product engineers and contributors only (not for third-party or unrelated products).

See [Domains](repos.md#domains) for the full 1-to-1 domain-to-repository mapping.
