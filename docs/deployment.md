# Deployment

Before setup, ask the user in chat whether this PC is **staging or production**. Wait for an explicit answer. Use the [server setup runbook](../SERVER-SETUP.md) to generate the matching configuration on that PC.

## Private Orbyn Deploy dashboard

These instructions apply to operators with an approved Node-based Orbyn Deploy distribution containing `bin/orbyn-deploy`. If you do not have it, follow the [server setup runbook](../SERVER-SETUP.md) directly. The dashboard has its own local administrator and persistent state. Engine and Account can be offline during enrollment.

1. [Confirm this PC](../SERVER-SETUP.md#confirm-this-pc) with the operator. Keep the confirmed hostname in `confirmed_host` and the chosen environment in `target`. Stop on any disagreement with an existing installation.
2. On a fresh host, use a dedicated unprivileged account with Node.js 22.18 or later. Prepare a private, persistent directory owned by this account outside the checkout with permissions 0700. Set `deploy_dir` to its absolute path. Never reuse an application environment file.
3. Set `deploy_origin` to a dedicated private HTTPS origin and `deploy_admin` to the local administrator's email address. Configure a trusted TLS proxy on the host to forward that origin to `http://127.0.0.1:18440`, preserving the original Host header and setting `X-Forwarded-Proto` to `https`. Keep the management origin off the public application routes.
4. From the distribution root, run these commands in a private Bash session. Initialization prints a one-time enrollment token. Keep terminal recording and output capture off. Never paste the token into chat or a ticket.

```bash
umask 077
config="${deploy_dir:?Set the private directory}/deploy.env"
state="$deploy_dir/state"
node bin/orbyn-deploy init --config "$config" --state-dir "$state" \
  --hostname "${confirmed_host:?Confirm this PC}" --environment "${target:?Confirm staging or production}" \
  --origin "${deploy_origin:?Set the private origin}" --admin-email "${deploy_admin:?Set the administrator email}" &&
node bin/orbyn-deploy serve --config "$config" --state-dir "$state"
```

Open the private HTTPS origin within 15 minutes, enroll with the token and sign in. Verify the dashboard shows the confirmed host and environment before taking any action. Direct loopback browser access is rejected. On a proxy error, check the hostname and forwarded HTTPS scheme.

The server runs in the foreground. Restart with the `serve` command and the same configuration and state. If enrollment expires before first use, stop the server, run `node bin/orbyn-deploy recover reissue-enrollment --config "$config" --state-dir "$state"` privately as the same account, then restart. Preserve the configuration, database and keys together in a protected backup. Never initialize a replacement over missing state.

**Forgotten password after enrollment.** Stop the dashboard. From the distribution root, use the same private Bash session and verify that `config`, `state` and `deploy_admin` still identify the intended installation and administrator. Enter a new password at the hidden prompt. Use at least 12 characters and no more than 256 UTF-8 bytes. A successful reset revokes that administrator’s sessions. Restart with `serve` and sign in again.

```bash
(set +x; IFS= read -rs -p 'New dashboard password: ' password </dev/tty && printf '%s\n' "$password") |
  node bin/orbyn-deploy recover reset-password --config "${config:?}" --state-dir "${state:?}" --email "${deploy_admin:?}"
```

**Preview only.** The bundled Docs and Compute examples illustrate the review screen. Versions with the preview-only safeguard reject them for live deployment. Never submit example values on older versions. For a real update, replace every example with a release digest verified against your publisher’s records. Review each selected app, the destination host and the environment again. If the release cannot be verified, stop.

Dashboard access alone does not verify Docker permissions, application health or public routing. Do not grant Docker access just to complete enrollment. Verify the applications separately with the [operations checklist](#operations-verification-checklist).

## Orbyn Deploy control plane (PostgreSQL 18 schema 33)

The Rust [`orbyn-deploy`](https://github.com/orbyn-dev/orbyn-deploy) controller (`deploy-controller`) runs on **PostgreSQL 18** with active **schema 33** (migrations `0001` through `0033`). Runtime queries execute through the least-privilege `deploy_controller` database role, which holds no direct privileges on application or control-plane tables (only `SELECT` on `deploy.schema_version`) and instead invokes `SECURITY DEFINER` stored procedures. Live owner-gated control-plane routes verify active owner sessions through the read-only `deploy.is_instance_owner(bytea)` function.

### Persisted M3–M8 control-plane tables

Migrations `0031`–`0033` add 12 restart-surviving tables in the `deploy` schema:

| Migration | Store | Tables (`deploy.*`) |
| --- | --- | --- |
| `0031_git_release_persistence.sql` | `GitReleaseStore` | `git_sources`, `git_webhook_deliveries`, `preview_environments`, `release_promotions` |
| `0032_ops_platform_persistence.sql` | `OpsStore` | `compose_stacks`, `managed_databases`, `backup_proofs`, `remote_storage_targets` |
| `0033_fleet_automation_persistence.sql` | `FleetStore` | `fleet_hosts`, `alert_routes`, `gitops_sync_state`, `self_manage_rehearsals` |

### Mounted `/api/v1/*` control-plane routes

All four control-plane routers are mounted in `auth_api::router`:

- **Session and RBAC:** Session-authenticated `/api/v1/*` routes verify live PostgreSQL 18 session state and revocation. `GET /api/v1/ops/suite-recipes` permits any active team member or the instance owner; all other session-authenticated `/api/v1/*` routes require the instance owner via `deploy.is_instance_owner(bytea)`.
- **GitHub webhook auth:** `POST /api/v1/git/webhooks/github/{project}` does not use session or owner auth. It verifies HMAC-SHA256 signatures, `x-github-delivery`, timestamp skew, and database delivery deduplication. `auth_api::router` and `auth_api::router_with_routes` default `webhook_secrets` to empty (`401 bad_sig`) unless secrets are configured via `auth_api::router_with_git_release`. On live PostgreSQL, `403` (`ForkBlocked`) and `409` (`delivery_conflict`) responses do not return `persisted: true`.
- **Team planes:** Team catalog and state planes are mounted on `/v1/teams/{t}/projects/*`; team secrets and variables live on the separate unmounted `variable_api::router` (`/v1/teams/*`).

| Router | Live PostgreSQL-persisted routes (`persisted: true` on persisted responses) | Stateless routes (no DB write) |
| --- | --- | --- |
| Git, webhooks, previews & releases (`git_release_api`) | `POST /api/v1/git/sources` (persists to `deploy.git_sources` via `GitReleaseStore::upsert_git_source`), `POST /api/v1/git/webhooks/github/{project}` (created or replay; `403` `ForkBlocked` and `409` `delivery_conflict` do not return `persisted: true`), `POST /api/v1/previews/plan`, `POST /api/v1/releases/promote` (`mode: "persisted"` when recording an immutable promotion), `POST /api/v1/releases/revert` (`mode: "persisted"` on live PostgreSQL) | `POST /api/v1/git/validate-source` (omits `persisted`), `POST /api/v1/releases/promote` when blocked or requiring a separate verified build (`mode: "policy_evaluation_only"`, `persisted: false`), `POST /api/v1/releases/revert` in sync mode (`mode: "policy_evaluation_only"`, `persisted: false`) |
| Ops stacks, databases, backups & storage (`ops_api`) | `POST /api/v1/ops/stacks/persist`, `POST /api/v1/ops/databases/persist`, `POST /api/v1/ops/backups/proof`, `POST /api/v1/ops/storage/target`; Slice 3 executor job dispatch (`202 Accepted`, `mode: "queued_job"`, `executed: false`, `operationId`, `state`, `deduplicated`, `eventId`, `planHash`, `plan`; omits `persisted`): `POST /api/v1/ops/executor/dispatch` (persists to `operations`/`operation_outbox` via `jobs_service::submit_operation`; fails closed with `503 database_required` in sync mode and `409 idempotency_mismatch` on payload mutation) | `GET /api/v1/ops/suite-recipes`, `POST /api/v1/ops/suite-recipes/recover`, `POST /api/v1/ops/backups/verify`, `POST /api/v1/ops/templates/preview` (`mode: "structural_only"`), `POST /api/v1/ops/catalog/summarize`, `POST /api/v1/ops/storage-targets/validate`; Slice 3 executor bridge previews (`mode: "executor_plan"`, `executed: false`): `POST /api/v1/ops/executor/build-plan`, `POST /api/v1/ops/executor/stack-plan`, `POST /api/v1/ops/executor/database-plan`, `POST /api/v1/ops/executor/compose-adopt`, `POST /api/v1/ops/executor/scoped-op` (all omit `persisted`) |
| Platform observability, alerts, ingress & security (`platform_api`) | None | `POST /api/v1/platform/fleet/cleanup-dry-run`, `POST /api/v1/platform/ingress/render`, `POST /api/v1/platform/observability/drain-validate`, `POST /api/v1/platform/alerts/channel-validate`, `POST /api/v1/platform/security/release-gate`, `POST /api/v1/platform/self/uninstall-plan` (all omit `persisted`) |
| Automation fleet, builders, cloud, schedules, GitOps & self-manage (`automation_api`) | `POST /api/v1/automation/fleet/hosts`, `POST /api/v1/automation/alerts/routes`, `POST /api/v1/automation/gitops/sync`, `POST /api/v1/automation/self-manage/rehearsal` | `POST /api/v1/automation/cloud/render-init` (`mode: "render_preview_only"`, `persisted: false`); `POST /api/v1/automation/fleet/validate-ssh`, `POST /api/v1/automation/builders/place`, `POST /api/v1/automation/schedules/evaluate`, `POST /api/v1/automation/gitops/diff`, `POST /api/v1/automation/providers/build-plan` (omit `persisted`) |

### Web workspaces

The web shell mounts four control-plane and operations workspaces. All five Slice 3 executor preview actions gate on `mode === "executor_plan"` and `executed === false`, while dispatch actions collect scope UUID inputs and render `202` queued-job receipts (`mode === "queued_job"`, `executed === false`) from `POST /api/v1/ops/executor/dispatch`. P57 comparative design review fixes add distinct project tabs, focus and caret preservation across `render()`, Compose/textarea/`<pre>` CSS, targeted ARIA role/attribute fixes, and explicit fail-closed inputs (removing synthetic `prod`, zero-digest, and container defaults):

- `/import` — Stateless `POST /api/v1/git/validate-source` check, local manifest import flow, live PostgreSQL 18 persistence via `POST /api/v1/git/sources`, executor buildx plan preview (`POST /api/v1/ops/executor/build-plan`), and scope-UUID `202` queued-job dispatch (`POST /api/v1/ops/executor/dispatch`).
- `/compose` — Suite-recipe loading (`GET /api/v1/ops/suite-recipes`), local draft validation, live PostgreSQL 18 stack persistence via `POST /api/v1/ops/stacks/persist`, executor previews for stack commands (`POST /api/v1/ops/executor/stack-plan`), Compose adoption (`POST /api/v1/ops/executor/compose-adopt`), and scoped operations (`POST /api/v1/ops/executor/scoped-op`), plus scope-UUID `202` queued-job dispatch (`POST /api/v1/ops/executor/dispatch`).
- `/graph` — Reads `GET /api/host/inspection` (not `/api/v1/*`) to render host and service topology.
- `/infrastructure` — Live PostgreSQL 18 control-plane persistence panels for Managed Databases (`POST /api/v1/ops/databases/persist`) with executor provisioning plan preview (`POST /api/v1/ops/executor/database-plan`) and scope-UUID `202` queued-job dispatch (`POST /api/v1/ops/executor/dispatch`), plus Backup Proofs (`POST /api/v1/ops/backups/proof`), Remote Storage Targets (`POST /api/v1/ops/storage/target`), Fleet Hosts (`POST /api/v1/automation/fleet/hosts`), Alert Routes (`POST /api/v1/automation/alerts/routes`), GitOps Sync (`POST /api/v1/automation/gitops/sync`), and Self-Manage Rehearsals (`POST /api/v1/automation/self-manage/rehearsal`).

### Scope and verification boundaries

| Boundary | Current behavior on `orbyn-deploy` `main` |
| --- | --- |
| **Restart-surviving control-plane state (`persisted: true`)** | Routes listed in the persisted column write to PostgreSQL 18 (schema 33) via `deploy_controller` stored procedures and survive controller restarts (excluding rejected webhook responses such as `403` `ForkBlocked` and `409` `delivery_conflict`). |
| **Validated & planned HTTP previews (`mode: "executor_plan"`, `executed: false`)** | The five `/api/v1/ops/executor/*` preview routes validate owner auth, request schemas, and path/scope confinement and return non-executed plans for buildx builds, Compose stack commands, managed database provisioning, Compose adoption evaluation, and scoped operations. Other stateless routes emit `persisted: false` (`policy_evaluation_only`, `render_preview_only`) or omit `persisted` (`structural_only` and validation/dry-run routes). |
| **Queued executor dispatch & lease-fenced outbox worker (`mode: "queued_job"`, `executed: false`)** | `POST /api/v1/ops/executor/dispatch` (`ops_api/mod.rs`, `executor_dispatch.rs`) validates all five executor plans and `targetScope`, hashes canonical `{opKind, targetScope, plan, input}` as `sha256:<64-hex>`, persists to PostgreSQL 18 `operations`/`operation_outbox` via `jobs_service::submit_operation`, returns `202 Accepted` (`mode: "queued_job"`, `executed: false`, `operationId`, `state`, `deduplicated`, `eventId`, `planHash`, `plan`; omits `persisted`), fails closed in sync mode (`503 database_required`), and rejects payload mutation on reused idempotency keys (`409 idempotency_mismatch`). `executor_worker.rs` (`PgJobQueueBackend` + `process_batch`) implements a lease-fenced, cancellation-aware outbox worker with explicit `operation.dispatch` topic routing, pre-claim `skipped_conflict` vs. post-claim `lease_lost` tracking, error-code sanitization, and ack-after-terminal-transition: live PG18 schema 33 tests (`crates/deploy-controller/tests/auth_api.sh`) verify `succeeded` + ack, `operation.completed` non-dispatch skip (`skipped_non_dispatch`), and `failed` error-code sanitization (`executor_failed`) + ack, while `cancelled`, pre-claim `skipped_conflict`, and post-claim `lease_lost` are verified in unit tests (`executor_worker.rs`). |
| **Executed live in offline QEMU Docker + PG18 guest** | `crates/deploy-executor/tests/disposable-docker.sh --controller` (including `controller_guest/slice3_executor.rs`) verifies live PG18 schema 33 persistence and owner auth, live release apply/restart/rollback, storage volume lifecycle, all five `/api/v1/ops/executor/*` preview routes, `POST /api/v1/ops/executor/dispatch` with `jobs_service` claim/heartbeat/succeeded transitions, isolated `--network=none` volume-retaining container restart, live Docker container discovery and Compose adoption idempotency (`unmanaged_compose_stack` to `managed_by_orbyn`), scoped-op path-escape denial (`../etc/passwd` -> `400 out_of_scope_path`), and live `docker exec`/`docker restart` preserving container state and Compose labels. |
| **Browser E2E & Node 22 suites** | Headless Chromium 148 E2E (`tests/slice2-workspaces-browser.sh`, 29s) verifies all four workspaces, five executor previews, and `202` queued-job receipts across desktop `1280x800` at `100%` and `200%` zoom and narrow `390x844` in light and dark themes with zero overflow or errors; Node 22 passes 97/97 tests across 36 suites (including the P32 Compose interoperability harness and P57 UI/ARIA/focus checks). |
| **Not executed by HTTP routes & post-automation gates** | HTTP control-plane persistence, preview, and dispatch routes do not execute live container builds, Compose stack commands, managed database provisioning, SSH host changes, cloud server provisioning, or external alert delivery. Live public sandbox repo/domain QA (`#36`), live Docker outbox consumer execution, physical screen-reader walkthrough, and moderated human usability study remain explicit post-automation gates. |

## Cloudflare Tunnel setup

**Before publishing an app**, select **Refresh preview** in the routing view. The preview does not read live Cloudflare settings. Compare each proposed hostname and destination port with the actual tunnel configuration. A different public hostname can still expose the private dashboard if it points to the dashboard’s listener. Resolve any conflict and repeat the comparison before using the ingress or DNS commands.

This layout runs **one `cloudflared` service on the host** per environment, outside Docker. Give staging and production separate hosts, tunnels, credentials, databases and storage. This example uses staging Compose defaults. Production hostnames are deployment targets. Verify the actual DNS records and running containers before cutover.

1. Start the [services](#end-to-end-server-setup-order) and [check them locally](#operations-verification-checklist). Leave `CLOUDFLARE_TUNNEL_TOKEN` empty in each project and omit `--profile tunnel`. Engine's local-only warning is expected. Check for older connector containers before switching routes.
2. In Cloudflare, select the account managing your DNS zone. Open **Networking → Tunnels → Create a tunnel**. Name it for the environment, for example `orbyn-staging`.
3. Choose the host OS and architecture. Run the dashboard's service installation command privately on that host. It contains a secret token. Allow outbound port **7844** over UDP or TCP to Cloudflare and confirm the connector is healthy. No inbound port forwarding is needed.
4. Open the tunnel's **Routes → Add route → Published application**. For each selected row below, enter the hostname for this environment. Select **HTTP**, enter the loopback address and port under **Service URL**, leave **Path** blank and save. For example, `api-staging.orbyn.dev` uses `http://127.0.0.1:18080`. Check existing DNS records before switching an occupied name.
5. Use HTTPS and WSS externally. Keep WebSockets enabled, forward the original host and HTTPS scheme, and bypass caching for authenticated APIs. Protect private web tools with Cloudflare Access before publishing. Interactive login pages on API routes can block native clients. See [Cloudflare's dashboard guide](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/).

```mermaid
flowchart TD
  Clients[Browsers and native clients] -->|HTTPS and WSS| Edge[Cloudflare]
  Host[Host cloudflared service] -->|Outbound tunnel| Edge
  Host -->|Loopback HTTP| Engine[Engine API]
  Host -->|Loopback HTTP| Hub[Compute Hub]
  Host -->|Loopback HTTP| Apps[Account, Planner and Notes]
  Hub -->|Private session check on 8081| Engine
  Engine --> Identity[(Engine Postgres)]
  Mail[Engine mail worker] --> Identity
  Hub --> Jobs[(Compute Postgres)]
```

### Install the host connector from a server agent

Use this path **instead of** the dashboard install command in step 3. This example targets a fresh Debian or Ubuntu host with systemd 247 or newer. First check for an existing service, Docker connector or tunnel managing these hostnames. Reuse a working installation. Never replace an existing tunnel configuration or DNS record without reviewing its routes.

1. Create the remotely managed tunnel in the dashboard or through the [Cloudflare API](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel-api/). A connector token starts a connector. It cannot administer routes or DNS. If the agent lacks account access, have the account operator create the tunnel and add the [published routes](#unified-deployment-matrix).
2. Install the stable package from [Cloudflare's package repository](https://pkg.cloudflare.com/). Skip this block if a supported version is already installed.

```bash
set -euo pipefail
sudo install -d -m 0755 /usr/share/keyrings
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' | sudo tee /etc/apt/sources.list.d/cloudflared.list >/dev/null
sudo apt-get update
sudo apt-get install -y cloudflared
cloudflared --version
```

3. Provision the tunnel token through the host secret manager as a root-owned file at `/etc/cloudflared/orbyn.token` with mode `0600`. Keep it out of the checkout, prompts, command arguments and logs. Use [token-file](https://developers.cloudflare.com/tunnel/reference/run-parameters/#token-file) with cloudflared 2025.4.0 or newer. On a fresh host, install one unit as follows.

```bash
set -euo pipefail
sudo test -s /etc/cloudflared/orbyn.token
test "$(sudo stat -c '%U:%a' /etc/cloudflared/orbyn.token)" = root:600
test -x /usr/bin/cloudflared
unit=/etc/systemd/system/orbyn-tunnel.service
if systemctl cat cloudflared.service >/dev/null 2>&1 || sudo test -e "$unit"; then
  echo "Existing unit found. Check its owner and routes before continuing."
  exit 1
fi
sudo tee "$unit" >/dev/null <<'UNIT'
[Unit]
Description=Orbyn Cloudflare Tunnel
Wants=network-online.target
After=network-online.target

[Service]
DynamicUser=yes
LoadCredential=tunnel:/etc/cloudflared/orbyn.token
ExecStart=/usr/bin/cloudflared tunnel --no-autoupdate run --token-file %d/tunnel
Restart=on-failure
RestartSec=5s
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
UNIT
sudo systemd-analyze verify "$unit"
sudo systemctl daemon-reload
sudo systemctl enable --now orbyn-tunnel.service
systemctl is-active orbyn-tunnel.service
```

Verify **Healthy** in Cloudflare and finish steps 4 and 5 above. Test each public HTTPS route against its expected application response. An active systemd unit alone does not prove DNS, tunnel routing or application health. If cutover fails, restore the previous routes before disabling the new connector. Keep the previous service and data available until verification succeeds.

### Unified deployment matrix

Choose one hostname column. Use the same ports on separate hosts or update the Service URL to match each binding. Only add routes for installed services.

| Service | Staging hostname | Production hostname | Service URL on this host | Check or condition |
| --- | --- | --- | --- | --- |
| [Engine](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/staging.md) | `api-staging.orbyn.dev` | `api.orbyn.dev` | `http://127.0.0.1:18080` | `/health` |
| [Account](https://github.com/orbyn-dev/orbyn-account/blob/main/docs/deployment.md) | `account-staging.orbyn.dev` | `account.orbyn.dev` | `http://127.0.0.1:18083` | `/healthz` after cutover |
| [Planner](https://github.com/orbyn-dev/orbyn-planner/blob/main/docs/deployment.md) | `planner-staging.orbyn.dev` | `planner.orbyn.dev` | `http://127.0.0.1:18081` | `/healthz` |
| [Notes](https://github.com/orbyn-dev/orbyn-notes/blob/main/docs/deployment.md) | `notes-staging.orbyn.dev` | `notes.orbyn.dev` | `http://127.0.0.1:18085` | `/healthz`, stable origin for local data |
| [Compute](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/deployment.md) | `compute-staging.orbyn.dev` | `compute.orbyn.dev` | `http://127.0.0.1:19090` | `/ready`, WebSockets |
| [Docs](#deploying-docorbyndev) | `doc-staging.orbyn.dev` (example) | `doc.orbyn.dev` | `http://127.0.0.1:18084` | nginx only, `/healthz` |
| [Home site](https://github.com/orbyn-dev/orbyn.dev/blob/main/compose.yaml) | `staging.orbyn.dev` (example) | `orbyn.dev` | `http://127.0.0.1:8080` | nginx only, `/healthz`. Leave subdomain blank for apex. |
| [Engineering](https://github.com/orbyn-dev/orbyn-engineering/blob/main/docs/deployment.md) | `engineer-staging.orbyn.dev` | `engineer.orbyn.dev` | `http://127.0.0.1:3000` (example) | Optional native process, restrict access |
| Key service public API | `log-staging.orbyn.dev` (smoke lab only) | `log.orbyn.dev` (separate production service) | `http://127.0.0.1:18480` (lab only) | Skip by default. Never route production to the lab. |
| [Recap](https://github.com/orbyn-dev/orbyn-recap/blob/main/docs/deployment.md) | Vercel preview | `githubrecap.orbyn.dev` | No tunnel | Vercel Functions, `/api/health` |
| [Designs](https://github.com/orbyn-dev/orbyn-designs) | No standard staging route | `designs.orbyn.dev` (planned) | No bundled server | Restrict catalogs to Orbyn product engineers and contributors |

### Container counts and alternatives

**8 running containers** cover Engine (Postgres, server, mail worker), Compute (Postgres, Hub), Account, Planner and Notes. The two migration jobs run and exit. Add nginx Docs for **9** and nginx home for **10**. Workers Static Assets needs no local container or tunnel route for those sites. The optional Engine `smoke` lab adds **4** running containers (key service, database and two witnesses) and **2** transient jobs (setup and migration). It uses test key infrastructure.

To compare Docker Desktop with this count, run `docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'` on the server. Use `docker ps -a` to include stopped jobs. An exited migration with status 0 is expected. Compute Hub also serves the dashboard and WebSockets. Gmail uses outbound SMTP on 587. Neither needs an extra container.

The host connector adds no container. If you instead use a Compose tunnel profile, count one extra container per enabled connector. On the matching Docker network, use HTTP with the container address. The origins are `server:8080`, `compute-hub:8080`, `account:8080`, `planner:8080`, `notes:8080` and `web:8080` for the home site. Container loopback points to the connector itself. Standalone Planner has no bundled connector. Each replica of a tunnel must reach every origin on it. Never give unrelated, isolated stacks the same tunnel token.

## Security baseline

- Publish only loopback host ports. Keep Postgres (5432), Engine session checks (8081), key-service mutual TLS (8443) and witness endpoints off the tunnel. Never expose the Docker socket.
- Generate `ORBYN_AUTH_SETUP` once per environment and back it up securely. Replacing it outright breaks existing password verifiers. Follow [authentication key rotation](#authentication-key-rotation) for an existing installation. Set exact HTTPS origins for each service and trust forwarded client IPs only from your proxy.
- Use separate production Compose projects, volumes, private networks, image pins and mail credentials. Review [Engine production requirements](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/deployment.md). Staging defaults include development mail handling and invite gating. Never use logged codes for real accounts.

## End-to-end server setup order

1. Use the [server setup runbook](../SERVER-SETUP.md) to confirm the machine and fill missing settings. Start [Engine](engine.md) with [SMTP](#gmail-smtp) and the selected hostnames. Validate with `./scripts/deploy-staging.sh --no-pull --check`. The full deployment script can pull changes and prune dangling images across the host. Leave legacy `--planner` off to avoid a port conflict.
2. Start [Compute](compute.md) after Engine. The helper sets `ENGINE_INTERNAL_NETWORK` to `orbyn-engine-staging_internal` or `orbyn-engine-production_internal`. Hub uses `http://server:8081` with a matching private token. No Cloudflare route is needed for this connection.
3. Build Account, Planner and Notes with the selected public API and account origins. Use the generated files, including `~/.config/orbyn-server/planner.env` for standalone Planner. For an existing installation, follow the [Account cutover](https://github.com/orbyn-dev/orbyn-account/blob/main/docs/deployment.md) and preserve outstanding seven-day deletion and 24-hour unused-account links.
4. Confirm migrations exit successfully, verify the running services and then configure the approved routes. Use the same environment for the optional home site and [Docs](#deploying-docorbyndev). Set `WEB_PORT` if port 8080 is occupied.

For optional native Engineering, build the UI and run `orbynd serve --ui-dir web/dist --port 3000 --allowed-host engineer-staging.orbyn.dev` from its repository root. This keeps the listener on loopback and uses per-launch bearer authentication. Keep startup output private. Without `--port`, the daemon chooses an ephemeral port. The separate browser session mode uses `--remote --tls-terminated` and binds all interfaces. Only use it behind an isolated, trusted proxy with access controls.

## Compute Web sign-in

The [server setup helper](../SERVER-SETUP.md#3-fill-missing-settings-from-chat) sets the callback on new hosted installations. Existing installations remain unchanged when the setting is absent or empty. The [dashboard](compute.md#sign-in-to-the-web-dashboard) uses the registered `compute-web` client and `compute:read` scope.

| Environment | Engine `ORBYN_ACCOUNT_URL` | Account build `VITE_ENGINE_URL` | Engine `ORBYN_COMPUTE_WEB_REDIRECT_URI` |
| --- | --- | --- | --- |
| Local, staging mode | `http://127.0.0.1:5174` | `http://127.0.0.1:8080` | `http://127.0.0.1:19090/` |
| Staging | `https://account-staging.orbyn.dev` | `https://api-staging.orbyn.dev` | `https://compute-staging.orbyn.dev/` |
| Production | `https://account.orbyn.dev` | `https://api.orbyn.dev` | `https://compute.orbyn.dev/` |

To enable an existing installation, use one matching row and the approved deployment procedure.

1. Back up the database and private configuration. Apply Engine migration `0021_compute_web_oauth.sql` and deploy compatible Engine, Account and Compute Hub builds. Preserve the existing authentication setup and device credentials.
2. In Engine's private `.env.staging` (or `.env.local` for local Compose), set the callback exactly, including the trailing slash. Check `ORBYN_ENV` and the Account URL. Include the Account and Compute origins **without** trailing slashes in `ORBYN_ALLOWED_ORIGINS`. Custom domains need registration in all three products before use.
3. Recreate the Engine server. Hub calls `POST /internal/v1/sessions/check-compute-web` with the existing private token. Engine requires `ORBYN_INTERNAL_TOKEN` matching Hub's `ORBYN_ENGINE_INTERNAL_TOKEN`. Keep the listener private. This check returns only account ID, scope and remaining lifetime. Normal device checks are separate.
4. Verify consent, dashboard status and disconnect with an approved account. Confirm that cancelling grants no access. To disable the feature, clear the callback and recreate Engine. This stops authorization and grant checks. Outstanding grants can remain in storage until expiry.

For [Engineering’s local status check](compute.md#check-compute-from-engineering), deploy an Engine build that also supports `POST /v1/oauth/engineering-compute`. The same callback setting enables both flows. Match Engineering’s `ORBYN_ENGINE_URL` to the Engine URL in the selected row. Verify **Check status** from a trusted Engineering device. If both flows fail, check the callback, Hub’s private connection to Engine and the matching internal credentials without printing them.

See the [Engine authorization contract](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/architecture.md#compute-web-authorization) for the endpoint and expiry rules.

## Device confirmation rollout

1. Start on the staging PC. Record revisions and back up both databases, storage and matching private configuration. Never copy staging credentials or sessions to production.
2. Apply the migrations shipped with each build in order. Engine uses `0023_device_approval_email.sql`, `0024_grant_management.sql` and `0025_support_references.sql` for device email, individual grants and optional support references. In Compute Hub’s separate database, apply `0011_action_provenance.sql` and `0012_shard_evidence.sql` before upgrading the Hub. Workers can upgrade separately. Older records have no phase timings. Expect older results without evidence to run again. Upgrade the API and mail worker together. Verify the public Account origin and [mail delivery](#gmail-smtp) before upgrading clients.
3. Use authorized test profiles to check [device status and recovery](engine.md#device-status-and-recovery). Test fresh login, a returning browser and an existing pending device if available. Confirm a review link grants nothing. Open an encrypted test record after pairing. Remove the test device from another profile and verify the next protected request fails.
4. Check that older clients still have a supported path and newer clients handle missing capabilities. Stop on unexpected access, lost edits or unreadable records. Repeat on the production PC only after staging passes and production rollout is approved.

### Optional private Engine diagnostics

Apply `0026_operator_audit.sql` with [Engine #184](https://github.com/orbyn-dev/orbyn-engine/pull/184) even if diagnostics stay disabled. The stock Compose files do not forward the two diagnostic settings. On the confirmed staging PC, verify the existing `ORBYN_ENV=staging` and follow the [private operator guide](https://github.com/orbyn-dev/orbyn-engine/blob/5cde8a0470ec7c9dc5a6a2dd8cd9df4ca61bbfd5/docs/operator.md). Never expose the internal port through Cloudflare.

Outside Git, use a private directory `$HOME/.config/orbyn-server` with mode 0700. Create two host-local files with mode 0600. In `operator.env`, set only `ORBYN_SUPPORT_REFERENCES=1` and `ORBYN_OPERATORS` with approved role verifiers. Keep the latter empty until approved. Never store raw operator credentials here. Save this override as `operator.yaml` in the same directory.

```yaml
services:
  server:
    env_file:
      - "${HOME}/.config/orbyn-server/operator.env"
```

From the Engine checkout, keep the running project's name, environment file and original Compose files in order. Append this override last. The [hosted setup](../SERVER-SETUP.md) uses the following commands with its existing `server_compose` function. Validate quietly to avoid printing settings. A restart alone keeps the old container environment.

```bash
override="$HOME/.config/orbyn-server/operator.yaml"
server_compose -f "$override" config --quiet &&
  server_compose -f "$override" up -d --wait --no-deps --force-recreate server
```

Check API health and use the private CLI to confirm the approved role works and an unrelated role is denied. Include the override on future Engine server recreations while enabled. To roll back, omit only this override and recreate the server again.

```bash
server_compose config --quiet &&
  server_compose up -d --wait --no-deps --force-recreate server
```

Verify API health, unavailable private operator routes and absence of new support references. Preserve the audit table.

### Pilot compatibility and rollback

For the [Compute verification pilot](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/agent-changes.md), resubmit pre-v4 subscriptions. Preserve local quarantine markers with client keys. If results disagree, set `deterministic` to false for every check on every pilot client and run full checks again. Keep required hosted checks active.

If a client fails, stop distributing that revision and revoke affected grants. Revert only to a build compatible with stored records. Rehearse restores with matching data and keys on staging before any rollback across incompatible versions. Preserve device identities and authentication generations.

## Authentication key rotation

Keep the existing single `ORBYN_AUTH_SETUP` during normal updates. The setup helper checks existing files without rotating keys or migrating accounts. It accepts the original unpadded base64url value and a one-line JSON configuration. In Compose’s private environment file, surround the entire JSON object with single quotes. Keep double quotes around JSON field names and strings. Never put secret values in chat, logs, Git or command arguments.

1. Before any change, follow [Engine’s rotation procedure](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/auth-rotation.md). Test on staging with separate credentials. Back up the database and its matching secrets, rehearse restoration and apply migration `0022_auth_rotation.sql` using compatible builds. Verify signup and password migration support in each deployed client.
2. During the maintenance window, stop all API and worker replicas. Preserve the original support key and earlier setups, add the new generation and install identical configuration across that environment. Follow [stored-secret rotation](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/sealing-rotation.md) separately for mail, TOTP and push keys. The helper checks structure and encoding. Engine validates the actual OPAQUE setup.
3. Verify old and new sign-ins and monitor remaining accounts by generation. Keep earlier generations until migration finishes or the operator explicitly accepts loss of password access for remaining accounts. A cutoff does not revoke sessions. Retain all keys needed to read existing records and backups. Never roll back to a single setup after new-generation writes.

## Gmail SMTP

The [Engine mail guide](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/mail.md) covers setup, delivery checks and rollback. The Engine worker sends account email. Compute clients, Hub and paired machines need no SMTP settings. Use [Google’s Gmail SMTP server](https://support.google.com/a/answer/176600) with two-step verification and a dedicated [app password](https://support.google.com/accounts/answer/185833).

In Engine's private `.env` for base Compose, `.env.staging` for the hosted stack or `.env.local` for a controlled test, uncomment the three mail lines and replace the placeholders.

```dotenv
ORBYN_MAIL=
ORBYN_SMTP_URL=smtp://relay%40example.com:REPLACE_WITH_ENCODED_APP_PASSWORD@smtp.gmail.com:587?tls=required
ORBYN_MAIL_FROM=Orbyn <noreply@orbyn.dev>
```

Keep `ORBYN_MAIL=` empty to override the staging log default. The username is the full login email with `@` encoded as `%40`. Remove display spaces from the app password. Percent-encode each credential separately and keep the whole URL private. The example authenticates as `relay@example.com` and requests `Orbyn <noreply@orbyn.dev>` as From. Use addresses you control. For Google Workspace, have the administrator [assign an alias](https://support.google.com/a/answer/33327) to the login in an approved domain. Configure [Send mail as](https://support.google.com/mail/answer/22370) in that Gmail mailbox and complete any verification. An app password does not authorize arbitrary senders.

For an existing host, back up the private environment file, update only `ORBYN_MAIL_FROM` and leave the SMTP URL, database credentials and authentication setup unchanged. The setup helper preserves existing files. From the selected Engine checkout, use the same Compose project and environment as the running stack. With the [hosted setup](../SERVER-SETUP.md) shell function, run `server_compose config --quiet` then `server_compose up -d --no-deps --force-recreate worker`. Check the From header in an authorized test inbox. If Gmail rejects or rewrites it, verify the alias assignment, Send mail as verification and Workspace policy. Restore the previous approved From and recreate the worker if needed.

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

## Environment variable matrix

| Service | Variable | Scope | Purpose |
| --- | --- | --- | --- |
| `orbyn-engine` | `ORBYN_ENV` | Runtime | Deployment environment mode (`staging`, production, etc.) |
| `orbyn-engine` | `ORBYN_SIGNUP` | Runtime | Sign-up policy mode (e.g., invite-only gating) |
| `orbyn-engine` | `ORBYN_AUTH_SETUP` | Runtime | Single OPAQUE setup or [versioned setup](#authentication-key-rotation) shared by API and workers |
| `orbyn-engine` | `ORBYN_ALLOWED_ORIGINS` | Runtime | Comma-separated CORS origin allowlist for public HTTP/WebSocket endpoints |
| `orbyn-engine` | `ORBYN_ACCOUNT_URL` | Runtime | Public `orbyn-account` portal URL used for account and deletion links |
| `orbyn-engine` | `ORBYN_KS_ALLOWED_ORIGINS` | Runtime | CORS origin allowlist for `orbyn-keyservice` (`:8480`) |
| `orbyn-engine` | `ORBYN_COMPUTE_WEB_REDIRECT_URI` | Server | [Exact dashboard callback](#compute-web-sign-in). Empty disables web delegation. |
| `orbyn-engine` | `ORBYN_INTERNAL_ADDR` | Runtime | Private bind address (`:8081`) for internal session verification |
| `orbyn-engine` | `ORBYN_INTERNAL_TOKEN` | Runtime | Shared secret authenticating `x-orbyn-internal-token` requests |
| `orbyn-engine` | `ORBYN_MAIL` | Runtime | Empty for SMTP. Local and staging Compose default to `log-codes` when omitted |
| `orbyn-engine` | `ORBYN_SMTP_URL` | Runtime | Worker-only TLS connection URL for verification and deletion emails |
| `orbyn-engine` | `ORBYN_MAIL_FROM` | Runtime | Worker-only sender mailbox approved by the relay |
| `orbyn-engine` | `CLOUDFLARE_TUNNEL_TOKEN` | Runtime | Leave empty for the host connector. Used only for a Compose tunnel. |
| `orbyn-account` | `VITE_ENGINE_URL` | Build-time | Public `orbyn-engine` URL compiled into the web bundle |
| `orbyn-account` | `VITE_ORBYN_SITE_URL` | Build-time | Root `orbyn.dev` URL linked from account navigation |
| `orbyn-account` | `VITE_ORBYN_APPS_AVAILABLE` | Build-time | Feature flag list controlling which Orbyn apps appear available |
| `orbyn-account` | `ACCOUNT_GIT_SHA` | Compose build | Supplies `GIT_SHA` for `/version.txt` |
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
| `orbyn-planner` | `PLANNER_GIT_SHA` | Compose build | Supplies `GIT_SHA` for `/version.txt` |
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

Back up both databases and associated volumes before migrations. Inspect `docker compose ps -a` with each project's Compose file and environment. Run these checks on the host, then repeat over public HTTPS using the matching hostname and path.

```sh
curl -fsS http://127.0.0.1:18080/health
curl -fsS http://127.0.0.1:19090/ready
curl -fsS http://127.0.0.1:18083/healthz
curl -fsS http://127.0.0.1:18081/healthz
curl -fsS http://127.0.0.1:18085/healthz
case "$(cat "$HOME/.config/orbyn-server/environment")" in
  staging) suffix=-staging ;;
  production) suffix= ;;
  *) exit 1 ;;
esac
curl -fsS "https://api${suffix}.orbyn.dev/health"
curl -fsS "https://compute${suffix}.orbyn.dev/ready"
```

Check `/version.txt` on Account, Planner and Notes. Sign in with an approved test account, run `orbyn-compute nodes` and verify a worker can finish a small job. Hub readiness checks Postgres. Only an authenticated request exercises private session validation.

| Symptom | Check |
| --- | --- |
| Tunnel offline | Check the host service, environment-specific token and outbound 7844. |
| Healthy tunnel, HTTP 502 | Test the exact origin from the connector host. Check port, HTTP scheme and service health. |
| Wrong app or 404 | Check DNS ownership, hostname and blank path. Check whether a Workers route or old Planner mapping still owns the name. |
| Sign-in or session fails | Check build-time origins, CORS, private network membership and matching internal secrets. Keep 8081 private. |
| Worker disconnects | Check WebSocket upgrades on `/v1/nodes/ws`, proxy timeouts and any Access challenges. |
