# Set up an Orbyn server

**Ask in chat before making changes** — “This PC is `<hostname>`. Is it the staging server or the production server?” Wait for the user to choose. There is no default. These are two different physical machines. Never use one PC for both, copy an environment between them or select a target based on a filename.

The server runs Engine, Compute Hub, Account, Planner and Notes behind one host-installed Cloudflare Tunnel. Docs and the home site are optional. Compute workers, desktop apps and CI runners run separately.

Operators who already have an approved Orbyn Deploy distribution can also [enroll the private dashboard](docs/deployment.md#private-orbyn-deploy-dashboard). This optional step does not install the applications below.

## Confirm this PC

From the `orbyn-doc` checkout, read the hostname with `hostname`. Confirm the choice in chat every time. If the PC has no Python 3.9+ interpreter, install that prerequisite only after receiving the answer. Use the same deployment account throughout. In an interactive terminal, run:

```bash
python3 scripts/setup-server.py --select-only
```

For a chat agent without a terminal, set `target` to exactly the user's answer and `confirmed_host` to the hostname shown to the user. Keep both shell variables for the remaining steps. Never invent either value.

```bash
python3 scripts/setup-server.py --select-only --environment "${target:?Ask staging or production}" --confirm-host "${confirmed_host:?Confirm this PC}"
```

Stop on a mismatch. The selection is stored under `~/.config/orbyn-server/`. Never delete that record to switch an installed PC. A different account or a missing marker is not proof of a fresh machine. Check existing Docker projects, volumes, backups and environment files first.

| Setting | Staging PC | Production PC |
| --- | --- | --- |
| Engine mode | `staging` | `production` |
| Browser API | `https://api-staging.orbyn.dev` | `https://api.orbyn.dev` |
| Hub | `https://compute-staging.orbyn.dev` | `https://compute.orbyn.dev` |
| Engine network | `orbyn-engine-staging_internal` | `orbyn-engine-production_internal` |
| Tunnel | Dedicated staging tunnel | Dedicated production tunnel |

Use the selected [hostname column](docs/deployment.md#unified-deployment-matrix). Both PCs can use the same loopback ports. Production requires reviewed revisions, real mail, tested backups and a rollback plan. Read the [Engine](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/deployment.md) and [Compute](https://github.com/orbyn-dev/orbyn-compute/blob/main/docs/deployment.md) requirements. Skip the smoke key service. Restore existing accounts with their matching authentication setup and data.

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
unset DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
export DOCKER_HOST=unix:///var/run/docker.sock
test -S /var/run/docker.sock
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
server_config="$HOME/.config/orbyn-server"
target=$(cat "$server_config/environment")
case "$target" in staging|production) ;; *) exit 1 ;; esac
```

Stop if existing projects, volumes, ports or DNS records belong to another deployment. Never reset a checkout, remove volumes or regenerate keys to make a retry work. Keep inbound application ports closed. Allow outbound HTTPS for Git and package registries, SMTP to the approved relay and Cloudflare Tunnel traffic on port 7844.

## 2. Check out sibling repositories

Keep all sibling checkouts on the same filesystem under a private parent directory outside Git with mode 0700. Use the local Linux Docker socket at `/var/run/docker.sock`. Keep public build inputs readable inside images. If reusing a checkout, verify nginx configs and static assets are readable by the unprivileged container user. Clone missing repositories once. Existing checkouts must match the expected origin and have no pending edits. Record and review the printed commit IDs before building. Repeating the block keeps existing revisions. Omit `orbyn.dev` if the root site is managed elsewhere.

```bash
cd "$root"
for repo in orbyn-engine orbyn-compute orbyn-account orbyn-planner orbyn-notes orbyn.dev; do
  url="https://github.com/orbyn-dev/$repo.git"
  if [[ ! -e "$repo" ]]; then git clone "$url" "$repo"; fi
  test "$(git -C "$repo" remote get-url origin)" = "$url"
  test -z "$(git -C "$repo" status --porcelain)"
  printf '%s %s\n' "$repo" "$(git -C "$repo" rev-parse HEAD)"
done
server_compose() {
  docker compose --env-file .env.staging -f compose.staging.yaml "$@"
}
```

## 3. Fill missing settings from chat

Inspect file presence and required key names privately. If configuration is missing, ask the user in chat for only the unresolved inputs. A suitable message is:

> Which Gmail address authenticates to SMTP? Which approved sender should recipients see (for example, `Orbyn <noreply@orbyn.dev>`)? Which optional sites should run here? Are the listed hostnames correct, and do you already have a Cloudflare tunnel for this PC? Which private secret store and backup location should I use?

The agent writes the files. Do not ask the user to hand-edit an env template. The helper accepts a plain email address or a simple name and address such as `Orbyn <noreply@orbyn.dev>`. Leaving the interactive sender blank or omitting `--mail-from` in automation uses the login address. Before choosing a different sender, follow [Gmail SMTP](docs/deployment.md#gmail-smtp). If custom domains were requested, stop before deploying and update every matching URL, origin, route and probe together.

| File | Owner and purpose |
| --- | --- |
| `orbyn-engine/.env.staging` | Engine mode, identity setup, database, private session token, origins and Gmail |
| `orbyn-compute/.env.staging` | Separate database, matching session token, network and browser origin |
| `orbyn-account/.env.staging`, `orbyn-notes/.env.staging` | Public build settings |
| `~/.config/orbyn-server/planner.env` | Planner API and Account origins, kept outside the checkout |

**Both PCs use the same filenames.** Engine's deploy helper reads `.env.staging` on both. The contents and Compose project names select the environment. No shared root `.env` is needed. Leave Compose tunnel tokens empty for a host connector.

For a fresh install, use the interactive command below to enter Gmail details privately. For a chat agent, use the next block instead. The helper generates independent database credentials and the shared internal token and captures Engine's authentication setup. Never regenerate it for existing accounts.

```bash
cd "$docs"
python3 scripts/setup-server.py
```

For chat setup, have the approved secret store provision the app password at `~/.config/orbyn-server/gmail-app-password` owned by the deployment user with mode `0600`. Keep passwords and tunnel tokens out of chat. Set `gmail_user` to the login and `mail_from` to the separately confirmed sender. If the user chooses the login for both, use that same address for each. Run from the checkout:

```bash
cd "$docs"
python3 scripts/setup-server.py --environment "$target" --confirm-host "$confirmed_host" --gmail-user "${gmail_user:?Ask for the Gmail login}" --mail-from "${mail_from:?Ask for the approved sender}"
```

New hosted installations register the [Compute Web callback](docs/deployment.md#compute-web-sign-in) for the selected PC. Existing installations can leave it absent or empty. Follow the linked upgrade steps to opt in.

For an existing single or versioned authentication setup, keep the saved value intact. Read [authentication key rotation](docs/deployment.md#authentication-key-rotation) before any planned change or cutoff.

On a retry with existing files, omit `--gmail-user` and `--mail-from`. To update only the sender on an installed host, follow [Gmail SMTP](docs/deployment.md#gmail-smtp). Keep the environment and hostname confirmation. The helper checks the saved files without requesting a new password.

```bash
cd "$docs"
python3 scripts/setup-server.py --environment "$target" --confirm-host "$confirmed_host"
```

If an existing installation is incomplete, stop the fresh install. Ask for missing operator inputs in chat, preserve an encrypted backup and apply only the missing approved settings privately. Recover lost credentials from the matching backup. Never source these files or print rendered Compose configuration. Back up the completed configuration and the deployment account’s `~/.config/orbyn-server/` directory securely before creating accounts. If the helper detects a previous install, recover its original settings instead of trying to initialize it again.

## 4. Start Engine, then Compute

Use Compose v2 with `up --wait` support. Run Engine's validation without pulling newer code. The explicit phases keep the deployment scoped to these projects. Avoid the optional `planner`, `smoke` and `tunnel` profiles. The local-only warning is expected.

```bash
(
  cd "$root/orbyn-engine"
  ./scripts/deploy-staging.sh --no-pull --check
  server_compose config --quiet
  server_compose build migrate
  server_compose up -d --wait postgres
  server_compose run --rm -T migrate
  server_compose up -d --wait --no-deps server worker
  server_compose ps -a
  curl --retry 10 --retry-connrefused -fsS http://127.0.0.1:18080/health
)
(
  cd "$root/orbyn-compute"
  docker network inspect "orbyn-engine-${target}_internal" --format '{{.Internal}}' | grep -qx true
  server_compose config --quiet
  server_compose up -d --build compute-hub
  server_compose ps -a
  curl --retry 12 --retry-connrefused -fsS http://127.0.0.1:19090/ready
)
```

Compute starts its own Postgres and waits for its migration to exit successfully. Expect five running containers so far. Only Hub joins Engine's private network from Compute. Never publish Postgres, the private session endpoint on 8081 or the Docker socket.

## 5. Build the web apps

Use the selected PC’s generated build settings. Only public inputs belong in web bundles. Rebuild when an origin changes.

```bash
for app in account planner notes; do
  (
    cd "$root/orbyn-$app"
    sha=$(git rev-parse --short HEAD)
    app_env=.env.staging
    if [[ "$app" = planner ]]; then app_env="$server_config/planner.env"; fi
    export ACCOUNT_GIT_SHA="$sha" PLANNER_GIT_SHA="$sha" NOTES_GIT_SHA="$sha"
    docker compose --env-file "$app_env" -f compose.staging.yaml config --quiet
    docker compose --env-file "$app_env" -f compose.staging.yaml up -d --build --wait "$app"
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
  if ! docker container inspect "orbyn-doc-$target" >/dev/null 2>&1; then
    docker run -d --name "orbyn-doc-$target" --restart unless-stopped -p 127.0.0.1:18084:8080 "$tag"
  fi
  test "$(docker inspect -f '{{.Image}}' "orbyn-doc-$target")" = "$(docker image inspect -f '{{.Id}}' "$tag")"
  curl --retry 8 --retry-connrefused -fsS http://127.0.0.1:18084/healthz
)
```

For a separately approved copy of the home site, use only the `web` service. Skip the site's legacy cleanup script. Leave DNS unchanged until the site passes its checks.

```bash
(
  cd "$root/orbyn.dev"
  GIT_SHA=$(git rev-parse --short HEAD)
  export GIT_SHA
  docker compose -p "orbyn-home-$target" --env-file /dev/null up -d --build --wait web
  curl -fsS http://127.0.0.1:8080/healthz
)
```

## 7. Connect Cloudflare and verify

Follow [Cloudflare Tunnel setup](docs/deployment.md#cloudflare-tunnel-setup) and use the [server agent installation](docs/deployment.md#install-the-host-connector-from-a-server-agent) on this host. Install one host connector and add only the approved routes for this PC for services that passed local checks. Keep project tunnel tokens empty. The same guide covers optional native Engineering. Recap uses Vercel and Designs has no bundled server.

Sign-up is invite-only. If explicitly authorized to issue a test invite, run the [Engine invite procedure](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/staging.md) privately. Keep the invite in an approved secret store.

Run the [public checks](docs/deployment.md#operations-verification-checklist) using only this PC’s hostnames. With an approved test account, verify email receipt, [device enrollment and revocation](docs/deployment.md#device-confirmation-rollout) and an authenticated Hub request. A real job also requires a separately enrolled [Compute worker](docs/compute.md). Do not send invitations or test mail without authorization.

Report deployed revisions, running services, migration results, loopback and public checks, backup status and remaining blockers. Exclude private values, installer commands containing tokens, invitation codes and raw logs. On a future update, back up databases and volumes first, review each revision and repeat only affected deployment blocks. A rollback across incompatible migrations requires matching database and storage backups.
