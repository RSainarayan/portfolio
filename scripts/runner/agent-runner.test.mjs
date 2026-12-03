import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const REPO = path.resolve(import.meta.dirname, "../..");
let dir;

function sh(cmd, env = {}) {
  return spawnSync("bash", ["-c", cmd], { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } });
}

function setup({ claude, npmTest }) {
  dir = mkdtempSync(path.join(tmpdir(), "runner-"));
  mkdirSync(path.join(dir, "scripts/runner"), { recursive: true });
  mkdirSync(path.join(dir, "bin"));
  copyFileSync(path.join(REPO, "scripts/agent-runner.sh"), path.join(dir, "scripts/agent-runner.sh"));
  for (const f of ["next-task.mjs", "detect-limit.mjs", "prompts.md"])
    copyFileSync(path.join(REPO, "scripts/runner", f), path.join(dir, "scripts/runner", f));
  writeFileSync(path.join(dir, "HANDOFF.md"), "- [ ] Task 9: Demo\n");
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: npmTest } }));
  writeFileSync(path.join(dir, ".gitignore"), ".agent-runs/\nbin/\n");
  writeFileSync(path.join(dir, "bin/claude"), `#!/usr/bin/env bash\n${claude}\n`);
  chmodSync(path.join(dir, "bin/claude"), 0o755);
  sh("git init -q -b ai-chat && git config user.email t@example.invalid && git config user.name t && git add -A && git commit -qm init");
}

const run = () => sh("scripts/agent-runner.sh", { PATH: `${dir}/bin:${process.env.PATH}` });

afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe("agent-runner failure handling", () => {
  it("stops and does not tick when the implementer pass fails", () => {
    setup({ claude: 'echo boom >&2; exit 1', npmTest: "exit 0" });
    const r = run();
    expect(r.status).not.toBe(0);
    expect(readFileSync(path.join(dir, "HANDOFF.md"), "utf8")).toContain("- [ ] Task 9");
    expect(sh("git rev-list --count HEAD").stdout.trim()).toBe("1");
  });

  it("stops and does not tick when tests fail", () => {
    setup({ claude: 'echo "{\\"is_error\\":false,\\"result\\":\\"ok\\"}"', npmTest: "exit 1" });
    const r = run();
    expect(r.status).not.toBe(0);
    expect(readFileSync(path.join(dir, "HANDOFF.md"), "utf8")).toContain("- [ ] Task 9");
    expect(sh("git rev-list --count HEAD").stdout.trim()).toBe("1");
  });

  it("aborts on a usage limit when gemini is unavailable, staying on ai-chat", () => {
    setup({ claude: 'echo "You hit your session limit" >&2; exit 1', npmTest: "exit 0" });
    const r = run();
    expect(r.status).not.toBe(0);
    expect(sh("git rev-parse --abbrev-ref HEAD").stdout.trim()).toBe("ai-chat");
    expect(readFileSync(path.join(dir, "HANDOFF.md"), "utf8")).toContain("- [ ] Task 9");
  });

  it("ticks and commits only after implementer, tests and reviewer succeed", () => {
    setup({ claude: 'echo "{\\"is_error\\":false,\\"result\\":\\"fine\\\\nNONE\\"}"', npmTest: "exit 0" });
    const r = run();
    expect(r.status).toBe(0);
    expect(readFileSync(path.join(dir, "HANDOFF.md"), "utf8")).toContain("- [x] Task 9");
    expect(sh("git log -1 --format=%B").stdout).toContain("Claude-Session:");
  });
});
