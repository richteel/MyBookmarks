# Setting up sign-in providers

MyBookmarks doesn't store passwords. People sign in with an account they already have. Each provider you want to offer needs a one-time registration in that provider's developer console. That registration produces a **client ID** and **client secret**, which you give to the server.

Only configured providers appear on the sign-in page. Start with one (Google is the easiest) and add others later.

> Provider consoles change their menus often. If a step doesn't match what you see, look for the same idea under a nearby menu name.

## Addresses you'll need

Each provider sends the browser back to a fixed path on your server after sign-in:

| Provider | Production redirect URI | Local development redirect URI |
|---|---|---|
| Google | `https://bookmarks.yourdomain.com/signin-google` | `http://localhost:5173/signin-google` |
| GitHub | `https://bookmarks.yourdomain.com/signin-github` | `http://localhost:5173/signin-github` |
| Microsoft | `https://bookmarks.yourdomain.com/signin-microsoft` | `http://localhost:5173/signin-microsoft` |
| Facebook | `https://bookmarks.yourdomain.com/signin-facebook` | `http://localhost:5173/signin-facebook` |
| OpenID Connect (e.g. Authentik) | `https://bookmarks.yourdomain.com/signin-oidc-<name>` | `http://localhost:5173/signin-oidc-<name>` |

`5173` is the Vite development server, which forwards these paths to the .NET server. If you run only the .NET server, use `http://localhost:5120` instead.

## Privacy policy and terms URLs

Several providers ask for these. The app has both pages, reachable without signing in:

| | URL |
|---|---|
| Privacy policy | `https://bookmarks.yourdomain.com/privacy` |
| Terms of service | `https://bookmarks.yourdomain.com/terms` |
| Data deletion instructions (Facebook) | `https://bookmarks.yourdomain.com/privacy` (the "Your choices" section) |
| App home page | `https://bookmarks.yourdomain.com/` |

They go live with the first deployment (Phase 4). You can enter them in the provider consoles now. Review the wording (`client/src/pages/Legal.tsx`) before opening the service to the public.

## Google

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project, for example "MyBookmarks".
2. Open **APIs & Services → OAuth consent screen**. In current consoles this opens **Google Auth Platform**; click **Get started** and fill in the short wizard:
   - App name: MyBookmarks. User support email: yours.
   - Audience: **External**.
   - Contact information: your email. Agree to the policy and click **Create**.

   The wizard doesn't ask about scopes or test users. Both are set afterwards, from the **Google Auth Platform** menu on the left:
   - **Data Access** (scopes): leave it as it is. You don't need to add any scopes. The app asks only for `openid`, `email` and `profile` when someone signs in, and those basic scopes don't need Google's app verification.
   - **Audience → Test users → Add users**: while the app's publishing status is **Testing**, only the Google accounts listed here can sign in (up to 100). Add your own, your wife's, your mother's and the District accounts, then **Save**. **Publish app** (on the same page) would let any Google account sign in; that's needed only if you open the service to the public.
3. Open **Clients → Create client** (older consoles: **APIs & Services → Credentials → Create credentials → OAuth client ID**).
   - Application type: **Web application**.
   - Authorized redirect URIs: add both Google URIs from the table above.
4. Copy the **Client ID** and **Client secret**.

## GitHub

GitHub allows one callback URL per app, so create **two** apps: one for production and one for development.

1. GitHub → your profile picture → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Application name: "MyBookmarks". Homepage URL: `https://bookmarks.yourdomain.com`.
3. Authorization callback URL: the production GitHub URI from the table.
4. Register, then **Generate a new client secret**. Copy the Client ID and secret.
5. Repeat with name "MyBookmarks (dev)", homepage `http://localhost:5173`, callback `http://localhost:5173/signin-github`.

## Microsoft

Works with personal Microsoft accounts (Outlook, Hotmail, Xbox) and work or school accounts.

1. Go to the [Microsoft Entra admin center](https://entra.microsoft.com/) → **Identity → Applications → App registrations → New registration**. A personal Microsoft account may first be asked to create a free Azure account or directory.
2. Name: MyBookmarks.
3. Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**.
4. Redirect URI: platform **Web**, the production Microsoft URI. After creating it, open **Authentication** and add the development URI too.
5. Copy the **Application (client) ID** from the Overview page.
6. **Certificates & secrets → New client secret**. Copy the secret's **Value** (not its ID). Secrets expire after at most 24 months: put a reminder in your calendar to create a new one.

## Facebook

1. Go to [Meta for Developers](https://developers.facebook.com/) → **My Apps → Create App**.
2. Use case: **Authenticate and request data from users with Facebook Login**.
3. In the Facebook Login settings, add the production URI to **Valid OAuth Redirect URIs**. `localhost` addresses are allowed automatically while the app is in development mode.
4. Make sure the **email** permission is included.
5. **App settings → Basic**: copy the **App ID** and **App secret**.
6. While the app is in **Development** mode, only people with a role on the app (add them under **App roles**) can sign in. Switching to **Live** requires a privacy policy URL and data deletion instructions, and Meta may ask for business verification.

## Authentik or another OpenID Connect provider (optional)

Your rack's Authentik is reachable only inside the rack network and over OpenVPN, so this option works only from there.

1. In Authentik: **Applications → Providers → Create → OAuth2/OpenID Provider**.
   - Client type: Confidential.
   - Redirect URI: `https://bookmarks.yourdomain.com/signin-oidc-authentik`.
   - Scopes: `openid`, `email`, `profile`.
2. Create an **Application** that uses this provider.
3. Note the Client ID, Client secret and the **OpenID Configuration Issuer** URL (the authority).

## Giving the settings to the server

The settings live under `Auth` in configuration. Never commit secrets to the repository.

### Local development

Use .NET user secrets, which are stored outside the repository:

```powershell
cd src/MyBookmarks.Server
```

```powershell
dotnet user-secrets set "Auth:Google:ClientId" "<client id>"
```

```powershell
dotnet user-secrets set "Auth:Google:ClientSecret" "<client secret>"
```

Use the same pattern for `Auth:GitHub:…`, `Auth:Microsoft:…` and `Auth:Facebook:…` (for Facebook, the App ID is the ClientId and the App secret is the ClientSecret).

For an OpenID Connect provider:

```powershell
dotnet user-secrets set "Auth:Oidc:0:Name" "authentik"
```

```powershell
dotnet user-secrets set "Auth:Oidc:0:DisplayName" "Authentik"
```

```powershell
dotnet user-secrets set "Auth:Oidc:0:Authority" "https://auth.yourdomain.com/application/o/mybookmarks/"
```

Then set `Auth:Oidc:0:ClientId` and `Auth:Oidc:0:ClientSecret` the same way.

Without any provider configured, development still works: the **Dev sign-in** lets you sign in as any email address. It is switched off outside the Development environment.

### Production (Kubernetes)

Environment variables use double underscores in place of colons, for example `Auth__Google__ClientId`. In Phase 4 the Ansible role will put them in a Kubernetes Secret from Ansible Vault.

## Becoming the first admin

New accounts start as invite-only, so the first admin is named in configuration:

```powershell
dotnet user-secrets set "Auth:BootstrapAdmins:0" "Google:you@gmail.com"
```

The format is `Provider:email`. When an account is **created** by a matching sign-in, it becomes an admin, even when registration is closed or invite-only. You can list several. After that, admins can make other accounts admins on the Admin page.

In development, `appsettings.Development.json` makes `Dev:admin@example.com` an admin.

## Registration modes

Admins choose on the Admin page:

| Mode | New accounts |
|---|---|
| Closed | None, not even with an invite. Existing accounts still sign in. |
| Invite only (default) | Only with a one-time invite link that an admin creates. |
| Open | Anyone who signs in with a configured provider. |
