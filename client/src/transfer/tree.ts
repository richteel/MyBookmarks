import type { SortMode } from "../vault/model";

/** The portable form used by import and export: plain nested tabs, folders and bookmarks. */
export interface TreeFolder {
  kind: "folder";
  title: string;
  sort?: SortMode;
  children: TreeNode[];
}

export interface TreeBookmark {
  kind: "bookmark";
  title: string;
  url: string;
  shortNote: string;
  note: string;
  tags?: string[];
  sensitive?: boolean;
  createdAt?: string;
  visitCount?: number;
  lastVisited?: string;
}

export type TreeNode = TreeFolder | TreeBookmark;

export interface TreeTab {
  title: string;
  sort?: SortMode;
  children: TreeNode[];
}

/** A file's contents, ready to merge. */
export interface Tree {
  source: string;
  tabs: TreeTab[];
}

export const EXPORT_FORMAT = "mybookmarks-tree";

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: 1;
  exportedAt: string;
  tabs: TreeTab[];
}
