namespace SecretSpots.Api;

// Api-level diagnostic messages (startup configuration guards, auth pipeline failures) — never shown to end users.
internal static class StartupMessages
{
    public const string MissingPostgresConnectionString = "Missing 'ConnectionStrings:Postgres' configuration.";
    public const string MissingJwtConfiguration = "Missing or incomplete 'Jwt' configuration (Secret is required).";
    public const string WeakJwtSecret = "'Jwt:Secret' is too short — must be at least 32 bytes (256 bits) to safely key HMAC-SHA256.";
    public const string UserNoLongerExists = "The access token's user no longer exists.";
    public const string UserOrRoleNoLongerValid = "The access token's user no longer exists, no longer has the role it carries, or is blocked.";
}
