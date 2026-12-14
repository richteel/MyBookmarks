namespace MyBookmarks.Server.Data;

/// <summary>An account. One person may have several (personal, family member, club role).</summary>
public sealed class User
{
    public Guid Id { get; set; }
    public required string DisplayName { get; set; }
    public string? Email { get; set; }
    public bool IsAdmin { get; set; }
    public bool IsDisabled { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }

    public List<UserLogin> Logins { get; set; } = [];
}

/// <summary>A sign-in identity (Google, GitHub, …) linked to an account.</summary>
public sealed class UserLogin
{
    public required string Provider { get; set; }
    public required string ProviderKey { get; set; }
    public Guid UserId { get; set; }
    public string? Email { get; set; }
    public DateTimeOffset AddedAt { get; set; }

    public User? User { get; set; }
}

/// <summary>
/// The account's key material, produced and encrypted in the browser. The server stores it
/// as an opaque blob and can't read it. The public key is stored separately for sharing.
/// </summary>
public sealed class AccountKeys
{
    public Guid UserId { get; set; }
    public required byte[] KeyBundle { get; set; }
    public required byte[] PublicKey { get; set; }
    public long Version { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>A unit of encryption and sharing. Each tab is one collection.</summary>
[System.Diagnostics.CodeAnalysis.SuppressMessage("Naming", "CA1711", Justification = "\"Collection\" is the domain term used throughout the design.")]
public sealed class Collection
{
    public Guid Id { get; set; }
    public Guid OwnerId { get; set; }

    /// <summary>The sequence number of the latest change. Increases by one per change.</summary>
    public long LastSeq { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public List<CollectionMember> Members { get; set; } = [];
}

public enum CollectionRole
{
    Viewer = 0,
    Editor = 1,
    Owner = 2,
}

/// <summary>An account's access to a collection, with the collection key wrapped for that account.</summary>
public sealed class CollectionMember
{
    public Guid CollectionId { get; set; }
    public Guid UserId { get; set; }
    public CollectionRole Role { get; set; }
    public required byte[] WrappedKey { get; set; }
    public DateTimeOffset AddedAt { get; set; }

    public Collection? Collection { get; set; }
}

/// <summary>An encrypted record (tab, folder, link, placement, tag). Only the envelope is readable.</summary>
public sealed class SyncRecord
{
    public Guid CollectionId { get; set; }
    public Guid Id { get; set; }
    public required string Type { get; set; }
    public long Version { get; set; }
    public long Seq { get; set; }
    public bool Deleted { get; set; }
    public required byte[] Data { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Guid UpdatedBy { get; set; }
}

/// <summary>A one-time invite. Only a hash of the code is stored.</summary>
public sealed class Invite
{
    public Guid Id { get; set; }
    public required byte[] CodeHash { get; set; }
    public string? Note { get; set; }
    public Guid CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }
    public Guid? UsedBy { get; set; }
}

/// <summary>A server setting an admin can change at run time.</summary>
public sealed class AppSetting
{
    public required string Key { get; set; }
    public required string Value { get; set; }
}
