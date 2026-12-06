# HANDOFF.md: AI chat (phase 2)

Read `GEMINI.md` for the rules. This file tracks progress. Update it after
every task: tick the task, set the next task, and refresh "Current state".

- Spec: `docs/superpowers/specs/2026-12-03-ai-chat-design.md`
- Plan: `docs/superpowers/plans/2026-12-03-ai-chat.md`
- Branch: `ai-chat` (Claude). Gemini works on `ai-chat-gemini` only.

## Checklist

- [x] Task 1: Handoff files for continuing without Claude
- [x] Task 1b: Automatic agent runners (local + GitHub)
- [x] Task 2: Corpus builder
- [x] Task 3: GitHub project cards and commit totals
- [x] Task 4: Worker scaffold — request validation, CORS, limits, kill switch
- [x] Task 5: Hybrid retrieval
- [x] Task 6: Model layer — Claude, Gemini, tools, fallback
- [x] Task 7: Site client — streaming answers, tools, trace panel
- [x] Task 8: Grounding and retrieval evals (dry mode done; live run owner-gated, Task 10)
- [x] Task 9: CI, deploy workflows and docs
- [ ] Task 10: Owner setup, local demo, deploy (owner-gated)

## Current state

- The spec and plan are committed. Task 1 adds these handoff files and the
  README section that links them.
- Task 1b added the automatic runners (`scripts/agent-runner.sh`,
  `.github/workflows/agent-runner.yml`).
- Task 2 added `src/lib/corpus.ts` (`buildCorpus`, `buildCorpusFrom`) and the
  empty `src/data/github.generated.json` (filled by Task 3).
- Task 3 added `scripts/fetch-github.mjs` (`npm run github:data`) and the allowlist
  (`src/data/github.allowlist.json`, re-exported by `github.allowlist.ts`). The committed
  `github.generated.json` stays empty on purpose; the real run happens in CI (this session's
  token is scoped to `portfolio`). The owner must fill `src/data/github.allowlist.json`.
- Task 4 added `chat-worker/` (own package.json/tests: `cd chat-worker && npx vitest run`) and the shared
  wire types `src/lib/chatProtocol.ts`. `createHandler({answer, limiter})` in `chat-worker/src/index.ts` is the
  seam for Tasks 5/6 (default `answer` is a stub). The limiter is a SQLite Durable Object (`LIMITER="do"`); its SQL wiring is verified at the Task 10 deploy smoke test.
- Task 5 added `chat-worker/src/retrieve/` (`bm25.ts`, `vector.ts`, `hybrid.ts`) and
  `chat-worker/scripts/index-corpus.ts`. `retrieve()` is NOT wired into `index.ts` yet (Task 6).
  Embeddings: Workers AI `@cf/baai/bge-small-en-v1.5` (384 dims); store: Vectorize index `portfolio-cv`
  (`npx wrangler vectorize create portfolio-cv --dimensions=384 --metric=cosine`). The index script writes
  NDJSON (no passage text) and prints the `wrangler vectorize insert` command; running it for real needs
  Cloudflare credentials and is owner-gated (Task 10). Free-plan check (per Cloudflare pricing docs, checked
  2026-12-03; re-check before deploy): Vectorize Free = 30M queried vector dims/month, 5M stored dims,
  100 indexes; Workers AI Free = 10,000 neurons/day, bge-small-en-v1.5 = 1,841 neurons per M input tokens.
  About 50 passages x 384 dims is far inside the free tier.
- Task 6 added the model layer in `chat-worker/src/` (`prompt.ts`, `tools.ts`, `answer.ts`, `models/claude.ts`,
  `models/gemini.ts`, `models/common.ts`) and wired `liveAnswer` into `index.ts` (secrets `ANTHROPIC_API_KEY`,
  `GEMINI_API_KEY`; `AI`/`VECTORS` bindings optional, keyword-only when missing). Models: Claude `claude-haiku-5-5`
  (primary, no retries, 8 s first-token timeout), Gemini `gemini-3.5-flash-lite` (fallback on 429/402/403/5xx/connection/
  timeout; source ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite, Stable, function calling supported,
  checked 2026-12-03). Owner should use a paid-tier Gemini key: on the free tier Google may use prompts to improve
  its products. `show_project` ids are full passage ids (`project-<slug>`, `repo-<name>`); `open_section` ids are the `navItems` ids in `src/lib/site.ts`. Fix round 1: an answer with no text is an error (scripted fallback), Gemini has the same 8 s first-token timeout, each runner is capped at 25 s, trace `ms.total` covers the whole answer. Tests use mocked SDK clients only; real calls are untested until the Task 8 evals / Task 10 demo.
- Task 7 added the site client: `src/lib/chatClient.ts` (`streamAnswer`, NDJSON), `chatTools.ts`, `AiAnswer.tsx`,
  `HowIAnswered.tsx`, and AI mode in `ChatHero.tsx`. `NEXT_PUBLIC_CHAT_URL` (build-time) controls AI mode: unset = phase-1
  scripted free text; set = free text goes to the worker, chips stay scripted, failures fall back to the scripted answer
  with "Scripted answer (AI unavailable)". Timers: 8 s to the first event of any kind, 20 s idle between events, 45 s total
  (`FIRST_EVENT_MS`, `IDLE_MS`, `TOTAL_MS`). The e2e build sets `NEXT_PUBLIC_CHAT_URL=http://localhost:4174/chat-mock`
  in `playwright.config.ts`; `e2e/chat-ai.spec.ts` mocks it with `page.route`.
- Task 8 added `chat-worker/evals/` (`cases.ts` 38 cases, `check.ts` deterministic checks + prices, `run.ts`, `eval.test.ts`).
  `npm run eval -- --dry` is network-free (real keyword retrieval, mocked runners) and runs inside `npx vitest run`.
  NOTE: dry mode does NOT test grounding or injection resistance (the mock answers from the case's own expectations);
  green CI is not a grounding pass. bm25 now strips plural "s" (4+ chars, not ss/us/is) on documents and queries.
  Live run is owner-gated (needs keys + spend approval), not yet done; README says so. Exact command (keys from env,
  never printed): `cd chat-worker && ANTHROPIC_API_KEY=... GEMINI_API_KEY=... npm run eval -- --model both`
  (or `--model claude` / `--model gemini`). Live uses keyword-only retrieval. Plural gap fixed in fix round 1.
- Nothing is deployed. Nothing is pushed by these tasks.

## Next task

Task 10: owner setup, local demo and deploy (owner-gated; do not start without the owner). Checklist below.

### Task 9 summary

`deploy.yml` has a new `worker` job (npm ci, tests incl. eval --dry, tsc; no secrets) that `build` needs. The final
site build runs `npm run github:data` (with `GITHUB_TOKEN`) then `rm -rf .next out && npm run build` with
`NEXT_PUBLIC_CHAT_URL: ${{ vars.CHAT_URL }}` on that step only (e2e builds its own two builds, unaffected), then
`check:out`. `chat-eval.yml` (dispatch + push to main on `chat-worker/**`, skips with a notice if keys are missing)
and `chat-worker-deploy.yml` (dispatch only: tests, fresh `github:data` + corpus privacy gate, `wrangler deploy`, index-corpus, `vectorize upsert`; main only) are new.
Actions are pinned by major tag like `deploy.yml` (no SHAs). Nothing was run or pushed.

### Task 10 owner checklist

0. Warning: once the keys exist as repo secrets, any push to `main` touching `chat-worker/**` runs a PAID live eval. Add
   `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` right before the deliberate first eval run.
1. Anthropic: create an API key; set the monthly spend limit to US$5 in the Anthropic console.
2. Gemini: create a key on a paid-tier project (free tier: Google may use prompts to improve its products), with a spending cap.
3. Cloudflare: free account; API token with Workers edit + Vectorize edit + Workers AI read; note the account id.
4. GitHub repo secrets: `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
   `CLAUDE_CODE_OAUTH_TOKEN` (agent-runner). Existing `PRIVACY_BLOCKLIST` stays.
5. Create the Vectorize index once (before the first worker deploy):
   `cd chat-worker && npx wrangler vectorize create portfolio-cv --dimensions=384 --metric=cosine`
6. Worker runtime secrets, once, by hand (never through a workflow):
   `cd chat-worker && npx wrangler secret put ANTHROPIC_API_KEY` and `npx wrangler secret put GEMINI_API_KEY`.
7. Edit `src/data/github.allowlist.json` (names of public repos to show as project cards), commit.
8. Run "Chat grounding eval (live)" (Actions, Run workflow) or locally
   `cd chat-worker && ANTHROPIC_API_KEY=... GEMINI_API_KEY=... npm run eval -- --model both`; update the README eval line.
9. Run "Deploy chat worker" (Actions, Run workflow, from `main`). It fetches the GitHub project data fresh and runs the
   corpus privacy gate (`src/lib/corpus.privacy.test.ts`) before deploying, so committing the refreshed `github.generated.json` is optional. Re-runs upsert
   vectors; they do not delete removed passages, so if passages were removed, run
   `npx wrangler vectorize delete portfolio-cv` and the create command (step 5) first. Note the `*.workers.dev` URL; the chat endpoint is that URL plus `/chat`
   (for example `https://<name>.<subdomain>.workers.dev/chat`). The worker returns 404 for any other path.
10. Local demo: the deployed worker rejects `http://localhost:3000` (production CORS), so run the worker locally with
    `cd chat-worker && npx wrangler dev --var ALLOW_LOCALHOST:1`, with the API keys in an untracked
    `chat-worker/.dev.vars` (git-ignored). Then run the site with
    `NEXT_PUBLIC_CHAT_URL=http://localhost:8787/chat npm run dev`. Approve the demo, including the copy for
    "(stopped)" and "(answer cut short)". Do not uncomment `ALLOW_LOCALHOST` in `wrangler.toml`.
    Also approve the job-description check copy: "Files up to 5 MB.", "Couldn't read this file. Paste the job
    description instead.", the fit fallback ("The fit check needs the AI, which is unavailable right now. You can
    browse the skills and experience sections, or get in touch.") and the new privacy note ("AI answers (Claude Haiku,
    or Gemini as backup) from my CV only. Questions and attached files' text are sent to Anthropic or Google to
    answer; this site stores nothing."). Demo step: attach a sample job description (a PDF with a text layer, a
    Word file or pasted text), send with an empty question, and check the checklist and "Facts the model cited".
    Also approve the rest of the new visible copy: "Reading the file…", "Paste a job description", "Use this text",
    "Cancel", "Attach a job description", "Remove attachment", "Evidence:", "partly matched", "Fit against the job
    description", and the screen-reader announcement "Attached <name>".
    Note: "Clear chat" keeps the attached file; remove it with the chip's X. Run the five `fit-*` live evals too.
    Before merge, run a live fit-mode smoke test at the demo: one real fit request on Claude and one on Gemini.
11. Only then set the repository variable `CHAT_URL` (Settings, Secrets and variables, Actions, Variables) to the
    worker URL including `/chat` (`https://<name>.<subdomain>.workers.dev/chat`) and push to `main`. Unset or empty `CHAT_URL` keeps the site scripted.

## Automatic runners

Local: `scripts/agent-runner.sh --dry` shows the next task and the commands.
`scripts/agent-runner.sh [--loop]` runs one task (implementer, tests, reviewer,
one fix pass if blocking, tick, commit). Claude runs first; on a usage limit it
continues on `ai-chat-gemini` with Gemini CLI. Logs go to `.agent-runs/`.
GitHub: Actions, "Agent runner", Run workflow (needs `CLAUDE_CODE_OAUTH_TOKEN`
and `GEMINI_API_KEY` secrets). It pushes only `ai-chat` or `ai-chat-gemini`.

## How to verify

```bash
npm test
npx eslint src e2e scripts
npm run build
npm run check:out
npm run e2e -- --trace off
cd chat-worker && npm test     # from Task 4 onward
```

Each task lists its own checks in the plan. Run them before ticking.

## Owner actions pending

These need the owner. Do not ask for keys in chat and never write them to
files. Keys go into GitHub or Worker secrets.

1. Anthropic: create an API key and set a monthly spend limit.
2. Gemini: create an API key with a spending limit.
3. Cloudflare: create a free account and an API token for Workers.
4. GitHub secrets: `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`,
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLAUDE_CODE_OAUTH_TOKEN`. GitHub variable:
   `CHAT_URL` (the worker URL ending in `/chat`).
5. Repo allowlist: name the repos to show as project cards in
   `src/data/github.allowlist.json` (Task 3).
6. Network access: the cloud session needs `api.anthropic.com`, the Gemini
   API host and the Cloudflare API to test and deploy.
7. Local demo and approval before any deploy (Task 10).
