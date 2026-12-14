using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Auth;

public static class AccountEndpoints
{
    public static void MapAccountEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/me")
            .RequireAuthorization(AuthSetup.ActiveUserPolicy)
            .RequireRateLimiting(RateLimits.Api);

        group.MapGet("/", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.RequireUserId();
            var user = await db.Users.AsNoTracking().Include(u => u.Logins).FirstAsync(u => u.Id == userId);
            var hasKeys = await db.AccountKeys.AnyAsync(k => k.UserId == userId);
            return new MeResponse(
                user.Id,
                user.DisplayName,
                user.Email,
                user.IsAdmin,
                hasKeys,
                user.Logins.OrderBy(l => l.AddedAt).Select(l => new LoginInfo(l.Provider, l.ProviderKey, l.Email, l.AddedAt)).ToList());
        });

        group.MapPatch("/", async (UpdateMeRequest request, HttpContext context, AppDbContext db) =>
        {
            var name = request.DisplayName?.Trim();
            if (string.IsNullOrEmpty(name) || name.Length > 200)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["displayName"] = ["Enter a name of 1 to 200 characters."] });
            }

            var userId = context.User.RequireUserId();
            await db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.DisplayName, name));
            return Results.NoContent();
        });

        // Removes a sign-in method. The last one can't be removed, or the account would be unreachable.
        group.MapDelete("/logins/{provider}/{providerKey}", async (string provider, string providerKey, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.RequireUserId();
            var logins = await db.UserLogins.Where(l => l.UserId == userId).ToListAsync();
            var login = logins.Find(l => l.Provider == provider && l.ProviderKey == providerKey);
            if (login is null)
            {
                return Results.NotFound();
            }

            if (logins.Count == 1)
            {
                return Results.Problem("You can't remove your only sign-in method.", statusCode: StatusCodes.Status409Conflict);
            }

            db.UserLogins.Remove(login);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        // Deletes the account and everything it owns. Shared collections owned by others are kept.
        group.MapDelete("/", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.RequireUserId();
            var user = await db.Users.FirstAsync(u => u.Id == userId);
            if (user.IsAdmin && await db.Users.CountAsync(u => u.IsAdmin && !u.IsDisabled) == 1)
            {
                return Results.Problem("You are the only admin. Make someone else an admin first.", statusCode: StatusCodes.Status409Conflict);
            }

            db.Users.Remove(user);
            await db.SaveChangesAsync();
            await context.SignOutAsync(AuthSetup.SessionScheme);
            return Results.NoContent();
        });
    }
}

public sealed record LoginInfo(string Provider, string ProviderKey, string? Email, DateTimeOffset AddedAt);

public sealed record MeResponse(Guid Id, string DisplayName, string? Email, bool IsAdmin, bool HasKeys, IReadOnlyList<LoginInfo> Logins);

public sealed record UpdateMeRequest(string? DisplayName);
