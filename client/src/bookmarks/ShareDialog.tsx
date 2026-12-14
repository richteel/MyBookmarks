import { useEffect, useState } from "preact/hooks";
import { ApiError, request } from "../api";
import { useVault } from "../app/VaultContext";
import { useSession } from "../session";
import { fromBase64, toBase64 } from "../vault/encoding";
import type { Role } from "../vault/syncApi";
import type { Tab } from "../vault/model";
import { Dialog } from "./Dialog";

interface Member {
  userId: string;
  displayName: string;
  email: string | null;
  role: Role;
  addedAt: string;
}

interface Recipient {
  userId: string;
  displayName: string;
  publicKey: string;
}

const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : String(e));

/**
 * Share a tab with another account. The tab's key is encrypted in this browser for the other
 * person's public key; the server only passes it on. Sensitive items are shared too, so the dialog
 * says how many there are.
 */
export function ShareDialog({ tab, sensitiveCount, onClose, onLeft }: { tab: Tab; sensitiveCount: number; onClose: () => void; onLeft: () => void }) {
  const vault = useVault();
  const { session } = useSession();
  const myId = session.status === "signedIn" ? session.me.id : "";
  const owner = vault.collectionRole(tab.id) === "Owner";
  const [members, setMembers] = useState<Member[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"Viewer" | "Editor">("Viewer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    if (!(await vault.isOnServer(tab.id))) {
      await vault.sync();
    }
    setMembers(await request<Member[]>("GET", `/api/sharing/${tab.id}/members`));
  };

  useEffect(() => {
    load().catch((e: unknown) => setError(navigator.onLine ? message(e) : "Sharing needs a connection to the server."));
  }, [tab.id]);

  const share = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const recipient = await request<Recipient>("POST", "/api/sharing/lookup", { email: email.trim() });
      const wrappedKey = await vault.shareKeyFor(tab.id, fromBase64(recipient.publicKey));
      await request<void>("PUT", `/api/sharing/${tab.id}/members/${recipient.userId}`, { role, wrappedKey: toBase64(wrappedKey) });
      setEmail("");
      setNotice(`Shared with ${recipient.displayName}. It appears for them the next time their app syncs.`);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const change = async (member: Member, next: "Viewer" | "Editor") => {
    setBusy(true);
    setError(null);
    try {
      await request<void>("PATCH", `/api/sharing/${tab.id}/members/${member.userId}`, { role: next });
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (member: Member, self: boolean) => {
    const question = self
      ? `Leave "${tab.data.title}"? It disappears from your bookmarks; the owner can share it again.`
      : `Stop sharing "${tab.data.title}" with ${member.displayName}? They lose access at their next sync. Anything they already saw or copied can't be taken back.`;
    if (!confirm(question)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await request<void>("DELETE", `/api/sharing/${tab.id}/members/${member.userId}`);
      if (self) {
        await vault.sync();
        onLeft();
        return;
      }
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const me = members?.find((m) => m.userId === myId);

  return (
    <Dialog title={owner ? `Share "${tab.data.title}"` : `"${tab.data.title}" is shared with you`} onClose={onClose}>
      <div class="stack">
        {owner && (
          <form class="stack" onSubmit={share}>
            <p class="small muted">
              Enter the email of someone who has signed in to MyBookmarks and set a passphrase. The tab stays end-to-end encrypted: it's
              encrypted for their key in this browser.
            </p>
            {sensitiveCount > 0 && (
              <p class="notice warning">
                This tab has {sensitiveCount} sensitive item{sensitiveCount === 1 ? "" : "s"} (hidden text such as passwords). They'll be
                able to read those too. Move them to another tab first if they shouldn't.
              </p>
            )}
            <div class="row">
              <input type="email" required placeholder="name@example.com" value={email} onInput={(e) => setEmail(e.currentTarget.value)} disabled={busy} />
              <select value={role} onChange={(e) => setRole(e.currentTarget.value as "Viewer" | "Editor")} disabled={busy}>
                <option value="Viewer">Can view</option>
                <option value="Editor">Can edit</option>
              </select>
              <button type="submit" class="primary" disabled={busy || !email.trim()}>Share</button>
            </div>
          </form>
        )}
        {error && <p class="notice error">{error}</p>}
        {notice && <p class="notice success">{notice}</p>}
        {members === null ? (
          !error && <p class="muted">Loading…</p>
        ) : (
          <table class="table">
            <tbody>
              {members.map((m) => (
                <tr key={m.userId}>
                  <td>
                    <div>{m.displayName}</div>
                    {m.email && <div class="small muted">{m.email}</div>}
                  </td>
                  <td>
                    {owner && m.role !== "Owner" ? (
                      <select value={m.role} disabled={busy} onChange={(e) => void change(m, e.currentTarget.value as "Viewer" | "Editor")}>
                        <option value="Viewer">Can view</option>
                        <option value="Editor">Can edit</option>
                      </select>
                    ) : (
                      { Owner: "Owner", Editor: "Can edit", Viewer: "Can view" }[m.role]
                    )}
                  </td>
                  <td class="actions-cell">
                    {owner && m.role !== "Owner" && (
                      <button type="button" class="danger-text" disabled={busy} onClick={() => void remove(m, false)}>Remove</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div class="actions">
          {!owner && me && (
            <button type="button" class="danger-text" disabled={busy} onClick={() => void remove(me, true)}>
              Leave this tab
            </button>
          )}
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </Dialog>
  );
}
