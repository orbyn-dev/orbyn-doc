#!/usr/bin/env python3
"""Prepare an explicitly selected Orbyn host. Never deploy or replace existing settings."""

import argparse
import base64
from contextlib import ExitStack
import getpass
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import socket
import stat
import subprocess
import sys
import tempfile
from urllib.parse import quote
import warnings

ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = ("engine", "compute", "account", "planner", "notes")
ENVIRONMENTS = ("staging", "production")


class SetupError(Exception):
    """Only messages constructed from trusted labels may be shown to the operator."""


class Parser(argparse.ArgumentParser):
    def error(self, message):
        # argparse normally repeats invalid input, which may contain credentials.
        raise SetupError("Invalid options. See --help. Never pass passwords as arguments.")


def choose(args, interactive):
    hostname = socket.gethostname()
    print(f"Server hostname: {hostname}")
    environment, confirmation = args.environment, args.confirm_host
    if environment is None and confirmation is None and interactive:
        environment = input("Is this PC the staging server or the production server? ")
        if environment not in ENVIRONMENTS:
            raise SetupError("Enter exactly staging or production.")
        expected = f"{environment} {hostname}"
        if input(f"Type {expected} to confirm: ") != expected:
            raise SetupError("Host and environment confirmation did not match.")
    elif environment not in ENVIRONMENTS or confirmation != hostname:
        raise SetupError("Ask the operator. Both --environment staging|production and "
                         "--confirm-host matching this hostname are required.")
    return environment, hostname


def private_read(path):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "r",
                   encoding="utf-8") as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or stat.S_IMODE(info.st_mode) != 0o600 or info.st_nlink != 1):
            raise SetupError("Use regular, owner-only mode 0600 files without links.")
        return stream.read()


def docker(*command, cwd=None):
    # Ignore persisted remote contexts as well as shell overrides. This is a local Linux host.
    env = {key: os.environ[key] for key in ("HOME", "PATH") if key in os.environ}
    return subprocess.run(
        ["docker", "--host", "unix:///var/run/docker.sock", *command],
        cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, check=True,
    ).stdout


def docker_state(*args):
    return docker(*args).decode("utf-8")


def check_fresh_host():
    """Stopped projects and detached database volumes also require recovery."""
    volumes = docker_state("volume", "ls", "--format",
                           '{{.Name}} {{.Label "com.docker.compose.project"}}')
    projects = json.loads(docker_state("compose", "ls", "--all", "--format", "json"))
    if not isinstance(projects, list) or any(
            not isinstance(p, dict) or not isinstance(p.get("Name"), str) or not p["Name"]
            for p in projects):
        raise SetupError("Could not verify Docker projects. No credentials generated.")
    names = [volumes, *(p["Name"] for p in projects)]
    if any(re.search(r"orbyn[-_](?:engine|compute)(?:[._\s-]|$)", name, re.I) for name in names):
        raise SetupError("Existing Engine or Compute Docker state. Restore matching backups.")


def compose(repo, env_file, *command):
    return docker("compose", "--env-file", str(env_file), "-f", "compose.staging.yaml",
                  *command, cwd=repo)


def auth_bytes(value, size):
    """Require canonical unpadded base64url. Engine verifies the OPAQUE structure."""
    if not isinstance(value, str) or len(value) != (size * 8 + 5) // 6:
        raise ValueError
    raw = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    if len(raw) != size or base64.urlsafe_b64encode(raw).rstrip(b"=").decode() != value:
        raise ValueError
    return raw


def unique_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError
    return fields


def auth_versions(ring, field, size, maximum):
    active, entries = ring.get("active"), ring.get(field)
    if (type(active) is not int or not 1 <= active <= maximum
            or not isinstance(entries, dict) or str(active) not in entries):
        raise ValueError
    versions = {}
    for label, value in entries.items():
        if not re.fullmatch(r"[1-9][0-9]{0,9}", label) or int(label) > maximum:
            raise ValueError
        raw = auth_bytes(value, size)
        if raw in versions:
            raise ValueError
        versions[raw] = int(label)
    return versions


def check_auth(value):
    try:
        # Single quotes protect literal JSON in Compose. Never interpolate or source a file.
        if "\n" in value or "\r" in value or "\\" in value:
            raise ValueError
        if len(value) >= 2 and value[0] == value[-1] == "'":
            value = value[1:-1]
        if not value.startswith("{"):
            auth_bytes(value, 128)
            return
        ring = json.loads(value, object_pairs_hook=unique_fields)
        if set(ring) - {"active", "setups", "support", "sealing"}:
            raise ValueError
        support = auth_bytes(ring.get("support"), 32)
        for raw, version in auth_versions(ring, "setups", 128, 2**31 - 1).items():
            # HKDF-Extract with no salt, matching Engine's legacy setup export.
            matches = hmac.compare_digest(hmac.digest(bytes(32), raw, "sha256"), support)
            if version > ring["active"] or (version == 1) != matches:
                raise ValueError
        sealing = ring.get("sealing")
        if sealing is not None:
            if (not isinstance(sealing, dict) or set(sealing) - {"active", "keys", "legacy"}
                    or type(sealing.get("legacy", False)) is not bool):
                raise ValueError
            # Older and newer read keys can coexist during a writer rollback.
            auth_versions(sealing, "keys", 32, 2**32 - 1)
    except (ValueError, RecursionError):
        raise SetupError("Invalid ORBYN_AUTH_SETUP. Verify the Engine revision or matching backup.") from None


def generate_auth(root, environment):
    repo = root / "orbyn-engine"
    example = repo / ".env.staging.example"
    project = ("-p", f"orbyn-engine-{environment}")
    compose(repo, example, *project, "build", "migrate")
    value = compose(repo, example, *project, "run", "--rm", "-T", "--no-deps",
                    "server", "auth-setup").decode("ascii").strip()
    return value


def validate_compose(repo, env_file):
    compose(repo, env_file, "config", "--quiet")


def public_settings(environment):
    suffix = "-staging" if environment == "staging" else ""

    def origin(app):
        return f"https://{app}{suffix}.orbyn.dev"

    settings = {app: {"COMPOSE_PROJECT_NAME": f"orbyn-{app}-{environment}",
                      "CLOUDFLARE_TUNNEL_TOKEN": ""} for app in PRODUCTS}
    origins = [origin(app) for app in ("account", "planner", "notes", "compute", "engineer")]
    origins.extend(["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"])
    settings["engine"].update(
        ORBYN_ENV=environment, ORBYN_SIGNUP="invite", ORBYN_MAIL="",
        ORBYN_INTERNAL_ADDR="0.0.0.0:8081", ORBYN_ACCOUNT_URL=origin("account"),
        ORBYN_COMPUTE_WEB_REDIRECT_URI=origin("compute") + "/",
        ORBYN_ALLOWED_ORIGINS=",".join(origins), ORBYN_KS_ALLOWED_ORIGINS=origin("account"),
    )
    settings["compute"].update(
        ORBYN_ENGINE_INTERNAL_URL="http://server:8081",
        ENGINE_INTERNAL_NETWORK=f"orbyn-engine-{environment}_internal",
        COMPUTE_ALLOWED_ORIGINS=origin("compute"),
    )
    for app in ("account", "planner", "notes"):
        settings[app]["VITE_ENGINE_URL"] = origin("api")
    settings["planner"]["VITE_ACCOUNT_URL"] = origin("account")
    return settings


def check_mailbox(address):
    # A single ASCII dot-atom and DNS name, safe on one literal Compose line.
    label = r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?"
    atom = r"[a-zA-Z0-9_+-]+"
    if (len(address) > 254 or len(address.partition("@")[0]) > 64
            or not re.fullmatch(rf"{atom}(?:\.{atom})*@{label}(?:\.{label})+", address)):
        raise SetupError("Provide a valid Gmail login or approved sender address.")


def check_sender(sender):
    named = re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 -]{0,63} <([^<>]+)>", sender)
    check_mailbox(named[1] if named else sender)


def gmail(config, user, sender, interactive):
    password_file = config / "gmail-app-password"
    missing = []
    if not user and not interactive:
        missing.append("--gmail-user (the Gmail login)")
    if not os.path.lexists(password_file) and not interactive:
        missing.append("the private ~/.config/orbyn-server/gmail-app-password file (0600)")
    if missing:
        raise SetupError("Provide " + " and ".join(missing) + ".")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        user = user or getpass.getpass("Gmail login: ")
        check_mailbox(user)
        if sender is None and interactive:
            sender = getpass.getpass("Approved From mailbox (blank uses Gmail login): ")
        sender = sender or user
        check_sender(sender)
        if os.path.lexists(password_file):
            password = private_read(password_file).removesuffix("\n")
        else:
            password = getpass.getpass("Gmail app password: ")
    password = password.replace(" ", "")
    if len(password) != 16 or not password.isascii() or not password.isprintable():
        raise SetupError("Provide the 16-character Google app password without line breaks.")
    credentials = quote(user, safe="") + ":" + quote(password, safe="")
    return sender, f"smtp://{credentials}@smtp.gmail.com:587?tls=required"


def check_existing(paths, expected):
    required = {
        "engine": ("POSTGRES_PASSWORD", "ORBYN_AUTH_SETUP", "ORBYN_INTERNAL_TOKEN",
                   "ORBYN_SMTP_URL", "ORBYN_MAIL_FROM"),
        "compute": ("POSTGRES_PASSWORD", "ORBYN_ENGINE_INTERNAL_TOKEN"),
    }
    errors = []
    actual = {}
    for app, path in paths.items():
        if not os.path.lexists(path):
            errors.append(f"{app}: missing configuration file")
            continue
        values = actual[app] = {}
        for line in private_read(path).splitlines():
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            key, sep, value = line.partition("=")
            if not sep or key in values:
                raise SetupError(f"Malformed or duplicate setting in {app}.")
            values[key] = value
        for key, value in expected[app].items():
            # Older installations and explicit opt-outs leave web delegation disabled.
            if key == "ORBYN_COMPUTE_WEB_REDIRECT_URI" and not values.get(key):
                continue
            if values.get(key) != value:
                errors.append(f"{app}: missing or mismatched {key}")
        for key in required.get(app, ()):
            if not values.get(key, "").strip():
                errors.append(f"{app}: missing {key}")
    if errors:
        raise SetupError("Existing files unchanged. " + ". ".join(errors))
    engine, hub = actual["engine"], actual["compute"]
    check_auth(engine["ORBYN_AUTH_SETUP"])
    if not re.fullmatch(r"smtp://[^:/?#@\s]+:[^:/?#@\s]+@smtp\.gmail\.com:587\?tls=required",
                        engine["ORBYN_SMTP_URL"]):
        raise SetupError("Check ORBYN_SMTP_URL. Expected Gmail with required STARTTLS.")
    if engine["ORBYN_INTERNAL_TOKEN"] != hub["ORBYN_ENGINE_INTERNAL_TOKEN"]:
        raise SetupError("ORBYN_INTERNAL_TOKEN and ORBYN_ENGINE_INTERNAL_TOKEN disagree.")
    if engine["POSTGRES_PASSWORD"] == hub["POSTGRES_PASSWORD"]:
        raise SetupError("Engine and Compute need independent POSTGRES_PASSWORD values.")
    for app, path in paths.items():
        validate_compose(ROOT / f"orbyn-{app}", path)


def publish(files, repos):
    """Validate private temporary files first. Hard links make each install exclusive."""
    staged = {}
    directories = {}
    with ExitStack() as stack:
        for path, text in files.items():
            # Never leave temporary credentials in a Git checkout or Docker build context.
            parent = ROOT if path.parent in repos.values() else path.parent
            if parent not in directories:
                directories[parent] = Path(stack.enter_context(
                    tempfile.TemporaryDirectory(prefix=".orbyn-setup-", dir=parent)))
            if path.parent.stat().st_dev != parent.stat().st_dev:
                raise SetupError("Keep sibling repositories on one filesystem for exclusive setup.")
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=directories[parent],
                                             delete=False) as stream:
                staged[path] = Path(stream.name)
                stream.write(text)
                stream.flush()
                os.fsync(stream.fileno())
            if path in repos:
                validate_compose(repos[path], staged[path])
        published = []
        try:
            for path, temporary in staged.items():
                os.link(temporary, path)
                published.append(path)
                # Persist directory entries in order, including the final initialized marker.
                descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
                try:
                    os.fsync(descriptor)
                finally:
                    os.close(descriptor)
        except BaseException:
            for path in reversed(published):
                if path.exists() and path.samefile(staged[path]):
                    path.unlink()
            raise


def setup(args):
    interactive = sys.stdin.isatty() and sys.stdout.isatty()
    environment, hostname = choose(args, interactive)
    config = Path.home() / ".config" / "orbyn-server"
    if config.is_symlink() or config.parent.is_symlink() or any(
            (p / ".git").exists() for p in (config, *config.parents)):
        raise SetupError("Use a private configuration directory outside Git.")
    if config.exists():
        info = config.stat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
            raise SetupError("Use a private, owner-controlled ~/.config/orbyn-server directory.")
    markers = {config / "environment": environment + "\n", config / "hostname": hostname + "\n"}
    known = any(os.path.lexists(path) for path in markers)
    if known:
        if any(not os.path.lexists(path) or private_read(path) != text
               for path, text in markers.items()):
            raise SetupError("Saved host or environment mismatch. Check this PC and its backups.")
    repos = {app: ROOT / f"orbyn-{app}" for app in PRODUCTS}
    paths = {app: repo / ".env.staging" for app, repo in repos.items()}
    paths["planner"] = config / "planner.env"
    existing = any(os.path.lexists(path) for path in paths.values())
    initialized = config / "initialized"
    installed = os.path.lexists(initialized)
    if installed and (not known or private_read(initialized) != markers[config / "environment"]):
        raise SetupError("Installation marker mismatch. Recover the matching host configuration.")
    if existing and not installed:
        raise SetupError("Existing settings but no installation marker. Recover the original files.")
    if installed and not existing:
        raise SetupError("Initialized host has lost its settings. Restore matching backups.")
    files = {} if known else markers.copy()
    validation = {}
    if not args.select_only:
        if any((parent / ".git").exists() for parent in (ROOT, *ROOT.parents)):
            raise SetupError("Keep the shared parent directory outside Git.")
        for app, repo in repos.items():
            if repo.is_symlink() or not (repo / "compose.staging.yaml").is_file():
                raise SetupError(f"Missing or unsafe sibling checkout: orbyn-{app}.")
        if not (repos["engine"] / ".env.staging.example").is_file():
            raise SetupError("Missing Engine .env.staging.example.")
        settings = public_settings(environment)
        if existing:
            check_existing(paths, settings)
            print("Existing configuration verified. No files changed.")
            return
        check_fresh_host()
        sender, url = gmail(config, args.gmail_user, args.mail_from, interactive)
        print("Building Engine and generating the server authentication setup.", flush=True)
        auth = generate_auth(ROOT, environment)
        check_auth(auth)
        if auth.startswith("{"):
            auth = f"'{auth}'"
        token = secrets.token_hex(32)
        settings["engine"].update(POSTGRES_PASSWORD=secrets.token_hex(24), ORBYN_AUTH_SETUP=auth,
                                  ORBYN_INTERNAL_TOKEN=token, ORBYN_MAIL_FROM=sender, ORBYN_SMTP_URL=url)
        settings["compute"].update(POSTGRES_PASSWORD=secrets.token_hex(24),
                                   ORBYN_ENGINE_INTERNAL_TOKEN=token)
        for app, path in paths.items():
            files[path] = "".join(f"{key}={value}\n" for key, value in settings[app].items())
            validation[path] = repos[app]
        files[initialized] = environment + "\n"
    config.mkdir(mode=0o700, parents=True, exist_ok=True)
    publish(files, validation)
    print(f"Confirmed {environment} on {hostname}.")
    if not args.select_only:
        print("Created private configuration for Engine, Compute, Account, Planner and Notes.")


def main(argv=None):
    parser = Parser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--select-only", action="store_true", help="Confirm this PC before setup")
    parser.add_argument("--environment", choices=ENVIRONMENTS, help="Explicit human selection")
    parser.add_argument("--confirm-host", help="Exact hostname confirmed by the operator")
    parser.add_argument("--gmail-user", help="Gmail login, never a password")
    parser.add_argument("--mail-from", help="Approved sender mailbox, defaults to the Gmail login")
    try:
        setup(parser.parse_args(argv))
        return 0
    except SetupError as error:
        print(str(error), file=sys.stderr)
    except (EOFError, KeyboardInterrupt):
        print("Setup cancelled.", file=sys.stderr)
    except Exception:
        print("Setup failed. Check file permissions, Docker and Compose inputs privately.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
