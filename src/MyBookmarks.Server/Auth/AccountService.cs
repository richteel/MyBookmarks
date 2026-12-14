using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MyBookmarks.Server.Admin;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Auth;

/// <summary>What a provider told us about the person signing in.</summary>
public sealed record ExternalLogin(string Provider, string ProviderKey, string? Email, string? Name);

public enum SignInOutcome
{
    SignedIn,
    Created,
    Linked,
    AlreadyLinked,
    Disabled,
    RegistrationClosed,
    InviteRequired,
    InviteInvalid,
    LoginInUse,
}

public sealed record SignInResult(SignInOutcome Outcome, Guid? UserId)
{
    public bool Succeeded => UserId is not null;
}

/// <summary>Turns a provider sign-in into an account: finds it, creates it, or links it to the current one.</summary>
public sealed class AccountService(
    AppDbContext db,
    RegistrationSettings registration,
    InviteService invites,
    IOptions<AuthOptions> authOptions,
    TimeProvider time)
{
    public async Task<SignInResult> SignInAsync(ExternalLogin login, Guid? linkToUserId, string? inviteCode, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(login);
        var now = time.GetUtcNow();

        var existing = await db.UserLogins
            .Include(l => l.User)
            .FirstOrDefaultAsync(l => l.Provider == login.Provider && l.ProviderKey == login.ProviderKey, cancellationToken);

        if (linkToUserId is { } linkTo)
        {
            if (existing is not null)
            {
                return existing.UserId == linkTo
                    ? new SignInResult(SignInOutcome.AlreadyLinked, linkTo)
                    : new SignInResult(SignInOutcome.LoginInUse, null);
            }

            var target = await db.Users.FindAsync([linkTo], cancellationToken);
            if (target is null || target.IsDisabled)
            {
                return new SignInResult(SignInOutcome.Disabled, null);
            }

            db.UserLogins.Add(new UserLogin
            {
                Provider = login.Provider,
                ProviderKey = login.ProviderKey,
                UserId = linkTo,
                Email = Trim(login.Email, 320),
                AddedAt = now,
            });
            await db.SaveChangesAsync(cancellationToken);
            return new SignInResult(SignInOutcome.Linked, linkTo);
        }

        if (existing?.User is { } user)
        {
            if (user.IsDisabled)
            {
                return new SignInResult(SignInOutcome.Disabled, null);
            }

            user.LastSeenAt = now;
            await db.SaveChangesAsync(cancellationToken);
            return new SignInResult(SignInOutcome.SignedIn, user.Id);
        }

        // A new account.
        var isBootstrapAdmin = IsBootstrapAdmin(login);
        var newUserId = Guid.CreateVersion7();

        if (!isBootstrapAdmin)
        {
            var mode = await registration.GetModeAsync(cancellationToken);
            switch (mode)
            {
                case RegistrationMode.Closed:
                    return new SignInResult(SignInOutcome.RegistrationClosed, null);
                case RegistrationMode.InviteOnly when string.IsNullOrWhiteSpace(inviteCode):
                    return new SignInResult(SignInOutcome.InviteRequired, null);
                case RegistrationMode.InviteOnly when !await invites.IsValidAsync(inviteCode!, cancellationToken):
                    return new SignInResult(SignInOutcome.InviteInvalid, null);
                default:
                    break;
            }
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        db.Users.Add(new User
        {
            Id = newUserId,
            DisplayName = Trim(login.Name, 200) ?? Trim(login.Email, 200) ?? "New user",
            Email = Trim(login.Email, 320),
            IsAdmin = isBootstrapAdmin,
            CreatedAt = now,
            LastSeenAt = now,
            Logins =
            [
                new UserLogin
                {
                    Provider = login.Provider,
                    ProviderKey = login.ProviderKey,
                    Email = Trim(login.Email, 320),
                    AddedAt = now,
                },
            ],
        });
        await db.SaveChangesAsync(cancellationToken);

        if (!isBootstrapAdmin
            && !string.IsNullOrWhiteSpace(inviteCode)
            && await registration.GetModeAsync(cancellationToken) == RegistrationMode.InviteOnly
            && !await invites.TryRedeemAsync(inviteCode, newUserId, cancellationToken))
        {
            // Someone else used the invite between the check and now.
            await transaction.RollbackAsync(cancellationToken);
            db.ChangeTracker.Clear();
            return new SignInResult(SignInOutcome.InviteInvalid, null);
        }

        await transaction.CommitAsync(cancellationToken);
        return new SignInResult(SignInOutcome.Created, newUserId);
    }

    private bool IsBootstrapAdmin(ExternalLogin login)
    {
        if (string.IsNullOrWhiteSpace(login.Email))
        {
            return false;
        }

        var entry = $"{login.Provider}:{login.Email.Trim()}";
        return authOptions.Value.BootstrapAdmins.Exists(a => string.Equals(a.Trim(), entry, StringComparison.OrdinalIgnoreCase));
    }

    private static string? Trim(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        value = value.Trim();
        return value.Length <= maxLength ? value : value[..maxLength];
    }
}
