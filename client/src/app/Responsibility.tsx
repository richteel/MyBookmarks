import type { ComponentChildren } from "preact";

const PASSWORD_MANAGER_QUERY = encodeURIComponent("password manager");

/** Opens in a new tab, and tells the other site nothing about this one. */
function ExternalLink({ href, children }: { href: string; children: ComponentChildren }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      <strong>{children}</strong>
    </a>
  );
}

/** The lost-passphrase warning. It's shown at setup, in Settings, before changes and before exports. */
export function Responsibility({ compact = false }: { compact?: boolean }) {
  return (
    <div class="notice warning" role="note">
      <p>
        <strong>Your passphrase is the only key to your data.</strong> We never see it and cannot reset it. If you lose both
        your passphrase and your recovery key, <strong>your bookmarks cannot be recovered by anyone, including us.</strong>
      </p>
      {!compact && (
        <>
          <p>
            Keeping them safe is your responsibility. Store them in a password manager such as{" "}
            <ExternalLink href="https://www.iliumsoft.com/ewallet/">eWallet</ExternalLink>,{" "}
            <ExternalLink href="https://keepass.info/">KeePass</ExternalLink> /{" "}
            <ExternalLink href="https://keepassxc.org/">KeePassXC</ExternalLink>,{" "}
            <ExternalLink href="https://bitwarden.com/">Bitwarden</ExternalLink> or{" "}
            <ExternalLink href="https://1password.com/">1Password</ExternalLink>, and keep the printed recovery sheet somewhere
            safe.
          </p>
          <p>
            Looking for another one? Search for password managers on{" "}
            <ExternalLink href={`https://www.google.com/search?q=${PASSWORD_MANAGER_QUERY}`}>Google</ExternalLink>,{" "}
            <ExternalLink href={`https://www.bing.com/search?q=${PASSWORD_MANAGER_QUERY}`}>Bing</ExternalLink> or{" "}
            <ExternalLink href={`https://duckduckgo.com/?q=${PASSWORD_MANAGER_QUERY}`}>DuckDuckGo</ExternalLink>.
          </p>
        </>
      )}
    </div>
  );
}

export const MIN_PASSPHRASE = 10;

/** A rough strength hint. Length matters most; a few random words is a good passphrase. */
export function passphraseHint(value: string): { ok: boolean; text: string } {
  if (value.length === 0) {
    return { ok: false, text: `At least ${MIN_PASSPHRASE} characters. Four or more random words works well.` };
  }
  if (value.length < MIN_PASSPHRASE) {
    return { ok: false, text: `Too short: ${MIN_PASSPHRASE - value.length} more characters needed.` };
  }
  const words = value.trim().split(/\s+/).length;
  if (value.length >= 20 || words >= 4) {
    return { ok: true, text: "Strong." };
  }
  return { ok: true, text: "OK. Longer is stronger: try four or more words." };
}

/** The text of the recovery sheet, for download or print. */
export function recoverySheet(account: string, recoveryKey: string): string {
  return [
    "MyBookmarks recovery sheet",
    "==========================",
    "",
    `Account: ${account}`,
    `Site: ${location.origin}`,
    `Created: ${new Date().toLocaleString()}`,
    "",
    "Recovery key:",
    "",
    `    ${recoveryKey}`,
    "",
    "If you forget your passphrase, sign in and choose \"Use recovery key\" on the unlock screen.",
    "",
    "Keep this sheet somewhere safe, such as with your important papers, or store the key in a",
    "password manager (eWallet, KeePass / KeePassXC, Bitwarden, 1Password).",
    "",
    "Anyone with this key and access to your sign-in can read your bookmarks.",
    "If you lose both your passphrase and this key, your bookmarks cannot be recovered by anyone.",
    "",
  ].join("\n");
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
