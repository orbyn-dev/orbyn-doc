# Orbyn Engine

[Orbyn Engine](https://github.com/orbyn-dev/orbyn-engine) is the shared backend for accounts, trusted devices, encrypted sync and account mail. If your organization already hosts it, ask for the public API URL and follow [Compute installation](compute.md#install-compute). Only operators need the steps below.

## What runs on the server

```mermaid
flowchart TD
  Client["App on a trusted device"] -->|HTTPS| API["Engine API"]
  Hub["Compute Hub"] -->|Private session check| API
  API -->|Account and encrypted records| DB["Engine Postgres"]
  DB -->|Queued account email| M["Engine mail worker"]
  M -->|TLS| R["Approved SMTP relay"]
  Hub -->|Jobs and leases| Q["Compute Postgres"]
```

The Engine image runs one role per process. `orbyn migrate` applies database changes, `orbyn serve` starts the API, and `orbyn worker` processes queued jobs. Compute workers are different machines that execute builds and tests. They never need Engine's SMTP or internal service credentials.

## Install a local test server

Install Git, Docker with Compose v2, Bash and curl. Reserve loopback ports 8080 and 5432. The local database uses trust authentication. Keep this setup on a private development machine and use disposable accounts.

```sh
git clone https://github.com/orbyn-dev/orbyn-engine.git
cd orbyn-engine
docker info
docker compose version
./scripts/local.sh setup
./scripts/local.sh up
./scripts/local.sh status
curl -fsS http://127.0.0.1:8080/health
```

Setup builds from source and writes the sign-in secret to the ignored `.env.local`. Protect this file. Changing `ORBYN_AUTH_SETUP` invalidates passwords created under the old setup. Use the same secret for the API and mail worker within one environment.

## Verify the installation

1. Confirm the API and worker stay up. A healthy HTTP endpoint alone cannot confirm email delivery.
2. Run `./scripts/local.sh invite-code` and use the invite for one test signup through an app pointed at the local API.
3. In the default local mode run `./scripts/local.sh latest-code test@example.com` with the address used at signup. Enter the result in the same app to verify the account.
4. For a second device, compare the six-digit approval code on both screens. The email verification code and device approval code serve different purposes.
5. Run `./scripts/local.sh down` to stop the stack and keep its data. Use `./scripts/local.sh up` to start again.

For a complete test using the Compute CLI, [connect the local Hub](local-setup.md#4-orbyn-compute) before signup. That guide includes an authenticated job listing to check the private connection.

## Move to a hosted environment

| Decision | Operator action |
| --- | --- |
| Public API | Use a separate staging or production stack with its own database, secrets, origins and HTTPS endpoint. |
| Compute identity | Set the private listener and matching service token. Restrict access to the Hub. Do not publish port 8081. |
| Email delivery | Configure [Gmail SMTP](deployment.md#gmail-smtp) or another TLS SMTP provider. Verify a real test inbox before inviting users. |
| Maintenance | Back up the database and sign-in secret separately. Check the worker after changing mail settings. |

The hosted deployment script also requires Python 3.9 or newer on the operator host. Use the [Engine deployment guide](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/deployment.md) for the full stack and the [suite deployment order](deployment.md#end-to-end-server-setup-order) when adding other services.
