using SecretSpots.Domain;

namespace SecretSpots.Features.Common.Security;

public record UserRestrictionResponse(
    IReadOnlyList<UserRestrictions> Restrictions,
    string Reason,
    DateTimeOffset? ExpiresAt,
    DateTimeOffset CreatedAt)
{
    public static UserRestrictionResponse From(UserRestriction restriction) =>
        new(UserRestrictionQueries.ToList(restriction.Restrictions), restriction.Reason, restriction.ExpiresAt, restriction.CreatedAt);
}
