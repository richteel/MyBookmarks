import { request } from "../api";
import type { Vault } from "../vault/engine";
import type { LinkData } from "../vault/model";

export interface PageDetails {
  title: string | null;
  description: string | null;
  /** data: URLs, already resized by the server. */
  image: string | null;
  favicon: string | null;
  /** "dead" only for a missing page (404/410) or a web address that no longer exists. */
  status: "ok" | "dead" | "unknown";
}

/** Shrinks a picture to a small WebP (or PNG for icons) in the browser, so stored data stays small. */
export async function shrinkImage(dataUrl: string, maxWidth: number, maxHeight: number, type = "image/webp"): Promise<string | undefined> {
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const scale = Math.min(1, maxWidth / img.naturalWidth, maxHeight / img.naturalHeight);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL(type, 0.8);
  } catch {
    return undefined;
  }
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
  if (vault.all("placement").some((p) => p.collectionId === collectionId && p.data.linkId === link.id && p.data.sensitive)) {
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
    thumbnail: (details.image ? await shrinkImage(details.image, 240, 160) : undefined) ?? fresh.data.thumbnail,
    favicon: (details.favicon ? await shrinkImage(details.favicon, 32, 32, "image/png") : undefined) ?? fresh.data.favicon,
    health: details.status,
    fetchedAt: new Date().toISOString(),
  };
  await vault.save(collectionId, link.id, "link", data);
}

/** Refreshes page details for every non-sensitive link that has none yet, is older than 30 days, or was marked broken. */
export async function refreshAllDetails(vault: Vault, onProgress?: (done: number, total: number) => void): Promise<number> {
  const stale = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const placements = vault.all("placement").filter((p) => !p.data.sensitive && p.data.linkId);
  const seen = new Set<string>();
  const todo = placements.filter((p) => {
    const link = vault.get<"link">(p.collectionId, p.data.linkId!);
    const key = `${p.collectionId}/${p.data.linkId}`;
    if (!link || seen.has(key) || !/^https?:/i.test(link.data.url)) {
      return false;
    }
    // A link shared with a sensitive placement is never fetched.
    if (vault.all("placement").some((o) => o.data.linkId === p.data.linkId && o.collectionId === p.collectionId && o.data.sensitive)) {
      return false;
    }
    seen.add(key);
    // Links marked broken are checked again: older versions also called blocked or unreachable pages broken.
    return !link.data.fetchedAt || Date.parse(link.data.fetchedAt) < stale || link.data.health === "dead";
  });
  let done = 0;
  for (const p of todo) {
    try {
      await fetchDetailsFor(vault, p.collectionId, p.id);
    } catch {
      // Keep going; one bad page shouldn't stop the rest.
    }
    onProgress?.(++done, todo.length);
    await new Promise((r) => setTimeout(r, 1100)); // Stay under the server's limit of 60 a minute.
  }
  return done;
}
