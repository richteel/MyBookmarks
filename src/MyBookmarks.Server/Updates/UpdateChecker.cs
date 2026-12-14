using System.Net.Http.Headers;
using System.Text.Json;
using MyBookmarks.Server.Auth;

namespace MyBookmarks.Server.Updates;

public sealed record UpdateStatus(string Current, string? Latest, bool UpdateAvailable, string? ReleaseUrl, DateTimeOffset? PublishedAt, DateTimeOffset? CheckedAt, string? Problem);

/// <summary>
/// Checks the project's GitHub releases for a newer version, at most every six hours. It sends
/// nothing about this site or its users: just an anonymous request for the latest release.
/// </summary>
public sealed partial class UpdateChecker(IHttpClientFactory clients, IConfiguration configuration, TimeProvider time, ILogger<UpdateChecker> logger) : IDisposable
{
    public const string HttpClientName = "github";
    private static readonly TimeSpan CacheFor = TimeSpan.FromHours(6);
    private readonly SemaphoreSlim _gate = new(1, 1);
    private UpdateStatus? _cached;

    private string Repository => configuration["Updates:Repository"] ?? "richteel/MyBookmarks";

    private bool Enabled => configuration.GetValue("Updates:Enabled", true);

    public async Task<UpdateStatus> GetAsync(bool force, CancellationToken cancellationToken)
    {
        var current = AppVersion.Current;
        if (!Enabled)
        {
            return new UpdateStatus(current, null, false, null, null, null, "Update checks are turned off (Updates:Enabled).");
        }

        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (!force && _cached?.CheckedAt is { } at && time.GetUtcNow() - at < CacheFor)
            {
                return _cached;
            }

            _cached = await FetchAsync(current, cancellationToken);
            return _cached;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<UpdateStatus> FetchAsync(string current, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        try
        {
            var client = clients.CreateClient(HttpClientName);
            using var request = new HttpRequestMessage(HttpMethod.Get, new Uri($"https://api.github.com/repos/{Repository}/releases/latest"));
            request.Headers.UserAgent.Add(new ProductInfoHeaderValue("MyBookmarks", current));
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
            using var response = await client.SendAsync(request, cancellationToken);
            if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                return new UpdateStatus(current, null, false, null, null, now, "No releases have been published yet.");
            }

            response.EnsureSuccessStatusCode();
            using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var root = json.RootElement;
            var tag = root.GetProperty("tag_name").GetString() ?? "";
            var latest = tag.TrimStart('v', 'V');
            var url = root.TryGetProperty("html_url", out var u) ? u.GetString() : null;
            DateTimeOffset? published = root.TryGetProperty("published_at", out var p) && p.ValueKind == JsonValueKind.String ? p.GetDateTimeOffset() : null;
            return new UpdateStatus(current, latest, IsNewer(latest, current), url, published, now, null);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            LogCheckFailed(logger, e.Message);
            return new UpdateStatus(current, null, false, null, null, now, "Couldn't reach GitHub to check for updates.");
        }
    }

    /// <summary>Compares versions like 1.2.3 and 1.2.3-beta.1 (a release beats its pre-releases).</summary>
    public static bool IsNewer(string candidate, string current)
    {
        static (Version Number, string Pre) Parse(string text)
        {
            var dash = text.IndexOf('-', StringComparison.Ordinal);
            var number = dash < 0 ? text : text[..dash];
            var pre = dash < 0 ? "" : text[(dash + 1)..];
            return (Version.TryParse(number, out var v) ? v : new Version(0, 0, 0), pre);
        }

        var (a, aPre) = Parse(candidate);
        var (b, bPre) = Parse(current);
        var byNumber = a.CompareTo(b);
        if (byNumber != 0)
        {
            return byNumber > 0;
        }

        if (aPre.Length == 0 || bPre.Length == 0)
        {
            return aPre.Length == 0 && bPre.Length > 0;
        }

        return string.CompareOrdinal(aPre, bPre) > 0;
    }

    public void Dispose() => _gate.Dispose();

    [LoggerMessage(Level = LogLevel.Warning, Message = "Update check failed: {Message}")]
    private static partial void LogCheckFailed(ILogger logger, string message);

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapGet("/api/admin/update", async (bool? refresh, UpdateChecker checker, CancellationToken ct) => await checker.GetAsync(refresh == true, ct))
            .RequireAuthorization(AuthSetup.AdminPolicy)
            .RequireRateLimiting(RateLimits.Api);
}
