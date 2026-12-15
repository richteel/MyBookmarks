# MyBookmarks: build plan

_Drafted 2026-12-13. Companion to [design.md](design.md). Each phase ends with something you can try and approve before the next one starts._

| Phase | Delivers | You can try |
|---|---|---|
| 0. Repo setup | .NET 10 solution, Vite + TypeScript client, tests, GitHub Actions (build, test, image to ghcr.io on tag), license, README, `CONTRIBUTING`. | CI is green on a pull request. |
| 1. Server foundation | SQLite schema, external sign-in (Google, GitHub, Microsoft, Facebook, generic OIDC), registration modes and invites, admin page, account linking, sync API (push/pull, versions, cursors), health and metrics. | Sign in locally with Google or GitHub; closed mode refuses new accounts. |
| 2. Encryption and sync engine | Passphrase setup with the "cannot be recovered" agreement, recovery sheet, password-manager guidance, unlock and auto-lock, Windows Hello/passkey unlock where supported, encrypted IndexedDB, outbox, conflict merge, sync status icon. | Two browser profiles on one account stay in sync, including while offline. |
| 3. Bookmarks UI | Tabs, folders, cards, short and detailed notes, notes editor with Visual and Markdown tabs and hidden text, sensitive flag, edit mode, reliable drag and drop plus Move to…, saved and view sorting, Enter/Esc/Ctrl+Enter, undo, trash, history, light/dark, Ctrl+K, print view. | Rebuild one of your tabs by hand and reorganize it. |
| 4. Deploy to the rack | Ansible role in Server-Network: namespace, Deployment off k3s02, public Ingress, certificate, Dyn DNS, vault secrets, NetworkPolicy, nightly backup to n2unit03 with alert, ServiceMonitor, blackbox probe. GitHub release update check on the admin page. | Use `https://bookmarks.yourdomain.com` on the desktop and laptop. |
| 5. Import and export | Multi-file import of old JSON exports with preview and dedupe, HTML-to-Markdown note conversion (hidden spans → hidden text), browser HTML import, encrypted `.mybookmarks` export/import, plain export with sensitivity warning. | Import all your old exports into one clean set. |
| 6. Links and duplicates | Link/placement split in the UI, "already saved" prompt, "N places" badge, "Change all / Only this one" on URL edit, duplicate finder and merge, tags. | Clean up the 14 duplicate URLs. |
| 7. Metadata, search and AI | Server metadata fetcher with private-address blocking, thumbnails and favicons, link-health check, keyword search, describe-it semantic search in a Web Worker, ranking by relevance, last visited or most visited. | Search by describing a site. |
| 8. Capture | Bookmarklet, Chrome/Edge extension, then Firefox. | Save the page you're on in two clicks. |
| 9. Sharing | Public/private key pairs, share a tab with View/Edit, sensitivity warnings, removing access. | Share a Toastmasters tab between the District 53 account and your personal one. |

## Status (2026-12-14)

| Phase | State |
|---|---|
| 0–1 | Done. |
| 2 | Done, except **Windows Hello/passkey unlock** (not started). "Keep unlocked on this device" covers day-to-day use. |
| 3 | Done, except **version history** of a bookmark (not started). |
| 4 | **Installed 2026-12-14:** 0.1.8 runs at `https://bookmarks.yourdomain.com`. The Ansible role is in the rack repo (`richteel/Server-Network`); one playbook installs, or updates to the newest release after a backup (tested with 0.1.2 → 0.1.3). See `Documentation/Proxmox/mybookmarks-installation.md` there. General deployment guide for any server: [deployment.md](deployment.md). Releases up to `v0.1.8` are published. Restore tested on a copy, ServiceMonitor on, and alerts for a stale backup and for the app being down (2026-12-14). A blackbox probe checks `/healthz` every minute through public DNS and the router, with alerts if it fails or the certificate is near expiry. The GitHub release update check is done (admin page). |
| 5 | Done. All 112 old export files parse. |
| 6 | Done (duplicates page; "already saved" prompt, "N places", "Change all / Only this one" and tags were done in Phase 3). |
| 7 | Done, except **describe-it semantic search**. Keyword search tolerates typos and ranks by relevance; sorting by last or most visited is available. |
| 8 | Bookmarklet and Chrome/Edge extension done (extension loads unpacked from `extension/`). **Firefox** not started. |
| 9 | Done. |

### UI polish to do (from first use, 2026-12-14)

- ~~A landing page for people who aren't signed in~~: done. Signed-out visitors at `/` see what MyBookmarks is and how to start; `/help` has how-to sections and FAQs, linked from the header, footer and sign-in page. Add to the help page as features change.
- ~~Bookmarks that sit directly in a folder, between its subfolders, are easy to miss~~: done. A folder's own bookmarks now show in one grid under its heading, before its subfolders.

## Needed from you

- **Before Phase 0:** confirm the GitHub repo name (`richteel/MyBookmarks`?) and that it can be made public now.
- **Before Phase 1 sign-in testing:** register OAuth apps for Google, GitHub, Microsoft and Facebook with callback `https://bookmarks.yourdomain.com/signin-<provider>` (plus `https://localhost:<port>` for development). You create these in each provider's console; I'll write a step-by-step guide in Phase 1.
- **Before Phase 4:** check the k3s VMs' actual memory headroom (documented as 4 GB each).
