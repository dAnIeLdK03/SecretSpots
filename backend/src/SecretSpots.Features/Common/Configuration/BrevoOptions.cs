namespace SecretSpots.Features.Common.Configuration;

public class BrevoOptions
{
    // Secret — set via dotnet user-secrets or the host's environment, never committed (see CONTRIBUTING.md).
    public required string ApiKey { get; set; }

    // Must be a sender address verified in Brevo (Senders & IP), or Brevo rejects the send.
    public required string FromEmail { get; set; }

    public string FromName { get; set; } = "SecretSpots";
}
