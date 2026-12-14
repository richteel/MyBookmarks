import { type Bytes, bytes, concat, utf8 } from "./encoding";

/**
 * Sharing a tab: its collection key is encrypted for the other account's public key (ECDH P-256
 * with a one-time key, then AES-GCM). The server passes it along but can't open it.
 * Format: 0x02 | ephemeral public key (65 bytes) | IV (12) | ciphertext.
 */

const FORMAT = 2;
const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;

async function sharedAesKey(privateKey: CryptoKey, publicKey: CryptoKey, collectionId: string): Promise<CryptoKey> {
  const secret = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: utf8(`mb1|share|${collectionId}`) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function isSharedWrap(wrapped: Uint8Array): boolean {
  return wrapped[0] === FORMAT;
}

export async function wrapForRecipient(collectionKey: CryptoKey, recipientSpki: Uint8Array, collectionId: string): Promise<Bytes> {
  const recipient = await crypto.subtle.importKey("spki", bytes(recipientSpki), ECDH, false, []);
  const ephemeral = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  const aes = await sharedAesKey(ephemeral.privateKey, recipient, collectionId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = await crypto.subtle.exportKey("raw", collectionKey);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, raw);
  const ephemeralRaw = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));
  return concat(Uint8Array.of(FORMAT), ephemeralRaw, iv, new Uint8Array(ct));
}

export async function unwrapSharedKey(privateKey: CryptoKey, collectionId: string, wrapped: Uint8Array): Promise<CryptoKey> {
  if (wrapped[0] !== FORMAT || wrapped.length < 1 + 65 + 12 + 16) {
    throw new Error("Unknown shared key format.");
  }
  const ephemeral = await crypto.subtle.importKey("raw", bytes(wrapped.subarray(1, 66)), ECDH, false, []);
  const aes = await sharedAesKey(privateKey, ephemeral, collectionId);
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(wrapped.subarray(66, 78)) }, aes, bytes(wrapped.subarray(78)));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
}
