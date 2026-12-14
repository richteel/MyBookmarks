using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Tests;

/// <summary>
/// A fresh server with its own empty database in a temporary folder. Sign-ins use the
/// development-only "Dev" provider, which runs the same callback code as real providers.
/// </summary>
public sealed class TestApp : WebApplicationFactory<Program>
{
    public const string AdminEmail = "admin@example.com";

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    private readonly string _dataDirectory = Path.Combine(Path.GetTempPath(), "mybookmarks-tests", Guid.NewGuid().ToString("N"));

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("Storage:DataDirectory", _dataDirectory);
        builder.UseSetting("Auth:DevLogin", "true");
        builder.UseSetting("Auth:BootstrapAdmins:0", "Dev:" + AdminEmail);
        builder.UseSetting("Registration:DefaultMode", "InviteOnly");
        builder.UseSetting("RateLimits:AuthPerMinute", "10000");
    }

    /// <summary>A browser-like client: keeps cookies, doesn't follow redirects, sends the API header.</summary>
    public HttpClient NewBrowser()
    {
        var client = CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
        client.DefaultRequestHeaders.Add(SecurityMiddleware.RequestHeader, "1");
        return client;
    }

    /// <summary>Signs in through the full callback flow and returns where the browser ends up.</summary>
    public static async Task<string> SignInAsync(HttpClient browser, string email, string? invite = null, string returnUrl = "/")
    {
        var url = $"/api/auth/dev-login?email={Uri.EscapeDataString(email)}&returnUrl={Uri.EscapeDataString(returnUrl)}";
        if (invite is not null)
        {
            url += "&invite=" + Uri.EscapeDataString(invite);
        }

        var toCallback = await browser.GetAsync(new Uri(url, UriKind.Relative));
        Assert.Equal(HttpStatusCode.Redirect, toCallback.StatusCode);
        var final = await browser.GetAsync(toCallback.Headers.Location);
        Assert.Equal(HttpStatusCode.Redirect, final.StatusCode);
        return final.Headers.Location!.OriginalString;
    }

    /// <summary>Signs in a new browser as the bootstrap admin.</summary>
    public async Task<HttpClient> AdminAsync()
    {
        var browser = NewBrowser();
        Assert.Equal("/", await SignInAsync(browser, AdminEmail));
        return browser;
    }

    /// <summary>Creates an invite as admin and signs a new browser in with it.</summary>
    public async Task<HttpClient> UserAsync(string email)
    {
        using var admin = await AdminAsync();
        var invite = await CreateInviteAsync(admin);
        var browser = NewBrowser();
        Assert.Equal("/", await SignInAsync(browser, email, invite));
        return browser;
    }

    public static async Task<string> CreateInviteAsync(HttpClient admin)
    {
        var response = await admin.PostAsJsonAsync(new Uri("/api/admin/invites", UriKind.Relative), new { note = "test", daysValid = 7 });
        response.EnsureSuccessStatusCode();
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return body.RootElement.GetProperty("code").GetString()!;
    }

    public static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<T>(Json))!;
    }

    public void WithDb(Action<AppDbContext> action)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        action(db);
        db.SaveChanges();
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try
        {
            Directory.Delete(_dataDirectory, recursive: true);
        }
        catch (IOException)
        {
            // A file may still be locked on Windows; the temp folder is cleaned up eventually.
        }
    }
}
