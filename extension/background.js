// Opens the site's /add page for the current tab. The address goes after #, so it never reaches the server's logs.
// Since 1.1 it also reads the page's summary, icon and preview picture while you're on it, so sites that
// turn away automated visitors still get them, and the server doesn't need to fetch the page at all.

/**
 * Runs inside the page (Chrome's isolated world for extensions), only for the tab whose button was clicked.
 * Reads what the page offers for link previews; pictures are shrunk here and returned as data: URLs.
 * It must be self-contained: Chrome copies the function's source into the page.
 */
async function readPage() {
  const meta = (...names) => {
    for (const name of names) {
      const el = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
      const value = el?.getAttribute("content")?.trim();
      if (value) return value;
    }
    return undefined;
  };
  const absolute = (href) => {
    try {
      const url = new URL(href, document.baseURI);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
    } catch {
      return undefined;
    }
  };
  // Fetches a picture (only pictures this page itself may read) and shrinks it to a small data: URL.
  const picture = async (href, maxW, maxH, type) => {
    const url = href && absolute(href);
    if (!url) return undefined;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const blob = await response.blob();
      if (!response.ok || !blob.type.startsWith("image/") || blob.size > 5_000_000) return undefined;
      let source;
      try {
        source = await createImageBitmap(blob);
      } catch {
        // SVG icons: draw them through an <img> instead.
        const img = new Image();
        img.src = URL.createObjectURL(blob);
        await img.decode();
        source = img;
      }
      const w = source.width || source.naturalWidth;
      const h = source.height || source.naturalHeight;
      const scale = Math.min(1, maxW / w, maxH / h);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL(type, 0.8);
    } catch {
      return undefined;
    }
  };
  const iconHref =
    document.querySelector('link[rel~="icon"][sizes="32x32"], link[rel~="icon"][sizes="48x48"]')?.getAttribute("href") ??
    document.querySelector('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]')?.getAttribute("href") ??
    "/favicon.ico";
  const [image, favicon] = await Promise.all([
    picture(meta("og:image", "og:image:url", "twitter:image"), 240, 160, "image/webp"),
    picture(iconHref, 32, 32, "image/png"),
  ]);
  return {
    pageTitle: meta("og:title", "twitter:title"),
    description: meta("og:description", "twitter:description", "description"),
    image,
    favicon,
  };
}

/** What to put after # for /add: always the address and title, plus whatever could be read from the page. */
async function captureParams(tab) {
  const params = new URLSearchParams({ url: tab.url ?? "", title: tab.title ?? "" });
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
    for (const [key, value] of Object.entries(result?.result ?? {})) {
      if (typeof value === "string" && value) params.set(key, value);
    }
  } catch {
    // Pages extensions can't read (browser settings, the web store, PDFs): save the address and title only.
  }
  return params;
}

async function saveTab(tab) {
  const { site } = await chrome.storage.sync.get("site");
  if (!site) {
    // No site set yet: the options page asks for it once.
    await chrome.runtime.openOptionsPage();
    return;
  }
  const params = await captureParams(tab);
  await chrome.windows.create({ url: `${site.replace(/\/+$/, "")}/add#${params}`, type: "popup", width: 760, height: 820 });
}

chrome.action.onClicked.addListener((tab) => void saveTab(tab));
