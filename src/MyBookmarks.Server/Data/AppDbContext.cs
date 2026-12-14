using Microsoft.EntityFrameworkCore;

namespace MyBookmarks.Server.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<UserLogin> UserLogins => Set<UserLogin>();
    public DbSet<AccountKeys> AccountKeys => Set<AccountKeys>();
    public DbSet<Collection> Collections => Set<Collection>();
    public DbSet<CollectionMember> CollectionMembers => Set<CollectionMember>();
    public DbSet<SyncRecord> SyncRecords => Set<SyncRecord>();
    public DbSet<Invite> Invites => Set<Invite>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);

        modelBuilder.Entity<User>(e =>
        {
            e.Property(u => u.DisplayName).HasMaxLength(200);
            e.Property(u => u.Email).HasMaxLength(320);
        });

        modelBuilder.Entity<UserLogin>(e =>
        {
            e.HasKey(l => new { l.Provider, l.ProviderKey });
            e.Property(l => l.Provider).HasMaxLength(64);
            e.Property(l => l.ProviderKey).HasMaxLength(256);
            e.Property(l => l.Email).HasMaxLength(320);
            e.HasOne(l => l.User).WithMany(u => u.Logins).HasForeignKey(l => l.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(l => l.UserId);
        });

        modelBuilder.Entity<AccountKeys>(e =>
        {
            e.HasKey(k => k.UserId);
            e.HasOne<User>().WithOne().HasForeignKey<AccountKeys>(k => k.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Collection>(e =>
        {
            e.HasOne<User>().WithMany().HasForeignKey(c => c.OwnerId).OnDelete(DeleteBehavior.Cascade);
            e.Property(c => c.LastSeq).IsConcurrencyToken();
        });

        modelBuilder.Entity<CollectionMember>(e =>
        {
            e.HasKey(m => new { m.CollectionId, m.UserId });
            e.HasOne(m => m.Collection).WithMany(c => c.Members).HasForeignKey(m => m.CollectionId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(m => m.UserId);
        });

        modelBuilder.Entity<SyncRecord>(e =>
        {
            e.HasKey(r => new { r.CollectionId, r.Id });
            e.Property(r => r.Type).HasMaxLength(32);
            e.HasOne<Collection>().WithMany().HasForeignKey(r => r.CollectionId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(r => new { r.CollectionId, r.Seq });
        });

        modelBuilder.Entity<Invite>(e =>
        {
            e.Property(i => i.Note).HasMaxLength(200);
            e.HasIndex(i => i.CodeHash).IsUnique();
        });

        modelBuilder.Entity<AppSetting>(e =>
        {
            e.HasKey(s => s.Key);
            e.Property(s => s.Key).HasMaxLength(64);
            e.Property(s => s.Value).HasMaxLength(1000);
        });

        // SQLite can't order or compare DateTimeOffset values natively; store them as UTC ticks.
        foreach (var entity in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entity.GetProperties())
            {
                if (property.ClrType == typeof(DateTimeOffset))
                {
                    property.SetValueConverter(new Microsoft.EntityFrameworkCore.Storage.ValueConversion.DateTimeOffsetToBinaryConverter());
                }
                else if (property.ClrType == typeof(DateTimeOffset?))
                {
                    property.SetValueConverter(new Microsoft.EntityFrameworkCore.Storage.ValueConversion.DateTimeOffsetToBinaryConverter());
                }
            }
        }
    }
}
