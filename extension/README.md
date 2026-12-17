# Save to MyBookmarks (Chrome and Edge extension)

A toolbar button that opens your MyBookmarks site's "Save a bookmark" window for the page you're on.

Since 1.1 it also reads the page's summary (its description), icon and preview picture while you're on it, and the
Save window stores them with the bookmark, encrypted like everything else. The server doesn't fetch the page at all,
so it never sees the address, and sites that turn away automated visitors (Find a Grave, Ancestry) still get a summary
and pictures. It reads only the tab whose button you clicked, at that moment (Chrome's `activeTab` and `scripting`
permissions). A preview picture kept on another web address that doesn't allow pages to read it is skipped; there's no
screenshot fallback, because a screenshot could capture private things on the screen.

## Install (until it's in the stores)

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose this `extension` folder.
3. Pin the extension to the toolbar. After an update of this folder, click the extension's reload button on that page. The first click opens its options page to ask for your site's address (for example `https://bookmarks.yourdomain.com`); change it there later.

Firefox support is planned. The bookmarklet in **Settings** works in every browser.
