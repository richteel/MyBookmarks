import { argon2id } from "hash-wasm";
import { type Bytes, bytes, concat, fromBase32, fromBase64, fromUtf8, randomBytes, toBase32, toBase64, utf8 } from "./encoding";

/**
 * All encryption happens here, in the browser. The server only ever receives the outputs.
 *
 * - The account master key (random, 256-bit) protects everything else.
 * - It is stored twice in the key bundle: sealed with a key derived from the passphrase
 *   (Argon2id), and sealed with a key derived from the recovery key (HKDF).
 * - Each collection (tab) has its own random key, sealed with the master key.
 * - Records are AES-256-GCM encrypted with their collection key. The collection, record ID
 *   and type are bound in as additional data, so the server can't swap ciphertexts around.
 */

const FORMAT = 1;
const IV_LENGTH = 12;
const RECOVERY_KEY_BYTES = 32;

export interface KdfParams {
  alg: "argon2id";
  salt: string;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
}

/** Argon2id settings: 64 MiB and 3 passes takes about a second in a browser. */
export const DEFAULT_KDF: Omit<KdfParams, "salt"> = { alg: "argon2id", memoryKiB: 65536, iterations: 3, parallelism: 1 };

interface Sealed {
  iv: string;
  ct: string;
}

/** What the server stores (as opaque bytes). Readable only with the passphrase or recovery key. */
export interface KeyBundle {
  v: 1;
  kdf: KdfParams;
  byPassphrase: Sealed;
  byRecovery: Sealed;
  privateKey: Sealed;
  createdAt: string;
}

/** The unlocked keys. They live only in memory. */
export interface UnlockedKeys {
  master: CryptoKey;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

export class WrongKeyError extends Error {
  constructor(message = "That passphrase or recovery key is not correct.") {
    super(message);
    this.name = "WrongKeyError";
  }
}


async function importAes(raw: Bytes, extractable = false): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, extractable, ["encrypt", "decrypt"]);
}

async function seal(key: CryptoKey, plain: Bytes, aad: string): Promise<Sealed> {
  const iv = randomBytes(IV_LENGTH);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(aad) }, key, plain);
  return { iv: toBase64(iv), ct: toBase64(bytes(ct)) };
}

async function open(key: CryptoKey, sealed: Sealed, aad: string): Promise<Bytes> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(sealed.iv), additionalData: utf8(aad) },
      key,
      fromBase64(sealed.ct),
    );
    return bytes(plain);
  } catch {
    throw new WrongKeyError();
  }
}

async function passphraseKey(passphrase: string, kdf: KdfParams): Promise<CryptoKey> {
  const raw = await argon2id({
    password: passphrase.normalize("NFKC"),
    salt: fromBase64(kdf.salt),
    parallelism: kdf.parallelism,
    iterations: kdf.iterations,
    memorySize: kdf.memoryKiB,
    hashLength: 32,
    outputType: "binary",
  });
  return importAes(bytes(raw));
}

async function recoveryWrappingKey(recoveryKey: string): Promise<CryptoKey> {
  const raw = fromBase32(recoveryKey);
  if (raw.length !== RECOVERY_KEY_BYTES) {
    throw new WrongKeyError("A recovery key has 52 letters and digits. Check what you typed.");
  }
  const base = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: utf8("mybookmarks recovery v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Formats a recovery key as groups of four: ABCD-EFGH-… */
export function formatRecoveryKey(raw: Uint8Array): string {
  return toBase32(raw).match(/.{1,4}/g)!.join("-");
}

export interface NewAccountKeys {
  keys: UnlockedKeys;
  bundle: KeyBundle;
  recoveryKey: string;
  publicKeySpki: Bytes;
}

/** Creates the account's keys the first time. The recovery key is shown to the user once. */
export async function createAccountKeys(passphrase: string, kdf = DEFAULT_KDF): Promise<NewAccountKeys> {
  const masterRaw = randomBytes(32);
  const master = await importAes(masterRaw, true);
  const recoveryRaw = randomBytes(RECOVERY_KEY_BYTES);
  const recoveryKey = formatRecoveryKey(recoveryRaw);

  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey", "deriveBits"]);
  const privatePkcs8 = bytes(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const publicKeySpki = bytes(await crypto.subtle.exportKey("spki", pair.publicKey));

  const params: KdfParams = { ...kdf, salt: toBase64(randomBytes(16)) };
  const bundle: KeyBundle = {
    v: 1,
    kdf: params,
    byPassphrase: await seal(await passphraseKey(passphrase, params), masterRaw, "mb1|master"),
    byRecovery: await seal(await recoveryWrappingKey(recoveryKey), masterRaw, "mb1|master"),
    privateKey: await seal(master, privatePkcs8, "mb1|private"),
    createdAt: new Date().toISOString(),
  };

  return { keys: { master, privateKey: pair.privateKey, publicKey: pair.publicKey }, bundle, recoveryKey, publicKeySpki };
}

async function unlockWithMaster(masterRaw: Bytes, bundle: KeyBundle, publicKeySpki: Bytes): Promise<UnlockedKeys> {
  const master = await importAes(masterRaw, true);
  const privatePkcs8 = await open(master, bundle.privateKey, "mb1|private");
  const privateKey = await crypto.subtle.importKey("pkcs8", privatePkcs8, { name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveKey",
    "deriveBits",
  ]);
  const publicKey = await crypto.subtle.importKey("spki", publicKeySpki, { name: "ECDH", namedCurve: "P-256" }, true, []);
  return { master, privateKey, publicKey };
}

export async function unlockWithPassphrase(bundle: KeyBundle, publicKeySpki: Bytes, passphrase: string): Promise<UnlockedKeys> {
  const masterRaw = await open(await passphraseKey(passphrase, bundle.kdf), bundle.byPassphrase, "mb1|master");
  return unlockWithMaster(masterRaw, bundle, publicKeySpki);
}

export async function unlockWithRecoveryKey(bundle: KeyBundle, publicKeySpki: Bytes, recoveryKey: string): Promise<UnlockedKeys> {
  const masterRaw = await open(await recoveryWrappingKey(recoveryKey), bundle.byRecovery, "mb1|master");
  return unlockWithMaster(masterRaw, bundle, publicKeySpki);
}

/** Returns a new bundle that opens with a new passphrase. The data itself is not re-encrypted. */
export async function changePassphrase(bundle: KeyBundle, keys: UnlockedKeys, newPassphrase: string, kdf = DEFAULT_KDF): Promise<KeyBundle> {
  const masterRaw = bytes(await crypto.subtle.exportKey("raw", keys.master));
  const params: KdfParams = { ...kdf, salt: toBase64(randomBytes(16)) };
  return { ...bundle, kdf: params, byPassphrase: await seal(await passphraseKey(newPassphrase, params), masterRaw, "mb1|master") };
}

/** Returns a new bundle with a new recovery key (the old one stops working). */
export async function replaceRecoveryKey(bundle: KeyBundle, keys: UnlockedKeys): Promise<{ bundle: KeyBundle; recoveryKey: string }> {
  const masterRaw = bytes(await crypto.subtle.exportKey("raw", keys.master));
  const recoveryKey = formatRecoveryKey(randomBytes(RECOVERY_KEY_BYTES));
  return { bundle: { ...bundle, byRecovery: await seal(await recoveryWrappingKey(recoveryKey), masterRaw, "mb1|master") }, recoveryKey };
}

export function encodeBundle(bundle: KeyBundle): Bytes {
  return utf8(JSON.stringify(bundle));
}

export function decodeBundle(data: Uint8Array): KeyBundle {
  const bundle = JSON.parse(fromUtf8(data)) as KeyBundle;
  if (bundle.v !== 1) {
    throw new Error(`Unsupported key bundle version ${String(bundle.v)}.`);
  }
  return bundle;
}

/** Exports the master key so a device key can wrap it ("keep unlocked on this device"). */
export async function exportMaster(keys: UnlockedKeys): Promise<Bytes> {
  return bytes(await crypto.subtle.exportKey("raw", keys.master));
}

export async function unlockWithMasterBytes(masterRaw: Bytes, bundle: KeyBundle, publicKeySpki: Bytes): Promise<UnlockedKeys> {
  return unlockWithMaster(masterRaw, bundle, publicKeySpki);
}

// ---- Collection keys and records ----

function binarySeal(iv: Bytes, ct: ArrayBuffer): Bytes {
  return concat(Uint8Array.of(FORMAT), iv, new Uint8Array(ct));
}

function binaryOpen(data: Uint8Array): { iv: Bytes; ct: Bytes } {
  if (data[0] !== FORMAT || data.length < 1 + IV_LENGTH + 16) {
    throw new Error("Unknown or damaged encrypted data.");
  }
  return { iv: bytes(data.subarray(1, 1 + IV_LENGTH)), ct: bytes(data.subarray(1 + IV_LENGTH)) };
}

export async function newCollectionKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function wrapCollectionKey(master: CryptoKey, collectionId: string, key: CryptoKey): Promise<Bytes> {
  const raw = bytes(await crypto.subtle.exportKey("raw", key));
  const iv = randomBytes(IV_LENGTH);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(`mb1|ck|${collectionId}`) }, master, raw);
  return binarySeal(iv, ct);
}

export async function unwrapCollectionKey(master: CryptoKey, collectionId: string, wrapped: Uint8Array): Promise<CryptoKey> {
  const { iv, ct } = binaryOpen(wrapped);
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: utf8(`mb1|ck|${collectionId}`) }, master, ct);
  // Extractable so it can be re-wrapped for another account when sharing.
  return importAes(bytes(raw), true);
}

function recordAad(collectionId: string, recordId: string, type: string): Bytes {
  return utf8(`mb1|rec|${collectionId}|${recordId}|${type}`);
}

export async function encryptRecord(key: CryptoKey, collectionId: string, recordId: string, type: string, value: unknown): Promise<Bytes> {
  const iv = randomBytes(IV_LENGTH);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: recordAad(collectionId, recordId, type) },
    key,
    utf8(JSON.stringify(value)),
  );
  return binarySeal(iv, ct);
}

export async function decryptRecord<T>(key: CryptoKey, collectionId: string, recordId: string, type: string, data: Uint8Array): Promise<T> {
  const { iv, ct } = binaryOpen(data);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: recordAad(collectionId, recordId, type) }, key, ct);
  return JSON.parse(fromUtf8(new Uint8Array(plain))) as T;
}

// ---- Passphrase-protected files (exports) ----

/** Encrypts a file with its own passphrase. Format: "MBX1" + JSON header line + ciphertext. */
export async function encryptWithPassphrase(passphrase: string, plain: Bytes, kdf = DEFAULT_KDF): Promise<Bytes> {
  const params: KdfParams = { ...kdf, salt: toBase64(randomBytes(16)) };
  const key = await passphraseKey(passphrase, params);
  const sealed = await seal(key, plain, "mb1|export");
  return utf8(JSON.stringify({ format: "mybookmarks-export", v: 1, kdf: params, ...sealed }));
}

export async function decryptWithPassphrase(passphrase: string, file: Uint8Array): Promise<Bytes> {
  const parsed = JSON.parse(fromUtf8(file)) as { format?: string; v?: number; kdf: KdfParams } & Sealed;
  if (parsed.format !== "mybookmarks-export" || parsed.v !== 1) {
    throw new Error("This isn't a MyBookmarks encrypted export.");
  }
  return open(await passphraseKey(passphrase, parsed.kdf), parsed, "mb1|export");
}
