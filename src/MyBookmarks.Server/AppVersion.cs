using System.Reflection;

namespace MyBookmarks.Server;

/// <summary>Response body for <c>GET /api/version</c>.</summary>
public sealed record VersionInfo(string Version);

/// <summary>The running server version, taken from the build's informational version.</summary>
public static class AppVersion
{
    public static string Current { get; } =
        typeof(AppVersion).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?
            .InformationalVersion.Split('+')[0]
        ?? "0.0.0";
}
