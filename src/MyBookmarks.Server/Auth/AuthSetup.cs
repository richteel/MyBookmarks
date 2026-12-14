using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Authorization;

namespace MyBookmarks.Server.Auth;

public static partial class AuthSetup
{
    /// <summary>The app's own session cookie.</summary>
    public const string SessionScheme = CookieAuthenticationDefaults.AuthenticationScheme;

    /// <summary>A short-lived cookie that holds the provider's answer until the callback runs.</summary>
    public const string ExternalScheme = "External";

    public const string DevProvider = "Dev";

    public const string ActiveUserPolicy = "ActiveUser";
    public const string AdminPolicy = "Admin";

    [GeneratedRegex("^[a-z0-9][a-z0-9-]{0,30}$")]
    private static partial Regex OidcNameRegex();

    public static void AddMyBookmarksAuth(this WebApplicationBuilder builder)
    {
        var options = builder.Configuration.GetSection(AuthOptions.SectionName).Get<AuthOptions>() ?? new AuthOptions();
        builder.Services.Configure<AuthOptions>(builder.Configuration.GetSection(AuthOptions.SectionName));

        var registry = new ProviderRegistry();
        builder.Services.AddSingleton(registry);

        var auth = builder.Services
            .AddAuthentication(SessionScheme)
            .AddCookie(SessionScheme, cookie =>
            {
                cookie.Cookie.Name = "mb_session";
                cookie.Cookie.HttpOnly = true;
                cookie.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
                // Lax so the cookie survives the redirect back from the sign-in provider.
                cookie.Cookie.SameSite = SameSiteMode.Lax;
                cookie.ExpireTimeSpan = TimeSpan.FromDays(30);
                cookie.SlidingExpiration = true;
                // This is an API: answer with status codes instead of redirecting to a login page.
                cookie.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
                cookie.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
            })
            .AddCookie(ExternalScheme, cookie =>
            {
                cookie.Cookie.Name = "mb_external";
                cookie.Cookie.HttpOnly = true;
                cookie.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
                cookie.Cookie.SameSite = SameSiteMode.Lax;
                cookie.ExpireTimeSpan = TimeSpan.FromMinutes(10);
            });

        if (options.Google.IsConfigured)
        {
            auth.AddGoogle("Google", o =>
            {
                o.SignInScheme = ExternalScheme;
                o.ClientId = options.Google.ClientId!;
                o.ClientSecret = options.Google.ClientSecret!;
            });
            registry.Add("Google", "Google");
        }

        if (options.Microsoft.IsConfigured)
        {
            auth.AddMicrosoftAccount("Microsoft", o =>
            {
                o.SignInScheme = ExternalScheme;
                o.ClientId = options.Microsoft.ClientId!;
                o.ClientSecret = options.Microsoft.ClientSecret!;
            });
            registry.Add("Microsoft", "Microsoft");
        }

        if (options.GitHub.IsConfigured)
        {
            auth.AddGitHub("GitHub", o =>
            {
                o.SignInScheme = ExternalScheme;
                o.ClientId = options.GitHub.ClientId!;
                o.ClientSecret = options.GitHub.ClientSecret!;
                o.Scope.Add("user:email");
            });
            registry.Add("GitHub", "GitHub");
        }

        if (options.Facebook.IsConfigured)
        {
            auth.AddFacebook("Facebook", o =>
            {
                o.SignInScheme = ExternalScheme;
                o.AppId = options.Facebook.ClientId!;
                o.AppSecret = options.Facebook.ClientSecret!;
            });
            registry.Add("Facebook", "Facebook");
        }

        foreach (var oidc in options.Oidc)
        {
            if (!OidcNameRegex().IsMatch(oidc.Name))
            {
                throw new InvalidOperationException(
                    $"Auth:Oidc name '{oidc.Name}' must be 1–31 lowercase letters, digits or dashes.");
            }

            var scheme = "oidc-" + oidc.Name;
            auth.AddOpenIdConnect(scheme, string.IsNullOrWhiteSpace(oidc.DisplayName) ? oidc.Name : oidc.DisplayName, o =>
            {
                o.SignInScheme = ExternalScheme;
                o.Authority = oidc.Authority;
                o.ClientId = oidc.ClientId;
                o.ClientSecret = oidc.ClientSecret;
                o.CallbackPath = "/signin-" + scheme;
                o.ResponseType = "code";
                o.UsePkce = true;
                o.GetClaimsFromUserInfoEndpoint = true;
                o.SaveTokens = false;
                o.Scope.Clear();
                o.Scope.Add("openid");
                o.Scope.Add("profile");
                o.Scope.Add("email");
            });
            registry.Add(scheme, string.IsNullOrWhiteSpace(oidc.DisplayName) ? oidc.Name : oidc.DisplayName);
        }

        if (options.DevLogin && builder.Environment.IsDevelopment())
        {
            registry.Add(DevProvider, "Dev sign-in (development only)");
        }

        builder.Services.AddScoped<IAuthorizationHandler, ActiveUserHandler>();
        builder.Services.AddAuthorizationBuilder()
            .AddPolicy(ActiveUserPolicy, p => p.RequireAuthenticatedUser().AddRequirements(new ActiveUserRequirement(requireAdmin: false)))
            .AddPolicy(AdminPolicy, p => p.RequireAuthenticatedUser().AddRequirements(new ActiveUserRequirement(requireAdmin: true)));
    }

    /// <summary>The signed-in account's ID, or null if the request isn't signed in.</summary>
    public static Guid? GetUserId(this ClaimsPrincipal principal)
    {
        ArgumentNullException.ThrowIfNull(principal);
        var value = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(value, out var id) ? id : null;
    }

    /// <summary>The signed-in account's ID. Only call this behind an authorization policy.</summary>
    public static Guid RequireUserId(this ClaimsPrincipal principal) =>
        principal.GetUserId() ?? throw new InvalidOperationException("The request is not signed in.");

    /// <summary>Signs the browser in to the given account with the app's session cookie.</summary>
    public static Task SignInSessionAsync(this HttpContext context, Guid userId)
    {
        ArgumentNullException.ThrowIfNull(context);
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString())], SessionScheme);
        return context.SignInAsync(SessionScheme, new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = true });
    }
}
