using System.Net;
using System.Net.Http.Json;
using MyBookmarks.Server.Data;
using MyBookmarks.Server.Sharing;
using MyBookmarks.Server.Sync;

namespace MyBookmarks.Server.Tests;

public sealed class SharingTests
{
    private static Uri U(string path) => new(path, UriKind.Relative);

    private static byte[] Bytes(string text) => System.Text.Encoding.UTF8.GetBytes(text);

    private static async Task PutKeysAsync(HttpClient browser) =>
        (await browser.PutAsJsonAsync(U("/api/keys"), new PutAccountKeysRequest(Bytes("bundle"), Bytes("public-key"), 0))).EnsureSuccessStatusCode();

    [Fact]
    public async Task OwnerSharesViewThenEditThenRemoves()
    {
        using var app = new TestApp();
        using var owner = await app.AdminAsync();
        using var friend = await app.UserAsync("friend@example.com");
        await PutKeysAsync(owner);

        var collection = Guid.CreateVersion7();
        (await owner.PostAsJsonAsync(U("/api/collections"), new CreateCollectionRequest(collection, Bytes("owner-key")))).EnsureSuccessStatusCode();

        // Someone without keys can't receive a share yet.
        var missing = await owner.PostAsJsonAsync(U("/api/sharing/lookup"), new LookupRequest("FRIEND@example.com"));
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);

        await PutKeysAsync(friend);
        var recipient = await TestApp.ReadAsync<ShareRecipient>(await owner.PostAsJsonAsync(U("/api/sharing/lookup"), new LookupRequest("FRIEND@example.com")));
        Assert.Equal(Bytes("public-key"), recipient.PublicKey);

        (await owner.PutAsJsonAsync(U($"/api/sharing/{collection}/members/{recipient.UserId}"), new PutMemberRequest(CollectionRole.Viewer, Bytes("friend-key")), TestApp.Json)).EnsureSuccessStatusCode();

        var pulled = await TestApp.ReadAsync<PullResponse>(await friend.PostAsJsonAsync(U("/api/sync/pull"), new PullRequest(null)));
        var shared = Assert.Single(pulled.Collections);
        Assert.Equal(CollectionRole.Viewer, shared.Role);
        Assert.Equal(Bytes("friend-key"), shared.WrappedKey);

        var change = new PushRequest(collection, [new RecordChange(Guid.CreateVersion7(), "placement", 0, false, Bytes("x"))]);
        Assert.Equal(HttpStatusCode.Forbidden, (await friend.PostAsJsonAsync(U("/api/sync/push"), change, TestApp.Json)).StatusCode);

        // A viewer can't share onward.
        Assert.Equal(HttpStatusCode.Forbidden, (await friend.PutAsJsonAsync(U($"/api/sharing/{collection}/members/{recipient.UserId}"), new PutMemberRequest(CollectionRole.Editor, Bytes("k")), TestApp.Json)).StatusCode);

        // A viewer can't change roles either; the owner can, without resending the key.
        Assert.Equal(HttpStatusCode.Forbidden, (await friend.PatchAsJsonAsync(U($"/api/sharing/{collection}/members/{recipient.UserId}"), new ChangeRoleRequest(CollectionRole.Editor), TestApp.Json)).StatusCode);
        (await owner.PatchAsJsonAsync(U($"/api/sharing/{collection}/members/{recipient.UserId}"), new ChangeRoleRequest(CollectionRole.Editor), TestApp.Json)).EnsureSuccessStatusCode();
        (await friend.PostAsJsonAsync(U("/api/sync/push"), change, TestApp.Json)).EnsureSuccessStatusCode();

        var members = await TestApp.ReadAsync<List<MemberInfo>>(await friend.GetAsync(U($"/api/sharing/{collection}/members")));
        Assert.Equal(2, members.Count);

        // Nobody can remove the owner.
        var ownerId = members.Single(m => m.Role == CollectionRole.Owner).UserId;
        Assert.Equal(HttpStatusCode.BadRequest, (await friend.DeleteAsync(U($"/api/sharing/{collection}/members/{ownerId}"))).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(U($"/api/sharing/{collection}/members/{recipient.UserId}"))).StatusCode);
        var after = await TestApp.ReadAsync<PullResponse>(await friend.PostAsJsonAsync(U("/api/sync/pull"), new PullRequest(null)));
        Assert.Empty(after.Collections);
    }

    [Fact]
    public async Task MembersCanLeave()
    {
        using var app = new TestApp();
        using var owner = await app.AdminAsync();
        using var friend = await app.UserAsync("friend@example.com");
        await PutKeysAsync(owner);
        await PutKeysAsync(friend);
        var collection = Guid.CreateVersion7();
        (await owner.PostAsJsonAsync(U("/api/collections"), new CreateCollectionRequest(collection, Bytes("owner-key")))).EnsureSuccessStatusCode();
        var recipient = await TestApp.ReadAsync<ShareRecipient>(await owner.PostAsJsonAsync(U("/api/sharing/lookup"), new LookupRequest("friend@example.com")));
        (await owner.PutAsJsonAsync(U($"/api/sharing/{collection}/members/{recipient.UserId}"), new PutMemberRequest(CollectionRole.Editor, Bytes("k")), TestApp.Json)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NoContent, (await friend.DeleteAsync(U($"/api/sharing/{collection}/members/{recipient.UserId}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await friend.GetAsync(U($"/api/sharing/{collection}/members"))).StatusCode);
    }
}
