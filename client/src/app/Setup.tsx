import { useState } from "preact/hooks";
import type { UnlockedKeys } from "../vault/crypto";
import type { LocalStore } from "../vault/store";
import { httpSyncApi } from "../vault/syncApi";
import { setUpAccount } from "../vault/unlock";
import { RecoveryKeyPanel } from "./RecoveryKeyPanel";
import { passphraseHint, Responsibility } from "./Responsibility";
import { useVaultState } from "./VaultContext";

/** First visit on an account: choose the passphrase and save the recovery key. */
export function Setup({ store, account }: { store: LocalStore; account: string }) {
  const { opened } = useVaultState();
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ keys: UnlockedKeys; recoveryKey: string } | null>(null);
  const hint = passphraseHint(passphrase);
  const mismatch = confirm.length > 0 && confirm !== passphrase;

  const submit = async (event: Event) => {
    event.preventDefault();
    if (!hint.ok || passphrase !== confirm) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setCreated(await setUpAccount(store, httpSyncApi, passphrase));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <section class="card narrow stack-lg">
        <h1>Save your recovery key</h1>
        <p>If you ever forget your passphrase, this key is the only other way in.</p>
        <Responsibility compact />
        <RecoveryKeyPanel account={account} recoveryKey={created.recoveryKey} doneLabel="Open my bookmarks" onDone={() => void opened(created.keys)} />
      </section>
    );
  }

  return (
    <section class="card narrow stack-lg">
      <h1>Protect your bookmarks</h1>
      <p>
        Everything you save is encrypted in this browser before it's stored or synced. Choose a passphrase to unlock it. It
        never leaves this device, and it's different from how you sign in.
      </p>
      <Responsibility />
      <form class="stack" onSubmit={submit}>
        <label>
          Passphrase
          <input type="password" autoComplete="new-password" value={passphrase} onInput={(e) => setPassphrase(e.currentTarget.value)} autoFocus />
        </label>
        <p class={`small ${hint.ok ? "muted" : "warn-text"}`}>{hint.text}</p>
        <label>
          Type it again
          <input type="password" autoComplete="new-password" value={confirm} onInput={(e) => setConfirm(e.currentTarget.value)} />
        </label>
        {mismatch && <p class="small warn-text">The two passphrases don't match.</p>}
        {error && <p class="notice error">{error}</p>}
        <div class="actions">
          <button type="submit" class="primary" disabled={busy || !hint.ok || passphrase !== confirm}>
            {busy ? "Creating keys…" : "Create my keys"}
          </button>
        </div>
      </form>
    </section>
  );
}
