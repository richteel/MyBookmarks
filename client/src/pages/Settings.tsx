import { useEffect, useState } from "preact/hooks";
import { RecoveryKeyPanel } from "../app/RecoveryKeyPanel";
import { passphraseHint, Responsibility } from "../app/Responsibility";
import { AUTO_LOCK_KEY, autoLockMinutes, useVaultState } from "../app/VaultContext";
import { VaultGate } from "../app/VaultGate";
import { bookmarkletHref } from "../bookmarks/AddPage";
import { useSession } from "../session";
import { changePassphrase, replaceRecoveryKey, WrongKeyError } from "../vault/crypto";
import { LocalStore } from "../vault/store";
import { httpSyncApi } from "../vault/syncApi";
import { forgetHello, helloAvailable, helloEnabled, helloName, setUpHello, wasCancelled } from "../vault/hello";
import { bundleOf, deviceUnlockExpiry, forgetDevice, saveBundle, unlockPassphrase } from "../vault/unlock";

const LOCK_CHOICES = [5, 15, 30, 60, 240, 0];

export function Settings() {
  return (
    <VaultGate>
      <SecuritySettings />
    </VaultGate>
  );
}

function SecuritySettings() {
  const { state, refreshKeys, lock } = useVaultState();
  const { session, signOut } = useSession();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [remembered, setRemembered] = useState<number | null>(null);
  const [lockMinutes, setLockMinutes] = useState(autoLockMinutes());
  const [hello, setHello] = useState<"unknown" | "unavailable" | "off" | "on">("unknown");
  const [helloMessage, setHelloMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [helloBusy, setHelloBusy] = useState(false);

  useEffect(() => {
    if (state.status === "unlocked") {
      void deviceUnlockExpiry(state.store).then(setRemembered);
      void (async () => {
        if (await helloEnabled(state.store)) {
          setHello("on");
        } else {
          setHello((await helloAvailable()) ? "off" : "unavailable");
        }
      })();
    }
  }, [state]);

  if (state.status !== "unlocked") {
    return null;
  }
  const account = session.status === "signedIn" ? (session.me.email ?? session.me.displayName) : "";

  const change = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await unlockPassphrase(state.store, state.keys, current);
      const bundle = await changePassphrase(bundleOf(state.keys), state.unlocked, next);
      await saveBundle(state.store, httpSyncApi, state.keys, bundle);
      await forgetDevice(state.store);
      setRemembered(null);
      await refreshKeys();
      setCurrent("");
      setNext("");
      setConfirm("");
      setMessage({ ok: true, text: "Passphrase changed. Use the new one from now on, on every device. Update your password manager." });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof WrongKeyError ? "Your current passphrase isn't correct." : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const newRecovery = async () => {
    if (!confirmDialog("Create a new recovery key? Your old recovery key will stop working.")) {
      return;
    }
    try {
      const result = await replaceRecoveryKey(bundleOf(state.keys), state.unlocked);
      await saveBundle(state.store, httpSyncApi, state.keys, result.bundle);
      await refreshKeys();
      setRecoveryKey(result.recoveryKey);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  const eraseDevice = async () => {
    if (!confirmDialog("Remove the copy of your bookmarks stored in this browser and sign out? Changes that haven't synced yet will be lost. Your bookmarks stay on the server.")) {
      return;
    }
    const userId = state.vault.userId;
    lock();
    await LocalStore.erase(userId);
    await signOut();
    location.href = "/signin";
  };

  const turnOnHello = async () => {
    if (session.status !== "signedIn") {
      return;
    }
    const me = session.me;
    setHelloBusy(true);
    setHelloMessage(null);
    try {
      await setUpHello(state.store, state.unlocked, { id: me.id, name: me.email ?? me.displayName, displayName: me.displayName });
      setHello("on");
      setHelloMessage({ ok: true, text: `Done. Next time you open MyBookmarks on this device, unlock with ${helloName()}.` });
    } catch (e) {
      if (!wasCancelled(e)) {
        setHelloMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
      }
    } finally {
      setHelloBusy(false);
    }
  };

  const turnOffHello = async () => {
    await forgetHello(state.store);
    setHello("off");
    setHelloMessage({
      ok: true,
      text: `${helloName()} unlock is off on this device. The passkey it used still exists; you can remove "MyBookmarks" from your device's passkeys (on Windows: Settings → Accounts → Passkeys).`,
    });
  };

  const hint = passphraseHint(next);

  return (
    <div class="stack-lg">
      <h1>Settings</h1>
      <section class="card stack">
        <h2>Security</h2>
        <Responsibility />
      </section>

      <section class="card stack">
        <h2>Change passphrase</h2>
        <form class="stack" onSubmit={change}>
          <label>
            Current passphrase
            <input type="password" autoComplete="current-password" value={current} onInput={(e) => setCurrent(e.currentTarget.value)} />
          </label>
          <label>
            New passphrase
            <input type="password" autoComplete="new-password" value={next} onInput={(e) => setNext(e.currentTarget.value)} />
          </label>
          <p class="small muted">{hint.text}</p>
          <label>
            Type it again
            <input type="password" autoComplete="new-password" value={confirm} onInput={(e) => setConfirm(e.currentTarget.value)} />
          </label>
          {message && <p class={`notice ${message.ok ? "success" : "error"}`}>{message.text}</p>}
          <div class="actions">
            <button type="submit" class="primary" disabled={busy || !current || !hint.ok || next !== confirm}>Change passphrase</button>
          </div>
        </form>
      </section>

      <section class="card stack">
        <h2>Recovery key</h2>
        {recoveryKey ? (
          <RecoveryKeyPanel account={account} recoveryKey={recoveryKey} doneLabel="Done" onDone={() => setRecoveryKey(null)} />
        ) : (
          <>
            <p>Lost your recovery sheet? Create a new key. The old one stops working.</p>
            <div class="actions">
              <button type="button" onClick={() => void newRecovery()}>Create a new recovery key</button>
            </div>
          </>
        )}
      </section>

      <section class="card stack">
        <h2>Save pages from any site</h2>
        <p>
          Drag this button to your browser's bookmarks bar. On any page, click it to save that page here. (Show the bar with
          Ctrl+Shift+B.)
        </p>
        <p>
          <a class="button bookmarklet" href={bookmarkletHref()} onClick={(e) => e.preventDefault()} title="Drag me to the bookmarks bar">
            ◆ Save to MyBookmarks
          </a>
        </p>
        <p class="small muted">
          There's also a Chrome and Edge extension in the project's <code>extension</code> folder: a toolbar button that does the same,
          and also saves the page's summary and pictures from your visit.
        </p>
      </section>

      <section class="card stack">
        <h2>This device</h2>
        <label>
          Lock automatically after
          <select
            value={lockMinutes}
            onChange={(e) => {
              const value = Number(e.currentTarget.value);
              localStorage.setItem(AUTO_LOCK_KEY, String(value));
              setLockMinutes(value);
            }}
          >
            {LOCK_CHOICES.map((m) => (
              <option key={m} value={m}>{m === 0 ? "Never" : m < 60 ? `${m} minutes of inactivity` : `${m / 60} hour${m > 60 ? "s" : ""} of inactivity`}</option>
            ))}
          </select>
        </label>
        <p class="small muted">Takes effect the next time you unlock.</p>
        {hello === "on" && (
          <p>
            Unlock with {helloName()} is on for this device.{" "}
            <button type="button" class="link-button" onClick={() => void turnOffHello()}>Turn it off</button>
          </p>
        )}
        {hello === "off" && (
          <div class="stack">
            <p>
              Unlock with {helloName()} instead of typing your passphrase. Only this device can use it, and only after your fingerprint,
              face or PIN. Your passphrase still works, and it's still asked for every 90 days.
            </p>
            <div class="actions">
              <button type="button" disabled={helloBusy} onClick={() => void turnOnHello()}>
                {helloBusy ? "Waiting for " + helloName() + "…" : `Set up ${helloName()} unlock`}
              </button>
            </div>
          </div>
        )}
        {hello === "unavailable" && <p class="muted">This browser or device can't unlock with Windows Hello, Touch ID or a passkey.</p>}
        {helloMessage && <p class={helloMessage.ok ? "notice" : "notice error"}>{helloMessage.text}</p>}
        {remembered ? (
          <p>
            This device stays unlocked until {new Date(remembered).toLocaleString()}.{" "}
            <button type="button" class="link-button" onClick={() => void forgetDevice(state.store).then(() => setRemembered(null))}>Stop keeping it unlocked</button>
          </p>
        ) : (
          <p class="muted">
            This device asks for {hello === "on" ? `${helloName()} or your passphrase` : "your passphrase"} each time. You can choose to keep it
            unlocked on the unlock screen.
          </p>
        )}
        <div class="danger-zone stack">
          <p>Remove this browser's copy of your bookmarks, for example before giving the computer away.</p>
          <div class="actions">
            <button type="button" class="danger" onClick={() => void eraseDevice()}>Remove from this device and sign out</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function confirmDialog(text: string): boolean {
  return window.confirm(text);
}
