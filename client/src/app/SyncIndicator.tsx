import { useOptionalVaultState, useSyncStatus } from "./VaultContext";

/** A small icon: Synced, Syncing, Offline (N pending) or Error. Click to sync now. */
export function SyncIndicator() {
  const vault = useOptionalVaultState();
  const status = useSyncStatus();
  if (!status || vault?.state.status !== "unlocked") {
    return null;
  }
  const { state, pending, error, lastSynced } = status;
  const label =
    state === "syncing"
      ? "Syncing…"
      : state === "offline"
        ? `Offline${pending ? ` · ${pending} waiting` : ""}`
        : state === "error"
          ? "Sync problem"
          : pending
            ? `${pending} waiting`
            : "Synced";
  const title =
    state === "error"
      ? `Sync failed: ${error ?? "unknown error"}. Click to try again.`
      : state === "offline"
        ? "The server can't be reached. Changes are saved on this device and will sync when you're back online."
        : lastSynced
          ? `Last synced ${new Date(lastSynced).toLocaleTimeString()}. Click to sync now.`
          : "Click to sync now.";
  const icon = state === "syncing" ? "⟳" : state === "offline" ? "⊘" : state === "error" ? "!" : "✓";
  const vaultState = vault.state;
  return (
    <button type="button" class={`sync-indicator sync-${state}`} title={title} onClick={() => void vaultState.vault.sync()}>
      <span aria-hidden="true">{icon}</span> {label}
    </button>
  );
}
