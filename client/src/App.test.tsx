import { render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { fetchServerVersion } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchServerVersion", () => {
  it("returns the version from the server", async () => {
    const fakeFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ version: "1.2.3" }), { status: 200 }),
    );
    await expect(fetchServerVersion(fakeFetch)).resolves.toBe("1.2.3");
  });

  it("returns null when the server is unreachable", async () => {
    const fakeFetch = vi.fn().mockRejectedValue(new TypeError("offline"));
    await expect(fetchServerVersion(fakeFetch)).resolves.toBeNull();
  });
});

describe("App", () => {
  it("shows the server version once it loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ version: "9.9.9" }), { status: 200 })),
    );
    render(<App />);
    expect(await screen.findByText("Server version 9.9.9")).toBeTruthy();
  });
});
