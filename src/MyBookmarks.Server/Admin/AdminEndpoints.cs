using Microsoft.EntityFrameworkCore;
using MyBookmarks.Server.Auth;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Admin;

public static class AdminEndpoints
{
    public static void MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin")
            .RequireAuthorization(AuthSetup.AdminPolicy)
            .RequireRateLimiting(RateLimits.Api);

        group.MapGet("/settings", async (RegistrationSettings registration) =>
            new AdminSettings(await registration.GetModeAsync()));

        group.MapPut("/settings", async (AdminSettings request, RegistrationSettings registration) =>
        {
            if (!Enum.IsDefined(request.RegistrationMode))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["registrationMode"] = ["Unknown registration mode."] });
            }

            await registration.SetModeAsync(request.RegistrationMode);
            return Results.NoContent();
        });

        group.MapGet("/users", async (AppDbContext db) =>
        {
            var users = await db.Users.AsNoTracking().Include(u => u.Logins).OrderBy(u => u.CreatedAt).ToListAsync();
            var collections = await db.CollectionMembers.AsNoTracking()
                .Where(m => m.Role == CollectionRole.Owner)
                .GroupBy(m => m.UserId)
                .Select(g => new { UserId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.UserId, x => x.Count);

            return users.Select(u => new AdminUser(
                u.Id,
                u.DisplayName,
                u.Email,
                u.IsAdmin,
                u.IsDisabled,
                u.CreatedAt,
                u.LastSeenAt,
                u.Logins.Select(l => l.Provider).Distinct().Order().ToList(),
                collections.GetValueOrDefault(u.Id))).ToList();
        });

        group.MapPatch("/users/{id:guid}", async (Guid id, AdminUserUpdate request, HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.FindAsync(id);
            if (user is null)
            {
                return Results.NotFound();
            }

            var self = context.User.RequireUserId() == id;
            var removesAdmin = (request.IsAdmin == false && user.IsAdmin) || (request.IsDisabled == true && user.IsAdmin);
            if (removesAdmin)
            {
                if (self)
                {
                    return Results.Problem("You can't remove your own admin access or disable yourself.", statusCode: StatusCodes.Status409Conflict);
                }

                if (await db.Users.CountAsync(u => u.IsAdmin && !u.IsDisabled) == 1)
                {
                    return Results.Problem("There must be at least one active admin.", statusCode: StatusCodes.Status409Conflict);
                }
            }

            if (request.IsAdmin is { } isAdmin)
            {
                user.IsAdmin = isAdmin;
            }

            if (request.IsDisabled is { } isDisabled)
            {
                user.IsDisabled = isDisabled;
            }

            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        group.MapGet("/invites", async (AppDbContext db) =>
            (await db.Invites.AsNoTracking().OrderByDescending(i => i.CreatedAt).ToListAsync())
                .Select(i => new AdminInvite(i.Id, i.Note, i.CreatedAt, i.ExpiresAt, i.UsedAt, i.UsedBy))
                .ToList());

        group.MapPost("/invites", async (CreateInviteRequest request, HttpContext context, InviteService invites) =>
        {
            if (request.Note is { Length: > 200 })
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["note"] = ["Keep the note under 200 characters."] });
            }

            var (invite, code) = await invites.CreateAsync(context.User.RequireUserId(), request.Note, request.DaysValid ?? 7);
            var url = $"{context.Request.Scheme}://{context.Request.Host}/invite/{code}";
            return Results.Ok(new CreatedInvite(invite.Id, code, url, invite.ExpiresAt));
        });

        group.MapDelete("/invites/{id:guid}", async (Guid id, AppDbContext db) =>
        {
            var deleted = await db.Invites.Where(i => i.Id == id && i.UsedAt == null).ExecuteDeleteAsync();
            return deleted == 1 ? Results.NoContent() : Results.NotFound();
        });
    }
}

public sealed record AdminSettings(RegistrationMode RegistrationMode);

public sealed record AdminUser(
    Guid Id,
    string DisplayName,
    string? Email,
    bool IsAdmin,
    bool IsDisabled,
    DateTimeOffset CreatedAt,
    DateTimeOffset LastSeenAt,
    IReadOnlyList<string> Providers,
    int OwnedCollections);

public sealed record AdminUserUpdate(bool? IsAdmin, bool? IsDisabled);

public sealed record AdminInvite(Guid Id, string? Note, DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt, DateTimeOffset? UsedAt, Guid? UsedBy);

public sealed record CreateInviteRequest(string? Note, int? DaysValid);

public sealed record CreatedInvite(Guid Id, string Code, string Url, DateTimeOffset ExpiresAt);
