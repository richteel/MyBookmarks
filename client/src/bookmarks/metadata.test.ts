// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { createAccountKeys } from "../vault/crypto";
import { Vault } from "../vault/engine";
import { FakeServer, testUserId } from "../vault/fakeServer";
import { LocalStore } from "../vault/store";
import { addPlacement, Library } from "./library";
import { applyGlimpse, glimpseFromParams } from "./metadata";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const keep = async (dataUrl: string) => dataUrl;

async function tabWithBookmark(sensitive = false) {
  const { keys } = await createAccountKeys("glimpse test pass", { alg: "argon2id", memoryKiB: 1024, iterations: 1, parallelism: 1 });
  const vault = new Vault("user", await LocalStore.open(testUserId()), new FakeServer().api(), keys);
  await vault.load();
  const tabId = await vault.createTab({ title: "Family", position: "a", sort: "manual" });
  const id = await addPlacement(new Library(vault), tabId, tabId, { url: "https://www.findagrave.com/memorial/1", title: "A grave", shortNote: "", note: "", tags: [], sensitive });
  return { vault, tabId, id };
}

describe("page details from the extension", () => {
  it("keeps clean text and data: pictures, and ignores anything else", () => {
    const g = glimpseFromParams(
      new URLSearchParams({ pageTitle: "  Bessie  Reed ", description: "Find a Grave\n memorial", image: PNG, favicon: "https://evil.example/x.png" }),
    );
    expect(g).toEqual({ title: "Bessie Reed", description: "Find a Grave memorial", image: PNG, favicon: undefined });
    expect(glimpseFromParams(new URLSearchParams({ image: "data:text/html;base64,PHNjcmlwdD4=" }))).toBeNull();
    expect(glimpseFromParams(new URLSearchParams({ image: "data:image/png;base64," + "A".repeat(500_000) }))).toBeNull();
    expect(glimpseFromParams(new URLSearchParams({ url: "https://x.example/", title: "X" }))).toBeNull();
    expect(glimpseFromParams(new URLSearchParams({ description: "d".repeat(2000) }))!.description).toHaveLength(1000);
  });

  it("saves them on the bookmark's link, marked working", async () => {
    const { vault, tabId, id } = await tabWithBookmark();
    expect(await applyGlimpse(vault, tabId, id, { title: "Bessie Reed", description: "Memorial", image: PNG, favicon: PNG }, keep)).toBe(true);
    const placement = vault.get<"placement">(tabId, id)!;
    const link = vault.get<"link">(tabId, placement.data.linkId!)!;
    expect(link.data).toMatchObject({ fetchedTitle: "Bessie Reed", summary: "Memorial", thumbnail: PNG, favicon: PNG, health: "ok" });
    expect(link.data.fetchedAt).toBeTruthy();
  });

  it("saves nothing for a sensitive bookmark", async () => {
    const { vault, tabId, id } = await tabWithBookmark(true);
    expect(await applyGlimpse(vault, tabId, id, { description: "Account page", image: PNG }, keep)).toBe(false);
    const link = vault.get<"link">(tabId, vault.get<"placement">(tabId, id)!.data.linkId!)!;
    expect(link.data.summary).toBeUndefined();
    expect(link.data.thumbnail).toBeUndefined();
  });
});
