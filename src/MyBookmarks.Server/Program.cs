using System.Text.Json.Serialization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using MyBookmarks.Server;
using MyBookmarks.Server.Admin;
using MyBookmarks.Server.Auth;
using MyBookmarks.Server.Data;
using MyBookmarks.Server.Metadata;
using MyBookmarks.Server.Sharing;
using MyBookmarks.Server.Updates;
using MyBookmarks.Server.Sync;
using Prometheus;

var builder = WebApplication.CreateBuilder(args);

var storage = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
Directory.CreateDirectory(storage.DataDirectory);

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite($"Data Source={storage.DatabasePath}"));

// Keep cookie-signing keys on the data volume so a restart doesn't sign everyone out.
builder.Services.AddDataProtection()
    .SetApplicationName("MyBookmarks")
    .PersistKeysToFileSystem(new DirectoryInfo(storage.KeysDirectory));

builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();

builder.AddMyBookmarksAuth();
builder.Services.AddMyBookmarksRateLimits(builder.Configuration);
builder.Services.Configure<SyncLimits>(builder.Configuration.GetSection(SyncLimits.SectionName));
builder.Services.AddScoped<RegistrationSettings>();
builder.Services.AddScoped<InviteService>();
builder.Services.AddScoped<AccountService>();
builder.Services.AddScoped<SyncService>();
builder.Services.AddHttpClient(MetadataFetcher.HttpClientName)
    .ConfigurePrimaryHttpMessageHandler(MetadataFetcher.CreateHandler)
    .ConfigureHttpClient(c => c.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddSingleton<MetadataFetcher>();
builder.Services.AddHttpClient(UpdateChecker.HttpClientName).ConfigureHttpClient(c => c.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddSingleton<UpdateChecker>();

builder.Services.AddHealthChecks().AddDbContextCheck<AppDbContext>();

// Behind Traefik: trust its X-Forwarded-For/Proto so sign-in redirect URLs use https.
var trustProxy = builder.Configuration.GetValue("ReverseProxy:TrustForwardedHeaders", false);
if (trustProxy)
{
    builder.Services.Configure<ForwardedHeadersOptions>(o =>
    {
        o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
        o.KnownIPNetworks.Clear();
        o.KnownProxies.Clear();
    });
}

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
}

if (trustProxy)
{
    app.UseForwardedHeaders();
}

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSecurityHeaders();
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = StaticFileCaching.ContentTypes,
    OnPrepareResponse = StaticFileCaching.Apply,
});
app.UseHttpMetrics();
app.UseAuthentication();
app.UseApiRequestHeaderCheck();
app.UseRateLimiter();
app.UseAuthorization();

app.MapHealthChecks("/healthz");
app.MapGet("/api/version", () => new VersionInfo(AppVersion.Current));
app.MapAuthEndpoints();
app.MapAccountEndpoints();
app.MapAdminEndpoints();
app.MapSyncEndpoints();
app.MapMetadataEndpoints();
app.MapSharingEndpoints();
UpdateChecker.Map(app);

if (app.Environment.IsDevelopment() && app.Configuration.GetValue("Auth:DevLogin", false))
{
    app.MapDevLogin();
}

// Prometheus metrics on their own port, which the public ingress doesn't expose.
var metricsPort = app.Configuration.GetValue<int?>("Metrics:Port");
if (metricsPort is { } port)
{
    app.MapMetrics().RequireHost($"*:{port}");
}

// Unknown /api paths are errors; everything else is a page of the browser app.
app.MapFallback("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html", new StaticFileOptions { OnPrepareResponse = StaticFileCaching.Apply });

await app.RunAsync();

// Lets the test project start the app with WebApplicationFactory.
public partial class Program;
