import { exportMaster, unlockWithMasterBytes, type UnlockedKeys } from "./crypto";
import { bytes, utf8, type Bytes } from "./encoding";
import type { LocalStore, StoredKeys } from "./store";
import { bundleOf, PASSPHRASE_CHECK_DAYS } from "./unlock";

/**
 * Unlock with Windows Hello (or Touch ID, or a phone's screen lock), using the WebAuthn PRF extension.
 *
 * Setting it up creates a passkey for this site on this device. Each time it's used, the authenticator
 * checks your fingerprint, face or PIN and then returns a secret derived from the passkey and a salt kept
 * here. That secret only ever comes from the authenticator, so the master key it wraps can't be opened
 * from a copy of the browser's data. Nothing is sent to the server: the passkey isn't used to sign in.
 */
export interface HelloUnlock {
  credentialId: Uint8Array;
  /** Input to the passkey's PRF. Not secret on its own. */
  salt: Uint8Array;
  iv: Uint8Array;
  wrappedMaster: Uint8Array;
  createdAt: number;
}

const META_KEY = "helloUnlock";
const INFO = utf8("MyBookmarks Windows Hello unlock v1");
const AAD = utf8("mb1|hello-master");
const DAY = 24 * 60 * 60 * 1000;

/** The parts of navigator.credentials this uses; tests pass a fake authenticator. */
export type Credentials = Pick<CredentialsContainer, "create" | "get">;

export class HelloUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HelloUnavailableError";
  }
}

/** What to call it on this device. */
export function helloName(userAgent = globalThis.navigator?.userAgent ?? ""): string {
  if (/Windows/i.test(userAgent)) {
    return "Windows Hello";
  }
  if (/Mac OS X|Macintosh|iPhone|iPad/i.test(userAgent)) {
    return "Touch ID or Face ID";
  }
  return "your device's screen lock";
}

/** True when this device has a built-in authenticator that checks who you are. PRF support is only known at setup. */
export async function helloAvailable(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== "undefined" && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

export async function helloEnabled(store: LocalStore): Promise<boolean> {
  return (await store.getMeta<HelloUnlock>(META_KEY)) !== undefined;
}

export async function forgetHello(store: LocalStore): Promise<void> {
  await store.deleteMeta(META_KEY);
}

function prfFirst(credential: Credential | null): Bytes | null {
  const results = (credential as PublicKeyCredential | null)?.getClientExtensionResults().prf?.results?.first;
  return results ? bytes(results as ArrayBuffer) : null;
}

async function wrappingKey(prfOutput: Bytes): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", prfOutput, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: INFO },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function evaluate(credentials: Credentials, credentialId: Bytes, salt: Bytes, signal?: AbortSignal): Promise<Bytes> {
  const credential = await credentials.get({
    signal,
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rpId: location.hostname,
      allowCredentials: [{ type: "public-key", id: credentialId }],
      userVerification: "required",
      timeout: 60_000,
      extensions: { prf: { eval: { first: salt } } },
    },
  });
  const output = prfFirst(credential);
  if (!output) {
    throw new HelloUnavailableError("This browser didn't return the passkey's secret, so it can't be used to unlock.");
  }
  return output;
}

/** Creates the passkey and wraps the master key with its secret. Needs the vault unlocked. */
export async function setUpHello(
  store: LocalStore,
  keys: UnlockedKeys,
  user: { id: string; name: string; displayName: string },
  credentials: Credentials = navigator.credentials,
): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const created = (await credentials.create({
    publicKey: {
      rp: { name: "MyBookmarks", id: location.hostname },
      user: { id: utf8(user.id), name: user.name, displayName: user.displayName },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      timeout: 120_000,
      extensions: { prf: { eval: { first: salt } } },
    },
  })) as PublicKeyCredential | null;
  if (!created) {
    throw new HelloUnavailableError("No passkey was created.");
  }
  const prf = created.getClientExtensionResults().prf;
  if (prf?.enabled === false) {
    throw new HelloUnavailableError(`${helloName()} on this device can't be used to unlock: it doesn't support the passkey feature this needs (PRF).`);
  }
  const credentialId = bytes(created.rawId);
  // Some authenticators return the secret when the passkey is created; others only when it's used.
  const output = prfFirst(created) ?? (await evaluate(credentials, credentialId, salt));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedMaster = bytes(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD }, await wrappingKey(output), await exportMaster(keys)),
  );
  const unlock: HelloUnlock = { credentialId, salt, iv, wrappedMaster, createdAt: Date.now() };
  await store.setMeta(META_KEY, unlock);
}

/** Why Hello can't be used right now, or null when it can. */
export async function helloBlocked(store: LocalStore): Promise<string | null> {
  if (!(await helloEnabled(store))) {
    return "not set up";
  }
  const checkedAt = (await store.getMeta<number>("passphraseCheckedAt")) ?? 0;
  if (Date.now() - checkedAt > PASSPHRASE_CHECK_DAYS * DAY) {
    return `It's been ${PASSPHRASE_CHECK_DAYS} days: type your passphrase once so you don't forget it. ${helloName()} works again after that.`;
  }
  return null;
}

/** Asks the authenticator for the secret and opens the vault with it. */
export async function unlockWithHello(store: LocalStore, stored: StoredKeys, credentials: Credentials = navigator.credentials, signal?: AbortSignal): Promise<UnlockedKeys> {
  const unlock = await store.getMeta<HelloUnlock>(META_KEY);
  if (!unlock) {
    throw new HelloUnavailableError(`${helloName()} isn't set up on this device.`);
  }
  const output = await evaluate(credentials, bytes(unlock.credentialId), bytes(unlock.salt), signal);
  let raw: ArrayBuffer;
  try {
    raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(unlock.iv), additionalData: AAD }, await wrappingKey(output), bytes(unlock.wrappedMaster));
  } catch {
    throw new HelloUnavailableError(`That passkey didn't open your bookmarks. Unlock with your passphrase, then set up ${helloName()} again in Settings.`);
  }
  return unlockWithMasterBytes(bytes(raw), bundleOf(stored), bytes(stored.publicKey));
}

/** True when the user closed or cancelled the prompt (not a failure worth reporting). */
export function wasCancelled(error: unknown): boolean {
  return error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "AbortError");
}
