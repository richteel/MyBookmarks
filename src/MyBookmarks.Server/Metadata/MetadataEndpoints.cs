using MyBookmarks.Server.Auth;

namespace MyBookmarks.Server.Metadata;

public sealed record MetadataRequest(string Url);

public static class MetadataEndpoints
{
    public const string RateLimit = "metadata";

    public static void MapMetadataEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/metadata", async (MetadataRequest request, MetadataFetcher fetcher, CancellationToken cancellationToken) =>
            {
                if (!Uri.TryCreate(request.Url?.Trim(), UriKind.Absolute, out var url) || !MetadataFetcher.IsFetchable(url))
                {
                    return Results.Problem("Only public http and https addresses can be fetched.", statusCode: StatusCodes.Status400BadRequest);
                }

                return Results.Ok(await fetcher.FetchAsync(url, cancellationToken));
            })
            .RequireAuthorization(AuthSetup.ActiveUserPolicy)
            .RequireRateLimiting(RateLimit);
    }
}
