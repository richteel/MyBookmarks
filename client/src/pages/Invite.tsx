import { useEffect, useState } from "preact/hooks";
import { useRoute } from "preact-iso";
import { api, signInUrl, type SignInProvider } from "../api";
import { ProviderButtons } from "../components/ProviderButtons";

export function Invite() {
  const { params } = useRoute();
  const code = params["code"] ?? "";
  const [valid, setValid] = useState<boolean | null>(null);
  const [providers, setProviders] = useState<SignInProvider[]>([]);

  useEffect(() => {
    api.inviteStatus(code).then((s) => setValid(s.valid), () => setValid(false));
    api.providers().then((p) => setProviders(p.providers), () => setProviders([]));
  }, [code]);

  return (
    <section class="card narrow">
      <h1>You're invited</h1>
      {valid === null && <p class="muted">Checking your invite…</p>}
      {valid === false && (
        <p class="notice error">This invite link has expired or has already been used. Ask for a new one.</p>
      )}
      {valid && (
        <>
          <p>Choose how you want to sign in. You'll use the same option every time you come back.</p>
          <ProviderButtons
            providers={providers}
            verb="Create account with"
            hrefFor={(p) => signInUrl(p.name, { invite: code })}
          />
        </>
      )}
    </section>
  );
}
