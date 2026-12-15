// @vitest-environment node
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { createAccountKeys, exportMaster } from "./crypto";
import { bytes, concat } from "./encoding";
import { forgetHello, helloBlocked, helloEnabled, helloName, setUpHello, unlockWithHello, type Credentials } from "./hello";
import { LocalStore, type StoredKeys } from "./store";
import { encodeBundle } from "./crypto";

const FAST = { alg: "argon2id" as const, memoryKiB: 1024, iterations: 1, parallelism: 1 };
globalThis.location ??= { hostname: "localhost" } as Location;

/** A fake authenticator: PRF(salt) = SHA-256(secret || salt), like hmac-secret but simpler. */
function fakeAuthenticator(options: { prfAtCreate?: boolean; prf?: boolean } = {}) {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const id = crypto.getRandomValues(new Uint8Array(16));
  const calls = { create: 0, get: 0, lastGet: null as CredentialRequestOptions | null };
  const prfOf = async (salt: BufferSource) => crypto.subtle.digest("SHA-256", concat(secret, bytes(salt as ArrayBuffer)));
  const credential = (results: Record<string, unknown>) =>
    ({ rawId: id.buffer, getClientExtensionResults: () => ({ prf: results }) }) as unknown as PublicKeyCredential;
  const creds: Credentials = {
    async create(opts?: CredentialCreationOptions) {
      calls.create++;
      if (options.prf === false) {
        return credential({ enabled: false });
      }
      const salt = opts!.publicKey!.extensions!.prf!.eval!.first;
      return credential(options.prfAtCreate ? { enabled: true, results: { first: await prfOf(salt) } } : { enabled: true });
    },
    async get(opts?: CredentialRequestOptions) {
      calls.get++;
      calls.lastGet = opts ?? null;
      const allowed = bytes(opts!.publicKey!.allowCredentials![0]!.id as ArrayBuffer);
      if (allowed.join() !== id.join()) {
        throw new DOMException("Unknown credential", "NotAllowedError");
      }
      return credential({ results: { first: await prfOf(opts!.publicKey!.extensions!.prf!.eval!.first) } });
    },
  };
  return { creds, calls };
}

async function account(name: string) {
  const created = await createAccountKeys("a passphrase for tests", FAST);
  const store = await LocalStore.open(name);
  const stored: StoredKeys = { bundle: encodeBundle(created.bundle), publicKey: created.publicKeySpki, version: 1 };
  await store.setKeys(stored);
  await store.setMeta("passphraseCheckedAt", Date.now());
  return { store, stored, keys: created.keys };
}
const user = { id: "user-1", name: "me@example.com", displayName: "Me" };

describe("Windows Hello unlock", () => {
  it("unlocks with the passkey's secret, asking for it at use when creation didn't return it", async () => {
    const { store, stored, keys } = await account("hello-1");
    const { creds, calls } = fakeAuthenticator();
    await setUpHello(store, keys, user, creds);
    expect(calls.get).toBe(1); // the secret wasn't returned at creation
    expect(await helloEnabled(store)).toBe(true);
    expect(await helloBlocked(store)).toBeNull();

    const unlocked = await unlockWithHello(store, stored, creds);
    expect(bytes(await exportMaster(unlocked)).join()).toBe(bytes(await exportMaster(keys)).join());
    expect(calls.lastGet!.publicKey!.userVerification).toBe("required");
  });

  it("uses the secret returned at creation when there is one", async () => {
    const { store, stored, keys } = await account("hello-2");
    const { creds, calls } = fakeAuthenticator({ prfAtCreate: true });
    await setUpHello(store, keys, user, creds);
    expect(calls.get).toBe(0);
    await expect(unlockWithHello(store, stored, creds)).resolves.toBeTruthy();
  });

  it("stores only the wrapped master key, never the key itself", async () => {
    const { store, keys } = await account("hello-3");
    await setUpHello(store, keys, user, fakeAuthenticator().creds);
    const saved = JSON.stringify(await store.getMeta("helloUnlock"), (_k, v) => (v instanceof Uint8Array ? Array.from(v) : v));
    const master = Array.from(bytes(await exportMaster(keys))).join(",");
    expect(saved).not.toContain(master);
  });

  it("refuses a different passkey, and an authenticator without PRF", async () => {
    const { store, stored, keys } = await account("hello-4");
    await setUpHello(store, keys, user, fakeAuthenticator().creds);
    await expect(unlockWithHello(store, stored, fakeAuthenticator().creds)).rejects.toThrow();

    const other = await account("hello-5");
    await expect(setUpHello(other.store, other.keys, user, fakeAuthenticator({ prf: false }).creds)).rejects.toThrow(/PRF/);
    expect(await helloEnabled(other.store)).toBe(false);
  });

  it("waits for the passphrase when the 90-day check is due, and can be turned off", async () => {
    const { store, keys } = await account("hello-6");
    await setUpHello(store, keys, user, fakeAuthenticator().creds);
    await store.setMeta("passphraseCheckedAt", Date.now() - 91 * 24 * 60 * 60 * 1000);
    expect(await helloBlocked(store)).toMatch(/90 days/);
    await forgetHello(store);
    expect(await helloEnabled(store)).toBe(false);
  });

  it("names the feature for the device", () => {
    expect(helloName("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Windows Hello");
    expect(helloName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("Touch ID or Face ID");
    expect(helloName("Mozilla/5.0 (X11; Linux x86_64)")).toBe("your device's screen lock");
  });
});
