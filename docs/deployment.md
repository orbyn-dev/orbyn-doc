# Deployment

Unified deployment and operations guide for the `orbyn-dev` suite and `doc.orbyn.dev`.

> **Important:** All Orbyn products are in early development with no public releases yet. Keep staging and production completely isolated: use separate Postgres databases, separate `ORBYN_AUTH_SETUP` secrets, separate Cloudflare Tunnels, and environment-specific `ORBYN_ALLOWED_ORIGINS`.

## Security baseline

- **Loopback and internal Docker networks only:** All self-hosted services must bind to `127.0.0.1` loopback ports or internal Docker bridge networks.
- **Never expose internal listeners:** Never publish Postgres (`:5432`) or `orbyn-engine`'s private internal listener (`ORBYN_INTERNAL_ADDR`, `:8081`) to a public interface or route them through `cloudflared`.
- **Immutable auth setup secret:** Generate `ORBYN_AUTH_SETUP` once with `server auth-setup` per environment and never rotate it after user sign-ups, or existing OPAQUE password verifiers stop working.
- **Origin allowlists:** Keep `ORBYN_ALLOWED_ORIGINS`, `ORBYN_KS_ALLOWED_ORIGINS`, and `COMPUTE_ALLOWED_ORIGINS` strictly scoped to the deployed HTTPS origins of that environment.

## End-to-end server setup order

Start with [Engine setup](engine.md). The Engine deployment script uses Docker Compose v2, Bash and Python 3.9 or newer for mail configuration validation. Run `./scripts/deploy-staging.sh --check` in Engine before replacing containers. Keep rendered Compose settings private.

Deploy services in dependency order so backend listeners, internal networks and public URLs exist before downstream clients use them.

1. **Postgres + `orbyn-engine`** (`api.orbyn.dev`, `log.orbyn.dev`; staging `api-staging.orbyn.dev`, `log-staging.orbyn.dev`) — Deploy first because downstream apps depend on the shared OPAQUE auth, key service, transparency log, and encrypted sync backend. Run schema migrations, create the internal Docker network `orbyn-engine-staging_internal`, and generate `ORBYN_AUTH_SETUP` once via `server auth-setup` (never rotate after sign-ups).
2. **`orbyn-account`** (`account.orbyn.dev`; staging `account-staging.orbyn.dev`) — Deploy after `orbyn-engine` is healthy to serve the dedicated OPAQUE, two-factor sign-in, data protection, trusted devices, and account-deletion portal. Cutover from the temporary `orbyn-planner` staging route requires setting `ORBYN_ACCOUNT_URL`, `ORBYN_ALLOWED_ORIGINS`, and `ORBYN_KS_ALLOWED_ORIGINS` on `orbyn-engine` and draining active 7-day account-deletion and 24-hour delete-unused links.
3. **`orbyn-compute`** (`compute.orbyn.dev`; staging `compute-staging.orbyn.dev`) — Deploy after `orbyn-engine` so `compute-hub` can join the external private Docker network `orbyn-engine-staging_internal` and verify sessions via `ORBYN_ENGINE_INTERNAL_URL=http://server:8081` with `ORBYN_ENGINE_INTERNAL_TOKEN`. Enable WebSockets in Cloudflare for `/v1/nodes/ws` and `/v1/nodes/{id}/shell`.
4. **`orbyn-planner`** (`planner.orbyn.dev`; staging `planner-staging.orbyn.dev`) — Deploy after `orbyn-engine` and `orbyn-account` endpoints are known so build-time `VITE_ENGINE_URL` and `VITE_ACCOUNT_URL` point to the right environment. Ships as a static React 19 + `orbyn-wasm` container (`web/Dockerfile`, `nginxinc/nginx-unprivileged:1.28-alpine`) with `web/scripts/headers.mjs` CSP, HSTS, and COOP headers.
5. **`orbyn-engineering`** (`engineer.orbyn.dev`; staging `engineer-staging.orbyn.dev`) — Desktop (Tauri 2) and web workbench (`orbynd` + `web/dist`) with no `Dockerfile` tracked in-repo; in remote mode behind external TLS/Cloudflare, `orbynd` runs with `--remote --tls-terminated --allowed-host engineer.orbyn.dev` (Full strict, WebSockets enabled, Rocket Loader disabled, `X-Forwarded-Proto: https`, Cloudflare Access recommended) and connects to `orbyn-engine` via `orbyn-device-client` (`ORBYN_ENGINE_URL`, loopback-only in debug builds).
6. **`orbyn-notes`** (`notes.orbyn.dev`) — Hardened static HTTPS SPA container (`compose.staging.yaml` on loopback `:18085`, `web/dist/` on Node 24, local dev port `5177`) with `VITE_ENGINE_URL` set at build time. Serves `/healthz` and `/version.txt`, sets `.wasm` MIME type `application/wasm`, serves `/sw.js` with `Cache-Control: no-cache`, enforces strict CSP (`script-src 'self' 'wasm-unsafe-eval'`), and requires a stable origin (single-browser encrypted library; no cloud sync yet).
7. **`orbyn-recap`** (`githubrecap.orbyn.dev`) — Standalone Vercel deployment (`vercel.json`, `cd web && npm ci && npm run build`, `web/dist`, Node `24.x` functions, `GITHUB_TOKEN`). Has no database and no `orbyn-engine` dependency.
8. **`orbyn-doc`** (`doc.orbyn.dev`) — Zero-dependency Node `>= 22` static docs site (`wrangler.jsonc` Cloudflare Workers static assets or `Dockerfile` unprivileged nginx). See [Deploying `doc.orbyn.dev`](#deploying-docorbyndev).
9. **`orbyn-designs`** (`designs.orbyn.dev`) — Static HTML frame catalogs (`artifacts/`), **for engineers and contributors working on Orbyn products only — not for third-party or unrelated products**.
10. **`orbyn.dev`** (`orbyn.dev`) — Root product-line marketing and overview site built with a zero-dependency Node `22` static generator (`scripts/build-site.mjs`) and deployed on Cloudflare Workers or nginx Docker.

> **Orbyn products only:** `orbyn-designs` and `designs.orbyn.dev` are maintained for engineers and contributors working on Orbyn products only — not for third-party or unrelated products.

## Gmail SMTP

The [Engine mail guide](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/mail.md) covers setup, delivery checks and rollback. The Engine worker sends account email. Compute clients, Hub and paired machines need no SMTP settings. Use [Google’s Gmail SMTP server](https://support.google.com/a/answer/176600) with two-step verification and a dedicated [app password](https://support.google.com/accounts/answer/185833).

In Engine's private `.env` for base Compose, `.env.staging` for the hosted stack or `.env.local` for a controlled test, uncomment the three mail lines and replace the placeholders.

```dotenv
ORBYN_MAIL=
ORBYN_SMTP_URL=smtp://relay%40example.com:REPLACE_WITH_ENCODED_APP_PASSWORD@smtp.gmail.com:587?tls=required
ORBYN_MAIL_FROM=Orbyn <reminders@example.com>
```

Keep `ORBYN_MAIL=` empty to override the staging log default. The username is the full login email with `@` encoded as `%40`. Remove display spaces from the app password. Percent-encode each credential separately and keep the whole URL private. Use the login address or a [verified Gmail alias](https://support.google.com/mail/answer/22370) as the From address. No separate Maddy configuration is needed.

```mermaid
sequenceDiagram
  participant App as App
  participant API as Engine
  participant W as Mail worker
  participant G as Gmail SMTP
  App->>API: Request verification
  API->>W: Queue account email
  W->>G: Require STARTTLS on port 587
  W->>G: Authenticate with the Google account
  G-->>W: Accept or reject delivery
  App->>API: Submit code from mailbox
```

Recreate the server and worker using the [Engine deployment runbook](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/deployment.md). Verify receipt in an approved test inbox and complete verification. SMTP acceptance alone does not prove delivery. Check sender permissions, login and app password on rejection. For a TLS failure check port 587 and certificate trust. Keep TLS required.

When migrating from Maddy, retire old relay settings and duplicate host, port, security and login variables after confirming delivery. Inbound routing is separate. To roll back, restore the previous working TLS URL and sender. Never enable code logging in production.

## Unified deployment matrix

| Service / Domain | Runtime & Config | Host Loopback → Container Port | Cloudflare / Edge Target | Health Check | Repo Deploy Doc |
| --- | --- | --- | --- | --- | --- |
| `orbyn-engine` (`api.orbyn.dev`, `log.orbyn.dev`) | Docker Compose (`compose.staging.yaml`, `./scripts/deploy-staging.sh`) | `127.0.0.1:${SERVER_PORT:-18080}:8080`, `127.0.0.1:${KS_PUBLIC_PORT:-18480}:8480` (`--smoke`); Postgres + `:8081` internal only | Tunnel `http://server:8080` & `http://keyservice:8480` | `GET /health` (`200`), `GET /v1/keys`, `GET /v1/log/head`, `POST http://server:8081/internal/v1/sessions/check` | [`docs/deployment.md`](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/deployment.md) ([`docs/staging.md`](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/staging.md), [`docs/local.md`](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/local.md)) |
| `orbyn-account` (`account.orbyn.dev`) | Docker Compose (`compose.staging.yaml`, `Dockerfile` `nginxinc/nginx-unprivileged:1.28-alpine`) | `127.0.0.1:${ACCOUNT_PORT:-18083}:8080` | Tunnel `http://account:8080` (or `http://127.0.0.1:18083`) / Workers Static Assets (`dist/`) | `GET /healthz` (`200 ok`), `GET /version.txt` | [`docs/deployment.md`](https://github.com/orbyn-dev/orbyn-account/blob/main/docs/deployment.md) |
| `orbyn-compute` (`compute.orbyn.dev`) | Docker Compose (`compose.staging.yaml`, Postgres 17 + `migrate` + `compute-hub`, `Dockerfile`) | `127.0.0.1:${HUB_PORT:-19090}:8080` (base `compose.yaml`: `19090`) | Tunnel `http://compute-hub:8080` (WebSockets enabled) | `GET /ready` (Docker readiness), `GET /health` (liveness/version JSON) | [`docs/deployment.md`](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/deployment.md) |
| `orbyn-planner` (`planner.orbyn.dev`) | Docker Compose (`compose.staging.yaml`, `web/Dockerfile` `nginxinc/nginx-unprivileged:1.28-alpine`) | `127.0.0.1:${PLANNER_PORT:-18081}:8080` | Tunnel `http://127.0.0.1:18081` (or `http://planner:8080`) / Workers Static Assets | `GET /healthz` (`200 ok`), `GET /version.txt` | [`docs/deployment.md`](https://github.com/orbyn-dev/orbyn-planner/blob/main/docs/deployment.md) |
| `orbyn-engineering` (`engineer.orbyn.dev`) | `orbynd` + `web/dist` / Tauri 2 desktop app (no `Dockerfile` in-repo; `--remote --tls-terminated --allowed-host engineer.orbyn.dev`) | `orbynd serve` defaults to `127.0.0.1:0` (or `--port <PORT>`); Vite dev `5273` | External TLS/Cloudflare (Full strict, WebSockets on, Rocket Loader off, `X-Forwarded-Proto: https`, Cloudflare Access recommended) | No unauthenticated `/health`; `GET /` (`200 OK` with `--ui-dir`); authenticated (`Bearer` / `orbyn_session` cookie) `GET /api/info`, `GET /api/health/dependencies`, `orbyn status --json` | [`docs/deployment.md`](https://github.com/orbyn-dev/orbyn-engineering/blob/main/docs/deployment.md) ([`docs/setup.md`](https://github.com/orbyn-dev/orbyn-engineering/blob/main/docs/setup.md)) |
| `orbyn-notes` (`notes.orbyn.dev`) | Docker Compose (`compose.staging.yaml`, hardened nginx + `web/dist/`, Node 24, `VITE_ENGINE_URL` at build time) | `127.0.0.1:18085:8080` (local dev `5177`) | Tunnel `http://127.0.0.1:18085` / static HTTPS edge with `application/wasm` & strict CSP | `GET /healthz` (`200 ok`), `GET /version.txt`, `GET /` (`200`), `GET /sw.js` (`200`, `Cache-Control: no-cache`), `.wasm` as `application/wasm` | [`docs/deployment.md`](https://github.com/orbyn-dev/orbyn-notes/blob/main/docs/deployment.md) ([`docs/beta-staging.md`](https://github.com/orbyn-dev/orbyn-notes/blob/main/docs/beta-staging.md)) |
| `orbyn-recap` (`githubrecap.orbyn.dev`) | Vercel Functions (`vercel.json`, Node `24.x`, `web/dist`) | Managed by Vercel (local dev `PORT` default `8787`) | Vercel custom domain `githubrecap.orbyn.dev` | `GET /api/health` (`200`, `{"ok":true,"github":<bool>,"year":<UTC year>}`), `GET /robots.txt`, `GET /sitemap.xml` | [`docs/deployment.md`](https://github.com/orbyn-dev/orbyn-recap/blob/main/docs/deployment.md) |
| `orbyn-doc` (`doc.orbyn.dev`) | Cloudflare Workers static assets (`wrangler.jsonc`) or `Dockerfile` (`nginxinc/nginx-unprivileged:alpine`) | `127.0.0.1:${DOC_PORT:-18084}:8080` (container `:8080`) | Workers static assets or Tunnel `http://127.0.0.1:18084` | `GET /healthz` (`200 ok`, nginx), `GET /` (`200`) | [this guide](#deploying-docorbyndev) |
| `orbyn-designs` (`designs.orbyn.dev`) | Static HTML catalogs (`artifacts/`, Orbyn products only) | Static assets (no runtime container port) | Static edge/origin | `GET /` (`200`) | [`README.md`](https://github.com/orbyn-dev/orbyn-designs/blob/main/README.md) |
| `orbyn.dev` (`orbyn.dev`) | Zero-dependency Node `22` static generator (`scripts/build-site.mjs`), Cloudflare Workers / nginx Docker | Static assets / nginx `:8080` | Live at [`https://orbyn.dev`](https://orbyn.dev) | `GET /` (`200`) | [`orbyn-dev/orbyn.dev`](https://github.com/orbyn-dev/orbyn.dev) |

## Environment variable matrix

| Service | Variable | Scope | Purpose |
| --- | --- | --- | --- |
| `orbyn-engine` | `ORBYN_ENV` | Runtime | Deployment environment mode (`staging`, production, etc.) |
| `orbyn-engine` | `ORBYN_SIGNUP` | Runtime | Sign-up policy mode (e.g., invite-only gating) |
| `orbyn-engine` | `ORBYN_AUTH_SETUP` | Runtime | OPAQUE setup secret (`server auth-setup`); generate once, never rotate after sign-ups |
| `orbyn-engine` | `ORBYN_ALLOWED_ORIGINS` | Runtime | Comma-separated CORS origin allowlist for public HTTP/WebSocket endpoints |
| `orbyn-engine` | `ORBYN_ACCOUNT_URL` | Runtime | Public `orbyn-account` portal URL used for account and deletion links |
| `orbyn-engine` | `ORBYN_KS_ALLOWED_ORIGINS` | Runtime | CORS origin allowlist for `orbyn-keyservice` (`:8480`) |
| `orbyn-engine` | `ORBYN_INTERNAL_ADDR` | Runtime | Private bind address (`:8081`) for internal session verification |
| `orbyn-engine` | `ORBYN_INTERNAL_TOKEN` | Runtime | Shared secret authenticating `x-orbyn-internal-token` requests |
| `orbyn-engine` | `ORBYN_MAIL` | Runtime | Empty for SMTP. Local and staging Compose default to `log-codes` when omitted |
| `orbyn-engine` | `ORBYN_SMTP_URL` | Runtime | Worker-only TLS connection URL for verification and deletion emails |
| `orbyn-engine` | `ORBYN_MAIL_FROM` | Runtime | Worker-only sender mailbox approved by the relay |
| `orbyn-engine` | `CLOUDFLARE_TUNNEL_TOKEN` | Runtime | Cloudflare Tunnel token for `cloudflared` ingress |
| `orbyn-account` | `VITE_ENGINE_URL` | Build-time | Public `orbyn-engine` URL compiled into the web bundle |
| `orbyn-account` | `VITE_ORBYN_SITE_URL` | Build-time | Root `orbyn.dev` URL linked from account navigation |
| `orbyn-account` | `VITE_ORBYN_APPS_AVAILABLE` | Build-time | Feature flag list controlling which Orbyn apps appear available |
| `orbyn-account` | `GIT_SHA` | Build-time | Commit hash written to `/version.txt` |
| `orbyn-account` | `ACCOUNT_PORT` | Runtime (host) | Host loopback port mapped to container `:8080` (default `18083`) |
| `orbyn-compute` | `HUB_PORT` | Runtime (host) | Host loopback port mapped to `compute-hub` `:8080` (default `19090`) |
| `orbyn-compute` | `COMPUTE_BIND` | Runtime | Listener address inside `compute-hub` |
| `orbyn-compute` | `COMPUTE_DATABASE_URL` | Runtime | Postgres 17 connection URL for `compute-hub` and `migrate` |
| `orbyn-compute` | `ORBYN_ENGINE_INTERNAL_URL` | Runtime | Internal `orbyn-engine` URL (`http://server:8081` on `orbyn-engine-staging_internal`) |
| `orbyn-compute` | `ORBYN_ENGINE_INTERNAL_TOKEN` | Runtime | Shared secret matching `orbyn-engine`'s `ORBYN_INTERNAL_TOKEN` |
| `orbyn-compute` | `COMPUTE_ALLOWED_ORIGINS` | Runtime | CORS origin allowlist for `compute-hub` |
| `orbyn-compute` | `COMPUTE_CLIENT_IP_HEADER` | Runtime | Reverse-proxy header used to resolve client IP behind Cloudflare Tunnel |
| `orbyn-compute` | `COMPUTE_CAS_DIR` | Runtime | Content-addressable storage directory for `compute-hub` |
| `orbyn-compute` | `COMPUTE_WEB_DIST_DIR` | Runtime | Directory containing built `compute-hub` web dashboard assets |
| `orbyn-planner` | `VITE_ENGINE_URL` | Build-time | Public `orbyn-engine` URL compiled into `web/dist` |
| `orbyn-planner` | `VITE_ACCOUNT_URL` | Build-time | Public `orbyn-account` URL compiled into `web/dist` |
| `orbyn-planner` | `GIT_SHA` | Build-time | Commit hash written to `/version.txt` |
| `orbyn-planner` | `PLANNER_PORT` | Runtime (host) | Host loopback port mapped to container `:8080` (default `18081`) |
| `orbyn-engineering` | `ORBYN_DATA_DIR` | Runtime | Data directory for `orbynd` local state and SQLite storage |
| `orbyn-engineering` | `ORBYN_ENGINE_URL` | Runtime | Engine base URL (`engine-client` feature; loopback-only in debug builds) |
| `orbyn-engineering` | `ORBYN_API` | Dev | Vite dev proxy target for `orbynd` API calls (no `VITE_*` vars) |
| `orbyn-notes` | `VITE_ENGINE_URL` | Build-time | Public `orbyn-engine` URL enabling account entry in `web/dist/` |
| `orbyn-recap` | `GITHUB_TOKEN` | Runtime (required) | GitHub token for Vercel Functions (`api/`) GraphQL queries |
| `orbyn-recap` | `SITE_URL` | Runtime / Build-time | Canonical site URL (default `https://githubrecap.orbyn.dev`) |
| `orbyn-recap` | `VERCEL_ENV` | Runtime | Vercel deployment environment (previews serve `noindex, nofollow`) |
| `orbyn-recap` | `PORT` | Runtime (local) | Local full-stack server port (default `8787`) |

## Deploying `doc.orbyn.dev`

`orbyn-doc` renders Mermaid to static SVG and builds the site (`dist/`) on Node.js `>= 22`. Choose either Cloudflare Workers Static Assets or the unprivileged nginx container behind a Cloudflare Tunnel.

### Option A — Cloudflare Workers Static Assets (recommended)

```sh
npm ci --include=dev
npm run build
npm run check
npx wrangler deploy
```

- `wrangler.jsonc` configures `"name": "orbyn-doc"` with `"assets": { "directory": "./dist", "not_found_handling": "404-page" }`.
- `npm run build` emits `dist/_headers` setting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin` on `/*`, plus `Cache-Control: public, max-age=3600` on `/assets/*`.
- Attach the custom domain `doc.orbyn.dev` (and an optional staging hostname) in Cloudflare **Workers Domains & Routes**.

### Option B — Docker / nginx behind Cloudflare Tunnel

```sh
docker build -t orbyn-doc .
docker run -d --name orbyn-doc --restart unless-stopped -p 127.0.0.1:18084:8080 orbyn-doc
curl -fsS http://127.0.0.1:18084/healthz
```

- Multi-stage `Dockerfile` builds `dist/` with `node:22-alpine` and serves it from `nginxinc/nginx-unprivileged:alpine`.
- `nginx.conf` listens on `:8080`, serves `/healthz` (`200 ok`) and `/404.html`, and preserves `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` inside `location /assets/`.
- Point Cloudflare Tunnel ingress for `doc.orbyn.dev` to `http://127.0.0.1:18084` (or `http://orbyn-doc:8080` on a shared Docker network).

## Operations & verification checklist

Run these checks before and after every rollout:

1. **Back up Postgres before schema upgrades:** Take a `pg_dump` snapshot of both `orbyn-engine` and `orbyn-compute` Postgres databases before applying migrations.
2. **Run database migrations before starting new app containers:**
   - `orbyn-engine`: run `orbyn migrate` via `docker compose -f compose.staging.yaml run --rm migrate` (or `./scripts/deploy-staging.sh`).
   - `orbyn-compute`: let the `migrate` init container complete against `COMPUTE_DATABASE_URL` before `compute-hub` serves traffic.
3. **Run health-check smoke tests on loopback or through the edge:** Verify `orbyn-engine` (`/health`, `/v1/keys`, `/v1/log/head`, `POST http://server:8081/internal/v1/sessions/check`), `orbyn-compute` (`/ready`, `/health`), and `/healthz` + `/version.txt` on `orbyn-account`, `orbyn-planner`, and `orbyn-notes` (loopback smoke commands below).
4. **Verify CORS origins and account cutover state:** Confirm `ORBYN_ALLOWED_ORIGINS`, `ORBYN_KS_ALLOWED_ORIGINS`, and `COMPUTE_ALLOWED_ORIGINS` match every deployed HTTPS origin, and confirm 7-day deletion and 24-hour delete-unused links have drained before retiring the temporary `orbyn-planner` staging account route.

```sh
curl -fsS http://127.0.0.1:18080/health
curl -fsS http://127.0.0.1:18083/healthz
curl -fsS http://127.0.0.1:19090/ready
curl -fsS http://127.0.0.1:19090/health
curl -fsS http://127.0.0.1:18081/healthz
curl -fsS http://127.0.0.1:18084/healthz
curl -fsS http://127.0.0.1:18085/healthz
```
