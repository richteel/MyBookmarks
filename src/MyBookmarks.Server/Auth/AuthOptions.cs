namespace MyBookmarks.Server.Auth;

/// <summary>Sign-in settings, read from the <c>Auth</c> configuration section.</summary>
public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    public OAuthProviderOptions Google { get; set; } = new();
    public OAuthProviderOptions Microsoft { get; set; } = new();
    public OAuthProviderOptions Facebook { get; set; } = new();
    public OAuthProviderOptions GitHub { get; set; } = new();

    /// <summary>Extra OpenID Connect providers, such as Authentik.</summary>
    public List<OidcProviderOptions> Oidc { get; set; } = [];

    /// <summary>
    /// Sign-ins that become admins when their account is created, even when registration is
    /// closed. Each entry is <c>Provider:email</c>, for example <c>Google:me@example.com</c>.
    /// </summary>
    public List<string> BootstrapAdmins { get; set; } = [];

    /// <summary>
    /// Development only: adds a "Dev" sign-in that asks for an email instead of using a real
    /// provider. Ignored outside the Development environment.
    /// </summary>
    public bool DevLogin { get; set; }
}

public sealed class OAuthProviderOptions
{
    public string? ClientId { get; set; }
    public string? ClientSecret { get; set; }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);
}

public sealed class OidcProviderOptions
{
    /// <summary>Short name used in URLs, for example <c>authentik</c>. Letters, digits and dashes.</summary>
    public string Name { get; set; } = "";

    /// <summary>Button text, for example "Authentik".</summary>
    public string DisplayName { get; set; } = "";

    public string Authority { get; set; } = "";
    public string? ClientId { get; set; }
    public string? ClientSecret { get; set; }
}
