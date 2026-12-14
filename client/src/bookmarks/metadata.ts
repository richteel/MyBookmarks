import { request } from "../api";
import type { Vault } from "../vault/engine";
import type { LinkData } from "../vault/model";

export interface PageDetails {
  title: string | null;
  description: string | null;
  /** data: URLs, already resized by the server. */
  image: string | null;
  favicon: string | null;
  status: "ok" | "dead";
}

/** Asks the server to fetch a page's title, description, picture and icon. The URL isn't stored there. */
export function fetchPageDetails(url: string): Promise<PageDetails> {
  return request<PageDetails>("POST", "/api/metadata", { url });
}

/**
 * Fills in a bookmark's link details after it's saved. Sensitive bookmarks are never sent.
 * Failures are quiet: the details are a nice extra.
 */
export async function fetchDetailsFor(vault: Vault, collectionId: string, placementId: string): Promise<void> {
  const placement = vault.get<"placement">(collectionId, placementId);
  if (!placement || placement.data.sensitive || !placement.data.linkId) {
    return;
  }
  const link = vault.get<"link">(collectionId, placement.data.linkId);
  if (!link || !/^https?:/i.test(link.data.url)) {
    return;
  }
  const details = await fetchPageDetails(link.data.url);
  const fresh = vault.get<"link">(collectionId, link.id);
  if (!fresh) {
    return;
  }
  const data: LinkData = {
    ...fresh.data,
    fetchedTitle: details.title ?? fresh.data.fetchedTitle,
    summary: details.description ?? fresh.data.summary,
    thumbnail: details.image ?? fresh.data.thumbnail,
    favicon: details.favicon ?? fresh.data.favicon,
    health: details.status,
    fetchedAt: new Date().toISOString(),
  };
  await vault.save(collectionId, link.id, "link", data);
}
