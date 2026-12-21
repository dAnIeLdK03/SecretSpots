using SecretSpots.Domain;
using SecretSpots.Features.Common.Security;

namespace SecretSpots.Features.Admin;

public record AdminUserDetailsResponse(
    Guid Id,
    string Email,
    string DisplayName,
    UserRole Role,
    bool IsEmailVerified,
    bool HasPassword,
    DateTimeOffset CreatedAt,
    IReadOnlyList<ExternalAuthProvider> LinkedProviders,
    AdminUserActivityResponse Activity,
    UserRestrictionResponse? ActiveRestriction);

public record AdminUserActivityResponse(
    int SpotsPending,
    int SpotsApproved,
    int SpotsRejected,
    int Comments,
    int CheckIns,
    int Ratings,
    int ReportsFiled);
