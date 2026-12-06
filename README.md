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

## How the AI chat works

The chat box can answer free-text questions with an AI model. It is on in a build only when
`NEXT_PUBLIC_CHAT_URL` is set (an empty value counts as unset); otherwise free text uses the
scripted answers. The code is in [`chat-worker/`](chat-worker/) (a Cloudflare Worker with its own
package, tests and CI job) and the browser client in `src/lib/chatClient.ts`.

- **Retrieval.** The worker builds a corpus from the CV data on the site (plus the owner-approved
  GitHub project cards and commit totals), ranks passages with BM25 and, when the optional Workers AI and
  Vectorize bindings exist, with vector search, merges the two lists with reciprocal rank fusion (RRF), and always
  includes the core passage. Without the bindings it is keyword-only.
- **Tools.** Up to two model calls per question (a follow-up call runs only after a reply that contained tools but no text): the answer text streams first, then the model may call
  `cite_facts`, `open_section`, `show_project` and `show_contact`. These are UI actions run in the
  browser; cited fact ids that do not exist are dropped, and the trace panel labels them "Facts the model cited".
- **Fallback order.** Claude Haiku 5.5 (`claude-haiku-5-5`) first, then Gemini (`gemini-3.5-flash-lite`) on
  rate-limit, billing, server or timeout errors, then the scripted answer, marked "Scripted answer (AI unavailable)".
- **Limits.** Question at most 200 characters; history at most 6 exchanges (each question at most 200 and each
  answer at most 1200 characters); `max_tokens` 800; first-token timeout 8 s; about 10 questions per IP per
  10 minutes and about 50 per day; about 300 per day overall; CORS only for `https://rsainarayan.github.io`
  (`http://localhost:3000` only when `ALLOW_LOCALHOST=1`); kill switch `CHAT_ENABLED`; primary model
  chosen by `CHAT_PRIMARY` (`claude` or `gemini`).
- **Fit check.** In an AI build, a visitor can attach a job description (`.pdf` with a text layer, `.docx`, `.txt`
  or `.md`, up to 5 MB) or paste its text. The text is extracted in the browser (pdf.js and mammoth, with the pdf.js
  worker served from the site's own static assets) and whitespace-collapsed. Up to the first 12,000 characters of it are
  sent to the worker with the question, and the visitor is told when the rest was left out. With no question typed,
  the question is "Does Sainarayan fit this role?". The worker puts the text in an untrusted
  `<job_description>` block, retrieves facts for it, and the model calls `report_fit` with at most 8 requirements,
  each `matched`, `partial` or `none` and citing fact ids; items that cite no retrieved fact are downgraded to `none`.
  The site shows the last list as a checklist ("no evidence on the site" for gaps). Nothing about the file is
  stored or logged: the file and its text stay in browser memory until the chip is removed (clearing the chat keeps
  the attached file), and the worker logs only status and elapsed time. A fit request counts as 3 questions against
  the rate limits, keeps only the last 2 history turns and allows 1200 output tokens. If the AI is unavailable, the
  fit request shows "The fit check needs the AI, which is unavailable right now…" with the contact links, not a
  scripted CV answer. The request body is limited to 32,768 decoded characters with a 131,072-byte hard cap.
- **Privacy.** The panel says: "AI answers (Claude Haiku, or Gemini as backup) from my CV only. Questions and
  attached files' text are sent to Anthropic or Google to answer; this site stores nothing." The email address is never sent to the worker,
  the corpus or a model. The worker stores no questions or answers and logs no question or answer text (only
  status and elapsed milliseconds). Answers render as plain text, never HTML. For Anthropic and
  Google data handling, see their published terms.
- **Evals.** `chat-worker/evals/` has about 40 cases (CV facts, out-of-scope declines, injection attempts, tool
  use, plus five job-description fit cases with synthetic fixtures in `chat-worker/evals/fixtures/`). `npm run eval -- --dry` is offline and runs inside the worker tests, but it does NOT test grounding or
  injection resistance: its mock answers from each case's own expectations, so it only checks the harness, the checker
  and retrieval recall. Live grounding result: pending (owner-gated, needs API keys). A green CI is not a grounding pass.
  The live eval runs from the manual "Chat grounding eval (live)" workflow and on pushes to `main` that touch `chat-worker/`.
- **Gemini model source.** `gemini-3.5-flash-lite`, "Stable" with function calling supported, per
  https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite (checked 2026-12-03). Use a
  paid-tier Gemini key: on the free tier Google may use prompts to improve its products.
- **Deploy.** `deploy.yml` also tests the worker on every run. The worker is deployed by the manual workflow
  "Deploy chat worker" (main only); the site gets the chat endpoint from the repository variable `CHAT_URL`, which must be the worker URL ending in `/chat`. Owner setup is in
  [HANDOFF.md](HANDOFF.md).

## How it was built

The site was built in a multi-agent workflow using Claude Code: an agent per
task (layout, content, accessibility and tests, deploy) worked from written
briefs and a shared set of constraints, with each change checked by lint, unit
tests and e2e runs. That describes the build process only — the published site
is plain static HTML, CSS and JavaScript; its optional chat calls the separate worker described above.

### Automatic agent runners

`scripts/agent-runner.sh --dry` shows the next task from HANDOFF.md and the
commands it would run. `scripts/agent-runner.sh` runs one task with Claude Code,
falling back to Gemini CLI on `ai-chat-gemini` when Claude hits a usage limit.
The "Agent runner" GitHub workflow is manual (workflow_dispatch) and pushes only
the agent branches, never `main`. Details in [HANDOFF.md](HANDOFF.md).
