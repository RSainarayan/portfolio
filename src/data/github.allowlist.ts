import list from "./github.allowlist.json";

// Repos shown as project cards. Edit src/data/github.allowlist.json (the fetch
// script reads that file directly because it cannot import TypeScript).
export const githubAllowlist: string[] = list;
