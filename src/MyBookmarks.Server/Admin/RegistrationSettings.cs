using Microsoft.EntityFrameworkCore;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Admin;

public enum RegistrationMode
{
    /// <summary>No new accounts, not even with an invite.</summary>
    Closed,

    /// <summary>New accounts need a one-time invite from an admin.</summary>
    InviteOnly,

    /// <summary>Anyone who signs in gets an account.</summary>
    Open,
}

/// <summary>Reads and changes the registration mode, stored in the database so admins can change it.</summary>
public sealed class RegistrationSettings(AppDbContext db, IConfiguration configuration)
{
    private const string Key = "RegistrationMode";

    public async Task<RegistrationMode> GetModeAsync(CancellationToken cancellationToken = default)
    {
        var stored = await db.AppSettings.AsNoTracking()
            .Where(s => s.Key == Key)
            .Select(s => s.Value)
            .FirstOrDefaultAsync(cancellationToken);

        if (Enum.TryParse<RegistrationMode>(stored, out var mode))
        {
            return mode;
        }

        return Enum.TryParse<RegistrationMode>(configuration["Registration:DefaultMode"], out var configured)
            ? configured
            : RegistrationMode.InviteOnly;
    }

    public async Task SetModeAsync(RegistrationMode mode, CancellationToken cancellationToken = default)
    {
        var setting = await db.AppSettings.FindAsync([Key], cancellationToken);
        if (setting is null)
        {
            db.AppSettings.Add(new AppSetting { Key = Key, Value = mode.ToString() });
        }
        else
        {
            setting.Value = mode.ToString();
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
