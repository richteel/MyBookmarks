/**
 * Privacy policy and terms. Plain wording describing what the software actually does.
 * The operator should review these (and get legal advice) before opening the service to the public.
 */

const UPDATED = "December 13, 2026";

/** The address this copy is served from, so the pages name the right site wherever it runs. */
const site = () => window.location.host;

export function Privacy() {
  return (
    <article class="card legal stack">
      <h1>Privacy policy</h1>
      <p class="muted small">Last updated {UPDATED}</p>
      <p>
        MyBookmarks is a private bookmarks service run by Richard Teel at {site()}. This page explains what it
        stores and why.
      </p>
      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Your sign-in details:</strong> the name of the provider you sign in with (Google, GitHub, Microsoft, Facebook or
          another), the account ID it gives us, your email address and display name. These identify your account.
        </li>
        <li>
          <strong>Your bookmarks, encrypted:</strong> tabs, folders, addresses, notes and tags are encrypted in your browser
          before they're sent. We store only the encrypted data and can't read it. We can see how many items you have, their
          sizes and when they change.
        </li>
        <li>
          <strong>Your encrypted keys:</strong> your keys are stored locked with your passphrase and with your recovery key. We
          never receive your passphrase or recovery key.
        </li>
        <li>
          <strong>Basic logs:</strong> the server keeps short-lived technical logs (time, address, page requested) to keep it
          running and secure.
        </li>
      </ul>
      <h2>What we don't do</h2>
      <ul>
        <li>We don't sell or share your information, and there's no advertising or tracking.</li>
        <li>We only ask sign-in providers for your basic profile and email address.</li>
        <li>Searches run in your browser and aren't sent to us.</li>
      </ul>
      <h2>Page details</h2>
      <p>
        When you save a bookmark, the server may fetch that web page once to get its title, description and picture. The address
        is used only for that request and isn't stored unencrypted or logged. Bookmarks you mark sensitive are never fetched.
      </p>
      <h2>Cookies</h2>
      <p>We use only the cookies needed to keep you signed in. Your browser also keeps an encrypted copy of your bookmarks so they work offline.</p>
      <h2>Your choices</h2>
      <ul>
        <li>You can export your bookmarks at any time.</li>
        <li>
          You can delete your account on the Account page. This permanently removes your account and everything it owns from
          the server.
        </li>
        <li>Questions or requests: contact the person who invited you, or open an issue at github.com/richteel/MyBookmarks.</li>
      </ul>
    </article>
  );
}

export function Terms() {
  return (
    <article class="card legal stack">
      <h1>Terms of service</h1>
      <p class="muted small">Last updated {UPDATED}</p>
      <p>By using MyBookmarks at {site()} you agree to these terms.</p>
      <h2>The service</h2>
      <p>
        MyBookmarks is provided free of charge, as is, for personal use by invited people. It may change or stop at any time.
        Keep your own exports of anything important.
      </p>
      <h2>Your passphrase is your responsibility</h2>
      <p>
        Your bookmarks are encrypted with keys that only your passphrase or recovery key can open. We never see either one and
        cannot reset them. <strong>If you lose both, your bookmarks cannot be recovered by anyone, including us.</strong> Keeping
        them safe is your responsibility; a password manager such as eWallet, KeePass / KeePassXC, Bitwarden or 1Password is a
        good place.
      </p>
      <h2>Acceptable use</h2>
      <ul>
        <li>Use the service only for your own bookmarks and notes, and only for lawful purposes.</li>
        <li>Don't try to break into, overload or misuse the service or other people's accounts.</li>
        <li>Accounts that misuse the service may be disabled.</li>
      </ul>
      <h2>No warranty and limited liability</h2>
      <p>
        The service is provided without any warranty. To the extent the law allows, the operator isn't liable for lost data,
        lost passphrases, interruptions or any other damages arising from its use.
      </p>
      <h2>Software</h2>
      <p>MyBookmarks is open-source software under the GNU Affero General Public License v3.0: github.com/richteel/MyBookmarks.</p>
      <h2>Changes</h2>
      <p>These terms may be updated. The date above shows the latest version.</p>
    </article>
  );
}
