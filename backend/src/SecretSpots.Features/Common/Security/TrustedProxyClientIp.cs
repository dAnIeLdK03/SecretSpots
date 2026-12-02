using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;

namespace SecretSpots.Features.Common.Security;

// In production the frontend's own server (Vercel) forwards the /auth requests to this API, so the
// refresh cookie lives on the frontend's domain. Those requests reach us from Vercel's IPs, which
// would put every user in one bucket of the per-IP rate limits (10 logins a minute for the whole
// app). The frontend therefore sends the visitor's IP in X-Client-IP together with a secret only
// it and this API know; the IP is believed only when the secret matches, so a client calling the
// API directly can't pick its own IP. Off when ReverseProxy:SharedSecret isn't set (development).
public static class TrustedProxyClientIp
{
    public const string SecretHeader = "X-Proxy-Secret";
    public const string ClientIpHeader = "X-Client-IP";

    // After UseForwardedHeaders (which it overrides for proxied requests), before the rate limiter.
    public static IApplicationBuilder UseTrustedProxyClientIp(this IApplicationBuilder app, string? sharedSecret)
    {
        if (string.IsNullOrEmpty(sharedSecret))
        {
            return app;
        }

        var expected = Encoding.UTF8.GetBytes(sharedSecret);
        return app.Use(async (context, next) =>
        {
            var headers = context.Request.Headers;
            if (headers.TryGetValue(SecretHeader, out var secret)
                && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(secret.ToString()), expected)
                && IPAddress.TryParse(headers[ClientIpHeader].ToString(), out var clientIp))
            {
                context.Connection.RemoteIpAddress = clientIp;
            }

            await next();
        });
    }
}
