import { useCallback, useEffect, useState } from "preact/hooks";
import { api, type AdminInvite, type AdminUser, type CreatedInvite, type RegistrationMode } from "../api";
import { useSession } from "../session";
import { UpdateCard } from "./UpdateCard";

const MODES: { value: RegistrationMode; label: string; help: string }[] = [
  { value: "Closed", label: "Closed", help: "No new accounts, not even with an invite." },
  { value: "InviteOnly", label: "Invite only", help: "New accounts need a one-time invite link from you." },
  { value: "Open", label: "Open", help: "Anyone who signs in gets an account." },
];

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "—";
}

export function Admin() {
  const { session } = useSession();
  const myId = session.status === "signedIn" ? session.me.id : "";
  const [mode, setMode] = useState<RegistrationMode | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [newInvite, setNewInvite] = useState<CreatedInvite | null>(null);
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    const [settings, userList, inviteList] = await Promise.all([api.adminSettings(), api.adminUsers(), api.invites()]);
    setMode(settings.registrationMode);
    setUsers(userList);
    setInvites(inviteList);
  }, []);

  useEffect(() => {
    load().catch((error: Error) => setMessage({ text: error.message, error: true }));
  }, [load]);

  const run = async (action: () => Promise<void>, success?: string) => {
    try {
      await action();
      setMessage(success ? { text: success } : null);
      await load();
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    }
  };

  const onCreateInvite = (event: Event) => {
    event.preventDefault();
    void run(async () => {
      setNewInvite(await api.createInvite(note.trim(), days));
      setNote("");
    });
  };

  return (
    <div class="stack-lg">
      <h1>Admin</h1>
      {message && <p class={`notice ${message.error ? "error" : "success"}`} role="status">{message.text}</p>}

      <UpdateCard />

      <section class="card">
        <h2>Who can create an account</h2>
        <fieldset class="choices">
          <legend class="visually-hidden">Registration mode</legend>
          {MODES.map((m) => (
            <label key={m.value} class="choice">
              <input
                type="radio"
                name="mode"
                checked={mode === m.value}
                onChange={() => run(() => api.setRegistrationMode(m.value), `Registration is now: ${m.label}.`)}
              />
              <span>
                <strong>{m.label}</strong>
                <span class="muted small block">{m.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      <section class="card">
        <h2>Invites</h2>
        <div class="small muted invite-help">
          <p>To invite someone:</p>
          <ol>
            <li>Type a note so you remember who it's for, choose how many days it lasts, and click <b>Create invite</b>.</li>
            <li>Copy the link that appears and send it to them yourself (email, text message, whatever you like). MyBookmarks doesn't send email.</li>
            <li>They open the link and sign in. Their account is created then, and the link stops working.</li>
          </ol>
          <p>
            The link isn't tied to an email address: whoever opens it first gets the account. So send it only to that person. Each
            link works once and expires; you can revoke one below before it's used.
          </p>
        </div>
        <form class="inline-form" onSubmit={onCreateInvite}>
          <label class="grow">
            Note (who it's for)
            <input type="text" maxLength={200} value={note} onInput={(e) => setNote(e.currentTarget.value)} placeholder="Mom's Chrome profile" />
          </label>
          <label>
            Valid for (days)
            <input type="number" min={1} max={30} value={days} onInput={(e) => setDays(Number(e.currentTarget.value))} />
          </label>
          <button type="submit" class="primary">Create invite</button>
        </form>

        {newInvite && (
          <div class="notice success">
            <p>
              Send this link to the person you're inviting. It works once and expires {formatDate(newInvite.expiresAt)}.
              It won't be shown again.
            </p>
            <div class="inline-form">
              <input class="grow mono" readOnly value={newInvite.url} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" onClick={() => navigator.clipboard.writeText(newInvite.url)}>Copy</button>
            </div>
          </div>
        )}

        {invites.length > 0 && (
          <table class="table">
            <thead>
              <tr><th>Note</th><th>Created</th><th>Expires</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {invites.map((i) => {
                const expired = new Date(i.expiresAt) < new Date();
                const status = i.usedAt ? `Used ${formatDate(i.usedAt)}` : expired ? "Expired" : "Waiting";
                return (
                  <tr key={i.id}>
                    <td>{i.note ?? <span class="muted">—</span>}</td>
                    <td>{formatDate(i.createdAt)}</td>
                    <td>{formatDate(i.expiresAt)}</td>
                    <td>{status}</td>
                    <td>
                      {!i.usedAt && (
                        <button type="button" class="ghost" onClick={() => run(() => api.revokeInvite(i.id), "Invite revoked.")}>
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section class="card">
        <h2>Accounts</h2>
        <table class="table">
          <thead>
            <tr><th>Name</th><th>Sign-ins</th><th>Tabs</th><th>Last seen</th><th>Admin</th><th>Disabled</th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} class={u.isDisabled ? "dimmed" : undefined}>
                <td>
                  {u.displayName}
                  {u.email && <span class="muted small block">{u.email}</span>}
                </td>
                <td>{u.providers.join(", ")}</td>
                <td>{u.ownedCollections}</td>
                <td>{formatDate(u.lastSeenAt)}</td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${u.displayName} is an admin`}
                    checked={u.isAdmin}
                    disabled={u.id === myId}
                    onChange={(e) => run(() => api.updateUser(u.id, { isAdmin: e.currentTarget.checked }))}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${u.displayName} is disabled`}
                    checked={u.isDisabled}
                    disabled={u.id === myId}
                    onChange={(e) => run(() => api.updateUser(u.id, { isDisabled: e.currentTarget.checked }))}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
