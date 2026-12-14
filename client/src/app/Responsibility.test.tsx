import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { Responsibility } from "./Responsibility";

describe("Responsibility", () => {
  afterEach(cleanup);

  it("links password managers and searches in a new tab without sending this site's address", () => {
    render(<Responsibility />);

    const expected: Record<string, string> = {
      eWallet: "https://www.iliumsoft.com/ewallet/",
      KeePass: "https://keepass.info/",
      KeePassXC: "https://keepassxc.org/",
      Bitwarden: "https://bitwarden.com/",
      "1Password": "https://1password.com/",
      Google: "https://www.google.com/search?q=password%20manager",
      Bing: "https://www.bing.com/search?q=password%20manager",
      DuckDuckGo: "https://duckduckgo.com/?q=password%20manager",
    };
    for (const [name, href] of Object.entries(expected)) {
      const link = screen.getByRole("link", { name });
      expect(link.getAttribute("href")).toBe(href);
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("leaves the links out of the compact notice", () => {
    render(<Responsibility compact />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});
