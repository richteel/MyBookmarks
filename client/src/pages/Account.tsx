import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { api, linkUrl, type SignInProvider } from "../api";
import { signInErrorText } from "../messages";
import { useSession } from "../session";

export function Account() {
  const { session, reload } = useSession();
  const { query, route } = useLocation();
  const [providers, setProviders] = useState<SignInProvider[]>([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState("");
  const linkError = signInErrorText(query["error"]);

  const me = session.status === "signedIn" ? session.me : null;

  useEffect(() => {
    api.providers().then((p) => setProviders(p.providers), () => setProviders([]));
  }, []);

  useEffect(() => {
    if (me) {
      setName(me.displayName);
    }
  }, [me]);

  if (!me) {
    return null;
  }

  const run = async (action: () => Promise<void>, success: string) => {
    try {
      await action();
      setMessage({ text: success });
      await reload();
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    }
  };

  // A form, so Enter saves the name.
  const onSaveName = (event: Event) => {
    event.preventDefault();
    void run(() => api.updateMe(name.trim()), "Name saved.");
  };

  const onDelete = async (event: Event) => {
    event.preventDefault();
    try {
      await api.deleteAccount();
      await reload();
      route("/signin", true);
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    }
  };

  const linkedProviders = new Set(me.logins.map((l) => l.provider));
  const linkable = providers.filter((p) => !linkedProviders.has(p.name));

  return (
    <div class="stack-lg">
      <h1>Account</h1>
      {linkError && <p class="notice error" role="alert">{linkError}</p>}
      {message && <p class={`notice ${message.error ? "error" : "success"}`} role="status">{message.text}</p>}

      <section class="card">
        <h2>Your name</h2>
        <form class="inline-form" onSubmit={onSaveName}>
          <label class="grow">
            <span class="visually-hidden">Display name</span>
            <input type="text" value={name} maxLength={200} required onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <button type="submit" class="primary" disabled={name.trim() === me.displayName}>Save</button>
        </form>
        {me.email && <p class="muted small">Signed in as {me.email}</p>}
      </section>

      <section class="card">
        <h2>Sign-in methods</h2>
        <p class="muted">Any of these signs you in to this same account.</p>
        <ul class="rows">
          {me.logins.map((l) => (
            <li key={`${l.provider}/${l.providerKey}`} class="row">
              <div>
                <strong>{l.provider}</strong>
                {l.email && <span class="muted"> · {l.email}</span>}
              </div>
              <button
                type="button"
                class="ghost"
                disabled={me.logins.length === 1}
                title={me.logins.length === 1 ? "You can't remove your only sign-in method" : undefined}
                onClick={() => run(() => api.removeLogin(l.provider, l.providerKey), `${l.provider} removed.`)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        {linkable.length > 0 && (
          <div class="actions">
            {linkable.map((p) => (
              <a key={p.name} class="button" href={linkUrl(p.name)}>Add {p.displayName}</a>
            ))}
          </div>
        )}
      </section>

      <section class="card danger-zone">
        <h2>Delete account</h2>
        <p>
          This permanently deletes your account and every bookmark it owns, on this server and on all your devices.
          It can't be undone.
        </p>
        <form class="inline-form" onSubmit={onDelete}>
          <label class="grow">
            Type <strong>DELETE</strong> to confirm
            <input type="text" value={confirmDelete} onInput={(e) => setConfirmDelete(e.currentTarget.value)} />
          </label>
          <button type="submit" class="danger" disabled={confirmDelete !== "DELETE"}>Delete my account</button>
        </form>
      </section>
    </div>
  );
}
