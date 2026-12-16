import type { Vault } from "../vault/engine";
import { uuidv7 } from "../vault/ids";
import { hasHiddenText, normalizeUrl, type Folder, type Item, type Link, type Placement, type SortMode, type Tab } from "../vault/model";
import { positionBetween, positionsAfter } from "../vault/position";

export type Node = Folder | Placement;

/** A read-only snapshot of everything unlocked, indexed for the views. Rebuilt when the vault changes. */
export class Library {
  readonly tabs: Tab[];
  readonly links = new Map<string, Link>();
  readonly folders = new Map<string, Folder>();
  readonly placements = new Map<string, Placement>();
  private readonly children = new Map<string, Node[]>();
  /** Normalized URL → every live placement of it, in any tab. */
  readonly byUrl = new Map<string, Placement[]>();
  readonly trash: Item[] = [];

  constructor(readonly vault: Vault) {
    this.tabs = vault.all("tab").sort((a, b) => cmp(a.data.position, b.data.position) || cmp(a.id, b.id));
    const liveTabs = new Set(this.tabs.map((t) => t.id));
    for (const link of vault.all("link", true)) {
      this.links.set(link.id, link);
    }
    for (const folder of vault.all("folder", true)) {
      if (folder.deleted) {
        this.trash.push(folder);
        continue;
      }
      this.folders.set(folder.id, folder);
    }
    for (const placement of vault.all("placement", true)) {
      if (placement.deleted) {
        this.trash.push(placement);
        continue;
      }
      this.placements.set(placement.id, placement);
    }
    for (const tab of vault.all("tab", true)) {
      if (tab.deleted) {
        this.trash.push(tab);
      }
    }
    // Only items whose ancestors are all alive are shown.
    const alive = (node: Node): boolean => {
      for (let parent = node.data.parentId, depth = 0; depth < 100; depth++) {
        if (liveTabs.has(parent)) {
          return true;
        }
        const folder = this.folders.get(parent);
        if (!folder) {
          return false;
        }
        parent = folder.data.parentId;
      }
      return false;
    };
    for (const node of [...this.folders.values(), ...this.placements.values()]) {
      if (!alive(node)) {
        continue;
      }
      const list = this.children.get(node.data.parentId) ?? [];
      list.push(node);
      this.children.set(node.data.parentId, list);
      if (node.type === "placement" && node.data.linkId) {
        const link = this.links.get(node.data.linkId);
        if (link) {
          const key = link.data.normalizedUrl;
          this.byUrl.set(key, [...(this.byUrl.get(key) ?? []), node]);
        }
      }
    }
  }

  tab(collectionId: string): Tab | undefined {
    return this.tabs.find((t) => t.id === collectionId);
  }

  linkOf(placement: Placement): Link | undefined {
    return placement.data.linkId ? this.links.get(placement.data.linkId) : undefined;
  }

  /** Children of a tab or folder, in the given order. */
  childrenOf(parentId: string, sort: SortMode): Node[] {
    return sortNodes(this.children.get(parentId) ?? [], sort, this);
  }

  /** Children in their stored (manual) order: used to work out drop positions. */
  manualChildren(parentId: string): Node[] {
    return sortNodes(this.children.get(parentId) ?? [], "manual", this);
  }

  sortOf(parentId: string): SortMode {
    return this.folders.get(parentId)?.data.sort ?? this.tab(parentId)?.data.sort ?? "manual";
  }

  /** "Network › Switches" for a tab or folder. */
  pathOf(parentId: string): string {
    const parts: string[] = [];
    for (let id = parentId, depth = 0; depth < 100; depth++) {
      const folder = this.folders.get(id);
      if (folder) {
        parts.unshift(folder.data.title);
        id = folder.data.parentId;
        continue;
      }
      const tab = this.tab(id);
      if (tab) {
        parts.unshift(tab.data.title);
      }
      break;
    }
    return parts.join(" › ");
  }

  /** Every folder under a parent, depth first, for pickers. */
  folderTree(parentId: string, depth = 0): { folder: Folder; depth: number }[] {
    const out: { folder: Folder; depth: number }[] = [];
    for (const node of this.manualChildren(parentId)) {
      if (node.type === "folder") {
        out.push({ folder: node, depth });
        out.push(...this.folderTree(node.id, depth + 1));
      }
    }
    return out;
  }

  isInside(folderId: string, possibleAncestor: string): boolean {
    for (let id: string | undefined = folderId, depth = 0; id && depth < 100; depth++) {
      if (id === possibleAncestor) {
        return true;
      }
      id = this.folders.get(id)?.data.parentId;
    }
    return false;
  }

  /** Every live placement and folder under a parent. */
  descendants(parentId: string): Node[] {
    const out: Node[] = [];
    for (const node of this.children.get(parentId) ?? []) {
      out.push(node);
      if (node.type === "folder") {
        out.push(...this.descendants(node.id));
      }
    }
    return out;
  }

  otherPlacements(placement: Placement): Placement[] {
    const link = this.linkOf(placement);
    return link ? (this.byUrl.get(link.data.normalizedUrl) ?? []).filter((p) => p.id !== placement.id) : [];
  }

  countSensitive(collectionId: string): Placement[] {
    return [...this.placements.values()].filter((p) => p.collectionId === collectionId && p.data.sensitive && this.alive(p));
  }

  alive(node: Node): boolean {
    return (this.children.get(node.data.parentId) ?? []).some((n) => n.id === node.id);
  }
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export function titleOf(node: Node, library: Library): string {
  if (node.type === "folder") {
    return node.data.title;
  }
  return node.data.title || library.linkOf(node)?.data.fetchedTitle || library.linkOf(node)?.data.url || "";
}

export function sortNodes(nodes: Node[], sort: SortMode, library: Library): Node[] {
  const list = [...nodes];
  const byPosition = (a: Node, b: Node) => cmp(a.data.position, b.data.position) || cmp(a.id, b.id);
  if (sort === "manual") {
    return list.sort(byPosition);
  }
  const link = (n: Node) => (n.type === "placement" ? library.linkOf(n)?.data : undefined);
  const key: Record<Exclude<SortMode, "manual">, (a: Node, b: Node) => number> = {
    az: (a, b) => collator.compare(titleOf(a, library), titleOf(b, library)),
    za: (a, b) => collator.compare(titleOf(b, library), titleOf(a, library)),
    lastVisited: (a, b) => cmp(link(b)?.lastVisited ?? "", link(a)?.lastVisited ?? ""),
    mostVisited: (a, b) => (link(b)?.visitCount ?? 0) - (link(a)?.visitCount ?? 0),
    added: (a, b) => cmp(b.type === "placement" ? b.data.createdAt : b.id, a.type === "placement" ? a.data.createdAt : a.id),
  };
  // Folders stay together at the top in sorted views.
  return list.sort((a, b) => (a.type === b.type ? key[sort](a, b) || byPosition(a, b) : a.type === "folder" ? -1 : 1));
}

// ---- Changes ----

export interface PlacementInput {
  url: string;
  title: string;
  shortNote: string;
  note: string;
  tags: string[];
  sensitive: boolean;
}

/** A position at the end of a parent. */
export function endPosition(library: Library, parentId: string): string {
  const last = library.manualChildren(parentId).at(-1);
  return positionBetween(last?.data.position ?? null, null);
}

/** The link for a URL in a tab: the existing one, or a new one. */
function linkFor(library: Library, collectionId: string, url: string, created: Map<string, Link>): { link: Link; isNew: boolean } {
  const normalizedUrl = normalizeUrl(url);
  const pending = created.get(`${collectionId}|${normalizedUrl}`);
  if (pending) {
    return { link: pending, isNew: false };
  }
  for (const link of library.links.values()) {
    if (link.collectionId === collectionId && !link.deleted && link.data.normalizedUrl === normalizedUrl) {
      return { link, isNew: false };
    }
  }
  const link: Link = {
    collectionId,
    id: uuidv7(),
    type: "link",
    deleted: false,
    data: { url: url.trim(), normalizedUrl, visitCount: 0 },
  };
  created.set(`${collectionId}|${normalizedUrl}`, link);
  return { link, isNew: true };
}

export async function addPlacement(library: Library, collectionId: string, parentId: string, input: PlacementInput, position?: string): Promise<string> {
  const changes: Parameters<Vault["saveMany"]>[0] = [];
  let linkId: string | null = null;
  if (input.url.trim()) {
    const { link, isNew } = linkFor(library, collectionId, input.url, new Map());
    linkId = link.id;
    if (isNew) {
      changes.push({ collectionId, id: link.id, type: "link", data: link.data });
    }
  }
  const id = uuidv7();
  changes.push({
    collectionId,
    id,
    type: "placement",
    data: {
      linkId,
      parentId,
      title: input.title.trim(),
      shortNote: input.shortNote.trim(),
      note: input.note,
      tags: input.tags,
      sensitive: input.sensitive || hasHiddenText(input.note),
      position: position ?? endPosition(library, parentId),
      createdAt: new Date().toISOString(),
    },
  });
  await library.vault.saveMany(changes);
  return id;
}

/**
 * Saves an edited placement. When its URL changed and the link has other placements, "all"
 * changes the shared link and "one" gives this placement a link of its own.
 */
export async function updatePlacement(library: Library, placement: Placement, input: PlacementInput, urlScope: "all" | "one" = "one"): Promise<void> {
  const changes: Parameters<Vault["saveMany"]>[0] = [];
  const current = library.linkOf(placement);
  let linkId = placement.data.linkId;
  const url = input.url.trim();
  if (!url) {
    linkId = null;
  } else if (!current || normalizeUrl(url) !== current.data.normalizedUrl || url !== current.data.url) {
    const sameLinkElsewhere = current ? library.otherPlacements(placement).filter((p) => p.collectionId === placement.collectionId) : [];
    if (current && (urlScope === "all" || sameLinkElsewhere.length === 0) && normalizeUrl(url) === current.data.normalizedUrl) {
      // Only cosmetic (http→https, trailing slash): update the link in place.
      changes.push({ collectionId: current.collectionId, id: current.id, type: "link", data: { ...current.data, url } });
    } else if (current && urlScope === "all") {
      changes.push({
        collectionId: current.collectionId,
        id: current.id,
        type: "link",
        data: { ...current.data, url, normalizedUrl: normalizeUrl(url), fetchedTitle: undefined, summary: undefined, thumbnail: undefined, favicon: undefined, health: undefined, fetchedAt: undefined },
      });
    } else {
      const { link, isNew } = linkFor(library, placement.collectionId, url, new Map());
      linkId = link.id;
      if (isNew) {
        changes.push({ collectionId: placement.collectionId, id: link.id, type: "link", data: link.data });
      }
    }
  }
  changes.push({
    collectionId: placement.collectionId,
    id: placement.id,
    type: "placement",
    data: {
      ...placement.data,
      linkId,
      title: input.title.trim(),
      shortNote: input.shortNote.trim(),
      note: input.note,
      tags: input.tags,
      sensitive: input.sensitive || hasHiddenText(input.note),
    },
  });
  await library.vault.saveMany(changes);
}

export async function addFolder(library: Library, collectionId: string, parentId: string, title: string, position?: string): Promise<string> {
  const id = uuidv7();
  await library.vault.save(collectionId, id, "folder", { title: title.trim(), parentId, position: position ?? endPosition(library, parentId), sort: "manual" });
  return id;
}

/** Trashes an item; a folder takes everything inside it along (restorable together). */
export async function trashNode(library: Library, node: Node): Promise<Item[]> {
  const deletedAt = new Date().toISOString();
  const nodes = [node, ...(node.type === "folder" ? library.descendants(node.id) : [])];
  await library.vault.saveMany(nodes.map((n) => ({ collectionId: n.collectionId, id: n.id, type: n.type, data: n.data, deletedAt })));
  return nodes;
}

/** Restores trashed items, plus anything trashed together with a folder. */
export async function restoreItems(library: Library, items: Item[]): Promise<void> {
  const restore = new Map<string, Item>();
  for (const item of items) {
    restore.set(item.id, item);
    if (item.type === "folder") {
      for (const other of library.trash) {
        if (other.deletedAt === item.deletedAt && other.collectionId === item.collectionId) {
          restore.set(other.id, other);
        }
      }
    }
  }
  await library.vault.saveMany([...restore.values()].map((i) => ({ collectionId: i.collectionId, id: i.id, type: i.type, data: i.data })));
}

/**
 * Moves an item to a new parent and position. Within a tab this changes only the item's parent and
 * position. Across tabs (different encryption keys) it's copied into the other tab and the original
 * is trashed.
 */
export async function moveNode(library: Library, node: Node, targetCollection: string, targetParent: string, position: string): Promise<void> {
  if (node.type === "folder" && library.isInside(targetParent, node.id)) {
    throw new Error("A folder can't be moved into itself.");
  }
  if (node.collectionId === targetCollection) {
    await library.vault.save(node.collectionId, node.id, node.type, { ...node.data, parentId: targetParent, position });
    return;
  }
  const changes: Parameters<Vault["saveMany"]>[0] = [];
  const created = new Map<string, Link>();
  const copy = (source: Node, parentId: string, pos: string) => {
    const id = uuidv7();
    if (source.type === "folder") {
      changes.push({ collectionId: targetCollection, id, type: "folder", data: { ...source.data, parentId, position: pos } });
      const kids = library.manualChildren(source.id);
      const positions = positionsAfter(null, kids.length);
      kids.forEach((kid, i) => copy(kid, id, positions[i]!));
    } else {
      let linkId: string | null = null;
      const oldLink = library.linkOf(source);
      if (oldLink) {
        const { link, isNew } = linkFor(library, targetCollection, oldLink.data.url, created);
        linkId = link.id;
        if (isNew) {
          link.data = { ...oldLink.data };
          changes.push({ collectionId: targetCollection, id: link.id, type: "link", data: link.data });
        }
      }
      changes.push({ collectionId: targetCollection, id, type: "placement", data: { ...source.data, linkId, parentId, position: pos } });
    }
  };
  copy(node, targetParent, position);
  const deletedAt = new Date().toISOString();
  for (const old of [node, ...(node.type === "folder" ? library.descendants(node.id) : [])]) {
    changes.push({ collectionId: old.collectionId, id: old.id, type: old.type, data: old.data, deletedAt });
  }
  await library.vault.saveMany(changes);
}

/** Records an in-app click on a link (D8: only clicks in the app count). */
export async function recordVisit(library: Library, link: Link): Promise<void> {
  await library.vault.save(link.collectionId, link.id, "link", { ...link.data, visitCount: (link.data.visitCount ?? 0) + 1, lastVisited: new Date().toISOString() });
}

/** Where a URL is already saved: "Network › Switches", one per placement. */
export function existingPlaces(library: Library, url: string, except?: string): { placement: Placement; path: string }[] {
  if (!url.trim()) {
    return [];
  }
  return (library.byUrl.get(normalizeUrl(url)) ?? [])
    .filter((p) => p.id !== except)
    .map((placement) => ({ placement, path: library.pathOf(placement.data.parentId) }));
}

/** A position between two neighbours in the manual order of a parent. */
export function positionAt(library: Library, parentId: string, index: number, moving?: string): string {
  const siblings = library.manualChildren(parentId).filter((n) => n.id !== moving);
  const before = siblings[index - 1]?.data.position ?? null;
  const after = siblings[index]?.data.position ?? null;
  if (before !== null && after !== null && before >= after) {
    // Two items share a position (made on two devices at once): put it right after the first.
    return positionBetween(before, null);
  }
  return positionBetween(before, after);
}

/**
 * New positions for moving a tab before another (or to the end with beforeId null). Usually only the
 * moved tab changes. If two tabs share a position there's no gap, so the tabs you can edit are renumbered
 * in their new order (tabs shared with you as view-only keep theirs).
 */
export function planTabMove(
  tabs: { id: string; position: string; editable: boolean }[],
  movedId: string,
  beforeId: string | null,
): Map<string, string> {
  const moved = tabs.find((t) => t.id === movedId);
  const rest = tabs.filter((t) => t.id !== movedId);
  if (!moved || beforeId === movedId) {
    return new Map();
  }
  const index = beforeId === null ? rest.length : Math.max(0, rest.findIndex((t) => t.id === beforeId));
  const prev = rest[index - 1]?.position ?? null;
  const next = rest[index]?.position ?? null;
  if (prev === null || next === null || prev < next) {
    return new Map([[movedId, positionBetween(prev, next)]]);
  }
  const order = [...rest.slice(0, index), moved, ...rest.slice(index)];
  const positions = positionsAfter(null, order.length);
  return new Map(order.flatMap((t, i) => (t.editable ? [[t.id, positions[i]!] as const] : [])));
}
