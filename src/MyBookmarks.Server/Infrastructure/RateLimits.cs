using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using MyBookmarks.Server.Auth;

namespace MyBookmarks.Server;

/// <summary>Request limits: strict for sign-in (per IP address), looser for the API (per account).</summary>
public static class RateLimits
{
    public const string Auth = "auth";
    public const string Api = "api";

    public static void AddMyBookmarksRateLimits(this IServiceCollection services, IConfiguration configuration)
    {
        var authPerMinute = configuration.GetValue("RateLimits:AuthPerMinute", 30);
        var apiPerMinute = configuration.GetValue("RateLimits:ApiPerMinute", 600);
        var metadataPerMinute = configuration.GetValue("RateLimits:MetadataPerMinute", 60);

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

            options.AddPolicy(Auth, context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = authPerMinute, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy(Api, context => RateLimitPartition.GetFixedWindowLimiter(
                context.User.GetUserId()?.ToString() ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = apiPerMinute, Window = TimeSpan.FromMinutes(1) }));

            options.AddPolicy(Metadata.MetadataEndpoints.RateLimit, context => RateLimitPartition.GetFixedWindowLimiter(
                context.User.GetUserId()?.ToString() ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = metadataPerMinute, Window = TimeSpan.FromMinutes(1) }));
        });
    }
}
