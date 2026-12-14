import type { Item } from "../vault/model";
import type { Library } from "./library";

const DAY = 24 * 60 * 60 * 1000;
export const TRASH_DAYS = 30;

/** Deleted items from the last 30 days, newest first, with Restore. */
export function TrashView({ library, onRestore }: { library: Library; onRestore: (items: Item[]) => void }) {
  const cutoff = Date.now() - TRASH_DAYS * DAY;
  const items = library.trash
    .filter((i) => i.deletedAt && Date.parse(i.deletedAt) > cutoff)
    // Items deleted along with a folder are restored with it, so list only the folder.
    .filter((i) => !(i.type !== "tab" && library.trash.some((f) => f.type === "folder" && f.id === (i.data as { parentId?: string }).parentId && f.deletedAt === i.deletedAt)))
    .sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""));

  const label = (item: Item): string => {
    switch (item.type) {
      case "tab":
        return `Tab: ${(item.data as { title: string }).title}`;
      case "folder":
        return `Folder: ${(item.data as { title: string }).title}`;
      case "placement": {
        const data = item.data as { title: string; linkId: string | null };
        return data.title || (data.linkId ? library.links.get(data.linkId)?.data.url : "") || "Bookmark";
      }
      default:
        return item.id;
    }
  };

  const where = (item: Item) => {
    const parent = (item.data as { parentId?: string }).parentId;
    return parent ? library.pathOf(parent) || "(a deleted tab or folder)" : "";
  };

  return (
    <section class="card stack">
      <h2>Trash</h2>
      <p class="muted small">Deleted items stay here for {TRASH_DAYS} days, on every device.</p>
      {items.length === 0 ? (
        <p class="muted">The trash is empty.</p>
      ) : (
        <table class="table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Was in</th>
              <th>Deleted</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>{label(item)}</td>
                <td class="muted small">{where(item)}</td>
                <td class="muted small">{item.deletedAt ? new Date(item.deletedAt).toLocaleString() : ""}</td>
                <td>
                  <button type="button" disabled={!library.vault.canEdit(item.collectionId)} onClick={() => onRestore([item])}>Restore</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
