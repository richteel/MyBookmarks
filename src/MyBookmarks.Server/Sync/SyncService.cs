using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MyBookmarks.Server.Data;

namespace MyBookmarks.Server.Sync;

public enum SyncError
{
    None,
    NotFound,
    Forbidden,
    Invalid,
    Conflict,
    LimitReached,
}

public sealed record SyncResult<T>(T? Value, SyncError Error, string? Message = null);

public static class SyncResult
{
    public static SyncResult<T> Ok<T>(T value) => new(value, SyncError.None);

    public static SyncResult<T> Fail<T>(SyncError error, string? message = null) => new(default, error, message);
}

/// <summary>
/// Stores and hands out encrypted records. It never decrypts anything: it only checks access,
/// versions and sizes, and numbers each change so browsers can ask for "everything since N".
/// </summary>
public sealed partial class SyncService(AppDbContext db, IOptions<SyncLimits> limits, TimeProvider time)
{
    private const int MaxAttempts = 3;
    private readonly SyncLimits _limits = limits.Value;

    [GeneratedRegex("^[a-z][a-z0-9_-]{0,31}$")]
    private static partial Regex RecordTypeRegex();

    public async Task<IReadOnlyList<CollectionInfo>> ListCollectionsAsync(Guid userId, CancellationToken cancellationToken = default) =>
        await db.CollectionMembers.AsNoTracking()
            .Where(m => m.UserId == userId)
            .OrderBy(m => m.AddedAt)
            .Select(m => new CollectionInfo(m.CollectionId, m.Collection!.OwnerId, m.Role, m.WrappedKey, m.Collection.LastSeq))
            .ToListAsync(cancellationToken);

    public async Task<SyncResult<CollectionInfo>> CreateCollectionAsync(Guid userId, CreateCollectionRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.Id == Guid.Empty || request.WrappedKey is not { Length: > 0 } || request.WrappedKey.Length > _limits.MaxWrappedKeyBytes)
        {
            return SyncResult.Fail<CollectionInfo>(SyncError.Invalid, "A collection needs an ID and a wrapped key.");
        }

        var existing = await db.Collections.AsNoTracking().FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);
        if (existing is not null)
        {
            // Creating the same collection twice (a retried request) is fine; someone else's ID is not.
            if (existing.OwnerId != userId)
            {
                return SyncResult.Fail<CollectionInfo>(SyncError.Conflict, "That collection ID is taken.");
            }

            var mine = await ListCollectionsAsync(userId, cancellationToken);
            return SyncResult.Ok(mine.First(c => c.Id == request.Id));
        }

        var owned = await db.CollectionMembers.CountAsync(m => m.UserId == userId && m.Role == CollectionRole.Owner, cancellationToken);
        if (owned >= _limits.MaxCollectionsPerUser)
        {
            return SyncResult.Fail<CollectionInfo>(SyncError.LimitReached, "You have reached the collection limit.");
        }

        var now = time.GetUtcNow();
        db.Collections.Add(new Collection
        {
            Id = request.Id,
            OwnerId = userId,
            CreatedAt = now,
            Members =
            [
                new CollectionMember { UserId = userId, Role = CollectionRole.Owner, WrappedKey = request.WrappedKey, AddedAt = now },
            ],
        });
        await db.SaveChangesAsync(cancellationToken);
        return SyncResult.Ok(new CollectionInfo(request.Id, userId, CollectionRole.Owner, request.WrappedKey, 0));
    }

    public async Task<SyncError> DeleteCollectionAsync(Guid userId, Guid collectionId, CancellationToken cancellationToken = default)
    {
        var collection = await db.Collections.FirstOrDefaultAsync(c => c.Id == collectionId, cancellationToken);
        if (collection is null || !await IsMemberAsync(userId, collectionId, cancellationToken))
        {
            return SyncError.NotFound;
        }

        if (collection.OwnerId != userId)
        {
            return SyncError.Forbidden;
        }

        db.Collections.Remove(collection);
        await db.SaveChangesAsync(cancellationToken);
        return SyncError.None;
    }

    public async Task<SyncResult<PushResponse>> PushAsync(Guid userId, PushRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var role = await db.CollectionMembers.AsNoTracking()
            .Where(m => m.CollectionId == request.CollectionId && m.UserId == userId)
            .Select(m => (CollectionRole?)m.Role)
            .FirstOrDefaultAsync(cancellationToken);
        if (role is null)
        {
            return SyncResult.Fail<PushResponse>(SyncError.NotFound);
        }

        if (role < CollectionRole.Editor)
        {
            return SyncResult.Fail<PushResponse>(SyncError.Forbidden, "You can view this collection but not change it.");
        }

        var problem = Validate(request.Records);
        if (problem is not null)
        {
            return SyncResult.Fail<PushResponse>(SyncError.Invalid, problem);
        }

        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return SyncResult.Ok(await ApplyPushAsync(userId, request, cancellationToken));
            }
            catch (DbUpdateException) when (attempt < MaxAttempts)
            {
                // Another push to the same collection won the race. Start over with fresh data.
                db.ChangeTracker.Clear();
            }
        }
    }

    private async Task<PushResponse> ApplyPushAsync(Guid userId, PushRequest request, CancellationToken cancellationToken)
    {
        var collection = await db.Collections.FirstAsync(c => c.Id == request.CollectionId, cancellationToken);
        var ids = request.Records.Select(r => r.Id).Distinct().ToList();
        var existing = await db.SyncRecords
            .Where(r => r.CollectionId == request.CollectionId && ids.Contains(r.Id))
            .ToDictionaryAsync(r => r.Id, cancellationToken);

        var now = time.GetUtcNow();
        var results = new List<PushResult>(request.Records.Count);

        foreach (var change in request.Records)
        {
            if (existing.TryGetValue(change.Id, out var current))
            {
                if (current.Version != change.BaseVersion || current.Type != change.Type)
                {
                    results.Add(new PushResult(change.Id, PushStatus.Conflict, current.Version, current.Seq, ToEnvelope(current)));
                    continue;
                }

                current.Version++;
                current.Seq = ++collection.LastSeq;
                current.Deleted = change.Deleted;
                current.Data = change.Data;
                current.UpdatedAt = now;
                current.UpdatedBy = userId;
                results.Add(new PushResult(change.Id, PushStatus.Accepted, current.Version, current.Seq, null));
            }
            else if (change.BaseVersion != 0)
            {
                // The browser thinks it is editing a record the server doesn't have.
                results.Add(new PushResult(change.Id, PushStatus.Conflict, 0, 0, null));
            }
            else
            {
                var record = new SyncRecord
                {
                    CollectionId = collection.Id,
                    Id = change.Id,
                    Type = change.Type,
                    Version = 1,
                    Seq = ++collection.LastSeq,
                    Deleted = change.Deleted,
                    Data = change.Data,
                    UpdatedAt = now,
                    UpdatedBy = userId,
                };
                db.SyncRecords.Add(record);
                existing[record.Id] = record;
                results.Add(new PushResult(change.Id, PushStatus.Accepted, record.Version, record.Seq, null));
            }
        }

        // LastSeq is a concurrency token, so a parallel push to this collection makes this throw and retry.
        await db.SaveChangesAsync(cancellationToken);
        return new PushResponse(collection.LastSeq, results);
    }

    public async Task<PullResponse> PullAsync(Guid userId, PullRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        var collections = await ListCollectionsAsync(userId, cancellationToken);
        var cursors = request.Cursors ?? new Dictionary<Guid, long>();
        var budget = _limits.MaxRecordsPerPull;
        var changes = new List<CollectionChanges>();

        foreach (var collection in collections)
        {
            var since = cursors.GetValueOrDefault(collection.Id);
            if (since >= collection.LastSeq)
            {
                continue;
            }

            if (budget <= 0)
            {
                changes.Add(new CollectionChanges(collection.Id, [], since, HasMore: true));
                continue;
            }

            var records = await db.SyncRecords.AsNoTracking()
                .Where(r => r.CollectionId == collection.Id && r.Seq > since)
                .OrderBy(r => r.Seq)
                .Take(budget + 1)
                .ToListAsync(cancellationToken);

            var hasMore = records.Count > budget;
            if (hasMore)
            {
                records.RemoveAt(records.Count - 1);
            }

            budget -= records.Count;
            var cursor = records.Count > 0 ? records[^1].Seq : since;
            changes.Add(new CollectionChanges(collection.Id, records.Select(ToEnvelope).ToList(), cursor, hasMore));
        }

        return new PullResponse(collections, changes);
    }

    public async Task<AccountKeysResponse?> GetAccountKeysAsync(Guid userId, CancellationToken cancellationToken = default) =>
        await db.AccountKeys.AsNoTracking()
            .Where(k => k.UserId == userId)
            .Select(k => new AccountKeysResponse(k.KeyBundle, k.PublicKey, k.Version, k.UpdatedAt))
            .FirstOrDefaultAsync(cancellationToken);

    public async Task<SyncResult<AccountKeysResponse>> PutAccountKeysAsync(Guid userId, PutAccountKeysRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.KeyBundle is not { Length: > 0 } || request.KeyBundle.Length > _limits.MaxKeyBundleBytes
            || request.PublicKey is not { Length: > 0 } || request.PublicKey.Length > _limits.MaxWrappedKeyBytes)
        {
            return SyncResult.Fail<AccountKeysResponse>(SyncError.Invalid, "The key bundle or public key is missing or too large.");
        }

        var now = time.GetUtcNow();
        var keys = await db.AccountKeys.FirstOrDefaultAsync(k => k.UserId == userId, cancellationToken);
        if (keys is null)
        {
            if (request.BaseVersion != 0)
            {
                return SyncResult.Fail<AccountKeysResponse>(SyncError.Conflict, "No keys are stored yet.");
            }

            keys = new AccountKeys { UserId = userId, KeyBundle = request.KeyBundle, PublicKey = request.PublicKey, Version = 1, UpdatedAt = now };
            db.AccountKeys.Add(keys);
        }
        else
        {
            if (keys.Version != request.BaseVersion)
            {
                return SyncResult.Fail<AccountKeysResponse>(SyncError.Conflict, "The keys were changed on another device. Reload and try again.");
            }

            keys.KeyBundle = request.KeyBundle;
            keys.PublicKey = request.PublicKey;
            keys.Version++;
            keys.UpdatedAt = now;
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return SyncResult.Fail<AccountKeysResponse>(SyncError.Conflict, "The keys were changed on another device. Reload and try again.");
        }

        return SyncResult.Ok(new AccountKeysResponse(keys.KeyBundle, keys.PublicKey, keys.Version, keys.UpdatedAt));
    }

    private string? Validate(IReadOnlyList<RecordChange>? records)
    {
        if (records is null || records.Count == 0)
        {
            return "Send at least one record.";
        }

        if (records.Count > _limits.MaxRecordsPerPush)
        {
            return $"Send at most {_limits.MaxRecordsPerPush} records at a time.";
        }

        if (records.Select(r => r.Id).Distinct().Count() != records.Count)
        {
            return "Each record may appear only once per push.";
        }

        foreach (var record in records)
        {
            if (record.Id == Guid.Empty)
            {
                return "Every record needs an ID.";
            }

            if (record.Type is null || !RecordTypeRegex().IsMatch(record.Type))
            {
                return $"Record {record.Id} has an invalid type.";
            }

            if (record.BaseVersion < 0)
            {
                return $"Record {record.Id} has an invalid base version.";
            }

            if (record.Data is null || record.Data.Length > _limits.MaxRecordBytes)
            {
                return $"Record {record.Id} is missing its data or is larger than {_limits.MaxRecordBytes} bytes.";
            }
        }

        return null;
    }

    private Task<bool> IsMemberAsync(Guid userId, Guid collectionId, CancellationToken cancellationToken) =>
        db.CollectionMembers.AnyAsync(m => m.CollectionId == collectionId && m.UserId == userId, cancellationToken);

    private static RecordEnvelope ToEnvelope(SyncRecord r) => new(r.Id, r.Type, r.Version, r.Seq, r.Deleted, r.Data, r.UpdatedAt);
}
