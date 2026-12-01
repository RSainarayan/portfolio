import { describe, it, expect, beforeEach } from "vitest";
import { renderToString } from "react-dom/server";
import { render, screen, fireEvent } from "@testing-library/react";
import { ThemeToggle } from "./ThemeToggle";

beforeEach(() => {
  document.documentElement.dataset.theme = "dark";
});

describe("ThemeToggle", () => {
  it("renders nothing on the server", () => {
    expect(renderToString(<ThemeToggle />)).toBe("");
  });
  it("toggles dark to light", () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("button", { name: "Switch to dark theme" })).toBeTruthy();
  });
});
