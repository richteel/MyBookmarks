import { request } from "../api";
import { type Bytes, fromBase64, toBase64 } from "./encoding";

/** The server's sync endpoints. Byte arrays travel as base64 in JSON. */

export type Role = "Viewer" | "Editor" | "Owner";

export interface CollectionInfo {
  id: string;
  ownerId: string;
  role: Role;
  wrappedKey: Bytes;
  lastSeq: number;
}

export interface RecordEnvelope {
  id: string;
  type: string;
  version: number;
  seq: number;
  deleted: boolean;
  data: Bytes;
  updatedAt: string;
}

export interface RecordChange {
  id: string;
  type: string;
  baseVersion: number;
  deleted: boolean;
  data: Uint8Array;
}

export interface PushResult {
  id: string;
  status: "Accepted" | "Conflict";
  version: number;
  seq: number;
  current: RecordEnvelope | null;
}

export interface PullResult {
  collections: CollectionInfo[];
  changes: { collectionId: string; records: RecordEnvelope[]; cursor: number; hasMore: boolean }[];
}

export interface AccountKeysInfo {
  keyBundle: Bytes;
  publicKey: Bytes;
  version: number;
}

interface WireCollection extends Omit<CollectionInfo, "wrappedKey"> {
  wrappedKey: string;
}

interface WireEnvelope extends Omit<RecordEnvelope, "data"> {
  data: string;
}

const collection = (c: WireCollection): CollectionInfo => ({ ...c, wrappedKey: fromBase64(c.wrappedKey) });
const envelope = (r: WireEnvelope): RecordEnvelope => ({ ...r, data: fromBase64(r.data) });

export interface SyncApi {
  getKeys(): Promise<AccountKeysInfo | null>;
  putKeys(bundle: Uint8Array, publicKey: Uint8Array, baseVersion: number): Promise<AccountKeysInfo>;
  createCollection(id: string, wrappedKey: Uint8Array): Promise<CollectionInfo>;
  deleteCollection(id: string): Promise<void>;
  push(collectionId: string, records: RecordChange[]): Promise<{ lastSeq: number; results: PushResult[] }>;
  pull(cursors: Record<string, number>): Promise<PullResult>;
}

export const httpSyncApi: SyncApi = {
  async getKeys() {
    try {
      const keys = await request<{ keyBundle: string; publicKey: string; version: number }>("GET", "/api/keys");
      return { keyBundle: fromBase64(keys.keyBundle), publicKey: fromBase64(keys.publicKey), version: keys.version };
    } catch (error) {
      if ((error as { status?: number }).status === 404) {
        return null;
      }
      throw error;
    }
  },

  async putKeys(bundle, publicKey, baseVersion) {
    const keys = await request<{ keyBundle: string; publicKey: string; version: number }>("PUT", "/api/keys", {
      keyBundle: toBase64(bundle),
      publicKey: toBase64(publicKey),
      baseVersion,
    });
    return { keyBundle: fromBase64(keys.keyBundle), publicKey: fromBase64(keys.publicKey), version: keys.version };
  },

  async createCollection(id, wrappedKey) {
    return collection(await request<WireCollection>("POST", "/api/collections", { id, wrappedKey: toBase64(wrappedKey) }));
  },

  async deleteCollection(id) {
    await request<void>("DELETE", `/api/collections/${id}`);
  },

  async push(collectionId, records) {
    const result = await request<{ lastSeq: number; results: (Omit<PushResult, "current"> & { current: WireEnvelope | null })[] }>(
      "POST",
      "/api/sync/push",
      { collectionId, records: records.map((r) => ({ ...r, data: toBase64(r.data) })) },
    );
    return { lastSeq: result.lastSeq, results: result.results.map((r) => ({ ...r, current: r.current ? envelope(r.current) : null })) };
  },

  async pull(cursors) {
    const result = await request<{ collections: WireCollection[]; changes: (Omit<PullResult["changes"][number], "records"> & { records: WireEnvelope[] })[] }>(
      "POST",
      "/api/sync/pull",
      { cursors },
    );
    return {
      collections: result.collections.map(collection),
      changes: result.changes.map((c) => ({ ...c, records: c.records.map(envelope) })),
    };
  },
};
