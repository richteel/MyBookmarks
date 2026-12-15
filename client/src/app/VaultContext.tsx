import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext, useEffect, useRef, useState } from "preact/hooks";
import type { Me } from "../api";
import type { UnlockedKeys } from "../vault/crypto";
import { Vault, type SyncStatus } from "../vault/engine";
import { LocalStore, type StoredKeys } from "../vault/store";
import { requestPersistentStorage } from "../vault/persist";
import { httpSyncApi } from "../vault/syncApi";
import { loadKeys, tryDeviceUnlock } from "../vault/unlock";

export type VaultState =
  | { status: "opening" }
  | { status: "setup"; store: LocalStore }
  /** afterLock: locked by Lock or auto-lock, so nothing unlocks it again by itself. */
  | { status: "locked"; store: LocalStore; keys: StoredKeys; afterLock?: boolean }
  | { status: "unlocked"; store: LocalStore; keys: StoredKeys; vault: Vault; unlocked: UnlockedKeys }
  | { status: "unavailable"; message: string };

interface VaultContextValue {
  state: VaultState;
  /** Called by the setup and unlock pages once they have the keys. */
  opened: (keys: UnlockedKeys) => Promise<void>;
  lock: () => void;
  refreshKeys: () => Promise<void>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export const AUTO_LOCK_KEY = "mybookmarks.autoLockMinutes";
export const DEFAULT_AUTO_LOCK_MINUTES = 30;

export function autoLockMinutes(): number {
  const raw = localStorage.getItem(AUTO_LOCK_KEY);
  const value = Number(raw);
  return raw !== null && Number.isFinite(value) && value >= 0 ? value : DEFAULT_AUTO_LOCK_MINUTES;
}

/** Opens the account's encrypted local copy and holds the unlocked vault for every page. */
export function VaultProvider({ me, children }: { me: Me; children: ComponentChildren }) {
  const [state, setState] = useState<VaultState>({ status: "opening" });
  const stateRef = useRef(state);
  stateRef.current = state;

  const open = useCallback(async (afterLock = false) => {
    try {
      const store = await LocalStore.open(me.id);
      const keys = await loadKeys(store, httpSyncApi);
      if (!keys) {
        if (me.hasKeys) {
          setState({ status: "unavailable", message: "Your keys couldn't be loaded. Connect to the internet once on this device, then reload." });
        } else {
          setState({ status: "setup", store });
        }
        return;
      }
      // After Lock (or auto-lock), "Keep unlocked on this device" must not open it straight back up.
      const remembered = afterLock ? null : await tryDeviceUnlock(store, keys);
      if (remembered) {
        await start(store, keys, remembered);
      } else {
        setState({ status: "locked", store, keys, afterLock });
      }
    } catch (error) {
      setState({ status: "unavailable", message: error instanceof Error ? error.message : String(error) });
    }
  }, [me.id, me.hasKeys]);

  const start = async (store: LocalStore, keys: StoredKeys, unlocked: UnlockedKeys) => {
    const vault = new Vault(me.id, store, httpSyncApi, unlocked);
    await vault.load();
    setState({ status: "unlocked", store, keys, vault, unlocked });
    void vault.sync();
    // Keep the local copy (and anything not yet synced) from being cleared when space runs low.
    void requestPersistentStorage();
  };

  useEffect(() => {
    void open();
  }, [open]);

  const opened = useCallback(async (unlocked: UnlockedKeys) => {
    const current = stateRef.current;
    if (current.status !== "setup" && current.status !== "locked") {
      return;
    }
    const keys = (await current.store.getKeys())!;
    await start(current.store, keys, unlocked);
  }, []);

  const lock = useCallback(() => {
    const current = stateRef.current;
    if (current.status !== "unlocked") {
      return;
    }
    current.vault.close();
    // Closing the vault closed the store too; reopen it locked.
    void open(true);
  }, [open]);

  const refreshKeys = useCallback(async () => {
    const current = stateRef.current;
    if (current.status === "unlocked") {
      const keys = await current.store.getKeys();
      if (keys) {
        setState({ ...current, keys });
      }
    }
  }, []);

  // Sync on focus, when the connection returns, and every few minutes.
  useEffect(() => {
    if (state.status !== "unlocked") {
      return;
    }
    const vault = state.vault;
    const sync = () => vault.scheduleSync(0);
    const onVisible = () => document.visibilityState === "visible" && sync();
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(sync, 3 * 60 * 1000);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [state]);

  // Auto-lock after a period without activity.
  useEffect(() => {
    if (state.status !== "unlocked") {
      return;
    }
    const minutes = autoLockMinutes();
    if (minutes === 0) {
      return;
    }
    let timer = setTimeout(lock, minutes * 60_000);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(lock, minutes * 60_000);
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [state, lock]);

  return <VaultContext.Provider value={{ state, opened, lock, refreshKeys }}>{children}</VaultContext.Provider>;
}

/** The vault state when there is a signed-in account, otherwise null. */
export function useOptionalVaultState(): VaultContextValue | null {
  return useContext(VaultContext);
}

export function useVaultState(): VaultContextValue {
  const value = useContext(VaultContext);
  if (!value) {
    throw new Error("useVaultState must be used inside VaultProvider");
  }
  return value;
}

/** The unlocked vault, re-rendering whenever its data changes. Only use under an unlocked vault. */
export function useVault(): Vault {
  const { state } = useVaultState();
  if (state.status !== "unlocked") {
    throw new Error("The vault is locked.");
  }
  const vault = state.vault;
  const [, setVersion] = useState(vault.version);
  useEffect(() => {
    const unsubscribe = vault.subscribe(() => setVersion(vault.version));
    // Catch a change that landed between the first render and subscribing.
    setVersion(vault.version);
    return unsubscribe;
  }, [vault]);
  return vault;
}

export function useSyncStatus(): SyncStatus | null {
  const state = useOptionalVaultState()?.state;
  const [status, setStatus] = useState<SyncStatus | null>(null);
  useEffect(() => {
    if (state?.status !== "unlocked") {
      setStatus(null);
      return;
    }
    return state.vault.onStatus(setStatus);
  }, [state]);
  return status;
}
