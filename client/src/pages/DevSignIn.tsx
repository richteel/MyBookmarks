import { useState } from "preact/hooks";
import { useLocation } from "preact-iso";

/** Development only: pretend to be any email address. The server refuses this outside Development. */
export function DevSignIn() {
  const { query } = useLocation();
  const [email, setEmail] = useState("admin@example.com");
  const [name, setName] = useState("");

  const onSubmit = (event: Event) => {
    event.preventDefault();
    const params = new URLSearchParams({ email, returnUrl: query["returnUrl"] ?? "/" });
    if (name) {
      params.set("name", name);
    }
    if (query["invite"]) {
      params.set("invite", query["invite"]);
    }
    window.location.assign(`/api/auth/dev-login?${params.toString()}`);
  };

  return (
    <section class="card narrow">
      <h1>Dev sign-in</h1>
      <p class="notice">Development only. Signs in as any email address without a real provider.</p>
      <form class="stack" onSubmit={onSubmit}>
        <label>
          Email
          <input type="email" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} autoFocus />
        </label>
        <label>
          Display name (optional)
          <input type="text" value={name} onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <div class="actions">
          <button type="submit" class="primary">Sign in</button>
        </div>
      </form>
    </section>
  );
}
