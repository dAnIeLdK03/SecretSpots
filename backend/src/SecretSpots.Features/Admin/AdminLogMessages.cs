namespace SecretSpots.Features.Admin;

// Log message templates only — operational/diagnostic text, not user-facing,
// so it stays a plain constant (no bg/en translation needed, unlike AdminMessageKeys).
internal static class AdminLogMessages
{
    public const string BootstrapAdminsPromoted = "Promoted {Count} user(s) to Admin via AdminBootstrap config.";
    public const string UserRoleChanged = "User {UserId} role changed to {Role} by admin {AdminUserId}.";
    public const string UserDeleted = "User {UserId} deleted by admin {AdminUserId}.";
    public const string UserRestricted = "User {UserId} restricted ({Restrictions}) by admin {AdminUserId}.";
    public const string UserRestrictionLifted = "Restriction on user {UserId} lifted by admin {AdminUserId}.";
    public const string SpotApproved = "Spot {SpotId} approved by admin {AdminUserId}.";
    public const string SpotChangeRequestApproved = "Change request {RequestId} ({Type}) for spot {SpotId} approved by admin {AdminUserId}.";
    public const string SpotChangeRequestRejected = "Change request {RequestId} ({Type}) for spot {SpotId} rejected by admin {AdminUserId}.";
    public const string SpotRejected = "Spot {SpotId} rejected by admin {AdminUserId}.";
    public const string CheckInPhotoAddedToSpot = "Photo of check-in {CheckInId} added to spot {SpotId} by admin {AdminUserId}.";
}
