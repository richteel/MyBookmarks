/**
 * Asks the browser to keep this site's storage (IndexedDB and the app cache) even when the device
 * is short of space, instead of clearing it like other site data. Without this, changes still
 * waiting to sync could be lost. Browsers decide for themselves: Chrome and Edge usually grant it
 * to sites you use often or have installed, Firefox may ask, and Safari decides from how the site is used.
 * Never throws; returns whether storage is now persistent.
 */
export async function requestPersistentStorage(storage: StorageManager | null | undefined = globalThis.navigator?.storage): Promise<boolean> {
  try {
    if (!storage?.persist) {
      return false;
    }
    if (storage.persisted && (await storage.persisted())) {
      return true;
    }
    return await storage.persist();
  } catch {
    return false;
  }
}
