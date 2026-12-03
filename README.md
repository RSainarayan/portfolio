# Sainarayan Rajasekaran — Portfolio

A recruiter-facing portfolio for a technical lead who builds multi-agent AI
workflows (LangGraph, RAG, MCP) and the Java, TypeScript and Python services
behind them. It is a static site built with Next.js 15 (App Router, static
export), TypeScript and Tailwind CSS v4, with a dark/light theme, a ⌘K quick
menu and a split desktop layout that collapses to a single column on mobile.

**Live site:** https://rsainarayan.github.io/portfolio

## Local development

```bash
npm ci
npm run dev        # http://localhost:3000
```

## Checks

```bash
npm run lint       # ESLint
npm test           # Vitest unit/content tests
npm run build      # static export to out/
npm run check:out  # scans out/ for content that must never ship
npm run e2e        # Playwright (builds with PAGES_BASE_PATH=/portfolio and serves it)
```

The site is served from the `/portfolio` sub-path on GitHub Pages. The base path
comes only from the `PAGES_BASE_PATH` environment variable; when unset, the
site builds for `/`.

## Where content lives

All copy is in typed modules under `src/data/*.ts` (`profile`, `experience`,
`projects`, `skills`, `education`, `aiWork`). This is the only place to edit
content; components just render it. `src/data/content.test.ts` guards it.

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` runs lint, unit tests, Playwright e2e, the
static build and `check:out` on every pull request, on pushes to `main` and on
manual runs. Only pushes to `main` (and manual runs from `main`) deploy the
`out/` folder to GitHub Pages; pull requests are checked but never deployed.

One-time setup: repository **Settings → Pages → Source: GitHub Actions**.

### Privacy blocklist

Private strings that must never appear on the site (such as contact details
that are deliberately not published) are not stored in this public repository.
The unit tests and `npm run check:out` load them at run time from:

- the environment variable `PRIVACY_BLOCKLIST`: regular-expression sources
  separated by newlines or `||`; or, if that is unset,
- a local, git-ignored `.privacy-blocklist` file: one regular expression per
  line (blank lines and lines starting with `#` are ignored). This file is
  ignored when `CI=true`, so CI relies on the secret alone.

Separate patterns with newlines or `||` (in the secret) and one per line (in the
file). Patterns are matched case-insensitively; an invalid pattern fails with
"Invalid privacy blocklist pattern #N" and never prints the pattern itself. CI needs a repository secret named
`PRIVACY_BLOCKLIST` (**Settings → Secrets and variables → Actions**) in the
format above; without it `check:out` fails in CI, and locally the guards print
a warning or report the privacy test as skipped. Never commit
`.privacy-blocklist`.

The earlier Vercel instructions no longer apply; there is no Vercel project
and no server-side runtime.

## Continuing the work

The AI chat (phase 2) is planned in `docs/superpowers/`. Progress and the next
task are in [HANDOFF.md](HANDOFF.md). Agents and the owner working without
Claude should start with [GEMINI.md](GEMINI.md), which lists the project rules.

Grounding evals (`chat-worker/evals/`): live result pending (owner-gated, needs API keys; see HANDOFF.md). The
offline `--dry` mode runs in the chat-worker tests but does NOT test grounding or injection resistance: its mock
answers from each case's own expectations, so it only checks the harness, the checker and retrieval recall.
A green CI is not a grounding pass; only the live run is.

## How it was built

The site was built in a multi-agent workflow using Claude Code: an agent per
task (layout, content, accessibility and tests, deploy) worked from written
briefs and a shared set of constraints, with each change checked by lint, unit
tests and e2e runs. That describes the build process only — the published site
is plain static HTML, CSS and JavaScript and runs no AI.

### Automatic agent runners

`scripts/agent-runner.sh --dry` shows the next task from HANDOFF.md and the
commands it would run. `scripts/agent-runner.sh` runs one task with Claude Code,
falling back to Gemini CLI on `ai-chat-gemini` when Claude hits a usage limit.
The "Agent runner" GitHub workflow is manual (workflow_dispatch) and pushes only
the agent branches, never `main`. Details in [HANDOFF.md](HANDOFF.md).
