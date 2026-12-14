using MyBookmarks.Server;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHealthChecks();

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();

app.MapHealthChecks("/healthz");

app.MapGet("/api/version", () => new VersionInfo(AppVersion.Current));

// Client-side routes fall back to the single-page app.
app.MapFallbackToFile("index.html");

app.Run();

// Lets the test project start the app with WebApplicationFactory.
public partial class Program;
