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
- [ ] Task 5: Hybrid retrieval
- [ ] Task 6: Model layer — Claude, Gemini, tools, fallback
- [ ] Task 7: Site client — streaming answers, tools, trace panel
- [ ] Task 8: Grounding and retrieval evals
- [ ] Task 9: CI, deploy workflows and docs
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
  seam for Tasks 5/6 (default `answer` is a stub). Rate-limit binding API is unverified (Task 10).
- No chat UI exists yet. The site is still phase 1 (scripted answers).
- Nothing is deployed. Nothing is pushed by these tasks.

## Next task

Task 5: Hybrid retrieval. Plan section "Task 5". Run it by hand or with
`scripts/agent-runner.sh` (see "Automatic runners" below).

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
   `CLOUDFLARE_API_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`. GitHub variable:
   `CHAT_URL`.
5. Repo allowlist: name the repos to show as project cards in
   `src/data/github.allowlist.json` (Task 3).
6. Network access: the cloud session needs `api.anthropic.com`, the Gemini
   API host and the Cloudflare API to test and deploy.
7. Local demo and approval before any deploy (Task 10).
