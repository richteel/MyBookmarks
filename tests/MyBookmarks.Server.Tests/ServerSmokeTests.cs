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

    [Fact]
    public async Task ApiResponsesCarryTheServerVersion()
    {
        using var client = factory.CreateClient();

        using var api = await client.GetAsync(new Uri("/api/auth/providers", UriKind.Relative));
        Assert.Equal(AppVersion.Current, Assert.Single(api.Headers.GetValues(SecurityMiddleware.VersionHeader)));

        using var health = await client.GetAsync(new Uri("/healthz", UriKind.Relative));
        Assert.False(health.Headers.Contains(SecurityMiddleware.VersionHeader));
    }
}
