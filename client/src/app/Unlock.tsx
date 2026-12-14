import { useState } from "preact/hooks";
import { changePassphrase, WrongKeyError } from "../vault/crypto";
import type { LocalStore, StoredKeys } from "../vault/store";
import { httpSyncApi } from "../vault/syncApi";
import { bundleOf, rememberDevice, saveBundle, unlockPassphrase, unlockRecovery } from "../vault/unlock";
import { passphraseHint, Responsibility } from "./Responsibility";
import { useVaultState } from "./VaultContext";

const REMEMBER_DAYS = [1, 7, 30];

export function Unlock({ store, keys }: { store: LocalStore; keys: StoredKeys }) {
  const { opened } = useVaultState();
  const [mode, setMode] = useState<"passphrase" | "recovery">("passphrase");
  const [secret, setSecret] = useState("");
  const [newPassphrase, setNewPassphrase] = useState("");
  const [remember, setRemember] = useState(false);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "passphrase") {
        const unlocked = await unlockPassphrase(store, keys, secret);
        if (remember) {
          await rememberDevice(store, unlocked, days);
        }
        await opened(unlocked);
      } else {
        const unlocked = await unlockRecovery(keys, secret);
        const bundle = await changePassphrase(bundleOf(keys), unlocked, newPassphrase);
        await saveBundle(store, httpSyncApi, keys, bundle);
        await store.setMeta("passphraseCheckedAt", Date.now());
        await opened(unlocked);
      }
    } catch (e) {
      setError(e instanceof WrongKeyError ? e.message : e instanceof Error ? `Couldn't unlock: ${e.message}` : String(e));
      setBusy(false);
    }
  };

  const recoveryReady = mode === "passphrase" || passphraseHint(newPassphrase).ok;

  return (
    <section class="card narrow stack-lg">
      <h1>{mode === "passphrase" ? "Unlock your bookmarks" : "Unlock with your recovery key"}</h1>
      <form class="stack" onSubmit={submit}>
        {mode === "passphrase" ? (
          <label>
            Passphrase
            <input type="password" autoComplete="current-password" value={secret} onInput={(e) => setSecret(e.currentTarget.value)} autoFocus />
          </label>
        ) : (
          <>
            <label>
              Recovery key
              <input type="text" class="mono" autoComplete="off" spellcheck={false} placeholder="ABCD-EFGH-…" value={secret} onInput={(e) => setSecret(e.currentTarget.value)} autoFocus />
            </label>
            <label>
              New passphrase
              <input type="password" autoComplete="new-password" value={newPassphrase} onInput={(e) => setNewPassphrase(e.currentTarget.value)} />
            </label>
            <p class="small muted">{passphraseHint(newPassphrase).text} Your recovery key keeps working.</p>
            <Responsibility compact />
          </>
        )}
        {mode === "passphrase" && (
          <div class="inline-form">
            <label class="check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.currentTarget.checked)} />
              Keep unlocked on this device for
            </label>
            <select value={days} onChange={(e) => setDays(Number(e.currentTarget.value))} disabled={!remember} aria-label="Days">
              {REMEMBER_DAYS.map((d) => (
                <option key={d} value={d}>{d === 1 ? "1 day" : `${d} days`}</option>
              ))}
            </select>
          </div>
        )}
        {remember && mode === "passphrase" && (
          <p class="small muted">Anyone who can use this browser profile will be able to open your bookmarks until then. Don't use this on a shared computer.</p>
        )}
        {error && <p class="notice error">{error}</p>}
        <div class="actions">
          <button type="submit" class="primary" disabled={busy || secret.length === 0 || !recoveryReady}>
            {busy ? "Unlocking…" : "Unlock"}
          </button>
          <button
            type="button"
            class="link-button"
            onClick={() => {
              setMode(mode === "passphrase" ? "recovery" : "passphrase");
              setSecret("");
              setError(null);
            }}
          >
            {mode === "passphrase" ? "Forgot your passphrase? Use your recovery key" : "Use my passphrase instead"}
          </button>
        </div>
      </form>
    </section>
  );
}
