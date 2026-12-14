import MiniSearch from "minisearch";
import { noteToPlainText } from "../notes/markdown";
import type { Placement } from "../vault/model";
import { titleOf, type Library } from "./library";

export interface SearchHit {
  placement: Placement;
  title: string;
  path: string;
  snippet: string;
  score: number;
}

interface Doc {
  id: string;
  title: string;
  url: string;
  shortNote: string;
  note: string;
  tags: string;
  summary: string;
  path: string;
}

const STOP = new Set(["a", "an", "the", "for", "to", "of", "and", "or", "in", "on", "with", "that", "this", "i", "my", "me", "is", "it", "site", "page", "website", "some", "something", "thing", "where", "what", "which", "about", "looking", "find"]);

const indexes = new WeakMap<Library, MiniSearch<Doc>>();

function indexFor(library: Library): MiniSearch<Doc> {
  let index = indexes.get(library);
  if (index) {
    return index;
  }
  index = new MiniSearch<Doc>({
    fields: ["title", "url", "shortNote", "note", "tags", "summary", "path"],
    storeFields: [],
    processTerm: (term) => {
      const t = term.toLowerCase();
      return STOP.has(t) ? null : t;
    },
    searchOptions: {
      boost: { title: 3, tags: 2.5, shortNote: 2, summary: 1.5, url: 1.2, path: 1 },
      fuzzy: (term) => (term.length > 4 ? 0.2 : false),
      prefix: (term) => term.length > 2,
      combineWith: "OR",
    },
  });
  const docs: Doc[] = [];
  for (const placement of library.placements.values()) {
    if (!library.alive(placement)) {
      continue;
    }
    const link = library.linkOf(placement);
    docs.push({
      id: `${placement.collectionId}/${placement.id}`,
      title: `${titleOf(placement, library)} ${link?.data.fetchedTitle ?? ""}`,
      url: link?.data.url.replace(/^https?:\/\/(www\.)?/, "").replace(/[/.?=&_-]+/g, " ") ?? "",
      shortNote: placement.data.shortNote,
      note: noteToPlainText(placement.data.note),
      tags: placement.data.tags.join(" "),
      summary: link?.data.summary ?? "",
      path: library.pathOf(placement.data.parentId),
    });
  }
  index.addAll(docs);
  indexes.set(library, index);
  return index;
}

/**
 * Keyword search across every tab: typo-tolerant, matches word starts, and ignores filler words, so
 * "free tool to draw circuits" matches on "free", "tool", "draw" and "circuits".
 */
export function searchLibrary(library: Library, query: string, order: "relevance" | "lastVisited" | "mostVisited" = "relevance"): SearchHit[] {
  const results = indexFor(library).search(query);
  const terms = query.toLowerCase().split(/\s+/).filter((t) => t && !STOP.has(t));
  const hits: SearchHit[] = [];
  for (const result of results) {
    const [collectionId, id] = String(result.id).split("/");
    const placement = library.placements.get(id!);
    if (!placement || placement.collectionId !== collectionId) {
      continue;
    }
    // Favour results that match more of the words.
    const coverage = terms.length ? new Set(result.queryTerms).size / terms.length : 1;
    hits.push({
      placement,
      title: titleOf(placement, library),
      path: library.pathOf(placement.data.parentId),
      snippet: placement.data.shortNote,
      score: result.score * (0.5 + coverage),
    });
  }
  const link = (h: SearchHit) => library.linkOf(h.placement)?.data;
  if (order === "lastVisited") {
    return hits.sort((a, b) => (link(b)?.lastVisited ?? "").localeCompare(link(a)?.lastVisited ?? "") || b.score - a.score);
  }
  if (order === "mostVisited") {
    return hits.sort((a, b) => (link(b)?.visitCount ?? 0) - (link(a)?.visitCount ?? 0) || b.score - a.score);
  }
  return hits.sort((a, b) => b.score - a.score);
}
