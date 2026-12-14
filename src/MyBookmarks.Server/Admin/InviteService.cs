using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Admin;

/// <summary>Creates and redeems one-time invites. Only a SHA-256 hash of each code is stored.</summary>
public sealed class InviteService(AppDbContext db, TimeProvider time)
{
    public const int MaxDaysValid = 30;

    public async Task<(Invite Invite, string Code)> CreateAsync(Guid createdBy, string? note, int daysValid, CancellationToken cancellationToken = default)
    {
        var code = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(24));
        var now = time.GetUtcNow();
        var invite = new Invite
        {
            Id = Guid.CreateVersion7(),
            CodeHash = Hash(code),
            Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
            CreatedBy = createdBy,
            CreatedAt = now,
            ExpiresAt = now.AddDays(Math.Clamp(daysValid, 1, MaxDaysValid)),
        };
        db.Invites.Add(invite);
        await db.SaveChangesAsync(cancellationToken);
        return (invite, code);
    }

    /// <summary>
    /// Marks the invite as used by <paramref name="userId"/>. Returns false if the code is
    /// unknown, expired or already used. Safe if two sign-ins race for the same code.
    /// </summary>
    public async Task<bool> TryRedeemAsync(string code, Guid userId, CancellationToken cancellationToken = default)
    {
        var hash = Hash(code);
        var now = time.GetUtcNow();
        var invite = await db.Invites.AsNoTracking().FirstOrDefaultAsync(i => i.CodeHash == hash, cancellationToken);
        if (invite is null || invite.UsedAt is not null || invite.ExpiresAt <= now)
        {
            return false;
        }

        var updated = await db.Invites
            .Where(i => i.Id == invite.Id && i.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.UsedAt, now).SetProperty(i => i.UsedBy, userId), cancellationToken);
        return updated == 1;
    }

    /// <summary>True if the code exists, isn't expired and hasn't been used. Doesn't redeem it.</summary>
    public async Task<bool> IsValidAsync(string code, CancellationToken cancellationToken = default)
    {
        var hash = Hash(code);
        var now = time.GetUtcNow();
        var invite = await db.Invites.AsNoTracking().FirstOrDefaultAsync(i => i.CodeHash == hash, cancellationToken);
        return invite is not null && invite.UsedAt is null && invite.ExpiresAt > now;
    }

    private static byte[] Hash(string code) => SHA256.HashData(Encoding.UTF8.GetBytes(code));
}
