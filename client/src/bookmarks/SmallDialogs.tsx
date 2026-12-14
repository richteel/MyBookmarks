import { useState } from "preact/hooks";
import { SORT_LABELS, type SortMode } from "../vault/model";
import { Dialog } from "./Dialog";
import { titleOf, type Library, type Node } from "./library";

/** Asks for a name (new tab, new folder, rename) and a saved sort. Enter saves. */
export function NameDialog({
  title,
  label,
  initial = "",
  sort,
  onSave,
  onClose,
}: {
  title: string;
  label: string;
  initial?: string;
  sort?: SortMode;
  onSave: (name: string, sort: SortMode) => Promise<void> | void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [mode, setMode] = useState<SortMode>(sort ?? "manual");
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        class="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            void Promise.resolve(onSave(name.trim(), mode)).then(onClose);
          }
        }}
      >
        <label>
          {label}
          <input type="text" value={name} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
        </label>
        {sort !== undefined && (
          <label>
            Saved sort
            <select value={mode} onChange={(e) => setMode(e.currentTarget.value as SortMode)}>
              {Object.entries(SORT_LABELS).map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
              ))}
            </select>
          </label>
        )}
        {sort !== undefined && mode !== "manual" && <p class="small muted">New items take their sorted place automatically. Drag to reorder is off while sorted.</p>}
        <div class="actions">
          <button type="submit" class="primary" disabled={!name.trim()}>Save</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

/** "Move to…": pick a tab and folder from a list. Works from the keyboard. */
export function MoveDialog({ library, node, onMove, onClose }: { library: Library; node: Node; onMove: (collectionId: string, parentId: string) => Promise<void>; onClose: () => void }) {
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const choices = library.tabs.flatMap((tab) => [
    { collectionId: tab.id, parentId: tab.id, label: tab.data.title, depth: 0 },
    ...library.folderTree(tab.id).map(({ folder, depth }) => ({ collectionId: tab.id, parentId: folder.id, label: folder.data.title, depth: depth + 1 })),
  ]);
  const blocked = (parentId: string) => parentId === node.data.parentId || (node.type === "folder" && library.isInside(parentId, node.id));
  const needle = filter.trim().toLowerCase();
  const shown = choices.filter((c) => !needle || library.pathOf(c.parentId).toLowerCase().includes(needle));
  return (
    <Dialog title={`Move "${titleOf(node, library)}" to…`} onClose={onClose}>
      <div class="stack">
        <input type="search" placeholder="Filter folders" value={filter} onInput={(e) => setFilter(e.currentTarget.value)} autoFocus aria-label="Filter folders" />
        <ul class="picker" role="listbox" aria-label="Destination">
          {shown.map((c) => (
            <li key={c.parentId}>
              <button
                type="button"
                class="picker-item"
                style={{ paddingLeft: `${0.75 + c.depth * 1.1}rem` }}
                disabled={blocked(c.parentId)}
                onClick={() => void onMove(c.collectionId, c.parentId).then(onClose, (e: Error) => setError(e.message))}
              >
                {c.depth === 0 ? "▤ " : "📁 "}
                {needle ? library.pathOf(c.parentId) : c.label}
              </button>
            </li>
          ))}
        </ul>
        {node.type === "placement" && <p class="small muted">Moving to another tab copies it there; notes and visits come along.</p>}
        {error && <p class="notice error">{error}</p>}
      </div>
    </Dialog>
  );
}
