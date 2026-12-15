import type { ComponentChildren } from "preact";
import { useSession } from "../session";
import { Setup } from "./Setup";
import { Unlock } from "./Unlock";
import { useVaultState } from "./VaultContext";

/** Shows its children only once the vault is unlocked: otherwise setup or unlock. */
export function VaultGate({ children }: { children: ComponentChildren }) {
  const { state } = useVaultState();
  const { session } = useSession();
  const account = session.status === "signedIn" ? (session.me.email ?? session.me.displayName) : "";

  switch (state.status) {
    case "opening":
      return <p class="muted">Opening…</p>;
    case "unavailable":
      return <p class="notice error">{state.message}</p>;
    case "setup":
      return <Setup store={state.store} account={account} />;
    case "locked":
      return <Unlock store={state.store} keys={state.keys} askHello={!state.afterLock} />;
    case "unlocked":
      return <>{children}</>;
  }
}
