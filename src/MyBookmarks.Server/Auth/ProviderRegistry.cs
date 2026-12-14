namespace MyBookmarks.Server.Auth;

/// <summary>A sign-in option shown on the sign-in page.</summary>
public sealed record SignInProvider(string Name, string DisplayName);

/// <summary>The sign-in providers that are configured on this server.</summary>
public sealed class ProviderRegistry
{
    private readonly List<SignInProvider> _providers = [];

    public IReadOnlyList<SignInProvider> Providers => _providers;

    public void Add(string name, string displayName) => _providers.Add(new SignInProvider(name, displayName));

    public bool Contains(string name) =>
        _providers.Exists(p => string.Equals(p.Name, name, StringComparison.Ordinal));
}
