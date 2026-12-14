import type { Vault } from "../vault/engine";
import type { Item } from "../vault/model";

export interface UndoEntry {
  label: string;
  run: () => Promise<void>;
}

/** Captures items as they are now, so a change can be put back. */
export function snapshot(vault: Vault, items: Item[]): () => Promise<void> {
  const before = items.map((i) => ({ ...i, data: structuredClone(i.data) }));
  return () =>
    vault.saveMany(before.map((i) => ({ collectionId: i.collectionId, id: i.id, type: i.type, data: i.data, deletedAt: i.deleted ? (i.deletedAt ?? new Date().toISOString()) : undefined })));
}

/** Undo for newly created items: trashes them. */
export function undoCreate(vault: Vault, collectionId: string, ids: string[]): () => Promise<void> {
  return async () => {
    const deletedAt = new Date().toISOString();
    const items = ids.map((id) => vault.get(collectionId, id)).filter((i): i is Item => !!i);
    await vault.saveMany(items.map((i) => ({ collectionId, id: i.id, type: i.type, data: i.data, deletedAt })));
  };
}
