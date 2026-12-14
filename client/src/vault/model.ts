/**
 * The decrypted records. Everything here lives inside the ciphertext; the server sees none of it.
 * Each tab is its own collection (its own key), so a tab can be shared on its own later.
 */

export type SortMode = "manual" | "az" | "za" | "lastVisited" | "mostVisited" | "added";

export const SORT_LABELS: Record<SortMode, string> = {
  manual: "Manual",
  az: "A–Z",
  za: "Z–A",
  lastVisited: "Last visited",
  mostVisited: "Most visited",
  added: "Date added",
};

export interface TabData {
  title: string;
  color?: string;
  position: string;
  sort: SortMode;
}

export interface FolderData {
  title: string;
  /** The tab's ID (same as its collection ID) or another folder's ID. */
  parentId: string;
  position: string;
  sort: SortMode;
  collapsed?: boolean;
}

export type LinkHealth = "ok" | "dead" | "unknown";

/** A URL, stored once per tab. Visits, summary and thumbnail are shared by its placements. */
export interface LinkData {
  url: string;
  normalizedUrl: string;
  fetchedTitle?: string;
  summary?: string;
  /** A small data: URL. */
  thumbnail?: string;
  favicon?: string;
  visitCount: number;
  lastVisited?: string;
  health?: LinkHealth;
  fetchedAt?: string;
}

/** One spot where a link appears, with its own title and notes. linkId null = a plain heading. */
export interface PlacementData {
  linkId: string | null;
  parentId: string;
  title: string;
  shortNote: string;
  /** Markdown. Hidden text is wrapped in ||double bars||. */
  note: string;
  tags: string[];
  sensitive: boolean;
  position: string;
  createdAt: string;
}

export interface RecordTypes {
  tab: TabData;
  folder: FolderData;
  link: LinkData;
  placement: PlacementData;
}

export type RecordType = keyof RecordTypes;

export interface Item<T extends RecordType = RecordType> {
  collectionId: string;
  id: string;
  type: T;
  data: RecordTypes[T];
  deleted: boolean;
  /** When it was deleted (for the 30-day trash). */
  deletedAt?: string;
}

export type Tab = Item<"tab">;
export type Folder = Item<"folder">;
export type Link = Item<"link">;
export type Placement = Item<"placement">;

/** What's stored encrypted: the data plus delete time, so trash survives sync. */
export interface Payload<T extends RecordType = RecordType> {
  data: RecordTypes[T];
  deletedAt?: string;
}

const TRACKING = /^(utm_|fbclid$|gclid$|mc_eid$|mc_cid$|ref$|ref_src$|igshid$|si$)/i;

/** Normalizes a URL for duplicate checks: ignores http/https, www., trailing slash and tracking parameters. */
export function normalizeUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return raw.trim().toLowerCase();
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const params = [...url.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? "?" + new URLSearchParams(params).toString() : "";
  const path = url.pathname.replace(/\/+$/, "");
  const port = url.port && !["80", "443"].includes(url.port) ? `:${url.port}` : "";
  const scheme = url.protocol === "http:" || url.protocol === "https:" ? "" : url.protocol;
  return `${scheme}${host}${port}${path}${query}${url.hash.length > 1 ? url.hash : ""}`;
}

/** True when the note contains hidden text, which makes the bookmark sensitive automatically. */
export function hasHiddenText(markdown: string): boolean {
  return /\|\|[^|\n](?:[^\n]*?[^|\n])?\|\|/.test(markdown);
}
