// Opens the site's /add page for the current tab. The address goes after #, so it never reaches the server's logs.
const DEFAULT_SITE = "https://bookmarks.yourdomain.com";

chrome.action.onClicked.addListener(async (tab) => {
  const { site } = await chrome.storage.sync.get({ site: DEFAULT_SITE });
  const params = new URLSearchParams({ url: tab.url ?? "", title: tab.title ?? "" });
  await chrome.windows.create({ url: `${site.replace(/\/+$/, "")}/add#${params}`, type: "popup", width: 760, height: 820 });
});
