import { uuidv7 } from "./ids";
import type { AccountKeysInfo, CollectionInfo, PullResult, PushResult, RecordChange, RecordEnvelope, SyncApi } from "./syncApi";

/** An in-memory stand-in for the server's sync API, with the same version and conflict rules. Tests only. */
export class FakeServer {
  keys: AccountKeysInfo | null = null;
  collections = new Map<string, CollectionInfo & { records: Map<string, RecordEnvelope> }>();
  online = true;

  api(): SyncApi {
    const check = () => {
      if (!this.online) {
        throw new TypeError("Failed to fetch");
      }
    };
    const strip = (c: CollectionInfo): CollectionInfo => ({ id: c.id, ownerId: c.ownerId, role: c.role, wrappedKey: c.wrappedKey, lastSeq: c.lastSeq });
    return {
      getKeys: async () => (check(), this.keys),
      putKeys: async (bundle, publicKey, baseVersion) => {
        check();
        if ((this.keys?.version ?? 0) !== baseVersion) {
          throw new Error("conflict");
        }
        this.keys = { keyBundle: Uint8Array.from(bundle), publicKey: Uint8Array.from(publicKey), version: baseVersion + 1 };
        return this.keys;
      },
      createCollection: async (id, wrappedKey) => {
        check();
        if (!this.collections.has(id)) {
          this.collections.set(id, { id, ownerId: "user", role: "Owner", wrappedKey: Uint8Array.from(wrappedKey), lastSeq: 0, records: new Map() });
        }
        return strip(this.collections.get(id)!);
      },
      deleteCollection: async (id) => {
        check();
        this.collections.delete(id);
      },
      push: async (collectionId, changes: RecordChange[]) => {
        check();
        const c = this.collections.get(collectionId);
        if (!c) {
          throw new Error("not found");
        }
        const results: PushResult[] = [];
        for (const change of changes) {
          const current = c.records.get(change.id);
          if ((current?.version ?? 0) !== change.baseVersion) {
            results.push({ id: change.id, status: "Conflict", version: current?.version ?? 0, seq: current?.seq ?? 0, current: current ?? null });
            continue;
          }
          const record: RecordEnvelope = {
            id: change.id,
            type: change.type,
            version: (current?.version ?? 0) + 1,
            seq: ++c.lastSeq,
            deleted: change.deleted,
            data: Uint8Array.from(change.data),
            updatedAt: new Date().toISOString(),
          };
          c.records.set(change.id, record);
          results.push({ id: change.id, status: "Accepted", version: record.version, seq: record.seq, current: null });
        }
        return { lastSeq: c.lastSeq, results };
      },
      pull: async (cursors) => {
        check();
        const result: PullResult = { collections: [], changes: [] };
        for (const c of this.collections.values()) {
          result.collections.push(strip(c));
          const since = cursors[c.id] ?? 0;
          const records = [...c.records.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
          if (records.length || since < c.lastSeq) {
            result.changes.push({ collectionId: c.id, records, cursor: c.lastSeq, hasMore: false });
          }
        }
        return result;
      },
    };
  }
}

export const testUserId = () => `test-${uuidv7()}`;
