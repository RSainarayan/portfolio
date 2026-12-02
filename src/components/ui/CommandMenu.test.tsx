import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { CommandMenu, CommandMenuTrigger } from "./CommandMenu";

function setup() {
  return render(
    <>
      <CommandMenuTrigger />
      <CommandMenu />
    </>,
  );
}
const openViaKey = () => fireEvent.keyDown(window, { key: "k", ctrlKey: true });

beforeEach(() => {
  document.documentElement.dataset.theme = "dark";
  document.body.style.overflow = "";
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

describe("CommandMenu", () => {
  it("renders nothing on the server", () => {
    expect(renderToString(<CommandMenu />)).toBe("");
    expect(renderToString(<CommandMenuTrigger />)).toBe("");
  });
  it("opens with Ctrl+K as a labelled modal dialog with focus in the input", () => {
    setup();
    expect(screen.queryByRole("dialog")).toBeNull();
    openViaKey();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName();
    expect(screen.getByRole("combobox")).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
  });
  it("trigger click opens; Escape returns focus to the trigger and unlocks scroll", () => {
    setup();
    const trigger = screen.getByRole("button", { name: "Open quick menu" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });
  it("filters and navigates with arrows", () => {
    setup();
    openViaKey();
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "link" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.change(input, { target: { value: "" } });
    const opts = () => screen.getAllByRole("option");
    expect(opts()[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(opts()[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(opts()[0]).toHaveAttribute("aria-selected", "true");
  });
  it("copies email on Enter", async () => {
    setup();
    openViaKey();
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "copy" } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("shivank2002@gmail.com");
    expect(screen.getByRole("status")).toHaveTextContent("Email copied");
  });
  it("shows the address when clipboard fails", async () => {
    (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("no"));
    setup();
    openViaKey();
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "copy" } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });
    expect(screen.getByRole("status")).toHaveTextContent("shivank2002@gmail.com");
  });
  it("toggles theme", () => {
    setup();
    openViaKey();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "toggle" } });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("go-to scrolls and updates the hash", () => {
    const el = document.createElement("section");
    el.id = "about";
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);
    setup();
    openViaKey();
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(el.scrollIntoView).toHaveBeenCalled();
    expect(window.location.hash).toBe("#about");
    el.remove();
  });
  it("closes on backdrop click", () => {
    setup();
    openViaKey();
    fireEvent.mouseDown(screen.getByTestId("command-backdrop"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("shows No results", () => {
    setup();
    openViaKey();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz" } });
    expect(screen.getByText(/No results/)).toBeTruthy();
  });
  it("traps Tab inside the dialog", () => {
    setup();
    openViaKey();
    const dialog = screen.getByRole("dialog");
    const focusables = dialog.querySelectorAll<HTMLElement>("input, button, [tabindex='0']");
    const last = focusables[focusables.length - 1];
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
  it("opens from the open-command-menu event", () => {
    setup();
    act(() => {
      window.dispatchEvent(new CustomEvent("open-command-menu"));
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("prevents Tab and Shift+Tab from leaving the dialog", () => {
    setup();
    openViaKey();
    const input = screen.getByRole("combobox");
    expect(fireEvent.keyDown(input, { key: "Tab" })).toBe(false);
    expect(fireEvent.keyDown(input, { key: "Tab", shiftKey: true })).toBe(false);
    (document.activeElement as HTMLElement).blur();
    expect(fireEvent.keyDown(document.body, { key: "Tab" })).toBe(false);
    expect(input).toHaveFocus();
  });
  it("Escape still closes after mousedown on non-input dialog areas", () => {
    setup();
    const trigger = screen.getByRole("button", { name: "Open quick menu" });
    trigger.focus();
    fireEvent.click(trigger);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(fireEvent.mouseDown(screen.getByText(/No results/))).toBe(false);
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });
  it("ignores Enter during IME composition", () => {
    setup();
    openViaKey();
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter", isComposing: true });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("ignores Ctrl+K during IME composition", () => {
    setup();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true, isComposing: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
