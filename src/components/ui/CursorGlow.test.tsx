import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CursorGlow } from "./CursorGlow";

function mockMedia(fine: boolean, reduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("pointer: fine") ? fine : query.includes("prefers-reduced-motion") ? reduced : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
  window.matchMedia = globalThis.matchMedia;
}

afterEach(() => vi.unstubAllGlobals());

describe("CursorGlow", () => {
  it("renders an aria-hidden, non-interactive layer with a fine pointer and no reduced motion", () => {
    mockMedia(true, false);
    const { container } = render(<CursorGlow />);
    const el = container.querySelector('[aria-hidden="true"]');
    expect(el).not.toBeNull();
    expect(el).toHaveClass("pointer-events-none");
  });

  it("renders nothing under reduced motion", () => {
    mockMedia(true, true);
    const { container } = render(<CursorGlow />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing with a coarse pointer", () => {
    mockMedia(false, false);
    const { container } = render(<CursorGlow />);
    expect(container).toBeEmptyDOMElement();
  });

  it("updates --glow-x/--glow-y on pointermove", () => {
    mockMedia(true, false);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    const { container } = render(<CursorGlow />);
    act(() => {
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: 120, clientY: 340 }));
    });
    const el = container.querySelector<HTMLElement>('[aria-hidden="true"]')!;
    expect(el.style.getPropertyValue("--glow-x")).toBe("120px");
    expect(el.style.getPropertyValue("--glow-y")).toBe("340px");
  });
});
