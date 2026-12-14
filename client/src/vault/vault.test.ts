// @vitest-environment node
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  changePassphrase,
  createAccountKeys,
  decryptRecord,
  decryptWithPassphrase,
  encryptRecord,
  encryptWithPassphrase,
  newCollectionKey,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  WrongKeyError,
} from "./crypto";
import { fromUtf8, utf8 } from "./encoding";
import { mergePayloads, Vault } from "./engine";
import { FakeServer, testUserId } from "./fakeServer";
import { hasHiddenText, normalizeUrl } from "./model";
import { positionBetween, positionsAfter } from "./position";
import { LocalStore } from "./store";

const FAST = { alg: "argon2id" as const, memoryKiB: 1024, iterations: 1, parallelism: 1 };

describe("crypto", () => {
  it("unlocks with the passphrase or the recovery key, and refuses a wrong passphrase", async () => {
    const created = await createAccountKeys("correct horse battery staple", FAST);
    expect(created.recoveryKey).toMatch(/^([A-Z2-7]{4}-){12}[A-Z2-7]{4}$/);

    const byPassphrase = await unlockWithPassphrase(created.bundle, created.publicKeySpki, "correct horse battery staple");
    const byRecovery = await unlockWithRecoveryKey(created.bundle, created.publicKeySpki, created.recoveryKey.toLowerCase());
    const key = await newCollectionKey();
    const sealed = await encryptRecord(key, "c", "r", "link", { hello: "world" });
    expect(await decryptRecord(key, "c", "r", "link", sealed)).toEqual({ hello: "world" });
    expect(byPassphrase.master).toBeDefined();
    expect(byRecovery.master).toBeDefined();

    await expect(unlockWithPassphrase(created.bundle, created.publicKeySpki, "wrong")).rejects.toBeInstanceOf(WrongKeyError);
  });

  it("changes the passphrase without touching the data", async () => {
    const created = await createAccountKeys("old passphrase here", FAST);
    const bundle = await changePassphrase(created.bundle, created.keys, "new passphrase here", FAST);
    await expect(unlockWithPassphrase(bundle, created.publicKeySpki, "old passphrase here")).rejects.toBeInstanceOf(WrongKeyError);
    await expect(unlockWithPassphrase(bundle, created.publicKeySpki, "new passphrase here")).resolves.toBeDefined();
  });

  it("binds a record to its ID, so the server can't swap ciphertexts", async () => {
    const key = await newCollectionKey();
    const sealed = await encryptRecord(key, "c", "r1", "placement", { note: "secret" });
    await expect(decryptRecord(key, "c", "r2", "placement", sealed)).rejects.toThrow();
  });

  it("round-trips an encrypted export", async () => {
    const file = await encryptWithPassphrase("export pass", utf8("hello"), FAST);
    expect(fromUtf8(file)).not.toContain("hello");
    expect(fromUtf8(await decryptWithPassphrase("export pass", file))).toBe("hello");
    await expect(decryptWithPassphrase("nope", file)).rejects.toBeInstanceOf(WrongKeyError);
  });
});

describe("positions", () => {
  it("always finds a position between two others", () => {
    let a = positionBetween(null, null);
    let b = positionBetween(a, null);
    for (let i = 0; i < 200; i++) {
      const mid = positionBetween(a, b);
      expect(mid > a && mid < b).toBe(true);
      if (i % 2) a = mid;
      else b = mid;
    }
    const start = positionBetween(null, a);
    expect(start < a).toBe(true);
  });

  it("spreads many appended positions evenly and in order", () => {
    const list = positionsAfter("V", 1000);
    expect([...list].sort()).toEqual(list);
    expect(new Set(list).size).toBe(1000);
    expect(list.every((p) => p > "V" && p.length <= 4)).toBe(true);
  });
});

describe("model", () => {
  it("normalizes URLs for duplicate checks", () => {
    expect(normalizeUrl("https://www.Example.com/path/?utm_source=x&b=2&a=1")).toBe("example.com/path?a=1&b=2");
    expect(normalizeUrl("http://example.com/path")).toBe(normalizeUrl("https://example.com/path/"));
  });

  it("spots hidden text", () => {
    expect(hasHiddenText("user ||hunter2||")).toBe(true);
    expect(hasHiddenText("a || b")).toBe(false);
  });

  it("merges field by field", () => {
    const base = { data: { title: "A", shortNote: "x", position: "1" } } as never;
    const local = { data: { title: "A2", shortNote: "x", position: "1" } } as never;
    const server = { data: { title: "A", shortNote: "y", position: "2" } } as never;
    expect(mergePayloads(base, local, server).data).toEqual({ title: "A2", shortNote: "y", position: "2" });
  });
});

describe("sync", () => {
  async function device(server: FakeServer, keys: Awaited<ReturnType<typeof createAccountKeys>>["keys"], userId: string) {
    const vault = new Vault("user", await LocalStore.open(userId), server.api(), keys);
    await vault.load();
    return vault;
  }

  it("keeps two devices in step, including edits made offline and conflicting edits", async () => {
    const server = new FakeServer();
    const { keys } = await createAccountKeys("passphrase for sync", FAST);
    const a = await device(server, keys, testUserId());
    const b = await device(server, keys, testUserId());

    const tabId = await a.createTab({ title: "Network", position: "V", sort: "manual" });
    await a.save(tabId, "p1", "placement", {
      linkId: null, parentId: tabId, title: "Switches", shortNote: "", note: "", tags: [], sensitive: false, position: "V", createdAt: "",
    });
    await a.sync();
    await b.sync();
    expect(b.all("tab").map((t) => t.data.title)).toEqual(["Network"]);
    expect(b.get<"placement">(tabId, "p1")?.data.title).toBe("Switches");

    // Both edit the same item while offline: A the title, B the short note.
    server.online = false;
    const p = b.get<"placement">(tabId, "p1")!;
    await a.save(tabId, "p1", "placement", { ...p.data, title: "Core switches" });
    await b.save(tabId, "p1", "placement", { ...p.data, shortNote: "Rack 1" });
    await a.sync();
    expect(a.status.state).toBe("offline");
    expect(a.status.pending).toBe(1);

    server.online = true;
    await a.sync();
    await b.sync();
    await a.sync();
    for (const v of [a, b]) {
      const merged = v.get<"placement">(tabId, "p1")!.data;
      expect(merged.title).toBe("Core switches");
      expect(merged.shortNote).toBe("Rack 1");
      expect(v.status.pending).toBe(0);
    }

    // The server only ever saw ciphertext.
    const stored = [...server.collections.get(tabId)!.records.values()].map((r) => fromUtf8(r.data)).join();
    expect(stored).not.toContain("Core switches");

    // Trash syncs too.
    await a.trash(a.get(tabId, "p1")!);
    await a.sync();
    await b.sync();
    expect(b.get(tabId, "p1")!.deleted).toBe(true);
    a.close();
    b.close();
  });

  it("works from the local copy when the server is unreachable at start", async () => {
    const server = new FakeServer();
    const { keys } = await createAccountKeys("passphrase for offline", FAST);
    const userId = testUserId();
    const first = await device(server, keys, userId);
    const tabId = await first.createTab({ title: "Offline tab", position: "V", sort: "az" });
    first.close();

    server.online = false;
    const again = await device(server, keys, userId);
    expect(again.get<"tab">(tabId, tabId)?.data.title).toBe("Offline tab");
    expect(again.status.pending).toBe(1);
    again.close();
  });
});
