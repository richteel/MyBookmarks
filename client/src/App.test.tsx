import { render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { ApiError, REQUEST_HEADER, fetchServerVersion, request, signInUrl } from "./api";
import { signInErrorText } from "./messages";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("request", () => {
  it("adds the API header to state-changing calls only", async () => {
    const fakeFetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    await request("POST", "/api/auth/logout", undefined, fakeFetch);
    await request("GET", "/api/me", undefined, fakeFetch).catch(() => undefined);

    const postHeaders = fakeFetch.mock.calls[0]![1].headers as Record<string, string>;
    const getHeaders = fakeFetch.mock.calls[1]![1].headers as Record<string, string>;
    expect(postHeaders[REQUEST_HEADER]).toBe("1");
    expect(getHeaders[REQUEST_HEADER]).toBeUndefined();
  });

  it("turns a problem response into an ApiError with the server's explanation", async () => {
    const fakeFetch = vi.fn().mockResolvedValue(json({ detail: "You can't remove your only sign-in method." }, 409));

    const error = await request("DELETE", "/api/me/logins/Google/1", undefined, fakeFetch).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
    expect((error as ApiError).message).toBe("You can't remove your only sign-in method.");
  });
});

describe("fetchServerVersion", () => {
  it("returns the version from the server", async () => {
    await expect(fetchServerVersion(vi.fn().mockResolvedValue(json({ version: "1.2.3" })))).resolves.toBe("1.2.3");
  });

  it("returns null when the server is unreachable", async () => {
    await expect(fetchServerVersion(vi.fn().mockRejectedValue(new TypeError("offline")))).resolves.toBeNull();
  });
});

describe("signInUrl", () => {
  it("carries the return URL and invite code", () => {
    expect(signInUrl("Google", { returnUrl: "/admin", invite: "abc" })).toBe(
      "/api/auth/login/Google?returnUrl=%2Fadmin&invite=abc",
    );
  });
});

describe("signInErrorText", () => {
  it("explains known codes and falls back for unknown ones", () => {
    expect(signInErrorText("registration_closed")).toMatch(/isn't accepting new accounts/);
    expect(signInErrorText("something_new")).toMatch(/didn't complete/);
    expect(signInErrorText(undefined)).toBeNull();
  });
});

describe("App", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/signin");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the sign-in options when signed out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url === "/api/me"
            ? json({ title: "Unauthorized" }, 401)
            : json({ providers: [{ name: "Google", displayName: "Google" }], registrationMode: "InviteOnly" }),
        ),
      ),
    );

    render(<App />);

    const button = await screen.findByText("Continue with Google");
    expect(button.getAttribute("href")).toBe("/api/auth/login/Google?returnUrl=%2F");
    expect(screen.getByText(/New accounts need an invite/)).toBeTruthy();
  });
});
