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
4. Sign in from a second browser profile. Complete any required second factor. Current Engine enrolls a new device after password verification and device proof. If still pending, follow [the confirmation steps](compute.md#approve-a-new-computer).
5. Run `./scripts/local.sh down` to stop the stack and keep its data. Use `./scripts/local.sh up` to start again.

For a complete test using the Compute CLI, [connect the local Hub](local-setup.md#4-orbyn-compute) before signup. That guide includes an authenticated job listing to check the private connection.

## Device status and recovery

Check both app and Engine revisions. The same email on staging and production belongs to separate accounts. Confirm the environment and browser profile before requesting another email.

```mermaid
flowchart TD
  A[Finish sign-in and required MFA] --> B[Read current device]
  B -->|Pending| C[Use supported email or peer confirmation]
  C --> B
  B -->|Enrolled| D[Allow actions within granted scope]
  B -->|Interrupted| E[Preserve work and retry]
  E --> B
  B -->|Revoked| F[Stop protected requests and sign in again]
  D -->|Encrypted data locked| G[Compare six digits and verify peer signatures]
  G --> H[Check keys and open a record in the requested zone]
```

Match the authenticated `GET /v1/devices/current` response to the active session and device before using `device.state`. After a timeout or a missing approval, read again before retrying the write. Ignore replies from a previous session.

Engines with [versioned device support](https://github.com/orbyn-dev/orbyn-engine/blob/main/crates/orbyn-contracts/src/devices.rs) include an optional `capabilities` object. Version 1 describes available actions. These fields grant no access.

| Field | Meaning |
| --- | --- |
| `email_code` | `approve` can enroll a pending device. `status_only` returns information. `unavailable` disables the option. |
| `email_link` | A review link can open the device in Account. Opening it never approves anything. |
| `signed_pairing` | The device can take part in signed comparison, including after enrollment. |

For missing, malformed or unknown versions, use the authenticated device state and keep unsupported actions locked. Older clients may need an update to pair enrolled devices. Never paste credentials, codes or raw responses into a support request.

| Symptom | What to do on clients with updated device checks |
| --- | --- |
| Account cannot confirm a saved session | Restore connectivity and choose **Retry**. The portal waits for verification. |
| Planner opens offline | A transport failure can leave local work available. Reconnect before relying on sync. Denied or malformed responses block startup. |
| Notes still asks for approval after sign-in | A browser needs a verified local grant. Resume comparison with a trusted peer. Keep the original profile and local edits. |
| Engineering is waiting after approval elsewhere | Reopen the local account view to refresh. Scheduled deletion pauses access. Missing keys can leave encrypted settings unavailable. |
| Compute shows account access but no data or workers | Check [peer pairing and worker policy](compute.md#connect-and-verify) separately. The dashboard grant is read-only. |

If the last key holder is lost, preserve device profiles and encrypted backups. Use only a recovery method already configured for the affected data. Email cannot reconstruct keys. Never clear storage or reset an identity to dismiss a prompt.

## Move to a hosted environment

| Decision | Operator action |
| --- | --- |
| Public API | Use a separate staging or production stack with its own database, secrets, origins and HTTPS endpoint. |
| Compute identity | Set the private listener and matching service token. Restrict access to the Hub. Do not publish port 8081. |
| Email delivery | Configure [Gmail SMTP](deployment.md#gmail-smtp) or another TLS SMTP provider. Verify a real test inbox before inviting users. |
| Maintenance | Back up the database and sign-in secret separately. Check the worker after changing mail settings. |

The hosted deployment script also requires Python 3.9 or newer on the operator host. Use the [Engine deployment guide](https://github.com/orbyn-dev/orbyn-engine/blob/main/docs/deployment.md) for the full stack and the [suite deployment order](deployment.md#end-to-end-server-setup-order) when adding other services.
