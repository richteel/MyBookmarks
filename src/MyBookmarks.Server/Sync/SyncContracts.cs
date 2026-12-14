using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Sync;

/// <summary>A collection the account can see, with its collection key wrapped for this account.</summary>
public sealed record CollectionInfo(Guid Id, Guid OwnerId, CollectionRole Role, byte[] WrappedKey, long LastSeq);

public sealed record CreateCollectionRequest(Guid Id, byte[] WrappedKey);

/// <summary>An encrypted record as it travels between browser and server.</summary>
public sealed record RecordEnvelope(Guid Id, string Type, long Version, long Seq, bool Deleted, byte[] Data, DateTimeOffset UpdatedAt);

/// <summary>
/// A change the browser wants to save. <see cref="BaseVersion"/> is the version the change was
/// made from: 0 for a new record. If the server has moved on, the change is a conflict.
/// </summary>
public sealed record RecordChange(Guid Id, string Type, long BaseVersion, bool Deleted, byte[] Data);

public sealed record PushRequest(Guid CollectionId, IReadOnlyList<RecordChange> Records);

public enum PushStatus
{
    Accepted,
    Conflict,
}

/// <summary>
/// The answer for one pushed record. Accepted: the new version and sequence number.
/// Conflict: <see cref="Current"/> holds the server's copy so the browser can merge.
/// </summary>
public sealed record PushResult(Guid Id, PushStatus Status, long Version, long Seq, RecordEnvelope? Current);

public sealed record PushResponse(long LastSeq, IReadOnlyList<PushResult> Results);

/// <summary>The browser's position in each collection: the last sequence number it has.</summary>
public sealed record PullRequest(IReadOnlyDictionary<Guid, long>? Cursors);

public sealed record CollectionChanges(Guid CollectionId, IReadOnlyList<RecordEnvelope> Records, long Cursor, bool HasMore);

public sealed record PullResponse(IReadOnlyList<CollectionInfo> Collections, IReadOnlyList<CollectionChanges> Changes);

public sealed record AccountKeysResponse(byte[] KeyBundle, byte[] PublicKey, long Version, DateTimeOffset UpdatedAt);

public sealed record PutAccountKeysRequest(byte[] KeyBundle, byte[] PublicKey, long BaseVersion);
