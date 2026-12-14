import type { ComponentChildren } from "preact";
import { useLocation } from "preact-iso";
import { useSession } from "../session";

export function Layout({ children }: { children: ComponentChildren }) {
  const { session, signOut } = useSession();
  const { route, path } = useLocation();

  const onSignOut = async () => {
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
          <nav class="topnav" aria-label="Main">
            <a href="/" aria-current={path === "/" ? "page" : undefined}>Bookmarks</a>
            {session.me.isAdmin && (
              <a href="/admin" aria-current={path === "/admin" ? "page" : undefined}>Admin</a>
            )}
            <a href="/account" aria-current={path === "/account" ? "page" : undefined}>{session.me.displayName}</a>
            <button type="button" class="link-button" onClick={onSignOut}>Sign out</button>
          </nav>
        )}
      </header>
      <main class="content">{children}</main>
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
