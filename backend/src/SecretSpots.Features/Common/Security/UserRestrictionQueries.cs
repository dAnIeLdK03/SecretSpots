using System.Linq.Expressions;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Localization;
using SecretSpots.Domain;
using SecretSpots.Features.Common.Localization;
using SecretSpots.Features.Common.Persistence;
using SecretSpots.Features.Common.Results;

namespace SecretSpots.Features.Common.Security;

public static class UserRestrictionQueries
{
    public static Expression<Func<UserRestriction, bool>> IsActive(DateTimeOffset now) =>
        r => r.LiftedAt == null && (r.ExpiresAt == null || r.ExpiresAt > now);

    public static Task<UserRestriction?> FindActiveAsync(
        IAppDbContext db, Guid userId, DateTimeOffset now, CancellationToken cancellationToken) =>
        db.UserRestrictions
            .Where(r => r.UserId == userId)
            .Where(IsActive(now))
            .SingleOrDefaultAsync(cancellationToken);

    // The admin's reason is part of the message; the expiry goes out separately so the frontend
    // can format it in the user's own time zone.
    public static Error ToError(UserRestriction restriction, string code, IStringLocalizer<SharedResources> localizer) =>
        new(code, localizer[code, restriction.Reason].Value, StatusCodes.Status403Forbidden)
        {
            Extensions = new Dictionary<string, object?>
            {
                ["reason"] = restriction.Reason,
                ["expiresAt"] = restriction.ExpiresAt,
            },
        };

    public static IReadOnlyList<UserRestrictions> ToList(UserRestrictions flags) =>
        Enum.GetValues<UserRestrictions>().Where(f => f != UserRestrictions.None && flags.HasFlag(f)).ToList();
}
