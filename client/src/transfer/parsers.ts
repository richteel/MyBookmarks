import { hasHiddenText } from "../vault/model";
import { htmlToMarkdown, looksLikeHtml } from "../notes/markdown";
import { EXPORT_FORMAT, type ExportFile, type Tree, type TreeBookmark, type TreeFolder, type TreeNode } from "./tree";

interface OldItem {
  id: string;
  tab_id: string;
  parent_id: string;
  title: string;
  url: string;
  note: string;
}

interface OldTab {
  id: string;
  title: string;
}

/** The old app sometimes stored its lists as JSON inside a string. */
function list<T>(value: unknown): T[] {
  if (typeof value === "string") {
    return value.trim() ? (JSON.parse(value) as T[]) : [];
  }
  return Array.isArray(value) ? (value as T[]) : [];
}

export interface ConvertedNote {
  shortNote: string;
  note: string;
  /** The note was HTML and was converted (shown for review). */
  converted: boolean;
  original: string;
}

/** Old notes: HTML becomes Markdown (hidden spans become hidden text); the first line becomes the short note. */
export function convertOldNote(raw: string): ConvertedNote {
  const original = raw ?? "";
  const html = looksLikeHtml(original);
  const markdown = (html ? htmlToMarkdown(original) : original).replace(/\r\n/g, "\n").trim();
  if (!markdown) {
    return { shortNote: "", note: "", converted: false, original };
  }
  const [first, ...rest] = markdown.split("\n");
  const firstLine = (first ?? "").trim();
  // A short note is plain text: keep anything formatted, hidden or long in the detailed note.
  const plainFirst = firstLine.length <= 140 && !hasHiddenText(firstLine) && !/[*_`[\]|#<>]/.test(firstLine);
  if (plainFirst) {
    return { shortNote: firstLine, note: rest.join("\n").trim(), converted: html, original };
  }
  return { shortNote: "", note: markdown, converted: html, original };
}

/** Reads an export from the old bookmarks app. */
export function parseOldExport(text: string, source: string): Tree {
  const json = JSON.parse(text) as { bookmarks?: unknown; tabs?: unknown };
  if (!("bookmarks" in json) || !("tabs" in json)) {
    throw new Error(`${source} isn't an export from the old bookmarks app.`);
  }
  const items = list<OldItem>(json.bookmarks);
  const tabs = list<OldTab>(json.tabs);
  const childrenOf = new Map<string, OldItem[]>();
  for (const item of items) {
    const key = item.parent_id ? `item:${item.parent_id}` : `tab:${item.tab_id}`;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), item]);
  }
  const seen = new Set<string>();
  const build = (key: string): TreeNode[] =>
    (childrenOf.get(key) ?? []).flatMap((item): TreeNode[] => {
      if (seen.has(item.id)) {
        return []; // A loop in a damaged file.
      }
      seen.add(item.id);
      const note = convertOldNote(item.note);
      const kids = build(`item:${item.id}`);
      const url = (item.url ?? "").trim();
      const bookmark: TreeBookmark = {
        kind: "bookmark",
        title: (item.title ?? "").trim(),
        url,
        shortNote: note.shortNote,
        note: note.note,
        sensitive: hasHiddenText(note.note),
      };
      if (kids.length === 0 && url) {
        return [bookmark];
      }
      // An item with children (or without an address) was a folder; its own link goes first inside it.
      const folder: TreeFolder = { kind: "folder", title: bookmark.title || "Untitled", children: kids };
      if (url || note.shortNote || note.note) {
        folder.children = [{ ...bookmark, url }, ...kids];
      }
      return [folder];
    });
  return {
    source,
    tabs: tabs.map((tab) => ({ title: (tab.title ?? "").trim() || "Untitled", children: build(`tab:${tab.id}`) })),
  };
}

/** Reads a browser bookmarks HTML file (Chrome, Edge, Firefox "Export bookmarks"). */
export function parseBrowserHtml(text: string, source: string): Tree {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const walk = (dl: Element | null): TreeNode[] => {
    if (!dl) {
      return [];
    }
    const out: TreeNode[] = [];
    for (const dt of Array.from(dl.children).filter((c) => c.tagName === "DT")) {
      const heading = dt.querySelector(":scope > h3");
      const anchor = dt.querySelector(":scope > a");
      if (heading) {
        out.push({ kind: "folder", title: heading.textContent?.trim() || "Folder", children: walk(dt.querySelector(":scope > dl")) });
      } else if (anchor) {
        const url = anchor.getAttribute("href") ?? "";
        if (!/^(https?|ftp|file):/i.test(url)) {
          continue; // javascript: bookmarklets and the like.
        }
        const added = Number(anchor.getAttribute("add_date"));
        out.push({
          kind: "bookmark",
          title: anchor.textContent?.trim() ?? "",
          url,
          shortNote: "",
          note: "",
          createdAt: added ? new Date(added * 1000).toISOString() : undefined,
        });
      }
    }
    return out;
  };
  const root = walk(doc.querySelector("dl"));
  // Browser exports wrap everything in "Bookmarks bar" / "Other bookmarks": those become folders of one tab.
  return { source, tabs: [{ title: "Browser bookmarks", children: root }] };
}

export function parseExportFile(text: string, source: string): Tree {
  const file = JSON.parse(text) as ExportFile;
  if (file.format !== EXPORT_FORMAT) {
    throw new Error(`${source} isn't a MyBookmarks export.`);
  }
  return { source, tabs: file.tabs };
}

/** Works out what kind of file it is. Encrypted exports are handled before this (they need a passphrase). */
export function parseAny(text: string, source: string): Tree {
  const trimmed = text.trimStart();
  if (trimmed.startsWith("<")) {
    return parseBrowserHtml(text, source);
  }
  const json = JSON.parse(trimmed) as { format?: string };
  if (json.format === EXPORT_FORMAT) {
    return parseExportFile(text, source);
  }
  return parseOldExport(text, source);
}
