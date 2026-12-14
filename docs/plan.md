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

## Needed from you

- **Before Phase 0:** confirm the GitHub repo name (`richteel/MyBookmarks`?) and that it can be made public now.
- **Before Phase 1 sign-in testing:** register OAuth apps for Google, GitHub, Microsoft and Facebook with callback `https://bookmarks.yourdomain.com/signin-<provider>` (plus `https://localhost:<port>` for development). You create these in each provider's console; I'll write a step-by-step guide in Phase 1.
- **Before Phase 4:** check the k3s VMs' actual memory headroom (documented as 4 GB each).
