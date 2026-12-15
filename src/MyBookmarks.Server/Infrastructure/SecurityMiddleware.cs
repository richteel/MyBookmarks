namespace MyBookmarks.Server;

public static class SecurityMiddleware
{
    /// <summary>The header every state-changing API call must carry.</summary>
    public const string RequestHeader = "X-MyBookmarks-Request";

    /// <summary>
    /// The running server version, on every API response. An open page that sees it change knows a new
    /// version was installed and looks for the new app straight away, without waiting for its own timer.
    /// </summary>
    public const string VersionHeader = "X-MyBookmarks-Version";

    /// <summary>
    /// Blocks cross-site request forgery: a POST/PUT/PATCH/DELETE to /api must carry a custom
    /// header. Another site can't add one without a CORS preflight, which this server never allows.
    /// </summary>
    public static IApplicationBuilder UseApiRequestHeaderCheck(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            var request = context.Request;
            var unsafeMethod = !(HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method));
            if (unsafeMethod
                && request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase)
                && !request.Headers.ContainsKey(RequestHeader))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                await context.Response.WriteAsync($"Missing {RequestHeader} header.");
                return;
            }

            await next();
        });

    /// <summary>
    /// Security headers for every response. The Content-Security-Policy allows only this site's
    /// own scripts, so injected or third-party scripts can't run next to decrypted data.
    /// </summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            context.Response.OnStarting(() =>
            {
                var headers = context.Response.Headers;
                headers["Content-Security-Policy"] =
                    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
                    "img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; " +
                    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
                headers["X-Content-Type-Options"] = "nosniff";
                headers["Referrer-Policy"] = "no-referrer";
                headers["X-Frame-Options"] = "DENY";
                headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()";
                headers["Cross-Origin-Opener-Policy"] = "same-origin";
                if (context.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
                {
                    headers[VersionHeader] = AppVersion.Current;
                }

                return Task.CompletedTask;
            });

            await next();
        });
}
