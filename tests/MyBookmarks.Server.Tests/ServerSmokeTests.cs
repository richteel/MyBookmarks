using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace MyBookmarks.Server.Tests;

public sealed class ServerSmokeTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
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
