import { useSession } from "../session";

export function Home() {
  const { session } = useSession();
  if (session.status !== "signedIn") {
    return null;
  }

  return (
    <section class="card">
      <h1>Welcome, {session.me.displayName}</h1>
      <p class="muted">
        You're signed in. Your bookmarks will appear here once encryption and sync are built (Phase 2) and the
        bookmarks screens follow (Phase 3).
      </p>
    </section>
  );
}
