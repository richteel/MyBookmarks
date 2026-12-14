import { cleanup, render, screen, within } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { FAQ_QUESTIONS } from "./Help";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function signedOut(registrationMode: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url === "/api/me"
          ? json({ title: "Unauthorized" }, 401)
          : json({ providers: [{ name: "Google", displayName: "Google" }], registrationMode }),
      ),
    ),
  );
}

describe("landing and help", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows signed-out visitors what MyBookmarks is instead of sending them to sign in", async () => {
    window.history.replaceState(null, "", "/");
    signedOut("InviteOnly");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Your bookmarks, private and everywhere" })).toBeTruthy();
    const main = screen.getByRole("main");
    expect(within(main).getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/signin");
    expect(await within(main).findByText(/New accounts need an invite/)).toBeTruthy();
    expect(window.location.pathname).toBe("/");
  });

  it("says when the server isn't taking new accounts", async () => {
    window.history.replaceState(null, "", "/");
    signedOut("Closed");
    render(<App />);
    expect(await screen.findByText("This server isn't taking new accounts right now.")).toBeTruthy();
  });

  it("says nothing about invites when sign-ups are open", async () => {
    window.history.replaceState(null, "", "/");
    signedOut("Open");
    render(<App />);
    await screen.findByRole("heading", { name: "Your bookmarks, private and everywhere" });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText(/New accounts need an invite/)).toBeNull();
    expect(screen.queryByText(/isn't taking new accounts/)).toBeNull();
  });

  it("serves help and every FAQ without signing in", async () => {
    window.history.replaceState(null, "", "/help");
    signedOut("InviteOnly");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Help and FAQs" })).toBeTruthy();
    for (const q of FAQ_QUESTIONS) {
      expect(screen.getByText(q).tagName).toBe("SUMMARY");
    }
    expect(screen.getByRole("navigation", { name: "On this page" })).toBeTruthy();
    expect(window.location.pathname).toBe("/help");
  });
});
