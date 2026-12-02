import { describe, it, expect } from "vitest";
import { getCommands, filterCommands } from "./commands";
import { navItems } from "./site";

describe("commands", () => {
  const all = getCommands();
  it("lists nav then actions", () => {
    expect(all[0]).toMatchObject({ id: "go:about", label: "Go to About", group: "Go to" });
    expect(all).toHaveLength(navItems.length + 4);
    expect(all.slice(-4).map((c) => c.id)).toEqual(["copy-email", "open-linkedin", "open-github", "toggle-theme"]);
    expect(all.slice(-4).map((c) => c.label)).toEqual([
      "Copy email",
      "Open LinkedIn",
      "Open GitHub",
      "Toggle dark / light theme",
    ]);
  });
  it("filters", () => {
    expect(filterCommands(all, "git").map((c) => c.id)).toEqual(["open-github"]);
    expect(filterCommands(all, "  EMAIL ").map((c) => c.id)).toEqual(["copy-email"]);
    expect(filterCommands(all, "zzz")).toEqual([]);
    expect(filterCommands(all, "")).toEqual(all);
  });
});
