# Set up an Orbyn staging server

Use this runbook on a **fresh, dedicated Linux staging host**. It starts Engine, Compute, Account, Planner and Notes behind one host-installed Cloudflare Tunnel. Docs and the home site are optional. No worker machine, desktop app or CI runner belongs on this server.

Confirm the approved repositories, staging hostnames, DNS zone, SMTP account and backup destination. The commands assume the Orbyn staging names in the [routing table](docs/deployment.md#unified-deployment-matrix). If hosting another domain, change all origins, build inputs and checks together. For production, use a separate host, network, databases, secrets and reviewed production configuration. Never point production DNS at this stack.

## Select the environment first

The commands below use staging values. For a production request, prepare a separate deployment plan using [Engine production requirements](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/deployment.md) and [Compute production requirements](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/deployment.md). Apply these changes before running the corresponding phases.

- Use reviewed revisions and independent storage. Restore the original authentication setup and matching database backups for an existing service. Never run the fresh bootstrap over it.
- Set `ORBYN_ENV=production`, real SMTP, the approved signup policy, production account URL and exact production origins. Keep the private token and network specific to this environment. Set `ENGINE_INTERNAL_NETWORK` to the network created by that Engine project.
- Replace every staging hostname in build inputs, runtime configuration, tunnel routes and probes using the [production column](docs/deployment.md#unified-deployment-matrix). Rebuild clients. Check the deployed account URL and CORS before cutover.
- Use a separate tunnel. Skip the smoke key service. Switch DNS only after backup, local health and rollback checks pass. Report any missing production settings before proceeding.

## 1. Prepare the host

Use Bash with a dedicated deployment account allowed to manage the local Docker daemon. Docker access grants control of the host. The following block targets a fresh, supported Ubuntu host without Docker. Check the [Docker installation requirements](https://docs.docker.com/engine/install/ubuntu/) first. If Docker is already installed, preserve its configuration and verify the prerequisites instead. On other distributions use their equivalent packages. BuildKit builds Rust, Node and nginx images inside Docker. The web clients include generated WASM in Git.

```bash
set -euo pipefail
. /etc/os-release
test "$ID" = ubuntu
sudo apt-get update
sudo apt-get install -y ca-certificates curl git python3 openssl
sudo install -d -m 0755 /etc/apt/keyrings
sudo curl -fsS https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod 0644 /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<REPO
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $VERSION_CODENAME
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
REPO
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
```

Run the remaining blocks in the same clean Bash session, starting in the reviewed `orbyn-doc` checkout. Use an existing Git credential helper with read access. Do not put tokens in clone URLs. Use a local Docker context and a clean environment without exported application or Compose overrides.

```bash
set +x
set -euo pipefail
umask 022
python3 -c 'import sys; assert sys.version_info >= (3, 9)'
docker info >/dev/null
docker compose version
docker buildx version
docker compose ls
docker volume ls --format '{{.Name}}'
df -h .
docs=$(git rev-parse --show-toplevel)
test -f "$docs/SERVER-SETUP.md"
cd "$(dirname "$docs")"
root=$PWD
```

Stop if existing projects, volumes, ports or DNS records belong to another deployment. Never reset a checkout, remove volumes or regenerate keys to make a retry work. Keep inbound application ports closed. Allow outbound HTTPS for Git and package registries, SMTP to the approved relay and Cloudflare Tunnel traffic on port 7844.

## 2. Check out sibling repositories

Use a private parent directory with mode 0700. Keep public build inputs readable inside images. If reusing a checkout, verify nginx configs and static assets are readable by the unprivileged container user. Clone missing repositories once. Existing checkouts must match the expected origin and have no pending edits. Record and review the printed commit IDs before building. Repeating the block keeps existing revisions. Omit `orbyn.dev` if the root site is managed elsewhere.

```bash
cd "$root"
for repo in orbyn-engine orbyn-compute orbyn-account orbyn-planner orbyn-notes orbyn.dev; do
  url="https://github.com/orbyn-dev/$repo.git"
  if [[ ! -e "$repo" ]]; then git clone "$url" "$repo"; fi
  test "$(git -C "$repo" remote get-url origin)" = "$url"
  test -z "$(git -C "$repo" status --porcelain)"
  printf '%s %s\n' "$repo" "$(git -C "$repo" rev-parse HEAD)"
done
stage_compose() {
  docker compose --env-file .env.staging -f compose.staging.yaml "$@"
}
```

## 3. Bootstrap private configuration once

Use this block **only for a new installation**. On retry, skip it if both private files exist. If only one exists, recover the matching configuration from encrypted backup before proceeding. Engine's `ORBYN_AUTH_SETUP` must persist for the entire lifetime of its accounts. Each database has its own password. The internal token is shared only between Engine and Hub.

The block builds the Engine image, captures its generated OPAQUE setup directly and creates mode-600 files without displaying secrets. It uses the repositories' `.env.staging.example` files as references. No credential belongs in chat, terminal output, a repository commit or a web bundle.

```bash
(
  cd "$root/orbyn-engine"
  umask 077
  test ! -e .env.staging
  test ! -e ../orbyn-compute/.env.staging
  docker compose --env-file .env.staging.example -f compose.staging.yaml build migrate
  auth=$(docker compose --env-file .env.staging.example -f compose.staging.yaml run --rm -T --no-deps server auth-setup)
  test -n "$auth"
  internal=$(openssl rand -hex 32)
  engine_db=$(openssl rand -hex 24)
  compute_db=$(openssl rand -hex 24)
  set -C
  cat > .env.staging <<SETTINGS
POSTGRES_PASSWORD=$engine_db
ORBYN_AUTH_SETUP=$auth
ORBYN_ENV=staging
ORBYN_SIGNUP=invite
ORBYN_INTERNAL_ADDR=0.0.0.0:8081
ORBYN_INTERNAL_TOKEN=$internal
ORBYN_ACCOUNT_URL=https://account-staging.orbyn.dev
ORBYN_ALLOWED_ORIGINS=https://account-staging.orbyn.dev,https://planner-staging.orbyn.dev,https://notes-staging.orbyn.dev,https://compute-staging.orbyn.dev,https://engineer-staging.orbyn.dev,tauri://localhost,http://tauri.localhost,https://tauri.localhost
ORBYN_MAIL=
CLOUDFLARE_TUNNEL_TOKEN=
SETTINGS
  cat > ../orbyn-compute/.env.staging <<SETTINGS
POSTGRES_PASSWORD=$compute_db
ORBYN_ENGINE_INTERNAL_TOKEN=$internal
ORBYN_ENGINE_INTERNAL_URL=http://server:8081
ENGINE_INTERNAL_NETWORK=orbyn-engine-staging_internal
COMPUTE_ALLOWED_ORIGINS=https://compute-staging.orbyn.dev
CLOUDFLARE_TUNNEL_TOKEN=
SETTINGS
)
```

Use a secret manager or private editor to set `ORBYN_SMTP_URL` and `ORBYN_MAIL_FROM` in Engine's `.env.staging` following [Gmail SMTP](docs/deployment.md#gmail-smtp) or the [Engine mail guide](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/mail.md). Keep `ORBYN_MAIL=` empty for TLS mail. The preflight below fails until mail is configured. Never source an env file or print rendered Compose configuration. Back up both files encrypted before creating accounts.

## 4. Start Engine, then Compute

Use Compose v2 with `up --wait` support. Run Engine's validation without pulling newer code. The explicit phases keep the deployment scoped to these projects. Avoid the optional `planner`, `smoke` and `tunnel` profiles. The local-only warning is expected.

```bash
(
  cd "$root/orbyn-engine"
  ./scripts/deploy-staging.sh --no-pull --check
  stage_compose config --quiet
  stage_compose build migrate
  stage_compose up -d --wait postgres
  stage_compose run --rm -T migrate
  stage_compose up -d --wait --no-deps server worker
  stage_compose ps -a
  curl --retry 10 --retry-connrefused -fsS http://127.0.0.1:18080/health
)
(
  cd "$root/orbyn-compute"
  docker network inspect orbyn-engine-staging_internal --format '{{.Internal}}' | grep -qx true
  stage_compose config --quiet
  stage_compose up -d --build compute-hub
  stage_compose ps -a
  curl --retry 12 --retry-connrefused -fsS http://127.0.0.1:19090/ready
)
```

Compute starts its own Postgres and waits for its migration to exit successfully. Expect five running containers so far. Only Hub joins Engine's private network from Compute. Never publish Postgres, the private session endpoint on 8081 or the Docker socket.

## 5. Build the web apps

Account and Notes have `.env.staging.example`. Planner has no such template. Use an empty env file for all three and pass only public build inputs. This avoids copying credentials into Docker build contexts. Rebuild when an origin changes.

```bash
for app in account planner notes; do
  (
    cd "$root/orbyn-$app"
    sha=$(git rev-parse --short HEAD)
    export VITE_ENGINE_URL=https://api-staging.orbyn.dev
    export VITE_ACCOUNT_URL=https://account-staging.orbyn.dev
    export ACCOUNT_GIT_SHA="$sha" PLANNER_GIT_SHA="$sha" NOTES_GIT_SHA="$sha"
    docker compose --env-file /dev/null -f compose.staging.yaml config --quiet
    docker compose --env-file /dev/null -f compose.staging.yaml up -d --build --wait "$app"
  )
done
for port in 18083 18081 18085; do
  curl -fsS "http://127.0.0.1:$port/healthz"
  curl -fsS "http://127.0.0.1:$port/version.txt"
done
```

Expect **eight running containers** including the three web apps. Migration jobs may have exited or been removed. If a check fails, stop at that service. Inspect status and redacted diagnostics, fix the cause and repeat its block. Preserve the databases and encrypted file storage.

## 6. Optional static sites

Skip any site served by Cloudflare Workers. For local Docs, build from the original checkout. Reuse a running Docs container only after confirming it belongs to this installation and serves the requested revision. The command leaves an existing container untouched.

```bash
(
  cd "$docs"
  tag="orbyn-doc:$(git rev-parse --short HEAD)"
  docker build -t "$tag" .
  if ! docker container inspect orbyn-doc-staging >/dev/null 2>&1; then
    docker run -d --name orbyn-doc-staging --restart unless-stopped -p 127.0.0.1:18084:8080 "$tag"
  fi
  test "$(docker inspect -f '{{.Image}}' orbyn-doc-staging)" = "$(docker image inspect -f '{{.Id}}' "$tag")"
  curl --retry 8 --retry-connrefused -fsS http://127.0.0.1:18084/healthz
)
```

For a separately approved staging copy of the home site, use only the `web` service. Skip the site's legacy cleanup script. Leave production DNS unchanged.

```bash
(
  cd "$root/orbyn.dev"
  GIT_SHA=$(git rev-parse --short HEAD)
  export GIT_SHA
  docker compose -p orbyn-home-staging --env-file /dev/null up -d --build --wait web
  curl -fsS http://127.0.0.1:8080/healthz
)
```

## 7. Connect Cloudflare and verify

Follow [Cloudflare Tunnel setup](docs/deployment.md#cloudflare-tunnel-setup) and use the [server agent installation](docs/deployment.md#install-the-host-connector-from-a-server-agent) on this host. Install one host connector and add only the approved staging routes for services that passed local checks. Keep project tunnel tokens empty. The same guide covers optional native Engineering. Recap uses Vercel and Designs has no bundled server.

Sign-up is invite-only. If explicitly authorized to issue a test invite, run the [Engine invite procedure](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/staging.md) privately. Keep the invite in an approved secret store.

Run the [public checks](docs/deployment.md#operations-verification-checklist). With an approved test account, verify email receipt, device approval and an authenticated Hub request. A real job also requires a separately enrolled [Compute worker](docs/compute.md). Do not send invitations or test mail without authorization.

Report deployed revisions, running services, migration results, loopback and public checks, backup status and remaining blockers. Exclude private values, installer commands containing tokens, invitation codes and raw logs. On a future update, back up databases and volumes first, review each revision and repeat only affected deployment blocks. A rollback across incompatible migrations requires matching database and storage backups.
