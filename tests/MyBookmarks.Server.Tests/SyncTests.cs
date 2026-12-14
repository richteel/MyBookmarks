using System.Net;
using System.Net.Http.Json;
using MyBookmarks.Server.Auth;
using MyBookmarks.Server.Data;
using MyBookmarks.Server.Sync;

namespace MyBookmarks.Server.Tests;

public sealed class SyncTests
{
    private static Uri U(string path) => new(path, UriKind.Relative);

    private static byte[] Bytes(string text) => System.Text.Encoding.UTF8.GetBytes(text);

    private static async Task<Guid> CreateCollectionAsync(HttpClient browser)
    {
        var id = Guid.CreateVersion7();
        var created = await TestApp.ReadAsync<CollectionInfo>(
            await browser.PostAsJsonAsync(U("/api/collections"), new CreateCollectionRequest(id, Bytes("wrapped-key"))));
        Assert.Equal(id, created.Id);
        Assert.Equal(CollectionRole.Owner, created.Role);
        return id;
    }

    private static Task<HttpResponseMessage> PushAsync(HttpClient browser, Guid collectionId, params RecordChange[] records) =>
        browser.PostAsJsonAsync(U("/api/sync/push"), new PushRequest(collectionId, records), TestApp.Json);

    private static async Task<PullResponse> PullAsync(HttpClient browser, Dictionary<Guid, long>? cursors = null) =>
        await TestApp.ReadAsync<PullResponse>(await browser.PostAsJsonAsync(U("/api/sync/pull"), new PullRequest(cursors)));

    [Fact]
    public async Task PushedRecordsComeBackOnPullWithACursor()
    {
        using var app = new TestApp();
        using var browser = await app.AdminAsync();
        var collection = await CreateCollectionAsync(browser);
        var a = Guid.CreateVersion7();
        var b = Guid.CreateVersion7();

        var push = await TestApp.ReadAsync<PushResponse>(await PushAsync(browser, collection,
            new RecordChange(a, "folder", 0, false, Bytes("cipher-a")),
            new RecordChange(b, "placement", 0, false, Bytes("cipher-b"))));

        Assert.All(push.Results, r => Assert.Equal(PushStatus.Accepted, r.Status));
        Assert.Equal(2, push.LastSeq);

        var pull = await PullAsync(browser);
        var changes = Assert.Single(pull.Changes);
        Assert.Equal(2, changes.Cursor);
        Assert.Equal([a, b], changes.Records.Select(r => r.Id));
        Assert.Equal("cipher-a", System.Text.Encoding.UTF8.GetString(changes.Records[0].Data));

        // Nothing new since the cursor.
        var again = await PullAsync(browser, new() { [collection] = changes.Cursor });
        Assert.Empty(again.Changes);
        Assert.Single(again.Collections);
    }

    [Fact]
    public async Task AStaleBaseVersionIsAConflictThatReturnsTheServerCopy()
    {
        using var app = new TestApp();
        using var browser = await app.AdminAsync();
        var collection = await CreateCollectionAsync(browser);
        var id = Guid.CreateVersion7();

        await PushAsync(browser, collection, new RecordChange(id, "link", 0, false, Bytes("v1")));
        var second = await TestApp.ReadAsync<PushResponse>(await PushAsync(browser, collection, new RecordChange(id, "link", 1, false, Bytes("v2"))));
        Assert.Equal(2, second.Results[0].Version);

        // Another device still thinks the record is at version 1.
        var stale = await TestApp.ReadAsync<PushResponse>(await PushAsync(browser, collection, new RecordChange(id, "link", 1, false, Bytes("other"))));

        var result = Assert.Single(stale.Results);
        Assert.Equal(PushStatus.Conflict, result.Status);
        Assert.Equal("v2", System.Text.Encoding.UTF8.GetString(result.Current!.Data));
    }

    [Fact]
    public async Task DeletesAreKeptAsTombstonesSoOtherDevicesLearnAboutThem()
    {
        using var app = new TestApp();
        using var browser = await app.AdminAsync();
        var collection = await CreateCollectionAsync(browser);
        var id = Guid.CreateVersion7();

        await PushAsync(browser, collection, new RecordChange(id, "link", 0, false, Bytes("v1")));
        await PushAsync(browser, collection, new RecordChange(id, "link", 1, true, []));

        var record = Assert.Single(Assert.Single((await PullAsync(browser)).Changes).Records);
        Assert.True(record.Deleted);
        Assert.Equal(2, record.Seq);
    }

    [Fact]
    public async Task OtherAccountsCannotSeeOrChangeACollection()
    {
        using var app = new TestApp();
        using var owner = await app.AdminAsync();
        var collection = await CreateCollectionAsync(owner);
        await PushAsync(owner, collection, new RecordChange(Guid.CreateVersion7(), "link", 0, false, Bytes("secret")));

        using var other = await app.UserAsync("other@example.com");

        Assert.Empty((await PullAsync(other, new() { [collection] = 0 })).Changes);
        Assert.Equal(HttpStatusCode.NotFound, (await PushAsync(other, collection, new RecordChange(Guid.CreateVersion7(), "link", 0, false, Bytes("x")))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync(U($"/api/collections/{collection}"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await other.PostAsJsonAsync(U("/api/collections"), new CreateCollectionRequest(collection, Bytes("k")))).StatusCode);
    }

    [Fact]
    public async Task ViewersCanPullButNotPush()
    {
        using var app = new TestApp();
        using var owner = await app.AdminAsync();
        var collection = await CreateCollectionAsync(owner);
        await PushAsync(owner, collection, new RecordChange(Guid.CreateVersion7(), "link", 0, false, Bytes("shared")));

        using var viewer = await app.UserAsync("viewer@example.com");
        var viewerId = (await TestApp.ReadAsync<MeResponse>(await viewer.GetAsync(U("/api/me")))).Id;
        app.WithDb(db => db.CollectionMembers.Add(new CollectionMember
        {
            CollectionId = collection,
            UserId = viewerId,
            Role = CollectionRole.Viewer,
            WrappedKey = Bytes("key-for-viewer"),
            AddedAt = DateTimeOffset.UtcNow,
        }));

        Assert.Single(Assert.Single((await PullAsync(viewer)).Changes).Records);
        Assert.Equal(HttpStatusCode.Forbidden, (await PushAsync(viewer, collection, new RecordChange(Guid.CreateVersion7(), "link", 0, false, Bytes("x")))).StatusCode);
    }

    [Fact]
    public async Task InvalidRecordsAreRejected()
    {
        using var app = new TestApp();
        using var browser = await app.AdminAsync();
        var collection = await CreateCollectionAsync(browser);

        var badType = await PushAsync(browser, collection, new RecordChange(Guid.CreateVersion7(), "Bad Type!", 0, false, Bytes("x")));
        var tooBig = await PushAsync(browser, collection, new RecordChange(Guid.CreateVersion7(), "link", 0, false, new byte[600 * 1024]));
        var id = Guid.CreateVersion7();
        var duplicate = await PushAsync(browser, collection,
            new RecordChange(id, "link", 0, false, Bytes("a")),
            new RecordChange(id, "link", 0, false, Bytes("b")));

        Assert.Equal(HttpStatusCode.BadRequest, badType.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, tooBig.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
    }

    [Fact]
    public async Task PullIsPagedWhenThereAreManyChanges()
    {
        using var app = new TestApp();
        using var browser = await app.AdminAsync();
        var collection = await CreateCollectionAsync(browser);
        var records = Enumerable.Range(0, 500).Select(_ => new RecordChange(Guid.CreateVersion7(), "link", 0, false, Bytes("x"))).ToArray();
        (await PushAsync(browser, collection, records)).EnsureSuccessStatusCode();
        (await PushAsync(browser, collection, records.Select(r => r with { Id = Guid.CreateVersion7() }).ToArray())).EnsureSuccessStatusCode();
        (await PushAsync(browser, collection, records.Select(r => r with { Id = Guid.CreateVersion7() }).ToArray())).EnsureSuccessStatusCode();

        var first = Assert.Single((await PullAsync(browser)).Changes);
        Assert.True(first.HasMore);
        Assert.Equal(1000, first.Records.Count);

        var second = Assert.Single((await PullAsync(browser, new() { [collection] = first.Cursor })).Changes);
        Assert.False(second.HasMore);
        Assert.Equal(500, second.Records.Count);
        Assert.Equal(1500, second.Cursor);
    }

    [Fact]
    public async Task AccountKeysUseVersionsToPreventLostUpdates()
    {
        using var app = new TestApp();
        using var browser = await app.AdminAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync(U("/api/keys"))).StatusCode);

        var created = await TestApp.ReadAsync<AccountKeysResponse>(
            await browser.PutAsJsonAsync(U("/api/keys"), new PutAccountKeysRequest(Bytes("bundle-1"), Bytes("public"), 0)));
        Assert.Equal(1, created.Version);

        var stale = await browser.PutAsJsonAsync(U("/api/keys"), new PutAccountKeysRequest(Bytes("bundle-x"), Bytes("public"), 0));
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);

        var updated = await TestApp.ReadAsync<AccountKeysResponse>(
            await browser.PutAsJsonAsync(U("/api/keys"), new PutAccountKeysRequest(Bytes("bundle-2"), Bytes("public"), 1)));
        Assert.Equal(2, updated.Version);

        var me = await TestApp.ReadAsync<MeResponse>(await browser.GetAsync(U("/api/me")));
        Assert.True(me.HasKeys);
    }

    [Fact]
    public async Task OnlyTheOwnerCanDeleteACollection()
    {
        using var app = new TestApp();
        using var owner = await app.AdminAsync();
        var collection = await CreateCollectionAsync(owner);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(U($"/api/collections/{collection}"))).StatusCode);
        Assert.Empty((await PullAsync(owner)).Collections);
    }
}
