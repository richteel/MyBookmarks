using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using MyBookmarks.Server.Admin;

namespace MyBookmarks.Server.Auth;

public static class AuthEndpoints
{
    private const string ProviderItem = "mb.provider";
    private const string ReturnUrlItem = "mb.returnUrl";
    private const string InviteItem = "mb.invite";
    private const string LinkItem = "mb.link";

    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth").RequireRateLimiting(RateLimits.Auth);

        group.MapGet("/providers", async (ProviderRegistry registry, RegistrationSettings registration) =>
            new ProvidersResponse(registry.Providers, await registration.GetModeAsync()));

        // Starts a sign-in with a provider. The browser navigates here (not fetch), then on to the provider.
        group.MapGet("/login/{provider}", (string provider, string? returnUrl, string? invite, ProviderRegistry registry) =>
        {
            if (!registry.Contains(provider))
            {
                return Results.Redirect("/signin?error=unknown_provider");
            }

            var properties = NewProperties(provider, returnUrl);
            if (!string.IsNullOrWhiteSpace(invite))
            {
                properties.Items[InviteItem] = invite;
            }

            return StartChallenge(provider, properties);
        });

        // Adds another sign-in method to the account that is signed in now.
        group.MapGet("/link/{provider}", (string provider, string? returnUrl, ProviderRegistry registry, HttpContext context) =>
        {
            var userId = context.User.GetUserId();
            if (userId is null)
            {
                return Results.Redirect("/signin");
            }

            if (!registry.Contains(provider))
            {
                return Results.Redirect("/account?error=unknown_provider");
            }

            var properties = NewProperties(provider, returnUrl ?? "/account");
            properties.Items[LinkItem] = userId.Value.ToString();
            return StartChallenge(provider, properties);
        }).RequireAuthorization(AuthSetup.ActiveUserPolicy);

        // The provider sends the browser back to its own path (for example /signin-google),
        // which stores the result in the external cookie and redirects here.
        group.MapGet("/callback", async (HttpContext context, AccountService accounts) =>
        {
            var result = await context.AuthenticateAsync(AuthSetup.ExternalScheme);
            await context.SignOutAsync(AuthSetup.ExternalScheme);

            if (!result.Succeeded || result.Principal is null || result.Properties is null)
            {
                return Results.Redirect("/signin?error=sign_in_failed");
            }

            var items = result.Properties.Items;
            var provider = Item(items, ProviderItem);
            var key = result.Principal.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(provider) || string.IsNullOrEmpty(key))
            {
                return Results.Redirect("/signin?error=sign_in_failed");
            }

            var login = new ExternalLogin(
                provider,
                key,
                result.Principal.FindFirstValue(ClaimTypes.Email),
                result.Principal.FindFirstValue(ClaimTypes.Name));

            Guid? linkTo = Guid.TryParse(Item(items, LinkItem), out var link) ? link : null;

            // Linking only counts if the same account is still signed in.
            if (linkTo is not null && context.User.GetUserId() != linkTo)
            {
                return Results.Redirect("/signin?error=sign_in_failed");
            }

            var outcome = await accounts.SignInAsync(login, linkTo, Item(items, InviteItem));
            var returnUrl = SafeReturnUrl(Item(items, ReturnUrlItem));

            if (!outcome.Succeeded)
            {
                var page = linkTo is null ? "/signin" : "/account";
                return Results.Redirect($"{page}?error={ErrorCode(outcome.Outcome)}");
            }

            if (linkTo is null)
            {
                await context.SignInSessionAsync(outcome.UserId!.Value);
            }

            return Results.Redirect(returnUrl);
        });

        // Lets the invite page say whether a code still works before the person picks a provider.
        group.MapGet("/invite/{code}", async (string code, InviteService invites) =>
            new InviteStatus(await invites.IsValidAsync(code)));

        group.MapPost("/logout", async (HttpContext context) =>
        {
            await context.SignOutAsync(AuthSetup.SessionScheme);
            return Results.NoContent();
        });
    }

    /// <summary>Development only: signs in as any email address without a real provider.</summary>
    public static void MapDevLogin(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/auth/dev-login", async (string? email, string? name, string? returnUrl, string? invite, HttpContext context) =>
        {
            if (string.IsNullOrWhiteSpace(email))
            {
                return Results.BadRequest("Add ?email=someone@example.com");
            }

            var identity = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, "dev:" + email.Trim().ToUpperInvariant()),
                new Claim(ClaimTypes.Email, email.Trim()),
                new Claim(ClaimTypes.Name, string.IsNullOrWhiteSpace(name) ? email.Trim() : name.Trim()),
            ], AuthSetup.ExternalScheme);

            var properties = NewProperties(AuthSetup.DevProvider, returnUrl);
            if (!string.IsNullOrWhiteSpace(invite))
            {
                properties.Items[InviteItem] = invite;
            }

            await context.SignInAsync(AuthSetup.ExternalScheme, new ClaimsPrincipal(identity), properties);
            return Results.Redirect("/api/auth/callback");
        });
    }

    private static string? Item(IDictionary<string, string?> items, string key) =>
        items.TryGetValue(key, out var value) ? value : null;

    private static AuthenticationProperties NewProperties(string provider, string? returnUrl)
    {
        var properties = new AuthenticationProperties { RedirectUri = "/api/auth/callback" };
        properties.Items[ProviderItem] = provider;
        properties.Items[ReturnUrlItem] = SafeReturnUrl(returnUrl);
        return properties;
    }

    private static IResult StartChallenge(string provider, AuthenticationProperties properties)
    {
        if (provider == AuthSetup.DevProvider)
        {
            // The dev sign-in has no provider page; the client asks for an email and calls dev-login.
            var query = $"?returnUrl={Uri.EscapeDataString(properties.Items[ReturnUrlItem]!)}";
            if (properties.Items.TryGetValue(InviteItem, out var invite))
            {
                query += $"&invite={Uri.EscapeDataString(invite!)}";
            }

            return Results.Redirect("/signin/dev" + query);
        }

        return Results.Challenge(properties, [provider]);
    }

    /// <summary>Only allows paths on this site, so a sign-in link can't send people elsewhere.</summary>
    public static string SafeReturnUrl(string? returnUrl)
    {
        if (string.IsNullOrEmpty(returnUrl)
            || !returnUrl.StartsWith('/')
            || returnUrl.StartsWith("//", StringComparison.Ordinal)
            || returnUrl.StartsWith("/\\", StringComparison.Ordinal)
            || returnUrl.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
        {
            return "/";
        }

        return returnUrl;
    }

    private static string ErrorCode(SignInOutcome outcome) => outcome switch
    {
        SignInOutcome.Disabled => "account_disabled",
        SignInOutcome.RegistrationClosed => "registration_closed",
        SignInOutcome.InviteRequired => "invite_required",
        SignInOutcome.InviteInvalid => "invite_invalid",
        SignInOutcome.LoginInUse => "login_in_use",
        _ => "sign_in_failed",
    };
}

public sealed record InviteStatus(bool Valid);

public sealed record ProvidersResponse(IReadOnlyList<SignInProvider> Providers, RegistrationMode RegistrationMode);
