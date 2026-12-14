using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Net.Http.Headers;

namespace MyBookmarks.Server;

/// <summary>
/// Cache rules for the browser app. Files under /assets/ have a content hash in their name, so they
/// can be cached for a year. Everything else (index.html, the service worker, the manifest) must be
/// checked each time, so a new release reaches every device.
/// </summary>
public static class StaticFileCaching
{
    public static FileExtensionContentTypeProvider ContentTypes { get; } = CreateProvider();

    public static void Apply(StaticFileResponseContext context)
    {
        var headers = context.Context.Response.Headers;
        headers[HeaderNames.CacheControl] = context.Context.Request.Path.StartsWithSegments("/assets", StringComparison.Ordinal)
            ? "public, max-age=31536000, immutable"
            : "no-cache";
    }

    private static FileExtensionContentTypeProvider CreateProvider()
    {
        var provider = new FileExtensionContentTypeProvider();
        provider.Mappings[".webmanifest"] = "application/manifest+json";
        provider.Mappings[".wasm"] = "application/wasm";
        return provider;
    }
}
