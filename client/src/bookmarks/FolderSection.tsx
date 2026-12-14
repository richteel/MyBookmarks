import { useState } from "preact/hooks";
import type { Folder, Placement, SortMode } from "../vault/model";
import { Card, type CardActions } from "./Card";
import { useDrag, zoneFor } from "./dnd";
import type { Library, Node } from "./library";

export interface FolderActions extends CardActions {
  editFolder: (folder: Folder) => void;
  moveFolder: (folder: Folder) => void;
  removeFolder: (folder: Folder) => void;
  addHere: (parentId: string) => void;
  addFolderHere: (parentId: string) => void;
}

const COLLAPSED_KEY = "mybookmarks.collapsed";

function collapsedSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/** Remembers open/closed folders on this device. */
function useCollapsed(id: string): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => collapsedSet().has(id));
  const toggle = () => {
    const set = collapsedSet();
    if (collapsed) {
      set.delete(id);
    } else {
      set.add(id);
    }
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...set]));
    setCollapsed(!collapsed);
  };
  return [collapsed, toggle];
}

/** The items of a tab or folder: cards first in a grid, then sub-folders as sections. */
export function Contents({
  library,
  parentId,
  collectionId,
  sort,
  editing,
  actions,
  highlight,
  viewSort,
}: {
  library: Library;
  parentId: string;
  collectionId: string;
  sort: SortMode;
  editing: boolean;
  actions: FolderActions;
  highlight?: string;
  viewSort: SortMode | "saved";
}) {
  const drag = useDrag();
  const nodes = library.childrenOf(parentId, sort);
  const target = drag.target;
  const dropInside = target?.parentId === parentId && target.targetId === null && target.zone === "inside";

  // Runs of cards are laid out in a grid; folders break the grid.
  const groups: (Node[] | Folder)[] = [];
  for (const node of nodes) {
    if (node.type === "folder") {
      groups.push(node);
    } else {
      const last = groups.at(-1);
      if (Array.isArray(last)) {
        last.push(node);
      } else {
        groups.push([node]);
      }
    }
  }

  return (
    <div
      class={`contents${dropInside ? " drop-inside" : ""}`}
      onDragOver={(e) => {
        if (drag.dragging && e.target === e.currentTarget) {
          drag.over(e, { collectionId, parentId, targetId: null, zone: "inside" });
        }
      }}
      onDrop={drag.drop}
    >
      {nodes.length === 0 && <p class="empty muted small">{editing ? "Empty. Drag items here or add one." : "Nothing here yet."}</p>}
      {groups.map((group) =>
        Array.isArray(group) ? (
          <div class="card-grid" key={group[0]!.id}>
            {(group as Placement[]).map((p) => (
              <Card key={p.id} placement={p} library={library} editing={editing} actions={actions} highlighted={highlight === p.id} />
            ))}
          </div>
        ) : (
          <FolderSection key={group.id} folder={group} library={library} editing={editing} actions={actions} highlight={highlight} viewSort={viewSort} />
        ),
      )}
    </div>
  );
}

function FolderSection({ folder, library, editing, actions, highlight, viewSort }: { folder: Folder; library: Library; editing: boolean; actions: FolderActions; highlight?: string; viewSort: SortMode | "saved" }) {
  const [collapsed, toggle] = useCollapsed(folder.id);
  const drag = useDrag();
  const target = drag.target;
  const dropClass = target?.targetId === folder.id && drag.dragging?.id !== folder.id ? ` drop-${target.zone}` : "";
  const count = library.descendants(folder.id).filter((n) => n.type === "placement").length;
  const sort = viewSort === "saved" ? folder.data.sort : viewSort;
  const canEdit = library.vault.canEdit(folder.collectionId);

  return (
    <section class={`folder${collapsed ? " collapsed" : ""}${drag.dragging?.id === folder.id ? " is-dragging" : ""}`} id={`item-${folder.id}`}>
      <header
        class={`folder-head${dropClass}`}
        draggable={editing && canEdit}
        onDragStart={(e) => {
          e.dataTransfer?.setData("text/plain", folder.data.title);
          e.dataTransfer!.effectAllowed = "move";
          drag.start(folder);
        }}
        onDragOver={(e) => {
          if (!drag.dragging) {
            return;
          }
          const zone = zoneFor(e, e.currentTarget, true);
          drag.over(e, zone === "inside" ? { collectionId: folder.collectionId, parentId: folder.id, targetId: folder.id, zone } : { collectionId: folder.collectionId, parentId: folder.data.parentId, targetId: folder.id, zone });
        }}
        onDrop={drag.drop}
        onDragEnd={drag.end}
      >
        <button type="button" class="ghost icon folder-toggle" aria-expanded={!collapsed} aria-label={collapsed ? "Open folder" : "Close folder"} onClick={toggle}>
          {collapsed ? "▸" : "▾"}
        </button>
        <h3 class="folder-title" onClick={toggle}>{folder.data.title}</h3>
        <span class="muted small">{count}</span>
        {folder.data.sort !== "manual" && <span class="pill" title="This folder's saved sort">{sortLabel(folder.data.sort)}</span>}
        {editing && canEdit && (
          <div class="folder-tools">
            <span class="drag-handle" title="Drag to move" aria-hidden="true">⠿</span>
            <button type="button" class="ghost icon" title="Add a bookmark here" aria-label={`Add a bookmark to ${folder.data.title}`} onClick={() => actions.addHere(folder.id)}>＋</button>
            <button type="button" class="ghost icon" title="Add a folder inside" aria-label={`Add a folder to ${folder.data.title}`} onClick={() => actions.addFolderHere(folder.id)}>📁</button>
            <button type="button" class="ghost icon" title="Rename and sort" aria-label={`Edit folder ${folder.data.title}`} onClick={() => actions.editFolder(folder)}>✎</button>
            <button type="button" class="ghost icon" title="Move to…" aria-label={`Move folder ${folder.data.title}`} onClick={() => actions.moveFolder(folder)}>⇄</button>
            <button type="button" class="ghost icon" title="Delete folder" aria-label={`Delete folder ${folder.data.title}`} onClick={() => actions.removeFolder(folder)}>🗑</button>
          </div>
        )}
      </header>
      {!collapsed && (
        <Contents library={library} parentId={folder.id} collectionId={folder.collectionId} sort={sort} editing={editing} actions={actions} highlight={highlight} viewSort={viewSort} />
      )}
    </section>
  );
}

function sortLabel(sort: SortMode): string {
  return { manual: "Manual", az: "A–Z", za: "Z–A", lastVisited: "Last visited", mostVisited: "Most visited", added: "Newest" }[sort];
}
