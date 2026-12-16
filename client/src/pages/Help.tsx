import type { ComponentChildren } from "preact";

type Section = { id: string; title: string; body: ComponentChildren };

const SECTIONS: Section[] = [
  {
    id: "start",
    title: "Getting started",
    body: (
      <ol class="steps">
        <li>
          <strong>Sign in</strong> on the <a href="/signin">sign-in page</a> with Google or another account you already have. New
          accounts need an invite unless the person who runs this server has opened sign-ups.
        </li>
        <li>
          <strong>Choose a passphrase</strong> of at least 10 characters. Four or more random words work well. It unlocks your
          bookmarks and never leaves your browser.
        </li>
        <li>
          <strong>Save your recovery key.</strong> Download or print the recovery sheet, or store the key in a password manager.
          You can't continue until you do.
        </li>
        <li>
          <strong>Create a tab</strong>, such as "Home", "Work" or "Network", then add bookmarks with <b>＋ Bookmark</b>, or
          import the ones you already have.
        </li>
        <li>
          <strong>Install it (optional).</strong> In Chrome or Edge, use <b>Install</b> in the address bar or the browser menu to
          open MyBookmarks in its own window, like an app.
        </li>
      </ol>
    ),
  },
  {
    id: "bookmarks",
    title: "Adding and editing bookmarks",
    body: (
      <ul>
        <li>
          <b>＋ Bookmark</b> asks for the web address, a title, a <b>short note</b> (one line, shown on the card), a longer{" "}
          <b>note</b>, tags and a folder.
        </li>
        <li>
          <b>Enter</b> saves from any one-line field. In the note, Enter starts a new line and <b>Ctrl+Enter</b> saves.
        </li>
        <li>
          If the address is already saved somewhere else, you're told where. Saving adds it here too, and both copies share visits
          and page details.
        </li>
        <li>
          After you save, the server fetches the page's title, description, picture and icon. <b>⋯ → Fetch page details</b> fills
          in any that are missing.
        </li>
        <li>
          Click a bookmark's edit button to change it. Changing an address that is saved in several places asks whether to change
          all of them or only this one.
        </li>
      </ul>
    ),
  },
  {
    id: "secrets",
    title: "Keeping secrets in notes",
    body: (
      <ul>
        <li>
          In a note, select a password or other secret and click <b>🔒 Hide</b> (or press <b>Ctrl+Shift+H</b>). Hidden text shows
          as •••••• until you choose to show it for 30 seconds or copy it without showing it.
        </li>
        <li>
          Tick <b>Sensitive</b> on a bookmark to keep its page from being fetched, mask it when printing, and count it in the
          warning before you share its tab. A bookmark with hidden text is always sensitive.
        </li>
        <li>Everything, hidden or not, is encrypted before it leaves your browser.</li>
      </ul>
    ),
  },
  {
    id: "organize",
    title: "Organizing: tabs, folders, moving and sorting",
    body: (
      <ul>
        <li>
          Use the <b>＋</b> after the tabs to add a tab, and <b>⋯ → New folder</b> to add a folder. Folders can hold folders.
        </li>
        <li>
          Click <b>Edit</b> to rearrange. Drag items by their handle (⠿), or use <b>⇄ Move to…</b>. Drop onto a folder's name to
          put an item inside it, or onto a tab to move it to that tab. <b>Done</b> or <b>Esc</b> leaves edit mode.
        </li>
        <li>
          <b>Ctrl+Z</b> undoes your last change, such as a move or a delete.
        </li>
        <li>
          The order menu next to search changes how a tab is shown <em>on this device</em> only: A–Z, Z–A, last visited, most
          visited or date added. <b>⋯ → Rename or sort this tab</b> sets the order saved for everyone.
        </li>
        <li>
          Deleted items go to the <b>Trash</b> (in the ⋯ menu) for 30 days, on every device. Open it to restore something.
        </li>
        <li>
          <b>⋯ → Find duplicates</b> lists addresses saved more than once and removes exact copies.
        </li>
      </ul>
    ),
  },
  {
    id: "search",
    title: "Searching",
    body: (
      <ul>
        <li>
          Press <b>Ctrl+K</b> or click the search box, then type. Titles, addresses, notes, tags and folder names are searched as
          you type, and small typos in longer words still match.
        </li>
        <li>
          Use <b>↑</b> and <b>↓</b> to pick a result, <b>Enter</b> to go to it, and <b>Esc</b> to close the list.
        </li>
      </ul>
    ),
  },
  {
    id: "capture",
    title: "Saving pages from other sites",
    body: (
      <ul>
        <li>
          In <a href="/settings">Settings</a>, under <b>Save pages from any site</b>, drag the button to your browser's bookmarks
          bar. Click it on any page to save that page here.
        </li>
        <li>
          There is also an extension for Chrome and Edge in the project's source, in the <code>extension</code> folder. Ask the
          person who runs this server if you'd like to use it. It also reads the page's summary, icon and preview picture while
          you're on it, so sites that turn away automated visitors still get them, and this server never fetches the page. A
          bookmark you mark sensitive keeps none of them.
        </li>
      </ul>
    ),
  },
  {
    id: "transfer",
    title: "Importing and exporting",
    body: (
      <ul>
        <li>
          <b>⋯ → Import</b> reads bookmark files exported from Chrome, Edge or Firefox, files from the old MyBookmarks app, and
          MyBookmarks exports. You see what will be added before anything changes, and importing the same file twice adds
          nothing new.
        </li>
        <li>
          <b>⋯ → Export</b> saves an <b>encrypted</b> file (recommended), or a plain file you can open in a browser. A plain file
          includes your notes and hidden text unprotected, so you're warned first.
        </li>
      </ul>
    ),
  },
  {
    id: "sharing",
    title: "Sharing a tab",
    body: (
      <ul>
        <li>
          Open the tab, then <b>⋯ → Share this tab…</b>. Enter the email address of someone who already has an account here, and
          choose <b>Can view</b> or <b>Can edit</b>.
        </li>
        <li>
          The tab stays encrypted; only the people it's shared with can read it. You're told how many sensitive bookmarks it holds
          before you share.
        </li>
        <li>You can change someone's access or remove them at any time. Someone you shared with can leave the tab.</li>
      </ul>
    ),
  },
  {
    id: "devices",
    title: "Devices, locking and your account",
    body: (
      <ul>
        <li>
          <b>Lock</b> (at the top) closes your bookmarks until your passphrase is entered again. On your own computer you can tick{" "}
          <b>Keep unlocked on this device</b> on the unlock screen for 1, 7 or 30 days.
        </li>
        <li>
          <b>Windows Hello</b> (or Touch ID, or a phone's screen lock): turn it on in <a href="/settings">Settings</a> → This device.
          Then the unlock screen asks for your fingerprint, face or PIN instead of your passphrase. It only works on the device where
          you set it up, and the passphrase is still asked for every 90 days so you don't forget it. It needs a browser and device that
          support passkeys with the PRF feature; Settings tells you if yours doesn't.
        </li>
        <li>
          <a href="/settings">Settings</a> lets you change your passphrase, create a new recovery key, and remove this browser's
          copy of your bookmarks before giving a computer away.
        </li>
        <li>
          On the <a href="/account">Account</a> page you can add more sign-in methods (for example GitHub as well as Google) that
          open the same account, or delete your account.
        </li>
      </ul>
    ),
  },
];

const FAQS: { q: string; a: ComponentChildren }[] = [
  {
    q: "Can the people who run this server read my bookmarks?",
    a: (
      <p>
        No. Bookmarks, notes and tags are encrypted in your browser with keys that only your passphrase or recovery key can open.
        The server can see your sign-in details (provider, email address and name), how many items you have, their sizes and
        when they change. When you save a bookmark that isn't marked sensitive, the server fetches that page once for its title
        and picture; the address isn't stored unencrypted or logged. See the <a href="/privacy">privacy policy</a>.
      </p>
    ),
  },
  {
    q: "I forgot my passphrase. What now?",
    a: (
      <p>
        On the unlock screen, choose <b>Forgot your passphrase? Use your recovery key</b>, enter the key from your recovery sheet
        or password manager, and choose a new passphrase.
      </p>
    ),
  },
  {
    q: "What if I lose both my passphrase and my recovery key?",
    a: (
      <p>
        Your bookmarks can't be recovered by anyone, including the people who run this server. That's the price of nobody else
        being able to read them. Keep both in a password manager, keep the printed sheet somewhere safe, and export your
        bookmarks now and then.
      </p>
    ),
  },
  {
    q: "Is the passphrase the same as my Google (or other) password?",
    a: (
      <p>
        No. Signing in proves who you are to the server. The passphrase unlocks the encryption in your browser and is never sent
        anywhere. Use a different one.
      </p>
    ),
  },
  {
    q: "Can I use separate accounts in different Chrome profiles?",
    a: (
      <p>
        Yes. Each browser profile keeps its own sign-in and its own copy of your bookmarks, so a work profile and a personal
        profile can each be signed in to a different account. Each account has its own bookmarks and passphrase.
      </p>
    ),
  },
  {
    q: "Does it work offline?",
    a: (
      <p>
        Yes, once you've signed in and unlocked on that device. Your changes are kept in the browser and sync when the server can
        be reached again. The top bar shows <b>Offline</b> while it can't.
      </p>
    ),
  },
  {
    q: "What happens if I edit the same bookmark on two computers?",
    a: (
      <p>
        Both changes are kept when they touch different parts, for example the title on one computer and the note on the other.
        If both changed the same part before syncing, the computer that syncs last wins for that part.
      </p>
    ),
  },
  {
    q: "Why does a bookmark say “broken link?”",
    a: (
      <p>
        The last time its details were fetched, the site said the page doesn't exist (not found), or the web address no longer
        exists. The page may have moved. Sites that turn away automated visitors, pages that were slow or down for a moment, and
        addresses on your home network are not marked. The bookmark itself is unchanged. To check again, use ⋯ → Fetch page
        details.
      </p>
    ),
  },
  {
    q: "How do I get an account for someone else?",
    a: (
      <p>
        Ask the person who runs this server for an invite link. Admins create one on the <b>Admin</b> page and send the link
        themselves (MyBookmarks doesn't send email). The person opens it and signs in; it works once.
      </p>
    ),
  },
  {
    q: "How do I leave, and what's deleted?",
    a: (
      <p>
        Export your bookmarks first if you want to keep them. Then use <b>Delete my account</b> on the{" "}
        <a href="/account">Account</a> page. It permanently removes your account and everything it owns from the server,
        including tabs you shared with others. Tabs that other people own and shared with you stay with them.
      </p>
    ),
  },
];

export const FAQ_QUESTIONS = FAQS.map((f) => f.q);

/** How to use MyBookmarks, and answers to common questions. Open to everyone. */
export function Help() {
  return (
    <article class="card legal help stack">
      <h1>Help and FAQs</h1>
      <p class="muted">
        MyBookmarks keeps your bookmarks and their notes encrypted, in sync across your computers and browsers, and available
        offline.
      </p>
      <nav aria-label="On this page" class="toc">
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{s.title}</a>
            </li>
          ))}
          <li>
            <a href="#faq">Frequently asked questions</a>
          </li>
        </ul>
      </nav>
      {SECTIONS.map((s) => (
        <section key={s.id} id={s.id}>
          <h2>{s.title}</h2>
          {s.body}
        </section>
      ))}
      <section id="faq">
        <h2>Frequently asked questions</h2>
        {FAQS.map((f) => (
          <details key={f.q} class="faq">
            <summary>{f.q}</summary>
            {f.a}
          </details>
        ))}
      </section>
      <p class="muted small">
        Something missing or wrong? Open an issue at{" "}
        <a href="https://github.com/richteel/MyBookmarks/issues" target="_blank" rel="noopener noreferrer">
          github.com/richteel/MyBookmarks
        </a>
        .
      </p>
    </article>
  );
}
