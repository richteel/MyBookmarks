import { titleOf, type Library } from "../bookmarks/library";
import { noteToPlainText } from "../notes/markdown";
import { EXPORT_FORMAT, type ExportFile, type TreeNode, type TreeTab } from "./tree";

/** The whole account (or chosen tabs) as a portable tree. */
export function exportTree(library: Library, tabIds?: string[]): ExportFile {
  const walk = (parentId: string): TreeNode[] =>
    library.manualChildren(parentId).map((node): TreeNode => {
      if (node.type === "folder") {
        return { kind: "folder", title: node.data.title, sort: node.data.sort, children: walk(node.id) };
      }
      const link = library.linkOf(node)?.data;
      return {
        kind: "bookmark",
        title: node.data.title || titleOf(node, library),
        url: link?.url ?? "",
        shortNote: node.data.shortNote,
        note: node.data.note,
        tags: node.data.tags,
        sensitive: node.data.sensitive,
        createdAt: node.data.createdAt,
        visitCount: link?.visitCount,
        lastVisited: link?.lastVisited,
      };
    });
  const tabs: TreeTab[] = library.tabs
    .filter((t) => !tabIds || tabIds.includes(t.id))
    .map((t) => ({ title: t.data.title, sort: t.data.sort, children: walk(t.id) }));
  return { format: EXPORT_FORMAT, version: 1, exportedAt: new Date().toISOString(), tabs };
}

export function countSensitive(file: ExportFile): number {
  let count = 0;
  const visit = (nodes: TreeNode[]) =>
    nodes.forEach((n) => (n.kind === "folder" ? visit(n.children) : n.sensitive && count++));
  file.tabs.forEach((t) => visit(t.children));
  return count;
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A browser bookmarks file (Netscape format) that Chrome, Edge and Firefox can import. Notes are left out. */
export function toBrowserHtml(file: ExportFile, includeSensitive: boolean): string {
  const lines = ["<!DOCTYPE NETSCAPE-Bookmark-file-1>", '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', "<TITLE>Bookmarks</TITLE>", "<H1>Bookmarks</H1>", "<DL><p>"];
  const walk = (nodes: TreeNode[], depth: number) => {
    const pad = "    ".repeat(depth);
    for (const node of nodes) {
      if (node.kind === "folder") {
        lines.push(`${pad}<DT><H3>${escape(node.title)}</H3>`, `${pad}<DL><p>`);
        walk(node.children, depth + 1);
        lines.push(`${pad}</DL><p>`);
      } else if (node.url && (includeSensitive || !node.sensitive)) {
        lines.push(`${pad}<DT><A HREF="${escape(node.url)}">${escape(node.title || node.url)}</A>`);
        const description = node.shortNote || noteToPlainText(node.note).slice(0, 200);
        if (description && (includeSensitive || !node.sensitive)) {
          lines.push(`${pad}<DD>${escape(description)}`);
        }
      }
    }
  };
  for (const tab of file.tabs) {
    lines.push(`    <DT><H3>${escape(tab.title)}</H3>`, "    <DL><p>");
    walk(tab.children, 2);
    lines.push("    </DL><p>");
  }
  lines.push("</DL><p>");
  return lines.join("\n");
}

/** Removes sensitive bookmarks from a plain export. */
export function withoutSensitive(file: ExportFile): ExportFile {
  const strip = (nodes: TreeNode[]): TreeNode[] =>
    nodes.flatMap((n): TreeNode[] => (n.kind === "folder" ? [{ ...n, children: strip(n.children) }] : n.sensitive ? [] : [n]));
  return { ...file, tabs: file.tabs.map((t) => ({ ...t, children: strip(t.children) })) };
}
