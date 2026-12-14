import { decryptRecord, encryptRecord, newCollectionKey, unwrapCollectionKey, wrapCollectionKey, type UnlockedKeys } from "./crypto";
import { uuidv7 } from "./ids";
import type { Item, Payload, RecordType, RecordTypes } from "./model";
import { isSharedWrap, unwrapSharedKey, wrapForRecipient } from "./sharing";
import type { LocalStore, OutboxEntry, StoredCollection, StoredRecord } from "./store";
import type { RecordEnvelope, SyncApi } from "./syncApi";

export type SyncState = "idle" | "syncing" | "offline" | "error";

export interface SyncStatus {
  state: SyncState;
  pending: number;
  lastSynced?: string;
  error?: string;
}

const PUSH_BATCH = 200;
const key = (collectionId: string, id: string) => `${collectionId}/${id}`;

/** Merges a local edit with someone else's: fields only we changed keep our value, the rest take theirs. */
export function mergePayloads(base: Payload | undefined, local: Payload, server: Payload): Payload {
  const baseData = (base?.data ?? {}) as unknown as Record<string, unknown>;
  const localData = local.data as unknown as Record<string, unknown>;
  const serverData = server.data as unknown as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...serverData };
  for (const field of Object.keys(localData)) {
    if (JSON.stringify(localData[field]) !== JSON.stringify(baseData[field])) {
      merged[field] = localData[field];
    }
  }
  const deletedAt = local.deletedAt !== base?.deletedAt ? local.deletedAt : server.deletedAt;
  return { data: merged as unknown as Payload["data"], deletedAt };
}

/**
 * The account's data, decrypted in memory, kept in step with the encrypted local copy and the
 * server. Edits are saved locally first (so they work offline) and queued in the outbox.
 */
export class Vault {
  private readonly items = new Map<string, Item>();
  private readonly collectionKeys = new Map<string, CryptoKey>();
  private readonly listeners = new Set<() => void>();
  private readonly statusListeners = new Set<(status: SyncStatus) => void>();
  private syncing: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private revision = 0;
  status: SyncStatus = { state: "idle", pending: 0 };

  constructor(
    readonly userId: string,
    private readonly store: LocalStore,
    private readonly api: SyncApi,
    private readonly keys: UnlockedKeys,
  ) {}

  /** Decrypts the local copy into memory. Works offline. */
  async load(): Promise<void> {
    for (const collection of await this.store.allCollections()) {
      await this.loadCollectionKey(collection);
    }
    for (const record of await this.store.allRecords()) {
      await this.decryptInto(record.collectionId, record.id, record.type, record.deleted, record.data);
    }
    this.status = { ...this.status, pending: await this.store.outboxCount() };
    this.changed();
  }

  close(): void {
    clearTimeout(this.timer);
    this.listeners.clear();
    this.statusListeners.clear();
    this.store.close();
  }

  // ---- Reading ----

  /** Increases on every change, so views can memoize on it. */
  get version(): number {
    return this.revision;
  }

  all<T extends RecordType>(type: T, includeDeleted = false): Item<T>[] {
    const out: Item<T>[] = [];
    for (const item of this.items.values()) {
      if (item.type === type && (includeDeleted || !item.deleted)) {
        out.push(item as Item<T>);
      }
    }
    return out;
  }

  get<T extends RecordType>(collectionId: string, id: string): Item<T> | undefined {
    return this.items.get(key(collectionId, id)) as Item<T> | undefined;
  }

  canEdit(collectionId: string): boolean {
    return this.collectionRole(collectionId) !== "Viewer";
  }

  private roles = new Map<string, StoredCollection["role"]>();

  collectionRole(collectionId: string): StoredCollection["role"] {
    return this.roles.get(collectionId) ?? "Owner";
  }

  /** Encrypts this tab's key for another account's public key, so they can open it. */
  async shareKeyFor(collectionId: string, recipientPublicKey: Uint8Array): Promise<Uint8Array> {
    const key = this.collectionKeys.get(collectionId);
    if (!key) {
      throw new Error("This tab isn't unlocked on this device.");
    }
    return wrapForRecipient(key, recipientPublicKey, collectionId);
  }

  /** True once the server knows about this tab (a new tab must sync before it can be shared). */
  async isOnServer(collectionId: string): Promise<boolean> {
    const collection = (await this.store.allCollections()).find((c) => c.id === collectionId);
    return !!collection && !collection.pendingCreate;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (status: SyncStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  // ---- Writing ----

  /** Creates a new tab: a new collection with its own key. */
  async createTab(data: RecordTypes["tab"]): Promise<string> {
    const id = uuidv7();
    const collectionKey = await newCollectionKey();
    const wrappedKey = await wrapCollectionKey(this.keys.master, id, collectionKey);
    await this.store.putCollection({ id, ownerId: this.userId, role: "Owner", wrappedKey, lastSeq: 0, pendingCreate: true });
    this.collectionKeys.set(id, collectionKey);
    this.roles.set(id, "Owner");
    await this.save(id, id, "tab", data);
    return id;
  }

  /** Saves a record locally and queues it for the server. */
  async save<T extends RecordType>(collectionId: string, id: string, type: T, data: RecordTypes[T], deletedAt?: string): Promise<void> {
    await this.saveMany([{ collectionId, id, type, data, deletedAt }]);
  }

  async saveMany(changes: { collectionId: string; id: string; type: RecordType; data: RecordTypes[RecordType]; deletedAt?: string }[]): Promise<void> {
    for (const change of changes) {
      const collectionKey = this.collectionKeys.get(change.collectionId);
      if (!collectionKey) {
        throw new Error("That tab isn't available on this device.");
      }
      if (!this.canEdit(change.collectionId)) {
        throw new Error("This tab is shared with you as view only.");
      }
      const payload: Payload = { data: change.data, deletedAt: change.deletedAt };
      const data = await encryptRecord(collectionKey, change.collectionId, change.id, change.type, payload);
      const existing = await this.store.getRecord(change.collectionId, change.id);
      const queued = await this.store.getOutbox(change.collectionId, change.id);
      const deleted = change.deletedAt !== undefined;
      const record: StoredRecord = {
        collectionId: change.collectionId,
        id: change.id,
        type: change.type,
        version: existing?.version ?? 0,
        seq: existing?.seq ?? 0,
        deleted,
        data,
      };
      const entry: OutboxEntry = {
        collectionId: change.collectionId,
        id: change.id,
        type: change.type,
        baseVersion: queued ? queued.baseVersion : record.version,
        baseData: queued ? queued.baseData : existing && existing.version > 0 ? existing.data : undefined,
        deleted,
        data,
        token: uuidv7(),
      };
      await this.store.saveLocalEdit(record, entry);
      this.items.set(key(change.collectionId, change.id), {
        collectionId: change.collectionId,
        id: change.id,
        type: change.type,
        data: change.data,
        deleted,
        deletedAt: change.deletedAt,
      });
    }
    this.status = { ...this.status, pending: await this.store.outboxCount() };
    this.emitStatus();
    this.changed();
    this.scheduleSync(800);
  }

  /** Moves a record to the trash. It stays restorable for 30 days. */
  async trash(item: Item): Promise<void> {
    await this.save(item.collectionId, item.id, item.type, item.data, new Date().toISOString());
  }

  async restore(item: Item): Promise<void> {
    await this.save(item.collectionId, item.id, item.type, item.data);
  }

  /** Deletes a whole tab everywhere. Only the owner can. */
  async deleteTabForever(collectionId: string): Promise<void> {
    const collection = (await this.store.allCollections()).find((c) => c.id === collectionId);
    if (collection && !collection.pendingCreate) {
      await this.api.deleteCollection(collectionId);
    }
    await this.store.deleteCollection(collectionId);
    for (const k of [...this.items.keys()]) {
      if (k.startsWith(`${collectionId}/`)) {
        this.items.delete(k);
      }
    }
    this.collectionKeys.delete(collectionId);
    this.changed();
  }

  // ---- Sync ----

  scheduleSync(delayMs = 0): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), delayMs);
  }

  /** Pushes the outbox, then pulls everything new. Safe to call any time; calls overlap into one. */
  async sync(): Promise<void> {
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    this.syncing = (async () => {
      do {
        this.again = false;
        this.setStatus({ state: "syncing" });
        try {
          await this.push();
          await this.pull();
          this.setStatus({ state: "idle", lastSynced: new Date().toISOString(), error: undefined, pending: await this.store.outboxCount() });
        } catch (error) {
          const offline = !navigator.onLine || error instanceof TypeError;
          this.setStatus({
            state: offline ? "offline" : "error",
            error: offline ? undefined : error instanceof Error ? error.message : String(error),
            pending: await this.store.outboxCount(),
          });
          return;
        }
      } while (this.again);
    })().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async push(): Promise<void> {
    const collections = new Map((await this.store.allCollections()).map((c) => [c.id, c]));
    for (const collection of collections.values()) {
      if (collection.pendingCreate) {
        await this.api.createCollection(collection.id, collection.wrappedKey);
        await this.store.putCollection({ ...collection, pendingCreate: false });
      }
    }

    for (let round = 0; round < 5; round++) {
      const outbox = await this.store.allOutbox();
      if (outbox.length === 0) {
        return;
      }
      const byCollection = new Map<string, OutboxEntry[]>();
      for (const entry of outbox) {
        if (!collections.has(entry.collectionId)) {
          // The collection is gone (deleted or access removed): nothing to send it to.
          await this.store.clearOutboxIf(entry.collectionId, entry.id, entry.token);
          continue;
        }
        byCollection.set(entry.collectionId, [...(byCollection.get(entry.collectionId) ?? []), entry]);
      }
      let conflicts = 0;
      for (const [collectionId, entries] of byCollection) {
        for (let i = 0; i < entries.length; i += PUSH_BATCH) {
          conflicts += await this.pushBatch(collectionId, entries.slice(i, i + PUSH_BATCH));
        }
      }
      if (conflicts === 0) {
        return;
      }
    }
  }

  /** Returns how many conflicts were merged (they're queued again for the next round). */
  private async pushBatch(collectionId: string, entries: OutboxEntry[]): Promise<number> {
    const result = await this.api.push(
      collectionId,
      entries.map((e) => ({ id: e.id, type: e.type, baseVersion: e.baseVersion, deleted: e.deleted, data: e.data })),
    );
    let conflicts = 0;
    for (const outcome of result.results) {
      const sent = entries.find((e) => e.id === outcome.id);
      if (!sent) {
        continue;
      }
      if (outcome.status === "Accepted") {
        await this.accepted(sent, outcome.version, outcome.seq);
      } else {
        conflicts++;
        await this.mergeConflict(sent, outcome.current);
      }
    }
    return conflicts;
  }

  private async accepted(sent: OutboxEntry, version: number, seq: number): Promise<void> {
    const cleared = await this.store.clearOutboxIf(sent.collectionId, sent.id, sent.token);
    if (cleared) {
      await this.store.putRecords([{ collectionId: sent.collectionId, id: sent.id, type: sent.type, version, seq, deleted: sent.deleted, data: sent.data }]);
      return;
    }
    // Edited again while the push was in flight: the newer edit now builds on what we just sent.
    const newer = await this.store.getOutbox(sent.collectionId, sent.id);
    const current = await this.store.getRecord(sent.collectionId, sent.id);
    if (newer && current) {
      await this.store.saveLocalEdit({ ...current, version, seq }, { ...newer, baseVersion: version, baseData: sent.data });
    }
  }

  private async mergeConflict(sent: OutboxEntry, server: RecordEnvelope | null): Promise<void> {
    const collectionKey = this.collectionKeys.get(sent.collectionId);
    if (!collectionKey) {
      return;
    }
    if (!server) {
      // The server no longer has it: send it again as new.
      await this.store.saveLocalEdit(
        { collectionId: sent.collectionId, id: sent.id, type: sent.type, version: 0, seq: 0, deleted: sent.deleted, data: sent.data },
        { ...sent, baseVersion: 0, baseData: undefined, token: uuidv7() },
      );
      return;
    }
    const open = (data: Uint8Array) => decryptRecord<Payload>(collectionKey, sent.collectionId, sent.id, sent.type, data);
    const local = await open(sent.data);
    const theirs = await open(server.data);
    const base = sent.baseData ? await open(sent.baseData) : undefined;
    const merged = mergePayloads(base, local, theirs);
    const data = await encryptRecord(collectionKey, sent.collectionId, sent.id, sent.type, merged);
    const deleted = merged.deletedAt !== undefined;
    await this.store.saveLocalEdit(
      { collectionId: sent.collectionId, id: sent.id, type: sent.type, version: server.version, seq: server.seq, deleted, data },
      { ...sent, baseVersion: server.version, baseData: server.data, deleted, data, token: uuidv7() },
    );
    this.setItem(sent.collectionId, sent.id, sent.type as RecordType, merged);
    this.changed();
  }

  private async pull(): Promise<void> {
    const cursors = await this.store.getCursors();
    for (let page = 0; page < 1000; page++) {
      const result = await this.api.pull(cursors);
      const local = new Map((await this.store.allCollections()).map((c) => [c.id, c]));
      const seen = new Set<string>();
      let collectionsChanged = false;
      for (const info of result.collections) {
        seen.add(info.id);
        const existing = local.get(info.id);
        collectionsChanged ||= !existing || existing.role !== info.role;
        const stored: StoredCollection = { id: info.id, ownerId: info.ownerId, role: info.role, wrappedKey: info.wrappedKey, lastSeq: info.lastSeq };
        await this.store.putCollection(stored);
        if (!existing || !this.collectionKeys.has(info.id)) {
          await this.loadCollectionKey(stored);
        }
        this.roles.set(info.id, info.role);
      }
      for (const collection of local.values()) {
        if (!seen.has(collection.id) && !collection.pendingCreate) {
          // Deleted on another device, or access was removed.
          await this.store.deleteCollection(collection.id);
          this.collectionKeys.delete(collection.id);
          this.roles.delete(collection.id);
          collectionsChanged = true;
          delete cursors[collection.id];
          for (const k of [...this.items.keys()]) {
            if (k.startsWith(`${collection.id}/`)) {
              this.items.delete(k);
            }
          }
        }
      }

      let more = false;
      for (const change of result.changes) {
        const incoming: StoredRecord[] = [];
        for (const envelope of change.records) {
          if (await this.store.getOutbox(change.collectionId, envelope.id)) {
            // We have an unsent edit: keep it; the next push will merge with this version.
            continue;
          }
          incoming.push({ collectionId: change.collectionId, id: envelope.id, type: envelope.type, version: envelope.version, seq: envelope.seq, deleted: envelope.deleted, data: envelope.data });
        }
        await this.store.putRecords(incoming);
        for (const record of incoming) {
          await this.decryptInto(record.collectionId, record.id, record.type, record.deleted, record.data);
        }
        cursors[change.collectionId] = change.cursor;
        more ||= change.hasMore;
      }
      await this.store.setCursors(cursors);
      if (collectionsChanged || result.changes.some((c) => c.records.length > 0)) {
        this.changed();
      }
      if (!more) {
        return;
      }
    }
  }

  // ---- Internals ----

  private async loadCollectionKey(collection: StoredCollection): Promise<void> {
    this.roles.set(collection.id, collection.role);
    try {
      if (isSharedWrap(collection.wrappedKey)) {
        // Shared with us: wrapped for our private key.
        this.collectionKeys.set(collection.id, await unwrapSharedKey(this.keys.privateKey, collection.id, collection.wrappedKey));
        return;
      }
    } catch (error) {
      console.warn(`Could not open shared tab ${collection.id}`, error);
      return;
    }
    this.collectionKeys.set(collection.id, await unwrapCollectionKey(this.keys.master, collection.id, collection.wrappedKey));
  }

  private async decryptInto(collectionId: string, id: string, type: string, deleted: boolean, data: Uint8Array): Promise<void> {
    const collectionKey = this.collectionKeys.get(collectionId);
    if (!collectionKey) {
      return;
    }
    try {
      const payload = await decryptRecord<Payload>(collectionKey, collectionId, id, type, data);
      this.setItem(collectionId, id, type as RecordType, payload, deleted);
    } catch (error) {
      console.warn(`Could not decrypt ${type} ${id}`, error);
    }
  }

  private setItem(collectionId: string, id: string, type: RecordType, payload: Payload, deleted = payload.deletedAt !== undefined): void {
    this.items.set(key(collectionId, id), { collectionId, id, type, data: payload.data, deleted, deletedAt: payload.deletedAt });
  }

  private changed(): void {
    this.revision++;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private setStatus(change: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...change };
    this.emitStatus();
  }

  private emitStatus(): void {
    for (const listener of this.statusListeners) {
      listener(this.status);
    }
  }
}
