# GEMINI.md: rules for agents continuing this project

Read this file, then `HANDOFF.md`, before changing anything.

## Project summary

Portfolio site for a technical lead (Egtrade is the only employer in the CV).
Next.js 15 static export (App Router, TypeScript, Tailwind v4) deployed to
GitHub Pages under `/portfolio`. Phase 2 adds an AI chat in the hero: a
Cloudflare Worker in `chat-worker/` answers questions from CV facts and
approved GitHub project data, with the static site as the client. The full
plan is `docs/superpowers/plans/2026-12-03-ai-chat.md` and the design is
`docs/superpowers/specs/2026-12-03-ai-chat-design.md`.

## Commands

```bash
npm ci
npm test                       # Vitest unit and content tests
npx eslint src e2e scripts          # ESLint
npm run build                  # static export to out/
npm run check:out              # scans out/ for content that must never ship
npm run e2e -- --trace off     # Playwright
cd chat-worker && npm test     # worker tests (once Task 4 exists)
```

## Rules (from the project constraints)

- Content is CV-only. Do not add factual copy beyond what the spec allows.
  Work history is Egtrade only.
- Privacy: never send, log, commit or print the owner's email address or
  phone number, in any form or any part of them. Not in code, tests, data
  files, docs, commit messages, URLs or request payloads. Never send
  `profile.email` to the worker, the corpus, logs or a model.
- GitHub data: only name, description, languages, topics, URL and commit
  totals. No README text, code, issues, commit messages, hashes or author
  emails.
- No secrets. Never read, write, print or commit API keys, tokens or the
  `.privacy-blocklist` contents. Keys live only in GitHub or Worker secrets.
- Branches: work only on `ai-chat` (Claude) or `ai-chat-gemini` (Gemini).
  Never commit to or push to `main`.
- Never deploy the worker or the site. The owner approves a local demo
  before any deploy.
- Run the relevant tests and lint before ticking a task. Do not tick a task
  whose tests fail.
- Keep changes to the scope of the current task. Do not implement later
  tasks early.

## Workflow

1. Read `HANDOFF.md` and find the next unticked task.
2. Read that task's section in the plan and only the files it names.
3. Implement, then run its tests, lint and build steps.
4. Tick the task in `HANDOFF.md` (`- [x] Task <id>: ...`), set the next
   task, and update "Current state". Commit with a clear message.
5. Stop and ask the owner for anything that needs keys, accounts, a deploy
   or an approval. Do not guess at secrets or spend.

## Automatic runners

`scripts/agent-runner.sh --dry` prints the next task and the exact claude and
gemini commands. Without `--dry` it runs one task end to end (add `--loop` for
more). The GitHub workflow "Agent runner" does the same via workflow_dispatch.
Prompts live in `scripts/runner/prompts.md`.
