namespace SecretSpots.Features.Admin;

// Shared by every admin action that takes a free-text reason the affected user will see (RejectSpot,
// RejectSpotChangeRequest, SetUserRestriction). The frontend mirrors MaxLength in lib/adminApi.ts.
public static class RejectionReasonRules
{
    public const int MaxLength = 500;
}
