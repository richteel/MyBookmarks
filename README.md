# MyBookmarks

Bookmarks that stay in sync across every browser and machine, work offline, and are end-to-end encrypted.

> **Status:** early development (Phase 0 of the [build plan](docs/plan.md)). Nothing here is usable yet.

## What it will do

- One set of bookmarks per account, synced to every browser you sign in from, and fully usable offline.
- End-to-end encryption: your passphrase never leaves your browser, so the server stores only data it cannot read.
- Sign in with Google, GitHub, Microsoft, Facebook or any OpenID Connect provider.
- Tabs and folders with reliable drag and drop, saved and per-view sorting, and short and detailed notes with hidden text.
- Find bookmarks by describing them, using a small AI model that runs in your browser.
- Share a tab with another account.

See the [design](docs/design.md), the [database ERD](docs/database.md), the [sign-in setup guide](docs/sign-in-setup.md) and [how the app works offline as a PWA](docs/pwa.md).

## Important: your passphrase

Your passphrase is the only key to your data. Nobody, including whoever runs the server, can reset it. If you lose both your passphrase and your recovery key, your bookmarks cannot be recovered. Keep them in a password manager such as eWallet, KeePass / KeePassXC, Bitwarden or 1Password.

## Repository layout

| Path | Contents |
|---|---|
| `src/MyBookmarks.Server` | ASP.NET Core (.NET 10) sync server. It also serves the built browser app. |
| `client` | Browser app: TypeScript, Preact, Vite. Builds into the server's `wwwroot`. |
| `tests` | Server tests (xUnit). Client tests live next to the code in `client/src`. |
| `docs` | Design and build plan. |
| `.github/workflows` | CI on every push and pull request; container image and GitHub release on version tags. |

## Development

Requirements: [.NET 10 SDK](https://dotnet.microsoft.com/download) and [Node.js 24 or later](https://nodejs.org/).

```powershell
dotnet run --project src/MyBookmarks.Server
```

In a second terminal:

```powershell
cd client; npm install; npm run dev
```

Open the address Vite prints (usually http://localhost:5173). API calls are forwarded to the server on port 5120. With no sign-in providers configured, use **Dev sign-in** and the email `admin@example.com`, which is an admin in development.

Run all checks before opening a pull request:

```powershell
dotnet test
```

```powershell
cd client; npm run lint; npm run typecheck; npm test; npm run build
```

## Running with Docker

```powershell
docker run -p 8080:8080 ghcr.io/richteel/mybookmarks:latest
```

That is enough to look around on `http://localhost:8080`, but not to sign in: that needs a sign-in provider (see [docs/sign-in-setup.md](docs/sign-in-setup.md)). To put it on a server, follow [docs/deployment.md](docs/deployment.md). It covers Kubernetes with Ansible, Docker Compose with Caddy, and running without containers, and says which of those have been tested.

## Releases

Pushing a tag such as `v0.1.0` builds and publishes `ghcr.io/richteel/mybookmarks:0.1.0` and creates a GitHub release. Tags with a suffix, such as `v0.1.0-beta.1`, are marked as pre-releases and don't move `latest`.

## License

[GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a service for others, you must make your changes available to its users.
