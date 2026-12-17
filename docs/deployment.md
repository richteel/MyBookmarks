# Deploying MyBookmarks

This guide covers putting MyBookmarks on a server so it can be reached at an address such as `https://bookmarks.example.com`. For running it on your own computer while developing, see the README.

## What has been tested

> **One path has been used for a real installation: A.** Last reviewed 2026-12-14 against release 0.1.3.
>
> | Path | Status |
> |---|---|
> | **A. k3s (Kubernetes) with the Ansible role** | **Tested: fresh install and update.** Installed 0.1.2 at `https://bookmarks.yourdomain.com` on 2026-12-14. Checked: the pod runs, the Let's Encrypt certificate was issued, the health check, security headers and Google sign-in redirect work, a re-run reports no change, and a manual backup wrote the database and keys to the NAS. Updated to 0.1.3 the same day: the backup before the update ran, then the new version started (and each release up to 0.1.8 since). **Restore tested on a copy:** the newest backup and its keys were restored into a throwaway pod running 0.1.8, which passed the integrity check and its database health check. Restoring over the live copy has not been run. Alerts for a stale backup and for the app being down are in place. |
> | B. Docker Compose with Caddy | **Not tested.** Written from the image's settings. |
> | C. Without containers (.NET + systemd + nginx) | **Partly tested.** The published app was started in Production mode with its own data folder on Windows 11: the health check, pages, security headers, database and key folder all worked. The Linux service, nginx, HTTPS and sign-in steps have not been tested. |
>
> Other scenarios (other reverse proxies, other Kubernetes distributions, Windows hosting, cloud app services, more than one copy of the app) have **not been tested**. They may work if they meet the requirements below.
>
> Also tested: the release image is built for every tag, published as `ghcr.io/richteel/mybookmarks:<version>`, and can be pulled without signing in.

## Requirements for every method

- **HTTPS.** The browser does all encryption with the Web Crypto API, which browsers only allow on secure (HTTPS) pages or `localhost`. Over plain HTTP, the app cannot unlock.
- **A host name** with a DNS record pointing at the server, such as `bookmarks.example.com`.
- **At least one sign-in provider.** Register MyBookmarks with Google, GitHub, Microsoft, Facebook or an OpenID Connect server such as Authentik; see [sign-in-setup.md](sign-in-setup.md). Each provider needs the callback address `https://<host>/signin-<provider>`. For OpenID Connect it's `https://<host>/signin-oidc-<name>`.
- **A first admin**, set as `Provider:email`, for example `Google:you@gmail.com`. That account becomes an admin when it first signs in, and can then create invites.
- **Persistent storage** for the data folder (`/data` in the container). It holds:
  - `mybookmarks.db`: the SQLite database. Accounts and sign-in records are in the clear; bookmarks are encrypted by the browser before they arrive.
  - `keys/`: the keys that sign session cookies. They are stored unencrypted (the app logs a warning about this at start-up), so protect the folder like a password file. If they are lost, everyone is signed out, but no bookmarks are lost.
- **A reverse proxy in front.** The container image trusts the `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host` headers from **any** address (`ReverseProxy__TrustForwardedHeaders=true`). Only the proxy should be able to reach port 8080. If clients can reach it directly, they can fake their address, which defeats the rate limits.
- **Outbound internet** on ports 80, 443, 8080 and 8443. The server uses it to fetch page titles and pictures, to talk to sign-in providers, and to call `api.github.com` for the update check (optional). It refuses private and local addresses by itself.
- **One copy of the app.** SQLite on one volume means one running instance; do not scale it out.
- **Resources:** about 100–200 MB of memory and a small share of one CPU.

## Settings

The app reads settings from environment variables. Use a double underscore (`__`) between levels, and `__0`, `__1` for list items.

| Variable | Default | Meaning |
|---|---|---|
| `Auth__Google__ClientId`, `Auth__Google__ClientSecret` | – | Google sign-in. A provider shows only when both are set. |
| `Auth__GitHub__…`, `Auth__Microsoft__…`, `Auth__Facebook__…` | – | The same pair for each of the other providers. |
| `Auth__Oidc__0__Name` / `__DisplayName` / `__Authority` / `__ClientId` / `__ClientSecret` | – | An OpenID Connect provider. Name: 1–31 lowercase letters, digits or dashes. Authority: the issuer URL. |
| `Auth__BootstrapAdmins__0` | – | The first admin, as `Provider:email`. |
| `Registration__DefaultMode` | `InviteOnly` | Who can create an account until an admin changes it on the Admin page: `Closed`, `InviteOnly` or `Open`. |
| `Storage__DataDirectory` | `/data` in the image | Where the database and keys live. |
| `ReverseProxy__TrustForwardedHeaders` | `true` in the image | Trust the proxy's forwarded headers (see above). |
| `ASPNETCORE_HTTP_PORTS` | `8080;9090` in the image | Ports the app listens on. |
| `Metrics__Port` | `9090` in the image | Prometheus metrics, answered on this port only. Never route it publicly. |
| `Updates__Enabled`, `Updates__Repository` | `true`, `richteel/MyBookmarks` | The admin page's "newer release" check. |
| `RateLimits__AuthPerMinute`, `__ApiPerMinute`, `__MetadataPerMinute` | 30, 600, 60 | Per-address or per-account limits. |

Keep client secrets out of files that go into Git: use Ansible Vault, Kubernetes Secrets, an `.env` file readable only by root, or systemd credentials.

## A. k3s with the Ansible role (the path in use)

The role and its full guide live in the maintainer's infrastructure repository, `richteel/Server-Network`, which is **private**. This section describes what it does, so the same setup can be rebuilt elsewhere. Anyone else should start from B or C.

- Role: `ansible/roles/mybookmarks`
- Playbook: `ansible/playbooks/mybookmarks.yml`
- Guide: `Documentation/Proxmox/mybookmarks-installation.md`

What it sets up:

- **App:** a namespace, and one pod that is non-root, has a read-only root filesystem and is kept off a named node. It uses a 2 GiB `local-path` volume.
- **Secret:** the sign-in providers and first admin come from vault-encrypted variables.
- **Ingress:** Traefik with a Let's Encrypt certificate from cert-manager, plus HSTS and rate-limit middlewares.
- **NetworkPolicies:** traffic in only from Traefik, plus Prometheus on 9090. Traffic out only to DNS and the public internet.
- **Backup:** a nightly CronJob copies the database and keys to an NFS share and keeps 30 days.

The same playbook installs or updates:

1. It picks the newest GitHub release (or `mybookmarks_image_tag` if set).
2. It installs if nothing is running.
3. If another version is running, it backs up first, then updates. A failed backup stops the update.

Steps, in short (the guide has the details):

1. Add the vault-encrypted variables: `mybookmarks_bootstrap_admin`, `mybookmarks_google_client_id` and `mybookmarks_google_client_secret`, plus any other providers.
2. Create DNS records: public, and internal if you use split DNS.
3. `ansible-playbook -i production.ini playbooks/mybookmarks.yml --vault-password-file .vault_pass --check --diff`
4. Run it again without `--check --diff`.
5. Do the [checks after installing](#checks-after-installing).

To reuse the role on another k3s cluster, change the defaults in `ansible/roles/mybookmarks/defaults/main.yml`:

- hostname
- node names in `mybookmarks_avoid_nodes`
- storage class
- cert-manager issuer and Traefik entrypoints
- NFS backup share

Those parts are specific to this rack.

## B. Docker Compose with Caddy (not tested)

Caddy gets and renews the HTTPS certificate by itself. You need a Linux server with Docker, ports 80 and 443 open to the internet, and a DNS record for the host name pointing at it.

`/opt/mybookmarks/compose.yaml`:

```yaml
services:
  app:
    image: ghcr.io/richteel/mybookmarks:0.1.2   # pin a release; see "Updating"
    restart: unless-stopped
    env_file: .env
    volumes:
      - data:/data
    # No "ports:". Only Caddy, on this Compose network, can reach port 8080.

  caddy:
    image: caddy:2
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config

volumes:
  data:
  caddy_data:
  caddy_config:
```

`/opt/mybookmarks/Caddyfile`:

```
bookmarks.example.com {
    reverse_proxy app:8080
}
```

`/opt/mybookmarks/.env` (run `chmod 600 .env`, and keep it out of Git):

```
Auth__Google__ClientId=...
Auth__Google__ClientSecret=...
Auth__BootstrapAdmins__0=Google:you@gmail.com
```

Start it with `docker compose up -d` in `/opt/mybookmarks`.

- The named volume `data` takes its owner (user 1654, the image's non-root user) from the image.
- If you use a folder on the host instead, run `chown -R 1654:1654` on it first.
- Caddy sends HSTS only if you add it. The app adds its own `Strict-Transport-Security` header on HTTPS requests.

**An existing reverse proxy instead of Caddy:**
- Run only the `app` service.
- Publish it on the loopback address only: `ports: ["127.0.0.1:8080:8080"]`.
- Point the proxy at `http://127.0.0.1:8080`, as in the nginx example in option C.

## C. Without containers: .NET, systemd and nginx (partly tested)

Releases publish only the container image, so build the app from source:

1. **Build it** on any machine with the .NET 10 SDK and Node.js 22.12 or later:

   ```bash
   git clone https://github.com/richteel/MyBookmarks.git && cd MyBookmarks
   git checkout v0.1.2
   (cd client && npm ci && npm run build)   # writes the browser app into the server's wwwroot
   dotnet publish src/MyBookmarks.Server/MyBookmarks.Server.csproj -c Release -o out -p:Version=0.1.2
   ```

2. **Install** on the server:
   - Install the **ASP.NET Core 10 runtime** from Microsoft's packages for your distribution.
   - Create a user and folders: `useradd --system --home /var/lib/mybookmarks mybookmarks`, then `/opt/mybookmarks` for the app and `/var/lib/mybookmarks` for data. Make the data folder owned by `mybookmarks` with mode `700`.
   - Copy `out/` to `/opt/mybookmarks`.

3. **Settings:** put them in `/etc/mybookmarks.env`, owned by root, mode `600`:

   ```
   ASPNETCORE_ENVIRONMENT=Production
   ASPNETCORE_HTTP_PORTS=8080
   Storage__DataDirectory=/var/lib/mybookmarks
   ReverseProxy__TrustForwardedHeaders=true
   Auth__Google__ClientId=...
   Auth__Google__ClientSecret=...
   Auth__BootstrapAdmins__0=Google:you@gmail.com
   ```

   Port 8080 must not be reachable from outside the server. Allow only nginx, with a firewall or by binding to `127.0.0.1`: set `ASPNETCORE_URLS=http://127.0.0.1:8080` instead of `ASPNETCORE_HTTP_PORTS`. To use metrics, add `9090` to the ports and set `Metrics__Port=9090`.

4. **Service:** `/etc/systemd/system/mybookmarks.service`:

   ```ini
   [Unit]
   Description=MyBookmarks
   After=network-online.target
   Wants=network-online.target

   [Service]
   User=mybookmarks
   WorkingDirectory=/opt/mybookmarks
   EnvironmentFile=/etc/mybookmarks.env
   ExecStart=/usr/bin/dotnet /opt/mybookmarks/MyBookmarks.Server.dll
   Restart=on-failure
   NoNewPrivileges=true
   ProtectSystem=strict
   ProtectHome=true
   ReadWritePaths=/var/lib/mybookmarks
   PrivateTmp=true

   [Install]
   WantedBy=multi-user.target
   ```

   Then `systemctl daemon-reload && systemctl enable --now mybookmarks`.

5. **nginx and HTTPS** (for example with certbot for the certificate):

   ```nginx
   server {
       listen 443 ssl http2;
       server_name bookmarks.example.com;
       # ssl_certificate and ssl_certificate_key: added by certbot

       client_max_body_size 30m;   # sync uploads can be several MB; matches the app's own limit

       location / {
           proxy_pass http://127.0.0.1:8080;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_set_header X-Forwarded-Host $host;
       }
   }
   server {
       listen 80;
       server_name bookmarks.example.com;
       return 301 https://$host$request_uri;
   }
   ```

## Checks after installing

1. `curl -sI https://<host>/healthz` returns `200`, with a `Strict-Transport-Security` header.
2. `https://<host>/api/version` shows the version you deployed.
3. `https://<host>/` shows the landing page, and `/help` the help page.
4. Sign in with the first admin's provider and choose a passphrase. Save the recovery key, then open **Admin**:
   - set **Who can create an account**;
   - create invites for anyone else.
5. Save a bookmark. Its title and picture should appear, which shows that outbound fetching works.
6. From outside the server, port 8080 (and 9090) must not answer.

## Updating

- Releases are listed at <https://github.com/richteel/MyBookmarks/releases>. The admin page also says when a newer one exists.
- **Back up first.** Database changes run by themselves when the new version starts, and can't be undone except by restoring.
- **A:** rerun the playbook. It backs up and moves to the newest release by itself.
- **B:** change the image tag in `compose.yaml`, then `docker compose pull && docker compose up -d`.
- **C:** build the new tag, stop the service, replace `/opt/mybookmarks`, and start it again.
- Don't follow `latest` without backups: a new version starts using its database changes as soon as it runs.

## Backups and restoring

Back up the database and the `keys` folder together.

- **While running:** `sqlite3 /data/mybookmarks.db ".backup '/backup/mybookmarks-$(date +%F).db'"` makes a consistent copy. Copying the `.db` file alone while the app runs is not safe. Also copy `keys/`.
- **Restoring:**
  1. Stop the app.
  2. Put the saved `.db` in place as `mybookmarks.db`, and delete any `mybookmarks.db-wal` and `mybookmarks.db-shm`.
  3. Restore `keys/`.
  4. Start the app.
- **After a restore:** browsers that synced after the backup still hold their newer copies, and send them again on their next sync.
- **What a backup protects:** the server's copy of everyone's bookmarks, which stays encrypted, plus accounts and sign-in links. It can't help someone who lost both their passphrase and recovery key; nobody can open those bookmarks.

## Monitoring

- **Health:** `GET /healthz` answers `Healthy` when the app and its database are working. Use it for container health checks or an uptime probe.
- **Metrics:** Prometheus metrics are on the metrics port at `/metrics`. Request counts and durations come from `prometheus-net`.
- **Logs:** written to standard output: `docker compose logs app`, `journalctl -u mybookmarks`, or `kubectl logs`.
