using System.Net;
using System.Net.Http.Json;

namespace MyBookmarks.Server.Tests;

public sealed class ServerSmokeTests(TestApp factory) : IClassFixture<TestApp>
{
    [Fact]
    public async Task HealthCheckReportsHealthy()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync(new Uri("/healthz", UriKind.Relative));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task VersionEndpointReturnsAVersion()
    {
        using var client = factory.CreateClient();

        var info = await client.GetFromJsonAsync<VersionInfo>(new Uri("/api/version", UriKind.Relative));

        Assert.NotNull(info);
        Assert.False(string.IsNullOrWhiteSpace(info.Version));
    }
}
