using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace MyBookmarks.Server.Metadata;

public sealed record PageDetails(string? Title, string? Description, string? Image, string? Favicon, string Status);

/// <summary>
/// Fetches a web page's title, description, picture and icon for a bookmark. Only public addresses
/// are reached (checked at connect time, so DNS tricks and redirects can't get around it), with
/// size and time limits. Nothing is stored or logged: the URL is used for this request only.
/// </summary>
public sealed partial class MetadataFetcher
{
    public const string HttpClientName = "metadata";
    private const int MaxHtmlBytes = 1024 * 1024;
    private const int MaxImageBytes = 2 * 1024 * 1024;
    private const int MaxIconBytes = 256 * 1024;
    private const int MaxRedirects = 5;

    private readonly IHttpClientFactory _clients;

    static MetadataFetcher()
    {
        // Older pages still use windows-1252 and other legacy encodings.
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
    }

    public MetadataFetcher(IHttpClientFactory clients)
    {
        _clients = clients;
    }

    /// <summary>The handler for the fetcher's HttpClient: connects only to public addresses.</summary>
    public static SocketsHttpHandler CreateHandler() => new()
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        AutomaticDecompression = DecompressionMethods.All,
        ConnectTimeout = TimeSpan.FromSeconds(5),
        ConnectCallback = async (context, cancellationToken) =>
        {
            var addresses = IPAddress.TryParse(context.DnsEndPoint.Host, out var literal)
                ? [literal]
                : await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, cancellationToken);
            var allowed = addresses.Where(AddressGuard.IsPublic).ToArray();
            if (allowed.Length == 0)
            {
                throw new HttpRequestException("That address isn't on the public internet.");
            }

            var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(allowed, context.DnsEndPoint.Port, cancellationToken);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        },
    };

    public static bool IsFetchable(Uri uri) =>
        uri.IsAbsoluteUri && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps) &&
        uri.Port is 80 or 443 or 8080 or 8443 && string.IsNullOrEmpty(uri.UserInfo);

    public async Task<PageDetails> FetchAsync(Uri url, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(12));
        var token = timeout.Token;

        var failure = new Failure();
        var page = await GetAsync(url, MaxHtmlBytes, accept: "text/html,application/xhtml+xml", token, failure);
        if (page is null)
        {
            return new PageDetails(null, null, null, null, failure.Health);
        }

        var (finalUrl, contentType, body) = page.Value;
        if (!contentType.Contains("html", StringComparison.OrdinalIgnoreCase))
        {
            return new PageDetails(null, null, null, await FaviconAsync(finalUrl, null, token), "ok");
        }

        var html = Decode(body, contentType);
        var head = html.Length > 300_000 ? html[..300_000] : html;
        var titleTag = TitleTag().Match(head);
        var title = Clean(Meta(head, "og:title") ?? (titleTag.Success ? WebUtility.HtmlDecode(titleTag.Groups[1].Value) : null));
        var description = Clean(Meta(head, "og:description") ?? Meta(head, "description") ?? Meta(head, "twitter:description"));
        var imageUrl = Meta(head, "og:image") ?? Meta(head, "twitter:image");
        var image = imageUrl is not null && Uri.TryCreate(finalUrl, WebUtility.HtmlDecode(imageUrl), out var imageUri)
            ? await ImageDataUrlAsync(imageUri, MaxImageBytes, token)
            : null;
        var favicon = await FaviconAsync(finalUrl, IconHref(head), token);

        return new PageDetails(Truncate(title, 300), Truncate(description, 1000), image, favicon, "ok");
    }

    private async Task<string?> FaviconAsync(Uri page, string? href, CancellationToken token)
    {
        if (href is not null && Uri.TryCreate(page, WebUtility.HtmlDecode(href), out var icon))
        {
            var found = await ImageDataUrlAsync(icon, MaxIconBytes, token);
            if (found is not null)
            {
                return found;
            }
        }

        return await ImageDataUrlAsync(new Uri(page, "/favicon.ico"), MaxIconBytes, token);
    }

    private async Task<string?> ImageDataUrlAsync(Uri uri, int maxBytes, CancellationToken token)
    {
        if (uri.Scheme == "data")
        {
            return uri.OriginalString.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase) && uri.OriginalString.Length < maxBytes ? uri.OriginalString : null;
        }

        var result = await GetAsync(uri, maxBytes, accept: "image/*", token);
        if (result is null)
        {
            return null;
        }

        var (_, contentType, body) = result.Value;
        var type = contentType.Split(';')[0].Trim().ToLowerInvariant();
        if (type is "image/x-icon" or "image/vnd.microsoft.icon")
        {
            type = "image/x-icon";
        }
        else if (!type.StartsWith("image/", StringComparison.Ordinal) || type == "image/svg+xml")
        {
            // SVG can carry scripts; the browser can't show it safely as a data URL anyway.
            return null;
        }

        return body.Length == 0 ? null : $"data:{type};base64,{Convert.ToBase64String(body)}";
    }

    /// <summary>Why a fetch gave nothing: "dead" only when the page is really gone, otherwise "unknown".</summary>
    private sealed class Failure
    {
        public string Health { get; set; } = "unknown";
    }

    /// <summary>
    /// Only a page the site says is gone (404, 410) counts as dead. Sites often refuse automated visitors
    /// (401, 403, 429) or fail for a moment (5xx) while the page works fine in a browser.
    /// </summary>
    public static string HealthFor(HttpStatusCode status) =>
        status is HttpStatusCode.NotFound or HttpStatusCode.Gone ? "dead" : "unknown";

    /// <summary>A web address whose name no longer exists is dead; timeouts, refused connections and certificate errors are not.</summary>
    public static string HealthFor(Exception error)
    {
        for (var e = error; e is not null; e = e.InnerException)
        {
            if (e is SocketException { SocketErrorCode: SocketError.HostNotFound } || e is HttpRequestException { HttpRequestError: HttpRequestError.NameResolutionError })
            {
                return "dead";
            }
        }

        return "unknown";
    }

    private async Task<(Uri Url, string ContentType, byte[] Body)?> GetAsync(Uri url, int maxBytes, string accept, CancellationToken token, Failure? failure = null)
    {
        var client = _clients.CreateClient(HttpClientName);
        var current = url;
        for (var hop = 0; hop <= MaxRedirects; hop++)
        {
            if (!IsFetchable(current))
            {
                return null;
            }

            using var request = new HttpRequestMessage(HttpMethod.Get, current);
            request.Headers.TryAddWithoutValidation("Accept", accept);
            request.Headers.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (compatible; MyBookmarks page details; +https://github.com/richteel/MyBookmarks)");
            try
            {
                using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
                if ((int)response.StatusCode is >= 300 and < 400 && response.Headers.Location is { } location)
                {
                    current = new Uri(current, location);
                    continue;
                }

                if (!response.IsSuccessStatusCode)
                {
                    failure?.Health = HealthFor(response.StatusCode);
                    return null;
                }

                if (response.Content.Headers.ContentLength > maxBytes)
                {
                    return null;
                }

                await using var stream = await response.Content.ReadAsStreamAsync(token);
                using var buffer = new MemoryStream();
                var chunk = new byte[16 * 1024];
                int read;
                while ((read = await stream.ReadAsync(chunk, token)) > 0)
                {
                    if (buffer.Length + read > maxBytes)
                    {
                        // HTML: what we have is enough for the head. Images: too big, skip.
                        if (accept.StartsWith("text/html", StringComparison.Ordinal))
                        {
                            break;
                        }

                        return null;
                    }

                    buffer.Write(chunk, 0, read);
                }

                return (current, response.Content.Headers.ContentType?.ToString() ?? "", buffer.ToArray());
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException or SocketException)
            {
                failure?.Health = HealthFor(e);
                return null;
            }
        }

        return null;
    }

    private static string Decode(byte[] body, string contentType)
    {
        var charset = CharsetPattern().Match(contentType) is { Success: true } c ? c.Groups[1].Value : null;
        if (charset is null)
        {
            var sniff = Encoding.ASCII.GetString(body, 0, Math.Min(body.Length, 2048));
            charset = MetaCharset().Match(sniff) is { Success: true } m ? m.Groups[1].Value : "utf-8";
        }

        try
        {
            return Encoding.GetEncoding(charset).GetString(body);
        }
        catch (ArgumentException)
        {
            return Encoding.UTF8.GetString(body);
        }
    }

    private static string? Meta(string html, string name)
    {
        foreach (Match tag in MetaTag().Matches(html))
        {
            var attributes = tag.Value;
            var key = Attribute(attributes, "property") ?? Attribute(attributes, "name");
            if (string.Equals(key, name, StringComparison.OrdinalIgnoreCase))
            {
                var content = Attribute(attributes, "content");
                return content is null ? null : WebUtility.HtmlDecode(content);
            }
        }

        return null;
    }

    private static string? IconHref(string html)
    {
        string? best = null;
        foreach (Match tag in LinkTag().Matches(html))
        {
            var rel = Attribute(tag.Value, "rel")?.ToLowerInvariant() ?? "";
            if (!rel.Split(' ').Contains("icon"))
            {
                continue;
            }

            var href = Attribute(tag.Value, "href");
            if (href is null || href.EndsWith(".svg", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            best ??= href;
            if (Attribute(tag.Value, "sizes") is "32x32" or "16x16")
            {
                return href;
            }
        }

        return best;
    }

    private static string? Attribute(string tag, string name)
    {
        var match = Regex.Match(tag, $@"\b{name}\s*=\s*(?:""([^""]*)""|'([^']*)'|([^\s>]+))", RegexOptions.IgnoreCase, TimeSpan.FromMilliseconds(100));
        return match.Success ? (match.Groups[1].Success ? match.Groups[1].Value : match.Groups[2].Success ? match.Groups[2].Value : match.Groups[3].Value) : null;
    }

    private static string? Clean(string? text) => text is null ? null : WhiteSpace().Replace(text, " ").Trim() is { Length: > 0 } t ? t : null;

    private static string? Truncate(string? text, int max) => text is null || text.Length <= max ? text : text[..max].TrimEnd() + "…";

    [GeneratedRegex(@"<title[^>]*>([\s\S]*?)</title>", RegexOptions.IgnoreCase, 200)]
    private static partial Regex TitleTag();

    [GeneratedRegex(@"<meta\b[^>]*>", RegexOptions.IgnoreCase, 200)]
    private static partial Regex MetaTag();

    [GeneratedRegex(@"<link\b[^>]*>", RegexOptions.IgnoreCase, 200)]
    private static partial Regex LinkTag();

    [GeneratedRegex(@"charset=[""']?([\w-]+)", RegexOptions.IgnoreCase, 100)]
    private static partial Regex CharsetPattern();

    [GeneratedRegex(@"<meta[^>]+charset=[""']?([\w-]+)", RegexOptions.IgnoreCase, 100)]
    private static partial Regex MetaCharset();

    [GeneratedRegex(@"\s+", RegexOptions.None, 100)]
    private static partial Regex WhiteSpace();
}
