import {
  createAccountKeys,
  decodeBundle,
  encodeBundle,
  exportMaster,
  unlockWithMasterBytes,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  type KeyBundle,
  type UnlockedKeys,
} from "./crypto";
import { bytes } from "./encoding";
import type { DeviceUnlock, LocalStore, StoredKeys } from "./store";
import type { SyncApi } from "./syncApi";

/** How often the passphrase must be typed even when this device stays unlocked. */
export const PASSPHRASE_CHECK_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

/**
 * The account's key bundle: the local copy, refreshed from the server when it's reachable
 * (a passphrase changed on another device arrives this way).
 */
export async function loadKeys(store: LocalStore, api: SyncApi): Promise<StoredKeys | null> {
  const local = await store.getKeys();
  try {
    const remote = await api.getKeys();
    if (remote && remote.version !== local?.version) {
      const keys: StoredKeys = { bundle: remote.keyBundle, publicKey: remote.publicKey, version: remote.version };
      await store.setKeys(keys);
      return keys;
    }
  } catch {
    // Offline: the local copy is enough to unlock.
  }
  return local ?? null;
}

export async function setUpAccount(store: LocalStore, api: SyncApi, passphrase: string): Promise<{ keys: UnlockedKeys; recoveryKey: string }> {
  const created = await createAccountKeys(passphrase);
  const encoded = encodeBundle(created.bundle);
  const saved = await api.putKeys(encoded, created.publicKeySpki, 0);
  await store.setKeys({ bundle: encoded, publicKey: created.publicKeySpki, version: saved.version });
  await store.setMeta("passphraseCheckedAt", Date.now());
  return { keys: created.keys, recoveryKey: created.recoveryKey };
}

export function bundleOf(keys: StoredKeys): KeyBundle {
  return decodeBundle(keys.bundle);
}

export async function unlockPassphrase(store: LocalStore, stored: StoredKeys, passphrase: string): Promise<UnlockedKeys> {
  const keys = await unlockWithPassphrase(bundleOf(stored), bytes(stored.publicKey), passphrase);
  await store.setMeta("passphraseCheckedAt", Date.now());
  return keys;
}

export async function unlockRecovery(stored: StoredKeys, recoveryKey: string): Promise<UnlockedKeys> {
  return unlockWithRecoveryKey(bundleOf(stored), bytes(stored.publicKey), recoveryKey);
}

/** Saves a new key bundle (new passphrase or recovery key) here and on the server. */
export async function saveBundle(store: LocalStore, api: SyncApi, stored: StoredKeys, bundle: KeyBundle): Promise<StoredKeys> {
  const encoded = encodeBundle(bundle);
  const saved = await api.putKeys(encoded, stored.publicKey, stored.version);
  const next: StoredKeys = { bundle: encoded, publicKey: stored.publicKey, version: saved.version };
  await store.setKeys(next);
  return next;
}

// ---- "Keep unlocked on this device" ----

/**
 * Stores the master key wrapped with a non-extractable device key. Convenient, but anyone who
 * can use this browser profile can then open the app, so it's off by default and time-limited.
 */
export async function rememberDevice(store: LocalStore, keys: UnlockedKeys, days: number): Promise<void> {
  const deviceKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedMaster = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, deviceKey, await exportMaster(keys)));
  const unlock: DeviceUnlock = { deviceKey, iv, wrappedMaster, expiresAt: Date.now() + days * DAY };
  await store.setMeta("deviceUnlock", unlock);
}

export async function forgetDevice(store: LocalStore): Promise<void> {
  await store.deleteMeta("deviceUnlock");
}

export async function deviceUnlockExpiry(store: LocalStore): Promise<number | null> {
  const unlock = await store.getMeta<DeviceUnlock>("deviceUnlock");
  return unlock && unlock.expiresAt > Date.now() ? unlock.expiresAt : null;
}

/** Unlocks without the passphrase if this device was remembered, it hasn't expired, and the 90-day check isn't due. */
export async function tryDeviceUnlock(store: LocalStore, stored: StoredKeys): Promise<UnlockedKeys | null> {
  const unlock = await store.getMeta<DeviceUnlock>("deviceUnlock");
  if (!unlock) {
    return null;
  }
  const checkedAt = (await store.getMeta<number>("passphraseCheckedAt")) ?? 0;
  if (unlock.expiresAt < Date.now() || Date.now() - checkedAt > PASSPHRASE_CHECK_DAYS * DAY) {
    await forgetDevice(store);
    return null;
  }
  try {
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(unlock.iv) }, unlock.deviceKey, bytes(unlock.wrappedMaster));
    return await unlockWithMasterBytes(bytes(raw), bundleOf(stored), bytes(stored.publicKey));
  } catch {
    // The passphrase changed on another device since: the old master key still works, but be safe.
    await forgetDevice(store);
    return null;
  }
}
