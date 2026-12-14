using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using MyBookmarks.Server.Metadata;

namespace MyBookmarks.Server.Tests;

public sealed class MetadataTests
{
    [Theory]
    [InlineData("10.10.20.203", false)]
    [InlineData("192.168.1.1", false)]
    [InlineData("172.16.0.5", false)]
    [InlineData("127.0.0.1", false)]
    [InlineData("169.254.169.254", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("0.0.0.0", false)]
    [InlineData("224.0.0.1", false)]
    [InlineData("::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("fd00::1", false)]
    [InlineData("::ffff:192.168.1.1", false)]
    [InlineData("64:ff9b::a0a:a0a", false)]
    [InlineData("8.8.8.8", true)]
    [InlineData("1.1.1.1", true)]
    [InlineData("2606:4700:4700::1111", true)]
    public void OnlyPublicAddressesAreAllowed(string address, bool allowed) =>
        Assert.Equal(allowed, AddressGuard.IsPublic(IPAddress.Parse(address)));

    [Theory]
    [InlineData("http://example.com/", true)]
    [InlineData("https://example.com:8443/x", true)]
    [InlineData("https://example.com:22/", false)]
    [InlineData("ftp://example.com/", false)]
    [InlineData("file:///etc/passwd", false)]
    [InlineData("https://user:pw@example.com/", false)]
    public void OnlyWebAddressesAreFetchable(string url, bool fetchable) =>
        Assert.Equal(fetchable, MetadataFetcher.IsFetchable(new Uri(url)));

    [Fact]
    public async Task PrivateAddressesAreNotFetched()
    {
        using var app = new TestApp();
        using var browser = await app.AdminAsync();
        var response = await browser.PostAsJsonAsync(new Uri("/api/metadata", UriKind.Relative), new MetadataRequest("http://127.0.0.1:80/"));
        var details = await TestApp.ReadAsync<PageDetails>(response);
        // Not checked, so not called broken: it may well work on the home network.
        Assert.Equal("unknown", details.Status);
        Assert.Null(details.Title);

        var bad = await browser.PostAsJsonAsync(new Uri("/api/metadata", UriKind.Relative), new MetadataRequest("javascript:alert(1)"));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }

    [Theory]
    [InlineData(HttpStatusCode.NotFound, "dead")]
    [InlineData(HttpStatusCode.Gone, "dead")]
    [InlineData(HttpStatusCode.Forbidden, "unknown")]
    [InlineData(HttpStatusCode.Unauthorized, "unknown")]
    [InlineData(HttpStatusCode.TooManyRequests, "unknown")]
    [InlineData(HttpStatusCode.InternalServerError, "unknown")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "unknown")]
    public void OnlyMissingPagesAreDead(HttpStatusCode status, string health) =>
        Assert.Equal(health, MetadataFetcher.HealthFor(status));

    [Fact]
    public void OnlyMissingNamesAreDeadAmongErrors()
    {
        Assert.Equal("dead", MetadataFetcher.HealthFor(new HttpRequestException("x", new SocketException((int)SocketError.HostNotFound))));
        Assert.Equal("dead", MetadataFetcher.HealthFor(new HttpRequestException(HttpRequestError.NameResolutionError, "x")));
        Assert.Equal("unknown", MetadataFetcher.HealthFor(new HttpRequestException("x", new SocketException((int)SocketError.ConnectionRefused))));
        Assert.Equal("unknown", MetadataFetcher.HealthFor(new TaskCanceledException("timed out")));
        Assert.Equal("unknown", MetadataFetcher.HealthFor(new HttpRequestException(HttpRequestError.SecureConnectionError, "bad certificate")));
    }

    [Fact]
    public async Task SignedOutRequestsAreRefused()
    {
        using var app = new TestApp();
        using var anonymous = app.CreateClient();
        anonymous.DefaultRequestHeaders.Add("X-MyBookmarks-Request", "1");
        var response = await anonymous.PostAsJsonAsync(new Uri("/api/metadata", UriKind.Relative), new MetadataRequest("https://example.com/"));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}

public sealed class UpdateCheckTests
{
    [Theory]
    [InlineData("0.2.0", "0.1.0", true)]
    [InlineData("0.1.0", "0.1.0", false)]
    [InlineData("0.1.0", "0.2.0", false)]
    [InlineData("1.0.0", "1.0.0-beta.2", true)]
    [InlineData("1.0.0-beta.2", "1.0.0", false)]
    [InlineData("1.0.0-beta.3", "1.0.0-beta.2", true)]
    [InlineData("0.1.0", "0.0.0-dev", true)]
    public void ComparesVersions(string candidate, string current, bool newer) =>
        Assert.Equal(newer, MyBookmarks.Server.Updates.UpdateChecker.IsNewer(candidate, current));
}
