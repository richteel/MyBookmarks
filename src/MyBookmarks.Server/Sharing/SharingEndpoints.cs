using Microsoft.EntityFrameworkCore;
using MyBookmarks.Server.Auth;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Sharing;

public sealed record LookupRequest(string Email);

public sealed record ShareRecipient(Guid UserId, string DisplayName, byte[] PublicKey);

public sealed record MemberInfo(Guid UserId, string DisplayName, string? Email, CollectionRole Role, DateTimeOffset AddedAt);

public sealed record PutMemberRequest(CollectionRole Role, byte[] WrappedKey);

public sealed record ChangeRoleRequest(CollectionRole Role);

/// <summary>
/// Sharing a tab. The browser encrypts the tab's key for the other account's public key; the server
/// only stores it. Only the owner can add, change or remove people; anyone can leave.
/// </summary>
public static class SharingEndpoints
{
    private const int MaxWrappedKeyBytes = 4 * 1024;

    public static void MapSharingEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/sharing")
            .RequireAuthorization(AuthSetup.ActiveUserPolicy)
            .RequireRateLimiting(RateLimits.Api);

        // Finds an account to share with. Only accounts that have set up encryption can receive a share.
        api.MapPost("/lookup", async (LookupRequest request, HttpContext context, AppDbContext db, CancellationToken ct) =>
        {
            var me = context.User.RequireUserId();
            var email = request.Email?.Trim() ?? "";
            if (email.Length is 0 or > 320)
            {
                return Results.Problem("Enter an email address.", statusCode: StatusCodes.Status400BadRequest);
            }

            var userIds = await db.Users.AsNoTracking()
                .Where(u => !u.IsDisabled && u.Email != null && EF.Functions.Collate(u.Email, "NOCASE") == email)
                .Select(u => u.Id)
                .Union(db.UserLogins.AsNoTracking().Where(l => l.Email != null && EF.Functions.Collate(l.Email, "NOCASE") == email).Select(l => l.UserId))
                .ToListAsync(ct);
            var match = await db.Users.AsNoTracking()
                .Where(u => userIds.Contains(u.Id) && !u.IsDisabled && u.Id != me)
                .Join(db.AccountKeys, u => u.Id, k => k.UserId, (u, k) => new ShareRecipient(u.Id, u.DisplayName, k.PublicKey))
                .FirstOrDefaultAsync(ct);
            return match is null
                ? Results.Problem("No account with that email has set up MyBookmarks yet. They need to sign in and choose a passphrase first.", statusCode: StatusCodes.Status404NotFound)
                : Results.Ok(match);
        });

        api.MapGet("/{collectionId:guid}/members", async (Guid collectionId, HttpContext context, AppDbContext db, CancellationToken ct) =>
        {
            var me = context.User.RequireUserId();
            if (!await db.CollectionMembers.AnyAsync(m => m.CollectionId == collectionId && m.UserId == me, ct))
            {
                return Results.NotFound();
            }

            var members = await db.CollectionMembers.AsNoTracking()
                .Where(m => m.CollectionId == collectionId)
                .Join(db.Users, m => m.UserId, u => u.Id, (m, u) => new MemberInfo(u.Id, u.DisplayName, u.Email, m.Role, m.AddedAt))
                .ToListAsync(ct);
            return Results.Ok(members.OrderByDescending(m => m.Role).ThenBy(m => m.DisplayName, StringComparer.CurrentCultureIgnoreCase));
        });

        api.MapPut("/{collectionId:guid}/members/{userId:guid}", async (Guid collectionId, Guid userId, PutMemberRequest request, HttpContext context, AppDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            var me = context.User.RequireUserId();
            if (!await IsOwnerAsync(db, collectionId, me, ct))
            {
                return Results.Problem("Only the owner can share this tab.", statusCode: StatusCodes.Status403Forbidden);
            }

            if (userId == me || request.Role is not (CollectionRole.Viewer or CollectionRole.Editor))
            {
                return Results.Problem("Choose View or Edit for someone else.", statusCode: StatusCodes.Status400BadRequest);
            }

            if (request.WrappedKey is not { Length: > 0 and <= MaxWrappedKeyBytes })
            {
                return Results.Problem("The shared key is missing or too large.", statusCode: StatusCodes.Status400BadRequest);
            }

            if (!await db.Users.AnyAsync(u => u.Id == userId && !u.IsDisabled, ct))
            {
                return Results.NotFound();
            }

            var member = await db.CollectionMembers.FirstOrDefaultAsync(m => m.CollectionId == collectionId && m.UserId == userId, ct);
            if (member is null)
            {
                db.CollectionMembers.Add(new CollectionMember { CollectionId = collectionId, UserId = userId, Role = request.Role, WrappedKey = request.WrappedKey, AddedAt = time.GetUtcNow() });
            }
            else
            {
                member.Role = request.Role;
                member.WrappedKey = request.WrappedKey;
            }

            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        // Changes View/Edit for someone the tab is already shared with (their key stays the same).
        api.MapPatch("/{collectionId:guid}/members/{userId:guid}", async (Guid collectionId, Guid userId, ChangeRoleRequest request, HttpContext context, AppDbContext db, CancellationToken ct) =>
        {
            var me = context.User.RequireUserId();
            if (!await IsOwnerAsync(db, collectionId, me, ct))
            {
                return Results.Problem("Only the owner can change who can edit.", statusCode: StatusCodes.Status403Forbidden);
            }

            if (userId == me || request.Role is not (CollectionRole.Viewer or CollectionRole.Editor))
            {
                return Results.Problem("Choose View or Edit for someone else.", statusCode: StatusCodes.Status400BadRequest);
            }

            var member = await db.CollectionMembers.FirstOrDefaultAsync(m => m.CollectionId == collectionId && m.UserId == userId, ct);
            if (member is null)
            {
                return Results.NotFound();
            }

            member.Role = request.Role;
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        api.MapDelete("/{collectionId:guid}/members/{userId:guid}", async (Guid collectionId, Guid userId, HttpContext context, AppDbContext db, CancellationToken ct) =>
        {
            var me = context.User.RequireUserId();
            var member = await db.CollectionMembers.FirstOrDefaultAsync(m => m.CollectionId == collectionId && m.UserId == userId, ct);
            if (member is null)
            {
                return Results.NotFound();
            }

            if (member.Role == CollectionRole.Owner)
            {
                return Results.Problem("The owner can't be removed. Delete the tab instead.", statusCode: StatusCodes.Status400BadRequest);
            }

            // The owner removes people; anyone can leave.
            if (userId != me && !await IsOwnerAsync(db, collectionId, me, ct))
            {
                return Results.Problem("Only the owner can remove people.", statusCode: StatusCodes.Status403Forbidden);
            }

            db.CollectionMembers.Remove(member);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
    }

    private static Task<bool> IsOwnerAsync(AppDbContext db, Guid collectionId, Guid userId, CancellationToken ct) =>
        db.CollectionMembers.AnyAsync(m => m.CollectionId == collectionId && m.UserId == userId && m.Role == CollectionRole.Owner, ct);
}
