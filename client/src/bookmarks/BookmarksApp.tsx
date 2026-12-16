import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useVault } from "../app/VaultContext";
import { SORT_LABELS, type Folder, type Item, type Placement, type SortMode, type Tab } from "../vault/model";
import { positionBetween } from "../vault/position";
import { autoScroll, DragContext, type DragContextValue, type DropTarget } from "./dnd";
import { Contents, type FolderActions } from "./FolderSection";
import {
  addFolder,
  addPlacement,
  endPosition,
  Library,
  moveNode,
  planTabMove,
  positionAt,
  restoreItems,
  titleOf,
  trashNode,
  updatePlacement,
  type Node,
} from "./library";
import { ShareDialog } from "./ShareDialog";
import { PlacementDialog } from "./PlacementDialog";
import { SearchBox } from "./SearchBox";
import { MoveDialog, NameDialog } from "./SmallDialogs";
import { TrashView } from "./TrashView";
import { snapshot, undoCreate, type UndoEntry } from "./undo";

const TAB_KEY = "mybookmarks.currentTab";
const VIEW_SORT_KEY = "mybookmarks.viewSort";

type DialogState =
  | { kind: "addPlacement"; parentId: string; collectionId: string }
  | { kind: "editPlacement"; placement: Placement }
  | { kind: "newTab" }
  | { kind: "editTab"; tab: Tab }
  | { kind: "newFolder"; parentId: string; collectionId: string }
  | { kind: "editFolder"; folder: Folder }
  | { kind: "move"; node: Node }
  | { kind: "share"; tab: Tab }
  | null;

function readViewSorts(): Record<string, SortMode | "saved"> {
  try {
    return JSON.parse(localStorage.getItem(VIEW_SORT_KEY) ?? "{}") as Record<string, SortMode | "saved">;
  } catch {
    return {};
  }
}

export function BookmarksApp() {
  const vault = useVault();
  const library = useMemo(() => new Library(vault), [vault, vault.version]);
  const [currentTab, setCurrentTab] = useState<string | null>(() => localStorage.getItem(TAB_KEY));
  const [editing, setEditing] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toast, setToast] = useState<{ text: string; undo?: UndoEntry } | null>(null);
  const [highlight, setHighlight] = useState<string | undefined>();
  const [viewSorts, setViewSorts] = useState(readViewSorts);
  const undoStack = useRef<UndoEntry[]>([]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const tab = library.tabs.find((t) => t.id === currentTab) ?? library.tabs[0];
  const [tabFilter, setTabFilter] = useState("");
  const [tabsOpen, setTabsOpen] = useState(false);
  const shownTabs = useMemo(() => {
    const words = tabFilter.trim().toLowerCase();
    return words ? library.tabs.filter((t) => t.data.title.toLowerCase().includes(words)) : library.tabs;
  }, [library, tabFilter]);
  /** Bookmarks in each tab, counting every folder inside it. */
  const counts = useMemo(
    () => new Map(library.tabs.map((t) => [t.id, library.descendants(t.id).filter((n) => n.type === "placement").length])),
    [library],
  );
  const pickTab = (id: string) => {
    setShowTrash(false);
    setCurrentTab(id);
    setTabsOpen(false);
  };
  const viewSort = (tab && viewSorts[tab.id]) || "saved";
  const sortFor = useCallback((parentId: string) => (viewSort === "saved" ? library.sortOf(parentId) : viewSort), [viewSort, library]);
  const canEditTab = tab ? vault.canEdit(tab.id) : false;

  useEffect(() => {
    if (tab) {
      localStorage.setItem(TAB_KEY, tab.id);
    }
  }, [tab]);

  const say = useCallback((text: string, undo?: UndoEntry) => {
    clearTimeout(toastTimer.current);
    if (undo) {
      undoStack.current = [...undoStack.current.slice(-49), undo];
    }
    setToast({ text, undo });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 8000 : 4000);
  }, []);

  const runUndo = useCallback(async () => {
    const entry = undoStack.current.pop();
    if (!entry) {
      say("Nothing to undo.");
      return;
    }
    await entry.run();
    say(`Undid: ${entry.label}`);
  }, [say]);

  const fail = useCallback((error: unknown) => say(error instanceof Error ? error.message : String(error)), [say]);

  // Ctrl+Z undoes the last change (outside text fields, which have their own undo).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement).closest("input, textarea, [contenteditable=true], .cm-editor");
      if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        void runUndo();
      }
      if (!typing && event.key === "Escape" && editing && !dialog) {
        setEditing(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [runUndo, editing, dialog]);

  // ---- Drag and drop ----

  const [dragging, setDragging] = useState<Node | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const hinted = useRef(false);

  const dropPosition = useCallback(
    (node: Node, drop: DropTarget): string => {
      if (drop.targetId === null || drop.zone === "inside") {
        return endPosition(library, drop.parentId);
      }
      const siblings = library.manualChildren(drop.parentId).filter((n) => n.id !== node.id);
      const index = siblings.findIndex((n) => n.id === drop.targetId);
      return positionAt(library, drop.parentId, drop.zone === "after" ? index + 1 : index, node.id);
    },
    [library],
  );

  const drag: DragContextValue = {
    dragging,
    target,
    start: (node) => {
      hinted.current = false;
      setDragging(node);
    },
    over: (event, drop) => {
      autoScroll(event);
      if (!dragging) {
        return;
      }
      event.stopPropagation();
      const sameParent = drop.parentId === dragging.data.parentId && drop.zone !== "inside";
      const sorted = sortFor(drop.parentId) !== "manual";
      const intoSelf = dragging.type === "folder" && (drop.parentId === dragging.id || library.isInside(drop.parentId, dragging.id));
      if (intoSelf || (sameParent && sorted) || !vault.canEdit(drop.collectionId)) {
        if (sameParent && sorted && !hinted.current) {
          hinted.current = true;
          const mode = SORT_LABELS[sortFor(drop.parentId)];
          say(
            viewSort === "saved"
              ? `This folder is sorted ${mode}. Change its sort to Manual to arrange items by hand.`
              : `This view is sorted ${mode}. Choose "Saved order" to arrange items by hand.`,
          );
        }
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "none";
        }
        setTarget(null);
        return;
      }
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
      }
      if (target?.targetId !== drop.targetId || target?.zone !== drop.zone || target?.parentId !== drop.parentId) {
        setTarget(drop);
      }
    },
    drop: (event) => {
      event.preventDefault();
      event.stopPropagation();
      const node = dragging;
      const drop = target;
      setDragging(null);
      setTarget(null);
      if (!node || !drop || (drop.targetId === node.id && drop.zone !== "inside")) {
        return;
      }
      const undo = snapshot(vault, [node, ...(drop.collectionId !== node.collectionId && node.type === "folder" ? library.descendants(node.id) : [])]);
      void moveNode(library, node, drop.collectionId, drop.parentId, dropPosition(node, drop))
        .then(() => say(`Moved "${titleOf(node, library)}" to ${library.pathOf(drop.parentId) || "top level"}.`, { label: "move", run: undo }))
        .catch(fail);
    },
    end: () => {
      setDragging(null);
      setTarget(null);
    },
  };

  // ---- Reordering tabs (Edit mode: drag a tab, or Alt+Up/Down) ----

  const [draggingTab, setDraggingTab] = useState<string | null>(null);
  const [tabDrop, setTabDrop] = useState<{ id: string; after: boolean } | null>(null);

  const moveTab = (id: string, beforeId: string | null) => {
    const plan = planTabMove(
      library.tabs.map((t) => ({ id: t.id, position: t.data.position, editable: vault.canEdit(t.id) })),
      id,
      beforeId,
    );
    const changed = library.tabs.filter((t) => plan.has(t.id));
    if (changed.length === 0) {
      return;
    }
    const undo = snapshot(vault, changed);
    const moved = library.tab(id);
    void vault
      .saveMany(changed.map((t) => ({ collectionId: t.id, id: t.id, type: "tab" as const, data: { ...t.data, position: plan.get(t.id)! } })))
      .then(() => say(`Moved the "${moved?.data.title ?? "tab"}" tab.`, { label: "move", run: undo }))
      .catch(fail);
  };

  /** The tab a dragged tab would land before, from where the pointer is over tab t. */
  const tabDropFor = (event: DragEvent, id: string) => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { id, after: event.clientY > box.top + box.height / 2 };
  };

  const dropTab = () => {
    const id = draggingTab;
    const drop = tabDrop;
    setDraggingTab(null);
    setTabDrop(null);
    if (!id || !drop) {
      return;
    }
    const order = library.tabs.map((t) => t.id);
    const beforeId = drop.after ? (order[order.indexOf(drop.id) + 1] ?? null) : drop.id;
    if (beforeId !== id && !(drop.after && drop.id === id)) {
      moveTab(id, beforeId === id ? null : beforeId);
    }
  };

  const tabKey = (event: KeyboardEvent, id: string) => {
    if (!editing || !event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown") || !vault.canEdit(id)) {
      return;
    }
    event.preventDefault();
    const order = library.tabs.map((t) => t.id);
    const i = order.indexOf(id);
    if (event.key === "ArrowUp" && i > 0) {
      moveTab(id, order[i - 1]!);
    } else if (event.key === "ArrowDown" && i < order.length - 1) {
      moveTab(id, order[i + 2] ?? null);
    }
  };

  // ---- Actions ----

  const remove = async (node: Node) => {
    const trashed = await trashNode(library, node);
    const extra = trashed.length - 1;
    say(`Deleted "${titleOf(node, library)}"${extra ? ` and ${extra} item${extra > 1 ? "s" : ""} inside` : ""}.`, {
      label: "delete",
      run: () => restoreItems(new Library(vault), trashed.map((t) => vault.get(t.collectionId, t.id)!).filter(Boolean)),
    });
  };

  const actions: FolderActions = {
    edit: (placement) => setDialog({ kind: "editPlacement", placement }),
    move: (placement) => setDialog({ kind: "move", node: placement }),
    remove: (placement) => void remove(placement).catch(fail),
    editFolder: (folder) => setDialog({ kind: "editFolder", folder }),
    moveFolder: (folder) => setDialog({ kind: "move", node: folder }),
    removeFolder: (folder) => void remove(folder).catch(fail),
    addHere: (parentId) => tab && setDialog({ kind: "addPlacement", parentId, collectionId: tab.id }),
    addFolderHere: (parentId) => tab && setDialog({ kind: "newFolder", parentId, collectionId: tab.id }),
  };

  const reveal = (placement: Placement) => {
    setDialog(null);
    setShowTrash(false);
    setCurrentTab(placement.collectionId);
    setHighlight(placement.id);
    // Open the folders on the way, then scroll to it.
    try {
      const collapsed = new Set(JSON.parse(localStorage.getItem("mybookmarks.collapsed") ?? "[]") as string[]);
      for (let id = placement.data.parentId; library.folders.has(id); id = library.folders.get(id)!.data.parentId) {
        collapsed.delete(id);
      }
      localStorage.setItem("mybookmarks.collapsed", JSON.stringify([...collapsed]));
    } catch {
      // Not important.
    }
    setTimeout(() => document.getElementById(`item-${placement.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    setTimeout(() => setHighlight(undefined), 2500);
  };

  const setViewSort = (value: SortMode | "saved") => {
    if (!tab) {
      return;
    }
    const next = { ...viewSorts, [tab.id]: value };
    localStorage.setItem(VIEW_SORT_KEY, JSON.stringify(next));
    setViewSorts(next);
  };

  if (library.tabs.length === 0 && !showTrash) {
    return (
      <section class="card narrow stack-lg welcome">
        <h1>Your bookmarks</h1>
        <p>Start with a tab, such as "Home", "Work" or "Network". Each tab holds folders and bookmarks, and can later be shared on its own.</p>
        <div class="actions">
          <button type="button" class="primary" onClick={() => setDialog({ kind: "newTab" })}>Create your first tab</button>
          <a class="button" href="/import">Import old bookmarks</a>
        </div>
        {dialog?.kind === "newTab" && (
          <NameDialog
            title="New tab"
            label="Tab name"
            sort="manual"
            onClose={() => setDialog(null)}
            onSave={async (name, sort) => {
              setCurrentTab(await vault.createTab({ title: name, position: positionBetween(null, null), sort }));
            }}
          />
        )}
        {library.trash.length > 0 && <button type="button" class="link-button" onClick={() => setShowTrash(true)}>Open the trash</button>}
      </section>
    );
  }

  return (
    <DragContext.Provider value={drag}>
      <div class={`bookmarks-layout${editing ? " edit-mode" : ""}`}>
        <aside class={`tab-sidebar${tabsOpen ? " open" : ""}`}>
          <button type="button" class="tab-sidebar-toggle" aria-expanded={tabsOpen} onClick={() => setTabsOpen(!tabsOpen)}>
            <span class="muted small">Tab</span> <strong>{showTrash ? "Trash" : tab?.data.title}</strong> <span aria-hidden="true">▾</span>
          </button>
          <div class="tab-sidebar-body">
            {library.tabs.length > 8 && (
              <input
                type="search"
                class="tab-filter"
                placeholder="Filter tabs"
                aria-label="Filter tabs"
                value={tabFilter}
                onInput={(e) => setTabFilter(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && shownTabs[0]) {
                    pickTab(shownTabs[0].id);
                  } else if (e.key === "Escape") {
                    setTabFilter("");
                  }
                }}
              />
            )}
            <nav class="tab-list" aria-label="Tabs">
          {shownTabs.map((t) => (
            <button
              type="button"
              key={t.id}
              aria-current={t.id === tab?.id && !showTrash ? "page" : undefined}
              class={`tab${t.id === tab?.id && !showTrash ? " active" : ""}${target?.parentId === t.id && target.targetId === null && dragging?.data.parentId !== t.id ? " drop-inside" : ""}${tabDrop?.id === t.id && draggingTab !== t.id ? (tabDrop.after ? " drop-after" : " drop-before") : ""}${draggingTab === t.id ? " dragging" : ""}`}
              onClick={() => pickTab(t.id)}
              onDblClick={() => editing && vault.canEdit(t.id) && setDialog({ kind: "editTab", tab: t })}
              draggable={editing && vault.canEdit(t.id) && !tabFilter}
              onDragStart={(e) => {
                if (!editing) {
                  return;
                }
                setDraggingTab(t.id);
                e.dataTransfer?.setData("text/plain", t.data.title);
                if (e.dataTransfer) {
                  e.dataTransfer.effectAllowed = "move";
                }
              }}
              onDragEnd={() => {
                setDraggingTab(null);
                setTabDrop(null);
              }}
              onKeyDown={(e) => tabKey(e, t.id)}
              onDragOver={(e) => {
                if (draggingTab) {
                  e.preventDefault();
                  const next = tabDropFor(e, t.id);
                  if (next.id !== tabDrop?.id || next.after !== tabDrop?.after) {
                    setTabDrop(next);
                  }
                } else if (dragging && t.id !== tab?.id) {
                  drag.over(e, { collectionId: t.id, parentId: t.id, targetId: null, zone: "inside" });
                }
              }}
              onDrop={(e) => (draggingTab ? (e.preventDefault(), dropTab()) : drag.drop(e))}
              title={vault.collectionRole(t.id) === "Viewer" ? "Shared with you (view only)" : t.data.title}
            >
              <span class="tab-name">
                {t.data.title}
                {vault.collectionRole(t.id) !== "Owner" && <span class="shared-mark" aria-label="shared"> ⇆</span>}
              </span>
              <span class="tab-count">
                {counts.get(t.id) ?? 0}
                <span class="visually-hidden"> bookmarks</span>
              </span>
            </button>
          ))}
              {shownTabs.length === 0 && <p class="small muted tab-none">No tab matches "{tabFilter}".</p>}
            </nav>
            <button type="button" class="tab add" onClick={() => setDialog({ kind: "newTab" })}>＋ New tab</button>
          </div>
        </aside>

        <div class="bookmarks">

        <div class="toolbar-row">
          <SearchBox library={library} onPick={reveal} />
          <label class="view-sort">
            <span class="visually-hidden">View order</span>
            <select value={viewSort} onChange={(e) => setViewSort(e.currentTarget.value as SortMode | "saved")} title="How this tab is shown on this device. Doesn't change the saved order.">
              <option value="saved">Saved order</option>
              {Object.entries(SORT_LABELS).map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
              ))}
            </select>
          </label>
          {canEditTab && (
            <>
              <button type="button" class="primary" onClick={() => tab && setDialog({ kind: "addPlacement", parentId: tab.id, collectionId: tab.id })}>＋ Bookmark</button>
              <button type="button" aria-pressed={editing} class={editing ? "active" : ""} onClick={() => setEditing(!editing)} title="In edit mode a click selects and items can be dragged.">
                {editing ? "Done" : "Edit"}
              </button>
            </>
          )}
          <details class="menu">
            <summary class="button" aria-label="More actions">⋯</summary>
            <div class="menu-list" onClick={(e) => ((e.currentTarget.parentElement as HTMLDetailsElement).open = false)}>
              {canEditTab && tab && <button type="button" onClick={() => setDialog({ kind: "newFolder", parentId: tab.id, collectionId: tab.id })}>New folder</button>}
              {canEditTab && tab && <button type="button" onClick={() => setDialog({ kind: "editTab", tab })}>Rename or sort this tab</button>}
              <a class="button" href="/import">Import</a>
              <a class="button" href="/export">Export</a>
              <a class="button" href="/duplicates">Find duplicates</a>
              <button
                type="button"
                title="Fetch titles, descriptions, pictures and icons for bookmarks that don't have them. Sensitive bookmarks are skipped."
                onClick={() => {
                  say("Fetching page details in the background…");
                  void import("./metadata")
                    .then((m) => m.refreshAllDetails(vault, (done, total) => done % 10 === 0 && say(`Page details: ${done} of ${total}…`)))
                    .then((n) => say(n ? `Fetched page details for ${n} links.` : "Every link already has page details."))
                    .catch(fail);
                }}
              >
                Fetch page details
              </button>
              {tab && (
                <button type="button" onClick={() => setDialog({ kind: "share", tab })}>
                  {vault.collectionRole(tab.id) === "Owner" ? "Share this tab…" : "Shared with you…"}
                </button>
              )}
              <button type="button" onClick={() => window.print()}>Print this tab</button>
              <button type="button" onClick={() => setShowTrash(!showTrash)}>{showTrash ? "Close trash" : `Trash (${library.trash.length})`}</button>
              {canEditTab && tab && vault.collectionRole(tab.id) === "Owner" && (
                <button
                  type="button"
                  class="danger-text"
                  onClick={() => {
                    const current = tab;
                    void vault
                      .trash(current)
                      .then(() => say(`Deleted tab "${current.data.title}". It's in the trash.`, { label: "delete tab", run: () => vault.restore(vault.get(current.id, current.id)!) }))
                      .catch(fail);
                  }}
                >
                  Delete this tab
                </button>
              )}
            </div>
          </details>
        </div>

        {editing && <p class="edit-hint small muted">Edit mode: drag items by their handle (⠿) or use ⇄ Move to…. Drop onto a folder's name to put it inside, or onto a tab in the list to move it there. Drag tabs in the list to reorder them (or Alt+↑/↓ on a tab). Ctrl+Z undoes.</p>}

        {showTrash ? (
          <TrashView library={library} onRestore={(items: Item[]) => void restoreItems(library, items).then(() => say("Restored.")).catch(fail)} />
        ) : (
          tab && (
            <Contents library={library} parentId={tab.id} collectionId={tab.id} sort={sortFor(tab.id)} editing={editing} actions={actions} highlight={highlight} viewSort={viewSort} />
          )
        )}
        </div>
      </div>

      {toast && (
        <div class="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" class="link-button" onClick={() => void runUndo().then(() => setToast(null))}>Undo</button>
          )}
        </div>
      )}

      {dialog?.kind === "addPlacement" && (
        <PlacementDialog
          library={library}
          collectionId={dialog.collectionId}
          parentId={dialog.parentId}
          onClose={() => setDialog(null)}
          onOpenExisting={reveal}
          onSave={async ({ input, parentId }) => {
            const id = await addPlacement(library, dialog.collectionId, parentId, input);
            setDialog(null);
            say(`Added "${input.title || input.url}".`, { label: "add", run: undoCreate(vault, dialog.collectionId, [id]) });
            void import("./metadata").then((m) => m.fetchDetailsFor(vault, dialog.collectionId, id)).catch(() => undefined);
          }}
        />
      )}
      {dialog?.kind === "editPlacement" && (
        <PlacementDialog
          library={library}
          collectionId={dialog.placement.collectionId}
          placement={dialog.placement}
          parentId={dialog.placement.data.parentId}
          onClose={() => setDialog(null)}
          onOpenExisting={reveal}
          onSave={async ({ input, parentId, urlScope }) => {
            const p = dialog.placement;
            const link = library.linkOf(p);
            const undo = snapshot(vault, [p, ...(link ? [link] : [])]);
            await updatePlacement(library, p, input, urlScope);
            if (parentId !== p.data.parentId) {
              const fresh = vault.get<"placement">(p.collectionId, p.id)!;
              await moveNode(new Library(vault), fresh, p.collectionId, parentId, endPosition(new Library(vault), parentId));
            }
            setDialog(null);
            say("Saved.", { label: "edit", run: undo });
            if (link?.data.url !== input.url) {
              void import("./metadata").then((m) => m.fetchDetailsFor(vault, p.collectionId, p.id)).catch(() => undefined);
            }
          }}
        />
      )}
      {dialog?.kind === "share" && (
        <ShareDialog
          tab={dialog.tab}
          sensitiveCount={vault.all("placement").filter((p) => p.collectionId === dialog.tab.id && !p.deletedAt && p.data.sensitive).length}
          onClose={() => setDialog(null)}
          onLeft={() => {
            setDialog(null);
            say(`You left "${dialog.tab.data.title}".`);
          }}
        />
      )}
      {dialog?.kind === "newTab" && (
        <NameDialog
          title="New tab"
          label="Tab name"
          sort="manual"
          onClose={() => setDialog(null)}
          onSave={async (name, sort) => {
            const last = library.tabs.at(-1)?.data.position ?? null;
            const id = await vault.createTab({ title: name, position: positionBetween(last, null), sort });
            setShowTrash(false);
            setCurrentTab(id);
          }}
        />
      )}
      {dialog?.kind === "editTab" && (
        <NameDialog
          title="Tab"
          label="Tab name"
          initial={dialog.tab.data.title}
          sort={dialog.tab.data.sort}
          onClose={() => setDialog(null)}
          onSave={async (name, sort) => {
            const undo = snapshot(vault, [dialog.tab]);
            await vault.save(dialog.tab.id, dialog.tab.id, "tab", { ...dialog.tab.data, title: name, sort });
            say("Saved.", { label: "rename tab", run: undo });
          }}
        />
      )}
      {dialog?.kind === "newFolder" && (
        <NameDialog
          title="New folder"
          label="Folder name"
          sort="manual"
          onClose={() => setDialog(null)}
          onSave={async (name, sort) => {
            const id = await addFolder(library, dialog.collectionId, dialog.parentId, name);
            if (sort !== "manual") {
              const folder = vault.get<"folder">(dialog.collectionId, id)!;
              await vault.save(dialog.collectionId, id, "folder", { ...folder.data, sort });
            }
            say(`Added folder "${name}".`, { label: "add folder", run: undoCreate(vault, dialog.collectionId, [id]) });
          }}
        />
      )}
      {dialog?.kind === "editFolder" && (
        <NameDialog
          title="Folder"
          label="Folder name"
          initial={dialog.folder.data.title}
          sort={dialog.folder.data.sort}
          onClose={() => setDialog(null)}
          onSave={async (name, sort) => {
            const undo = snapshot(vault, [dialog.folder]);
            await vault.save(dialog.folder.collectionId, dialog.folder.id, "folder", { ...dialog.folder.data, title: name, sort });
            say("Saved.", { label: "edit folder", run: undo });
          }}
        />
      )}
      {dialog?.kind === "move" && (
        <MoveDialog
          library={library}
          node={dialog.node}
          onClose={() => setDialog(null)}
          onMove={async (collectionId, parentId) => {
            const node = dialog.node;
            const undo = snapshot(vault, [node, ...(node.type === "folder" && collectionId !== node.collectionId ? library.descendants(node.id) : [])]);
            await moveNode(library, node, collectionId, parentId, endPosition(library, parentId));
            say(`Moved "${titleOf(node, library)}" to ${library.pathOf(parentId)}.`, { label: "move", run: undo });
          }}
        />
      )}
    </DragContext.Provider>
  );
}
