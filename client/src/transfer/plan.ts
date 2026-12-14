import type { Library } from "../bookmarks/library";
import type { Vault } from "../vault/engine";
import { uuidv7 } from "../vault/ids";
import { hasHiddenText, normalizeUrl, type Placement, type RecordType, type RecordTypes, type SortMode } from "../vault/model";
import { positionBetween, positionsAfter } from "../vault/position";
import type { Tree, TreeBookmark, TreeNode } from "./tree";

/**
 * Merging imports: items are matched by folder path plus normalized URL (never by the old IDs,
 * which clashed between machines). Running the same import again adds nothing.
 */

export type EntryStatus = "new" | "changed" | "same";

export interface PlanEntry {
  key: string;
  status: EntryStatus;
  /** Tab › Folder › … */
  path: string[];
  bookmark: TreeBookmark;
  /** For "changed": the existing bookmark. */
  existing?: Placement;
  sources: string[];
}

export interface PlanFolder {
  path: string[];
  sort?: SortMode;
}

export interface ImportPlan {
  entries: PlanEntry[];
  /** Every folder path seen, in order (so empty folders come across too). */
  folders: PlanFolder[];
  tabSorts: Map<string, SortMode | undefined>;
}

const fold = (s: string) => s.trim().toLocaleLowerCase();
const pathKey = (path: string[]) => path.map(fold).join("\u0000");
const entryKey = (path: string[], b: TreeBookmark) => `${pathKey(path)}\u0001${b.url ? normalizeUrl(b.url) : `title:${fold(b.title)}`}`;

/** Finds the existing tab or folder for a path, or undefined if it doesn't exist yet. */
function findParent(library: Library, path: string[]): string | undefined {
  const tab = library.tabs.find((t) => fold(t.data.title) === fold(path[0] ?? ""));
  if (!tab) {
    return undefined;
  }
  let parentId = tab.id;
  for (const name of path.slice(1)) {
    const folder = library.manualChildren(parentId).find((n) => n.type === "folder" && fold(n.data.title) === fold(name));
    if (!folder) {
      return undefined;
    }
    parentId = folder.id;
  }
  return parentId;
}

function existingMatch(library: Library, parentId: string | undefined, b: TreeBookmark): Placement | undefined {
  if (!parentId) {
    return undefined;
  }
  const wanted = b.url ? normalizeUrl(b.url) : null;
  return library.manualChildren(parentId).find((n): n is Placement => {
    if (n.type !== "placement") {
      return false;
    }
    const link = library.linkOf(n);
    return wanted ? link?.data.normalizedUrl === wanted : !link && fold(n.data.title) === fold(b.title);
  });
}

export function planImport(library: Library, trees: Tree[]): ImportPlan {
  const entries = new Map<string, PlanEntry>();
  const folders = new Map<string, PlanFolder>();
  const tabSorts = new Map<string, SortMode | undefined>();

  for (const tree of trees) {
    for (const tab of tree.tabs) {
      tabSorts.set(fold(tab.title), tab.sort);
      folders.set(pathKey([tab.title]), { path: [tab.title], sort: tab.sort });
      const visit = (nodes: TreeNode[], path: string[]) => {
        for (const node of nodes) {
          if (node.kind === "folder") {
            const childPath = [...path, node.title];
            folders.set(pathKey(childPath), { path: childPath, sort: node.sort });
            visit(node.children, childPath);
            continue;
          }
          const key = entryKey(path, node);
          const previous = entries.get(key);
          // Later files win: pick files oldest first so the newest notes are kept.
          entries.set(key, { key, status: "new", path, bookmark: node, sources: [...(previous?.sources ?? []), tree.source] });
        }
      };
      visit(tab.children, [tab.title]);
    }
  }

  for (const entry of entries.values()) {
    const existing = existingMatch(library, findParent(library, entry.path), entry.bookmark);
    if (!existing) {
      continue;
    }
    entry.existing = existing;
    const b = entry.bookmark;
    const same =
      existing.data.note.trim() === b.note.trim() &&
      existing.data.shortNote.trim() === b.shortNote.trim() &&
      (!b.title || existing.data.title.trim() === b.title.trim());
    entry.status = same ? "same" : "changed";
  }

  return { entries: [...entries.values()], folders: [...folders.values()], tabSorts };
}

export interface ImportResult {
  tabs: number;
  folders: number;
  added: number;
  updated: number;
}

/** Applies the chosen entries. Creates tabs and folders as needed, in the files' order. */
export async function applyImport(vault: Vault, library: Library, plan: ImportPlan, chosen: Set<string>): Promise<ImportResult> {
  const result: ImportResult = { tabs: 0, folders: 0, added: 0, updated: 0 };
  const selected = plan.entries.filter((e) => chosen.has(e.key) && e.status !== "same");
  const neededPaths = new Set<string>();
  for (const entry of selected) {
    for (let i = 1; i <= entry.path.length; i++) {
      neededPaths.add(pathKey(entry.path.slice(0, i)));
    }
  }
  // Empty folders in the source come across too, if their tab is being imported.
  for (const folder of plan.folders) {
    if (neededPaths.has(pathKey(folder.path.slice(0, 1)))) {
      neededPaths.add(pathKey(folder.path));
    }
  }

  // Tabs first: each is its own encrypted collection.
  const tabIds = new Map<string, string>();
  let lastTabPosition = library.tabs.at(-1)?.data.position ?? null;
  for (const folder of plan.folders.filter((f) => f.path.length === 1 && neededPaths.has(pathKey(f.path)))) {
    const name = folder.path[0]!;
    const existing = library.tabs.find((t) => fold(t.data.title) === fold(name));
    if (existing) {
      tabIds.set(fold(name), existing.id);
      continue;
    }
    lastTabPosition = positionBetween(lastTabPosition, null);
    tabIds.set(fold(name), await vault.createTab({ title: name, position: lastTabPosition, sort: plan.tabSorts.get(fold(name)) ?? "manual" }));
    result.tabs++;
  }

  const changes: { collectionId: string; id: string; type: RecordType; data: RecordTypes[RecordType] }[] = [];
  const parentIds = new Map<string, { collectionId: string; parentId: string }>();
  const lastPosition = new Map<string, string | null>();
  const nextPosition = (parentId: string) => {
    if (!lastPosition.has(parentId)) {
      lastPosition.set(parentId, library.manualChildren(parentId).at(-1)?.data.position ?? null);
    }
    const [position] = positionsAfter(lastPosition.get(parentId) ?? null, 1);
    lastPosition.set(parentId, position!);
    return position!;
  };
  const parentFor = (path: string[]): { collectionId: string; parentId: string } => {
    const key = pathKey(path);
    const known = parentIds.get(key);
    if (known) {
      return known;
    }
    const collectionId = tabIds.get(fold(path[0]!)) ?? library.tabs.find((t) => fold(t.data.title) === fold(path[0]!))!.id;
    if (path.length === 1) {
      const value = { collectionId, parentId: collectionId };
      parentIds.set(key, value);
      return value;
    }
    const parent = parentFor(path.slice(0, -1));
    const name = path.at(-1)!;
    const existing = library.manualChildren(parent.parentId).find((n) => n.type === "folder" && fold(n.data.title) === fold(name));
    if (existing) {
      const value = { collectionId, parentId: existing.id };
      parentIds.set(key, value);
      return value;
    }
    const id = uuidv7();
    const sort = plan.folders.find((f) => pathKey(f.path) === key)?.sort ?? "manual";
    changes.push({ collectionId, id, type: "folder", data: { title: name, parentId: parent.parentId, position: nextPosition(parent.parentId), sort } });
    result.folders++;
    const value = { collectionId, parentId: id };
    parentIds.set(key, value);
    return value;
  };

  // Walk the folders in file order so new folders keep their original order, then the bookmarks.
  const order = [...plan.folders.map((f) => ({ kind: "folder" as const, path: f.path })), ...selected.map((e) => ({ kind: "entry" as const, path: e.path, entry: e }))];
  const links = new Map<string, string>();
  for (const link of library.links.values()) {
    if (!link.deleted) {
      links.set(`${link.collectionId}|${link.data.normalizedUrl}`, link.id);
    }
  }
  for (const step of order) {
    if (step.kind === "folder") {
      if (neededPaths.has(pathKey(step.path))) {
        parentFor(step.path);
      }
      continue;
    }
    const { entry } = step;
    const b = entry.bookmark;
    if (entry.status === "changed" && entry.existing) {
      changes.push({
        collectionId: entry.existing.collectionId,
        id: entry.existing.id,
        type: "placement",
        data: {
          ...entry.existing.data,
          title: b.title || entry.existing.data.title,
          shortNote: b.shortNote,
          note: b.note,
          sensitive: entry.existing.data.sensitive || !!b.sensitive || hasHiddenText(b.note),
        },
      });
      result.updated++;
      continue;
    }
    const { collectionId, parentId } = parentFor(entry.path);
    let linkId: string | null = null;
    if (b.url) {
      const normalizedUrl = normalizeUrl(b.url);
      linkId = links.get(`${collectionId}|${normalizedUrl}`) ?? null;
      if (!linkId) {
        linkId = uuidv7();
        links.set(`${collectionId}|${normalizedUrl}`, linkId);
        changes.push({
          collectionId,
          id: linkId,
          type: "link",
          data: { url: b.url, normalizedUrl, visitCount: b.visitCount ?? 0, lastVisited: b.lastVisited },
        });
      }
    }
    changes.push({
      collectionId,
      id: uuidv7(),
      type: "placement",
      data: {
        linkId,
        parentId,
        title: b.title,
        shortNote: b.shortNote,
        note: b.note,
        tags: b.tags ?? [],
        sensitive: !!b.sensitive || hasHiddenText(b.note),
        position: nextPosition(parentId),
        createdAt: b.createdAt ?? new Date().toISOString(),
      },
    });
    result.added++;
  }

  for (let i = 0; i < changes.length; i += 500) {
    await vault.saveMany(changes.slice(i, i + 500));
  }
  return result;
}
