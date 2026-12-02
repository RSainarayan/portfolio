import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { profile } from "@/data/profile";
import { navItems } from "@/lib/site";
import { loadBlocklist, blockedPatternIndexes } from "../../../scripts/privacy-blocklist.mjs";

// Private blocklist (see scripts/privacy-blocklist.mjs); empty when none is configured,
// in which case src/data/content.test.ts reports the guard as skipped.
const blocklist = loadBlocklist();

describe("Sidebar", () => {
  it("renders identity, availability and links", () => {
    const { container } = render(<Sidebar />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Sainarayan Rajasekaran" })).toBeInTheDocument();
    expect(screen.getByText(profile.headline)).toBeInTheDocument();
    expect(screen.getByText(profile.pitch)).toBeInTheDocument();
    expect(screen.getByText("Open to contract roles")).toBeInTheDocument();
    expect(screen.getByText("Melbourne, VIC · Open to relocation")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", profile.links.linkedin);
    expect(screen.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", profile.links.github);
    expect(blockedPatternIndexes(container.textContent ?? "", blocklist)).toEqual([]);
  });

  it("shows the primary stack strip", () => {
    render(<Sidebar />);
    const list = screen.getByRole("list", { name: "Primary stack" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(profile.primaryStack);
    expect(screen.getByText("Primary stack", { selector: "span" })).toBeInTheDocument();
    expect(list).toHaveAccessibleName("Primary stack");
    expect(screen.getAllByLabelText("Primary stack")).toHaveLength(1);
    expect(list.getAttribute("aria-label")).toBeNull();
  });

  it("marks external links as opening a new tab, not email", () => {
    render(<Sidebar />);
    expect(screen.getByRole("link", { name: /^LinkedIn.*\(opens in a new tab\)$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^GitHub.*\(opens in a new tab\)$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Email" })).toBeInTheDocument();
  });

  it("shows a decorative availability dot", () => {
    const { container } = render(<Sidebar />);
    const dot = container.querySelector("[data-availability-dot]");
    expect(dot).not.toBeNull();
    expect(dot).toHaveAttribute("aria-hidden", "true");
  });

  it("has one nav link per nav item", () => {
    render(<Sidebar />);
    const nav = screen.getByRole("navigation", { name: "Sections" });
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(navItems.length);
    navItems.forEach((item, i) => expect(links[i]).toHaveAttribute("href", `#${item.id}`));
  });

  it("renders children after the nav", () => {
    render(
      <Sidebar>
        <button>slot</button>
      </Sidebar>,
    );
    expect(screen.getByRole("button", { name: "slot" })).toBeInTheDocument();
  });
});

describe("TopBar", () => {
  it("has a horizontal section nav and children", () => {
    render(
      <TopBar>
        <button>slot</button>
      </TopBar>,
    );
    const nav = screen.getByRole("navigation", { name: "Sections" });
    expect(within(nav).getAllByRole("link")).toHaveLength(navItems.length);
    expect(screen.getByRole("button", { name: "slot" })).toBeInTheDocument();
  });
});
