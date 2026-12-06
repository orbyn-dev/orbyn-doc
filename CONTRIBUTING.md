# Contributing

Keep this repository accurate, concise, and safe to publish.

## Documentation standards

- **Verify every claim:** Confirm every repository URL, crate name, CLI script, environment variable, port, stack version, status, and license against the target repository before editing.
- **No unreleased or invented details:** Mark planned or unbuilt capabilities explicitly and match the release status stated by the owning repository.
- **Relative and public links only:** Use relative links (`docs/...`) inside `orbyn-doc` and `https://github.com/orbyn-dev/...` URLs when linking to other Orbyn repositories.
- **No machine-specific paths or secrets:** Never commit local filesystem paths, personal usernames, internal/private IP addresses, tokens, keys, or real account credentials.
- **Concise technical prose:** Lead with concrete facts, commands, and tables; omit marketing filler.

## Checks before committing

Run these checks from the repository root before opening a pull request:

1. Check that no local machine paths, personal usernames, private IPs, or secret-like strings appear in tracked files (for example with `rg` / `git grep` for home-directory prefixes, Tailscale CIDR addresses, key headers, or token prefixes).
2. Verify all relative Markdown links in `README.md`, `CONTRIBUTING.md`, and `docs/*.md` point to existing files.
3. Inspect `git diff` to confirm minimal, scoped changes and clean commit messages without automated attribution trailers.

## License

Contributions to `orbyn-doc` are dual-licensed under `MIT OR Apache-2.0`. See [LICENSE](LICENSE).
