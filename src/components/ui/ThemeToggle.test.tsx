import { describe, it, expect, beforeEach } from "vitest";
import { renderToString } from "react-dom/server";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { setTheme } from "@/lib/theme";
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
  it("keeps two instances in sync", () => {
    render(
      <>
        <ThemeToggle />
        <ThemeToggle />
      </>,
    );
    const [a] = screen.getAllByRole("button", { name: "Switch to light theme" });
    fireEvent.click(a);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getAllByRole("button", { name: "Switch to dark theme" })).toHaveLength(2);
    expect(screen.queryAllByRole("button", { name: "Switch to light theme" })).toHaveLength(0);
  });
  it("updates its label when the theme is set elsewhere", () => {
    render(<ThemeToggle />);
    act(() => setTheme("light"));
    const btn = screen.getByRole("button", { name: "Switch to dark theme" });
    fireEvent.click(btn);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(screen.getByRole("button", { name: "Switch to light theme" })).toBeTruthy();
  });
  it("stops listening after unmount", () => {
    const { unmount } = render(<ThemeToggle />);
    unmount();
    expect(() => act(() => setTheme("light"))).not.toThrow();
  });
});
