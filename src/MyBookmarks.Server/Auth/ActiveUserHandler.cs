using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Auth;

/// <summary>Requires a signed-in account that still exists and isn't disabled (and, optionally, is an admin).</summary>
public sealed class ActiveUserRequirement(bool requireAdmin) : IAuthorizationRequirement
{
    public bool RequireAdmin { get; } = requireAdmin;
}

/// <summary>
/// Checks the account against the database on every request, so disabling an account or
/// removing an admin takes effect immediately rather than when the cookie expires.
/// </summary>
public sealed class ActiveUserHandler(AppDbContext db) : AuthorizationHandler<ActiveUserRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, ActiveUserRequirement requirement)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(requirement);

        var userId = context.User.GetUserId();
        if (userId is null)
        {
            return;
        }

        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.IsAdmin, u.IsDisabled })
            .FirstOrDefaultAsync();

        if (user is null || user.IsDisabled)
        {
            return;
        }

        if (requirement.RequireAdmin && !user.IsAdmin)
        {
            return;
        }

        context.Succeed(requirement);
    }
}
