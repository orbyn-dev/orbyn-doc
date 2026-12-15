# Local Setup

Run `orbyn-engine` locally and wire client repositories against it for development and end-to-end testing.

> **Test data only:** Never use real accounts, real passwords, or real user data on local stacks, and never expose local ports (`8080`, `8081`, `5432`, `19090`) outside your machine.

## 1. Start `orbyn-engine` locally

Install Git, Bash, curl and Docker with Compose v2. Start Docker and allow room for images, Rust build caches and Postgres.

For a fresh installation, clone both repositories side by side. Skip the clone commands if they already exist.

```sh
git clone https://github.com/orbyn-dev/orbyn-engine.git
git clone https://github.com/orbyn-dev/orbyn-compute.git
cd orbyn-engine
```

In the Engine checkout run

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

The default local stack is invite-only. The worker logs eight-character verification codes. These commands assume the default `log-codes` mode. For real delivery, follow [Gmail SMTP](deployment.md#gmail-smtp) with a dedicated test mailbox. The log lookup will then stop returning codes.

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

For two containerized services follow [the private Docker link](#4-orbyn-compute) below. If Engine itself runs directly on the host, configure its process as follows.

- Host-to-host: `ORBYN_INTERNAL_ADDR=127.0.0.1:8081`
- For a containerized Hub reaching a host Engine via `host.docker.internal:8081`, bind the private listener to a Docker-reachable interface and restrict access to the Docker bridge. Prefer the private link below when both services use Compose.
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

If you already have access to a Hub, go directly to [client installation](compute.md#install-compute). The steps below run both backends on one development machine using Docker Compose v2. Use a POSIX shell and the sibling checkouts from step 1.

### Connect the containers privately

In the Engine checkout, add the following two lines to the existing ignored `.env.local`. Generate a test token locally with `openssl rand -hex 32`. Replace the placeholder with that same value in both files. Keep the original `ORBYN_AUTH_SETUP` unchanged.

```dotenv
ORBYN_INTERNAL_ADDR=0.0.0.0:8081
ORBYN_INTERNAL_TOKEN=REPLACE_WITH_LOCAL_TOKEN
```

For optional [dashboard sign-in](deployment.md#compute-web-sign-in), also set `ORBYN_ACCOUNT_URL=http://127.0.0.1:5174` and `ORBYN_COMPUTE_WEB_REDIRECT_URI=http://127.0.0.1:19090/` in Engine's `.env.local`. Keep both browser origins in its allowlist. Run [Account](https://github.com/orbyn-dev/orbyn-account#hosted-sign-in-for-the-compute-dashboard) with `VITE_ENGINE_URL=http://127.0.0.1:8080` and open the dashboard using the literal loopback IP. The registered callback does not accept `localhost`.

Restart Engine and connect only its server to a new private network. The listener binds inside the container. Leave port 8081 unpublished.

```sh
./scripts/local.sh up
docker network create --internal orbyn-local-session
server_id=$(docker compose --env-file .env.local -f compose.yaml -f compose.local.yaml ps -q server)
docker network connect --alias engine-api orbyn-local-session "$server_id"
cd ../orbyn-compute
```

In Compute's ignored `.env.local` set

```dotenv
ORBYN_ENGINE_INTERNAL_URL=http://engine-api:8081
ORBYN_ENGINE_INTERNAL_TOKEN=REPLACE_WITH_LOCAL_TOKEN
```

Start Compute with the extra network attached to the Hub. The two Postgres services stay on their own project networks.

```sh
docker compose --env-file .env.local -f compose.yaml -f compose.local.yaml -f - up --build -d --wait <<'YAML'
services:
  compute-hub:
    networks: [default, sessions]
networks:
  sessions:
    external: true
    name: orbyn-local-session
YAML
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:19090/health
curl -fsS http://127.0.0.1:19090/ready
```

### First sign-in and troubleshooting

Install the [Compute CLI](compute.md#install-compute). Use `http://127.0.0.1:8080` for Engine and `http://127.0.0.1:19090` for Hub. Use an isolated test profile. Set `INVITE` from step 1 and inject a test password through `ORBYN_PASSWORD`. Clear the password variable after signup.

```sh
orbyn-compute signup --engine http://127.0.0.1:8080 --hub http://127.0.0.1:19090 --email test@example.com --invite "$INVITE"
# In Engine, retrieve the code using ./scripts/local.sh latest-code test@example.com
# Set CODE in this shell before continuing.
orbyn-compute verify-email --code "$CODE"
orbyn-compute devices status
orbyn-compute jobs
```

Pause after signup to set `CODE` from the newest test code in the Engine checkout. A successful authenticated job listing tests the private session check even if no worker is online.

- If Engine recreates its server container, repeat the `server_id` and `docker network connect` steps. Create the network only once.
- If the Hub cannot validate a session, check network membership, alias and matching tokens. The host gateway cannot reach an unpublished container port.
- To stop, run `docker compose --env-file .env.local -f compose.yaml -f compose.local.yaml down` in Compute, then `./scripts/local.sh down` in Engine. Remove the unused link with `docker network rm orbyn-local-session`. Keep both databases and the sign-in secret for the next run.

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
