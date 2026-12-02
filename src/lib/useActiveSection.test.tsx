import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useActiveSection } from "./useActiveSection";

type Cb = (entries: Partial<IntersectionObserverEntry>[]) => void;
let callback: Cb;
let options: IntersectionObserverInit | undefined;
let instances = 0;
const original = window.IntersectionObserver;

class ControlledIO {
  constructor(cb: Cb, opts?: IntersectionObserverInit) {
    callback = cb;
    options = opts;
    instances++;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function Probe({ ids }: { ids: string[] }) {
  const active = useActiveSection(ids);
  return <p data-testid="active">{active ?? "none"}</p>;
}

beforeEach(() => {
  instances = 0;
  vi.stubGlobal("IntersectionObserver", ControlledIO);
  document.body.innerHTML = `<div id="about"></div><div id="experience"></div>`;
});
afterEach(() => {
  vi.stubGlobal("IntersectionObserver", original);
});

describe("useActiveSection", () => {
  it("is null before any intersection", () => {
    render(<Probe ids={["about", "experience"]} />);
    expect(screen.getByTestId("active")).toHaveTextContent("none");
  });

  it("uses one observer with the spy rootMargin and returns the intersecting section", () => {
    render(<Probe ids={["about", "experience"]} />);
    expect(instances).toBe(1);
    expect(options?.rootMargin).toBe("-40% 0px -55% 0px");
    act(() => {
      callback([{ target: document.getElementById("experience")!, isIntersecting: true }]);
    });
    expect(screen.getByTestId("active")).toHaveTextContent("experience");
  });

  it("ignores non-intersecting entries", () => {
    render(<Probe ids={["about", "experience"]} />);
    act(() => {
      callback([{ target: document.getElementById("about")!, isIntersecting: true }]);
    });
    act(() => {
      callback([{ target: document.getElementById("experience")!, isIntersecting: false }]);
    });
    expect(screen.getByTestId("active")).toHaveTextContent("about");
  });

  it("returns the last id when scrolled to the bottom of the page", () => {
    const set = (k: string, v: number) => Object.defineProperty(window, k, { value: v, configurable: true });
    const orig = { h: window.innerHeight, y: window.scrollY, sh: document.documentElement.scrollHeight };
    set("innerHeight", 600);
    set("scrollY", 1400);
    Object.defineProperty(document.documentElement, "scrollHeight", { value: 2000, configurable: true });
    try {
      render(<Probe ids={["about", "experience"]} />);
      act(() => {
        callback([{ target: document.getElementById("about")!, isIntersecting: true }]);
      });
      expect(screen.getByTestId("active")).toHaveTextContent("about");
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      expect(screen.getByTestId("active")).toHaveTextContent("experience");
    } finally {
      set("innerHeight", orig.h);
      set("scrollY", orig.y);
      Object.defineProperty(document.documentElement, "scrollHeight", { value: orig.sh, configurable: true });
    }
  });
});
