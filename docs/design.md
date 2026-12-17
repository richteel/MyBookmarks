# MyBookmarks: design

_Drafted 2026-12-13. Status: approved design. Decisions marked **Decided** come from Richard._

## 1. Goals

- One set of bookmarks per account, kept in sync across every browser and machine.
- Works fully offline. The server only stores and relays changes.
- Everything is end-to-end encrypted. The server, its database and its backups hold only ciphertext.
- Several accounts per person (personal, family members, District 53, District 65), one per Chrome profile.
- Easier to organize than the old app: reliable drag and drop, sort modes, duplicate handling, rich notes.
- Find bookmarks by describing them ("that site with the free circuit simulator").
- Self-hosted on the 10-inch rack at `https://bookmarks.yourdomain.com`, public on GitHub, with room to become a hosted service later.

## 2. Decisions

| # | Topic | Decision |
|---|---|---|
| D1 | Encryption | **Decided.** End-to-end. The passphrase never leaves the browser. A lost passphrase and recovery key means lost data (section 6.5). |
| D2 | Sign-in | **Decided.** The app handles sign-in itself: Google, GitHub, Microsoft, Facebook, plus any OpenID Connect provider (Authentik can be one). Registration modes: closed, invite-only, open. |
| D3 | Database | **Decided.** SQLite on a `local-path` volume, backed up nightly to n2unit03. |
| D4 | Deployment | **Decided.** Ansible role in the Server-Network repo, the same pattern as Jellyfin. |
| D5 | Repo | **Decided.** Public on GitHub. |
| D6 | Address | **Decided.** `bookmarks.yourdomain.com`. |
| D7 | Notes | **Decided.** Editor with **Visual** and **Markdown** tabs, like WordPress. Stored as Markdown. Existing HTML notes are converted. |
| D8 | Last visited | **Decided.** Counts clicks made in the app. |
| D9 | Sorting | **Decided.** A saved sort per folder, plus a per-view override (section 7.3). |
| D10 | URLs | **Decided.** Each URL is stored once and can be placed in several folders (section 5.2). |
| D11 | Page fetching | **Decided.** Server fetches public page metadata. Private addresses and items marked sensitive are never fetched. |
| D12 | Front end | **Decided.** TypeScript in the browser (no Blazor). |
| D13 | Version 1 scope | **Decided.** Includes the bookmarklet and extension, tags, and importing old exports. |
| D14 | Sharing | **Decided.** Accounts can share with each other, with sensitivity warnings (section 9). |
| D15 | UI library | **Decided.** Preact. |
| D16 | Notes location | **Decided.** Notes belong to the placement, so each spot can have its own notes. |
| D17 | Auto-sorted folders | **Decided.** Dragging to reorder is blocked, with a hint to switch the saved sort to Manual. |
| D18 | Sharing level | **Decided.** Whole tabs only. |
| D19 | Sharing permissions | **Decided.** View or Edit, per person. |
| D20 | License | **Decided.** AGPL-3.0. |

## 3. Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (one per Chrome profile)"]
        UI["App UI<br/>TypeScript PWA"]
        SW["Service worker<br/>offline app shell"]
        IDB[("IndexedDB<br/>ciphertext only")]
        CRY["Web Crypto<br/>keys in memory after unlock"]
        AI["Web Worker<br/>search index + embedding model"]
        UI --- CRY --- IDB
        UI --- AI
        SW --- UI
    end
    EXT["Bookmarklet / extension"] -- "opens /add#url=…" --> UI
    UI -- "HTTPS: sign-in, sync of encrypted records" --> API
    subgraph Server["ASP.NET Core (.NET 10) in k3s"]
        API["Sync + account API"]
        AUTH["External sign-in<br/>Google · GitHub · Microsoft · Facebook · OIDC"]
        META["Metadata fetcher<br/>public addresses only"]
        DB[("SQLite<br/>encrypted blobs")]
        API --- DB
        API --- AUTH
        API --- META
    end
    META -- "title, description, og:image, favicon" --> WEB((Public web))
```

### 3.1 Server

- ASP.NET Core on .NET 10 (LTS), minimal APIs, EF Core with SQLite.
- Stores accounts, sign-in identities, wrapped keys, encrypted records, sync cursors, shares and invites.
- Cannot read bookmark content. It sees record IDs, sizes, timestamps and which account owns or shares what.
- Serves the built front end as static files.
- Exposes `/healthz` and Prometheus `/metrics` for the rack's monitoring.
- Checks GitHub releases once a day and shows "version X is available" on the admin page. The web app itself updates through its service worker.

### 3.2 Browser app

- TypeScript, built with Vite. It's an installable PWA: users open the URL, sign in, and click Install. There's nothing to set up.
- UI library: **Preact** (about 4 KB, D15). Plain DOM code is how the old app got hard to change. Preact keeps the app light and still TypeScript.
- Libraries:
  - IndexedDB through `idb`
  - drag and drop through SortableJS
  - rich notes through TipTap (Visual tab) and CodeMirror 6 (Markdown tab)
  - keyword search through MiniSearch
  - semantic search through transformers.js running `all-MiniLM-L6-v2`, about 23 MB, downloaded once and cached

## 4. Accounts and sign-in

- **Sign-in** proves who you are. It uses Google, GitHub, Microsoft or Facebook, or a generic OpenID Connect provider.
- **Unlock** is a separate step that decrypts your data, using your passphrase (or a device unlock, section 6.4).
- One app account can have more than one sign-in linked (for example Google and GitHub). Accounts are **never** merged automatically because an email matches.
- Each Chrome profile keeps its own storage, so each profile stays signed in to its own account. That covers personal, wife's, mother's, District 53 and District 65.
- **Registration modes** (admin setting):
  - *Closed*: no new accounts.
  - *Invite-only*: an admin creates a one-time invite link.
  - *Open*: anyone can sign up.
- Default: invite-only. The first admin is named in configuration (`Auth:BootstrapAdmins`, for example `Google:you@gmail.com`), not "whoever signs in first", so nobody can claim a fresh server before you do. Setup steps: [sign-in-setup.md](sign-in-setup.md).
- Provider requirements:
  - Facebook needs business verification.
  - Google needs a privacy policy and app verification before the general public can use it.
  - Apple needs a paid developer account, so it's left out for now.

## 5. Data model

The server's tables are shown in the ERD in [database.md](database.md). The records below live **inside** the encrypted `SyncRecords.Data`.

All content fields are encrypted in the browser. The server only sees the record envelope: `id`, `type`, `collectionId`, `version`, `updatedAt`, `deleted`, and the ciphertext.

### 5.1 Collections

A **collection** is the unit of encryption and sharing. Each tab is a collection with its own random key.

### 5.2 Records

| Record | Fields (inside the ciphertext) |
|---|---|
| Tab | title, color/icon, position, saved sort |
| Folder | title, parent, position, saved sort |
| Link | URL, normalized URL, fetched title, summary, thumbnail, favicon, visit count, last visited, link health |
| Placement | link (or none for a plain heading), parent folder or tab, display title, short note, detailed note, tags, sensitive flag, position, created |
| Tag | name, color |

- **Link vs placement (D10).** A URL is stored once as a Link. Each spot it appears in is a Placement. Visits, summary and thumbnail belong to the Link, so they're shared by every placement.
- Notes belong to the **placement** (D16), because the same site can mean different things in different tabs.
- **IDs** are UUIDv7: unique on every machine, and they sort by creation time. This removes the old `bookmark_123` clashes.
- **Positions** are fractional-index strings stored per parent. A move changes only that item's parent and position, so it can't disturb other folders. This is the fix for the old drag-and-drop bug.
- **Deletes** are soft (`deleted = true`) and go to Trash for 30 days, so other devices learn about the delete.

## 6. Encryption

### 6.1 Keys

```mermaid
flowchart TD
    P["Passphrase<br/>(never leaves the browser)"] -- Argon2id --> KEK[Key-encryption key]
    RK["Recovery key<br/>(printed / saved by user)"] --> RKEK[Recovery wrapping key]
    KEK -- wraps --> AMK["Account master key<br/>(random 256-bit)"]
    RKEK -- wraps --> AMK
    AMK -- wraps --> PRIV["Account private key<br/>(ECDH P-256)"]
    AMK -- wraps --> CK1["Collection key: your tabs"]
    PRIV -- "unwraps (sharing)" --> CK2["Collection key: tab shared with you"]
    CK1 --> REC["Records: AES-256-GCM"]
    CK2 --> REC
```

- The server stores only the wrapped (encrypted) keys and the public key.
- Changing the passphrase re-wraps the account master key. The data doesn't need to be re-encrypted.
- Argon2id runs in WebAssembly (`hash-wasm`), with parameters stored per account so they can be raised later.

### 6.2 What the server can and cannot see

| Can see | Cannot see |
|---|---|
| Your sign-in email and provider | Tab, folder and bookmark titles |
| How many records you have and their sizes | URLs, notes, tags |
| When records change | Search queries (search runs in the browser) |
| Who shares a collection with whom | Collection names |
| URLs sent for metadata fetching, briefly in memory (never written to disk or logs) | Items marked sensitive (never sent) |

### 6.3 Local cache

IndexedDB holds the same ciphertext the server has. Keys exist only in memory after unlock, so copying the browser profile, backups or password-stealing malware that grabs profile folders get nothing readable.

### 6.4 Unlock options

- **Passphrase** on every visit (most secure).
- **Windows Hello or a passkey**, where the browser supports the WebAuthn PRF extension. Set up per device in Settings: it creates a passkey for the site, and the secret the authenticator derives from it (after the fingerprint, face or PIN check) wraps the master key in IndexedDB. Nothing goes to the server. It asks by itself when the app opens, not after Lock or auto-lock, and the 90-day passphrase check still applies. Code: `client/src/vault/hello.ts`.
- **"Keep unlocked on this device for N days"** (default off). This stores a non-extractable device key. It's convenient but weaker: anyone who can use that Windows login can open the app.
- Auto-lock after a set idle time.

### 6.5 Lost passphrase: user responsibility

The app shows this message clearly, and repeats it:

> Your passphrase is the only key to your data. We never see it and cannot reset it. If you lose both your passphrase and your recovery key, **your bookmarks cannot be recovered by anyone, including us.** Keeping them safe is your responsibility. Store them in a password manager such as **eWallet**, **KeePass / KeePassXC**, **Bitwarden** or **1Password**, and keep the printed recovery sheet somewhere safe.

Where it appears:
1. **Account setup.** You can't continue until you tick "I understand my data cannot be recovered without my passphrase or recovery key" **and** download or print the recovery sheet.
2. **Every 90 days**, a reminder asks you to check your passphrase. You type it in, and nothing changes. You can turn this off.
3. **Settings → Security**, always visible.
4. **Before changing the passphrase**, and before an export.
5. **Terms of Service**, before going public. The liability wording there is yours to decide. Get legal advice if it becomes a paid or ad-supported service.

### 6.6 Exports

- Default export: an encrypted `.mybookmarks` file protected by a passphrase, which can be different from the account one.
- Plain JSON or HTML export is available, after a warning that names how many items are marked sensitive.

## 7. Using the app

### 7.1 Layout

- A tab bar or sidebar for tabs, with a tree of folders and cards for bookmarks: favicon, title, short note, and a small thumbnail if there is one.
- A **short note** appears under the title. The **detailed note** expands when you click "More".
- Light and dark themes that follow the system setting, plus Ctrl+K quick search.
- Each tab has an "Edit" mode. Outside edit mode a click opens the link, and in edit mode a click selects it. This avoids opening links by accident while organizing.

### 7.2 Editing

- **Enter saves** in every single-line field. **Esc cancels.** In note editors Enter adds a new line and **Ctrl+Enter** saves.
- Every change can be undone (Ctrl+Z and an "Undo" toast). Version history keeps earlier versions of each item.
- Drag and drop shows clear drop zones (above, below, inside), keeps the drop target visible, and scrolls automatically. Each item also has a **Move to…** option that opens a folder picker, which also works from the keyboard.

### 7.3 Sorting (D9)

- **Saved sort**, set per tab or folder in edit mode, and synced. It's permanent. Options:
  - Manual
  - A–Z
  - Z–A
  - Last visited
  - Most visited
  - Date added
- If the saved sort isn't Manual, new items take their sorted place automatically, which suits pages like acronym lists.
- **View sort**, a dropdown on each tab: "Saved order" (default), Manual, or any of the other options. It's remembered per device and doesn't change the saved sort.
- In a folder whose saved sort isn't Manual, dragging to reorder is blocked and a hint says "This folder is sorted A–Z. Change its sort to Manual to arrange items by hand." Dragging items **into** or **out of** the folder still works (D17).

### 7.4 Duplicates (D10)

- When you add a URL that already exists, the app says "Already saved in Network › Switches and Home". You can add another placement, open the existing one, or cancel.
- Bookmarks with more than one placement show a small "2 places" badge. In edit mode it lists the other places.
- When you edit a URL that has several placements, the app asks: "This link is also in 2 other places. **Change all** or **Only this one**?" "Only this one" creates a new Link for this placement.
- A **Duplicates** tool finds near-matches (http/https, `www.`, trailing slash, tracking parameters) and merges them.

### 7.5 Notes editor (D7)

- Two tabs, like WordPress's Visual and Code tabs:
  - **Visual**: TipTap, with a toolbar for bold, italic, links, lists, headings, tables and code. No Markdown knowledge needed.
  - **Markdown**: CodeMirror 6, with Markdown highlighting, for people who prefer to type it.
- Switching tabs converts in both directions without losing anything. The last tab you used is remembered per device.
- Stored as Markdown, so it stays portable and readable in exports.
- **Hidden text replaces the old hidden spans.** Select text and click **Hide**. The text then shows as `••••••` with a 👁 button to reveal it for 30 seconds and a 📋 button to copy it without showing it.
  - In the editor it shows with a dashed border so you know it's hidden.
  - It's stored with a custom marker (`||hidden text||`). In the Markdown tab the text between the markers is masked as `••••••` too, and only shows while the cursor is inside it, so switching tabs doesn't expose it to someone looking at your screen.
- Any hidden text automatically marks the bookmark **sensitive**. A bookmark can also be marked sensitive by hand.
- Sensitive items are:
  - never sent for page fetching
  - left out of the semantic search index
  - masked in print view
  - counted in sharing and export warnings
- **Conversion of old notes.** Your latest export has 84 notes; 13 contain HTML:
  - 6 hidden spans become hidden text
  - 1 table becomes a table
  - links and bold convert directly
  - each conversion is shown for review during import
  - the first line becomes the short note, and anything longer becomes the detailed note

## 8. Search and AI

- Everything runs in the browser, so it works offline and the server never sees your queries.
- **Keyword search** with MiniSearch covers titles, URLs, notes, tags and fetched summaries. It's typo-tolerant.
- **Describe-it search** uses a small embedding model in a Web Worker (transformers.js, `all-MiniLM-L6-v2`, about 23 MB, downloaded once).
  - The model turns each bookmark's text into numbers that capture its meaning.
  - A description is matched by meaning, so "free tool to draw circuits" can find a bookmark titled "Falstad".
  - Embeddings are stored encrypted in IndexedDB.
- The search box runs both searches. Results can be ranked by **Relevance**, **Last visited** or **Most visited**.
- **Page metadata (D11):**
  - When you save a link, the server fetches the page's title, description, `og:image` and favicon, and the browser encrypts and stores them.
  - The fetcher only reaches public addresses. It refuses `10.x`, `172.16–31.x`, `192.168.x`, `127.x`, link-local and IPv6 private ranges, checking after every redirect. A Kubernetes NetworkPolicy enforces the same limit.
  - It also enforces size and time limits and only accepts HTML and images.
  - Thumbnails are resized to small WebP images before they're stored.
- **Link health:** a weekly check (also through the server's fetcher) flags dead links.

## 9. Sharing (D14)

- You share a whole **tab** with another account by its email (D18).
- How it works: the tab's collection key is encrypted for the other account's public key. The server never sees it.
- Each person gets *View* or *Edit* (D19).
- **Warnings in the share dialog:**
  - If any items in the tab are marked sensitive: "**This tab contains 3 items marked sensitive.** The people you share with will be able to see them, including hidden text." The items are listed.
  - If none are marked: "Nothing in this tab is marked sensitive. If any notes contain passwords or other private information that isn't marked, the people you share with will be able to see it."
- **Removing someone** stops future updates. They may still have the copy they already synced, and the dialog says so.

## 10. Import and capture

- **Import old exports (yes, this is the "merge"):**
  - You pick one or many of the old `bookmarks *.json` files at once.
  - Bookmarks are matched by normalized URL plus folder path, not by the old IDs, which clashed between machines.
  - A preview shows new items, changed notes and duplicates, with a checkbox for each before anything is saved.
  - Running it again with the same files adds nothing.
- Also imports browser bookmark HTML files (Chrome, Edge, Firefox).
- **Bookmarklet:** a link you drag to the bookmarks bar.
- **Browser extension** (Chrome/Edge, then Firefox): a toolbar button. Both open `https://bookmarks.yourdomain.com/add#url=…&title=…` in a small window. The `#` part never reaches the server or its logs. Then you pick a folder and add a note in the already-unlocked app.

## 11. Sync

- Each device keeps an outbox of changed records in IndexedDB.
- When online, it pushes the outbox, then pulls everything since its last cursor. The server gives every change a sequence number per collection.
- **Conflicts:** the server rejects a push whose base version is stale. The browser decrypts both versions, merges them field by field, and keeps the losing version in history so nothing is silently lost.
- Sync runs on start, on focus, every few minutes, and right after an edit. A small status icon shows Synced, Offline (N pending) or Error.

## 12. Deployment on the 10-inch rack

From `D:\Network\Network_Projects_10inch_rack\Documentation\10-inch-rack-overview.md`:

- **Image:** GitHub Actions builds `ghcr.io/richteel/mybookmarks` (amd64) on each release tag.
- **Ansible role** `bookmarks` in `richteel/Server-Network`, following `roles/jellyfin`:
  - namespace, Deployment (1 replica), Service
  - Ingress on the public entrypoints (`web-pub` / `websecure-pub`), alongside Jellyfin
  - cert-manager certificate, Dyn DNS record for `bookmarks.yourdomain.com`
- **Storage:** a `local-path` volume for SQLite. Node affinity keeps it **off k3s02**, whose 5400 rpm disk stalls.
- **Backups:** a nightly CronJob copies the database with SQLite's online `.backup` command to `n2unit03:/proxmox-nas/bookmarks-backup`, with a stale-backup alert like the Authentik one. The backups contain only ciphertext.
- **Monitoring:** a ServiceMonitor for `/metrics`, and a blackbox probe of the public URL.
- **Secrets:** OAuth client secrets go in Ansible Vault and become a Kubernetes Secret.
- **NetworkPolicy:** the pod may reach the internet and DNS but not `10.0.0.0/8` or other private ranges.
- **Size:** about 100–200 MB RAM and well under 1 vCPU. The k3s VMs are documented at 2 vCPU / 4 GB each; check that headroom before deploying.

## 13. Future: public service

- The hosted service needs nothing from users beyond signing in and installing the PWA.
- Self-hosters get a `docker compose` file and the update notice on the admin page.
- **Ads and end-to-end encryption conflict.** Ad scripts on the same page could read decrypted notes. If ads are ever added:
  - they must run in a sandboxed iframe from a separate origin
  - they must sit behind a strict Content-Security-Policy
  - they must never appear on unlocked views
- License: **AGPL-3.0** (D20). Anyone who runs a modified copy as a public service must publish their changes, which protects a future hosted offering.

## 14. Open questions

None. All design questions were answered on 2026-12-13.
