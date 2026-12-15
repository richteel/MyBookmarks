# What a Progressive Web App is, and how MyBookmarks uses it

MyBookmarks is a Progressive Web App (PWA): a normal website that a browser can also install and run like an app, including when there is no network. This page explains the idea in general, and then how this project does it, file by file.

## The short version

A PWA is a website plus three things:

1. **HTTPS.** Browsers only allow the powerful features below on a secure origin. `localhost` counts as secure, which is why development works over plain `http://localhost`.
2. **A web app manifest.** This small JSON file gives the app its name, icons, colours and start page, and says how it opens. With it, the browser can offer "Install".
3. **A service worker.** This is the important part. It is a script the browser runs apart from the page, and it can answer the page's network requests itself. That is what makes the app work offline.

There is no app store and no separate codebase. You deploy the website, and every visitor gets the latest version.

## The trick: a service worker is a proxy you write yourself

Without a service worker, every request goes from the page to the network:

```
page  ──►  network  ──►  server
```

With one, the browser sends every request from the pages it controls to the worker first. The worker can then answer it however it likes:

```
page  ──►  service worker  ──►  (Cache Storage | network | anything)
```

A service worker:

- **Runs on its own thread, apart from any tab.** It has no access to the page's DOM. It wakes for events (`install`, `activate`, `fetch`, `push`) and the browser stops it when it's idle.
- **Handles the `fetch` event.** For each request, it can answer from **Cache Storage** (a key-value store of request → response), go to the network, or combine the two. Common strategies:
  - *Cache first*: use the saved copy, and fall back to the network.
  - *Network first*: try the server, and fall back to the saved copy.
  - *Stale-while-revalidate*: answer from the cache at once, and refresh it in the background.
- **Persists between visits.** Once installed, it controls every page load within its *scope* (the folder it is served from and below). It even controls the very first request when you open the site with no network. That's why the page loads instead of showing the browser's "No internet" screen.
- **Has its own lifecycle, built for safe updates:**
  1. **Install:** the new worker downloads and caches the files it needs (*precaching*).
  2. **Waiting:** while an old worker still controls open tabs, the new one waits, so one tab never runs a mix of old and new code.
  3. **Activate:** the new worker takes over and deletes caches it no longer needs.

  The browser checks for a new worker file on navigation, at least about once a day. That's why `sw.js` must be served with `Cache-Control: no-cache`, or a cached old copy would hide updates.

The service worker makes the **app's own files** (HTML, JavaScript, CSS, icons) available offline. Your **data** needs a second piece.

## The other half: data in the browser

For an *offline-first* app like this one, the service worker isn't enough. The data also has to live on the device:

- **IndexedDB** is the browser's built-in database. It stores structured records with indexes and transactions, and holds far more than `localStorage`.
- The app reads and writes **only** its local copy. Separately, a **sync** step sends local changes to the server and fetches other devices' changes.
- Changes made offline wait in an **outbox** until the server can be reached again.

So the page never waits on the network to show or save something. The network is only used for synchronising.

## How MyBookmarks does each part

| Part | Where | What it does here |
| --- | --- | --- |
| Manifest | `client/vite.config.ts` (the `manifest` block), served as `/manifest.webmanifest` | A fixed app `id` (`/`), name "MyBookmarks", short name "Bookmarks", `display: "standalone"` (opens in its own window without browser bars), colours, and icons at 192 and 512 px, including a *maskable* icon that Android can crop to any shape. |
| Icons | `client/public/icons/` | The normal and maskable PNG icons the manifest points to. |
| Service worker | Generated at build time by [`vite-plugin-pwa`](https://vite-pwa-org.netlify.app/), which uses Google's [Workbox](https://developer.chrome.com/docs/workbox) library | **Precaches** every built file (`js, css, html, svg, png, wasm, webmanifest`), so the whole app opens offline. The `wasm` file is the Argon2id code that turns your passphrase into a key; without it you couldn't unlock offline. |
| Page navigation offline | `navigateFallback: "/index.html"` | Any page address (for example `/help` or a bookmark tab) is answered with the cached `index.html`, and the app's router then shows the right page. |
| Server-only paths | `navigateFallbackDenylist` | `/api/`, `/signin-…`, `/healthz` and `/metrics` always go to the real server. A sign-in redirect must never be answered from a cache. |
| Updates | `registerType: "prompt"`, `client/src/app/UpdateNotice.tsx` | A new release's worker downloads in the background and then **waits**. The app shows "A new version of MyBookmarks is ready" with **Reload** and **Later**. Reload tells the waiting worker to take over (`skipWaiting`) and reloads the page; `cleanupOutdatedCaches` then removes the old files. The app checks for a new version on load, when the window becomes visible again or gets focus, and every 15 minutes, because an installed app can stay open for days. Since 0.1.8 the server also reports its version in an `X-MyBookmarks-Version` header on every API response. The app syncs every 3 minutes, so when that header changes, the open window knows a new version was installed and checks at once: the notice appears within a few minutes of an update, with no open connection to the server. The server sends `sw.js` with `Cache-Control: no-cache`, so the browser always sees the newest worker. |
| Local data | `client/src/vault/store.ts` (IndexedDB through the small [`idb`](https://github.com/jakearchibald/idb) library) | One database per user, `mybookmarks-<userId>`, with stores for collections (tabs), records (already **encrypted**), and the **outbox** of changes not yet sent. |
| Sync | `client/src/vault/engine.ts`, `client/src/app/VaultContext.tsx` | Syncs when the window gets focus, when the browser fires `online`, when the page becomes visible, and every 3 minutes. If both sides changed the same record, the changes are merged field by field. |
| Showing the state | `client/src/app/SyncIndicator.tsx` | The ✓ / ⟳ / ⊘ / ! icon. Offline it says "Offline · N waiting", and changes stay on the device until the server can be reached. |
| Signed in while offline | `client/src/session.tsx` | If the server can't be reached, the app uses the last known account and opens in offline mode instead of sending you to the sign-in page. |

Encryption fits in neatly. The server, the IndexedDB copy, and anything the service worker caches only ever hold **encrypted** bookmarks and notes. They are decrypted in memory after you unlock with your passphrase. The Web Crypto API that does this (AES-GCM) also requires a secure origin, the same rule as service workers.

## Installing it

- **Chrome or Edge on Windows, macOS or Linux:** click the install icon at the right end of the address bar, or use menu → *Install MyBookmarks* (in Edge: *Apps → Install this site as an app*). It gets its own window, a Start-menu or Dock entry, and a taskbar icon.
- **Android (Chrome):** menu → *Add to Home screen* / *Install app*.
- **iPhone and iPad (Safari):** Share button → *Add to Home Screen*. Since iOS 16.4, other iOS browsers can do this too.
- **Firefox on desktop:** installing is limited and depends on the version, but the site works offline in a normal tab once it has loaded.

Uninstall it like any other app. Its local data is removed when you clear the site's data in the browser.

## Things worth knowing

- **The first visit must be online.** The worker only exists after it has been downloaded once.
- **Browsers can evict storage.** Under storage pressure, or on iOS after weeks without use, a browser may delete a site's cache and IndexedDB. Your data is safe on the server, but anything still in the outbox would be lost. Sites can ask for *persistent storage* with `navigator.storage.persist()`. MyBookmarks asks after you unlock (`client/src/vault/persist.ts`, since 0.1.3). Each browser decides: Chrome and Edge usually grant it to sites you have installed or use often, Firefox may ask you, and Safari decides from how the site is used. In DevTools → Application → Storage you can see whether it was granted.
- **Why updates wait for you.** If a new worker took over an open page at once, the page would still be running the old code, but the old version's files would be gone from the cache. Anything it loads later, such as the notes editor (fetched only when you first edit a note), could then fail. So the new version waits until you click Reload, or until every MyBookmarks window is closed. Versions up to 0.1.3 had no Reload notice, so moving from one of those to a newer version takes closing every window once.
- **Debugging:** in Chrome or Edge, open DevTools → **Application**. *Manifest*, *Service workers* (with "Update on reload" and "Offline" switches), *Cache storage* and *IndexedDB* are all there. To see the offline behaviour, tick *Offline* and reload.
- **What a PWA cannot do,** compared with a store app: limited background work, and no access to arbitrary files or most hardware. This is also why the planned browser extension is a separate piece: only an extension can see the browser's own bookmarks and tabs.

## A short history

Service workers shipped in Chrome in 2015, and Google coined the name "Progressive Web App" the same year. "Progressive" means the site works in any browser and gets better where more features are supported. Safari added service workers in 2018 and web push for installed apps in 2023. Microsoft now lists PWAs in the Microsoft Store, and Google allows them in Play through *Trusted Web Activities*.

## Further reading

- MDN: [Progressive web apps](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps)
- web.dev: [Learn PWA](https://web.dev/learn/pwa/)
- MDN: [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) and [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)
