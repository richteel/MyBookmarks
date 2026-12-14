import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { api, signInUrl, type ProvidersResponse } from "../api";
import { ProviderButtons } from "../components/ProviderButtons";
import { signInErrorText } from "../messages";
import { useSession } from "../session";

export function SignIn() {
  const { query, route } = useLocation();
  const { session } = useSession();
  const [providers, setProviders] = useState<ProvidersResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const returnUrl = query["returnUrl"] ?? "/";
  const error = signInErrorText(query["error"]);

  useEffect(() => {
    api.providers().then(setProviders, () => setLoadFailed(true));
  }, []);

  useEffect(() => {
    if (session.status === "signedIn" && !error) {
      route(returnUrl, true);
    }
  }, [session, error, returnUrl, route]);

  return (
    <section class="card narrow">
      <h1>Sign in</h1>
      <p class="muted">Use the account you want these bookmarks to belong to. Each sign-in is a separate set of bookmarks.</p>
      {error && <p class="notice error" role="alert">{error}</p>}
      {loadFailed && <p class="notice error">The server can't be reached right now.</p>}
      {providers && (
        <>
          <ProviderButtons providers={providers.providers} hrefFor={(p) => signInUrl(p.name, { returnUrl })} />
          {providers.registrationMode !== "Open" && (
            <p class="muted small">
              New accounts need an invite. If you were sent an invite link, open that link instead.
            </p>
          )}
        </>
      )}
      <p class="muted small">
        New here? <a href="/">See what MyBookmarks is</a> or read <a href="/help">Help and FAQs</a>.
      </p>
    </section>
  );
}
