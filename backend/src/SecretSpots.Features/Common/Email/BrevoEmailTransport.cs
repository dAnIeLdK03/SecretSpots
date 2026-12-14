using System.Net.Http.Json;
using Microsoft.Extensions.Options;
using SecretSpots.Features.Common.Configuration;

namespace SecretSpots.Features.Common.Email;

public class BrevoEmailTransport(HttpClient httpClient, IOptions<BrevoOptions> options) : IEmailTransport
{
    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "https://api.brevo.com/v3/smtp/email")
        {
            Headers = { { "api-key", options.Value.ApiKey } },
            Content = JsonContent.Create(new
            {
                sender = new { name = options.Value.FromName, email = options.Value.FromEmail },
                to = new[] { new { email = message.ToEmail } },
                subject = message.Subject,
                htmlContent = message.HtmlBody,
            }),
        };

        using var response = await httpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            // Brevo explains a rejection in the body (unverified sender, invalid key, ...); the bare
            // status code the dispatcher would otherwise log doesn't say which.
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException($"Brevo returned {(int)response.StatusCode}: {body}", null, response.StatusCode);
        }
    }
}
