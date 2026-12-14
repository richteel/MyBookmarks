import { type DBSchema, type IDBPDatabase, openDB } from "idb";

/**
 * The browser's own copy of the account, in IndexedDB. It holds exactly what the server holds:
 * ciphertext. Nothing here is readable without unlocking, so copying the browser profile, its
 * backups or the files on disk reveals nothing.
 */

export interface StoredCollection {
  id: string;
  ownerId: string;
  role: "Viewer" | "Editor" | "Owner";
  wrappedKey: Uint8Array;
  lastSeq: number;
  /** Created on this device but not yet on the server. */
  pendingCreate?: boolean;
}

export interface StoredRecord {
  collectionId: string;
  id: string;
  type: string;
  /** The server version this copy is based on (0 if the server doesn't have it yet). */
  version: number;
  seq: number;
  deleted: boolean;
  data: Uint8Array;
}

export interface OutboxEntry {
  collectionId: string;
  id: string;
  type: string;
  baseVersion: number;
  deleted: boolean;
  data: Uint8Array;
  /** The server copy this edit started from, for a field-by-field merge if someone else changed it too. */
  baseData?: Uint8Array;
  /** Changes on every edit, so a push result only clears the entry it actually sent. */
  token: string;
}

export interface StoredKeys {
  bundle: Uint8Array;
  publicKey: Uint8Array;
  version: number;
}

export interface DeviceUnlock {
  /** A non-extractable key that never leaves this browser. */
  deviceKey: CryptoKey;
  iv: Uint8Array;
  wrappedMaster: Uint8Array;
  expiresAt: number;
}

interface VaultSchema extends DBSchema {
  meta: { key: string; value: unknown };
  collections: { key: string; value: StoredCollection };
  records: { key: [string, string]; value: StoredRecord; indexes: { byCollection: string } };
  outbox: { key: [string, string]; value: OutboxEntry; indexes: { byCollection: string } };
}

export class LocalStore {
  private constructor(private readonly db: IDBPDatabase<VaultSchema>) {}

  /** One database per account, so several accounts in one browser profile never mix. */
  static async open(userId: string): Promise<LocalStore> {
    const db = await openDB<VaultSchema>(`mybookmarks-${userId}`, 1, {
      upgrade(database) {
        database.createObjectStore("meta");
        database.createObjectStore("collections", { keyPath: "id" });
        const records = database.createObjectStore("records", { keyPath: ["collectionId", "id"] });
        records.createIndex("byCollection", "collectionId");
        const outbox = database.createObjectStore("outbox", { keyPath: ["collectionId", "id"] });
        outbox.createIndex("byCollection", "collectionId");
      },
    });
    return new LocalStore(db);
  }

  close(): void {
    this.db.close();
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    return (await this.db.get("meta", key)) as T | undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.db.put("meta", value, key);
  }

  async deleteMeta(key: string): Promise<void> {
    await this.db.delete("meta", key);
  }

  getKeys = () => this.getMeta<StoredKeys>("keys");
  setKeys = (keys: StoredKeys) => this.setMeta("keys", keys);

  async getCursors(): Promise<Record<string, number>> {
    return (await this.getMeta<Record<string, number>>("cursors")) ?? {};
  }

  setCursors = (cursors: Record<string, number>) => this.setMeta("cursors", cursors);

  allCollections = () => this.db.getAll("collections");
  putCollection = (collection: StoredCollection) => this.db.put("collections", collection);

  async deleteCollection(id: string): Promise<void> {
    const tx = this.db.transaction(["collections", "records", "outbox"], "readwrite");
    await tx.objectStore("collections").delete(id);
    for (const store of ["records", "outbox"] as const) {
      const index = tx.objectStore(store).index("byCollection");
      for (let cursor = await index.openCursor(id); cursor; cursor = await cursor.continue()) {
        await cursor.delete();
      }
    }
    await tx.done;
  }

  allRecords = () => this.db.getAll("records");
  recordsIn = (collectionId: string) => this.db.getAllFromIndex("records", "byCollection", collectionId);
  getRecord = (collectionId: string, id: string) => this.db.get("records", [collectionId, id]);

  async putRecords(records: StoredRecord[]): Promise<void> {
    const tx = this.db.transaction("records", "readwrite");
    await Promise.all([...records.map((r) => tx.store.put(r)), tx.done]);
  }

  /** Saves a local edit: the new local copy and the matching outbox entry, together. */
  async saveLocalEdit(record: StoredRecord, entry: OutboxEntry): Promise<void> {
    const tx = this.db.transaction(["records", "outbox"], "readwrite");
    await Promise.all([tx.objectStore("records").put(record), tx.objectStore("outbox").put(entry), tx.done]);
  }

  allOutbox = () => this.db.getAll("outbox");
  outboxCount = () => this.db.count("outbox");
  getOutbox = (collectionId: string, id: string) => this.db.get("outbox", [collectionId, id]);

  /** Removes an outbox entry only if it is still the version that was sent. */
  async clearOutboxIf(collectionId: string, id: string, token: string): Promise<boolean> {
    const tx = this.db.transaction("outbox", "readwrite");
    const current = await tx.store.get([collectionId, id]);
    let cleared = false;
    if (current?.token === token) {
      await tx.store.delete([collectionId, id]);
      cleared = true;
    }
    await tx.done;
    return cleared;
  }

  /** Erases this account's copy from this browser (sign-out "forget this device"). */
  static async erase(userId: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(`mybookmarks-${userId}`);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("Could not delete the local copy."));
      request.onblocked = () => resolve();
    });
  }
}
