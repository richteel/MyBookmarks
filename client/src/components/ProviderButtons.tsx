import type { SignInProvider } from "../api";

interface Props {
  providers: SignInProvider[];
  hrefFor: (provider: SignInProvider) => string;
  verb?: string;
}

/** One full-width button per sign-in provider. They're plain links: the browser leaves for the provider's page. */
export function ProviderButtons({ providers, hrefFor, verb = "Continue with" }: Props) {
  if (providers.length === 0) {
    return (
      <p class="notice">
        No sign-in options are set up on this server yet. See <code>docs/sign-in-setup.md</code> in the repository.
      </p>
    );
  }

  return (
    <ul class="provider-list">
      {providers.map((p) => (
        <li key={p.name}>
          <a class={`provider-button provider-${p.name.toLowerCase()}`} href={hrefFor(p)}>
            {verb} {p.displayName}
          </a>
        </li>
      ))}
    </ul>
  );
}
