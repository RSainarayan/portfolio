import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmailLink } from "./EmailLink";

describe("EmailLink", () => {
  it("sets mailto href after mount", () => {
    render(<EmailLink>Email</EmailLink>);
    expect(screen.getByRole("link", { name: "Email" })).toHaveAttribute(
      "href",
      "mailto:shivank2002@gmail.com",
    );
  });

  it("does not leak the address into server HTML and has a LinkedIn noscript fallback", () => {
    const html = renderToString(<EmailLink>Email</EmailLink>);
    expect(html).not.toContain("shivank2002@gmail.com");
    expect(html).not.toContain("shivank2002");
    expect(html).toContain("<noscript>");
    expect(html).toContain("https://www.linkedin.com/in/sainarayan-r");
    expect(html).toContain("(opens in a new tab)");
  });
});
