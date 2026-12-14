import { useEffect, useState } from "preact/hooks";
import { api, type ProvidersResponse } from "../api";

const FEATURES: { title: string; text: string }[] = [
  {
    title: "Encrypted before it leaves your browser",
    text: "Addresses, notes and tags are encrypted with a passphrase only you know. The server stores data it can't read, so you can keep usernames and passwords in your notes.",
  },
  {
    title: "Works offline, syncs everywhere",
    text: "Your bookmarks live in your browser and keep working without a connection. Changes sync to your other computers and browsers when you're back online.",
  },
  {
    title: "Tabs, folders and notes",
    text: "Group bookmarks into tabs such as Home, Work or Network, with folders inside. Each bookmark has a one-line note and a longer note with formatting, code and hidden text.",
  },
  {
    title: "Find anything fast",
    text: "Search titles, addresses, notes and tags as you type, even with a small typo. Sort a tab by name, date added, last visited or most visited.",
  },
  {
    title: "Share a tab",
    text: "Share one tab with another account to view or to edit. It stays encrypted end to end.",
  },
  {
    title: "Bring your old bookmarks",
    text: "Import bookmarks exported from Chrome, Edge or Firefox, or from the old MyBookmarks app. Export them again whenever you like, encrypted or plain.",
  },
];

/** What visitors see at the home address before they sign in. */
export function Landing() {
  const [providers, setProviders] = useState<ProvidersResponse | null>(null);

  useEffect(() => {
    api.providers().then(setProviders, () => setProviders(null));
  }, []);

  return (
    <div class="landing stack-lg">
      <section class="hero">
        <h1>Your bookmarks, private and everywhere</h1>
        <p class="lead">
          MyBookmarks keeps your links and the notes that go with them in one place, encrypted so that only you can read them,
          on every computer and browser you use.
        </p>
        <div class="actions">
          <a class="button primary" href="/signin">Sign in</a>
          <a class="button" href="/help">How it works</a>
        </div>
        {providers && providers.registrationMode !== "Open" && (
          <p class="muted small">
            {providers.registrationMode === "Closed"
              ? "This server isn't taking new accounts right now."
              : "New accounts need an invite from the person who runs this server. If you were sent an invite link, open that link to start."}
          </p>
        )}
      </section>

      <section aria-labelledby="features-heading">
        <h2 id="features-heading" class="visually-hidden">What it does</h2>
        <ul class="feature-grid">
          {FEATURES.map((f) => (
            <li key={f.title} class="card">
              <h3>{f.title}</h3>
              <p class="muted">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section class="card stack">
        <h2>Getting started</h2>
        <ol class="steps">
          <li>
            <strong>Sign in</strong> with Google or another account you already have. Each account is its own separate set of
            bookmarks.
          </li>
          <li>
            <strong>Choose a passphrase.</strong> It unlocks your bookmarks on each device and never leaves your browser.
          </li>
          <li>
            <strong>Save your recovery key</strong> in a password manager or on the printed sheet. It's the only other way in if
            you forget your passphrase.
          </li>
          <li>
            <strong>Add a tab and your first bookmarks</strong>, or import the ones you already have.
          </li>
        </ol>
        <p>
          More in <a href="/help">Help and FAQs</a>.
        </p>
      </section>
    </div>
  );
}
