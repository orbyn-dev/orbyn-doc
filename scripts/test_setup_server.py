"""Exercise the interactive setup with disposable homes and no external commands."""

import base64
import contextlib
import hmac
import json
import importlib.util
import io
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location("setup_server", Path(__file__).with_name("setup-server.py"))
setup = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = setup
with patch.object(sys, "dont_write_bytecode", True):
    SPEC.loader.exec_module(setup)

GENERATE_AUTH = setup.generate_auth
PRODUCTS = ("engine", "compute", "account", "planner", "notes")
ADDRESS = "fixture@example.com"
PASSWORD = "abcdefghijklmnop"
AUTH = "A" * 171


def encoded(byte, size):
    return base64.urlsafe_b64encode(bytes([byte]) * size).rstrip(b"=").decode()


def auth_ring():
    support = hmac.digest(bytes(32), bytes(128), "sha256")
    return {"active": 2, "setups": {"1": AUTH, "2": encoded(2, 128)},
            "support": base64.urlsafe_b64encode(support).rstrip(b"=").decode()}


def read_env(path):
    return dict(line.split("=", 1) for line in path.read_text().splitlines()
                if line and not line.startswith("#"))


class ServerSetup(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        base = Path(temporary.name)
        self.home = base / "home"
        self.home.mkdir()
        self.config = self.home / ".config/orbyn-server"
        self.root = base / "repos"
        self.paths = {}
        for product in PRODUCTS:
            repo = self.root / f"orbyn-{product}"
            repo.mkdir(parents=True)
            (repo / ".git").mkdir()
            (repo / "compose.staging.yaml").write_text("services: {}\n")
            self.paths[product] = repo / ".env.staging"
        self.paths["planner"] = self.config / "planner.env"
        (self.root / "orbyn-engine/.env.staging.example").touch()
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.dict(os.environ, {"HOME": str(self.home)}, clear=True))
        stack.enter_context(patch.object(setup, "ROOT", self.root))
        self.docker = stack.enter_context(patch.object(setup, "docker_state", side_effect=self.docker_state))
        self.auth = stack.enter_context(patch.object(setup, "generate_auth", return_value=AUTH))
        self.validate = stack.enter_context(patch.object(setup, "validate_compose", return_value=None))
        self.process = stack.enter_context(patch("subprocess.Popen", side_effect=AssertionError("unexpected process")))

    @staticmethod
    def docker_state(*args):
        if args[:2] == ("volume", "ls"):
            return ""
        if args[:2] == ("compose", "ls"):
            return "[]"
        raise AssertionError("unexpected Docker query")

    def run_setup(self, environment="staging", host="testpc", *, answers=None, tty=True,
                  select_only=False, password=PASSWORD, sender="", success=True, argv=None):
        if answers is None:
            answers = [environment, f"{environment} {host}"]
        output = io.StringIO()
        with contextlib.ExitStack() as stack:
            stack.enter_context(contextlib.redirect_stdout(output))
            stack.enter_context(contextlib.redirect_stderr(output))
            stack.enter_context(patch.object(sys.stdin, "isatty", return_value=tty))
            stack.enter_context(patch.object(output, "isatty", return_value=tty))
            stack.enter_context(patch("socket.gethostname", return_value=host))
            stack.enter_context(patch("builtins.input", side_effect=answers))
            prompts = stack.enter_context(patch("getpass.getpass", side_effect=[ADDRESS, sender, password]))
            if argv is None:
                argv = ["--select-only"] if select_only else []
            status = setup.main(argv)
        self.process.assert_not_called()
        for secret in (ADDRESS, "fixture%40example.com", PASSWORD, AUTH, password):
            self.assertNotIn(secret, output.getvalue())
        self.assertEqual(status == 0, success, output.getvalue())
        return prompts, output.getvalue()

    def assert_no_settings(self):
        for path in self.paths.values():
            self.assertFalse(path.exists(), path.name)

    def test_choice_and_host_confirmation_are_mandatory(self):
        for answers, tty in [
            (["staging", "staging testpc"], False),
            ([""], True),
            (["unknown"], True),
            (["production", "production other-host"], True),
            (["staging", "production testpc"], True),
        ]:
            with self.subTest(answers=answers, tty=tty):
                prompts, _ = self.run_setup(answers=answers, tty=tty, success=False)
                prompts.assert_not_called()
                self.auth.assert_not_called()
                self.assert_no_settings()
                self.assertFalse((self.config / "environment").exists())

    def test_select_only_locks_environment_and_host_before_setup(self):
        prompts, _ = self.run_setup(select_only=True)
        prompts.assert_not_called()
        self.auth.assert_not_called()
        self.assert_no_settings()
        self.assertEqual((self.config / "environment").read_text(), "staging\n")
        self.assertEqual((self.config / "hostname").read_text(), "testpc\n")
        for environment, host in [("production", "testpc"), ("staging", "other-host")]:
            prompts, _ = self.run_setup(environment, host, success=False)
            prompts.assert_not_called()
            self.auth.assert_not_called()
            self.assert_no_settings()
        self.run_setup()

    def check_environment(self, environment, host, suffix):
        _, output = self.run_setup(environment, host, password="abcd efgh ijkl mnop")
        self.assertEqual((self.config / "environment").read_text().strip(), environment)
        self.assertEqual((self.config / "hostname").read_text().strip(), host)
        settings = {name: read_env(path) for name, path in self.paths.items()}
        self.assertEqual(self.validate.call_count, len(PRODUCTS))
        self.assertEqual({call.args[0].name for call in self.validate.call_args_list},
                         {f"orbyn-{product}" for product in PRODUCTS})
        for product, path in self.paths.items():
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(settings[product]["COMPOSE_PROJECT_NAME"], f"orbyn-{product}-{environment}")
            self.assertEqual(settings[product]["CLOUDFLARE_TUNNEL_TOKEN"], "")
            if environment == "production":
                self.assertNotIn("-staging.orbyn.dev", path.read_text())
        engine, compute = settings["engine"], settings["compute"]
        self.assertEqual(engine["ORBYN_ENV"], environment)
        self.assertEqual(engine["ORBYN_AUTH_SETUP"], AUTH)
        self.assertEqual(engine["ORBYN_MAIL"], "")
        self.assertEqual(engine["ORBYN_MAIL_FROM"], ADDRESS)
        self.assertEqual(engine["ORBYN_SMTP_URL"],
                         f"smtp://fixture%40example.com:{PASSWORD}@smtp.gmail.com:587?tls=required")
        account = f"https://account{suffix}.orbyn.dev"
        self.assertEqual(engine["ORBYN_ACCOUNT_URL"], account)
        self.assertEqual(engine["ORBYN_COMPUTE_WEB_REDIRECT_URI"],
                         f"https://compute{suffix}.orbyn.dev/")
        self.assertEqual(settings["planner"]["VITE_ACCOUNT_URL"], account)
        self.assertEqual(compute["ORBYN_ENGINE_INTERNAL_URL"], "http://server:8081")
        self.assertEqual(compute["ENGINE_INTERNAL_NETWORK"], f"orbyn-engine-{environment}_internal")
        self.assertEqual(compute["COMPUTE_ALLOWED_ORIGINS"], f"https://compute{suffix}.orbyn.dev")
        self.assertEqual(engine["ORBYN_INTERNAL_TOKEN"], compute["ORBYN_ENGINE_INTERNAL_TOKEN"])
        self.assertNotEqual(engine["POSTGRES_PASSWORD"], compute["POSTGRES_PASSWORD"])
        for product in ("account", "planner", "notes"):
            self.assertEqual(settings[product]["VITE_ENGINE_URL"], f"https://api{suffix}.orbyn.dev")
            self.assertIn(f"https://{product}{suffix}.orbyn.dev", engine["ORBYN_ALLOWED_ORIGINS"].split(","))
        for secret in (engine["POSTGRES_PASSWORD"], compute["POSTGRES_PASSWORD"],
                       engine["ORBYN_INTERNAL_TOKEN"], PASSWORD, AUTH):
            self.assertTrue(secret)
            self.assertNotIn(secret, output)
            for product in ("account", "planner", "notes"):
                self.assertNotIn(secret, self.paths[product].read_text())

    def test_chat_selection_requires_both_explicit_answers(self):
        for args in [
            ["--environment", "staging"],
            ["--confirm-host", "testpc"],
            ["--environment", "production", "--confirm-host", "other-host"],
        ]:
            with self.subTest(args=args):
                self.run_setup(tty=False, argv=["--select-only", *args], success=False)
                self.assertFalse((self.config / "environment").exists())
        args = ["--environment", "production", "--confirm-host", "testpc"]
        self.run_setup(tty=False, argv=["--select-only", *args])
        self.assertEqual((self.config / "environment").read_text().strip(), "production")
        self.run_setup(tty=False, argv=["--select-only"], success=False)
        self.auth.assert_not_called()
        self.assert_no_settings()

    def test_chat_setup_requires_private_password_file(self):
        args = ["--environment", "staging", "--confirm-host", "testpc"]
        self.run_setup(tty=False, argv=args, success=False)
        args += ["--gmail-user", ADDRESS]
        self.run_setup(tty=False, argv=args, success=False)
        self.config.mkdir(mode=0o700, parents=True, exist_ok=True)
        secret = self.config / "gmail-app-password"
        secret.write_text(PASSWORD + "\n")
        secret.chmod(0o644)
        self.run_setup(tty=False, argv=args, success=False)
        self.assert_no_settings()
        self.auth.assert_not_called()
        secret.chmod(0o600)
        prompts, _ = self.run_setup(tty=False, argv=args)
        prompts.assert_not_called()
        self.assertEqual(read_env(self.paths["engine"])["ORBYN_MAIL_FROM"], ADDRESS)

    def test_interactive_alias_survives_a_retry(self):
        sender = "Orbyn <noreply@orbyn.dev>"
        prompts, output = self.run_setup(sender=sender)
        self.assertIn("From mailbox", prompts.call_args_list[1].args[0])
        self.assertNotIn(sender, output)
        engine = self.paths["engine"]
        original = engine.read_bytes()
        settings = read_env(engine)
        self.assertEqual(settings["ORBYN_MAIL_FROM"], sender)
        self.assertIn("fixture%40example.com:", settings["ORBYN_SMTP_URL"])
        self.run_setup(argv=["--mail-from", "other@example.com"])
        self.assertEqual(engine.read_bytes(), original)

    def test_chat_alias_is_separate_from_authentication(self):
        self.config.mkdir(mode=0o700, parents=True)
        secret = self.config / "gmail-app-password"
        secret.write_text(PASSWORD)
        secret.chmod(0o600)
        sender = "Orbyn <noreply@orbyn.dev>"
        args = ["--environment", "staging", "--confirm-host", "testpc",
                "--gmail-user", "relay@example.com", "--mail-from", sender]
        prompts, output = self.run_setup(tty=False, argv=args)
        prompts.assert_not_called()
        self.assertNotIn(sender, output)
        settings = read_env(self.paths["engine"])
        self.assertIn("relay%40example.com:", settings["ORBYN_SMTP_URL"])
        self.assertEqual(settings["ORBYN_MAIL_FROM"], sender)

    def test_sender_refuses_extra_headers_multiple_mailboxes_and_expansion(self):
        for sender in ["a@example.com\r\nBcc: b@example.com", "x\nORBYN_MAIL=log",
                       "a@example.com,b@example.com", "Orbyn <a@bad..com>",
                       "a@-example.com", "a..b@example.com", "$EXTRA <a@example.com>"]:
            with self.subTest(sender=sender):
                _, output = self.run_setup(sender=sender, success=False)
                self.assertNotIn(sender, output)
                self.auth.assert_not_called()
                self.assert_no_settings()

    def test_staging_host(self):
        self.check_environment("staging", "staging-host", "-staging")

    def test_production_host(self):
        self.check_environment("production", "production-host", "")

    def test_existing_dashboard_opt_out_is_preserved_and_wrong_callbacks_are_refused(self):
        self.run_setup()
        self.auth.reset_mock()
        engine = self.paths["engine"]
        key = "ORBYN_COMPUTE_WEB_REDIRECT_URI"
        setting = f"{key}=https://compute-staging.orbyn.dev/\n"
        original = engine.read_text()
        self.assertIn(setting, original)
        for replacement, valid in [
            ("", True),
            (f"{key}=\n", True),
            (f"{key}=https://compute.orbyn.dev/\n", False),
            (f"{key}=https://compute-staging.orbyn.dev\n", False),
            (f"{key}=https://compute-staging.orbyn.dev/return\n", False),
        ]:
            with self.subTest(replacement=replacement):
                saved = original.replace(setting, replacement)
                engine.write_text(saved)
                prompts, output = self.run_setup(success=valid)
                prompts.assert_not_called()
                self.auth.assert_not_called()
                self.assertEqual(engine.read_text(), saved)
                if not valid:
                    self.assertIn(key, output)

    def test_existing_setup_is_preserved_and_mismatch_is_refused(self):
        self.run_setup()
        original = {path: path.read_bytes() for path in self.paths.values()}
        self.auth.reset_mock()
        prompts, _ = self.run_setup()
        prompts.assert_not_called()
        self.auth.assert_not_called()
        self.assertEqual({p: p.read_bytes() for p in original}, original)
        engine = self.paths["engine"]
        engine.write_text(engine.read_text().replace("ORBYN_ENV=staging", "ORBYN_ENV=production"))
        before = engine.read_bytes()
        self.run_setup(success=False)
        self.assertEqual(engine.read_bytes(), before)
        self.auth.assert_not_called()

    def test_invalid_saved_auth_or_smtp_stops_without_replacing_credentials(self):
        self.run_setup()
        self.auth.reset_mock()
        engine = self.paths["engine"]
        original = engine.read_text()
        for old, new in [(AUTH, "invalid"), ("tls=required", "tls=none"),
                         ("smtp.gmail.com", "unapproved.example.com")]:
            with self.subTest(replacement=new):
                invalid = original.replace(old, new)
                engine.write_text(invalid)
                self.run_setup(success=False)
                self.assertEqual(engine.read_text(), invalid)
                self.auth.assert_not_called()

    def test_versioned_auth_is_verified_without_rewriting_it(self):
        self.run_setup()
        self.auth.reset_mock()
        path = self.paths["engine"]
        original = path.read_text()
        ring = auth_ring()
        for config in [ring, {**ring, "sealing": {"active": 2, "keys": {"2": encoded(3, 32)},
                                                "legacy": True}},
                       {**ring, "setups": {"2": encoded(2, 128)}}]:
            text = original.replace(AUTH, "'" + json.dumps(config) + "'")
            path.write_text(text)
            self.run_setup()
            self.assertEqual(path.read_text(), text)
        self.auth.assert_not_called()

    def test_invalid_rings_are_redacted_and_preserved(self):
        self.run_setup()
        self.auth.reset_mock()
        path = self.paths["engine"]
        original = path.read_text()
        ring = auth_ring()
        seal = {"active": 1, "keys": {"1": encoded(3, 32)}}
        malformed = [{"active": True}, {"active": 1}, {"active": 3}, {"support": encoded(3, 32)},
                     {"setups": {"1": AUTH, "2": AUTH}}, {"setups": {"02": encoded(2, 128)}},
                     {"unknown": 1}, {"sealing": []}, {"sealing": {**seal, "legacy": 1}},
                     {"sealing": {**seal, "active": 2}}, {"sealing": {**seal, "keys": {"1": AUTH}}},
                     {"sealing": {**seal, "keys": {"1": encoded(3, 32), "2": encoded(3, 32)}}}]
        invalid = [json.dumps({**ring, **changes}) for changes in malformed]
        invalid.extend([json.dumps(ring).replace("{", '{"active": 2,', 1), "'{}",
                        AUTH[:-1] + "B", "${ORBYN_AUTH_SETUP}", "{}", "'{}' # extra"])
        for item in invalid:
            text = original.replace(AUTH, item)
            path.write_text(text)
            _, output = self.run_setup(success=False)
            self.assertIn("Invalid ORBYN_AUTH_SETUP", output)
            self.assertNotIn(ring["support"], output)
            self.assertEqual(path.read_text(), text)
        self.auth.assert_not_called()

    def test_initialized_host_cannot_regenerate_missing_settings(self):
        self.run_setup()
        marker = self.config / "initialized"
        self.assertEqual(marker.read_text(), "staging\n")
        for path in self.paths.values():
            path.unlink()
        self.auth.reset_mock()
        prompts, _ = self.run_setup(success=False)
        self.auth.assert_not_called()
        prompts.assert_not_called()
        self.assert_no_settings()
        self.assertEqual(marker.read_text(), "staging\n")

    def test_missing_initialization_marker_keeps_all_existing_files(self):
        self.run_setup()
        original = {path: path.read_bytes() for path in self.paths.values()}
        (self.config / "initialized").unlink()
        self.auth.reset_mock()
        self.run_setup(success=False)
        self.auth.assert_not_called()
        self.assertEqual({path: path.read_bytes() for path in original}, original)

    def test_existing_or_unverifiable_docker_state_blocks_generation(self):
        for volumes, projects in [
            ("orbyn-engine-staging_postgres orbyn-engine-staging", "[]"),
            ("orbyn_compute_production_postgres ", "[]"),
            ("custom_name orbyn-compute-production", "[]"),
            ("", '[{"Name":"orbyn-engine-production","Status":"exited(1)"}]'),
            ("", "unreadable"),
            ("", "null"),
        ]:
            with self.subTest(volumes=volumes, projects=projects):
                self.docker.reset_mock()
                self.docker.side_effect = lambda *args: volumes if args[0] == "volume" else projects
                self.run_setup(success=False)
                self.docker.assert_called()
                self.auth.assert_not_called()
                self.assert_no_settings()
        self.docker.side_effect = OSError("Docker unavailable")
        self.run_setup(success=False)
        self.auth.assert_not_called()
        self.assert_no_settings()

    def test_private_staging_files_stay_outside_git_and_are_removed(self):
        temporary = []

        def inspect(repo, path):
            self.assertTrue((repo / ".git").is_dir())
            self.assertTrue(path.is_file())
            self.assertFalse(any((parent / ".git").exists() for parent in path.parents))
            self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            temporary.append(path)

        self.validate.side_effect = inspect
        self.run_setup()
        self.assertEqual(len(temporary), len(PRODUCTS))
        for path in temporary:
            self.assertFalse(path.exists())
            self.assertFalse(path.parent.exists())

    def test_partial_setup_is_never_overwritten(self):
        existing = self.paths["compute"]
        existing.write_text("KEEP=this\n")
        self.run_setup(success=False)
        self.assertEqual(existing.read_text(), "KEEP=this\n")
        self.auth.assert_not_called()
        self.assertFalse(self.paths["engine"].exists())

    def test_invalid_auth_output_stops_before_publication(self):
        self.auth.side_effect = GENERATE_AUTH
        with patch.object(setup, "compose", side_effect=[b"", b"unexpected " + AUTH.encode()]) as compose:
            self.run_setup(success=False)
            self.assertEqual(compose.call_count, 2)
        self.validate.assert_not_called()
        self.assert_no_settings()

    def test_concurrent_writer_keeps_its_file_and_setup_rolls_back(self):
        link = os.link
        conflict = self.paths["compute"]

        def competing_link(source, target):
            if target == conflict:
                conflict.write_text("OTHER=kept\n")
            link(source, target)

        with patch("os.link", side_effect=competing_link):
            self.run_setup(success=False)
        self.assertEqual(conflict.read_text(), "OTHER=kept\n")
        for path in self.paths.values():
            if path != conflict:
                self.assertFalse(path.exists())
        self.assertFalse((self.config / "environment").exists())
        self.assertFalse((self.config / "hostname").exists())

    def test_compose_failure_does_not_expose_secrets_or_publish_settings(self):
        self.validate.side_effect = RuntimeError(f"{ADDRESS} {PASSWORD} {AUTH}")
        self.run_setup(success=False)
        self.validate.assert_called()
        self.assert_no_settings()


if __name__ == "__main__":
    unittest.main()
