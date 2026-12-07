# Design and Skills Workflow

UI specifications and agent engineering workflows are maintained in dedicated repositories shared across the Orbyn suite.

## Design source (`orbyn-designs`)

> **Orbyn products only:** `orbyn-designs` and `designs.orbyn.dev` are maintained for engineers and contributors working on Orbyn products only — not for third-party or unrelated products. The Orbyn name, logos, and design assets are for Orbyn products only.

Repository: [`orbyn-dev/orbyn-designs`](https://github.com/orbyn-dev/orbyn-designs) (public)

### Structure

| Path | Contents |
| --- | --- |
| `artifacts/` | Single-file HTML frame catalogs (16 pages, including `engineer-designs.html`, `engineer-designs-2.html`, `crew-designs.html`, `account-designs.html`, `planner-designs.html`, `notes-designs.html`, `components.html`) |
| `kit/` | Python generators and patchers (`kit.py`, `fix_chrome.py`, `site.py`, `account.py`, `build_eng.py`, etc.) that produce `artifacts/` HTML files |
| `briefs/` | Scoped implementation briefs, including the shared [`briefs/orbyn-house-rules.md`](https://github.com/orbyn-dev/orbyn-designs/blob/main/briefs/orbyn-house-rules.md) house-style contract and `briefs/engineering-design-match/BRIEF.md` |
| `previews/` | Iframe previews used by the `orbyn.dev` Designs page |
| `tools/pr-preview/` | Playwright screenshot renderer (`render.mjs`) and PR comment generator |

### Themes and visual review

- Shared house-style rules (Light/Dark/Dim surface tokens, three-colour discipline, `224px` sidebar rail, `44px` top bar, Geist + JetBrains Mono typography, and concise empty-state copy) are locked in [`briefs/orbyn-house-rules.md`](https://github.com/orbyn-dev/orbyn-designs/blob/main/briefs/orbyn-house-rules.md).
- Every frame supports three themes: **Light**, **Dark**, and **Dim**.
- On pull requests that modify `artifacts/` or `previews/`, `.github/workflows/design-preview.yml` runs `tools/pr-preview/render.mjs` with Chromium at `1280px` width and posts a **Design preview** comment showing before/after screenshots in Light, Dark, and Dim.

### Matching designs in app repositories

1. Pull `orbyn-designs` and read `artifacts/` directly on `main` (do not use stale copies).
2. Read the corresponding brief in `briefs/` and note the exact frame IDs and artifact version.
3. Build and test the app UI against those frame IDs and themes, and cite the artifact version and frame IDs in the app pull request.
4. Do not invent new screens, missing states, or layout changes directly in app code: open and merge a design PR in `orbyn-designs` first.

## Agent skills library (`orbyn-fullstack-skills`)

Repository: [`orbyn-dev/orbyn-fullstack-skills`](https://github.com/orbyn-dev/orbyn-fullstack-skills) (`MIT`)

### Contents and harness support

- Contains 50 portable engineering, UI/UX design, security, workflow, and CI skills under `skills/`.
- Provides cross-harness entry instructions (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, and related files) for Codex, Claude Code, Gemini, Cursor, and other coding agents.

### Usage in Orbyn repositories

- `orbyn-engineering` pins and bundles a snapshot of the skills library (`scripts/library.lock`) and configures it automatically for local threads.
- During implementation and pre-PR review, agents follow the project's `AGENTS.md` and relevant `skills/` workflows (design matching, language best practices, architecture rules, and test/CI verification) rather than ad-hoc conventions.
