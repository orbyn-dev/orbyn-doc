# Local Setup

Run `orbyn-engine` locally and wire client repositories against it for development and end-to-end testing.

> **Test data only:** Never use real accounts, real passwords, or real user data on local stacks, and never expose local ports (`8080`, `8081`, `5432`, `19090`) outside your machine.

## 1. Start `orbyn-engine` locally

Prerequisites: Docker with its daemon running and ~2 GB of free disk space.

In your `orbyn-engine` checkout:

```sh
./scripts/local.sh setup
./scripts/local.sh up
./scripts/local.sh status
```

What this starts:

| Service | Address | Notes |
| --- | --- | --- |
| Engine API | `http://127.0.0.1:8080` | `ORBYN_ALLOWED_ORIGINS` defaults include `http://localhost:5173`, `http://localhost:5331`, `tauri://localhost`, `http://tauri.localhost` |
| Postgres | `127.0.0.1:5432` | User `orbyn`, no password, database `orbyn_local` (isolated from `cargo test`'s `orbyn` database) |

`./scripts/local.sh setup` generates `.env.local` (git-ignored) containing `ORBYN_AUTH_SETUP`. Keep this file across restarts; regenerating it invalidates existing local passwords.

### Invites and email codes

Local sign-up is invite-only, and 8-character email verification codes are logged by `orbyn-worker` instead of sent by email:

```sh
# Print one new invite code (for scripts/tests or manual sign-up)
./scripts/local.sh invite-code

# Create multiple labeled invites
./scripts/local.sh invite create --count 3 --label local

# Read the newest email verification code for a test address
./scripts/local.sh latest-code test@example.com
```

Useful stack lifecycle commands:

```sh
./scripts/local.sh logs worker   # Follow worker logs (default: server)
./scripts/local.sh down          # Stop containers while keeping orbyn_local data
./scripts/local.sh reset         # Drop orbyn_local database (next up recreates it)
```

Note: The local stack does not run the key service (`/v1/keychain/service-key` returns `503`).

### Optional private internal listener (for `orbyn-compute`)

If testing `orbyn-compute` (`compute-hub`) against the local engine, configure `ORBYN_INTERNAL_ADDR` and `ORBYN_INTERNAL_TOKEN` on `orbyn-engine`:

- Host-to-host: `ORBYN_INTERNAL_ADDR=127.0.0.1:8081`
- Containerized `compute-hub` reaching host engine via `host.docker.internal:8081`: `ORBYN_INTERNAL_ADDR=0.0.0.0:8081` (keep firewall-restricted to loopback/Docker bridge)
- Set `ORBYN_INTERNAL_TOKEN` to a local test secret matching `ORBYN_ENGINE_INTERNAL_TOKEN` in `orbyn-compute`.

### `orbyn-engine` checks

```sh
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace
ORBYN_LOCAL_STACK=1 cargo test -p orbyn-device-client --test local_stack -- --ignored
```

## 2. `orbyn-engineering`

Prerequisites: Rust `>= 1.90`, Node.js 22 (`>= 22.22.2 < 23`, matching `.nvmrc`, `web/package.json`, and `engine-host/package.json`), npm `11.4.0`, and Git.

Build the web UI and start `orbynd` wired to the local engine (in debug builds, `ORBYN_ENGINE_URL` only accepts loopback URLs and is mutually exclusive with `ORBYN_ACCOUNT_DEV`):

```sh
cd web && npm ci && npm run build && cd ..
ORBYN_ENGINE_URL=http://127.0.0.1:8080 cargo run -p orbynd --features engine-client --bin orbynd -- serve --ui-dir web/dist
```

Unit and lint checks (`web/` runs TypeScript 7 native `tsgo` via `tsc --noEmit` and cached ESLint via `eslint . --cache --cache-location node_modules/.cache/eslint`):

```sh
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace
cd web && npm run check && npm test
```

Optional local speedups: set `RUSTC_WRAPPER=sccache`, run `cargo nextest run --workspace` (using `.config/nextest.toml`), and use `lld`/`mold` on Linux. See [Orbyn Engineering](engineering.md) for the workspace crate map, engine capabilities, and CI workflows.

End-to-end smoke test against the running local engine:

```sh
cd web && ORBYN_E2E_REQUIRE_ENGINE=1 npm run test:e2e -- e2e/real/account-local-engine.spec.ts
```

Optional overrides for the E2E spec: `ORBYN_E2E_ENGINE_URL` (defaults to `http://127.0.0.1:8080`) and `ORBYN_E2E_ENGINE_REPO` (defaults to locating a sibling `orbyn-engine` checkout with `scripts/local.sh`).

## 3. `orbyn-planner`

Web development server (`VITE_ENGINE_URL` defaults to `http://localhost:8080`):

```sh
cd web && npm ci && npm run check && npm test && npm run build
VITE_ENGINE_URL=http://localhost:8080 npm run dev
```

Tauri 2 desktop shell (requires Rust `>= 1.90` and Tauri platform prerequisites; reads `desktop/config.json` `engineUrl` or `ORBYN_ENGINE_URL`):

```sh
cd web && npm ci && cd ../desktop && npm ci
npm run dev
```

Desktop checks:

```sh
cd desktop && npm test
cd src-tauri && cargo test && cargo clippy
```

## 4. `orbyn-compute`

With `orbyn-engine` running and `ORBYN_INTERNAL_ADDR` + `ORBYN_INTERNAL_TOKEN` enabled:

Start `compute-hub` + Postgres + Web Dashboard locally via Docker Compose:

```sh
ORBYN_ENGINE_INTERNAL_TOKEN=<local-test-token> \
docker compose -f compose.yaml -f compose.local.yaml up --build -d
```

- `compose.local.yaml` sets `ORBYN_ENGINE_INTERNAL_URL` to `http://host.docker.internal:8081` by default (use `http://127.0.0.1:8081` when running `compute-hub` directly on the host).
- `compute-hub` serves the Web Dashboard on `127.0.0.1:19090` and exposes `/health`.
- `compute-node` configures `engine_url` to `http://127.0.0.1:8080` with `app: "compute"`.
- Run `orbyn-compute presets` to list the 10 built-in presets, or `orbyn-compute test [dir]` for auto-sharded polyglot test runs with persistent warm-cache volumes (`--cache-scope`, `--cache-read-only`, `--no-warm-cache`). See [Orbyn Compute](compute.md).

## 5. `orbyn-notes` and `orbyn-recap`

### `orbyn-notes` (Node.js 24)

The local web beta keeps an encrypted single-browser library and does not sync yet. Setting `VITE_ENGINE_URL` enables account entry:

```sh
cd web && npm ci && npm run check && npm test && npm run build
VITE_ENGINE_URL=http://127.0.0.1:8080 npm run dev
```

`orbyn-notes` runs its dev server on `http://127.0.0.1:5177`. Because `orbyn-engine`'s `compose.local.yaml` defaults `ORBYN_ALLOWED_ORIGINS` to `http://localhost:5173,http://localhost:5331,tauri://localhost,http://tauri.localhost`, append `http://127.0.0.1:5177` to `ORBYN_ALLOWED_ORIGINS` in `orbyn-engine/.env.local` so browser requests succeed.

### `orbyn-recap` (Node.js 24)

`orbyn-recap` does not use `orbyn-engine` or a database; it reads public GitHub GraphQL data with a public-read token:

```sh
npm ci && cd web && npm ci && cd ..
GITHUB_TOKEN=<public-read-token> npm run dev
```

- Full stack dev server runs on `http://127.0.0.1:8787` (frontend-only Vite dev runs on `http://localhost:5390` via `cd web && npm run dev`).
- Verification commands: `npm run typecheck && npm test && npm run build`.
