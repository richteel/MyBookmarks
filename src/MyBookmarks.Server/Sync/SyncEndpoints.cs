using MyBookmarks.Server.Auth;

namespace MyBookmarks.Server.Sync;

public static class SyncEndpoints
{
    public static void MapSyncEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api")
            .RequireAuthorization(AuthSetup.ActiveUserPolicy)
            .RequireRateLimiting(RateLimits.Api);

        api.MapGet("/collections", async (HttpContext context, SyncService sync) =>
            await sync.ListCollectionsAsync(context.User.RequireUserId()));

        api.MapPost("/collections", async (CreateCollectionRequest request, HttpContext context, SyncService sync) =>
            ToResult(await sync.CreateCollectionAsync(context.User.RequireUserId(), request)));

        api.MapDelete("/collections/{id:guid}", async (Guid id, HttpContext context, SyncService sync) =>
            await sync.DeleteCollectionAsync(context.User.RequireUserId(), id) switch
            {
                SyncError.None => Results.NoContent(),
                SyncError.Forbidden => Results.Problem("Only the owner can delete a collection.", statusCode: StatusCodes.Status403Forbidden),
                _ => Results.NotFound(),
            });

        api.MapPost("/sync/push", async (PushRequest request, HttpContext context, SyncService sync) =>
            ToResult(await sync.PushAsync(context.User.RequireUserId(), request)));

        api.MapPost("/sync/pull", async (PullRequest request, HttpContext context, SyncService sync) =>
            await sync.PullAsync(context.User.RequireUserId(), request));

        api.MapGet("/keys", async (HttpContext context, SyncService sync) =>
            await sync.GetAccountKeysAsync(context.User.RequireUserId()) is { } keys ? Results.Ok(keys) : Results.NotFound());

        api.MapPut("/keys", async (PutAccountKeysRequest request, HttpContext context, SyncService sync) =>
            ToResult(await sync.PutAccountKeysAsync(context.User.RequireUserId(), request)));
    }

    private static IResult ToResult<T>(SyncResult<T> result) => result.Error switch
    {
        SyncError.None => Results.Ok(result.Value),
        SyncError.NotFound => Results.NotFound(),
        SyncError.Forbidden => Results.Problem(result.Message, statusCode: StatusCodes.Status403Forbidden),
        SyncError.Invalid => Results.Problem(result.Message, statusCode: StatusCodes.Status400BadRequest),
        SyncError.Conflict => Results.Problem(result.Message, statusCode: StatusCodes.Status409Conflict),
        SyncError.LimitReached => Results.Problem(result.Message, statusCode: StatusCodes.Status422UnprocessableEntity),
        _ => Results.Problem(statusCode: StatusCodes.Status500InternalServerError),
    };
}
