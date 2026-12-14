using System.Net;
using System.Net.Http.Json;
using MyBookmarks.Server.Admin;
using MyBookmarks.Server.Auth;

namespace MyBookmarks.Server.Tests;

public sealed class AuthTests
{
    private static Uri U(string path) => new(path, UriKind.Relative);

    [Fact]
    public async Task ProvidersListsTheDevSignInAndRegistrationMode()
    {
        using var app = new TestApp();
        using var browser = app.NewBrowser();

        var body = await TestApp.ReadAsync<ProvidersResponse>(await browser.GetAsync(U("/api/auth/providers")));

        Assert.Contains(body.Providers, p => p.Name == AuthSetup.DevProvider);
        Assert.Equal(RegistrationMode.InviteOnly, body.RegistrationMode);
    }

    [Fact]
    public async Task BootstrapAdminIsCreatedAsAdminEvenWithoutAnInvite()
    {
        using var app = new TestApp();
        using var admin = await app.AdminAsync();

        var me = await TestApp.ReadAsync<MeResponse>(await admin.GetAsync(U("/api/me")));

        Assert.True(me.IsAdmin);
        Assert.Equal(TestApp.AdminEmail, me.Email);
        Assert.Single(me.Logins);
    }

    [Fact]
    public async Task SignedOutRequestsAreRejected()
    {
        using var app = new TestApp();
        using var browser = app.NewBrowser();

        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync(U("/api/me"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync(U("/api/collections"))).StatusCode);
    }

    [Fact]
    public async Task InviteOnlyModeRejectsNewAccountsWithoutAnInvite()
    {
        using var app = new TestApp();
        using var browser = app.NewBrowser();

        Assert.Equal("/signin?error=invite_required", await TestApp.SignInAsync(browser, "someone@example.com"));
        Assert.Equal("/signin?error=invite_invalid", await TestApp.SignInAsync(browser, "someone@example.com", invite: "not-a-real-code"));
    }

    [Fact]
    public async Task AnInviteWorksExactlyOnce()
    {
        using var app = new TestApp();
        using var admin = await app.AdminAsync();
        var code = await TestApp.CreateInviteAsync(admin);

        Assert.True((await TestApp.ReadAsync<InviteStatus>(await admin.GetAsync(U($"/api/auth/invite/{code}")))).Valid);

        using var first = app.NewBrowser();
        Assert.Equal("/", await TestApp.SignInAsync(first, "first@example.com", code));

        using var second = app.NewBrowser();
        Assert.Equal("/signin?error=invite_invalid", await TestApp.SignInAsync(second, "second@example.com", code));
        Assert.False((await TestApp.ReadAsync<InviteStatus>(await admin.GetAsync(U($"/api/auth/invite/{code}")))).Valid);
    }

    [Fact]
    public async Task ClosedModeRejectsNewAccountsButExistingAccountsStillSignIn()
    {
        using var app = new TestApp();
        using var existing = await app.UserAsync("existing@example.com");
        using var admin = await app.AdminAsync();
        var code = await TestApp.CreateInviteAsync(admin);

        (await admin.PutAsJsonAsync(U("/api/admin/settings"), new { registrationMode = "Closed" })).EnsureSuccessStatusCode();

        using var newcomer = app.NewBrowser();
        Assert.Equal("/signin?error=registration_closed", await TestApp.SignInAsync(newcomer, "new@example.com", code));

        using var again = app.NewBrowser();
        Assert.Equal("/", await TestApp.SignInAsync(again, "existing@example.com"));
    }

    [Fact]
    public async Task OpenModeCreatesAccountsWithoutAnInvite()
    {
        using var app = new TestApp();
        using var admin = await app.AdminAsync();
        (await admin.PutAsJsonAsync(U("/api/admin/settings"), new { registrationMode = "Open" })).EnsureSuccessStatusCode();

        using var browser = app.NewBrowser();
        Assert.Equal("/", await TestApp.SignInAsync(browser, "anyone@example.com"));
        var me = await TestApp.ReadAsync<MeResponse>(await browser.GetAsync(U("/api/me")));
        Assert.False(me.IsAdmin);
    }

    [Fact]
    public async Task DisablingAnAccountBlocksItsSessionAndFutureSignIns()
    {
        using var app = new TestApp();
        using var user = await app.UserAsync("user@example.com");
        var me = await TestApp.ReadAsync<MeResponse>(await user.GetAsync(U("/api/me")));

        using var admin = await app.AdminAsync();
        (await admin.PatchAsJsonAsync(U($"/api/admin/users/{me.Id}"), new { isDisabled = true })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Forbidden, (await user.GetAsync(U("/api/me"))).StatusCode);
        using var again = app.NewBrowser();
        Assert.Equal("/signin?error=account_disabled", await TestApp.SignInAsync(again, "user@example.com"));
    }

    [Fact]
    public async Task NonAdminsCannotUseAdminEndpoints()
    {
        using var app = new TestApp();
        using var user = await app.UserAsync("user@example.com");

        Assert.Equal(HttpStatusCode.Forbidden, (await user.GetAsync(U("/api/admin/users"))).StatusCode);
    }

    [Fact]
    public async Task TheLastAdminCannotRemoveTheirOwnAdminAccess()
    {
        using var app = new TestApp();
        using var admin = await app.AdminAsync();
        var me = await TestApp.ReadAsync<MeResponse>(await admin.GetAsync(U("/api/me")));

        var response = await admin.PatchAsJsonAsync(U($"/api/admin/users/{me.Id}"), new { isAdmin = false });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task StateChangingRequestsWithoutTheApiHeaderAreRejected()
    {
        using var app = new TestApp();
        using var admin = await app.AdminAsync();
        admin.DefaultRequestHeaders.Remove(SecurityMiddleware.RequestHeader);

        var response = await admin.PostAsync(U("/api/auth/logout"), null);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task LogoutEndsTheSession()
    {
        using var app = new TestApp();
        using var admin = await app.AdminAsync();

        (await admin.PostAsync(U("/api/auth/logout"), null)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await admin.GetAsync(U("/api/me"))).StatusCode);
    }

    [Fact]
    public async Task TheOnlySignInMethodCannotBeRemoved()
    {
        using var app = new TestApp();
        using var admin = await app.AdminAsync();
        var me = await TestApp.ReadAsync<MeResponse>(await admin.GetAsync(U("/api/me")));
        var login = me.Logins[0];

        var response = await admin.DeleteAsync(U($"/api/me/logins/{login.Provider}/{Uri.EscapeDataString(login.ProviderKey)}"));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Theory]
    [InlineData(null, "/")]
    [InlineData("", "/")]
    [InlineData("/tabs/1", "/tabs/1")]
    [InlineData("//evil.example.com", "/")]
    [InlineData("/\\evil.example.com", "/")]
    [InlineData("https://evil.example.com", "/")]
    [InlineData("/api/admin/users", "/")]
    public void ReturnUrlsMustStayOnThisSite(string? input, string expected) =>
        Assert.Equal(expected, AuthEndpoints.SafeReturnUrl(input));

    [Fact]
    public async Task ResponsesCarrySecurityHeaders()
    {
        using var app = new TestApp();
        using var browser = app.NewBrowser();

        var response = await browser.GetAsync(U("/api/version"));

        Assert.Contains("default-src 'self'", response.Headers.GetValues("Content-Security-Policy").Single(), StringComparison.Ordinal);
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
    }

    [Fact]
    public async Task UnknownApiPathsReturnNotFound()
    {
        using var app = new TestApp();
        using var browser = app.NewBrowser();

        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync(U("/api/does-not-exist"))).StatusCode);
    }
}
