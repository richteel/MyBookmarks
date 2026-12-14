import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { SyncIndicator } from "../app/SyncIndicator";
import { UpdateNotice } from "../app/UpdateNotice";
import { useOptionalVaultState, VaultProvider } from "../app/VaultContext";
import { useSession } from "../session";

export function Layout({ children }: { children: ComponentChildren }) {
  const { session } = useSession();
  if (session.status === "signedIn") {
    return (
      <VaultProvider key={session.me.id} me={session.me}>
        <Frame>{children}</Frame>
      </VaultProvider>
    );
  }
  return <Frame>{children}</Frame>;
}

function Frame({ children }: { children: ComponentChildren }) {
  const { session, signOut } = useSession();
  const { route, path } = useLocation();
  const vault = useOptionalVaultState();
  // On phones the links fold into a menu; it closes whenever the page changes.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [path]);

  const onSignOut = async () => {
    vault?.lock();
    await signOut();
    route("/signin");
  };

  return (
    <div class="shell">
      <header class="topbar">
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true">◆</span> MyBookmarks
        </a>
        {session.status === "signedIn" && (
          <div class="topbar-end">
            {session.offline && <span class="badge" title="The server can't be reached. You're working from this device's copy.">Offline</span>}
            <SyncIndicator />
            <button type="button" class="nav-toggle" aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(!menuOpen)}>
              <span aria-hidden="true">{menuOpen ? "✕" : "☰"}</span> Menu
            </button>
          </div>
        )}
        {session.status === "signedIn" && (
          <nav id="main-nav" class={`topnav collapsible${menuOpen ? " open" : ""}`} aria-label="Main" onClick={(e) => (e.target as HTMLElement).closest("a, button") && setMenuOpen(false)}>
            <a href="/" aria-current={path === "/" ? "page" : undefined}>Bookmarks</a>
            <a href="/settings" aria-current={path.startsWith("/settings") ? "page" : undefined}>Settings</a>
            {session.me.isAdmin && (
              <a href="/admin" aria-current={path === "/admin" ? "page" : undefined}>Admin</a>
            )}
            <a href="/help" aria-current={path === "/help" ? "page" : undefined}>Help</a>
            <a href="/account" aria-current={path === "/account" ? "page" : undefined}>{session.me.displayName}</a>
            {vault?.state.status === "unlocked" && (
              <button type="button" class="link-button" onClick={vault.lock} title="Lock now. Your passphrase is needed to open it again.">Lock</button>
            )}
            <button type="button" class="link-button" onClick={onSignOut}>Sign out</button>
          </nav>
        )}
        {session.status === "signedOut" && (
          <nav class="topnav" aria-label="Main">
            <a href="/help" aria-current={path === "/help" ? "page" : undefined}>Help</a>
            {!path.startsWith("/signin") && <a href="/signin">Sign in</a>}
          </nav>
        )}
      </header>
      <UpdateNotice />
      <main class={`content${session.status === "signedIn" && path === "/" ? " wide" : ""}`}>{children}</main>
      <footer class="footer small muted no-print">
        <a href="/help">Help</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="https://github.com/richteel/MyBookmarks" target="_blank" rel="noopener noreferrer">Source</a>
      </footer>
    </div>
  );
}

/** Shows the page only when signed in; otherwise sends the browser to the sign-in page. */
export function RequireSignIn({ children, admin = false }: { children: ComponentChildren; admin?: boolean }) {
  const { session } = useSession();
  const { route, url } = useLocation();

  if (session.status === "loading") {
    return <p class="muted">Loading…</p>;
  }
  if (session.status === "offline") {
    return <p class="notice">The server can't be reached. Check your connection and reload the page.</p>;
  }
  if (session.status === "signedOut") {
    queueMicrotask(() => route(`/signin?returnUrl=${encodeURIComponent(url)}`, true));
    return null;
  }
  if (admin && !session.me.isAdmin) {
    return <p class="notice">This page is for admins only.</p>;
  }
  return <>{children}</>;
}
